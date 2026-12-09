import fs from 'fs';
import path from 'path';
import { AppConfig, Room, SavedGame, UserProfile } from '../types';

const DATA_DIR = process.env.DATA_DIR || path.resolve(process.cwd(), 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

const USERS_FILE = path.join(DATA_DIR, 'users.json');
const ROOMS_FILE = path.join(DATA_DIR, 'rooms.json');
const SAVED_FILE = path.join(DATA_DIR, 'saved.json');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const STATS_FILE = path.join(DATA_DIR, 'stats.json');

// Mutex par fichier : lecture-modification-écriture sérialisées,
// pour que des réponses simultanées ne s'écrasent jamais.
const fileLocks: Record<string, Promise<unknown>> = {};

export function withFileLock<T>(filePath: string, fn: () => Promise<T>): Promise<T> {
  const current = fileLocks[filePath] || Promise.resolve();
  const next = current.then(fn, fn);
  fileLocks[filePath] = next.catch(() => undefined);
  return next;
}

async function writeJsonUnlocked(filePath: string, data: unknown): Promise<void> {
  const tmpFile = `${filePath}.${Date.now()}.${Math.random().toString(36).substring(2, 8)}.tmp`;
  await fs.promises.writeFile(tmpFile, JSON.stringify(data, null, 2), { encoding: 'utf-8', mode: 0o600 });
  await fs.promises.rename(tmpFile, filePath);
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
    timer: 20,
    rounds: 10,
    interludeEnabled: true,
    interludeFreq: 3,
    finalEnabled: true,
  },
  prompts: {
    interlude: `[SEED:{seed}] Manches jouées: {round}/{totalRounds}. Classement actuel:\n{podium}\n\nDonne un commentaire court, drôle et percutant de 2 phrases maximum pour animer la partie.`,
    final: `La partie est terminée ! Voici les scores définitifs :\n{ranking}\n\nDonne un commentaire final festif et un mot amusant pour le vainqueur.`,
  },
};

export async function initDatabase(): Promise<void> {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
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
  if (!fs.existsSync(STATS_FILE)) {
    await atomicWriteJson(STATS_FILE, { totalGames: 0, totalAnswers: 0, updatedAt: Date.now() });
  }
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
  const updated = await mutateJson<Record<string, UserProfile>, UserProfile>(USERS_FILE, {}, (users) => {
    const merged: UserProfile = { ...(users[profile.uid] || {}), ...profile };
    users[profile.uid] = merged;
    return merged;
  });
  return updated as UserProfile;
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

export async function saveRoom(code: string, room: Room): Promise<Room> {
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
    return fn(room);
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

export async function saveSavedGame(id: string, game: SavedGame): Promise<SavedGame> {
  await mutateJson<Record<string, SavedGame>, boolean>(SAVED_FILE, {}, (saved) => {
    saved[id] = game;
    return true;
  });
  return game;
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

// Stats
export async function incrementStats(games = 0, answers = 0): Promise<void> {
  await mutateJson(STATS_FILE, { totalGames: 0, totalAnswers: 0, updatedAt: Date.now() }, (stats) => {
    stats.totalGames += games;
    stats.totalAnswers += answers;
    stats.updatedAt = Date.now();
    return true;
  });
}

export { DATA_DIR, UPLOADS_DIR };
