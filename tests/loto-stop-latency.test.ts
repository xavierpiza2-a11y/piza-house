import { afterAll, describe, expect, test } from 'bun:test';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { readFileSync } from 'fs';
import { join } from 'path';
import { initBingoState } from '../src/server/game';
import type { Room } from '../src/types';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-loto-stop-'));
process.env.DATA_DIR = dataDir;
process.env.SESSION_SECRET = 'test-secret-loto-stop';
process.env.ADMIN_EMAIL = 'admin@exemple.com';
const HOST_TOKEN = 'host-token-loto-stop';
const hostHash = crypto.createHash('sha256').update(HOST_TOKEN).digest('hex');
const hostHeaders = { 'x-host-token': HOST_TOKEN };
fs.writeFileSync(path.join(dataDir, 'users.json'), '{}');
fs.writeFileSync(path.join(dataDir, 'rooms.json'), '{}');
const express = (await import('express')).default;
const { apiRouter } = await import('../src/server/routes');
const app = express();
app.use(express.json({ limit: '5mb' }));
app.use('/api', apiRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as any).port}`;
afterAll(() => server.close());

function request(method: string, pathname: string, body?: unknown) {
  return new Promise<{ status: number; json: () => Promise<any>; text: string }>((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request(`${base}${pathname}`, {
      method,
      headers: { ...hostHeaders, ...(payload ? { 'Content-Type': 'application/json' } : {}) },
    }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => resolve({ status: res.statusCode || 0, text: data, json: async () => JSON.parse(data) }));
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}
function writeRoom(code: string, cards = 4) {
  const room: Room = {
    title: 'Loto stop', gameType: 'loto_traditionnel', hostPlays: true, hostId: 'p1',
    questions: Array.from({ length: 90 }, (_, i) => ({ id: `draw-${i}`, url: '', title: '', choices: ['★', '★'], answer: 0 })),
    phase: 'music', currentQ: 3, lotoCardsPerPlayer: cards,
    players: { p1: { id: 'p1', name: 'Hôte', avatar: 'a' }, p2: { id: 'p2', name: 'Joueur', avatar: 'a' } },
    answers: {}, scores: {}, musicStartedAt: Date.now(), createdAt: Date.now(), hostTokenHash: hostHash,
  } as Room;
  initBingoState(room);
  const file = path.join(dataDir, 'rooms.json');
  const rooms = JSON.parse(fs.readFileSync(file, 'utf-8'));
  rooms[code] = room;
  fs.writeFileSync(file, JSON.stringify(rooms));
  return room;
}

describe('Loto : arrêt de partie (bug 23 décembre 2026)', () => {
  test('PUT salle entière avec réglage cartons inchangé : arrêt accepté', async () => {
    writeRoom('STOPFULL', 4);
    const current = await (await request('GET', '/api/rooms/STOPFULL')).json();
    expect(current.lotoCardsPerPlayer).toBe(4);
    const stopped = await request('PUT', '/api/rooms/STOPFULL', { ...current, phase: 'scores' });
    expect(stopped.status).toBe(200);
    expect((await stopped.json()).phase).toBe('scores');
  });

  test('PUT partiel phase scores : arrêt accepté, joueurs aux scores', async () => {
    writeRoom('STOPPART', 3);
    const stopped = await request('PUT', '/api/rooms/STOPPART', { phase: 'scores' });
    expect(stopped.status).toBe(200);
    const body = await stopped.json();
    expect(body.phase).toBe('scores');
    expect(body.finish).toMatchObject({ reason: 'host_stopped', completed: false });
  });

  test('changer les cartons pendant la partie reste refusé', async () => {
    writeRoom('STOPCHG', 2);
    const res = await request('PUT', '/api/rooms/STOPCHG', { lotoCardsPerPlayer: 4 });
    expect(res.status).toBe(400);
  });

  test('client : phase envoyée en partiel, tampon optimiste, compteur isolé', () => {
    const api = readFileSync(join(import.meta.dir, '../src/lib/api.ts'), 'utf8');
    expect(api).toContain("['phase', 'title', 'currentQ'");
    expect(api).toContain('body: JSON.stringify({ [parts[2]]: value })');
    const screen = readFileSync(join(import.meta.dir, '../src/components/screens/BingoGameScreen.tsx'), 'utf8');
    expect(screen).toContain('BingoCountdown');
    expect(screen).toContain('localStamped');
    expect(screen).toContain('Tampon optimiste');
    expect(screen).not.toContain('const interval = setInterval(tick, 200)');
    const sse = readFileSync(join(import.meta.dir, '../src/server/sse.ts'), 'utf8');
    expect(sse).toContain('sérialisation une seule fois');
    const css = readFileSync(join(import.meta.dir, '../src/index.css'), 'utf8');
    expect(css).toContain('.loto-single-view .bingo-grid.loto-grid');
    expect(css).toContain('aspect-ratio:9/3.35');
  });
});
