import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import {
  advanceBingoDraw,
  advanceOriginalAuto,
  initBingoState,
  recordBingoTap,
  resumeOriginalStage,
  setOriginalAutoPaused,
} from '../src/server/game';
import { gameRulesFor } from '../src/lib/gameRules';
import { GameType, Question, Room } from '../src/types';

function makePool(n: number): Question[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `draw-${i}`, url: '', title: '',
    choices: ['★', '★'], answer: 0,
  }));
}

function makeRoom(gameType: GameType = 'bingo_original', poolSize = 75): Room {
  const room: Room = {
    title: 'Test auto', gameType, hostPlays: true,
    questions: makePool(poolSize), phase: 'music', currentQ: 0,
    players: {
      p1: { id: 'p1', name: 'Léa', avatar: 'a' },
      p2: { id: 'p2', name: 'Hugo', avatar: 'a' },
    },
    answers: {}, scores: {}, musicStartedAt: 1_000_000, createdAt: 1_000_000,
  };
  initBingoState(room);
  if (gameType === 'bingo_original') advanceBingoDraw(room);
  return room;
}

const T0 = 1_000_000;

// Force les numéros tirés à contenir ceux des cases visées d'un joueur
function drawNumbersOf(room: Room, playerId: string, indices: number[]) {
  const nums = indices.map((i) => room.bingoInternal!.cellNumber![playerId][room.bingo!.grids[playerId][i].id]);
  room.bingo!.drawnNumbers = [...new Set([...(room.bingo!.drawnNumbers || []), ...nums])];
  room.bingo!.currentNumber = nums[nums.length - 1];
  return nums;
}

describe('Bingo Original — défilement continu sans révélation', () => {
  test('cadence : nouveau numéro toutes les 10 s, jamais de révélation', () => {
    const room = makeRoom();
    const first = room.bingo!.currentNumber;
    expect(advanceOriginalAuto(room, T0 + 9_999, { hostPresent: true })).toBe(false);
    expect(advanceOriginalAuto(room, T0 + 10_000, { hostPresent: true })).toBe(true);
    expect(room.phase).toBe('music'); // pas de révélation
    expect(room.currentQ).toBe(1);
    expect(room.musicStartedAt).toBe(T0 + 10_000);
    expect(room.bingo!.drawnNumbers).toHaveLength(2);
    expect(room.bingo!.currentNumber).not.toBe(first);
    // Rejouer le même tick ne retire pas de numéro
    expect(advanceOriginalAuto(room, T0 + 10_000, { hostPresent: true })).toBe(false);
    expect(room.bingo!.drawnNumbers).toHaveLength(2);
    // Et ça continue tout seul
    expect(advanceOriginalAuto(room, T0 + 20_000, { hostPresent: true })).toBe(true);
    expect(room.bingo!.drawnNumbers).toHaveLength(3);
  });

  test('clic numéro courant ou déjà sorti : tampon immédiat, rattrapage illimité', () => {
    const room = makeRoom();
    drawNumbersOf(room, 'p1', [0, 1, 2]);
    for (const i of [2, 0, 1]) { // n'importe quel ordre, plusieurs clics
      const res = recordBingoTap(room, 'p1', room.bingo!.grids.p1[i].id, T0 + 1000);
      expect(res).toMatchObject({ ok: true, stamped: true }); // courant = rapidité, anciens = base
    }
    expect(room.scores!.p1).toBe(39); // 2 rattrapages à 10 + courant à 19
    // Déjà tamponnée : rien, pas de double point
    const again = recordBingoTap(room, 'p1', room.bingo!.grids.p1[0].id, T0 + 2000);
    expect(again).toMatchObject({ ok: true, stamped: false, points: 0, reason: 'already-stamped' });
    expect(room.scores!.p1).toBe(39); // 2 rattrapages à 10 + courant à 19
  });

  test('clic numéro pas encore sorti : rien, aucune pénalité, clic libre ensuite', () => {
    const room = makeRoom();
    const cell = room.bingo!.grids.p1.find(
      (c) => c.kind === 'number' && !room.bingo!.drawnNumbers!.includes(room.bingoInternal!.cellNumber!.p1[c.id])
    )!;
    const res = recordBingoTap(room, 'p1', cell.id, T0 + 1000);
    expect(res).toMatchObject({ ok: true, stamped: false, points: 0, reason: 'not-drawn' });
    expect(cell.stamped).toBe(false);
    expect(room.scores!.p1 || 0).toBe(0);
    // Quand le numéro sort, le même clic valide
    room.bingo!.drawnNumbers!.push(room.bingoInternal!.cellNumber!.p1[cell.id]);
    expect(recordBingoTap(room, 'p1', cell.id, T0 + 2000)).toMatchObject({ stamped: true, points: 10 });
  });

  test('premier clic quine : arrêt immédiat, clics gelés, relance hôte', () => {
    const room = makeRoom();
    // Léa et Hugo ont tous deux leur ligne prête et les numéros sortis
    drawNumbersOf(room, 'p1', [0, 1, 2, 3, 4]);
    drawNumbersOf(room, 'p2', [5, 6, 7, 8, 9]);
    for (const i of [0, 1, 2, 3]) recordBingoTap(room, 'p1', room.bingo!.grids.p1[i].id, T0 + 1000);
    for (const i of [5, 6, 7, 8]) recordBingoTap(room, 'p2', room.bingo!.grids.p2[i].id, T0 + 1000);
    // Léa clique la première : elle prend l'étape. Numéro en cours figé sur
    // un ancien numéro de sa ligne : rattrapage sans bonus rapidité, quelle
    // que soit la coïncidence entre les grilles aléatoires des deux joueurs
    // (le numéro en cours venait de la grille d'Hugo et pouvait égaler la
    // case décisive de Léa, d'où un test instable).
    room.bingo!.currentNumber =
      room.bingoInternal!.cellNumber!.p1[room.bingo!.grids.p1[0].id];
    const res = recordBingoTap(room, 'p1', room.bingo!.grids.p1[4].id, T0 + 2000);
    expect(res).toMatchObject({ stamped: true, points: 160, firstBonus: 50 }); // rattrapage + quine + premier
    expect(room.bingo!.stageStop).toMatchObject({ completedStages: [1], nextStage: 2 });
    expect(room.bingo!.stageStop!.winners['1']).toEqual(['p1']);
    expect(room.phase).toBe('music');
    // Hugo ne peut plus tamponner pendant l'arrêt, même numéro sorti
    const frozen = recordBingoTap(room, 'p2', room.bingo!.grids.p2[9].id, T0 + 3000);
    expect('error' in frozen).toBe(true);
    expect(room.bingo!.grids.p2[9].stamped).toBe(false);
    // Aucun tirage automatique pendant l'arrêt
    expect(advanceOriginalAuto(room, T0 + 120_000, { hostPresent: true })).toBe(false);
    // Relance hôte : Hugo peut tamponner, bonus quine sans nouvel arrêt
    expect(resumeOriginalStage(room)).toBe(true);
    expect(room.bingo!.originalStage).toBe(2);
    // Le numéro en cours est celui de la case décisive d'Hugo : bonus
    // rapidité déterministe (4 s sur cadence 10 s = 6 points).
    room.bingo!.currentNumber =
      room.bingoInternal!.cellNumber!.p2[room.bingo!.grids.p2[9].id];
    expect(recordBingoTap(room, 'p2', room.bingo!.grids.p2[9].id, T0 + 4000))
      .toMatchObject({ stamped: true, points: 116, speedBonus: 6, firstBonus: 0 }); // quine normale, premier déjà pris
    expect(room.bingo!.stageStop).toBeNull();
  });

  test('double quine puis carton plein : arrêts, fin de partie aux scores', () => {
    const room = makeRoom();
    room.bingo!.originalStage = 2;
    room.bingo!.milestones.p1 = { quine: true };
    drawNumbersOf(room, 'p1', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      recordBingoTap(room, 'p1', room.bingo!.grids.p1[i].id, T0 + 1000);
    }
    expect(room.bingo!.stageStop).toMatchObject({ completedStages: [2], nextStage: 3 });
    expect(resumeOriginalStage(room)).toBe(true);
    // Carton : toutes les cases restantes, numéros forcés sortis
    const rest = room.bingo!.grids.p1.map((c, i) => i).filter((i) => !room.bingo!.grids.p1[i].stamped);
    drawNumbersOf(room, 'p1', rest);
    let last: unknown;
    for (const i of rest) last = recordBingoTap(room, 'p1', room.bingo!.grids.p1[i].id, T0 + 2000);
    expect(last).toMatchObject({ stamped: true, points: 468, speedBonus: 8, firstBonus: 150 }); // case + carton + premier
    expect(room.bingo!.stageStop).toMatchObject({ completedStages: [3], nextStage: null });
    expect(room.phase).toBe('scores');
    expect(resumeOriginalStage(room)).toBe(false);
  });

  test('saut d’étape : un clic complète quine + double, passage direct au carton', () => {
    const room = makeRoom();
    drawNumbersOf(room, 'p1', [0, 1, 2, 3, 4, 6, 12, 18, 24]);
    for (const i of [1, 2, 3, 4, 6, 12, 18, 24]) {
      recordBingoTap(room, 'p1', room.bingo!.grids.p1[i].id, T0 + 1000);
    }
    const res = recordBingoTap(room, 'p1', room.bingo!.grids.p1[0].id, T0 + 2000);
    expect(res).toMatchObject({ stamped: true, points: 460, firstBonus: 150 }); // 10 + quine 150 + double 300
    expect(room.bingo!.stageStop!.completedStages).toEqual([1, 2]);
    expect(room.bingo!.stageStop!.nextStage).toBe(3);
  });

  test('pause manuelle : compte à rebours figé, rattrapage possible, reprise sans saut', () => {
    const room = makeRoom();
    drawNumbersOf(room, 'p1', [0]);
    expect(setOriginalAutoPaused(room, true, T0 + 4_000)).toBe(true);
    expect(advanceOriginalAuto(room, T0 + 60_000, { hostPresent: true })).toBe(false);
    // Rattrapage pendant la pause
    expect(recordBingoTap(room, 'p1', room.bingo!.grids.p1[0].id, T0 + 5_000))
      .toMatchObject({ stamped: true, points: 16, speedBonus: 6 }); // horloge bonus figée à la pause
    expect(setOriginalAutoPaused(room, false, T0 + 60_000)).toBe(true);
    expect(room.musicStartedAt).toBe(T0 + 56_000);
    expect(advanceOriginalAuto(room, T0 + 65_999, { hostPresent: true })).toBe(false);
    expect(advanceOriginalAuto(room, T0 + 66_000, { hostPresent: true })).toBe(true);
    expect(room.bingo!.drawnNumbers!.length).toBeGreaterThan(1);
  });

  test('absence de l’hôte : aucun nouveau numéro, reprise propre', () => {
    const room = makeRoom();
    expect(advanceOriginalAuto(room, T0 + 30_000, { hostPresent: false })).toBe(false);
    room.pausedAt = T0 + 8_000;
    expect(advanceOriginalAuto(room, T0 + 30_000, { hostPresent: true })).toBe(false);
    room.musicStartedAt = T0 + 22_000; // décalé par la route host-ping
    room.pausedAt = null;
    expect(advanceOriginalAuto(room, T0 + 31_999, { hostPresent: true })).toBe(false);
    expect(advanceOriginalAuto(room, T0 + 32_000, { hostPresent: true })).toBe(true);
    expect(room.currentQ).toBe(1);
  });

  test('dernier numéro : après 10 s, scores, pas de 76e tirage', () => {
    const room = makeRoom();
    room.currentQ = 74;
    room.musicStartedAt = T0;
    advanceBingoDraw(room);
    expect(room.bingo!.drawnNumbers).toHaveLength(75);
    expect(advanceOriginalAuto(room, T0 + 9_999, { hostPresent: true })).toBe(false);
    expect(advanceOriginalAuto(room, T0 + 10_000, { hostPresent: true })).toBe(true);
    expect(room.phase).toBe('scores');
    expect(room.bingo!.drawnNumbers).toHaveLength(75);
  });

  test('autres modes : jamais automatiques', () => {
    for (const g of ['bingo_classique', 'bingo_express', 'bingo_defi', 'blindtest'] as GameType[]) {
      const room = makeRoom(g, g === 'blindtest' ? 10 : 40);
      expect(advanceOriginalAuto(room, T0 + 120_000, { hostPresent: true })).toBe(false);
      expect(room.phase).toBe('music');
      expect(setOriginalAutoPaused(room, true, T0)).toBe(false);
    }
  });

  test('règles du lobby et contrôles hôte à jour', () => {
    const rules = gameRulesFor('bingo_original')!.lines.join(' ');
    expect(rules).toContain('défilent tout seuls');
    expect(rules).toContain('10 secondes');
    expect(rules).toContain('Aucune limite de clics');
    expect(rules).toContain('rattraper');
    const screen = readFileSync('src/components/screens/BingoGameScreen.tsx', 'utf8');
    expect(screen).toContain('Pause du défilement');
    expect(screen).toContain('Reprendre le défilement');
    expect(screen).toContain('Tirer maintenant');
    expect(screen).toContain('Prochain numéro dans');
    expect(screen).toContain('Numéros sortis');
    expect(screen).not.toContain('Valider maintenant');
    const routes = readFileSync('src/server/routes.ts', 'utf8');
    expect(routes).toContain('advanceOriginalAuto');
    expect(routes).toContain('ORIGINAL_HOST_PRESENT_MS');
  });
});
