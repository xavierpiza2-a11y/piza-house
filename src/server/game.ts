import { GameType, Room } from '../types';

// Durées par mode (miroir de src/lib/constants.ts, côté serveur = source de vérité)
export const GAME_TIMERS: Record<GameType, number> = {
  blindtest: 20,
  quiz: 20,
  catch: 30,
  frenzy: 30,
  memory: 45,
  reflex: 9,
};

export function answerTime(gameType?: GameType): number {
  return (gameType && GAME_TIMERS[gameType]) || 20;
}

// Série de bonnes réponses consécutives avant la manche `uptoRound`
export function playerStreak(room: Room, playerId: string, uptoRound: number): number {
  let streak = 0;
  for (let i = 0; i < uptoRound; i++) {
    const q = room.questions[i];
    const ans = room.answers?.[i]?.[playerId];
    if (ans && q && ans.choice === q.answer) streak++;
    else streak = 0;
  }
  return streak;
}

// Points calculés côté serveur uniquement (même barème qu'avant côté client)
export function computePoints(room: Room, playerId: string, choice: number, elapsedSec: number): number {
  const q = room.questions[room.currentQ];
  if (!q || choice !== q.answer) return 0;
  const maxTime = answerTime(room.gameType);
  const left = Math.max(0, maxTime - elapsedSec);
  const streak = playerStreak(room, playerId, room.currentQ);
  const base = Math.max(50, Math.round(1000 * (left / maxTime)));
  return base * (streak >= 3 ? 2 : 1);
}

// Manche jusqu'à laquelle les bonnes réponses peuvent être révélées
function revealedUpTo(room: Room): number {
  if (room.phase === 'scores') return room.questions.length - 1;
  if (room.phase === 'reveal') return room.currentQ;
  if (room.phase === 'interlude') return room.interludeRound ?? room.currentQ;
  return room.currentQ - 1; // lobby / music : manches passées uniquement
}

// Copie de la salle sans les bonnes réponses des manches non révélées,
// sans le hash du jeton d'hôte. answer = -1 tant que non révélée.
export function sanitizeRoomForClient<T>(input: T): T {
  if (!input || typeof input !== 'object') return input;
  const room = input as unknown as Room;
  if (!Array.isArray(room.questions)) {
    const { hostTokenHash: _ignored, packOwnerUid: _o, ...rest } = room as unknown as Record<string, unknown>;
    return rest as T;
  }
  const { hostTokenHash: _ignored, packOwnerUid: _o, ...rest } = room;
  const upTo = revealedUpTo(room);
  return {
    ...rest,
    questions: room.questions.map((q, i) => (i <= upTo ? q : { ...q, answer: -1 })),
  } as T;
}

// ── Validation serveur des événements arcade ──
// Le client n'envoie que des événements (id d'objet, séquence, tap) ;
// points, plafonds et plausibilité sont décidés ici.
import { arcadeSchedule, memorySequence, reflexDelayMs, ARCADE_MAX_POINTS } from '../lib/arcade';

export interface ArcadeEventInput {
  kind: 'catch' | 'tap' | 'sequence' | 'reflex';
  itemId?: string;
  sequence?: number[];
}

export function validateArcadeEvent(
  room: Room,
  playerId: string,
  event: ArcadeEventInput,
  now: number
): { points: number } | { error: string; status: number } {
  const seed = room.arcade?.seed;
  if (seed === undefined) return { error: 'Salle arcade invalide.', status: 409 };
  if (room.phase !== 'music' || room.pausedAt) return { error: 'Manche terminée ou en pause.', status: 409 };
  if (!room.players?.[playerId]) return { error: 'Joueur inconnu dans cette salle.', status: 403 };
  const startedAt = room.musicStartedAt || now;
  const elapsed = now - startedAt;
  const durationMs = answerTime(room.gameType) * 1000;
  if (elapsed < -500 || elapsed > durationMs + 2500) return { error: 'Hors délai.', status: 409 };

  if (!room.arcade!.events) room.arcade!.events = {};
  const roundKey = String(room.currentQ);
  if (!room.arcade!.events[roundKey]) room.arcade!.events[roundKey] = {};
  const mine = room.arcade!.events[roundKey][playerId] || { points: 0, count: 0, lastAt: 0, combo: 0 };
  const seenKey = `${roundKey}:${playerId}:seen`;
  const seen: string[] = ((room.arcade!.events as any)[seenKey] as string[]) || [];

  const commit = (points: number, itemId?: string) => {
    const capped = Math.max(-2000, Math.min(ARCADE_MAX_POINTS[room.gameType] || 5000, mine.points + points));
    const applied = capped - mine.points;
    mine.points = capped;
    mine.count += 1;
    mine.lastAt = now;
    room.arcade!.events![roundKey][playerId] = mine;
    if (itemId) {
      seen.push(itemId);
      (room.arcade!.events as any)[seenKey] = seen.slice(-200);
    }
    if (!room.answers) room.answers = {};
    if (!room.answers[room.currentQ]) room.answers[room.currentQ] = {};
    const prev = room.answers[room.currentQ][playerId];
    room.answers[room.currentQ][playerId] = {
      choice: capped > 0 ? 0 : -1,
      points: capped,
      time: Math.max(0, elapsed / 1000),
      ts: now,
    };
    if (!room.scores) room.scores = {};
    room.scores[playerId] = (room.scores[playerId] || 0) - (prev?.points || 0) + capped;
    return { points: applied };
  };

  if (room.gameType === 'catch' || room.gameType === 'frenzy') {
    if (!event.itemId || typeof event.itemId !== 'string') return { error: 'Événement invalide.', status: 400 };
    if (seen.includes(event.itemId)) return { error: 'Déjà compté.', status: 409 };
    const item = arcadeSchedule(room.gameType, seed).find((i) => i.id === event.itemId);
    if (!item) return { error: 'Objet inconnu.', status: 400 };
    // Fenêtre plausible : l'objet doit être vivant (tolérance réseau 900 ms)
    if (elapsed < item.atMs - 900 || elapsed > item.atMs + item.lifeMs + 900) {
      return { error: 'Objet hors fenêtre.', status: 409 };
    }
    // Cadence humaine : pas plus d'un événement scoré toutes les 120 ms
    if (mine.lastAt && now - mine.lastAt < 120) return { error: 'Trop rapide.', status: 429 };
    let points = item.points;
    if (points > 0) {
      mine.combo += 1;
      if (mine.combo >= 8) points = Math.round(points * 2);
      else if (mine.combo >= 4) points = Math.round(points * 1.5);
    } else {
      mine.combo = 0;
    }
    return commit(points, event.itemId);
  }

  if (room.gameType === 'memory') {
    if (mine.count >= 1) return { error: 'Séquence déjà envoyée.', status: 409 };
    const seq = Array.isArray(event.sequence) ? event.sequence.slice(0, 12) : [];
    const expected = memorySequence(seed, room.currentQ);
    let correctPrefix = 0;
    while (correctPrefix < Math.min(seq.length, expected.length) && seq[correctPrefix] === expected[correctPrefix]) {
      correctPrefix++;
    }
    const full = correctPrefix === expected.length && seq.length === expected.length;
    const speedBonus = full ? Math.max(0, Math.round(300 * (1 - elapsed / durationMs))) : 0;
    return commit(correctPrefix * 120 + (full ? 400 + speedBonus : 0));
  }

  if (room.gameType === 'reflex') {
    if (mine.count >= 1) return { error: 'Tap déjà enregistré.', status: 409 };
    const greenAt = reflexDelayMs(seed, room.currentQ);
    const reaction = elapsed - greenAt;
    if (reaction < -80) return commit(-200); // faux départ
    if (reaction < 80) return { error: 'Réaction impossible.', status: 409 };
    const points = Math.max(50, Math.round(1000 - Math.max(0, reaction - 150) * 1.4));
    return commit(points);
  }

  return { error: 'Mode non arcade.', status: 400 };
}
