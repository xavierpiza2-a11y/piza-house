import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';

// Régression captures Xavier du 30 décembre 2026 : Légende 3 parties
// et Débutant 0 partie affichaient les mêmes points, manches et série.
// Chaque difficulté doit filtrer points, parties, victoires, podiums,
// manches survécues et série. L'ancien total n'est repris dans une
// difficulté que s'il lui appartient forcément (une seule jouée).
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-survie-classements-'));
process.env.DATA_DIR = dataDir;
process.env.SESSION_SECRET = 'secret-test-classements-survie';
process.env.ADMIN_EMAIL = 'admin@exemple.com';

const baseUser = (uid: string, name: string, stats: any) => ({
  uid, email: `${uid}@exemple.com`, name, color: '#F5C518',
  avatar: 'avatar_rockstar', isAdmin: false, xp: 100, stars: 0,
  unlockedAvatars: ['avatar_rockstar'], badges: [], stats,
  passwordHash: 'hash-illisible',
});
const users = {
  // Cas exact des captures, avant ventilation : uniquement Légende.
  u_sole: baseUser('u_sole', 'Xavier', {
    games: 3, correct: 19, answered: 22, best: 9000,
    gamesByType: { blind_survie: 3 }, winsByType: { blind_survie: 1 },
    pointsByType: { blind_survie: 20280 }, totalPoints: 20280,
    wins: 1, podiums: 2,
    survieGames: 3, survieGamesLegende: 3,
    survieWins: 1, survieWinsLegende: 1, surviePodiums: 2,
    survieRoundsSurvived: 19, survieBestStreak: 9,
  }),
  // Historique mixte antérieur : impossible à répartir sans inventer.
  u_mixed: baseUser('u_mixed', 'Mixte', {
    games: 3, correct: 12, answered: 15, best: 400,
    gamesByType: { blind_survie: 3 }, winsByType: { blind_survie: 1 },
    pointsByType: { blind_survie: 900 }, totalPoints: 900,
    wins: 1, podiums: 1,
    survieGames: 3, survieGamesDebutant: 2, survieGamesHabitue: 1,
    survieWins: 1, survieWinsDebutant: 1, surviePodiums: 1,
    survieRoundsSurvived: 12, survieBestStreak: 4,
  }),
  // Statistiques déjà ventilées : la prochaine partie Débutant ne doit
  // toucher que Débutant et les totaux Toutes difficultés/général.
  u_split: baseUser('u_split', 'Ventilé', {
    games: 2, correct: 10, answered: 12, best: 300,
    gamesByType: { blind_survie: 2 }, winsByType: {},
    pointsByType: { blind_survie: 400 }, totalPoints: 400,
    wins: 0, podiums: 1,
    survieGames: 2, survieGamesDebutant: 1, survieGamesLegende: 1,
    survieWins: 0, surviePodiums: 1, surviePodiumsDebutant: 1,
    surviePointsDebutant: 100, surviePointsLegende: 300,
    survieRoundsSurvived: 12,
    survieRoundsSurvivedDebutant: 5, survieRoundsSurvivedLegende: 7,
    survieBestStreak: 3,
    survieBestStreakDebutant: 2, survieBestStreakLegende: 3,
    survieBestStreakPointsDebutant: 150,
  }),
  // Ordre Survie : série d'abord, puis points de la série.
  u_long: baseUser('u_long', 'Longue', {
    games: 1, gamesByType: { blind_survie: 1 }, pointsByType: { blind_survie: 100 }, totalPoints: 100,
    survieGames: 1, survieGamesLegende: 1, survieRoundsSurvived: 10, survieRoundsSurvivedLegende: 10,
    survieBestStreak: 10, survieBestStreakLegende: 10,
    survieBestStreakPoints: 100, survieBestStreakPointsLegende: 100,
  }),
  u_fast: baseUser('u_fast', 'Rapide', {
    games: 1, gamesByType: { blind_survie: 1 }, pointsByType: { blind_survie: 9000 }, totalPoints: 9000,
    survieGames: 1, survieGamesLegende: 1, survieRoundsSurvived: 9, survieRoundsSurvivedLegende: 9,
    survieBestStreak: 9, survieBestStreakLegende: 9,
    survieBestStreakPoints: 9000, survieBestStreakPointsLegende: 9000,
  }),
  u_slow: baseUser('u_slow', 'Lente', {
    games: 5, gamesByType: { blind_survie: 5 }, pointsByType: { blind_survie: 50000 }, totalPoints: 50000,
    survieGames: 5, survieGamesLegende: 5, survieWins: 5, survieWinsLegende: 5,
    survieRoundsSurvived: 99, survieRoundsSurvivedLegende: 99,
    survieBestStreak: 9, survieBestStreakLegende: 9,
    survieBestStreakPoints: 5000, survieBestStreakPointsLegende: 5000,
  }),
};
fs.writeFileSync(path.join(dataDir, 'users.json'), JSON.stringify(users));
fs.writeFileSync(path.join(dataDir, 'saved.json'), '{}');

const questions = Array.from({ length: 3 }, (_, i) => ({
  id: `q${i}`, url: `https://www.deezer.com/track/${2000 + i}`,
  title: `Titre ${i}`, choices: ['Bon', 'X', 'Y', 'Z'], answer: 0,
}));
const room = {
  code: 'SURVCL', title: 'Années 80 — Blind Test Survie',
  gameType: 'blind_survie', survieDifficulty: 'debutant',
  hostId: 'uu_split', hostPlays: true, phase: 'scores', currentQ: 2,
  questions,
  players: {
    uu_split: { id: 'uu_split', uid: 'u_split', name: 'Ventilé', avatar: 'avatar_rockstar', color: '#fff' },
    p2: { id: 'p2', name: 'Deux', avatar: 'avatar_rockstar', color: '#fff', guest: true },
    p3: { id: 'p3', name: 'Trois', avatar: 'avatar_rockstar', color: '#fff', guest: true },
  },
  answers: {
    0: { uu_split: { choice: 0, points: 100, time: 2 } },
    1: { uu_split: { choice: 0, points: 100, time: 2 } },
    2: { uu_split: { choice: 1, points: 0, time: 2 } },
  },
  scores: { uu_split: 250, p2: 100, p3: 50 },
  musicStartedAt: null, audioStartedRound: 2, createdAt: 1700000000000,
  rematchCount: 0, jokersEnabled: true,
  finish: { reason: 'natural', completed: true, progress: 3, total: 3, unit: 'rounds', finishedAt: 1700000001000 },
  survie: {
    difficulty: 'debutant', startedPlayerIds: ['uu_split', 'p2', 'p3'],
    lastAppliedRound: 2, lastEliminated: [], lastLifeLost: [], lastShieldSaved: [],
    finished: true, winnerId: 'uu_split',
    players: {
      uu_split: { alive: true, survivedRounds: 6, correctCount: 2, rank: 1 },
      p2: { alive: false, survivedRounds: 4, correctCount: 1, rank: 2 },
      p3: { alive: false, survivedRounds: 3, correctCount: 0, rank: 3 },
    },
  },
};
const room2 = JSON.parse(JSON.stringify(room));
room2.code = 'SURVC2';
room2.answers = {
  0: { uu_split: { choice: 0, points: 50, time: 2 } },
  1: { uu_split: { choice: 1, points: 0, time: 2 } },
  2: { uu_split: { choice: 1, points: 0, time: 2 } },
};
room2.scores = { uu_split: 50, p2: 100, p3: 50 };
room2.survie.players.uu_split = { alive: false, survivedRounds: 1, correctCount: 1, rank: 3 };
room2.survie.winnerId = 'p2';
fs.writeFileSync(path.join(dataDir, 'rooms.json'), JSON.stringify({ SURVCL: room, SURVC2: room2 }));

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
const board = async (game: string, difficulty?: string) =>
  (await request('GET', `/api/leaderboard?game=${game}${difficulty ? `&difficulty=${difficulty}` : ''}`)).json();
const entry = (data: any, uid: string) => data.entries.find((e: any) => e.uid === uid);

describe('classements Blind Test Survie par difficulté', () => {
  test('capture Xavier : ancienne Légende seule reprise, Débutant et Habitué absents', async () => {
    const all = await board('blind_survie');
    expect(entry(all, 'u_sole')).toMatchObject({
      points: 20280, games: 3, wins: 1, podiums: 2, roundsSurvived: 19, bestStreak: 9,
    });
    const legende = await board('blind_survie', 'legende');
    expect(entry(legende, 'u_sole')).toMatchObject({
      points: 20280, games: 3, wins: 1, podiums: 2, roundsSurvived: 19, bestStreak: 9,
    });
    // Le drapeau global peut être levé par l'autre historique mixte
    // semé ci-dessous ; l'entrée Xavier, elle, est entièrement reprise.
    for (const difficulty of ['debutant', 'habitue']) {
      const data = await board('blind_survie', difficulty);
      expect(entry(data, 'u_sole')).toBeUndefined();
    }
    const general = await board('general');
    expect(entry(general, 'u_sole')).toMatchObject({ points: 20280, games: 3, wins: 1, podiums: 2 });
  });

  test('historique mixte non ventilable : aucun total recopié dans une difficulté', async () => {
    const debutant = await board('blind_survie', 'debutant');
    expect(entry(debutant, 'u_mixed')).toMatchObject({
      points: 0, games: 2, wins: 1, podiums: 0, roundsSurvived: 0, bestStreak: 0,
    });
    expect(debutant.legacyUnallocated).toBe(true);
    const habitue = await board('blind_survie', 'habitue');
    expect(entry(habitue, 'u_mixed')).toMatchObject({
      points: 0, games: 1, wins: 0, podiums: 0, roundsSurvived: 0, bestStreak: 0,
    });
    const all = await board('blind_survie');
    expect(entry(all, 'u_mixed')).toMatchObject({
      points: 900, games: 3, wins: 1, podiums: 1, roundsSurvived: 12, bestStreak: 4,
    });
  });

  test('nouvelle partie : seule la difficulté jouée progresse, totaux cohérents', async () => {
    const token = signSessionToken(
      { uid: 'u_split', email: 'u_split@exemple.com', isAdmin: false },
      process.env.SESSION_SECRET,
    );
    const awarded = await (await request('POST', '/api/rooms/SURVCL/award', token, {})).json();
    expect(awarded.awarded).toBe(true);
    expect(awarded.profile.stats).toMatchObject({
      totalPoints: 650,
      survieGames: 3, survieGamesDebutant: 2, survieGamesLegende: 1,
      surviePointsDebutant: 350, surviePointsLegende: 300,
      surviePodiums: 2, surviePodiumsDebutant: 2,
      survieRoundsSurvived: 18,
      survieRoundsSurvivedDebutant: 11, survieRoundsSurvivedLegende: 7,
      survieBestStreak: 3,
      survieBestStreakDebutant: 2, survieBestStreakLegende: 3,
      // Série égale (2) mais points de série supérieurs : 100+100.
      survieBestStreakPointsDebutant: 200,
      survieWins: 1, survieWinsDebutant: 1,
    });
    expect(awarded.profile.stats.pointsByType.blind_survie).toBe(650);

    const debutant = await board('blind_survie', 'debutant');
    expect(entry(debutant, 'u_split')).toMatchObject({
      points: 350, games: 2, wins: 1, podiums: 2, roundsSurvived: 11, bestStreak: 2, bestStreakPoints: 200,
    });
    const legende = await board('blind_survie', 'legende');
    expect(entry(legende, 'u_split')).toMatchObject({
      points: 300, games: 1, wins: 0, podiums: 0, roundsSurvived: 7, bestStreak: 3, bestStreakPoints: null,
    });
    const all = await board('blind_survie');
    expect(entry(all, 'u_split')).toMatchObject({
      points: 650, games: 3, wins: 1, podiums: 2, roundsSurvived: 18, bestStreak: 3,
    });
    const general = await board('general');
    expect(entry(general, 'u_split')).toMatchObject({ points: 650, games: 3, wins: 1, podiums: 2 });
  });

  test('ordre Survie : meilleure série, puis points de la série, historique inconnu honnête', async () => {
    const legende = await board('blind_survie', 'legende');
    const order = legende.entries.map((e: any) => e.uid);
    // Série 10 devant, puis série 9 départagée aux points de série
    // (9000 avant 5000 malgré manches/victoires), puis série 9
    // historique sans points enregistrés (null, jamais inventés).
    expect(order.indexOf('u_long')).toBeLessThan(order.indexOf('u_fast'));
    expect(order.indexOf('u_fast')).toBeLessThan(order.indexOf('u_slow'));
    expect(order.indexOf('u_slow')).toBeLessThan(order.indexOf('u_sole'));
    expect(entry(legende, 'u_sole').bestStreakPoints).toBeNull();
    const all = await board('blind_survie');
    const allOrder = all.entries.map((e: any) => e.uid);
    expect(allOrder.indexOf('u_long')).toBeLessThan(allOrder.indexOf('u_fast'));
    expect(allOrder.indexOf('u_fast')).toBeLessThan(allOrder.indexOf('u_slow'));
  });

  test('série inférieure : le record et ses points ne sont jamais remplacés', async () => {
    const token = signSessionToken(
      { uid: 'u_split', email: 'u_split@exemple.com', isAdmin: false },
      process.env.SESSION_SECRET,
    );
    const awarded = await (await request('POST', '/api/rooms/SURVC2/award', token, {})).json();
    expect(awarded.awarded).toBe(true);
    expect(awarded.profile.stats.survieBestStreakDebutant).toBe(2);
    expect(awarded.profile.stats.survieBestStreakPointsDebutant).toBe(200);
  });
});
