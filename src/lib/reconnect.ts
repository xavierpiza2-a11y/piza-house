import type { Room, SessionData } from '../types';

// Reprise de partie après déconnexion/rechargement, sans rouvrir la liste
// publique des salles : l'appareil mémorise seulement sa dernière partie
// (code, rôle, identité joueur, horodatage). Aucun secret ici : le jeton
// hôte reste dans sa clé localStorage séparée, inchangée.

export const RECONNECT_MAX_AGE_MS = 12 * 60 * 60 * 1000; // une soirée + marge
export const FINISHED_RECONNECT_MAX_AGE_MS = 2 * 60 * 60 * 1000; // final/revanche

export type RoomLookup =
  | { status: 'found'; room: Pick<Room, 'phase' | 'createdAt'> }
  | { status: 'missing' }
  | { status: 'unknown' };

export type ReconnectDecision = 'offer' | 'clear' | 'keep';

const CODE_RE = /^[A-Z0-9]{5}$/;

export function normalizeReconnectSession(raw: unknown): SessionData | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Partial<SessionData>;
  if (s.role !== 'mj' && s.role !== 'player') return null;
  const code = typeof s.code === 'string' ? s.code.trim().toUpperCase() : '';
  if (!CODE_RE.test(code)) return null;
  const session: SessionData = { role: s.role, code };
  if (typeof s.playerId === 'string' && s.playerId) session.playerId = s.playerId;
  if (typeof s.name === 'string' && s.name) session.name = s.name;
  if (typeof s.avatar === 'string' && s.avatar) session.avatar = s.avatar;
  if (typeof s.hostPlays === 'boolean') session.hostPlays = s.hostPlays;
  if (s.saveId === null || typeof s.saveId === 'string') session.saveId = s.saveId;
  if (typeof s.title === 'string' && s.title) session.title = s.title;
  if (typeof s.savedAt === 'number' && Number.isFinite(s.savedAt) && s.savedAt > 0) {
    session.savedAt = s.savedAt;
  }
  return session;
}

export function stampReconnectSession(
  session: Omit<SessionData, 'savedAt'>,
  now: number = Date.now()
): SessionData {
  const normalized = normalizeReconnectSession({ ...session, savedAt: now });
  // Les appelants fournissent un code généré/rejoint valide ; repli défensif.
  return normalized ?? { ...session, code: session.code.toUpperCase(), savedAt: now };
}

export function reconnectDecision(
  session: SessionData,
  lookup: RoomLookup,
  now: number = Date.now()
): ReconnectDecision {
  if (lookup.status === 'missing') return 'clear';
  // Coupure réseau ou erreur serveur : on garde la mémoire pour le prochain
  // chargement, sans proposer une reprise non vérifiée.
  if (lookup.status === 'unknown') return 'keep';

  const { room } = lookup;
  // Anciennes sessions sans horodatage : on juge sur l'âge de la partie.
  const reference = session.savedAt ?? room.createdAt ?? now;
  const age = now - reference;
  if (age > RECONNECT_MAX_AGE_MS) return 'clear';
  // Partie terminée : reprise encore utile peu après (final, revanche),
  // puis on nettoie pour ne pas proposer une vieille soirée.
  if (room.phase === 'scores' && age > FINISHED_RECONNECT_MAX_AGE_MS) return 'clear';
  return 'offer';
}
