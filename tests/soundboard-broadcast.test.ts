import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-sfx-broadcast-'));
process.env.DATA_DIR = dataDir;
process.env.SESSION_SECRET = 'test-secret-soundboard-broadcast';
process.env.ADMIN_EMAIL = 'admin@exemple.com';
fs.writeFileSync(path.join(dataDir, 'rooms.json'), '{}');
fs.writeFileSync(path.join(dataDir, 'users.json'), JSON.stringify({
  u_admin: { uid: 'u_admin', name: 'Admin', email: 'admin@exemple.com', avatar: 'avatar_rockstar', xp: 0, stars: 0, unlockedAvatars: ['avatar_rockstar'], badges: [] },
}));
fs.writeFileSync(path.join(dataDir, 'saved.json'), '{}');

const express = (await import('express')).default;
const { apiRouter } = await import('../src/server/routes');
const { signSessionToken } = await import('../src/server/auth');
const { sanitizeRoomForClient } = await import('../src/server/game');
const app = express();
app.use(express.json());
app.use('/api', apiRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as any).port}`;
afterAll(() => server.close());
const adminHeaders = { Authorization: `Bearer ${signSessionToken({ uid: 'u_admin', email: 'admin@exemple.com', isAdmin: true }, process.env.SESSION_SECRET)}` };

function req(method: string, pathname: string, body?: any, headers: Record<string, string> = {}): Promise<{ status: number; json: () => Promise<any> }> {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : undefined;
    const r = http.request(`${base}${pathname}`, {
      method,
      headers: {
        ...(data ? { 'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(data)) } : {}),
        ...headers,
      },
    }, (res) => {
      let text = '';
      res.on('data', (c) => (text += c));
      res.on('end', () => resolve({ status: res.statusCode || 0, json: async () => JSON.parse(text) }));
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

interface SseEvent { event: string; data: any; at: number }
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
          try { events.push({ event, data: JSON.parse(data), at: Date.now() }); } catch { /* keepalive */ }
        }
      }
    });
  });
  return { events, close: () => request.destroy() };
}
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const roomPayload = () => ({
  title: 'Soundboard', gameType: 'bingo_original', hostPlays: true, hostId: 'h1',
  questions: [], phase: 'lobby', currentQ: 0,
  players: {
    h1: { id: 'h1', name: 'Hôte', avatar: 'x' },
    p1: { id: 'p1', name: 'Joueur 1', avatar: 'x' },
    p2: { id: 'p2', name: 'Joueur 2', avatar: 'x' },
  },
  answers: {}, scores: {}, musicStartedAt: null, createdAt: Date.now(),
  sfxTrigger: { sound: 'buzz', volume: 1, ts: Date.now(), id: 'ancien-trigger' },
});

describe('soundboard v3 : diffusion à tous les téléphones et à la TV', () => {
  test('ancien état de salle jamais exposé aux clients', () => {
    const safe: any = sanitizeRoomForClient(roomPayload());
    expect(safe.sfxTrigger).toBeUndefined();
  });

  test('hôte + 2 joueurs + TV : chacun reçoit exactement un événement, même délai', async () => {
    const created = await (await req('POST', '/api/rooms', { code: 'SFXB1', room: roomPayload() }, adminHeaders)).json();
    const hostHeaders = { 'x-host-token': created.hostToken };
    const clients = [sseClient('SFXB1'), sseClient('SFXB1'), sseClient('SFXB1'), sseClient('SFXB1')];
    await sleep(80);

    // Ancien protocole (v2 et sans protocole) : rejeté, zéro diffusion.
    for (const body of [
      { sound: 'buzz', volume: 0.8, id: 'old-client-1' },
      { protocol: 2, sound: 'buzz', volume: 0.8, id: 'old-client-2' },
    ]) {
      const old = await req('POST', '/api/rooms/SFXB1/sfx', body, hostHeaders);
      expect(old.status).toBe(426);
    }
    await sleep(80);
    for (const client of clients) {
      expect(client.events.filter((e) => e.event === 'sfx:trigger')).toHaveLength(0);
    }

    const res = await req('POST', '/api/rooms/SFXB1/sfx', {
      protocol: 3, sound: 'phrase-bravo', volume: 0.8, id: 'trigger-all-1',
    }, hostHeaders);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.sfx).toMatchObject({ id: 'trigger-all-1', protocol: 3, target: 'all', delayMs: 350 });
    await sleep(120);
    for (const client of clients) {
      const sfx = client.events.filter((e) => e.event === 'sfx:trigger');
      expect(sfx).toHaveLength(1);
      expect(sfx[0].data).toMatchObject({ id: 'trigger-all-1', sound: 'phrase-bravo', volume: 0.8, protocol: 3, target: 'all', delayMs: 350 });
      expect(client.events.some((e) => e.data?.sfxTrigger)).toBe(false);
    }

    // Double envoi du même tap (même identifiant) : aucune rediffusion.
    const dup = await req('POST', '/api/rooms/SFXB1/sfx', {
      protocol: 3, sound: 'phrase-bravo', volume: 0.8, id: 'trigger-all-1',
    }, hostHeaders);
    expect(dup.status).toBe(200);
    await sleep(80);
    for (const client of clients) {
      expect(client.events.filter((e) => e.event === 'sfx:trigger')).toHaveLength(1);
      client.close();
    }
    const room = await (await req('GET', '/api/rooms/SFXB1')).json();
    expect(room.sfxTrigger).toBeUndefined();
  });

  test('anti-spam et non-hôte refusés, sans diffusion', async () => {
    const created = await (await req('POST', '/api/rooms', { code: 'SFXB2', room: roomPayload() }, adminHeaders)).json();
    const hostHeaders = { 'x-host-token': created.hostToken };
    const client = sseClient('SFXB2');
    await sleep(80);
    const notHost = await req('POST', '/api/rooms/SFXB2/sfx', {
      protocol: 3, sound: 'bell', volume: 0.7, id: 'trigger-player-1',
    });
    expect(notHost.status).toBe(403);
    const first = await req('POST', '/api/rooms/SFXB2/sfx', {
      protocol: 3, sound: 'bell', volume: 0.7, id: 'trigger-spam-1',
    }, hostHeaders);
    expect(first.status).toBe(200);
    const spam = await req('POST', '/api/rooms/SFXB2/sfx', {
      protocol: 3, sound: 'buzz', volume: 0.7, id: 'trigger-spam-2',
    }, hostHeaders);
    expect(spam.status).toBe(429);
    await sleep(80);
    expect(client.events.filter((e) => e.event === 'sfx:trigger')).toHaveLength(1);
    client.close();
  });

  test('clients : hôte sans lecture locale, tous jouent via la diffusion, TV écoute activée', () => {
    const read = (r: string) => fs.readFileSync(new URL(`../${r}`, import.meta.url), 'utf8');
    const app = read('src/App.tsx');
    const board = read('src/components/Soundboard.tsx');
    const tv = read('src/components/PersistentTv.tsx');
    const api = read('src/lib/api.ts');
    const audio = read('src/lib/audio.ts');
    expect(app).not.toContain('fresh.sfxTrigger');
    expect(app).toContain('playSoundboardTrigger(trigger)');
    expect(board).toContain('triggerSoundboard');
    expect(board).toContain('Son envoyé sur tous les téléphones');
    expect(board).not.toContain("assignment.target === 'host'");
    expect(board).not.toContain('dbSet(`rooms/${roomCode}/sfxTrigger`');
    expect(tv).toContain('playSoundboardTrigger(trigger)');
    expect(tv).toContain('listenEnabledRef.current');
    expect(tv).not.toContain('claimTvSoundboard');
    expect(tv).not.toContain('ackTvSoundboard');
    expect(tv).not.toContain('room?.sfxTrigger');
    expect(api).toContain("eventSource.addEventListener('sfx:trigger'");
    expect(api).toContain('protocol: 3');
    // Un seul lecteur, déverrouillage silencieux, verrou inter-onglets.
    expect(audio).toContain('SILENT_WAV');
    expect(audio).not.toContain('bell.mp3');
    expect(audio).toContain('piza_sfx_once_v3');
    expect(audio).not.toContain('createOscillator');
    expect(read('src/components/screens/SetupScreen.tsx')).toContain('Choisis le style des thèmes');
  });
});
