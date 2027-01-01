import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { latestAnnouncement } from '../src/lib/announcements';

const root = join(import.meta.dir, '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');

describe('Loto multi-cartons : affichage téléphone', () => {
  test('onglets Carton en colonnes explicites, jamais écrasés à la verticale', () => {
    const screen = read('src/components/screens/BingoGameScreen.tsx');
    const css = read('src/index.css');
    // repeat(auto-fit, minmax(0, 1fr)) s'effondre en colonnes minuscules :
    // « Carton 2 » se retrouvait lettre par lettre à la verticale (capture Xavier).
    expect(css).not.toContain('.loto-card-tabs { display: grid; grid-template-columns: repeat(auto-fit, minmax(0, 1fr));');
    expect(screen).toContain('gridTemplateColumns: `repeat(${myCards.length}, minmax(0, 1fr))`');
    expect(css).toContain('.loto-card-tab { white-space: nowrap;');
  });

  test('numéros des cartons jamais tronqués par la hauteur des cases', () => {
    const css = read('src/index.css');
    expect(css).toContain('container-type: size;');
    expect(css).toContain('min(4.9vw, 15cqh)');
    expect(css).toContain('.loto-cards-view { flex: 1 1 auto; min-height: 0; }');
  });
});

describe('Événements Loto/Bingo : une seule petite ligne', () => {
  test('le nouvel événement remplace le précédent', () => {
    const items = [
      { kind: 'quine' as const, playerId: 'a', ts: 100 },
      { kind: 'carton' as const, playerId: 'b', ts: 300 },
      { kind: 'double' as const, playerId: 'c', ts: 200 },
    ];
    expect(latestAnnouncement(items)?.playerId).toBe('b');
    expect(latestAnnouncement([])).toBeNull();
  });

  test('bandeau une ligne, sans rotation ni compteur +N', () => {
    const banner = read('src/components/AnnouncementBanner.tsx');
    const css = read('src/index.css');
    expect(banner).toContain('latestAnnouncement(announcements)');
    expect(banner).not.toContain('setInterval');
    expect(banner).not.toContain('announcement-banner-more');
    expect(css).toContain('.announcement-banner { height: 34px;');
  });
});
