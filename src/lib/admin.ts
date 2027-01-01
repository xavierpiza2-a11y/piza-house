// Administration : recherche, filtres et tris partagés
// entre l'écran admin et les tests. Module pur, aucun accès réseau.

import { PlaylistGameType, SavedGame, UserProfile, isNumberGameType } from '../types';
import {
  announcedPlaylistSize,
  DEFAULT_CATEGORY_SLUGS,
  isSeasonalCategory,
  mixNumberForTitle,
  PLAYLISTS_PER_CATEGORY,
} from './categories';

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

// ── Aperçu, contrôle qualité, comptes et historique ──

export interface AdminTrackMetadata {
  id: string;
  title: string;
  artist: string;
  contributors?: string[];
  album?: string;
  preview?: string | null;
  explicit?: boolean;
  releaseDate?: string | null;
  rank?: number | null;
}

export type AdminQualitySeverity = 'error' | 'warning';
export type AdminQualityKind =
  | 'missing-preview'
  | 'explicit'
  | 'duplicate'
  | 'outside-category'
  | 'category-check'
  | 'invalid-track'
  | 'invalid-answer'
  | 'title-mismatch'
  | 'artist-mismatch'
  | 'wrong-size'
  | 'title-format'
  | 'title-size-mismatch'
  | 'theme-mismatch'
  | 'duplicate-title'
  | 'category-imbalance'
  | 'missing-category'
  | 'metadata-unavailable';

export interface AdminQualityIssue {
  id: string;
  kind: AdminQualityKind;
  severity: AdminQualitySeverity;
  message: string;
  playlistId: string;
  playlistTitle: string;
  gameType: string;
  categoryId?: string;
  categoryName?: string;
  trackIndex?: number;
  trackTitle?: string;
  answer?: string;
  trackId?: string;
}

export interface AdminQualityPlaylist {
  id: string;
  title: string;
  gameType: string;
  categoryId?: string;
  categoryName?: string;
  theme?: string;
  questions?: { id?: string | number; url?: string; title?: string; choices?: string[]; answer?: number }[];
}

export function deezerTrackIdFromUrl(url: unknown): string | null {
  const match = String(url || '').match(/track\/(\d{1,12})(?:[/?#]|$)/);
  return match ? match[1] : null;
}

function normalizedWords(value: unknown): string[] {
  return normalizeAdminSearch(value).split(/[^a-z0-9]+/).filter(Boolean);
}

function textContains(haystack: unknown, needle: unknown): boolean {
  const h = ` ${normalizedWords(haystack).join(' ')} `;
  const n = normalizedWords(needle).join(' ');
  return !!n && h.includes(` ${n} `);
}

function looseTitleMatch(a: unknown, b: unknown): boolean {
  const left = normalizedWords(a).filter((w) => !['feat', 'featuring', 'remaster', 'remastered', 'version'].includes(w));
  const right = normalizedWords(b).filter((w) => !['feat', 'featuring', 'remaster', 'remastered', 'version'].includes(w));
  if (!left.length || !right.length) return false;
  const leftText = left.join(' ');
  const rightText = right.join(' ');
  if (leftText.includes(rightText) || rightText.includes(leftText)) return true;
  const common = left.filter((w) => right.includes(w)).length;
  return common / Math.min(left.length, right.length) >= 0.75;
}

export function categoryQualitySlug(categoryId?: string, categoryName?: string): string {
  const suffix = String(categoryId || '').split(':').pop() || '';
  if (suffix && !suffix.startsWith('cat-')) return suffix;
  const name = normalizeAdminSearch(categoryName);
  if (name.includes('annees 80')) return 'annees-80';
  if (name.includes('annees 90')) return 'annees-90';
  if (name.includes('annees 2020')) return 'annees-2020';
  if (name.includes('annees 2010')) return 'annees-2010-2019';
  if (name.includes('annees 2000')) return 'annees-2000-2009';
  if (name.includes('chanson francaise')) return 'chanson-francaise';
  if (name.includes('film') || name.includes('disney') || name.includes('generique')) return 'films-disney-generiques';
  if (name.includes('saint valentin') || name.includes('saint-valentin')) return 'saint-valentin';
  if (name.includes('paques')) return 'paques';
  if (name.includes('halloween')) return 'halloween';
  if (name === 'ete' || name.includes('vacances') || name.includes('barbecue')) return 'ete';
  if (name.includes('anniversaire')) return 'anniversaire';
  if (name.includes('noel')) return 'noel';
  if (name.includes('tubes')) return 'tubes-ultra-connus';
  return suffix;
}

const FRENCH_MARKERS = new Set([
  'le', 'la', 'les', 'un', 'une', 'des', 'de', 'du', 'au', 'aux', 'et', 'est', 'je', 'tu', 'il', 'elle',
  'nous', 'vous', 'mon', 'ma', 'mes', 'ton', 'ta', 'tes', 'son', 'sa', 'ses', 'pour', 'dans', 'sur',
  'avec', 'sans', 'qui', 'que', 'pas', 'plus', 'amour', 'coeur', 'vie', 'nuit', 'jour', 'soleil',
  'noel', 'vent', 'neige', 'fete', 'chanson', 'france', 'paris',
]);
const ENGLISH_MARKERS = new Set([
  'the', 'you', 'your', 'my', 'me', 'we', 'they', 'this', 'that', 'with', 'without', 'all', 'want',
  'christmas', 'love', 'night', 'heart', 'baby', 'girl', 'boy', 'dance', 'dancing', 'summer', 'winter',
  'world', 'stand', 'killing', 'softly', 'wonderful', 'englishman', 'chasing', 'cars', 'moonlight',
]);

function likelyNonFrenchTitle(title: string): boolean {
  const words = normalizedWords(title);
  if (!words.length) return false;
  const french = words.filter((w) => FRENCH_MARKERS.has(w)).length;
  const english = words.filter((w) => ENGLISH_MARKERS.has(w)).length;
  return english >= 2 && french === 0;
}

const VALENTIN_MARKERS=['amour','love','coeur','heart','romantique','valentin','cupidon','rose','baiser','toujours','forever'];
const HALLOWEEN_MARKERS=['halloween','citrouille','fantome','ghost','sorcier','witch','monstre','monster','vampire','zombie','squelette','skeleton','nuit','night','dark','horreur','terreur','manoir','lune','moon','bonbon','candy','deguise','masque'];
const ANNIVERSAIRE_MARKERS=['anniversaire','birthday','fete','gateau','bougie','ballon','confetti','cadeau','famille','disney','danse','soiree'];
const ETE_MARKERS=['ete','summer','soleil','vacances','plage','mer','barbecue','camping','glace','palmier','sunshine','beach','famille','disney','bonne humeur','fete','danse'];
const PAQUES_MARKERS=['paques','printemps','soleil','fleur','lapin','poussin','oeuf','famille','disney','bonne humeur','chasse','nature','jardin','arc en ciel','rainbow','sunshine','spring'];
const NOEL_MARKERS = [
  'noel', 'christmas', 'santa', 'jingle', 'pere noel', 'bonhomme de neige', 'neige', 'hiver',
  'sapin', 'renne', 'traineau', 'vive le vent', 'douce nuit', 'petit papa', 'feliz navidad',
  'merry', 'snow', 'winter wonderland', 'silent night', 'holy night', 'sleigh', 'reindeer',
];

export function expectedPlaylistSize(gameType: string): number | null {
  if (gameType === 'blindtest') return 20;
  if (gameType === 'bingo_classique' || gameType === 'bingo_defi') return 40;
  if (gameType === 'bingo_express') return 25;
  return null;
}

/**
 * Contrôle sans modification. Les métadonnées Deezer sont fournies par
 * l'appelant afin que cette fonction reste pure et testable. Les cas
 * linguistiques ou thématiques incertains sont des avertissements
 * « à vérifier », jamais présentés comme des certitudes.
 */
export function buildAdminQualityIssues(
  playlists: AdminQualityPlaylist[],
  metadataByTrackId: Map<string, AdminTrackMetadata | null>
): AdminQualityIssue[] {
  const issues: AdminQualityIssue[] = [];
  const push = (
    playlist: AdminQualityPlaylist,
    kind: AdminQualityKind,
    severity: AdminQualitySeverity,
    message: string,
    trackIndex?: number,
    trackId?: string
  ) => {
    const question = trackIndex === undefined ? undefined : playlist.questions?.[trackIndex];
    issues.push({
      id: `${playlist.id}:${trackIndex ?? 'playlist'}:${kind}:${issues.length}`,
      kind,
      severity,
      message,
      playlistId: playlist.id,
      playlistTitle: playlist.title,
      gameType: playlist.gameType,
      categoryId: playlist.categoryId,
      categoryName: playlist.categoryName,
      trackIndex,
      trackTitle: question?.title,
      answer: question && Array.isArray(question.choices) && Number.isInteger(question.answer)
        ? question.choices[question.answer as number]
        : undefined,
      trackId,
    });
  };

  // Anomalies entre playlists d'une même catégorie : numéro Mix en
  // double et déséquilibre par rapport à la cible de 10 (catégories
  // par défaut uniquement, les catégories personnalisées sont libres).
  const byCategory = new Map<string, AdminQualityPlaylist[]>();
  for (const playlist of playlists) {
    if (!playlist.categoryId) continue;
    const list = byCategory.get(playlist.categoryId) || [];
    list.push(playlist);
    byCategory.set(playlist.categoryId, list);
  }
  for (const [categoryId, list] of byCategory) {
    const seenTitles = new Map<string, AdminQualityPlaylist>();
    for (const playlist of list) {
      const first = seenTitles.get(playlist.title);
      if (first) {
        push(
          playlist,
          'duplicate-title',
          'error',
          `Même nom que la playlist « ${first.title} » dans cette catégorie : numéro Mix en double.`
        );
      } else seenTitles.set(playlist.title, playlist);
    }
    const slug = categoryQualitySlug(categoryId, list[0].categoryName);
    if (DEFAULT_CATEGORY_SLUGS.includes(slug) && list.length !== PLAYLISTS_PER_CATEGORY) {
      push(
        list[0],
        'category-imbalance',
        'warning',
        `Catégorie déséquilibrée : ${list.length} playlist(s) au lieu de ${PLAYLISTS_PER_CATEGORY} pour ce jeu.`
      );
    }
  }

  for (const playlist of playlists) {
    const questions = Array.isArray(playlist.questions) ? playlist.questions : [];
    const slug = categoryQualitySlug(playlist.categoryId, playlist.categoryName);
    const expectedSize = expectedPlaylistSize(playlist.gameType);
    if (!playlist.categoryId || !playlist.categoryName) {
      push(playlist, 'missing-category', 'error', 'Playlist sans catégorie valide pour son jeu.');
    }
    if (expectedSize !== null && questions.length !== expectedSize) {
      push(
        playlist,
        'wrong-size',
        'warning',
        `Taille inhabituelle : ${questions.length} titre(s), ${expectedSize} attendus pour ce jeu.`
      );
    }

    // Nom / taille annoncée / thème : hors Noël, « Catégorie — Mix N »
    // sans suffixe de taille ni thème étranger ; Noël garde ses
    // sous-thèmes, seule une taille annoncée fausse y est signalée.
    const noel = !!playlist.categoryId && isSeasonalCategory({
      id: playlist.categoryId,
      name: playlist.categoryName || '',
    });
    for (const label of [playlist.title, playlist.theme || '']) {
      const announced = announcedPlaylistSize(label);
      if (announced === null) continue;
      if (announced !== questions.length || (expectedSize !== null && announced !== expectedSize)) {
        push(
          playlist,
          'title-size-mismatch',
          'error',
          `Taille annoncée incohérente : « ${label} » annonce ${announced}, playlist de ${questions.length} titre(s)${expectedSize !== null ? ` (${expectedSize} attendus pour ce jeu)` : ''}.`
        );
      } else if (!noel) {
        push(
          playlist,
          'title-size-mismatch',
          'warning',
          `Suffixe de taille hors Noël : « ${label} ». Nom attendu : « ${playlist.categoryName || 'Catégorie'} — Mix N ».`
        );
      }
    }
    if (!noel && playlist.categoryName && mixNumberForTitle(playlist.title, playlist.categoryName) === null) {
      push(
        playlist,
        'title-format',
        'error',
        `Nom non conforme hors Noël : attendu « ${playlist.categoryName} — Mix N », sans suffixe de taille ni thème étranger.`
      );
    }
    if (!noel && playlist.categoryName && playlist.theme && playlist.theme !== playlist.categoryName) {
      push(
        playlist,
        'theme-mismatch',
        'error',
        `Thème étranger à la catégorie : « ${playlist.theme} » au lieu de « ${playlist.categoryName} ».`
      );
    }

    const seenTracks = new Map<string, number>();
    const seenSongs = new Map<string, number>();
    questions.forEach((question, index) => {
      const title = String(question.title || '').trim();
      const choices = Array.isArray(question.choices) ? question.choices.map((c) => String(c || '').trim()) : [];
      const answer = Number.isInteger(question.answer) ? choices[question.answer as number] || '' : '';
      const trackId = deezerTrackIdFromUrl(question.url) || undefined;

      if (!title || !trackId) {
        push(playlist, 'invalid-track', 'error', 'Titre ou lien Deezer manquant ou invalide.', index, trackId);
      }
      if (choices.length < 2 || choices.some((c) => !c) || !answer) {
        push(playlist, 'invalid-answer', 'error', 'Réponse ou propositions incomplètes.', index, trackId);
      } else {
        const normalizedChoices = choices.map(normalizeAdminSearch);
        if (new Set(normalizedChoices).size !== normalizedChoices.length) {
          push(playlist, 'invalid-answer', 'error', 'Deux propositions sont identiques.', index, trackId);
        }
      }

      let duplicateTrack = false;
      if (trackId) {
        const first = seenTracks.get(trackId);
        if (first !== undefined) {
          duplicateTrack = true;
          push(playlist, 'duplicate', 'error', `Même titre Deezer qu’à la position ${first + 1}.`, index, trackId);
        } else seenTracks.set(trackId, index);
      }
      const songKey = `${normalizeAdminSearch(title)}|${normalizeAdminSearch(answer)}`;
      if (!duplicateTrack && title && answer) {
        const first = seenSongs.get(songKey);
        if (first !== undefined && first !== index) {
          push(playlist, 'duplicate', 'warning', `Même titre et même réponse qu’à la position ${first + 1}.`, index, trackId);
        } else seenSongs.set(songKey, index);
      }
      if (!trackId) return;

      const metadata = metadataByTrackId.get(trackId);
      if (!metadata) {
        push(playlist, 'metadata-unavailable', 'warning', 'Métadonnées Deezer introuvables pour ce titre.', index, trackId);
        return;
      }
      if (!metadata.preview) {
        push(playlist, 'missing-preview', 'error', 'Aucun extrait Deezer jouable.', index, trackId);
      }
      if (metadata.explicit) {
        push(playlist, 'explicit', 'error', 'Titre signalé explicite par Deezer.', index, trackId);
      }
      if (title && metadata.title && !looseTitleMatch(title, metadata.title)) {
        push(
          playlist,
          'title-mismatch',
          'warning',
          `Le titre affiché ne semble pas correspondre à la piste Deezer « ${metadata.title} ».`,
          index,
          trackId
        );
      }

      const year = metadata.releaseDate ? Number(String(metadata.releaseDate).slice(0, 4)) : NaN;
      const decade = slug === 'annees-80' ? [1980, 1989]
        : slug === 'annees-90' ? [1990, 1999]
          : slug === 'annees-2000-2009' ? [2000, 2009]
            : slug === 'annees-2010-2019' ? [2010, 2019]
              : slug === 'annees-2020' ? [2020, 9999]
            : null;
      if (decade) {
        if (!Number.isFinite(year)) {
          push(playlist, 'category-check', 'warning', 'Année de sortie Deezer inconnue : période à vérifier.', index, trackId);
        } else if (year < decade[0] || year > decade[1]) {
          push(
            playlist,
            'outside-category',
            'error',
            `Sortie Deezer en ${year}, hors de la période de la catégorie.`,
            index,
            trackId
          );
        }
      }

      if (slug === 'chanson-francaise' && likelyNonFrenchTitle(title || metadata.title)) {
        push(
          playlist,
          'category-check',
          'warning',
          'Titre probablement non chanté en français : langue à vérifier.',
          index,
          trackId
        );
      }
      if (slug === 'noel') {
        const haystack = normalizeAdminSearch(`${title} ${metadata.title} ${metadata.album || ''} ${answer}`);
        if (!NOEL_MARKERS.some((marker) => haystack.includes(marker))) {
          push(
            playlist,
            'category-check',
            'warning',
            'Lien avec Noël non évident depuis le titre et l’album : à vérifier.',
            index,
            trackId
          );
        }
      }
      if (slug === 'saint-valentin') {
        const haystack = normalizeAdminSearch(`${title} ${metadata.title} ${metadata.album || ''} ${answer}`);
        if (!VALENTIN_MARKERS.some((marker) => haystack.includes(marker))) push(playlist,'category-check','warning','Lien avec la Saint-Valentin non évident depuis le titre et l’album : à vérifier.',index,trackId);
      }
      if (slug === 'paques') {
        const haystack = normalizeAdminSearch(`${title} ${metadata.title} ${metadata.album || ''} ${answer}`);
        if (!PAQUES_MARKERS.some((marker) => haystack.includes(marker))) push(playlist,'category-check','warning','Lien avec Pâques ou le printemps non évident depuis le titre et l’album : à vérifier.',index,trackId);
      }
      if (slug === 'halloween') {
        const haystack = normalizeAdminSearch(`${title} ${metadata.title} ${metadata.album || ''} ${answer}`);
        if (!HALLOWEEN_MARKERS.some((marker) => haystack.includes(marker))) push(playlist,'category-check','warning','Lien avec Halloween non évident depuis le titre et l’album : à vérifier.',index,trackId);
      }
      if (slug === 'ete') {
        const haystack = normalizeAdminSearch(`${title} ${metadata.title} ${metadata.album || ''} ${answer}`);
        if (!ETE_MARKERS.some((marker) => haystack.includes(marker))) push(playlist,'category-check','warning','Lien avec l’été non évident depuis le titre et l’album : à vérifier.',index,trackId);
      }
      if (slug === 'anniversaire') {
        const haystack = normalizeAdminSearch(`${title} ${metadata.title} ${metadata.album || ''} ${answer}`);
        if (!ANNIVERSAIRE_MARKERS.some((marker) => haystack.includes(marker))) push(playlist,'category-check','warning','Lien avec l’anniversaire non évident depuis le titre et l’album : à vérifier.',index,trackId);
      }
      if (slug === 'tubes-ultra-connus' && typeof metadata.rank === 'number' && metadata.rank > 0 && metadata.rank < 80000) {
        push(
          playlist,
          'category-check',
          'warning',
          'Popularité Deezer faible pour un tube ultra connu : à vérifier.',
          index,
          trackId
        );
      }

      if (answer) {
        const artists = [metadata.artist, ...(metadata.contributors || [])].filter(Boolean);
        const answerIsArtist = artists.some(
          (artist) => textContains(answer, artist) || textContains(artist, answer)
        );
        if (slug === 'films-disney-generiques' && answerIsArtist) {
          push(
            playlist,
            'outside-category',
            'warning',
            'La réponse semble être l’artiste plutôt que le titre du film ou de la série.',
            index,
            trackId
          );
        } else if (slug !== 'films-disney-generiques' && artists.length && !answerIsArtist) {
          // Les réponses de duos ou de films peuvent légitimement différer :
          // avertissement seulement, à confirmer dans l’aperçu.
          push(
            playlist,
            'artist-mismatch',
            'warning',
            `La réponse ne correspond pas clairement à l’artiste Deezer « ${metadata.artist} ».`,
            index,
            trackId
          );
        }
      }
    });
  }
  return issues;
}

export function isLikelyTestAccount(profile: Pick<UserProfile, 'name' | 'email' | 'uid'>): boolean {
  const haystack = normalizeAdminSearch(`${profile.name || ''} ${profile.email || ''} ${profile.uid || ''}`);
  return /(^|[^a-z0-9])(test|testeur|phase[0-9]|verif|probe|sonde|demo|temporaire|tmp)([^a-z0-9]|$)/.test(haystack)
    || haystack.includes('@example.');
}

export interface AdminHistoryPlayer {
  id: string;
  uid?: string;
  name: string;
  score: number;
  guest?: boolean;
}

export interface AdminGameHistoryEntry {
  id: string;
  code: string;
  title: string;
  gameType: string;
  categoryId?: string;
  categoryName?: string;
  playlistId?: string;
  playlistTitle?: string;
  createdAt: number;
  finishedAt: number;
  rounds: number;
  finishReason?: 'natural' | 'host_stopped';
  completed?: boolean;
  progress?: number;
  total?: number;
  unit?: 'rounds' | 'numbers';
  players: AdminHistoryPlayer[];
  winner?: string;
}

export function historyEntryFromRoom(code: string, room: any, finishedAt = Date.now()): AdminGameHistoryEntry | null {
  if (!room || room.phase !== 'scores') return null;
  const players = Object.values(room.players || {})
    .map((player: any) => ({
      id: String(player.id || ''),
      uid: typeof player.uid === 'string' ? player.uid : undefined,
      name: String(player.name || 'Joueur').slice(0, 60),
      score: Number(room.scores?.[player.id] || 0),
      guest: !!player.guest,
    }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'fr'));
  const total = Array.isArray(room.questions) ? room.questions.length : 0;
  const marked = room.finish && ['natural', 'host_stopped'].includes(room.finish.reason)
    ? room.finish : null;
  const originalCarton = isNumberGameType(room.gameType)
    && Object.values(room.bingo?.milestones || {}).some((m: any) => !!m?.carton);
  const completed = marked ? !!marked.completed
    : isNumberGameType(room.gameType) ? originalCarton
    : total > 0 && Number(room.currentQ || 0) >= total - 1;
  const progress = marked
    ? Math.min(total, Math.max(0, Math.floor(Number(marked.progress) || 0)))
    : isNumberGameType(room.gameType)
      ? Math.min(total, room.bingo?.drawnNumbers?.length || 0)
      : completed ? total : Math.min(total, Math.max(0, Number(room.currentQ || 0) + 1));
  return {
    id: `${code.toUpperCase()}:${room.createdAt || 0}:${room.rematchCount || 0}`,
    code: code.toUpperCase(),
    title: String(room.title || 'Partie sans titre').slice(0, 120),
    gameType: String(room.gameType || ''),
    categoryId: room.categoryId,
    categoryName: room.categoryName,
    playlistId: room.packId,
    playlistTitle: room.playlistTitle,
    createdAt: Number(room.createdAt || finishedAt),
    finishedAt,
    rounds: total,
    finishReason: marked?.reason || (completed ? 'natural' : 'host_stopped'),
    completed,
    progress,
    total,
    unit: isNumberGameType(room.gameType) ? 'numbers' : 'rounds',
    players,
    // Victoire comptabilisée seulement en fin complète à 3 joueurs ou plus.
    winner: completed && players.length >= 3 ? players[0]?.name : undefined,
  };
}
