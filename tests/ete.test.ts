import { describe, expect, test } from 'bun:test';
import fs from 'fs';
import path from 'path';
import { areEventCategoriesOpen, defaultEteEvent, defaultHalloweenEvent, defaultNoelEvent, defaultPaquesEvent, defaultSaintValentinEvent, isCollectionOnSale, resolveActiveEvent } from '../src/lib/events';
import { BADGE_BY_ID, BADGE_DEFINITIONS } from '../src/lib/progression';
import { collectionSlugForAvatarId, collectionSlugForCosmeticId, ETE_AVATAR_IDS, SHOP_COSMETICS } from '../src/lib/shop';
import { defaultCategories, isSeasonalCategory } from '../src/lib/categories';

const root = path.join(import.meta.dir, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('kit Été', () => {
  test('programmé 1er juillet–2 août 2027, Noël reste actif en décembre 2026', () => {
    const now = Date.UTC(2026, 11, 22, 12);
    const all = [defaultNoelEvent(now), defaultSaintValentinEvent(now), defaultPaquesEvent(now), defaultHalloweenEvent(now), defaultEteEvent(now)];
    const ete = all[4];
    expect(ete).toMatchObject({ id: 'ete', theme: 'ete', manual: 'auto', priority: 50, collectionSlug: 'ete', categorySlug: 'ete' });
    // 1er juillet 00:00 Paris (heure d'été UTC+2).
    expect(ete.startsAt).toBe(Date.UTC(2027, 5, 30, 22));
    // 3 août 00:00 Paris : le 2 août est inclus.
    expect(ete.endsAt).toBe(Date.UTC(2027, 7, 2, 22));
    expect(resolveActiveEvent(all, now)?.id).toBe('noel');
    expect(resolveActiveEvent(all, Date.UTC(2027, 5, 30, 22))?.id).toBe('ete');
    expect(resolveActiveEvent(all, Date.UTC(2027, 6, 14, 12))?.id).toBe('ete');
    expect(resolveActiveEvent(all, Date.UTC(2027, 7, 2, 21, 59))?.id).toBe('ete');
    expect(resolveActiveEvent(all, Date.UTC(2027, 7, 2, 22))).toBeNull();
  });

  test('interrupteurs boutique et catégories indépendants', () => {
    const at = Date.UTC(2027, 6, 15, 12);
    const ete = defaultEteEvent(Date.UTC(2026, 11, 22));
    expect(isCollectionOnSale([ete], 'ete', at)).toBe(true);
    expect(areEventCategoriesOpen([ete], 'ete', at)).toBe(true);
    const noShop = { ...ete, toggles: { ...ete.toggles, shop: false } };
    expect(isCollectionOnSale([noShop], 'ete', at)).toBe(false);
    expect(areEventCategoriesOpen([noShop], 'ete', at)).toBe(true);
    const noCats = { ...ete, toggles: { ...ete.toggles, categories: false } };
    expect(isCollectionOnSale([noCats], 'ete', at)).toBe(true);
    expect(areEventCategoriesOpen([noCats], 'ete', at)).toBe(false);
  });

  test('catégories saisonnières dans les 4 jeux', () => {
    const cats = defaultCategories(1).filter((c) => c.id.endsWith(':ete'));
    expect(cats).toHaveLength(4);
    for (const cat of cats) {
      expect(cat).toMatchObject({ name: 'Été', emoji: '☀️' });
      expect(isSeasonalCategory(cat)).toBe(true);
    }
  });

  test('boutique complète aux prix Noël, objets possédés conservés hors événement', () => {
    expect(ETE_AVATAR_IDS).toHaveLength(6);
    for (const id of ETE_AVATAR_IDS) expect(collectionSlugForAvatarId(id)).toBe('ete');
    const items = SHOP_COSMETICS.filter((c) => collectionSlugForCosmeticId(c.id) === 'ete');
    expect(items).toHaveLength(10);
    expect(Object.fromEntries(items.map((c) => [c.id, c.price]))).toEqual({
      frame_ete_waves: 450, frame_ete_palms: 600,
      title_ete_king: 300, title_ete_queen: 400, title_ete_terror: 550,
      stamp_ete_sun: 250, stamp_ete_icecream: 300,
      stamp_ete_buoy: 350, stamp_ete_palm: 400,
      victory_ete: 700,
    });
    const shop = read('src/components/screens/ShopScreen.tsx');
    expect(shop).toContain('collectionSlugForCosmeticId');
    expect(shop).toContain('unlockedCosmetics.includes(itemId(c))');
    expect(shop).toContain('unlockedAvatars.includes(a.id)');
    const constants = read('src/lib/constants.ts');
    const routes = read('src/server/routes.ts');
    for (const [id, price] of Object.entries({
      avatar_ete_chat: 350, avatar_ete_pingouin: 400, avatar_ete_renard: 500,
      avatar_ete_pizza: 600, avatar_ete_hibou: 750, avatar_ete_licorne: 900,
    })) {
      expect(constants).toContain(`id: '${id}'`);
      expect(routes).toContain(`${id}: ${price}`);
    }
  });

  test('badge événement générique sans année, 3 parties complètes', () => {
    expect(BADGE_DEFINITIONS).toHaveLength(49);
    expect(BADGE_BY_ID.ete).toMatchObject({ name: 'Été', metric: 'eteGames', target: 3 });
    expect(`${BADGE_BY_ID.ete.name} ${BADGE_BY_ID.ete.desc}`).not.toMatch(/20\d\d/);
    expect(read('src/server/routes.ts')).toContain("stats.eteGames = (stats.eteGames || 0) + 1");
  });

  test('thème, assets, manifest, TV et aperçu admin branchés', () => {
    const assets = read('src/lib/assets3d.ts');
    for (const file of [
      'logo-piza-house-ete.webp', 'logo-piza-house-ete-banner.webp',
      'game-blindtest-ete.webp', 'game-bingo-classique-ete.webp',
      'game-bingo-express-ete.webp', 'game-bingo-defi-ete.webp',
      'game-bingo-original-ete.webp', 'bg-menu-pizahouse-ete.webp',
      'bg-game-blindtest-ete.webp', 'bg-game-quiz-ete.webp',
      'bg-game-arcade-ete.webp', 'category-ete.webp',
      'badge-ete.webp', 'victory-ete.webp',
    ]) {
      expect(assets).toContain(file);
      expect(fs.existsSync(path.join(root, 'src/assets/images/3d', file))).toBe(true);
    }
    expect(assets).toContain('BACKGROUND_IMAGES_ETE');
    expect(read('src/components/screens/TvScreen.tsx')).toContain('backgroundImageForEvent(bgKind, activeEvent)');
    expect(read('src/components/PersistentTv.tsx')).toContain('backgroundImageForEvent(bgKind, activeEvent)');
    const css = read('src/index.css');
    expect(css).toContain(':root[data-event="ete"]');
    expect(css).toContain('.event-bubbles');
    expect(css).toContain('.event-snow,.event-hearts,.event-eggs,.event-bats,.event-bubbles,.event-confetti { display:none; }');
    const routes = read('src/server/routes.ts');
    expect(routes).toContain("theme === 'ete' ? 'Piza-House ☀️'");
    for (const icon of ['icon-ete-192.png', 'icon-ete-512.png', 'apple-touch-icon-ete.png']) {
      expect(fs.existsSync(path.join(root, 'public/icons', icon))).toBe(true);
    }
    const panel = read('src/components/AdminEventsPanel.tsx');
    expect(panel).toContain("event.theme === 'noel' || event.theme === 'saint-valentin' || event.theme === 'paques' || event.theme === 'halloween' || event.theme === 'ete'");
    expect(panel).toContain('logoImageForEvent(previewEvent)');
    expect(panel).toContain('backgroundImageForEvent(kind, previewEvent)');
  });
});
