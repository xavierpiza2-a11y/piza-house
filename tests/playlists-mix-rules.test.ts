import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import {
  announcedPlaylistSize,
  categoryMoveImbalanceWarning,
  categorySlugForExistingPack,
  defaultCategories,
  migratePackCategories,
  mixNumberForTitle,
  nextMixTitle,
  validatePlaylistNaming,
} from '../src/lib/categories';
import { buildAdminQualityIssues } from '../src/lib/admin';
import { SavedGame } from '../src/types';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-mix-rules-'));
process.env.DATA_DIR = dataDir;
process.env.SESSION_SECRET = 'secret-test-mix-rules-0123456789abcdef';
process.env.ADMIN_EMAIL = 'admin@exemple.com';

const q = (id: number) => ({
  id,
  url: `https://www.deezer.com/track/${id}`,
  title: `Titre ${id}`,
  choices: [`Artiste ${id}`, 'X', 'Y', 'Z'],
  answer: 0,
});
const pack = (id: string, title: string, categoryId?: string, theme?: string, base = 0) => ({
  id,
  ownerUid: 'u_admin',
  title,
  gameType: 'blindtest',
  categoryId,
  theme,
  count: 20,
  savedAt: 1,
  questions: Array.from({ length: 20 }, (_, i) => q(base + i + 1)),
});

const savedFixture: Record<string, unknown> = {};
for (let n = 1; n <= 10; n++) {
  savedFixture[`a80_${n}`] = pack(
    `a80_${n}`, `Années 80 — Mix ${n}`, 'blindtest:annees-80', 'Années 80', n * 1000
  );
  savedFixture[`a90_${n}`] = pack(
    `a90_${n}`, `Années 90 — Mix ${n}`, 'blindtest:annees-90', 'Années 90', 20000 + n * 1000
  );
}
savedFixture.legacy_unknown = pack('legacy_unknown', 'Mix famille — 20 manches', undefined, 'mix famille', 50000);
savedFixture.noel_1 = pack('noel_1', 'Noël — Classiques français 1', 'blindtest:noel', 'Noël — Classiques français', 60000);
fs.writeFileSync(path.join(dataDir, 'saved.json'), JSON.stringify(savedFixture));
fs.writeFileSync(path.join(dataDir, 'rooms.json'), '{}');
fs.writeFileSync(path.join(dataDir, 'users.json'), JSON.stringify({
  u_admin: { uid: 'u_admin', name: 'Admin', email: 'admin@exemple.com', avatar: 'avatar_rockstar', xp: 0, stars: 0, unlockedAvatars: ['avatar_rockstar'], badges: [] },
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
afterAll(() => server.close());

function req(method: string, pathname: string, body?: any): Promise<{ status: number; json: () => Promise<any> }> {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : undefined;
    const r = http.request(`${base}${pathname}`, {
      method,
      headers: {
        Authorization: `Bearer ${adminToken}`,
        ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
      },
    }, (res) => {
      let b = '';
      res.on('data', (c) => { b += c; });
      res.on('end', () => resolve({ status: res.statusCode || 0, json: async () => JSON.parse(b) }));
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

describe('règle Mix : classement automatique sans défaut Tubes', () => {
  test('thème inconnu = à classer, Tubes seulement explicite', () => {
    const cats = defaultCategories(1);
    const mk = (id: string, title: string, theme = ''): SavedGame => ({
      id, title, theme, gameType: 'blindtest', count: 1, savedAt: 1,
      questions: [{ id: 1, url: 'https://www.deezer.com/track/1', title: 'T', choices: ['A', 'B'], answer: 0 }],
    });
    expect(categorySlugForExistingPack(mk('a', 'Mix famille — 20 manches'))).toBeNull();
    expect(categorySlugForExistingPack(mk('b', 'Rock de légende'))).toBe('rock-legende');
    expect(categorySlugForExistingPack(mk('b2', 'Thème mystère'))).toBeNull();
    expect(categorySlugForExistingPack(mk('c', 'Tubes ultra connus — Mix 3'))).toBe('tubes-ultra-connus');
    const migrated = migratePackCategories([
      mk('a', 'Mix famille — 20 manches'),
      mk('b', 'Disney — 10 manches'),
      { ...mk('c', 'Ancienne'), categoryId: 'blindtest:cat-supprimee' },
    ], cats);
    expect(migrated[0].categoryId).toBeUndefined();
    expect(migrated[1].categoryId).toBe('blindtest:films-disney-generiques');
    expect(migrated[2].categoryId).toBeUndefined();
  });

  test('validation nom, taille annoncée, thème, doublon Mix, Noël exempté', () => {
    const cat80 = { id: 'blindtest:annees-80', name: 'Années 80' };
    const baseInput = { gameType: 'blindtest' as const, category: cat80, trackCount: 20 };
    expect(mixNumberForTitle('Années 80 — Mix 3', 'Années 80')).toBe(3);
    expect(mixNumberForTitle('Années 80 — 3', 'Années 80')).toBeNull();
    expect(nextMixTitle(['Années 80 — Mix 1', 'Années 80 — Mix 3'], 'Années 80')).toBe('Années 80 — Mix 2');
    expect(announcedPlaylistSize('Années 80 — 10 manches')).toBe(10);
    expect(validatePlaylistNaming({ ...baseInput, title: 'Années 80 — Mix 1', theme: 'Années 80' })).toBeNull();
    expect(validatePlaylistNaming({ ...baseInput, title: 'Années 80 — 10 manches', theme: 'Années 80' })).toContain('incohérente');
    expect(validatePlaylistNaming({ ...baseInput, title: 'Rock — Mix 1', theme: 'Années 80' })).toContain('Nom non conforme');
    expect(validatePlaylistNaming({ ...baseInput, title: 'Années 80 — Mix 1', theme: 'rock' })).toContain('Thème étranger');
    expect(validatePlaylistNaming({ ...baseInput, title: 'Années 80 — Mix 1', theme: 'Années 80', trackCount: 10 })).toContain('Taille non conforme');
    expect(validatePlaylistNaming({
      ...baseInput, title: 'Années 80 — Mix 1', theme: 'Années 80',
      siblingTitles: ['Années 80 — Mix 1'],
    })).toContain('existe déjà');
    expect(validatePlaylistNaming({
      gameType: 'blindtest',
      category: { id: 'blindtest:noel', name: 'Noël' },
      title: 'Noël — Classiques français 1',
      theme: 'Noël — Classiques français',
      trackCount: 20,
    })).toBeNull();
  });

  test('avertissement de déséquilibre seulement si on s’éloigne de 10', () => {
    expect(categoryMoveImbalanceWarning('Années 80', 10, 'Années 90', 10)).toContain('Déséquilibre');
    expect(categoryMoveImbalanceWarning('Années 80', 11, 'Années 90', 9)).toBeNull();
    expect(categoryMoveImbalanceWarning('Années 80', 9, 'Années 90', 11)).toContain('Déséquilibre');
  });

  test('contrôle qualité : nom, taille annoncée, thème, Mix double, déséquilibre', () => {
    const metadata = new Map<string, any>([
      ['1', { id: '1', title: 'Titre 1', artist: 'Artiste 1', preview: 'x', explicit: false, releaseDate: '1985-01-01' }],
    ]);
    const questions = [{ id: 1, url: 'https://www.deezer.com/track/1', title: 'Titre 1', choices: ['Artiste 1', 'X', 'Y', 'Z'], answer: 0 }];
    const issues = buildAdminQualityIssues([
      {
        id: 'p1', title: 'Années 80 — 10 manches', gameType: 'blindtest',
        categoryId: 'blindtest:annees-80', categoryName: 'Années 80', theme: 'rock', questions,
      },
      {
        id: 'p2', title: 'Années 80 — Mix 1', gameType: 'blindtest',
        categoryId: 'blindtest:annees-80', categoryName: 'Années 80', theme: 'Années 80',
        questions: Array.from({ length: 20 }, () => questions[0]),
      },
      {
        id: 'p3', title: 'Années 80 — Mix 1', gameType: 'blindtest',
        categoryId: 'blindtest:annees-80', categoryName: 'Années 80', theme: 'Années 80',
        questions: Array.from({ length: 20 }, () => questions[0]),
      },
      {
        id: 'p4', title: 'Noël — Classiques français 1', gameType: 'blindtest',
        categoryId: 'blindtest:noel', categoryName: 'Noël', theme: 'Noël — Classiques français',
        questions: Array.from({ length: 20 }, () => questions[0]),
      },
    ], metadata);
    const kinds = issues.map((i) => i.kind);
    expect(kinds).toContain('title-format');
    expect(kinds).toContain('title-size-mismatch');
    expect(kinds).toContain('theme-mismatch');
    expect(kinds).toContain('duplicate-title');
    expect(kinds).toContain('category-imbalance');
    expect(issues.filter((i) => i.playlistId === 'p4' && i.kind === 'title-format')).toHaveLength(0);
  });
});

describe('règle Mix : routes admin', () => {
  test('à classer visible, renommage sans catégorie refusé, classement auto-renommé', async () => {
    const list = await (await req('GET', '/api/admin/playlists')).json();
    const legacy = list.find((p: any) => p.id === 'legacy_unknown');
    expect(legacy.categoryName).toBeUndefined();
    const refused = await req('PUT', '/api/saved/legacy_unknown', { title: 'Chanson française — Mix 1' });
    expect(refused.status).toBe(400);
    expect((await refused.json()).error).toContain('à classer');
    const moved = await req('PUT', '/api/saved/legacy_unknown', { categoryId: 'blindtest:chanson-francaise' });
    expect(moved.status).toBe(200);
    expect(await moved.json()).toMatchObject({
      title: 'Chanson française — Mix 1',
      theme: 'Chanson française',
      categoryId: 'blindtest:chanson-francaise',
    });
  });

  test('enregistrement : nom, taille, thème et doublon Mix validés', async () => {
    const badTitle = pack('new1', 'Rock — Mix 1', 'blindtest:chanson-francaise', 'Chanson française', 70000);
    expect((await req('POST', '/api/saved', badTitle)).status).toBe(400);
    const badSize = { ...pack('new2', 'Chanson française — Mix 2', 'blindtest:chanson-francaise', 'Chanson française', 71000), questions: [q(71001)] };
    expect((await req('POST', '/api/saved', badSize)).status).toBe(400);
    const badTheme = pack('new3', 'Chanson française — Mix 2', 'blindtest:chanson-francaise', 'rap', 72000);
    expect((await req('POST', '/api/saved', badTheme)).status).toBe(400);
    const duplicate = pack('new4', 'Chanson française — Mix 1', 'blindtest:chanson-francaise', 'Chanson française', 73000);
    expect((await req('POST', '/api/saved', duplicate)).status).toBe(400);
    const good = pack('new5', 'Chanson française — Mix 2', 'blindtest:chanson-francaise', 'Chanson française', 74000);
    expect((await req('POST', '/api/saved', good)).status).toBe(200);
  });

  test('renommage non conforme refusé, déplacement déséquilibrant averti et renommé', async () => {
    const refused = await req('PUT', '/api/saved/a80_1', { title: 'Années 80 — 10 manches' });
    expect(refused.status).toBe(400);
    const moved = await req('PUT', '/api/saved/a80_1', { categoryId: 'blindtest:annees-90' });
    expect(moved.status).toBe(200);
    const data = await moved.json();
    expect(data.title).toBe('Années 90 — Mix 11');
    expect(data.theme).toBe('Années 90');
    expect(data.warning).toContain('Déséquilibre');
  });

  test('renommage de catégorie : les Mix suivent', async () => {
    const res = await req(
      'PUT',
      `/api/playlist-categories/${encodeURIComponent('blindtest:annees-90')}`,
      { name: 'Années 90 famille' }
    );
    expect(res.status).toBe(200);
    expect((await res.json()).renamedPlaylists).toBe(11);
    const list = await (await req('GET', '/api/admin/playlists')).json();
    const moved = list.find((p: any) => p.id === 'a80_1');
    expect(moved.title).toBe('Années 90 famille — Mix 11');
    expect(moved.categoryName).toBe('Années 90 famille');
  });

  test('interface admin : génération Mix, confirmation déplacement, à classer', () => {
    const panel = fs.readFileSync(new URL('../src/components/AdminPlaylistsPanel.tsx', import.meta.url), 'utf8');
    expect(panel).toContain('nextMixTitle');
    expect(panel).toContain('categoryMoveImbalanceWarning');
    expect(panel).toContain('À classer');
    expect(panel).not.toContain('title = `${cat.name} — ${packs.filter');
    const quality = fs.readFileSync(new URL('../src/components/AdminQualityPanel.tsx', import.meta.url), 'utf8');
    expect(quality).toContain('title-size-mismatch');
    expect(quality).toContain('category-imbalance');
  });
});
