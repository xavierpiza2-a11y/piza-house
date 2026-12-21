import nodemailer from 'nodemailer';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
}

export const CONTACT_RECIPIENT = 'nevo.pizahouse@gmail.com';

export interface MailTransport {
  sendMail(message: MailMessage & { from: string }): Promise<unknown>;
}

export class MailNotConfiguredError extends Error {
  code = 'mail_not_configured';
  constructor() {
    super('Envoi e-mail non configuré sur le serveur.');
    this.name = 'MailNotConfiguredError';
  }
}

let transportOverride: MailTransport | null = null;

// Point d'injection réservé aux tests : aucun envoi réel quand un
// transport fictif est installé. En production, seul SMTP est utilisé.
export function setMailTransportForTests(transport: MailTransport | null): void {
  transportOverride = transport;
}

function smtpConfig() {
  const host = (process.env.SMTP_HOST || '').trim();
  const port = Number(process.env.SMTP_PORT || 465);
  const user = (process.env.SMTP_USER || '').trim();
  const pass = process.env.SMTP_PASS || '';
  const fromName = (process.env.MAIL_FROM_NAME || 'Piza-House').trim() || 'Piza-House';
  return { host, port, user, pass, fromName };
}

export function mailConfigured(): boolean {
  if (transportOverride) return true;
  const cfg = smtpConfig();
  return !!cfg.host && Number.isFinite(cfg.port) && cfg.port > 0 && !!cfg.user && !!cfg.pass;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function htmlShell(title: string, body: string, buttonLabel: string, url: string, footer: string): string {
  const safeUrl = escapeHtml(url);
  return `<!doctype html>
<html lang="fr"><body style="margin:0;background:#0d0f1d;font-family:Arial,sans-serif;color:#ffffff">
  <div style="max-width:560px;margin:0 auto;padding:28px 18px">
    <div style="background:#171a2e;border:1px solid #34385c;border-radius:20px;padding:28px">
      <div style="font-size:34px">🍕</div>
      <h1 style="font-size:24px;line-height:1.25;margin:12px 0">${escapeHtml(title)}</h1>
      <p style="font-size:16px;line-height:1.55;color:#e8e9f5">${body}</p>
      <p style="margin:26px 0"><a href="${safeUrl}" style="display:inline-block;background:#e63946;color:#ffffff;text-decoration:none;font-weight:bold;padding:14px 20px;border-radius:999px">${escapeHtml(buttonLabel)}</a></p>
      <p style="font-size:13px;line-height:1.5;color:#b9bdd6">Si le bouton ne fonctionne pas, copie ce lien dans ton navigateur :<br><a href="${safeUrl}" style="color:#ffd166;word-break:break-all">${safeUrl}</a></p>
      <p style="font-size:13px;line-height:1.5;color:#b9bdd6">${escapeHtml(footer)}</p>
    </div>
  </div>
</body></html>`;
}

export function buildVerificationEmail(name: string, url: string): MailMessage & { to: string } {
  const safeName = (name || 'joueur').trim().slice(0, 40) || 'joueur';
  return {
    to: '',
    subject: 'Bienvenue dans Piza-House — vérifie ton adresse e-mail',
    text: `Salut ${safeName},\n\nTon compte Piza-House est presque prêt. Clique sur le lien ci-dessous pour vérifier ton adresse e-mail et garder ton profil, tes étoiles et tes badges :\n${url}\n\nCe lien est valable 24 heures. Si tu n’as pas créé de compte Piza-House, ignore simplement ce message.`,
    html: htmlShell(
      'Vérifie ton adresse e-mail',
      `Salut ${escapeHtml(safeName)},<br><br>Ton compte Piza-House est presque prêt. Clique sur le bouton ci-dessous pour vérifier ton adresse e-mail et garder ton profil, tes étoiles et tes badges.`,
      'Vérifier mon adresse e-mail',
      url,
      'Ce lien est valable 24 heures. Si tu n’as pas créé de compte Piza-House, ignore simplement ce message.'
    ),
  };
}

export function buildPasswordResetEmail(name: string, url: string): MailMessage & { to: string } {
  const safeName = (name || 'joueur').trim().slice(0, 40) || 'joueur';
  return {
    to: '',
    subject: 'Piza-House — réinitialise ton mot de passe',
    text: `Salut ${safeName},\n\nTu as demandé à réinitialiser ton mot de passe Piza-House. Clique sur le lien ci-dessous pour en choisir un nouveau :\n${url}\n\nCe lien est valable 1 heure et ne peut servir qu’une fois. Si tu n’es pas à l’origine de cette demande, ignore simplement ce message : ton mot de passe actuel reste inchangé.`,
    html: htmlShell(
      'Réinitialise ton mot de passe',
      `Salut ${escapeHtml(safeName)},<br><br>Tu as demandé à réinitialiser ton mot de passe Piza-House. Clique sur le bouton ci-dessous pour en choisir un nouveau.`,
      'Choisir un nouveau mot de passe',
      url,
      'Ce lien est valable 1 heure et ne peut servir qu’une fois. Si tu n’es pas à l’origine de cette demande, ignore simplement ce message : ton mot de passe actuel reste inchangé.'
    ),
  };
}

export function buildContactEmail(input: { name: string; email: string; message: string }): MailMessage {
  const safeName = input.name.trim().slice(0, 60) || 'Joueur';
  const safeEmail = input.email.trim().toLowerCase().slice(0, 254);
  const safeMessage = input.message.trim().slice(0, 2000);
  return {
    // Destinataire fixe côté serveur : jamais choisi par l'expéditeur,
    // pour que le formulaire ne devienne pas un relais spam.
    to: CONTACT_RECIPIENT,
    replyTo: safeEmail,
    subject: `Piza-House — message de ${safeName}`,
    text: `Nouveau message depuis le module contact Piza-House.\n\nPrénom ou pseudo : ${safeName}\nAdresse de réponse : ${safeEmail}\n\nMessage :\n${safeMessage}\n\nRéponds directement à cet e-mail pour joindre la personne.`,
    html: `<!doctype html><html lang="fr"><body style="margin:0;background:#0d0f1d;font-family:Arial,sans-serif;color:#ffffff"><div style="max-width:560px;margin:0 auto;padding:28px 18px"><div style="background:#171a2e;border:1px solid #34385c;border-radius:20px;padding:28px"><div style="font-size:34px">✉️</div><h1 style="font-size:24px;line-height:1.25;margin:12px 0">Message Piza-House</h1><p style="font-size:16px;line-height:1.55;color:#e8e9f5"><strong>Prénom ou pseudo :</strong> ${escapeHtml(safeName)}<br><strong>Adresse de réponse :</strong> ${escapeHtml(safeEmail)}</p><p style="font-size:16px;line-height:1.6;color:#ffffff;white-space:pre-wrap">${escapeHtml(safeMessage)}</p><p style="font-size:13px;line-height:1.5;color:#b9bdd6">Réponds directement à cet e-mail pour joindre la personne.</p></div></div></body></html>`,
  };
}

export async function sendMail(message: MailMessage): Promise<void> {
  const cfg = smtpConfig();
  const fromAddress = cfg.user || 'nevo.pizahouse@gmail.com';
  const from = `${cfg.fromName} <${fromAddress}>`;
  if (transportOverride) {
    await transportOverride.sendMail({ ...message, from });
    return;
  }
  if (!mailConfigured()) throw new MailNotConfiguredError();
  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.port === 465,
    requireTLS: cfg.port !== 465,
    auth: { user: cfg.user, pass: cfg.pass },
  });
  await transporter.sendMail({ from, to: message.to, replyTo: message.replyTo, subject: message.subject, text: message.text, html: message.html });
}
