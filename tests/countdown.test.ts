import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';

// Compte à rebours de départ 5, 4, 3, 2, 1, GO (demande Xavier) :
// serveur source de vérité, aucune réponse ni temps de manche perdu,
// annulation hôte retour salon, tous jeux, revanche comprise.
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-countdown-'));
process.env.DATA_DIR = dataDir;
process.env.SESSION_SECRET = 'secret-test-countdown';
process.env.ADMIN_EMAIL = 'admin@exemple.com';
process.env.PIZA_COUNTDOWN_MS = '350';
process.env.PIZA_COUNTDOWN_LEAD_MS = '250';
fs.writeFileSync(path.join(dataDir, 'rooms.json'), '{}');
fs.writeFileSync(path.join(dataDir, 'users.json'), JSON.stringify({
  u_admin: { uid: 'u_admin', name: 'Admin', email: 'admin@exemple.com', avatar: 'avatar_rockstar', xp: 0, stars: 0, unlockedAvatars: ['avatar_rockstar'], badges: [] },
}));
const blindQuestions = [1, 2, 3].map((n) => ({
  id: n, url: `https://www.deezer.com/track/${n}`, title: `Titre secret ${n}`,
  choices: ['A', 'B', 'C', 'D'], answer: 1,
}));
const bingoQuestions = Array.from({ length: 40 }, (_, i) => ({
  id: i + 1, url: `https://www.deezer.com/track/${100 + i}`, title: `Titre bingo ${i + 1}`,
  choices: [`Titre bingo ${i + 1}`, 'Autre'], answer: 0,
}));
fs.writeFileSync(path.join(dataDir, 'saved.json'), JSON.stringify({
  pack1: {
    id: 'pack1', ownerUid: 'u_admin', title: 'Pack blind', gameType: 'blindtest',
    categoryId: 'blindtest:tubes-ultra-connus', count: 3, savedAt: 1, questions: blindQuestions,
  },
  packBingo: {
    id: 'packBingo', ownerUid: 'u_admin', title: 'Pack bingo', gameType: 'bingo_classique',
    categoryId: 'bingo_classique:tubes-ultra-connus', count: 40, savedAt: 1, questions: bingoQuestions,
  },
}));

const express = (await import('express')).default;
const { apiRouter } = await import('../src/server/routes');
const { signSessionToken } = await import('../src/server/auth');
const { countdownDisplay, COUNTDOWN_TOTAL_MS, COUNTDOWN_LEAD_MS, COUNTDOWN_GO_MS, COUNTDOWN_VOICE_STEPS } = await import('../src/lib/countdown');
const app = express();
app.use(express.json());
app.use('/api', apiRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as any).port}`;
afterAll(() => server.close());
const adminHeaders = { Authorization: `Bearer ${signSessionToken({ uid: 'u_admin', email: 'admin@exemple.com', isAdmin: true }, process.env.SESSION_SECRET)}` };
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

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

async function createRoom(code: string, room: any) {
  const res = await req('POST', '/api/rooms', { code, room }, adminHeaders);
  expect(res.status).toBe(200);
  const created = await res.json();
  return { hostHeaders: { 'x-host-token': created.hostToken }, room: created.room };
}

const baseRoom = (gameType: string, extra: any = {}) => ({
  title: `Test ${gameType}`, gameType, hostPlays: true, hostId: 'h1',
  questions: [], phase: 'lobby', currentQ: 0,
  players: { h1: { id: 'h1', name: 'Hôte', avatar: 'x' } },
  answers: {}, scores: {}, musicStartedAt: null, createdAt: Date.now(), jokersEnabled: true,
  ...extra,
});

async function waitPhase(code: string, phase: string, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs;
  let room: any = null;
  while (Date.now() < deadline) {
    room = await (await req('GET', `/api/rooms/${code}`)).json();
    if (room.phase === phase) return room;
    await sleep(40);
  }
  throw new Error(`Phase ${phase} jamais atteinte pour ${code} (actuelle : ${room?.phase})`);
}

describe('compte à rebours : affichage cinq… partez', () => {
  test('chaque chiffre une seconde, PARTEZ à l échéance pas avant', () => {
    expect(COUNTDOWN_TOTAL_MS).toBe(5000);
    // Régression « commence à 4 » : pendant la marge de diffusion
    // (temps restant > 5 s), l'affichage est déjà 5, jamais 4 ni vide.
    expect(COUNTDOWN_LEAD_MS).toBe(1500);
    expect(countdownDisplay(COUNTDOWN_TOTAL_MS + COUNTDOWN_LEAD_MS)).toBe(5);
    expect(countdownDisplay(5001)).toBe(5);
    expect(countdownDisplay(5000)).toBe(5);
    expect(countdownDisplay(4001)).toBe(5);
    expect(countdownDisplay(4000)).toBe(4);
    expect(countdownDisplay(3000)).toBe(3);
    expect(countdownDisplay(2000)).toBe(2);
    expect(countdownDisplay(1000)).toBe(1);
    expect(countdownDisplay(1)).toBe(1);
    // Régression décalage : plus de GO 700 ms avant la musique.
    expect(countdownDisplay(0)).toBe('GO');
    expect(countdownDisplay(-COUNTDOWN_GO_MS + 1)).toBe('GO');
    expect(countdownDisplay(-COUNTDOWN_GO_MS)).toBeNull();
  });
  test('étapes vocales cinq quatre trois deux un partez', () => {
    expect(COUNTDOWN_VOICE_STEPS.map((s) => s.sound)).toEqual(
      ['cinq', 'quatre', 'trois', 'deux', 'un', 'partez']);
    expect(COUNTDOWN_VOICE_STEPS.map((s) => s.beforeMs)).toEqual(
      [5000, 4000, 3000, 2000, 1000, 0]);
    for (const step of COUNTDOWN_VOICE_STEPS) {
      expect(fs.existsSync(`public/audio/countdown/${step.sound}.mp3`)).toBe(true);
    }
  });
});

describe('compte à rebours : serveur', () => {
  test('Blind : Démarrer pose le compte à rebours, réponse refusée, GO démarre sans temps perdu', async () => {
    const { hostHeaders } = await createRoom('CDWN1', baseRoom('blindtest', { packId: 'pack1' }));
    await req('POST', '/api/rooms/CDWN1/join', { id: 'p1', name: 'P1', avatar: 'x', guest: true });

    const started = await (await req('PUT', '/api/rooms/CDWN1', { phase: 'music', currentQ: 0 }, hostHeaders)).json();
    expect(started.phase).toBe('countdown');
    expect(started.countdownId).toBeTruthy();
    expect(started.countdownEndsAt).toBeGreaterThan(started.countdownStartedAt);
    // Régression « commence à 4 » : le début audible est dans le
    // futur proche (marge de diffusion), la durée cinq→partez reste
    // intacte, donc chaque écran reçoit l'état avant le « cinq ».
    expect(started.countdownStartedAt).toBeGreaterThan(Date.now());
    expect(started.countdownEndsAt - started.countdownStartedAt).toBe(350);
    expect(started.countdownEndsAt - Date.now()).toBeGreaterThan(350);
    expect(started.musicStartedAt).toBeNull();
    // Anti-fuite pendant le compte à rebours : ni titre, ni choix, ni réponse.
    expect(started.questions[0].title).toBe('');
    expect(started.questions[0].choices).toEqual([]);
    expect(started.questions[0].answer).toBe(-1);

    // Aucune réponse acceptée avant le GO.
    const early = await req('POST', '/api/rooms/CDWN1/answer', { playerId: 'p1', round: 0, choice: 1 });
    expect(early.status).toBe(409);

    // Impossible de sauter le compte à rebours, même en renvoyant music.
    const again = await (await req('PUT', '/api/rooms/CDWN1', { phase: 'music', currentQ: 2 }, hostHeaders)).json();
    expect(again.phase).toBe('countdown');
    expect(again.countdownId).toBe(started.countdownId);
    expect(again.currentQ).toBe(0);

    const playing = await waitPhase('CDWN1', 'music');
    expect(playing.countdownId).toBeUndefined();
    // L'horloge de manche démarre au GO, pas au clic Démarrer.
    expect(playing.musicStartedAt).toBeGreaterThanOrEqual(started.countdownEndsAt - 25);
    expect(playing.answers).toEqual({});

    await req('POST', '/api/rooms/CDWN1/audio-started', { round: 0 }, hostHeaders);
    const answered = await req('POST', '/api/rooms/CDWN1/answer', { playerId: 'p1', round: 0, choice: 1 });
    expect(answered.status).toBe(200);
  });

  test('annulation hôte : retour au salon, aucun démarrage ensuite', async () => {
    const { hostHeaders } = await createRoom('CDWN2', baseRoom('blindtest', { packId: 'pack1' }));
    const started = await (await req('PUT', '/api/rooms/CDWN2', { phase: 'music' }, hostHeaders)).json();
    expect(started.phase).toBe('countdown');

    const cancelled = await (await req('PUT', '/api/rooms/CDWN2', { phase: 'lobby' }, hostHeaders)).json();
    expect(cancelled.phase).toBe('lobby');
    expect(cancelled.countdownId).toBeUndefined();
    expect(cancelled.countdownEndsAt).toBeNull();
    expect(cancelled.musicStartedAt).toBeNull();

    await sleep(800); // au-delà de l'échéance annulée (marge + durée)
    const after = await (await req('GET', '/api/rooms/CDWN2')).json();
    expect(after.phase).toBe('lobby');

    // Arrêt de partie pendant le compte à rebours : aussi retour salon.
    await req('PUT', '/api/rooms/CDWN2', { phase: 'music' }, hostHeaders);
    const stopped = await (await req('PUT', '/api/rooms/CDWN2', { phase: 'scores' }, hostHeaders)).json();
    expect(stopped.phase).toBe('lobby');
    await sleep(600);
    expect((await (await req('GET', '/api/rooms/CDWN2')).json()).phase).toBe('lobby');
  });

  test('revanche : retour salon puis nouveau compte à rebours au Démarrer', async () => {
    const { hostHeaders } = await createRoom('CDWN3', baseRoom('blindtest', { packId: 'pack1' }));
    await req('PUT', '/api/rooms/CDWN3', { phase: 'music' }, hostHeaders);
    await waitPhase('CDWN3', 'music');
    await req('PUT', '/api/rooms/CDWN3', { phase: 'scores' }, hostHeaders);

    const rematch = await (await req('POST', '/api/rooms/CDWN3/rematch', {}, hostHeaders)).json();
    expect(rematch.phase).toBe('lobby');
    expect(rematch.countdownId).toBeUndefined();

    const restarted = await (await req('PUT', '/api/rooms/CDWN3', { phase: 'music' }, hostHeaders)).json();
    expect(restarted.phase).toBe('countdown');
    const playing = await waitPhase('CDWN3', 'music');
    expect(playing.currentQ).toBe(0);
    expect(playing.scores).toEqual({});
  });

  test('Bingo musical : grilles seulement au GO', async () => {
    const { hostHeaders } = await createRoom('CDWN4', baseRoom('bingo_classique', { packId: 'packBingo' }));
    await req('POST', '/api/rooms/CDWN4/join', { id: 'p1', name: 'P1', avatar: 'x', guest: true });
    const started = await (await req('PUT', '/api/rooms/CDWN4', { phase: 'music' }, hostHeaders)).json();
    expect(started.phase).toBe('countdown');
    const playing = await waitPhase('CDWN4', 'music');
    expect(playing.bingo.grids.h1.length).toBeGreaterThan(0);
    expect(playing.bingo.grids.p1.length).toBeGreaterThan(0);
  });

  test('Loto : premier numéro tiré seulement au GO', async () => {
    const { hostHeaders, room } = await createRoom('CDWN5', baseRoom('loto_traditionnel'));
    expect(room.bingo.drawnNumbers || []).toEqual([]);
    const started = await (await req('PUT', '/api/rooms/CDWN5', { phase: 'music' }, hostHeaders)).json();
    expect(started.phase).toBe('countdown');
    expect(started.bingo.drawnNumbers || []).toEqual([]);
    expect(started.bingo.currentNumber ?? null).toBeNull();
    const playing = await waitPhase('CDWN5', 'music');
    expect(playing.bingo.drawnNumbers).toHaveLength(1);
    expect(playing.bingo.currentNumber).toBe(playing.bingo.drawnNumbers[0]);
  });

  test('Échelle Piza : thème et capitaine seulement au GO, joueurs verrouillés', async () => {
    const { hostHeaders } = await createRoom('CDWN6', baseRoom('echelle_piza'));
    await req('POST', '/api/rooms/CDWN6/join', { id: 'p1', name: 'P1', avatar: 'x', guest: true });
    await req('POST', '/api/rooms/CDWN6/join', { id: 'p2', name: 'P2', avatar: 'x', guest: true });
    const started = await (await req('PUT', '/api/rooms/CDWN6', { phase: 'music' }, hostHeaders)).json();
    expect(started.phase).toBe('countdown');
    expect(started.echelle).toBeUndefined();
    // Nouveau joueur refusé dès le compte à rebours (manches verrouillées).
    const late = await req('POST', '/api/rooms/CDWN6/join', { id: 'p3', name: 'P3', avatar: 'x', guest: true });
    expect(late.status).toBe(409);
    const playing = await waitPhase('CDWN6', 'music');
    expect(playing.echelle.stage).toBe('briefing');
    expect(playing.echelle.captainId).toBeTruthy();
  });

  test('la phase countdown ne peut pas être posée par un client', async () => {
    const { hostHeaders } = await createRoom('CDWN7', baseRoom('blindtest', { packId: 'pack1' }));
    const res = await (await req('PUT', '/api/rooms/CDWN7', { phase: 'countdown' }, hostHeaders)).json();
    expect(res.phase).toBe('lobby');
    expect(res.countdownId).toBeUndefined();
  });
});

describe('compte à rebours : interface et son', () => {
  test('overlay téléphone mascotte + annulation, TV synchronisée, son unique', () => {
    const overlay = fs.readFileSync('src/components/CountdownOverlay.tsx', 'utf8');
    expect(overlay).toContain('Préparez-vous');
    expect(overlay).toContain('À vous de jouer');
    expect(overlay).toContain('Annuler le départ');
    expect(overlay).toContain('mascotte-saut');
    expect(overlay).toContain('useCountdownSound');
    const app = fs.readFileSync('src/App.tsx', 'utf8');
    expect(app).toContain('<CountdownOverlay');
    expect(app).toContain('handleCancelCountdown');
    const tv = fs.readFileSync('src/components/screens/TvScreen.tsx', 'utf8');
    expect(tv).toContain('<TvCountdown');
    const persistent = fs.readFileSync('src/components/PersistentTv.tsx', 'utf8');
    expect(persistent).toContain('useCountdownSound(room, listenEnabled)');
    const audio = fs.readFileSync('src/lib/audio.ts', 'utf8');
    expect(audio).toContain('playCountdownSound');
    expect(audio).toContain("'/audio/countdown/'");
    expect(fs.existsSync('public/audio/countdown/partez.mp3')).toBe(true);
    expect(fs.existsSync('public/audio/countdown/beep.mp3')).toBe(false);
    const host = fs.readFileSync('src/components/HostAudioPlayer.tsx', 'utf8');
    // Musique programmée à l échéance, sans attendre la diffusion.
    expect(host).toContain('scheduledRef');
    expect(host).toContain('endsAt - Date.now()');
    expect(host).toContain('playRound(currentQ, 650)');
    const css = fs.readFileSync('src/index.css', 'utf8');
    expect(css).toContain('.countdown-overlay');
    expect(css).toContain('.countdown-face--tv');
  });
});
