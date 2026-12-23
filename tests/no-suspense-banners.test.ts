import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { announcementLabel, announcementWindow } from '../src/lib/announcements';

const root = join(import.meta.dir, '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');

describe('Suppression des annonces suspense en haut de l’écran', () => {
  test('téléphone, interlude et TV n’affichent plus les joueurs à une case près', () => {
    const game = read('src/components/screens/BingoGameScreen.tsx');
    const interlude = read('src/components/screens/InterludeScreen.tsx');
    const tv = read('src/components/screens/TvScreen.tsx');

    for (const source of [game, interlude, tv]) {
      expect(source).not.toContain('SuspenseBanner');
      expect(source).not.toContain('suspenseBlock');
      expect(source).not.toContain('missingOneCards');
      expect(source).not.toContain("plus qu'1 case");
      // Les étapes réellement gagnées restent annoncées, bornées.
      expect(source).toContain('AnnouncementBanner');
      expect(source).toContain('gameType={room.gameType}');
    }

    expect(existsSync(join(root, 'src/components/SuspenseBanner.tsx'))).toBe(false);
    expect(existsSync(join(root, 'src/lib/suspense.ts'))).toBe(false);
  });

  test('annonces gagnées bornées à deux, priorité carton puis double puis ligne/quine', () => {
    const announcements = [
      { kind: 'quine' as const, playerId: 'a' },
      { kind: 'challenge' as const, playerId: 'b' },
      { kind: 'carton' as const, playerId: 'c' },
      { kind: 'double' as const, playerId: 'd' },
      { kind: 'quine' as const, playerId: 'e' },
    ];
    const first = announcementWindow(announcements, 0);
    expect(first.visible.map((a) => a.playerId)).toEqual(['c', 'd']);
    expect(first.hidden).toBe(3);
    const second = announcementWindow(announcements, first.nextOffset);
    expect(second.visible.map((a) => a.playerId)).toEqual(['a', 'e']);
    expect(second.hidden).toBe(3);
    const third = announcementWindow(announcements, second.nextOffset);
    expect(third.visible.map((a) => a.playerId)).toEqual(['b', 'c']);

    for (const gameType of ['bingo_express', 'bingo_classique', 'bingo_defi']) {
      expect(announcementLabel(gameType, 'quine')).toContain('LIGNE');
      expect(announcementLabel(gameType, 'double')).toContain('DOUBLE LIGNE');
    }
    for (const gameType of ['bingo_original', 'loto_traditionnel']) {
      expect(announcementLabel(gameType, 'quine')).toContain('QUINE');
      expect(announcementLabel(gameType, 'double')).toContain('DOUBLE QUINE');
    }
    expect(announcementLabel('loto_traditionnel', 'carton')).toContain('CARTON PLEIN');
  });

  test('le bandeau restant ne concerne que les étapes gagnées', () => {
    const banner = read('src/components/AnnouncementBanner.tsx');
    const css = read('src/index.css');

    expect(banner).toContain('announcementWindow(announcements, offset)');
    expect(banner).toContain('3200');
    expect(banner).toContain('+{hidden}');
    expect(banner).not.toContain('plus qu');
    expect(css).toContain('.announcement-banner{');
    expect(css).toContain('.announcement-banner--tv{');
    expect(css).not.toContain('.suspense-banner');
    expect(css).not.toContain('.bingo-suspense');
    expect(css).not.toContain('.tvs-suspense');
  });
});
