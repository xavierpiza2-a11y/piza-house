import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import {
  BADGE_BY_ID, BADGE_DEFINITIONS, BADGE_FAMILIES, LEVEL_TITLES_30, cleanProgression,
  evaluateBadges, levelForXp30, oldLevelForXp, xpForLevel,
} from '../src/lib/progression';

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

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-progression-'));
process.env.DATA_DIR = dataDir;
process.env.SESSION_SECRET = 'secret-progression-tests';
process.env.ADMIN_EMAIL = 'admin@exemple.com';

const baseUser = (uid: string, extra: any = {}) => ({
  uid, email: `${uid}@exemple.com`, name: uid, avatar: 'avatar_rockstar',
  xp: 0, stars: 0, unlockedAvatars: ['avatar_rockstar'], badges: [],
  stats: { games: 0, correct: 0, answered: 0, best: 0 },
  unlockedCosmetics: [], equippedCosmetics: {},
  jokers: { hint: 0, time: 0, second: 0, shield: 0, double: 0 },
  passwordHash: 'hash', ...extra,
});
fs.writeFileSync(path.join(dataDir, 'users.json'), JSON.stringify({
  u_legacy: baseUser('u_legacy', {
    xp: 5071, stars: 173, badges: ['first_game', 'score_800', 'score_950'],
    stats: { games: 31, correct: 400, answered: 600, best: 9000 },
    unlockedCosmetics: ['frame_neon'], equippedCosmetics: { frame: 'frame_neon' },
  }),
  u_rich: baseUser('u_rich', { xp: 30000, stars: 1000 }),
  u_vip: baseUser('u_vip', {
    stars: 1000,
    unlockedAvatars: ['avatar_rockstar', 'avatar_lion', 'avatar_cat', 'avatar_dog'],
  }),
  u_bingo: baseUser('u_bingo', { stars: 10 }),
}));
fs.writeFileSync(path.join(dataDir, 'rooms.json'), JSON.stringify({
  BING1: {
    title: 'Bingo fini', gameType: 'bingo_classique', hostPlays: true,
    hostId: 'uu_bingo', phase: 'scores', currentQ: 0, musicStartedAt: null,
    createdAt: Date.now(), rematchCount: 1, tvUsed: true,
    questions: [{ id: 1, url: 'x', title: 'T', choices: ['A', 'B'], answer: 0 }],
    players: {
      uu_bingo: { id: 'uu_bingo', name: 'Bingo', uid: 'u_bingo' },
      p2: { id: 'p2', name: 'Deux' }, p3: { id: 'p3', name: 'Trois' },
      p4: { id: 'p4', name: 'Quatre' },
    },
    answers: { 0: { uu_bingo: { choice: 0, time: 1.5 } } },
    scores: { uu_bingo: 500, p2: 300, p3: 200, p4: 100 },
    bingo: {
      size: 4, poolSize: 40, grids: {}, attempts: {}, announcements: [],
      milestones: { uu_bingo: { quine: true, double: true, carton: true } },
      firstMilestones: { quine: ['uu_bingo'], carton: ['uu_bingo'] },
      challenges: { c1: { label: 'Duo', playerId: 'uu_bingo', points: 50, ts: 1 } },
    },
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
const token = (uid: string) => signSessionToken(
  { uid, email: `${uid}@exemple.com`, isAdmin: false }, process.env.SESSION_SECRET,
);
afterAll(() => server.close());

describe('échelle 30 niveaux', () => {
  test('titres validés et seuils croissants', () => {
    const titles = Object.fromEntries(LEVEL_TITLES_30.map((t) => [t.lvl, t.name]));
    expect(titles[1]).toBe('Recrue');
    expect(titles[10]).toBe('As de la soirée');
    expect(titles[12]).toBe('Maître des salles');
    expect(titles[15]).toBe('Star du salon');
    expect(titles[18]).toBe('Génie musical');
    expect(titles[20]).toBe('Légende Piza-House');
    expect(titles[25]).toBe('Titan du bingo');
    expect(titles[30]).toBe('Légende de la maison');
    for (let level = 2; level <= 30; level++) {
      expect(xpForLevel(level)).toBeGreaterThan(xpForLevel(level - 1));
    }
    // Durcissement modéré du 21 décembre 2026.
    expect(xpForLevel(5)).toBe(964);
    expect(xpForLevel(10)).toBe(3531);
    expect(xpForLevel(15)).toBe(7161);
    expect(xpForLevel(20)).toBe(11673);
    expect(xpForLevel(30)).toBe(22962);
    expect(BADGE_BY_ID.veteran_10.target).toBe(15);
    expect(BADGE_BY_ID.correct_50.target).toBe(75);
    expect(BADGE_BY_ID.streak_5.target).toBe(6);
    expect(BADGE_BY_ID.fast_25.target).toBe(50);
    expect(BADGE_BY_ID.wins_5.target).toBe(8);
    expect(BADGE_BY_ID.quine_1.target).toBe(3);
    expect(BADGE_BY_ID.cosmetics_5.target).toBe(8);
    expect(BADGE_BY_ID.stars_earned_300.target).toBe(600);
  });

  test('aucun niveau perdu par rapport à l’ancienne échelle', () => {
    for (let xp = 0; xp <= 80000; xp += 137) {
      expect(levelForXp30(xp, oldLevelForXp(xp)).level)
        .toBeGreaterThanOrEqual(Math.min(30, oldLevelForXp(xp)));
    }
  });

  test('durcissement sans perte : plancher figé une fois, badges acquis conservés', () => {
    const migrated = cleanProgression(
      { levelFloor: 10, starsEarnedTotal: 300, badgeDates: {}, favoriteBadges: [], claimedLevelRewards: [] },
      5071, 173,
    );
    expect(migrated.levelFloor).toBe(14); // niveau atteint sur la 1re échelle 30
    expect(levelForXp30(5071, migrated.levelFloor).level).toBe(14);
    const again = cleanProgression(migrated, 5071, 173);
    expect(again.levelFloor).toBe(14); // idempotent, pas de remontée du plancher
    const badges = ['quine_1', 'stars_earned_300'];
    const fresh = evaluateBadges(badges, again, { quines: 1, starsEarnedTotal: 300 });
    expect(fresh).toEqual([]);
    expect(badges).toEqual(expect.arrayContaining(['quine_1', 'stars_earned_300']));
  });

  test('catalogue en 8 familles avec paliers et raretés', () => {
    expect(BADGE_FAMILIES).toHaveLength(8);
    expect(BADGE_DEFINITIONS.length).toBeGreaterThanOrEqual(30);
    for (const family of BADGE_FAMILIES) {
      expect(BADGE_DEFINITIONS.some((b) => b.family === family.id)).toBe(true);
    }
    expect(new Set(BADGE_DEFINITIONS.map((b) => b.id)).size).toBe(BADGE_DEFINITIONS.length);
  });
});

describe('migration et récompenses serveur', () => {
  test('ancien compte : rien perdu, anciens succès conservés, récompenses une fois', async () => {
    const first = await (await request('GET', '/api/auth/me', token('u_legacy'))).json();
    expect(first.user.xp).toBe(5071);
    expect(first.user.badges).toContain('score_800');
    expect(first.user.badges).toContain('score_950');
    expect(first.user.unlockedCosmetics).toContain('frame_neon');
    expect(first.user.unlockedCosmetics).toContain('frame_level10');
    expect(first.user.stars).toBe(223); // 173 + 50 du niveau 5, une seule fois
    expect(first.user.progression.levelFloor).toBe(10);
    const persisted = await (await request('PUT', '/api/users/u_legacy', token('u_legacy'), {
      favoriteBadges: ['first_game', 'score_800', 'veteran_10', 'correct_200'],
    })).json();
    expect(persisted.progression.favoriteBadges).toHaveLength(3);
    expect(persisted.progression.favoriteBadges).not.toContain('score_800');
    const again = await (await request('GET', '/api/auth/me', token('u_legacy'))).json();
    expect(again.user.stars).toBe(223);
  });

  test('niveau 30 : exclusifs et joker, achat exclusif refusé, total étoiles durable', async () => {
    const me = await (await request('GET', '/api/auth/me', token('u_rich'))).json();
    expect(me.user.stars).toBe(1050);
    expect(me.user.unlockedCosmetics).toEqual(expect.arrayContaining([
      'frame_level10', 'title_level10', 'victory_level20', 'frame_level30', 'title_level30',
    ]));
    expect(me.user.jokers.double).toBe(1);
    await request('PUT', '/api/users/u_rich', token('u_rich'), { name: 'Riche' });
    const exclusive = await request('POST', '/api/users/u_rich/buy-cosmetic', token('u_rich'), {
      itemId: 'frame_level30',
    });
    expect(exclusive.status).toBe(403); // exclusif niveau, jamais achetable
    const bought = await (await request('POST', '/api/users/u_rich/buy-cosmetic', token('u_rich'), {
      itemId: 'frame_neon',
    })).json();
    expect(bought.profile.stars).toBe(900);
    expect(bought.profile.progression.starsEarnedTotal).toBeGreaterThanOrEqual(1050);
  });

  test('Look VIP enfin attribuable au 5e avatar', async () => {
    const bought = await (await request('POST', '/api/users/u_vip/buy-avatar', token('u_vip'), {
      avatarId: 'avatar_fox',
    })).json();
    expect(bought.profile.badges).toContain('avatar_vip');
    expect(bought.profile.progression.badgeDates.avatar_vip).toBeTruthy();
  });
});

describe('statistiques durables de partie', () => {
  test('bingo, TV, revanche, grande tablée, bonus premier et idempotence', async () => {
    const first = await (await request('POST', '/api/rooms/BING1/award', token('u_bingo'), {})).json();
    expect(first.awarded).toBe(true);
    expect(first.profile.stats).toEqual(expect.objectContaining({
      games: 1, wins: 1, podiums: 1, quines: 1, doubles: 1, cartons: 1,
      firstBonuses: 2, hostedGames: 1, tvGames: 1, rematches: 1, bigGames: 1,
      fastAnswers: 1, fastUnder2: 1,
      gamesByType: { bingo_classique: 1 }, winsByType: { bingo_classique: 1 },
      cartonByType: { bingo_classique: 1 },
    }));
    // Seuils durcis : une seule partie ne débloque plus ces badges.
    for (const id of ['quine_1', 'double_1', 'carton_1', 'first_bonus_1', 'tv_1', 'rematch_1', 'players_4']) {
      expect(first.newBadges).not.toContain(id);
    }
    const xp = first.profile.xp;
    const second = await (await request('POST', '/api/rooms/BING1/award', token('u_bingo'), {})).json();
    expect(second.awarded).toBe(false);
    expect(second.profile.xp).toBe(xp);
    expect(second.profile.stats.quines).toBe(1);
  });
});
