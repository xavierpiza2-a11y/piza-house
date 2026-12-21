import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { CONTACT_EMAIL, LEGAL_PAGES, LEGAL_VERSION } from '../src/lib/legal';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-contact-legal-'));
process.env.DATA_DIR = dataDir;
process.env.SESSION_SECRET = 'contact-legal-test-secret';
process.env.ADMIN_EMAIL = 'admin@exemple.com';
process.env.ADMIN_PASSWORD = 'admin-secret';
process.env.PUBLIC_BASE_URL = 'https://piza-house.duckdns.org';
process.env.SMTP_USER = CONTACT_EMAIL;
delete process.env.SMTP_PASS;
fs.writeFileSync(path.join(dataDir, 'users.json'), '{}');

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
const { apiRouter } = await import('../src/server/routes');
const app = express();
app.use(express.json());
app.use('/api', apiRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as any).port}`;
afterAll(() => server.close());

function request(pathname: string, body: unknown) {
  return new Promise<{ status: number; json: () => Promise<any> }>((resolve, reject) => {
    const payload = JSON.stringify(body);
    const req = http.request(`${base}${pathname}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => resolve({ status: res.statusCode || 0, json: async () => JSON.parse(data) }));
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

describe('contact, mentions légales et acceptation des conditions', () => {
  test('textes légaux complets, datés et sans adresse personnelle', () => {
    expect(LEGAL_VERSION).toBe('2026-12-21');
    expect(CONTACT_EMAIL).toBe('nevo.pizahouse@gmail.com');
    const all = JSON.stringify(LEGAL_PAGES);
    expect(all).toContain('Xavier Piza');
    expect(all).toContain('auto-hébergée');
    expect(all).toContain('sans publicité');
    expect(all).toContain('Deezer');
    expect(all).toContain('aucune valeur monétaire');
    expect(all).toContain('responsabilité de leurs parents');
    expect(all).toContain('mot de passe uniquement sous forme hachée');
    expect(all).toContain('suppression de ton compte');
    expect(all).not.toContain('Martres-Tolosane');
  });

  test('interface : rappel spams, contact et liens aux endroits demandés', () => {
    const auth = fs.readFileSync(path.join(import.meta.dir, '../src/components/AuthModal.tsx'), 'utf-8');
    const home = fs.readFileSync(path.join(import.meta.dir, '../src/components/screens/HomeScreen.tsx'), 'utf-8');
    const profile = fs.readFileSync(path.join(import.meta.dir, '../src/components/screens/ProfileScreen.tsx'), 'utf-8');
    const contact = fs.readFileSync(path.join(import.meta.dir, '../src/components/ContactModal.tsx'), 'utf-8');
    expect(auth).toContain('Pense à vérifier tes courriers indésirables (spams)');
    expect(auth).toContain('marque-le comme non-spam');
    expect(auth).toContain('type="checkbox"');
    expect(auth).toContain('<LegalLinks');
    expect(home).toContain('<LegalLinks');
    expect(profile).toContain('<LegalLinks');
    expect(contact).toContain('Nous contacter');
    expect(contact).toContain('<LegalLinks');
  });

  test('création refusée sans acceptation, puis acceptation versionnée stockée', async () => {
    const refused = await request('/api/auth/login', {
      email: 'conditions@exemple.com', password: 'pizza-maison', name: 'Conditions', intent: 'register',
    });
    expect(refused.status).toBe(400);
    expect((await refused.json()).code).toBe('terms_required');
    expect(sentMails).toHaveLength(0);

    const created = await request('/api/auth/login', {
      email: 'conditions@exemple.com', password: 'pizza-maison', name: 'Conditions', intent: 'register',
      acceptedTerms: true, termsVersion: LEGAL_VERSION,
    });
    expect(created.status).toBe(201);
    const users = JSON.parse(fs.readFileSync(path.join(dataDir, 'users.json'), 'utf-8'));
    const user = Object.values(users).find((u: any) => u.email === 'conditions@exemple.com') as any;
    expect(user.termsVersion).toBe(LEGAL_VERSION);
    expect(user.termsAcceptedAt).toBeGreaterThan(0);
    expect(user.emailVerified).toBe(false);
  });

  test('contact : destinataire fixe, reply-to, aucun relais ni lien', async () => {
    const before = sentMails.length;
    const sent = await request('/api/contact', {
      name: 'Sophie', email: 'sophie@exemple.com', to: 'victime@exemple.com',
      message: 'Bonjour, je ne reçois pas mon e-mail de vérification.',
    });
    expect(sent.status).toBe(200);
    expect((await sent.json()).message).toContain('Xavier te répondra');
    expect(sentMails).toHaveLength(before + 1);
    const mail = sentMails[sentMails.length - 1];
    expect(mail.to).toBe(CONTACT_EMAIL);
    expect(mail.replyTo).toBe('sophie@exemple.com');
    expect(mail.from).toBe(`Piza-House <${CONTACT_EMAIL}>`);
    expect(mail.subject).toContain('message de Sophie');
    expect(mail.text).toContain('je ne reçois pas');

    const link = await request('/api/contact', {
      name: 'Spam', email: 'spam@exemple.com', message: 'Visite https://exemple.com maintenant',
    });
    expect(link.status).toBe(400);
    expect((await link.json()).code).toBe('links_not_allowed');
    expect(sentMails).toHaveLength(before + 1);

    const honeypot = await request('/api/contact', {
      name: 'Robot', email: 'robot@exemple.com', website: 'rempli',
      message: 'Message robot suffisamment long.',
    });
    expect(honeypot.status).toBe(200);
    expect(sentMails).toHaveLength(before + 1);
  });

  test('contact : échec SMTP clair et limite par IP', async () => {
    smtpFails = true;
    const failed = await request('/api/contact', {
      name: 'Échec', email: 'echec@exemple.com', message: 'Ce message doit échouer proprement.',
    });
    expect(failed.status).toBe(502);
    expect((await failed.json()).error).toContain(CONTACT_EMAIL);
    smtpFails = false;

    // Deux envois valides supplémentaires atteignent la limite IP de 3/heure
    // (le premier envoi valide et l'échec SMTP comptent déjà dans la fenêtre).
    const second = await request('/api/contact', {
      name: 'Deux', email: 'deux@exemple.com', message: 'Deuxième message de contact valide.',
    });
    expect(second.status).toBe(200);
    const limited = await request('/api/contact', {
      name: 'Trois', email: 'trois@exemple.com', message: 'Troisième message qui doit être limité.',
    });
    expect(limited.status).toBe(429);
  });
});
