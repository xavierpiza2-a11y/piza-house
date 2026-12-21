import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-email-auth-'));
process.env.DATA_DIR = dataDir;
process.env.SESSION_SECRET = 'test-secret-email-verification-0123456789';
process.env.ADMIN_EMAIL = 'admin@exemple.com';
process.env.ADMIN_PASSWORD = 'admin-secret';
process.env.PUBLIC_BASE_URL = 'https://piza-house.duckdns.org';
process.env.SMTP_USER = 'nevo.pizahouse@gmail.com';
delete process.env.SMTP_PASS;

function uidForEmail(email: string): string {
  return 'u_' + Buffer.from(email).toString('base64').replace(/=/g, '').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 24);
}

const legacyUid = uidForEmail('ancien@exemple.com');
const adminUid = uidForEmail('admin@exemple.com');
fs.writeFileSync(path.join(dataDir, 'users.json'), JSON.stringify({
  [legacyUid]: {
    uid: legacyUid, email: 'ancien@exemple.com', name: 'Ancien', avatar: 'avatar_rockstar',
    xp: 10, stars: 20, unlockedAvatars: ['avatar_rockstar'], badges: [],
    stats: { games: 1, correct: 1, answered: 1, best: 10 },
  },
  [adminUid]: {
    uid: adminUid, email: 'admin@exemple.com', name: 'Admin', avatar: 'avatar_rockstar',
    xp: 0, stars: 0, unlockedAvatars: ['avatar_rockstar'], badges: [],
    stats: { games: 0, correct: 0, answered: 0, best: 0 },
  },
}));

const sentMails: any[] = [];
let smtpFails = false;
const { setMailTransportForTests } = await import('../src/server/mail');
setMailTransportForTests({
  sendMail: async (message: any) => {
    if (smtpFails) throw new Error('SMTP fictif en échec');
    sentMails.push(message);
  },
});

const express = (await import('express')).default;
const { apiRouter, ensureProgressionMigrated } = await import('../src/server/routes');
const app = express();
app.use(express.json());
app.use('/api', apiRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as any).port}`;
afterAll(() => server.close());

function request(method: string, pathname: string, body?: unknown, token?: string) {
  return new Promise<{ status: number; json: () => Promise<any>; text: string }>((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request(`${base}${pathname}`, {
      method,
      headers: {
        ...(payload ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => resolve({ status: res.statusCode || 0, text: data, json: async () => JSON.parse(data) }));
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function readUsers(): Record<string, any> {
  return JSON.parse(fs.readFileSync(path.join(dataDir, 'users.json'), 'utf-8'));
}
function writeUsers(users: Record<string, any>) {
  fs.writeFileSync(path.join(dataDir, 'users.json'), JSON.stringify(users));
}
function userByEmail(email: string): any {
  return Object.values(readUsers()).find((u: any) => u.email === email);
}
function tokenFromMail(mail: any, param: string): string {
  const url = mail.text.match(/https?:\/\/\S+/)![0];
  return new URL(url).searchParams.get(param)!;
}
function ageSendTimestamps(email: string, field: string) {
  const users = readUsers();
  const user = Object.values(users).find((u: any) => u.email === email) as any;
  user[field] = (user[field] || []).map(() => Date.now() - 2 * 60 * 1000);
  writeUsers(users);
}

describe('vérification e-mail et mot de passe oublié', () => {
  test('migration : anciens comptes et admin validés automatiquement, sans e-mail', async () => {
    await ensureProgressionMigrated();
    expect(userByEmail('ancien@exemple.com').emailVerified).toBe(true);
    expect(userByEmail('admin@exemple.com').emailVerified).toBe(true);
    expect(sentMails).toHaveLength(0);
    await ensureProgressionMigrated();
    expect(userByEmail('ancien@exemple.com').emailVerified).toBe(true);
  });

  test('SMTP en échec : compte conservé, renvoi possible, renvoi immédiat limité', async () => {
    smtpFails = true;
    const created = await request('POST', '/api/auth/login', {
      email: 'nouvelle@exemple.com', password: 'pizza-maison', name: 'Nouvelle', intent: 'register', acceptedTerms: true, termsVersion: '2026-12-21',
    });
    expect(created.status).toBe(201);
    const body = await created.json();
    expect(body).toMatchObject({ verificationRequired: true, emailSent: false });
    expect(body.message).toContain('compte est conservé');
    expect(userByEmail('nouvelle@exemple.com').emailVerified).toBe(false);
    expect(sentMails).toHaveLength(0);

    smtpFails = false;
    const resend = await request('POST', '/api/auth/resend-verification', { email: 'nouvelle@exemple.com' });
    expect(resend.status).toBe(200);
    expect(sentMails).toHaveLength(1);
    expect(sentMails[0].from).toBe('Piza-House <nevo.pizahouse@gmail.com>');
    expect(sentMails[0].subject).toContain('vérifie ton adresse e-mail');
    expect(sentMails[0].html).toContain('Vérifier mon adresse e-mail');
    expect(sentMails[0].text).toContain('https://piza-house.duckdns.org/?verifyEmailToken=');

    const immediate = await request('POST', '/api/auth/resend-verification', { email: 'nouvelle@exemple.com' });
    expect(immediate.status).toBe(200);
    expect(sentMails).toHaveLength(1); // limite 1/minute côté compte

    const genericUnknown = await request('POST', '/api/auth/resend-verification', { email: 'inconnue@exemple.com' });
    expect(genericUnknown.status).toBe(200);
    expect((await genericUnknown.json()).message).toContain('Si un compte en attente');
    expect(sentMails).toHaveLength(1);
  });

  test('ancien lien invalidé par renvoi, nouveau lien usage unique', async () => {
    const oldToken = tokenFromMail(sentMails[0], 'verifyEmailToken');
    ageSendTimestamps('nouvelle@exemple.com', 'emailVerificationSendTimestamps');
    const resend = await request('POST', '/api/auth/resend-verification', { email: 'nouvelle@exemple.com' });
    expect(resend.status).toBe(200);
    expect(sentMails).toHaveLength(2);
    const newToken = tokenFromMail(sentMails[1], 'verifyEmailToken');
    expect(newToken).not.toBe(oldToken);
    expect(JSON.stringify(userByEmail('nouvelle@exemple.com'))).not.toContain(newToken);

    expect((await request('POST', '/api/auth/verify-email', { token: oldToken })).status).toBe(400);
    expect((await request('POST', '/api/auth/verify-email', { token: newToken })).status).toBe(200);
    expect(userByEmail('nouvelle@exemple.com').emailVerified).toBe(true);
    expect((await request('POST', '/api/auth/verify-email', { token: newToken })).status).toBe(400);
  });

  test('lien de vérification expiré refusé', async () => {
    const created = await request('POST', '/api/auth/login', {
      email: 'expiree@exemple.com', password: 'pizza-maison', name: 'Expirée', intent: 'register', acceptedTerms: true, termsVersion: '2026-12-21',
    });
    expect(created.status).toBe(201);
    const mail = sentMails[sentMails.length - 1];
    const token = tokenFromMail(mail, 'verifyEmailToken');
    const users = readUsers();
    const user = Object.values(users).find((u: any) => u.email === 'expiree@exemple.com') as any;
    user.emailVerificationExpiresAt = Date.now() - 1000;
    writeUsers(users);
    const res = await request('POST', '/api/auth/verify-email', { token });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('expiré');
  });

  test('mot de passe oublié générique, reset usage unique et sessions révoquées', async () => {
    const before = sentMails.length;
    const unknown = await request('POST', '/api/auth/forgot-password', { email: 'inconnue@exemple.com' });
    const unverified = await request('POST', '/api/auth/forgot-password', { email: 'expiree@exemple.com' });
    expect(unknown.status).toBe(200);
    expect(unverified.status).toBe(200);
    expect((await unknown.json()).message).toContain('Si un compte vérifié');
    expect(sentMails).toHaveLength(before);

    const login = await request('POST', '/api/auth/login', {
      email: 'nouvelle@exemple.com', password: 'pizza-maison', intent: 'login',
    });
    expect(login.status).toBe(200);
    const oldSession = (await login.json()).token;
    expect((await request('GET', '/api/auth/me', undefined, oldSession)).status).toBe(200);

    const forgot = await request('POST', '/api/auth/forgot-password', { email: 'nouvelle@exemple.com' });
    expect(forgot.status).toBe(200);
    expect(sentMails).toHaveLength(before + 1);
    const resetMail = sentMails[sentMails.length - 1];
    expect(resetMail.subject).toContain('réinitialise ton mot de passe');
    const resetToken = tokenFromMail(resetMail, 'resetPasswordToken');
    expect(JSON.stringify(userByEmail('nouvelle@exemple.com'))).not.toContain(resetToken);

    expect((await request('POST', '/api/auth/reset-password', { token: 'mauvais', password: 'nouveau-secret' })).status).toBe(400);
    const reset = await request('POST', '/api/auth/reset-password', { token: resetToken, password: 'nouveau-secret' });
    expect(reset.status).toBe(200);
    expect((await request('POST', '/api/auth/reset-password', { token: resetToken, password: 'autre-secret' })).status).toBe(400);
    expect((await request('GET', '/api/auth/me', undefined, oldSession)).status).toBe(401);
    expect((await request('POST', '/api/auth/login', {
      email: 'nouvelle@exemple.com', password: 'pizza-maison', intent: 'login',
    })).status).toBe(401);
    expect((await request('POST', '/api/auth/login', {
      email: 'nouvelle@exemple.com', password: 'nouveau-secret', intent: 'login',
    })).status).toBe(200);
  });

  test('lien reset expiré refusé', async () => {
    ageSendTimestamps('nouvelle@exemple.com', 'passwordResetSendTimestamps');
    const forgot = await request('POST', '/api/auth/forgot-password', { email: 'nouvelle@exemple.com' });
    expect(forgot.status).toBe(200);
    const token = tokenFromMail(sentMails[sentMails.length - 1], 'resetPasswordToken');
    const users = readUsers();
    const user = Object.values(users).find((u: any) => u.email === 'nouvelle@exemple.com') as any;
    user.passwordResetExpiresAt = Date.now() - 1000;
    writeUsers(users);
    const res = await request('POST', '/api/auth/reset-password', { token, password: 'encore-secret' });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('expiré');
  });

  test('admin : renvoi, validation manuelle confirmée et journal sans jeton', async () => {
    const created = await request('POST', '/api/auth/login', {
      email: 'manuelle@exemple.com', password: 'pizza-maison', name: 'Manuelle', intent: 'register', acceptedTerms: true, termsVersion: '2026-12-21',
    });
    expect(created.status).toBe(201);
    const uid = userByEmail('manuelle@exemple.com').uid;

    const adminLogin = await request('POST', '/api/auth/login', {
      email: 'admin@exemple.com', password: 'admin-secret', intent: 'setup',
    });
    expect(adminLogin.status).toBe(200);
    const adminToken = (await adminLogin.json()).token;

    expect((await request('POST', `/api/admin/users/${uid}/resend-verification`, { reason: 'Test' })).status).toBe(401);
    ageSendTimestamps('manuelle@exemple.com', 'emailVerificationSendTimestamps');
    const before = sentMails.length;
    const resend = await request('POST', `/api/admin/users/${uid}/resend-verification`, { reason: 'Adresse non reçue' }, adminToken);
    expect(resend.status).toBe(200);
    expect(sentMails).toHaveLength(before + 1);
    const token = tokenFromMail(sentMails[sentMails.length - 1], 'verifyEmailToken');

    expect((await request('POST', `/api/admin/users/${uid}/verify-email-manually`, {
      confirmName: 'Autre', reason: 'Test',
    }, adminToken)).status).toBe(400);
    const manual = await request('POST', `/api/admin/users/${uid}/verify-email-manually`, {
      confirmName: 'Manuelle', reason: 'Identité confirmée en famille',
    }, adminToken);
    expect(manual.status).toBe(200);
    expect((await manual.json()).user.emailVerified).toBe(true);
    expect((await request('POST', '/api/auth/verify-email', { token })).status).toBe(400);

    const journal = await request('GET', `/api/admin/journal?targetUid=${uid}`, undefined, adminToken);
    const journalBody = await journal.json();
    expect(journalBody.journal.map((entry: any) => entry.type)).toEqual(
      expect.arrayContaining(['email-verification-resend', 'email-verified-manually'])
    );
    expect(JSON.stringify(journalBody)).not.toContain(token);
  });
});
