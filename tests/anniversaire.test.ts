import { describe, expect, test } from 'bun:test';
import fs from 'fs';
import path from 'path';
import { areEventCategoriesOpen, defaultAnniversaireEvent, defaultNoelEvent, isCollectionOnSale, resolveActiveEvent } from '../src/lib/events';
import { BADGE_BY_ID, BADGE_DEFINITIONS } from '../src/lib/progression';
import { ANNIVERSAIRE_AVATAR_IDS, collectionSlugForAvatarId, collectionSlugForCosmeticId, SHOP_COSMETICS } from '../src/lib/shop';
import { defaultCategories, isSeasonalCategory } from '../src/lib/categories';

const root = path.join(import.meta.dir, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('kit Anniversaire', () => {
  test('activation manuelle désactivée par défaut, priorité haute, Noël reste actif', () => {
    const now = Date.UTC(2026, 11, 22, 12);
    const noel = defaultNoelEvent(now);
    const anniv = defaultAnniversaireEvent();
    expect(anniv).toMatchObject({ id: 'anniversaire', theme: 'anniversaire', manual: 'off', startsAt: null, endsAt: null, priority: 60, collectionSlug: 'anniversaire', categorySlug: 'anniversaire' });
    expect(resolveActiveEvent([noel, anniv], now)?.id).toBe('noel');
    const on = { ...anniv, manual: 'on' as const };
    expect(resolveActiveEvent([noel, on], now)?.id).toBe('anniversaire');
    expect(isCollectionOnSale([noel, anniv], 'anniversaire', now)).toBe(false);
    expect(areEventCategoriesOpen([noel, anniv], 'anniversaire', now)).toBe(false);
    expect(isCollectionOnSale([noel, on], 'anniversaire', now)).toBe(true);
    expect(areEventCategoriesOpen([noel, on], 'anniversaire', now)).toBe(true);
    const noShop = { ...on, toggles: { ...on.toggles, shop: false } };
    expect(isCollectionOnSale([noShop], 'anniversaire', now)).toBe(false);
    expect(areEventCategoriesOpen([noShop], 'anniversaire', now)).toBe(true);
  });

  test('catégories saisonnières dans les 4 jeux', () => {
    const cats = defaultCategories(1).filter((c) => c.id.endsWith(':anniversaire'));
    expect(cats).toHaveLength(4);
    for (const cat of cats) {
      expect(cat).toMatchObject({ name: 'Anniversaire', emoji: '🎂' });
      expect(isSeasonalCategory(cat)).toBe(true);
    }
  });

  test('boutique complète aux prix Noël, objets possédés conservés hors événement', () => {
    expect(ANNIVERSAIRE_AVATAR_IDS).toHaveLength(6);
    for (const id of ANNIVERSAIRE_AVATAR_IDS) expect(collectionSlugForAvatarId(id)).toBe('anniversaire');
    const items = SHOP_COSMETICS.filter((c) => collectionSlugForCosmeticId(c.id) === 'anniversaire');
    expect(items).toHaveLength(10);
    expect(Object.fromEntries(items.map((c) => [c.id, c.price]))).toEqual({
      frame_anniversaire_balloons: 450, frame_anniversaire_confetti: 600,
      title_anniversaire_king: 300, title_anniversaire_queen: 400, title_anniversaire_terror: 550,
      stamp_anniversaire_cake: 250, stamp_anniversaire_candle: 300,
      stamp_anniversaire_balloon: 350, stamp_anniversaire_gift: 400,
      victory_anniversaire: 700,
    });
    const constants = read('src/lib/constants.ts');
    const routes = read('src/server/routes.ts');
    for (const [id, price] of Object.entries({
      avatar_anniversaire_chat: 350, avatar_anniversaire_pingouin: 400, avatar_anniversaire_renard: 500,
      avatar_anniversaire_pizza: 600, avatar_anniversaire_hibou: 750, avatar_anniversaire_licorne: 900,
    })) {
      expect(constants).toContain(`id: '${id}'`);
      expect(routes).toContain(`${id}: ${price}`);
    }
  });

  test('badge événement générique sans année, 3 parties complètes', () => {
    expect(BADGE_DEFINITIONS).toHaveLength(48);
    expect(BADGE_BY_ID.anniversaire).toMatchObject({ name: 'Anniversaire', metric: 'anniversaireGames', target: 3 });
    expect(`${BADGE_BY_ID.anniversaire.name} ${BADGE_BY_ID.anniversaire.desc}`).not.toMatch(/20\d\d/);
    expect(read('src/server/routes.ts')).toContain("stats.anniversaireGames = (stats.anniversaireGames || 0) + 1");
  });

  test('thème, assets, manifest, TV et aperçu admin branchés', () => {
    const assets = read('src/lib/assets3d.ts');
    for (const file of [
      'logo-piza-house-anniversaire.webp', 'logo-piza-house-anniversaire-banner.webp',
      'game-blindtest-anniversaire.webp', 'game-bingo-classique-anniversaire.webp',
      'game-bingo-express-anniversaire.webp', 'game-bingo-defi-anniversaire.webp',
      'game-bingo-original-anniversaire.webp', 'bg-menu-pizahouse-anniversaire.webp',
      'bg-game-blindtest-anniversaire.webp', 'bg-game-quiz-anniversaire.webp',
      'bg-game-arcade-anniversaire.webp', 'category-anniversaire.webp',
      'badge-anniversaire.webp', 'victory-anniversaire.webp',
    ]) {
      expect(assets).toContain(file);
      expect(fs.existsSync(path.join(root, 'src/assets/images/3d', file))).toBe(true);
    }
    expect(assets).toContain('BACKGROUND_IMAGES_ANNIVERSAIRE');
    expect(read('src/components/screens/TvScreen.tsx')).toContain('backgroundImageForEvent(bgKind, activeEvent)');
    const css = read('src/index.css');
    expect(css).toContain(':root[data-event="anniversaire"]');
    expect(css).toContain('.event-confetti');
    expect(css).toContain('.event-bubbles,.event-confetti { display:none; }');
    const routes = read('src/server/routes.ts');
    expect(routes).toContain("theme === 'anniversaire' ? 'Piza-House 🎂'");
    for (const icon of ['icon-anniversaire-192.png', 'icon-anniversaire-512.png', 'apple-touch-icon-anniversaire.png']) {
      expect(fs.existsSync(path.join(root, 'public/icons', icon))).toBe(true);
    }
    const panel = read('src/components/AdminEventsPanel.tsx');
    expect(panel).toContain("event.theme === 'anniversaire'");
    expect(read('src/server/db.ts')).toContain('defaultAnniversaireEvent()');
  });
});
