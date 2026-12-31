import crypto from 'crypto';

// ── Appairage TV persistant (module pur, sans I/O) ──
//
// Flux prévu :
//   1. La TV crée un appairage : elle reçoit un `pairingId`, un `secret`
//      (à garder côté TV) et un code lisible à afficher (ex. « K7P2-9QX4 »).
//      L'appairage expire au bout de 10 minutes.
//   2. L'hôte saisit le code sur son téléphone (ou scanne un QR contenant le
//      `pairingId`) et réclame l'appairage au nom de sa présence
//      (`presenceId`, identifiant opaque de l'appareil/navigateur hôte).
//      La présence est créée au besoin, sans salle.
//   3. La TV récupère son token une seule fois, en prouvant son `secret`.
//      L'appairage est alors consommé et une session TV lecture seule
//      (`tv:read`) de 30 jours, liée à la présence de l'hôte, est créée.
//   4. À chaque partie, le serveur met à jour la présence de l'hôte avec le
//      code de la salle (ou `null` quand il n'y a plus de salle). La TV
//      résout son état depuis son token et suit automatiquement la salle,
//      soirée après soirée, sans nouvel appairage.
//   5. L'hôte peut révoquer toutes les sessions TV de sa présence.
//
// Alternative sans code : `autoPairTvFromPresence`, quand l'hôte est déjà
// authentifié sur l'appareil TV lui-même — l'appelant doit avoir vérifié
// cette authentification avant d'appeler la fonction.
//
// Sécurité :
//   - L'état stocké ne contient jamais le secret, le code ni le token en
//     clair : uniquement des hash SHA-256 séparés par domaine.
//   - Toutes les comparaisons de hash passent par `crypto.timingSafeEqual`,
//     et les recherches par code/token parcourent toutes les entrées sans
//     sortie anticipée.
//   - Le code lisible reste le maillon faible (31^8 combinaisons, 10 min) :
//     l'appelant DOIT limiter le débit des réclamations par code (et, dans
//     une moindre mesure, des récupérations de token).
//   - Le token est strictement lecture seule : il ne doit jamais autoriser
//     autre chose que la résolution/lecture de la salle de la présence.
//
// Pureté : aucune fonction ne mute l'état reçu ; chacune retourne un nouvel
// état sérialisable en JSON, que l'appelant persiste. `now` (ms epoch) et la
// source d'aléa sont injectables pour les tests. Les fonctions mutantes
// purgent au passage les appairages/sessions expirés (sauf quand un motif
// d'échec « expired » doit d'abord être rapporté) ; `validateTvToken` et
// `resolveTvState` sont en lecture seule et ne purgent rien.

export const TV_PAIRING_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const TV_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 jours
export const TV_READ_SCOPE = 'tv:read' as const;

// Alphabet du code lisible : ni 0/O, ni 1/I/L, pour être dicté sans ambiguïté.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 31 caractères
const CODE_LENGTH = 8; // affiché en deux groupes de 4 : XXXX-XXXX
const MAX_GENERATION_ATTEMPTS = 16;

// ── État sérialisable ──

export interface TvPairingRecord {
  id: string;
  /** Hash du code lisible normalisé (jamais le code en clair). */
  codeHash: string;
  /** Hash du secret détenu par la TV (jamais le secret en clair). */
  secretHash: string;
  createdAt: number;
  expiresAt: number;
  /** Présence de l'hôte ayant réclamé l'appairage, `null` avant réclamation. */
  claimedByPresenceId: string | null;
  claimedAt: number | null;
}

export interface TvSessionRecord {
  id: string;
  /** Hash du token détenu par la TV (jamais le token en clair). */
  tokenHash: string;
  presenceId: string;
  scope: typeof TV_READ_SCOPE;
  createdAt: number;
  expiresAt: number;
  pairedVia: 'code' | 'auto';
  lastSeenAt?: number;
  /** Écoute TV signalée par l'écran appairé (source vocale unique du Boulier). */
  listenEnabled?: boolean;
  listenUpdatedAt?: number;
}

export interface HostPresenceRecord {
  presenceId: string;
  /** Salle actuellement ouverte par l'hôte, `null` s'il n'y en a pas. */
  roomCode: string | null;
  /** Session « Boulier seul » à afficher, absente hors de ce mode. */
  boulierSessionId?: string | null;
  updatedAt: number;
}

export interface TvPairingState {
  pairings: Record<string, TvPairingRecord>;
  sessions: Record<string, TvSessionRecord>;
  hostPresence: Record<string, HostPresenceRecord>;
}

export interface TvPairingOptions {
  /** Horloge injectable, en ms epoch. Défaut : `Date.now()`. */
  now?: number;
  /** Source d'aléa injectable. Défaut : `crypto.randomBytes`. */
  randomBytes?: (size: number) => Uint8Array;
}

export function emptyTvPairingState(): TvPairingState {
  return { pairings: {}, sessions: {}, hostPresence: {} };
}

/**
 * Reconstruit un état valide depuis une valeur inconnue (JSON relu depuis la
 * persistance). Toute entrée mal formée est écartée plutôt que de faire
 * échouer le chargement.
 */
export function normalizeTvPairingState(input: unknown): TvPairingState {
  const state = emptyTvPairingState();
  if (!input || typeof input !== 'object') return state;
  const raw = input as Record<string, unknown>;

  for (const value of Object.values(asRecord(raw.pairings))) {
    const pairing = asPairingRecord(value);
    if (pairing) state.pairings[pairing.id] = pairing;
  }
  for (const value of Object.values(asRecord(raw.sessions))) {
    const session = asSessionRecord(value);
    if (session) state.sessions[session.id] = session;
  }
  for (const value of Object.values(asRecord(raw.hostPresence))) {
    const presence = asPresenceRecord(value);
    if (presence) state.hostPresence[presence.presenceId] = presence;
  }
  return state;
}

// ── Création d'un appairage (côté TV) ──

export interface CreateTvPairingResult {
  state: TvPairingState;
  pairingId: string;
  /** À remettre à la TV une seule fois ; seul son hash est stocké. */
  secret: string;
  /** Code lisible à afficher sur la TV, format `XXXX-XXXX`. */
  code: string;
  createdAt: number;
  expiresAt: number;
}

export function createTvPairing(
  state: TvPairingState,
  options: TvPairingOptions = {}
): CreateTvPairingResult {
  const now = options.now ?? Date.now();
  const randomBytes = options.randomBytes ?? defaultRandomBytes;
  // Purge d'abord : un code expiré ne doit pas bloquer sa réutilisation.
  const base = pruneExpired(state, now).state;

  const pairingId = generateUniqueId('tvp_', base.pairings, randomBytes);
  const secret = `tvps_${base64url(draw(randomBytes, 32))}`;
  const code = generateUniqueCode(base, randomBytes);

  const pairing: TvPairingRecord = {
    id: pairingId,
    codeHash: hashSecret('code', normalizeCode(code)),
    secretHash: hashSecret('secret', secret),
    createdAt: now,
    expiresAt: now + TV_PAIRING_TTL_MS,
    claimedByPresenceId: null,
    claimedAt: null,
  };
  return {
    state: { ...base, pairings: { ...base.pairings, [pairingId]: pairing } },
    pairingId,
    secret,
    code,
    createdAt: pairing.createdAt,
    expiresAt: pairing.expiresAt,
  };
}

// ── Réclamation par la présence de l'hôte (côté téléphone) ──

export type ClaimTvPairingResult =
  | {
      ok: true;
      state: TvPairingState;
      pairingId: string;
      presenceId: string;
      /** Vrai si cette même présence avait déjà réclamé l'appairage (retry). */
      alreadyClaimed: boolean;
      expiresAt: number;
    }
  | {
      ok: false;
      state: TvPairingState;
      reason: 'not-found' | 'expired' | 'already-claimed';
    };

export function claimTvPairing(
  state: TvPairingState,
  code: string,
  presenceId: string,
  options: TvPairingOptions = {}
): ClaimTvPairingResult {
  const now = options.now ?? Date.now();
  const presence = requirePresenceId(presenceId);
  return claimPairingRecord(state, findPairingByCode(state, code), presence, now);
}

/**
 * Même réclamation, mais par `pairingId` (ex. QR code affiché sur la TV
 * contenant l'identifiant). L'identifiant est aléatoire sur 128 bits : le
 * connaître vaut preuve, comme le code lisible en plus fort.
 */
export function claimTvPairingById(
  state: TvPairingState,
  pairingId: string,
  presenceId: string,
  options: TvPairingOptions = {}
): ClaimTvPairingResult {
  const now = options.now ?? Date.now();
  const presence = requirePresenceId(presenceId);
  const pairing =
    typeof pairingId === 'string' ? (state.pairings[pairingId] ?? null) : null;
  return claimPairingRecord(state, pairing, presence, now);
}

function claimPairingRecord(
  state: TvPairingState,
  pairing: TvPairingRecord | null,
  presence: string,
  now: number
): ClaimTvPairingResult {
  const pruned = pruneExpired(state, now).state;

  if (!pairing) return { ok: false, state: pruned, reason: 'not-found' };
  if (pairing.expiresAt <= now) return { ok: false, state: pruned, reason: 'expired' };
  if (pairing.claimedByPresenceId && pairing.claimedByPresenceId !== presence) {
    return { ok: false, state: pruned, reason: 'already-claimed' };
  }

  const alreadyClaimed = pairing.claimedByPresenceId === presence;
  const claimed: TvPairingRecord = alreadyClaimed
    ? pairing
    : { ...pairing, claimedByPresenceId: presence, claimedAt: now };
  return {
    ok: true,
    state: {
      ...pruned,
      pairings: { ...pruned.pairings, [pairing.id]: claimed },
      hostPresence: ensurePresence(pruned.hostPresence, presence, now),
    },
    pairingId: pairing.id,
    presenceId: presence,
    alreadyClaimed,
    expiresAt: pairing.expiresAt,
  };
}

// ── Récupération du token TV, une seule fois (côté TV) ──

export type CollectTvTokenResult =
  | {
      ok: true;
      state: TvPairingState;
      /** À remettre à la TV une seule fois ; seul son hash est stocké. */
      token: string;
      sessionId: string;
      presenceId: string;
      scope: typeof TV_READ_SCOPE;
      expiresAt: number;
    }
  | {
      ok: false;
      state: TvPairingState;
      reason: 'not-found' | 'expired' | 'invalid-secret' | 'not-claimed';
    };

export function collectTvToken(
  state: TvPairingState,
  pairingId: string,
  secret: string,
  options: TvPairingOptions = {}
): CollectTvTokenResult {
  const now = options.now ?? Date.now();
  const randomBytes = options.randomBytes ?? defaultRandomBytes;
  const pairing =
    typeof pairingId === 'string' ? state.pairings[pairingId] : undefined;
  const pruned = pruneExpired(state, now).state;

  if (!pairing) {
    // Comparaison factice pour ne pas distinguer « inconnu » par le timing.
    hashEquals(hashSecret('secret', String(secret ?? '')), DUMMY_HASH);
    return { ok: false, state: pruned, reason: 'not-found' };
  }
  if (pairing.expiresAt <= now) return { ok: false, state: pruned, reason: 'expired' };
  // Le secret est vérifié avant l'état de réclamation, pour ne rien révéler
  // à qui ne détient pas le secret.
  if (!hashEquals(hashSecret('secret', String(secret ?? '')), pairing.secretHash)) {
    return { ok: false, state: pruned, reason: 'invalid-secret' };
  }
  if (!pairing.claimedByPresenceId) {
    return { ok: false, state: pruned, reason: 'not-claimed' };
  }

  const issued = issueSession(pruned, pairing.claimedByPresenceId, 'code', now, randomBytes);
  const pairings = { ...issued.state.pairings };
  delete pairings[pairing.id]; // consommé : le token ne se récupère qu'une fois
  return { ok: true, ...issued.result, state: { ...issued.state, pairings } };
}

// ── Auto-appairage depuis une présence déjà authentifiée ──

export interface AutoPairTvResult {
  state: TvPairingState;
  /** À remettre à la TV une seule fois ; seul son hash est stocké. */
  token: string;
  sessionId: string;
  presenceId: string;
  scope: typeof TV_READ_SCOPE;
  expiresAt: number;
}

/**
 * Crée directement une session TV pour une présence, sans code. Réservé au
 * cas où l'hôte est déjà authentifié sur l'appareil TV : l'appelant doit
 * avoir vérifié cette authentification, cette fonction ne le fait pas.
 */
export function autoPairTvFromPresence(
  state: TvPairingState,
  presenceId: string,
  options: TvPairingOptions = {}
): AutoPairTvResult {
  const now = options.now ?? Date.now();
  const randomBytes = options.randomBytes ?? defaultRandomBytes;
  const presence = requirePresenceId(presenceId);
  const pruned = pruneExpired(state, now).state;
  const withPresence: TvPairingState = {
    ...pruned,
    hostPresence: ensurePresence(pruned.hostPresence, presence, now),
  };
  const issued = issueSession(withPresence, presence, 'auto', now, randomBytes);
  return { ...issued.result, state: issued.state };
}

// ── Validation du token (lecture seule) ──

export interface TvTokenInfo {
  sessionId: string;
  presenceId: string;
  scope: typeof TV_READ_SCOPE;
  createdAt: number;
  expiresAt: number;
}

/**
 * Valide un token TV sans modifier l'état. Retourne `null` si le token est
 * inconnu, révoqué ou expiré (30 jours après émission, sans prolongation).
 */
export function validateTvToken(
  state: TvPairingState,
  token: string,
  options: TvPairingOptions = {}
): TvTokenInfo | null {
  const now = options.now ?? Date.now();
  const session = findSessionByToken(state, token);
  if (!session) return null;
  if (session.scope !== TV_READ_SCOPE) return null;
  if (session.expiresAt <= now) return null;
  return {
    sessionId: session.id,
    presenceId: session.presenceId,
    scope: session.scope,
    createdAt: session.createdAt,
    expiresAt: session.expiresAt,
  };
}

// ── État d'appairage vu par l'appareil hôte ──

export interface TvHostStatus {
  /** Sessions TV actives liées à cette présence. */
  pairedScreens: number;
  /** Appairages réclamés, en attente de récupération du token par la TV. */
  pendingPairings: number;
}

/** Compte les écrans TV appairés à une présence, sans muter l'état. */
export function getTvHostStatus(
  state: TvPairingState,
  presenceId: string,
  options: TvPairingOptions = {}
): TvHostStatus {
  const now = options.now ?? Date.now();
  const presence = requirePresenceId(presenceId);
  let pairedScreens = 0;
  for (const session of Object.values(state.sessions)) {
    if (session.presenceId === presence && session.expiresAt > now) pairedScreens += 1;
  }
  let pendingPairings = 0;
  for (const pairing of Object.values(state.pairings)) {
    if (pairing.claimedByPresenceId === presence && pairing.expiresAt > now) pendingPairings += 1;
  }
  return { pairedScreens, pendingPairings };
}

// ── Révocation des sessions d'une présence ──

export interface RevokeTvSessionsResult {
  state: TvPairingState;
  /** Sessions TV actives de la présence qui ont été révoquées. */
  revokedSessions: number;
  /**
   * Appairages déjà réclamés par la présence mais pas encore récupérés par
   * une TV : eux aussi sont annulés, sinon ils émettraient un token après
   * la révocation.
   */
  revokedPairings: number;
}

export function revokeTvSessionsForPresence(
  state: TvPairingState,
  presenceId: string,
  options: TvPairingOptions = {}
): RevokeTvSessionsResult {
  const now = options.now ?? Date.now();
  const presence = requirePresenceId(presenceId);
  const pruned = pruneExpired(state, now).state;

  const sessions = { ...pruned.sessions };
  let revokedSessions = 0;
  for (const session of Object.values(sessions)) {
    if (session.presenceId === presence) {
      delete sessions[session.id];
      revokedSessions += 1;
    }
  }
  const pairings = { ...pruned.pairings };
  let revokedPairings = 0;
  for (const pairing of Object.values(pairings)) {
    if (pairing.claimedByPresenceId === presence) {
      delete pairings[pairing.id];
      revokedPairings += 1;
    }
  }
  return { state: { ...pruned, sessions, pairings }, revokedSessions, revokedPairings };
}

// ── Présence de l'hôte ──

export interface UpdateHostPresenceResult {
  state: TvPairingState;
  presence: HostPresenceRecord;
}

/**
 * Met à jour la salle courante d'une présence hôte (`null` quand la salle est
 * fermée ou que l'hôte n'en a pas). Le code est normalisé en majuscules ;
 * une chaîne vide vaut `null`. Crée la présence si elle n'existe pas encore.
 */
export function updateHostPresence(
  state: TvPairingState,
  presenceId: string,
  roomCode: string | null,
  options: TvPairingOptions = {}
): UpdateHostPresenceResult {
  const now = options.now ?? Date.now();
  const presence = requirePresenceId(presenceId);
  const pruned = pruneExpired(state, now).state;
  const normalizedRoomCode = normalizeRoomCode(roomCode);
  const existing = pruned.hostPresence[presence];
  // Présence chaude : même salle signalée en boucle par l'hôte, on ne
  // réécrit pas l'état TV à chaque ping. Un battement toutes les
  // 30 s suffit pour l'admin et la purge.
  if (existing && existing.roomCode === normalizedRoomCode
    && (!normalizedRoomCode || !existing.boulierSessionId)
    && now - existing.updatedAt < 30_000) {
    return { state: pruned, presence: existing };
  }
  const record: HostPresenceRecord = {
    presenceId: presence,
    roomCode: normalizedRoomCode,
    // Une salle publiée remplace le Boulier sur la TV ; un simple
    // battement sans salle ne doit pas effacer un Boulier en cours.
    ...(normalizedRoomCode ? {} : existing?.boulierSessionId ? { boulierSessionId: existing.boulierSessionId } : {}),
    updatedAt: now,
  };
  return {
    state: {
      ...pruned,
      hostPresence: { ...pruned.hostPresence, [presence]: record },
    },
    presence: record,
  };
}

/** Publie (ou retire) la session Boulier suivie par les TV de cette présence. */
export function updateHostBoulierPresence(
  state: TvPairingState,
  presenceId: string,
  boulierSessionId: string | null,
  options: TvPairingOptions = {}
): UpdateHostPresenceResult {
  const now = options.now ?? Date.now();
  const presence = requirePresenceId(presenceId);
  const pruned = pruneExpired(state, now).state;
  const existing = pruned.hostPresence[presence];
  const normalized = typeof boulierSessionId === 'string' && boulierSessionId.trim()
    ? boulierSessionId.trim()
    : null;
  if (existing && (existing.boulierSessionId || null) === normalized
    && (!normalized || !existing.roomCode)
    && now - existing.updatedAt < 30_000) {
    return { state: pruned, presence: existing };
  }
  const record: HostPresenceRecord = {
    presenceId: presence,
    roomCode: normalized ? null : existing?.roomCode || null,
    ...(normalized ? { boulierSessionId: normalized } : {}),
    updatedAt: now,
  };
  return {
    state: {
      ...pruned,
      hostPresence: { ...pruned.hostPresence, [presence]: record },
    },
    presence: record,
  };
}

export const TV_LISTEN_FRESH_MS = 30_000;

/** Signale l'écoute d'un écran TV appairé, pour la source vocale unique. */
export function setTvListenEnabled(
  state: TvPairingState,
  token: string,
  listenEnabled: boolean,
  options: TvPairingOptions = {}
): { state: TvPairingState; ok: boolean } {
  const now = options.now ?? Date.now();
  const info = validateTvToken(state, token, options);
  if (!info) return { state, ok: false };
  const session = state.sessions[info.sessionId];
  if (!session) return { state, ok: false };
  if (session.listenEnabled === !!listenEnabled
    && session.listenUpdatedAt && now - session.listenUpdatedAt < 10_000) {
    return { state, ok: true };
  }
  return {
    state: {
      ...state,
      sessions: {
        ...state.sessions,
        [session.id]: { ...session, listenEnabled: !!listenEnabled, listenUpdatedAt: now, lastSeenAt: now },
      },
    },
    ok: true,
  };
}

/** Au moins un écran TV appairé écoute-t-il, signal frais à l'appui ? */
export function tvListenEnabledForPresence(
  state: TvPairingState,
  presenceId: string,
  options: TvPairingOptions = {}
): boolean {
  const now = options.now ?? Date.now();
  return Object.values(state.sessions).some((session) => (
    session.presenceId === presenceId
    && session.expiresAt > now
    && session.listenEnabled === true
    && !!session.listenUpdatedAt
    && now - session.listenUpdatedAt <= TV_LISTEN_FRESH_MS
  ));
}

// ── Résolution de l'état TV ──

export interface TvResolvedState {
  presenceId: string;
  /** Salle à afficher, ou `null` si l'hôte n'a pas de salle ouverte. */
  roomCode: string | null;
  boulierSessionId?: string | null;
  scope: typeof TV_READ_SCOPE;
  sessionExpiresAt: number;
}

/**
 * Résout ce qu'une TV doit afficher depuis son token, sans modifier l'état.
 * `null` = token invalide/expiré/révoqué (la TV doit se ré-appairer) ;
 * `{ roomCode: null }` = TV appairée, en attente d'une salle de l'hôte.
 */
export function resolveTvState(
  state: TvPairingState,
  token: string,
  options: TvPairingOptions = {}
): TvResolvedState | null {
  const info = validateTvToken(state, token, options);
  if (!info) return null;
  const presence = state.hostPresence[info.presenceId];
  return {
    presenceId: info.presenceId,
    roomCode: presence ? presence.roomCode : null,
    ...(presence?.boulierSessionId ? { boulierSessionId: presence.boulierSessionId } : {}),
    scope: info.scope,
    sessionExpiresAt: info.expiresAt,
  };
}


// ── Administration des écrans TV ──

export interface AdminTvScreen {
  id: string;
  shortId: string;
  createdAt: number;
  expiresAt: number;
  lastSeenAt?: number;
  pairedVia: 'code' | 'auto';
  state: 'active' | 'expired';
  roomCode: string | null;
  hostUpdatedAt?: number;
}

export interface AdminTvPairing {
  id: string;
  shortId: string;
  createdAt: number;
  expiresAt: number;
  claimed: boolean;
  state: 'waiting' | 'claimed' | 'expired';
}

function shortTvId(id: string): string {
  return id.replace(/^(tvs_|tvp_)/, '').slice(0, 8).toUpperCase();
}

/** Liste sans secret, token, code ni identifiant de présence complet. */
export function listAdminTvScreens(
  state: TvPairingState,
  options: TvPairingOptions = {}
): { screens: AdminTvScreen[]; pairings: AdminTvPairing[] } {
  const now = options.now ?? Date.now();
  const screens = Object.values(state.sessions)
    .map((session) => {
      const presence = state.hostPresence[session.presenceId];
      return {
        id: session.id,
        shortId: shortTvId(session.id),
        createdAt: session.createdAt,
        expiresAt: session.expiresAt,
        lastSeenAt: session.lastSeenAt,
        pairedVia: session.pairedVia,
        state: session.expiresAt > now ? 'active' as const : 'expired' as const,
        roomCode: presence?.roomCode || null,
        hostUpdatedAt: presence?.updatedAt,
      };
    })
    .sort((a, b) => b.createdAt - a.createdAt);
  const pairings = Object.values(state.pairings)
    .map((pairing) => ({
      id: pairing.id,
      shortId: shortTvId(pairing.id),
      createdAt: pairing.createdAt,
      expiresAt: pairing.expiresAt,
      claimed: !!pairing.claimedByPresenceId,
      state: pairing.expiresAt <= now
        ? 'expired' as const
        : pairing.claimedByPresenceId ? 'claimed' as const : 'waiting' as const,
    }))
    .sort((a, b) => b.createdAt - a.createdAt);
  return { screens, pairings };
}

export function revokeTvSessionById(
  state: TvPairingState,
  sessionId: string
): { state: TvPairingState; revoked: boolean } {
  if (!state.sessions[sessionId]) return { state, revoked: false };
  const sessions = { ...state.sessions };
  delete sessions[sessionId];
  return { state: { ...state, sessions }, revoked: true };
}

export function revokeTvPairingById(
  state: TvPairingState,
  pairingId: string
): { state: TvPairingState; revoked: boolean } {
  if (!state.pairings[pairingId]) return { state, revoked: false };
  const pairings = { ...state.pairings };
  delete pairings[pairingId];
  return { state: { ...state, pairings }, revoked: true };
}

export function revokeAllTvScreens(state: TvPairingState): {
  state: TvPairingState;
  revokedSessions: number;
  revokedPairings: number;
} {
  return {
    state: { ...state, sessions: {}, pairings: {} },
    revokedSessions: Object.keys(state.sessions).length,
    revokedPairings: Object.keys(state.pairings).length,
  };
}

/** Met à jour la dernière activité d'une session TV valide. */
export function touchTvSession(
  state: TvPairingState,
  token: string,
  options: TvPairingOptions = {}
): { state: TvPairingState; touched: boolean } {
  const now = options.now ?? Date.now();
  const session = findSessionByToken(state, token);
  if (!session || session.expiresAt <= now) return { state, touched: false };
  if (session.lastSeenAt && now - session.lastSeenAt < 60_000) {
    return { state, touched: false };
  }
  return {
    state: {
      ...state,
      sessions: {
        ...state.sessions,
        [session.id]: { ...session, lastSeenAt: now },
      },
    },
    touched: true,
  };
}

// ── Nettoyage des expirés ──

export interface CleanupTvPairingResult {
  state: TvPairingState;
  removedPairings: number;
  removedSessions: number;
}

/** Retire les appairages et sessions expirés. Les présences sont conservées. */
export function cleanupTvPairingState(
  state: TvPairingState,
  options: TvPairingOptions = {}
): CleanupTvPairingResult {
  const now = options.now ?? Date.now();
  return pruneExpired(state, now);
}

// ── Internes ──

const DUMMY_HASH = '0'.repeat(64);

function defaultRandomBytes(size: number): Uint8Array {
  return crypto.randomBytes(size);
}

function draw(randomBytes: (size: number) => Uint8Array, size: number): Uint8Array {
  const bytes = randomBytes(size);
  if (!bytes || bytes.length !== size) {
    throw new Error(`Source d'aléa invalide : ${size} octets attendus.`);
  }
  return bytes;
}

function base64url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url');
}

function hashSecret(domain: 'code' | 'secret' | 'token', value: string): string {
  return crypto
    .createHash('sha256')
    .update(`piza-house:tv-pairing:${domain}:${value}`)
    .digest('hex');
}

function hashEquals(aHex: string, bHex: string): boolean {
  const a = Buffer.from(aHex, 'hex');
  const b = Buffer.from(bHex, 'hex');
  if (a.length !== 32 || b.length !== 32) {
    // Comparaison factice : ne pas fuiter le format par le timing.
    crypto.timingSafeEqual(Buffer.alloc(32), Buffer.alloc(32));
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

function normalizeCode(code: string): string {
  return String(code ?? '')
    .toUpperCase()
    .replace(/[\s-]/g, '');
}

function normalizeRoomCode(roomCode: string | null): string | null {
  if (roomCode === null || roomCode === undefined) return null;
  const normalized = String(roomCode).trim().toUpperCase();
  return normalized ? normalized : null;
}

function requirePresenceId(presenceId: string): string {
  const presence = typeof presenceId === 'string' ? presenceId.trim() : '';
  if (!presence) {
    throw new RangeError('presenceId doit être une chaîne non vide.');
  }
  return presence;
}

function ensurePresence(
  hostPresence: Record<string, HostPresenceRecord>,
  presenceId: string,
  now: number
): Record<string, HostPresenceRecord> {
  if (hostPresence[presenceId]) return hostPresence;
  return {
    ...hostPresence,
    [presenceId]: { presenceId, roomCode: null, updatedAt: now },
  };
}

function pruneExpired(state: TvPairingState, now: number): CleanupTvPairingResult {
  const pairings: Record<string, TvPairingRecord> = {};
  let removedPairings = 0;
  for (const pairing of Object.values(state.pairings)) {
    if (pairing.expiresAt <= now) removedPairings += 1;
    else pairings[pairing.id] = pairing;
  }
  const sessions: Record<string, TvSessionRecord> = {};
  let removedSessions = 0;
  for (const session of Object.values(state.sessions)) {
    if (session.expiresAt <= now) removedSessions += 1;
    else sessions[session.id] = session;
  }
  return {
    state: { pairings, sessions, hostPresence: { ...state.hostPresence } },
    removedPairings,
    removedSessions,
  };
}

function findPairingByCode(state: TvPairingState, code: string): TvPairingRecord | null {
  const candidate = hashSecret('code', normalizeCode(code));
  let found: TvPairingRecord | null = null;
  // Parcours complet sans sortie anticipée : le timing ne doit pas révéler
  // la position (ni l'existence) d'une correspondance.
  for (const pairing of Object.values(state.pairings)) {
    if (hashEquals(candidate, pairing.codeHash)) found = pairing;
  }
  return found;
}

function findSessionByToken(state: TvPairingState, token: string): TvSessionRecord | null {
  if (typeof token !== 'string' || !token) return null;
  const candidate = hashSecret('token', token);
  let found: TvSessionRecord | null = null;
  for (const session of Object.values(state.sessions)) {
    if (hashEquals(candidate, session.tokenHash)) found = session;
  }
  return found;
}

function generateUniqueId(
  prefix: string,
  existing: Record<string, unknown>,
  randomBytes: (size: number) => Uint8Array
): string {
  for (let attempt = 0; attempt < MAX_GENERATION_ATTEMPTS; attempt += 1) {
    const id = `${prefix}${base64url(draw(randomBytes, 16))}`;
    if (!existing[id]) return id;
  }
  throw new Error("Impossible de générer un identifiant unique (source d'aléa défaillante ?).");
}

function generateUniqueCode(
  state: TvPairingState,
  randomBytes: (size: number) => Uint8Array
): string {
  const taken = new Set(Object.values(state.pairings).map((pairing) => pairing.codeHash));
  for (let attempt = 0; attempt < MAX_GENERATION_ATTEMPTS; attempt += 1) {
    const code = generateCode(randomBytes);
    if (!taken.has(hashSecret('code', normalizeCode(code)))) return code;
  }
  throw new Error("Impossible de générer un code unique (source d'aléa défaillante ?).");
}

function generateCode(randomBytes: (size: number) => Uint8Array): string {
  // Échantillonnage par rejet : 248 = 31 × 8, donc aucun biais modulo.
  const limit = Math.floor(256 / CODE_ALPHABET.length) * CODE_ALPHABET.length;
  let chars = '';
  while (chars.length < CODE_LENGTH) {
    for (const byte of draw(randomBytes, CODE_LENGTH * 2)) {
      if (byte < limit && chars.length < CODE_LENGTH) {
        chars += CODE_ALPHABET[byte % CODE_ALPHABET.length];
      }
    }
  }
  return `${chars.slice(0, 4)}-${chars.slice(4)}`;
}

function issueSession(
  state: TvPairingState,
  presenceId: string,
  pairedVia: 'code' | 'auto',
  now: number,
  randomBytes: (size: number) => Uint8Array
): {
  state: TvPairingState;
  result: Omit<AutoPairTvResult, 'state'>;
} {
  const sessionId = generateUniqueId('tvs_', state.sessions, randomBytes);
  const token = `tvt_${base64url(draw(randomBytes, 32))}`;
  const session: TvSessionRecord = {
    id: sessionId,
    tokenHash: hashSecret('token', token),
    presenceId,
    scope: TV_READ_SCOPE,
    createdAt: now,
    expiresAt: now + TV_SESSION_TTL_MS,
    pairedVia,
    lastSeenAt: now,
  };
  return {
    state: { ...state, sessions: { ...state.sessions, [sessionId]: session } },
    result: {
      token,
      sessionId,
      presenceId,
      scope: TV_READ_SCOPE,
      expiresAt: session.expiresAt,
    },
  };
}

// ── Validation défensive pour normalizeTvPairingState ──

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function asPairingRecord(value: unknown): TvPairingRecord | null {
  const raw = asRecord(value);
  if (
    !isNonEmptyString(raw.id) ||
    !isNonEmptyString(raw.codeHash) ||
    !isNonEmptyString(raw.secretHash) ||
    !isFiniteNumber(raw.createdAt) ||
    !isFiniteNumber(raw.expiresAt)
  ) {
    return null;
  }
  const claimedBy =
    raw.claimedByPresenceId === null || raw.claimedByPresenceId === undefined
      ? null
      : isNonEmptyString(raw.claimedByPresenceId)
        ? raw.claimedByPresenceId
        : undefined;
  if (claimedBy === undefined) return null;
  return {
    id: raw.id,
    codeHash: raw.codeHash,
    secretHash: raw.secretHash,
    createdAt: raw.createdAt,
    expiresAt: raw.expiresAt,
    claimedByPresenceId: claimedBy,
    claimedAt: isFiniteNumber(raw.claimedAt) ? raw.claimedAt : null,
  };
}

function asSessionRecord(value: unknown): TvSessionRecord | null {
  const raw = asRecord(value);
  if (
    !isNonEmptyString(raw.id) ||
    !isNonEmptyString(raw.tokenHash) ||
    !isNonEmptyString(raw.presenceId) ||
    raw.scope !== TV_READ_SCOPE ||
    !isFiniteNumber(raw.createdAt) ||
    !isFiniteNumber(raw.expiresAt) ||
    (raw.pairedVia !== 'code' && raw.pairedVia !== 'auto')
  ) {
    return null;
  }
  return {
    id: raw.id,
    tokenHash: raw.tokenHash,
    presenceId: raw.presenceId,
    scope: TV_READ_SCOPE,
    createdAt: raw.createdAt,
    expiresAt: raw.expiresAt,
    pairedVia: raw.pairedVia,
    lastSeenAt: isFiniteNumber(raw.lastSeenAt) ? raw.lastSeenAt : undefined,
    listenEnabled: typeof raw.listenEnabled === 'boolean' ? raw.listenEnabled : undefined,
    listenUpdatedAt: isFiniteNumber(raw.listenUpdatedAt) ? raw.listenUpdatedAt : undefined,
  };
}

function asPresenceRecord(value: unknown): HostPresenceRecord | null {
  const raw = asRecord(value);
  if (!isNonEmptyString(raw.presenceId) || !isFiniteNumber(raw.updatedAt)) return null;
  if (raw.roomCode !== null && raw.roomCode !== undefined && typeof raw.roomCode !== 'string') {
    return null;
  }
  return {
    presenceId: raw.presenceId,
    roomCode: normalizeRoomCode((raw.roomCode as string | null | undefined) ?? null),
    ...(typeof raw.boulierSessionId === 'string' && raw.boulierSessionId.trim()
      ? { boulierSessionId: raw.boulierSessionId.trim() }
      : {}),
    updatedAt: raw.updatedAt,
  };
}
