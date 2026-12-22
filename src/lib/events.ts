// Moteur d'événements Piza-House (Noël, Halloween, Pâques…).
// Logique pure partagée client/serveur : configuration, dates
// Europe/Paris, activation manuelle prioritaire, priorité en cas de
// chevauchement (un seul thème visuel actif à la fois).

export type EventTheme = 'noel' | 'saint-valentin' | 'halloween' | 'paques' | 'ete' | 'anniversaire' | 'generique';
export type EventManualMode = 'auto' | 'on' | 'off';
export type EventStatus = 'active' | 'scheduled' | 'ended' | 'disabled' | 'standby';

/** Aperçu thème local à l'appareil admin (jamais l'événement réel). */
export const EVENT_PREVIEW_KEY = 'piza:event-preview';
/** Signal client : recharger immédiatement l'événement actif réel. */
export const EVENT_REFRESH_EVENT = 'piza:event-refresh';

export interface EventToggles {
  theme: boolean;
  animation: boolean;
  shop: boolean;
  categories: boolean;
}

export interface AppEvent {
  id: string;
  name: string;
  theme: EventTheme;
  /** Horodatages ms ; interprétés et affichés en Europe/Paris. */
  startsAt: number | null;
  endsAt: number | null;
  manual: EventManualMode;
  priority: number;
  toggles: EventToggles;
  /** Collection boutique liée (ex. 'noel'), null si aucune. */
  collectionSlug: string | null;
  /** Slug de catégorie playlists lié (ex. 'noel'), null si aucun. */
  categorySlug: string | null;
  createdAt: number;
  updatedAt: number;
}

export const EVENT_THEMES: { id: EventTheme; label: string; emoji: string }[] = [
  { id: 'noel', label: 'Noël', emoji: '🎄' },
  { id: 'saint-valentin', label: 'Saint-Valentin', emoji: '💘' },
  { id: 'halloween', label: 'Halloween', emoji: '🎃' },
  { id: 'paques', label: 'Pâques', emoji: '🐣' },
  { id: 'ete', label: 'Été', emoji: '☀️' },
  { id: 'anniversaire', label: 'Anniversaire', emoji: '🎂' },
  { id: 'generique', label: 'Fête générique', emoji: '🎉' },
];

export function isEventTheme(value: unknown): value is EventTheme {
  return EVENT_THEMES.some((t) => t.id === value);
}

export function eventThemeMeta(theme: EventTheme) {
  return EVENT_THEMES.find((t) => t.id === theme) || EVENT_THEMES[EVENT_THEMES.length - 1];
}

const slugify = (value: string) =>
  value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

export function normalizeEvent(raw: any, now = Date.now()): AppEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 60) : '';
  if (!name) return null;
  const theme: EventTheme = isEventTheme(raw.theme) ? raw.theme : 'generique';
  const id = typeof raw.id === 'string' && raw.id.trim()
    ? slugify(raw.id) || slugify(name)
    : slugify(name);
  if (!id) return null;
  const tsOrNull = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : null;
  const startsAt = tsOrNull(raw.startsAt);
  const endsAt = tsOrNull(raw.endsAt);
  const togglesRaw = raw.toggles && typeof raw.toggles === 'object' ? raw.toggles : {};
  const boolOr = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
  return {
    id,
    name,
    theme,
    startsAt,
    endsAt,
    manual: raw.manual === 'on' || raw.manual === 'off' ? raw.manual : 'auto',
    priority: Number.isFinite(raw.priority) ? Math.max(-100, Math.min(100, Math.round(raw.priority))) : 0,
    toggles: {
      theme: boolOr(togglesRaw.theme, true),
      animation: boolOr(togglesRaw.animation, true),
      shop: boolOr(togglesRaw.shop, true),
      categories: boolOr(togglesRaw.categories, true),
    },
    collectionSlug: typeof raw.collectionSlug === 'string' && raw.collectionSlug.trim()
      ? slugify(raw.collectionSlug) || null
      : theme === 'noel' || theme === 'saint-valentin' || theme === 'paques' || theme === 'halloween' || theme === 'ete' || theme === 'anniversaire' ? theme : null,
    categorySlug: typeof raw.categorySlug === 'string' && raw.categorySlug.trim()
      ? slugify(raw.categorySlug) || null
      : theme === 'noel' || theme === 'saint-valentin' || theme === 'paques' || theme === 'halloween' || theme === 'ete' || theme === 'anniversaire' ? theme : null,
    createdAt: tsOrNull(raw.createdAt) || now,
    updatedAt: tsOrNull(raw.updatedAt) || now,
  };
}

export function normalizeEvents(raw: unknown, now = Date.now()): AppEvent[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const events: AppEvent[] = [];
  for (const item of raw) {
    const event = normalizeEvent(item, now);
    if (!event || seen.has(event.id)) continue;
    seen.add(event.id);
    events.push(event);
  }
  return events.slice(0, 50);
}

/** Événement Noël par défaut, branché sur la collection existante. */
export function defaultNoelEvent(now = Date.now(), shopVisible = true): AppEvent {
  const year = new Date(now).getFullYear();
  // 1er décembre 00:00 → 6 janvier 23:59 Europe/Paris (UTC+1 en hiver).
  const startsAt = Date.UTC(year, 11, 1, -1, 0, 0);
  const endsAt = Date.UTC(year + 1, 0, 6, 22, 59, 59);
  return {
    id: 'noel',
    name: 'Noël',
    theme: 'noel',
    startsAt: now > endsAt ? Date.UTC(year + 1, 11, 1, -1, 0, 0) : startsAt,
    endsAt: now > endsAt ? Date.UTC(year + 2, 0, 6, 22, 59, 59) : endsAt,
    manual: 'auto',
    priority: 10,
    toggles: { theme: true, animation: true, shop: shopVisible, categories: true },
    collectionSlug: 'noel',
    categorySlug: 'noel',
    // Horodatages stables : la migration par défaut ne doit pas
    // changer la version d'assets à chaque lecture.
    createdAt: startsAt,
    updatedAt: startsAt,
  };
}

export function defaultSaintValentinEvent(now = Date.now()): AppEvent {
  const year = new Date(now).getUTCFullYear();
  let startsAt = Date.UTC(year, 0, 18, -1, 0, 0); // 18 janv. 00:00 Paris, presque un mois pour gagner des étoiles
  let endsAt = Date.UTC(year, 1, 18, -1, 0, 0); // 18 fév. 00:00 Paris, 17 inclus (quelques jours après)
  if (now >= endsAt) { startsAt = Date.UTC(year + 1, 0, 18, -1, 0, 0); endsAt = Date.UTC(year + 1, 1, 18, -1, 0, 0); }
  return { id:'saint-valentin', name:'Saint-Valentin', theme:'saint-valentin', startsAt, endsAt, manual:'auto', priority:20,
    toggles:{theme:true,animation:true,shop:true,categories:true}, collectionSlug:'saint-valentin', categorySlug:'saint-valentin', createdAt:startsAt, updatedAt:startsAt };
}

export function defaultPaquesEvent(now = Date.now()): AppEvent {
  // 1er au 31 mars inclus, presque un mois pour gagner des étoiles
  // et quelques jours après Pâques. Début en heure d'hiver (UTC+1),
  // fin après le passage à l'heure d'été (UTC+2) : 1er avril 00:00 Paris.
  let year = new Date(now).getUTCFullYear();
  let startsAt = Date.UTC(year, 2, 1, -1, 0, 0);
  let endsAt = Date.UTC(year, 2, 31, 22, 0, 0);
  if (now >= endsAt) { year += 1; startsAt = Date.UTC(year, 2, 1, -1, 0, 0); endsAt = Date.UTC(year, 2, 31, 22, 0, 0); }
  return { id:'paques', name:'Pâques', theme:'paques', startsAt, endsAt, manual:'auto', priority:30,
    toggles:{theme:true,animation:true,shop:true,categories:true}, collectionSlug:'paques', categorySlug:'paques', createdAt:startsAt, updatedAt:startsAt };
}

export function defaultHalloweenEvent(now = Date.now()): AppEvent {
  // 3 octobre au 3 novembre inclus, presque un mois pour gagner des
  // étoiles et quelques jours après Halloween. Début en heure d'été
  // (UTC+2), fin après le retour à l'heure d'hiver du dernier
  // dimanche d'octobre (UTC+1) : 4 novembre 00:00 Paris.
  let year = new Date(now).getUTCFullYear();
  let startsAt = Date.UTC(year, 9, 2, 22, 0, 0);
  let endsAt = Date.UTC(year, 10, 3, 23, 0, 0);
  if (now >= endsAt) { year += 1; startsAt = Date.UTC(year, 9, 2, 22, 0, 0); endsAt = Date.UTC(year, 10, 3, 23, 0, 0); }
  return { id:'halloween', name:'Halloween', theme:'halloween', startsAt, endsAt, manual:'auto', priority:40,
    toggles:{theme:true,animation:true,shop:true,categories:true}, collectionSlug:'halloween', categorySlug:'halloween', createdAt:startsAt, updatedAt:startsAt };
}

export function defaultEteEvent(now = Date.now()): AppEvent {
  // 1er juillet au 2 août inclus, presque un mois au cœur des
  // vacances pour gagner des étoiles. Heure d'été (UTC+2) :
  // 1er juillet 00:00 Paris = 30 juin 22:00 UTC, fin
  // 3 août 00:00 Paris = 2 août 22:00 UTC.
  let year = new Date(now).getUTCFullYear();
  let startsAt = Date.UTC(year, 5, 30, 22, 0, 0);
  let endsAt = Date.UTC(year, 7, 2, 22, 0, 0);
  if (now >= endsAt) { year += 1; startsAt = Date.UTC(year, 5, 30, 22, 0, 0); endsAt = Date.UTC(year, 7, 2, 22, 0, 0); }
  return { id:'ete', name:'Été', theme:'ete', startsAt, endsAt, manual:'auto', priority:50,
    toggles:{theme:true,animation:true,shop:true,categories:true}, collectionSlug:'ete', categorySlug:'ete', createdAt:startsAt, updatedAt:startsAt };
}

export function defaultAnniversaireEvent(): AppEvent {
  // Activation manuelle uniquement, désactivé par défaut : Xavier
  // l'active depuis l'admin le jour d'un anniversaire de famille,
  // priorité haute pour passer devant un événement de saison.
  const at = Date.UTC(2026, 11, 22, 12, 0, 0);
  return { id:'anniversaire', name:'Anniversaire', theme:'anniversaire', startsAt:null, endsAt:null, manual:'off', priority:60,
    toggles:{theme:true,animation:true,shop:true,categories:true}, collectionSlug:'anniversaire', categorySlug:'anniversaire', createdAt:at, updatedAt:at };
}

export function isEventScheduledActive(event: AppEvent, now = Date.now()): boolean {
  if (event.startsAt !== null && now < event.startsAt) return false;
  if (event.endsAt !== null && now >= event.endsAt) return false;
  return event.startsAt !== null || event.endsAt !== null;
}

/**
 * Résolution de l'événement actif :
 * 1. activation manuelle « on » prioritaire sur les dates ;
 * 2. sinon événement dans sa fenêtre de dates ;
 * 3. chevauchement : priorité la plus haute, puis modification récente.
 * Un seul événement actif à la fois (un seul thème visuel).
 */
export function resolveActiveEvent(events: AppEvent[], now = Date.now()): AppEvent | null {
  const rank = (a: AppEvent, b: AppEvent) =>
    b.priority - a.priority || b.updatedAt - a.updatedAt || a.id.localeCompare(b.id);
  const manual = events.filter((e) => e.manual === 'on').sort(rank);
  if (manual.length) return manual[0];
  const scheduled = events
    .filter((e) => e.manual === 'auto' && isEventScheduledActive(e, now))
    .sort(rank);
  return scheduled[0] || null;
}

export function eventStatus(event: AppEvent, activeId: string | null, now = Date.now()): EventStatus {
  if (activeId && event.id === activeId) return 'active';
  if (event.manual === 'off') return 'disabled';
  if (event.manual === 'on') return 'standby'; // actif mais battu par une priorité supérieure
  if (event.startsAt !== null && now < event.startsAt) return 'scheduled';
  if (event.endsAt !== null && now >= event.endsAt) return 'ended';
  if (isEventScheduledActive(event, now)) return 'standby';
  return 'scheduled';
}

/** La collection boutique d'un slug est-elle en vente maintenant ? */
export function isCollectionOnSale(events: AppEvent[], slug: string, now = Date.now()): boolean {
  const active = resolveActiveEvent(events, now);
  return !!active && active.collectionSlug === slug && active.toggles.shop;
}

export const SEASONAL_SHOP_COLLECTION_SLUGS = [
  'noel', 'saint-valentin', 'paques', 'halloween', 'ete', 'anniversaire',
] as const;
export type SeasonalShopCollectionSlug = typeof SEASONAL_SHOP_COLLECTION_SLUGS[number];
/**
 * Forçage d'activation Boutique admin uniquement : `true` force
 * l'apparition et l'achat. Absent = automatique selon l'événement.
 * Il n'existe pas de forçage masqué.
 */
export type ShopCollectionOverrides = Partial<Record<SeasonalShopCollectionSlug, true>>;

export interface ShopCollectionState {
  /** État réel côté joueur : affichage boutique et nouveaux achats. */
  visible: boolean;
  /** true si l'admin Boutique force l'activation, null en automatique. */
  forced: boolean | null;
  /** Ce que donnerait l'événement actif sans forçage admin. */
  eventVisible: boolean;
  source: 'admin' | 'event' | 'hidden';
}

/**
 * Source de vérité boutique : activer une collection dans Boutique
 * admin force son apparition et son achat, même hors événement ou
 * pendant un autre événement. La désactiver retire seulement ce
 * forçage et remet le fonctionnement automatique normal : visible
 * uniquement si l'événement est actif (dates, activation manuelle,
 * priorité et interrupteur boutique de l'événement), sinon masquée.
 * Un ancien `false` stocké est donc ignoré, jamais un forçage masqué.
 */
export function shopCollectionState(
  events: AppEvent[],
  slug: string,
  overrides: ShopCollectionOverrides | null | undefined = {},
  now = Date.now(),
): ShopCollectionState {
  const eventVisible = isCollectionOnSale(events, slug, now);
  const forced = overrides?.[slug as SeasonalShopCollectionSlug] === true ? true : null;
  const visible = forced === true || eventVisible;
  return {
    visible,
    forced,
    eventVisible,
    source: forced !== null ? 'admin' : visible ? 'event' : 'hidden',
  };
}

/** Les catégories playlists d'un slug sont-elles proposées aux joueurs ? */
export function areEventCategoriesOpen(events: AppEvent[], slug: string, now = Date.now()): boolean {
  const active = resolveActiveEvent(events, now);
  return !!active && active.categorySlug === slug && active.toggles.categories;
}

/** Version d'assets : change à chaque modification, casse les caches. */
export function eventAssetVersion(event: AppEvent | null): string {
  return event ? `${event.id}-${event.updatedAt}` : 'none';
}


const fmtParis = (at: number | null) => at
  ? new Date(at).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  : null;

/** Phrase d'état sans ambiguïté pour l'administration. */
export function eventStateSentence(event: AppEvent, activeId: string | null, now = Date.now()): string {
  const status = eventStatus(event, activeId, now);
  if (event.manual === 'off') return 'Désactivé manuellement — les dates sont ignorées, les objets achetés restent conservés.';
  if (event.manual === 'on') {
    return status === 'active'
      ? 'Activé manuellement — les dates sont ignorées.'
      : 'Activé manuellement, mais en attente de priorité — un autre événement passe avant, les dates sont ignorées.';
  }
  if (status === 'active') {
    const end = fmtParis(event.endsAt);
    return end ? `Actif par les dates jusqu’au ${end}.` : 'Actif par les dates.';
  }
  if (status === 'standby') return 'Dans ses dates, mais en attente de priorité — un autre événement passe avant.';
  if (status === 'ended') {
    const end = fmtParis(event.endsAt);
    return end ? `Terminé selon les dates depuis le ${end}.` : 'Terminé selon les dates.';
  }
  const start = fmtParis(event.startsAt);
  return start
    ? `Programmé selon les dates : début le ${start}.`
    : 'Selon les dates — aucune date de début, événement inactif.';
}
