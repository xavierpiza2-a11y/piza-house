import { Router, Request, Response } from 'express';
import multer from 'multer';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  DATA_DIR,
  deleteRoom,
  deleteSavedGame,
  deleteUser,
  getAllRooms,
  getAllSavedGames,
  getAllUsers,
  getAppConfig,
  getRoom,
  getUser,
  saveAppConfig,
  saveRoom,
  saveSavedGame,
  saveUser,
  UPLOADS_DIR,
} from './db';
import { addSseClient, broadcastToRoom, sanitizeRoom } from './sse';
import {
  AuthedRequest,
  clientIp,
  getSessionSecret,
  hashPassword,
  makeAuthMiddleware,
  rateLimit,
  requireAdmin,
  requireAuth,
  safeEqualString,
  signSessionToken,
  verifyPassword,
} from './auth';
import { Answer, Player, Room, UserProfile } from '../types';

export const apiRouter = Router();

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || '').toLowerCase().trim();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const SESSION_SECRET = getSessionSecret(DATA_DIR);

apiRouter.use(makeAuthMiddleware(SESSION_SECRET));

// Profil tel que stocké (avec hash), jamais renvoyé tel quel
type StoredUser = UserProfile & { passwordHash?: string };

function publicUser(user: StoredUser): UserProfile {
  const { passwordHash: _ignored, ...rest } = user;
  return { ...rest, isAdmin: !!ADMIN_EMAIL && (rest.email || '').toLowerCase() === ADMIN_EMAIL };
}

function uidForEmail(email: string): string {
  return (
    'u_' +
    Buffer.from(email).toString('base64').replace(/=/g, '').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 24)
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ── Upload photo : mémoire, validation par magic bytes, extension déduite ──
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

function detectImageType(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: '.jpg', mime: 'image/jpeg' };
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  ) {
    return { ext: '.png', mime: 'image/png' };
  }
  if (buf.length >= 6 && buf.toString('ascii', 0, 6).match(/^GIF8[79]a$/)) {
    return { ext: '.gif', mime: 'image/gif' };
  }
  if (
    buf.length >= 12 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { ext: '.webp', mime: 'image/webp' };
  }
  return null;
}

function getParam(param: string | string[] | undefined): string {
  if (Array.isArray(param)) return param[0] || '';
  return param || '';
}

function isSelfOrAdmin(req: AuthedRequest, uid: string): boolean {
  return !!req.auth && (req.auth.uid === uid || req.auth.isAdmin);
}

// ── AUTHENTIFICATION : email + mot de passe simple, session longue durée ──
// Les invités jouent sans compte. Un compte garde profil/étoiles/badges.
// Compte existant sans mot de passe : la première connexion le définit
// (sauf admin, voir ADMIN_PASSWORD ci-dessous).
apiRouter.post('/auth/login', async (req: AuthedRequest, res: Response) => {
  try {
    if (!rateLimit(`login:${clientIp(req)}`, 10, 15 * 60 * 1000)) {
      return res.status(429).json({ error: 'Trop de tentatives. Réessaie dans quelques minutes.' });
    }
    const { email, password, name, avatar } = req.body || {};
    if (!email || typeof email !== 'string' || email.length > 254 || !EMAIL_RE.test(email.trim())) {
      return res.status(400).json({ error: 'Une adresse email valide est requise.' });
    }
    if (!password || typeof password !== 'string' || password.length < 6 || password.length > 128) {
      return res.status(400).json({ error: 'Choisis un mot de passe de 6 caractères minimum.' });
    }

    const cleanEmail = email.toLowerCase().trim();
    const uid = uidForEmail(cleanEmail);
    const isAdmin = !!ADMIN_EMAIL && cleanEmail === ADMIN_EMAIL;
    const cleanName = name && String(name).trim() ? String(name).trim().slice(0, 40) : '';

    let user = (await getUser(uid)) as StoredUser | null;

    if (user?.passwordHash) {
      if (!verifyPassword(password, user.passwordHash)) {
        return res.status(401).json({ error: 'Mot de passe incorrect pour ce compte.' });
      }
    } else {
      // Création de compte, ou première protection d'un compte existant
      if (isAdmin) {
        if (!ADMIN_PASSWORD) {
          return res.status(403).json({
            error:
              "Compte administrateur pas encore protégé : définis ADMIN_PASSWORD dans le fichier .env du serveur, redémarre, puis connecte-toi avec ce mot de passe.",
          });
        }
        if (!safeEqualString(password, ADMIN_PASSWORD)) {
          return res.status(401).json({ error: 'Mot de passe administrateur incorrect.' });
        }
      }
      if (!user) {
        user = {
          uid,
          email: cleanEmail,
          name: cleanName || cleanEmail.split('@')[0].slice(0, 40),
          photoURL: '',
          avatar: typeof avatar === 'string' && avatar.length <= 60 ? avatar : 'avatar_rockstar',
          isAdmin,
          xp: 0,
          stars: 50,
          unlockedAvatars: ['avatar_rockstar'],
          badges: [],
          stats: { games: 0, correct: 0, answered: 0, best: 0 },
        };
      }
      user.passwordHash = hashPassword(password);
    }

    if (cleanName) user.name = cleanName;
    if (typeof avatar === 'string' && avatar && avatar.length <= 60) user.avatar = avatar;
    user.email = cleanEmail;
    user.isAdmin = isAdmin;
    await saveUser(user as UserProfile);

    const token = signSessionToken({ uid, email: cleanEmail, isAdmin }, SESSION_SECRET);
    res.json({ user: publicUser(user), token });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Échec de connexion';
    console.error('[AUTH] Internal login error:', err);
    res.status(500).json({ error: message });
  }
});

// ── USERS ──
// Classement public : uniquement des champs d'affichage, aucun email
apiRouter.get('/leaderboard', async (_req: Request, res: Response) => {
  try {
    const users = await getAllUsers();
    const list = Object.values(users as Record<string, StoredUser>)
      .map((u) => ({
        uid: u.uid,
        name: u.name,
        avatar: u.avatar,
        customPhoto: u.customPhoto || '',
        photoURL: u.photoURL || '',
        color: u.color,
        xp: u.xp || 0,
      }))
      .sort((a, b) => b.xp - a.xp)
      .slice(0, 10);
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch leaderboard' });
  }
});

apiRouter.get('/users', requireAdmin, async (_req: Request, res: Response) => {
  try {
    const users = await getAllUsers();
    res.json(Object.values(users as Record<string, StoredUser>).map(publicUser));
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

apiRouter.get('/users/:uid', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const uid = getParam(req.params.uid);
    if (!isSelfOrAdmin(req, uid)) {
      return res.status(403).json({ error: "Tu ne peux consulter que ton propre profil." });
    }
    const user = (await getUser(uid)) as StoredUser | null;
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(publicUser(user));
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

apiRouter.put('/users/:uid', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const uid = getParam(req.params.uid);
    if (!isSelfOrAdmin(req, uid)) {
      return res.status(403).json({ error: "Tu ne peux modifier que ton propre profil." });
    }
    const existing = (await getUser(uid)) as StoredUser | null;
    if (!existing) return res.status(404).json({ error: 'User not found' });
    const body = { ...(req.body || {}) };
    // Champs jamais modifiables par le client
    delete body.uid;
    delete body.email;
    delete body.isAdmin;
    delete body.passwordHash;
    if (typeof body.name === 'string') body.name = body.name.trim().slice(0, 40) || existing.name;
    const merged: StoredUser = {
      ...existing,
      ...body,
      uid,
      email: existing.email,
      passwordHash: existing.passwordHash,
      isAdmin: !!ADMIN_EMAIL && (existing.email || '').toLowerCase() === ADMIN_EMAIL,
    };
    await saveUser(merged as UserProfile);
    res.json(publicUser(merged));
  } catch (err) {
    res.status(500).json({ error: 'Failed to update user' });
  }
});

apiRouter.delete('/users/:uid', requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    const uid = getParam(req.params.uid);
    if (req.auth && uid === req.auth.uid) {
      return res.status(400).json({ error: 'Impossible de supprimer ton propre compte.' });
    }
    const target = (await getUser(uid)) as StoredUser | null;
    if (target && ADMIN_EMAIL && (target.email || '').toLowerCase() === ADMIN_EMAIL) {
      return res.status(400).json({ error: 'Impossible de supprimer le compte administrateur.' });
    }
    const ok = await deleteUser(uid);
    res.json({ success: ok });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete user' });
  }
});

apiRouter.post(
  '/users/:uid/upload-photo',
  requireAuth,
  upload.single('photo'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const uid = getParam(req.params.uid);
      if (!isSelfOrAdmin(req, uid)) {
        return res.status(403).json({ error: "Tu ne peux changer que ta propre photo." });
      }
      if (!req.file) {
        return res.status(400).json({ error: 'No photo file provided' });
      }
      const detected = detectImageType(req.file.buffer);
      if (!detected) {
        return res.status(400).json({
          error: 'Fichier refusé : envoie une vraie image (JPEG, PNG, WebP ou GIF).',
        });
      }
      const filename = `avatar_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${detected.ext}`;
      await fs.promises.mkdir(UPLOADS_DIR, { recursive: true });
      await fs.promises.writeFile(path.join(UPLOADS_DIR, filename), req.file.buffer);
      const photoUrl = `/api/uploads/${filename}`;
      const user = (await getUser(uid)) as StoredUser | null;
      if (user) {
        user.customPhoto = photoUrl;
        await saveUser(user as UserProfile);
      }
      res.json({ photoUrl });
    } catch (err) {
      res.status(500).json({ error: 'Photo upload failed' });
    }
  }
);

// ── ROOMS & SERVER-SENT EVENTS (SSE) ──
// Création/join/réponses restent ouverts aux invités (étape 2 : intégrité).
// La suppression exige le jeton d'hôte remis à la création, ou un admin.
function hashHostToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

apiRouter.get('/rooms', async (_req: Request, res: Response) => {
  try {
    const rooms = await getAllRooms();
    const safe: Record<string, Room> = {};
    for (const [code, room] of Object.entries(rooms)) safe[code] = sanitizeRoom(room);
    res.json(safe);
  } catch (err) {
    res.status(500).json({ error: 'Failed to get rooms' });
  }
});

apiRouter.get('/rooms/:code', async (req: Request, res: Response) => {
  try {
    const code = getParam(req.params.code);
    const room = await getRoom(code);
    if (!room) return res.status(404).json({ error: 'Room not found' });
    res.json(sanitizeRoom(room));
  } catch (err) {
    res.status(500).json({ error: 'Failed to get room' });
  }
});

apiRouter.post('/rooms', async (req: Request, res: Response) => {
  try {
    const { code, room } = req.body || {};
    if (!code || !room || typeof code !== 'string' || code.length > 12) {
      return res.status(400).json({ error: 'Code and room data required' });
    }
    if (!rateLimit(`room-create:${clientIp(req)}`, 30, 60 * 60 * 1000)) {
      return res.status(429).json({ error: 'Trop de salles créées. Réessaie plus tard.' });
    }
    const normalized = code.toUpperCase();
    const existing = await getRoom(normalized);
    if (existing) {
      return res.status(409).json({ error: 'Room already exists' });
    }
    const hostToken = crypto.randomBytes(24).toString('base64url');
    const toSave: Room = { ...room, hostTokenHash: hashHostToken(hostToken) };
    const saved = await saveRoom(normalized, toSave);
    broadcastToRoom(normalized, 'room:update', saved);
    res.json({ room: sanitizeRoom(saved), hostToken });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create room' });
  }
});

apiRouter.put('/rooms/:code', async (req: Request, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const existing = await getRoom(code);
    if (!existing) {
      return res.status(404).json({ error: 'Room not found' });
    }
    const body = { ...(req.body || {}) };
    delete body.hostTokenHash;
    const updatedRoom: Room = {
      ...existing,
      ...body,
      hostTokenHash: existing.hostTokenHash,
    };
    await saveRoom(code, updatedRoom);
    broadcastToRoom(code, 'room:update', updatedRoom);
    res.json(sanitizeRoom(updatedRoom));
  } catch (err) {
    res.status(500).json({ error: 'Failed to update room' });
  }
});

apiRouter.delete('/rooms/:code', async (req: AuthedRequest, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const room = await getRoom(code);
    if (!room) return res.json({ success: false });
    const hostToken = String(req.headers['x-host-token'] || '');
    const isHost =
      !!hostToken && !!room.hostTokenHash && safeEqualString(hashHostToken(hostToken), room.hostTokenHash);
    const isAdmin = !!req.auth?.isAdmin;
    if (!isHost && !isAdmin) {
      return res.status(403).json({
        error: "Seul l'hôte de la salle (ou l'administrateur) peut la fermer.",
      });
    }
    const ok = await deleteRoom(code);
    broadcastToRoom(code, 'room:deleted', { code });
    res.json({ success: ok });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete room' });
  }
});

apiRouter.post('/rooms/:code/join', async (req: Request, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const player: Player = req.body;
    if (!player || !player.id) {
      return res.status(400).json({ error: 'Player data with id required' });
    }
    const room = await getRoom(code);
    if (!room) {
      return res.status(404).json({ error: 'Room not found' });
    }
    if (!room.players) room.players = {};
    room.players[player.id] = player;
    await saveRoom(code, room);
    broadcastToRoom(code, 'room:update', room);
    broadcastToRoom(code, 'player:joined', { player });
    res.json(sanitizeRoom(room));
  } catch (err) {
    res.status(500).json({ error: 'Failed to join room' });
  }
});

apiRouter.post('/rooms/:code/answer', async (req: Request, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const { playerId, round, answer } = req.body as { playerId: string; round: number; answer: Answer };
    const room = await getRoom(code);
    if (!room) return res.status(404).json({ error: 'Room not found' });

    if (!room.answers) room.answers = {};
    if (!room.answers[round]) room.answers[round] = {};
    room.answers[round][playerId] = answer;

    if (!room.scores) room.scores = {};
    room.scores[playerId] = (room.scores[playerId] || 0) + (answer.points || 0);

    await saveRoom(code, room);
    broadcastToRoom(code, 'room:update', room);
    res.json({ success: true, room: sanitizeRoom(room) });
  } catch (err) {
    res.status(500).json({ error: 'Failed to record answer' });
  }
});

apiRouter.post('/rooms/:code/sfx', async (req: Request, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const { sound } = req.body;
    const sfxData = { sound, ts: Date.now(), id: Math.random().toString(36).substring(2, 7) };
    const room = await getRoom(code);
    if (room) {
      room.sfxTrigger = sfxData;
      await saveRoom(code, room);
    }
    broadcastToRoom(code, 'sfx:trigger', sfxData);
    broadcastToRoom(code, 'room:update', room);
    res.json({ success: true, sfx: sfxData });
  } catch (err) {
    res.status(500).json({ error: 'Failed to trigger sound' });
  }
});

// SSE Stream
apiRouter.get('/rooms/:code/stream', async (req: Request, res: Response) => {
  const code = getParam(req.params.code).toUpperCase();
  const room = await getRoom(code);
  const cleanup = addSseClient(code, res, room);
  req.on('close', cleanup);
});

// ── SAVED GAMES ──
// Réservées aux comptes connectés : chaque partie appartient à son créateur.
apiRouter.get('/saved', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const saved = await getAllSavedGames();
    const list = Object.values(saved).filter(
      (g) => req.auth!.isAdmin || g.ownerUid === req.auth!.uid
    );
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch saved games' });
  }
});

apiRouter.post('/saved', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const game = req.body;
    if (!game || !game.id) return res.status(400).json({ error: 'Invalid game data' });
    const existing = (await getAllSavedGames())[game.id];
    if (existing && existing.ownerUid && existing.ownerUid !== req.auth!.uid && !req.auth!.isAdmin) {
      return res.status(403).json({ error: "Cette partie appartient à un autre joueur." });
    }
    const toSave = {
      ...game,
      ownerUid: existing?.ownerUid || req.auth!.uid,
    };
    const saved = await saveSavedGame(game.id, toSave);
    res.json(saved);
  } catch (err) {
    res.status(500).json({ error: 'Failed to save game' });
  }
});

apiRouter.delete('/saved/:id', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const id = getParam(req.params.id);
    const existing = (await getAllSavedGames())[id];
    if (!existing) return res.json({ success: false });
    const isOwner = existing.ownerUid && existing.ownerUid === req.auth!.uid;
    if (!isOwner && !req.auth!.isAdmin) {
      return res.status(403).json({ error: "Seul le créateur de cette partie peut la supprimer." });
    }
    const ok = await deleteSavedGame(id);
    res.json({ success: ok });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete saved game' });
  }
});

// ── APP CONFIG & PROMPTS ──
apiRouter.get('/config', async (_req: Request, res: Response) => {
  try {
    const config = await getAppConfig();
    res.json(config);
  } catch (err) {
    res.status(500).json({ error: 'Failed to get config' });
  }
});

apiRouter.get('/config/prompts', async (_req: Request, res: Response) => {
  try {
    const full = await getAppConfig();
    res.json(full.prompts || {});
  } catch (err) {
    res.status(500).json({ error: 'Failed to get prompts' });
  }
});

apiRouter.put('/config', requireAdmin, async (req: Request, res: Response) => {
  try {
    const updated = await saveAppConfig(req.body);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update config' });
  }
});

// ── DEEZER MUSIC SEARCH PROXY ──
apiRouter.get('/music/search', async (req: Request, res: Response) => {
  try {
    const q = String(req.query.q || '').slice(0, 120);
    if (!q) return res.json({ data: [] });
    if (!rateLimit(`music:${clientIp(req)}`, 60, 60 * 1000)) {
      return res.status(429).json({ error: 'Trop de recherches. Réessaie dans une minute.' });
    }
    const targetUrl = `https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=15`;
    const resp = await fetch(targetUrl);
    if (!resp.ok) {
      return res.status(resp.status).json({ error: 'Deezer API error' });
    }
    const data = await resp.json();
    res.json(data);
  } catch (err) {
    console.error('[DEEZER] Music search proxy error:', err);
    res.status(500).json({ error: 'Failed to proxy Deezer search' });
  }
});

// ── CLAUDE / ANTHROPIC AI GENERATION PROXY ──
// Compte connecté requis, modèle et taille imposés par le serveur.
const CLAUDE_MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-4-6';
const CLAUDE_MAX_TOKENS = 4000;

apiRouter.post('/claude', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const apiKey = process.env.ANTHROPIC_API_KEY || process.env.CLAUDE_API_KEY;
    if (!apiKey) {
      return res.status(400).json({
        error: "Clé ANTHROPIC_API_KEY non configurée. Définissez-la dans votre fichier .env pour activer la génération IA.",
      });
    }
    if (!rateLimit(`claude:${req.auth!.uid}`, 30, 60 * 60 * 1000)) {
      return res.status(429).json({
        error: "Limite de génération IA atteinte pour cette heure. Réessaie plus tard.",
      });
    }

    const body = req.body || {};
    const messages = Array.isArray(body.messages) ? body.messages : null;
    if (!messages || messages.length === 0 || messages.length > 4) {
      return res.status(400).json({ error: 'Requête IA invalide.' });
    }
    for (const m of messages) {
      if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string' || m.content.length > 20000) {
        return res.status(400).json({ error: 'Requête IA invalide.' });
      }
    }
    const system = typeof body.system === 'string' ? body.system.slice(0, 4000) : undefined;
    const maxTokens = Math.min(
      Math.max(1, Number(body.max_tokens) || 1000),
      CLAUDE_MAX_TOKENS
    );
    const temperature =
      typeof body.temperature === 'number' ? Math.min(1, Math.max(0, body.temperature)) : undefined;

    const upstream = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: CLAUDE_MODEL,
        max_tokens: maxTokens,
        ...(temperature !== undefined ? { temperature } : {}),
        ...(system ? { system } : {}),
        messages,
      }),
    });

    const data = await upstream.json();
    return res.status(upstream.status).json(data);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Échec de la communication avec l'API Anthropic";
    console.error('[CLAUDE] Generation proxy error:', err);
    res.status(500).json({ error: message });
  }
});

// ── HEALTH CHECK ──
apiRouter.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', time: Date.now() });
});

// ── API 404 CATCH-ALL ──
apiRouter.use((_req: Request, res: Response) => {
  res.status(404).json({ error: 'Endpoint not found' });
});
