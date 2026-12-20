import { describe, expect, test } from 'bun:test';
import { bingoSpeedBonus } from '../src/lib/bingo';
import { applyBingoReveal, initBingoState, recordBingoTap, resumeOriginalStage, sanitizeRoomForClient } from '../src/server/game';
import { GameType, Question, Room } from '../src/types';

function makeRoom(gameType: GameType, poolSize: number): Room {
  const questions: Question[] = Array.from({ length: poolSize }, (_, i) => ({
    id: i, url: '', title: `Titre ${i}`, choices: [`Artiste ${i}`, 'Faux'], answer: 0,
  }));
  const room: Room = {
    title: 'Test vitesse', gameType, hostPlays: true, questions,
    phase: 'music', currentQ: 0,
    players: { p1: { id: 'p1', name: 'Léa', avatar: 'a' }, p2: { id: 'p2', name: 'Hugo', avatar: 'a' } },
    answers: {}, scores: {}, musicStartedAt: 1_000_000, audioStartedRound: 0, createdAt: 1_000_000,
  };
  initBingoState(room);
  return room;
}

function musicalQuineSetup(room: Room) {
  for (const playerId of ['p1', 'p2']) {
    const grid = room.bingo!.grids[playerId];
    grid[0].stamped = grid[1].stamped = grid[2].stamped = true;
    room.bingoInternal!.cellQuestion[playerId][grid[3].id] = 0;
  }
}

describe('points vitesse et bonus premier bingo', () => {
  test('barème rapidité musical 30 s et limites', () => {
    expect(bingoSpeedBonus(0, 30)).toBe(10);
    expect(bingoSpeedBonus(1000, 30)).toBe(10);
    expect(bingoSpeedBonus(5000, 30)).toBe(8);
    expect(bingoSpeedBonus(10000, 30)).toBe(7);
    expect(bingoSpeedBonus(20000, 30)).toBe(3);
    expect(bingoSpeedBonus(30000, 30)).toBe(0);
    expect(bingoSpeedBonus(45000, 30)).toBe(0);
    expect(bingoSpeedBonus(-1000, 30)).toBe(10);
  });

  test('musical même manche : plus rapide premier, suivant bonus normal', () => {
    const room = makeRoom('bingo_classique', 40);
    musicalQuineSetup(room);
    recordBingoTap(room, 'p1', room.bingo!.grids.p1[3].id, 1_010_000);
    recordBingoTap(room, 'p2', room.bingo!.grids.p2[3].id, 1_005_000);
    const safe = sanitizeRoomForClient(room);
    expect(safe.bingo!.attempts['0'].p2).toEqual({ cellId: null, ts: 1_005_000, masked: true });
    expect(safe.scores!.p2 || 0).toBe(0);
    applyBingoReveal(room, 0, 1_031_000);
    expect(room.bingo!.attempts['0'].p2).toMatchObject({ points: 168, speedBonus: 8, firstBonus: 50 });
    expect(room.bingo!.attempts['0'].p1).toMatchObject({ points: 117, speedBonus: 7, firstBonus: 0 });
    expect(room.bingo!.firstMilestones!.quine).toEqual(['p2']);
    expect(room.bingo!.announcements.find((a) => a.playerId === 'p2')).toMatchObject({ points: 150, firstBonus: 50 });
    expect(room.bingo!.announcements.find((a) => a.playerId === 'p1')).toMatchObject({ points: 100 });
  });

  test('musical égalité exacte : bonus premier partagé, jamais doublé', () => {
    const room = makeRoom('bingo_classique', 40);
    musicalQuineSetup(room);
    recordBingoTap(room, 'p1', room.bingo!.grids.p1[3].id, 1_005_000);
    recordBingoTap(room, 'p2', room.bingo!.grids.p2[3].id, 1_005_000);
    applyBingoReveal(room, 0, 1_031_000);
    expect(room.bingo!.attempts['0'].p1.firstBonus).toBe(25);
    expect(room.bingo!.attempts['0'].p2.firstBonus).toBe(25);
    expect(room.bingo!.firstMilestones!.quine).toEqual(['p1', 'p2']);
  });

  test('joker +5 s : fenêtre rapidité inchangée, base conservée après 30 s', () => {
    const room = makeRoom('bingo_classique', 40);
    const grid = room.bingo!.grids.p1;
    room.bingoInternal!.cellQuestion.p1[grid[0].id] = 0;
    room.players!.p1.jokerUsed = 'time';
    room.players!.p1.jokerState = { timeRound: 0, timeBonusUntil: 1_035_000 };
    expect('ok' in recordBingoTap(room, 'p1', grid[0].id, 1_032_000)).toBe(true);
    applyBingoReveal(room, 0, 1_036_000);
    expect(room.bingo!.attempts['0'].p1).toMatchObject({ points: 10, speedBonus: 0, firstBonus: 0 });
  });

  test('Original : rapidité sur cadence, rattrapage sans bonus, premier unique', () => {
    const room = makeRoom('bingo_original', 75);
    room.originalDrawIntervalSec = 10;
    for (const playerId of ['p1', 'p2']) {
      const grid = room.bingo!.grids[playerId];
      [0, 1, 2, 3].forEach((i) => { grid[i].stamped = true; });
    }
    const p1Cell = room.bingo!.grids.p1[4];
    const n1 = room.bingoInternal!.cellNumber!.p1[p1Cell.id];
    room.bingo!.currentNumber = n1;
    room.bingo!.drawnNumbers = [n1];
    room.musicStartedAt = 1_000_000;
    // Clic à 5 s sur cadence 10 s : rapidité +5, quine 100 + premier 50
    expect(recordBingoTap(room, 'p1', p1Cell.id, 1_005_000))
      .toMatchObject({ ok: true, points: 165, speedBonus: 5, firstBonus: 50 });
    expect(resumeOriginalStage(room)).toBe(true);
    // p2 complète sa quine plus tard : bonus normal, pas de premier
    const p2Cell = room.bingo!.grids.p2[4];
    const n2 = room.bingoInternal!.cellNumber!.p2[p2Cell.id];
    room.currentQ = 1;
    room.bingo!.currentNumber = n2;
    room.bingo!.drawnNumbers = [n1, n2];
    room.musicStartedAt = 1_020_000;
    expect(recordBingoTap(room, 'p2', p2Cell.id, 1_020_000))
      .toMatchObject({ ok: true, points: 120, speedBonus: 10, firstBonus: 0 });
    // Rattrapage d'un ancien numéro : base seule
    const oldCell = room.bingo!.grids.p1.find((c) => c.kind === 'number' && !c.stamped)!;
    room.bingo!.drawnNumbers.push(room.bingoInternal!.cellNumber!.p1[oldCell.id]);
    expect(recordBingoTap(room, 'p1', oldCell.id, 1_021_000))
      .toMatchObject({ ok: true, points: 10, speedBonus: 0, firstBonus: 0 });
    // Reconnexion / persistance : état sérialisé puis relu, totaux intacts
    const restored = JSON.parse(JSON.stringify(room)) as Room;
    expect(restored.bingo!.firstMilestones!.quine).toEqual(['p1']);
    expect(restored.bingo!.speedBonusTotals).toMatchObject({ p1: 5, p2: 10 });
    expect(restored.bingo!.firstBonusTotals).toMatchObject({ p1: 50 });
  });
});
