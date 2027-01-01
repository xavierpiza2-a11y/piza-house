import fs from 'fs';
import path from 'path';
import { AppConfig, PlaylistCategory, Room, SavedGame, UserProfile } from '../types';
import type { AdminGameHistoryEntry } from '../lib/admin';
import { AppEvent, defaultAnniversaireEvent, defaultEteEvent, defaultHalloweenEvent, defaultNoelEvent, defaultPaquesEvent, defaultSaintValentinEvent, normalizeEvents, SEASONAL_SHOP_COLLECTION_SLUGS, ShopCollectionOverrides } from '../lib/events';
import {
  DEFAULT_CATEGORY_SLUGS,
  defaultCategories,
  ensureDefaultCategories,
  migratePackCategories,
} from '../lib/categories';

const DATA_DIR = process.env.DATA_DIR || path.resolve(process.cwd(), 'data');
const LEGACY_PROFILE_UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

const USERS_FILE = path.join(DATA_DIR, 'users.json');
const ROOMS_FILE = path.join(DATA_DIR, 'rooms.json');
const SAVED_FILE = path.join(DATA_DIR, 'saved.json');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const STATS_FILE = path.join(DATA_DIR, 'stats.json');
const CATEGORIES_FILE = path.join(DATA_DIR, 'playlist-categories.json');
const TV_FILE = path.join(DATA_DIR, 'tv-sessions.json');
const BOULIER_FILE = path.join(DATA_DIR, 'boulier-sessions.json');
const ADMIN_STATE_FILE = path.join(DATA_DIR, 'admin-state.json');

// Mutex par fichier : lecture-modification-écriture sérialisées,
// pour que des réponses simultanées ne s'écrasent jamais.
const fileLocks: Record<string, Promise<unknown>> = {};

export function withFileLock<T>(filePath: string, fn: () => Promise<T>): Promise<T> {
  const current = fileLocks[filePath] || Promise.resolve();
  const next = current.then(fn, fn);
  fileLocks[filePath] = next.catch(() => undefined);
  return next;
}

// Cache mémoire des gros fichiers relus en permanence (playlists,
// catégories, TV). Signature mtime+taille vérifiée à chaque lecture :
// un changement externe du fichier invalide le cache, une mutation
// interne le met à jour. Les lectures renvoient un clone pour qu'un
// appelant ne puisse jamais polluer le cache.
const CACHED_JSON_FILES = new Set([SAVED_FILE, CATEGORIES_FILE, TV_FILE]);
const jsonCache = new Map<string, { signature: string; data: unknown }>();

async function fileSignature(filePath: string): Promise<string | null> {
  try {
    const stat = await fs.promises.stat(filePath);
    return `${stat.mtimeMs}:${stat.size}`;
  } catch {
    return null;
  }
}

async function writeJsonUnlocked(filePath: string, data: unknown): Promise<void> {
  const tmpFile = `${filePath}.${Date.now()}.${Math.random().toString(36).substring(2, 8)}.tmp`;
  await fs.promises.writeFile(tmpFile, JSON.stringify(data), { encoding: 'utf-8', mode: 0o600 });
  await fs.promises.rename(tmpFile, filePath);
  if (CACHED_JSON_FILES.has(filePath)) {
    const signature = await fileSignature(filePath);
    if (signature) jsonCache.set(filePath, { signature, data: structuredClone(data) });
    else jsonCache.delete(filePath);
  }
}

async function atomicWriteJson(filePath: string, data: unknown): Promise<void> {
  await withFileLock(filePath, () => writeJsonUnlocked(filePath, data));
}

// Mutation atomique d'un fichier JSON sous verrou.
// fn reçoit les données, les modifie, et renvoie un résultat (ou null pour ne rien écrire).
async function mutateJson<T, R>(filePath: string, fallback: T, fn: (data: T) => R | null): Promise<R | null> {
  return withFileLock(filePath, async () => {
    const data = await readJsonFile<T>(filePath, fallback);
    const result = fn(data);
    if (result !== null) await writeJsonUnlocked(filePath, data);
    return result;
  });
}

async function readJsonFile<T>(filePath: string, fallback: T): Promise<T> {
  try {
    if (CACHED_JSON_FILES.has(filePath)) {
      const signature = await fileSignature(filePath);
      if (!signature) {
        jsonCache.delete(filePath);
        return fallback;
      }
      const cached = jsonCache.get(filePath);
      if (cached && cached.signature === signature) {
        return structuredClone(cached.data) as T;
      }
      const content = await fs.promises.readFile(filePath, 'utf-8');
      if (!content.trim()) return fallback;
      const parsed = JSON.parse(content) as T;
      jsonCache.set(filePath, { signature, data: structuredClone(parsed) });
      return parsed;
    }
    if (!fs.existsSync(filePath)) {
      return fallback;
    }
    const content = await fs.promises.readFile(filePath, 'utf-8');
    if (!content.trim()) return fallback;
    return JSON.parse(content) as T;
  } catch (err) {
    console.error(`Error reading ${filePath}:`, err);
    return fallback;
  }
}

// Initial default configuration
const DEFAULT_CONFIG: { config: AppConfig; prompts: Record<string, string> } = {
  config: {
    timer: 15,
    rounds: 10,
    interludeEnabled: true,
    interludeFreq: 3,
    finalEnabled: true,
    commentMode: 'ai',
  },
  prompts: {
    interlude: `[SEED:{seed}] Manches jouées: {round}/{totalRounds}. Classement actuel:\n{podium}\n\nDonne un commentaire court, drôle et percutant de 2 phrases maximum pour animer la partie.`,
    final: `La partie est terminée ! Voici les scores définitifs :\n{ranking}\n\nDonne un commentaire final festif et un mot amusant pour le vainqueur.`,
  },
};


// Migration idempotente du 21 décembre 2026 : l'import de photo de
// profil est supprimé. On purge les anciens champs photo des données
// JSON et le dossier d'anciens téléversements, sans toucher aux
// comptes, étoiles, inventaires ni avatars officiels équipés.
const LEGACY_PROFILE_PHOTO_KEYS = new Set(['customPhoto', 'photoURL', 'photoUrl']);

function purgeLegacyProfilePhotoFields(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.reduce((changed, item) => purgeLegacyProfilePhotoFields(item) || changed, false);
  }
  if (!value || typeof value !== 'object') return false;
  let changed = false;
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (LEGACY_PROFILE_PHOTO_KEYS.has(key)) {
      delete (value as Record<string, unknown>)[key];
      changed = true;
    } else if (purgeLegacyProfilePhotoFields(item)) {
      changed = true;
    }
  }
  return changed;
}

async function purgeLegacyProfilePhotos(filePaths: string[]): Promise<void> {
  for (const filePath of filePaths) {
    if (!fs.existsSync(filePath)) continue;
    await withFileLock(filePath, async () => {
      const data = await readJsonFile<unknown>(filePath, null);
      if (data !== null && purgeLegacyProfilePhotoFields(data)) {
        await writeJsonUnlocked(filePath, data);
      }
    });
  }
  // Anciens fichiers téléversés : suppression bornée au seul dossier
  // historique data/uploads, jamais récursive hors de DATA_DIR.
  const resolvedData = path.resolve(DATA_DIR);
  const resolvedUploads = path.resolve(LEGACY_PROFILE_UPLOADS_DIR);
  if (
    resolvedUploads.startsWith(resolvedData + path.sep) &&
    fs.existsSync(resolvedUploads)
  ) {
    await fs.promises.rm(resolvedUploads, { recursive: true, force: true });
  }
}

export async function initDatabase(): Promise<void> {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (!fs.existsSync(USERS_FILE)) {
    await atomicWriteJson(USERS_FILE, {});
  }
  if (!fs.existsSync(ROOMS_FILE)) {
    await atomicWriteJson(ROOMS_FILE, {});
  }
  if (!fs.existsSync(SAVED_FILE)) {
    await atomicWriteJson(SAVED_FILE, {});
  }
  if (!fs.existsSync(CONFIG_FILE)) {
    await atomicWriteJson(CONFIG_FILE, DEFAULT_CONFIG);
  }
  if (!fs.existsSync(CATEGORIES_FILE)) {
    await atomicWriteJson(CATEGORIES_FILE, {
      categories: defaultCategories(),
      lastDrawn: {},
      seededDefaults: [...DEFAULT_CATEGORY_SLUGS],
    });
  }
  if (!fs.existsSync(TV_FILE)) {
    await atomicWriteJson(TV_FILE, { pairings: {}, sessions: {}, hostPresence: {} });
  }
  if (!fs.existsSync(BOULIER_FILE)) {
    await atomicWriteJson(BOULIER_FILE, { sessions: {} });
  }
  if (!fs.existsSync(STATS_FILE)) {
    await atomicWriteJson(STATS_FILE, { totalGames: 0, totalAnswers: 0, updatedAt: Date.now() });
  }
  if (!fs.existsSync(ADMIN_STATE_FILE)) {
    await atomicWriteJson(ADMIN_STATE_FILE, defaultAdminState());
  } else {
    // Semis des événements par défaut (Saint-Valentin, Pâques) persisté
    // dès le démarrage, sans attendre une première mutation admin.
    await mutateAdminState(() => true);
    // Purge définitive de la corbeille expirée au démarrage
    // (en plus de la purge à l'ouverture du tableau de bord/corbeille).
    await purgeExpiredTrash();
  }
  await purgeLegacyProfilePhotos([USERS_FILE, ROOMS_FILE, SAVED_FILE, ADMIN_STATE_FILE]);
  console.log(`[DB] Local JSON database initialized at ${DATA_DIR}`);
}

// Users
export async function getAllUsers(): Promise<Record<string, UserProfile>> {
  return readJsonFile<Record<string, UserProfile>>(USERS_FILE, {});
}

export async function getUser(uid: string): Promise<UserProfile | null> {
  const users = await getAllUsers();
  return users[uid] || null;
}

export async function saveUser(profile: UserProfile): Promise<UserProfile> {
  // Remplacement complet, pas de fusion : les appelants passent toujours
  // l'enregistrement entier, et une fusion ressusciterait les champs
  // arbitraires purgés par la liste blanche du profil.
  const updated = await mutateJson<Record<string, UserProfile>, UserProfile>(USERS_FILE, {}, (users) => {
    users[profile.uid] = profile;
    return profile;
  });
  return updated as UserProfile;
}

// Mise à jour atomique d'un utilisateur sous verrou (achats boutique,
// consommation de joker, récompenses) : fn reçoit l'enregistrement stocké
// et renvoie { next, result } — next remplace l'enregistrement, son
// absence laisse le fichier inchangé (refus sans effet). Travailler sur
// une copie nettoyée, ne pas muter l'objet reçu avant de décider.
export async function mutateUser<R>(
  uid: string,
  fn: (user: UserProfile) => { next?: UserProfile; result: R } | null
): Promise<R | null> {
  return mutateJson<Record<string, UserProfile>, R>(USERS_FILE, {}, (users) => {
    const current = users[uid];
    if (!current) return null;
    const outcome = fn(current);
    if (!outcome) return null;
    if (outcome.next) users[uid] = outcome.next;
    return outcome.result;
  });
}

export async function mutateAllUsers(
  fn: (users: Record<string, UserProfile>) => void
): Promise<void> {
  await mutateJson<Record<string, UserProfile>, boolean>(USERS_FILE, {}, (users) => {
    fn(users);
    return true;
  });
}

export async function deleteUser(uid: string): Promise<boolean> {
  const done = await mutateJson<Record<string, UserProfile>, boolean>(USERS_FILE, {}, (users) => {
    if (!users[uid]) return null;
    delete users[uid];
    return true;
  });
  return !!done;
}

// Rooms
export async function getAllRooms(): Promise<Record<string, Room>> {
  return readJsonFile<Record<string, Room>>(ROOMS_FILE, {});
}

export async function getRoom(code: string): Promise<Room | null> {
  const rooms = await getAllRooms();
  return rooms[code.toUpperCase()] || null;
}

// Anciens champs du module salles ouvertes retiré : tolérés en lecture
// dans d'anciennes données, retirés à chaque sauvegarde de salle.
function stripLegacyRoomFields(room: Room): void {
  delete (room as any).presenceSessionId;
  delete (room as any).presenceVisible;
  delete (room as any).hostDisplayName;
  delete (room as any).hostAvatar;
}

export async function saveRoom(code: string, room: Room): Promise<Room> {
  stripLegacyRoomFields(room);
  const normalized = code.toUpperCase();
  await mutateJson<Record<string, Room>, boolean>(ROOMS_FILE, {}, (rooms) => {
    rooms[normalized] = room;
    return true;
  });
  return room;
}

// Mise à jour atomique d'une salle sous verrou : fn modifie la salle en place
// et renvoie un résultat, ou null pour annuler (aucune écriture).
export async function updateRoom<R>(code: string, fn: (room: Room) => R | null): Promise<R | null> {
  const normalized = code.toUpperCase();
  return mutateJson<Record<string, Room>, R>(ROOMS_FILE, {}, (rooms) => {
    const room = rooms[normalized];
    if (!room) return null;
    const result = fn(room);
    if (result !== null) stripLegacyRoomFields(room);
    return result;
  });
}

export async function deleteRoom(code: string): Promise<boolean> {
  const normalized = code.toUpperCase();
  const done = await mutateJson<Record<string, Room>, boolean>(ROOMS_FILE, {}, (rooms) => {
    if (!rooms[normalized]) return null;
    delete rooms[normalized];
    return true;
  });
  return !!done;
}

// Saved Games
export async function getAllSavedGames(): Promise<Record<string, SavedGame>> {
  return readJsonFile<Record<string, SavedGame>>(SAVED_FILE, {});
}

/**
 * Vue lecture seule du cache playlists pour les chemins chauds
 * (création de salle, compteurs de catégories). L'appelant ne doit
 * jamais muter l'objet ni ses playlists ; cloner les questions
 * retenues avant de les mettre dans une salle.
 */
export async function peekAllSavedGames(): Promise<Record<string, SavedGame>> {
  // Cache chaud : signature vérifiée, aucun clone (cloner 7,7 Mio de
  // playlists coûtait ~100 ms à chaque création de salle).
  const signature = await fileSignature(SAVED_FILE);
  const cached = jsonCache.get(SAVED_FILE);
  if (signature && cached && cached.signature === signature) {
    return cached.data as Record<string, SavedGame>;
  }
  await readJsonFile<Record<string, SavedGame>>(SAVED_FILE, {});
  return (jsonCache.get(SAVED_FILE)?.data || {}) as Record<string, SavedGame>;
}

export async function saveSavedGame(id: string, game: SavedGame): Promise<SavedGame> {
  await mutateJson<Record<string, SavedGame>, boolean>(SAVED_FILE, {}, (saved) => {
    saved[id] = game;
    return true;
  });
  return game;
}

// Mise à jour atomique d'une playlist sous verrou : fn modifie la
// playlist en place et renvoie un résultat, ou null pour annuler.
export async function mutateSavedGame<R>(
  id: string,
  fn: (game: SavedGame) => R | null
): Promise<R | null> {
  return mutateJson<Record<string, SavedGame>, R>(SAVED_FILE, {}, (saved) => {
    const game = saved[id];
    if (!game) return null;
    return fn(game);
  });
}

export async function deleteSavedGame(id: string): Promise<boolean> {
  const done = await mutateJson<Record<string, SavedGame>, boolean>(SAVED_FILE, {}, (saved) => {
    if (!saved[id]) return null;
    delete saved[id];
    return true;
  });
  return !!done;
}

// Config & Prompts
export async function getAppConfig(): Promise<{ config: AppConfig; prompts: Record<string, any> }> {
  return readJsonFile(CONFIG_FILE, DEFAULT_CONFIG);
}

export async function saveAppConfig(newConfig: { config?: Partial<AppConfig>; prompts?: Record<string, any> }): Promise<{ config: AppConfig; prompts: Record<string, any> }> {
  const current = await getAppConfig();
  const incomingConfig = newConfig.config || {};
  const incomingPrompts = newConfig.prompts || {};

  const updatedPrompts: Record<string, any> = { ...current.prompts };
  for (const key of Object.keys(incomingPrompts)) {
    if (incomingPrompts[key] === null || incomingPrompts[key] === undefined) {
      delete updatedPrompts[key];
    } else if (typeof incomingPrompts[key] === 'object' && incomingPrompts[key] !== null) {
      updatedPrompts[key] = {
        ...(typeof updatedPrompts[key] === 'object' && updatedPrompts[key] !== null ? updatedPrompts[key] : {}),
        ...incomingPrompts[key],
      };
    } else {
      updatedPrompts[key] = incomingPrompts[key];
    }
  }

  const merged = {
    config: {
      ...current.config,
      ...incomingConfig,
    },
    prompts: updatedPrompts,
  };
  await atomicWriteJson(CONFIG_FILE, merged);
  return merged;
}

export { DATA_DIR };


// Catégories de playlists (admin) + dernier tirage par jeu/catégorie.
// seededDefaults : slugs par défaut déjà semés (voir ensureDefaultCategories) —
// les nouvelles collections (Noël) s'ajoutent une fois aux bases existantes,
// une suppression admin ultérieure est respectée.
export interface PlaylistCategoryState {
  categories: PlaylistCategory[];
  lastDrawn: Record<string, string>;
  seededDefaults: string[];
}

function normalizeCategoryState(raw: any): { state: PlaylistCategoryState; changed: boolean } {
  if (!raw || !Array.isArray(raw.categories) || !raw.categories.length) {
    return {
      state: {
        categories: defaultCategories(),
        lastDrawn: {},
        seededDefaults: [...DEFAULT_CATEGORY_SLUGS],
      },
      changed: true,
    };
  }
  const ensured = ensureDefaultCategories(raw.categories, raw.seededDefaults);
  return {
    state: {
      categories: ensured.categories,
      lastDrawn: raw.lastDrawn || {},
      seededDefaults: ensured.seededDefaults,
    },
    changed: ensured.changed,
  };
}

export async function getPlaylistCategoryState(): Promise<PlaylistCategoryState> {
  return withFileLock(CATEGORIES_FILE, async () => {
    const raw = await readJsonFile<any>(CATEGORIES_FILE, null);
    const { state, changed } = normalizeCategoryState(raw);
    if (changed) await writeJsonUnlocked(CATEGORIES_FILE, state);
    return state;
  });
}

export async function mutatePlaylistCategoryState<R>(fn: (state: PlaylistCategoryState) => R | null): Promise<R | null> {
  return withFileLock(CATEGORIES_FILE, async () => {
    const raw = await readJsonFile<any>(CATEGORIES_FILE, null);
    const { state, changed } = normalizeCategoryState(raw);
    const result = fn(state);
    // Écrire aussi quand seul le semis Noël a changé, même si fn refuse.
    if (result !== null || changed) await writeJsonUnlocked(CATEGORIES_FILE, state);
    return result;
  });
}

// Migration sans perte : catégories par défaut + rangement des playlists
// existantes. Idempotente, appelée avant les lectures bibliothèque.
let playlistMigrationSignature: string | null = null;

export async function ensurePlaylistCategoriesMigrated(): Promise<PlaylistCategoryState> {
  const state = await getPlaylistCategoryState();
  // Signature = fichier playlists + liste des catégories (id/jeu).
  // Surtout pas le mtime du fichier catégories : chaque tirage de
  // playlist y écrit lastDrawn, ce qui relançait la migration (et un
  // clone complet de la bibliothèque) à chaque création de salle.
  const signatureOf = async () =>
    `${await fileSignature(SAVED_FILE)}|${state.categories.map((c) => `${c.id}:${c.gameType}`).join(',')}`;
  const signature = await signatureOf();
  if (signature === playlistMigrationSignature) return state;
  const packs = Object.values(await peekAllSavedGames());
  const migrated = migratePackCategories(packs, state.categories);
  const changed = migrated.filter((p, i) => p.categoryId !== packs[i].categoryId);
  if (changed.length) {
    await mutateJson<Record<string, SavedGame>, boolean>(SAVED_FILE, {}, (all) => {
      for (const pack of changed) if (all[pack.id]) all[pack.id] = { ...all[pack.id], categoryId: pack.categoryId };
      return true;
    });
  }
  playlistMigrationSignature = await signatureOf();
  return state;
}

// Écran TV persistant : appairages, sessions lecture seule et présence
// de l'hôte. Les secrets n'y sont stockés que hashés (voir tvPairing.ts).
export async function mutateTvState<R>(fn: (state: any) => R | null): Promise<R | null> {
  return withFileLock(TV_FILE, async () => {
    const raw = await readJsonFile<any>(TV_FILE, null);
    const state = raw && typeof raw === 'object'
      ? {
          pairings: raw.pairings || {},
          sessions: raw.sessions || {},
          hostPresence: raw.hostPresence || {},
        }
      : { pairings: {}, sessions: {}, hostPresence: {} };
    const before = JSON.stringify(state);
    const result = fn(state);
    // Lecture d'état, présence inchangée, statut d'appairage en
    // attente : aucune réécriture du fichier TV.
    if (result !== null && JSON.stringify(state) !== before) {
      await writeJsonUnlocked(TV_FILE, state);
    }
    return result;
  });
}

// Mode « Boulier seul » : sessions légères sans joueurs, séparées des
// salles pour ne jamais alimenter XP, badges, classements ou historique.
// L'ordre futur du tirage y reste côté serveur, fichier en 0600.
export async function mutateBoulierState<R>(fn: (state: any) => R | null): Promise<R | null> {
  return withFileLock(BOULIER_FILE, async () => {
    const raw = await readJsonFile<any>(BOULIER_FILE, null);
    const state = raw && typeof raw === 'object' && raw.sessions && typeof raw.sessions === 'object'
      ? raw
      : { sessions: {} };
    const before = JSON.stringify(state);
    const result = fn(state);
    if (result !== null && JSON.stringify(state) !== before) {
      await writeJsonUnlocked(BOULIER_FILE, state);
    }
    return result;
  });
}

// ── Administration ──
// État admin séparé des données de jeu : visibilité de la collection
// boutique Noël et corbeille 30 jours (joueurs + playlists supprimés).
// Le fichier est écrit en 0600 comme les autres (writeJsonUnlocked) :
// un joueur en corbeille y conserve son hash de mot de passe pour une
// restauration complète, jamais renvoyé par l'API (résumés seulement).

export interface TrashedUser {
  uid: string;
  deletedAt: number;
  expiresAt: number;
  /** Enregistrement complet tel que stocké (hash inclus, serveur only). */
  user: Record<string, unknown>;
}

export interface TrashedPlaylist {
  id: string;
  deletedAt: number;
  expiresAt: number;
  /** Catégorie d'origine, pour restauration ou refus explicite. */
  categoryId?: string;
  categoryName?: string;
  playlist: SavedGame;
}

export interface AdminJournalEntry {
  id: string;
  at: number;
  adminUid: string;
  targetUid: string;
  targetName: string;
  type: 'gift-stars' | 'gift-joker' | 'gift-cosmetic' | 'gift-avatar' | 'password-reset' | 'rename' | 'email-verification-resend' | 'email-verified-manually' | 'direct-edit';
  detail: string;
  reason: string;
  batchId?: string;
}

export interface AdminState {
  shopCollections: { noel: boolean };
  /** Forçage d'activation Boutique admin ; absent = automatique événement. */
  shopCollectionOverrides: ShopCollectionOverrides;
  /** Moteur d'événements : Noël branché par défaut sur l'existant. */
  events: AppEvent[];
  seededEventIds?: string[];
  trash: { users: TrashedUser[]; playlists: TrashedPlaylist[] };
  history: AdminGameHistoryEntry[];
  journal: AdminJournalEntry[];
}

export function defaultAdminState(): AdminState {
  return { shopCollections: { noel: true }, shopCollectionOverrides: {}, events: [defaultNoelEvent(), defaultSaintValentinEvent(), defaultPaquesEvent(), defaultHalloweenEvent(), defaultEteEvent(), defaultAnniversaireEvent()], seededEventIds: ['noel','saint-valentin','paques','halloween','ete','anniversaire'], trash: { users: [], playlists: [] }, history: [], journal: [] };
}

function normalizeAdminState(raw: any): AdminState {
  const state = defaultAdminState();
  if (raw && typeof raw === 'object') {
    if (raw.shopCollections && typeof raw.shopCollections.noel === 'boolean') {
      state.shopCollections.noel = raw.shopCollections.noel;
    }
    if (raw.shopCollectionOverrides && typeof raw.shopCollectionOverrides === 'object') {
      for (const slug of SEASONAL_SHOP_COLLECTION_SLUGS) {
        // Seul true est un forçage d'activation. Un ancien false
        // est purgé : désactiver remet l'automatique, sans masquage forcé.
        if (raw.shopCollectionOverrides[slug] === true) {
          state.shopCollectionOverrides[slug] = true;
        }
      }
    }
    if (Array.isArray(raw.events)) {
      state.events = normalizeEvents(raw.events);
    } else {
      // Migration : l'ancien interrupteur boutique Noël devient
      // l'événement Noël par défaut (dates décembre → début janvier).
      state.events = [defaultNoelEvent(Date.now(), state.shopCollections.noel), defaultSaintValentinEvent(), defaultPaquesEvent(), defaultHalloweenEvent(), defaultEteEvent(), defaultAnniversaireEvent()];
    }
    const seeded = Array.isArray(raw.seededEventIds) ? raw.seededEventIds.filter((x:any)=>typeof x==='string') : ['noel'];
    state.seededEventIds = Array.from(new Set(seeded));
    if (!state.seededEventIds.includes('saint-valentin')) {
      if (!state.events.some((e) => e.id === 'saint-valentin')) state.events.push(defaultSaintValentinEvent());
      state.seededEventIds.push('saint-valentin');
    }
    if (!state.seededEventIds.includes('paques')) {
      if (!state.events.some((e) => e.id === 'paques')) state.events.push(defaultPaquesEvent());
      state.seededEventIds.push('paques');
    }
    if (!state.seededEventIds.includes('halloween')) {
      if (!state.events.some((e) => e.id === 'halloween')) state.events.push(defaultHalloweenEvent());
      state.seededEventIds.push('halloween');
    }
    if (!state.seededEventIds.includes('ete')) {
      if (!state.events.some((e) => e.id === 'ete')) state.events.push(defaultEteEvent());
      state.seededEventIds.push('ete');
    }
    if (!state.seededEventIds.includes('anniversaire')) {
      if (!state.events.some((e) => e.id === 'anniversaire')) state.events.push(defaultAnniversaireEvent());
      state.seededEventIds.push('anniversaire');
    }
    // Durées événements (décisions Xavier) : presque un mois et
    // quelques jours après l'événement, pour gagner des étoiles et
    // acheter dans la boutique saisonnière. Seuls les anciens
    // défauts exacts sont migrés, toute date personnalisée par
    // l'admin est respectée. Idempotent.
    // Saint-Valentin : 7–15 février → 18 janvier–15 février →
    // 18 janvier–17 février inclus.
    for (const event of state.events) {
      if (event.id !== 'saint-valentin' || event.startsAt === null || event.endsAt === null) continue;
      const startParis = new Date(event.startsAt + 3600_000);
      const endParis = new Date(event.endsAt + 3600_000);
      if (endParis.getUTCMonth() !== 1 || startParis.getUTCFullYear() !== endParis.getUTCFullYear()) continue;
      if (startParis.getUTCMonth() === 1 && startParis.getUTCDate() === 7 && endParis.getUTCDate() === 16) {
        event.startsAt = Date.UTC(startParis.getUTCFullYear(), 0, 18, -1, 0, 0);
        event.endsAt = Date.UTC(startParis.getUTCFullYear(), 1, 18, -1, 0, 0);
      } else if (startParis.getUTCMonth() === 0 && startParis.getUTCDate() === 18 && endParis.getUTCDate() === 16) {
        event.endsAt = Date.UTC(startParis.getUTCFullYear(), 1, 18, -1, 0, 0);
      }
    }
    // Pâques : 1er–29 mars → 1er–31 mars inclus (fin 1er avril
    // 00:00 Paris, heure d'été UTC+2).
    for (const event of state.events) {
      if (event.id !== 'paques' || event.startsAt === null || event.endsAt === null) continue;
      const year = new Date(event.startsAt + 3600_000).getUTCFullYear();
      if (event.startsAt === Date.UTC(year, 2, 1, -1, 0, 0)
        && event.endsAt === Date.UTC(year, 2, 29, 22, 0, 0)) {
        event.endsAt = Date.UTC(year, 2, 31, 22, 0, 0);
      }
    }
    if (Array.isArray(raw.trash?.users)) {
      state.trash.users = raw.trash.users.filter(
        (e: any) => e && typeof e.uid === 'string' && e.user && typeof e.user === 'object'
      );
    }
    if (Array.isArray(raw.trash?.playlists)) {
      state.trash.playlists = raw.trash.playlists.filter(
        (e: any) => e && typeof e.id === 'string' && e.playlist && typeof e.playlist === 'object'
      );
    }
    if (Array.isArray(raw.history)) {
      state.history = raw.history.filter(
        (e: any) => e && typeof e.id === 'string' && typeof e.code === 'string' && Array.isArray(e.players)
      ).slice(0, 200);
    }
    if (Array.isArray(raw.journal)) {
      state.journal = raw.journal.filter(
        (e: any) => e && typeof e.id === 'string' && typeof e.targetUid === 'string'
      ).slice(0, 200);
    }
  }
  return state;
}

export async function getAdminState(): Promise<AdminState> {
  const raw = await readJsonFile<any>(ADMIN_STATE_FILE, null);
  return normalizeAdminState(raw);
}

export async function mutateAdminState<R>(fn: (state: AdminState) => R | null): Promise<R | null> {
  return withFileLock(ADMIN_STATE_FILE, async () => {
    const raw = await readJsonFile<any>(ADMIN_STATE_FILE, null);
    const state = normalizeAdminState(raw);
    const result = fn(state);
    if (result !== null) await writeJsonUnlocked(ADMIN_STATE_FILE, state);
    return result;
  });
}

/**
 * Purge définitive des entrées de corbeille dont le délai de 30 jours
 * est écoulé. Renvoie le nombre d'entrées purgées. Appelée au
 * démarrage et à chaque lecture admin du tableau de bord/corbeille :
 * entre deux ouvertures admin, une entrée expirée peut donc rester
 * sur le disque jusqu'à la prochaine purge (jamais restaurable,
 * les restaurations vérifient aussi l'expiration).
 */
export async function purgeExpiredTrash(now = Date.now()): Promise<number> {
  const purged = await mutateAdminState((state) => {
    const before = state.trash.users.length + state.trash.playlists.length;
    state.trash.users = state.trash.users.filter((e) => e.expiresAt > now);
    state.trash.playlists = state.trash.playlists.filter((e) => e.expiresAt > now);
    const removed = before - state.trash.users.length - state.trash.playlists.length;
    return removed > 0 ? removed : null;
  });
  return purged || 0;
}

/**
 * Dernière sauvegarde détectable depuis l'application, sans jamais
 * renvoyer de chemin ni de nom de fichier. Cherche dans BACKUP_DIR
 * (si défini), data/backups, ../backups (installation locale) et
 * ./backups. Dans le conteneur de production, le dossier backups de
 * l'hôte n'est pas monté : le résultat est alors « non détectable »,
 * ce que le tableau de bord affiche tel quel.
 */
export async function lastBackupAt(): Promise<number | null> {
  const candidates = [
    process.env.BACKUP_DIR || '',
    path.join(DATA_DIR, 'backups'),
    path.join(path.dirname(DATA_DIR), 'backups'),
    path.resolve(process.cwd(), 'backups'),
  ].filter(Boolean);
  let latest: number | null = null;
  for (const dir of new Set(candidates)) {
    try {
      const entries = await fs.promises.readdir(dir);
      for (const entry of entries) {
        if (entry.startsWith('.')) continue;
        try {
          const stat = await fs.promises.stat(path.join(dir, entry));
          const at = stat.mtimeMs;
          if (Number.isFinite(at) && (latest === null || at > latest)) latest = at;
        } catch { /* entrée illisible : ignorée */ }
      }
    } catch { /* dossier absent : non détectable ici */ }
  }
  return latest;
}
