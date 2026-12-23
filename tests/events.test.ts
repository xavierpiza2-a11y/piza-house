import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'fs'; import http from 'http'; import os from 'os'; import path from 'path';
import {
  AppEvent,
  areEventCategoriesOpen,
  defaultNoelEvent,
  eventStateSentence,
  eventStatus,
  isCollectionOnSale,
  resolveActiveEvent,
} from '../src/lib/events';

const root = path.join(import.meta.dir, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf-8');
const ev = (patch: Partial<AppEvent>): AppEvent => ({
  ...defaultNoelEvent(Date.UTC(2026, 11, 21)),
  ...patch,
  toggles: { theme: true, animation: true, shop: true, categories: true, ...(patch.toggles || {}) },
});

describe('moteur événements — résolution', () => {
  const start = Date.UTC(2026, 11, 1, -1);
  const end = Date.UTC(2027, 0, 6, 22, 59, 59);
  test('dates Europe/Paris : avant, pendant, après', () => {
    const noel = ev({ startsAt: start, endsAt: end, manual: 'auto' });
    expect(resolveActiveEvent([noel], start - 1)).toBeNull();
    expect(resolveActiveEvent([noel], start)?.id).toBe('noel');
    expect(resolveActiveEvent([noel], end - 1)?.id).toBe('noel');
    expect(resolveActiveEvent([noel], end)).toBeNull();
    expect(eventStatus(noel, null, start - 1)).toBe('scheduled');
    expect(eventStatus(noel, null, end)).toBe('ended');
  });
  test('manuel prioritaire, désactivation, priorité chevauchement', () => {
    const now = Date.UTC(2026, 11, 21);
    const noel = ev({ priority: 10 });
    const fete = ev({ id: 'fete', name: 'Fête', theme: 'generique', priority: 20, collectionSlug: null, categorySlug: null });
    expect(resolveActiveEvent([noel, fete], now)?.id).toBe('fete');
    expect(resolveActiveEvent([{ ...noel, manual: 'on' }, { ...fete, manual: 'off' }], now)?.id).toBe('noel');
    expect(resolveActiveEvent([{ ...noel, manual: 'off' }], now)).toBeNull();
    expect(resolveActiveEvent([{ ...noel, manual: 'on', startsAt: now + 999999 }], now)?.id).toBe('noel');
  });
  test('phrase d’état sans ambiguïté selon le mode', () => {
    const now = Date.UTC(2026, 11, 21, 12);
    const noel = ev({ startsAt: start, endsAt: end });
    expect(eventStateSentence({ ...noel, manual: 'auto' }, 'noel', now)).toContain('Actif par les dates jusqu’au');
    expect(eventStateSentence({ ...noel, manual: 'on' }, 'noel', now)).toContain('Activé manuellement — les dates sont ignorées');
    expect(eventStateSentence({ ...noel, manual: 'off' }, null, now)).toContain('Désactivé manuellement — les dates sont ignorées');
    expect(eventStateSentence({ ...noel, manual: 'auto' }, null, start - 1)).toContain('Programmé selon les dates');
    expect(eventStateSentence({ ...noel, manual: 'auto' }, null, end)).toContain('Terminé selon les dates');
    expect(eventStateSentence({ ...noel, manual: 'on' }, 'autre', now)).toContain('en attente de priorité');
  });
  test('conflit aperçu/mode : trois positions, aperçu effacé, refresh immédiat', () => {
    const panel = read('src/components/AdminEventsPanel.tsx');
    expect(panel).toContain("['auto', '🗓️ Selon les dates']");
    expect(panel).toContain("['on', '▶️ Activé maintenant']");
    expect(panel).toContain("['off', '⏸️ Désactivé']");
    expect(panel).toContain('aria-pressed={event.manual === mode}');
    expect(panel).toContain('eventStateSentence(event, data.activeId)');
    expect(panel).toContain('refreshRealEvent()');
    expect(panel).not.toContain('window.location.reload()');
    const app = read('src/App.tsx');
    expect(app).toContain('EVENT_REFRESH_EVENT');
    expect(app).toContain('preview={eventPreview}');
    const theme = read('src/components/EventTheme.tsx');
    expect(theme).toContain('Aperçu local sur cet appareil');
    expect(theme).toContain('Quitter l’aperçu');
  });
  test('logo et pastilles Noël mappés seulement quand le thème Noël est actif', () => {
    const assets = read('src/lib/assets3d.ts');
    for (const file of [
      'logo-piza-house.webp', 'logo-piza-house-noel.webp',
      'logo-piza-house-banner.webp', 'logo-piza-house-noel-banner.webp',
      'game-bingo-original.webp',
      'game-blindtest-noel.webp', 'game-bingo-classique-noel.webp',
      'game-bingo-express-noel.webp', 'game-bingo-defi-noel.webp',
      'game-bingo-original-noel.webp',
    ]) {
      expect(assets).toContain(file);
      expect(fs.existsSync(path.join(root, 'src/assets/images/3d', file))).toBe(true);
      expect(fs.statSync(path.join(root, 'src/assets/images/3d', file)).size).toBeLessThan(140000);
    }
    expect(assets).toContain('eventThemeActive');
    expect(assets).toContain('GAME_IMAGES_NOEL[gameType]');
    expect(assets).toContain('GAME_IMAGES[gameType]');
    const home = read('src/components/screens/HomeScreen.tsx');
    expect(home).toContain('home-logo-banner');
    expect(home).toContain('logoBannerImageForEvent(activeEvent)');
    expect(home).not.toContain('originalWideImageForEvent');
    expect(assets).not.toContain('bingo-original-wide');
    expect(assets).not.toContain('bingo-original-noel-wide');
    expect(home).not.toContain('Édition Noël');
    const themeLayer = read('src/components/EventTheme.tsx');
    expect(themeLayer).not.toContain('event-logo-badge');
    expect(themeLayer).not.toContain('Édition Noël');
    const css = read('src/index.css');
    expect(css).toContain('aspect-ratio: 1280 / 600');
    expect(css).not.toContain('.event-logo-badge');
    expect(css).not.toContain('.home-logo-edition');
    expect(home.match(/activeEvent=\{activeEvent\}/g)?.length).toBe(6);
    const entry = read('src/components/screens/GameEntryScreen.tsx');
    expect(entry).toContain('gameImageForEvent(gameType, activeEvent)');
    expect(entry).toContain('<div className="game-entry-hero">');
    expect(entry).not.toContain('game-entry-hero-original');
    expect(css).toContain('.game-entry-hero {');
    expect(css).toContain('width: min(210px, 56vw)');
    expect(css).toContain('aspect-ratio: 1 / 1');
    expect(read('src/components/PersistentTv.tsx')).toContain('logoImageForEvent(activeEvent)');
    expect(read('src/components/screens/TvScreen.tsx')).not.toContain('Édition Noël');
    expect(read('src/components/PersistentTv.tsx')).not.toContain('Édition Noël');
    const panel = read('src/components/AdminEventsPanel.tsx');
    expect(panel).toContain('event-preview-assets');
    expect(panel).toContain('logoImageForEvent(previewEvent)');
    expect(panel).toContain('gameImageForEvent(gameType, previewEvent)');
    expect(panel).toContain('backgroundImageForEvent(kind, previewEvent)');
    for (const file of ['bg-menu-pizahouse-noel.webp','bg-game-blindtest-noel.webp','bg-game-quiz-noel.webp','bg-game-arcade-noel.webp']) {
      expect(assets).toContain(file);
      expect(fs.existsSync(path.join(root, 'src/assets/images/3d', file))).toBe(true);
      expect(fs.statSync(path.join(root, 'src/assets/images/3d', file)).size).toBeLessThan(180000);
    }
    expect(assets).toContain('backgroundImageForEvent');
    expect(assets).toContain('BACKGROUND_IMAGES_NOEL[kind]');
    expect(assets).toContain('BACKGROUND_IMAGES[kind]');
    const appBg = read('src/App.tsx');
    expect(appBg).toContain('backgroundImageForEvent(currentBgKind, activeEvent)');
    expect(appBg).toContain('url(${fallbackBgImage})');
    for (const icon of ['icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'icon-noel-192.png', 'icon-noel-512.png', 'apple-touch-icon-noel.png']) {
      expect(fs.existsSync(path.join(root, 'public/icons', icon))).toBe(true);
    }
  });
  test('toggles boutique/catégories indépendants', () => {
    const now = Date.UTC(2026, 11, 21);
    const noel = ev({ toggles: { theme: true, animation: false, shop: false, categories: true } });
    expect(isCollectionOnSale([noel], 'noel', now)).toBe(false);
    expect(areEventCategoriesOpen([noel], 'noel', now)).toBe(true);
  });
  test('thème client, neige reduced-motion, limite icône documentée', () => {
    const app = read('src/App.tsx');
    expect(app).toContain('getActiveEvent');
    expect(app).toContain('EventThemeLayer');
    const css = read('src/index.css');
    expect(css).toContain(':root[data-event="noel"]');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('.event-snow,.event-hearts,.event-eggs,.event-bats,.event-bubbles,.event-confetti { display:none; }');
    expect(read('src/components/AdminEventsPanel.tsx')).toContain('écran d’accueil Android/iOS');
    const admin = read('src/components/screens/AdminScreen.tsx');
    expect(admin).toContain("import { AdminEventsPanel }");
    expect(admin).toContain("{ id: 'events', label: '🎉 Événements' }");
    expect(admin.indexOf("'events'")).toBeLessThan(admin.indexOf("'rooms'"));
    expect(admin).toContain("tab === 'events'");
    expect(admin).toContain('<AdminEventsPanel />');
    expect(css).toContain('.admin-tabs {\n  display: grid;');
    expect(css).not.toContain('.admin-tabs::-webkit-scrollbar');
    expect(read('README.md')).toContain("écran d'accueil");
  });
});

// Intégration serveur : admin CRUD, boutique conservation, catégories,
// partie déjà créée pendant bascule.
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-events-'));
process.env.DATA_DIR = dataDir;
process.env.SESSION_SECRET = 'test-secret-events';
process.env.ADMIN_EMAIL = 'admin@exemple.com';
const q = (id: number) => ({ id, url: `https://www.deezer.com/track/${id}`, title: `Titre ${id}`, choices: [`Artiste ${id}`, 'X', 'Y', 'Z'], answer: 0 });
fs.writeFileSync(path.join(dataDir, 'saved.json'), JSON.stringify({
  noel1: { id: 'noel1', ownerUid: 'u_admin', title: 'Noël famille', gameType: 'blindtest', categoryId: 'blindtest:noel', count: 20, savedAt: 1, questions: Array.from({ length: 20 }, (_, i) => q(9000 + i)) },
}));
fs.writeFileSync(path.join(dataDir, 'rooms.json'), '{}');
fs.writeFileSync(path.join(dataDir, 'users.json'), JSON.stringify({
  u_admin: { uid: 'u_admin', name: 'Admin', email: 'admin@exemple.com', avatar: 'avatar_rockstar', xp: 0, stars: 5000, unlockedAvatars: ['avatar_rockstar'], badges: [] },
  u_joueur: {
    uid: 'u_joueur', name: 'Joueur', email: 'joueur@exemple.com', avatar: 'avatar_noel_chat', xp: 0, stars: 5000,
    unlockedAvatars: ['avatar_rockstar', 'avatar_noel_chat'], badges: [],
    unlockedCosmetics: ['frame_noel_garland'], equippedCosmetics: { frame: 'frame_noel_garland' },
  },
}));
fs.writeFileSync(path.join(dataDir, 'admin-state.json'), JSON.stringify({
  shopCollections: { noel: true },
  events: [{ ...defaultNoelEvent(), manual: 'on' }],
  trash: { users: [], playlists: [] }, history: [], journal: [],
}));

const express = (await import('express')).default;
const { apiRouter } = await import('../src/server/routes');
const { signSessionToken } = await import('../src/server/auth');
const app = express(); app.use(express.json()); app.use('/api', apiRouter);
const server = app.listen(0); const base = `http://127.0.0.1:${(server.address() as any).port}`;
const adminToken = signSessionToken({ uid: 'u_admin', email: 'admin@exemple.com', isAdmin: true }, process.env.SESSION_SECRET);
const userToken = signSessionToken({ uid: 'u_joueur', email: 'joueur@exemple.com', isAdmin: false }, process.env.SESSION_SECRET);
afterAll(() => server.close());

function req(method: string, pathname: string, token?: string, body?: any, headers: any = {}): Promise<{ status: number; json: () => Promise<any> }> {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : undefined;
    const r = http.request(`${base}${pathname}`, {
      method,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}), ...headers },
    }, (res) => {
      let b = ''; res.on('data', (c) => b += c); res.on('end', () => resolve({ status: res.statusCode || 0, json: async () => JSON.parse(b) }));
    });
    r.on('error', reject); if (data) r.write(data); r.end();
  });
}

describe('moteur événements — serveur', () => {
  test('public actif, admin CRUD protégé, manifest dynamique', async () => {
    const active = await (await req('GET', '/api/events/active')).json();
    expect(active.event.id).toBe('noel');
    expect(active.timezone).toBe('Europe/Paris');
    expect((await req('GET', '/api/admin/events')).status).toBe(401);
    expect((await req('GET', '/api/admin/events', userToken)).status).toBe(403);
    const created = await req('POST', '/api/admin/events', adminToken, {
      name: 'Fête test', theme: 'halloween', manual: 'auto', priority: 5,
      startsAt: Date.now() + 86400000, endsAt: Date.now() + 172800000,
    });
    expect(created.status).toBe(201);
    const payload = await created.json();
    expect(payload.events.find((e: any) => e.id === 'fete-test').status).toBe('scheduled');
    const manifest = await (await req('GET', '/api/events/manifest.json')).json();
    expect(manifest.name).toContain('🎄');
    expect(manifest.theme_color).toBe('#7f1d1d');
    expect(manifest.icons[0].src).toContain('/icons/icon-noel-192.png');
    expect(manifest.icons[1].src).toContain('/icons/icon-noel-512.png');
    expect(manifest.icons[0].purpose).toBe('any');
    expect(manifest.icons[2].src).toContain('/icons/icon-noel-maskable-192.png');
    expect(manifest.icons[2].purpose).toBe('maskable');
    expect(manifest.icons[3].src).toContain('/icons/icon-noel-maskable-512.png');
    expect(manifest.icons[4].src).toContain('/icons/apple-touch-icon-noel.png');
  });

  test('bascule pendant partie : partie continue, nouvelles ventes/catégories fermées, objets conservés', async () => {
    const room = { title: 'Noël', gameType: 'blindtest', categoryId: 'blindtest:noel', hostPlays: true, hostId: 'h1', questions: [], phase: 'lobby', currentQ: 0, players: { h1: { id: 'h1', name: 'Hôte', avatar: 'x' } }, answers: {}, scores: {}, musicStartedAt: null, createdAt: Date.now() };
    const created = await req('POST', '/api/rooms', undefined, { code: 'EVT01', room });
    expect(created.status).toBe(200);

    const off = await req('PUT', '/api/admin/events/noel', adminToken, { manual: 'off' });
    expect(off.status).toBe(200);
    expect((await (await req('GET', '/api/events/active')).json()).event).toBeNull();
    expect((await (await req('GET', '/api/shop/collections')).json()).collections.noel.visible).toBe(false);

    // Partie déjà créée toujours lisible, nouvelle partie Noël refusée.
    expect((await req('GET', '/api/rooms/EVT01')).status).toBe(200);
    const room2 = { ...room };
    expect((await req('POST', '/api/rooms', undefined, { code: 'EVT02', room: room2 })).status).toBe(403);
    const cats = await (await req('GET', '/api/playlist-categories?gameType=blindtest')).json();
    expect(cats.some((c: any) => c.id === 'blindtest:noel')).toBe(false);

    // Nouvel achat Noël refusé, article possédé toujours équipable.
    const buy = await req('POST', '/api/users/u_joueur/buy-cosmetic', userToken, { itemId: 'stamp_noel_tree' });
    expect(buy.status).toBe(403);
    const equip = await req('POST', '/api/users/u_joueur/equip-cosmetic', userToken, { kind: 'frame', itemId: 'frame_noel_garland' });
    expect(equip.status).toBe(200);
    const profile = await equip.json();
    expect(profile.profile?.equippedCosmetics?.frame || profile.equippedCosmetics?.frame).toBe('frame_noel_garland');
    // Avatar Noël possédé toujours portable hors événement.
    const avatar = await req('POST', '/api/users/u_joueur/buy-avatar', userToken, { avatarId: 'avatar_noel_chat' });
    expect(avatar.status).toBe(200);
  });

  test('séquence Xavier : désactiver depuis les dates, réactiver, repasser en dates', async () => {
    // Repartir en mode dates : Noël est dans sa fenêtre le 21 décembre.
    expect((await req('PUT', '/api/admin/events/noel', adminToken, { manual: 'auto', startsAt: Date.now() - 86400000, endsAt: Date.now() + 86400000 })).status).toBe(200);
    expect((await (await req('GET', '/api/events/active')).json()).event?.id).toBe('noel');
    expect((await req('PUT', '/api/admin/events/noel', adminToken, { manual: 'off' })).status).toBe(200);
    expect((await (await req('GET', '/api/events/active')).json()).event).toBeNull();
    expect((await req('PUT', '/api/admin/events/noel', adminToken, { manual: 'on' })).status).toBe(200);
    expect((await (await req('GET', '/api/events/active')).json()).event?.id).toBe('noel');
    expect((await req('PUT', '/api/admin/events/noel', adminToken, { manual: 'auto' })).status).toBe(200);
    const payload = await (await req('GET', '/api/admin/events', adminToken)).json();
    const noel = payload.events.find((e: any) => e.id === 'noel');
    expect(noel.manual).toBe('auto');
    expect(noel.status).toBe('active');
    expect(payload.activeId).toBe('noel');
  });
});
