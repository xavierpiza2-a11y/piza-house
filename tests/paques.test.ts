import { describe, expect, test } from 'bun:test';
import fs from 'fs';
import path from 'path';
import { areEventCategoriesOpen, defaultNoelEvent, defaultPaquesEvent, defaultSaintValentinEvent, isCollectionOnSale, resolveActiveEvent } from '../src/lib/events';
import { BADGE_BY_ID, BADGE_DEFINITIONS } from '../src/lib/progression';
import { collectionSlugForAvatarId, collectionSlugForCosmeticId, PAQUES_AVATAR_IDS, SHOP_COSMETICS } from '../src/lib/shop';
import { defaultCategories, isSeasonalCategory } from '../src/lib/categories';

const root = path.join(import.meta.dir, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('kit Pâques', () => {
  test('programmé 1er–31 mars 2027, Noël puis Saint-Valentin restent prioritaires dans leurs fenêtres', () => {
    const now = Date.UTC(2026, 11, 22, 12);
    const noel = defaultNoelEvent(now);
    const valentin = defaultSaintValentinEvent(now);
    const paques = defaultPaquesEvent(now);
    expect(paques).toMatchObject({ id: 'paques', theme: 'paques', manual: 'auto', priority: 30, collectionSlug: 'paques', categorySlug: 'paques' });
    expect(paques.startsAt).toBe(Date.UTC(2027, 2, 1, -1));
    // 1er avril 00:00 Paris (heure d'été UTC+2) : le 31 mars est inclus.
    expect(paques.endsAt).toBe(Date.UTC(2027, 2, 31, 22));
    expect(resolveActiveEvent([noel, valentin, paques], now)?.id).toBe('noel');
    expect(resolveActiveEvent([noel, valentin, paques], Date.UTC(2027, 1, 14, 12))?.id).toBe('saint-valentin');
    expect(resolveActiveEvent([noel, valentin, paques], Date.UTC(2027, 2, 1, -1))?.id).toBe('paques');
    expect(resolveActiveEvent([noel, valentin, paques], Date.UTC(2027, 2, 31, 21, 59))?.id).toBe('paques');
    expect(resolveActiveEvent([noel, valentin, paques], Date.UTC(2027, 2, 31, 22))).toBeNull();
  });

  test('interrupteurs boutique et catégories indépendants', () => {
    const at = Date.UTC(2027, 2, 20, 12);
    const paques = defaultPaquesEvent(Date.UTC(2026, 11, 22));
    expect(isCollectionOnSale([paques], 'paques', at)).toBe(true);
    expect(areEventCategoriesOpen([paques], 'paques', at)).toBe(true);
    const noShop = { ...paques, toggles: { ...paques.toggles, shop: false } };
    expect(isCollectionOnSale([noShop], 'paques', at)).toBe(false);
    expect(areEventCategoriesOpen([noShop], 'paques', at)).toBe(true);
    const noCats = { ...paques, toggles: { ...paques.toggles, categories: false } };
    expect(isCollectionOnSale([noCats], 'paques', at)).toBe(true);
    expect(areEventCategoriesOpen([noCats], 'paques', at)).toBe(false);
  });

  test('catégories saisonnières dans les 4 jeux', () => {
    const cats = defaultCategories(1).filter((c) => c.id.endsWith(':paques'));
    expect(cats).toHaveLength(4);
    for (const cat of cats) {
      expect(cat).toMatchObject({ name: 'Pâques', emoji: '🐣' });
      expect(isSeasonalCategory(cat)).toBe(true);
    }
  });

  test('boutique complète aux prix Noël, objets possédés conservés hors événement', () => {
    expect(PAQUES_AVATAR_IDS).toHaveLength(6);
    for (const id of PAQUES_AVATAR_IDS) expect(collectionSlugForAvatarId(id)).toBe('paques');
    const items = SHOP_COSMETICS.filter((c) => collectionSlugForCosmeticId(c.id) === 'paques');
    expect(items).toHaveLength(10);
    expect(Object.fromEntries(items.map((c) => [c.id, c.price]))).toEqual({
      frame_paques_eggs: 450, frame_paques_flowers: 600,
      title_paques_king: 300, title_paques_queen: 400, title_paques_terror: 550,
      stamp_paques_egg: 250, stamp_paques_chick: 300,
      stamp_paques_bunny: 350, stamp_paques_carrot: 400,
      victory_paques: 700,
    });
    const shop = read('src/components/screens/ShopScreen.tsx');
    expect(shop).toContain('collectionSlugForCosmeticId');
    expect(shop).toContain('unlockedCosmetics.includes(itemId(c))');
    expect(shop).toContain('unlockedAvatars.includes(a.id)');
    const constants = read('src/lib/constants.ts');
    const routes = read('src/server/routes.ts');
    for (const [id, price] of Object.entries({
      avatar_paques_lapin: 350, avatar_paques_poussin: 400, avatar_paques_chat: 500,
      avatar_paques_pizza: 600, avatar_paques_renard: 750, avatar_paques_licorne: 900,
    })) {
      expect(constants).toContain(`id: '${id}'`);
      expect(routes).toContain(`${id}: ${price}`);
    }
  });

  test('badge événement générique sans année, 3 parties complètes', () => {
    expect(BADGE_DEFINITIONS).toHaveLength(47);
    expect(BADGE_BY_ID.paques).toMatchObject({ name: 'Pâques', metric: 'paquesGames', target: 3 });
    expect(`${BADGE_BY_ID.paques.name} ${BADGE_BY_ID.paques.desc}`).not.toMatch(/20\d\d/);
    expect(read('src/server/routes.ts')).toContain("stats.paquesGames = (stats.paquesGames || 0) + 1");
  });

  test('thème, assets, manifest, TV et aperçu admin branchés', () => {
    const assets = read('src/lib/assets3d.ts');
    for (const file of [
      'logo-piza-house-paques.webp', 'logo-piza-house-paques-banner.webp',
      'game-blindtest-paques.webp', 'game-bingo-classique-paques.webp',
      'game-bingo-express-paques.webp', 'game-bingo-defi-paques.webp',
      'game-bingo-original-paques.webp', 'bg-menu-pizahouse-paques.webp',
      'bg-game-blindtest-paques.webp', 'bg-game-quiz-paques.webp',
      'bg-game-arcade-paques.webp', 'category-paques.webp',
      'badge-paques.webp', 'victory-paques.webp',
    ]) {
      expect(assets).toContain(file);
      expect(fs.existsSync(path.join(root, 'src/assets/images/3d', file))).toBe(true);
    }
    expect(assets).toContain('BACKGROUND_IMAGES_PAQUES');
    expect(read('src/components/screens/TvScreen.tsx')).toContain('backgroundImageForEvent(bgKind, activeEvent)');
    expect(read('src/components/PersistentTv.tsx')).toContain('backgroundImageForEvent(bgKind, activeEvent)');
    const css = read('src/index.css');
    expect(css).toContain(':root[data-event="paques"]');
    expect(css).toContain('.event-eggs');
    expect(css).toContain('.event-snow,.event-hearts,.event-eggs,.event-bats,.event-bubbles,.event-confetti { display:none; }');
    const routes = read('src/server/routes.ts');
    expect(routes).toContain("theme === 'paques' ? 'Piza-House 🐣'");
    for (const icon of ['icon-paques-192.png', 'icon-paques-512.png', 'apple-touch-icon-paques.png']) {
      expect(fs.existsSync(path.join(root, 'public/icons', icon))).toBe(true);
    }
    const panel = read('src/components/AdminEventsPanel.tsx');
    expect(panel).toContain("event.theme === 'noel' || event.theme === 'saint-valentin' || event.theme === 'paques' || event.theme === 'halloween' || event.theme === 'ete'");
    expect(panel).toContain('logoImageForEvent(previewEvent)');
    expect(panel).toContain('backgroundImageForEvent(kind, previewEvent)');
  });
});
