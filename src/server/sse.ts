import { Response } from 'express';
import { Room } from '../types';
import { sanitizeRoomForClient } from './game';
import { diffRoomPatch, type RoomPatchEvent } from '../lib/realtimePatch';

interface SseClient {
  id: string;
  res: Response;
  roomCode: string;
  lagging: boolean;
}

interface RoomRealtimeState {
  version: number;
  snapshot: Room | null;
  pending: Room | null;
  timer: ReturnType<typeof setTimeout> | null;
  updatedAt: number;
}

const roomClients = new Map<string, Set<SseClient>>();
const roomStates = new Map<string, RoomRealtimeState>();

// Regroupement des micro-changements (réponses, taps, joins) : une
// rafale de joueurs produit un seul correctif par fenêtre, sans
// retarder les transitions de phase ni le départ audio.
export const ROOM_PATCH_COALESCE_MS = 150;
const MAX_PATCH_BYTES = 12_000;
const MAX_PATCH_RATIO = 0.45;
const LAGGING_BYTES = 256 * 1024;
const MAX_ROOM_STATES = 200;
const ROOM_STATE_TTL_MS = 30 * 60 * 1000;

function stateFor(code: string): RoomRealtimeState {
  let state = roomStates.get(code);
  if (!state) {
    state = { version: 0, snapshot: null, pending: null, timer: null, updatedAt: Date.now() };
    roomStates.set(code, state);
    pruneRoomStates();
  }
  return state;
}

function pruneRoomStates(): void {
  const now = Date.now();
  for (const [code, state] of roomStates) {
    if (!roomClients.has(code) && !state.pending && now - state.updatedAt > ROOM_STATE_TTL_MS) {
      roomStates.delete(code);
    }
  }
  if (roomStates.size <= MAX_ROOM_STATES) return;
  const oldest = [...roomStates.entries()]
    .filter(([code, state]) => !roomClients.has(code) && !state.pending)
    .sort((a, b) => a[1].updatedAt - b[1].updatedAt);
  for (const [code] of oldest) {
    if (roomStates.size <= MAX_ROOM_STATES) break;
    roomStates.delete(code);
  }
}

function snapshotWithVersion(snapshot: Room, version: number): Room {
  return { ...snapshot, realtimeVersion: version };
}

function writePayload(client: SseClient, payload: string): void {
  if (client.lagging) return;
  try {
    const buffered = Number((client.res as any).writableLength || 0);
    if (buffered > LAGGING_BYTES) {
      // Téléphone lent : ne pas empiler les états. Il recevra un
      // instantané complet dès que son flux se libère (drain).
      client.lagging = true;
      return;
    }
    client.res.write(payload);
  } catch (err) {
    console.warn(`[SSE] Failed to send message to client ${client.id} in room ${client.roomCode}:`, err);
  }
}

function sendToRoom(code: string, event: string, data: unknown): void {
  // sérialisation une seule fois pour tous les clients de la salle.
  const clients = roomClients.get(code);
  if (!clients || clients.size === 0) return;
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of clients) writePayload(client, payload);
}

function emitRoomState(code: string, nextSnapshot: Room): Room {
  const state = stateFor(code);
  const prev = state.snapshot;
  const baseVersion = state.version;
  state.version += 1;
  state.snapshot = nextSnapshot;
  state.pending = null;
  state.updatedAt = Date.now();
  const versioned = snapshotWithVersion(nextSnapshot, state.version);

  if (prev) {
    const ops = diffRoomPatch(prev, nextSnapshot);
    if (ops.length === 0) {
      // Aucun changement visible : ne rien diffuser, mais garder la
      // version alignée pour les resynchronisations.
      state.version = baseVersion;
      return snapshotWithVersion(nextSnapshot, state.version);
    }
    const patch: RoomPatchEvent = { code, baseVersion, version: state.version, ops };
    const patchBytes = Buffer.byteLength(JSON.stringify(patch));
    const snapshotBytes = Buffer.byteLength(JSON.stringify(versioned));
    if (patchBytes <= MAX_PATCH_BYTES && patchBytes <= snapshotBytes * MAX_PATCH_RATIO) {
      sendToRoom(code, 'room:patch', patch);
      return versioned;
    }
  }
  sendToRoom(code, 'room:update', versioned);
  return versioned;
}

function flushPending(code: string): Room | null {
  const state = roomStates.get(code);
  if (!state?.pending) return state?.snapshot
    ? snapshotWithVersion(state.snapshot, state.version)
    : null;
  if (state.timer) clearTimeout(state.timer);
  state.timer = null;
  const pending = state.pending;
  state.pending = null;
  return emitRoomState(code, pending);
}

function isCoalescable(prev: Room | null, next: Room): boolean {
  if (!prev) return false;
  if (prev.phase !== next.phase || prev.currentQ !== next.currentQ) return false;
  if (prev.gameType !== next.gameType || prev.createdAt !== next.createdAt) return false;
  // Départ audio, pause et présence hôte : effet immédiat, jamais
  // retardés par la fenêtre de regroupement.
  if (prev.musicStartedAt !== next.musicStartedAt) return false;
  if (prev.audioStartedRound !== next.audioStartedRound) return false;
  if (prev.pausedAt !== next.pausedAt || prev.hostConnected !== next.hostConnected) return false;
  return true;
}

export function addSseClient(roomCode: string, res: Response, initialRoom?: Room | null): () => void {
  const normalized = roomCode.toUpperCase();
  const clientId = `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no'); // Disable proxy buffering (Nginx, Caddy)
  res.flushHeaders?.();

  const client: SseClient = { id: clientId, res, roomCode: normalized, lagging: false };
  if (!roomClients.has(normalized)) roomClients.set(normalized, new Set());
  roomClients.get(normalized)!.add(client);

  const onDrain = () => {
    if (!client.lagging) return;
    client.lagging = false;
    const state = roomStates.get(normalized);
    if (state?.snapshot) {
      writePayload(
        client,
        `event: room:update\ndata: ${JSON.stringify(snapshotWithVersion(state.snapshot, state.version))}\n\n`
      );
    }
  };
  res.on?.('drain', onDrain);

  // Instantané complet à la connexion / reconnexion : c'est le point
  // de resynchronisation, ensuite seuls des correctifs courts partent.
  const snapshot = initialRoom ? roomSnapshot(normalized, initialRoom) : null;
  writePayload(
    client,
    `event: connected\ndata: ${JSON.stringify({ clientId, roomCode: normalized, timestamp: Date.now(), version: snapshot?.realtimeVersion ?? null })}\n\n`
  );
  if (snapshot) {
    writePayload(client, `event: room:update\ndata: ${JSON.stringify(snapshot)}\n\n`);
  }

  const cleanup = () => {
    const clients = roomClients.get(normalized);
    if (clients) {
      clients.delete(client);
      if (clients.size === 0) roomClients.delete(normalized);
    }
    pruneRoomStates();
  };
  return cleanup;
}

/**
 * Instantané assaini + version courante. Flush d'abord un correctif en
 * attente pour que la version renvoyée corresponde exactement à
 * l'état renvoyé (resynchronisation client, poll TV léger).
 */
export function roomSnapshot(roomCode: string, room: Room): Room {
  const code = roomCode.toUpperCase();
  const state = stateFor(code);
  if (state.pending) flushPending(code);
  const sanitized = sanitizeRoom(room);
  if (!state.snapshot) {
    state.snapshot = sanitized;
    state.version += 1;
    state.updatedAt = Date.now();
    return snapshotWithVersion(sanitized, state.version);
  }
  // L'état lu en base peut être plus récent que le dernier diffusé
  // (mutation sans diffusion) : émettre le correctif maintenant pour
  // garder tous les clients alignés sur la même version.
  const ops = diffRoomPatch(state.snapshot, sanitized);
  if (ops.length > 0) return emitRoomState(code, sanitized);
  state.updatedAt = Date.now();
  return snapshotWithVersion(state.snapshot, state.version);
}

export function roomRealtimeVersion(roomCode: string): number | null {
  const code = roomCode.toUpperCase();
  const state = roomStates.get(code);
  if (!state?.snapshot) return null;
  if (state.pending) flushPending(code);
  return state.version;
}

export function broadcastToRoom(roomCode: string, event: string, data: unknown): void {
  const normalized = roomCode.toUpperCase();

  if (event === 'room:update' && data && typeof data === 'object') {
    const state = stateFor(normalized);
    const sanitized = sanitizeRoom(data as Room);
    const reference = state.pending || state.snapshot;
    if (isCoalescable(reference, sanitized)) {
      state.pending = sanitized;
      state.updatedAt = Date.now();
      if (!state.timer) {
        state.timer = setTimeout(() => {
          state.timer = null;
          flushPending(normalized);
        }, ROOM_PATCH_COALESCE_MS);
        (state.timer as any).unref?.();
      }
      return;
    }
    if (state.pending) flushPending(normalized);
    emitRoomState(normalized, sanitized);
    return;
  }

  if (event === 'room:deleted') {
    const state = roomStates.get(normalized);
    if (state?.timer) clearTimeout(state.timer);
    roomStates.delete(normalized);
  }
  sendToRoom(normalized, event, data);
}

// Ne jamais envoyer les bonnes réponses avant révélation, ni le hash du jeton d'hôte
export function sanitizeRoom<T>(room: T): T {
  return sanitizeRoomForClient(room);
}

// Keep-alive heartbeat every 15 seconds, sans empiler sur un client lent.
setInterval(() => {
  for (const [, clients] of roomClients.entries()) {
    for (const client of clients) writePayload(client, ': keepalive\n\n');
  }
  pruneRoomStates();
}, 15000);
