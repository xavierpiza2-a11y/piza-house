import { isPlaylistGameType, PlaylistCategory, PlaylistGameType, SavedGame } from '../types';

export const DEFAULT_CATEGORY_DEFS = [
  { slug: 'tubes-ultra-connus', name: 'Tubes ultra connus', emoji: '🔥' },
  { slug: 'annees-80', name: 'Années 80', emoji: '🪩' },
  { slug: 'annees-90', name: 'Années 90', emoji: '📼' },
  { slug: 'annees-2000-2009', name: 'Années 2000', emoji: '💿' },
  { slug: 'annees-2010-2019', name: 'Années 2010', emoji: '🎧' },
  { slug: 'annees-2020', name: "Années 2020 à aujourd'hui", emoji: '📱' },
  { slug: 'chanson-francaise', name: 'Chanson française', emoji: '🇫🇷' },
  { slug: 'films-disney-generiques', name: 'Films, Disney et génériques', emoji: '🎬' },
  { slug: 'musique-du-moment', name: 'Musique du moment', emoji: '🔥' },
  { slug: 'annees-60-70', name: 'Années 60-70', emoji: '🪩' },
  { slug: 'rap-rnb-francais', name: 'Rap et R&B français', emoji: '🎤' },
  { slug: 'disney-100', name: 'Disney 100 %', emoji: '🏰' },
  { slug: 'rock-legende', name: 'Rock de légende', emoji: '🎸' },
  { slug: 'generiques-tv', name: 'Génériques TV et dessins animés', emoji: '📺' },
  { slug: 'duos-celebres', name: 'Duos célèbres', emoji: '🎙️' },
  { slug: 'noel', name: 'Noël', emoji: '🎄' },
  { slug: 'saint-valentin', name: 'Saint-Valentin', emoji: '💘' },
  { slug: 'paques', name: 'Pâques', emoji: '🐣' },
  { slug: 'halloween', name: 'Halloween', emoji: '🎃' },
  { slug: 'ete', name: 'Été', emoji: '☀️' },
  { slug: 'anniversaire', name: 'Anniversaire', emoji: '🎂' },
] as const;

export const PLAYLIST_GAME_TYPES: PlaylistGameType[] = [
  'blindtest',
  'bingo_classique',
  'bingo_express',
  'bingo_defi',
];


// Blind Test Survie : 12 thèmes permanents seulement pour le moment
// (pas de Disney, films, séries ni événements). Playlists longues
// embarquées côté serveur, 5 par thème, 150 titres sans doublon.
export const SURVIE_THEME_DEFS = [
  { slug: 'tubes-ultra-connus', name: 'Tubes ultra connus', emoji: '🔥' },
  { slug: 'annees-80', name: 'Années 80', emoji: '🪩' },
  { slug: 'annees-90', name: 'Années 90', emoji: '📼' },
  { slug: 'annees-2000-2009', name: 'Années 2000', emoji: '💿' },
  { slug: 'annees-2010-2019', name: 'Années 2010', emoji: '🎧' },
  { slug: 'annees-2020', name: "Années 2020 à aujourd'hui", emoji: '📱' },
  { slug: 'chanson-francaise', name: 'Chanson française', emoji: '🇫🇷' },
  { slug: 'musique-du-moment', name: 'Musique du moment', emoji: '🔥' },
  { slug: 'annees-60-70', name: 'Années 60-70', emoji: '🪩' },
  { slug: 'rap-rnb-francais', name: 'Rap et R&B français', emoji: '🎤' },
  { slug: 'rock-legende', name: 'Rock de légende', emoji: '🎸' },
  { slug: 'duos-celebres', name: 'Duos célèbres', emoji: '🎙️' },
] as const;
export const SURVIE_THEME_SLUGS: string[] = SURVIE_THEME_DEFS.map((d) => d.slug);

/** Slugs des catégories par défaut déjà semées dans une base existante. */
export const DEFAULT_CATEGORY_SLUGS: string[] = DEFAULT_CATEGORY_DEFS.map((d) => d.slug);

export const PLAYLIST_SIZES: Record<PlaylistGameType, number> = {
  blindtest: 20,
  blind_survie: 150,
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
    : DEFAULT_CATEGORY_SLUGS.filter((slug) => slug !== 'noel' && slug !== 'saint-valentin' && slug !== 'paques' && slug !== 'halloween' && slug !== 'ete' && slug !== 'anniversaire' && slug !== 'musique-du-moment' && slug !== 'annees-60-70' && slug !== 'rap-rnb-francais' && slug !== 'disney-100' && slug !== 'rock-legende' && slug !== 'generiques-tv' && slug !== 'duos-celebres' && !slug.startsWith('annees-20'));
  const out = categories.map((c) => ({ ...c }));
  let changed = !Array.isArray(seededSlugs);
  // Découpage décennies : l'ancienne catégorie combinée est masquée et
  // archivée (playlists conservées) une seule fois, à l'arrivée des
  // trois nouvelles catégories.
  if (!seeded.includes('annees-2020')) {
    for (const c of out) {
      if (c.id.endsWith(':annees-2000') && c.visible !== false) { c.visible = false; c.updatedAt = now; changed = true; }
    }
  }
  for (const [defIndex, def] of DEFAULT_CATEGORY_DEFS.entries()) {
    if (seeded.includes(def.slug)) continue;
    for (const gameType of PLAYLIST_GAME_TYPES) {
      const id = `${gameType}:${def.slug}`;
      if (out.some((c) => c.id === id)) continue;
      // Les décennies s'insèrent à leur place (après Années 90) en
      // décalant les suivantes ; les autres semis vont en fin de liste.
      const insertAt = def.slug.startsWith('annees-20') ? defIndex : null;
      if (insertAt !== null) {
        for (const c of out) if (c.gameType === gameType && (c.sortOrder ?? 0) >= insertAt) c.sortOrder = (c.sortOrder ?? 0) + 1;
      }
      const sortOrder = insertAt ?? out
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
  const seededDefaults = [...seeded].sort((a, b) => DEFAULT_CATEGORY_SLUGS.indexOf(a) - DEFAULT_CATEGORY_SLUGS.indexOf(b));
  return { categories: out, seededDefaults, changed };
}

const norm = (s: string) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/**
 * Classement automatique d'une ancienne playlist, sans catégorie par
 * défaut : un titre/thème qui ne désigne aucune catégorie connue reste
 * « à classer » (null) au lieu d'atterrir dans Tubes ultra connus.
 * Seul un libellé explicite « tubes ultra connus » désigne les Tubes.
 */
export function categorySlugForExistingPack(pack: SavedGame): string | null {
  const text = norm(`${pack.title} ${pack.theme || ''}`);
  if (/noel|christmas|pere noel|jingle/.test(text)) return 'noel';
  if (/saint[- ]valentin/.test(text)) return 'saint-valentin';
  if (/paques|easter|chasse aux oeufs/.test(text)) return 'paques';
  if (/halloween|citrouille|fantome|sorcier|monstre/.test(text)) return 'halloween';
  if (/^ete\b|ete —|vacances|barbecue|camping/.test(text)) return 'ete';
  if (/anniversaire|birthday/.test(text)) return 'anniversaire';
  if (/musique du moment|hits du moment/.test(text)) return 'musique-du-moment';
  if (/annees 60|annees 70|60s|70s/.test(text)) return 'annees-60-70';
  if (/rap et r&b|rap francais|rnb francais/.test(text)) return 'rap-rnb-francais';
  if (/disney 100/.test(text)) return 'disney-100';
  if (/rock de legende|rock legend/.test(text)) return 'rock-legende';
  if (/generiques tv/.test(text)) return 'generiques-tv';
  if (/duos celebres/.test(text)) return 'duos-celebres';
  if (/disney|generique|film|dessins animes/.test(text)) return 'films-disney-generiques';
  if (/annees 80|80s/.test(text)) return 'annees-80';
  if (/annees 90|90s/.test(text)) return 'annees-90';
  if (/annees 2020|pop 2020/.test(text)) return 'annees-2020';
  if (/annees 2010/.test(text)) return 'annees-2010-2019';
  if (/annees 2000/.test(text)) return 'annees-2000-2009';
  if (/chanson francaise|variete francaise|rap et r&b francais|france contre/.test(text)) return 'chanson-francaise';
  if (/tubes ultra connus/.test(text)) return 'tubes-ultra-connus';
  return null;
}

export function migratePackCategories(packs: SavedGame[], categories: PlaylistCategory[]): SavedGame[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  return packs.map((pack) => {
    if (!isPlaylistGameType(pack.gameType)) return pack;
    const current = pack.categoryId ? byId.get(pack.categoryId) : undefined;
    if (current && current.gameType === pack.gameType) return pack;
    const slug = categorySlugForExistingPack(pack);
    // À classer : aucune catégorie devinée, l'admin la range à la main
    // (elle n'est proposée aux joueurs dans aucune catégorie).
    if (!slug) return pack.categoryId ? { ...pack, categoryId: undefined } : pack;
    return { ...pack, categoryId: `${pack.gameType}:${slug}` };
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

export function categorySlug(category: Pick<PlaylistCategory, 'id' | 'name'>): string {
  const fromId = category.id.includes(':') ? category.id.split(':').pop() || '' : '';
  if (fromId) return fromId;
  const n = norm(category.name);
  if (n === 'noel') return 'noel';
  if (n === 'saint-valentin') return 'saint-valentin';
  if (n === 'paques') return 'paques';
  if (n === 'halloween') return 'halloween';
  if (n === 'ete') return 'ete';
  if (n === 'anniversaire') return 'anniversaire';
  return '';
}
export const SEASONAL_CATEGORY_SLUGS = ['noel', 'saint-valentin', 'paques', 'halloween', 'ete', 'anniversaire'] as const;
export function isSeasonalCategory(category: Pick<PlaylistCategory, 'id' | 'name'>): boolean {
  return (SEASONAL_CATEGORY_SLUGS as readonly string[]).includes(categorySlug(category));
}
export function isNoelCategory(category: Pick<PlaylistCategory, 'id' | 'name'>): boolean {
  return categorySlug(category) === 'noel';
}

/** Ordre d'administration : même ordre que l'écran des joueurs. */
export function sortCategoriesForAdmin<T extends PlaylistCategory>(categories: T[]): T[] {
  return [...categories].sort((a, b) =>
    a.sortOrder - b.sortOrder ||
    a.name.localeCompare(b.name, 'fr')
  );
}

// ── Règle de nommage des playlists (validée le 21 décembre 2026) ──
// Hors Noël : « Catégorie — Mix N », sans suffixe de taille
// (« 20 manches », « 40 titres ») ni thème étranger à la catégorie.
// Noël garde ses sous-thèmes (« Noël — Classiques français 1 »…).
// Cible d'équilibre : 10 playlists par catégorie et par jeu.

export const PLAYLISTS_PER_CATEGORY = 10;

/** Numéro N si le titre est exactement « <catégorie> — Mix N », sinon null. */
export function mixNumberForTitle(title: string, categoryName: string): number | null {
  const prefix = `${categoryName} — Mix `;
  if (!title.startsWith(prefix)) return null;
  const rest = title.slice(prefix.length);
  if (!/^[1-9]\d*$/.test(rest)) return null;
  return Number(rest);
}

export function mixTitle(categoryName: string, n: number): string {
  return `${categoryName} — Mix ${n}`;
}

/** Plus petit numéro Mix libre dans la catégorie (comble les trous). */
export function nextMixNumber(titles: string[], categoryName: string): number {
  const used = new Set(
    titles.map((t) => mixNumberForTitle(t, categoryName)).filter((n): n is number => n !== null)
  );
  let n = 1;
  while (used.has(n)) n++;
  return n;
}

export function nextMixTitle(titles: string[], categoryName: string): string {
  return mixTitle(categoryName, nextMixNumber(titles, categoryName));
}

/** Taille annoncée dans un libellé (« 10 manches », « 40 titres »…), sinon null. */
export function announcedPlaylistSize(text: string): number | null {
  const match = norm(text).match(/(\d+)\s*(manches|titres|questions|chansons)\b/);
  return match ? Number(match[1]) : null;
}

export interface PlaylistNamingInput {
  title: string;
  theme?: string;
  gameType: PlaylistGameType;
  category: Pick<PlaylistCategory, 'id' | 'name'>;
  /** Nombre de titres réel, quand il est connu (enregistrement). */
  trackCount?: number;
  /** Titres des autres playlists de la même catégorie (unicité du Mix). */
  siblingTitles?: string[];
}

/**
 * Validation d'enregistrement / renommage / génération. Renvoie le
 * message d'erreur à montrer à l'admin, ou null si le nom est conforme.
 * La taille réelle doit être celle du jeu, et aucune taille annoncée
 * dans le titre ou le thème ne doit la contredire.
 */
export function validatePlaylistNaming(input: PlaylistNamingInput): string | null {
  const { title, theme, gameType, category, trackCount, siblingTitles } = input;
  const expectedSize = PLAYLIST_SIZES[gameType];
  if (trackCount !== undefined && trackCount !== expectedSize) {
    return `Taille non conforme : ${trackCount} titre(s), ${expectedSize} attendus pour ce jeu.`;
  }
  for (const label of [title, theme || '']) {
    const announced = announcedPlaylistSize(label);
    if (announced !== null && announced !== expectedSize) {
      return `Taille annoncée incohérente : « ${label} » annonce ${announced}, mais ce jeu attend ${expectedSize} titres.`;
    }
    if (announced !== null && !isSeasonalCategory(category)) {
      return `Suffixe de taille interdit hors événement saisonnier : « ${label} ». Nom attendu : « ${category.name} — Mix N ».`;
    }
  }
  if (isSeasonalCategory(category)) return null;
  if (mixNumberForTitle(title, category.name) === null) {
    return `Nom non conforme hors événement saisonnier : « ${title} ». Nom attendu : « ${category.name} — Mix N », sans suffixe de taille ni thème étranger.`;
  }
  if (theme !== undefined && theme !== '' && theme !== category.name) {
    return `Thème étranger à la catégorie : « ${theme} ». Le thème enregistré doit être « ${category.name} ».`;
  }
  if (siblingTitles?.includes(title)) {
    return `Une playlist « ${title} » existe déjà dans cette catégorie : choisis un autre numéro Mix.`;
  }
  return null;
}

/**
 * Avertissement de déplacement : la cible est 10 playlists par
 * catégorie. Renvoie null si le déplacement rapproche de l'équilibre
 * (ou le conserve), sinon le message à confirmer avant de déplacer.
 */
export function categoryMoveImbalanceWarning(
  sourceName: string,
  sourceCount: number,
  destName: string,
  destCount: number
): string | null {
  const target = PLAYLISTS_PER_CATEGORY;
  const before = Math.abs(sourceCount - target) + Math.abs(destCount - target);
  const after = Math.abs(sourceCount - 1 - target) + Math.abs(destCount + 1 - target);
  if (after <= before) return null;
  return (
    `Déséquilibre des catégories : « ${sourceName} » passerait de ${sourceCount} à ${sourceCount - 1} playlist(s) ` +
    `et « ${destName} » de ${destCount} à ${destCount + 1} (cible : ${target} par catégorie).`
  );
}
