import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');

describe('voile verre sur les fonds', () => {
  test('le voile global laisse nettement voir le fond', () => {
    expect(css).toContain('rgba(13, 15, 29, 0.10) 0%, rgba(8, 10, 20, 0.34) 100%');
    expect(css).not.toContain('rgba(13, 15, 29, 0.55) 0%, rgba(8, 10, 20, 0.85) 100%');
  });

  test('les cartes téléphone sont lavande légèrement transparentes à halo doré, fond visible dans les marges', () => {
    const theme = css.slice(css.indexOf('CADRES LAVANDE CLAIR LÉGÈREMENT TRANSPARENTS'));
    expect(theme).toContain('--darkcard: var(--lav-bg)');
    expect(theme).toContain('--whitecard: var(--lav-bg)');
    expect(theme).toContain('background: #0e1326');
    expect(css).toContain('text-shadow: 0 1px 8px rgba(0,0,0,.85)');
  });

  test('le voile événement Noël est allégé', () => {
    expect(css).toContain('linear-gradient(180deg, rgba(7,26,18,.06), rgba(7,26,18,.34))');
  });
});
