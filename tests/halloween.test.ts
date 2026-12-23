import { describe, expect, test } from 'bun:test';
import fs from 'fs';
import path from 'path';
import { areEventCategoriesOpen, defaultHalloweenEvent, defaultNoelEvent, defaultPaquesEvent, defaultSaintValentinEvent, isCollectionOnSale, resolveActiveEvent } from '../src/lib/events';
import { BADGE_BY_ID, BADGE_DEFINITIONS } from '../src/lib/progression';
import { collectionSlugForAvatarId, collectionSlugForCosmeticId, HALLOWEEN_AVATAR_IDS, SHOP_COSMETICS } from '../src/lib/shop';
import { defaultCategories, isSeasonalCategory } from '../src/lib/categories';

const root = path.join(import.meta.dir, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('kit Halloween', () => {
  test('programmé 3 octobre–3 novembre 2027, Noël reste actif en décembre 2026', () => {
    const now = Date.UTC(2026, 11, 22, 12);
    const noel = defaultNoelEvent(now);
    const valentin = defaultSaintValentinEvent(now);
    const paques = defaultPaquesEvent(now);
    const halloween = defaultHalloweenEvent(now);
    expect(halloween).toMatchObject({ id: 'halloween', theme: 'halloween', manual: 'auto', priority: 40, collectionSlug: 'halloween', categorySlug: 'halloween' });
    // 3 octobre 00:00 Paris (heure d'été UTC+2).
    expect(halloween.startsAt).toBe(Date.UTC(2027, 9, 2, 22));
    // 4 novembre 00:00 Paris (heure d'hiver UTC+1) : le 3 novembre est inclus.
    expect(halloween.endsAt).toBe(Date.UTC(2027, 10, 3, 23));
    const all = [noel, valentin, paques, halloween];
    expect(resolveActiveEvent(all, now)?.id).toBe('noel');
    expect(resolveActiveEvent(all, Date.UTC(2027, 9, 2, 22))?.id).toBe('halloween');
    expect(resolveActiveEvent(all, Date.UTC(2027, 9, 31, 12))?.id).toBe('halloween');
    expect(resolveActiveEvent(all, Date.UTC(2027, 10, 3, 22, 59))?.id).toBe('halloween');
    expect(resolveActiveEvent(all, Date.UTC(2027, 10, 3, 23))).toBeNull();
  });

  test('durées autres événements : quelques jours après, Noël inchangé', () => {
    const now = Date.UTC(2026, 11, 22, 12);
    const valentin = defaultSaintValentinEvent(now);
    expect(valentin.startsAt).toBe(Date.UTC(2027, 0, 18, -1));
    expect(valentin.endsAt).toBe(Date.UTC(2027, 1, 18, -1)); // 17 février inclus
    const paques = defaultPaquesEvent(now);
    expect(paques.startsAt).toBe(Date.UTC(2027, 2, 1, -1));
    expect(paques.endsAt).toBe(Date.UTC(2027, 2, 31, 22)); // 31 mars inclus
    const noel = defaultNoelEvent(now);
    expect(noel.startsAt).toBe(Date.UTC(2026, 11, 1, -1));
    expect(noel.endsAt).toBe(Date.UTC(2027, 0, 6, 22, 59, 59)); // 6 janvier inclus, inchangé
    // Migrations des anciens défauts exacts, dates personnalisées respectées.
    const db = read('src/server/db.ts');
    expect(db).toContain("event.endsAt = Date.UTC(startParis.getUTCFullYear(), 1, 18, -1, 0, 0)");
    expect(db).toContain('event.endsAt === Date.UTC(year, 2, 29, 22, 0, 0)');
    expect(db).toContain('event.endsAt = Date.UTC(year, 2, 31, 22, 0, 0)');
  });

  test('interrupteurs boutique et catégories indépendants', () => {
    const at = Date.UTC(2027, 9, 20, 12);
    const halloween = defaultHalloweenEvent(Date.UTC(2026, 11, 22));
    expect(isCollectionOnSale([halloween], 'halloween', at)).toBe(true);
    expect(areEventCategoriesOpen([halloween], 'halloween', at)).toBe(true);
    const noShop = { ...halloween, toggles: { ...halloween.toggles, shop: false } };
    expect(isCollectionOnSale([noShop], 'halloween', at)).toBe(false);
    expect(areEventCategoriesOpen([noShop], 'halloween', at)).toBe(true);
    const noCats = { ...halloween, toggles: { ...halloween.toggles, categories: false } };
    expect(isCollectionOnSale([noCats], 'halloween', at)).toBe(true);
    expect(areEventCategoriesOpen([noCats], 'halloween', at)).toBe(false);
  });

  test('catégories saisonnières dans les 4 jeux', () => {
    const cats = defaultCategories(1).filter((c) => c.id.endsWith(':halloween'));
    expect(cats).toHaveLength(4);
    for (const cat of cats) {
      expect(cat).toMatchObject({ name: 'Halloween', emoji: '🎃' });
      expect(isSeasonalCategory(cat)).toBe(true);
    }
  });

  test('boutique complète aux prix Noël, objets possédés conservés hors événement', () => {
    expect(HALLOWEEN_AVATAR_IDS).toHaveLength(6);
    for (const id of HALLOWEEN_AVATAR_IDS) expect(collectionSlugForAvatarId(id)).toBe('halloween');
    const items = SHOP_COSMETICS.filter((c) => collectionSlugForCosmeticId(c.id) === 'halloween');
    expect(items).toHaveLength(10);
    expect(Object.fromEntries(items.map((c) => [c.id, c.price]))).toEqual({
      frame_halloween_webs: 450, frame_halloween_pumpkins: 600,
      title_halloween_king: 300, title_halloween_queen: 400, title_halloween_terror: 550,
      stamp_halloween_pumpkin: 250, stamp_halloween_ghost: 300,
      stamp_halloween_bat: 350, stamp_halloween_candy: 400,
      victory_halloween: 700,
    });
    const shop = read('src/components/screens/ShopScreen.tsx');
    expect(shop).toContain('collectionSlugForCosmeticId');
    expect(shop).toContain('unlockedCosmetics.includes(itemId(c))');
    expect(shop).toContain('unlockedAvatars.includes(a.id)');
    const constants = read('src/lib/constants.ts');
    const routes = read('src/server/routes.ts');
    for (const [id, price] of Object.entries({
      avatar_halloween_chat: 350, avatar_halloween_fantome: 400, avatar_halloween_citrouille: 500,
      avatar_halloween_pizza: 600, avatar_halloween_hibou: 750, avatar_halloween_licorne: 900,
    })) {
      expect(constants).toContain(`id: '${id}'`);
      expect(routes).toContain(`${id}: ${price}`);
    }
  });

  test('badge événement générique sans année, 3 parties complètes', () => {
    expect(BADGE_DEFINITIONS).toHaveLength(49);
    expect(BADGE_BY_ID.halloween).toMatchObject({ name: 'Halloween', metric: 'halloweenGames', target: 3 });
    expect(`${BADGE_BY_ID.halloween.name} ${BADGE_BY_ID.halloween.desc}`).not.toMatch(/20\d\d/);
    expect(read('src/server/routes.ts')).toContain("stats.halloweenGames = (stats.halloweenGames || 0) + 1");
  });

  test('thème, assets, manifest, TV et aperçu admin branchés', () => {
    const assets = read('src/lib/assets3d.ts');
    for (const file of [
      'logo-piza-house-halloween.webp', 'logo-piza-house-halloween-banner.webp',
      'game-blindtest-halloween.webp', 'game-bingo-classique-halloween.webp',
      'game-bingo-express-halloween.webp', 'game-bingo-defi-halloween.webp',
      'game-bingo-original-halloween.webp', 'bg-menu-pizahouse-halloween.webp',
      'bg-game-blindtest-halloween.webp', 'bg-game-quiz-halloween.webp',
      'bg-game-arcade-halloween.webp', 'category-halloween.webp',
      'badge-halloween.webp', 'victory-halloween.webp',
    ]) {
      expect(assets).toContain(file);
      expect(fs.existsSync(path.join(root, 'src/assets/images/3d', file))).toBe(true);
    }
    expect(assets).toContain('BACKGROUND_IMAGES_HALLOWEEN');
    expect(read('src/components/screens/TvScreen.tsx')).toContain('backgroundImageForEvent(bgKind, activeEvent)');
    expect(read('src/components/PersistentTv.tsx')).toContain('backgroundImageForEvent(bgKind, activeEvent)');
    const css = read('src/index.css');
    expect(css).toContain(':root[data-event="halloween"]');
    expect(css).toContain('.event-bats');
    expect(css).toContain('.event-snow,.event-hearts,.event-eggs,.event-bats,.event-bubbles,.event-confetti { display:none; }');
    const routes = read('src/server/routes.ts');
    expect(routes).toContain("theme === 'halloween' ? 'Piza-House 🎃'");
    for (const icon of ['icon-halloween-192.png', 'icon-halloween-512.png', 'apple-touch-icon-halloween.png']) {
      expect(fs.existsSync(path.join(root, 'public/icons', icon))).toBe(true);
    }
    const panel = read('src/components/AdminEventsPanel.tsx');
    expect(panel).toContain("event.theme === 'noel' || event.theme === 'saint-valentin' || event.theme === 'paques' || event.theme === 'halloween' || event.theme === 'ete'");
    expect(panel).toContain('logoImageForEvent(previewEvent)');
    expect(panel).toContain('backgroundImageForEvent(kind, previewEvent)');
  });
});
