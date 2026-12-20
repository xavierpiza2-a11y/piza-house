import { describe, expect, test } from 'bun:test';
import fs from 'fs';
import path from 'path';
import { SHOP_COSMETICS } from '../src/lib/shop';

// Collection Noël 🎄 : cohérence client/serveur sans importer les
// images 3D (générées séparément) — les fichiers sont lus en texte,
// comme les autres tests d'assets du projet.
const root = path.join(import.meta.dir, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf-8');

const NOEL_AVATARS: Record<string, number> = {
  avatar_noel_chat: 350,
  avatar_noel_pingouin: 400,
  avatar_noel_lutin: 500,
  avatar_noel_bonhomme: 600,
  avatar_noel_renne: 750,
  avatar_noel_pizza: 900,
};

const NOEL_COSMETICS: Record<string, { kind: string; price: number }> = {
  frame_noel_garland: { kind: 'frame', price: 450 },
  frame_noel_snow: { kind: 'frame', price: 600 },
  stamp_noel_tree: { kind: 'stamp', price: 250 },
  stamp_noel_gift: { kind: 'stamp', price: 300 },
  stamp_noel_snowflake: { kind: 'stamp', price: 350 },
  stamp_noel_hat: { kind: 'stamp', price: 400 },
  title_noel_king: { kind: 'title', price: 300 },
  title_noel_queen: { kind: 'title', price: 400 },
  title_noel_sleigh: { kind: 'title', price: 550 },
  victory_noel: { kind: 'victory', price: 700 },
};

const NOEL_IMAGES = [
  'avatar-noel-chat.webp',
  'avatar-noel-pingouin.webp',
  'avatar-noel-lutin.webp',
  'avatar-noel-bonhomme.webp',
  'avatar-noel-renne.webp',
  'avatar-noel-pizza.webp',
  'frame-noel-garland.webp',
  'frame-noel-snow.webp',
  'stamp-noel-tree.webp',
  'stamp-noel-gift.webp',
  'stamp-noel-snowflake.webp',
  'stamp-noel-hat.webp',
  'victory-noel.webp',
  'category-noel.webp',
];

describe('collection Noël — boutique', () => {
  test('cosmétiques Noël au catalogue partagé, types et prix exacts', () => {
    for (const [id, { kind, price }] of Object.entries(NOEL_COSMETICS)) {
      const item = SHOP_COSMETICS.find((c) => c.id === id);
      expect(item).toBeTruthy();
      expect(item!.kind).toBe(kind as typeof item.kind);
      expect(item!.price).toBe(price);
      expect(item!.name.length).toBeGreaterThan(0);
      expect(item!.desc.length).toBeGreaterThan(0);
      expect(item!.icon.length).toBeGreaterThan(0);
    }
    const names = Object.fromEntries(SHOP_COSMETICS.map((c) => [c.id, c.name]));
    expect(names.title_noel_king).toBe('Roi de Noël');
    expect(names.title_noel_queen).toBe('Reine des neiges');
    expect(names.title_noel_sleigh).toBe('Terreur du traîneau');
    // Aucun doublon d'id dans tout le catalogue
    const ids = SHOP_COSMETICS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test('avatars Noël : prix client (constants) et serveur (routes) alignés', () => {
    const constants = read('src/lib/constants.ts');
    const routes = read('src/server/routes.ts');
    for (const [id, price] of Object.entries(NOEL_AVATARS)) {
      expect(constants).toContain(`id: '${id}'`);
      expect(constants).toContain(`image: NEW_AVATAR_IMAGES.${id}`);
      // Prix client dans le bloc de l'avatar
      const block = constants.slice(constants.indexOf(`id: '${id}'`));
      expect(block.slice(0, 300)).toContain(`price: ${price}`);
      expect(routes).toContain(`${id}: ${price}`);
    }
  });

  test('invités : défaut, pas d’avatar Noël tiré au hasard ni de cosmétique', () => {
    const constants = read('src/lib/constants.ts');
    expect(constants).toContain("!id.startsWith('avatar_noel_')");
    const app = read('src/App.tsx');
    // Identité invitée : aucun cosmétique équipé (tampon étoile par défaut)
    expect(app).toContain('cosmetics: undefined');
    expect(read('src/lib/assets3d.ts')).toContain('DEFAULT_STAMP_IMAGE = stampStar');
  });
});

describe('collection Noël — images et affichages', () => {
  test('les 14 images Noël sont référencées via assets3d', () => {
    const assets = read('src/lib/assets3d.ts');
    for (const file of NOEL_IMAGES) {
      expect(assets).toContain(`../assets/images/3d/${file}`);
    }
    for (const id of [
      ...Object.keys(NOEL_AVATARS),
      'frame_noel_garland', 'frame_noel_snow',
      'stamp_noel_tree', 'stamp_noel_gift', 'stamp_noel_snowflake', 'stamp_noel_hat',
      'victory_noel',
    ]) {
      expect(assets).toContain(`${id}:`);
    }
    // Tuile catégorie Noël retrouvée par slug/id/nom
    expect(assets).toContain('if (/noel/.test(text)) return categoryNoel;');
  });

  test('titres, tampons et victoire Noël ont leurs libellés/icônes de repli', () => {
    const cosmetics = read('src/components/Cosmetics.tsx');
    for (const label of ['Roi de Noël', 'Reine des neiges', 'Terreur du traîneau']) {
      expect(cosmetics).toContain(label);
    }
    for (const id of ['stamp_noel_tree', 'stamp_noel_gift', 'stamp_noel_snowflake', 'stamp_noel_hat', 'victory_noel']) {
      expect(cosmetics).toContain(`${id}:`);
    }
  });

  test('tampons pleine case au-dessus du texte, cadres centrés', () => {
    const css = read('src/index.css');
    // Tampon (Noël compris, même composant StampArt) plein case devant le texte
    expect(css).toContain('.bingo-cell .bingo-stamp {\n  position: absolute; inset: 0; z-index: 3;');
    expect(css).toContain('.bingo-cell-label, .bingo-cell-sub { position: relative; z-index: 1; }');
    // Cadre 3D centré sur l'avatar + repli CSS Noël centré lui aussi
    expect(css).toContain('transform: translate(-50%, -50%)');
    expect(css).toContain('.avatar-frame.frame-noel_garland');
    expect(css).toContain('.avatar-frame.frame-noel_snow');
    expect(read('src/components/AvatarDisplay.tsx')).toContain('frameImage(frameId)');
  });

  test('effet victoire Noël : neige et cadeaux', () => {
    const victory = read('src/components/VictoryEffect.tsx');
    expect(victory).toContain("effectId === 'victory_noel'");
    expect(victory).toContain("'❄️', '🎁'");
    expect(victory).toContain("kind === 'noel'");
    expect(victory).toContain('victoryImage(effectId)');
    expect(victory).toContain('prefers-reduced-motion');
    expect(read('src/index.css')).toContain('.victory-noel .victory-piece');
  });

  test('tuile joueur Noël sans nombre de playlists', () => {
    const setup = read('src/components/screens/SetupScreen.tsx');
    expect(setup).toContain('categoryImage(cat)');
    expect(setup).toContain('<span className="category-name">{cat.name}</span>');
    expect(setup).not.toContain('playlistCount} playlist');
  });
});
