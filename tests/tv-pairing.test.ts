import { describe, expect, test } from 'bun:test';
import {
  TV_PAIRING_TTL_MS,
  TV_READ_SCOPE,
  TV_SESSION_TTL_MS,
  autoPairTvFromPresence,
  claimTvPairing,
  claimTvPairingById,
  cleanupTvPairingState,
  collectTvToken,
  createTvPairing,
  emptyTvPairingState,
  normalizeTvPairingState,
  resolveTvState,
  revokeTvSessionsForPresence,
  updateHostPresence,
  validateTvToken,
  type TvPairingState,
} from '../src/server/tvPairing';

const NOW = 1_800_000_000_000;
const HOST = 'user-xavier';
const OTHER_HOST = 'user-autre';

// Aléa déterministe (LCG) : les fonctions restent pures et reproductibles.
function seededRandom(seed = 42) {
  let s = seed >>> 0;
  return (size: number) => {
    const out = new Uint8Array(size);
    for (let i = 0; i < size; i += 1) {
      s = (s * 1664525 + 1013904223) >>> 0;
      out[i] = (s >>> 24) & 0xff;
    }
    return out;
  };
}

const opts = (now = NOW, seed = 42) => ({ now, randomBytes: seededRandom(seed) });

// Flux complet jusqu'au token, pour les tests qui partent d'une TV appairée.
function pairedTv(now = NOW) {
  const created = createTvPairing(emptyTvPairingState(), opts(now));
  const claimed = claimTvPairing(created.state, created.code, HOST, { now: now + 1000 });
  if (!claimed.ok) throw new Error('réclamation inattendue en échec');
  const collected = collectTvToken(claimed.state, created.pairingId, created.secret, {
    ...opts(now + 2000, 7),
  });
  if (!collected.ok) throw new Error('récupération inattendue en échec');
  return { created, claimed, collected };
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

describe('état sérialisable', () => {
  test('état vide et aller-retour JSON', () => {
    expect(emptyTvPairingState()).toEqual({ pairings: {}, sessions: {}, hostPresence: {} });
    const { collected } = pairedTv();
    const roundTripped = normalizeTvPairingState(
      JSON.parse(JSON.stringify(collected.state))
    );
    expect(roundTripped).toEqual(collected.state);
    expect(validateTvToken(roundTripped, collected.token, { now: NOW + 3000 })).not.toBeNull();
  });

  test('normalize écarte les entrées mal formées sans échouer', () => {
    expect(normalizeTvPairingState(null)).toEqual(emptyTvPairingState());
    expect(normalizeTvPairingState('nimporte quoi')).toEqual(emptyTvPairingState());
    const { collected } = pairedTv();
    const dirty = JSON.parse(JSON.stringify(collected.state)) as TvPairingState;
    (dirty.sessions as Record<string, unknown>).cassée = { id: 'cassée', scope: 'admin' };
    (dirty.pairings as Record<string, unknown>).cassé = { id: 42 };
    (dirty.hostPresence as Record<string, unknown>).cassée = { presenceId: 'x' };
    const cleaned = normalizeTvPairingState(dirty);
    expect(Object.keys(cleaned.sessions)).toEqual([collected.sessionId]);
    expect(Object.keys(cleaned.pairings)).toEqual([]);
    expect(cleaned.hostPresence[HOST]).toBeDefined();
    expect(cleaned.hostPresence.cassée).toBeUndefined();
  });
});

describe('createTvPairing', () => {
  test('code lisible, expiration 10 minutes, aucun secret en clair dans l’état', () => {
    const created = createTvPairing(emptyTvPairingState(), opts());
    expect(created.code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/);
    expect(created.pairingId).toStartWith('tvp_');
    expect(created.secret).toStartWith('tvps_');
    expect(created.createdAt).toBe(NOW);
    expect(created.expiresAt).toBe(NOW + TV_PAIRING_TTL_MS);
    expect(TV_PAIRING_TTL_MS).toBe(10 * 60 * 1000);

    const stored = JSON.stringify(created.state);
    expect(stored).not.toContain(created.secret);
    expect(stored).not.toContain(created.code);
    expect(stored).not.toContain(created.code.replace('-', ''));
    const record = created.state.pairings[created.pairingId];
    expect(record.codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(record.secretHash).toMatch(/^[0-9a-f]{64}$/);
    expect(record.claimedByPresenceId).toBeNull();
  });

  test('deux appairages successifs ont des identifiants, secrets et codes distincts', () => {
    const randomBytes = seededRandom(1);
    const first = createTvPairing(emptyTvPairingState(), { now: NOW, randomBytes });
    const second = createTvPairing(first.state, { now: NOW, randomBytes });
    expect(second.pairingId).not.toBe(first.pairingId);
    expect(second.secret).not.toBe(first.secret);
    expect(second.code).not.toBe(first.code);
    expect(Object.keys(second.state.pairings)).toHaveLength(2);
  });

  test('collision d’identifiant et de code : régénère au lieu d’écraser', () => {
    // File d’octets : le 2e appairage retombe d’abord sur l’id et le code du
    // 1er, puis sur des valeurs fraîches. Ordre de génération : id (16),
    // secret (32), code (16 octets lus).
    const queue: number[][] = [
      Array(16).fill(1), // id 1
      Array(32).fill(2), // secret 1
      Array(16).fill(3), // code 1
      Array(16).fill(1), // id 2 : collision
      Array(16).fill(4), // id 2 : ok
      Array(32).fill(5), // secret 2
      Array(16).fill(3), // code 2 : collision
      Array(16).fill(6), // code 2 : ok
    ];
    const randomBytes = (size: number) => {
      const next = queue.shift();
      if (!next || next.length !== size) throw new Error(`file désalignée (${size})`);
      return Uint8Array.from(next);
    };
    const first = createTvPairing(emptyTvPairingState(), { now: NOW, randomBytes });
    const second = createTvPairing(first.state, { now: NOW, randomBytes });
    expect(second.pairingId).not.toBe(first.pairingId);
    expect(second.code).not.toBe(first.code);
    expect(Object.keys(second.state.pairings)).toHaveLength(2);
  });

  test('purge les appairages expirés au passage', () => {
    const first = createTvPairing(emptyTvPairingState(), opts(NOW, 1));
    const later = NOW + TV_PAIRING_TTL_MS + 1;
    const second = createTvPairing(first.state, opts(later, 2));
    expect(second.state.pairings[first.pairingId]).toBeUndefined();
    expect(second.state.pairings[second.pairingId]).toBeDefined();
  });
});

describe('claimTvPairing', () => {
  test('réclame avec un code saisi en minuscules, espaces et sans tiret', () => {
    const created = createTvPairing(emptyTvPairingState(), opts());
    const typed = ` ${created.code.replace('-', ' ').toLowerCase()} `;
    const claimed = claimTvPairing(created.state, typed, HOST, { now: NOW + 60_000 });
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;
    expect(claimed.pairingId).toBe(created.pairingId);
    expect(claimed.alreadyClaimed).toBe(false);
    expect(claimed.state.pairings[created.pairingId].claimedByPresenceId).toBe(HOST);
    expect(claimed.state.pairings[created.pairingId].claimedAt).toBe(NOW + 60_000);
    // La présence est créée sans salle : la TV attendra la partie.
    expect(claimed.state.hostPresence[HOST]).toEqual({
      presenceId: HOST,
      roomCode: null,
      updatedAt: NOW + 60_000,
    });
  });

  test('conserve la salle déjà ouverte de la présence', () => {
    const withRoom = updateHostPresence(emptyTvPairingState(), HOST, 'abc12', { now: NOW }).state;
    const created = createTvPairing(withRoom, opts(NOW, 3));
    const claimed = claimTvPairing(created.state, created.code, HOST, { now: NOW + 1000 });
    expect(claimed.ok).toBe(true);
    if (claimed.ok) expect(claimed.state.hostPresence[HOST].roomCode).toBe('ABC12');
  });

  test('code inconnu, code expiré (borne incluse), déjà réclamé par un autre', () => {
    const created = createTvPairing(emptyTvPairingState(), opts());
    expect(claimTvPairing(created.state, 'ZZZZ-ZZZZ', HOST, { now: NOW })).toMatchObject({
      ok: false,
      reason: 'not-found',
    });
    // Juste avant l’expiration : encore réclamable.
    expect(
      claimTvPairing(created.state, created.code, HOST, { now: created.expiresAt - 1 }).ok
    ).toBe(true);
    // À l’expiration : refusé, et l’appairage est purgé de l’état retourné.
    const expired = claimTvPairing(created.state, created.code, HOST, {
      now: created.expiresAt,
    });
    expect(expired).toMatchObject({ ok: false, reason: 'expired' });
    expect(expired.state.pairings[created.pairingId]).toBeUndefined();

    const claimed = claimTvPairing(created.state, created.code, HOST, { now: NOW });
    if (!claimed.ok) throw new Error('réclamation inattendue en échec');
    expect(claimTvPairing(claimed.state, created.code, OTHER_HOST, { now: NOW })).toMatchObject({
      ok: false,
      reason: 'already-claimed',
    });
    // La même présence peut réessayer (double tap, retry réseau).
    const retry = claimTvPairing(claimed.state, created.code, HOST, { now: NOW + 5000 });
    expect(retry.ok).toBe(true);
    if (retry.ok) expect(retry.alreadyClaimed).toBe(true);
  });

  test('réclamation par pairingId (QR) : mêmes règles que par code', () => {
    const created = createTvPairing(emptyTvPairingState(), opts());
    const claimed = claimTvPairingById(created.state, created.pairingId, HOST, { now: NOW });
    expect(claimed.ok).toBe(true);
    if (claimed.ok) {
      expect(claimed.state.pairings[created.pairingId].claimedByPresenceId).toBe(HOST);
      expect(
        claimTvPairingById(claimed.state, created.pairingId, OTHER_HOST, { now: NOW })
      ).toMatchObject({ ok: false, reason: 'already-claimed' });
    }
    expect(claimTvPairingById(created.state, 'tvp_inconnu', HOST, { now: NOW })).toMatchObject({
      ok: false,
      reason: 'not-found',
    });
    expect(
      claimTvPairingById(created.state, created.pairingId, HOST, { now: created.expiresAt })
    ).toMatchObject({ ok: false, reason: 'expired' });
  });

  test('presenceId vide : erreur d’appelant', () => {
    const created = createTvPairing(emptyTvPairingState(), opts());
    expect(() => claimTvPairing(created.state, created.code, '  ', { now: NOW })).toThrow(
      RangeError
    );
  });
});

describe('collectTvToken', () => {
  test('avant réclamation, mauvais secret, inconnu : refus sans consommer', () => {
    const created = createTvPairing(emptyTvPairingState(), opts());
    expect(
      collectTvToken(created.state, created.pairingId, created.secret, opts(NOW, 5))
    ).toMatchObject({ ok: false, reason: 'not-claimed' });
    // Mauvais secret : on ne révèle même pas l’état de réclamation.
    expect(
      collectTvToken(created.state, created.pairingId, 'tvps_faux', opts(NOW, 5))
    ).toMatchObject({ ok: false, reason: 'invalid-secret' });
    expect(collectTvToken(created.state, 'tvp_inconnu', created.secret, opts(NOW, 5))).toMatchObject(
      { ok: false, reason: 'not-found' }
    );
    // L’appairage survit à ces échecs.
    expect(created.state.pairings[created.pairingId]).toBeDefined();
  });

  test('récupère le token une seule fois, session lecture seule de 30 jours', () => {
    const { created, claimed, collected } = pairedTv();
    expect(collected.token).toStartWith('tvt_');
    expect(collected.presenceId).toBe(HOST);
    expect(collected.scope).toBe(TV_READ_SCOPE);
    expect(collected.expiresAt).toBe(NOW + 2000 + TV_SESSION_TTL_MS);
    expect(TV_SESSION_TTL_MS).toBe(30 * 24 * 60 * 60 * 1000);

    // Appairage consommé, token absent de l’état stocké.
    expect(collected.state.pairings[created.pairingId]).toBeUndefined();
    expect(JSON.stringify(collected.state)).not.toContain(collected.token);
    const session = collected.state.sessions[collected.sessionId];
    expect(session).toMatchObject({
      presenceId: HOST,
      scope: 'tv:read',
      pairedVia: 'code',
      tokenHash: expect.stringMatching(/^[0-9a-f]{64}$/),
    });

    // Deuxième récupération : impossible.
    expect(
      collectTvToken(collected.state, created.pairingId, created.secret, opts(NOW + 3000, 9))
    ).toMatchObject({ ok: false, reason: 'not-found' });
    // L’état d’avant récupération, lui, n’a pas été muté.
    expect(claimed.state.pairings[created.pairingId]).toBeDefined();
  });

  test('appairage réclamé mais expiré avant récupération : refusé', () => {
    const created = createTvPairing(emptyTvPairingState(), opts());
    const claimed = claimTvPairing(created.state, created.code, HOST, { now: NOW + 1000 });
    if (!claimed.ok) throw new Error('réclamation inattendue en échec');
    const late = collectTvToken(claimed.state, created.pairingId, created.secret, {
      ...opts(created.expiresAt, 11),
    });
    expect(late).toMatchObject({ ok: false, reason: 'expired' });
    expect(Object.keys(late.state.sessions)).toHaveLength(0);
  });
});

describe('autoPairTvFromPresence', () => {
  test('émet directement un token lié à la présence, sans code', () => {
    const auto = autoPairTvFromPresence(emptyTvPairingState(), HOST, opts(NOW, 13));
    expect(auto.token).toStartWith('tvt_');
    expect(auto.scope).toBe('tv:read');
    expect(auto.expiresAt).toBe(NOW + TV_SESSION_TTL_MS);
    expect(auto.state.sessions[auto.sessionId].pairedVia).toBe('auto');
    expect(auto.state.hostPresence[HOST]).toEqual({
      presenceId: HOST,
      roomCode: null,
      updatedAt: NOW,
    });
    expect(JSON.stringify(auto.state)).not.toContain(auto.token);
    expect(validateTvToken(auto.state, auto.token, { now: NOW })).toMatchObject({
      presenceId: HOST,
      scope: 'tv:read',
    });
  });

  test('conserve la salle en cours de la présence', () => {
    const withRoom = updateHostPresence(emptyTvPairingState(), HOST, 'xyz99', { now: NOW }).state;
    const auto = autoPairTvFromPresence(withRoom, HOST, opts(NOW + 1000, 14));
    expect(resolveTvState(auto.state, auto.token, { now: NOW + 1000 })).toMatchObject({
      roomCode: 'XYZ99',
    });
  });
});

describe('validateTvToken', () => {
  test('valide, puis expire à 30 jours pile, sans prolongation', () => {
    const { collected } = pairedTv();
    const info = validateTvToken(collected.state, collected.token, { now: NOW + 3000 });
    expect(info).toEqual({
      sessionId: collected.sessionId,
      presenceId: HOST,
      scope: 'tv:read',
      createdAt: NOW + 2000,
      expiresAt: collected.expiresAt,
    });
    expect(
      validateTvToken(collected.state, collected.token, { now: collected.expiresAt - 1 })
    ).not.toBeNull();
    expect(
      validateTvToken(collected.state, collected.token, { now: collected.expiresAt })
    ).toBeNull();
  });

  test('token inconnu, falsifié ou vide : null, état inchangé', () => {
    const { collected } = pairedTv();
    const snapshot = JSON.stringify(collected.state);
    expect(validateTvToken(collected.state, 'tvt_faux', { now: NOW })).toBeNull();
    expect(validateTvToken(collected.state, `${collected.token}x`, { now: NOW })).toBeNull();
    expect(validateTvToken(collected.state, '', { now: NOW })).toBeNull();
    expect(JSON.stringify(collected.state)).toBe(snapshot);
  });
});

describe('présence hôte et résolution TV', () => {
  test('la TV suit la salle de l’hôte, soirée après soirée', () => {
    const { collected } = pairedTv();
    // Appairée mais pas de salle : attente, pas une erreur.
    expect(resolveTvState(collected.state, collected.token, { now: NOW + 3000 })).toEqual({
      presenceId: HOST,
      roomCode: null,
      scope: 'tv:read',
      sessionExpiresAt: collected.expiresAt,
    });

    const inRoom = updateHostPresence(collected.state, HOST, 'abc12', { now: NOW + 4000 });
    expect(inRoom.presence).toEqual({ presenceId: HOST, roomCode: 'ABC12', updatedAt: NOW + 4000 });
    expect(resolveTvState(inRoom.state, collected.token, { now: NOW + 4000 })?.roomCode).toBe(
      'ABC12'
    );

    // Salle fermée puis nouvelle salle le lendemain : même token.
    const closed = updateHostPresence(inRoom.state, HOST, null, { now: NOW + 5000 });
    expect(resolveTvState(closed.state, collected.token, { now: NOW + 5000 })?.roomCode).toBeNull();
    const nextDay = NOW + 24 * 60 * 60 * 1000;
    const reopened = updateHostPresence(closed.state, HOST, 'def34', { now: nextDay });
    expect(resolveTvState(reopened.state, collected.token, { now: nextDay })?.roomCode).toBe(
      'DEF34'
    );
  });

  test('token invalide : null, distinct de « pas de salle »', () => {
    const { collected } = pairedTv();
    expect(resolveTvState(collected.state, 'tvt_faux', { now: NOW })).toBeNull();
    expect(
      resolveTvState(collected.state, collected.token, { now: collected.expiresAt })
    ).toBeNull();
  });

  test('updateHostPresence normalise et crée la présence au besoin', () => {
    const created = updateHostPresence(emptyTvPairingState(), HOST, '  abc12 ', { now: NOW });
    expect(created.presence.roomCode).toBe('ABC12');
    const emptied = updateHostPresence(created.state, HOST, '', { now: NOW + 1 });
    expect(emptied.presence.roomCode).toBeNull();
    expect(() => updateHostPresence(created.state, '', 'ABC12', { now: NOW })).toThrow(RangeError);
  });
});

describe('revokeTvSessionsForPresence', () => {
  test('révoque les sessions de la présence, épargne les autres présences', () => {
    const mine = autoPairTvFromPresence(emptyTvPairingState(), HOST, opts(NOW, 21));
    const mine2 = autoPairTvFromPresence(mine.state, HOST, opts(NOW, 22));
    const other = autoPairTvFromPresence(mine2.state, OTHER_HOST, opts(NOW, 23));

    const revoked = revokeTvSessionsForPresence(other.state, HOST, { now: NOW + 1000 });
    expect(revoked.revokedSessions).toBe(2);
    expect(revoked.revokedPairings).toBe(0);
    expect(validateTvToken(revoked.state, mine.token, { now: NOW + 1000 })).toBeNull();
    expect(validateTvToken(revoked.state, mine2.token, { now: NOW + 1000 })).toBeNull();
    expect(validateTvToken(revoked.state, other.token, { now: NOW + 1000 })).not.toBeNull();
    expect(resolveTvState(revoked.state, mine.token, { now: NOW + 1000 })).toBeNull();
  });

  test('annule aussi un appairage réclamé pas encore récupéré', () => {
    const created = createTvPairing(emptyTvPairingState(), opts(NOW, 31));
    const claimed = claimTvPairing(created.state, created.code, HOST, { now: NOW });
    if (!claimed.ok) throw new Error('réclamation inattendue en échec');

    const revoked = revokeTvSessionsForPresence(claimed.state, HOST, { now: NOW + 1000 });
    expect(revoked.revokedPairings).toBe(1);
    expect(
      collectTvToken(revoked.state, created.pairingId, created.secret, opts(NOW + 2000, 32))
    ).toMatchObject({ ok: false, reason: 'not-found' });
  });
});

describe('cleanupTvPairingState', () => {
  test('retire appairages et sessions expirés, conserve le reste et les présences', () => {
    const { collected } = pairedTv();
    const pending = createTvPairing(collected.state, opts(NOW + 3000, 41));
    const fresh = autoPairTvFromPresence(pending.state, OTHER_HOST, opts(NOW + 4000, 42));

    const afterPairingExpiry = cleanupTvPairingState(fresh.state, {
      now: NOW + 3000 + TV_PAIRING_TTL_MS,
    });
    expect(afterPairingExpiry.removedPairings).toBe(1);
    expect(afterPairingExpiry.removedSessions).toBe(0);
    expect(Object.keys(afterPairingExpiry.state.sessions)).toHaveLength(2);

    const afterSessionExpiry = cleanupTvPairingState(afterPairingExpiry.state, {
      now: collected.expiresAt,
    });
    expect(afterSessionExpiry.removedSessions).toBe(1);
    expect(afterSessionExpiry.state.sessions[fresh.sessionId]).toBeDefined();
    expect(afterSessionExpiry.state.hostPresence[HOST]).toBeDefined();
    expect(afterSessionExpiry.state.hostPresence[OTHER_HOST]).toBeDefined();
  });
});

describe('pureté', () => {
  test('aucune fonction ne mute l’état reçu (état gelé en profondeur)', () => {
    const { created, claimed, collected } = pairedTv();
    const frozenClaimed = deepFreeze(structuredClone(claimed.state));
    const frozenCollected = deepFreeze(structuredClone(collected.state));
    const snapshot = JSON.stringify(frozenCollected);

    expect(() => createTvPairing(frozenCollected, opts(NOW + 10_000, 51))).not.toThrow();
    expect(() =>
      claimTvPairing(frozenCollected, 'ZZZZ-ZZZZ', HOST, { now: NOW + 10_000 })
    ).not.toThrow();
    expect(() =>
      collectTvToken(frozenClaimed, created.pairingId, created.secret, opts(NOW + 10_000, 52))
    ).not.toThrow();
    expect(() => autoPairTvFromPresence(frozenCollected, HOST, opts(NOW + 10_000, 53))).not.toThrow();
    expect(() => updateHostPresence(frozenCollected, HOST, 'ABC12', { now: NOW + 10_000 })).not.toThrow();
    expect(() => revokeTvSessionsForPresence(frozenCollected, HOST, { now: NOW + 10_000 })).not.toThrow();
    expect(() => cleanupTvPairingState(frozenCollected, { now: NOW + 10_000 })).not.toThrow();
    expect(JSON.stringify(frozenCollected)).toBe(snapshot);
  });
});
