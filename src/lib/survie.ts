// Blind Test Survie : règles partagées client + serveur.
// Débutant : survie par points, 5 manches sans élimination puis le
// dernier en points est éliminé toutes les 3 manches.
// Habitué : 3 vies, erreur ou pas de réponse = -1 vie.
// Légende : 1 erreur ou pas de réponse = élimination, aucun joker.
// Le serveur applique les éliminations à la révélation, une seule
// fois par manche ; les éliminés restent spectateurs.
import { Room, SurvieDifficulty, SurviePlayerState, SurvieState } from '../types';

export const SURVIE_DIFFICULTIES: {
  id: SurvieDifficulty; name: string; emoji: string; desc: string; jokers: boolean;
}[] = [
  {
    id: 'debutant', name: 'Débutant', emoji: '🌱', jokers: true,
    desc: 'Survie par points : 5 manches tranquilles, puis le dernier au classement est éliminé toutes les 3 manches. Jokers autorisés.',
  },
  {
    id: 'habitue', name: 'Habitué', emoji: '❤️', jokers: true,
    desc: '3 vies en cœurs : une erreur ou pas de réponse coûte une vie. À 0 vie, tu deviens spectateur. Jokers autorisés.',
  },
  {
    id: 'legende', name: 'Légende', emoji: '👑', jokers: false,
    desc: 'Une seule erreur, ou pas de réponse, et tu es éliminé. Aucun joker, sans exception. Jouable tout seul.',
  },
];

export function isSurvieDifficulty(value: unknown): value is SurvieDifficulty {
  return value === 'debutant' || value === 'habitue' || value === 'legende';
}

export function survieDifficultyLabel(difficulty?: SurvieDifficulty): string {
  return SURVIE_DIFFICULTIES.find((d) => d.id === difficulty)?.name || 'Habitué';
}

export const SURVIE_MIN_PLAYERS = 3;

/** Légende est jouable tout seul ; Débutant/Habitué restent à 3 minimum. */
export function survieMinPlayers(difficulty?: SurvieDifficulty): number {
  return difficulty === 'legende' ? 1 : SURVIE_MIN_PLAYERS;
}

/** Partie Légende commencée avec un seul joueur. */
export function isSurvieSolo(room: Room): boolean {
  return room.gameType === 'blind_survie'
    && room.survieDifficulty === 'legende'
    && (room.survie ? room.survie.startedPlayerIds.length === 1
      : Object.keys(room.players || {}).length === 1);
}
export const SURVIE_DEBUTANT_GRACE_ROUNDS = 5;
export const SURVIE_DEBUTANT_ELIM_EVERY = 3;

export function initSurvieState(room: Room): SurvieState {
  const difficulty = isSurvieDifficulty(room.survieDifficulty) ? room.survieDifficulty : 'habitue';
  room.survieDifficulty = difficulty;
  const startedPlayerIds = Object.keys(room.players || {});
  const players: Record<string, SurviePlayerState> = {};
  for (const id of startedPlayerIds) {
    players[id] = {
      alive: true,
      ...(difficulty === 'habitue' ? { lives: 3 } : {}),
      survivedRounds: 0,
      correctCount: 0,
    };
  }
  room.survie = {
    difficulty,
    players,
    startedPlayerIds,
    lastAppliedRound: -1,
    lastEliminated: [],
    lastLifeLost: [],
    lastShieldSaved: [],
    finished: false,
  };
  return room.survie;
}

export function survieAliveIds(room: Room): string[] {
  if (!room.survie) return Object.keys(room.players || {});
  return room.survie.startedPlayerIds.filter((id) => room.survie!.players[id]?.alive);
}

export const SURVIE_REVEAL_FLASH_MS = 1800;

/** Tous les joueurs encore en vie ont répondu (spectateurs exclus). */
export function survieAllAliveAnswered(room: Room): boolean {
  if (room.gameType !== 'blind_survie' || !room.survie || room.phase !== 'music') return false;
  const alive = survieAliveIds(room);
  return alive.length > 0 && alive.every((id) => !!room.answers?.[room.currentQ]?.[id]);
}

export function isSurvieAlive(room: Room, playerId: string): boolean {
  if (room.gameType !== 'blind_survie' || !room.survie) return true;
  return !!room.survie.players[playerId]?.alive;
}

/** Manche (0-indexée) où une élimination Débutant est programmée. */
export function survieDebutantEliminationRound(round: number): boolean {
  const played = round + 1;
  return played > SURVIE_DEBUTANT_GRACE_ROUNDS
    && (played - SURVIE_DEBUTANT_GRACE_ROUNDS) % SURVIE_DEBUTANT_ELIM_EVERY === 0;
}

export interface SurvieShieldHooks {
  /** Le bouclier armé peut-il sauver ce joueur sur cette manche ? */
  shieldArmed: (playerId: string, round: number) => boolean;
  /** Consomme le bouclier (une seule fois). */
  consumeShield: (playerId: string, round: number) => void;
}

const NO_SHIELD: SurvieShieldHooks = { shieldArmed: () => false, consumeShield: () => {} };

function correctCountUpTo(room: Room, playerId: string, round: number): number {
  let count = 0;
  for (let i = 0; i <= round; i++) {
    const q = room.questions[i];
    const a = room.answers?.[i]?.[playerId];
    if (q && a && a.choice === q.answer) count++;
  }
  return count;
}

/**
 * Applique les conséquences de la manche révélée, une seule fois.
 * À appeler côté serveur quand la manche passe en révélation.
 * Retourne true si l'état a changé.
 */
export function applySurvieReveal(
  room: Room,
  round: number,
  hooks: SurvieShieldHooks = NO_SHIELD,
): boolean {
  if (room.gameType !== 'blind_survie' || !room.survie) return false;
  const state = room.survie;
  if (state.finished || round <= state.lastAppliedRound) return false;
  const q = room.questions[round];
  if (!q) return false;
  state.lastAppliedRound = round;
  state.lastEliminated = [];
  state.lastLifeLost = [];
  state.lastShieldSaved = [];

  const aliveBefore = survieAliveIds(room);
  const answers = room.answers?.[round] || {};
  const isCorrect = (id: string) => {
    const a = answers[id];
    return !!a && a.choice === q.answer;
  };

  for (const id of aliveBefore) {
    const ps = state.players[id];
    if (isCorrect(id)) ps.correctCount = correctCountUpTo(room, id, round);
  }

  const eliminate = (id: string) => {
    const ps = state.players[id];
    if (!ps || !ps.alive) return;
    ps.alive = false;
    ps.eliminatedRound = round;
    state.lastEliminated.push(id);
  };
  const shieldSaves = (id: string): boolean => {
    if (state.difficulty === 'legende') return false;
    if (!hooks.shieldArmed(id, round)) return false;
    hooks.consumeShield(id, round);
    state.players[id].shieldSaved = true;
    state.lastShieldSaved.push(id);
    return true;
  };

  if (state.difficulty === 'habitue' || state.difficulty === 'legende') {
    for (const id of aliveBefore) {
      if (isCorrect(id)) continue;
      if (shieldSaves(id)) continue;
      if (state.difficulty === 'legende') {
        eliminate(id);
      } else {
        const ps = state.players[id];
        ps.lives = Math.max(0, (ps.lives ?? 3) - 1);
        state.lastLifeLost.push(id);
        if (ps.lives <= 0) eliminate(id);
      }
    }
  } else if (survieDebutantEliminationRound(round) && aliveBefore.length > 1) {
    // Dernier en points ; égalité : le plus lent sur la dernière
    // manche (pas de réponse = le plus lent), puis le moins de
    // bonnes réponses, puis l'ordre de départ pour rester stable.
    const ranked = [...aliveBefore].sort((a, b) => {
      const scoreDiff = (room.scores?.[a] || 0) - (room.scores?.[b] || 0);
      if (scoreDiff !== 0) return scoreDiff;
      const timeA = answers[a]?.time ?? Number.POSITIVE_INFINITY;
      const timeB = answers[b]?.time ?? Number.POSITIVE_INFINITY;
      if (timeA !== timeB) return timeB - timeA;
      const correctDiff = correctCountUpTo(room, a, round) - correctCountUpTo(room, b, round);
      if (correctDiff !== 0) return correctDiff;
      return state.startedPlayerIds.indexOf(b) - state.startedPlayerIds.indexOf(a);
    });
    const target = ranked[0];
    if (target && !shieldSaves(target)) eliminate(target);
  }

  // Manches survécues : encore en vie après la manche, ou éliminé
  // sur cette manche (il l'a jouée).
  for (const id of aliveBefore) {
    state.players[id].survivedRounds = round + 1;
  }

  const aliveAfter = survieAliveIds(room);
  // Solo Légende : on continue tant que le joueur répond juste ;
  // la partie se termine à sa première erreur (0 en vie), pas dès
  // qu'il est le seul en vie. À plusieurs, dernier survivant = fin.
  const solo = state.startedPlayerIds.length === 1;
  if (solo ? aliveAfter.length === 0 : aliveAfter.length <= 1) {
    state.finished = true;
    let winnerId = aliveAfter[0];
    if (!winnerId) {
      // Tous éliminés la même manche : meilleur score de la manche,
      // puis rapidité, puis score total.
      const candidates = aliveBefore.length ? aliveBefore : state.startedPlayerIds;
      winnerId = [...candidates].sort((a, b) => {
        const pa = answers[a]?.points || 0;
        const pb = answers[b]?.points || 0;
        if (pb !== pa) return pb - pa;
        const ta = answers[a]?.time ?? Number.POSITIVE_INFINITY;
        const tb = answers[b]?.time ?? Number.POSITIVE_INFINITY;
        if (ta !== tb) return ta - tb;
        return (room.scores?.[b] || 0) - (room.scores?.[a] || 0);
      })[0];
    }
    state.winnerId = winnerId;
    assignSurvieRanks(room);
  } else if (round + 1 >= room.questions.length) {
    // Playlist épuisée sans dernier survivant (exceptionnel, 150
    // titres) : le meilleur score parmi les survivants gagne.
    state.finished = true;
    state.winnerId = [...aliveAfter].sort(
      (a, b) => (room.scores?.[b] || 0) - (room.scores?.[a] || 0),
    )[0];
    assignSurvieRanks(room);
  }
  return true;
}

/** Rangs finaux : gagnant 1, puis ordre d'élimination inverse. */
export function assignSurvieRanks(room: Room): void {
  const state = room.survie;
  if (!state) return;
  const ids = state.startedPlayerIds.filter((id) => state.players[id] && !state.players[id].spectator);
  const ordered = [...ids].sort((a, b) => {
    if (a === state.winnerId) return -1;
    if (b === state.winnerId) return 1;
    const pa = state.players[a];
    const pb = state.players[b];
    if (pa.alive !== pb.alive) return pa.alive ? -1 : 1;
    const ea = pa.eliminatedRound ?? -1;
    const eb = pb.eliminatedRound ?? -1;
    if (eb !== ea) return eb - ea;
    return (room.scores?.[b] || 0) - (room.scores?.[a] || 0);
  });
  ordered.forEach((id, i) => { state.players[id].rank = i + 1; });
}

/** Classement d'affichage : survivants d'abord (par score), puis éliminés. */
export function survieRanking(room: Room): string[] {
  const state = room.survie;
  const ids = Object.keys(room.players || {});
  if (!state) {
    return ids.sort((a, b) => (room.scores?.[b] || 0) - (room.scores?.[a] || 0));
  }
  return ids.sort((a, b) => {
    const pa = state.players[a];
    const pb = state.players[b];
    const rankA = pa?.rank ?? Number.POSITIVE_INFINITY;
    const rankB = pb?.rank ?? Number.POSITIVE_INFINITY;
    if (state.finished && rankA !== rankB) return rankA - rankB;
    const aliveA = pa?.alive ? 0 : 1;
    const aliveB = pb?.alive ? 0 : 1;
    if (aliveA !== aliveB) return aliveA - aliveB;
    const ea = pa?.eliminatedRound ?? -1;
    const eb = pb?.eliminatedRound ?? -1;
    if (eb !== ea) return eb - ea;
    return (room.scores?.[b] || 0) - (room.scores?.[a] || 0);
  });
}

export function survieHearts(lives?: number): string {
  const n = Math.max(0, Math.min(3, lives ?? 0));
  return '❤️'.repeat(n) + '🖤'.repeat(3 - n);
}

export function survieStatusLabel(room: Room, playerId: string): string {
  const state = room.survie;
  const ps = state?.players[playerId];
  if (!state || !ps) return '';
  if (ps.spectator) return '👀 Spectateur';
  if (!ps.alive) {
    if (isSurvieSolo(room)) return '👑 Solo Légende terminé';
    return state.winnerId === playerId ? '👑 Dernier survivant' : '💀 Éliminé · spectateur';
  }
  if (state.difficulty === 'habitue') return survieHearts(ps.lives);
  if (state.difficulty === 'legende') return '👑 En vie · 1 erreur = éliminé';
  return '🌱 En vie';
}
