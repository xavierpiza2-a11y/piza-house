import { isPlaylistGameType, PlaylistCategory, PlaylistGameType, SavedGame } from '../types';

export const DEFAULT_CATEGORY_DEFS = [
  { slug: 'tubes-ultra-connus', name: 'Tubes ultra connus', emoji: '🔥' },
  { slug: 'annees-80', name: 'Années 80', emoji: '🪩' },
  { slug: 'annees-90', name: 'Années 90', emoji: '📼' },
  { slug: 'annees-2000', name: "Années 2000 à aujourd'hui", emoji: '📱' },
  { slug: 'chanson-francaise', name: 'Chanson française', emoji: '🇫🇷' },
  { slug: 'films-disney-generiques', name: 'Films, Disney et génériques', emoji: '🎬' },
  { slug: 'noel', name: 'Noël', emoji: '🎄' },
] as const;

export const PLAYLIST_GAME_TYPES: PlaylistGameType[] = [
  'blindtest',
  'bingo_classique',
  'bingo_express',
  'bingo_defi',
];

/** Slugs des catégories par défaut déjà semées dans une base existante. */
export const DEFAULT_CATEGORY_SLUGS: string[] = DEFAULT_CATEGORY_DEFS.map((d) => d.slug);

export const PLAYLIST_SIZES: Record<PlaylistGameType, number> = {
  blindtest: 20,
  bingo_classique: 40,
  bingo_express: 25,
  bingo_defi: 40,
};

export function defaultCategories(now = Date.now()): PlaylistCategory[] {
  return PLAYLIST_GAME_TYPES.flatMap((gameType) => DEFAULT_CATEGORY_DEFS.map((def, i) => ({
    id: `${gameType}:${def.slug}`,
    gameType,
    name: def.name,
    emoji: def.emoji,
    visible: true,
    sortOrder: i,
    createdAt: now,
    updatedAt: now,
  })));
}

/**
 * Ajoute une fois les catégories par défaut manquantes à une base
 * existante (collection Noël), sans toucher aux catégories présentes
 * (renommées, réordonnées ou personnalisées comprises).
 *
 * `seededSlugs` mémorise les slugs déjà semés : une catégorie par
 * défaut supprimée ensuite par l'admin ne réapparaît pas. Les bases
 * d'avant ce marqueur (undefined) ont déjà reçu les 6 catégories
 * historiques — même si l'admin en a supprimé — donc seul Noël,
 * nouveau slug, y est semé.
 */
export function ensureDefaultCategories(
  categories: PlaylistCategory[],
  seededSlugs: unknown,
  now = Date.now()
): { categories: PlaylistCategory[]; seededDefaults: string[]; changed: boolean } {
  const seeded = Array.isArray(seededSlugs)
    ? Array.from(new Set(seededSlugs.filter((s): s is string => typeof s === 'string')))
    : DEFAULT_CATEGORY_SLUGS.filter((slug) => slug !== 'noel');
  const out = [...categories];
  let changed = !Array.isArray(seededSlugs);
  for (const def of DEFAULT_CATEGORY_DEFS) {
    if (seeded.includes(def.slug)) continue;
    for (const gameType of PLAYLIST_GAME_TYPES) {
      const id = `${gameType}:${def.slug}`;
      if (out.some((c) => c.id === id)) continue;
      const sortOrder = out
        .filter((c) => c.gameType === gameType)
        .reduce((max, c) => Math.max(max, (c.sortOrder ?? -1) + 1), 0);
      out.push({
        id,
        gameType,
        name: def.name,
        emoji: def.emoji,
        visible: true,
        sortOrder,
        createdAt: now,
        updatedAt: now,
      });
      changed = true;
    }
    seeded.push(def.slug);
    changed = true;
  }
  return { categories: out, seededDefaults: seeded, changed };
}

const norm = (s: string) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function categorySlugForExistingPack(pack: SavedGame): string {
  const text = norm(`${pack.title} ${pack.theme || ''}`);
  if (/noel|christmas|pere noel|jingle/.test(text)) return 'noel';
  if (/disney|generique|film|dessins animes/.test(text)) return 'films-disney-generiques';
  if (/annees 80|80s/.test(text)) return 'annees-80';
  if (/annees 90|90s/.test(text)) return 'annees-90';
  if (/annees 2000|annees 2010|pop 2020|2020|2010/.test(text)) return 'annees-2000';
  if (/variete francaise|rap et r&b francais|france contre/.test(text)) return 'chanson-francaise';
  return 'tubes-ultra-connus';
}

export function migratePackCategories(packs: SavedGame[], categories: PlaylistCategory[]): SavedGame[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  return packs.map((pack) => {
    if (!isPlaylistGameType(pack.gameType)) return pack;
    const current = pack.categoryId ? byId.get(pack.categoryId) : undefined;
    if (current && current.gameType === pack.gameType) return pack;
    return { ...pack, categoryId: `${pack.gameType}:${categorySlugForExistingPack(pack)}` };
  });
}

export function pickRandomPlaylist(
  packs: SavedGame[],
  gameType: PlaylistGameType,
  categoryId: string,
  excludeIds: Array<string | undefined | null> = [],
  random: () => number = Math.random
): SavedGame | null {
  const candidates = packs.filter((p) => p.gameType === gameType && p.categoryId === categoryId && (p.questions?.length || 0) > 0);
  if (!candidates.length) return null;
  const excluded = new Set(excludeIds.filter(Boolean));
  const fresh = candidates.filter((p) => !excluded.has(p.id));
  const pool = fresh.length ? fresh : candidates;
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
}

export function categoryCounts(categories: PlaylistCategory[], packs: SavedGame[]) {
  return categories.map((category) => ({
    ...category,
    playlistCount: packs.filter((p) => p.gameType === category.gameType && p.categoryId === category.id).length,
  }));
}

/** Une catégorie est visible aux joueurs sauf masquage explicite admin. */
export function isCategoryVisible(category: Pick<PlaylistCategory, 'visible'>): boolean {
  return category.visible !== false;
}

export function isNoelCategory(category: Pick<PlaylistCategory, 'id' | 'name'>): boolean {
  return category.id.endsWith(':noel') || norm(category.name) === 'noel';
}

/** Ordre d'administration : même ordre que l'écran des joueurs. */
export function sortCategoriesForAdmin<T extends PlaylistCategory>(categories: T[]): T[] {
  return [...categories].sort((a, b) =>
    a.sortOrder - b.sortOrder ||
    a.name.localeCompare(b.name, 'fr')
  );
}
