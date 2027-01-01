import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { announcementLabel, latestAnnouncement } from '../src/lib/announcements';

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

  test('une seule petite ligne : le nouvel événement remplace le précédent', () => {
    const announcements = [
      { kind: 'quine' as const, playerId: 'a', ts: 100 },
      { kind: 'carton' as const, playerId: 'c', ts: 300 },
      { kind: 'double' as const, playerId: 'd', ts: 200 },
    ];
    expect(latestAnnouncement(announcements)?.playerId).toBe('c');
    expect(latestAnnouncement([])).toBeNull();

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

    expect(banner).toContain('latestAnnouncement(announcements)');
    expect(banner).not.toContain('setInterval');
    expect(banner).not.toContain('announcement-banner-more');
    expect(css).toContain('.announcement-banner { height: 34px;');
    expect(banner).not.toContain('plus qu');
    expect(css).toContain('.announcement-banner{');
    expect(css).toContain('.announcement-banner--tv{');
    expect(css).not.toContain('.suspense-banner');
    expect(css).not.toContain('.bingo-suspense');
    expect(css).not.toContain('.tvs-suspense');
  });
});
