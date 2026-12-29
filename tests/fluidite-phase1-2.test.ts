import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import zlib from 'zlib';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-fluidite-'));
process.env.DATA_DIR = dataDir;
process.env.SESSION_SECRET = 'test-fluidite-secret-1234567890';
process.env.ADMIN_EMAIL = 'admin@exemple.com';
// Compte à rebours de départ raccourci pour les tests (voir countdown.test.ts).
process.env.PIZA_COUNTDOWN_MS = '40';
fs.writeFileSync(path.join(dataDir, 'rooms.json'), '{}');
fs.writeFileSync(path.join(dataDir, 'users.json'), JSON.stringify({
  u_admin: { uid: 'u_admin', name: 'Admin', email: 'admin@exemple.com', avatar: 'avatar_rockstar', xp: 0, stars: 0, unlockedAvatars: ['avatar_rockstar'], badges: [] },
}));
const pack = {
  id: 'pack1', ownerUid: 'u_admin', title: 'Pack test', gameType: 'blindtest',
  categoryId: 'blindtest:tubes-ultra-connus', count: 3, savedAt: 1,
  questions: [1, 2, 3].map((n) => ({
    id: n, url: `https://www.deezer.com/track/${n}`, title: `Titre secret ${n}`,
    choices: ['A', 'B', 'C', 'D'], answer: 1,
  })),
};
fs.writeFileSync(path.join(dataDir, 'saved.json'), JSON.stringify({ pack1: pack }));

const express = (await import('express')).default;
const { apiRouter } = await import('../src/server/routes');
const { signSessionToken, clientIp } = await import('../src/server/auth');
const { gzipCompression } = await import('../src/server/httpCompression');
const { diffRoomPatch, applyRoomPatch } = await import('../src/lib/realtimePatch');
const { updateHostPresence, emptyTvPairingState } = await import('../src/server/tvPairing');
const db = await import('../src/server/db');

const app = express();
app.set('trust proxy', 'loopback');
app.use(gzipCompression);
app.use(express.json());
app.get('/gros-texte', (_req, res) => res.type('text/plain').send('piza-house '.repeat(500)));
app.use('/api', apiRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as any).port}`;
afterAll(() => server.close());
const adminHeaders = { Authorization: `Bearer ${signSessionToken({ uid: 'u_admin', email: 'admin@exemple.com', isAdmin: true }, process.env.SESSION_SECRET)}` };
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function req(method: string, pathname: string, body?: any, headers: Record<string, string> = {}): Promise<{ status: number; headers: http.IncomingHttpHeaders; text: string; json: () => Promise<any> }> {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : undefined;
    const r = http.request(`${base}${pathname}`, {
      method,
      headers: {
        ...(data ? { 'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(data)) } : {}),
        ...headers,
      },
    }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks);
        const text = res.headers['content-encoding'] === 'gzip'
          ? zlib.gunzipSync(raw).toString('utf8')
          : raw.toString('utf8');
        resolve({ status: res.statusCode || 0, headers: res.headers, text, json: async () => JSON.parse(text) });
      });
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

interface SseEvent { event: string; data: any; bytes: number }
function sseClient(code: string) {
  const events: SseEvent[] = [];
  let buffer = '';
  const request = http.get(`${base}/api/rooms/${code}/stream`, (res) => {
    res.setEncoding('utf8');
    res.on('data', (chunk) => {
      buffer += chunk;
      let index;
      while ((index = buffer.indexOf('\n\n')) >= 0) {
        const raw = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        const event = /^event: (.+)$/m.exec(raw)?.[1];
        const data = /^data: (.+)$/m.exec(raw)?.[1];
        if (event && data) {
          try { events.push({ event, data: JSON.parse(data), bytes: Buffer.byteLength(raw) }); } catch { /* keepalive */ }
        }
      }
    });
  });
  return { events, close: () => request.destroy() };
}

const blindRoom = () => ({
  title: 'Blind fluidité', gameType: 'blindtest', hostPlays: true, hostId: 'h1',
  questions: [], packId: 'pack1', phase: 'lobby', currentQ: 0,
  players: { h1: { id: 'h1', name: 'Hôte', avatar: 'x' } },
  answers: {}, scores: {}, musicStartedAt: null, createdAt: Date.now(), jokersEnabled: true,
});

describe('phase 1 : IP, compression, présence, cache', () => {
  test('clientIp normalise IPv4 mappée', () => {
    expect(clientIp({ ip: '::ffff:192.0.2.10', socket: {} } as any)).toBe('192.0.2.10');
  });

  test('compression gzip hors SSE, contenu intact', async () => {
    const res = await req('GET', '/gros-texte', undefined, { 'Accept-Encoding': 'gzip' });
    expect(res.headers['content-encoding']).toBe('gzip');
    expect(res.text).toBe('piza-house '.repeat(500));
  });

  test('présence hôte inchangée : aucun nouvel état à écrire pendant 30 s', () => {
    const first = updateHostPresence(emptyTvPairingState(), 'presence-1', 'ABCD', { now: 1000 });
    const second = updateHostPresence(first.state, 'presence-1', 'ABCD', { now: 5000 });
    expect(second.state).toEqual(first.state);
    expect(second.presence.updatedAt).toBe(1000);
    const changed = updateHostPresence(first.state, 'presence-1', 'EFGH', { now: 6000 });
    expect(changed.presence.roomCode).toBe('EFGH');
  });

  test('cache playlists : clone protecteur et invalidation externe', async () => {
    const first = await db.getAllSavedGames();
    (first.pack1 as any).title = 'Pollué';
    const second = await db.getAllSavedGames();
    expect(second.pack1.title).toBe('Pack test');
    const peeked = await db.peekAllSavedGames();
    expect(peeked.pack1.title).toBe('Pack test');
    // Changement externe du fichier : signature différente, relecture.
    const changed = { pack1: { ...pack, title: 'Pack externe' } };
    fs.writeFileSync(path.join(dataDir, 'saved.json'), JSON.stringify(changed));
    await sleep(5);
    const third = await db.getAllSavedGames();
    expect(third.pack1.title).toBe('Pack externe');
    fs.writeFileSync(path.join(dataDir, 'saved.json'), JSON.stringify({ pack1: pack }));
  });
});

describe('phase 2 : temps réel léger', () => {
  test('diff/apply : correctif court, aucune fuite de champ interne', () => {
    const prev: any = {
      phase: 'music', currentQ: 0, realtimeVersion: 3,
      questions: [{ title: '', answer: -1, choices: ['A', 'B'] }],
      answers: { 0: {} }, scores: { p1: 0 },
    };
    const next: any = {
      ...prev, realtimeVersion: 4,
      answers: { 0: { p1: { choice: -1, points: 0, ts: 42 } } },
    };
    const ops = diffRoomPatch(prev, next);
    expect(JSON.stringify(ops)).not.toContain('realtimeVersion');
    expect(JSON.stringify(ops)).not.toContain('Titre secret');
    const applied = applyRoomPatch(prev, ops);
    expect(applied.answers[0].p1).toEqual({ choice: -1, points: 0, ts: 42 });
    expect(applied.questions[0].answer).toBe(-1);
  });

  test('snapshot versionné puis réponses regroupées en un patch anti-fuite', async () => {
    const created = await (await req('POST', '/api/rooms', { code: 'FLUI1', room: blindRoom() }, adminHeaders)).json();
    const hostHeaders = { 'x-host-token': created.hostToken };
    for (const id of ['p1', 'p2', 'p3']) {
      await req('POST', '/api/rooms/FLUI1/join', { id, name: id, avatar: 'x', guest: true });
    }
    const client = sseClient('FLUI1');
    await sleep(100);
    const snapshots = client.events.filter((e) => e.event === 'room:update');
    expect(snapshots.length).toBeGreaterThanOrEqual(1);
    const snapshot = snapshots[snapshots.length - 1].data;
    expect(typeof snapshot.realtimeVersion).toBe('number');
    expect(snapshot.questions[0].title).toBe('');
    expect(snapshot.questions[0].answer).toBe(-1);

    await req('PUT', '/api/rooms/FLUI1', { phase: 'music' }, hostHeaders);
    await sleep(150); // compte à rebours de départ (40 ms en test) puis GO
    await req('POST', '/api/rooms/FLUI1/audio-started', { round: 0 }, hostHeaders);
    await sleep(60);
    client.events.length = 0;

    // Rafale de réponses : regroupées en un seul patch, choix masqués.
    await Promise.all(['h1', 'p1', 'p2', 'p3'].map((playerId) =>
      req('POST', '/api/rooms/FLUI1/answer', { playerId, round: 0, choice: 1 })
    ));
    await sleep(320);
    const patches = client.events.filter((e) => e.event === 'room:patch');
    const updates = client.events.filter((e) => e.event === 'room:update');
    expect(updates).toHaveLength(0);
    expect(patches).toHaveLength(1);
    const patchText = JSON.stringify(patches[0].data);
    expect(patchText).not.toContain('Titre secret');
    expect(patchText).not.toContain('"choice":1');
    expect(patches[0].data.baseVersion).toBeLessThan(patches[0].data.version);

    // Révélation : transition immédiate, réponse visible seulement là.
    client.events.length = 0;
    await req('PUT', '/api/rooms/FLUI1', { phase: 'reveal' }, hostHeaders);
    await sleep(80);
    const revealEvents = client.events.filter((e) => e.event === 'room:patch' || e.event === 'room:update');
    expect(revealEvents.length).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(revealEvents)).toContain('Titre secret 1');
    client.close();
  });

  test('stream salle inconnue : 404 propre', async () => {
    const res = await req('GET', '/api/rooms/ZZZZ9/stream');
    expect(res.status).toBe(404);
  });
});
