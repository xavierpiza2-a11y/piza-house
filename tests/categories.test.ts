import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { categoryCounts, defaultCategories, migratePackCategories, pickRandomPlaylist, PLAYLIST_SIZES } from '../src/lib/categories';
import { SavedGame } from '../src/types';

function pack(id: string, gameType: SavedGame['gameType'], categoryId?: string, title = id): SavedGame {
  return { id, title, gameType, categoryId, count: 1, savedAt: 1, questions: [{ id: 1, url: 'https://www.deezer.com/track/1', title: 'T', choices: ['A','B'], answer: 0 }] };
}

describe('catégories de playlists', () => {
  test('6 catégories par jeu musical, 24 au total', () => {
    const cats = defaultCategories(1);
    expect(cats).toHaveLength(24);
    for (const game of ['blindtest','bingo_classique','bingo_express','bingo_defi']) {
      expect(cats.filter((c) => c.gameType === game)).toHaveLength(6);
    }
    expect(PLAYLIST_SIZES).toEqual({ blindtest: 20, bingo_classique: 40, bingo_express: 25, bingo_defi: 40 });
  });

  test('migration sans perte : rangement par titre/thème, catégorie valide conservée', () => {
    const cats = defaultCategories(1);
    const packs = [
      pack('a','blindtest',undefined,'Années 80 — 20 manches'),
      pack('b','blindtest',undefined,'Disney — 10 manches'),
      pack('c','bingo_classique',undefined,'Tubes ultra connus — 40 titres'),
      pack('d','bingo_express','bingo_express:annees-90','Déjà rangée'),
      pack('e','quiz',undefined,'Ancien'),
    ];
    const migrated = migratePackCategories(packs, cats);
    expect(migrated.map((p) => p.categoryId)).toEqual([
      'blindtest:annees-80','blindtest:films-disney-generiques','bingo_classique:tubes-ultra-connus','bingo_express:annees-90',undefined,
    ]);
    expect(migrated).toHaveLength(packs.length);
  });

  test('tirage aléatoire dans la catégorie, anti-répétition immédiate', () => {
    const packs = [pack('p1','blindtest','blindtest:annees-80'), pack('p2','blindtest','blindtest:annees-80'), pack('p3','blindtest','blindtest:annees-90')];
    expect(pickRandomPlaylist(packs,'blindtest','blindtest:annees-80',['p1'],() => 0)?.id).toBe('p2');
    expect(pickRandomPlaylist(packs,'blindtest','blindtest:annees-80',['p1','p2'],() => 0)?.id).toBe('p1');
    expect(pickRandomPlaylist(packs,'blindtest','blindtest:chanson-francaise')).toBeNull();
  });

  test('tuiles joueur sans nombre de playlists', () => {
    const setup = readFileSync(new URL('../src/components/screens/SetupScreen.tsx', import.meta.url), 'utf8');
    expect(setup).not.toContain('playlist${cat.playlistCount');
    expect(setup).not.toContain('`${cat.playlistCount} playlist');
    expect(setup).toContain('<span className="category-name">{cat.name}</span>');
  });

  test('compteurs par catégorie', () => {
    const cats = defaultCategories(1).filter((c) => c.gameType === 'blindtest');
    const counts = categoryCounts(cats, [pack('p1','blindtest','blindtest:annees-80')]);
    expect(counts.find((c) => c.id === 'blindtest:annees-80')?.playlistCount).toBe(1);
    expect(counts.find((c) => c.id === 'blindtest:annees-90')?.playlistCount).toBe(0);
  });
});
