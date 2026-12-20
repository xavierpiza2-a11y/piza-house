import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import {
  applyBingoReveal,
  initBingoState,
  recordBingoTap,
  resumeOriginalStage,
} from '../src/server/game';
import { gameRulesFor } from '../src/lib/gameRules';
import { GameType, Question, Room } from '../src/types';

function makePool(n: number): Question[] {
  return Array.from({ length: n }, (_, i) => ({
    id: i, url: '', title: `Titre ${i}`,
    choices: [`Artiste ${i}`, 'Faux 1', 'Faux 2', 'Faux 3'], answer: 0,
  }));
}

function makeRoom(gameType: GameType, poolSize: number): Room {
  const room: Room = {
    title: 'Test étapes', gameType, hostPlays: true,
    questions: makePool(poolSize), phase: 'music', currentQ: 0,
    players: {
      p1: { id: 'p1', name: 'Léa', avatar: 'a' },
      p2: { id: 'p2', name: 'Hugo', avatar: 'a' },
    },
    answers: {}, scores: {}, musicStartedAt: Date.now(), createdAt: Date.now(),
  };
  initBingoState(room);
  return room;
}

// Pré-tamponne des cases de la grille d'un joueur (indices 0..24 en 5×5)
function prestamp(room: Room, playerId: string, indices: number[]) {
  const grid = room.bingo!.grids[playerId];
  for (const i of indices) grid[i].stamped = true;
}

// Le numéro visé est sorti, le joueur clique : tampon immédiat, sans
// révélation. Le premier clic qui complète l'étape la prend.
function drawAndReveal(room: Room, taps: { playerId: string; index: number }[], round = 0) {
  room.currentQ = round;
  room.phase = 'music';
  room.musicStartedAt = Date.now();
  const first = taps[0];
  const cellId = room.bingo!.grids[first.playerId][first.index].id;
  room.bingo!.currentNumber = room.bingoInternal!.cellNumber![first.playerId][cellId];
  room.bingo!.drawnNumbers = [room.bingo!.currentNumber];
  for (const t of taps) {
    const id = room.bingo!.grids[t.playerId][t.index].id;
    room.bingoInternal!.cellNumber![t.playerId][id] = room.bingo!.currentNumber;
    const res = recordBingoTap(room, t.playerId, id, Date.now());
    // Après un arrêt d'étape, les clics suivants sont gelés (erreur attendue)
    expect(('ok' in res && res.ok) || 'error' in res).toBe(true);
  }
}

describe('Bingo Original — 3 étapes avec arrêts', () => {
  test('arrêt à la quine : annonce, points, relance hôte vers la double quine', () => {
    const room = makeRoom('bingo_original', 75);
    expect(room.bingo!.originalStage).toBe(1);
    prestamp(room, 'p1', [0, 1, 2, 3]); // ligne 1 sauf dernière case
    drawAndReveal(room, [{ playerId: 'p1', index: 4 }]);
    expect(room.scores!.p1).toBe(170); // case 20 + quine 100 + premier 50
    expect(room.bingo!.stageStop).toMatchObject({
      round: 0, completedStages: [1], nextStage: 2,
    });
    expect(room.bingo!.stageStop!.winners['1']).toEqual(['p1']);
    expect(resumeOriginalStage(room)).toBe(true);
    expect(room.bingo!.originalStage).toBe(2);
    expect(room.bingo!.stageStop).toBeNull();
  });

  test('quine au premier clic : le second est gelé par l’arrêt d’étape', () => {
    const room = makeRoom('bingo_original', 75);
    prestamp(room, 'p1', [0, 1, 2, 3]);
    prestamp(room, 'p2', [5, 6, 7, 8]);
    drawAndReveal(room, [
      { playerId: 'p1', index: 4 },
      { playerId: 'p2', index: 9 },
    ]);
    expect(room.bingo!.stageStop!.completedStages).toEqual([1]);
    expect(room.bingo!.stageStop!.winners['1']).toEqual(['p1']);
    expect(room.scores!.p1).toBe(170);
    expect(room.scores!.p2 || 0).toBe(0); // clic gelé pendant l'arrêt
  });

  test('saut d’étape : quine + double sur un tampon, passage direct au carton', () => {
    const room = makeRoom('bingo_original', 75);
    // Ligne 1 et diagonale complétées par la même case (indice 0)
    prestamp(room, 'p1', [1, 2, 3, 4, 6, 12, 18, 24]);
    drawAndReveal(room, [{ playerId: 'p1', index: 0 }]);
    expect(room.scores!.p1).toBe(470); // case 20 + quine 150 + double 300
    expect(room.bingo!.stageStop!.completedStages).toEqual([1, 2]);
    expect(room.bingo!.stageStop!.nextStage).toBe(3);
  });

  test('carton plein : arrêt définitif, pas de relance, direction scores', () => {
    const room = makeRoom('bingo_original', 75);
    room.bingo!.originalStage = 3;
    room.bingo!.milestones.p1 = { quine: true, double: true };
    prestamp(room, 'p1', Array.from({ length: 24 }, (_, i) => i));
    drawAndReveal(room, [{ playerId: 'p1', index: 24 }]);
    expect(room.scores!.p1).toBe(470); // case 20 + carton 300 + premier 150
    expect(room.bingo!.stageStop!.completedStages).toEqual([3]);
    expect(room.bingo!.stageStop!.nextStage).toBeNull();
    expect(room.phase).toBe('scores');
    expect(resumeOriginalStage(room)).toBe(false);
  });

  test('étape 2 : une première ligne tardive ne déclenche pas d’arrêt', () => {
    const room = makeRoom('bingo_original', 75);
    room.bingo!.originalStage = 2;
    prestamp(room, 'p2', [0, 1, 2, 3]); // première ligne de p2 seulement
    drawAndReveal(room, [{ playerId: 'p2', index: 4 }]);
    expect(room.scores!.p2).toBe(170); // quine + premier quand même touchés
    expect(room.bingo!.stageStop).toBeNull();
  });

  test('autres bingos : aucun arrêt d’étape, fonctionnement inchangé', () => {
    const room = makeRoom('bingo_classique', 40);
    prestamp(room, 'p1', [0, 1, 2]);
    // Manche dont le titre correspond à la case d’indice 3 de p1
    const cellId = room.bingo!.grids.p1[3].id;
    const qIdx = room.bingoInternal!.cellQuestion.p1[cellId];
    room.currentQ = qIdx;
    room.musicStartedAt = Date.now();
    room.audioStartedRound = qIdx; // musique déjà audible
    expect('ok' in recordBingoTap(room, 'p1', cellId, Date.now())).toBe(true);
    applyBingoReveal(room, qIdx);
    expect(room.scores!.p1).toBe(170);
    expect(room.bingo!.stageStop).toBeUndefined();
    expect(room.bingo!.originalStage).toBeUndefined();
  });
});

describe('règles du salon d’attente', () => {
  test('un texte exact par jeu actuel', () => {
    for (const g of ['blindtest', 'bingo_express', 'bingo_classique', 'bingo_defi', 'bingo_original']) {
      const rules = gameRulesFor(g);
      expect(rules).not.toBeNull();
      expect(rules!.lines.length).toBeGreaterThanOrEqual(4);
    }
    expect(gameRulesFor('bingo_original')!.lines.join(' ')).toContain('3 étapes');
    expect(gameRulesFor('bingo_original')!.lines.join(' ')).toContain('10 secondes');
    expect(gameRulesFor('bingo_defi')!.lines.join(' ')).toContain('défi flash');
    expect(gameRulesFor('blindtest')!.lines.join(' ')).toContain('15 secondes');
    expect(gameRulesFor('quiz')).toBeNull();
  });

  test('affichées dans les lobbys hôte, joueur et TV', () => {
    for (const f of ['HostLobbyScreen', 'PlayerLobbyScreen', 'TvScreen']) {
      const src = readFileSync(`src/components/screens/${f}.tsx`, 'utf8');
      expect(src).toContain('GameRules');
    }
  });
});
