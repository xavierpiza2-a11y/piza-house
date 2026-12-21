import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';

function request(
  method: string,
  pathname: string,
  body?: unknown
): Promise<{ status: number; json: () => Promise<any> }> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request(
      `${base}${pathname}`,
      {
        method,
        headers: payload ? { 'Content-Type': 'application/json' } : {},
      },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () =>
          resolve({ status: res.statusCode || 0, json: async () => JSON.parse(data) })
        );
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function uidForEmail(email: string): string {
  return (
    'u_' +
    Buffer.from(email).toString('base64').replace(/=/g, '').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 24)
  );
}

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-auth-flow-'));
process.env.DATA_DIR = dataDir;
process.env.SESSION_SECRET = 'secret-auth-flow-test';
process.env.ADMIN_EMAIL = 'admin@exemple.com';
delete process.env.ADMIN_PASSWORD;

// Ancien compte famille sans mot de passe : progression à préserver.
const legacyEmail = 'ancien@exemple.com';
const legacyUid = uidForEmail(legacyEmail);
fs.writeFileSync(
  path.join(dataDir, 'users.json'),
  JSON.stringify({
    [legacyUid]: {
      uid: legacyUid,
      email: legacyEmail,
      name: 'Ancien Joueur',
        color: '#F5C518',
      avatar: 'avatar_lion',
      isAdmin: false,
      xp: 123,
      stars: 456,
      unlockedAvatars: ['avatar_rockstar', 'avatar_lion'],
      badges: ['first_game'],
      stats: { games: 3, correct: 9, answered: 12, best: 700 },
      unlockedCosmetics: [],
      equippedCosmetics: {},
      jokers: {},
    },
  })
);

const sentMails: any[] = [];
const { setMailTransportForTests } = await import('../src/server/mail');
setMailTransportForTests({ sendMail: async (message: any) => { sentMails.push(message); } });
const express = (await import('express')).default;
const { apiRouter } = await import('../src/server/routes');
const app = express();
app.use(express.json());
app.use('/api', apiRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as any).port}`;
afterAll(() => server.close());

describe('parcours auth deux étapes côté serveur', () => {
  test('check-email : invalide, nouveau, ancien sans mot de passe', async () => {
    const invalid = await request('POST', '/api/auth/check-email', { email: 'pas-un-email' });
    expect(invalid.status).toBe(400);
    expect((await invalid.json()).code).toBe('invalid_email');

    const fresh = await request('POST', '/api/auth/check-email', { email: 'Nouvelle@Exemple.com' });
    expect(fresh.status).toBe(200);
    expect(await fresh.json()).toEqual({ exists: false, needsPasswordSetup: false });

    const legacy = await request('POST', '/api/auth/check-email', { email: legacyEmail });
    expect(legacy.status).toBe(200);
    const legacyData = await legacy.json();
    expect(legacyData).toEqual({ exists: true, needsPasswordSetup: true });
    // Aucune information de compte dans la réponse.
    expect(Object.keys(legacyData).sort()).toEqual(['exists', 'needsPasswordSetup']);
  });

  test('création : prénom requis, mot de passe trop court, puis compte créé', async () => {
    const noName = await request('POST', '/api/auth/login', {
      email: 'nouvelle@exemple.com',
      password: 'pizza-maison',
      intent: 'register', acceptedTerms: true, termsVersion: '2026-12-21',
    });
    expect(noName.status).toBe(400);
    expect((await noName.json()).code).toBe('name_required');

    const short = await request('POST', '/api/auth/login', {
      email: 'nouvelle@exemple.com',
      password: 'court',
      name: 'Sophie',
      intent: 'register', acceptedTerms: true, termsVersion: '2026-12-21',
    });
    expect(short.status).toBe(400);
    expect((await short.json()).error).toContain('trop court');

    const created = await request('POST', '/api/auth/login', {
      email: 'nouvelle@exemple.com',
      password: 'pizza-maison',
      name: 'Sophie',
      avatar: 'avatar_dragon',
      intent: 'register', acceptedTerms: true, termsVersion: '2026-12-21',
    });
    expect(created.status).toBe(201);
    const data = await created.json();
    expect(data.verificationRequired).toBe(true);
    expect(data.emailSent).toBe(true);
    expect(data.user).toBeUndefined();
    expect(data.token).toBeUndefined();
    expect(sentMails).toHaveLength(1);
    expect(sentMails[0].from).toContain('nevo.pizahouse@gmail.com');
    const verifyToken = new URL(sentMails[0].text.match(/https?:\/\/\S+/)![0]).searchParams.get('verifyEmailToken');
    expect(verifyToken).toBeTruthy();
    const stored = JSON.parse(fs.readFileSync(path.join(dataDir, 'users.json'), 'utf-8'));
    const storedNew = Object.values(stored).find((u: any) => u.email === 'nouvelle@exemple.com') as any;
    expect(storedNew.emailVerified).toBe(false);
    expect(storedNew.avatar).toBe('avatar_rockstar');
    expect(storedNew.stars).toBe(50);
    expect(JSON.stringify(storedNew)).not.toContain(verifyToken);

    const blocked = await request('POST', '/api/auth/login', {
      email: 'nouvelle@exemple.com', password: 'pizza-maison', intent: 'login',
    });
    expect(blocked.status).toBe(403);
    expect((await blocked.json()).code).toBe('email_verification_required');

    const verified = await request('POST', '/api/auth/verify-email', { token: verifyToken });
    expect(verified.status).toBe(200);
    const reused = await request('POST', '/api/auth/verify-email', { token: verifyToken });
    expect(reused.status).toBe(400);
  });

  test('compte créé entre-temps, mauvais mot de passe, connexion préserve le profil', async () => {
    const race = await request('POST', '/api/auth/login', {
      email: 'nouvelle@exemple.com',
      password: 'autre-mot-de-passe',
      name: 'Autre',
      intent: 'register', acceptedTerms: true, termsVersion: '2026-12-21',
    });
    expect(race.status).toBe(409);
    expect((await race.json()).code).toBe('account_exists');

    const wrong = await request('POST', '/api/auth/login', {
      email: 'nouvelle@exemple.com',
      password: 'mauvais-mot-de-passe',
      intent: 'login',
    });
    expect(wrong.status).toBe(401);
    expect((await wrong.json()).error).toContain('Mot de passe incorrect');

    const ok = await request('POST', '/api/auth/login', {
      email: 'nouvelle@exemple.com',
      password: 'pizza-maison',
      name: 'Nom Pirate',
      avatar: 'avatar_dragon',
      intent: 'login',
    });
    expect(ok.status).toBe(200);
    const data = await ok.json();
    expect(data.user.name).toBe('Sophie');
    expect(data.user.avatar).toBe('avatar_rockstar');
    expect(data.user.stars).toBe(50);
  });

  test('connexion adresse inconnue refusée clairement', async () => {
    const res = await request('POST', '/api/auth/login', {
      email: 'inconnue@exemple.com',
      password: 'pizza-maison',
      intent: 'login',
    });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('account_not_found');
  });

  test('ancien compte sans mot de passe : protection sans perdre la progression', async () => {
    const res = await request('POST', '/api/auth/login', {
      email: legacyEmail,
      password: 'mot-de-passe-simple',
      name: 'Nom Pirate',
      avatar: 'avatar_dragon',
      intent: 'setup',
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.user.name).toBe('Ancien Joueur');
    expect(data.user.avatar).toBe('avatar_lion');
    expect(data.user.xp).toBe(123);
    expect(data.user.stars).toBe(456);
    expect(data.user.badges).toEqual(expect.arrayContaining(['first_game']));
    expect(data.user.badges).not.toContain('avatar_vip'); // seuil durci : 2 avatars achetés
    expect(data.user.badges).not.toContain('stars_earned_300'); // seuil durci à 600
    expect(data.user.emailVerified).toBe(true); // ancien compte validé automatiquement

    const check = await request('POST', '/api/auth/check-email', { email: legacyEmail });
    expect(await check.json()).toEqual({ exists: true, needsPasswordSetup: false });
  });
});
