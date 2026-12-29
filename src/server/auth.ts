import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { NextFunction, Request, Response } from 'express';

// ── Mots de passe (scrypt + sel) ──
const SCRYPT_KEYLEN = 64;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string | undefined | null): boolean {
  if (!stored || typeof stored !== 'string') return false;
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  let expected: Buffer;
  try {
    expected = Buffer.from(expectedHex, 'hex');
  } catch {
    return false;
  }
  if (expected.length !== SCRYPT_KEYLEN) return false;
  const actual = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
  return crypto.timingSafeEqual(actual, expected);
}

export function safeEqualString(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) {
    // Comparaison factice pour ne pas fuiter la longueur par le timing
    crypto.timingSafeEqual(ba, ba);
    return false;
  }
  return crypto.timingSafeEqual(ba, bb);
}

// ── Secret de session ──
let cachedSecret: string | null = null;

export function getSessionSecret(dataDir: string): string {
  if (cachedSecret) return cachedSecret;
  const fromEnv = process.env.SESSION_SECRET?.trim();
  if (fromEnv) {
    cachedSecret = fromEnv;
    return cachedSecret;
  }
  const secretFile = path.join(dataDir, '.session-secret');
  try {
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, 'utf-8').trim();
      if (existing.length >= 32) {
        cachedSecret = existing;
        return cachedSecret;
      }
    }
    fs.mkdirSync(dataDir, { recursive: true });
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretFile, generated, { encoding: 'utf-8', mode: 0o600 });
    cachedSecret = generated;
    return cachedSecret;
  } catch (err) {
    // Dernier recours : secret éphémère (les sessions ne survivront pas au redémarrage)
    console.error('[AUTH] Impossible de persister le secret de session:', err);
    cachedSecret = crypto.randomBytes(32).toString('hex');
    return cachedSecret;
  }
}

// ── Jetons de session signés (HMAC-SHA256) ──
export interface SessionPayload {
  uid: string;
  email: string;
  isAdmin: boolean;
  iat?: number; // secondes epoch
  sv?: number; // version de session, incrémentée à la réinitialisation
  exp: number; // secondes epoch
}

const SESSION_TTL_SECONDS = 180 * 24 * 60 * 60; // ~180 jours : on reste connecté

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

export function signSessionToken(
  payload: Omit<SessionPayload, 'exp'>,
  secret: string,
  ttlSeconds: number = SESSION_TTL_SECONDS,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): string {
  const body: SessionPayload = { ...payload, iat: nowSeconds, exp: nowSeconds + ttlSeconds };
  const encoded = b64url(JSON.stringify(body));
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest();
  return `${encoded}.${b64url(sig)}`;
}

export function verifySessionToken(
  token: string | undefined | null,
  secret: string,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const dot = token.lastIndexOf('.');
  if (dot <= 0) return null;
  const encoded = token.slice(0, dot);
  const sigPart = token.slice(dot + 1);
  let givenSig: Buffer;
  try {
    givenSig = Buffer.from(sigPart, 'base64url');
  } catch {
    return null;
  }
  const expectedSig = crypto.createHmac('sha256', secret).update(encoded).digest();
  if (givenSig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(givenSig, expectedSig)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as SessionPayload;
    if (!payload.uid || !payload.email || typeof payload.exp !== 'number') return null;
    if (payload.exp < nowSeconds) return null;
    return payload;
  } catch {
    return null;
  }
}

// ── Middleware Express ──
export interface AuthedRequest extends Request {
  auth?: SessionPayload;
}

export function makeAuthMiddleware(
  secret: string,
  verifyPayload?: (payload: SessionPayload) => Promise<boolean>
) {
  return async (req: AuthedRequest, _res: Response, next: NextFunction) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : '';
    const payload = token ? verifySessionToken(token, secret) : null;
    if (payload) {
      try {
        if (!verifyPayload || await verifyPayload(payload)) req.auth = payload;
      } catch {
        // Vérification de révocation indisponible : session non acceptée.
      }
    }
    next();
  };
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.auth) {
    return res.status(401).json({
      error: 'Connecte-toi pour continuer. Les invités peuvent jouer sans compte, mais cette action demande un compte.',
    });
  }
  next();
}

export function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.auth) {
    return res.status(401).json({ error: 'Connecte-toi pour continuer.' });
  }
  if (!req.auth.isAdmin) {
    return res.status(403).json({ error: "Cette action est réservée à l'administrateur." });
  }
  next();
}

// ── Limite de débit en mémoire (par clé, fenêtre glissante simple) ──
const buckets = new Map<string, number[]>();

export function rateLimit(key: string, max: number, windowMs: number, now: number = Date.now()): boolean {
  const cutoff = now - windowMs;
  const hits = (buckets.get(key) || []).filter((t) => t > cutoff);
  if (hits.length >= max) {
    buckets.set(key, hits);
    return false;
  }
  hits.push(now);
  buckets.set(key, hits);
  // Nettoyage occasionnel pour ne pas grossir indéfiniment
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) {
      if (!v.length || v[v.length - 1] <= cutoff) buckets.delete(k);
    }
  }
  return true;
}

export function clientIp(req: Request): string {
  // req.ip tient compte du proxy de confiance borné (boucle locale,
  // voir server.ts) : derrière Caddy c'est l'IP réelle du visiteur,
  // en accès direct c'est l'adresse du pair, jamais un en-tête usurpé.
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  return ip.startsWith('::ffff:') ? ip.slice('::ffff:'.length) : ip;
}
