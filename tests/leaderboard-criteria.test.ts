import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-classements-criteres-'));
process.env.DATA_DIR = dataDir;
process.env.SESSION_SECRET = 'secret-test-classements-criteres';
process.env.ADMIN_EMAIL = 'admin@exemple.com';

const baseUser = (uid: string, name: string, xp: number, stats: any) => ({
  uid, email: `${uid}@exemple.com`, name, color: '#F5C518',
  avatar: 'avatar_rockstar', isAdmin: false, xp, stars: 0,
  unlockedAvatars: ['avatar_rockstar'], badges: [], stats,
  passwordHash: 'hash-illisible',
});
const users = {
  // Général : niveau d'abord. XP élevée mais niveau inférieur.
  u_xp: baseUser('u_xp', 'XP', 5000, {
    games: 10, gamesByType: { blindtest: 10 }, pointsByType: { blindtest: 99999 },
    totalPoints: 99999, wins: 9, podiums: 9,
    winsByType: { blindtest: 9 }, podiumsByType: { blindtest: 9 },
    bestScoreByType: { blindtest: 100 },
  }),
  // Niveau plancher supérieur malgré XP inférieure.
  u_level: baseUser('u_level', 'Niveau', 100, {
    games: 1, gamesByType: { blindtest: 1 }, pointsByType: { blindtest: 500 },
    totalPoints: 500, wins: 0, podiums: 0,
    bestScoreByType: { blindtest: 500 },
  }),
  u_best: baseUser('u_best', 'Record', 100, {
    games: 2, gamesByType: { blindtest: 2 }, pointsByType: { blindtest: 900 },
    totalPoints: 900, wins: 1, podiums: 1,
    winsByType: { blindtest: 1 }, podiumsByType: { blindtest: 1 },
    bestScoreByType: { blindtest: 700 },
  }),
  // Historique sans meilleur score enregistré : null, pas zéro inventé.
  u_legacy: baseUser('u_legacy', 'Ancien', 100, {
    games: 20, gamesByType: { blindtest: 20 }, pointsByType: { blindtest: 50000 },
    totalPoints: 50000, wins: 20, podiums: 20,
    winsByType: { blindtest: 20 }, podiumsByType: { blindtest: 20 },
  }),
  u_zero: baseUser('u_zero', 'Zéro prouvé', 100, {
    games: 1, gamesByType: { blindtest: 1 }, pointsByType: { blindtest: 0 },
    totalPoints: 0, wins: 0, podiums: 0,
    bestScoreByType: { blindtest: 0 },
  }),
};
(users.u_level as any).progression = { levelFloor: 20 };
fs.writeFileSync(path.join(dataDir, 'users.json'), JSON.stringify(users));
fs.writeFileSync(path.join(dataDir, 'saved.json'), '{}');

const questions = Array.from({ length: 3 }, (_, i) => ({
  id: `q${i}`, url: `https://www.deezer.com/track/${3000 + i}`,
  title: `Titre ${i}`, choices: ['Bon', 'X', 'Y', 'Z'], answer: 0,
}));
const room = {
  code: 'CRIT01', title: 'Blind Test', gameType: 'blindtest',
  hostId: 'uu_best', hostPlays: true, phase: 'scores', currentQ: 2, questions,
  players: {
    uu_best: { id: 'uu_best', uid: 'u_best', name: 'Record', avatar: 'avatar_rockstar', color: '#fff' },
    p2: { id: 'p2', name: 'Deux', avatar: 'avatar_rockstar', color: '#fff', guest: true },
    p3: { id: 'p3', name: 'Trois', avatar: 'avatar_rockstar', color: '#fff', guest: true },
  },
  answers: {
    0: { uu_best: { choice: 0, points: 100, time: 2 } },
    1: { uu_best: { choice: 0, points: 100, time: 2 } },
    2: { uu_best: { choice: 1, points: 0, time: 2 } },
  },
  scores: { uu_best: 800, p2: 100, p3: 50 },
  musicStartedAt: null, audioStartedRound: 2, createdAt: 1700000000000,
  rematchCount: 0, jokersEnabled: true,
  finish: { reason: 'natural', completed: true, progress: 3, total: 3, unit: 'rounds', finishedAt: 1700000001000 },
};
const stopped = JSON.parse(JSON.stringify(room));
stopped.code = 'CRIT02';
stopped.scores = { uu_best: 9999, p2: 100, p3: 50 };
stopped.finish = { reason: 'host_stopped', completed: false, progress: 1, total: 3, unit: 'rounds', finishedAt: 1700000001000 };
fs.writeFileSync(path.join(dataDir, 'rooms.json'), JSON.stringify({ CRIT01: room, CRIT02: stopped }));

const express = (await import('express')).default;
const { apiRouter } = await import('../src/server/routes');
const { signSessionToken } = await import('../src/server/auth');
const app = express();
app.use(express.json());
app.use('/api', apiRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as any).port}`;
afterAll(() => server.close());

function request(method: string, pathname: string, token?: string, body?: unknown) {
  return new Promise<{ status: number; json: () => Promise<any> }>((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request(`${base}${pathname}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(payload ? { 'Content-Type': 'application/json' } : {}),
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
const board = async (game: string) => (await request('GET', `/api/leaderboard?game=${game}`)).json();
const entry = (data: any, uid: string) => data.entries.find((e: any) => e.uid === uid);

describe('critères de classement validés par Xavier', () => {
  test('général : niveau, puis XP, puis victoires et podiums', async () => {
    const general = await board('general');
    expect(general.entries[0].uid).toBe('u_level');
    expect(entry(general, 'u_level')).toMatchObject({ level: 20, xp: 100 });
    expect(general.entries[1].uid).toBe('u_xp');
  });

  test('jeu hors Survie : meilleur score, historique inconnu honnête', async () => {
    const blind = await board('blindtest');
    const order = blind.entries.map((e: any) => e.uid);
    expect(order.slice(0, 3)).toEqual(['u_best', 'u_level', 'u_xp']);
    expect(entry(blind, 'u_legacy').bestScore).toBeNull();
    expect(entry(blind, 'u_zero').bestScore).toBe(0);
    expect(order.indexOf('u_zero')).toBeLessThan(order.indexOf('u_legacy'));
  });

  test('partie terminée : meilleur score et podium du jeu progressent, partie arrêtée non', async () => {
    const token = signSessionToken(
      { uid: 'u_best', email: 'u_best@exemple.com', isAdmin: false },
      process.env.SESSION_SECRET,
    );
    const awarded = await (await request('POST', '/api/rooms/CRIT01/award', token, {})).json();
    expect(awarded.awarded).toBe(true);
    expect(awarded.profile.stats.bestScoreByType.blindtest).toBe(800);
    expect(awarded.profile.stats.podiumsByType.blindtest).toBe(2);

    const stoppedAward = await (await request('POST', '/api/rooms/CRIT02/award', token, {})).json();
    expect(stoppedAward.awarded).toBe(true);
    expect(stoppedAward.profile.stats.bestScoreByType.blindtest).toBe(800);
    expect(stoppedAward.profile.stats.podiumsByType.blindtest).toBe(2);
  });

  test('affichage clair et cache renouvelé', () => {
    const screen = fs.readFileSync('src/components/screens/LeaderboardScreen.tsx', 'utf8');
    expect(screen).toContain('Général · niveau d’abord, puis XP');
    expect(screen).toContain('meilleur score d’une partie terminée');
    expect(screen).toContain('meilleur score non enregistré');
    expect(screen).toContain('`Niv. ${u.level');
    expect(fs.readFileSync('public/sw.js', 'utf8')).toContain('piza-house-static-v35');
  });
});
