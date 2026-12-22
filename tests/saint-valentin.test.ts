import { describe, expect, test } from 'bun:test';
import fs from 'fs';
import path from 'path';
import { areEventCategoriesOpen, defaultNoelEvent, defaultSaintValentinEvent, isCollectionOnSale, resolveActiveEvent } from '../src/lib/events';
import { BADGE_BY_ID, BADGE_DEFINITIONS } from '../src/lib/progression';
import { collectionSlugForAvatarId, collectionSlugForCosmeticId, SHOP_COSMETICS, VALENTIN_AVATAR_IDS } from '../src/lib/shop';
import { defaultCategories, isSeasonalCategory } from '../src/lib/categories';

const root = path.join(import.meta.dir, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('kit Saint-Valentin', () => {
  test('programmé 18 janvier–17 février 2027, Noël reste actif en décembre 2026', () => {
    const now = Date.UTC(2026, 11, 22, 12);
    const noel = defaultNoelEvent(now);
    const valentin = defaultSaintValentinEvent(now);
    expect(valentin).toMatchObject({ id: 'saint-valentin', theme: 'saint-valentin', manual: 'auto', priority: 20, collectionSlug: 'saint-valentin', categorySlug: 'saint-valentin' });
    expect(valentin.startsAt).toBe(Date.UTC(2027, 0, 18, -1));
    expect(valentin.endsAt).toBe(Date.UTC(2027, 1, 18, -1));
    expect(resolveActiveEvent([noel, valentin], now)?.id).toBe('noel');
    expect(resolveActiveEvent([noel, valentin], Date.UTC(2027, 0, 18, -1))?.id).toBe('saint-valentin');
    expect(resolveActiveEvent([noel, valentin], Date.UTC(2027, 1, 17, 22, 59))?.id).toBe('saint-valentin');
    expect(resolveActiveEvent([noel, valentin], Date.UTC(2027, 1, 18, -1))).toBeNull();
  });

  test('interrupteurs boutique et catégories indépendants', () => {
    const at = Date.UTC(2027, 1, 14, 12);
    const valentin = defaultSaintValentinEvent(Date.UTC(2026, 11, 22));
    expect(isCollectionOnSale([valentin], 'saint-valentin', at)).toBe(true);
    expect(areEventCategoriesOpen([valentin], 'saint-valentin', at)).toBe(true);
    const noShop = { ...valentin, toggles: { ...valentin.toggles, shop: false } };
    expect(isCollectionOnSale([noShop], 'saint-valentin', at)).toBe(false);
    expect(areEventCategoriesOpen([noShop], 'saint-valentin', at)).toBe(true);
    const noCats = { ...valentin, toggles: { ...valentin.toggles, categories: false } };
    expect(isCollectionOnSale([noCats], 'saint-valentin', at)).toBe(true);
    expect(areEventCategoriesOpen([noCats], 'saint-valentin', at)).toBe(false);
  });

  test('catégories saisonnières dans les 4 jeux', () => {
    const cats = defaultCategories(1).filter((c) => c.id.endsWith(':saint-valentin'));
    expect(cats).toHaveLength(4);
    for (const cat of cats) {
      expect(cat).toMatchObject({ name: 'Saint-Valentin', emoji: '💘' });
      expect(isSeasonalCategory(cat)).toBe(true);
    }
  });

  test('boutique complète aux prix Noël', () => {
    expect(VALENTIN_AVATAR_IDS).toHaveLength(6);
    for (const id of VALENTIN_AVATAR_IDS) expect(collectionSlugForAvatarId(id)).toBe('saint-valentin');
    const items = SHOP_COSMETICS.filter((c) => collectionSlugForCosmeticId(c.id) === 'saint-valentin');
    expect(items).toHaveLength(10);
    expect(Object.fromEntries(items.map((c) => [c.id, c.price]))).toEqual({
      frame_valentin_hearts: 450, frame_valentin_roses: 600,
      title_valentin_king: 300, title_valentin_queen: 400, title_valentin_terror: 550,
      stamp_valentin_heart: 250, stamp_valentin_rose: 300,
      stamp_valentin_cupidon: 350, stamp_valentin_letter: 400,
      victory_valentin: 700,
    });
    const shop = read('src/components/screens/ShopScreen.tsx');
    expect(shop).toContain('collectionSlugForCosmeticId');
    expect(shop).toContain('unlockedCosmetics.includes(itemId(c))');
    expect(shop).toContain('unlockedAvatars.includes(a.id)');
  });

  test('badges événements génériques sans année', () => {
    expect(BADGE_DEFINITIONS).toHaveLength(47);
    expect(BADGE_BY_ID.noel_2026).toMatchObject({ name: 'Noël', metric: 'noel2026Games', target: 3 });
    expect(BADGE_BY_ID.saint_valentin).toMatchObject({ name: 'Saint-Valentin', metric: 'saintValentinGames', target: 3 });
    for (const badge of [BADGE_BY_ID.noel_2026, BADGE_BY_ID.saint_valentin]) {
      expect(`${badge.name} ${badge.desc}`).not.toMatch(/20\d\d/);
    }
    expect(read('src/server/routes.ts')).toContain("stats.saintValentinGames = (stats.saintValentinGames || 0) + 1");
  });

  test('thème, assets, manifest, TV et aperçu admin branchés', () => {
    const assets = read('src/lib/assets3d.ts');
    for (const file of [
      'logo-piza-house-saint-valentin.webp', 'logo-piza-house-saint-valentin-banner.webp',
      'game-blindtest-saint-valentin.webp', 'game-bingo-classique-saint-valentin.webp',
      'game-bingo-express-saint-valentin.webp', 'game-bingo-defi-saint-valentin.webp',
      'game-bingo-original-saint-valentin.webp', 'bg-menu-pizahouse-saint-valentin.webp',
      'bg-game-blindtest-saint-valentin.webp', 'bg-game-quiz-saint-valentin.webp',
      'bg-game-arcade-saint-valentin.webp', 'category-saint-valentin.webp',
      'badge-saint-valentin.webp', 'victory-valentin.webp',
    ]) {
      expect(assets).toContain(file);
      expect(fs.existsSync(path.join(root, 'src/assets/images/3d', file))).toBe(true);
    }
    expect(assets).toContain('BACKGROUND_IMAGES_SAINT_VALENTIN');
    expect(read('src/components/screens/TvScreen.tsx')).toContain('backgroundImageForEvent(bgKind, activeEvent)');
    expect(read('src/components/PersistentTv.tsx')).toContain('backgroundImageForEvent(bgKind, activeEvent)');
    const css = read('src/index.css');
    expect(css).toContain(':root[data-event="saint-valentin"]');
    expect(css).toContain('.event-hearts');
    expect(css).toContain('.event-snow,.event-hearts,.event-eggs,.event-bats,.event-bubbles,.event-confetti { display:none; }');
    const routes = read('src/server/routes.ts');
    expect(routes).toContain("name: theme === 'noel' ? 'Piza-House 🎄' : theme === 'saint-valentin' ? 'Piza-House 💘'");
    expect(routes).toContain('/icons/icon${theme ? `-${theme}` : \'\'}-192.png');
    expect(routes).toContain('/icons/apple-touch-icon${theme ? `-${theme}` : \'\'}.png');
    for (const icon of ['icon-saint-valentin-192.png', 'icon-saint-valentin-512.png', 'apple-touch-icon-saint-valentin.png']) {
      expect(fs.existsSync(path.join(root, 'public/icons', icon))).toBe(true);
    }
    const panel = read('src/components/AdminEventsPanel.tsx');
    expect(panel).toContain("event.theme === 'noel' || event.theme === 'saint-valentin' || event.theme === 'paques' || event.theme === 'halloween' || event.theme === 'ete'");
    expect(panel).toContain('logoImageForEvent(previewEvent)');
    expect(panel).toContain('backgroundImageForEvent(kind, previewEvent)');
  });
});
