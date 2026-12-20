import { afterAll, describe, expect, test } from 'bun:test';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';

function request(
  method: string,
  pathname: string,
  opts: { token?: string; hostToken?: string; body?: unknown } = {}
): Promise<{ status: number; json: () => Promise<any> }> {
  return new Promise((resolve, reject) => {
    const payload = opts.body === undefined ? undefined : JSON.stringify(opts.body);
    const req = http.request(
      `${base}${pathname}`,
      {
        method,
        headers: {
          ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
          ...(opts.hostToken ? { 'x-host-token': opts.hostToken } : {}),
          ...(payload ? { 'Content-Type': 'application/json' } : {}),
        },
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

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-ai-admin-'));
process.env.DATA_DIR = dataDir;
process.env.SESSION_SECRET = 'secret-test-ia';
process.env.ADMIN_EMAIL = 'admin@exemple.com';
process.env.ANTHROPIC_API_KEY = 'cle-test-ia';
process.env.GEMINI_API_KEY = 'cle-test-ia';

const hash = (t: string) => crypto.createHash('sha256').update(t).digest('hex');
const mkRoom = (hostToken: string, phase: string) => ({
  title: 'Partie commentaire',
  gameType: 'blindtest',
  hostPlays: true,
  hostId: 'hote',
  questions: [
    { id: 1, url: 'https://deezer.example/1', title: 'Titre Un', choices: ['Artiste Un', 'Autre'], answer: 0 },
    { id: 2, url: 'https://deezer.example/2', title: 'Titre Deux', choices: ['Artiste Deux', 'Autre'], answer: 0 },
    { id: 3, url: 'https://deezer.example/3', title: 'Titre Trois', choices: ['Artiste Trois', 'Autre'], answer: 0 },
  ],
  phase,
  currentQ: 0,
  interludeRound: 0,
  players: {
    uu_joueur: { id: 'uu_joueur', name: 'Léa' },
    uu_autre: { id: 'uu_autre', name: 'Hugo' },
  },
  answers: { 0: { uu_joueur: { choice: 0, time: 2 }, uu_autre: { choice: 1, time: 4 } } },
  scores: { uu_joueur: 300, uu_autre: 100 },
  musicStartedAt: null,
  createdAt: 1700000000000,
  rematchCount: 0,
  hostTokenHash: hash(hostToken),
  interludeComment: null,
  finalComments: null,
});
fs.writeFileSync(
  path.join(dataDir, 'rooms.json'),
  JSON.stringify({
    HUSER: mkRoom('host-user', 'interlude'),
    HADMIN: mkRoom('host-admin', 'interlude'),
    HBANK: mkRoom('host-bank', 'interlude'),
    FUSER: mkRoom('host-final', 'scores'),
  })
);
fs.writeFileSync(
  path.join(dataDir, 'users.json'),
  JSON.stringify({
    u_joueur: { uid: 'u_joueur', email: 'joueur@exemple.com', name: 'Léa', avatar: 'avatar_rockstar', xp: 0, stars: 50 },
    u_admin: { uid: 'u_admin', email: 'admin@exemple.com', name: 'Xav', avatar: 'avatar_rockstar', xp: 0, stars: 50 },
  })
);
fs.writeFileSync(
  path.join(dataDir, 'config.json'),
  JSON.stringify({
    config: { timer: 20, rounds: 10, interludeEnabled: true, interludeFreq: 1, finalEnabled: true, commentMode: 'ai' },
    prompts: {
      blindtest: {
        version: 2,
        settings: {
          comments: { style: 'drole', intensity: 'normal', length: 'court' },
          providers: {
            generation: { provider: 'claude', model: 'claude-sonnet-4-6' },
            interlude: { provider: 'claude', model: 'claude-sonnet-4-6' },
            finalScores: { provider: 'claude', model: 'claude-sonnet-4-6' },
          },
        },
        templates: {},
      },
    },
  })
);

// Fournisseur IA simulé : compte les appels, répond un JSON de commentaire.
let aiCalls = 0;
const realFetch = globalThis.fetch;
(globalThis as any).fetch = async (url: string) => {
  aiCalls++;
  const isGemini = String(url).includes('generativelanguage');
  const text = JSON.stringify({ comment: 'Commentaire IA de test', emoji: '🤖', globalComment: 'Final IA de test', playerComments: {} });
  return new Response(
    JSON.stringify(
      isGemini
        ? { candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }] }
        : { content: [{ type: 'text', text }], stop_reason: 'end_turn' }
    ),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
};

const express = (await import('express')).default;
const { apiRouter } = await import('../src/server/routes');
const { signSessionToken } = await import('../src/server/auth');
const comments = await import('../src/server/comments');

const app = express();
app.use(express.json());
app.use('/api', apiRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as any).port}`;

const adminToken = signSessionToken({ uid: 'u_admin', email: 'admin@exemple.com', isAdmin: true }, process.env.SESSION_SECRET);
const userToken = signSessionToken({ uid: 'u_joueur', email: 'joueur@exemple.com', isAdmin: false }, process.env.SESSION_SECRET);

afterAll(() => {
  server.close();
  (globalThis as any).fetch = realFetch;
});

describe('POST /api/ai réservé admin', () => {
  test('invité refusé, compte simple refusé, admin OK', async () => {
    const body = { provider: 'claude', prompt: 'Dis OK', usage: 'generation' };
    expect((await request('POST', '/api/ai', { body })).status).toBe(401);
    expect((await request('POST', '/api/ai', { token: userToken, body })).status).toBe(403);
    expect((await request('POST', '/api/claude', { token: userToken, body: { messages: [{ role: 'user', content: 'x' }] } })).status).toBe(403);
    const before = aiCalls;
    const ok = await request('POST', '/api/ai', { token: adminToken, body });
    expect(ok.status).toBe(200);
    expect(aiCalls).toBe(before + 1);
  });
});

describe('Commentaires de partie : le serveur décide IA ou banque', () => {
  test('hôte non-admin : banque, aucun appel IA, variables remplies', async () => {
    const before = aiCalls;
    const res = await request('POST', '/api/rooms/HUSER/comment', {
      token: userToken,
      hostToken: 'host-user',
      body: { kind: 'interlude', round: 0 },
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.source).toBe('bank');
    expect(aiCalls).toBe(before);
    expect(data.comment).toContain('Léa');
    expect(data.comment).not.toContain('{name}');
    expect(data.comment).not.toContain('{answer}');
  });

  test('hôte admin + réglage IA : génération IA', async () => {
    const before = aiCalls;
    const res = await request('POST', '/api/rooms/HADMIN/comment', {
      token: adminToken,
      hostToken: 'host-admin',
      body: { kind: 'interlude', round: 0 },
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.source).toBe('ai');
    expect(data.comment).toBe('Commentaire IA de test');
    expect(aiCalls).toBe(before + 1);
  });

  test('hôte admin + réglage préenregistrés : banque, aucun appel IA', async () => {
    await request('PUT', '/api/config', { token: adminToken, body: { config: { commentMode: 'bank' } } });
    const before = aiCalls;
    const res = await request('POST', '/api/rooms/HBANK/comment', {
      token: adminToken,
      hostToken: 'host-bank',
      body: { kind: 'interlude', round: 0 },
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.source).toBe('bank');
    expect(aiCalls).toBe(before);
    await request('PUT', '/api/config', { token: adminToken, body: { config: { commentMode: 'ai' } } });
  });

  test('scores finaux hôte non-admin : banque globale et par joueur', async () => {
    const before = aiCalls;
    const res = await request('POST', '/api/rooms/FUSER/comment', {
      token: userToken,
      hostToken: 'host-final',
      body: { kind: 'final' },
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.source).toBe('bank');
    expect(aiCalls).toBe(before);
    expect(data.globalComment.length).toBeGreaterThan(10);
    expect(data.playerComments.uu_joueur).toContain('Léa');
    expect(data.playerComments.uu_autre).toContain('Hugo');
  });
});

describe('Banque de commentaires', () => {
  test('plusieurs centaines, tous styles et situations couverts', () => {
    const stats = comments.commentBankStats();
    expect(stats.total).toBeGreaterThanOrEqual(300);
    for (const style of ['drole', 'vulgaire', 'mechant', 'humour-noir', 'taquin', 'jeux-de-mots', 'absurde', 'commentateur-sportif', 'presentateur-tele']) {
      expect(stats.byStyle[style]).toBeGreaterThanOrEqual(30);
    }
    for (const situation of ['correct', 'wrong', 'nobody', 'quine', 'double', 'carton', 'final', 'podium', 'last']) {
      expect(stats.bySituation[situation]).toBeGreaterThanOrEqual(30);
    }
  });

  test('anti-répétition et substitution des variables', () => {
    const vars = { name: 'Léa', answer: 'Titre Un', score: 300, winner: 'Léa', leader: 'Léa', loser: 'Hugo' };
    const used = new Set<string>();
    const seen = new Set<string>();
    for (let i = 0; i < 12; i++) {
      const picked = comments.pickBankComment('drole', 'correct', vars, used, () => 0);
      expect(seen.has(picked.text)).toBe(false);
      seen.add(picked.text);
      used.add(picked.key);
      expect(picked.text).not.toContain('{');
    }
  });
});
