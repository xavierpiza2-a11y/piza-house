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
  updateRoom,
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
import { normalizeGameType, Player, Room, SavedGame, UserProfile } from '../types';
import { ARCADE_ROUNDS, isArcadeType } from '../lib/arcade';
import { answerTime, computePoints, validateArcadeEvent } from './game';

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

// Session courante : permet au client de valider/restaurer son profil
// à partir du seul jeton (localStorage partiel, autre origine, etc.)
apiRouter.get('/auth/me', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const user = (await getUser(req.auth!.uid)) as StoredUser | null;
    if (!user) {
      return res.status(401).json({ error: 'Session invalide, reconnecte-toi.' });
    }
    res.json({ user: publicUser(user) });
  } catch (err) {
    console.error('[AUTH] /auth/me error:', err);
    res.status(500).json({ error: 'Échec de vérification de session' });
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

apiRouter.post('/rooms', async (req: AuthedRequest, res: Response) => {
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
    room.gameType = normalizeGameType(room.gameType);
    let questions = Array.isArray(room.questions) ? room.questions.slice(0, 50) : [];
    // Pack rejoué : les questions viennent du serveur, jamais du client
    if (room.packId) {
      const pack = (await getAllSavedGames())[String(room.packId)];
      const authed = req as AuthedRequest;
      if (!pack || !authed.auth || (pack.ownerUid !== authed.auth.uid && !authed.auth.isAdmin)) {
        return res.status(403).json({ error: 'Pack introuvable ou non autorisé.' });
      }
      room.gameType = normalizeGameType(pack.gameType);
      room.title = String(room.title || pack.title).slice(0, 80);
      questions = (pack.questions || []).slice(0, 50);
      room.packOwnerUid = pack.ownerUid;
      room.packRecorded = false;
    }
    if (isArcadeType(room.gameType)) {
      // Graine et manches générées côté serveur
      room.arcade = { seed: crypto.randomInt(1, 2 ** 31), events: {} };
      const rounds = ARCADE_ROUNDS[room.gameType] || 1;
      questions = Array.from({ length: rounds }, (_, i) => ({
        id: `arcade-${i}`,
        url: '',
        title: rounds > 1 ? `Manche ${i + 1}` : room.title || 'Mini-jeu',
        choices: ['🍕', '⭐'],
        answer: 0,
      }));
    } else {
      for (const q of questions) {
        if (!q || !Array.isArray(q.choices) || q.choices.length < 2 || q.choices.length > 6 ||
            !Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.choices.length) {
          return res.status(400).json({ error: 'Questions invalides.' });
        }
      }
    }
    room.questions = questions;
    const hostToken = crypto.randomBytes(24).toString('base64url');
    const toSave: Room = { ...room, hostTokenHash: hashHostToken(hostToken) };
    const saved = await saveRoom(normalized, toSave);
    broadcastToRoom(normalized, 'room:update', saved);
    res.json({ room: sanitizeRoom(saved), hostToken });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create room' });
  }
});

function isRoomHost(req: AuthedRequest, room: Room): boolean {
  const hostToken = String(req.headers['x-host-token'] || '');
  if (hostToken && room.hostTokenHash && safeEqualString(hashHostToken(hostToken), room.hostTokenHash)) return true;
  return !!req.auth?.isAdmin;
}

// Mise à jour par l'hôte uniquement (jeton d'hôte ou admin).
// questions/answers/scores ne sont jamais acceptés du client : intégrité du jeu.
apiRouter.put('/rooms/:code', async (req: AuthedRequest, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const existing = await getRoom(code);
    if (!existing) return res.status(404).json({ error: 'Room not found' });
    if (existing.hostTokenHash && !isRoomHost(req, existing)) {
      return res.status(403).json({ error: "Seul l'hôte peut piloter la partie." });
    }
    const body = req.body || {};
    const updated = await updateRoom(code, (room) => {
      const prevPhase = room.phase;
      if (typeof body.title === 'string') room.title = body.title.slice(0, 80);
      if (typeof body.hostPlays === 'boolean') room.hostPlays = body.hostPlays;
      if (Number.isInteger(body.currentQ)) {
        room.currentQ = Math.min(Math.max(0, body.currentQ), Math.max(0, room.questions.length - 1));
      }
      if (Number.isInteger(body.interludeRound)) room.interludeRound = body.interludeRound;
      if ('interludeComment' in body) room.interludeComment = body.interludeComment;
      if ('finalComments' in body) room.finalComments = body.finalComments;
      if (['lobby', 'music', 'reveal', 'interlude', 'scores'].includes(body.phase)) {
        room.phase = body.phase;
      }
      if (room.phase === 'music' && prevPhase !== 'music') {
        // Nouvelle manche : l'horloge démarre côté serveur
        room.musicStartedAt = Date.now();
        room.pausedAt = null;
        if (prevPhase === 'lobby') {
          room.answers = {};
          room.scores = {};
          room.currentQ = 0;
        }
      }
      return room;
    });
    if (!updated) return res.status(404).json({ error: 'Room not found' });
    broadcastToRoom(code, 'room:update', updated);
    // Pack rejoué terminé : meilleur score + compteur dans la bibliothèque
    if (updated.phase === 'scores' && updated.packId && !updated.packRecorded) {
      const pack = (await getAllSavedGames())[updated.packId];
      if (pack) {
        const entries = Object.entries(updated.scores || {});
        const [bestId, bestScore] = entries.sort((a, b) => b[1] - a[1])[0] || ['', 0];
        pack.plays = (pack.plays || 0) + 1;
        pack.lastPlayedAt = Date.now();
        if (bestScore > (pack.bestScore || 0)) {
          pack.bestScore = bestScore;
          pack.bestPlayer = updated.players?.[bestId]?.name || '';
        }
        await saveSavedGame(pack.id, pack);
      }
      await updateRoom(code, (room) => { room.packRecorded = true; return room; });
    }
    res.json(sanitizeRoom(updated));
  } catch (err) {
    res.status(500).json({ error: 'Failed to update room' });
  }
});

// Revanche en un tap : mêmes joueurs, questions mélangées, scores remis à zéro
apiRouter.post('/rooms/:code/rematch', async (req: AuthedRequest, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const existing = await getRoom(code);
    if (!existing) return res.status(404).json({ error: 'Room not found' });
    if (existing.hostTokenHash && !isRoomHost(req, existing)) {
      return res.status(403).json({ error: "Seul l'hôte peut lancer la revanche." });
    }
    const shuffle = <T,>(arr: T[]): T[] => {
      const a = [...arr];
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };
    const updated = await updateRoom(code, (room) => {
      if (isArcadeType(room.gameType)) {
        room.arcade = { seed: crypto.randomInt(1, 2 ** 31), events: {} };
      }
      room.questions = isArcadeType(room.gameType) ? room.questions : shuffle(room.questions).map((q) => {
        const order = shuffle(q.choices.map((_, i) => i));
        return { ...q, choices: order.map((i) => q.choices[i]), answer: order.indexOf(q.answer) };
      });
      room.phase = 'lobby';
      room.currentQ = 0;
      room.answers = {};
      room.scores = {};
      room.musicStartedAt = null;
      room.pausedAt = null;
      room.interludeComment = null;
      room.finalComments = null;
      room.rematchCount = (room.rematchCount || 0) + 1;
      room.packRecorded = false;
      return room;
    });
    broadcastToRoom(code, 'room:update', updated);
    res.json(sanitizeRoom(updated));
  } catch (err) {
    res.status(500).json({ error: 'Failed to start rematch' });
  }
});

// ── Pause automatique si l'hôte se déconnecte pendant une manche ──
const hostLastSeen = new Map<string, number>();

apiRouter.post('/rooms/:code/host-ping', async (req: AuthedRequest, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const existing = await getRoom(code);
    if (!existing) return res.status(404).json({ error: 'Room not found' });
    if (existing.hostTokenHash && !isRoomHost(req, existing)) {
      return res.status(403).json({ error: "Seul l'hôte peut signaler sa présence." });
    }
    hostLastSeen.set(code, Date.now());
    if (existing.pausedAt) {
      const updated = await updateRoom(code, (room) => {
        if (room.pausedAt && room.musicStartedAt) {
          room.musicStartedAt += Date.now() - room.pausedAt;
        }
        room.pausedAt = null;
        room.hostConnected = true;
        return room;
      });
      broadcastToRoom(code, 'room:update', updated);
    } else if (existing.hostConnected === false) {
      const updated = await updateRoom(code, (room) => {
        room.hostConnected = true;
        return room;
      });
      broadcastToRoom(code, 'room:update', updated);
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Host ping failed' });
  }
});

setInterval(async () => {
  const now = Date.now();
  for (const [code, seen] of hostLastSeen.entries()) {
    if (now - seen < 12000) continue;
    const room = await getRoom(code).catch(() => null);
    if (!room) {
      hostLastSeen.delete(code);
      continue;
    }
    if (room.phase === 'music' && !room.pausedAt) {
      const updated = await updateRoom(code, (r) => {
        r.pausedAt = now;
        r.hostConnected = false;
        return r;
      });
      if (updated) broadcastToRoom(code, 'room:update', updated);
    }
  }
}, 4000);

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
    if (!player || !player.id || typeof player.id !== 'string' || player.id.length > 80) {
      return res.status(400).json({ error: 'Player data with id required' });
    }
    const clean: Player = {
      id: player.id,
      name: String(player.name || 'Joueur').slice(0, 30),
      avatar: String(player.avatar || 'avatar_rockstar').slice(0, 60),
      color: player.color ? String(player.color).slice(0, 20) : undefined,
      photoURL: player.photoURL ? String(player.photoURL).slice(0, 300) : undefined,
      guest: !!player.guest,
      lvl: player.lvl ? String(player.lvl).slice(0, 10) : undefined,
    };
    const room = await updateRoom(code, (r) => {
      if (!r.players) r.players = {};
      r.players[clean.id] = clean;
      return r;
    });
    if (!room) return res.status(404).json({ error: 'Room not found' });
    broadcastToRoom(code, 'room:update', room);
    broadcastToRoom(code, 'player:joined', { player: clean });
    res.json(sanitizeRoom(room));
  } catch (err) {
    res.status(500).json({ error: 'Failed to join room' });
  }
});

// Réponse d'un joueur : le client n'envoie que son choix.
// Temps écoulé et points sont calculés ici, jamais acceptés du client.
apiRouter.post('/rooms/:code/answer', async (req: Request, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const { playerId, round, choice } = req.body || {};
    const choiceIdx = Number.isInteger(choice) ? choice : Number(req.body?.answer?.choice);
    if (!playerId || typeof playerId !== 'string' || !Number.isInteger(choiceIdx)) {
      return res.status(400).json({ error: 'playerId et choice requis' });
    }
    let failure: { status: number; error: string } | null = null;
    let points = 0;
    const room = await updateRoom(code, (r) => {
      if (isArcadeType(r.gameType)) {
        failure = { status: 400, error: 'Utilise les événements arcade.' };
        return null;
      }
      if (r.phase !== 'music') {
        failure = { status: 409, error: 'La manche est terminée.' };
        return null;
      }
      if (r.pausedAt) {
        failure = { status: 409, error: 'Partie en pause, hôte déconnecté.' };
        return null;
      }
      if (round !== undefined && Number(round) !== r.currentQ) {
        failure = { status: 409, error: 'Mauvaise manche.' };
        return null;
      }
      if (!r.players?.[playerId]) {
        failure = { status: 403, error: "Joueur inconnu dans cette salle." };
        return null;
      }
      const q = r.questions[r.currentQ];
      if (!q || choiceIdx < 0 || choiceIdx >= q.choices.length) {
        failure = { status: 400, error: 'Choix invalide.' };
        return null;
      }
      if (!r.answers) r.answers = {};
      if (!r.answers[r.currentQ]) r.answers[r.currentQ] = {};
      if (r.answers[r.currentQ][playerId]) {
        failure = { status: 409, error: 'Réponse déjà enregistrée.' };
        return null;
      }
      const now = Date.now();
      const startedAt = r.musicStartedAt || now;
      const elapsed = Math.max(0, (now - startedAt) / 1000);
      if (elapsed > answerTime(r.gameType) + 2) {
        failure = { status: 409, error: 'Temps écoulé.' };
        return null;
      }
      points = computePoints(r, playerId, choiceIdx, elapsed);
      r.answers[r.currentQ][playerId] = { choice: choiceIdx, points, time: elapsed, ts: now };
      if (!r.scores) r.scores = {};
      r.scores[playerId] = (r.scores[playerId] || 0) + points;
      return r;
    });
    if (failure) return res.status(failure.status).json({ error: failure.error });
    if (!room) return res.status(404).json({ error: 'Room not found' });
    broadcastToRoom(code, 'room:update', room);
    res.json({ success: true, points, room: sanitizeRoom(room) });
  } catch (err) {
    res.status(500).json({ error: 'Failed to record answer' });
  }
});

// Événement arcade : validé et scoré côté serveur, jamais de score libre
apiRouter.post('/rooms/:code/arcade-event', async (req: Request, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const { playerId, round, event } = req.body || {};
    if (!playerId || typeof playerId !== 'string' || !event || typeof event !== 'object') {
      return res.status(400).json({ error: 'playerId et event requis' });
    }
    let failure: { status: number; error: string } | null = null;
    let gained = 0;
    const room = await updateRoom(code, (r) => {
      if (round !== undefined && Number(round) !== r.currentQ) {
        failure = { status: 409, error: 'Mauvaise manche.' };
        return null;
      }
      const result = validateArcadeEvent(r, playerId, event, Date.now());
      if ('error' in result) {
        failure = result;
        return null;
      }
      gained = result.points;
      return r;
    });
    if (failure) return res.status(failure.status).json({ error: failure.error });
    if (!room) return res.status(404).json({ error: 'Room not found' });
    broadcastToRoom(code, 'room:update', room);
    res.json({ success: true, points: gained, score: room.scores?.[playerId] || 0 });
  } catch (err) {
    res.status(500).json({ error: 'Failed to record arcade event' });
  }
});

apiRouter.post('/rooms/:code/sfx', async (req: Request, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const { sound } = req.body;
    const sfxData = { sound, ts: Date.now(), id: Math.random().toString(36).substring(2, 7) };
    const room = await updateRoom(code, (r) => {
      r.sfxTrigger = sfxData;
      return r;
    });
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

function sanitizePack(input: any, existing?: SavedGame): SavedGame | null {
  if (!input || typeof input.id !== 'string' || !input.id || input.id.length > 80) return null;
  const gameType = normalizeGameType(input.gameType);
  if (gameType !== 'blindtest' && gameType !== 'quiz') return null;
  const rawQuestions = Array.isArray(input.questions) ? input.questions.slice(0, 50) : [];
  const questions = [];
  for (const q of rawQuestions) {
    if (!q || !Array.isArray(q.choices) || q.choices.length < 2 || q.choices.length > 6 ||
        !Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.choices.length) return null;
    questions.push({
      id: typeof q.id === 'string' || typeof q.id === 'number' ? q.id : crypto.randomUUID(),
      url: String(q.url || '').slice(0, 300),
      title: String(q.title || '').slice(0, 200),
      choices: q.choices.map((c: any) => String(c).slice(0, 120)),
      answer: q.answer,
    });
  }
  if (!questions.length) return null;
  return {
    id: input.id,
    ownerUid: existing?.ownerUid,
    title: String(input.title || 'Pack sans titre').slice(0, 80),
    gameType,
    count: questions.length,
    savedAt: existing?.savedAt || Number(input.savedAt) || Date.now(),
    questions,
    theme: input.theme ? String(input.theme).slice(0, 120) : existing?.theme,
    difficulty: input.difficulty ? String(input.difficulty).slice(0, 30) : existing?.difficulty,
    source: input.source === 'generated' ? 'generated' : 'manual',
    verified: Number.isInteger(input.verified) ? Math.min(input.verified, questions.length) : existing?.verified,
    plays: existing?.plays || 0,
    bestScore: existing?.bestScore || 0,
    bestPlayer: existing?.bestPlayer || '',
    lastPlayedAt: existing?.lastPlayedAt,
    updatedAt: Date.now(),
  };
}

apiRouter.post('/saved', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const game = req.body;
    if (!game || !game.id) return res.status(400).json({ error: 'Invalid game data' });
    const existing = (await getAllSavedGames())[game.id];
    if (existing && existing.ownerUid && existing.ownerUid !== req.auth!.uid && !req.auth!.isAdmin) {
      return res.status(403).json({ error: "Cette partie appartient à un autre joueur." });
    }
    const toSave = sanitizePack(game, existing);
    if (!toSave) return res.status(400).json({ error: 'Pack invalide (blind test ou quiz, questions complètes).' });
    toSave.ownerUid = existing?.ownerUid || req.auth!.uid;
    const saved = await saveSavedGame(game.id, toSave);
    res.json(saved);
  } catch (err) {
    res.status(500).json({ error: 'Failed to save game' });
  }
});

// Renommer un pack
apiRouter.put('/saved/:id', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const id = getParam(req.params.id);
    const existing = (await getAllSavedGames())[id];
    if (!existing) return res.status(404).json({ error: 'Pack introuvable.' });
    if (existing.ownerUid !== req.auth!.uid && !req.auth!.isAdmin) {
      return res.status(403).json({ error: 'Seul le créateur peut renommer ce pack.' });
    }
    const title = String(req.body?.title || '').trim().slice(0, 80);
    if (!title) return res.status(400).json({ error: 'Titre requis.' });
    existing.title = title;
    existing.updatedAt = Date.now();
    res.json(await saveSavedGame(id, existing));
  } catch (err) {
    res.status(500).json({ error: 'Failed to rename pack' });
  }
});

// Dupliquer un pack
apiRouter.post('/saved/:id/duplicate', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const id = getParam(req.params.id);
    const existing = (await getAllSavedGames())[id];
    if (!existing) return res.status(404).json({ error: 'Pack introuvable.' });
    if (existing.ownerUid !== req.auth!.uid && !req.auth!.isAdmin) {
      return res.status(403).json({ error: 'Seul le créateur peut dupliquer ce pack.' });
    }
    const copy: SavedGame = {
      ...existing,
      id: 's' + Date.now() + Math.random().toString(36).slice(2, 7),
      ownerUid: req.auth!.uid,
      title: `${existing.title} (copie)`.slice(0, 80),
      savedAt: Date.now(),
      updatedAt: Date.now(),
      plays: 0,
      bestScore: 0,
      bestPlayer: '',
      lastPlayedAt: undefined,
      questions: (existing.questions || []).map((q) => ({ ...q, choices: [...q.choices] })),
    };
    res.json(await saveSavedGame(copy.id, copy));
  } catch (err) {
    res.status(500).json({ error: 'Failed to duplicate pack' });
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
