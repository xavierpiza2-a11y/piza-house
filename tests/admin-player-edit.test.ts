import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';

// Refonte Modifier le joueur : édition directe atomique journalisée.
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-admin-edit-'));
process.env.DATA_DIR = dataDir;
process.env.SESSION_SECRET = 'secret-test-admin-edit';
process.env.ADMIN_EMAIL = 'admin@exemple.com';
delete process.env.ANTHROPIC_API_KEY;
delete process.env.GEMINI_API_KEY;

const user = (uid: string, name: string, email: string, extra: any = {}) => ({
  uid, name, email, avatar: 'avatar_rockstar', xp: 100, stars: 50,
  unlockedAvatars: ['avatar_rockstar'], badges: [],
  stats: { games: 3, correct: 10, answered: 20, best: 100 },
  unlockedCosmetics: [], equippedCosmetics: {},
  jokers: { hint: 1 },
  ...extra,
});
fs.writeFileSync(path.join(dataDir, 'users.json'), JSON.stringify({
  u_admin: user('u_admin', 'Admin', 'admin@exemple.com'),
  u_lea: user('u_lea', 'Léa', 'lea@exemple.com'),
}));

const express = (await import('express')).default;
const { apiRouter } = await import('../src/server/routes');
const { signSessionToken } = await import('../src/server/auth');
const app = express();
app.use(express.json());
app.use('/api', apiRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as any).port}`;
const token = (uid: string, email: string, isAdmin = false) =>
  signSessionToken({ uid, email, isAdmin, sv: 0 }, process.env.SESSION_SECRET!);
const adminToken = token('u_admin', 'admin@exemple.com', true);
const leaToken = token('u_lea', 'lea@exemple.com');
afterAll(() => server.close());

function req(method: string, pathname: string, tok?: string, body?: any): Promise<any> {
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
      res.on('end', () => resolve({ status: res.statusCode || 0, text: b, json: async () => JSON.parse(b) }));
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

const expected = {
  name: 'Léa', xp: 100, stars: 50,
  unlockedAvatars: ['avatar_rockstar'], badges: [], unlockedCosmetics: [],
  jokers: { hint: 1 },
};

describe('édition directe admin atomique et journalisée', () => {
  test('refusée hors admin et sans confirmation de renommage', async () => {
    expect((await req('POST', '/api/admin/users/u_lea/edit', leaToken, {
      name: 'Léa', xp: 200, expected,
    })).status).toBe(403);
    expect((await req('POST', '/api/admin/users/u_lea/edit', adminToken, {
      name: 'Léa Martin', xp: 200, expected, confirmName: 'Faux',
    })).status).toBe(400);
  });

  test('un seul appel : prénom, XP, étoiles, inventaire, journal avant/après', async () => {
    const current = await (await req('GET', '/api/users/u_lea', adminToken)).json();
    expected.badges = current.badges;
    const res = await req('POST', '/api/admin/users/u_lea/edit', adminToken, {
      name: 'Léa Martin', xp: 600, stars: 40,
      unlockedAvatars: ['avatar_rockstar', 'avatar_noel_chat'],
      badges: [], unlockedCosmetics: ['frame_neon'],
      jokers: { hint: 3 },
      expected, confirmName: 'Léa', reason: 'Correction après soirée',
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.user).toMatchObject({ name: 'Léa Martin', xp: 600, stars: 40 });
    expect(body.user.unlockedAvatars).toContain('avatar_noel_chat');
    expect(body.user.unlockedCosmetics).toContain('frame_neon');
    expect(body.user.jokers.hint).toBe(3);
    expect(body.detail).toContain('XP 100 → 600');
    const journal = await (await req('GET', '/api/admin/journal?targetUid=u_lea', adminToken)).json();
    expect(journal.journal[0]).toMatchObject({ type: 'direct-edit', reason: 'Correction après soirée' });
    expect(journal.journal[0].detail).toContain('étoiles 50 → 40');
  });

  test('valeurs périmées refusées en 409, aucun écrasement', async () => {
    const res = await req('POST', '/api/admin/users/u_lea/edit', adminToken, {
      name: 'Léa Martin', xp: 100, expected,
    });
    expect(res.status).toBe(409);
    const lea = await (await req('GET', '/api/users/u_lea', adminToken)).json();
    expect(lea.xp).toBe(600);
  });

  test('aucun changement refusé proprement', async () => {
    const lea = await (await req('GET', '/api/users/u_lea', adminToken)).json();
    const res = await req('POST', '/api/admin/users/u_lea/edit', adminToken, {
      name: lea.name, xp: lea.xp, stars: lea.stars,
      unlockedAvatars: lea.unlockedAvatars, badges: lea.badges,
      unlockedCosmetics: lea.unlockedCosmetics, jokers: lea.jokers,
      expected: {
        name: lea.name, xp: lea.xp, stars: lea.stars,
        unlockedAvatars: lea.unlockedAvatars, badges: lea.badges,
        unlockedCosmetics: lea.unlockedCosmetics, jokers: lea.jokers,
      },
    });
    expect(res.status).toBe(400);
  });

  test('écran : accordéons, inventaire cherchable, barre fixe, plus de prompt', () => {
    const modal = fs.readFileSync(path.join(import.meta.dir, '../src/components/AdminPlayerModal.tsx'), 'utf-8');
    const app = fs.readFileSync(path.join(import.meta.dir, '../src/App.tsx'), 'utf-8');
    for (const label of ['Compte', 'XP et étoiles', 'Offrir', 'Inventaire', 'Sécurité', 'Journal',
      'Rechercher', 'changements en attente', 'Fermer sans enregistrer', 'Tout débloquer', 'Tout retirer']) {
      expect(modal).toContain(label);
    }
    expect(app).not.toContain('Renommer «');
    expect(app).toContain('editAdminUser');
  });
});
