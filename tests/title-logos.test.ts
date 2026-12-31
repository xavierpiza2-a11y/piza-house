import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { SHOP_COSMETICS } from '../src/lib/shop';

const root = join(import.meta.dir, '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');
const titles = SHOP_COSMETICS.filter((c) => c.kind === 'title');

describe('logos des 25 titres', () => {
  test('chaque titre du catalogue a un médaillon WebP optimisé', () => {
    expect(titles).toHaveLength(25);
    const assets = read('src/lib/assets3d.ts');
    for (const title of titles) {
      expect(assets).toContain(`${title.id}:`);
      const file = join(root, 'src/assets/images/3d', `title-${title.id.replace(/^title_/, '').replaceAll('_', '-')}.webp`);
      expect(existsSync(file)).toBe(true);
      expect(statSync(file).size).toBeLessThan(32 * 1024);
    }
    expect(assets).toContain('export const TITLE_IMAGES');
  });

  test('boutique, profil et titre équipé utilisent le médaillon', () => {
    expect(read('src/components/screens/ShopScreen.tsx')).toContain('<TitleArt titleId={id} className="shop-title-art" />');
    expect(read('src/components/screens/ProfileScreen.tsx')).toContain('profile-title-thumb');
    const cosmetics = read('src/components/Cosmetics.tsx');
    expect(cosmetics).toContain('export const TitleArt');
    expect(cosmetics).toContain('<TitleArt titleId={resolvedId} className="player-title-art" />');
    expect(cosmetics).toContain('loading="lazy"');
  });

  test('halo doré, miniature mobile et cache purgé', () => {
    const css = read('src/index.css');
    expect(css).toContain('.shop-title-preview');
    expect(css).toContain('rgba(250, 204, 21, .8)');
    expect(css).toContain('.player-title-art');
    expect(read('public/sw.js')).toContain('piza-house-static-v22');
  });
});
