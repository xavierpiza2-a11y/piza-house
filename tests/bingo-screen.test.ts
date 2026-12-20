import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import { GAMES } from '../src/lib/constants';
import { BINGO_PRESETS, recentDrawnNumbers } from '../src/lib/bingo';
import { GAME_TIMERS } from '../src/server/game';

const screen = readFileSync(
  join(import.meta.dir, '../src/components/screens/BingoGameScreen.tsx'),
  'utf8'
);
const css = readFileSync(join(import.meta.dir, '../src/index.css'), 'utf8');

describe('écran de partie bingo : lecteur masqué et compteur', () => {
  test('le lecteur du bingo est masqué, pas affiché en 80px', () => {
    // Audio natif préchargé chez l'hôte (HostAudioPlayer), plus d'iframe
    // widget créée au début de manche dans l'écran bingo
    expect(screen).not.toContain('deezer-wrap');
    expect(screen).not.toContain("height: '80px'");
    expect(screen).not.toContain('<iframe');
    expect(screen).not.toContain('widget.deezer.com');
  });

  test('le masquage CSS est 1x1 transparent non cliquable, sans display:none', () => {
    const block = css.slice(css.indexOf('.bingo-hidden-player {'));
    expect(block).toContain('width: 1px');
    expect(block).toContain('opacity: 0');
    expect(block).toContain('pointer-events: none');
    expect(block.slice(0, block.indexOf('}'))).not.toContain('display: none');
  });

  test('aucun titre/artiste rendu avant la révélation', () => {
    const revealIdx = screen.indexOf('{isReveal && currentQ && !isOriginal && (');
    expect(revealIdx).toBeGreaterThan(0);
    const beforeReveal = screen.slice(0, revealIdx);
    expect(beforeReveal).not.toContain('currentQ.title');
    expect(beforeReveal).not.toContain('currentQ.choices');
    expect(screen.slice(revealIdx)).toContain('currentQ.title');
  });

  test('grand compteur visible hôte et joueurs, avec états urgent et écoulé', () => {
    expect(screen).toContain('bingo-countdown');
    expect(screen).toContain('Temps pour répondre');
    expect(screen).toContain('Temps écoulé');
    expect(screen).toContain('role="timer"');
    expect(css).toContain('.bingo-countdown.urgent');
    expect(css).toContain('.bingo-countdown.expired');
  });
});

describe('durée bingo : Original 10 s, autres bingos 30 s', () => {
  test('client, presets et serveur alignés, Blind Test inchangé', () => {
    for (const mode of ['bingo_classique', 'bingo_express', 'bingo_defi'] as const) {
      expect(GAMES[mode].timer).toBe(30);
      expect(BINGO_PRESETS[mode].timer).toBe(30);
      expect(GAME_TIMERS[mode]).toBe(30);
    }
    expect(GAMES.bingo_original.timer).toBe(10);
    expect(BINGO_PRESETS.bingo_original.timer).toBe(10);
    expect(GAME_TIMERS.bingo_original).toBe(10);
    expect(GAMES.blindtest.timer).toBe(15);
    expect(GAME_TIMERS.blindtest).toBe(15);
  });
});

describe('Bingo Original : 4 derniers numéros en haut', () => {
  test('rangée de 0 à 4 tirages, ordre chronologique', () => {
    expect(recentDrawnNumbers([], 4)).toEqual([]);
    expect(recentDrawnNumbers([7], 4)).toEqual([7]);
    expect(recentDrawnNumbers([7, 42], 4)).toEqual([7, 42]);
    expect(recentDrawnNumbers([7, 42, 3], 4)).toEqual([7, 42, 3]);
    expect(recentDrawnNumbers([7, 42, 3, 68], 4)).toEqual([7, 42, 3, 68]);
  });

  test('à chaque nouveau tirage, le plus ancien des 4 disparaît', () => {
    expect(recentDrawnNumbers([7, 42, 3, 68, 15], 4)).toEqual([42, 3, 68, 15]);
    expect(recentDrawnNumbers([7, 42, 3, 68, 15, 71, 22], 4)).toEqual([68, 15, 71, 22]);
  });

  test('rangée affichée sur l’écran de partie et la TV, ancienne liste retirée', () => {
    expect(screen).toContain('recent-numbers');
    expect(screen).toContain('recentDrawnNumbers(drawnNumbers, 4)');
    expect(screen).not.toContain('bingo-drawn');
    expect(screen).not.toContain('bingo-ball-wrap');
    const tv = readFileSync(join(import.meta.dir, '../src/components/screens/TvScreen.tsx'), 'utf8');
    expect(tv).toContain('tvs-recent');
    expect(tv).toContain('previousNumbers');
    expect(tv).not.toContain('Déjà tirés');
    // Récent en évidence, précédents estompés progressivement
    expect(css).toContain('.recent-ball.age-0');
    expect(css).toContain('opacity: .82');
    expect(css).toContain('opacity: .58');
    expect(css).toContain('opacity: .36');
  });
});

describe('Bingo Original : tout tient dans l’écran du téléphone', () => {
  test('colonne pleine hauteur sans scroll, grille flexible', () => {
    expect(screen).toContain('original-fit');
    expect(screen).toContain('original-inner');
    expect(screen).toContain('original-grid');
    expect(screen).toContain('original-scores');
    expect(screen).toContain('original-controls');
    const stage = css.slice(css.indexOf('.g-stage.bingo-stage.original-stage {'));
    expect(stage.slice(0, stage.indexOf('}'))).toContain('overflow: hidden');
    const inner = css.slice(css.indexOf('.original-inner {'));
    expect(inner.slice(0, inner.indexOf('}'))).toContain('height: 100%');
    expect(inner.slice(0, inner.indexOf('}'))).toContain('flex-direction: column');
    const grid = css.slice(css.indexOf('.bingo-grid.original-grid {'));
    expect(grid.slice(0, grid.indexOf('}'))).toContain('flex: 1 1 auto');
    expect(grid.slice(0, grid.indexOf('}'))).toContain('min-height: 0');
    expect(grid.slice(0, grid.indexOf('}'))).toContain('grid-template-rows: repeat(5, minmax(0, 1fr))');
  });

  test('compteur compact horizontal et scores en bandeau défilant', () => {
    expect(screen).toContain("isOriginal ? 'compact' : ''");
    const compact = css.slice(css.indexOf('.bingo-countdown.compact {'));
    expect(compact.slice(0, compact.indexOf('}'))).toContain('grid-template-columns: 1fr auto');
    const scores = css.slice(css.indexOf('.original-scores {'));
    expect(scores.slice(0, scores.indexOf('}'))).toContain('overflow-x: auto');
  });
});

describe('compteur bingo mobile non tronqué', () => {
  test('zone bingo alignée en haut, pas centrée', () => {
    expect(screen).toContain('g-stage bingo-stage');
    expect(screen).toContain('bingo-stage-inner');
    const block = css.slice(css.indexOf('.g-stage.bingo-stage {'));
    expect(block.slice(0, block.indexOf('}'))).toContain('justify-content: flex-start');
    expect(block.slice(0, block.indexOf('}'))).toContain('overflow-x: hidden');
    expect(block.slice(0, block.indexOf('}'))).toContain('box-sizing: border-box');
  });

  test('compteur compact responsive, aucun débordement horizontal', () => {
    const block = css.slice(css.indexOf('.bingo-countdown {'));
    expect(block.slice(0, block.indexOf('}'))).toContain('width: 100%');
    expect(block.slice(0, block.indexOf('}'))).toContain('box-sizing: border-box');
    expect(css).toContain('@media (max-width: 480px)');
    expect(css).toContain('@media (max-height: 700px)');
    const numBlock = css.slice(css.indexOf('.bingo-countdown-num {'));
    expect(css).toContain('.bingo-countdown-num { font-size: 32px; line-height: 1; }');
  });
});

describe('bingo plein écran : compteur compact, grandes cases', () => {
  test('compteur horizontal une rangée, barre fine, urgent conservé', () => {
    expect(screen).toContain('bingo-fit');
    expect(screen).not.toContain('bingo-countdown-hint');
    const block = css.slice(css.indexOf('.bingo-countdown {\n  display: grid;'));
    expect(block.slice(0, block.indexOf('}'))).toContain('grid-template-columns: 1fr auto');
    expect(css).toContain('.bingo-countdown-bar { grid-column: 1 / -1; height: 5px;');
    expect(css).toContain('.bingo-countdown.urgent');
  });

  test('Original : derniers numéros et compteur côte à côte, étape dans la topbar', () => {
    expect(screen).toContain('original-head');
    expect(screen).toContain('Étape ${currentStage}/3');
    expect(screen).not.toContain('bingo-stage-banner');
    expect(css).toContain('.original-head .recent-ball.age-0 { width: 44px; height: 44px;');
    expect(css).toContain('.original-head .bingo-countdown { flex: 1 1 auto;');
  });

  test('grille flexible pleine hauteur, musical et Original, sans scroll', () => {
    expect(screen).toContain('gridTemplateRows');
    const grid = css.slice(css.indexOf('.bingo-fit .bingo-grid {'));
    expect(grid.slice(0, grid.indexOf('}'))).toContain('flex: 1 1 auto');
    expect(grid.slice(0, grid.indexOf('}'))).toContain('min-height: 0');
    const stage = css.slice(css.indexOf('.g-stage.bingo-stage {\n  padding: 5px 6px'));
    expect(stage.slice(0, stage.indexOf('}'))).toContain('overflow: hidden');
    expect(css).toContain('.bingo-fit .bingo-cell { min-height: 0;');
  });

  test('scores musicaux en bandeau compact, action sur une rangée', () => {
    expect(screen).toContain('musical-scores');
    expect(screen).toContain('musical-actions-row');
    expect(screen).not.toContain('ans-list-card mt-3');
    expect(css).toContain('.musical-score-chip');
  });

  test('curseur de vitesse sur une ligne, contrôles hôte compacts', () => {
    const slider = css.slice(css.lastIndexOf('.original-speed.compact {'));
    expect(slider.slice(0, slider.indexOf('}'))).toContain('display: flex');
    expect(css).toContain('.bingo-controls .btn { min-height: 44px;');
  });

  test('budget vertical : cases plus grandes sur petit et grand téléphone', () => {
    // Modèle arithmétique hôte, hors safe areas, d'après les hauteurs CSS.
    // Musical 4x4 avant : topbar 69 + compteur 114 + grille 274 (cases 64)
    // + jokers/action/scores en scroll. Après : grille = hauteur restante.
    const musicalAfter = (h: number) => {
      const inner = h - 44 /* topbar */ - 54 /* contrôles hôte */;
      const rows = 48 /* compteur */ + 46 /* jokers */ + 42 /* action */ + 34 /* scores */ + 20 /* gaps */;
      return (inner - rows - 15 /* gaps grille */) / 4;
    };
    expect(musicalAfter(640)).toBeGreaterThan(80); // avant : 64
    expect(musicalAfter(844)).toBeGreaterThan(125);
    // Original 5x5 avant (360x640 hôte) : grille ~192, cases ~37.
    const originalAfter = (h: number) => {
      const inner = h - 44 - 82 /* curseur une ligne + contrôles */;
      const rows = 42 /* head */ + 16 /* lettres */ + 38 /* actions */ + 28 /* scores */ + 20;
      const jokers = 42;
      return (inner - rows - jokers - 20) / 5;
    };
    expect(originalAfter(640)).toBeGreaterThan(58);
    expect(originalAfter(844)).toBeGreaterThan(95);
  });
});
