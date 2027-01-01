import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { filterAndSortPlayers, filterAndSortPlaylists, trashDaysLeft } from '../src/lib/admin';
import { sortCategoriesForAdmin } from '../src/lib/categories';

// Administration : tableau de bord, recherche, visibilités
// (catégories + boutique Noël), corbeille 30 jours, confirmations par
// nom exact, prompts Studio IA réservés admin. Serveur réel, données
// temporaires, aucun déploiement.
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-admin1-'));
const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-admin1-backups-'));
const backupAt = new Date('2026-12-01T10:00:00Z').getTime();
fs.writeFileSync(path.join(backupDir, 'data_backup_test.tar.gz'), 'backup');
fs.utimesSync(path.join(backupDir, 'data_backup_test.tar.gz'), new Date(backupAt), new Date(backupAt));

process.env.DATA_DIR = dataDir;
process.env.BACKUP_DIR = backupDir;
process.env.SESSION_SECRET = 'secret-test-admin1-0123456789abcdef';
process.env.ADMIN_EMAIL = 'admin@exemple.com';
process.env.ANTHROPIC_API_KEY = 'fake-claude-secret-xyz';
delete process.env.GEMINI_API_KEY;
delete process.env.GOOGLE_AI_API_KEY;

const user = (uid: string, name: string, email: string, extra: any = {}) => ({
  uid, name, email, avatar: 'avatar_rockstar', xp: 0, stars: 0,
  unlockedAvatars: ['avatar_rockstar'], badges: [],
  stats: { games: 0, correct: 0, answered: 0, best: 0 },
  unlockedCosmetics: [], equippedCosmetics: {},
  jokers: { hint: 0, time: 0, second: 0, shield: 0, double: 0 },
  ...extra,
});
fs.writeFileSync(path.join(dataDir, 'users.json'), JSON.stringify({
  u_admin: user('u_admin', 'Admin', 'admin@exemple.com', { xp: 10 }),
  u_lea: user('u_lea', 'Léa Noël', 'lea@exemple.com', {
    xp: 100, stars: 5000, avatar: 'avatar_noel_chat',
    unlockedAvatars: ['avatar_rockstar', 'avatar_noel_chat'],
    unlockedCosmetics: ['stamp_noel_tree'],
    equippedCosmetics: { stamp: 'stamp_noel_tree' },
  }),
  u_hugo: user('u_hugo', 'Hugo', 'hugo@exemple.com', { xp: 50, stars: 120, passwordHash: 'hash-secret-hugo' }),
  u_mia: user('u_mia', 'Mia', 'mia@exemple.com', { xp: 5 }),
}));

const q = (id: number) => ({
  id, url: `https://www.deezer.com/track/${id}`, title: `Titre ${id}`,
  choices: [`Artiste ${id}`, 'X', 'Y', 'Z'], answer: 0,
});
const pack = (id: string, title: string, gameType: string, categoryId: string, count: number, base: number) => ({
  id, ownerUid: 'u_admin', title, gameType, categoryId, count, savedAt: base,
  theme: title, plays: base % 7,
  questions: Array.from({ length: count }, (_, i) => q(base * 1000 + i)),
});
fs.writeFileSync(path.join(dataDir, 'saved.json'), JSON.stringify({
  p_noel_blind: pack('p_noel_blind', 'Noël — 1', 'blindtest', 'blindtest:noel', 20, 1),
  p_tubes: pack('p_tubes', 'Tubes ultra connus — 1', 'blindtest', 'blindtest:tubes-ultra-connus', 20, 2),
  p_noel_bingo: pack('p_noel_bingo', 'Noël — 1', 'bingo_classique', 'bingo_classique:noel', 40, 3),
}));
const room = (code: string, phase: string) => ({
  title: `Salle ${code}`, gameType: 'blindtest', hostPlays: true, questions: [],
  phase, currentQ: 0, players: {}, answers: {}, scores: {}, musicStartedAt: null, createdAt: 1,
});
fs.writeFileSync(path.join(dataDir, 'rooms.json'), JSON.stringify({
  ACT01: room('ACT01', 'lobby'),
  FIN01: room('FIN01', 'scores'),
}));
fs.writeFileSync(path.join(dataDir, 'config.json'), JSON.stringify({
  config: { timer: 15, rounds: 10, interludeEnabled: true, interludeFreq: 3, finalEnabled: true, commentMode: 'bank' },
  prompts: {
    blindtest: { version: 2, templates: { generation: 'PROMPT-SECRET-XYZ' } },
    interlude: 'legacy-secret-prompt',
  },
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

describe('administration — helpers purs', () => {
  test('recherche joueurs sans accents + tris', () => {
    const players = [
      user('1', 'Léa Noël', 'lea@exemple.com', { xp: 10, stars: 5 }),
      user('2', 'Hugo', 'hugo@exemple.com', { xp: 50, stars: 1 }),
    ] as any;
    expect(filterAndSortPlayers(players, 'noel').map((p: any) => p.uid)).toEqual(['1']);
    expect(filterAndSortPlayers(players, 'exemple', 'xp-desc').map((p: any) => p.uid)).toEqual(['2', '1']);
    expect(filterAndSortPlayers(players, '', 'name').map((p: any) => p.uid)).toEqual(['2', '1']);
    expect(filterAndSortPlayers(players, '', 'stars-desc').map((p: any) => p.uid)).toEqual(['1', '2']);
  });

  test('filtre playlists jeu + catégorie + recherche + tri', () => {
    const packs: any[] = [
      { id: 'a', title: 'Noël — 2', gameType: 'blindtest', categoryId: 'blindtest:noel', categoryName: 'Noël', count: 20, plays: 1, savedAt: 2 },
      { id: 'b', title: 'Noël — 1', gameType: 'bingo_classique', categoryId: 'bingo_classique:noel', categoryName: 'Noël', count: 40, plays: 9, savedAt: 1 },
      { id: 'c', title: 'Tubes — 1', gameType: 'blindtest', categoryId: 'blindtest:tubes-ultra-connus', categoryName: 'Tubes', count: 20, plays: 5, savedAt: 3 },
    ];
    expect(filterAndSortPlaylists(packs, { query: 'noel', sort: 'title' }).map((p) => p.id)).toEqual(['b', 'a']);
    expect(filterAndSortPlaylists(packs, { gameType: 'blindtest', categoryId: 'blindtest:noel' }).map((p) => p.id)).toEqual(['a']);
    expect(filterAndSortPlaylists(packs, { sort: 'plays-desc' }).map((p) => p.id)).toEqual(['b', 'c', 'a']);
    expect(filterAndSortPlaylists(packs, { sort: 'recent' }).map((p) => p.id)).toEqual(['c', 'a', 'b']);
  });

  test('catégories admin : ordre habituel, corbeille jours restants', () => {
    const cats: any[] = [
      { id: 'blindtest:tubes-ultra-connus', gameType: 'blindtest', name: 'Tubes', sortOrder: 0 },
      { id: 'blindtest:noel', gameType: 'blindtest', name: 'Noël', sortOrder: 6 },
      { id: 'blindtest:annees-80', gameType: 'blindtest', name: 'Années 80', sortOrder: 1 },
    ];
    expect(sortCategoriesForAdmin(cats).map((c) => c.id)).toEqual([
      'blindtest:tubes-ultra-connus', 'blindtest:annees-80', 'blindtest:noel',
    ]);
    const now = Date.now();
    expect(trashDaysLeft(now + 30 * 86400000, now)).toBe(30);
    expect(trashDaysLeft(now - 1000, now)).toBe(0);
  });
});

describe('administration — serveur', () => {
  test('tableau de bord admin : comptes, salles, 84 catégories, IA sans clés, sauvegarde datée', async () => {
    expect((await req('GET', '/api/admin/dashboard')).status).toBe(401);
    expect((await req('GET', '/api/admin/dashboard', leaToken)).status).toBe(403);
    const res = await req('GET', '/api/admin/dashboard', adminToken);
    expect(res.status).toBe(200);
    expect(res.text).not.toContain('fake-claude-secret-xyz');
    expect(res.text).not.toContain(backupDir);
    const dash = await res.json();
    expect(dash.accounts).toEqual({ total: 4, admins: 1 });
    expect(dash.rooms).toEqual({ total: 2, active: 1, finished: 1 });
    expect(dash.library.categories).toBe(84);
    expect(dash.library.visibleCategories).toBe(84);
    expect(dash.library.playlists).toBe(3);
    expect(dash.library.tracks).toBe(80);
    expect(dash.library.noel).toEqual({ categories: 4, visibleCategories: 4, playlists: 2, tracks: 60 });
    expect(dash.ai.claude.configured).toBe(true);
    expect(dash.ai.gemini.configured).toBe(false);
    expect(dash.ai.claude.model).toBeTruthy();
    expect(dash.backup.detected).toBe(true);
    expect(Math.abs(dash.backup.at - backupAt)).toBeLessThan(2000);
    expect(dash.health.status).toBe('ok');
    expect(dash.shopCollections.noel.visible).toBe(true);
    expect(dash.trash).toEqual({ users: 0, playlists: 0, expiringWithin7Days: 0 });

    const playlists = await req('GET', '/api/admin/playlists', adminToken);
    expect(playlists.status).toBe(200);
    const list = await playlists.json();
    expect(list).toHaveLength(3);
    expect(list[0].questions).toBeUndefined();
    expect(list.find((p: any) => p.id === 'p_noel_blind')).toMatchObject({
      categoryName: 'Noël', categoryVisible: true, count: 20,
    });
    expect((await req('GET', '/api/admin/playlists', leaToken)).status).toBe(403);
  });

  test('config publique minimale, prompts Studio IA admin seulement', async () => {
    for (const tok of [undefined, leaToken]) {
      const res = await req('GET', '/api/config', tok);
      expect(res.status).toBe(200);
      expect(res.text).not.toContain('PROMPT-SECRET-XYZ');
      expect(res.text).not.toContain('prompts');
      expect(res.text).not.toContain('commentMode');
      const data = await res.json();
      expect(data.config).toEqual({
        timer: 15, rounds: 10, interludeEnabled: true, interludeFreq: 3, finalEnabled: true,
      });
    }
    expect((await req('GET', '/api/config/prompts')).status).toBe(401);
    expect((await req('GET', '/api/config/prompts', leaToken)).status).toBe(403);
    const adminPrompts = await req('GET', '/api/config/prompts', adminToken);
    expect(adminPrompts.status).toBe(200);
    expect(adminPrompts.text).toContain('PROMPT-SECRET-XYZ');
    const adminConfig = await req('GET', '/api/config', adminToken);
    expect(adminConfig.text).toContain('commentMode');
  });

  test('catégorie masquée : absente joueur, conservée admin, partie refusée, réversible', async () => {
    const hide = await req('PUT', `/api/playlist-categories/${encodeURIComponent('blindtest:noel')}`, adminToken, { visible: false });
    expect(hide.status).toBe(200);
    expect((await hide.json()).visible).toBe(false);
    expect((await req('PUT', `/api/playlist-categories/${encodeURIComponent('blindtest:noel')}`, leaToken, { visible: true })).status).toBe(403);

    const playerCats = await (await req('GET', '/api/playlist-categories?gameType=blindtest')).json();
    expect(playerCats).toHaveLength(15);
    expect(playerCats.some((c: any) => c.id === 'blindtest:noel')).toBe(false);
    // Même l'admin en parcours joueur ne la voit pas sans includeHidden
    const adminPlayerCats = await (await req('GET', '/api/playlist-categories?gameType=blindtest', adminToken)).json();
    expect(adminPlayerCats.some((c: any) => c.id === 'blindtest:noel')).toBe(false);
    expect((await req('GET', '/api/playlist-categories?gameType=blindtest&includeHidden=1', leaToken)).status).toBe(403);
    const adminCats = await (await req('GET', '/api/playlist-categories?gameType=blindtest&includeHidden=1', adminToken)).json();
    expect(adminCats).toHaveLength(21);
    expect(adminCats.find((c: any) => c.id === 'blindtest:noel')).toMatchObject({ visible: false, playlistCount: 1 });

    const roomPayload = {
      code: 'NOEL1',
      room: {
        title: 'Noël', gameType: 'blindtest', categoryId: 'blindtest:noel', hostPlays: true,
        questions: [], phase: 'lobby', currentQ: 0,
        players: { h1: { id: 'h1', name: 'Hôte', avatar: 'avatar_rockstar' } },
        answers: {}, scores: {}, musicStartedAt: null, createdAt: Date.now(),
      },
    };
    expect((await req('POST', '/api/rooms', undefined, roomPayload)).status).toBe(403);
    expect((await req('POST', '/api/rooms', leaToken, roomPayload)).status).toBe(403);
    const adminRoom = await req('POST', '/api/rooms', adminToken, roomPayload);
    expect(adminRoom.status).toBe(200);
    // Suppression salle admin : confirmation simple en un tap côté
    // interface, aucune saisie de code (Xavier, 23 décembre 2026).
    expect((await req('DELETE', '/api/rooms/NOEL1', leaToken)).status).toBe(403);
    expect((await req('DELETE', '/api/rooms/NOEL1', adminToken)).status).toBe(200);

    const show = await req('PUT', `/api/playlist-categories/${encodeURIComponent('blindtest:noel')}`, adminToken, { visible: true });
    expect(show.status).toBe(200);
    const after = await (await req('GET', '/api/playlist-categories?gameType=blindtest')).json();
    expect(after.some((c: any) => c.id === 'blindtest:noel')).toBe(true);
  });

  test('boutique Noël : désactiver remet l’automatique, aucun masquage forcé', async () => {
    expect((await req('PUT', '/api/admin/shop-collections/noel', leaToken, { visible: false })).status).toBe(403);
    // Noël est actif : désactiver le forçage ne masque pas la collection,
    // tout se remet normalement en automatique visible par l'événement.
    expect((await req('PUT', '/api/admin/shop-collections/noel', adminToken, { visible: false })).status).toBe(200);
    let pub = await (await req('GET', '/api/shop/collections')).json();
    expect(pub.collections.noel).toEqual({
      visible: true, forced: null, eventVisible: true, source: 'event',
    });

    // Pour obtenir le masquage automatique, c'est la boutique de
    // l'événement lui-même qui doit être coupée.
    const events = await (await req('GET', '/api/admin/events', adminToken)).json();
    const noel = events.events.find((e: any) => e.id === 'noel');
    expect((await req('PUT', '/api/admin/events/noel', adminToken, {
      toggles: { ...noel.toggles, shop: false },
    })).status).toBe(200);
    pub = await (await req('GET', '/api/shop/collections')).json();
    expect(pub.collections.noel).toEqual({
      visible: false, forced: null, eventVisible: false, source: 'hidden',
    });

    const buyCosmetic = await req('POST', '/api/users/u_lea/buy-cosmetic', leaToken, { itemId: 'frame_noel_garland' });
    expect(buyCosmetic.status).toBe(403);
    expect((await buyCosmetic.json()).code).toBe('shop_collection_hidden');
    const buyAvatar = await req('POST', '/api/users/u_lea/buy-avatar', leaToken, { avatarId: 'avatar_noel_renne' });
    expect(buyAvatar.status).toBe(403);

    // Déjà possédés : porter/équiper reste possible, étoiles intactes
    const equip = await req('POST', '/api/users/u_lea/equip-cosmetic', leaToken, { kind: 'stamp', itemId: 'stamp_noel_tree' });
    expect(equip.status).toBe(200);
    const wear = await req('POST', '/api/users/u_lea/buy-avatar', leaToken, { avatarId: 'avatar_noel_chat' });
    expect(wear.status).toBe(200);
    expect((await wear.json()).purchased).toBe(false);
    const lea = await (await req('GET', '/api/users/u_lea', leaToken)).json();
    expect(lea.stars).toBe(5000);
    expect(lea.equippedCosmetics.stamp).toBe('stamp_noel_tree');
    expect(lea.avatar).toBe('avatar_noel_chat');

    // Hors Noël, la boutique continue de fonctionner
    const other = await req('POST', '/api/users/u_lea/buy-cosmetic', leaToken, { itemId: 'stamp_pizza' });
    expect(other.status).toBe(200);

    // Activer dans Boutique admin force l'apparition et l'achat, même
    // boutique de l'événement coupée.
    expect((await req('PUT', '/api/admin/shop-collections/noel', adminToken, { visible: true })).status).toBe(200);
    pub = await (await req('GET', '/api/shop/collections')).json();
    expect(pub.collections.noel).toEqual({
      visible: true, forced: true, eventVisible: false, source: 'admin',
    });
    const afterShow = await req('POST', '/api/users/u_lea/buy-cosmetic', leaToken, { itemId: 'frame_noel_garland' });
    expect(afterShow.status).toBe(200);

    // Désactiver retire le forçage : retour automatique masqué tant
    // que la boutique de l'événement reste coupée.
    expect((await req('PUT', '/api/admin/shop-collections/noel', adminToken, { visible: false })).status).toBe(200);
    pub = await (await req('GET', '/api/shop/collections')).json();
    expect(pub.collections.noel).toEqual({
      visible: false, forced: null, eventVisible: false, source: 'hidden',
    });
    expect((await req('POST', '/api/users/u_lea/buy-cosmetic', leaToken, { itemId: 'frame_noel_snow' })).status).toBe(403);

    // Remise en état pour la suite : boutique événement réactivée,
    // collection de nouveau visible en automatique.
    const eventsAfter = await (await req('GET', '/api/admin/events', adminToken)).json();
    const noelAfter = eventsAfter.events.find((e: any) => e.id === 'noel');
    expect((await req('PUT', '/api/admin/events/noel', adminToken, {
      toggles: { ...noelAfter.toggles, shop: true },
    })).status).toBe(200);
    pub = await (await req('GET', '/api/shop/collections')).json();
    expect(pub.collections.noel).toMatchObject({ visible: true, forced: null, source: 'event' });
  });
  test('joueur : suppression nom exact, corbeille, restauration, conflit e-mail sans écrasement', async () => {
    expect((await req('DELETE', '/api/users/u_hugo', leaToken, { confirmName: 'Hugo' })).status).toBe(403);
    expect((await req('DELETE', '/api/users/u_hugo', adminToken, { confirmName: 'hugo' })).status).toBe(400);
    expect((await req('GET', '/api/users/u_hugo', adminToken)).status).toBe(200);

    const del = await req('DELETE', '/api/users/u_hugo', adminToken, { confirmName: 'Hugo' });
    expect(del.status).toBe(200);
    expect((await del.json()).trashed).toBe(true);
    expect((await req('GET', '/api/users/u_hugo', adminToken)).status).toBe(404);

    const trashRes = await req('GET', '/api/admin/trash', adminToken);
    expect(trashRes.text).not.toContain('hash-secret-hugo');
    const trash = await trashRes.json();
    expect(trash.users).toHaveLength(1);
    expect(trash.users[0]).toMatchObject({ uid: 'u_hugo', name: 'Hugo', email: 'hugo@exemple.com' });
    expect(trash.users[0].expiresAt - trash.users[0].deletedAt).toBe(30 * 86400000);
    expect((await req('GET', '/api/admin/trash', leaToken)).status).toBe(403);

    const restore = await req('POST', '/api/admin/trash/users/u_hugo/restore', adminToken, {});
    expect(restore.status).toBe(200);
    expect((await req('GET', '/api/users/u_hugo', adminToken)).status).toBe(200);
    expect((await (await req('GET', '/api/admin/trash', adminToken)).json()).users).toHaveLength(0);

    // Supprimer à nouveau, recréer un compte avec la même adresse,
    // puis restaurer : conflit clair, aucun écrasement.
    expect((await req('DELETE', '/api/users/u_hugo', adminToken, { confirmName: 'Hugo' })).status).toBe(200);
    const recreated = await req('POST', '/api/auth/login', undefined, {
      email: 'hugo@exemple.com', password: 'secret1', name: 'Hugo Nouveau', intent: 'register', acceptedTerms: true, termsVersion: '2026-12-21',
    });
    expect(recreated.status).toBe(201);
    expect((await recreated.json()).verificationRequired).toBe(true);
    const recreatedUid = 'u_aHVnb0BleGVtcGxlLmNvbQ';
    const conflict = await req('POST', '/api/admin/trash/users/u_hugo/restore', adminToken, {});
    expect(conflict.status).toBe(409);
    expect((await conflict.json()).code).toBe('restore_conflict');
    const active = await (await req('GET', `/api/users/${recreatedUid}`, adminToken)).json();
    expect(active.name).toBe('Hugo Nouveau');
    expect((await (await req('GET', '/api/admin/trash', adminToken)).json()).users).toHaveLength(1);

    // Purge manuelle : nom exact de l'ancien compte exigé
    expect((await req('DELETE', '/api/admin/trash/users/u_hugo', adminToken, { confirmName: 'Hugo Nouveau' })).status).toBe(400);
    expect((await req('DELETE', '/api/admin/trash/users/u_hugo', adminToken, { confirmName: 'Hugo' })).status).toBe(200);
    expect((await (await req('GET', '/api/admin/trash', adminToken)).json()).users).toHaveLength(0);
    expect((await req('GET', `/api/users/${recreatedUid}`, adminToken)).status).toBe(200);
  });

  test('playlist : corbeille, restauration catégorie d’origine, refus si catégorie disparue', async () => {
    expect((await req('DELETE', '/api/saved/p_noel_blind', adminToken, { confirmName: 'Noël' })).status).toBe(400);
    expect((await req('DELETE', '/api/saved/p_noel_blind', leaToken, { confirmName: 'Noël — 1' })).status).toBe(403);
    expect((await req('DELETE', '/api/saved/p_noel_blind', adminToken, { confirmName: 'Noël — 1' })).status).toBe(200);
    let list = await (await req('GET', '/api/admin/playlists', adminToken)).json();
    expect(list.some((p: any) => p.id === 'p_noel_blind')).toBe(false);

    const restore = await req('POST', '/api/admin/trash/playlists/p_noel_blind/restore', adminToken, {});
    expect(restore.status).toBe(200);
    expect((await restore.json()).playlist).toMatchObject({ categoryName: 'Noël', count: 20 });
    list = await (await req('GET', '/api/admin/playlists', adminToken)).json();
    expect(list.some((p: any) => p.id === 'p_noel_blind')).toBe(true);

    // Supprimer la playlist puis sa catégorie : restauration refusée
    // avec message, playlist conservée en corbeille.
    expect((await req('DELETE', '/api/saved/p_noel_blind', adminToken, { confirmName: 'Noël — 1' })).status).toBe(200);
    expect((await req('DELETE', `/api/playlist-categories/${encodeURIComponent('blindtest:noel')}`, adminToken, { confirmName: 'Faux' })).status).toBe(400);
    expect((await req('DELETE', `/api/playlist-categories/${encodeURIComponent('blindtest:noel')}`, adminToken, { confirmName: 'Noël' })).status).toBe(200);
    const refused = await req('POST', '/api/admin/trash/playlists/p_noel_blind/restore', adminToken, {});
    expect(refused.status).toBe(409);
    const refusedBody = await refused.json();
    expect(refusedBody.code).toBe('restore_category_missing');
    expect(refusedBody.error).toContain('Noël');
    expect((await (await req('GET', '/api/admin/trash', adminToken)).json()).playlists).toHaveLength(1);

    // Recréer la catégorie du même nom permet la restauration
    expect((await req('POST', '/api/playlist-categories', adminToken, { gameType: 'blindtest', name: 'Noël', emoji: '🎄' })).status).toBe(200);
    const restored = await req('POST', '/api/admin/trash/playlists/p_noel_blind/restore', adminToken, {});
    expect(restored.status).toBe(200);
    expect((await restored.json()).playlist.categoryName).toBe('Noël');
  });

  test('corbeille expirée : purge définitive à la lecture admin', async () => {
    const statePath = path.join(dataDir, 'admin-state.json');
    const state = JSON.parse(fs.readFileSync(statePath, 'utf-8'));
    const past = Date.now() - 1000;
    state.trash.users.push({
      uid: 'u_expire', deletedAt: past - 30 * 86400000, expiresAt: past,
      user: user('u_expire', 'Expiré', 'expire@exemple.com'),
    });
    state.trash.playlists.push({
      id: 'p_expire', deletedAt: past - 30 * 86400000, expiresAt: past,
      categoryId: 'blindtest:noel', categoryName: 'Noël',
      playlist: pack('p_expire', 'Expirée', 'blindtest', 'blindtest:noel', 1, 9),
    });
    fs.writeFileSync(statePath, JSON.stringify(state));

    const trash = await (await req('GET', '/api/admin/trash', adminToken)).json();
    expect(trash.users.some((u: any) => u.uid === 'u_expire')).toBe(false);
    expect(trash.playlists.some((p: any) => p.id === 'p_expire')).toBe(false);
    const after = fs.readFileSync(statePath, 'utf-8');
    expect(after).not.toContain('u_expire');
    expect(after).not.toContain('p_expire');
    expect((await req('POST', '/api/admin/trash/users/u_expire/restore', adminToken, {})).status).toBe(404);
  });
});

describe('administration — interface', () => {
  const read = (p: string) => fs.readFileSync(path.join(import.meta.dir, '..', p), 'utf-8');

  test('tableau de bord premier onglet, recherche, corbeille, IA en haut de Config', () => {
    const admin = read('src/components/screens/AdminScreen.tsx');
    expect(admin).toContain("useState<AdminTab>('dashboard')");
    expect(admin.indexOf("'dashboard'")).toBeLessThan(admin.indexOf("'rooms'"));
    expect(admin).toContain('Tableau de bord');
    expect(admin).toContain('Rechercher un joueur');
    expect(admin).toContain('filterAndSortPlayers');
    expect(admin).toContain('Corbeille — restauration pendant 30 jours');
    expect(admin).toContain('Dernière sauvegarde');
    // État IA avant les paramètres et le Studio IA ; la collection
    // saisonnière vit dans l'onglet Boutique, plus dans Config.
    expect(admin.indexOf('État de l’IA')).toBeLessThan(admin.indexOf('Paramètres'));
    const configStart = admin.indexOf("État de l’IA");
    expect(admin.slice(configStart)).not.toContain('Collection saisonnière Noël');
    expect(admin.slice(configStart)).not.toContain('handleToggleShopCollection');
  });

  test('playlists : visibilité compacte en haut, recherche, filtres et libellés neutres', () => {
    const panel = read('src/components/AdminPlaylistsPanel.tsx');
    const css = read('src/index.css');
    expect(panel).toContain('filterAndSortPlaylists');
    expect(panel).toContain('Filtrer par jeu');
    expect(panel).toContain('Filtrer par catégorie');
    expect(panel).toContain('sortCategoriesForAdmin');
    expect(panel).toContain('Visibilité des catégories');
    expect(panel).toContain('Rechercher une catégorie');
    expect(panel).toContain('setPlaylistCategoryVisibility');
    expect(panel).toContain('includeHidden: true');
    expect(panel).toContain('MASQUÉE');
    // La visibilité précède génération et longue liste des playlists :
    // accessible dès l'ouverture de l'onglet, sans long défilement.
    expect(panel.indexOf('Visibilité des catégories')).toBeLessThan(panel.indexOf('Générer une playlist'));
    expect(panel.indexOf('Visibilité des catégories')).toBeLessThan(panel.indexOf('Rechercher un titre'));
    expect(panel.indexOf('pill-row')).toBeLessThan(panel.indexOf('Visibilité des catégories'));
    expect(css).toContain('.admin-visibility-section');
    expect(css).toContain('.admin-category-item');
    // Aucune consigne interne dans les libellés affichés.
    for (const internal of ['Noël d’abord', "Noël d'abord", 'niveau 1', 'chantier', 'consigne']) {
      expect(panel).not.toContain(internal);
    }
  });

  test('onglet Boutique : collection saisonnière et catalogue en lecture seule', () => {
    const admin = read('src/components/screens/AdminScreen.tsx');
    expect(admin).toContain("id: 'shop'");
    expect(admin).toContain("name: 'Boutique'");
    expect(admin).toContain("tab === 'shop'");
    expect(admin).toContain('Collection saisonnière Noël');
    expect(admin).toContain("'Forcer l’activation de la collection Noël'");
    expect(admin).toContain('aria-label={ariaLabel}');
    expect(admin).toContain('handleToggleShopCollection');
    expect(admin).toContain('Collection saisonnière Saint-Valentin');
    expect(admin).toContain('Collection saisonnière Pâques');
    for (const family of ['🎭 Avatars', '🖼️ Cadres', '🏷️ Titres', '🟠 Tampons', '🎉 Effets de victoire', '🃏 Jokers']) {
      expect(admin).toContain(family);
    }
    expect(admin).toContain('Catalogue et prix en lecture seule');
    expect(admin).toContain('>Saisonnière</span>');
    expect(admin).toContain('{item.price} ⭐');
    for (const internal of ['Noël d’abord', "Noël d'abord", 'niveau 1', 'chantier', 'consigne']) {
      expect(admin).not.toContain(internal);
    }
  });

  test('pas de raccourci admin sur accueil, accès admin depuis profil, boutique Noël filtrée', () => {
    const home = read('src/components/screens/HomeScreen.tsx');
    expect(home).not.toContain('onOpenAdmin');
    expect(home).not.toContain('> Admin');
    const app = read('src/App.tsx');
    expect(app).not.toContain("setAdminReturnTab('home'); setScreen('admin')");
    expect(app).toContain("setAdminReturnTab('profile'); setScreen('admin')");
    const profile = read('src/components/screens/ProfileScreen.tsx');
    expect(profile).toContain('profile?.isAdmin');
    expect(profile).toContain('Panneau Admin');
    const shop = read('src/components/screens/ShopScreen.tsx');
    expect(shop).toContain('getShopCollections');
    expect(shop).toContain('unlockedCosmetics.includes(itemId(c))');
    expect(shop).toContain('unlockedAvatars.includes(a.id)');
  });
});
