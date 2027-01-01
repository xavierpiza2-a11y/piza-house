import { PlaylistCategory, PlaylistGameType, Room, SavedGame, UserProfile } from '../types';
import type { CosmeticKind, JokerId, JokerInventory, JokerState } from './shop';
import type { AdminPlaylistSummary } from './admin';
import type { AppEvent, EventStatus, ShopCollectionState } from './events';
export type { ShopCollectionState } from './events';
import { LEGAL_VERSION } from './legal';
import { CLIENT_ASSET_HEADER, CURRENT_CLIENT_ASSET, isClientOutdated } from './clientVersion';
import { applyRoomPatch, type RoomPatchEvent } from './realtimePatch';
import type { BoulierAction, BoulierPublicState } from './boulier';
import { normalizeLotoVoiceId, rememberLotoVoiceId, storedLotoVoiceId, type LotoVoiceId } from './lotoVoices';
export type { LotoVoiceId };
export type { BoulierPublicState } from './boulier';
export type { AppEvent, EventStatus } from './events';

export type { AdminPlaylistSummary } from './admin';

export const USERS_REF = 'users';
export const CONFIG_REF = 'app/config';

const API_BASE = '/api';

export interface AuthUser {
  uid: string;
  email?: string;
  displayName?: string;
}

// Global internal auth state management
let currentUser: AuthUser | null = null;
const authListeners = new Set<(user: AuthUser | null) => void>();

export function getAuthCurrentUser(): AuthUser | null {
  if (currentUser) return currentUser;
  const saved = lsGet<AuthUser & Record<string, unknown>>('piza_auth_user');
  if (saved) {
    // Ancien cache local : ne jamais ressusciter une photo de profil.
    delete saved.customPhoto;
    delete saved.photoURL;
    delete saved.photoUrl;
    currentUser = saved;
    lsSet('piza_auth_user', saved);
    return currentUser;
  }
  return null;
}

export function setAuthCurrentUser(user: AuthUser | null): void {
  currentUser = user;
  if (user) {
    lsSet('piza_auth_user', user);
  } else {
    lsDel('piza_auth_user');
    lsDel('piza_auth_token');
  }
  authListeners.forEach((fn) => {
    try {
      fn(user);
    } catch (e) {
      console.error('[AUTH] Listener error:', e);
    }
  });
}

export function onAuthStateChanged(cb: (user: AuthUser | null) => void): () => void {
  authListeners.add(cb);
  cb(getAuthCurrentUser());
  // Restauration async : si un jeton existe, on resynchronise le profil
  // depuis le serveur (les listeners seront notifiés par setAuthCurrentUser).
  void ensureAuthCurrentUser();
  return () => {
    authListeners.delete(cb);
  };
}

let ensureAuthPromise: Promise<AuthUser | null> | null = null;

// Vérification fiable de la session : le cache local (currentUser /
// localStorage) peut être absent ou périmé alors que le jeton est valide
// (autre origine prod/test, nettoyage partiel…). On ne conclut
// « non connecté » que sans jeton, ou sur un 401 confirmé par /auth/me.
// En cas d'erreur réseau/serveur, on garde le profil en cache.
export function ensureAuthCurrentUser(): Promise<AuthUser | null> {
  if (ensureAuthPromise) return ensureAuthPromise;
  ensureAuthPromise = (async () => {
    const token = lsGet<string>('piza_auth_token');
    if (!token) {
      if (getAuthCurrentUser()) setAuthCurrentUser(null);
      return null;
    }
    try {
      const res = await fetch(`${API_BASE}/auth/me`, { headers: authHeaders() });
      if (res.status === 401) {
        setAuthCurrentUser(null);
        return null;
      }
      if (!res.ok) return getAuthCurrentUser();
      const data = await res.json();
      const authUser: AuthUser = {
        uid: data.user.uid,
        email: data.user.email,
        displayName: data.user.name,
      };
      setAuthCurrentUser(authUser);
      return authUser;
    } catch {
      return getAuthCurrentUser();
    }
  })();
  void ensureAuthPromise.finally(() => {
    ensureAuthPromise = null;
  });
  return ensureAuthPromise;
}

export type AuthIntent = 'login' | 'register' | 'setup';

export class AuthApiError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = 'AuthApiError';
    this.code = code;
  }
}

// Étape 1 du parcours unique : le serveur dit seulement si l'adresse a
// déjà un compte (et s'il lui manque un mot de passe), rien d'autre.
export async function checkEmailAccount(
  email: string
): Promise<{ exists: boolean; needsPasswordSetup: boolean }> {
  const res = await apiFetch(`${API_BASE}/auth/check-email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new AuthApiError(err.error || 'Vérification impossible pour le moment. Réessaie.', err.code);
  }
  const data = await res.json();
  return { exists: !!data.exists, needsPasswordSetup: !!data.needsPasswordSetup };
}

export type LoginWithEmailResult =
  | { verificationRequired: false; user: UserProfile }
  | { verificationRequired: true; email: string; emailSent: boolean; message: string };

export async function loginWithEmail(
  email: string,
  password: string,
  name?: string,
  avatar?: string,
  intent?: AuthIntent,
  acceptedTerms?: boolean
): Promise<LoginWithEmailResult> {
  const res = await apiFetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, name, avatar, intent, acceptedTerms: !!acceptedTerms, termsVersion: LEGAL_VERSION }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new AuthApiError(err.error || 'Connexion échouée. Réessaie.', err.code);
  }
  const data = await res.json();
  if (data.verificationRequired) {
    return {
      verificationRequired: true,
      email: data.email || email,
      emailSent: !!data.emailSent,
      message: data.message || 'Vérifie ton adresse e-mail pour continuer.',
    };
  }
  const authUser: AuthUser = {
    uid: data.user.uid,
    email: data.user.email,
    displayName: data.user.name,
  };
  lsSet('piza_auth_token', data.token);
  setAuthCurrentUser(authUser);
  return { verificationRequired: false, user: data.user };
}

async function authJsonAction(path: string, body: Record<string, unknown>): Promise<any> {
  const res = await apiFetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new AuthApiError(data.error || 'Action impossible pour le moment. Réessaie.', data.code);
  return data;
}

export const resendVerificationEmail = (email: string) =>
  authJsonAction('/auth/resend-verification', { email });

export const verifyEmailToken = (token: string) =>
  authJsonAction('/auth/verify-email', { token });

export const forgotPassword = (email: string) =>
  authJsonAction('/auth/forgot-password', { email });

export const resetPasswordWithToken = (token: string, password: string) =>
  authJsonAction('/auth/reset-password', { token, password });

export async function sendContactMessage(input: { name: string; email: string; message: string; website?: string }): Promise<{ success: boolean; message: string }> {
  const res = await apiFetch(`${API_BASE}/contact`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new AuthApiError(data.error || 'Message impossible à envoyer pour le moment. Réessaie.', data.code);
  return { success: !!data.success, message: data.message || 'Message envoyé, Xavier te répondra dès que possible.' };
}

export async function logoutUser(): Promise<void> {
  setAuthCurrentUser(null);
}

// ── Appels API authentifiés ──
export function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = lsGet<string>('piza_auth_token');
  return token ? { ...extra, Authorization: `Bearer ${token}` } : { ...extra };
}

export async function apiFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = authHeaders({
    ...((init.headers as Record<string, string>) || {}),
    // Bundle réellement chargé : le serveur refuse de lancer une
    // partie musicale depuis un onglet/PWA périmé (silence Survie).
    ...(CURRENT_CLIENT_ASSET ? { [CLIENT_ASSET_HEADER]: CURRENT_CLIENT_ASSET } : {}),
  });
  // Un 401 sur un endpoint quelconque ne déconnecte plus silencieusement :
  // seule la vérification /auth/me (ensureAuthCurrentUser) tranche.
  const res = await fetch(url, { ...init, headers });
  if (res.status === 426) {
    // Version périmée confirmée par le serveur : recharger une fois
    // récupère le bundle corrigé (garde anti-boucle dans la fonction).
    reloadForClientUpdate();
  }
  return res;
}

const CLIENT_RELOAD_KEY = 'piza:client-reload-at';

/** Recharge une fois pour récupérer le bundle à jour, jamais en boucle. */
export function reloadForClientUpdate(): boolean {
  try {
    const last = Number(sessionStorage.getItem(CLIENT_RELOAD_KEY) || 0);
    if (Date.now() - last < 30_000) return false;
    sessionStorage.setItem(CLIENT_RELOAD_KEY, String(Date.now()));
  } catch { /* sessionStorage indisponible : recharger quand même */ }
  window.location.reload();
  return true;
}

/**
 * true si le bundle chargé est celui que le serveur sert maintenant.
 * En cas de doute réseau, true : ne jamais bloquer une partie pour un
 * contrôle de version injoignable (le garde serveur reste le filet).
 */
export async function ensureCurrentClient(): Promise<boolean> {
  if (!CURRENT_CLIENT_ASSET) return true;
  try {
    const res = await fetch(`${API_BASE}/client-version`, { cache: 'no-store' });
    if (!res.ok) return true;
    const data = await res.json().catch(() => ({}));
    return !isClientOutdated(CURRENT_CLIENT_ASSET, data?.asset);
  } catch {
    return true;
  }
}

export async function getLeaderboard(): Promise<UserProfile[]> {
  const res = await apiFetch(`${API_BASE}/leaderboard`);
  if (!res.ok) return [];
  return (await res.json()) as UserProfile[];
}

export interface LeaderboardEntry extends UserProfile {
  points: number;
  wins: number;
  podiums: number;
  games: number;
  roundsSurvived?: number;
  bestStreak?: number;
  // null = points de la meilleure série historique non enregistrés.
  bestStreakPoints?: number | null;
  level?: number;
  // null = meilleur score historique non enregistré.
  bestScore?: number | null;
}

/** Classement général ou spécifique à un jeu (Survie par difficulté). */
export interface GameLeaderboardResult {
  entries: LeaderboardEntry[];
  legacyUnallocated?: boolean;
}

export async function getGameLeaderboard(
  game: string,
  difficulty?: string,
): Promise<GameLeaderboardResult> {
  const qs = new URLSearchParams({ game });
  if (difficulty) qs.set('difficulty', difficulty);
  const res = await apiFetch(`${API_BASE}/leaderboard?${qs.toString()}`);
  if (!res.ok) return { entries: [] };
  const data = await res.json();
  return {
    entries: Array.isArray(data?.entries) ? data.entries : [],
    legacyUnallocated: data?.legacyUnallocated === true,
  };
}

// ── LOCAL STORAGE HELPERS ──
export const lsGet = <T = any>(k: string): T | null => {
  try {
    const val = localStorage.getItem(k);
    return val ? JSON.parse(val) : null;
  } catch {
    return null;
  }
};

export const lsSet = (k: string, v: any): void => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {}
};

export const lsDel = (k: string): void => {
  try {
    localStorage.removeItem(k);
  } catch {}
};

// ── ATOMIC JSON DATABASE REST API CLIENT ──

export async function dbGet<T = any>(path: string): Promise<T | null> {
  try {
    const clean = path.replace(/^\//, '');

    // /rooms or /rooms/:code
    if (clean === 'rooms') {
      const res = await apiFetch(`${API_BASE}/rooms`);
      return res.ok ? await res.json() : null;
    }
    if (clean.startsWith('rooms/')) {
      const parts = clean.split('/');
      const code = parts[1];
      const res = await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}`);
      if (!res.ok) return null;
      const room = await res.json();
      if (parts.length === 2) return room as T;
      // Nested property query like rooms/CODE/players
      let val = room;
      for (let i = 2; i < parts.length; i++) {
        val = val?.[parts[i]];
      }
      return (val !== undefined ? val : null) as T;
    }

    // /users or /users/:uid
    if (clean === 'users') {
      const res = await apiFetch(`${API_BASE}/users`);
      if (!res.ok) return null;
      const arr = await res.json();
      const map: Record<string, UserProfile> = {};
      if (Array.isArray(arr)) {
        arr.forEach((u) => {
          if (u.uid) map[u.uid] = u;
        });
      }
      return map as unknown as T;
    }
    if (clean.startsWith('users/')) {
      const parts = clean.split('/');
      const uid = parts[1];
      const res = await apiFetch(`${API_BASE}/users/${encodeURIComponent(uid)}`);
      return res.ok ? await res.json() : null;
    }

    // /app/saved/<gameType> : dossier de playlists d'un seul jeu.
    // Sans dossier, le serveur refuse (pas de bibliothèque globale).
    if (clean.startsWith('app/saved')) {
      const folder = clean.split('/')[2] || '';
      const res = await apiFetch(`${API_BASE}/saved?gameType=${encodeURIComponent(folder)}`);
      if (!res.ok) return null;
      const arr = await res.json();
      const map: Record<string, SavedGame> = {};
      if (Array.isArray(arr)) {
        arr.forEach((g) => {
          if (g.id) map[g.id] = g;
        });
      }
      return map as unknown as T;
    }

    // /app/config and nested paths (e.g. app/config/prompts or app/config/prompts/quiz)
    if (clean === 'app/config' || clean.startsWith('app/config/')) {
      const res = await apiFetch(`${API_BASE}/config`);
      if (!res.ok) return null;
      const full = await res.json();
      if (clean === 'app/config') {
        return (full.config || full) as T;
      }
      const parts = clean.split('/');
      let val: any = full;
      for (let i = 2; i < parts.length; i++) {
        val = val?.[parts[i]];
      }
      return (val !== undefined ? val : null) as T;
    }

    // General fallback
    const res = await apiFetch(`${API_BASE}/${clean}`);
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return null;
    return await res.json();
  } catch (err) {
    console.error(`[API] dbGet error on ${path}:`, err);
    return null;
  }
}

export async function dbSet(path: string, value: any): Promise<any> {
  try {
    const clean = path.replace(/^\//, '');

    // /rooms/:code
    if (clean.startsWith('rooms/')) {
      const parts = clean.split('/');
      const code = parts[1];

      // Exact room root update: rooms/CODE
      if (parts.length === 2) {
        const existing = await dbGet<Room>(`rooms/${code}`);
        if (!existing) {
          const res = await apiFetch(`${API_BASE}/rooms`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code, room: value }),
          });
          if (res.ok) {
            const data = await res.json().catch(() => ({}));
            if (data.hostToken) lsSet(`piza_host_token_${code.toUpperCase()}`, data.hostToken);
          }
        } else {
          const hostToken = lsGet<string>(`piza_host_token_${code.toUpperCase()}`);
          const res = await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              ...(hostToken ? { 'x-host-token': hostToken } : {}),
            },
            body: JSON.stringify(value),
          });
          // Le serveur peut enrichir la transition (ex. numéro Original
          // tiré) : renvoyer son état pour ne jamais réappliquer un
          // état client périmé par-dessus la diffusion SSE.
          return res.ok ? await res.json().catch(() => null) : null;
        }
        return null;
      }

      // Answers update: rooms/CODE/answers/:round/:playerId
      // Seul le choix part au serveur : temps et points sont calculés là-bas.
      if (parts[2] === 'answers' && parts.length >= 5) {
        const round = Number(parts[3]);
        const playerId = parts[4];
        await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}/answer`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ playerId, round, choice: value?.choice }),
        });
        return;
      }

      // Scores : calculés côté serveur, jamais écrits par le client
      if (parts[2] === 'scores') return;

      // Join joueur : rooms/CODE/players/:playerId
      if (parts[2] === 'players' && parts.length >= 4) {
        await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}/join`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(value),
        });
        return;
      }

      // Propriété racine acceptée par le PUT partiel du serveur :
      // envoi direct, sans relire ni renvoyer toute la salle. C'est
      // le chemin d'« Arrêter la partie » / « Terminer » (phase) :
      // avant, le GET + PUT complet renvoyait aussi le réglage
      // cartons verrouillé du Loto et le serveur rejetait l'arrêt.
      if (parts.length === 3 && ['phase', 'title', 'currentQ', 'interludeRound', 'interludeComment', 'finalComments'].includes(parts[2])) {
        const hostToken = lsGet<string>(`piza_host_token_${code.toUpperCase()}`);
        const res = await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            ...(hostToken ? { 'x-host-token': hostToken } : {}),
          },
          body: JSON.stringify({ [parts[2]]: value }),
        });
        return res.ok ? await res.json().catch(() => null) : null;
      }

      // Nested property update on room
      const current = await dbGet<Room>(`rooms/${code}`);
      if (current) {
        let target: any = current;
        for (let i = 2; i < parts.length - 1; i++) {
          if (!target[parts[i]]) target[parts[i]] = {};
          target = target[parts[i]];
        }
        target[parts[parts.length - 1]] = value;
        const hostToken = lsGet<string>(`piza_host_token_${code.toUpperCase()}`);
        await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            ...(hostToken ? { 'x-host-token': hostToken } : {}),
          },
          body: JSON.stringify(current),
        });
      }
      return;
    }

    // /users/:uid
    if (clean.startsWith('users/')) {
      const parts = clean.split('/');
      const uid = parts[1];
      if (parts.length === 2) {
        await apiFetch(`${API_BASE}/users/${encodeURIComponent(uid)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(value),
        });
      } else {
        const user = await dbGet<UserProfile>(`users/${uid}`);
        if (user) {
          let target: any = user;
          for (let i = 2; i < parts.length - 1; i++) {
            if (!target[parts[i]]) target[parts[i]] = {};
            target = target[parts[i]];
          }
          target[parts[parts.length - 1]] = value;
          await apiFetch(`${API_BASE}/users/${encodeURIComponent(uid)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(user),
          });
        }
      }
      return;
    }

    // /app/saved/:id
    if (clean.startsWith('app/saved/')) {
      await apiFetch(`${API_BASE}/saved`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(value),
      });
      return;
    }

    // /app/config or /app/config/prompts/...
    if (clean === 'app/config' || clean.startsWith('app/config/')) {
      const parts = clean.split('/');
      let payload: any = {};
      if (parts.length === 2) {
        payload = { config: value };
      } else if (parts[2] === 'prompts') {
        if (parts.length === 3) {
          payload = { prompts: value };
        } else {
          const game = parts[3];
          payload = { prompts: { [game]: value } };
        }
      } else {
        payload = { config: { [parts[2]]: value } };
      }
      await apiFetch(`${API_BASE}/config`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      return;
    }
  } catch (err) {
    console.error(`[API] dbSet error on ${path}:`, err);
  }
}

export async function dbRemove(path: string): Promise<void> {
  try {
    const clean = path.replace(/^\//, '');
    if (clean.startsWith('rooms/')) {
      const code = clean.split('/')[1];
      const hostToken = lsGet<string>(`piza_host_token_${code.toUpperCase()}`);
      await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}`, {
        method: 'DELETE',
        headers: hostToken ? { 'x-host-token': hostToken } : {},
      });
      lsDel(`piza_host_token_${code.toUpperCase()}`);
      return;
    }
    if (clean.startsWith('users/')) {
      const uid = clean.split('/')[1];
      await apiFetch(`${API_BASE}/users/${encodeURIComponent(uid)}`, { method: 'DELETE' });
      return;
    }
    if (clean.startsWith('app/saved/')) {
      const id = clean.split('/')[2];
      await apiFetch(`${API_BASE}/saved/${encodeURIComponent(id)}`, { method: 'DELETE' });
      return;
    }
    if (clean.startsWith('app/config/prompts/')) {
      const game = clean.split('/')[3];
      await apiFetch(`${API_BASE}/config`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompts: { [game]: null } }),
      });
      return;
    }
  } catch (err) {
    console.error(`[API] dbRemove error on ${path}:`, err);
  }
}

// ── REALTIME SERVER-SENT EVENTS (SSE) SUBSCRIBER ──
export interface RealtimeSubscription {
  path: string;
  close: () => void;
}

export interface RoomDeletedNotice {
  code: string;
  reason?: 'admin' | 'host';
  message?: string;
}

export interface SoundboardTrigger {
  id: string;
  sound: string;
  volume: number;
  ts: number;
  protocol: 3;
  target: 'all';
  delayMs: number;
}

export function dbOn<T = any>(
  path: string,
  cb: (data: T | null) => void,
  onDeleted?: (notice: RoomDeletedNotice) => void,
  onSfx?: (trigger: SoundboardTrigger) => void,
): RealtimeSubscription {
  const clean = path.replace(/^\//, '');

  if (clean.startsWith('rooms/')) {
    const code = clean.split('/')[1];
    let eventSource: EventSource | null = null;
    let isClosed = false;
    let current: any = null;
    let currentVersion: number | null = null;
    let resyncing = false;
    let errorTimer: number | null = null;

    const acceptSnapshot = (room: any) => {
      if (isClosed || !room) return;
      const version = typeof room.realtimeVersion === 'number' ? room.realtimeVersion : null;
      if (version !== null && currentVersion !== null && version < currentVersion) return;
      current = room;
      currentVersion = version;
      cb(room as T);
    };

    const resync = async () => {
      if (isClosed || resyncing) return;
      resyncing = true;
      try {
        const room = await dbGet<any>(path);
        if (isClosed) return;
        if (!room) {
          current = null;
          currentVersion = null;
          cb(null);
          return;
        }
        acceptSnapshot(room);
      } finally {
        resyncing = false;
      }
    };

    try {
      // Pas de GET initial en doublon : le flux envoie d'abord un
      // instantané complet versionné, puis des correctifs courts.
      eventSource = new EventSource(`${API_BASE}/rooms/${encodeURIComponent(code)}/stream`);

      eventSource.addEventListener('room:update', (event: MessageEvent) => {
        if (isClosed) return;
        try {
          acceptSnapshot(JSON.parse(event.data));
        } catch (e) {
          console.warn('[SSE] Failed to parse room:update:', e);
          void resync();
        }
      });

      eventSource.addEventListener('room:patch', (event: MessageEvent) => {
        if (isClosed) return;
        try {
          const patch = JSON.parse(event.data) as RoomPatchEvent;
          if (!current || currentVersion === null || patch.baseVersion !== currentVersion) {
            void resync();
            return;
          }
          const next = applyRoomPatch(current, patch.ops || []);
          next.realtimeVersion = patch.version;
          current = next;
          currentVersion = patch.version;
          cb(next as T);
        } catch (e) {
          console.warn('[SSE] Failed to parse room:patch:', e);
          void resync();
        }
      });

      // Événement soundboard dédié : diffusé à tous les appareils de
      // la salle (hôte, joueurs, TV), chacun joue une seule fois.
      if (onSfx) {
        eventSource.addEventListener('sfx:trigger', (event: MessageEvent) => {
          if (isClosed) return;
          try { onSfx(JSON.parse(event.data) as SoundboardTrigger); } catch { /* événement illisible */ }
        });
      }

      eventSource.addEventListener('room:deleted', (event: MessageEvent) => {
        if (isClosed) return;
        let notice: RoomDeletedNotice = { code };
        try { notice = { ...notice, ...JSON.parse(event.data) }; } catch { /* ancien format */ }
        current = null;
        currentVersion = null;
        cb(null);
        onDeleted?.(notice);
      });

      eventSource.onerror = (err) => {
        console.warn(`[SSE] Connection error for room ${code}:`, err);
        // EventSource se reconnecte tout seul et le serveur renvoie un
        // instantané. Si rien ne revient, resynchroniser par GET (qui
        // détecte aussi une salle supprimée entre-temps).
        if (errorTimer !== null) window.clearTimeout(errorTimer);
        errorTimer = window.setTimeout(() => { void resync(); }, current ? 5000 : 1200);
      };
      eventSource.onopen = () => {
        if (errorTimer !== null) window.clearTimeout(errorTimer);
        errorTimer = null;
      };
    } catch (err) {
      console.warn(`[SSE] Error connecting to room stream:`, err);
      void resync();
    }

    return {
      path,
      close: () => {
        isClosed = true;
        if (errorTimer !== null) window.clearTimeout(errorTimer);
        if (eventSource) {
          eventSource.close();
          eventSource = null;
        }
      },
    };
  }

  // Fallback for non-room paths: initial poll
  dbGet<T>(path).then((data) => cb(data));
  return {
    path,
    close: () => {},
  };
}

export function dbOff(sub: RealtimeSubscription | null): void {
  if (sub && typeof sub.close === 'function') {
    sub.close();
  }
}


// ── Revanche + présence de l'hôte ──
export async function rematchRoom(code: string): Promise<boolean> {
  const hostToken = lsGet<string>(`piza_host_token_${code.toUpperCase()}`);
  const res = await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}/rematch`, {
    method: 'POST',
    headers: hostToken ? { 'x-host-token': hostToken } : {},
  });
  return res.ok;
}

// Verrou + publication du commentaire d'interlude (un seul onglet hôte génère)
export async function interludeCommentAction(
  code: string,
  action: 'claim' | 'publish',
  round: number,
  claimId: string,
  comment?: string,
  emoji?: string
): Promise<boolean> {
  try {
    const hostToken = lsGet<string>(`piza_host_token_${code.toUpperCase()}`);
    const res = await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}/interlude-comment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(hostToken ? { 'x-host-token': hostToken } : {}),
      },
      body: JSON.stringify({ action, round, claimId, comment, emoji }),
    });
    if (!res.ok) return false;
    const data = await res.json().catch(() => ({}));
    return !!data.granted;
  } catch {
    return false;
  }
}

// Commentaire de partie : le serveur décide IA (hôte admin + réglage
// activé) ou banque préenregistrée, publie et renvoie le résultat.
export async function roomComment(
  code: string,
  kind: 'interlude' | 'final',
  round?: number
): Promise<any | null> {
  try {
    const hostToken = lsGet<string>(`piza_host_token_${code.toUpperCase()}`);
    const res = await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}/comment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(hostToken ? { 'x-host-token': hostToken } : {}),
      },
      body: JSON.stringify({ kind, round }),
    });
    if (!res.ok) return null;
    return await res.json().catch(() => null);
  } catch {
    return null;
  }
}

export interface SoundboardResult {
  success: true;
  sfx: SoundboardTrigger;
}

// Protocole v3 : le serveur diffuse à tous les appareils, hôte inclus.
// L'hôte ne joue pas localement au tap, il reçoit la même diffusion
// que les joueurs : un seul chemin de lecture par téléphone.
export async function triggerSoundboard(
  code: string,
  input: { id: string; sound: string; volume: number },
): Promise<SoundboardResult | null> {
  const hostToken = lsGet<string>(`piza_host_token_${code.toUpperCase()}`);
  const res = await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}/sfx`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(hostToken ? { 'x-host-token': hostToken } : {}),
    },
    body: JSON.stringify({ protocol: 3, ...input }),
  });
  if (!res.ok) return null;
  return await res.json().catch(() => null);
}

export async function hostPing(code: string): Promise<void> {
  const hostToken = lsGet<string>(`piza_host_token_${code.toUpperCase()}`);
  if (!hostToken) return;
  await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}/host-ping`, {
    method: 'POST',
    headers: { 'x-host-token': hostToken },
  }).catch(() => undefined);
}

// ── Événements arcade (validés côté serveur) ──
export async function sendArcadeEvent(
  code: string,
  playerId: string,
  round: number,
  event: { kind: string; itemId?: string; sequence?: number[] }
): Promise<{ points: number; score: number } | null> {
  try {
    const res = await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}/arcade-event`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId, round, event }),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

// ── Dossiers de playlists (un par jeu musical) ──
export async function duplicatePack(id: string): Promise<boolean> {
  const res = await apiFetch(`${API_BASE}/saved/${encodeURIComponent(id)}/duplicate`, { method: 'POST' });
  return res.ok;
}

// ── Bingo musical (validé côté serveur) ──
export interface BingoTapResponse {
  success: boolean;
  stamped?: boolean;
  points?: number;
  reason?: string;
}

export async function sendBingoTap(
  code: string,
  playerId: string,
  round: number,
  cellId: string | null
): Promise<BingoTapResponse> {
  try {
    const res = await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}/bingo-tap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId, round, cellId }),
    });
    if (!res.ok) return { success: false };
    return await res.json();
  } catch {
    return { success: false };
  }
}

// Bingo Original : pause / reprise manuelle du défilement automatique
export async function setOriginalAutoPaused(code: string, paused: boolean): Promise<boolean> {
  try {
    const hostToken = lsGet<string>(`piza_host_token_${code.toUpperCase()}`);
    const res = await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...(hostToken ? { 'x-host-token': hostToken } : {}),
      },
      body: JSON.stringify({ originalAutoPaused: paused }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// Bingo Original : activer / couper la voix des numéros (hôte et TV)
export async function setOriginalVoiceEnabled(code: string, enabled: boolean): Promise<boolean> {
  try {
    const hostToken = lsGet<string>(`piza_host_token_${code.toUpperCase()}`);
    const res = await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...(hostToken ? { 'x-host-token': hostToken } : {}),
      },
      body: JSON.stringify({ originalVoiceEnabled: enabled }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// Bibliothèque de voix du loto : hôte uniquement, salon ou pleine
// partie. Le serveur diffuse le choix à la salle et à la TV ; effet au
// prochain numéro, sans interrompre le tirage ni l'annonce en cours.
export async function setOriginalVoiceStyle(code: string, voiceStyle: LotoVoiceId): Promise<boolean> {
  const normalized = normalizeLotoVoiceId(voiceStyle);
  try {
    const hostToken = lsGet<string>(`piza_host_token_${code.toUpperCase()}`);
    const res = await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...(hostToken ? { 'x-host-token': hostToken } : {}),
      },
      body: JSON.stringify({ originalVoiceStyle: normalized }),
    });
    if (res.ok) rememberLotoVoiceId(normalized);
    return res.ok;
  } catch {
    return false;
  }
}

// Bingo Original : cadence du défilement (5 à 20 s), hôte uniquement
export async function setOriginalDrawIntervalSec(code: string, seconds: number): Promise<boolean> {
  try {
    const hostToken = lsGet<string>(`piza_host_token_${code.toUpperCase()}`);
    const res = await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...(hostToken ? { 'x-host-token': hostToken } : {}),
      },
      body: JSON.stringify({ originalDrawIntervalSec: seconds }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// Récompenses de fin de partie : calculées et attribuées par le serveur,
// le client ne transmet aucun montant.
export async function awardRoomRewards(code: string): Promise<{
  awarded: boolean;
  earned: number;
  earnedStars: number;
  newBadges: string[];
  rewards?: string[];
  level?: number;
  levelName?: string;
  previousLevel?: number;
  profile: UserProfile;
} | null> {
  try {
    const res = await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}/award`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

// Boutique avatar : prix et solde vérifiés par le serveur.
export async function buyAvatar(
  uid: string,
  avatarId: string
): Promise<{ purchased: boolean; profile: UserProfile } | null> {
  try {
    const res = await apiFetch(`${API_BASE}/users/${encodeURIComponent(uid)}/buy-avatar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ avatarId }),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function awardBingoChallenge(code: string, playerId: string): Promise<boolean> {
  try {
    const hostToken = lsGet<string>(`piza_host_token_${code.toUpperCase()}`);
    const res = await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}/bingo-challenge`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(hostToken ? { 'x-host-token': hostToken } : {}),
      },
      body: JSON.stringify({ playerId }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// ── Audio hôte : extrait natif préchargé + compteur synchronisé ──
function hostTokenHeaders(code: string): Record<string, string> {
  const hostToken = lsGet<string>(`piza_host_token_${code.toUpperCase()}`);
  return hostToken ? { 'x-host-token': hostToken } : {};
}

// URL d'extrait 30 s d'un titre Deezer (via le serveur, sans titre/artiste)
export async function fetchTrackPreview(trackId: string): Promise<string | null> {
  try {
    const res = await apiFetch(`${API_BASE}/music/track/${encodeURIComponent(trackId)}`);
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data?.preview === 'string' && data.preview ? data.preview : null;
  } catch {
    return null;
  }
}

// Extrait de la manche suivante, préchargé pendant révélation/interlude
// (réservé à l'hôte côté serveur, URL seule sans titre)
export async function preloadNextPreview(
  code: string,
  tvToken?: string | null
): Promise<{ round: number | null; preview: string | null }> {
  try {
    const res = await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}/preload-next`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...hostTokenHeaders(code),
        ...(tvToken ? { Authorization: `Bearer ${tvToken}` } : {}),
      },
      body: JSON.stringify({}),
    });
    if (!res.ok) return { round: null, preview: null };
    const data = await res.json();
    return {
      round: Number.isInteger(data?.round) ? data.round : null,
      preview: typeof data?.preview === 'string' && data.preview ? data.preview : null,
    };
  } catch {
    return { round: null, preview: null };
  }
}

// Extrait disparu : le serveur échange la question avec la première
// suivante jouable plutôt que de lancer une manche silencieuse.
export async function ensurePlayablePreview(
  code: string,
  round: number
): Promise<{ swapped: boolean; round: number; preview: string | null }> {
  try {
    const res = await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}/ensure-playable`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...hostTokenHeaders(code) },
      body: JSON.stringify({ round }),
    });
    if (!res.ok) return { swapped: false, round, preview: null };
    const data = await res.json();
    return {
      swapped: !!data?.swapped,
      round: Number.isInteger(data?.round) ? data.round : round,
      preview: typeof data?.preview === 'string' && data.preview ? data.preview : null,
    };
  } catch {
    return { swapped: false, round, preview: null };
  }
}

// Signal « l'audio joue réellement » : le serveur démarre le compteur là
export async function reportAudioStarted(code: string, round: number): Promise<boolean> {
  try {
    const res = await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}/audio-started`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...hostTokenHeaders(code) },
      body: JSON.stringify({ round }),
    });
    return res.ok;
  } catch {
    return false;
  }
}


// ── Catégories de playlists ──
export type PlaylistCategoryWithCount = PlaylistCategory & { playlistCount: number };
export async function listPlaylistCategories(
  gameType: PlaylistGameType,
  options: { includeHidden?: boolean } = {}
): Promise<PlaylistCategoryWithCount[]> {
  const hidden = options.includeHidden ? '&includeHidden=1' : '';
  const res = await apiFetch(`${API_BASE}/playlist-categories?gameType=${encodeURIComponent(gameType)}${hidden}`);
  if (!res.ok) return [];
  const arr = await res.json();
  return Array.isArray(arr) ? arr : [];
}
export async function setPlaylistCategoryVisibility(
  id: string,
  visible: boolean
): Promise<{ ok: boolean; error?: string }> {
  const res = await apiFetch(`${API_BASE}/playlist-categories/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visible }),
  });
  if (res.ok) return { ok: true };
  const err = await res.json().catch(() => ({}));
  return { ok: false, error: err.error };
}
export async function createPlaylistCategory(gameType: PlaylistGameType, name: string, emoji = '🎵'): Promise<boolean> {
  const res = await apiFetch(`${API_BASE}/playlist-categories`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gameType, name, emoji }) });
  return res.ok;
}
export async function renamePlaylistCategory(id: string, name: string): Promise<boolean> {
  const res = await apiFetch(`${API_BASE}/playlist-categories/${encodeURIComponent(id)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Renommage de la catégorie refusé.');
  }
  return true;
}
export async function deletePlaylistCategory(
  id: string,
  confirmName: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await apiFetch(`${API_BASE}/playlist-categories/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirmName }),
  });
  if (res.ok) return { ok: true };
  const err = await res.json().catch(() => ({}));
  return { ok: false, error: err.error };
}
export async function savePackAdmin(pack: SavedGame): Promise<boolean> {
  const res = await apiFetch(`${API_BASE}/saved`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pack) });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Enregistrement refusé par le serveur.');
  }
  return true;
}
export async function updatePackAdmin(
  id: string,
  patch: { title?: string; categoryId?: string }
): Promise<{ warning?: string; title?: string }> {
  const res = await apiFetch(`${API_BASE}/saved/${encodeURIComponent(id)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Modification refusée par le serveur.');
  return { warning: data.warning, title: data.title };
}
export async function deletePackAdmin(
  id: string,
  confirmName: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await apiFetch(`${API_BASE}/saved/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirmName }),
  });
  if (res.ok) return { ok: true };
  const err = await res.json().catch(() => ({}));
  return { ok: false, error: err.error };
}
export async function rerollPlaylist(code: string): Promise<Room | null> {
  const hostToken = lsGet<string>(`piza_host_token_${code.toUpperCase()}`);
  const res = await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}/reroll-playlist`, {
    method: 'POST', headers: hostToken ? { 'x-host-token': hostToken } : {},
  });
  return res.ok ? await res.json() : null;
}

export async function changeRoomCategory(
  code: string,
  categoryId: string
): Promise<{ room: Room | null; error?: string }> {
  const hostToken = lsGet<string>(`piza_host_token_${code.toUpperCase()}`);
  const res = await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}/change-category`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(hostToken ? { 'x-host-token': hostToken } : {}),
    },
    body: JSON.stringify({ categoryId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { room: null, error: data.error || 'Changement de catégorie impossible pour le moment.' };
  return { room: data as Room };
}


// ── Boutique cosmétiques + jokers ──
// Prix et propriété vérifiés par le serveur (catalogue src/lib/shop.ts) ;
// le client n'envoie que l'identifiant de l'article.
async function shopProfileRequest(url: string, body: unknown): Promise<UserProfile> {
  const res = await apiFetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "L'achat a échoué.");
  return (data.profile || data) as UserProfile;
}

export async function buyCosmetic(uid: string, itemId: string): Promise<UserProfile> {
  return shopProfileRequest(`${API_BASE}/users/${encodeURIComponent(uid)}/buy-cosmetic`, { itemId });
}

export async function equipCosmetic(
  uid: string,
  kind: CosmeticKind,
  itemId: string | null
): Promise<UserProfile> {
  return shopProfileRequest(`${API_BASE}/users/${encodeURIComponent(uid)}/equip-cosmetic`, {
    kind,
    itemId,
  });
}

export async function buyJoker(uid: string, jokerId: JokerId): Promise<UserProfile> {
  return shopProfileRequest(`${API_BASE}/users/${encodeURIComponent(uid)}/buy-joker`, { jokerId });
}

export interface UseJokerResponse {
  ok: boolean;
  jokerId: JokerId;
  jokersUsed?: JokerId[];
  jokersRemaining?: number;
  hintEliminated?: number;
  timeBonusUntil?: number;
  points?: number;
  cellId?: string;
  echelleHint?: string;
  profile?: UserProfile;
  jokers?: JokerInventory;
  room?: Room;
  error?: string;
}

// Utiliser un joker (max 3 types différents par partie). hintEliminated n'est renvoyé
// qu'à ce joueur, jamais diffusé dans la salle.
export async function useJoker(
  code: string,
  playerId: string,
  jokerId: JokerId,
  cellId?: string
): Promise<UseJokerResponse> {
  try {
    const res = await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}/use-joker`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId, jokerId, ...(cellId ? { cellId } : {}) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, jokerId, error: data.error || 'Joker refusé.' };
    return { ok: true, jokerId, ...data };
  } catch {
    return { ok: false, jokerId, error: 'Joker refusé.' };
  }
}

export interface MyJokerState {
  ok: boolean;
  playerId: string;
  jokerUsed: JokerId | null;
  jokersUsed: JokerId[];
  jokersRemaining: number;
  jokerState: JokerState;
  hintEliminated?: number;
  timeBonusUntil?: number;
  doubleArmed: boolean;
  jokers: JokerInventory;
  profile?: UserProfile;
}

// État privé de reconnexion : indice de la manche courante, extension
// temps, double armé et inventaire — uniquement pour le joueur connecté.
export async function getMyJokerState(
  code: string,
  playerId: string
): Promise<MyJokerState | null> {
  try {
    const res = await apiFetch(
      `${API_BASE}/rooms/${encodeURIComponent(code)}/my-joker-state?playerId=${encodeURIComponent(playerId)}`
    );
    if (!res.ok) return null;
    return (await res.json()) as MyJokerState;
  } catch {
    return null;
  }
}

// Réglage hôte : activer / désactiver les jokers (salon d'attente only).
export async function setRoomJokersEnabled(code: string, enabled: boolean): Promise<boolean> {
  try {
    const hostToken = lsGet<string>(`piza_host_token_${code.toUpperCase()}`);
    const res = await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}/jokers-enabled`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(hostToken ? { 'x-host-token': hostToken } : {}),
      },
      body: JSON.stringify({ enabled }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// Hôte joueur / animateur seulement (Blind Test, salon d'attente).
export async function setRoomHostPlays(
  code: string,
  enabled: boolean,
  player: unknown
): Promise<Room | null> {
  try {
    const hostToken = lsGet<string>(`piza_host_token_${code.toUpperCase()}`);
    const res = await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}/host-plays`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(hostToken ? { 'x-host-token': hostToken } : {}),
      },
      body: JSON.stringify({ enabled, player }),
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => ({}));
    return (data.room || data) as Room;
  } catch {
    return null;
  }
}

// ── Écran TV persistant ──
// La TV est appairée une fois à la présence de l'hôte, puis suit
// automatiquement sa partie courante, quel que soit le jeu.
export function getHostPresenceId(): string {
  let id = lsGet<string>('piza_host_presence_id');
  if (!id || id.length < 24) {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    id = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    lsSet('piza_host_presence_id', id);
  }
  return id;
}

export async function updateHostPresence(roomCode: string | null): Promise<boolean> {
  try {
    const presenceId = getHostPresenceId();
    const hostToken = roomCode ? lsGet<string>(`piza_host_token_${roomCode.toUpperCase()}`) : null;
    const res = await fetch(`${API_BASE}/tv/host-presence`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(hostToken ? { 'x-host-token': hostToken } : {}),
      },
      body: JSON.stringify({ presenceId, roomCode }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export interface TvPairingStart {
  pairingId: string;
  pairingSecret: string;
  code: string;
  expiresAt: number;
}

export async function startTvPairing(): Promise<TvPairingStart | null> {
  try {
    const res = await fetch(`${API_BASE}/tv/pairings`, { method: 'POST' });
    if (!res.ok) return null;
    return (await res.json()) as TvPairingStart;
  } catch {
    return null;
  }
}

export async function tvPairingStatus(
  pairingId: string,
  pairingSecret: string
): Promise<{ status: string; token?: string; expiresAt?: number } | null> {
  try {
    const res = await fetch(`${API_BASE}/tv/pairings/${encodeURIComponent(pairingId)}/status`, {
      headers: { 'x-tv-pairing-secret': pairingSecret },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function claimTvPairing(input: { pairingId?: string; code?: string }): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/tv/pairings/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ presenceId: getHostPresenceId(), ...input }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function autoPairTvFromThisBrowser(): Promise<{ token: string; expiresAt: number } | null> {
  try {
    const presenceId = lsGet<string>('piza_host_presence_id');
    if (!presenceId) return null;
    const res = await fetch(`${API_BASE}/tv/auto-pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ presenceId }),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export type TvStateResult =
  | { status: 'ok'; activity?: 'room' | 'boulier' | null; roomCode: string | null; room: any | null; boulier?: BoulierPublicState | null; version: number | null; changed: boolean; expiresAt: number }
  | { status: 'invalid' }
  | { status: 'error' };

export async function getTvState(
  token: string,
  known?: { roomCode: string | null; version: number | null }
): Promise<TvStateResult> {
  try {
    const params = new URLSearchParams();
    if (known?.roomCode && typeof known.version === 'number') {
      params.set('roomCode', known.roomCode);
      params.set('version', String(known.version));
    }
    const query = params.toString();
    const res = await fetch(`${API_BASE}/tv/state${query ? `?${query}` : ''}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 401 || res.status === 403) return { status: 'invalid' };
    if (!res.ok) return { status: 'error' };
    const data = await res.json();
    return {
      status: 'ok',
      activity: data.activity ?? null,
      roomCode: data.roomCode ?? null,
      room: data.room ?? null,
      boulier: data.boulier ?? null,
      version: typeof data.version === 'number' ? data.version : null,
      changed: data.changed !== false,
      expiresAt: data.expiresAt,
    };
  } catch {
    return { status: 'error' };
  }
}

export interface TvHostStatus {
  pairedScreens: number;
  pendingPairings: number;
}

/** État d'appairage TV de cet appareil, sans créer de présence au passage. */
export async function getTvHostStatus(): Promise<TvHostStatus | null> {
  const presenceId = lsGet<string>('piza_host_presence_id');
  if (!presenceId || presenceId.length < 24) return { pairedScreens: 0, pendingPairings: 0 };
  try {
    const res = await fetch(`${API_BASE}/tv/host-status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ presenceId }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return {
      pairedScreens: Number(data.pairedScreens) || 0,
      pendingPairings: Number(data.pendingPairings) || 0,
    };
  } catch {
    return null;
  }
}

export async function revokeTvScreens(): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/tv/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ presenceId: getHostPresenceId() }),
    });
    return res.ok;
  } catch {
    return false;
  }
}


// ── Mode « Boulier seul » ──
// Session légère sans joueurs : le téléphone contrôle, la TV appairée
// affiche. Aucun compte requis, aucun XP, badge ou classement.
export interface BoulierSessionOpen {
  controllerToken: string;
  resumed: boolean;
  boulier: BoulierPublicState;
}

export async function openBoulierSession(): Promise<BoulierSessionOpen | null> {
  try {
    const res = await fetch(`${API_BASE}/boulier/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ presenceId: getHostPresenceId(), voiceStyle: storedLotoVoiceId() }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return {
      controllerToken: data.controllerToken,
      resumed: !!data.resumed,
      boulier: data.boulier as BoulierPublicState,
    };
  } catch {
    return null;
  }
}

export async function getBoulierSession(
  sessionId: string,
  controllerToken: string,
): Promise<BoulierPublicState | null> {
  try {
    const res = await fetch(`${API_BASE}/boulier/session/${encodeURIComponent(sessionId)}`, {
      headers: {
        'x-presence-id': getHostPresenceId(),
        'x-boulier-token': controllerToken,
      },
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.boulier as BoulierPublicState;
  } catch {
    return null;
  }
}

export async function boulierAction(
  sessionId: string,
  controllerToken: string,
  action: BoulierAction,
): Promise<BoulierPublicState | null> {
  try {
    const res = await fetch(`${API_BASE}/boulier/session/${encodeURIComponent(sessionId)}/action`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-boulier-token': controllerToken,
      },
      body: JSON.stringify({ presenceId: getHostPresenceId(), action }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.boulier as BoulierPublicState;
  } catch {
    return null;
  }
}

export async function closeBoulierSession(
  sessionId: string,
  controllerToken: string,
): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/boulier/session/${encodeURIComponent(sessionId)}/close`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-boulier-token': controllerToken,
      },
      body: JSON.stringify({ presenceId: getHostPresenceId() }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Signale l'écoute de cet écran TV pour la source vocale unique du Boulier. */
export async function reportTvListen(token: string, enabled: boolean): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/tv/listen`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ enabled }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// ── Administration ──
export interface AdminDashboard {
  generatedAt: number;
  accounts: { total: number; admins: number };
  rooms: { total: number; active: number; finished: number };
  library: {
    categories: number;
    visibleCategories: number;
    hiddenCategories: number;
    playlists: number;
    tracks: number;
    byGame: {
      gameType: PlaylistGameType;
      categories: number;
      visibleCategories: number;
      hiddenCategories: number;
      playlists: number;
      tracks: number;
    }[];
    noel: { categories: number; visibleCategories: number; playlists: number; tracks: number };
    saintValentin: { categories: number; visibleCategories: number; playlists: number; tracks: number };
    paques: { categories: number; visibleCategories: number; playlists: number; tracks: number };
    halloween: { categories: number; visibleCategories: number; playlists: number; tracks: number };
    ete: { categories: number; visibleCategories: number; playlists: number; tracks: number };
    anniversaire: { categories: number; visibleCategories: number; playlists: number; tracks: number };
  };
  ai: Record<'claude' | 'gemini', { configured: boolean; model: string }>;
  shopCollections: Record<string, ShopCollectionState>;
  events?: { total: number; active: string | null };
  trash: { users: number; playlists: number; expiringWithin7Days: number };
  backup: { detected: boolean; at: number | null };
  health: { status: string; checkedAt: number; uptimeSec: number; dataReadable: boolean };
}

export async function getAdminDashboard(): Promise<AdminDashboard | null> {
  const res = await apiFetch(`${API_BASE}/admin/dashboard`);
  return res.ok ? ((await res.json()) as AdminDashboard) : null;
}

export async function listAdminPlaylists(): Promise<AdminPlaylistSummary[]> {
  const res = await apiFetch(`${API_BASE}/admin/playlists`);
  if (!res.ok) return [];
  const arr = await res.json();
  return Array.isArray(arr) ? arr : [];
}

export async function deleteUserAdmin(
  uid: string,
  confirmName: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await apiFetch(`${API_BASE}/users/${encodeURIComponent(uid)}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirmName }),
  });
  if (res.ok) return { ok: true };
  const err = await res.json().catch(() => ({}));
  return { ok: false, error: err.error };
}

// Suppression de salle par l'admin : confirmation simple en un tap
// dans l'interface, aucune saisie de code/nom (demande Xavier).
export async function deleteRoomAdmin(
  code: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}`, {
    method: 'DELETE',
  });
  if (res.ok) return { ok: true };
  const err = await res.json().catch(() => ({}));
  return { ok: false, error: err.error };
}

export async function deleteRoomsAdmin(
  selection: { codes: string[] } | { finishedOnly: true }
): Promise<{ ok: boolean; deleted: string[]; error?: string }> {
  const res = await apiFetch(`${API_BASE}/admin/rooms/delete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(selection),
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok) return { ok: true, deleted: Array.isArray(data.deleted) ? data.deleted : [] };
  return { ok: false, deleted: [], error: data.error };
}

export async function getShopCollections(): Promise<{
  noelVisible: boolean;
  collections: Record<string, boolean>;
  details: Record<string, ShopCollectionState>;
}> {
  try {
    const res = await apiFetch(`${API_BASE}/shop/collections`, { cache: 'no-store' });
    if (!res.ok) return { noelVisible: false, collections: {}, details: {} };
    const data = await res.json();
    const details = Object.fromEntries(
      Object.entries(data?.collections || {}).map(([k, v]: [string, any]) => [k, {
        visible: v?.visible === true,
        forced: v?.forced === true ? true : null,
        eventVisible: v?.eventVisible === true,
        source: v?.source === 'admin' || v?.source === 'event' ? v.source : 'hidden',
      } as ShopCollectionState]),
    );
    const collections = Object.fromEntries(Object.entries(details).map(([k, v]) => [k, v.visible]));
    return { noelVisible: collections.noel === true, collections, details };
  } catch { return { noelVisible: false, collections: {}, details: {} }; }
}

export async function setShopCollectionVisible(
  slug: string,
  visible: boolean | null,
): Promise<{ ok: boolean; error?: string; collections?: Record<string, ShopCollectionState> }> {
  const res = await apiFetch(`${API_BASE}/admin/shop-collections/${encodeURIComponent(slug)}`, {
    method: 'PUT',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visible }),
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok) return { ok: true, collections: data.collections };
  return { ok: false, error: data.error };
}



export interface ActiveEventPayload {
  serverTime: number;
  timezone: string;
  assetVersion: string;
  event: AppEvent | null;
}

export async function getActiveEvent(): Promise<ActiveEventPayload | null> {
  try {
    const res = await fetch(`${API_BASE}/events/active`, { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()) as ActiveEventPayload;
  } catch {
    return null;
  }
}

export interface AdminEventsPayload {
  serverTime: number;
  timezone: string;
  activeId: string | null;
  events: (AppEvent & { status: EventStatus })[];
}

export async function getAdminEvents(): Promise<AdminEventsPayload | null> {
  const res = await apiFetch(`${API_BASE}/admin/events`);
  return res.ok ? ((await res.json()) as AdminEventsPayload) : null;
}

async function adminEventAction(
  url: string,
  method: string,
  body?: unknown
): Promise<{ ok: boolean; error?: string; data?: AdminEventsPayload }> {
  const res = await apiFetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return res.ok ? { ok: true, data } : { ok: false, error: data.error };
}

export const createAdminEvent = (event: Partial<AppEvent>) =>
  adminEventAction(`${API_BASE}/admin/events`, 'POST', event);
export const updateAdminEvent = (id: string, event: Partial<AppEvent>) =>
  adminEventAction(`${API_BASE}/admin/events/${encodeURIComponent(id)}`, 'PUT', event);
export const deleteAdminEvent = (id: string, confirmName: string) =>
  adminEventAction(`${API_BASE}/admin/events/${encodeURIComponent(id)}`, 'DELETE', { confirmName });

export interface AdminTrash {
  retentionDays: number;
  users: {
    uid: string; name: string; email: string; xp: number; stars: number;
    deletedAt: number; expiresAt: number;
  }[];
  playlists: {
    id: string; title: string; gameType: string; categoryId?: string;
    categoryName?: string; count: number; deletedAt: number; expiresAt: number;
  }[];
}

export async function getAdminTrash(): Promise<AdminTrash | null> {
  const res = await apiFetch(`${API_BASE}/admin/trash`);
  return res.ok ? ((await res.json()) as AdminTrash) : null;
}

async function trashAction(
  url: string,
  method: string,
  body?: unknown
): Promise<{ ok: boolean; error?: string; data?: any }> {
  const res = await apiFetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return res.ok ? { ok: true, data } : { ok: false, error: data.error, data };
}

export const restoreTrashUser = (uid: string) =>
  trashAction(`${API_BASE}/admin/trash/users/${encodeURIComponent(uid)}/restore`, 'POST', {});
export const purgeTrashUser = (uid: string, confirmName: string) =>
  trashAction(`${API_BASE}/admin/trash/users/${encodeURIComponent(uid)}`, 'DELETE', { confirmName });
export const restoreTrashPlaylist = (id: string) =>
  trashAction(`${API_BASE}/admin/trash/playlists/${encodeURIComponent(id)}/restore`, 'POST', {});
export const purgeTrashPlaylist = (id: string, confirmName: string) =>
  trashAction(`${API_BASE}/admin/trash/playlists/${encodeURIComponent(id)}`, 'DELETE', { confirmName });

// ── Administration : aperçu, qualité, comptes, historique, exports, TV ──

export interface AdminPlaylistDetail extends AdminPlaylistSummary {
  questions: {
    index: number;
    id: string | number;
    title: string;
    url: string;
    trackId: string | null;
    choices: string[];
    answer: number;
    answerText: string;
  }[];
}

export interface AdminDeezerTrack {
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

export interface AdminQualityReport {
  checkedAt: number;
  playlists: number;
  tracks: number;
  uniqueTracks: number;
  errors: number;
  warnings: number;
  byKind: Record<string, number>;
  truncated: boolean;
  issues: {
    id: string;
    kind: string;
    severity: 'error' | 'warning';
    message: string;
    playlistId: string;
    playlistTitle: string;
    gameType: string;
    categoryName?: string;
    trackIndex?: number;
    trackTitle?: string;
    answer?: string;
  }[];
}

export interface AdminJournalEntryClient {
  id: string;
  at: number;
  targetUid: string;
  targetName: string;
  type: string;
  detail: string;
  reason: string;
}

export interface AdminHistoryEntryClient {
  id: string;
  code: string;
  title: string;
  gameType: string;
  categoryName?: string;
  playlistTitle?: string;
  createdAt: number;
  finishedAt: number;
  rounds: number;
  finishReason?: 'natural' | 'host_stopped';
  completed?: boolean;
  progress?: number;
  total?: number;
  unit?: 'rounds' | 'numbers';
  winner?: string;
  players: { id: string; uid?: string; name: string; score: number; guest?: boolean }[];
}

export interface AdminTvScreens {
  screens: {
    id: string; shortId: string; createdAt: number; expiresAt: number;
    lastSeenAt?: number; pairedVia: string; state: 'active' | 'expired';
    roomCode: string | null; hostUpdatedAt?: number;
  }[];
  pairings: {
    id: string; shortId: string; createdAt: number; expiresAt: number;
    claimed: boolean; state: 'waiting' | 'claimed' | 'expired';
  }[];
}

async function adminJsonAction(
  url: string,
  method: string,
  body?: unknown
): Promise<{ ok: boolean; error?: string; data?: any }> {
  const res = await apiFetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return res.ok ? { ok: true, data } : { ok: false, error: data.error, data };
}

export async function getAdminPlaylistDetail(id: string): Promise<AdminPlaylistDetail | null> {
  const res = await apiFetch(`${API_BASE}/admin/playlists/${encodeURIComponent(id)}`);
  return res.ok ? ((await res.json()) as AdminPlaylistDetail) : null;
}

export async function searchAdminDeezer(q: string): Promise<{ ok: boolean; error?: string; results: AdminDeezerTrack[] }> {
  const res = await apiFetch(`${API_BASE}/admin/deezer/search?q=${encodeURIComponent(q)}`);
  const data = await res.json().catch(() => ({}));
  return res.ok
    ? { ok: true, results: Array.isArray(data.results) ? data.results : [] }
    : { ok: false, error: data.error, results: [] };
}

export const replaceAdminTrack = (
  playlistId: string,
  index: number,
  trackId: string,
  answer: string,
  confirmName: string
) => adminJsonAction(
  `${API_BASE}/admin/playlists/${encodeURIComponent(playlistId)}/replace-track`,
  'POST',
  { index, trackId, answer, confirmName }
);

export const correctAdminAnswer = (
  playlistId: string,
  index: number,
  answer: string,
  confirmName: string
) => adminJsonAction(
  `${API_BASE}/admin/playlists/${encodeURIComponent(playlistId)}/correct-answer`,
  'POST',
  { index, answer, confirmName }
);

export async function runAdminQualityCheck(): Promise<{ ok: boolean; error?: string; report?: AdminQualityReport }> {
  const result = await adminJsonAction(`${API_BASE}/admin/quality-check`, 'POST', {});
  return result.ok ? { ok: true, report: result.data as AdminQualityReport } : { ok: false, error: result.error };
}

export async function getAdminJournal(targetUid?: string): Promise<AdminJournalEntryClient[]> {
  const query = targetUid ? `?targetUid=${encodeURIComponent(targetUid)}` : '';
  const res = await apiFetch(`${API_BASE}/admin/journal${query}`);
  if (!res.ok) return [];
  const data = await res.json().catch(() => ({}));
  return Array.isArray(data.journal) ? data.journal : [];
}


export const editAdminUser = (uid: string, payload: Record<string, unknown>) =>
  adminJsonAction(`${API_BASE}/admin/users/${encodeURIComponent(uid)}/edit`, 'POST', payload);

export const giftAdminUser = (
  uid: string,
  payload: { type: string; amount?: number; itemId?: string; reason: string; confirmName: string }
) => adminJsonAction(`${API_BASE}/admin/users/${encodeURIComponent(uid)}/gift`, 'POST', payload);

export const giftJokersAdminUsers = (payload: {
  uids: string[]; itemId: string; amount: number; reason: string; confirmText: string;
}) => adminJsonAction(`${API_BASE}/admin/users/gift-jokers`, 'POST', payload);

export async function ackGiftNotices(ids: string[]): Promise<UserProfile | null> {
  try {
    const res = await apiFetch(`${API_BASE}/users/me/gift-notices/ack`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return (data.user || null) as UserProfile | null;
  } catch { return null; }
}

export const resendAdminVerification = (uid: string, reason: string) =>
  adminJsonAction(
    `${API_BASE}/admin/users/${encodeURIComponent(uid)}/resend-verification`,
    'POST',
    { reason }
  );

export const verifyAdminEmailManually = (uid: string, confirmName: string, reason: string) =>
  adminJsonAction(
    `${API_BASE}/admin/users/${encodeURIComponent(uid)}/verify-email-manually`,
    'POST',
    { confirmName, reason }
  );

export const resetAdminPassword = (uid: string, confirmName: string, reason: string) =>
  adminJsonAction(
    `${API_BASE}/admin/users/${encodeURIComponent(uid)}/reset-password`,
    'POST',
    { confirmName, reason }
  );

export async function getAdminHistory(): Promise<{ history: AdminHistoryEntryClient[]; note?: string }> {
  const res = await apiFetch(`${API_BASE}/admin/history`);
  if (!res.ok) return { history: [] };
  const data = await res.json().catch(() => ({}));
  return { history: Array.isArray(data.history) ? data.history : [], note: data.note };
}

export async function downloadAdminExport(kind: 'playlists' | 'users'): Promise<{ ok: boolean; error?: string }> {
  const res = await apiFetch(`${API_BASE}/admin/export/${kind}`);
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    return { ok: false, error: data.error || 'Export impossible.' };
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = kind === 'playlists' ? 'piza-house-playlists.json' : 'piza-house-comptes.json';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { ok: true };
}

export async function getAdminTvScreens(): Promise<AdminTvScreens> {
  const res = await apiFetch(`${API_BASE}/admin/tv-screens`);
  if (!res.ok) return { screens: [], pairings: [] };
  const data = await res.json().catch(() => ({}));
  return {
    screens: Array.isArray(data.screens) ? data.screens : [],
    pairings: Array.isArray(data.pairings) ? data.pairings : [],
  };
}

export const revokeAdminTvScreen = (id: string, confirmName: string) =>
  adminJsonAction(`${API_BASE}/admin/tv-screens/${encodeURIComponent(id)}`, 'DELETE', { confirmName });

export const revokeAllAdminTvScreens = (confirmName: string) =>
  adminJsonAction(`${API_BASE}/admin/tv-screens/revoke-all`, 'POST', { confirmName });


export const renameAdminUser = (uid: string, name: string, confirmName: string) =>
  adminJsonAction(`${API_BASE}/admin/users/${encodeURIComponent(uid)}/rename`, 'POST', {
    name,
    confirmName,
  });

export async function setFavoriteBadges(uid: string, favoriteBadges: string[]): Promise<UserProfile | null> {
  try {
    const res = await apiFetch(`${API_BASE}/users/${encodeURIComponent(uid)}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ favoriteBadges }),
    });
    return res.ok ? await res.json() : null;
  } catch { return null; }
}

// Loto traditionnel : nombre de cartons par joueur (1 à 4), hôte, salon uniquement
export async function setLotoCardsPerPlayer(code: string, count: number): Promise<boolean> {
  try {
    const hostToken = lsGet<string>(`piza_host_token_${code.toUpperCase()}`);
    const res = await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...(hostToken ? { 'x-host-token': hostToken } : {}),
      },
      body: JSON.stringify({ lotoCardsPerPlayer: count }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function setEchelleThemePack(code: string, pack: string): Promise<boolean> {
  try {
    const hostToken = lsGet<string>(`piza_host_token_${code.toUpperCase()}`);
    const res = await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...(hostToken ? { 'x-host-token': hostToken } : {}),
      },
      body: JSON.stringify({ echelleThemePack: pack }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function getEchellePrivate(code:string,playerId:string):Promise<{intensity:number|null;captain:boolean;theme:any;recommendedModes:string[];maxIntensity:number;assignments:Record<string,number>}|null>{
 try{const res=await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}/echelle/my-intensity?playerId=${encodeURIComponent(playerId)}`);if(!res.ok)return null;return await res.json();}catch{return null;}
}
export async function launchEchelleRound(code:string,playerId:string,mode:string){
 const res=await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}/echelle/launch`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({playerId,mode})});const d=await res.json().catch(()=>({}));if(!res.ok)throw new Error(d.error||'Lancement refusé.');return d;
}
export async function updateEchelleAssignments(code:string,playerId:string,assignments:Record<string,number>){
 const res=await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}/echelle/assign`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({playerId,assignments})});const d=await res.json().catch(()=>({}));if(!res.ok)throw new Error(d.error||'Attribution refusée.');return d;
}
export async function submitEchelleRanking(code:string,playerId:string,assignments:Record<string,number>){
 const res=await apiFetch(`${API_BASE}/rooms/${encodeURIComponent(code)}/echelle/rank`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({playerId,assignments})});const d=await res.json().catch(()=>({}));if(!res.ok)throw new Error(d.error||'Attribution refusée.');return d;
}
