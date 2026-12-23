// Annonces d'étapes déjà gagnées : file bornée à deux lignes,
// priorité au carton plein, rotation et compteur +N. Les joueurs
// « à une case près » ne sont volontairement plus affichés en haut
// de l'écran : les grilles et cartons gardent toute la place.
export type BingoAnnouncementKind = 'quine' | 'double' | 'carton' | 'challenge';

export const ANNOUNCEMENT_PRIORITY: Record<BingoAnnouncementKind, number> = {
  carton: 0,
  double: 1,
  quine: 2,
  challenge: 3,
};

export function announcementLabel(gameType: string | undefined, kind: BingoAnnouncementKind): string {
  const isNumberGame = gameType === 'bingo_original' || gameType === 'loto_traditionnel';
  if (kind === 'carton') return '🏆 CARTON PLEIN !';
  if (kind === 'double') return isNumberGame ? '🎱🎱 DOUBLE QUINE !' : '🎱🎱 DOUBLE LIGNE !';
  if (kind === 'quine') return isNumberGame ? '🎱 QUINE !' : '🎱 LIGNE !';
  return '🎭 Défi flash !';
}

export function announcementWindow<T extends { kind: BingoAnnouncementKind }>(
  items: T[],
  offset: number,
  maxVisible = 2,
) {
  const sorted = items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => ANNOUNCEMENT_PRIORITY[a.item.kind] - ANNOUNCEMENT_PRIORITY[b.item.kind] || a.index - b.index)
    .map(({ item }) => item);
  if (!sorted.length) return { sorted, visible: [] as T[], hidden: 0, nextOffset: 0 };
  const visibleCount = Math.min(maxVisible, sorted.length);
  const start = ((offset % sorted.length) + sorted.length) % sorted.length;
  const visible = Array.from({ length: visibleCount }, (_, i) => sorted[(start + i) % sorted.length]);
  return {
    sorted,
    visible,
    hidden: Math.max(0, sorted.length - visibleCount),
    nextOffset: (start + visibleCount) % sorted.length,
  };
}
