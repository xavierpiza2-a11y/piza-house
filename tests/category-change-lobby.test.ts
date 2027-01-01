import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-category-change-'));
process.env.DATA_DIR = dataDir;
process.env.SESSION_SECRET = 'secret-test-category-change-0123456789abcdef';
process.env.ADMIN_EMAIL = 'admin@exemple.com';
process.env.PIZA_COUNTDOWN_LEAD_MS = '10';
process.env.PIZA_COUNTDOWN_TOTAL_MS = '20';

const q = (id: number, label: string) => ({
  id,
  url: `https://www.deezer.com/track/${id}`,
  title: `${label} ${id}`,
  choices: [`Artiste ${label}`, 'X', 'Y', 'Z'],
  answer: 0,
});
const pack = (
  id: string,
  gameType: string,
  categoryId: string,
  title: string,
  count: number,
  base: number,
  label: string,
) => ({
  id,
  ownerUid: 'u_admin',
  title,
  gameType,
  categoryId,
  count,
  savedAt: 1,
  questions: Array.from({ length: count }, (_, i) => q(base + i, label)),
});

fs.writeFileSync(path.join(dataDir, 'saved.json'), JSON.stringify({
  blind80: pack('blind80', 'blindtest', 'blindtest:annees-80', 'Années 80 — Mix 1', 20, 1000, 'Blind80'),
  blind90: pack('blind90', 'blindtest', 'blindtest:annees-90', 'Années 90 — Mix 1', 20, 2000, 'Blind90'),
  bingo80: pack('bingo80', 'bingo_classique', 'bingo_classique:annees-80', 'Années 80 — Mix 1', 40, 3000, 'Bingo80'),
  bingo90: pack('bingo90', 'bingo_classique', 'bingo_classique:annees-90', 'Années 90 — Mix 1', 40, 4000, 'Bingo90'),
}));
fs.writeFileSync(path.join(dataDir, 'rooms.json'), '{}');
fs.writeFileSync(path.join(dataDir, 'users.json'), JSON.stringify({
  u_admin: { uid: 'u_admin', name: 'Admin', email: 'admin@exemple.com', avatar: 'avatar_rockstar', xp: 0, stars: 0, unlockedAvatars: ['avatar_rockstar'], badges: [] },
}));

const express = (await import('express')).default;
const { apiRouter } = await import('../src/server/routes');
const app = express();
app.use(express.json());
app.use('/api', apiRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as any).port}`;
afterAll(() => server.close());

function req(method: string, pathname: string, body?: any, headers: any = {}): Promise<{ status: number; json: () => Promise<any> }> {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : undefined;
    const request = http.request(`${base}${pathname}`, {
      method,
      headers: {
        ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
        ...headers,
      },
    }, (res) => {
      let text = '';
      res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode || 0, json: async () => JSON.parse(text) }));
    });
    request.on('error', reject);
    if (data) request.write(data);
    request.end();
  });
}

const players = {
  h1: { id: 'h1', name: 'Hôte', avatar: 'x' },
  g1: { id: 'g1', name: 'Invitée', avatar: 'y', guest: true },
};

describe('changement de catégorie depuis le salon', () => {
  test('Blind Test : même salle, joueurs et réglages conservés, playlist régénérée', async () => {
    const created = await req('POST', '/api/rooms', {
      code: 'CATC1',
      room: {
        title: 'Blind', gameType: 'blindtest', categoryId: 'blindtest:annees-80',
        hostPlays: true, hostId: 'h1', jokersEnabled: false,
        questions: [], phase: 'lobby', currentQ: 0, players,
        answers: {}, scores: {}, musicStartedAt: null, createdAt: Date.now(),
      },
    });
    expect(created.status).toBe(200);
    const { room: before, hostToken } = await created.json();
    expect(before.categoryName).toBe('Années 80');

    const denied = await req('POST', '/api/rooms/CATC1/change-category', { categoryId: 'blindtest:annees-90' });
    expect(denied.status).toBe(403);

    const changed = await req(
      'POST',
      '/api/rooms/CATC1/change-category',
      { categoryId: 'blindtest:annees-90' },
      { 'x-host-token': hostToken },
    );
    expect(changed.status).toBe(200);
    const after = await changed.json();
    expect(after.categoryId).toBe('blindtest:annees-90');
    expect(after.categoryName).toBe('Années 90');
    expect(after.playlistTitle).toBe('Années 90 — Mix 1');
    expect(after.title).toContain('Années 90');
    expect(after.questions).toHaveLength(20);
    expect(after.questions.every((question: any) => Number(question.id) >= 2000 && Number(question.id) < 3000)).toBe(true);
    expect(Object.keys(after.players).sort()).toEqual(['g1', 'h1']);
    expect(after.hostPlays).toBe(true);
    expect(after.jokersEnabled).toBe(false);
    expect(after.phase).toBe('lobby');
    expect(after.currentQ).toBe(0);
    expect(after.answers).toEqual({});
    expect(after.scores).toEqual({});

    const rerolled = await req('POST', '/api/rooms/CATC1/reroll-playlist', undefined, { 'x-host-token': hostToken });
    expect(rerolled.status).toBe(200);
    expect((await rerolled.json()).categoryId).toBe('blindtest:annees-90');
  });

  test('Bingo musical : catégorie changée et grilles régénérées pour les joueurs présents', async () => {
    const created = await req('POST', '/api/rooms', {
      code: 'CATC2',
      room: {
        title: 'Bingo', gameType: 'bingo_classique', categoryId: 'bingo_classique:annees-80',
        hostPlays: true, hostId: 'h1', jokersEnabled: true,
        questions: [], phase: 'lobby', currentQ: 0, players,
        answers: {}, scores: {}, musicStartedAt: null, createdAt: Date.now(),
      },
    });
    expect(created.status).toBe(200);
    const { hostToken } = await created.json();
    const changed = await req(
      'POST',
      '/api/rooms/CATC2/change-category',
      { categoryId: 'bingo_classique:annees-90' },
      { 'x-host-token': hostToken },
    );
    expect(changed.status).toBe(200);
    const after = await changed.json();
    expect(after.categoryName).toBe('Années 90');
    expect(after.questions).toHaveLength(40);
    expect(Object.keys(after.players).sort()).toEqual(['g1', 'h1']);
    expect(Object.keys(after.bingo.grids).sort()).toEqual(['g1', 'h1']);
    expect(after.bingo.poolSize).toBe(40);
    expect(after.jokersEnabled).toBe(true);
  });

  test('Survie : thème changé, difficulté et réglages conservés', async () => {
    const created = await req('POST', '/api/rooms', {
      code: 'CATC3',
      room: {
        title: 'Survie', gameType: 'blind_survie', categoryId: 'blind_survie:annees-80',
        survieDifficulty: 'legende', hostPlays: true, hostId: 'h1', jokersEnabled: true,
        questions: [], phase: 'lobby', currentQ: 0,
        players: { h1: players.h1 },
        answers: {}, scores: {}, musicStartedAt: null, createdAt: Date.now(),
      },
    });
    expect(created.status).toBe(200);
    const { hostToken } = await created.json();
    const changed = await req(
      'POST',
      '/api/rooms/CATC3/change-category',
      { categoryId: 'blind_survie:musique-du-moment' },
      { 'x-host-token': hostToken },
    );
    expect(changed.status).toBe(200);
    const after = await changed.json();
    expect(after.categoryId).toBe('blind_survie:musique-du-moment');
    expect(after.categoryName).toBe('Musique du moment');
    expect(after.questions).toHaveLength(150);
    expect(after.survieDifficulty).toBe('legende');
    expect(after.jokersEnabled).toBe(false);
    expect(after.hostPlays).toBe(true);
    expect(Object.keys(after.players)).toEqual(['h1']);
  });

  test('refus hors salon et catégorie d’un autre jeu', async () => {
    const created = await req('POST', '/api/rooms', {
      code: 'CATC4',
      room: {
        title: 'Blind', gameType: 'blindtest', categoryId: 'blindtest:annees-80',
        hostPlays: true, hostId: 'h1', questions: [], phase: 'lobby', currentQ: 0,
        players: { h1: players.h1 }, answers: {}, scores: {}, musicStartedAt: null, createdAt: Date.now(),
      },
    });
    const { hostToken } = await created.json();
    const wrongGame = await req(
      'POST',
      '/api/rooms/CATC4/change-category',
      { categoryId: 'bingo_classique:annees-90' },
      { 'x-host-token': hostToken },
    );
    expect(wrongGame.status).toBe(404);

    const started = await req('PUT', '/api/rooms/CATC4', { phase: 'music', currentQ: 0 }, { 'x-host-token': hostToken });
    expect(started.status).toBe(200);
    const tooLate = await req(
      'POST',
      '/api/rooms/CATC4/change-category',
      { categoryId: 'blindtest:annees-90' },
      { 'x-host-token': hostToken },
    );
    expect(tooLate.status).toBe(400);
  });

  test('salon hôte : menu déroulant catégories en plus de Autre playlist, cases égales', () => {
    const lobby = fs.readFileSync(new URL('../src/components/screens/HostLobbyScreen.tsx', import.meta.url), 'utf8');
    const appSource = fs.readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
    const api = fs.readFileSync(new URL('../src/lib/api.ts', import.meta.url), 'utf8');
    const css = fs.readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
    expect(lobby).toContain('Changer de catégorie');
    expect(lobby).toContain('Autre playlist');
    expect(lobby).toContain('host-category-menu');
    expect(lobby).toContain('host-category-choice-grid');
    expect(lobby).toContain('listPlaylistCategories');
    expect(appSource).toContain('onChangeCategory={handleChangeCategory}');
    expect(api).toContain('/change-category');
    expect(css).toContain('.host-category-actions');
    expect(css).toContain('grid-template-columns: repeat(2, minmax(0, 1fr))');
    expect(css).toContain('.host-category-choice');
    expect(css).toContain('height: 58px');
    expect(fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8')).toContain('piza-house-static-v32');
  });
});
