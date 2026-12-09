import { describe, expect, test } from 'bun:test';
import { validateArcadeEvent } from '../src/server/game';
import { catchSchedule, frenzySchedule, memorySequence, reflexDelayMs } from '../src/lib/arcade';
import { Room } from '../src/types';

function arcadeRoom(gameType: Room['gameType'], startedAt: number): Room {
  return {
    title: 'Arcade', gameType, hostPlays: true,
    questions: [{ id: 'a', url: '', title: 'Manche', choices: ['🍕', '⭐'], answer: 0 }],
    phase: 'music', currentQ: 0,
    players: { p1: { id: 'p1', name: 'P1', avatar: 'a' } },
    answers: {}, scores: {}, musicStartedAt: startedAt, createdAt: startedAt,
    arcade: { seed: 12345, events: {} },
  };
}

describe('schedules arcade déterministes', () => {
  test('catch/frenzy reproductibles et bornés', () => {
    expect(catchSchedule(42)).toEqual(catchSchedule(42));
    expect(frenzySchedule(42).length).toBeGreaterThan(20);
    expect(catchSchedule(42).every((i) => i.atMs < 30000)).toBe(true);
  });
  test('mémoire s’allonge, réflexe borné', () => {
    expect(memorySequence(7, 0).length).toBe(3);
    expect(memorySequence(7, 4).length).toBe(7);
    expect(reflexDelayMs(7, 0)).toBeGreaterThanOrEqual(1800);
    expect(reflexDelayMs(7, 0)).toBeLessThanOrEqual(5600);
  });
});

describe('validateArcadeEvent', () => {
  test('catch : objet vivant scoré, doublon et hors fenêtre refusés', () => {
    const start = 1_000_000;
    const room = arcadeRoom('catch', start);
    const item = catchSchedule(12345).find((i) => i.kind === 'normal')!;
    const at = start + item.atMs + 400;
    const ok = validateArcadeEvent(room, 'p1', { kind: 'catch', itemId: item.id }, at);
    expect('points' in ok && ok.points).toBe(100);
    const dup = validateArcadeEvent(room, 'p1', { kind: 'catch', itemId: item.id }, at + 300);
    expect('error' in dup).toBe(true);
    const late = catchSchedule(12345)[10];
    const hors = validateArcadeEvent(room, 'p1', { kind: 'catch', itemId: late.id }, start + 100);
    expect('error' in hors).toBe(true);
    expect(room.scores?.p1).toBe(100);
  });
  test('frenzy : moisie pénalise', () => {
    const start = 2_000_000;
    const room = arcadeRoom('frenzy', start);
    const rotten = frenzySchedule(12345).find((i) => i.kind === 'rotten')!;
    const res = validateArcadeEvent(room, 'p1', { kind: 'tap', itemId: rotten.id }, start + rotten.atMs + 200);
    expect('points' in res && res.points).toBe(-120);
  });
  test('memory : séquence exacte scorée, une seule soumission', () => {
    const start = 3_000_000;
    const room = arcadeRoom('memory', start);
    const seq = memorySequence(12345, 0);
    const res = validateArcadeEvent(room, 'p1', { kind: 'sequence', sequence: seq }, start + 8000);
    expect('points' in res && res.points).toBeGreaterThan(700);
    const again = validateArcadeEvent(room, 'p1', { kind: 'sequence', sequence: seq }, start + 9000);
    expect('error' in again).toBe(true);
  });
  test('reflex : faux départ pénalisé, réaction scorée', () => {
    const start = 4_000_000;
    const delay = reflexDelayMs(12345, 0);
    const room1 = arcadeRoom('reflex', start);
    const faux = validateArcadeEvent(room1, 'p1', { kind: 'reflex' }, start + delay - 500);
    expect('points' in faux && faux.points).toBe(-200);
    const room2 = arcadeRoom('reflex', start);
    const ok = validateArcadeEvent(room2, 'p1', { kind: 'reflex' }, start + delay + 250);
    expect('points' in ok && ok.points).toBeGreaterThan(800);
  });
  test('joueur inconnu refusé', () => {
    const room = arcadeRoom('catch', 5_000_000);
    const res = validateArcadeEvent(room, 'inconnu', { kind: 'catch', itemId: 'c0' }, 5_001_000);
    expect('error' in res).toBe(true);
  });
});
