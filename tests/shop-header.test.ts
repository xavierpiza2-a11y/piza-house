import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (rel: string) => readFileSync(join(import.meta.dir, '..', rel), 'utf8');
const shop = read('src/components/screens/ShopScreen.tsx');
const css = read('src/index.css');

describe('en-tête boutique mobile', () => {
  test('titre entier et badge étoiles conservé', () => {
    expect(shop.match(/app-header shop-app-header/g)).toHaveLength(2);
    expect(shop.match(/shop-header-title"><Icon3D name="shop" size=\{30\} \/> <span>Boutique Piza-House<\/span>/g)).toHaveLength(2);
    expect(shop).toContain('<div className="stars-badge"><Icon3D name="star" size={26} /> {stars}</div>');
  });

  test('aucune troncature des titres fixes de cadres, badge compact', () => {
    expect(css).toContain('.app-header .hdr-name-icon {');
    expect(css).toContain('white-space: normal;');
    expect(css).toContain('text-overflow: clip;');
    expect(css).toContain('.shop-header-title {');
    expect(css).toContain('font-size: clamp(17px, 4.8vw, 20px);');
    expect(css).toContain('.shop-app-header .stars-badge {');
    expect(css).toContain('flex: 0 0 auto;');
    expect(css).toContain('@media (max-width: 370px)');
  });

  test('cache téléphone purgé', () => {
    expect(read('public/sw.js')).toContain('piza-house-static-v25');
  });
});
