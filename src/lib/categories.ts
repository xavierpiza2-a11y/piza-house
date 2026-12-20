import { isPlaylistGameType, PlaylistCategory, PlaylistGameType, SavedGame } from '../types';

export const DEFAULT_CATEGORY_DEFS = [
  { slug: 'tubes-ultra-connus', name: 'Tubes ultra connus', emoji: '🔥' },
  { slug: 'annees-80', name: 'Années 80', emoji: '🪩' },
  { slug: 'annees-90', name: 'Années 90', emoji: '📼' },
  { slug: 'annees-2000', name: "Années 2000 à aujourd'hui", emoji: '📱' },
  { slug: 'chanson-francaise', name: 'Chanson française', emoji: '🇫🇷' },
  { slug: 'films-disney-generiques', name: 'Films, Disney et génériques', emoji: '🎬' },
] as const;

export const PLAYLIST_SIZES: Record<PlaylistGameType, number> = {
  blindtest: 20,
  bingo_classique: 40,
  bingo_express: 25,
  bingo_defi: 40,
};

export function defaultCategories(now = Date.now()): PlaylistCategory[] {
  const games: PlaylistGameType[] = ['blindtest', 'bingo_classique', 'bingo_express', 'bingo_defi'];
  return games.flatMap((gameType) => DEFAULT_CATEGORY_DEFS.map((def, i) => ({
    id: `${gameType}:${def.slug}`,
    gameType,
    name: def.name,
    emoji: def.emoji,
    sortOrder: i,
    createdAt: now,
    updatedAt: now,
  })));
}

const norm = (s: string) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function categorySlugForExistingPack(pack: SavedGame): string {
  const text = norm(`${pack.title} ${pack.theme || ''}`);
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
