import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (rel: string) => readFileSync(join(import.meta.dir, '..', rel), 'utf8');
const css = read('src/index.css');
const theme = css.slice(css.indexOf('CADRES LAVANDE CLAIR LÉGÈREMENT TRANSPARENTS'));

function luminance(hex: string): number {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('cadres lavande clair légèrement transparents, halo doré', () => {
  test('palette validée et contraste texte sur le bas du dégradé', () => {
    expect(theme).toContain('--lav-bg: linear-gradient(160deg, rgba(244, 239, 255, .90) 0%, rgba(232, 226, 255, .86) 55%, rgba(219, 210, 250, .82) 100%)');
    expect(theme).toContain('--lav-text: #231b4a');
    expect(theme).toContain('--lav-text2: #423a66');
    expect(theme).toContain('--lav-halo: 0 0 0 1.5px rgba(250, 204, 21, .82), 0 0 18px rgba(245, 197, 24, .50)');
    expect(contrast('#231b4a', '#b4accd')).toBeGreaterThan(7);
    expect(contrast('#423a66', '#b4accd')).toBeGreaterThan(4.5);
    expect(contrast('#352e52', '#a9a3b8')).toBeGreaterThan(4.5);
    expect(contrast('#383050', '#a9a3b8')).toBeGreaterThan(4.5);
  });

  test('boutique, classements, profil, badges, salon, règles et fin sont lavande translucides à halo doré', () => {
    for (const selector of [
      '.app-header', '.card', '.shop-card', '.rank-row', '.stat-box',
      '.profile-style-box', '.badge-card', '.jokers-setting',
      '.game-rules.large', '.final-row', '.final-comment',
      '.modal-sheet', '.category-tile', '.bingo-cell',
    ]) {
      expect(theme).toContain(selector);
    }
    expect(theme).toContain('background: var(--lav-bg)');
    expect(theme).toContain('backdrop-filter: none');
    // Le fond événement reste dans les marges : voile global inchangé.
    expect(css).toContain('rgba(13, 15, 29, 0.10) 0%, rgba(8, 10, 20, 0.34) 100%');
  });

  test('sélection crème dorée, verrouillé lisible, jokers en action violette', () => {
    expect(theme).toContain('--cream-bg: linear-gradient(160deg, rgba(255, 251, 235, .94) 0%, rgba(255, 243, 214, .92) 58%, rgba(247, 226, 184, .90) 100%)');
    expect(theme).toContain('.shop-card.equipped');
    expect(theme).toContain('.rank-row:first-child');
    expect(theme).toContain('[role="tab"].btn-primary');
    expect(theme).toContain('.badge-card { opacity: 1; filter: none; background: var(--locked-bg)');
    expect(theme).toContain('.profile-joker-chip.empty');
    expect(theme).toContain('--action-bg: linear-gradient(150deg, #7c3aed 0%, #5b21b6 100%)');
    expect(theme).toContain('.joker-pill');
  });

  test('TV v3 restaurée après la couche téléphone', () => {
    expect(theme).toContain('.tvs-lobby-qr .card');
    expect(theme).toContain('background: rgba(16, 18, 36, 0.58)');
    expect(theme).toContain('.announcement-banner--tv');
    expect(theme).toContain('animation: none !important; transition: none !important;');
  });

  test('cache téléphone purgé pour recevoir le nouveau thème', () => {
    expect(read('public/sw.js')).toContain('piza-house-static-v29');
  });
});
