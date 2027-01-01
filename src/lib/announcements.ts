// Annonces d'étapes déjà gagnées : une seule petite ligne, le nouvel
// événement remplace le précédent (demande Xavier, 1er janvier 2027).
// Les joueurs « à une case près » ne sont volontairement plus affichés
// en haut de l'écran : les grilles et cartons gardent toute la place.
export type BingoAnnouncementKind = 'quine' | 'double' | 'carton' | 'challenge';

export function announcementLabel(gameType: string | undefined, kind: BingoAnnouncementKind): string {
  const isNumberGame = gameType === 'bingo_original' || gameType === 'loto_traditionnel';
  if (kind === 'carton') return '🏆 CARTON PLEIN !';
  if (kind === 'double') return isNumberGame ? '🎱🎱 DOUBLE QUINE !' : '🎱🎱 DOUBLE LIGNE !';
  if (kind === 'quine') return isNumberGame ? '🎱 QUINE !' : '🎱 LIGNE !';
  return '🎭 Défi flash !';
}

export function latestAnnouncement<T extends { ts?: number }>(items: T[]): T | null {
  if (!items.length) return null;
  return items.reduce((latest, item) => ((item.ts ?? 0) >= (latest.ts ?? 0) ? item : latest), items[0]);
}
