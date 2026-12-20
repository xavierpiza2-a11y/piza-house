import { describe, expect, test } from 'bun:test';
import {
  BINGO_ORIGINAL_FORMAT,
  BINGO_PRESETS,
  bingoChallengeForRound,
  cellMatchesQuestion,
  completedLines,
  dedupePool,
  generateDrawOrder,
  generateGrid,
  generateNumberGrid,
  gridSignature,
  isCartonPlein,
  missingOne,
  usableCategories,
} from '../src/lib/bingo';
import {
  advanceBingoDraw,
  applyBingoReveal,
  awardBingoChallenge,
  ensureBingoGrid,
  initBingoState,
  recordBingoTap,
  sanitizeRoomForClient,
} from '../src/server/game';
import { GameType, Question, Room } from '../src/types';

// RNG déterministe pour des tests stables
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makePool(n: number): Question[] {
  return Array.from({ length: n }, (_, i) => ({
    id: i,
    url: `https://www.deezer.com/track/${1000 + i}`,
    title: i % 7 === 0 ? `Love Song Number ${i}` : `Titre ${i}`,
    choices: [`Artiste ${i}`, 'Faux 1', 'Faux 2', 'Faux 3'],
    answer: 0,
  }));
}

function makeRoom(gameType: GameType, poolSize: number): Room {
  return {
    title: 'Test bingo',
    gameType,
    hostPlays: true,
    questions: makePool(poolSize),
    phase: 'music',
    currentQ: 0,
    players: {
      p1: { id: 'p1', name: 'P1', avatar: 'a' },
      p2: { id: 'p2', name: 'P2', avatar: 'a' },
    },
    answers: {},
    scores: {},
    musicStartedAt: Date.now(),
    audioStartedRound: 0, // musique déjà audible : compteur démarré
    createdAt: Date.now(),
  };
}

describe('presets bingo', () => {
  test('tailles et pools validés par Xavier', () => {
    expect(BINGO_PRESETS.bingo_express).toMatchObject({ size: 3, poolSize: 25, kind: 'music' });
    expect(BINGO_PRESETS.bingo_classique).toMatchObject({ size: 4, poolSize: 40, kind: 'music' });
    expect(BINGO_PRESETS.bingo_defi).toMatchObject({ size: 4, poolSize: 40, kind: 'music' });
    expect(BINGO_PRESETS.bingo_original).toMatchObject({ size: 5, poolSize: 75, kind: 'numbers', freeCenter: true });
  });
});

describe('grilles musicales', () => {
  test('grille 4×4 sans doublon de titre, libellés titre + réponse', () => {
    const pool = makePool(40);
    const grid = generateGrid(BINGO_PRESETS.bingo_classique, pool, seeded(42));
    expect(grid.cells).toHaveLength(16);
    const indexes = Object.values(grid.cellQuestion);
    expect(new Set(indexes).size).toBe(16);
    for (const cell of grid.cells) {
      expect(cell.label).toBe(pool[grid.cellQuestion[cell.id]].title);
      expect(cell.sublabel).toBe(pool[grid.cellQuestion[cell.id]].choices[0]);
      expect(cell.stamped).toBe(false);
    }
  });

  test('grilles uniques par joueur (serveur)', () => {
    const room = makeRoom('bingo_classique', 40);
    room.players!.p3 = { id: 'p3', name: 'P3', avatar: 'a' };
    room.players!.p4 = { id: 'p4', name: 'P4', avatar: 'a' };
    initBingoState(room);
    const sigs = Object.values(room.bingo!.grids).map(gridSignature);
    expect(new Set(sigs).size).toBe(4);
  });

  test('détection ligne, double ligne, carton, suspense', () => {
    const pool = makePool(25);
    const grid = generateGrid(BINGO_PRESETS.bingo_express, pool, seeded(7));
    const cells = grid.cells;
    cells[0].stamped = cells[1].stamped = true;
    expect(missingOne(cells, 3)).toBe('ligne');
    cells[2].stamped = true;
    expect(completedLines(cells, 3)).toBe(1);
    cells[3].stamped = cells[4].stamped = cells[5].stamped = true;
    expect(completedLines(cells, 3)).toBe(2);
    cells.forEach((c) => (c.stamped = true));
    expect(isCartonPlein(cells)).toBe(true);
    expect(missingOne(cells, 3)).toBeNull();
  });

  test('déduplication du pool', () => {
    const pool = makePool(5);
    pool.push({ ...pool[0] });
    expect(dedupePool(pool)).toHaveLength(5);
  });
});

describe('Bingo Défi : catégories honnêtes', () => {
  test('catégories déductibles des données, cases catégories dans la grille', () => {
    const pool = makePool(40);
    const usable = usableCategories(pool);
    expect(usable.length).toBeGreaterThan(0);
    const grid = generateGrid(BINGO_PRESETS.bingo_defi, pool, seeded(3));
    const catCells = grid.cells.filter((c) => c.kind === 'category');
    expect(catCells.length).toBeGreaterThan(0);
    expect(catCells.length).toBeLessThanOrEqual(4);
    // Une case catégorie ne matche que si le titre satisfait vraiment le prédicat
    for (const cell of catCells) {
      const matches = pool.filter((_, qi) =>
        cellMatchesQuestion(cell.id, qi, pool, grid.cellQuestion, grid.cellCategory)
      );
      expect(matches.length).toBeGreaterThanOrEqual(3);
      expect(matches.length).toBeLessThanOrEqual(20);
    }
  });

  test('défi flash toutes les 5 manches, bonus hôte une seule fois', () => {
    expect(bingoChallengeForRound(0)).toBeNull();
    expect(bingoChallengeForRound(4)).not.toBeNull();
    const room = makeRoom('bingo_defi', 40);
    room.currentQ = 4;
    room.phase = 'reveal';
    initBingoState(room);
    const ok = awardBingoChallenge(room, 'p1');
    expect('ok' in ok && ok.points).toBe(50);
    expect(room.scores!.p1).toBe(50);
    const again = awardBingoChallenge(room, 'p2');
    expect('error' in again).toBe(true);
  });
});

describe('validation serveur musicale', () => {
  test('une seule tentative par manche, tampon et points à la révélation', () => {
    const room = makeRoom('bingo_classique', 40);
    initBingoState(room);
    const grid = room.bingo!.grids.p1;
    const mapping = room.bingoInternal!.cellQuestion.p1;
    const correctCell = grid.find((c) => mapping[c.id] === room.currentQ);
    const wrongCell = grid.find((c) => mapping[c.id] !== room.currentQ)!;

    if (correctCell) {
      expect(recordBingoTap(room, 'p1', correctCell.id, Date.now())).toEqual({ ok: true });
      // Avant révélation : aucun tampon, aucun point, justesse non exposée
      expect(correctCell.stamped).toBe(false);
      expect(room.scores!.p1 || 0).toBe(0);
      expect(room.bingo!.attempts['0'].p1.correct).toBeUndefined();
      const safe = sanitizeRoomForClient(room);
      expect(safe.bingoInternal).toBeUndefined();
    } else {
      expect(recordBingoTap(room, 'p1', wrongCell.id, Date.now())).toEqual({ ok: true });
    }
    // Deuxième tentative refusée
    const second = recordBingoTap(room, 'p1', wrongCell.id, Date.now());
    expect('error' in second).toBe(true);

    applyBingoReveal(room, 0);
    const attempt = room.bingo!.attempts['0'].p1;
    if (correctCell) {
      expect(attempt.correct).toBe(true);
      expect(correctCell.stamped).toBe(true);
      expect(room.scores!.p1).toBe(20); // case 10 + rapidité 10
    } else {
      expect(attempt.correct).toBe(false);
      expect(room.scores!.p1 || 0).toBe(0);
    }
    // Idempotent : réappliquer ne double pas les points
    const before = room.scores!.p1 || 0;
    applyBingoReveal(room, 0);
    expect(room.scores!.p1 || 0).toBe(before);
  });

  test('quine annoncée et points cumulés', () => {
    const room = makeRoom('bingo_express', 25);
    initBingoState(room);
    const grid = room.bingo!.grids.p1;
    // Pré-tamponner 2 cases de la première ligne, jouer la 3e
    grid[0].stamped = grid[1].stamped = true;
    const targetIndex = room.bingoInternal!.cellQuestion.p1[grid[2].id];
    room.currentQ = targetIndex;
    room.musicStartedAt = Date.now();
    room.audioStartedRound = targetIndex;
    expect(recordBingoTap(room, 'p1', grid[2].id, Date.now())).toEqual({ ok: true });
    applyBingoReveal(room, targetIndex);
    expect(room.bingo!.milestones.p1.quine).toBe(true);
    expect(room.scores!.p1).toBe(170); // case 20 + quine 100 + premier 50
    expect(room.bingo!.announcements.some((a) => a.kind === 'quine')).toBe(true);
  });

  test('joueur en retard : grille générée à la volée', () => {
    const room = makeRoom('bingo_classique', 40);
    initBingoState(room);
    room.players!.late = { id: 'late', name: 'Late', avatar: 'a' };
    ensureBingoGrid(room, 'late');
    expect(room.bingo!.grids.late).toHaveLength(16);
  });
});

describe('Bingo Original : numéros 1-75 B-I-N-G-O', () => {
  test('grille uniquement des numéros, plages par colonne, centre libre', () => {
    const grid = generateNumberGrid(seeded(11));
    expect(grid.cells).toHaveLength(25);
    const center = grid.cells[12];
    expect(center.kind).toBe('free');
    expect(center.stamped).toBe(true);
    const numbers = grid.cells.filter((c) => c.kind === 'number');
    expect(numbers).toHaveLength(24);
    expect(new Set(numbers.map((c) => c.label)).size).toBe(24);
    numbers.forEach((cell) => {
      expect(cell.label).toMatch(/^\d+$/);
      expect(cell.sublabel).toBeUndefined();
      const idx = grid.cells.indexOf(cell);
      const col = idx % 5;
      const [lo, hi] = BINGO_ORIGINAL_FORMAT.columns[col];
      const n = Number(cell.label);
      expect(n).toBeGreaterThanOrEqual(lo);
      expect(n).toBeLessThanOrEqual(hi);
      expect(grid.cellNumber[cell.id]).toBe(n);
    });
  });

  test('tirage sans doublon, ordre gardé côté serveur', () => {
    const order = generateDrawOrder(seeded(5));
    expect(order).toHaveLength(75);
    expect(new Set(order).size).toBe(75);
    expect(Math.min(...order)).toBe(1);
    expect(Math.max(...order)).toBe(75);

    const room = makeRoom('bingo_original', 75);
    initBingoState(room);
    advanceBingoDraw(room);
    expect(room.bingo!.drawnNumbers).toHaveLength(1);
    expect(room.bingo!.currentNumber).toBe(room.bingo!.drawnNumbers![0]);
    const safe = sanitizeRoomForClient(room);
    expect(safe.bingoInternal).toBeUndefined(); // la suite du tirage ne fuit pas
  });

  test('clic numéro sorti tamponné tout de suite, rattrapage libre, pas sorti rien', () => {
    const room = makeRoom('bingo_original', 75);
    initBingoState(room);
    const grid = room.bingo!.grids.p1;
    const numberCell = grid.find((c) => c.kind === 'number')!;
    const n = room.bingoInternal!.cellNumber!.p1[numberCell.id];
    room.bingoInternal!.drawOrder = [n, ...room.bingoInternal!.drawOrder!.filter((x) => x !== n)];
    room.currentQ = 0;
    room.musicStartedAt = Date.now();
    advanceBingoDraw(room);
    expect(room.bingo!.currentNumber).toBe(n);

    // Tampon immédiat, sans révélation, points tout de suite
    expect(recordBingoTap(room, 'p1', numberCell.id, Date.now()))
      .toMatchObject({ ok: true, stamped: true, points: 20, speedBonus: 10 });
    expect(numberCell.stamped).toBe(true);
    expect(room.scores!.p1).toBe(20);
    // Re-clic : rien, pas de double point
    expect(recordBingoTap(room, 'p1', numberCell.id, Date.now()))
      .toMatchObject({ ok: true, stamped: false, points: 0 });
    expect(room.scores!.p1).toBe(20);
    // Numéro pas encore sorti : rien, aucune pénalité
    const notDrawn = grid.find(
      (c) => c.kind === 'number' && !c.stamped && room.bingoInternal!.cellNumber!.p1[c.id] !== n
    )!;
    expect(recordBingoTap(room, 'p1', notDrawn.id, Date.now()))
      .toMatchObject({ ok: true, stamped: false, points: 0, reason: 'not-drawn' });
    expect(notDrawn.stamped).toBe(false);
    // Rattrapage : quand il sort, le clic valide, même plusieurs manches après
    room.bingo!.drawnNumbers!.push(room.bingoInternal!.cellNumber!.p1[notDrawn.id]);
    room.currentQ = 5;
    expect(recordBingoTap(room, 'p1', notDrawn.id, Date.now()))
      .toMatchObject({ ok: true, stamped: true, points: 10 });
    expect(room.scores!.p1).toBe(30); // rattrapage : base seule
  });

  test('grilles numéros uniques par joueur', () => {
    const room = makeRoom('bingo_original', 75);
    room.players!.p3 = { id: 'p3', name: 'P3', avatar: 'a' };
    initBingoState(room);
    const sigs = Object.values(room.bingo!.grids).map(gridSignature);
    expect(new Set(sigs).size).toBe(3);
  });
});
