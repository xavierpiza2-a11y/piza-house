import { afterAll, describe, expect, test } from 'bun:test';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { historyEntryFromRoom } from '../src/lib/admin';
import { advanceOriginalAuto, initBingoState } from '../src/server/game';
import type { Room } from '../src/types';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-stopped-'));
process.env.DATA_DIR = dataDir;
process.env.SESSION_SECRET = 'secret-test-parties-arretees';
process.env.ADMIN_EMAIL = 'admin@exemple.com';
const HOST_TOKEN = 'host-token-stopped';
const hostHash = crypto.createHash('sha256').update(HOST_TOKEN).digest('hex');
const hostHeaders = { 'x-host-token': HOST_TOKEN };

const userIds = ['stop','ninety','complete3','solo','duo','bingo_stop','bingo_complete','orig_stop','orig_complete','rematch'];
const users: any = {};
for (const id of userIds) {
  users[`u_${id}`] = {
    uid: `u_${id}`, email: `${id}@exemple.com`, name: id, avatar: 'avatar_rockstar',
    xp: 0, stars: 100, unlockedAvatars: ['avatar_rockstar'], badges: [],
    stats: { games: 0, correct: 0, answered: 0, best: 0 },
    jokers: { hint: 0, time: 0, second: 0, shield: 0, double: 2 },
    passwordHash: 'hash',
  };
}
fs.writeFileSync(path.join(dataDir, 'users.json'), JSON.stringify(users));
fs.writeFileSync(path.join(dataDir, 'rooms.json'), JSON.stringify({}));

const express = (await import('express')).default;
const { apiRouter } = await import('../src/server/routes');
const { signSessionToken } = await import('../src/server/auth');
const app = express();
app.use(express.json());
app.use('/api', apiRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as any).port}`;
afterAll(() => server.close());

function request(method: string, pathname: string, token?: string, body?: unknown, headers: Record<string,string> = {}) {
  return new Promise<{ status: number; json: () => Promise<any> }>((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request(`${base}${pathname}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(payload ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
    }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => resolve({ status: res.statusCode || 0, json: async () => JSON.parse(data) }));
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}
const token = (id: string) => signSessionToken(
  { uid: `u_${id}`, email: `${id}@exemple.com`, isAdmin: false }, process.env.SESSION_SECRET!,
);
function writeRoom(code: string, room: any) {
  const file = path.join(dataDir, 'rooms.json');
  const rooms = JSON.parse(fs.readFileSync(file, 'utf-8'));
  rooms[code] = room;
  fs.writeFileSync(file, JSON.stringify(rooms));
}
function readRoom(code: string): any {
  return JSON.parse(fs.readFileSync(path.join(dataDir, 'rooms.json'), 'utf-8'))[code];
}
const questions = (n: number) => Array.from({ length: n }, (_, i) => ({
  id: i + 1, url: `https://deezer.example/${i}`, title: `Titre ${i}`,
  choices: ['A', 'B'], answer: 0,
}));
function players(id: string, count = 3) {
  const out: any = { [`uu_${id}`]: { id: `uu_${id}`, name: id, uid: `u_${id}`, avatar: 'avatar_rockstar' } };
  for (let i = 2; i <= count; i++) out[`p${i}`] = { id: `p${i}`, name: `Joueur ${i}`, guest: true, avatar: 'avatar_rockstar' };
  return out;
}
function room(id: string, partial: any = {}): any {
  return {
    title: 'Partie', gameType: 'blindtest', hostPlays: true, hostId: `uu_${id}`,
    questions: questions(20), phase: 'music', currentQ: 0,
    players: players(id), answers: {}, scores: { [`uu_${id}`]: 1000, p2: 500, p3: 100 },
    musicStartedAt: Date.now(), audioStartedRound: 0, createdAt: 1700000000000,
    rematchCount: 0, tvUsed: true, hostTokenHash: hostHash, ...partial,
  };
}
const correctAnswers = (id: string, count: number) => Object.fromEntries(
  Array.from({ length: count }, (_, i) => [i, { [`uu_${id}`]: { choice: 0, time: 10, points: 100 } }]),
);

describe('parties arrêtées avant la fin', () => {
  test('Blind Test arrêt immédiat : aucune partie, victoire, événement ou bonus', async () => {
    writeRoom('STOP1', room('stop'));
    const stopped = await (await request('PUT', '/api/rooms/STOP1', undefined, { phase: 'scores' }, hostHeaders)).json();
    expect(stopped.finish).toMatchObject({ reason: 'host_stopped', completed: false, progress: 1, total: 20 });
    const data = await (await request('POST', '/api/rooms/STOP1/award', token('stop'), {})).json();
    expect(data).toMatchObject({ awarded: true, completed: false, earned: 0, earnedStars: 0 });
    expect(data.profile.stats).toMatchObject({
      games: 0, wins: 0, podiums: 0, hostedGames: 0, tvGames: 0,
      bigGames: 0, eventGames: 0, eventWins: 0,
    });
    expect(data.newBadges).not.toContain('first_game');
    expect(data.newBadges).not.toContain('victory_1');
    const again = await (await request('POST', '/api/rooms/STOP1/award', token('stop'), {})).json();
    expect(again.awarded).toBe(false);
  });

  test('Blind Test arrêté à 90 % : actions réelles conservées, double non consommé, pas de Sans Faute', async () => {
    const r = room('ninety', {
      phase: 'reveal', currentQ: 17, answers: correctAnswers('ninety', 18),
    });
    r.players.uu_ninety.jokersUsed = ['double'];
    r.shopInternal = { players: { uu_ninety: { doubleArmed: true } } };
    writeRoom('STOP90', r);
    const stopped = await (await request('PUT', '/api/rooms/STOP90', undefined, { phase: 'scores' }, hostHeaders)).json();
    expect(stopped.finish).toMatchObject({ reason: 'host_stopped', completed: false, progress: 18, total: 20 });
    const data = await (await request('POST', '/api/rooms/STOP90/award', token('ninety'), {})).json();
    expect(data.completed).toBe(false);
    expect(data.doubleApplied).toBe(false);
    expect(data.profile.jokers.double).toBe(2);
    expect(data.profile.stats).toMatchObject({
      games: 0, correct: 18, answered: 18, wins: 0, podiums: 0, perfectGames: 0,
    });
    expect(data.earned).toBe(18 * 15); // réponses seulement, aucun bonus classement
    expect(data.earnedStars).toBe(40); // série réelle seulement
  });

  test('Blind Test fin complète à 3 joueurs : partie, victoire, podium, bonus et Sans Faute', async () => {
    writeRoom('FULL3', room('complete3', {
      phase: 'reveal', currentQ: 19, answers: correctAnswers('complete3', 10),
    }));
    const done = await (await request('PUT', '/api/rooms/FULL3', undefined, { phase: 'scores' }, hostHeaders)).json();
    expect(done.finish).toMatchObject({ reason: 'natural', completed: true, progress: 20, total: 20 });
    const data = await (await request('POST', '/api/rooms/FULL3/award', token('complete3'), {})).json();
    expect(data.completed).toBe(true);
    expect(data.profile.stats).toMatchObject({
      games: 1, wins: 1, podiums: 1, perfectGames: 1, hostedGames: 1, tvGames: 1,
    });
    expect(data.earned).toBe(10 * 15 + 50);
    expect(data.earnedStars).toBe(40 + 30);
  });

  test('fin complète à 1 et 2 joueurs : partie comptée sans victoire, podium ni bonus classement', async () => {
    for (const [id, code, count] of [['solo', 'FULL1', 1], ['duo', 'FULL2', 2]] as const) {
      writeRoom(code, room(id, {
        phase: 'reveal', currentQ: 19, players: players(id, count),
        answers: correctAnswers(id, 1),
      }));
      await request('PUT', `/api/rooms/${code}`, undefined, { phase: 'scores' }, hostHeaders);
      const data = await (await request('POST', `/api/rooms/${code}/award`, token(id), {})).json();
      expect(data.completed).toBe(true);
      expect(data.profile.stats).toMatchObject({ games: 1, wins: 0, podiums: 0 });
      expect(data.earned).toBe(15);
      expect(data.earnedStars).toBe(0);
    }
  });

  test('bingos musicaux : arrêt à 90 % non compté, fin naturelle comptée, actions bingo conservées', async () => {
    const cases = [
      ['bingo_classique', 40], ['bingo_express', 25], ['bingo_defi', 40],
    ] as const;
    for (const [gameType, total] of cases) {
      const stoppedCode = `BS${total}${gameType.length}`;
      const r = room('bingo_stop', {
        gameType, questions: questions(total), phase: 'reveal',
        currentQ: Math.ceil(total * 0.9) - 1,
      });
      initBingoState(r as Room);
      writeRoom(stoppedCode, r);
      const stopped = await (await request('PUT', `/api/rooms/${stoppedCode}`, undefined, { phase: 'scores' }, hostHeaders)).json();
      expect(stopped.finish.completed).toBe(false);
      expect(stopped.finish.progress).toBe(Math.ceil(total * 0.9));

      const fullCode = `BF${total}${gameType.length}`;
      const full = room('bingo_complete', {
        gameType, questions: questions(total), phase: 'reveal', currentQ: total - 1,
      });
      initBingoState(full as Room);
      writeRoom(fullCode, full);
      const done = await (await request('PUT', `/api/rooms/${fullCode}`, undefined, { phase: 'scores' }, hostHeaders)).json();
      expect(done.finish).toMatchObject({ reason: 'natural', completed: true, progress: total, total });
    }

    const r = room('bingo_stop', {
      gameType: 'bingo_classique', questions: questions(40), phase: 'reveal', currentQ: 35,
      answers: correctAnswers('bingo_stop', 3),
    });
    initBingoState(r as Room);
    r.bingo.milestones.uu_bingo_stop = { quine: true, double: true };
    r.bingo.firstMilestones = { quine: ['uu_bingo_stop'] };
    r.bingo.challenges = { c1: { label: 'Défi', playerId: 'uu_bingo_stop', points: 50, ts: 1 } };
    writeRoom('BSTOPA', r);
    await request('PUT', '/api/rooms/BSTOPA', undefined, { phase: 'scores' }, hostHeaders);
    const data = await (await request('POST', '/api/rooms/BSTOPA/award', token('bingo_stop'), {})).json();
    expect(data.profile.stats).toMatchObject({
      games: 0, wins: 0, quines: 1, doubles: 1, firstBonuses: 1, challengeWins: 1,
    });
  });

  test('Bingo Original : arrêt avant carton non compté, carton plein compté, 75 numéros sans carton non compté', async () => {
    const original = (id: string, drawn: number, milestones: any) => {
      const r = room(id, {
        gameType: 'bingo_original', questions: questions(75), phase: 'music',
        currentQ: drawn - 1, answers: correctAnswers(id, 2),
      });
      initBingoState(r as Room);
      r.bingo.drawnNumbers = Array.from({ length: drawn }, (_, i) => i + 1);
      r.bingo.currentNumber = drawn;
      r.bingo.milestones[`uu_${id}`] = milestones;
      return r;
    };
    writeRoom('OSTOP', original('orig_stop', 68, { quine: true, double: true }));
    const stopped = await (await request('PUT', '/api/rooms/OSTOP', undefined, { phase: 'scores' }, hostHeaders)).json();
    expect(stopped.finish).toMatchObject({
      reason: 'host_stopped', completed: false, progress: 68, total: 75, unit: 'numbers',
    });
    const stoppedAward = await (await request('POST', '/api/rooms/OSTOP/award', token('orig_stop'), {})).json();
    expect(stoppedAward.profile.stats).toMatchObject({
      games: 0, wins: 0, podiums: 0, quines: 1, doubles: 1, originalWins: 0,
    });

    writeRoom('OFULL', original('orig_complete', 60, { quine: true, double: true, carton: true }));
    const done = await (await request('PUT', '/api/rooms/OFULL', undefined, { phase: 'scores' }, hostHeaders)).json();
    expect(done.finish).toMatchObject({ reason: 'natural', completed: true, progress: 60, total: 75 });
    const doneAward = await (await request('POST', '/api/rooms/OFULL/award', token('orig_complete'), {})).json();
    expect(doneAward.profile.stats).toMatchObject({
      games: 1, wins: 1, podiums: 1, cartons: 1, originalWins: 1,
    });

    const exhausted = original('orig_stop', 75, { quine: true, double: true });
    exhausted.currentQ = 74;
    exhausted.musicStartedAt = Date.now() - 20000;
    expect(advanceOriginalAuto(exhausted as Room, Date.now(), { hostPresent: true })).toBe(true);
    expect(exhausted.finish).toMatchObject({ reason: 'natural', completed: false, progress: 75, total: 75 });
  });

  test('revanche après arrêt : marqueur effacé, fin complète ensuite comptée une fois', async () => {
    writeRoom('RMSTOP', room('rematch', { phase: 'reveal', currentQ: 2 }));
    await request('PUT', '/api/rooms/RMSTOP', undefined, { phase: 'scores' }, hostHeaders);
    const stoppedAward = await (await request('POST', '/api/rooms/RMSTOP/award', token('rematch'), {})).json();
    expect(stoppedAward.profile.stats.games).toBe(0);
    const rematch = await (await request('POST', '/api/rooms/RMSTOP/rematch', undefined, {}, hostHeaders)).json();
    expect(rematch.finish).toBeUndefined();
    expect(rematch.rematchCount).toBe(1);

    const r = readRoom('RMSTOP');
    r.phase = 'reveal'; r.currentQ = 19; r.answers = correctAnswers('rematch', 1);
    writeRoom('RMSTOP', r);
    await request('PUT', '/api/rooms/RMSTOP', undefined, { phase: 'scores' }, hostHeaders);
    const data = await (await request('POST', '/api/rooms/RMSTOP/award', token('rematch'), {})).json();
    expect(data.profile.stats).toMatchObject({ games: 1, wins: 1, rematches: 1 });
    const again = await (await request('POST', '/api/rooms/RMSTOP/award', token('rematch'), {})).json();
    expect(again.awarded).toBe(false);
    expect(again.profile.stats.games).toBe(1);
  });

  test('historique admin : raison, avancement et vainqueur seulement si victoire comptée', () => {
    const stopped = historyEntryFromRoom('STOP1', readRoom('STOP1'));
    expect(stopped).toMatchObject({
      finishReason: 'host_stopped', completed: false, progress: 1, total: 20,
    });
    expect(stopped?.winner).toBeUndefined();
    const full = historyEntryFromRoom('FULL3', readRoom('FULL3'));
    expect(full).toMatchObject({ finishReason: 'natural', completed: true, progress: 20, total: 20 });
    expect(full?.winner).toBe('complete3');
  });

  test('invité inchangé : aucune attribution sans compte', async () => {
    expect((await request('POST', '/api/rooms/FULL3/award', undefined, {})).status).toBe(401);
  });
});
