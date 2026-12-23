import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import { applicableJokersForGame, SHOP_JOKERS } from '../src/lib/shop';
import {
  activateJoker,
  applyBingoReveal,
  initBingoState,
  recordBingoTap,
} from '../src/server/game';
import { GameType, Question, Room } from '../src/types';

// Nouveaux jokers bingos musicaux validés par Xavier (23 décembre 2026) :
// Rattrapage 60, Seconde grille 70, Tampon souvenir 40, Échange 80.
// Blind Test, Bingo Original et Loto inchangés.

function makeRoom(gameType: GameType = 'bingo_classique', poolSize = 40): Room {
  const questions: Question[] = Array.from({ length: poolSize }, (_, i) => ({
    id: i, url: '', title: `Titre ${i}`, choices: [`Artiste ${i}`, 'Faux'], answer: 0,
  }));
  const room: Room = {
    title: 'Test jokers musicaux', gameType, hostPlays: true, questions,
    phase: 'music', currentQ: 0,
    players: { p1: { id: 'p1', name: 'Léa', avatar: 'a' }, p2: { id: 'p2', name: 'Hugo', avatar: 'a' } },
    answers: {}, scores: {}, musicStartedAt: 1_000_000, audioStartedRound: 0, createdAt: 1_000_000,
  };
  initBingoState(room);
  return room;
}

describe('catalogue et modes des nouveaux jokers', () => {
  test('prix validés et affichage seulement en bingo musical', () => {
    const prices = Object.fromEntries(SHOP_JOKERS.map((j) => [j.id, j.price]));
    expect(prices).toMatchObject({ catchup: 60, regrid: 70, souvenir: 40, swap: 80 });
    for (const g of ['bingo_classique', 'bingo_express', 'bingo_defi']) {
      expect(applicableJokersForGame(g)).toEqual(
        ['time', 'second', 'regrid', 'catchup', 'souvenir', 'swap', 'shield', 'double']
      );
    }
    expect(applicableJokersForGame('blindtest')).toEqual(['hint', 'time', 'shield', 'double']);
    expect(applicableJokersForGame('bingo_original')).toEqual(['double']);
    expect(applicableJokersForGame('loto_traditionnel')).toEqual(['double']);
  });

  test('images 3D branchées boutique et pastilles', () => {
    const assets = readFileSync(join(import.meta.dir, '../src/lib/assets3d.ts'), 'utf8');
    for (const id of ['catchup', 'regrid', 'souvenir', 'swap']) {
      expect(assets).toContain(`joker-${id}.webp`);
      expect(assets).toContain(`${id}: joker`);
    }
    const bar = readFileSync(join(import.meta.dir, '../src/components/JokerBar.tsx'), 'utf8');
    expect(bar).toContain('SELECTION_JOKERS');
    expect(bar).toContain('useOnCell');
  });

  test('refusés hors bingo musical, sans consommer le type', () => {
    for (const gameType of ['blindtest', 'bingo_original', 'loto_traditionnel'] as GameType[]) {
      const room = makeRoom(gameType, gameType === 'blindtest' ? 20 : 90);
      for (const jokerId of ['catchup', 'regrid', 'souvenir', 'swap'] as const) {
        const res = activateJoker(room, 'p1', jokerId, 1_005_000, undefined, 'x');
        expect('error' in res).toBe(true);
      }
      expect(room.players!.p1.jokersUsed || []).toEqual([]);
    }
  });
});

describe('joker Rattrapage', () => {
  test('révélation : case oubliée tamponnée, 10 pts sans rapidité', () => {
    const room = makeRoom();
    const grid = room.bingo!.grids.p1;
    room.bingoInternal!.cellQuestion.p1[grid[0].id] = 0;
    // Pas de tentative sur la manche 0, révélation, puis rattrapage.
    applyBingoReveal(room, 0, 1_031_000);
    room.phase = 'reveal';
    const res = activateJoker(room, 'p1', 'catchup', 1_035_000, undefined, grid[0].id);
    expect(res).toMatchObject({ ok: true, points: 10 });
    expect(grid[0].stamped).toBe(true);
    expect(room.scores!.p1).toBe(10);
    expect(room.answers![0].p1).toMatchObject({ choice: 0, points: 10 });
  });

  test('manche suivante acceptée, case qui ne correspond pas refusée', () => {
    const room = makeRoom();
    const grid = room.bingo!.grids.p1;
    room.bingoInternal!.cellQuestion.p1[grid[0].id] = 0;
    room.bingoInternal!.cellQuestion.p1[grid[1].id] = 5;
    applyBingoReveal(room, 0, 1_031_000);
    room.phase = 'music';
    room.currentQ = 1;
    room.musicStartedAt = 1_040_000;
    room.audioStartedRound = 1;
    const wrong = activateJoker(room, 'p1', 'catchup', 1_045_000, undefined, grid[1].id);
    expect('error' in wrong).toBe(true);
    expect(room.players!.p1.jokersUsed || []).toEqual([]);
    const ok = activateJoker(room, 'p1', 'catchup', 1_046_000, undefined, grid[0].id);
    expect(ok).toMatchObject({ ok: true, points: 10 });
    expect(grid[0].stamped).toBe(true);
  });

  test('trop tard (2 manches après) et case déjà tamponnée refusés', () => {
    const room = makeRoom();
    const grid = room.bingo!.grids.p1;
    room.bingoInternal!.cellQuestion.p1[grid[0].id] = 0;
    applyBingoReveal(room, 0, 1_031_000);
    room.phase = 'music';
    room.currentQ = 2;
    expect('error' in activateJoker(room, 'p1', 'catchup', 1_100_000, undefined, grid[0].id)).toBe(true);
    room.currentQ = 1;
    grid[0].stamped = true;
    expect('error' in activateJoker(room, 'p1', 'catchup', 1_100_000, undefined, grid[0].id)).toBe(true);
  });
});

describe('joker Seconde grille', () => {
  test('après tentative : nouvel essai accepté, sans bonus rapidité, un seul', () => {
    const room = makeRoom();
    const grid = room.bingo!.grids.p1;
    room.bingoInternal!.cellQuestion.p1[grid[0].id] = 9; // mauvaise case
    room.bingoInternal!.cellQuestion.p1[grid[1].id] = 0; // bonne case
    expect('ok' in recordBingoTap(room, 'p1', grid[0].id, 1_003_000)).toBe(true);
    // Sans joker : deuxième tentative refusée.
    expect('error' in recordBingoTap(room, 'p1', grid[1].id, 1_004_000)).toBe(true);
    const res = activateJoker(room, 'p1', 'regrid', 1_005_000);
    expect(res).toMatchObject({ ok: true });
    const tap = recordBingoTap(room, 'p1', grid[1].id, 1_006_000);
    expect(tap).toMatchObject({ ok: true, regridUsed: true });
    // Troisième tentative refusée.
    expect('error' in recordBingoTap(room, 'p1', grid[2].id, 1_007_000)).toBe(true);
    applyBingoReveal(room, 0, 1_031_000);
    expect(room.bingo!.attempts['0'].p1).toMatchObject({ correct: true, points: 10, speedBonus: 0 });
    expect(grid[1].stamped).toBe(true);
  });

  test('avant tentative et après révélation : refusé', () => {
    const room = makeRoom();
    expect('error' in activateJoker(room, 'p1', 'regrid', 1_005_000)).toBe(true);
    const grid = room.bingo!.grids.p1;
    recordBingoTap(room, 'p1', grid[0].id, 1_003_000);
    room.phase = 'reveal';
    expect('error' in activateJoker(room, 'p1', 'regrid', 1_035_000)).toBe(true);
    expect(room.players!.p1.jokersUsed || []).toEqual([]);
  });
});

describe('joker Tampon souvenir', () => {
  test('case marquée tamponnée seule quand le titre sort, sans rapidité', () => {
    const room = makeRoom();
    const grid = room.bingo!.grids.p1;
    room.bingoInternal!.cellQuestion.p1[grid[0].id] = 2;
    const res = activateJoker(room, 'p1', 'souvenir', 1_005_000, undefined, grid[0].id);
    expect(res).toMatchObject({ ok: true });
    expect(room.players!.p1.jokerState?.souvenirCellId).toBe(grid[0].id);
    applyBingoReveal(room, 0, 1_031_000);
    expect(grid[0].stamped).toBe(false);
    room.currentQ = 2;
    applyBingoReveal(room, 2, 1_100_000);
    expect(grid[0].stamped).toBe(true);
    expect(room.scores!.p1).toBe(10);
    expect(room.answers![2].p1).toMatchObject({ choice: 0, points: 10 });
    expect(room.players!.p1.jokerState?.souvenirCellId).toBeUndefined();
  });

  test('jamais rétroactif : titre déjà révélé avant le marquage', () => {
    const room = makeRoom();
    const grid = room.bingo!.grids.p1;
    room.bingoInternal!.cellQuestion.p1[grid[0].id] = 0;
    applyBingoReveal(room, 0, 1_031_000);
    room.phase = 'reveal';
    expect('ok' in activateJoker(room, 'p1', 'souvenir', 1_035_000, undefined, grid[0].id)).toBe(true);
    room.currentQ = 1;
    applyBingoReveal(room, 1, 1_070_000);
    expect(grid[0].stamped).toBe(false);
    expect(room.scores!.p1 || 0).toBe(0);
  });

  test('coexiste avec une tentative de la même manche, points fusionnés', () => {
    const room = makeRoom();
    const grid = room.bingo!.grids.p1;
    room.bingoInternal!.cellQuestion.p1[grid[0].id] = 0; // souvenir
    room.bingoInternal!.cellQuestion.p1[grid[1].id] = 7; // tentative fausse
    activateJoker(room, 'p1', 'souvenir', 1_002_000, undefined, grid[0].id);
    recordBingoTap(room, 'p1', grid[1].id, 1_003_000);
    applyBingoReveal(room, 0, 1_031_000);
    expect(grid[0].stamped).toBe(true);
    expect(room.scores!.p1).toBe(10);
    expect(room.answers![0].p1).toMatchObject({ choice: 0, points: 10 });
  });
});

describe('joker Échange', () => {
  test('case remplacée par un titre du réservoir pas encore joué, avant la moitié', () => {
    const room = makeRoom();
    const grid = room.bingo!.grids.p1;
    const cell = grid.find((c) => c.kind === 'track')!;
    const before = room.bingoInternal!.cellQuestion.p1[cell.id];
    const res = activateJoker(room, 'p1', 'swap', 1_005_000, undefined, cell.id);
    expect(res).toMatchObject({ ok: true });
    const after = room.bingoInternal!.cellQuestion.p1[cell.id];
    expect(after).not.toBe(before);
    expect(after).toBeGreaterThan(0); // jamais le titre en cours ni un passé
    expect(cell.label).toBe(`Titre ${after}`);
    // Aucun doublon de titre sur la grille.
    const values = Object.values(room.bingoInternal!.cellQuestion.p1);
    expect(new Set(values).size).toBe(values.length);
  });

  test('après la moitié et case tamponnée : refusé', () => {
    const room = makeRoom();
    const grid = room.bingo!.grids.p1;
    room.currentQ = 20; // moitié de 40
    expect('error' in activateJoker(room, 'p1', 'swap', 1_005_000, undefined, grid[0].id)).toBe(true);
    room.currentQ = 19;
    grid[0].stamped = true;
    expect('error' in activateJoker(room, 'p1', 'swap', 1_005_000, undefined, grid[0].id)).toBe(true);
    expect(room.players!.p1.jokersUsed || []).toEqual([]);
  });
});

describe('maximum 3 types différents avec les nouveaux jokers', () => {
  test('3 nouveaux types cumulables, même type et 4e refusés', () => {
    const room = makeRoom();
    const grid = room.bingo!.grids.p1;
    expect('ok' in activateJoker(room, 'p1', 'souvenir', 1_002_000, undefined, grid[0].id)).toBe(true);
    expect('ok' in activateJoker(room, 'p1', 'swap', 1_003_000, undefined, grid[1].id)).toBe(true);
    recordBingoTap(room, 'p1', grid[2].id, 1_004_000);
    expect('ok' in activateJoker(room, 'p1', 'regrid', 1_005_000)).toBe(true);
    expect(room.players!.p1.jokersUsed).toEqual(['souvenir', 'swap', 'regrid']);
    expect('error' in activateJoker(room, 'p1', 'catchup', 1_006_000, undefined, grid[3].id)).toBe(true);
    expect('error' in activateJoker(room, 'p1', 'souvenir', 1_006_000, undefined, grid[3].id)).toBe(true);
  });
});
