import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';

// Requêtes via http natif : un autre test remplace le fetch global.
function request(
  method: string,
  pathname: string,
  token?: string,
  body?: unknown
): Promise<{ status: number; json: () => Promise<any> }> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request(
      `${base}${pathname}`,
      {
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(payload ? { 'Content-Type': 'application/json' } : {}),
        },
      },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () =>
          resolve({ status: res.statusCode || 0, json: async () => JSON.parse(data) })
        );
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

// Base de données temporaire isolée, avant tout import du serveur
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-profile-security-'));
process.env.DATA_DIR = dataDir;
process.env.SESSION_SECRET = 'secret-test-profil';
process.env.ADMIN_EMAIL = 'admin@exemple.com';

const joueur = {
  uid: 'u_joueur',
  email: 'joueur@exemple.com',
  name: 'Joueur',
  color: '#F5C518',
  avatar: 'avatar_rockstar',
  isAdmin: false,
  xp: 10,
  stars: 300,
  unlockedAvatars: ['avatar_rockstar'],
  badges: ['first_game'],
  stats: { games: 1, correct: 4, answered: 6, best: 500 },
  passwordHash: 'hash-illisible',
  // Champs arbitraires hérités d'avant la correction : à purger, jamais renvoyés
  password: 'ancien-marqueur',
  role: 'admin',
  champLibre: 'a-purger',
};
const admin = {
  uid: 'u_admin',
  email: 'admin@exemple.com',
  name: 'Admin',
  avatar: 'avatar_rockstar',
  isAdmin: true,
  xp: 0,
  stars: 50,
  unlockedAvatars: ['avatar_rockstar'],
  badges: [],
  stats: { games: 0, correct: 0, answered: 0, best: 0 },
  passwordHash: 'hash-admin',
};
fs.writeFileSync(
  path.join(dataDir, 'users.json'),
  JSON.stringify({ u_joueur: joueur, u_admin: admin })
);

const room = {
  title: 'Partie terminée',
  gameType: 'blindtest',
  hostPlays: false,
  hostId: 'hote-test',
  questions: [
    { id: 1, url: 'https://deezer.example/track/1', title: 'Titre 1', choices: ['A', 'B'], answer: 1 },
    { id: 2, url: 'https://deezer.example/track/2', title: 'Titre 2', choices: ['C', 'D'], answer: 0 },
    { id: 3, url: 'https://deezer.example/track/3', title: 'Titre 3', choices: ['E', 'F'], answer: 2 },
  ],
  phase: 'scores',
  currentQ: 2,
  players: {
    uu_joueur: { id: 'uu_joueur', name: 'Joueur' },
    uu_autre: { id: 'uu_autre', name: 'Autre' },
  },
  answers: {
    0: { uu_joueur: { choice: 1, time: 1 } },
    1: { uu_joueur: { choice: 0, time: 4 } },
    2: { uu_joueur: { choice: 0, time: 10 } },
  },
  scores: { uu_joueur: 900, uu_autre: 100 },
  musicStartedAt: null,
  createdAt: 1700000000000,
  rematchCount: 0,
};
fs.writeFileSync(path.join(dataDir, 'rooms.json'), JSON.stringify({ FIN1: room }));

const express = (await import('express')).default;
const { apiRouter } = await import('../src/server/routes');
const { signSessionToken } = await import('../src/server/auth');

const app = express();
app.use(express.json());
app.use('/api', apiRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as any).port}`;

const adminToken = signSessionToken(
  { uid: 'u_admin', email: 'admin@exemple.com', isAdmin: true },
  process.env.SESSION_SECRET
);
const userToken = signSessionToken(
  { uid: 'u_joueur', email: 'joueur@exemple.com', isAdmin: false },
  process.env.SESSION_SECRET
);

afterAll(() => server.close());

function storedJoueur(): any {
  return JSON.parse(fs.readFileSync(path.join(dataDir, 'users.json'), 'utf-8')).u_joueur;
}

describe('PUT /api/users/:uid — liste blanche du profil', () => {
  test('auto-attribution XP/étoiles/badges/stats ignorée', async () => {
    const res = await request('PUT', '/api/users/u_joueur', userToken, {
      xp: 999999,
      stars: 9999,
      badges: ['badge-invente'],
      unlockedAvatars: ['avatar_dragon'],
      stats: { games: 999, correct: 999, answered: 999, best: 9999 },
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.xp).toBe(10);
    expect(data.stars).toBe(300);
    expect(data.badges).toEqual(['first_game']); // 300 étoiles ne suffisent plus (seuil durci à 600)
    expect(data.unlockedAvatars).toEqual(['avatar_rockstar']);
    expect(data.stats).toEqual(expect.objectContaining({ games: 1, correct: 4, answered: 6, best: 500 }));
  });

  test('champs password/role/isAdmin/email/uid sans effet, jamais stockés ni renvoyés', async () => {
    const res = await request('PUT', '/api/users/u_joueur', userToken, {
      password: 'marqueur-secret',
      passwordHash: 'hash-invente',
      role: 'admin',
      admin: true,
      isAdmin: true,
      email: 'pirate@exemple.com',
      uid: 'u_admin',
      champLibre: 'x',
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.uid).toBe('u_joueur');
    expect(data.email).toBe('joueur@exemple.com');
    expect(data.isAdmin).toBe(false);
    expect(data.password).toBeUndefined();
    expect(data.passwordHash).toBeUndefined();
    expect(data.role).toBeUndefined();
    expect(data.admin).toBeUndefined();
    expect(data.champLibre).toBeUndefined();
    const stored = storedJoueur();
    expect(stored.password).toBeUndefined();
    expect(stored.role).toBeUndefined();
    expect(stored.champLibre).toBeUndefined();
    expect(stored.passwordHash).toBe('hash-illisible');
  });

  test('modification légitime nom/couleur/avatar débloqué, ancienne photo ignorée', async () => {
    const res = await request('PUT', '/api/users/u_joueur', userToken, {
      name: '  Nouveau Nom  ',
      color: '#2ABFBF',
      avatar: 'avatar_rockstar',
      customPhoto: '/ancien/avatar.jpg',
      photoURL: 'https://example.invalid/photo.jpg',
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.name).toBe('Nouveau Nom');
    expect(data.color).toBe('#2ABFBF');
    expect(data.avatar).toBe('avatar_rockstar');
    expect(data.customPhoto).toBeUndefined();
    expect(data.photoURL).toBeUndefined();
    expect(storedJoueur().customPhoto).toBeUndefined();
    expect(storedJoueur().photoURL).toBeUndefined();
  });

  test('ancien endpoint upload photo supprimé', async () => {
    const res = await request('POST', '/api/users/u_joueur/upload-photo', userToken, {});
    expect(res.status).toBe(404);
  });

  test('valeurs invalides ou avatar non débloqué ignorés', async () => {
    const res = await request('PUT', '/api/users/u_joueur', userToken, {
      name: '',
      color: 'rouge; background:url(x)',
      avatar: 'avatar_dragon',
      customPhoto: 'javascript:alert(1)',
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.name).toBe('Nouveau Nom');
    expect(data.color).toBe('#2ABFBF');
    expect(data.avatar).toBe('avatar_rockstar');
    expect(data.customPhoto).toBeUndefined();
  });

  test('/auth/me et classement ne renvoient aucun champ arbitraire', async () => {
    const me = await (await request('GET', '/api/auth/me', userToken)).json();
    expect(me.user.password).toBeUndefined();
    expect(me.user.role).toBeUndefined();
    expect(me.user.champLibre).toBeUndefined();
    const board = await (await request('GET', '/api/leaderboard')).json();
    const entry = board.find((u: any) => u.uid === 'u_joueur');
    expect(entry.password).toBeUndefined();
    expect(entry.role).toBeUndefined();
    expect(entry.email).toBeUndefined();
  });

  test("l'admin peut toujours ajuster XP/étoiles/badges/avatars débloqués", async () => {
    const res = await request('PUT', '/api/users/u_joueur', adminToken, {
      xp: 120,
      stars: 300,
      badges: ['first_game', 'victory_1'],
      unlockedAvatars: ['avatar_rockstar'],
      password: 'ne-doit-pas-rester',
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.xp).toBe(120);
    expect(data.badges).toEqual(['first_game', 'victory_1']);
    expect(data.password).toBeUndefined();
    expect(storedJoueur().password).toBeUndefined();
    // Remise aux valeurs attendues par les tests suivants
    await request('PUT', '/api/users/u_joueur', adminToken, {
      xp: 10,
      badges: ['first_game'],
    });
  });
});

describe('Attribution de fin de partie côté serveur', () => {
  test('POST /api/rooms/:code/award calcule XP/étoiles/badges/stats depuis la partie', async () => {
    const res = await request('POST', '/api/rooms/FIN1/award', userToken, {});
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.awarded).toBe(true);
    expect(data.earned).toBe(42); // fin complète à 2 joueurs : aucun bonus de classement
    expect(data.earnedStars).toBe(3);
    expect(data.profile.xp).toBe(52);
    expect(data.profile.stars).toBe(303);
    expect(data.profile.stats).toEqual(expect.objectContaining({ games: 2, correct: 6, answered: 9, best: 900, wins: 0, podiums: 0, gamesByType: { blindtest: 1 } }));
    expect(data.profile.badges).not.toContain('victory_1');
    expect(data.profile.badges).not.toContain('score_800');
    expect(data.newBadges).not.toContain('victory_1');
  });

  test('second appel idempotent : aucune double attribution', async () => {
    const res = await request('POST', '/api/rooms/FIN1/award', userToken, {});
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.awarded).toBe(false);
    expect(data.earned).toBe(0);
    expect(data.profile.xp).toBe(52);
    expect(data.profile.stars).toBe(303);
  });
});

describe('Achat avatar côté serveur', () => {
  test('achat déduit les étoiles, débloque et équipe', async () => {
    const res = await request('POST', '/api/users/u_joueur/buy-avatar', userToken, {
      avatarId: 'avatar_lion',
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.purchased).toBe(true);
    expect(data.profile.stars).toBe(103);
    expect(data.profile.unlockedAvatars).toContain('avatar_lion');
    expect(data.profile.avatar).toBe('avatar_lion');
  });

  test('étoiles insuffisantes : refus sans changement', async () => {
    const res = await request('POST', '/api/users/u_joueur/buy-avatar', userToken, {
      avatarId: 'avatar_dragon',
    });
    expect(res.status).toBe(400);
    const me = await (await request('GET', '/api/auth/me', userToken)).json();
    expect(me.user.stars).toBe(103);
    expect(me.user.unlockedAvatars).not.toContain('avatar_dragon');
  });
});
