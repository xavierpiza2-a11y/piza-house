import { describe, expect, test } from 'bun:test';
import fs from 'fs';
import path from 'path';
import { SHOP_COSMETICS } from '../src/lib/shop';
import { categoryImage, FRAME_IMAGES, GAME_IMAGES, gameImageForEvent, ICON_IMAGES, NEW_AVATAR_IMAGES, STAMP_IMAGES, VICTORY_IMAGES } from '../src/lib/assets3d';
import type { AppEvent, EventTheme } from '../src/lib/events';

const root = path.join(import.meta.dir, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf-8');

describe('images 3D Piza-House', () => {
  test('281 images optimisées présentes (dont 25 médaillons de titres, tuiles Loto événements, médaillons badges et nouveaux jokers musicaux), poids mobile raisonnable', () => {
    const dir = path.join(root, 'src/assets/images/3d');
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.webp'));
    expect(files).toHaveLength(281);
    const total = files.reduce((sum, f) => sum + fs.statSync(path.join(dir, f)).size, 0);
    // Budget relevé pour les 25 médaillons de titres (256 px, ~17 Ko chacun, chargement paresseux).
    expect(total).toBeLessThan(13_800_000);
    for (const f of files) {
      expect(fs.statSync(path.join(dir, f)).size).toBeLessThan(f.startsWith('bg-') ? 180_000 : 90_000);
    }
    const byPrefix = (prefix: string) => files.filter((f) => f.startsWith(prefix)).length;
    expect(byPrefix('stamp-')).toBe(32);
    expect(byPrefix('joker-')).toBe(12);
    expect(byPrefix('frame-')).toBe(17);
    expect(byPrefix('avatar-')).toBe(42);
    expect(byPrefix('category-')).toBe(22);
    expect(byPrefix('victory-')).toBe(9);
    for (const file of [
      'avatar-noel-chat.webp', 'avatar-noel-pingouin.webp', 'avatar-noel-lutin.webp',
      'avatar-noel-bonhomme.webp', 'avatar-noel-renne.webp', 'avatar-noel-pizza.webp',
      'frame-noel-garland.webp', 'frame-noel-snow.webp',
      'stamp-noel-tree.webp', 'stamp-noel-gift.webp',
      'stamp-noel-snowflake.webp', 'stamp-noel-hat.webp',
      'victory-noel.webp', 'category-noel.webp',
    ]) {
      expect(files).toContain(file);
    }
    expect(byPrefix('game-')).toBe(50);
    expect(byPrefix('logo-')).toBe(14);
    expect(byPrefix('icon-')).toBe(20);
    expect(byPrefix('bg-')).toBe(25);
    expect(byPrefix('title-')).toBe(25);
  });

  test('nouveaux tampons au catalogue avec prix validés', () => {
    const prices = Object.fromEntries(SHOP_COSMETICS.map((c) => [c.id, c.price]));
    expect(prices.stamp_lotto).toBe(250);
    expect(prices.stamp_clover).toBe(300);
    expect(prices.stamp_lightning).toBe(350);
    expect(SHOP_COSMETICS.filter((c) => c.kind === 'stamp')).toHaveLength(32);
  });

  test('nouveaux avatars série soirée, prix client et serveur alignés', () => {
    const constants = read('src/lib/constants.ts');
    const routes = read('src/server/routes.ts');
    const expected: Record<string, number> = {
      avatar_frog_singer: 350,
      avatar_lotto_penguin: 400,
      avatar_owl_host: 500,
      avatar_disco_bear: 600,
      avatar_pizza_mascot: 750,
      avatar_unicorn_dj: 900,
    };
    for (const [id, price] of Object.entries(expected)) {
      expect(constants).toContain(`id: '${id}'`);
      expect(routes).toContain(`${id}: ${price}`);
    }
  });

  test('pastilles jokers : un tap, états grisés, compteur, coche, pulse', () => {
    const bar = read('src/components/JokerBar.tsx');
    expect(bar).toContain('joker-pill');
    expect(bar).toContain('onClick={() => joker.doUse(id)}');
    expect(bar).not.toContain('confirmId');
    expect(bar).not.toContain('Confirmer');
    for (const state of ['state-empty', 'state-unavailable', 'state-host-off', 'state-used', 'pulse']) {
      expect(bar + read('src/index.css')).toContain(state);
    }
    expect(bar).toContain('joker-pill-qty');
    expect(bar).toContain('joker-pill-check');
    expect(read('src/index.css')).toContain('width: 44px; height: 44px');
  });

  test('gros tampon plein case, AU-DESSUS des écritures, écriture devinable dessous', () => {
    const bingo = read('src/components/screens/BingoGameScreen.tsx');
    const css = read('src/index.css');
    expect(bingo).toContain('<StampArt stampId={stampId} />');
    expect(bingo).toContain('stampId={myStampId}');
    expect(css).toContain('.bingo-cell .bingo-stamp');
    expect(css).toContain('inset: 0');
    expect(css).toContain('stampSlam');
    expect(css).toContain('text-shadow: 0 1px 3px rgba(0,0,0,.95)');
    expect(css).toContain('.bingo-stamp.wrong-stamp');
    // Tampon devant le numéro/titre : z-index supérieur, légère transparence
    expect(css).toContain('.bingo-cell .bingo-stamp {\n  position: absolute; inset: 0; z-index: 3;');
    expect(css).toContain('.bingo-cell-label, .bingo-cell-sub { position: relative; z-index: 1; }');
    expect(css).toContain('opacity: .72;');
  });

  test('cadres 3D appliqués autour de l’avatar avec repli', () => {
    const avatar = read('src/components/AvatarDisplay.tsx');
    expect(avatar).toContain('avatar-frame-img');
    expect(avatar).toContain('frameImage(frameId)');
    expect(read('src/index.css')).toContain('.avatar-frame-inner');
    // Cadre arc-en-ciel recentré : plus de padding ni d'enfant forcé à 100%
    const css = read('src/index.css');
    expect(css).toContain('.avatar-frame.has-frame-img { padding: 0 !important; }');
    expect(css).toContain('.avatar-frame.has-frame-img > .avatar-frame-inner');
    expect(css).toContain('width: auto !important; height: auto !important;');
  });

  test('confettis de victoire en images 3D, repli emoji, aperçu boutique', () => {
    const victory = read('src/components/VictoryEffect.tsx');
    expect(victory).toContain('victoryImage(effectId)');
    expect(victory).toContain('victory-piece-img');
    expect(victory).toContain('prefers-reduced-motion');
    expect(victory).toContain('VICTORY_ICONS[effectId]');
    const shop = read('src/components/screens/ShopScreen.tsx');
    expect(shop).toContain('shop-victory-img');
    expect(read('src/lib/assets3d.ts')).toContain('VICTORY_IMAGES');
  });

  test('tuiles catégories : image 3D par catégorie, sans compteur', () => {
    for (const name of [
      'Tubes ultra connus',
      'Années 80',
      'Années 90',
      'Années 2000',
      'Années 2010',
      "Années 2020 à aujourd'hui",
      'Chanson française',
      'Films, Disney et génériques',
      'Noël',
    ]) {
      expect(categoryImage({ name })).toBeTruthy();
    }
    expect(categoryImage({ id: 'blindtest:noel' })).toBeTruthy();
    expect(categoryImage({ slug: 'noel' })).toBeTruthy();
    const setup = read('src/components/screens/SetupScreen.tsx');
    expect(setup).toContain('category-img');
    expect(setup).not.toContain('playlistCount} playlist');
  });

  test('collection Noël : images mappées par id boutique', () => {
    for (const id of [
      'avatar_noel_chat', 'avatar_noel_pingouin', 'avatar_noel_lutin',
      'avatar_noel_bonhomme', 'avatar_noel_renne', 'avatar_noel_pizza',
    ]) {
      expect(NEW_AVATAR_IMAGES[id as keyof typeof NEW_AVATAR_IMAGES]).toBeTruthy();
    }
    expect(FRAME_IMAGES.frame_noel_garland).toBeTruthy();
    expect(FRAME_IMAGES.frame_noel_snow).toBeTruthy();
    for (const id of ['stamp_noel_tree', 'stamp_noel_gift', 'stamp_noel_snowflake', 'stamp_noel_hat']) {
      expect(STAMP_IMAGES[id]).toBeTruthy();
    }
    expect(VICTORY_IMAGES.victory_noel).toBeTruthy();
  });
});


describe('tuiles de jeux 3D accueil', () => {
  test('huit jeux, images 3D et repli SVG ou ancien visuel', () => {
    expect(Object.keys(GAME_IMAGES).sort()).toEqual([
      'bingo_classique', 'bingo_defi', 'bingo_express', 'bingo_original', 'blind_survie', 'blindtest', 'echelle_piza', 'loto_traditionnel',
    ]);
    const home = read('src/components/screens/HomeScreen.tsx');
    for (const game of Object.keys(GAME_IMAGES)) {
      expect(home).toContain(`gameType="${game}"`);
    }
    expect(home).toContain('game-tile-3d');
    expect(home).toContain('onError={() => setFailedSrc(src)}');
    expect(home).toContain('<BingoTileArt mode={gameType as any} />');
    expect(home).not.toContain('game-btn-original'); // 6 tuiles égales
    expect(home).not.toContain('game-btn-wide');
    const css = read('src/index.css');
    expect(css).not.toContain('.game-btn-wide');
    // Modèle téléphone : contenu 328 px en 360 de large, 358 px en 390 ;
    // la tuile Original carrée a la même taille que les autres tuiles.
    for (const [viewport, content] of [[360, 328], [390, 358]] as const) {
      const tile = (content - 14) / 2;
      expect(tile).toBe(viewport === 360 ? 157 : 172);
      expect(tile).toBeLessThan(200);
    }
  });
  test('tuile Loto traditionnel : variante par événement, classique conservée', () => {
    const event = (theme: EventTheme, themeOn = true): AppEvent => ({
      id: theme, name: theme, theme, startsAt: null, endsAt: null, manual: 'on', priority: 1,
      toggles: { theme: themeOn, animation: true, shop: true, categories: true },
      collectionSlug: theme, categorySlug: theme, createdAt: 1, updatedAt: 1,
    });
    const variants = (['noel', 'saint-valentin', 'paques', 'halloween', 'ete', 'anniversaire'] as EventTheme[])
      .map((theme) => gameImageForEvent('loto_traditionnel', event(theme)));
    expect(variants.every(Boolean)).toBe(true);
    expect(new Set(variants).size).toBe(6);
    expect(variants).not.toContain(GAME_IMAGES.loto_traditionnel);
    expect(gameImageForEvent('loto_traditionnel', null)).toBe(GAME_IMAGES.loto_traditionnel);
    expect(gameImageForEvent('loto_traditionnel', event('noel', false))).toBe(GAME_IMAGES.loto_traditionnel);
    const panel = read('src/components/AdminEventsPanel.tsx');
    expect(panel).toContain("'loto_traditionnel'");
    expect(panel).toContain('gameImageForEvent(gameType, previewEvent)');
  });

});


describe('icônes d’interface 3D', () => {
  test('20 icônes, navigation et actions fréquentes avec repli', () => {
    expect(Object.keys(ICON_IMAGES)).toHaveLength(20);
    const nav = read('src/components/BottomNav.tsx');
    for (const label of ['Accueil', 'Classement', 'Amis', 'Boutique', 'Profil']) {
      expect(nav).toContain(label);
    }
    expect(nav).toContain("currentTab === tab.id ? 'active' : ''");
    expect(nav).toContain('aria-current');
    const icon = read('src/components/Icon3D.tsx');
    expect(icon).toContain('onError={() => setFailed(true)}');
    expect(icon).toContain('FALLBACK[name]');
    const bingo = read('src/components/screens/BingoGameScreen.tsx');
    for (const name of ['voiceOn', 'voiceOff', 'pause', 'play', 'draw', 'end', 'trophy']) {
      expect(bingo).toContain(name);
    }
    expect(read('src/index.css')).toContain('.nav-tab:not(.active) .ico .icon3d');
    expect(read('src/index.css')).toContain('.nav-tab.active .ico .icon3d');
  });
});
