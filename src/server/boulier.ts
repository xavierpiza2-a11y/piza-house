import crypto from 'crypto';
import {
  BOULIER_DEFAULT_SPEED_SEC,
  BOULIER_MAX,
  normalizeBoulierSpeedSec,
  type BoulierAction,
  type BoulierMode,
  type BoulierPublicState,
  type BoulierStage,
  type BoulierStatus,
  type BoulierVoiceEvent,
  type BoulierVoiceTarget,
} from '../lib/boulier';
import { lotoVoiceRelanceIndex, normalizeLotoVoiceId, type LotoVoiceId } from '../lib/lotoVoices';

// Session légère du mode « Boulier seul », séparée des salles de jeu :
// aucun joueur, aucun XP, badge, classement ni historique. L'ordre
// complet du tirage reste côté serveur ; l'état public ne contient que
// les numéros déjà sortis, donc aucun numéro futur ne peut fuiter vers
// le téléphone ou la TV.
export type { BoulierAction };
export const BOULIER_SESSION_TTL_MS = 18 * 60 * 60 * 1000;

export interface BoulierSessionRecord {
  id: string;
  presenceHash: string;
  controllerTokenHash: string;
  generation: number;
  version: number;
  status: BoulierStatus;
  mode: BoulierMode;
  speedSec: number;
  voiceEnabled: boolean;
  voiceStyle: LotoVoiceId;
  /** Ordre complet, serveur uniquement. Ne jamais publier. */
  sequence: number[];
  drawnCount: number;
  nextDrawAt: number | null;
  pausedRemainingMs: number | null;
  stage: BoulierStage | null;
  stageAt: number | null;
  voiceEvent: BoulierVoiceEvent | null;
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
}

export interface BoulierState {
  sessions: Record<string, BoulierSessionRecord>;
}

export interface BoulierOptions {
  now?: number;
  voiceStyle?: unknown;
  randomBytes?: (size: number) => Uint8Array;
  /** Écoute TV fraîchement signalée pour cette présence. */
  tvListenEnabled?: boolean;
}

export function emptyBoulierState(): BoulierState {
  return { sessions: {} };
}

function hashSecret(domain: string, value: string): string {
  return crypto.createHash('sha256').update(`piza-house:boulier:${domain}:${value}`).digest('hex');
}

function hashEquals(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function base64url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url');
}

function shuffledSequence(randomBytes: (size: number) => Uint8Array): number[] {
  const values = Array.from({ length: BOULIER_MAX }, (_, i) => i + 1);
  // Fisher-Yates avec échantillonnage par rejet : aucun biais modulo.
  for (let i = values.length - 1; i > 0; i -= 1) {
    const limit = Math.floor(256 / (i + 1)) * (i + 1);
    let byte = 256;
    while (byte >= limit) byte = randomBytes(1)[0];
    const j = byte % (i + 1);
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function asVoiceEvent(value: unknown): BoulierVoiceEvent | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== 'string' || !value.id) return null;
  if (value.kind !== 'number' && value.kind !== 'stage') return null;
  if (value.target !== 'phone' && value.target !== 'tv' && value.target !== 'off') return null;
  if (!isFiniteNumber(value.at)) return null;
  const number = isFiniteNumber(value.number) ? Math.round(value.number) : undefined;
  const stage = value.stage === 'quine' || value.stage === 'double' || value.stage === 'carton'
    ? value.stage
    : undefined;
  if (value.kind === 'number' && (number == null || number < 1 || number > BOULIER_MAX)) return null;
  if (value.kind === 'stage' && !stage) return null;
  return {
    id: value.id, kind: value.kind, number, stage, target: value.target, at: value.at,
    voiceStyle: normalizeLotoVoiceId(value.voiceStyle),
    relanceIndex: isFiniteNumber(value.relanceIndex) ? Math.round(value.relanceIndex) : null,
  };
}

function asSession(value: unknown): BoulierSessionRecord | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== 'string' || !value.id) return null;
  if (typeof value.presenceHash !== 'string' || typeof value.controllerTokenHash !== 'string') return null;
  if (!Array.isArray(value.sequence)) return null;
  const sequence = value.sequence.filter(
    (n): n is number => isFiniteNumber(n) && Number.isInteger(n) && n >= 1 && n <= BOULIER_MAX,
  );
  if (sequence.length !== BOULIER_MAX || new Set(sequence).size !== BOULIER_MAX) return null;
  const drawnCount = isFiniteNumber(value.drawnCount)
    ? Math.min(BOULIER_MAX, Math.max(0, Math.round(value.drawnCount)))
    : 0;
  const status: BoulierStatus = ['ready', 'running', 'paused', 'stage', 'finished'].includes(String(value.status))
    ? value.status as BoulierStatus
    : 'paused';
  const stage = value.stage === 'quine' || value.stage === 'double' || value.stage === 'carton'
    ? value.stage
    : null;
  return {
    id: value.id,
    presenceHash: value.presenceHash,
    controllerTokenHash: value.controllerTokenHash,
    generation: isFiniteNumber(value.generation) ? Math.max(1, Math.round(value.generation)) : 1,
    version: isFiniteNumber(value.version) ? Math.max(1, Math.round(value.version)) : 1,
    status: drawnCount >= BOULIER_MAX ? 'finished' : status,
    mode: value.mode === 'manual' ? 'manual' : 'auto',
    speedSec: normalizeBoulierSpeedSec(value.speedSec),
    voiceEnabled: value.voiceEnabled !== false,
    voiceStyle: normalizeLotoVoiceId(value.voiceStyle),
    sequence,
    drawnCount,
    nextDrawAt: isFiniteNumber(value.nextDrawAt) ? value.nextDrawAt : null,
    pausedRemainingMs: isFiniteNumber(value.pausedRemainingMs) ? Math.max(0, value.pausedRemainingMs) : null,
    stage,
    stageAt: isFiniteNumber(value.stageAt) ? value.stageAt : null,
    voiceEvent: asVoiceEvent(value.voiceEvent),
    createdAt: isFiniteNumber(value.createdAt) ? value.createdAt : Date.now(),
    updatedAt: isFiniteNumber(value.updatedAt) ? value.updatedAt : Date.now(),
    expiresAt: isFiniteNumber(value.expiresAt) ? value.expiresAt : Date.now() + BOULIER_SESSION_TTL_MS,
  };
}

export function normalizeBoulierState(input: unknown): BoulierState {
  const state = emptyBoulierState();
  if (!isRecord(input) || !isRecord(input.sessions)) return state;
  for (const value of Object.values(input.sessions)) {
    const session = asSession(value);
    if (session) state.sessions[session.id] = session;
  }
  return state;
}

function pruneExpired(state: BoulierState, now: number): BoulierState {
  const sessions: Record<string, BoulierSessionRecord> = {};
  for (const session of Object.values(state.sessions)) {
    if (session.expiresAt > now) sessions[session.id] = session;
  }
  return { sessions };
}

export function boulierVoiceTarget(
  session: Pick<BoulierSessionRecord, 'voiceEnabled'>,
  tvListenEnabled: boolean,
): BoulierVoiceTarget {
  if (!session.voiceEnabled) return 'off';
  return tvListenEnabled ? 'tv' : 'phone';
}

export function publicBoulierState(
  session: BoulierSessionRecord,
  options: BoulierOptions = {},
): BoulierPublicState {
  const now = options.now ?? Date.now();
  const tvListenEnabled = !!options.tvListenEnabled;
  const drawnNumbers = session.sequence.slice(0, session.drawnCount);
  return {
    id: session.id,
    generation: session.generation,
    version: session.version,
    status: session.status,
    mode: session.mode,
    speedSec: session.speedSec,
    voiceEnabled: session.voiceEnabled,
    voiceStyle: normalizeLotoVoiceId(session.voiceStyle),
    voiceTarget: boulierVoiceTarget(session, tvListenEnabled),
    tvListenEnabled,
    drawnNumbers,
    currentNumber: drawnNumbers.length ? drawnNumbers[drawnNumbers.length - 1] : null,
    remainingCount: BOULIER_MAX - session.drawnCount,
    nextDrawAt: session.status === 'running' && session.mode === 'auto' ? session.nextDrawAt : null,
    pausedRemainingMs: session.pausedRemainingMs,
    stage: session.stage,
    stageAt: session.stageAt,
    voiceEvent: session.voiceEvent,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    serverNow: now,
  };
}

function touch(session: BoulierSessionRecord, now: number): BoulierSessionRecord {
  return {
    ...session,
    version: session.version + 1,
    updatedAt: now,
    expiresAt: now + BOULIER_SESSION_TTL_MS,
  };
}

function voiceEvent(
  session: BoulierSessionRecord,
  kind: 'number' | 'stage',
  now: number,
  tvListenEnabled: boolean,
  extra: { number?: number; stage?: BoulierStage; relanceIndex?: number | null },
): BoulierVoiceEvent {
  return {
    id: `${session.id}:${session.generation}:${session.version + 1}:${kind}:${extra.number ?? extra.stage ?? ''}`,
    kind,
    ...extra,
    target: boulierVoiceTarget(session, tvListenEnabled),
    at: now,
    voiceStyle: normalizeLotoVoiceId(session.voiceStyle),
  };
}

function drawNext(
  session: BoulierSessionRecord,
  now: number,
  tvListenEnabled: boolean,
): BoulierSessionRecord {
  if (session.drawnCount >= BOULIER_MAX) {
    return touch({ ...session, status: 'finished', nextDrawAt: null, pausedRemainingMs: null }, now);
  }
  const number = session.sequence[session.drawnCount];
  const drawnCount = session.drawnCount + 1;
  const finished = drawnCount >= BOULIER_MAX;
  const next: BoulierSessionRecord = {
    ...session,
    drawnCount,
    status: finished ? 'finished' : 'running',
    stage: null,
    stageAt: null,
    pausedRemainingMs: null,
    nextDrawAt: !finished && session.mode === 'auto' ? now + session.speedSec * 1000 : null,
    voiceEvent: voiceEvent(session, 'number', now, tvListenEnabled, {
      number,
      relanceIndex: normalizeLotoVoiceId(session.voiceStyle) === 'classique'
        ? null
        : lotoVoiceRelanceIndex(`${session.id}:${session.generation}`, drawnCount),
    }),
  };
  return touch(next, now);
}

export interface OpenBoulierResult {
  state: BoulierState;
  session: BoulierSessionRecord;
  controllerToken: string;
  resumed: boolean;
}

/**
 * Ouvre ou reprend la session de cette présence. Le jeton contrôleur est
 * renouvelé à chaque entrée ; seul son hash est stocké.
 */
export function openBoulierSession(
  state: BoulierState,
  presenceHash: string,
  options: BoulierOptions = {},
): OpenBoulierResult {
  const now = options.now ?? Date.now();
  const randomBytes = options.randomBytes ?? crypto.randomBytes;
  const pruned = pruneExpired(state, now);
  const controllerToken = `boulier_${base64url(randomBytes(32))}`;
  const existing = Object.values(pruned.sessions).find((s) => hashEquals(s.presenceHash, presenceHash));
  if (existing) {
    // Reprise après rechargement ou redémarrage : si l'échéance auto est
    // déjà passée, on met en pause au lieu de tirer en rafale.
    const overdue = existing.status === 'running' && existing.mode === 'auto'
      && existing.nextDrawAt != null && existing.nextDrawAt <= now - 1000;
    const session = touch({
      ...existing,
      controllerTokenHash: hashSecret('controller', controllerToken),
      status: overdue ? 'paused' : existing.status,
      nextDrawAt: overdue ? null : existing.nextDrawAt,
      pausedRemainingMs: overdue ? existing.speedSec * 1000 : existing.pausedRemainingMs,
    }, now);
    return {
      state: { sessions: { ...pruned.sessions, [session.id]: session } },
      session,
      controllerToken,
      resumed: true,
    };
  }
  let id = `boulier_${base64url(randomBytes(16))}`;
  while (pruned.sessions[id]) id = `boulier_${base64url(randomBytes(16))}`;
  const session: BoulierSessionRecord = {
    id,
    presenceHash,
    controllerTokenHash: hashSecret('controller', controllerToken),
    generation: 1,
    version: 1,
    status: 'ready',
    mode: 'auto',
    speedSec: BOULIER_DEFAULT_SPEED_SEC,
    voiceEnabled: true,
    voiceStyle: normalizeLotoVoiceId(options.voiceStyle),
    sequence: shuffledSequence(randomBytes),
    drawnCount: 0,
    nextDrawAt: null,
    pausedRemainingMs: null,
    stage: null,
    stageAt: null,
    voiceEvent: null,
    createdAt: now,
    updatedAt: now,
    expiresAt: now + BOULIER_SESSION_TTL_MS,
  };
  return {
    state: { sessions: { ...pruned.sessions, [id]: session } },
    session,
    controllerToken,
    resumed: false,
  };
}

export function findBoulierSession(
  state: BoulierState,
  sessionId: string,
  options: BoulierOptions = {},
): BoulierSessionRecord | null {
  const now = options.now ?? Date.now();
  const session = state.sessions[sessionId];
  return session && session.expiresAt > now ? session : null;
}

export function authorizeBoulierController(
  session: BoulierSessionRecord,
  presenceHash: string,
  controllerToken: string,
): boolean {
  return hashEquals(session.presenceHash, presenceHash)
    && !!controllerToken
    && hashEquals(session.controllerTokenHash, hashSecret('controller', controllerToken));
}

export function applyBoulierAction(
  state: BoulierState,
  sessionId: string,
  action: BoulierAction,
  options: BoulierOptions = {},
): { state: BoulierState; session: BoulierSessionRecord } | null {
  const now = options.now ?? Date.now();
  const randomBytes = options.randomBytes ?? crypto.randomBytes;
  const tvListenEnabled = !!options.tvListenEnabled;
  const pruned = pruneExpired(state, now);
  const current = pruned.sessions[sessionId];
  if (!current) return null;
  let session = current;

  switch (action.type) {
    case 'start':
      if (session.status === 'ready') session = drawNext(session, now, tvListenEnabled);
      else if (session.status === 'paused' || session.status === 'stage') {
        session = resumeSession(session, now);
      }
      break;
    case 'draw':
      if (session.status !== 'finished' && session.drawnCount < BOULIER_MAX) {
        session = drawNext(session, now, tvListenEnabled);
      }
      break;
    case 'pause':
      if (session.status === 'running') {
        session = touch({
          ...session,
          status: 'paused',
          pausedRemainingMs: session.mode === 'auto' && session.nextDrawAt
            ? Math.max(0, session.nextDrawAt - now)
            : null,
          nextDrawAt: null,
        }, now);
      }
      break;
    case 'resume':
      if (session.status === 'paused' || session.status === 'stage') {
        session = resumeSession(session, now);
      }
      break;
    case 'set-mode': {
      const mode = action.mode === 'manual' ? 'manual' : 'auto';
      session = touch({
        ...session,
        mode,
        nextDrawAt: session.status === 'running' && mode === 'auto'
          ? now + session.speedSec * 1000
          : null,
        pausedRemainingMs: mode === 'manual' ? null : session.pausedRemainingMs,
      }, now);
      break;
    }
    case 'set-speed': {
      const speedSec = normalizeBoulierSpeedSec(action.speedSec);
      session = touch({
        ...session,
        speedSec,
        nextDrawAt: session.status === 'running' && session.mode === 'auto'
          ? now + speedSec * 1000
          : session.nextDrawAt,
        pausedRemainingMs: session.status === 'paused' && session.mode === 'auto'
          ? Math.min(session.pausedRemainingMs ?? speedSec * 1000, speedSec * 1000)
          : session.pausedRemainingMs,
      }, now);
      break;
    }
    case 'set-voice':
      session = touch({ ...session, voiceEnabled: !!action.enabled }, now);
      break;
    case 'set-voice-style':
      // Accessible en pleine partie : ne touche ni au tirage, ni à
      // l'échéance, ni à l'événement vocal déjà émis. La nouvelle voix
      // parle au prochain numéro (ou à la prochaine étape/répétition).
      session = touch({ ...session, voiceStyle: normalizeLotoVoiceId(action.voiceStyle) }, now);
      break;
    case 'repeat': {
      const currentNumber = session.drawnCount ? session.sequence[session.drawnCount - 1] : null;
      if (currentNumber != null && session.voiceEnabled) {
        session = touch({
          ...session,
          voiceEvent: voiceEvent(session, 'number', now, tvListenEnabled, { number: currentNumber }),
        }, now);
      }
      break;
    }
    case 'stage': {
      if (session.drawnCount === 0) break;
      const stage = action.stage;
      session = touch({
        ...session,
        status: 'stage',
        stage,
        stageAt: now,
        pausedRemainingMs: session.mode === 'auto'
          ? (session.status === 'running' && session.nextDrawAt
              ? Math.max(0, session.nextDrawAt - now)
              : session.pausedRemainingMs ?? session.speedSec * 1000)
          : null,
        nextDrawAt: null,
        voiceEvent: voiceEvent(session, 'stage', now, tvListenEnabled, { stage }),
      }, now);
      break;
    }
    case 'restart':
      session = touch({
        ...session,
        generation: session.generation + 1,
        status: 'ready',
        sequence: shuffledSequence(randomBytes),
        drawnCount: 0,
        nextDrawAt: null,
        pausedRemainingMs: null,
        stage: null,
        stageAt: null,
        voiceEvent: null,
      }, now);
      break;
    default:
      break;
  }

  return {
    state: { sessions: { ...pruned.sessions, [session.id]: session } },
    session,
  };
}

function resumeSession(session: BoulierSessionRecord, now: number): BoulierSessionRecord {
  const remaining = session.pausedRemainingMs ?? session.speedSec * 1000;
  return touch({
    ...session,
    status: 'running',
    stage: null,
    stageAt: null,
    pausedRemainingMs: null,
    nextDrawAt: session.mode === 'auto' ? now + Math.max(1000, remaining) : null,
  }, now);
}

/** Tirage automatique arrivé à échéance ; un seul numéro, jamais de rafale. */
export function advanceBoulierAuto(
  state: BoulierState,
  sessionId: string,
  options: BoulierOptions = {},
): { state: BoulierState; session: BoulierSessionRecord; advanced: boolean } | null {
  const now = options.now ?? Date.now();
  const pruned = pruneExpired(state, now);
  const current = pruned.sessions[sessionId];
  if (!current) return null;
  if (current.status !== 'running' || current.mode !== 'auto' || !current.nextDrawAt || current.nextDrawAt > now) {
    return { state: pruned, session: current, advanced: false };
  }
  const session = drawNext(current, now, !!options.tvListenEnabled);
  return {
    state: { sessions: { ...pruned.sessions, [session.id]: session } },
    session,
    advanced: true,
  };
}

export function closeBoulierSession(
  state: BoulierState,
  sessionId: string,
  options: BoulierOptions = {},
): BoulierState {
  const now = options.now ?? Date.now();
  const pruned = pruneExpired(state, now);
  const sessions = { ...pruned.sessions };
  delete sessions[sessionId];
  return { sessions };
}
