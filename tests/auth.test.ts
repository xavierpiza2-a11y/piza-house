import { describe, expect, test } from 'bun:test';
import {
  hashPassword,
  rateLimit,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from '../src/server/auth';

describe('mots de passe', () => {
  test('un mot de passe haché se vérifie, un mauvais est refusé', () => {
    const stored = hashPassword('pizza-maison');
    expect(stored).not.toContain('pizza-maison');
    expect(verifyPassword('pizza-maison', stored)).toBe(true);
    expect(verifyPassword('mauvais-mot-de-passe', stored)).toBe(false);
  });

  test('deux hachages du même mot de passe diffèrent (sel aléatoire)', () => {
    expect(hashPassword('pizza-maison')).not.toBe(hashPassword('pizza-maison'));
  });

  test('un hash absent ou invalide est refusé', () => {
    expect(verifyPassword('pizza-maison', undefined)).toBe(false);
    expect(verifyPassword('pizza-maison', '')).toBe(false);
    expect(verifyPassword('pizza-maison', 'nimporte-quoi')).toBe(false);
  });
});

describe('jetons de session', () => {
  const secret = 'secret-de-test-uniquement';
  const now = 1_700_000_000;

  test('un jeton signé se vérifie et porte uid/email/isAdmin', () => {
    const token = signSessionToken(
      { uid: 'u_test', email: 'joueur@exemple.com', isAdmin: false },
      secret,
      3600,
      now
    );
    const payload = verifySessionToken(token, secret, now + 10);
    expect(payload?.uid).toBe('u_test');
    expect(payload?.email).toBe('joueur@exemple.com');
    expect(payload?.isAdmin).toBe(false);
  });

  test('un jeton expiré est refusé', () => {
    const token = signSessionToken(
      { uid: 'u_test', email: 'joueur@exemple.com', isAdmin: false },
      secret,
      60,
      now
    );
    expect(verifySessionToken(token, secret, now + 61)).toBeNull();
  });

  test('un jeton falsifié ou signé avec un autre secret est refusé', () => {
    const token = signSessionToken(
      { uid: 'u_test', email: 'joueur@exemple.com', isAdmin: false },
      secret,
      3600,
      now
    );
    const [body, sig] = token.split('.');
    const forgedBody = Buffer.from(
      JSON.stringify({ uid: 'u_test', email: 'joueur@exemple.com', isAdmin: true, exp: now + 3600 })
    ).toString('base64url');
    expect(verifySessionToken(`${forgedBody}.${sig}`, secret, now)).toBeNull();
    expect(verifySessionToken(token, 'autre-secret', now)).toBeNull();
    expect(verifySessionToken('pas-un-jeton', secret, now)).toBeNull();
    expect(verifySessionToken(null, secret, now)).toBeNull();
    expect(body.length).toBeGreaterThan(0);
  });
});

describe('limite de débit', () => {
  test('bloque après le maximum dans la fenêtre', () => {
    const key = `test:${Math.random()}`;
    expect(rateLimit(key, 3, 60_000, 1000)).toBe(true);
    expect(rateLimit(key, 3, 60_000, 2000)).toBe(true);
    expect(rateLimit(key, 3, 60_000, 3000)).toBe(true);
    expect(rateLimit(key, 3, 60_000, 4000)).toBe(false);
    expect(rateLimit(key, 3, 60_000, 1000 + 60_001)).toBe(true);
  });
});
