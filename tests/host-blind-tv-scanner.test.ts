import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-host-tv-'));
process.env.DATA_DIR = dataDir;
process.env.SESSION_SECRET = 'secret-de-test-host-tv-scanner';
process.env.ADMIN_EMAIL = 'admin@exemple.com';
// Compte à rebours de départ raccourci pour les tests (voir countdown.test.ts).
process.env.PIZA_COUNTDOWN_MS = '40';
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
fs.writeFileSync(path.join(dataDir, 'rooms.json'), '{}');
fs.writeFileSync(path.join(dataDir, 'users.json'), JSON.stringify({
  u_admin: { uid: 'u_admin', name: 'Admin', email: 'admin@exemple.com', avatar: 'avatar_rockstar', xp: 0, stars: 0, unlockedAvatars: ['avatar_rockstar'], badges: [] },
  u_joueur: { uid: 'u_joueur', name: 'Joueur', email: 'joueur@exemple.com', avatar: 'avatar_rockstar', xp: 0, stars: 0, unlockedAvatars: ['avatar_rockstar'], badges: [] },
}));
fs.writeFileSync(path.join(dataDir, 'saved.json'), JSON.stringify({
  pack1: {
    id: 'pack1', ownerUid: 'u_admin', title: 'Pack test', gameType: 'blindtest',
    categoryId: 'blindtest:tubes-ultra-connus', count: 1, savedAt: 1,
    questions: [{ id: 1, url: 'https://www.deezer.com/track/1', title: 'Titre secret', choices: ['A', 'B', 'C', 'D'], answer: 1 }],
  },
}));

const express = (await import('express')).default;
const { apiRouter } = await import('../src/server/routes');
const { signSessionToken } = await import('../src/server/auth');
const app = express();
app.use(express.json());
app.use('/api', apiRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as any).port}`;
afterAll(() => server.close());
const adminHeaders = { Authorization: `Bearer ${signSessionToken({ uid: 'u_admin', email: 'admin@exemple.com', isAdmin: true }, process.env.SESSION_SECRET)}` };

function req(method: string, pathname: string, body?: any, headers: Record<string, string> = {}): Promise<{ status: number; json: () => Promise<any> }> {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : undefined;
    const r = http.request(`${base}${pathname}`, {
      method,
      headers: {
        ...(data ? { 'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(data)) } : {}),
        ...headers,
      },
    }, (res) => {
      let text = '';
      res.on('data', (c) => (text += c));
      res.on('end', () => resolve({ status: res.statusCode || 0, json: async () => JSON.parse(text) }));
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

const blindRoom = (hostPlays: boolean) => ({
  title: 'Blind hôte',
  gameType: 'blindtest',
  hostPlays,
  hostId: 'h1',
  questions: [],
  packId: 'pack1',
  phase: 'lobby',
  currentQ: 0,
  players: hostPlays ? { h1: { id: 'h1', name: 'Xavier', avatar: '🎤' } } : {},
  answers: {},
  scores: {},
  musicStartedAt: null,
  createdAt: Date.now(),
  jokersEnabled: true,
});

describe('hôte joueur au Blind Test', () => {
  test('réglage salon : animateur, joueur, puis réponse sans fuite avant révélation', async () => {
    const createdRes = await req('POST', '/api/rooms', { code: 'HOST1', room: blindRoom(false) }, adminHeaders);
    expect(createdRes.status).toBe(200);
    const created = await createdRes.json();
    expect(created.room.hostPlays).toBe(false);
    expect(created.room.players.h1).toBeUndefined();
    const hostHeaders = { 'x-host-token': created.hostToken };

    // Sans jeton hôte : refus.
    expect((await req('POST', '/api/rooms/HOST1/host-plays', {
      enabled: true,
      player: { id: 'h1', name: 'Xavier', avatar: '🎤' },
    })).status).toBe(403);

    const playingRes = await req('POST', '/api/rooms/HOST1/host-plays', {
      enabled: true,
      player: { id: 'h1', name: 'Xavier', avatar: '🎤' },
    }, hostHeaders);
    expect(playingRes.status).toBe(200);
    const playing = await playingRes.json();
    expect(playing.hostPlays).toBe(true);
    expect(playing.room.players.h1.name).toBe('Xavier');

    const animateurRes = await req('POST', '/api/rooms/HOST1/host-plays', { enabled: false }, hostHeaders);
    const animateur = await animateurRes.json();
    expect(animateur.hostPlays).toBe(false);
    expect(animateur.room.players.h1).toBeUndefined();

    await req('POST', '/api/rooms/HOST1/host-plays', {
      enabled: true,
      player: { id: 'h1', name: 'Xavier', avatar: '🎤' },
    }, hostHeaders);

    const started = await req('PUT', '/api/rooms/HOST1', {
      phase: 'music',
      currentQ: 0,
      musicStartedAt: Date.now() - 10000,
    }, hostHeaders);
    expect(started.status).toBe(200);
    await sleep(150); // compte à rebours de départ (40 ms en test) puis GO
    await req('POST', '/api/rooms/HOST1/audio-started', { round: 0 }, hostHeaders);

    // Réglage verrouillé une fois la partie lancée.
    expect((await req('POST', '/api/rooms/HOST1/host-plays', { enabled: false }, hostHeaders)).status).toBe(400);

    const answered = await req('POST', '/api/rooms/HOST1/answer', { playerId: 'h1', round: 0, choice: 1 });
    expect(answered.status).toBe(200);

    const beforeReveal = await (await req('GET', '/api/rooms/HOST1')).json();
    expect(beforeReveal.questions[0].answer).toBe(-1);
    expect(beforeReveal.questions[0].title).toBe('');
    expect(beforeReveal.answers?.[0]?.h1?.choice).toBe(-1);
    expect(beforeReveal.answers?.[0]?.h1?.points).toBe(0);
    expect(beforeReveal.scores?.h1 || 0).toBe(0);

    await req('PUT', '/api/rooms/HOST1', { phase: 'reveal' }, hostHeaders);
    const revealed = await (await req('GET', '/api/rooms/HOST1')).json();
    expect(revealed.questions[0].answer).toBe(1);
    expect(revealed.scores.h1).toBeGreaterThan(0);
  });

  test('interface : défaut « Je joue aussi », écran joueur complet, scanner sans code manuel', () => {
    const setup = fs.readFileSync('src/components/screens/SetupScreen.tsx', 'utf8');
    expect(setup).not.toContain('Je joue aussi');
    expect(setup).not.toContain('Autoriser les jokers');
    expect(setup).toContain('onLaunchCategory(cat, true, true)');
    const lobby = fs.readFileSync('src/components/screens/HostLobbyScreen.tsx', 'utf8');
    expect(lobby).toContain('Je joue aussi');
    expect(lobby).toContain('onToggleHostPlays');
    const player = fs.readFileSync('src/components/screens/PlayerGameScreen.tsx', 'utf8');
    expect(player).toContain('<JokerBar');
    expect(player).toContain('Révéler');
    expect(player).toContain('Manche suivante');
    const home = fs.readFileSync('src/components/screens/HomeScreen.tsx', 'utf8');
    expect(home).not.toContain('<QrScanner');
    expect(home).toContain('<TvConnectPanel collapsible />');
    const entry = fs.readFileSync('src/components/screens/GameEntryScreen.tsx', 'utf8');
    expect(entry).toContain('<QrScanner');
    expect(entry).toContain('Créer une salle');
    expect(entry).toContain('Rejoindre une partie');
    expect(home).not.toContain('joinCode');
    expect(home).not.toContain('Code de la salle');
    expect(home).not.toContain('Rejoindre avec un code');
  });
});

describe('écran TV persistant', () => {
  test('appairage une fois, suivi des parties, retour accueil, révocation, aucune fuite', async () => {
    const presenceId = 'presence-hote-test-0123456789abcdef0123456789abcdef';

    const pairingRes = await req('POST', '/api/tv/pairings');
    expect(pairingRes.status).toBe(200);
    const pairing = await pairingRes.json();
    expect(pairing.code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);

    const waiting = await req('GET', `/api/tv/pairings/${pairing.pairingId}/status`, undefined, {
      'x-tv-pairing-secret': pairing.pairingSecret,
    });
    expect((await waiting.json()).status).toBe('waiting');

    expect((await req('POST', '/api/tv/pairings/claim', { presenceId, code: 'ZZZZ-ZZZZ' })).status).toBe(404);
    const claimed = await req('POST', '/api/tv/pairings/claim', {
      presenceId,
      pairingId: pairing.pairingId,
      code: pairing.code,
    });
    expect(claimed.status).toBe(200);

    const pairedRes = await req('GET', `/api/tv/pairings/${pairing.pairingId}/status`, undefined, {
      'x-tv-pairing-secret': pairing.pairingSecret,
    });
    const paired = await pairedRes.json();
    expect(paired.status).toBe('paired');
    expect(paired.token).toBeTruthy();
    // Token récupérable une seule fois.
    expect((await req('GET', `/api/tv/pairings/${pairing.pairingId}/status`, undefined, {
      'x-tv-pairing-secret': pairing.pairingSecret,
    })).status).toBe(410);

    const tvHeaders = { Authorization: `Bearer ${paired.token}` };
    const idle = await (await req('GET', '/api/tv/state', undefined, tvHeaders)).json();
    expect(idle.roomCode).toBeNull();
    expect(idle.room).toBeNull();

    // Nouvelle partie Blind en cours : la TV la suit, sans fuite de réponse.
    const createdRes2 = await req('POST', '/api/rooms', { code: 'TVBL1', room: blindRoom(true) }, adminHeaders);
    expect(createdRes2.status).toBe(200);
    const created = await createdRes2.json();
    expect(created.room.questions).toHaveLength(1);
    await req('PUT', '/api/rooms/TVBL1', {
      phase: 'music',
      currentQ: 0,
      musicStartedAt: Date.now() - 10000,
    }, { 'x-host-token': created.hostToken });

    // Publier une salle exige le jeton de son hôte.
    expect((await req('POST', '/api/tv/host-presence', { presenceId, roomCode: 'TVBL1' })).status).toBe(403);
    expect((await req('POST', '/api/tv/host-presence', { presenceId, roomCode: 'TVBL1' }, {
      'x-host-token': created.hostToken,
    })).status).toBe(200);

    const onTv = await (await req('GET', '/api/tv/state', undefined, tvHeaders)).json();
    expect(onTv.roomCode).toBe('TVBL1');
    expect(onTv.room.gameType).toBe('blindtest');
    expect(onTv.room.questions[0].answer).toBe(-1);
    expect(onTv.room.questions[0].title).toBe('');

    // Changement de partie / de jeu : même TV, aucun nouvel appairage.
    const original = await (await req('POST', '/api/rooms', {
      code: 'TVOR1',
      room: {
        title: 'Original', gameType: 'bingo_original', hostPlays: true, hostId: 'h1',
        questions: [], phase: 'lobby', currentQ: 0,
        players: { h1: { id: 'h1', name: 'Xavier', avatar: '🎤' } },
        answers: {}, scores: {}, musicStartedAt: null, createdAt: Date.now(),
      },
    })).json();
    await req('POST', '/api/tv/host-presence', { presenceId, roomCode: 'TVOR1' }, {
      'x-host-token': original.hostToken,
    });
    const switched = await (await req('GET', '/api/tv/state', undefined, tvHeaders)).json();
    expect(switched.roomCode).toBe('TVOR1');
    expect(switched.room.gameType).toBe('bingo_original');

    // Retour accueil de l'hôte : état d'attente.
    await req('POST', '/api/tv/host-presence', { presenceId, roomCode: null });
    const backHome = await (await req('GET', '/api/tv/state', undefined, tvHeaders)).json();
    expect(backHome.roomCode).toBeNull();
    expect(backHome.room).toBeNull();

    // Révocation : le token TV ne vaut plus rien.
    expect((await req('POST', '/api/tv/revoke', { presenceId })).status).toBe(200);
    expect((await req('GET', '/api/tv/state', undefined, tvHeaders)).status).toBe(401);

    // Le secret de présence n'est jamais stocké en clair.
    const stored = fs.readFileSync(path.join(dataDir, 'tv-sessions.json'), 'utf8');
    expect(stored).not.toContain(presenceId);
    expect(stored).not.toContain(paired.token);
    expect(stored).not.toContain(pairing.code);
  });
});
