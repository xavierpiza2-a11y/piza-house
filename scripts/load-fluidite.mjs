#!/usr/bin/env node
/**
 * Test de charge / fluidité Piza-House — Blind Test, salles multiples + TV (SSE).
 *
 * Cible prévue : l'environnement de TEST, en loopback sur nevo :
 *   http://127.0.0.1:5641
 * La production n'est jamais visée : par défaut seule une cible loopback est
 * acceptée, et l'hôte de production connu est refusé dans tous les cas.
 *
 * Prérequis côté serveur de test : le correctif « confiance loopback » pour
 * X-Forwarded-For. Chaque hôte de salle est créé avec un X-Forwarded-For
 * distinct (IP privée synthétique 10.200.x.y, jamais routée : c'est un en-tête),
 * pour ne pas heurter la limite de création de salles par IP (30/heure).
 *
 * Exemples (à lancer sur nevo, contre le test en 127.0.0.1:5641) :
 *   node scripts/load-fluidite.mjs 50
 *   node scripts/load-fluidite.mjs 100
 *   node scripts/load-fluidite.mjs 200
 *   node scripts/load-fluidite.mjs big30
 *   node scripts/load-fluidite.mjs 100 --answer-mode staggered --stagger-ms 3000
 *   node scripts/load-fluidite.mjs 50 --out /tmp/charge-50.json
 *   node scripts/load-fluidite.mjs 50 --dry-run        # plan seulement, aucun réseau
 *
 * Scénarios :
 *   50 / 100 / 200 joueurs = salles de 10 joueurs, 1 TV (SSE seule) par salle.
 *   big30 = une grande salle de 30 joueurs + 1 TV.
 * L'hôte compte comme joueur (hostPlays) : 10 réponses par salle de 10.
 * Flux par salle : catégorie Blind Test (GET /api/playlist-categories?gameType=blindtest),
 * création POST /api/rooms, join POST /api/rooms/:code/join, SSE
 * GET /api/rooms/:code/stream pour chaque joueur + la TV, démarrage
 * PUT /api/rooms/:code {phase:'music'} (x-host-token), POST .../audio-started,
 * réponses POST .../answer (rafale ou étalées), révélation PUT {phase:'reveal'},
 * manche suivante PUT {phase:'music', currentQ:+1}… 3 manches par défaut,
 * puis nettoyage DELETE /api/rooms/:code (x-host-token), même en cas d'erreur.
 *
 * Sortie : résumé lisible + JSON (p50/p95 création/join/réponse/révélation,
 * erreurs, octets et événements SSE totaux et par manche). Aucun secret n'est
 * affiché : les jetons d'hôte restent en mémoire et ne sortent jamais.
 * Code de sortie : 0 sans erreur, 1 avec erreurs, 2 usage/garde-fou.
 */

import http from 'node:http';
import https from 'node:https';
import crypto from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const DEFAULT_BASE = 'http://127.0.0.1:5641';
const PROD_HOST = 'piza-house.duckdns.org';
const MAX_PLAYERS = 500;
const ERROR_SAMPLES_MAX = 100;

// ---------------------------------------------------------------------------
// Petits utilitaires
// ---------------------------------------------------------------------------

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const nowIso = () => new Date().toISOString();
const round1 = (n) => (n == null || !Number.isFinite(n) ? null : Math.round(n * 10) / 10);

function percentile(sorted, p) {
  if (!sorted.length) return null;
  // Rang le plus proche (nearest-rank), déterministe et lisible.
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

function summarizeDurations(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  return {
    count: sorted.length,
    minMs: round1(sorted[0] ?? null),
    meanMs: round1(sorted.length ? sum / sorted.length : null),
    p50Ms: round1(percentile(sorted, 50)),
    p95Ms: round1(percentile(sorted, 95)),
    p99Ms: round1(percentile(sorted, 99)),
    maxMs: round1(sorted[sorted.length - 1] ?? null),
  };
}

/** map avec concurrence bornée (Infinity = tout en parallèle, la rafale voulue). */
async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Math.max(1, Math.min(items.length || 1, limit === Infinity ? items.length || 1 : limit));
  await Promise.all(
    Array.from({ length: workers }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await fn(items[i], i);
      }
    }),
  );
  return results;
}

function genRoomCode() {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sans I/L/O/0/1 ambigus
  let code = '';
  for (let i = 0; i < 6; i++) code += alphabet[crypto.randomInt(alphabet.length)];
  return code;
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

const HELP = `Usage : node scripts/load-fluidite.mjs <50|100|200|big30> [options]

Scénarios (obligatoire, aucun lancement par défaut) :
  50 | 100 | 200     joueurs en salles de 10, 1 TV SSE par salle
  big30              grande salle unique de 30 joueurs + 1 TV
                     (alias : grande-salle-30, 30x1)
  --players N        nombre de joueurs libre (avec --room-size, défaut 10)
  --room-size N      joueurs par salle (défaut 10, big30 : 30)
  --tv-per-room N    TV SSE par salle (défaut 1)

Cible :
  --base URL         défaut ${DEFAULT_BASE} (test loopback sur nevo)
                     Hors loopback refusé sans --allow-remote-test ;
                     l'hôte de production est toujours refusé.
  --allow-remote-test  autorise une cible de test non-loopback (jamais la prod)

Partie :
  --rounds N         manches jouées (défaut 3)
  --category-id ID   catégorie Blind Test précise (défaut : 1re avec playlists)
  --category-name S  1re catégorie dont le nom contient S (insensible à la casse)
  --answer-mode M    burst (rafale, défaut) | staggered (étalées)
                     alias acceptés : rafale | etalees
  --stagger-ms N     fenêtre d'étalement des réponses par salle (défaut 3000)
  --answer-delay-ms N  attente après audio-started avant de répondre (défaut 0)
  --settle-ms N      pause de vidage SSE entre phases (défaut 300)
  --jokers           jokers activés (défaut : désactivés, aucun joker joué)

Charge / robustesse :
  --create-concurrency N  créations simultanées (défaut : toutes)
  --join-concurrency N    joins simultanés (défaut : tous)
  --sse-timing M     during-join (défaut, réaliste) | after-join
  --timeout-ms N     timeout par requête REST (défaut 15000)
  --keep-rooms       ne pas supprimer les salles (debug ; à nettoyer à la main)

Sortie :
  --out FICHIER      écrit aussi le rapport JSON dans ce fichier
  --json-only        JSON seul sur stdout (pas de résumé)
  --summary-only     résumé seul (pas de JSON sur stdout)
  --dry-run          affiche le plan, aucun appel réseau
  --help             cette aide

Exemples :
  node scripts/load-fluidite.mjs 50
  node scripts/load-fluidite.mjs 200 --answer-mode staggered --stagger-ms 5000
  node scripts/load-fluidite.mjs big30 --out /tmp/charge-big30.json
`;

function parseArgs(argv) {
  const cfg = {
    scenario: null,
    players: null,
    roomSize: 10,
    tvPerRoom: 1,
    base: process.env.PIZA_LOAD_BASE || DEFAULT_BASE,
    allowRemoteTest: false,
    rounds: 3,
    categoryId: null,
    categoryName: null,
    answerMode: 'burst',
    staggerMs: 3000,
    answerDelayMs: 0,
    settleMs: 300,
    jokers: false,
    createConcurrency: Infinity,
    joinConcurrency: Infinity,
    sseTiming: 'during-join',
    timeoutMs: 15000,
    keepRooms: false,
    out: null,
    jsonOnly: false,
    summaryOnly: false,
    dryRun: false,
    help: false,
  };
  const needValue = (flag, v) => {
    if (v === undefined || v === '') throw new Error(`Option ${flag} : valeur manquante.`);
    return v;
  };
  const asInt = (flag, v, min, max) => {
    const n = Number(needValue(flag, v));
    if (!Number.isInteger(n) || n < min || n > max) {
      throw new Error(`Option ${flag} : entier entre ${min} et ${max} attendu (reçu « ${v} »).`);
    }
    return n;
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const [flag, inline] = arg.includes('=') && arg.startsWith('--') ? arg.split(/=(.*)/s).slice(0, 2) : [arg, undefined];
    const value = () => (inline !== undefined ? inline : argv[++i]);
    switch (flag) {
      case '--help': case '-h': cfg.help = true; break;
      case '--players': cfg.players = asInt(flag, value(), 1, MAX_PLAYERS); cfg.scenario = 'custom'; break;
      case '--room-size': cfg.roomSize = asInt(flag, value(), 1, 100); break;
      case '--tv-per-room': cfg.tvPerRoom = asInt(flag, value(), 0, 5); break;
      case '--base': cfg.base = needValue(flag, value()); break;
      case '--allow-remote-test': cfg.allowRemoteTest = true; break;
      case '--rounds': cfg.rounds = asInt(flag, value(), 1, 20); break;
      case '--category-id': cfg.categoryId = needValue(flag, value()); break;
      case '--category-name': cfg.categoryName = needValue(flag, value()); break;
      case '--answer-mode': {
        const m = needValue(flag, value()).toLowerCase();
        if (['burst', 'rafale'].includes(m)) cfg.answerMode = 'burst';
        else if (['staggered', 'etalees', 'étalées'].includes(m)) cfg.answerMode = 'staggered';
        else throw new Error(`--answer-mode : burst|staggered attendu (reçu « ${m} »).`);
        break;
      }
      case '--stagger-ms': cfg.staggerMs = asInt(flag, value(), 0, 60000); break;
      case '--answer-delay-ms': cfg.answerDelayMs = asInt(flag, value(), 0, 60000); break;
      case '--settle-ms': cfg.settleMs = asInt(flag, value(), 0, 10000); break;
      case '--jokers': cfg.jokers = true; break;
      case '--create-concurrency': cfg.createConcurrency = asInt(flag, value(), 1, MAX_PLAYERS); break;
      case '--join-concurrency': cfg.joinConcurrency = asInt(flag, value(), 1, MAX_PLAYERS); break;
      case '--sse-timing': {
        const m = needValue(flag, value());
        if (!['during-join', 'after-join'].includes(m)) throw new Error('--sse-timing : during-join|after-join attendu.');
        cfg.sseTiming = m;
        break;
      }
      case '--timeout-ms': cfg.timeoutMs = asInt(flag, value(), 1000, 120000); break;
      case '--keep-rooms': cfg.keepRooms = true; break;
      case '--out': cfg.out = needValue(flag, value()); break;
      case '--json-only': cfg.jsonOnly = true; break;
      case '--summary-only': cfg.summaryOnly = true; break;
      case '--dry-run': cfg.dryRun = true; break;
      case '50': case '100': case '200':
        cfg.scenario = flag; cfg.players = Number(flag); cfg.roomSize = 10; break;
      case 'big30': case 'grande-salle-30': case '30x1':
        cfg.scenario = 'big30'; cfg.players = 30; cfg.roomSize = 30; break;
      default:
        throw new Error(`Argument inconnu : « ${arg} ». Voir --help.`);
    }
  }
  if (cfg.help) return cfg;
  if (!cfg.players) {
    throw new Error('Scénario obligatoire : 50, 100, 200, big30 (ou --players N). Aucun lancement par défaut.');
  }
  if (cfg.jsonOnly && cfg.summaryOnly) throw new Error('--json-only et --summary-only sont incompatibles.');

  // Normalisation + garde-fou cible (production jamais chargée).
  let url;
  try {
    url = new URL(cfg.base);
  } catch {
    throw new Error(`--base invalide : « ${cfg.base} ».`);
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('--base : http(s) uniquement.');
  const host = url.hostname.toLowerCase();
  if (host === PROD_HOST) {
    throw new Error(`Refusé : ${PROD_HOST} est la production. Ce script vise le test en loopback (${DEFAULT_BASE}).`);
  }
  const isLoopback = host === 'localhost' || host === '::1' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host);
  if (!isLoopback && !cfg.allowRemoteTest) {
    throw new Error(
      `Refusé : cible non-loopback « ${host} ». Lancer sur nevo contre ${DEFAULT_BASE}, ` +
      'ou ajouter --allow-remote-test pour un environnement de test distant (jamais la production).',
    );
  }
  cfg.baseUrl = `${url.origin}${url.pathname.replace(/\/+$/, '').replace(/\/api$/, '')}`;
  cfg.isLoopback = isLoopback;
  cfg.rooms = Math.ceil(cfg.players / cfg.roomSize);
  cfg.sseClientsExpected = cfg.players + cfg.rooms * cfg.tvPerRoom;
  return cfg;
}

/** Tailles des salles : roomSize partout, dernière éventuellement plus petite. */
function roomSizes(cfg) {
  const sizes = [];
  let left = cfg.players;
  while (left > 0) {
    const size = Math.min(cfg.roomSize, left);
    sizes.push(size);
    left -= size;
  }
  return sizes;
}

// ---------------------------------------------------------------------------
// Client HTTP (REST) — http/https natifs, pool dimensionné pour la rafale
// ---------------------------------------------------------------------------

class RestClient {
  constructor(baseUrl, timeoutMs, maxSockets) {
    this.base = new URL(baseUrl);
    this.timeoutMs = timeoutMs;
    const Agent = this.base.protocol === 'https:' ? https.Agent : http.Agent;
    this.agent = new Agent({ keepAlive: true, maxSockets, maxFreeSockets: Math.min(64, maxSockets) });
  }

  /** Ne rejette que sur erreur réseau/timeout ; le statut HTTP est renvoyé. */
  request(method, path, { body, headers = {} } = {}) {
    const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const lib = this.base.protocol === 'https:' ? https : http;
    const started = performance.now();
    return new Promise((resolve, reject) => {
      const req = lib.request(
        new URL(path, this.base),
        {
          method,
          agent: this.agent,
          headers: {
            Accept: 'application/json',
            'User-Agent': 'piza-load-fluidite/1.0',
            ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': payload.length } : {}),
            ...headers,
          },
        },
        (res) => {
          const chunks = [];
          let bytesIn = 0;
          res.on('data', (chunk) => {
            bytesIn += chunk.length;
            if (bytesIn > 10 * 1024 * 1024) req.destroy(new Error('Réponse trop volumineuse (>10 Mio)'));
            else chunks.push(chunk);
          });
          res.on('end', () => {
            const text = Buffer.concat(chunks).toString('utf8');
            let json = null;
            try { json = text ? JSON.parse(text) : null; } catch { /* corps non-JSON toléré */ }
            resolve({
              status: res.statusCode,
              ok: res.statusCode >= 200 && res.statusCode < 300,
              json,
              text: json ? '' : text.slice(0, 300),
              bytesIn,
              durationMs: performance.now() - started,
            });
          });
          res.on('error', (err) => { err.durationMs = performance.now() - started; reject(err); });
        },
      );
      req.setTimeout(this.timeoutMs, () => {
        req.destroy(new Error(`Timeout ${this.timeoutMs} ms (${method} ${path})`));
      });
      req.on('error', (err) => { err.durationMs = performance.now() - started; reject(err); });
      if (payload) req.write(payload);
      req.end();
    });
  }

  close() {
    this.agent.destroy();
  }
}

// ---------------------------------------------------------------------------
// Client SSE — comptage octets/événements sans conserver les payloads
// ---------------------------------------------------------------------------

class SseClient {
  constructor(baseUrl, path, label) {
    this.base = new URL(baseUrl);
    this.path = path;
    this.label = label;
    this.bytes = 0;              // octets bruts reçus, exacts
    this.events = {};            // type -> nombre (room:update, room:patch, …)
    this.eventBytes = {};        // type -> octets des blocs complets (approx.)
    this.comments = 0;           // keepalives « : … »
    this.connected = false;      // événement `connected` ou premier octet reçu
    this.status = null;
    this.error = null;
    this.intentionalClose = false;
    this.closedUnexpectedly = false;
    this.buffer = '';
    this.req = null;
  }

  connect(timeoutMs) {
    const lib = this.base.protocol === 'https:' ? https : http;
    return new Promise((resolve) => {
      let settled = false;
      const done = (ok) => { if (!settled) { settled = true; resolve(ok); } };
      const timer = setTimeout(() => {
        this.error = this.error || `Timeout connexion SSE ${timeoutMs} ms`;
        this.close();
        done(false);
      }, timeoutMs);
      this.req = lib.request(
        new URL(this.path, this.base),
        { method: 'GET', headers: { Accept: 'text/event-stream', 'User-Agent': 'piza-load-fluidite/1.0' } },
        (res) => {
          this.status = res.statusCode;
          if (res.statusCode !== 200) {
            this.error = `SSE HTTP ${res.statusCode}`;
            res.resume();
            clearTimeout(timer);
            done(false);
            return;
          }
          clearTimeout(timer);
          done(true);
          res.on('data', (chunk) => this.onChunk(chunk));
          res.on('end', () => { if (!this.intentionalClose) this.closedUnexpectedly = true; });
          res.on('error', (err) => {
            if (!this.intentionalClose) { this.closedUnexpectedly = true; this.error = this.error || err.message; }
          });
        },
      );
      this.req.on('error', (err) => {
        clearTimeout(timer);
        if (!this.intentionalClose) { this.closedUnexpectedly = true; this.error = this.error || err.message; }
        done(false);
      });
      this.req.end();
    });
  }

  onChunk(chunk) {
    this.bytes += chunk.length;
    if (chunk.length) this.connected = true;
    this.buffer += chunk.toString('utf8');
    let sep;
    while ((sep = this.buffer.search(/\r?\n\r?\n/)) !== -1) {
      const block = this.buffer.slice(0, sep);
      const sepLen = this.buffer.slice(sep).match(/^\r?\n\r?\n/)[0].length;
      this.buffer = this.buffer.slice(sep + sepLen);
      this.onBlock(block, Buffer.byteLength(block) + sepLen);
    }
    // Garde-fou mémoire : un bloc SSE légitime reste très en dessous.
    if (this.buffer.length > 5 * 1024 * 1024) this.buffer = '';
  }

  onBlock(block, blockBytes) {
    let type = 'message';
    let isCommentOnly = true;
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith(':')) continue;
      isCommentOnly = false;
      if (line.startsWith('event:')) type = line.slice(6).trim() || 'message';
    }
    if (isCommentOnly) { this.comments++; return; }
    this.events[type] = (this.events[type] || 0) + 1;
    this.eventBytes[type] = (this.eventBytes[type] || 0) + blockBytes;
  }

  snapshot() {
    return {
      bytes: this.bytes,
      events: { ...this.events },
      eventBytes: { ...this.eventBytes },
      comments: this.comments,
    };
  }

  close() {
    this.intentionalClose = true;
    try { this.req?.destroy(); } catch { /* déjà fermé */ }
  }
}

function aggregateSse(clients) {
  const agg = { bytes: 0, events: {}, eventBytes: {}, comments: 0, clients: clients.length };
  for (const client of clients) {
    const s = client.snapshot();
    agg.bytes += s.bytes;
    agg.comments += s.comments;
    for (const [type, n] of Object.entries(s.events)) agg.events[type] = (agg.events[type] || 0) + n;
    for (const [type, n] of Object.entries(s.eventBytes)) agg.eventBytes[type] = (agg.eventBytes[type] || 0) + n;
  }
  return agg;
}

function diffSse(before, after) {
  const events = {};
  const eventBytes = {};
  for (const type of new Set([...Object.keys(before.events), ...Object.keys(after.events)])) {
    events[type] = (after.events[type] || 0) - (before.events[type] || 0);
    eventBytes[type] = (after.eventBytes[type] || 0) - (before.eventBytes[type] || 0);
  }
  const bytes = after.bytes - before.bytes;
  return {
    bytes,
    bytesPerClient: after.clients ? round1(bytes / after.clients) : null,
    events,
    eventBytes,
    comments: after.comments - before.comments,
  };
}

// ---------------------------------------------------------------------------
// Collecte des mesures et erreurs
// ---------------------------------------------------------------------------

class Metrics {
  constructor() {
    this.ops = new Map(); // op -> {durations, ok, errors, bytesIn}
    this.errorTotal = 0;
    this.errorsByPhase = {};
    this.errorsByStatus = {};
    this.errorSamples = [];
  }

  op(name) {
    if (!this.ops.has(name)) this.ops.set(name, { durations: [], ok: 0, errors: 0, bytesIn: 0 });
    return this.ops.get(name);
  }

  recordOk(name, durationMs, bytesIn = 0) {
    const o = this.op(name);
    o.durations.push(durationMs);
    o.ok++;
    o.bytesIn += bytesIn;
  }

  recordError(name, { durationMs, status, message, room, player }) {
    const o = this.op(name);
    if (Number.isFinite(durationMs)) o.durations.push(durationMs);
    o.errors++;
    this.errorTotal++;
    this.errorsByPhase[name] = (this.errorsByPhase[name] || 0) + 1;
    const statusKey = status ? String(status) : 'réseau';
    this.errorsByStatus[statusKey] = (this.errorsByStatus[statusKey] || 0) + 1;
    if (this.errorSamples.length < ERROR_SAMPLES_MAX) {
      this.errorSamples.push({
        phase: name,
        ...(room ? { room } : {}),
        ...(player ? { player } : {}),
        ...(status ? { status } : {}),
        message: String(message || 'erreur').slice(0, 300),
      });
    }
  }

  /** Exécute un appel REST, mesure, classe ok/erreur, renvoie la réponse ou null. */
  async call(name, context, fn) {
    try {
      const res = await fn();
      if (res.ok) {
        this.recordOk(name, res.durationMs, res.bytesIn);
        return res;
      }
      this.recordError(name, {
        durationMs: res.durationMs,
        status: res.status,
        message: res.json?.error || res.text || `HTTP ${res.status}`,
        ...context,
      });
      return res; // l'appelant décide (ex. 409 code déjà pris -> réessai)
    } catch (err) {
      this.recordError(name, { durationMs: err.durationMs, message: err.message, ...context });
      return null;
    }
  }

  report() {
    const out = {};
    for (const [name, o] of this.ops) {
      out[name] = { ok: o.ok, errors: o.errors, responseBytes: o.bytesIn, ...summarizeDurations(o.durations) };
    }
    return out;
  }
}

// ---------------------------------------------------------------------------
// Scénario
// ---------------------------------------------------------------------------

const active = { cfg: null, client: null, rooms: [], sseClients: [], metrics: null, cleanupPromise: null };

async function cleanupActive() {
  if (active.cleanupPromise) return active.cleanupPromise;
  active.cleanupPromise = (async () => {
    const { cfg, client, rooms, sseClients, metrics } = active;
    const result = { attempted: 0, ok: 0, errors: 0, kept: Boolean(cfg?.keepRooms) };
    if (cfg && client && !cfg.keepRooms) {
      const deletable = rooms.filter((r) => r.code && r.hostToken && !r.deleted);
      result.attempted = deletable.length;
      await mapLimit(deletable, 50, async (room) => {
        const res = await metrics.call('delete', { room: room.code }, () =>
          client.request('DELETE', `/api/rooms/${encodeURIComponent(room.code)}`, {
            headers: { 'x-host-token': room.hostToken },
          }));
        if (res?.ok) { room.deleted = true; result.ok++; }
        else result.errors++;
      });
      if (deletable.length) await sleep(150); // laisser arriver room:deleted
    }
    for (const sse of sseClients) sse.close();
    return result;
  })();
  return active.cleanupPromise;
}

async function pickCategory(cfg, client, metrics) {
  const res = await metrics.call('category', {}, () =>
    client.request('GET', '/api/playlist-categories?gameType=blindtest'));
  const list = Array.isArray(res?.json) ? res.json : Array.isArray(res?.json?.categories) ? res.json.categories : [];
  if (cfg.categoryId) {
    const found = list.find((c) => String(c.id) === cfg.categoryId);
    if (found) return found;
    if (list.length) throw new Error(`Catégorie « ${cfg.categoryId} » introuvable parmi les catégories Blind Test visibles.`);
    return { id: cfg.categoryId, name: cfg.categoryId, playlistCount: null }; // liste illisible : on tente l'id fourni
  }
  let candidates = list.filter((c) => c && c.id);
  if (cfg.categoryName) {
    const needle = cfg.categoryName.toLowerCase();
    candidates = candidates.filter((c) => String(c.name || '').toLowerCase().includes(needle));
  }
  const withPlaylists = candidates.filter((c) => (c.playlistCount ?? 1) > 0);
  const chosen = withPlaylists[0] || null;
  if (!chosen) {
    throw new Error(
      'Aucune catégorie Blind Test avec playlist trouvée via GET /api/playlist-categories?gameType=blindtest' +
      (cfg.categoryName ? ` (filtre nom « ${cfg.categoryName} »)` : '') + '.',
    );
  }
  return chosen;
}

async function run(cfg) {
  const runId = `${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
  const startedAt = nowIso();
  const wallStart = performance.now();
  const metrics = new Metrics();
  const warnings = [];
  const client = new RestClient(cfg.baseUrl, cfg.timeoutMs, cfg.players + cfg.rooms * 2 + 64);
  const sizes = roomSizes(cfg);
  const xffRunByte = crypto.randomInt(256);

  active.cfg = cfg;
  active.client = client;
  active.metrics = metrics;
  active.rooms = [];
  active.sseClients = [];
  active.cleanupPromise = null;

  const report = {
    ok: false,
    runId,
    startedAt,
    finishedAt: null,
    durationMs: null,
    config: {
      baseUrl: cfg.baseUrl,
      loopback: cfg.isLoopback,
      scenario: cfg.scenario,
      players: cfg.players,
      roomSize: cfg.roomSize,
      rooms: sizes.length,
      roomSizes: sizes,
      tvPerRoom: cfg.tvPerRoom,
      sseClientsExpected: cfg.sseClientsExpected,
      rounds: cfg.rounds,
      answerMode: cfg.answerMode,
      staggerMs: cfg.answerMode === 'staggered' ? cfg.staggerMs : 0,
      sseTiming: cfg.sseTiming,
      jokersEnabled: cfg.jokers,
      xForwardedForDistinctPerHost: true,
      category: null,
    },
    metrics: {},
    rounds: [],
    sse: { total: null, setup: null, cleanup: null, clients: null },
    errors: null,
    cleanup: null,
    warnings,
  };

  const openSse = async (room, label) => {
    const sse = new SseClient(cfg.baseUrl, `/api/rooms/${encodeURIComponent(room.code)}/stream`, label);
    active.sseClients.push(sse);
    room.sseClients.push(sse);
    const ok = await sse.connect(cfg.timeoutMs);
    if (!ok) {
      metrics.recordError('sseConnect', { status: sse.status, message: sse.error || 'SSE refusé', room: room.code, player: label });
    }
    return sse;
  };

  try {
    const category = await pickCategory(cfg, client, metrics);
    report.config.category = {
      id: String(category.id),
      name: category.name ?? null,
      playlistCount: category.playlistCount ?? null,
    };

    // --- Création des salles (hôte joueur inclus, XFF distinct par hôte) ---
    const rooms = await mapLimit(sizes, cfg.createConcurrency, async (size, roomIdx) => {
      const hostId = `load-${runId}-r${roomIdx + 1}-p1`;
      const host = { id: hostId, name: `Charge R${roomIdx + 1} Hôte`, avatar: 'avatar_rockstar', guest: true };
      const xff = `10.200.${(xffRunByte + Math.floor(roomIdx / 250)) % 256}.${1 + (roomIdx % 250)}`;
      let room = null;
      for (let attempt = 0; attempt < 5 && !room; attempt++) {
        const code = genRoomCode();
        // Appel direct (pas metrics.call) : un 409 « code déjà pris » suivi
        // d'un réessai réussi n'est pas une erreur du scénario.
        let res = null;
        try {
          res = await client.request('POST', '/api/rooms', {
            headers: { 'X-Forwarded-For': xff },
            body: {
              code,
              room: {
                title: `Charge fluidité ${runId} salle ${roomIdx + 1}`,
                gameType: 'blindtest',
                hostPlays: true,
                hostId,
                questions: [], // remplies côté serveur depuis la catégorie
                phase: 'lobby',
                currentQ: 0,
                players: { [hostId]: host },
                answers: {},
                scores: {},
                musicStartedAt: null,
                createdAt: Date.now(),
                interludeComment: null,
                finalComments: null,
                categoryId: String(category.id),
                categoryName: category.name,
                jokersEnabled: cfg.jokers,
              },
            },
          });
        } catch (err) {
          metrics.recordError('create', { durationMs: err.durationMs, message: err.message, room: code });
          return null;
        }
        if (res.ok) metrics.recordOk('create', res.durationMs, res.bytesIn);
        else if (!(res.status === 409 && attempt < 4)) {
          metrics.recordError('create', {
            durationMs: res.durationMs,
            status: res.status,
            message: res.json?.error || res.text || `HTTP ${res.status}`,
            room: code,
          });
        }
        if (res?.ok) {
          if (!res.json?.hostToken) {
            metrics.recordError('create', { room: code, message: 'Réponse de création sans hostToken : salle inutilisable.' });
            return null;
          }
          room = {
            code,
            hostToken: res.json.hostToken, // mémoire seulement, jamais affiché
            hostId,
            size,
            index: roomIdx,
            players: [host],
            sseClients: [],
            choicesPerRound: (res.json.room?.questions || []).map((q) => q?.choices?.length || 4),
            questions: res.json.room?.questions?.length ?? null,
            deleted: false,
          };
          active.rooms.push(room);
          // L'hôte fait partie des joueurs ; filet de sécurité si le serveur
          // ne l'a pas retenu à la création, on le joint explicitement.
          if (res.json.room?.players && !res.json.room.players[hostId]) {
            await metrics.call('join', { room: code, player: hostId }, () =>
              client.request('POST', `/api/rooms/${encodeURIComponent(code)}/join`, { body: host }));
          }
        } else if (res?.status === 409 && attempt < 4) {
          continue; // code déjà pris : nouvel essai avec un autre code
        } else {
          return null;
        }
      }
      return room;
    });
    const liveRooms = rooms.filter(Boolean);
    if (!liveRooms.length) throw new Error('Aucune salle créée : voir les erreurs « create » du rapport.');
    if (liveRooms.length < sizes.length) {
      warnings.push(`${sizes.length - liveRooms.length} salle(s) non créée(s) sur ${sizes.length}.`);
    }

    const minQuestions = Math.min(...liveRooms.map((r) => r.questions ?? Infinity));
    if (Number.isFinite(minQuestions) && minQuestions < cfg.rounds) {
      warnings.push(`Playlist la plus courte : ${minQuestions} manche(s) ; rounds ramené de ${cfg.rounds} à ${minQuestions}.`);
      cfg.rounds = Math.max(1, minQuestions);
      report.config.rounds = cfg.rounds;
    }

    // --- SSE hôte + TV dès la création (mode during-join), puis joins ---
    if (cfg.sseTiming === 'during-join') {
      await Promise.all(liveRooms.flatMap((room) => [
        openSse(room, `hôte R${room.index + 1}`),
        ...Array.from({ length: cfg.tvPerRoom }, (_, t) => openSse(room, `TV${t + 1} R${room.index + 1}`)),
      ]));
    }

    const joinJobs = liveRooms.flatMap((room) =>
      Array.from({ length: room.size - 1 }, (_, i) => ({ room, playerIdx: i + 2 })));
    await mapLimit(joinJobs, cfg.joinConcurrency, async ({ room, playerIdx }) => {
      const player = {
        id: `load-${runId}-r${room.index + 1}-p${playerIdx}`,
        name: `Charge R${room.index + 1} J${playerIdx}`,
        avatar: 'avatar_rockstar',
        guest: true,
      };
      const res = await metrics.call('join', { room: room.code, player: player.id }, () =>
        client.request('POST', `/api/rooms/${encodeURIComponent(room.code)}/join`, { body: player }));
      if (!res?.ok) return;
      room.players.push(player);
      if (cfg.sseTiming === 'during-join') await openSse(room, `joueur R${room.index + 1} J${playerIdx}`);
    });

    if (cfg.sseTiming === 'after-join') {
      await Promise.all(liveRooms.flatMap((room) => [
        ...room.players.map((p, i) => openSse(room, i === 0 ? `hôte R${room.index + 1}` : `joueur R${room.index + 1} (${p.id})`)),
        ...Array.from({ length: cfg.tvPerRoom }, (_, t) => openSse(room, `TV${t + 1} R${room.index + 1}`)),
      ]));
    }

    // Attente de l'état initial SSE de chaque client (bornée).
    const sseDeadline = Date.now() + cfg.timeoutMs;
    while (Date.now() < sseDeadline && active.sseClients.some((s) => !s.connected && !s.error)) {
      await sleep(20);
    }
    const notReady = active.sseClients.filter((s) => !s.connected);
    if (notReady.length) {
      warnings.push(`${notReady.length} client(s) SSE sans donnée initiale avant le démarrage.`);
    }
    await sleep(cfg.settleMs);
    const sseAfterSetup = aggregateSse(active.sseClients);
    report.sse.setup = diffSse(
      { bytes: 0, events: {}, eventBytes: {}, comments: 0, clients: sseAfterSetup.clients },
      sseAfterSetup,
    );

    // --- Manches ---
    for (let round = 0; round < cfg.rounds; round++) {
      const roundStart = performance.now();
      const sseBefore = aggregateSse(active.sseClients);
      const errorsBefore = metrics.errorTotal;
      const roundReport = {
        round,
        answersOk: 0,
        answersErrors: 0,
        roomsStarted: 0,
        wallMs: null,
        sse: null,
      };

      // Démarrage (manche 0) ou manche suivante, en parallèle sur les salles.
      const startOp = round === 0 ? 'start' : 'nextRound';
      const startedRooms = [];
      await Promise.all(liveRooms.map(async (room) => {
        const res = await metrics.call(startOp, { room: room.code }, () =>
          client.request('PUT', `/api/rooms/${encodeURIComponent(room.code)}`, {
            headers: { 'x-host-token': room.hostToken },
            body: round === 0 ? { phase: 'music' } : { phase: 'music', currentQ: round },
          }));
        if (res?.ok) startedRooms.push(room);
      }));
      roundReport.roomsStarted = startedRooms.length;

      // Signal audio de l'hôte : débloque le compteur (et les réponses).
      await Promise.all(startedRooms.map(async (room) => {
        await metrics.call('audioStarted', { room: room.code }, () =>
          client.request('POST', `/api/rooms/${encodeURIComponent(room.code)}/audio-started`, {
            headers: { 'x-host-token': room.hostToken },
            body: { round },
          }));
      }));

      if (cfg.answerDelayMs) await sleep(cfg.answerDelayMs);

      // Réponses : rafale totale, ou étalées sur staggerMs dans chaque salle
      // (les salles restent synchrones entre elles, comme en soirée réelle).
      const answerJobs = startedRooms.flatMap((room) =>
        room.players.map((player, playerPos) => ({ room, player, playerPos })));
      await Promise.all(answerJobs.map(async ({ room, player, playerPos }) => {
        if (cfg.answerMode === 'staggered' && room.players.length > 1) {
          await sleep(Math.round((playerPos / (room.players.length - 1)) * cfg.staggerMs));
        }
        const choices = room.choicesPerRound[round] || 4;
        const choice = (playerPos + round) % choices;
        const res = await metrics.call('answer', { room: room.code, player: player.id }, () =>
          client.request('POST', `/api/rooms/${encodeURIComponent(room.code)}/answer`, {
            body: { playerId: player.id, round, choice },
          }));
        if (res?.ok) roundReport.answersOk++;
        else roundReport.answersErrors++;
      }));

      await sleep(cfg.settleMs);

      // Révélation, en parallèle sur les salles démarrées.
      await Promise.all(startedRooms.map(async (room) => {
        await metrics.call('reveal', { room: room.code }, () =>
          client.request('PUT', `/api/rooms/${encodeURIComponent(room.code)}`, {
            headers: { 'x-host-token': room.hostToken },
            body: { phase: 'reveal' },
          }));
      }));

      await sleep(cfg.settleMs);
      roundReport.sse = diffSse(sseBefore, aggregateSse(active.sseClients));
      roundReport.errors = metrics.errorTotal - errorsBefore;
      roundReport.wallMs = round1(performance.now() - roundStart);
      report.rounds.push(roundReport);
    }

    report.sse.clients = {
      expected: cfg.sseClientsExpected,
      opened: active.sseClients.length,
      connected: active.sseClients.filter((s) => s.connected).length,
      failed: active.sseClients.filter((s) => s.error).length,
      closedUnexpectedly: active.sseClients.filter((s) => s.closedUnexpectedly).length,
    };
  } catch (err) {
    // Le rapport (avec erreurs déjà collectées) est renvoyé quand même,
    // après le nettoyage du finally : jamais d'échec muet sans JSON.
    report.fatal = String(err?.message || err);
    warnings.push(`Échec en cours de scénario : ${report.fatal}`);
  } finally {
    // Nettoyage systématique (DELETE host token), même après erreur/throw,
    // puis fermeture SSE ; le delta SSE du nettoyage est mesuré à part.
    const sseBeforeCleanup = aggregateSse(active.sseClients);
    report.cleanup = await cleanupActive();
    const sseFinal = aggregateSse(active.sseClients);
    report.sse.cleanup = diffSse(sseBeforeCleanup, sseFinal);
    report.sse.total = diffSse(
      { bytes: 0, events: {}, eventBytes: {}, comments: 0, clients: sseFinal.clients },
      sseFinal,
    );
    if (!report.sse.clients) {
      report.sse.clients = {
        expected: cfg.sseClientsExpected,
        opened: active.sseClients.length,
        connected: active.sseClients.filter((s) => s.connected).length,
        failed: active.sseClients.filter((s) => s.error).length,
        closedUnexpectedly: active.sseClients.filter((s) => s.closedUnexpectedly).length,
      };
    }
    report.metrics = metrics.report();
    report.errors = {
      total: metrics.errorTotal,
      byPhase: metrics.errorsByPhase,
      byStatus: metrics.errorsByStatus,
      samples: metrics.errorSamples,
    };
    report.finishedAt = nowIso();
    report.durationMs = round1(performance.now() - wallStart);
    report.ok = !report.fatal && metrics.errorTotal === 0 && report.rounds.length === cfg.rounds;
    client.close();
  }
  return report;
}

// ---------------------------------------------------------------------------
// Résumé lisible
// ---------------------------------------------------------------------------

function fmtMs(v) {
  return v == null ? '—' : `${v} ms`;
}
function fmtBytes(n) {
  if (n == null) return '—';
  if (n < 1024) return `${n} o`;
  if (n < 1024 * 1024) return `${round1(n / 1024)} Kio`;
  return `${round1(n / (1024 * 1024))} Mio`;
}

function printSummary(report) {
  const c = report.config;
  const m = report.metrics;
  const lines = [];
  lines.push(
    `Charge Piza-House ${c.scenario} — ${c.players} joueurs, ${c.rooms} salle(s) de ${c.roomSize}` +
    ` + ${c.tvPerRoom} TV/salle, ${c.rounds} manche(s), réponses ${c.answerMode === 'burst' ? 'en rafale' : `étalées sur ${c.staggerMs} ms`}`,
  );
  lines.push(`Cible : ${c.baseUrl}${c.loopback ? ' (loopback, test)' : ' (distant autorisé explicitement)'}` +
    (c.category ? ` — catégorie « ${c.category.name} » (${c.category.playlistCount ?? '?'} playlists)` : ''));
  lines.push(`Durée totale : ${fmtMs(report.durationMs)} — erreurs : ${report.errors.total}` +
    (report.errors.total ? ` (${Object.entries(report.errors.byPhase).map(([k, v]) => `${k}:${v}`).join(', ')})` : ''));
  for (const [op, label] of [
    ['create', 'Création salles'], ['join', 'Join joueurs'], ['start', 'Démarrage'],
    ['audioStarted', 'Audio-started'], ['answer', 'Réponses'], ['reveal', 'Révélation'],
    ['nextRound', 'Manche suivante'], ['delete', 'Nettoyage DELETE'],
  ]) {
    const o = m[op];
    if (!o) continue;
    lines.push(
      `  ${label.padEnd(18)} ok ${o.ok}, err ${o.errors}, p50 ${fmtMs(o.p50Ms)}, p95 ${fmtMs(o.p95Ms)}, max ${fmtMs(o.maxMs)}`,
    );
  }
  const sse = report.sse;
  if (sse.total) {
    const ev = sse.total.events;
    lines.push(
      `SSE : ${sse.clients.opened}/${sse.clients.expected} clients, total ${fmtBytes(sse.total.bytes)}` +
      ` (${fmtBytes(sse.total.bytesPerClient)}/client), room:update ${ev['room:update'] || 0}, room:patch ${ev['room:patch'] || 0}` +
      (sse.setup ? ` ; setup ${fmtBytes(sse.setup.bytes)}` : ''),
    );
    for (const r of report.rounds) {
      lines.push(
        `  Manche ${r.round + 1} : réponses ok ${r.answersOk}, err ${r.answersErrors}, mur ${fmtMs(r.wallMs)},` +
        ` SSE ${fmtBytes(r.sse.bytes)} (${fmtBytes(r.sse.bytesPerClient)}/client),` +
        ` room:update ${r.sse.events['room:update'] || 0}, room:patch ${r.sse.events['room:patch'] || 0}`,
      );
    }
  }
  if (report.cleanup) {
    lines.push(report.cleanup.kept
      ? 'Nettoyage : salles CONSERVÉES (--keep-rooms), à supprimer à la main.'
      : `Nettoyage : ${report.cleanup.ok}/${report.cleanup.attempted} salle(s) supprimée(s).`);
  }
  for (const w of report.warnings) lines.push(`⚠ ${w}`);
  lines.push(report.ok ? '✔ Sans erreur.' : '✘ Erreurs présentes : voir le JSON (errors.samples).');
  console.log(lines.join('\n'));
}

// ---------------------------------------------------------------------------
// Entrée
// ---------------------------------------------------------------------------

async function main() {
  let cfg;
  try {
    cfg = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`Erreur : ${err.message}\n\n${HELP}`);
    process.exitCode = 2;
    return;
  }
  if (cfg.help) {
    console.log(HELP);
    return;
  }
  if (cfg.dryRun) {
    console.log(JSON.stringify({
      dryRun: true,
      baseUrl: cfg.baseUrl,
      loopback: cfg.isLoopback,
      scenario: cfg.scenario,
      players: cfg.players,
      roomSizes: roomSizes(cfg),
      tvPerRoom: cfg.tvPerRoom,
      sseClientsExpected: cfg.sseClientsExpected,
      rounds: cfg.rounds,
      answerMode: cfg.answerMode,
      staggerMs: cfg.answerMode === 'staggered' ? cfg.staggerMs : 0,
      plan: [
        'GET /api/playlist-categories?gameType=blindtest',
        'POST /api/rooms (X-Forwarded-For distinct par hôte)',
        'POST /api/rooms/:code/join + GET /api/rooms/:code/stream (joueurs + TV)',
        'PUT /api/rooms/:code {phase:music} + POST /api/rooms/:code/audio-started',
        'POST /api/rooms/:code/answer, PUT {phase:reveal}, manche suivante…',
        'DELETE /api/rooms/:code (nettoyage, x-host-token)',
      ],
    }, null, 2));
    return;
  }

  // Ctrl-C / arrêt : nettoyer les salles créées avant de sortir.
  let stopping = false;
  const onSignal = (signal) => {
    if (stopping) process.exit(130);
    stopping = true;
    console.error(`\n${signal} reçu : nettoyage des salles de charge…`);
    cleanupActive()
      .catch(() => {})
      .finally(() => process.exit(130));
  };
  process.on('SIGINT', () => onSignal('SIGINT'));
  process.on('SIGTERM', () => onSignal('SIGTERM'));

  let report = null;
  let fatal = null;
  try {
    report = await run(cfg);
  } catch (err) {
    fatal = err;
  }
  if (!report) {
    // run() renvoie son rapport même après échec du scénario ; sans rapport,
    // l'échec est dans le nettoyage/rapport lui-même — message net.
    console.error(`Échec : ${fatal?.message || fatal}`);
    process.exitCode = 1;
    return;
  }
  if (fatal) report.warnings.push(`Échec en cours de scénario : ${fatal.message}`);

  if (cfg.out) {
    try {
      await writeFile(cfg.out, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
      if (!cfg.jsonOnly) console.log(`Rapport JSON écrit : ${cfg.out}`);
    } catch (err) {
      console.error(`Écriture --out impossible (${cfg.out}) : ${err.message}`);
      report.ok = false;
    }
  }
  if (!cfg.jsonOnly) printSummary(report);
  if (!cfg.summaryOnly) {
    if (!cfg.jsonOnly) console.log('--- JSON ---');
    console.log(JSON.stringify(report, null, 2));
  }
  process.exitCode = report.ok && !fatal ? 0 : 1;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().catch((err) => {
    console.error(`Erreur inattendue : ${err?.stack || err}`);
    process.exitCode = 1;
  });
}

export { parseArgs, roomSizes, summarizeDurations, diffSse };
