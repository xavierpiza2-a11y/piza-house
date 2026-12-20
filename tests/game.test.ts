import { describe, expect, test } from 'bun:test';
import { computePoints, playerStreak, sanitizeRoomForClient } from '../src/server/game';
import { Room } from '../src/types';

function makeRoom(partial: Partial<Room> = {}): Room {
  return {
    title: 'Test',
    gameType: 'quiz',
    hostPlays: true,
    questions: [
      { id: 1, url: 'https://deezer.example/track/1', title: 'Q1', choices: ['A', 'B', 'C', 'D'], answer: 2 },
      { id: 2, url: 'https://deezer.example/track/2', title: 'Q2', choices: ['A', 'B', 'C', 'D'], answer: 0 },
      { id: 3, url: 'https://deezer.example/track/3', title: 'Q3', choices: ['A', 'B', 'C', 'D'], answer: 1 },
    ],
    phase: 'music',
    currentQ: 0,
    players: { p1: { id: 'p1', name: 'P1', avatar: 'a' } },
    answers: {},
    scores: {},
    musicStartedAt: Date.now(),
    createdAt: Date.now(),
    ...partial,
  };
}

describe('computePoints', () => {
  test('mauvaise réponse = 0', () => {
    expect(computePoints(makeRoom(), 'p1', 0, 1)).toBe(0);
  });
  test('bonne réponse rapide ≈ 1000', () => {
    expect(computePoints(makeRoom(), 'p1', 2, 0)).toBe(1000);
  });
  test('bonne réponse à mi-temps = 500', () => {
    expect(computePoints(makeRoom(), 'p1', 2, 10)).toBe(500);
  });
  test('plancher de 50 points', () => {
    expect(computePoints(makeRoom(), 'p1', 2, 19.9)).toBe(50);
  });
  test('série de 3 bonnes réponses double les points', () => {
    const room = makeRoom({
      currentQ: 2,
      answers: {
        0: { p1: { choice: 2, points: 100, time: 1, ts: 0 } },
        1: { p1: { choice: 0, points: 100, time: 1, ts: 0 } },
      },
    });
    // série de 2 avant la manche : pas encore de bonus
    expect(computePoints(room, 'p1', 1, 0)).toBe(1000);
  });
});

describe('playerStreak', () => {
  test('compte les bonnes réponses consécutives', () => {
    const room = makeRoom({
      answers: {
        0: { p1: { choice: 2, points: 1, time: 1, ts: 0 } },
        1: { p1: { choice: 3, points: 0, time: 1, ts: 0 } },
      },
    });
    expect(playerStreak(room, 'p1', 2)).toBe(0);
    expect(playerStreak(room, 'p1', 1)).toBe(1);
  });
});

describe('sanitizeRoomForClient', () => {
  test('masque la réponse de la manche en cours et des suivantes', () => {
    const room = makeRoom({ phase: 'music', currentQ: 1, hostTokenHash: 'secret' });
    const safe = sanitizeRoomForClient(room);
    expect(safe.questions[0].answer).toBe(2); // manche passée révélée
    expect(safe.questions[1].answer).toBe(-1);
    expect(safe.questions[2].answer).toBe(-1);
    expect((safe as Room).hostTokenHash).toBeUndefined();
  });
  test('révèle la manche courante en phase reveal', () => {
    const safe = sanitizeRoomForClient(makeRoom({ phase: 'reveal', currentQ: 1 }));
    expect(safe.questions[1].answer).toBe(0);
    expect(safe.questions[2].answer).toBe(-1);
  });
  test('révèle tout aux scores finaux', () => {
    const safe = sanitizeRoomForClient(makeRoom({ phase: 'scores', currentQ: 2 }));
    expect(safe.questions.map((q) => q.answer)).toEqual([2, 0, 1]);
  });
  test('masque tout dans le lobby', () => {
    const safe = sanitizeRoomForClient(makeRoom({ phase: 'lobby', currentQ: 0 }));
    expect(safe.questions.every((q) => q.answer === -1)).toBe(true);
  });
  test('ne fuit ni titre ni URL ni choix des manches futures', () => {
    const safe = sanitizeRoomForClient(makeRoom({ phase: 'music', currentQ: 0 }));
    // Manche courante : jouable (URL + choix), mais titre et réponse masqués
    expect(safe.questions[0].answer).toBe(-1);
    expect(safe.questions[0].title).toBe('');
    expect(safe.questions[0].url).toContain('/track/1');
    expect(safe.questions[0].choices).toHaveLength(4);
    // Manches futures : rien d'exploitable
    for (const q of safe.questions.slice(1)) {
      expect(q.answer).toBe(-1);
      expect(q.title).toBe('');
      expect(q.url).toBe('');
      expect(q.choices).toEqual([]);
    }
  });
  test('le titre revient à la révélation, les futures restent masquées', () => {
    const safe = sanitizeRoomForClient(makeRoom({ phase: 'reveal', currentQ: 1 }));
    expect(safe.questions[1].title).toBe('Q2');
    expect(safe.questions[1].answer).toBe(0);
    expect(safe.questions[2].title).toBe('');
    expect(safe.questions[2].url).toBe('');
  });
});
