import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import {
  buildAdminQualityIssues,
  historyEntryFromRoom,
  isLikelyTestAccount,
} from '../src/lib/admin';

// Aperçu/correction de playlists, contrôle qualité, comptes, historique,
// exports et écrans TV. Serveur réel sur données temporaires, Deezer simulé.
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-admin2-'));
process.env.DATA_DIR = dataDir;
process.env.SESSION_SECRET = 'test-admin2-session-secret';
process.env.ADMIN_EMAIL = 'admin@exemple.com';
delete process.env.ANTHROPIC_API_KEY;
delete process.env.GEMINI_API_KEY;
delete process.env.GOOGLE_AI_API_KEY;

const user = (uid: string, name: string, email: string, extra: any = {}) => ({
  uid, name, email, avatar: 'avatar_rockstar', xp: 0, stars: 0,
  unlockedAvatars: ['avatar_rockstar'], badges: [],
  stats: { games: 0, correct: 0, answered: 0, best: 0 },
  unlockedCosmetics: [], equippedCosmetics: {},
  jokers: { hint: 0, time: 0, second: 0, shield: 0, double: 0 },
  ...extra,
});
fs.writeFileSync(path.join(dataDir, 'users.json'), JSON.stringify({
  u_admin: user('u_admin', 'Admin', 'admin@exemple.com'),
  u_lea: user('u_lea', 'Léa', 'lea@exemple.com', {
    stars: 100,
    stats: { games: 12, correct: 80, answered: 100, best: 900 },
    createdAt: 1700000000000,
    lastLoginAt: 1700001000000,
    passwordHash: 'hash-secret-lea',
    awardedGames: ['secret-game-marker'],
  }),
  u_test: user('u_test', 'Phase3 A', 'phase3-a@example.com'),
  u_aHVnb0BleGVtcGxlLmNvbQ: user('u_aHVnb0BleGVtcGxlLmNvbQ', 'Hugo', 'hugo@exemple.com', { passwordHash: 'hash-secret-hugo' }),
}));

const question = (trackId: number, title: string, answer: string) => ({
  id: trackId,
  url: `https://www.deezer.com/track/${trackId}`,
  title,
  choices: [answer, 'Autre A', 'Autre B', 'Autre C'],
  answer: 0,
});
const validQuestions = (base: number, count: number, yearLabel = 'Titre') =>
  Array.from({ length: count }, (_, i) =>
    question(base + i, `${yearLabel} ${base + i}`, `Artiste ${base + i}`)
  );

const qualityQuestions = validQuestions(3000, 20);
qualityQuestions[0] = question(2001, 'Titre 2001', 'Artiste 2001'); // 1995, hors années 80
qualityQuestions[1] = question(2002, 'Titre 2002', 'Artiste 2002'); // explicite
qualityQuestions[2] = question(2003, 'Titre 2003', 'Artiste 2003'); // sans extrait
qualityQuestions[3] = question(2004, 'Titre 2004', 'Artiste 2004');
qualityQuestions[4] = question(2004, 'Titre 2004', 'Artiste 2004'); // doublon

fs.writeFileSync(path.join(dataDir, 'saved.json'), JSON.stringify({
  p_detail: {
    id: 'p_detail', ownerUid: 'u_admin', title: 'Années 80 — test', gameType: 'blindtest',
    categoryId: 'blindtest:annees-80', count: 20, savedAt: 1, theme: 'Années 80',
    questions: [
      question(444, 'Titre 444', 'Artiste 444'),
      ...validQuestions(1000, 19),
    ],
  },
  p_quality: {
    id: 'p_quality', ownerUid: 'u_admin', title: 'Années 80 — qualité', gameType: 'blindtest',
    categoryId: 'blindtest:annees-80', count: 20, savedAt: 2, theme: 'Années 80',
    questions: qualityQuestions,
  },
  p_film: {
    id: 'p_film', ownerUid: 'u_admin', title: 'Films — test', gameType: 'blindtest',
    categoryId: 'blindtest:films-disney-generiques', count: 20, savedAt: 3, theme: 'Films',
    questions: [
      question(555, 'Chanson du film', 'Artiste Film'),
      ...validQuestions(4000, 19),
    ],
  },
}));

fs.writeFileSync(path.join(dataDir, 'rooms.json'), JSON.stringify({
  FIN01: {
    title: 'Soirée famille', gameType: 'blindtest', categoryId: 'blindtest:noel',
    categoryName: 'Noël', packId: 'p_noel', playlistTitle: 'Noël — 1',
    hostPlays: true, questions: validQuestions(5000, 20), phase: 'scores', currentQ: 19,
    players: {
      u1: { id: 'u1', uid: 'u_lea', name: 'Léa', avatar: 'avatar_rockstar' },
      g1: { id: 'g1', name: 'Invité', avatar: 'avatar_rockstar', guest: true },
    },
    answers: {}, scores: { u1: 900, g1: 700 }, musicStartedAt: null,
    createdAt: 1700000000000, rematchCount: 0,
  },
}));

const now = Date.now();
fs.writeFileSync(path.join(dataDir, 'tv-sessions.json'), JSON.stringify({
  pairings: {
    tvp_waiting123: {
      id: 'tvp_waiting123', codeHash: 'code-hash-secret', secretHash: 'secret-hash-secret',
      createdAt: now - 60000, expiresAt: now + 600000,
      claimedByPresenceId: null, claimedAt: null,
    },
  },
  sessions: {
    tvs_screenone1: {
      id: 'tvs_screenone1', tokenHash: 'token-hash-secret-1', presenceId: 'presence-secret-1',
      scope: 'tv:read', createdAt: now - 86400000, expiresAt: now + 86400000,
      pairedVia: 'code', lastSeenAt: now - 60000,
    },
    tvs_screentwo2: {
      id: 'tvs_screentwo2', tokenHash: 'token-hash-secret-2', presenceId: 'presence-secret-2',
      scope: 'tv:read', createdAt: now - 172800000, expiresAt: now + 86400000,
      pairedVia: 'auto', lastSeenAt: now - 120000,
    },
  },
  hostPresence: {
    'presence-secret-1': { presenceId: 'presence-secret-1', roomCode: 'FIN01', updatedAt: now - 30000 },
    'presence-secret-2': { presenceId: 'presence-secret-2', roomCode: null, updatedAt: now - 90000 },
  },
}));

// Deezer simulé : aucun appel réseau réel pendant les tests.
const originalFetch = globalThis.fetch;
globalThis.fetch = (async (input: any) => {
  const url = String(input);
  const json = (body: any) => new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
  if (url.includes('/search?')) {
    return json({ data: [{ id: 111 }, { id: 222 }, { id: 333 }] });
  }
  const match = url.match(/\/track\/(\d+)/);
  if (!match) return new Response('{}', { status: 404 });
  const id = Number(match[1]);
  const special: Record<number, any> = {
    111: { title: 'Nouveau titre', artist: 'Nouvel Artiste', preview: 'https://preview.example/111.mp3', explicit: false, year: 1986 },
    222: { title: 'Titre explicite', artist: 'Artiste Explicite', preview: 'https://preview.example/222.mp3', explicit: true, year: 1986 },
    333: { title: 'Titre sans extrait', artist: 'Artiste Muet', preview: '', explicit: false, year: 1986 },
    444: { title: 'Titre 444', artist: 'Artiste 444', preview: 'https://preview.example/444.mp3', explicit: false, year: 1985 },
    555: { title: 'Chanson du film', artist: 'Artiste Film', preview: 'https://preview.example/555.mp3', explicit: false, year: 1994 },
    2001: { title: 'Titre 2001', artist: 'Artiste 2001', preview: 'https://preview.example/2001.mp3', explicit: false, year: 1995 },
    2002: { title: 'Titre 2002', artist: 'Artiste 2002', preview: 'https://preview.example/2002.mp3', explicit: true, year: 1985 },
    2003: { title: 'Titre 2003', artist: 'Artiste 2003', preview: '', explicit: false, year: 1985 },
    2004: { title: 'Titre 2004', artist: 'Artiste 2004', preview: 'https://preview.example/2004.mp3', explicit: false, year: 1985 },
  };
  const track = special[id] || {
    title: `Titre ${id}`,
    artist: `Artiste ${id}`,
    preview: `https://preview.example/${id}.mp3`,
    explicit: false,
    year: id >= 4000 && id < 5000 ? 2001 : 1985,
  };
  return json({
    id,
    title: track.title,
    artist: { name: track.artist },
    contributors: [{ name: track.artist }],
    album: { title: `Album ${id}` },
    preview: track.preview,
    explicit_lyrics: track.explicit,
    release_date: `${track.year}-01-01`,
    rank: 500000,
  });
}) as typeof fetch;

const express = (await import('express')).default;
const { apiRouter } = await import('../src/server/routes');
const { signSessionToken, hashPassword } = await import('../src/server/auth');

// Mot de passe connu pour Hugo, pour prouver l'invalidation de session.
const usersPath = path.join(dataDir, 'users.json');
const storedUsers = JSON.parse(fs.readFileSync(usersPath, 'utf-8'));
storedUsers.u_aHVnb0BleGVtcGxlLmNvbQ.passwordHash = hashPassword('ancien-mot-de-passe');
fs.writeFileSync(usersPath, JSON.stringify(storedUsers));

const app = express();
app.use(express.json());
app.use('/api', apiRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as any).port}`;
const token = (uid: string, email: string, isAdmin = false, sv = 0) =>
  signSessionToken({ uid, email, isAdmin, sv }, process.env.SESSION_SECRET!);
const adminToken = token('u_admin', 'admin@exemple.com', true);
const leaToken = token('u_lea', 'lea@exemple.com');
afterAll(() => {
  server.close();
  globalThis.fetch = originalFetch;
});

function req(method: string, pathname: string, tok?: string, body?: any):
  Promise<{ status: number; text: string; headers: http.IncomingHttpHeaders; json: () => Promise<any> }> {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : undefined;
    const r = http.request(`${base}${pathname}`, {
      method,
      headers: {
        ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
        ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
      },
    }, (res) => {
      let b = '';
      res.on('data', (c) => { b += c; });
      res.on('end', () => resolve({
        status: res.statusCode || 0,
        text: b,
        headers: res.headers,
        json: async () => JSON.parse(b),
      }));
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

describe('aperçu et correction de playlist', () => {
  test('détail admin seulement, titres et réponses visibles', async () => {
    expect((await req('GET', '/api/admin/playlists/p_detail')).status).toBe(401);
    expect((await req('GET', '/api/admin/playlists/p_detail', leaToken)).status).toBe(403);
    const res = await req('GET', '/api/admin/playlists/p_detail', adminToken);
    expect(res.status).toBe(200);
    const detail = await res.json();
    expect(detail).toMatchObject({ title: 'Années 80 — test', categoryName: 'Années 80', count: 20 });
    expect(detail.questions).toHaveLength(20);
    expect(detail.questions[0]).toMatchObject({
      title: 'Titre 444', answerText: 'Artiste 444', trackId: '444',
    });
  });

  test('recherche Deezer admin avec extrait, explicite et date', async () => {
    expect((await req('GET', '/api/admin/deezer/search?q=nouveau', leaToken)).status).toBe(403);
    const res = await req('GET', '/api/admin/deezer/search?q=nouveau', adminToken);
    expect(res.status).toBe(200);
    const { results } = await res.json();
    expect(results).toHaveLength(3);
    expect(results[0]).toMatchObject({ id: '111', preview: expect.any(String), explicit: false, releaseDate: '1986-01-01' });
    expect(results[1].explicit).toBe(true);
    expect(results[2].preview).toBeNull();
  });

  test('remplacement refusé sans confirmation, explicite, sans extrait ou doublon', async () => {
    const url = '/api/admin/playlists/p_detail/replace-track';
    expect((await req('POST', url, leaToken, {
      index: 1, trackId: '111', answer: 'Nouvel Artiste', confirmName: 'Années 80 — test',
    })).status).toBe(403);
    expect((await req('POST', url, adminToken, {
      index: 1, trackId: '111', answer: 'Nouvel Artiste', confirmName: 'Faux',
    })).status).toBe(400);
    expect((await req('POST', url, adminToken, {
      index: 1, trackId: '222', answer: 'Artiste Explicite', confirmName: 'Années 80 — test',
    })).status).toBe(400);
    expect((await req('POST', url, adminToken, {
      index: 1, trackId: '333', answer: 'Artiste Muet', confirmName: 'Années 80 — test',
    })).status).toBe(400);
    expect((await req('POST', url, adminToken, {
      index: 1, trackId: '444', answer: 'Artiste 444', confirmName: 'Années 80 — test',
    })).status).toBe(409);
  });

  test('remplacement valide, taille conservée, correction de réponse confirmée', async () => {
    const replaced = await req('POST', '/api/admin/playlists/p_detail/replace-track', adminToken, {
      index: 1, trackId: '111', answer: 'Nouvel Artiste', confirmName: 'Années 80 — test',
    });
    expect(replaced.status).toBe(200);
    const detail = (await replaced.json()).playlist;
    expect(detail.count).toBe(20);
    expect(detail.questions).toHaveLength(20);
    expect(detail.questions[1]).toMatchObject({
      title: 'Nouveau titre', answerText: 'Nouvel Artiste', trackId: '111',
    });

    expect((await req('POST', '/api/admin/playlists/p_detail/correct-answer', adminToken, {
      index: 1, answer: 'Autre A', confirmName: 'Années 80 — test',
    })).status).toBe(409);
    const corrected = await req('POST', '/api/admin/playlists/p_detail/correct-answer', adminToken, {
      index: 1, answer: 'Nouvel Artiste et Invité', confirmName: 'Années 80 — test',
    });
    expect(corrected.status).toBe(200);
    expect((await corrected.json()).playlist.questions[1].answerText).toBe('Nouvel Artiste et Invité');
  });
});

describe('contrôle qualité', () => {
  test('helpers : hors période, explicite, extrait, doublon, film et compte test', () => {
    const metadata = new Map<string, any>([
      ['1', { id: '1', title: 'Titre 1', artist: 'Artiste 1', preview: 'x', explicit: false, releaseDate: '1995-01-01' }],
      ['2', { id: '2', title: 'Titre 2', artist: 'Artiste 2', preview: null, explicit: true, releaseDate: '1985-01-01' }],
    ]);
    const issues = buildAdminQualityIssues([{
      id: 'p', title: 'Années 80', gameType: 'blindtest',
      categoryId: 'blindtest:annees-80', categoryName: 'Années 80',
      questions: [question(1, 'Titre 1', 'Artiste 1'), question(2, 'Titre 2', 'Artiste 2'), question(2, 'Titre 2', 'Artiste 2')],
    }], metadata);
    expect(issues.some((i) => i.kind === 'outside-category')).toBe(true);
    expect(issues.some((i) => i.kind === 'explicit')).toBe(true);
    expect(issues.some((i) => i.kind === 'missing-preview')).toBe(true);
    expect(issues.some((i) => i.kind === 'duplicate')).toBe(true);
    expect(isLikelyTestAccount({ uid: 'u', name: 'Phase3 A', email: 'phase3-a@example.com' } as any)).toBe(true);
    expect(isLikelyTestAccount({ uid: 'u', name: 'Léa', email: 'lea@exemple.com' } as any)).toBe(false);
  });

  test('rapport serveur sans modification, constats reliés aux playlists', async () => {
    expect((await req('POST', '/api/admin/quality-check', leaToken, {})).status).toBe(403);
    const before = fs.readFileSync(path.join(dataDir, 'saved.json'), 'utf-8');
    const res = await req('POST', '/api/admin/quality-check', adminToken, {});
    expect(res.status).toBe(200);
    const report = await res.json();
    expect(report.playlists).toBe(3);
    expect(report.tracks).toBe(60);
    expect(report.errors).toBeGreaterThanOrEqual(4);
    expect(report.byKind['outside-category']).toBeGreaterThanOrEqual(1);
    expect(report.byKind.explicit).toBeGreaterThanOrEqual(1);
    expect(report.byKind['missing-preview']).toBeGreaterThanOrEqual(1);
    expect(report.byKind.duplicate).toBeGreaterThanOrEqual(1);
    expect(report.issues.every((issue: any) => issue.playlistId && issue.playlistTitle)).toBe(true);
    expect(fs.readFileSync(path.join(dataDir, 'saved.json'), 'utf-8')).toBe(before);
  });
});

describe('comptes admin', () => {
  test('dernière connexion, parties et compte de test exposés sans secret', async () => {
    const lea = await req('GET', '/api/users/u_lea', adminToken);
    expect(lea.status).toBe(200);
    expect(lea.text).not.toContain('hash-secret-lea');
    expect(lea.text).not.toContain('secret-game-marker');
    expect(await lea.json()).toMatchObject({
      lastLoginAt: 1700001000000,
      createdAt: 1700000000000,
      isTestAccount: false,
      stats: { games: 12 },
    });
    const testAccount = await (await req('GET', '/api/users/u_test', adminToken)).json();
    expect(testAccount.isTestAccount).toBe(true);
  });

  test('renommage confirmé et journalisé', async () => {
    expect((await req('POST', '/api/admin/users/u_lea/rename', leaToken, {
      name: 'Léa Martin', confirmName: 'Léa',
    })).status).toBe(403);
    expect((await req('POST', '/api/admin/users/u_lea/rename', adminToken, {
      name: 'Léa Martin', confirmName: 'Faux',
    })).status).toBe(400);
    const renamed = await req('POST', '/api/admin/users/u_lea/rename', adminToken, {
      name: 'Léa Martin', confirmName: 'Léa',
    });
    expect(renamed.status).toBe(200);
    expect((await renamed.json()).user.name).toBe('Léa Martin');
    const journal = await (await req('GET', '/api/admin/journal?targetUid=u_lea', adminToken)).json();
    expect(journal.journal[0]).toMatchObject({ type: 'rename', targetName: 'Léa Martin' });
  });

  test('cadeaux étoiles, joker, cosmétique, avatar avec motif et journal', async () => {
    const gift = (body: any) => req('POST', '/api/admin/users/u_lea/gift', adminToken, {
      confirmName: 'Léa Martin',
      reason: 'Compensation de test',
      ...body,
    });
    expect((await req('POST', '/api/admin/users/u_lea/gift', leaToken, {
      type: 'stars', amount: 10, confirmName: 'Léa Martin', reason: 'Test',
    })).status).toBe(403);
    expect((await gift({ type: 'stars', amount: 50, reason: '' })).status).toBe(400);
    const stars = await gift({ type: 'stars', amount: 50 });
    expect(stars.status).toBe(200);
    expect((await stars.json()).user.stars).toBe(150);
    const joker = await gift({ type: 'joker', itemId: 'hint', amount: 2 });
    expect((await joker.json()).user.jokers.hint).toBe(2);
    const cosmetic = await gift({ type: 'cosmetic', itemId: 'frame_neon' });
    expect((await cosmetic.json()).user.unlockedCosmetics).toContain('frame_neon');
    expect((await gift({ type: 'cosmetic', itemId: 'frame_neon' })).status).toBe(409);
    const avatar = await gift({ type: 'avatar', itemId: 'avatar_noel_chat' });
    expect((await avatar.json()).user.unlockedAvatars).toContain('avatar_noel_chat');

    const journal = await (await req('GET', '/api/admin/journal?targetUid=u_lea', adminToken)).json();
    expect(journal.journal.filter((entry: any) => entry.type.startsWith('gift-'))).toHaveLength(4);
    expect(journal.journal.every((entry: any) => entry.reason)).toBe(true);
    expect(JSON.stringify(journal)).not.toContain('hash-secret');
  });

  test('mot de passe temporaire, anciennes sessions invalidées, admin protégé', async () => {
    const login = await req('POST', '/api/auth/login', undefined, {
      email: 'hugo@exemple.com', password: 'ancien-mot-de-passe',
    });
    expect(login.status).toBe(200);
    const loginBody = await login.json();
    expect(loginBody.user.lastLoginAt).toBeGreaterThan(0);
    const oldToken = loginBody.token;
    expect((await req('GET', '/api/auth/me', oldToken)).status).toBe(200);

    expect((await req('POST', '/api/admin/users/u_admin/reset-password', adminToken, {
      confirmName: 'Admin', reason: 'Test',
    })).status).toBe(400);
    const reset = await req('POST', '/api/admin/users/u_aHVnb0BleGVtcGxlLmNvbQ/reset-password', adminToken, {
      confirmName: 'Hugo', reason: 'Mot de passe oublié',
    });
    expect(reset.status).toBe(200);
    const resetBody = await reset.json();
    expect(resetBody.temporaryPassword).toMatch(/^Piza-[a-f0-9]+-[a-f0-9]+$/);
    expect((await req('GET', '/api/auth/me', oldToken)).status).toBe(401);
    expect((await req('POST', '/api/auth/login', undefined, {
      email: 'hugo@exemple.com', password: 'ancien-mot-de-passe',
    })).status).toBe(401);
    const newLogin = await req('POST', '/api/auth/login', undefined, {
      email: 'hugo@exemple.com', password: resetBody.temporaryPassword,
    });
    expect(newLogin.status).toBe(200);
    const journal = await (await req('GET', '/api/admin/journal?targetUid=u_aHVnb0BleGVtcGxlLmNvbQ', adminToken)).json();
    expect(JSON.stringify(journal)).not.toContain(resetBody.temporaryPassword);
    expect(journal.journal[0].type).toBe('password-reset');
  });
});

describe('historique et exports', () => {
  test('partie terminée importée avec scores et vainqueur', async () => {
    const entry = historyEntryFromRoom('FIN01', JSON.parse(fs.readFileSync(path.join(dataDir, 'rooms.json'), 'utf-8')).FIN01);
    // Renommage admin propagé à la salle existante (cohérence profil).
    expect(entry?.winner).toBeUndefined(); // fin complète à 2 joueurs : pas de victoire comptabilisée
    expect(entry?.completed).toBe(true);
    expect((await req('GET', '/api/admin/history', leaToken)).status).toBe(403);
    const res = await req('GET', '/api/admin/history', adminToken);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.history).toHaveLength(1);
    expect(body.history[0]).toMatchObject({
      code: 'FIN01', gameType: 'blindtest', categoryName: 'Noël', completed: true,
    });
    expect(body.history[0].players).toEqual([
      expect.objectContaining({ name: 'Léa Martin', score: 900 }),
      expect.objectContaining({ name: 'Invité', score: 700, guest: true }),
    ]);
    expect(body.note).toContain('déjà purgées');
  });

  test('exports téléchargeables sans mot de passe ni secret', async () => {
    expect((await req('GET', '/api/admin/export/users', leaToken)).status).toBe(403);
    const playlists = await req('GET', '/api/admin/export/playlists', adminToken);
    expect(playlists.status).toBe(200);
    expect(playlists.headers['content-disposition']).toContain('piza-house-playlists.json');
    expect((await playlists.json()).playlists).toHaveLength(3);

    const users = await req('GET', '/api/admin/export/users', adminToken);
    expect(users.status).toBe(200);
    expect(users.headers['content-disposition']).toContain('piza-house-comptes.json');
    expect(users.text).not.toContain('passwordHash');
    expect(users.text).not.toContain('hash-secret');
    expect(users.text).not.toContain('awardedGames');
    expect(users.text).not.toContain('secret-game-marker');
    expect((await users.json()).users).toHaveLength(4);
  });
});

describe('écrans TV appairés', () => {
  test('liste datée sans secret, révocation unitaire puis globale confirmées', async () => {
    expect((await req('GET', '/api/admin/tv-screens', leaToken)).status).toBe(403);
    const list = await req('GET', '/api/admin/tv-screens', adminToken);
    expect(list.status).toBe(200);
    expect(list.text).not.toContain('token-hash-secret');
    expect(list.text).not.toContain('presence-secret');
    expect(list.text).not.toContain('code-hash-secret');
    const body = await list.json();
    expect(body.screens).toHaveLength(2);
    expect(body.screens[0]).toMatchObject({ state: 'active' });
    expect(body.screens[0].createdAt).toBeGreaterThan(0);
    expect(body.pairings).toHaveLength(1);

    const first = body.screens.find((screen: any) => screen.id === 'tvs_screenone1');
    expect((await req('DELETE', '/api/admin/tv-screens/tvs_screenone1', adminToken, {
      confirmName: 'FAUX',
    })).status).toBe(400);
    expect((await req('DELETE', '/api/admin/tv-screens/tvs_screenone1', adminToken, {
      confirmName: first.shortId,
    })).status).toBe(200);
    let after = await (await req('GET', '/api/admin/tv-screens', adminToken)).json();
    expect(after.screens).toHaveLength(1);
    expect(after.pairings).toHaveLength(1);

    expect((await req('POST', '/api/admin/tv-screens/revoke-all', adminToken, {
      confirmName: 'TOUS',
    })).status).toBe(400);
    const revoked = await req('POST', '/api/admin/tv-screens/revoke-all', adminToken, {
      confirmName: 'TOUS LES ÉCRANS',
    });
    expect(revoked.status).toBe(200);
    expect(await revoked.json()).toMatchObject({ revokedSessions: 1, revokedPairings: 1 });
    after = await (await req('GET', '/api/admin/tv-screens', adminToken)).json();
    expect(after).toEqual({ screens: [], pairings: [] });
  });
});

describe('interface', () => {
  const read = (p: string) => fs.readFileSync(path.join(import.meta.dir, '..', p), 'utf-8');

  test('onglets, aperçu, qualité, comptes, historique, exports et TV présents', () => {
    const admin = read('src/components/screens/AdminScreen.tsx');
    const playlists = read('src/components/AdminPlaylistsPanel.tsx');
    const detail = read('src/components/AdminPlaylistDetailModal.tsx');
    const quality = read('src/components/AdminQualityPanel.tsx');
    const player = read('src/components/AdminPlayerModal.tsx');
    const history = read('src/components/AdminHistoryPanel.tsx');
    const tv = read('src/components/AdminTvPanel.tsx');

    expect(admin).toContain("id: 'history'");
    expect(admin).toContain("id: 'tv'");
    expect(admin).toContain('Comptes de test possibles');
    expect(admin).toContain('Dernière connexion');
    expect(playlists).toContain('AdminQualityPanel');
    expect(playlists).toContain('Aperçu');
    expect(detail).toContain('Écouter');
    expect(detail).toContain('Remplacer le titre');
    expect(detail).toContain('Corriger la réponse');
    expect(detail).toContain('Tape exactement le nom de la playlist');
    expect(quality).toContain('Lancer le contrôle');
    expect(quality).toContain('Aucune modification automatique');
    expect(quality).toContain('Ouvrir');
    expect(player).toContain('Prénom du joueur');
    expect(player).toContain('Offrir avec motif');
    expect(player).toContain('Mot de passe temporaire');
    expect(player).toContain('Journal récent');
    expect(history).toContain('Exporter les playlists');
    expect(history).toContain('Exporter les comptes');
    expect(history).toContain('Historique des parties terminées');
    expect(tv).toContain('Écrans TV appairés');
    expect(tv).toContain('Tout déconnecter');
    for (const source of [admin, playlists, detail, quality, player, history, tv]) {
      for (const internal of ['niveau 2', 'Noël d’abord', "Noël d'abord", 'chantier', 'consigne interne']) {
        expect(source).not.toContain(internal);
      }
    }
  });
});
