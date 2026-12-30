import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Rythme défi Blind Test Survie (demande Xavier) : dès que tous les
// joueurs en vie ont répondu, révélation éclair puis musique suivante
// directe, sans interlude ni commentaire. Spectateurs exclus, absence
// jusqu'au bout du temps, joker +5 s utile, aucun joker Légende.
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-survie-rythme-'));
process.env.DATA_DIR = dataDir;
process.env.SESSION_SECRET = 'secret-test-survie-rythme';
process.env.ADMIN_EMAIL = 'admin@exemple.com';
process.env.PIZA_SURVIE_REVEAL_MS = '90';

const now = Date.now();
const questions = Array.from({ length: 6 }, (_, i) => ({
  id: `q${i}`, url: `https://www.deezer.com/track/${1000 + i}`,
  title: `Titre secret ${i}`, choices: ['Bon', 'X', 'Y', 'Z'], answer: 0,
}));
function room(code: string, extra: any = {}) {
  const ids = extra.ids || ['a', 'b', 'c'];
  const difficulty = extra.difficulty || 'habitue';
  return {
    code, title: 'Survie rythme', gameType: 'blind_survie', survieDifficulty: difficulty,
    hostId: extra.hostId || 'a', hostPlays: extra.hostPlays !== false,
    phase: extra.phase || 'music', currentQ: 0, questions,
    players: Object.fromEntries(ids.map((id: string) => [id, {
      id, name: id.toUpperCase(), avatar: 'cat', color: '#fff',
      ...(extra.jokerState?.[id] ? { jokerState: extra.jokerState[id] } : {}),
    }])),
    answers: extra.answers || {}, scores: Object.fromEntries(ids.map((id: string) => [id, 0])),
    musicStartedAt: extra.musicStartedAt ?? now, audioStartedRound: 0,
    pausedAt: extra.pausedAt ?? null,
    survieRevealEndsAt: extra.survieRevealEndsAt ?? null,
    interludeComment: null, jokersEnabled: difficulty !== 'legende', createdAt: now,
    survie: {
      difficulty, startedPlayerIds: ids, lastAppliedRound: extra.lastAppliedRound ?? -1,
      lastEliminated: [], lastLifeLost: [], lastShieldSaved: [], finished: false,
      players: Object.fromEntries(ids.map((id: string) => [id, {
        alive: !(extra.eliminated || []).includes(id),
        ...(difficulty === 'habitue' ? { lives: (extra.eliminated || []).includes(id) ? 0 : 3 } : {}),
        survivedRounds: 0, correctCount: 0,
      }])),
    },
  };
}
const rooms: Record<string, any> = {
  RYTH1: room('RYTH1', { ids: ['a', 'b', 'c', 'd'], eliminated: ['d'] }),
  RYTH2: room('RYTH2', { ids: ['a'], difficulty: 'legende' }),
  RYTH3: room('RYTH3', { musicStartedAt: now - 16_000 }),
  RYTH4: room('RYTH4', {
    musicStartedAt: now - 16_000,
    answers: { 0: { a: { choice: 0, points: 100, time: 1 }, c: { choice: 0, points: 100, time: 1 } } },
    jokerState: { b: { timeRound: 0, timeBonusUntil: now + 2_600 } },
  }),
  RYTH5: room('RYTH5', {
    phase: 'reveal', lastAppliedRound: 0,
    answers: { 0: { a: { choice: 0, points: 100, time: 1 } } },
    pausedAt: now, survieRevealEndsAt: now + 300,
  }),
  RYTH6: room('RYTH6', { hostId: 'hote', hostPlays: false }),
  RYTH7: room('RYTH7', { ids: ['a'], difficulty: 'legende' }),
};
fs.writeFileSync(path.join(dataDir, 'rooms.json'), JSON.stringify(rooms));
fs.writeFileSync(path.join(dataDir, 'users.json'), '{}');
fs.writeFileSync(path.join(dataDir, 'saved.json'), '{}');

const express = (await import('express')).default;
const { apiRouter } = await import('../src/server/routes');
const app = express();
app.use(express.json());
app.use('/api', apiRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as any).port}`;
afterAll(() => server.close());
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const read = (rel: string) => readFileSync(join(import.meta.dir, '..', rel), 'utf8');

function req(method: string, pathname: string, body?: any): Promise<{ status: number; json: () => Promise<any> }> {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : undefined;
    const r = http.request(`${base}${pathname}`, {
      method,
      headers: data ? { 'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(data)) } : {},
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
const getRoom = async (code: string) => (await req('GET', `/api/rooms/${code}`)).json();
async function waitFor(code: string, pred: (r: any) => boolean, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs;
  let r: any = null;
  while (Date.now() < deadline) {
    r = await getRoom(code);
    if (pred(r)) return r;
    await sleep(30);
  }
  throw new Error(`État jamais atteint pour ${code} : phase=${r?.phase} q=${r?.currentQ}`);
}

describe('rythme défi Survie : serveur', () => {
  test('tous les survivants répondent : révélation immédiate, spectateur ignoré, musique suivante directe', async () => {
    const before = await getRoom('RYTH1');
    expect(before.phase).toBe('music');
    // Anti-fuite pendant la manche.
    expect(before.questions[0].answer).toBe(-1);
    expect(before.questions[0].title).toBe('');

    await req('POST', '/api/rooms/RYTH1/answer', { playerId: 'a', round: 0, choice: 0 });
    await req('POST', '/api/rooms/RYTH1/answer', { playerId: 'b', round: 0, choice: 1 });
    expect((await getRoom('RYTH1')).phase).toBe('music');

    const last = await (await req('POST', '/api/rooms/RYTH1/answer', { playerId: 'c', round: 0, choice: 0 })).json();
    expect(last.success).toBe(true);
    const reveal = await getRoom('RYTH1');
    expect(reveal.phase).toBe('reveal');
    expect(reveal.survieRevealEndsAt).toBeGreaterThan(Date.now());
    expect(reveal.survie.players.b.lives).toBe(2);
    expect(reveal.survie.lastLifeLost).toEqual(['b']);
    expect(reveal.questions[0].answer).toBe(0);

    const next = await waitFor('RYTH1', (r) => r.phase === 'music' && r.currentQ === 1);
    expect(next.interludeComment).toBeNull();
    expect(next.survieRevealEndsAt).toBeNull();
    expect(next.audioStartedRound).toBeNull();
  });

  test('solo Légende : bonne réponse enchaîne, erreur = révélation éclair puis scores', async () => {
    await req('POST', '/api/rooms/RYTH7/answer', { playerId: 'a', round: 0, choice: 0 });
    expect((await getRoom('RYTH7')).phase).toBe('reveal');
    await waitFor('RYTH7', (r) => r.phase === 'music' && r.currentQ === 1);

    await req('POST', '/api/rooms/RYTH2/answer', { playerId: 'a', round: 0, choice: 1 });
    const reveal = await getRoom('RYTH2');
    expect(reveal.phase).toBe('reveal');
    expect(reveal.survie.finished).toBe(true);
    expect(reveal.survie.lastEliminated).toEqual(['a']);
    const scores = await waitFor('RYTH2', (r) => r.phase === 'scores');
    expect(scores.finish.completed).toBe(true);
  });

  test('hôte animateur seulement : les joueurs en vie déclenchent la révélation', async () => {
    for (const id of ['a', 'b']) {
      await req('POST', '/api/rooms/RYTH6/answer', { playerId: id, round: 0, choice: 0 });
    }
    expect((await getRoom('RYTH6')).phase).toBe('music');
    await req('POST', '/api/rooms/RYTH6/answer', { playerId: 'c', round: 0, choice: 0 });
    expect((await getRoom('RYTH6')).phase).toBe('reveal');
    await waitFor('RYTH6', (r) => r.phase === 'music' && r.currentQ === 1);
  });

  test('absence de réponse : attente jusqu au bout du temps, puis vie perdue', async () => {
    await req('POST', '/api/rooms/RYTH3/answer', { playerId: 'a', round: 0, choice: 0 });
    await req('POST', '/api/rooms/RYTH3/answer', { playerId: 'b', round: 0, choice: 0 });
    // c absent : échéance 15 s + grâce déjà passée dans la salle semée,
    // le minuteur serveur révèle sans attendre l hôte.
    const reveal = await waitFor('RYTH3', (r) => r.phase === 'reveal' || r.currentQ === 1);
    if (reveal.phase === 'reveal') expect(reveal.survie.players.c.lives).toBe(2);
    const next = await waitFor('RYTH3', (r) => r.phase === 'music' && r.currentQ === 1);
    expect(next.survie.players.c.lives).toBe(2);
  });

  test('joker +5 secondes : prolonge le joueur concerné, sa réponse déclenche la révélation', async () => {
    // Échéance de base dépassée, extension joker encore ouverte pour b.
    await sleep(1_250);
    expect((await getRoom('RYTH4')).phase).toBe('music');
    await req('POST', '/api/rooms/RYTH4/answer', { playerId: 'b', round: 0, choice: 0 });
    expect((await getRoom('RYTH4')).phase).toBe('reveal');
    await waitFor('RYTH4', (r) => r.phase === 'music' && r.currentQ === 1);
  });

  test('pause hôte pendant la révélation éclair : aucun avancement, reprise décalée', async () => {
    await sleep(450);
    expect((await getRoom('RYTH5')).phase).toBe('reveal');
    await req('POST', '/api/rooms/RYTH5/host-ping', {});
    const next = await waitFor('RYTH5', (r) => r.phase === 'music' && r.currentQ === 1);
    expect(next.pausedAt).toBeNull();
  });
});

describe('rythme défi Survie : interface et audio', () => {
  test('aucun interlude ni commentaire entre manches, compteurs sur les joueurs en vie', () => {
    const interlude = read('src/lib/interlude.ts');
    expect(interlude).toContain("return gameType === 'blindtest' || gameType === 'quiz' || isBingoType(gameType);");
    const host = read('src/components/screens/HostGameScreen.tsx');
    expect(host).toContain('Révélation éclair, musique suivante');
    expect(host).toContain('en vie ont répondu');
    const player = read('src/components/screens/PlayerGameScreen.tsx');
    expect(player).toContain('en vie ont répondu');
    expect(player).toContain('Musique suivante…');
    const rules = read('src/lib/gameRules.ts');
    expect(rules).toContain('révélation éclair');
    expect(rules).toContain('sans interlude');
  });

  test('préchargement manche suivante hôte et TV pendant la manche, bascule à échéance', () => {
    const routes = read('src/server/routes.ts');
    expect(routes).toContain("? ['lobby', 'music', 'reveal']");
    expect(routes).toContain('resolveTvState(state, token)');
    const audio = read('src/components/HostAudioPlayer.tsx');
    expect(audio).toContain('nextAudioRef');
    expect(audio).toContain('playPreloadedNext');
    expect(audio).toContain('room.survieRevealEndsAt - Date.now()');
    expect(audio).toContain('preloadNextPreview(roomCode, tvToken)');
    const tv = read('src/components/PersistentTv.tsx');
    expect(tv).toContain('tvToken={token}');
  });
});
