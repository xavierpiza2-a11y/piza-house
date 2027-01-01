import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';

// Cadeaux admin : jokers individuels ou groupés, notification affichée
// à l'ouverture avec la session existante, sans reconnexion.
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-admin-gifts-'));
process.env.DATA_DIR = dataDir;
process.env.SESSION_SECRET = 'secret-test-cadeaux-admin';
process.env.ADMIN_EMAIL = 'admin@exemple.com';
delete process.env.ANTHROPIC_API_KEY;
delete process.env.GEMINI_API_KEY;

const user = (uid: string, name: string, email: string, extra: any = {}) => ({
  uid, name, email, avatar: 'avatar_rockstar', xp: 100, stars: 50,
  unlockedAvatars: ['avatar_rockstar'], badges: [],
  stats: { games: 3, correct: 10, answered: 20, best: 100 },
  unlockedCosmetics: [], equippedCosmetics: {}, jokers: { hint: 1 }, ...extra,
});
fs.writeFileSync(path.join(dataDir, 'users.json'), JSON.stringify({
  u_admin: user('u_admin', 'Admin', 'admin@exemple.com'),
  u_lea: user('u_lea', 'Léa', 'lea@exemple.com'),
  u_hugo: user('u_hugo', 'Hugo', 'hugo@exemple.com'),
  u_mia: user('u_mia', 'Mia', 'mia@exemple.com'),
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
const hugoToken = token('u_hugo', 'hugo@exemple.com');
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

describe('cadeaux jokers admin individuels et groupés', () => {
  test('individuel : notification en attente visible avec la session existante, acquittable une fois', async () => {
    const gift = await req('POST', '/api/admin/users/u_lea/gift', adminToken, {
      type: 'joker', itemId: 'hint', amount: 2,
      reason: 'Merci pour la soirée', confirmName: 'Léa',
    });
    expect(gift.status).toBe(200);
    const me = await (await req('GET', '/api/auth/me', leaToken)).json();
    expect(me.user.jokers.hint).toBe(3);
    expect(me.user.pendingGiftNotices).toHaveLength(1);
    expect(me.user.pendingGiftNotices[0]).toMatchObject({
      type: 'joker', itemId: 'hint', amount: 2, reason: 'Merci pour la soirée',
    });
    expect(me.user.pendingGiftNotices[0].detail).toContain('joker');
    const id = me.user.pendingGiftNotices[0].id;
    const ack = await req('POST', '/api/users/me/gift-notices/ack', leaToken, { ids: [id] });
    expect(ack.status).toBe(200);
    expect((await ack.json()).user.pendingGiftNotices).toEqual([]);
    const again = await (await req('GET', '/api/auth/me', leaToken)).json();
    expect(again.user.pendingGiftNotices).toEqual([]);
    expect(again.user.jokers.hint).toBe(3);
  });

  test('groupé : sélection, confirmation OFFRIR, journal par personne, notifications', async () => {
    const payload = {
      uids: ['u_lea', 'u_hugo', 'u_lea'], itemId: 'time', amount: 3,
      reason: 'Cadeau de soirée', confirmText: 'OFFRIR',
    };
    expect((await req('POST', '/api/admin/users/gift-jokers', leaToken, payload)).status).toBe(403);
    expect((await req('POST', '/api/admin/users/gift-jokers', adminToken, {
      ...payload, confirmText: 'oui',
    })).status).toBe(400);
    expect((await req('POST', '/api/admin/users/gift-jokers', adminToken, {
      ...payload, uids: ['u_lea', 'u_introuvable'],
    })).status).toBe(404);
    const leaBefore = await (await req('GET', '/api/auth/me', leaToken)).json();
    expect(leaBefore.user.jokers.time || 0).toBe(0);

    const res = await req('POST', '/api/admin/users/gift-jokers', adminToken, payload);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.count).toBe(2);
    expect(body.batchId).toBeTruthy();
    expect(body.recipients.map((r: any) => r.name).sort()).toEqual(['Hugo', 'Léa']);

    for (const tok of [leaToken, hugoToken]) {
      const me = await (await req('GET', '/api/auth/me', tok)).json();
      expect(me.user.jokers.time).toBe(3);
      expect(me.user.pendingGiftNotices).toHaveLength(1);
      expect(me.user.pendingGiftNotices[0]).toMatchObject({
        type: 'joker', itemId: 'time', amount: 3, batchId: body.batchId,
      });
    }
    const journal = await (await req('GET', '/api/admin/journal', adminToken)).json();
    const batch = journal.journal.filter((e: any) => e.batchId === body.batchId);
    expect(batch).toHaveLength(2);
    expect(batch.every((e: any) => e.type === 'gift-joker' && e.reason === 'Cadeau de soirée')).toBe(true);
  });

  test('autres cadeaux pertinents : étoiles, cosmétique et avatar notifiés aussi', async () => {
    for (const body of [
      { type: 'stars', amount: 25 },
      { type: 'cosmetic', itemId: 'frame_neon' },
      { type: 'avatar', itemId: 'avatar_noel_chat' },
    ]) {
      const res = await req('POST', '/api/admin/users/u_mia/gift', adminToken, {
        ...body, reason: 'Petit cadeau', confirmName: 'Mia',
      });
      expect(res.status).toBe(200);
    }
    const miaToken = token('u_mia', 'mia@exemple.com');
    const me = await (await req('GET', '/api/auth/me', miaToken)).json();
    expect(me.user.pendingGiftNotices.map((n: any) => n.type)).toEqual(['stars', 'cosmetic', 'avatar']);
  });

  test('écran : sélection groupée, confirmation, affichage au lancement et retour premier plan', () => {
    const admin = fs.readFileSync(path.join(import.meta.dir, '../src/components/screens/AdminScreen.tsx'), 'utf-8');
    const app = fs.readFileSync(path.join(import.meta.dir, '../src/App.tsx'), 'utf-8');
    const api = fs.readFileSync(path.join(import.meta.dir, '../src/lib/api.ts'), 'utf-8');
    for (const label of ['Offrir des jokers', 'Sélectionner les joueurs', 'Tout sélectionner',
      'Tape OFFRIR pour confirmer', 'Offrir à la sélection']) {
      expect(admin).toContain(label);
    }
    for (const label of ['Tu as reçu un cadeau', 'pendingGiftNotices', 'visibilitychange',
      'ackGiftNotices', 'Super, merci']) {
      expect(app + api).toContain(label);
    }
  });
});
