import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { categoryCounts, DEFAULT_CATEGORY_DEFS, DEFAULT_CATEGORY_SLUGS, defaultCategories, ensureDefaultCategories, migratePackCategories, pickRandomPlaylist, PLAYLIST_SIZES } from '../src/lib/categories';
import { SavedGame } from '../src/types';

function pack(id: string, gameType: SavedGame['gameType'], categoryId?: string, title = id): SavedGame {
  return { id, title, gameType, categoryId, count: 1, savedAt: 1, questions: [{ id: 1, url: 'https://www.deezer.com/track/1', title: 'T', choices: ['A','B'], answer: 0 }] };
}

describe('catégories de playlists', () => {
  test('19 catégories par jeu musical, 76 au total, 7 nouvelles puis saisonnières', () => {
    const cats = defaultCategories(1);
    expect(cats).toHaveLength(76);
    for (const game of ['blindtest','bingo_classique','bingo_express','bingo_defi']) {
      const list = cats.filter((c) => c.gameType === game);
      expect(list).toHaveLength(19);
      // Les 6 catégories historiques inchangées, dans le même ordre
      expect(list.slice(0, 6).map((c) => c.id)).toEqual([
        `${game}:tubes-ultra-connus`, `${game}:annees-80`, `${game}:annees-90`,
        `${game}:annees-2000`, `${game}:chanson-francaise`, `${game}:films-disney-generiques`,
      ]);
      expect(list.slice(6, 13).map((c) => c.id)).toEqual([
        `${game}:musique-du-moment`, `${game}:annees-60-70`, `${game}:rap-rnb-francais`,
        `${game}:disney-100`, `${game}:rock-legende`, `${game}:generiques-tv`, `${game}:duos-celebres`,
      ]);
      expect(list[13]).toMatchObject({ id: `${game}:noel`, name: 'Noël', emoji: '🎄', sortOrder: 13 });
      expect(list[14]).toMatchObject({ id: `${game}:saint-valentin`, name: 'Saint-Valentin', emoji: '💘', sortOrder: 14 });
      expect(list[15]).toMatchObject({ id: `${game}:paques`, name: 'Pâques', emoji: '🐣', sortOrder: 15 });
      expect(list[16]).toMatchObject({ id: `${game}:halloween`, name: 'Halloween', emoji: '🎃', sortOrder: 16 });
      expect(list[17]).toMatchObject({ id: `${game}:ete`, name: 'Été', emoji: '☀️', sortOrder: 17 });
      expect(list[18]).toMatchObject({ id: `${game}:anniversaire`, name: 'Anniversaire', emoji: '🎂', sortOrder: 18 });
    }
    expect(DEFAULT_CATEGORY_DEFS[13]).toEqual({ slug: 'noel', name: 'Noël', emoji: '🎄' });
    expect(DEFAULT_CATEGORY_DEFS[14]).toEqual({ slug: 'saint-valentin', name: 'Saint-Valentin', emoji: '💘' });
    expect(DEFAULT_CATEGORY_DEFS[15]).toEqual({ slug: 'paques', name: 'Pâques', emoji: '🐣' });
    expect(DEFAULT_CATEGORY_DEFS[16]).toEqual({ slug: 'halloween', name: 'Halloween', emoji: '🎃' });
    expect(DEFAULT_CATEGORY_DEFS[17]).toEqual({ slug: 'ete', name: 'Été', emoji: '☀️' });
    expect(DEFAULT_CATEGORY_DEFS[18]).toEqual({ slug: 'anniversaire', name: 'Anniversaire', emoji: '🎂' });
    expect(PLAYLIST_SIZES).toEqual({ blindtest: 20, blind_survie: 150, bingo_classique: 40, bingo_express: 25, bingo_defi: 40 });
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

  test('base existante : Noël semé une fois, existant et suppressions respectés', () => {
    // Base d'avant Noël (24 catégories, pas de marqueur) + une perso,
    // une historique supprimée par l'admin (bingo_defi:annees-90)
    const legacy = defaultCategories(1)
      .filter((c) => !['musique-du-moment','annees-60-70','rap-rnb-francais','disney-100','rock-legende','generiques-tv','duos-celebres'].some((slug) => c.id.endsWith(':' + slug)) && !c.id.endsWith(':noel') && !c.id.endsWith(':saint-valentin') && !c.id.endsWith(':paques') && !c.id.endsWith(':halloween') && !c.id.endsWith(':ete') && !c.id.endsWith(':anniversaire') && c.id !== 'bingo_defi:annees-90');
    legacy.push({ id: 'blindtest:cat-perso', gameType: 'blindtest', name: 'Perso', emoji: '🎵', sortOrder: 6, createdAt: 1, updatedAt: 1 });
    const renamed = legacy.map((c) => c.id === 'blindtest:annees-80' ? { ...c, name: 'Mes années 80' } : c);
    const first = ensureDefaultCategories(renamed, undefined, 2);
    expect(first.changed).toBe(true);
    expect(first.seededDefaults).toEqual(DEFAULT_CATEGORY_SLUGS);
    const noels = first.categories.filter((c) => c.id.endsWith(':noel'));
    expect(noels.map((c) => c.id).sort()).toEqual([
      'bingo_classique:noel', 'bingo_defi:noel', 'bingo_express:noel', 'blindtest:noel',
    ]);
    for (const c of noels) expect(c).toMatchObject({ name: 'Noël', emoji: '🎄' });
    // Rien d'autre touché : perso, renommée, supprimée historique
    expect(first.categories.find((c) => c.id === 'blindtest:cat-perso')?.name).toBe('Perso');
    expect(first.categories.find((c) => c.id === 'blindtest:annees-80')?.name).toBe('Mes années 80');
    expect(first.categories.some((c) => c.id === 'bingo_defi:annees-90')).toBe(false);
    // Noël après les catégories du jeu (perso comprise)
    expect(noels.find((c) => c.gameType === 'blindtest')?.sortOrder).toBe(14);
    // Idempotent, et suppression admin de Noël ensuite respectée
    const second = ensureDefaultCategories(first.categories, first.seededDefaults, 3);
    expect(second.changed).toBe(false);
    expect(second.categories).toHaveLength(first.categories.length);
    const afterDelete = ensureDefaultCategories(
      first.categories.filter((c) => c.id !== 'blindtest:noel'),
      first.seededDefaults,
      4
    );
    expect(afterDelete.changed).toBe(false);
    expect(afterDelete.categories.some((c) => c.id === 'blindtest:noel')).toBe(false);
  });

  test('pack Noël sans catégorie rangé dans Noël, catégorie valide conservée', () => {
    const cats = defaultCategories(1);
    const migrated = migratePackCategories([
      pack('n1','blindtest',undefined,'Noël — 20 manches'),
      pack('n2','bingo_express',undefined,'Christmas Party'),
      pack('n3','blindtest','blindtest:tubes-ultra-connus','Noël déjà rangée ailleurs'),
    ], cats);
    expect(migrated.map((p) => p.categoryId)).toEqual([
      'blindtest:noel','bingo_express:noel','blindtest:tubes-ultra-connus',
    ]);
  });

  test('compteurs par catégorie', () => {
    const cats = defaultCategories(1).filter((c) => c.gameType === 'blindtest');
    const counts = categoryCounts(cats, [pack('p1','blindtest','blindtest:annees-80')]);
    expect(counts.find((c) => c.id === 'blindtest:annees-80')?.playlistCount).toBe(1);
    expect(counts.find((c) => c.id === 'blindtest:annees-90')?.playlistCount).toBe(0);
  });
});
