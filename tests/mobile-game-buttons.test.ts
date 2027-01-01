import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

describe('boutons de partie mobile — aucun dépassement horizontal', () => {
  test('Bingo Original et Loto : actions voix et contrôles hôte en cases égales, texte entier', () => {
    const screen = read('src/components/screens/BingoGameScreen.tsx');
    expect(screen).toContain('original-actions-row actions-${originalActionCount}');
    expect(screen).toContain('bingo-host-next-controls');
    expect(screen).not.toContain('<div className="flex gap-2">');

    const css = read('src/index.css');
    expect(css).toContain('.original-actions-row.actions-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }');
    expect(css).toContain('.original-actions-row .btn {');
    expect(css).toContain('min-width: 0;');
    expect(css).toContain('white-space: normal;');
    expect(css).toContain('.original-played-count { grid-column: 1 / -1;');
    expect(css).toContain('.original-auto-controls {');
    expect(css).toContain('grid-template-columns: repeat(3, minmax(0, 1fr));');
    expect(css).toContain('.bingo-host-next-controls {');
    expect(css).toContain('grid-template-columns: repeat(2, minmax(0, 1fr));');
    expect(css).not.toContain('.loto-voice-open-btn { white-space: nowrap; }');
  });

  test('Bingo musical et cartons Loto : rangées bornées sans défilement horizontal des boutons', () => {
    const css = read('src/index.css');
    expect(css).toContain('.musical-actions-row { display: grid; grid-template-columns: minmax(0, 1fr) auto;');
    // Colonnes explicites en JSX : auto-fit/minmax(0,1fr) écrasait les
    // onglets Carton à la verticale (capture Xavier, 1er janvier 2027).
    expect(css).not.toContain('repeat(auto-fit, minmax(0, 1fr))');
    expect(read('src/components/screens/BingoGameScreen.tsx')).toContain('gridTemplateColumns: `repeat(${myCards.length}, minmax(0, 1fr))`');
    expect(css).toContain('.loto-card-tab { min-width: 0; width: 100%;');
    expect(css).toContain('.loto-card-view-label { grid-column: 1 / -1;');
    expect(css).not.toContain('.loto-card-tabs{gap:5px;flex-wrap:nowrap;overflow-x:auto;');
  });

  test('Boulier : contrôles, étapes, voix, mode et confirmation en cases égales bornées', () => {
    const css = read('src/index.css');
    expect(css).toContain('.boulier-primary-controls .btn, .boulier-secondary-controls .btn {');
    expect(css).toContain('.boulier-stage-buttons .btn {');
    expect(css).toContain('.boulier-mode-switch button {');
    expect(css).toContain('.boulier-confirm-actions .btn {');
    expect(css).toContain('overflow-wrap: anywhere;');
    expect(css).toContain('.boulier-head h2 {');
    expect(css).toContain('.boulier-voice-source {');
    expect(css).toContain('white-space: normal;');
  });

  test('cache renouvelé pour purger l’ancien bundle mobile', () => {
    expect(read('public/sw.js')).toContain('piza-house-static-v35');
  });
});
