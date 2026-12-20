import { describe, expect, test } from 'bun:test';
import {
  FINISHED_RECONNECT_MAX_AGE_MS,
  RECONNECT_MAX_AGE_MS,
  normalizeReconnectSession,
  reconnectDecision,
  stampReconnectSession,
} from '../src/lib/reconnect';

const NOW = 1_800_000_000_000;
const base = {
  role: 'player' as const,
  code: 'abc12',
  playerId: 'p123',
  name: 'Léa',
  title: 'Blind test',
  savedAt: NOW - 60_000,
};
const room = (phase: string, createdAt = NOW - 120_000) => ({ phase, createdAt } as any);

describe('normalizeReconnectSession', () => {
  test('normalise le code et conserve identité et horodatage', () => {
    expect(normalizeReconnectSession(base)).toEqual({ ...base, code: 'ABC12' });
  });

  test('rejette les sessions illisibles ou incomplètes', () => {
    expect(normalizeReconnectSession(null)).toBeNull();
    expect(normalizeReconnectSession({ role: 'player' })).toBeNull();
    expect(normalizeReconnectSession({ ...base, code: '!!' })).toBeNull();
    expect(normalizeReconnectSession({ ...base, role: 'admin' })).toBeNull();
  });
});

describe('reconnectDecision', () => {
  test('propose la reprise hôte ou joueur si la partie existe encore', () => {
    expect(reconnectDecision(base, { status: 'found', room: room('music') }, NOW)).toBe('offer');
    expect(
      reconnectDecision({ ...base, role: 'mj' }, { status: 'found', room: room('lobby') }, NOW)
    ).toBe('offer');
  });

  test('propose encore la reprise en phase scores récente (voir le final / revanche)', () => {
    expect(reconnectDecision(base, { status: 'found', room: room('scores') }, NOW)).toBe('offer');
  });

  test('nettoie si la partie a disparu', () => {
    expect(reconnectDecision(base, { status: 'missing' }, NOW)).toBe('clear');
  });

  test('ne nettoie pas sur une erreur réseau passagère, mais ne propose rien', () => {
    expect(reconnectDecision(base, { status: 'unknown' }, NOW)).toBe('keep');
  });

  test('nettoie une session trop ancienne', () => {
    const old = { ...base, savedAt: NOW - RECONNECT_MAX_AGE_MS - 1 };
    expect(reconnectDecision(old, { status: 'found', room: room('music') }, NOW)).toBe('clear');
  });

  test('nettoie une partie terminée depuis longtemps', () => {
    const old = { ...base, savedAt: NOW - FINISHED_RECONNECT_MAX_AGE_MS - 1 };
    expect(reconnectDecision(old, { status: 'found', room: room('scores') }, NOW)).toBe('clear');
  });

  test('ancienne session sans horodatage : jugée sur l’âge de la partie', () => {
    const legacy = { ...base, savedAt: undefined };
    expect(reconnectDecision(legacy, { status: 'found', room: room('music') }, NOW)).toBe('offer');
    expect(
      reconnectDecision(
        legacy,
        { status: 'found', room: room('music', NOW - RECONNECT_MAX_AGE_MS - 1) },
        NOW
      )
    ).toBe('clear');
  });
});

describe('stampReconnectSession', () => {
  test('horodate sans exposer de secret supplémentaire', () => {
    const stamped = stampReconnectSession({ role: 'mj', code: 'xyz99', playerId: 'u1' }, NOW);
    expect(stamped).toEqual({ role: 'mj', code: 'XYZ99', playerId: 'u1', savedAt: NOW });
    expect(Object.keys(stamped)).not.toContain('hostToken');
  });
});
