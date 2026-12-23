import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';

const read = (path: string) => readFileSync(join(import.meta.dir, '..', path), 'utf8');

describe('Loto multi-cartons : fluidité téléphone', () => {
  test('cases mémoïsées, callback stable, vues hors écran non rendues', () => {
    const screen = read('src/components/screens/BingoGameScreen.tsx');
    expect(screen).toContain('const BingoCellButton = memo(');
    expect(screen).toContain('prev.cell.id === next.cell.id');
    expect(screen).toContain('const stableTap = useCallback');
    expect(screen).toContain('onTap={stableTap}');
    // Seules les 2 cartes de la vue courante sont rendues.
    expect(screen).toContain('myCards.slice(safeLotoPage * 2, safeLotoPage * 2 + 2)');
    expect(screen).toContain('useMemo(() => new Set(drawnNumbers)');
  });

  test('rendu léger multi-cartons : ombres, filtres, flou et particules coupés', () => {
    const screen = read('src/components/screens/BingoGameScreen.tsx');
    expect(screen).toContain("lotoCardCount > 1 ? 'loto-multi'");
    const css = read('src/index.css');
    expect(css).toContain('.loto-multi .loto-grid .bingo-cell{');
    expect(css).toContain('box-shadow:none');
    expect(css).toContain('.loto-multi .loto-grid .bingo-stamp-img{filter:none}');
    expect(css).toContain('.loto-multi-shell .game-session-bar{backdrop-filter:none');
    expect(css).toContain('contain:layout paint style');
    const app = read('src/App.tsx');
    expect(app).toContain('isLotoMultiLaunched');
    expect(app).toContain('particlesOff={isLotoMultiLaunched}');
    const theme = read('src/components/EventTheme.tsx');
    expect(theme).toContain('event.toggles.animation && !particlesOff');
  });

  test('compteur en transform, pas en largeur animée', () => {
    const screen = read('src/components/screens/BingoGameScreen.tsx');
    expect(screen).toContain('transform: `scaleX(');
    const css = read('src/index.css');
    expect(css).toContain('transition: transform .2s linear');
    expect(css).not.toContain('transition: width .2s linear');
  });

  test('numéro sorti : pulsation brève ~2 s puis marque discrète, alerte autre vue conservée', () => {
    const screen = read('src/components/screens/BingoGameScreen.tsx');
    expect(screen).toContain('freshCurrentKey');
    expect(screen).toContain(', 2000);');
    expect(screen).toContain("freshCurrent) cls += ' current-hit'");
    expect(screen).toContain("cls += ' drawn-hit'");
    // Alerte sur les onglets des autres vues toujours présente.
    expect(screen).toContain('loto-card-alert');
    expect(screen).toContain('cardAlertCount');
    const css = read('src/index.css');
    expect(css).toContain('.loto-grid .bingo-cell.current-hit::after');
    expect(css).toContain('animation:loto-current-pulse .65s ease-in-out 3 alternate');
    expect(css).toContain('.loto-grid .bingo-cell.drawn-hit::before');
    // Plus de pulsation permanente en box-shadow.
    expect(css).not.toContain('animation:loto-current-pulse .8s ease-in-out infinite');
  });
});
