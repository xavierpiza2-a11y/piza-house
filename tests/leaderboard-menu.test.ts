import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (rel: string) => readFileSync(join(import.meta.dir, '..', rel), 'utf8');
const screen = read('src/components/screens/LeaderboardScreen.tsx');
const css = read('src/index.css');
const menuCss = css.slice(css.indexOf('CLASSEMENTS : MENU DÉROULANT'));

describe('classements : menu déroulant facile et ludique', () => {
  test('classement actuel en gros bouton, plus aucun onglet serré', () => {
    expect(screen).toContain('Classement actuel');
    expect(screen).toContain('aria-haspopup="menu"');
    expect(screen).toContain('aria-expanded={menuOpen}');
    expect(screen).toContain('aria-controls="leaderboard-menu"');
    expect(screen).not.toContain('role="tablist"');
    expect(screen).not.toContain('role="tab"');
    for (const name of [
      'Général', 'Blind Test', 'Blind Test Survie', 'Bingo musical Classique',
      'Bingo musical Express', 'Bingo musical Défi', 'Bingo Original',
      'Loto traditionnel', 'Échelle Piza',
    ]) expect(screen).toContain(name);
  });

  test('Survie révèle Toutes, Débutant, Habitué et Légende dans le même menu', () => {
    expect(screen).toContain('Difficulté Survie');
    expect(screen).toContain('Toutes difficultés');
    expect(screen).toContain('SURVIE_DIFFICULTIES.map');
    expect(screen).toContain("chooseDifficulty('')");
    expect(screen).toContain('chooseDifficulty(d.id)');
    expect(screen).toContain('`${boardName} · ${difficultyName}`');
  });

  test('difficulté juste sous la case Blind Test Survie, pas en bas du menu', () => {
    const survieTile = screen.indexOf("b.id === 'blind_survie' && survieOpen");
    const difficulties = screen.indexOf('leaderboard-difficulties');
    expect(survieTile).toBeGreaterThan(-1);
    expect(difficulties).toBeGreaterThan(survieTile);
    // Le bloc est dans la grille des jeux, pleine largeur, rangée
    // suivante de la case Survie ; aucun bloc séparé après la grille.
    expect(screen).not.toContain('BOARDS.length');
    expect(menuCss).toContain('grid-auto-flow: dense');
    expect(menuCss).toContain('.leaderboard-difficulties {\n  grid-column: 1 / -1;');
  });

  test('fermeture à la sélection, au tap extérieur et à Échap, clavier navigable', () => {
    expect(screen).toContain('closeMenu(true)');
    expect(screen).toContain("document.addEventListener('pointerdown', onPointerDown)");
    expect(screen).toContain("event.key === 'Escape'");
    expect(screen).toContain("['ArrowDown', 'ArrowUp', 'Home', 'End']");
    expect(screen).toContain('role="menuitemradio"');
    expect(screen).toContain('aria-checked={board === b.id}');
  });

  test('cases de même longueur, texte aligné pareil, lavande et halo doré', () => {
    expect(menuCss).toContain('grid-template-columns: repeat(2, minmax(0, 1fr))');
    expect(menuCss).toContain('.leaderboard-choice {');
    expect(menuCss).toContain('width: 100%');
    expect(menuCss).toContain('height: 58px');
    expect(menuCss).toContain('text-align: left');
    expect(menuCss).toContain('background: var(--lav-bg)');
    expect(menuCss).toContain('background: var(--cream-bg)');
    expect(menuCss).toContain('box-shadow: var(--cream-halo)');
    expect(menuCss).toContain('@media (prefers-reduced-motion: reduce)');
  });

  test('cache téléphone purgé pour recevoir le menu', () => {
    expect(read('public/sw.js')).toContain('piza-house-static-v35');
  });
});
