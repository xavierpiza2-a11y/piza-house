// Administration : recherche, filtres et tris partagés
// entre l'écran admin et les tests. Module pur, aucun accès réseau.

import { PlaylistGameType, SavedGame, UserProfile } from '../types';

export const TRASH_RETENTION_DAYS = 30;
export const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;

/** Minuscules sans accents, pour chercher « noel » et trouver « Noël ». */
export function normalizeAdminSearch(value: unknown): string {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function matchesSearch(haystacks: unknown[], query: string): boolean {
  const q = normalizeAdminSearch(query);
  if (!q) return true;
  const haystack = haystacks.map(normalizeAdminSearch).join(' ');
  return q.split(/\s+/).every((word) => haystack.includes(word));
}

export type PlayerSort = 'xp-desc' | 'xp-asc' | 'name' | 'stars-desc';

export const PLAYER_SORTS: { id: PlayerSort; label: string }[] = [
  { id: 'xp-desc', label: 'XP décroissant' },
  { id: 'xp-asc', label: 'XP croissant' },
  { id: 'name', label: 'Nom A → Z' },
  { id: 'stars-desc', label: 'Étoiles décroissantes' },
];

export function filterAndSortPlayers(
  players: UserProfile[],
  query: string,
  sort: PlayerSort = 'xp-desc'
): UserProfile[] {
  const filtered = players.filter((p) => matchesSearch([p.name, p.email, p.uid], query));
  const byName = (a: UserProfile, b: UserProfile) => a.name.localeCompare(b.name, 'fr');
  return [...filtered].sort((a, b) => {
    switch (sort) {
      case 'xp-asc': return (a.xp || 0) - (b.xp || 0) || byName(a, b);
      case 'name': return byName(a, b);
      case 'stars-desc': return (b.stars || 0) - (a.stars || 0) || byName(a, b);
      default: return (b.xp || 0) - (a.xp || 0) || byName(a, b);
    }
  });
}

/** Métadonnées playlist renvoyées par l'admin (sans les questions). */
export interface AdminPlaylistSummary {
  id: string;
  title: string;
  gameType: PlaylistGameType;
  categoryId?: string;
  categoryName?: string;
  categoryVisible?: boolean;
  count: number;
  theme?: string;
  plays?: number;
  bestScore?: number;
  bestPlayer?: string;
  savedAt: number;
  updatedAt?: number;
  lastPlayedAt?: number;
}

export type PlaylistSort = 'title' | 'title-desc' | 'tracks-desc' | 'plays-desc' | 'recent';

export const PLAYLIST_SORTS: { id: PlaylistSort; label: string }[] = [
  { id: 'title', label: 'Titre A → Z' },
  { id: 'title-desc', label: 'Titre Z → A' },
  { id: 'tracks-desc', label: 'Nombre de titres' },
  { id: 'plays-desc', label: 'Plus jouées' },
  { id: 'recent', label: 'Plus récentes' },
];

export interface PlaylistFilter {
  query?: string;
  /** 'all' ou un jeu musical précis. */
  gameType?: PlaylistGameType | 'all';
  /** 'all' ou l'id exact d'une catégorie. */
  categoryId?: string;
  sort?: PlaylistSort;
}

export function filterAndSortPlaylists<T extends AdminPlaylistSummary>(
  playlists: T[],
  filter: PlaylistFilter = {}
): T[] {
  const gameType = filter.gameType || 'all';
  const categoryId = filter.categoryId || 'all';
  const filtered = playlists.filter((p) =>
    (gameType === 'all' || p.gameType === gameType) &&
    (categoryId === 'all' || p.categoryId === categoryId) &&
    matchesSearch([p.title, p.theme, p.categoryName, p.gameType, p.id], filter.query || '')
  );
  const byTitle = (a: T, b: T) => a.title.localeCompare(b.title, 'fr');
  return [...filtered].sort((a, b) => {
    switch (filter.sort || 'title') {
      case 'title-desc': return byTitle(b, a);
      case 'tracks-desc': return (b.count || 0) - (a.count || 0) || byTitle(a, b);
      case 'plays-desc': return (b.plays || 0) - (a.plays || 0) || byTitle(a, b);
      case 'recent':
        return (b.updatedAt || b.savedAt || 0) - (a.updatedAt || a.savedAt || 0) || byTitle(a, b);
      default: return byTitle(a, b);
    }
  });
}

/** Résumé sans questions d'une playlist stockée (réponse admin légère). */
export function playlistSummary(
  pack: SavedGame,
  category?: { name: string; visible?: boolean } | null
): AdminPlaylistSummary {
  return {
    id: pack.id,
    title: pack.title,
    gameType: pack.gameType as PlaylistGameType,
    categoryId: pack.categoryId,
    categoryName: category?.name,
    categoryVisible: category ? category.visible !== false : undefined,
    count: pack.questions?.length || pack.count || 0,
    theme: pack.theme,
    plays: pack.plays || 0,
    bestScore: pack.bestScore || 0,
    bestPlayer: pack.bestPlayer || '',
    savedAt: pack.savedAt || 0,
    updatedAt: pack.updatedAt,
    lastPlayedAt: pack.lastPlayedAt,
  };
}

/** Jours restants avant purge définitive (0 = purge due). */
export function trashDaysLeft(expiresAt: number, now = Date.now()): number {
  return Math.max(0, Math.ceil((expiresAt - now) / (24 * 60 * 60 * 1000)));
}

export function isTrashExpired(expiresAt: number, now = Date.now()): boolean {
  return expiresAt <= now;
}
