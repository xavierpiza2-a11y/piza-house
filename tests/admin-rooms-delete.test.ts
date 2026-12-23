import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';

// Suppression admin des salles sans saisie de code/nom (Xavier,
// 23 décembre 2026) : confirmation simple en un tap côté interface,
// compte admin toujours exigé côté serveur, sélection multiple,
// nettoyage des parties terminées, historique conservé.
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-admin-rooms-'));
process.env.DATA_DIR = dataDir;
process.env.SESSION_SECRET = 'secret-test-admin-rooms-0123456789';
process.env.ADMIN_EMAIL = 'admin@exemple.com';

const user = (uid: string, name: string, email: string) => ({
  uid, name, email, avatar: 'avatar_rockstar', xp: 123, stars: 45,
  unlockedAvatars: ['avatar_rockstar'], badges: ['badge_test'],
  stats: { games: 7, correct: 10, answered: 12, best: 99 },
  unlockedCosmetics: [], equippedCosmetics: {},
  jokers: { hint: 0, time: 0, second: 0, shield: 0, double: 0 },
});
fs.writeFileSync(path.join(dataDir, 'users.json'), JSON.stringify({
  u_admin: user('u_admin', 'Admin', 'admin@exemple.com'),
  u_lea: user('u_lea', 'Léa', 'lea@exemple.com'),
}));
const room = (code: string, phase: string) => ({
  title: `Salle ${code}`, gameType: 'blindtest', hostId: 'h1', hostPlays: true,
  questions: [{ id: 1, url: 'https://www.deezer.com/track/1', title: 'Titre', choices: ['A', 'B'], answer: 0 }],
  phase, currentQ: 0,
  players: { h1: { id: 'h1', name: 'Hôte', avatar: 'avatar_rockstar' } },
  answers: {}, scores: { h1: 10 }, musicStartedAt: null, createdAt: 1000,
  finish: phase === 'scores' ? { reason: 'natural', completed: true, progress: 1 } : undefined,
});
fs.writeFileSync(path.join(dataDir, 'rooms.json'), JSON.stringify({
  ENCOURS: room('ENCOURS', 'music'),
  FINIE1: room('FINIE1', 'scores'),
  FINIE2: room('FINIE2', 'scores'),
  SELECT1: room('SELECT1', 'lobby'),
  SELECT2: room('SELECT2', 'scores'),
  GARDEE: room('GARDEE', 'lobby'),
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
  signSessionToken({ uid, email, isAdmin }, process.env.SESSION_SECRET);
const adminToken = token('u_admin', 'admin@exemple.com', true);
const leaToken = token('u_lea', 'lea@exemple.com');
afterAll(() => server.close());

function req(method: string, pathname: string, tok?: string, body?: any):
  Promise<{ status: number; text: string; json: () => Promise<any> }> {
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

const roomCodes = async () => Object.keys(await (await req('GET', '/api/rooms', adminToken)).json()).sort();

describe('admin salles — suppression sans saisie', () => {
  test('non-admin refusé, admin supprime une salle en cours sans corps ni code à taper', async () => {
    expect((await req('DELETE', '/api/rooms/ENCOURS')).status).toBe(403);
    expect((await req('DELETE', '/api/rooms/ENCOURS', leaToken)).status).toBe(403);
    expect((await req('POST', '/api/admin/rooms/delete', leaToken, { codes: ['SELECT1'] })).status).toBe(403);
    expect(await roomCodes()).toContain('ENCOURS');

    const res = await req('DELETE', '/api/rooms/ENCOURS', adminToken);
    expect(res.status).toBe(200);
    expect((await res.json()).success).toBe(true);
    expect(await roomCodes()).not.toContain('ENCOURS');
  });

  test('sélection multiple : finie + en cours supprimées ensemble, historique conservé', async () => {
    const res = await req('POST', '/api/admin/rooms/delete', adminToken, {
      codes: ['select1', 'SELECT2', 'INCONNUE'],
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.deleted.sort()).toEqual(['SELECT1', 'SELECT2']);
    expect(body.missing).toEqual(['INCONNUE']);
    const codes = await roomCodes();
    expect(codes).not.toContain('SELECT1');
    expect(codes).not.toContain('SELECT2');
    expect(codes).toContain('GARDEE');

    const history = await (await req('GET', '/api/admin/history', adminToken)).json();
    const entries = history.history || history.entries || history;
    expect(JSON.stringify(entries)).toContain('SELECT2');
  });

  test('nettoyage terminé uniquement : les salles en cours restent, profil intact', async () => {
    const res = await req('POST', '/api/admin/rooms/delete', adminToken, { finishedOnly: true });
    expect(res.status).toBe(200);
    expect((await res.json()).deleted.sort()).toEqual(['FINIE1', 'FINIE2']);
    expect(await roomCodes()).toEqual(['GARDEE']);

    const history = await (await req('GET', '/api/admin/history', adminToken)).json();
    const text = JSON.stringify(history);
    expect(text).toContain('FINIE1');
    expect(text).toContain('FINIE2');

    const lea = await (await req('GET', '/api/users/u_lea', adminToken)).json();
    expect(lea.xp).toBe(123);
    expect(lea.stars).toBe(45);
    expect(lea.badges).toContain('badge_test');
    expect(lea.stats.games).toBe(7);
  });

  test('interface : confirmation simple, aucun prompt de code pour les salles', () => {
    const admin = fs.readFileSync(path.join(import.meta.dir, '../src/components/screens/AdminScreen.tsx'), 'utf-8');
    const roomsBlock = admin.slice(admin.indexOf('const handleDeleteRoom'), admin.indexOf('const handleDeleteProfile'));
    expect(roomsBlock).toContain('confirm(message)');
    expect(roomsBlock).not.toContain('prompt(');
    expect(roomsBlock).not.toContain('PURGER');
    expect(admin).toContain('Supprimer la sélection');
    expect(admin).toContain('Nettoyer les parties terminées');
    const appTsx = fs.readFileSync(path.join(import.meta.dir, '../src/App.tsx'), 'utf-8');
    expect(appTsx).toContain('Cette salle a été fermée');
    expect(appTsx).toContain('forgetSession()');
  });
});
