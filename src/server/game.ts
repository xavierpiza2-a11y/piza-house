import { GameType, Room } from '../types';

// Durées par mode (miroir de src/lib/constants.ts, côté serveur = source de vérité)
export const GAME_TIMERS: Record<GameType, number> = {
  blindtest: 20,
  quiz: 20,
  speed: 5,
  survie: 15,
  intrus: 20,
  blitz: 12,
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
  let base = Math.max(50, Math.round(1000 * (left / maxTime)));
  if (room.gameType === 'speed') {
    base *= 2;
  } else if (room.gameType === 'blitz') {
    const streak = playerStreak(room, playerId, room.currentQ);
    base *= streak >= 3 ? 3 : streak >= 1 ? 2 : 1;
  }
  return base;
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
    const { hostTokenHash: _ignored, ...rest } = room as unknown as Record<string, unknown>;
    return rest as T;
  }
  const { hostTokenHash: _ignored, ...rest } = room;
  const upTo = revealedUpTo(room);
  return {
    ...rest,
    questions: room.questions.map((q, i) => (i <= upTo ? q : { ...q, answer: -1 })),
  } as T;
}
