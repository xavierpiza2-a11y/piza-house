import { GameType, isBingoType, isNumberGameType, JokerId, Room, RoomFinish } from '../types';
import { cleanEquippedCosmetics, cleanJokersUsed, MAX_JOKERS_PER_GAME } from '../lib/shop';
import { audioSyncPending, effectiveMusicStartedAt } from '../lib/audioSync';
import {
  BINGO_FIRST_BONUS,
  BINGO_POINTS,
  BINGO_PRESETS,
  bingoChallengeForRound,
  bingoSpeedBonus,
  BingoMilestoneKind,
  cellLabel,
  cellMatchesQuestion,
  completedGameLines,
  completedLines,
  generateDrawOrder,
  generateGrid,
  generateLotoCard,
  generateNumberGrid,
  gridSignature,
  isCartonPlein,
  lotoCardsPerPlayer,
  normalizeLotoCardsPerPlayer,
  normalizeOriginalDrawIntervalSec,
  numberGameMax,
  ORIGINAL_DRAW_INTERVAL_DEFAULT_SEC,
  ORIGINAL_DRAW_INTERVAL_MAX_SEC,
  ORIGINAL_DRAW_INTERVAL_MIN_SEC,
  originalDrawIntervalSec,
} from '../lib/bingo';
import { normalizeLotoVoiceId } from '../lib/lotoVoices';

// Durées par mode (miroir de src/lib/constants.ts, côté serveur = source de vérité)
export const GAME_TIMERS: Record<GameType, number> = {
  blindtest: 15,
  blind_survie: 15,
  bingo_express: 30,
  bingo_classique: 30,
  bingo_defi: 30,
  bingo_original: 10,
  loto_traditionnel: 10,
  echelle_piza: 90,
  frenzy: 30,
  quiz: 20,
  catch: 30,
  memory: 45,
  reflex: 9,
};

export function answerTime(gameType?: GameType): number {
  return (gameType && GAME_TIMERS[gameType]) || 15;
}

// Joker temps : +5 s personnelles sur la manche en cours.
export const TIME_JOKER_BONUS_SEC = 5;
// Grâce réseau historique après la deadline (réponse / tap bingo).
export const ANSWER_GRACE_SEC = 2;

// Manche protégée par le bouclier de série, si elle a déjà servi.
// L'état interne fait foi (le champ public n'est publié qu'à la
// révélation pour ne pas révéler qu'une réponse était mauvaise).
export function shieldProtectedRound(room: Room, playerId: string): number | undefined {
  return (
    room.shopInternal?.players?.[playerId]?.shieldProtectedRound ??
    room.players?.[playerId]?.jokerState?.shieldRound
  );
}

// Série de bonnes réponses consécutives avant la manche `uptoRound`.
// La manche protégée par le bouclier est sautée : elle n'incrémente
// pas la série et ne la casse pas (points de la manche = 0 quand même).
export function playerStreak(room: Room, playerId: string, uptoRound: number): number {
  const protectedRound = shieldProtectedRound(room, playerId);
  let streak = 0;
  for (let i = 0; i < uptoRound; i++) {
    const q = room.questions[i];
    const ans = room.answers?.[i]?.[playerId];
    if (ans && q && ans.choice === q.answer) streak++;
    else if (i === protectedRound && ans) continue;
    else streak = 0;
  }
  return streak;
}

// Points calculés côté serveur uniquement (même barème qu'avant côté client).
// Joker temps sur cette manche : barème calculé sur la durée étendue
// (+5 s) pour ce joueur, jamais de points négatifs.
export function computePoints(room: Room, playerId: string, choice: number, elapsedSec: number): number {
  const q = room.questions[room.currentQ];
  if (!q || choice !== q.answer) return 0;
  const extended = room.players?.[playerId]?.jokerState?.timeRound === room.currentQ;
  const maxTime = answerTime(room.gameType) + (extended ? TIME_JOKER_BONUS_SEC : 0);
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

// ── Raison de fin et partie comptabilisée ──
// Le serveur seul marque la fin. Une partie ne compte dans les
// statistiques de parties/victoires/événements que si elle va à sa
// vraie fin : toutes les manches révélées pour Blind Test et bingos
// musicaux, carton plein pour le Bingo Original. Un arrêt hôte avant,
// même à la dernière manche en cours, conserve les actions réelles
// mais ne compte pas comme partie jouée.
export function roomProgress(room: Room, phase: Room['phase'] = room.phase): number {
  const total = Array.isArray(room.questions) ? room.questions.length : 0;
  if (isNumberGameType(room.gameType)) {
    return Math.min(total, room.bingo?.drawnNumbers?.length || 0);
  }
  if (isBingoType(room.gameType) && room.bingoInternal?.revealedRounds?.length) {
    return Math.min(total, new Set(room.bingoInternal.revealedRounds).size);
  }
  if (phase === 'reveal') return Math.min(total, room.currentQ + 1);
  if (phase === 'interlude') return Math.min(total, (room.interludeRound ?? room.currentQ) + 1);
  if (phase === 'scores') return Math.min(total, room.currentQ + 1);
  return Math.min(total, Math.max(0, room.currentQ));
}

function hasOriginalCarton(room: Room): boolean {
  return Object.values(room.bingo?.milestones || {}).some((m) => !!m.carton)
    || (!!room.bingo?.stageStop && room.bingo.stageStop.nextStage === null
      && room.bingo.stageStop.completedStages.includes(3));
}

export function cleanRoomFinish(room: Room): RoomFinish | undefined {
  const f = room.finish as RoomFinish | undefined;
  const total = Array.isArray(room.questions) ? room.questions.length : 0;
  if (!f || !['natural', 'host_stopped'].includes(f.reason)) return undefined;
  return {
    reason: f.reason,
    completed: !!f.completed,
    progress: Math.min(total, Math.max(0, Math.floor(Number(f.progress) || 0))),
    total,
    unit: isNumberGameType(room.gameType) ? 'numbers' : 'rounds',
    finishedAt: Number(f.finishedAt) || Date.now(),
  };
}

/** Fin effective, y compris salles héritées sans marqueur. */
export function roomFinish(room: Room): RoomFinish | null {
  if (room.phase !== 'scores') return null;
  const marked = cleanRoomFinish(room);
  if (marked) return marked;
  const total = Array.isArray(room.questions) ? room.questions.length : 0;
  if (isNumberGameType(room.gameType)) {
    const carton = hasOriginalCarton(room);
    return {
      reason: carton ? 'natural' : 'host_stopped',
      completed: carton,
      progress: roomProgress(room),
      total,
      unit: 'numbers',
      finishedAt: Date.now(),
    };
  }
  const completed = total > 0 && room.currentQ >= total - 1;
  return {
    reason: completed ? 'natural' : 'host_stopped',
    completed,
    progress: completed ? total : roomProgress(room),
    total,
    unit: 'rounds',
    finishedAt: Date.now(),
  };
}

export function markRoomFinished(
  room: Room,
  reason: RoomFinish['reason'],
  options: { completed?: boolean; progress?: number; now?: number } = {}
): RoomFinish {
  const total = Array.isArray(room.questions) ? room.questions.length : 0;
  const completed = options.completed ?? (
    isNumberGameType(room.gameType)
      ? hasOriginalCarton(room)
      : total > 0 && roomProgress(room, 'reveal') >= total
  );
  room.finish = {
    reason: completed ? 'natural' : reason,
    completed,
    progress: Math.min(total, Math.max(0, Math.floor(options.progress ?? roomProgress(room)))),
    total,
    unit: isNumberGameType(room.gameType) ? 'numbers' : 'rounds',
    finishedAt: options.now ?? Date.now(),
  };
  return room.finish;
}

// Copie de la salle sans les bonnes réponses des manches non révélées,
// sans le hash du jeton d'hôte. answer = -1 tant que non révélée.
// Manche courante non révélée : URL et choix restent (il faut jouer),
// mais le titre est masqué. Manches futures : titre, URL et choix sont
// retirés pour ne pas permettre de préparer les réponses à l'avance.
export function sanitizeRoomForClient<T>(input: T): T {
  if (!input || typeof input !== 'object') return input;
  const room = input as unknown as Room;
  const {
    hostTokenHash: _ignored,
    // Anciens champs du module retiré, présents dans d'anciennes
    // données de test : jamais diffusés aux clients.
    presenceSessionId: _legacyPresenceSession,
    presenceVisible: _legacyPresenceVisible,
    hostDisplayName: _legacyHostDisplayName,
    hostAvatar: _legacyHostAvatar,
    packOwnerUid: _o,
    bingoInternal: _b,
    usedCommentKeys: _u,
    shopInternal: _s,
    echelleInternal: _e,
    rewardsApplied: _r,
    // Ancien déclencheur soundboard persisté : jamais exposé, sinon
    // chaque ancien client le rejoue sur son téléphone.
    sfxTrigger: _sfx,
    realtimeVersion: _realtimeVersion,
    ...rest
  } = room as unknown as Record<string, unknown>;
  if (!Array.isArray(room.questions)) {
    return { ...rest, jokersEnabled: room.jokersEnabled !== false } as T;
  }
  const upTo = revealedUpTo(room);
  // Joueurs publics : cosmétiques nettoyés, jokerUsed et état public OK,
  // mais jamais l'indice éliminé, et pas de shieldRound avant la
  // révélation de la manche protégée (il révélerait la mauvaise réponse).
  const players = room.players
    ? Object.fromEntries(
        Object.entries(room.players).map(([playerId, player]) => {
          const { hintEliminated: _hint, shieldRound, ...jokerState } = player.jokerState || {};
          const publicState = {
            ...jokerState,
            ...(shieldRound !== undefined && shieldRound <= upTo ? { shieldRound } : {}),
          };
          return [
            playerId,
            {
              ...player,
              cosmetics: cleanEquippedCosmetics(player.cosmetics),
              jokersUsed: cleanJokersUsed(player.jokersUsed, player.jokerUsed),
              ...(player.jokerUsed !== undefined ? { jokerUsed: player.jokerUsed } : {}),
              ...(Object.keys(publicState).length ? { jokerState: publicState } : { jokerState: undefined }),
            },
          ];
        })
      )
    : room.players;
  // Réponses non révélées : présence seulement. Choix et points sont
  // masqués (les points révéleraient la bonne réponse), et le score
  // public exclut les points de la manche en cours jusqu'à révélation.
  const answers = room.answers
    ? Object.fromEntries(Object.entries(room.answers).map(([roundKey, byPlayer]) => {
        const round = Number(roundKey);
        if (!Number.isInteger(round) || round <= upTo || !byPlayer) return [roundKey, byPlayer];
        return [roundKey, Object.fromEntries(Object.entries(byPlayer).map(([playerId, answer]) => [
          playerId,
          { ...answer, choice: -1, points: 0 },
        ]))];
      }))
    : room.answers;
  const scores = { ...(room.scores || {}) };
  if (room.answers) {
    for (const [roundKey, byPlayer] of Object.entries(room.answers)) {
      const round = Number(roundKey);
      if (!Number.isInteger(round) || round <= upTo || !byPlayer) continue;
      for (const [playerId, answer] of Object.entries(byPlayer)) {
        scores[playerId] = (scores[playerId] || 0) - (answer?.points || 0);
      }
    }
  }
  const bingo = room.bingo && !isNumberGameType(room.gameType)
    ? {
        ...room.bingo,
        attempts: Object.fromEntries(Object.entries(room.bingo.attempts || {}).map(([roundKey, byPlayer]) => {
          const round = Number(roundKey);
          if (!Number.isInteger(round) || round <= upTo || !byPlayer) return [roundKey, byPlayer];
          return [roundKey, Object.fromEntries(Object.entries(byPlayer).map(([playerId, attempt]) => [
            playerId,
            { cellId: null, ts: attempt.ts, masked: true },
          ]))];
        })),
      }
    : room.bingo;
  return {
    ...rest,
    jokersEnabled: room.jokersEnabled !== false,
    players,
    answers,
    scores,
    ...(bingo ? { bingo } : {}),
    questions: room.questions.map((q, i) => {
      if (i <= upTo) return q;
      // Compte à rebours de départ : même les choix de la première
      // manche restent masqués jusqu'au GO (l'URL reste pour le
      // préchargement audio de l'hôte, titre et réponse masqués).
      if (room.phase === 'countdown' && i === room.currentQ) {
        return { ...q, title: '', choices: [], answer: -1 };
      }
      if (i === room.currentQ) return { ...q, title: '', answer: -1 };
      return { ...q, title: '', url: '', choices: [], answer: -1 };
    }),
  } as T;
}

// ── Jokers boutique ──
// Jusqu'à 3 jokers par joueur et par partie, de types différents
// (le double armé compte comme utilisé, une seule fois). L'authentification et l'inventaire
// sont vérifiés par la route ; ici on valide le jeu, la phase et l'état
// de la manche, puis on applique l'effet. L'état privé (indice éliminé,
// bouclier) vit dans shopInternal, jamais diffusé aux autres joueurs.

export type JokerActivationResult =
  | { ok: true; jokerId: JokerId; jokersUsed: JokerId[]; jokersRemaining: number; hintEliminated?: number; timeBonusUntil?: number; points?: number; cellId?: string; echelleHint?: string }
  | { error: string; status: number };

function shopPlayer(room: Room, playerId: string) {
  if (!room.shopInternal) room.shopInternal = { players: {} };
  if (!room.shopInternal.players[playerId]) room.shopInternal.players[playerId] = {};
  return room.shopInternal.players[playerId];
}

export function resetRoomShopState(room: Room): void {
  room.shopInternal = { players: {} };
  room.rewardsApplied = {};
  for (const player of Object.values(room.players || {})) {
    player.jokersUsed = [];
    player.jokerUsed = null;
    player.jokerState = undefined;
  }
}

export function hasPlayedCurrentRound(room: Room, playerId: string): boolean {
  if (isBingoType(room.gameType) && !isNumberGameType(room.gameType)) {
    return !!room.bingo?.attempts?.[String(room.currentQ)]?.[playerId];
  }
  return !!room.answers?.[room.currentQ]?.[playerId];
}

// Deadline normale de la manche (compteur synchronisé sur l'audio).
export function roundDeadline(room: Room, now: number): number {
  return effectiveMusicStartedAt(room, now) + answerTime(room.gameType) * 1000;
}

// Extension temps encore en cours pour un joueur qui n'a pas joué :
// la révélation doit attendre cette borne (max +5 s après la deadline).
export function pendingTimeExtensionUntil(room: Room, now: number): number | null {
  if (room.phase !== 'music') return null;
  let until: number | null = null;
  for (const player of Object.values(room.players || {})) {
    const state = player.jokerState;
    if (state?.timeRound !== room.currentQ || !state.timeBonusUntil) continue;
    if (state.timeBonusUntil <= now) continue;
    if (hasPlayedCurrentRound(room, player.id)) continue;
    until = Math.max(until || 0, state.timeBonusUntil);
  }
  return until;
}

// Décalage d'horloge de manche (pause hôte, audio audible) : les
// deadlines personnelles suivent le même décalage.
export function shiftTimeBonuses(room: Room, deltaMs: number): void {
  if (!deltaMs) return;
  for (const player of Object.values(room.players || {})) {
    const state = player.jokerState;
    if (state?.timeRound === room.currentQ && state.timeBonusUntil) {
      state.timeBonusUntil += deltaMs;
    }
  }
}

const isMusicalBingo = (room: Room) => isBingoType(room.gameType) && !isNumberGameType(room.gameType);

// Tampon hors révélation (rattrapage) : case + étapes éventuelles,
// bonus premier si personne ne l'a encore pris, jamais de rapidité.
// Le serveur seul décide : la case doit être non tamponnée.
function stampCellWithMilestones(
  room: Room,
  playerId: string,
  cell: { id: string; stamped: boolean },
  now: number,
  announceRound: number
): number {
  cell.stamped = true;
  let points = BINGO_POINTS.cell;
  const firstMilestones = ensureFirstMilestones(room);
  const milestones = room.bingo!.milestones[playerId] || (room.bingo!.milestones[playerId] = {});
  const lines = completedLines(room.bingo!.grids[playerId] || [], room.bingo!.size);
  let firstBonusTotal = 0;
  const award = (kind: BingoMilestone) => {
    milestones[kind] = true;
    let firstBonus = 0;
    if (!firstMilestones[kind]?.length) {
      firstMilestones[kind] = [playerId];
      firstBonus = BINGO_FIRST_BONUS[kind];
      firstBonusTotal += firstBonus;
    }
    points += BINGO_POINTS[kind] + firstBonus;
    room.bingo!.announcements.push({
      round: announceRound, playerId, kind,
      points: BINGO_POINTS[kind] + firstBonus,
      ...(firstBonus ? { firstBonus } : {}),
      ts: now,
    });
  };
  if (lines >= 1 && !milestones.quine) award('quine');
  if (lines >= 2 && !milestones.double) award('double');
  if (isCartonPlein(room.bingo!.grids[playerId] || []) && !milestones.carton) award('carton');
  addBingoBonusTotals(room, playerId, 0, firstBonusTotal);
  if (!room.scores) room.scores = {};
  room.scores[playerId] = (room.scores[playerId] || 0) + points;
  return points;
}

export function activateJoker(
  room: Room,
  playerId: string,
  jokerId: JokerId,
  now: number,
  claimId?: string,
  cellId?: string
): JokerActivationResult {
  if (room.jokersEnabled === false) {
    return { error: "Les jokers sont désactivés pour cette partie.", status: 409 };
  }
  const player = room.players?.[playerId];
  if (!player) return { error: 'Joueur inconnu dans cette salle.', status: 403 };
  const alreadyUsed = cleanJokersUsed(player.jokersUsed, player.jokerUsed);
  if (alreadyUsed.includes(jokerId)) {
    return { error: 'Ce type de joker a déjà été utilisé dans cette partie : choisis-en un autre.', status: 409 };
  }
  if (alreadyUsed.length >= MAX_JOKERS_PER_GAME) {
    return { error: 'Maximum 3 jokers par partie : tu as déjà utilisé tes 3 jokers.', status: 409 };
  }
  if (room.phase === 'scores') return { error: 'La partie est terminée.', status: 409 };
  // Blind Test Survie Légende : aucun joker, sans exception, refus serveur.
  if (room.gameType === 'blind_survie' && room.survieDifficulty === 'legende') {
    return { error: 'En difficulté Légende, aucun joker n’est autorisé.', status: 400 };
  }
  // Éliminé spectateur : il regarde, il ne joue plus de joker.
  if (room.gameType === 'blind_survie' && room.survie && !room.survie.players[playerId]?.alive) {
    return { error: 'Tu es éliminé : tu es spectateur pour le reste de la partie.', status: 409 };
  }
  if (isNumberGameType(room.gameType) && jokerId !== 'double') {
    return {
      error: room.gameType === 'loto_traditionnel' ? 'Au Loto traditionnel, seul le joker Étoiles doublées est utilisable.' : 'Dans le Bingo Original, seul le joker Étoiles doublées est utilisable.',
      status: 400,
    };
  }

  const deadline = roundDeadline(room, now);
  const inMusicBeforeDeadline = () =>
    room.phase === 'music' && now <= deadline + ANSWER_GRACE_SEC * 1000;

  let hintEliminated: number | undefined;
  let timeBonusUntil: number | undefined;
  let jokerPoints: number | undefined;
  let echelleHint: string | undefined;

  switch (jokerId) {
    case 'hint': {
      if (room.gameType !== 'blindtest' && room.gameType !== 'blind_survie') {
        return { error: "L'indice n'est utilisable qu'au Blind Test et au Blind Test Survie.", status: 400 };
      }
      if (room.phase !== 'music') return { error: "L'indice s'utilise pendant la manche.", status: 409 };
      if (hasPlayedCurrentRound(room, playerId)) {
        return { error: 'Tu as déjà répondu sur cette manche.', status: 409 };
      }
      if (!inMusicBeforeDeadline()) return { error: 'Temps écoulé pour cette manche.', status: 409 };
      const q = room.questions[room.currentQ];
      const wrong = (q?.choices || []).map((_, i) => i).filter((i) => i !== q.answer);
      if (!q || !wrong.length) return { error: 'Indice impossible sur cette manche.', status: 409 };
      hintEliminated = wrong[Math.floor(Math.random() * wrong.length)];
      const internal = shopPlayer(room, playerId);
      internal.hintRound = room.currentQ;
      internal.hintEliminated = hintEliminated;
      player.jokerState = { ...(player.jokerState || {}), hintRound: room.currentQ };
      break;
    }
    case 'time': {
      if (room.gameType !== 'blindtest' && room.gameType !== 'blind_survie' && !isMusicalBingo(room)) {
        return { error: "Le joker temps n'est utilisable qu'au Blind Test, au Blind Test Survie et aux bingos musicaux.", status: 400 };
      }
      if (room.phase !== 'music') return { error: "Le joker temps s'utilise pendant la manche.", status: 409 };
      if (hasPlayedCurrentRound(room, playerId)) {
        return { error: 'Tu as déjà joué sur cette manche.', status: 409 };
      }
      if (!inMusicBeforeDeadline()) return { error: 'Temps écoulé pour cette manche.', status: 409 };
      timeBonusUntil = deadline + TIME_JOKER_BONUS_SEC * 1000;
      shopPlayer(room, playerId);
      player.jokerState = { ...(player.jokerState || {}), timeRound: room.currentQ, timeBonusUntil };
      break;
    }
    case 'second': {
      if (!isMusicalBingo(room)) {
        return { error: "La seconde chance n'est utilisable qu'aux bingos musicaux.", status: 400 };
      }
      if (room.phase !== 'music') {
        return { error: "La seconde chance s'utilise pendant la manche, avant la révélation.", status: 409 };
      }
      if (!inMusicBeforeDeadline()) return { error: 'Temps écoulé pour cette manche.', status: 409 };
      const internal = shopPlayer(room, playerId);
      internal.secondArmedRound = room.currentQ;
      internal.secondConsumedRound = undefined;
      player.jokerState = { ...(player.jokerState || {}), secondRound: room.currentQ };
      break;
    }
    case 'catchup': {
      // Rattrapage : tamponner la case oubliée de la manche révélée,
      // pendant la révélation / l'interlude ou la manche suivante.
      // Points de case (+ étapes) sans bonus rapidité, validé serveur :
      // la case doit correspondre au titre révélé et être non tamponnée.
      if (!isMusicalBingo(room) || !room.bingo || !room.bingoInternal) {
        return { error: "Le rattrapage n'est utilisable qu'aux bingos musicaux.", status: 400 };
      }
      const missedRound =
        room.phase === 'reveal' ? room.currentQ
        : room.phase === 'interlude' ? (room.interludeRound ?? room.currentQ)
        : room.phase === 'music' ? room.currentQ - 1
        : -1;
      if (missedRound < 0 || !room.bingoInternal.revealedRounds.includes(missedRound)) {
        return { error: 'Le rattrapage s’utilise à la révélation ou à la manche suivante, sur un titre oublié.', status: 409 };
      }
      ensureBingoGrid(room, playerId);
      const grid = room.bingo.grids[playerId] || [];
      const cell = cellId ? grid.find((c) => c.id === cellId) : undefined;
      if (!cell || cell.kind === 'free') return { error: 'Choisis la case oubliée sur ta grille.', status: 400 };
      if (cell.stamped) return { error: 'Cette case est déjà tamponnée.', status: 409 };
      const matches = cellMatchesQuestion(
        cell.id, missedRound, room.questions,
        room.bingoInternal.cellQuestion[playerId] || {},
        room.bingoInternal.cellCategory[playerId] || {}
      );
      if (!matches) {
        return { error: 'Cette case ne correspond pas au titre révélé : rattrapage impossible.', status: 409 };
      }
      jokerPoints = stampCellWithMilestones(room, playerId, cell, now, room.currentQ);
      // Compatibilité XP/badges/série : la manche oubliée devient juste,
      // points ajoutés à ceux déjà éventuellement gagnés sur la manche.
      if (!room.answers) room.answers = {};
      if (!room.answers[missedRound]) room.answers[missedRound] = {};
      const prev = room.answers[missedRound][playerId];
      const q = room.questions[missedRound];
      room.answers[missedRound][playerId] = {
        choice: q ? q.answer : (prev?.choice ?? -1),
        points: (prev?.points || 0) + jokerPoints,
        time: prev?.time || 0,
        ts: prev?.ts || now,
      };
      const internal = shopPlayer(room, playerId);
      if (internal.souvenirCellId === cell.id) {
        internal.souvenirDone = true;
        player.jokerState = { ...(player.jokerState || {}), souvenirCellId: undefined };
      }
      break;
    }
    case 'regrid': {
      // Seconde grille : après une tentative posée, rouvre la grille
      // pour un nouvel essai sur la même manche, sans bonus rapidité.
      // Aucune fuite : le serveur ne dit pas si la tentative était juste.
      if (!isMusicalBingo(room)) {
        return { error: "La seconde grille n'est utilisable qu'aux bingos musicaux.", status: 400 };
      }
      if (room.phase !== 'music') {
        return { error: "La seconde grille s'utilise pendant la manche, avant la révélation.", status: 409 };
      }
      if (!hasPlayedCurrentRound(room, playerId)) {
        return { error: 'Pose d’abord une tentative : la seconde grille rouvre ta grille après une erreur.', status: 409 };
      }
      const state = player.jokerState;
      const personalDeadline =
        state?.timeRound === room.currentQ && state.timeBonusUntil
          ? Math.max(deadline, state.timeBonusUntil)
          : deadline;
      if (now > personalDeadline + ANSWER_GRACE_SEC * 1000) {
        return { error: 'Temps écoulé pour cette manche.', status: 409 };
      }
      const internal = shopPlayer(room, playerId);
      internal.regridArmedRound = room.currentQ;
      internal.regridConsumedRound = undefined;
      player.jokerState = { ...(player.jokerState || {}), regridRound: room.currentQ, regridConsumedRound: undefined };
      break;
    }
    case 'souvenir': {
      // Tampon souvenir : marque une case incertaine ; si un titre
      // correspondant sort à partir de maintenant, elle se tamponne
      // toute seule à la révélation (points sans rapidité). Jamais
      // rétroactif sur un titre déjà révélé.
      if (!isMusicalBingo(room) || !room.bingo || !room.bingoInternal) {
        return { error: "Le tampon souvenir n'est utilisable qu'aux bingos musicaux.", status: 400 };
      }
      ensureBingoGrid(room, playerId);
      const grid = room.bingo.grids[playerId] || [];
      const cell = cellId ? grid.find((c) => c.id === cellId) : undefined;
      if (!cell || cell.kind === 'free') return { error: 'Choisis la case à marquer sur ta grille.', status: 400 };
      if (cell.stamped) return { error: 'Cette case est déjà tamponnée.', status: 409 };
      const internal = shopPlayer(room, playerId);
      internal.souvenirCellId = cell.id;
      internal.souvenirDone = false;
      internal.souvenirFromRound = room.phase === 'music' ? room.currentQ : room.currentQ + 1;
      player.jokerState = { ...(player.jokerState || {}), souvenirCellId: cell.id };
      break;
    }
    case 'swap': {
      // Échange : une case non tamponnée contre un titre du réservoir
      // (pool de la playlist) pas encore joué et absent de la grille,
      // avant la moitié de la partie. Choix 100 % serveur.
      if (!isMusicalBingo(room) || !room.bingo || !room.bingoInternal) {
        return { error: "L'échange n'est utilisable qu'aux bingos musicaux.", status: 400 };
      }
      if (room.currentQ * 2 >= room.questions.length) {
        return { error: "L'échange s'utilise avant la moitié de la partie.", status: 409 };
      }
      ensureBingoGrid(room, playerId);
      const grid = room.bingo.grids[playerId] || [];
      const cell = cellId ? grid.find((c) => c.id === cellId) : undefined;
      if (!cell || cell.kind === 'free') return { error: 'Choisis la case à échanger sur ta grille.', status: 400 };
      if (cell.stamped) return { error: 'Cette case est déjà tamponnée : échange impossible.', status: 409 };
      const cellQuestion = room.bingoInternal.cellQuestion[playerId] || (room.bingoInternal.cellQuestion[playerId] = {});
      const cellCategory = room.bingoInternal.cellCategory[playerId] || (room.bingoInternal.cellCategory[playerId] = {});
      const onGrid = new Set(Object.values(cellQuestion));
      const labels = new Set(grid.filter((c) => c.id !== cell.id).map((c) => c.label));
      const candidates = room.questions
        .map((_q, i) => i)
        .filter((i) => i > revealedUpTo(room) && !(room.phase === 'music' && i === room.currentQ)
          && !onGrid.has(i) && !labels.has(cellLabel(room.questions[i]).label));
      if (!candidates.length) return { error: 'Aucun titre disponible dans le réservoir pour un échange.', status: 409 };
      const picked = candidates[Math.floor(Math.random() * candidates.length)];
      const { label, sublabel } = cellLabel(room.questions[picked]);
      cell.kind = 'track';
      cell.label = label;
      cell.sublabel = sublabel;
      cellQuestion[cell.id] = picked;
      delete cellCategory[cell.id];
      const internal = shopPlayer(room, playerId);
      if (internal.souvenirCellId === cell.id) {
        internal.souvenirDone = true;
        player.jokerState = { ...(player.jokerState || {}), souvenirCellId: undefined };
      }
      break;
    }
    case 'echelle_hint': case 'echelle_swap': case 'echelle_second': {
      if(room.gameType!=='echelle_piza'||!room.echelle) return {error:'Joker réservé à Échelle Piza.',status:400};
      if(playerId!==room.echelle.captainId) return {error:'Seul le capitaine peut utiliser ce joker.',status:403};
      if(room.echelle.stage!=='ranking') return {error:'Joker du capitaine pendant l’attribution.',status:409};
      if(jokerId==='echelle_second') room.echelle.secondChanceArmed=true;
      if(jokerId==='echelle_hint'){
        const target=cellId||''; const v=room.echelleInternal?.intensities[target];
        if(!v) return {error:'Choisis un joueur pour l’indice.',status:400};
        const max=room.echelle.maxIntensity||Object.keys(room.echelle.responses).length; const lowEnd=Math.max(1,Math.floor(max/3)); const midEnd=Math.max(lowEnd+1,Math.floor((2*max)/3)); echelleHint=v<=lowEnd?`1 à ${lowEnd}`:v<=midEnd?`${lowEnd+1} à ${midEnd}`:`${midEnd+1} à ${max}`;
        if(room.echelleInternal)room.echelleInternal.hint={playerId:target,range:echelleHint,round:room.currentQ};
      }
      shopPlayer(room,playerId);
      break;
    }
    case 'shield': {
      if (room.gameType !== 'blindtest' && room.gameType !== 'blind_survie' && !isMusicalBingo(room)) {
        return { error: "Le bouclier n'est utilisable qu'au Blind Test, au Blind Test Survie et aux bingos musicaux.", status: 400 };
      }
      const internal = shopPlayer(room, playerId);
      internal.shieldArmed = true;
      // Déjà répondu sur la manche en cours : le bouclier protège à
      // partir de la manche suivante, pas rétroactivement.
      internal.shieldFromRound =
        room.phase === 'lobby'
          ? 0
          : room.phase === 'music' && !hasPlayedCurrentRound(room, playerId)
            ? room.currentQ
            : room.currentQ + 1;
      player.jokerState = { ...(player.jokerState || {}) };
      break;
    }
    case 'double': {
      const internal = shopPlayer(room, playerId);
      internal.doubleArmed = true;
      player.jokerState = { ...(player.jokerState || {}), doubleArmed: true };
      break;
    }
  }

  player.jokersUsed = [...alreadyUsed, jokerId];
  player.jokerUsed = jokerId;
  if (claimId) shopPlayer(room, playerId).claimId = claimId;
  return {
    ok: true,
    jokerId,
    jokersUsed: player.jokersUsed,
    jokersRemaining: MAX_JOKERS_PER_GAME - player.jokersUsed.length,
    hintEliminated,
    timeBonusUntil,
    ...(jokerPoints !== undefined ? { points: jokerPoints } : {}),
    ...(cellId ? { cellId } : {}),
    ...(echelleHint ? { echelleHint } : {}),
  };
}

// Bouclier : la première mauvaise réponse / tentative incorrecte après
// activation est protégée (série préservée, manche à 0 point). Le champ
// public shieldRound est posé mais masqué par sanitizeRoomForClient
// jusqu'à la révélation de la manche.
export function markShieldProtection(
  room: Room,
  playerId: string,
  round: number,
  correct: boolean
): void {
  if (correct) return;
  const internal = room.shopInternal?.players?.[playerId];
  if (!internal?.shieldArmed) return;
  if (round < (internal.shieldFromRound ?? 0)) return;
  if (internal.shieldProtectedRound !== undefined) return;
  internal.shieldArmed = false;
  internal.shieldProtectedRound = round;
  const player = room.players?.[playerId];
  if (player) player.jokerState = { ...(player.jokerState || {}), shieldRound: round };
}

// État privé du joueur concerné (reconnexion) : indice de la manche
// courante uniquement, jamais celui d'une manche passée.
export function privateJokerState(room: Room, playerId: string) {
  const player = room.players?.[playerId];
  const internal = room.shopInternal?.players?.[playerId];
  const hintEliminated =
    internal?.hintRound === room.currentQ && room.phase === 'music'
      ? internal.hintEliminated
      : undefined;
  const jokersUsed = cleanJokersUsed(player?.jokersUsed, player?.jokerUsed);
  return {
    jokerUsed: player?.jokerUsed ?? null,
    jokersUsed,
    jokersRemaining: MAX_JOKERS_PER_GAME - jokersUsed.length,
    jokerState: {
      ...(player?.jokerState || {}),
      ...(internal?.secondConsumedRound !== undefined
        ? { secondConsumedRound: internal.secondConsumedRound }
        : {}),
      ...(internal?.regridConsumedRound !== undefined
        ? { regridConsumedRound: internal.regridConsumedRound }
        : {}),
      ...(internal?.souvenirCellId && !internal.souvenirDone
        ? { souvenirCellId: internal.souvenirCellId }
        : { souvenirCellId: undefined }),
      ...(hintEliminated !== undefined ? { hintEliminated } : {}),
    },
    secondConsumedRound: internal?.secondConsumedRound,
    hintEliminated,
    timeBonusUntil:
      player?.jokerState?.timeRound === room.currentQ
        ? player.jokerState.timeBonusUntil
        : undefined,
    doubleArmed: !!internal?.doubleArmed || !!player?.jokerState?.doubleArmed,
  };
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

// ── Bingo musical : génération des grilles et validation serveur ──
// Le client n'envoie que l'id de la case tapée. Justesse, tampons, points
// et annonces sont décidés ici, et appliqués à la révélation de la manche
// (avant, rien ne fuit : ni tampon, ni points, ni justesse).

export function initBingoState(room: Room): void {
  if (!isBingoType(room.gameType)) return;
  const preset = BINGO_PRESETS[room.gameType];
  // Cadence Original : conservée au démarrage, entre étapes et en
  // revanche ; une salle neuve sans réglage repart au défaut de 10 s.
  if (preset.kind === 'numbers') {
    room.originalDrawIntervalSec = normalizeOriginalDrawIntervalSec(room.originalDrawIntervalSec);
    room.lotoVoiceStyle = normalizeLotoVoiceId(room.lotoVoiceStyle ?? room.bingo?.voiceStyle);
  } else {
    delete room.lotoVoiceStyle;
  }
  if (room.gameType === 'loto_traditionnel') {
    room.lotoCardsPerPlayer = normalizeLotoCardsPerPlayer(room.lotoCardsPerPlayer ?? room.bingo?.cardsPerPlayer);
  } else {
    delete room.lotoCardsPerPlayer;
  }
  room.bingo = {
    size: preset.size,
    rows: preset.rows,
    poolSize: room.questions.length,
    grids: {},
    cardsPerPlayer: room.gameType === 'loto_traditionnel' ? room.lotoCardsPerPlayer : undefined,
    cards: room.gameType === 'loto_traditionnel' ? {} : undefined,
    attempts: {},
    milestones: {},
    firstMilestones: {},
    speedBonusTotals: {},
    firstBonusTotals: {},
    announcements: [],
    challenges: {},
    poolCompletedFromLibrary: room.bingo?.poolCompletedFromLibrary,
    drawnNumbers: preset.kind === 'numbers' ? [] : undefined,
    currentNumber: preset.kind === 'numbers' ? null : undefined,
    originalStage: preset.kind === 'numbers' ? 1 : undefined,
    stageStop: preset.kind === 'numbers' ? null : undefined,
    autoPaused: preset.kind === 'numbers' ? false : undefined,
    autoPausedAt: preset.kind === 'numbers' ? null : undefined,
    voiceEnabled: preset.kind === 'numbers' ? room.bingo?.voiceEnabled !== false : undefined,
    voiceStyle: preset.kind === 'numbers' ? normalizeLotoVoiceId(room.lotoVoiceStyle ?? room.bingo?.voiceStyle) : undefined,
    revealAt: preset.kind === 'numbers' ? null : undefined,
  };
  room.bingoInternal = {
    cellQuestion: {},
    cellCategory: {},
    attemptCorrect: {},
    revealedRounds: [],
    cellNumber: {},
    drawOrder: preset.kind === 'numbers' ? generateDrawOrder(Math.random, numberGameMax(room.gameType)) : undefined,
  };
  for (const playerId of Object.keys(room.players || {})) ensureBingoGrid(room, playerId);
}


type BingoMilestone = BingoMilestoneKind;

// Parties commencées avant le bonus premier : on reconstruit le premier
// de chaque étape depuis les annonces existantes, sans le réattribuer.
function ensureFirstMilestones(room: Room): Partial<Record<BingoMilestone, string[]>> {
  if (!room.bingo) return {};
  if (!room.bingo.firstMilestones) {
    const first: Partial<Record<BingoMilestone, string[]>> = {};
    const sorted = [...(room.bingo.announcements || [])].sort((a, b) => a.round - b.round || a.ts - b.ts);
    for (const a of sorted) {
      if (a.kind === 'challenge' || first[a.kind]) continue;
      first[a.kind] = sorted
        .filter((x) => x.kind === a.kind && x.round === a.round && x.ts === a.ts)
        .map((x) => x.playerId);
    }
    room.bingo.firstMilestones = first;
  }
  if (!room.bingo.speedBonusTotals) room.bingo.speedBonusTotals = {};
  if (!room.bingo.firstBonusTotals) room.bingo.firstBonusTotals = {};
  return room.bingo.firstMilestones;
}

function addBingoBonusTotals(room: Room, playerId: string, speedBonus: number, firstBonus: number): void {
  ensureFirstMilestones(room);
  if (speedBonus) {
    room.bingo!.speedBonusTotals![playerId] = (room.bingo!.speedBonusTotals![playerId] || 0) + speedBonus;
  }
  if (firstBonus) {
    room.bingo!.firstBonusTotals![playerId] = (room.bingo!.firstBonusTotals![playerId] || 0) + firstBonus;
  }
}

export function ensureBingoGrid(room: Room, playerId: string): void {
  if (!isBingoType(room.gameType) || !room.bingo || !room.bingoInternal) return;
  const preset = BINGO_PRESETS[room.gameType];
  if (room.gameType === 'loto_traditionnel') {
    const count = lotoCardsPerPlayer(room);
    room.lotoCardsPerPlayer = count;
    room.bingo.cardsPerPlayer = count;
    if (!room.bingo.cards) room.bingo.cards = {};
    const existing = room.bingo.cards[playerId]?.length
      ? room.bingo.cards[playerId]
      : room.bingo.grids[playerId]
        ? [room.bingo.grids[playerId]]
        : [];
    if (existing.length >= count) {
      room.bingo.cards[playerId] = existing.slice(0, count);
      room.bingo.grids[playerId] = room.bingo.cards[playerId][0];
      if (!room.bingo.milestones[playerId]) room.bingo.milestones[playerId] = {};
      return;
    }
    if (!room.bingoInternal.cellNumber) room.bingoInternal.cellNumber = {};
    if (!room.bingoInternal.cellNumber[playerId]) room.bingoInternal.cellNumber[playerId] = {};
    const signatures = new Set<string>();
    for (const [pid, cards] of Object.entries(room.bingo.cards)) {
      if (pid !== playerId) for (const card of cards) signatures.add(gridSignature(card));
    }
    for (const [pid, grid] of Object.entries(room.bingo.grids)) {
      if (pid !== playerId && !room.bingo.cards[pid]?.length) signatures.add(gridSignature(grid));
    }
    const cards = [...existing];
    for (const card of cards) signatures.add(gridSignature(card));
    const ownNumbers = new Set(cards.flatMap((card) => card.filter((c) => c.kind === 'number').map((c) => Number(c.label))));
    while (cards.length < count) {
      let accepted: ReturnType<typeof generateLotoCard> | null = null;
      for (let attempt = 0; attempt < 160; attempt++) {
        const candidate = generateLotoCard(Math.random, `p${playerId.slice(-4)}l${cards.length + 1}-`);
        if (signatures.has(gridSignature(candidate.cells))) continue;
        const nums = candidate.cells.filter((c) => c.kind === 'number').map((c) => Number(c.label));
        // Cartons d'un même joueur sans numéro répété quand c'est possible,
        // sinon au moins des cartons tous différents.
        if (nums.some((n) => ownNumbers.has(n)) && attempt < 120) continue;
        accepted = candidate;
        break;
      }
      if (!accepted) throw new Error('Génération des cartons de loto impossible.');
      cards.push(accepted.cells);
      signatures.add(gridSignature(accepted.cells));
      for (const c of accepted.cells) if (c.kind === 'number') ownNumbers.add(Number(c.label));
      Object.assign(room.bingoInternal.cellNumber[playerId], accepted.cellNumber);
    }
    room.bingo.cards[playerId] = cards;
    room.bingo.grids[playerId] = cards[0];
    if (!room.bingo.milestones[playerId]) room.bingo.milestones[playerId] = {};
    return;
  }
  if (room.bingo.grids[playerId]) return;
  const signatures = new Set(Object.values(room.bingo.grids).map(gridSignature));
  // Grille unique par joueur : on régénère tant qu'une grille identique existe
  for (let attempt = 0; attempt < 60; attempt++) {
    if (preset.kind === 'numbers') {
      const grid = generateNumberGrid(Math.random, `p${playerId.slice(-4)}n`);
      if (signatures.has(gridSignature(grid.cells)) && attempt < 59) continue;
      room.bingo.grids[playerId] = grid.cells;
      if (!room.bingoInternal.cellNumber) room.bingoInternal.cellNumber = {};
      room.bingoInternal.cellNumber[playerId] = grid.cellNumber;
    } else {
      const grid = generateGrid(preset, room.questions, Math.random, `p${playerId.slice(-4)}c`);
      if (signatures.has(gridSignature(grid.cells)) && attempt < 59) continue;
      room.bingo.grids[playerId] = grid.cells;
      room.bingoInternal.cellQuestion[playerId] = grid.cellQuestion;
      room.bingoInternal.cellCategory[playerId] = grid.cellCategory;
    }
    room.bingo.milestones[playerId] = {};
    return;
  }
}

// Loto multi-cartons : réglage hôte du salon uniquement (1 à 4 cartons
// par joueur), verrouillé dès le lancement. Changer dans le salon
// régénère des cartons frais pour tous les joueurs présents.
export function setLotoCardsPerPlayer(room: Room, value: unknown): boolean {
  if (room.gameType !== 'loto_traditionnel' || room.phase !== 'lobby') return false;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 4) return false;
  room.lotoCardsPerPlayer = value;
  initBingoState(room);
  return true;
}

export type BingoTapResult =
  | {
      ok: true;
      stamped?: boolean;
      points?: number;
      speedBonus?: number;
      firstBonus?: number;
      secondChanceUsed?: boolean;
      regridUsed?: boolean;
      reason?: 'not-drawn' | 'already-stamped' | 'free' | 'pass';
    }
  | { error: string; status: number };

// Bingo Original (mécanique loto, précision Xavier 16 décembre 2026) :
// pas de révélation, numéros en défilement continu. Cliquer une case dont
// le numéro est déjà sorti (en cours ou passé) la tamponne immédiatement,
// sans limite de clics : rattrapage libre, dans n'importe quel ordre.
// Numéro pas encore sorti ou case déjà tamponnée : rien, sans pénalité.
// Le premier clic qui complète l'étape en cours stoppe le jeu (arrêt
// d'étape, clics gelés) ; seul l'hôte relance. Carton plein = scores.
function stampOriginalCell(
  room: Room,
  playerId: string,
  cellId: string | null,
  now: number
): BingoTapResult {
  if (!room.bingo || !room.bingoInternal) return { error: 'Salle bingo invalide.', status: 409 };
  if (room.phase !== 'music') return { error: 'Partie terminée ou pas encore commencée.', status: 409 };
  if (room.bingo.stageStop) return { error: 'Arrêt d’étape : clics gelés, l’hôte relance.', status: 409 };
  if (!room.players?.[playerId]) return { error: 'Joueur inconnu dans cette salle.', status: 403 };
  ensureBingoGrid(room, playerId);
  const cards = room.gameType === 'loto_traditionnel'
    ? (room.bingo.cards?.[playerId]?.length ? room.bingo.cards[playerId] : [room.bingo.grids[playerId]].filter(Boolean))
    : [room.bingo.grids[playerId]].filter(Boolean);
  const grid = cards[0];
  if (!grid) return { error: 'Grille introuvable.', status: 409 };
  if (cellId === null) return { ok: true, stamped: false, points: 0, reason: 'pass' };
  const card = cards.find((candidate) => candidate.some((c) => c.id === cellId)) || grid;
  const cell = card.find((c) => c.id === cellId);
  if (!cell) return { error: 'Case inconnue.', status: 400 };
  if (cell.kind === 'free') return { ok: true, stamped: false, points: 0, reason: 'free' };
  if (cell.stamped) return { ok: true, stamped: false, points: 0, reason: 'already-stamped' };
  const number = room.bingoInternal.cellNumber?.[playerId]?.[cellId];
  const drawn = room.bingo.drawnNumbers || [];
  if (number == null || !drawn.includes(number)) {
    return { ok: true, stamped: false, points: 0, reason: 'not-drawn' };
  }

  cell.stamped = true;
  // Bonus rapidité uniquement sur le numéro en cours, décroissant sur
  // la cadence réglée par l'hôte. Rattrapage d'un ancien numéro : base
  // seule. Pendant une pause manuelle, l'horloge du bonus est figée.
  const isCurrentNumber = number === room.bingo.currentNumber;
  const bonusNow = room.bingo.autoPaused && room.bingo.autoPausedAt ? room.bingo.autoPausedAt : now;
  const speedBonus = isCurrentNumber && room.musicStartedAt
    ? bingoSpeedBonus(bonusNow - room.musicStartedAt, originalDrawIntervalSec(room))
    : 0;
  let points = BINGO_POINTS.cell + speedBonus;
  let firstBonusTotal = 0;
  const firstMilestones = ensureFirstMilestones(room);
  const milestones = room.bingo.milestones[playerId] || (room.bingo.milestones[playerId] = {});
  const lines = completedGameLines(room.gameType, card, room.bingo.size);
  const newly: number[] = [];
  const awardMilestone = (kind: BingoMilestone, stage: number) => {
    milestones[kind] = true;
    let firstBonus = 0;
    if (!firstMilestones[kind]?.length) {
      firstMilestones[kind] = [playerId];
      firstBonus = BINGO_FIRST_BONUS[kind];
      firstBonusTotal += firstBonus;
    }
    points += BINGO_POINTS[kind] + firstBonus;
    newly.push(stage);
    room.bingo!.announcements.push({
      round: room.currentQ, playerId, kind,
      points: BINGO_POINTS[kind] + firstBonus,
      ...(firstBonus ? { firstBonus } : {}),
      ts: now,
    });
  };
  if (lines >= 1 && !milestones.quine) awardMilestone('quine', 1);
  if (lines >= 2 && !milestones.double) awardMilestone('double', 2);
  if (isCartonPlein(card) && !milestones.carton) awardMilestone('carton', 3);
  addBingoBonusTotals(room, playerId, speedBonus, firstBonusTotal);
  if (!room.scores) room.scores = {};
  room.scores[playerId] = (room.scores[playerId] || 0) + points;
  // Compatibilité XP/badges : la réponse est rattachée au tirage du numéro
  // tamponné (rattrapage d'un ancien numéro = son tirage d'origine).
  const drawIndex = drawn.indexOf(number);
  if (!room.answers) room.answers = {};
  if (!room.answers[drawIndex]) room.answers[drawIndex] = {};
  const prevAnswer = room.answers[drawIndex][playerId];
  room.answers[drawIndex][playerId] = {
    choice: 0,
    points: (prevAnswer?.points || 0) + points,
    time: prevAnswer?.time || 0,
    ts: now,
  };

  // Premier clic franchissant l'étape en cours (ou au-delà, saut direct) :
  // arrêt immédiat. Les autres joueurs ne peuvent plus tamponner avant la
  // relance hôte, donc personne ne vole l'étape suivante.
  const stage = room.bingo.originalStage || 1;
  const maxNew = newly.length ? Math.max(...newly) : 0;
  if (maxNew >= stage) {
    const completedStages: number[] = [];
    const winners: Record<string, string[]> = {};
    for (let s = stage; s <= maxNew; s++) {
      completedStages.push(s);
      winners[String(s)] = [playerId];
    }
    const nextStage = maxNew >= 3 ? null : maxNew + 1;
    room.bingo.stageStop = { round: room.currentQ, completedStages, winners, nextStage };
    room.bingo.originalStage = nextStage ?? 3;
    if (!nextStage) { room.phase = 'scores'; markRoomFinished(room, 'natural', { completed: true, now }); } // carton plein : fin de partie
  }
  return { ok: true, stamped: true, points, speedBonus, firstBonus: firstBonusTotal };
}

export function recordBingoTap(
  room: Room,
  playerId: string,
  cellId: string | null,
  now: number
): BingoTapResult {
  if (!isBingoType(room.gameType) || !room.bingo || !room.bingoInternal) {
    return { error: 'Salle bingo invalide.', status: 409 };
  }
  if (isNumberGameType(room.gameType)) return stampOriginalCell(room, playerId, cellId, now);
  if (room.phase !== 'music' || room.pausedAt) return { error: 'Manche terminée ou en pause.', status: 409 };
  // Compteur synchronisé sur l'audio audible : pas de tentative avant
  // que la musique joue chez l'hôte (délai de grâce borné en repli).
  if (audioSyncPending(room, now)) return { error: 'La musique démarre…', status: 409 };
  if (!room.players?.[playerId]) return { error: 'Joueur inconnu dans cette salle.', status: 403 };
  ensureBingoGrid(room, playerId);
  const grid = room.bingo.grids[playerId];
  if (!grid) return { error: 'Grille introuvable.', status: 409 };
  if (cellId !== null) {
    const cell = grid.find((c) => c.id === cellId);
    if (!cell) return { error: 'Case inconnue.', status: 400 };
    if (cell.stamped) return { error: 'Case déjà tamponnée.', status: 409 };
  }
  const roundKey = String(room.currentQ);
  if (!room.bingo.attempts[roundKey]) room.bingo.attempts[roundKey] = {};
  // Seconde chance : un second tap remplace la tentative (et sa justesse
  // interne), une seule fois, sur la manche où le joker a été armé.
  const internal = room.shopInternal?.players?.[playerId];
  const secondChance =
    !!room.bingo.attempts[roundKey][playerId] &&
    internal?.secondArmedRound === room.currentQ &&
    internal.secondConsumedRound !== room.currentQ;
  // Seconde grille : nouvel essai après une tentative, sans rapidité.
  // La seconde chance (qui garde la rapidité) passe d'abord si les
  // deux sont armées.
  const regrid =
    !!room.bingo.attempts[roundKey][playerId] &&
    !secondChance &&
    internal?.regridArmedRound === room.currentQ &&
    internal.regridConsumedRound !== room.currentQ;
  if (room.bingo.attempts[roundKey][playerId] && !secondChance && !regrid) {
    return { error: 'Une seule tentative par manche.', status: 409 };
  }
  // Joker temps : deadline personnelle étendue (+5 s), même grâce réseau.
  const state = room.players[playerId].jokerState;
  const personalDeadline =
    state?.timeRound === room.currentQ && state.timeBonusUntil
      ? Math.max(roundDeadline(room, now), state.timeBonusUntil)
      : roundDeadline(room, now);
  if (now > personalDeadline + ANSWER_GRACE_SEC * 1000) {
    return { error: 'Temps écoulé.', status: 409 };
  }

  const preset = BINGO_PRESETS[room.gameType];
  const correct =
    cellId !== null &&
    (preset.kind === 'numbers'
      ? room.bingo.currentNumber != null &&
        room.bingoInternal.cellNumber?.[playerId]?.[cellId] === room.bingo.currentNumber
      : cellMatchesQuestion(
      cellId,
      room.currentQ,
      room.questions,
      room.bingoInternal.cellQuestion[playerId] || {},
        room.bingoInternal.cellCategory[playerId] || {}
      ));
  const speedBonus = cellId === null || regrid
    ? 0
    : bingoSpeedBonus(now - effectiveMusicStartedAt(room, now), answerTime(room.gameType));
  room.bingo.attempts[roundKey][playerId] = { cellId, ts: now, speedBonus };
  if (!room.bingoInternal.attemptCorrect[roundKey]) room.bingoInternal.attemptCorrect[roundKey] = {};
  room.bingoInternal.attemptCorrect[roundKey][playerId] = correct;
  if (secondChance && internal) {
    internal.secondConsumedRound = room.currentQ;
    const player = room.players[playerId];
    player.jokerState = { ...(player.jokerState || {}), secondConsumedRound: room.currentQ };
  }
  if (regrid && internal) {
    internal.regridConsumedRound = room.currentQ;
    const player = room.players[playerId];
    player.jokerState = { ...(player.jokerState || {}), regridConsumedRound: room.currentQ };
  }
  return {
    ok: true,
    ...(secondChance ? { secondChanceUsed: true } : {}),
    ...(regrid ? { regridUsed: true } : {}),
  };
}

// Applique les tentatives d'une manche à sa révélation : tampons, points,
// quine / double ligne / carton plein. Idempotent par manche.
export function applyBingoReveal(room: Room, round: number, now: number = Date.now()): void {
  if (!isBingoType(room.gameType) || !room.bingo || !room.bingoInternal) return;
  // Bingo Original : pas de révélation, tamponnage immédiat au clic.
  if (isNumberGameType(room.gameType)) return;
  if (room.bingoInternal.revealedRounds.includes(round)) return;
  room.bingoInternal.revealedRounds.push(round);

  const roundKey = String(round);
  const attempts = room.bingo.attempts[roundKey] || {};
  if (!room.answers) room.answers = {};
  if (!room.answers[round]) room.answers[round] = {};
  if (!room.scores) room.scores = {};

  // Ordre chronologique des tentatives : le bonus premier de la manche
  // va à la tentative gagnante la plus rapide. Égalité exacte au
  // milliseconde : le bonus est partagé entre les ex æquo, jamais doublé.
  const entries = Object.entries(attempts).sort(
    ([aId, a], [bId, b]) => a.ts - b.ts || aId.localeCompare(bId)
  );
  interface RevealPlan {
    playerId: string;
    attempt: (typeof entries)[number][1];
    correct: boolean;
    speedBonus: number;
    kinds: BingoMilestone[];
    points: number;
    firstBonus: number;
    souvenir?: boolean;
  }
  const plans: RevealPlan[] = entries.map(([playerId, attempt]) => {
    const correct = !!room.bingoInternal!.attemptCorrect[roundKey]?.[playerId];
    const grid = room.bingo!.grids[playerId] || [];
    const cell = attempt.cellId ? grid.find((c) => c.id === attempt.cellId) : undefined;
    const kinds: BingoMilestone[] = [];
    let speedBonus = 0;
    let points = 0;
    if (correct && cell && !cell.stamped) {
      speedBonus = attempt.speedBonus ?? bingoSpeedBonus(
        attempt.ts - (room.musicStartedAt || attempt.ts),
        answerTime(room.gameType)
      );
      points = BINGO_POINTS.cell + speedBonus;
      const simulated = grid.map((c) => c.id === cell.id ? { ...c, stamped: true } : c);
      const milestones = room.bingo!.milestones[playerId] || {};
      const lines = completedLines(simulated, room.bingo!.size);
      if (lines >= 1 && !milestones.quine) kinds.push('quine');
      if (lines >= 2 && !milestones.double) kinds.push('double');
      if (isCartonPlein(simulated) && !milestones.carton) kinds.push('carton');
      for (const kind of kinds) points += BINGO_POINTS[kind];
    }
    return { playerId, attempt, correct, speedBonus, kinds, points, firstBonus: 0 };
  });

  // Tampon souvenir : la case marquée se tamponne toute seule si le
  // titre de la manche lui correspond (manches éligibles seulement,
  // jamais rétroactif). Points sans rapidité ; pour le bonus premier,
  // son horodatage est celui de la révélation : les tentatives
  // normales, plus tôt, passent devant.
  for (const [playerId, internal] of Object.entries(room.shopInternal?.players || {})) {
    if (!internal.souvenirCellId || internal.souvenirDone) continue;
    if (round < (internal.souvenirFromRound ?? 0)) continue;
    const grid = room.bingo.grids[playerId] || [];
    const cell = grid.find((c) => c.id === internal.souvenirCellId);
    if (!cell || cell.stamped) {
      internal.souvenirDone = true;
      const player = room.players?.[playerId];
      if (player) player.jokerState = { ...(player.jokerState || {}), souvenirCellId: undefined };
      continue;
    }
    const matches = cellMatchesQuestion(
      cell.id, round, room.questions,
      room.bingoInternal.cellQuestion[playerId] || {},
      room.bingoInternal.cellCategory[playerId] || {}
    );
    if (!matches) continue;
    internal.souvenirDone = true;
    const player = room.players?.[playerId];
    if (player) player.jokerState = { ...(player.jokerState || {}), souvenirCellId: undefined };
    let points = BINGO_POINTS.cell;
    const kinds: BingoMilestone[] = [];
    const simulated = grid.map((c) => c.id === cell.id ? { ...c, stamped: true } : c);
    const milestones = room.bingo.milestones[playerId] || {};
    const lines = completedLines(simulated, room.bingo.size);
    if (lines >= 1 && !milestones.quine) kinds.push('quine');
    if (lines >= 2 && !milestones.double) kinds.push('double');
    if (isCartonPlein(simulated) && !milestones.carton) kinds.push('carton');
    for (const kind of kinds) points += BINGO_POINTS[kind];
    plans.push({
      playerId,
      attempt: { cellId: cell.id, ts: now },
      correct: true,
      speedBonus: 0,
      kinds,
      points,
      firstBonus: 0,
      souvenir: true,
    });
  }

  const firstMilestones = ensureFirstMilestones(room);
  const firstShare = new Map<string, number>();
  for (const kind of ['quine', 'double', 'carton'] as BingoMilestone[]) {
    if (firstMilestones[kind]?.length) continue;
    const candidates = plans.filter((plan) => plan.kinds.includes(kind));
    if (!candidates.length) continue;
    const fastestTs = Math.min(...candidates.map((plan) => plan.attempt.ts));
    const winners = candidates.filter((plan) => plan.attempt.ts === fastestTs);
    const share = Math.floor(BINGO_FIRST_BONUS[kind] / winners.length);
    firstMilestones[kind] = winners.map((plan) => plan.playerId);
    for (const winner of winners) {
      winner.firstBonus += share;
      winner.points += share;
      firstShare.set(`${winner.playerId}:${kind}`, share);
    }
  }

  for (const plan of plans) {
    const { playerId, attempt, correct } = plan;
    // Bouclier évalué ici, sur la tentative finale, à la révélation :
    // avant, rien ne doit révéler que la tentative était incorrecte.
    markShieldProtection(room, playerId, round, correct);
    if (plan.kinds.length || (correct && attempt.cellId)) {
      const grid = room.bingo.grids[playerId] || [];
      const cell = attempt.cellId ? grid.find((c) => c.id === attempt.cellId) : undefined;
      if (cell && !cell.stamped) {
        cell.stamped = true;
        const milestones = room.bingo.milestones[playerId] || (room.bingo.milestones[playerId] = {});
        for (const kind of plan.kinds) {
          milestones[kind] = true;
          const firstBonus = firstShare.get(`${playerId}:${kind}`) || 0;
          room.bingo.announcements.push({
            round, playerId, kind,
            points: BINGO_POINTS[kind] + firstBonus,
            ...(firstBonus ? { firstBonus } : {}),
            ts: now,
          });
        }
      }
    }
    attempt.correct = correct;
    attempt.points = plan.points;
    attempt.speedBonus = plan.speedBonus;
    attempt.firstBonus = plan.firstBonus;
    addBingoBonusTotals(room, playerId, plan.speedBonus, plan.firstBonus);
    // Compatibilité XP/badges/classement : choice = bonne réponse si juste.
    // Fusion : tentative et tampon souvenir peuvent coexister sur la manche.
    const q = room.questions[round];
    const prevAnswer = room.answers[round][playerId];
    room.answers[round][playerId] = {
      choice: correct && q ? q.answer : (prevAnswer?.choice ?? -1),
      points: (prevAnswer?.points || 0) + plan.points,
      time: prevAnswer?.time ?? Math.max(0, (attempt.ts - (room.musicStartedAt || attempt.ts)) / 1000),
      ts: prevAnswer?.ts ?? attempt.ts,
    };
    room.scores[playerId] = (room.scores[playerId] || 0) + plan.points;
  }

}

// Relance hôte après un arrêt d'étape du Bingo Original : passe à l'étape
// suivante sur les mêmes grilles et scores. Refuse si carton plein (la
// suite, ce sont les scores finaux).
export function resumeOriginalStage(room: Room): boolean {
  if (!isNumberGameType(room.gameType) || !room.bingo?.stageStop) return false;
  const next = room.bingo.stageStop.nextStage;
  if (!next) return false;
  room.bingo.originalStage = next;
  room.bingo.stageStop = null;
  return true;
}

// Défi flash du Bingo musical Défi : bonus validé par l'hôte, une fois par défi.
export function awardBingoChallenge(
  room: Room,
  playerId: string,
  now: number = Date.now()
): { ok: true; points: number; label: string } | { error: string; status: number } {
  if (room.gameType !== 'bingo_defi' || !room.bingo) {
    return { error: 'Les défis flash concernent le Bingo musical Défi.', status: 400 };
  }
  if (room.phase !== 'reveal') return { error: 'Défi validable à la révélation.', status: 409 };
  const label = bingoChallengeForRound(room.currentQ);
  if (!label) return { error: 'Pas de défi flash sur cette manche.', status: 409 };
  if (!room.players?.[playerId]) return { error: 'Joueur inconnu dans cette salle.', status: 403 };
  if (!room.bingo.challenges) room.bingo.challenges = {};
  const roundKey = String(room.currentQ);
  if (room.bingo.challenges[roundKey]) return { error: 'Défi déjà validé.', status: 409 };
  room.bingo.challenges[roundKey] = { label, playerId, points: BINGO_POINTS.challenge, ts: now };
  if (!room.scores) room.scores = {};
  room.scores[playerId] = (room.scores[playerId] || 0) + BINGO_POINTS.challenge;
  room.bingo.announcements.push({
    round: room.currentQ, playerId, kind: 'challenge', points: BINGO_POINTS.challenge, ts: now,
  });
  return { ok: true, points: BINGO_POINTS.challenge, label };
}

// Bingo Original : révèle le numéro de la manche depuis l'ordre de tirage
// gardé côté serveur. Les numéros déjà tirés sont publics, la suite reste secrète.
export function advanceBingoDraw(room: Room): void {
  if (!isNumberGameType(room.gameType) || !room.bingo || !room.bingoInternal?.drawOrder) return;
  const order = room.bingoInternal.drawOrder;
  const idx = Math.min(room.currentQ, order.length - 1);
  room.bingo.currentNumber = order[idx];
  room.bingo.drawnNumbers = order.slice(0, idx + 1);
}

// ── Bingo Original : défilement automatique des numéros ──
// Pas de révélation : un nouveau numéro toutes les 5 à 20 s selon le
// réglage hôte (défaut 10 s), en continu.
// Une seule source de transitions : le planificateur serveur appelle
// cette fonction sous verrou de salle (updateRoom), donc aucun double
// tirage même avec plusieurs onglets hôte. Arrêt d'étape (premier clic
// quine/double/carton), pause manuelle de l'hôte et absence de l'hôte
// bloquent le défilement ; aucun interlude IA pendant le défilement.
export interface OriginalAutoOptions {
  hostPresent: boolean;
  interludeDue?: boolean; // ignoré : plus d'interlude en Original
}

// Pause / reprise manuelle du défilement par l'hôte. La pause fige le
// compte à rebours du prochain numéro ; à la reprise, l'horloge est
// décalée de la durée de pause, rien n'est sauté. Les clics de
// rattrapage restent possibles pendant la pause (voir stampOriginalCell).
export function setOriginalAutoPaused(room: Room, paused: boolean, now: number = Date.now()): boolean {
  if (!isNumberGameType(room.gameType) || !room.bingo) return false;
  const wasPaused = !!room.bingo.autoPaused;
  if (paused === wasPaused) return false;
  if (paused) {
    room.bingo.autoPaused = true;
    room.bingo.autoPausedAt = now;
  } else {
    const pausedAt = room.bingo.autoPausedAt || now;
    const shift = Math.max(0, now - pausedAt);
    if (room.phase === 'music' && room.musicStartedAt) room.musicStartedAt += shift;
    room.bingo.autoPaused = false;
    room.bingo.autoPausedAt = null;
  }
  return true;
}

// Réglage hôte de la cadence, avant ou pendant la partie. On ne touche
// ni au numéro courant ni à musicStartedAt : le compteur se recalcule
// depuis le début du numéro en cours. Accélérer sous le temps déjà
// écoulé fait sortir le prochain numéro au tick suivant (250 ms), une
// seule fois ; ralentir allonge visiblement le compteur. Pendant une
// pause, autoPausedAt fige l'écoulé et la reprise applique la cadence.
export function setOriginalDrawIntervalSec(room: Room, seconds: unknown): boolean {
  if (!isNumberGameType(room.gameType)) return false;
  if (
    typeof seconds !== 'number' || !Number.isInteger(seconds)
    || seconds < ORIGINAL_DRAW_INTERVAL_MIN_SEC
    || seconds > ORIGINAL_DRAW_INTERVAL_MAX_SEC
  ) return false;
  room.originalDrawIntervalSec = seconds;
  return true;
}

export { originalDrawIntervalSec, ORIGINAL_DRAW_INTERVAL_DEFAULT_SEC };

export function advanceOriginalAuto(
  room: Room,
  now: number = Date.now(),
  options: OriginalAutoOptions = { hostPresent: true }
): boolean {
  if (!isNumberGameType(room.gameType) || !room.bingo) return false;
  if (!options.hostPresent || room.pausedAt || room.bingo.autoPaused) return false;
  if (room.bingo.stageStop) return false; // arrêt d'étape : relance hôte

  // Migration douce : une salle restée en ancienne phase révélation
  // repart en défilement continu, prochain numéro dans 10 s.
  if (room.phase === 'reveal' || room.phase === 'interlude') {
    room.phase = 'music';
    room.musicStartedAt = now;
    room.bingo.revealAt = null;
    return true;
  }
  if (room.phase !== 'music' || !room.musicStartedAt) return false;
  if (now < room.musicStartedAt + originalDrawIntervalSec(room) * 1000) return false;

  const isLast = room.currentQ + 1 >= room.questions.length;
  if (isLast) {
    // 75 numéros épuisés sans carton plein : scores finaux, mais pas
    // de partie comptabilisée (seul le carton plein compte).
    room.phase = 'scores';
    markRoomFinished(room, 'natural', { completed: false, progress: room.questions.length, now });
    room.bingo.revealAt = null;
    return true;
  }
  room.currentQ += 1;
  room.musicStartedAt = now;
  room.pausedAt = null;
  room.bingo.revealAt = null;
  advanceBingoDraw(room);
  return true;
}

// ── Verrou de génération du commentaire d'interlude ──
// Plusieurs onglets hôte peuvent voir la phase interlude en même temps :
// un seul obtient le verrou et génère, les autres attendent le résultat.
// Verrou expiré après 30 s (onglet fermé en pleine génération) : un autre
// onglet peut reprendre. Premier commentaire publié gagne.
export const INTERLUDE_CLAIM_TTL_MS = 30000;

export function claimInterludeComment(
  room: Room,
  round: number,
  claimId: string,
  now: number = Date.now()
): boolean {
  if (room.phase !== 'interlude') return false;
  const current = room.interludeComment;
  if (current?.comment && current.round === round) return false;
  if (
    current?.generating && current.round === round && current.claimId !== claimId
    && now - (current.claimedAt || 0) < INTERLUDE_CLAIM_TTL_MS
  ) return false;
  room.interludeComment = { emoji: '🎤', comment: '', round, generating: true, claimId, claimedAt: now };
  return true;
}

export function publishInterludeComment(
  room: Room,
  round: number,
  claimId: string,
  comment: string,
  emoji: string,
  now: number = Date.now()
): boolean {
  if (room.phase !== 'interlude') return false;
  const current = room.interludeComment;
  if (current?.comment && current.round === round) return false;
  const claimActive = current?.generating && current.round === round
    && now - (current.claimedAt || 0) < INTERLUDE_CLAIM_TTL_MS;
  if (claimActive && current.claimId !== claimId) return false;
  room.interludeComment = { emoji: emoji || '🎤', comment, round };
  return true;
}
