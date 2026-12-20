import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';

// Requêtes via http natif : un autre test remplace le fetch global.
function get(pathname: string, token?: string): Promise<{ status: number; json: () => Promise<any> }> {
  return new Promise((resolve, reject) => {
    const req = http.get(
      `${base}${pathname}`,
      { headers: token ? { Authorization: `Bearer ${token}` } : {} },
      (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () =>
          resolve({ status: res.statusCode || 0, json: async () => JSON.parse(body) })
        );
      }
    );
    req.on('error', reject);
  });
}

// Base de données temporaire isolée, avant tout import du serveur
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-rooms-security-'));
process.env.DATA_DIR = dataDir;
process.env.SESSION_SECRET = 'secret-de-test-phase2-suffisamment-long';
process.env.ADMIN_EMAIL = 'admin@exemple.com';

const room = {
  title: 'Partie test',
  gameType: 'blindtest',
  hostPlays: false,
  hostId: 'hote-test',
  questions: [
    { id: 1, url: 'https://deezer.example/track/1', title: 'Titre secret 1', choices: ['A', 'B'], answer: 1 },
    { id: 2, url: 'https://deezer.example/track/2', title: 'Titre secret 2', choices: ['C', 'D'], answer: 0 },
  ],
  phase: 'music',
  currentQ: 0,
  players: {},
  answers: {},
  scores: {},
  musicStartedAt: Date.now(),
  createdAt: Date.now(),
};
fs.writeFileSync(path.join(dataDir, 'rooms.json'), JSON.stringify({ TEST1: room }));
fs.writeFileSync(path.join(dataDir, 'users.json'), JSON.stringify({
  u_admin: { uid: 'u_admin', name: 'Admin', email: 'admin@exemple.com', avatar: 'avatar_rockstar', xp: 0, stars: 0, unlockedAvatars: ['avatar_rockstar'], badges: [] },
  u_joueur: { uid: 'u_joueur', name: 'Joueur', email: 'joueur@exemple.com', avatar: 'avatar_rockstar', xp: 0, stars: 0, unlockedAvatars: ['avatar_rockstar'], badges: [] },
}));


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

describe('GET /api/rooms (liste des parties)', () => {
  test('refusée sans compte', async () => {
    const res = await get('/api/rooms');
    expect(res.status).toBe(401);
  });
  test('refusée pour un compte non admin', async () => {
    const res = await get('/api/rooms', userToken);
    expect(res.status).toBe(403);
  });
  test('autorisée pour l’admin (écran admin)', async () => {
    const res = await get('/api/rooms', adminToken);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Object.keys(data)).toEqual(['TEST1']);
  });
});

describe('GET /api/rooms/:code (partie par son code)', () => {
  test('accessible en invité, réponses non révélées masquées', async () => {
    const res = await get('/api/rooms/TEST1');
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.questions[0].answer).toBe(-1);
    expect(data.questions[0].title).toBe('');
    expect(data.questions[1].answer).toBe(-1);
    expect(data.questions[1].title).toBe('');
    expect(data.questions[1].url).toBe('');
    expect(data.questions[1].choices).toEqual([]);
  });
});
