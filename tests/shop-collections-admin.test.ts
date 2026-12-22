import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import {
  defaultAnniversaireEvent,
  defaultEteEvent,
  defaultHalloweenEvent,
  defaultNoelEvent,
  defaultPaquesEvent,
  defaultSaintValentinEvent,
  shopCollectionState,
} from '../src/lib/events';

const root = path.join(import.meta.dir, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('collections boutique admin — logique', () => {
  test('activation forcée, désactivation = retour automatique sans masquage forcé', () => {
    const now = Date.UTC(2026, 11, 22, 12);
    const ete = { ...defaultEteEvent(now), manual: 'on' as const };
    const halloween = defaultHalloweenEvent(now);
    // Un autre événement est actif : Halloween automatique est fermée,
    // même si son interrupteur boutique interne est activé.
    expect(shopCollectionState([ete, halloween], 'halloween', {}, now)).toEqual({
      visible: false, forced: null, eventVisible: false, source: 'hidden',
    });
    expect(shopCollectionState([ete, halloween], 'ete', {}, now)).toEqual({
      visible: true, forced: null, eventVisible: true, source: 'event',
    });
    // Bouton Boutique admin : visible tout de suite, hors événement.
    expect(shopCollectionState([ete, halloween], 'halloween', { halloween: true }, now)).toEqual({
      visible: true, forced: true, eventVisible: false, source: 'admin',
    });
    // Forçage pendant son propre événement : toujours visible.
    expect(shopCollectionState([ete], 'ete', { ete: true }, now)).toEqual({
      visible: true, forced: true, eventVisible: true, source: 'admin',
    });
    // Désactiver retire le forçage : un ancien false stocké ne masque
    // jamais une collection dont l'événement est actif...
    expect(shopCollectionState([ete], 'ete', { ete: false } as any, now)).toEqual({
      visible: true, forced: null, eventVisible: true, source: 'event',
    });
    // ...et hors événement, l'automatique la laisse simplement masquée.
    expect(shopCollectionState([ete, halloween], 'halloween', { halloween: false } as any, now)).toEqual({
      visible: false, forced: null, eventVisible: false, source: 'hidden',
    });
  });

  test('interface : interrupteur de forçage clair, état serveur, boutique joueur sans cache', () => {
    const admin = read('src/components/screens/AdminScreen.tsx');
    expect(admin).toContain('Activation forcée ici : visible côté joueur même hors événement');
    expect(admin).toContain('Automatique : visible côté joueur car l’événement est actif');
    expect(admin).toContain('Automatique : masquée côté joueur car l’événement n’est pas actif');
    expect(admin).toContain('Désactivée ici, tout se remet normalement');
    expect(admin).toContain('aria-checked={state?.forced === true}');
    expect(admin).not.toContain('forced === false');
    expect(admin).not.toContain('Revenir en automatique selon l’événement');
    expect(admin).toContain('applyShopCollections(r.collections)');
    expect(admin).not.toContain('setShopCollections(prev=>');
    const api = read('src/lib/api.ts');
    expect(api).toContain("apiFetch(`${API_BASE}/shop/collections`, { cache: 'no-store' })");
    const shop = read('src/components/screens/ShopScreen.tsx');
    expect(shop).toContain('EVENT_REFRESH_EVENT');
    expect(shop).toContain("document.addEventListener('visibilitychange', onVisible)");
    expect(shop).toContain('unlockedCosmetics.includes(itemId(c))');
    expect(shop).toContain('unlockedAvatars.includes(a.id)');
  });
});

// Intégration : cas signalé en test, Été actif manuellement pendant
// que Xavier active une autre collection depuis Boutique admin.
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-shop-collections-'));
process.env.DATA_DIR = dataDir;
process.env.SESSION_SECRET = 'test-shop-collections-secret';
process.env.ADMIN_EMAIL = 'admin@exemple.com';
fs.writeFileSync(path.join(dataDir, 'saved.json'), '{}');
fs.writeFileSync(path.join(dataDir, 'rooms.json'), '{}');
fs.writeFileSync(path.join(dataDir, 'users.json'), JSON.stringify({
  u_admin: { uid: 'u_admin', name: 'Admin', email: 'admin@exemple.com', avatar: 'avatar_rockstar', xp: 0, stars: 5000, unlockedAvatars: ['avatar_rockstar'], badges: [] },
  u_joueur: {
    uid: 'u_joueur', name: 'Joueur', email: 'joueur@exemple.com', avatar: 'avatar_rockstar', xp: 0, stars: 5000,
    unlockedAvatars: ['avatar_rockstar'], badges: [], unlockedCosmetics: [], equippedCosmetics: {},
  },
}));
const now = Date.now();
fs.writeFileSync(path.join(dataDir, 'admin-state.json'), JSON.stringify({
  shopCollections: { noel: true },
  seededEventIds: ['noel', 'saint-valentin', 'paques', 'halloween', 'ete', 'anniversaire'],
  events: [
    { ...defaultNoelEvent(now), manual: 'off' },
    defaultSaintValentinEvent(now),
    defaultPaquesEvent(now),
    defaultHalloweenEvent(now),
    { ...defaultEteEvent(now), manual: 'on' },
    defaultAnniversaireEvent(),
  ],
  trash: { users: [], playlists: [] }, history: [], journal: [],
}));

const express = (await import('express')).default;
const { apiRouter } = await import('../src/server/routes');
const { signSessionToken } = await import('../src/server/auth');
const app = express(); app.use(express.json()); app.use('/api', apiRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as any).port}`;
const adminToken = signSessionToken({ uid: 'u_admin', email: 'admin@exemple.com', isAdmin: true }, process.env.SESSION_SECRET);
const userToken = signSessionToken({ uid: 'u_joueur', email: 'joueur@exemple.com', isAdmin: false }, process.env.SESSION_SECRET);
afterAll(() => server.close());

function req(method: string, pathname: string, token?: string, body?: any) {
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; json: () => Promise<any> }>((resolve, reject) => {
    const data = body === undefined ? undefined : JSON.stringify(body);
    const r = http.request(`${base}${pathname}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
      },
    }, (res) => {
      let b = '';
      res.on('data', (c) => { b += c; });
      res.on('end', () => resolve({ status: res.statusCode || 0, headers: res.headers, json: async () => JSON.parse(b) }));
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

describe('collections boutique admin — serveur', () => {
  test('activation Boutique = visible et achetable même pendant un autre événement', async () => {
    const beforeRes = await req('GET', '/api/shop/collections');
    expect(beforeRes.headers['cache-control']).toContain('no-store');
    const before = await beforeRes.json();
    expect(before.collections.ete).toMatchObject({ visible: true, forced: null, source: 'event' });
    expect(before.collections.halloween).toMatchObject({ visible: false, forced: null, eventVisible: false });
    expect(before.collections.noel.visible).toBe(false);
    expect(before.collections.anniversaire.visible).toBe(false);

    // Joueur non admin refusé.
    expect((await req('PUT', '/api/admin/shop-collections/halloween', userToken, { visible: true })).status).toBe(403);

    const on = await req('PUT', '/api/admin/shop-collections/halloween', adminToken, { visible: true });
    expect(on.status).toBe(200);
    expect((await on.json()).collections.halloween).toEqual({
      visible: true, forced: true, eventVisible: false, source: 'admin',
    });
    const publicAfter = await (await req('GET', '/api/shop/collections')).json();
    expect(publicAfter.collections.halloween.visible).toBe(true);
    const dash = await (await req('GET', '/api/admin/dashboard', adminToken)).json();
    expect(dash.shopCollections.halloween).toMatchObject({ visible: true, forced: true, source: 'admin' });

    // Achat cosmétique et avatar Halloween possibles hors événement.
    expect((await req('POST', '/api/users/u_joueur/buy-cosmetic', userToken, { itemId: 'stamp_halloween_pumpkin' })).status).toBe(200);
    expect((await req('POST', '/api/users/u_joueur/buy-avatar', userToken, { avatarId: 'avatar_halloween_chat' })).status).toBe(200);

    // Désactivation hors événement : retour automatique, donc masquée
    // puisque Halloween n'est pas l'événement actif. Nouveaux achats
    // refusés, possédés conservés, aucun forçage masqué stocké.
    const off = await req('PUT', '/api/admin/shop-collections/halloween', adminToken, { visible: false });
    expect((await off.json()).collections.halloween).toEqual({
      visible: false, forced: null, eventVisible: false, source: 'hidden',
    });
    const buy = await req('POST', '/api/users/u_joueur/buy-cosmetic', userToken, { itemId: 'stamp_halloween_ghost' });
    expect(buy.status).toBe(403);
    expect((await buy.json()).code).toBe('shop_collection_hidden');
    expect((await req('POST', '/api/users/u_joueur/equip-cosmetic', userToken, { kind: 'stamp', itemId: 'stamp_halloween_pumpkin' })).status).toBe(200);
    expect((await req('POST', '/api/users/u_joueur/buy-avatar', userToken, { avatarId: 'avatar_halloween_chat' })).status).toBe(200);

    // null reste accepté comme synonyme de retour automatique.
    const auto = await req('PUT', '/api/admin/shop-collections/halloween', adminToken, { visible: null });
    expect((await auto.json()).collections.halloween).toMatchObject({ visible: false, forced: null, source: 'hidden' });

    // Cas événement actif : forcer Été puis désactiver ne masque rien,
    // tout se remet normalement en automatique visible et achetable.
    const eteOn = await req('PUT', '/api/admin/shop-collections/ete', adminToken, { visible: true });
    expect((await eteOn.json()).collections.ete).toEqual({
      visible: true, forced: true, eventVisible: true, source: 'admin',
    });
    const eteOff = await req('PUT', '/api/admin/shop-collections/ete', adminToken, { visible: false });
    expect((await eteOff.json()).collections.ete).toEqual({
      visible: true, forced: null, eventVisible: true, source: 'event',
    });
    expect((await req('POST', '/api/users/u_joueur/buy-cosmetic', userToken, { itemId: 'stamp_ete_sun' })).status).toBe(200);
  });

  test('modifier l’interrupteur boutique de l’événement rend la main à l’automatique', async () => {
    await req('PUT', '/api/admin/shop-collections/paques', adminToken, { visible: true });
    expect((await (await req('GET', '/api/shop/collections')).json()).collections.paques.visible).toBe(true);
    const events = await (await req('GET', '/api/admin/events', adminToken)).json();
    const paques = events.events.find((e: any) => e.id === 'paques');
    const updated = await req('PUT', '/api/admin/events/paques', adminToken, {
      toggles: { ...paques.toggles, shop: false },
    });
    expect(updated.status).toBe(200);
    const after = await (await req('GET', '/api/shop/collections')).json();
    expect(after.collections.paques).toMatchObject({ visible: false, forced: null, source: 'hidden' });
  });
});
