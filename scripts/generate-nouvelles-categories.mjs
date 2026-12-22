// Ajoute 7 catégories permanentes aux 4 jeux musicaux : 10 playlists
// « Catégorie — Mix N » par jeu, tailles 20/40/25/40, soit
// +28 catégories / +280 playlists / +8 750 titres.
// Réservoirs vérifiés Deezer à leur création (preview présent, aucun
// explicite) dans reservoirs-nouvelles-categories-{a,b}.json :
//   musique-du-moment : charts récents (déc. 2026), réponse artiste.
//     ENTRETIEN MENSUEL : voir MUSIQUE-DU-MOMENT.md — régénérer le
//     réservoir depuis les charts, revérifier Deezer, remplacer les
//     playlists Mix (ids stables cat-<jeu>-musique-du-moment-mix-<n>).
//   annees-60-70 : strict 1960-1979. rap-rnb-francais : chanté en
//     français, non explicite. disney-100 : chansons Disney en
//     français, réponse titre du film. rock-legende : non explicite.
//     generiques-tv : génériques français, réponse série/dessin.
//     duos-celebres : réponse les deux artistes.
// Idempotent, playlists existantes jamais modifiées (sauf --refresh
// <slug> qui régénère les Mix de cette catégorie, entretien mensuel).
// Usage: node scripts/generate-nouvelles-categories.mjs <saved.json>
//   <out-saved.json> [playlist-categories.json <out-categories.json>]
//   [--offline] [--refresh musique-du-moment]
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const args = process.argv.slice(2);
const offline = args.includes('--offline');
let refreshSlug = null;
const positional = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--offline') continue;
  if (args[i] === '--refresh') { refreshSlug = args[++i]; continue; }
  positional.push(args[i]);
}
const [savedPath, outSaved, catsPath, outCats] = positional;
if (!savedPath || !outSaved || (catsPath && !outCats) || positional.length > 4) {
  console.error('Usage: node scripts/generate-nouvelles-categories.mjs <saved.json> <out-saved.json> [cats.json <out-cats.json>] [--offline] [--refresh <slug>]');
  process.exit(1);
}
for (const [inp, out] of [[savedPath, outSaved], [catsPath, outCats]]) {
  if (inp && path.resolve(inp) === path.resolve(out)) { console.error(`Refus : ${out} écrase l'entrée.`); process.exit(1); }
}
const dir = path.dirname(fileURLToPath(import.meta.url));
const GAMES = ['blindtest', 'bingo_classique', 'bingo_express', 'bingo_defi'];
const SIZES = { blindtest: 20, bingo_classique: 40, bingo_express: 25, bingo_defi: 40 };
const CATEGORIES = [
  { slug: 'musique-du-moment', name: 'Musique du moment', emoji: '🔥' },
  { slug: 'annees-60-70', name: 'Années 60-70', emoji: '🪩' },
  { slug: 'rap-rnb-francais', name: 'Rap et R&B français', emoji: '🎤' },
  { slug: 'disney-100', name: 'Disney 100 %', emoji: '🏰' },
  { slug: 'rock-legende', name: 'Rock de légende', emoji: '🎸' },
  { slug: 'generiques-tv', name: 'Génériques TV et dessins animés', emoji: '📺' },
  { slug: 'duos-celebres', name: 'Duos célèbres', emoji: '🎙️' },
];
const ANSWER_CAPS = { 'disney-100': 2, 'generiques-tv': 2 };
const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
function rng(seedText) {
  let h = 2166136261;
  for (const c of seedText) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => { h += 0x6D2B79F5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const shuffled = (arr, rand) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const fail = (m) => { console.error(`ÉCHEC (rien écrit) : ${m}`); process.exit(1); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const reservoir = {};
for (const part of ['a', 'b']) {
  try { Object.assign(reservoir, JSON.parse(fs.readFileSync(path.join(dir, `reservoirs-nouvelles-categories-${part}.json`), 'utf8'))); }
  catch (e) { fail(`réservoir ${part} illisible : ${e.message}`); }
}
for (const cat of CATEGORIES) {
  const pool = reservoir[cat.slug];
  if (!Array.isArray(pool) || pool.length < 60) fail(`réservoir ${cat.slug} : ${pool?.length ?? 0} titres, 60 minimum`);
  const ids = new Set();
  for (const t of pool) {
    if (!t.title || !t.artist || !t.answer || !t.deezerId) fail(`entrée incomplète ${cat.slug} : ${JSON.stringify(t)}`);
    if (t.url !== `https://www.deezer.com/track/${t.deezerId}`) fail(`url incohérente ${cat.slug} : ${t.title}`);
    if (ids.has(t.deezerId)) fail(`doublon deezerId ${cat.slug} : ${t.title}`);
    ids.add(t.deezerId);
    if (cat.slug === 'disney-100' && norm(t.answer) === norm(t.artist)) fail(`réponse œuvre = artiste ${cat.slug} : ${t.title}`);
    if (cat.slug === 'duos-celebres' && !/&| et | feat/i.test(t.answer)) fail(`réponse duo sans deux artistes : ${t.title} (${t.answer})`);
  }
  console.log(`Réservoir ${cat.name} : ${pool.length} titres uniques`);
}
const uniqueIds = [...new Set(CATEGORIES.flatMap((c) => reservoir[c.slug].map((t) => t.deezerId)))];

async function verifyDeezer() {
  if (offline) { console.log('⚠ --offline : vérification Deezer sautée (réservoirs vérifiés à leur création).'); return; }
  const problems = []; let done = 0; const queue = [...uniqueIds];
  async function worker() {
    while (queue.length) {
      const id = queue.shift(); let data = null; let lastErr = null;
      for (let attempt = 0; attempt < 15 && !data; attempt++) {
        try {
          const res = await fetch(`https://api.deezer.com/track/${id}`, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36', Accept: 'application/json', 'Accept-Language': 'fr-FR,fr;q=0.9', Referer: 'https://www.deezer.com/' } });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const json = await res.json(); if (json.error) throw new Error(JSON.stringify(json.error)); data = json;
        } catch (e) { lastErr = e; await sleep(2500 + Math.random() * 1500); }
      }
      if (!data) problems.push(`${id} : API injoignable (${lastErr?.message})`);
      else if (!data.preview) problems.push(`${id} ${data.title} : aucun extrait`);
      else if (data.explicit_lyrics) problems.push(`${id} ${data.title} : explicite`);
      if (++done % 100 === 0) console.log(`Deezer : ${done}/${uniqueIds.length}`);
      await sleep(250);
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  if (problems.length) fail(`vérification Deezer : ${problems.length} problème(s)\n  ${problems.slice(0, 20).join('\n  ')}`);
  console.log(`Deezer : ${uniqueIds.length} titres vérifiés, preview présent, aucun explicite.`);
}

function pickTracks(cat, gameType, mix, size, usedRecently) {
  const rand = rng(`nouvelles:${cat.slug}:${gameType}:${mix}:${refreshSlug === cat.slug ? Date.now() : 'v1'}`);
  const pool = shuffled(reservoir[cat.slug], rand).sort((a, b) => (usedRecently.has(a.deezerId) ? 1 : 0) - (usedRecently.has(b.deezerId) ? 1 : 0));
  const baseCap = ANSWER_CAPS[cat.slug] ?? 3;
  for (let cap = baseCap; cap <= 99; cap = cap >= 10 ? 100 : cap + 1) {
    const chosen = []; const seenIds = new Set(); const seenTitles = new Set(); const perAnswer = new Map();
    for (const t of pool) {
      if (chosen.length >= size) break;
      if (seenIds.has(t.deezerId) || seenTitles.has(norm(t.title))) continue;
      if ((perAnswer.get(norm(t.answer)) || 0) >= cap) continue;
      chosen.push(t); seenIds.add(t.deezerId); seenTitles.add(norm(t.title));
      perAnswer.set(norm(t.answer), (perAnswer.get(norm(t.answer)) || 0) + 1);
    }
    if (chosen.length === size) return shuffled(chosen, rand);
  }
  fail(`${cat.slug} : impossible de composer ${size} titres sans doublon`);
}
function makeQuestions(cat, gameType, mix, tracks) {
  const rand = rng(`nouvelles:choices:${cat.slug}:${gameType}:${mix}`);
  const answers = [...new Map(reservoir[cat.slug].map((t) => [norm(t.answer), t.answer])).values()];
  if (answers.length < 4) fail(`${cat.slug} : moins de 4 réponses distinctes`);
  return tracks.map((t, i) => {
    const wrong = shuffled(answers.filter((a) => norm(a) !== norm(t.answer)), rand).slice(0, 3);
    const choices = shuffled([t.answer, ...wrong], rand);
    return { id: `q-${cat.slug}-${t.deezerId}-${i}`, url: t.url, title: t.title, choices, answer: choices.indexOf(t.answer) };
  });
}

async function main() {
  await verifyDeezer();
  let saved; try { saved = JSON.parse(fs.readFileSync(savedPath, 'utf8')); } catch (e) { fail(`saved.json illisible : ${e.message}`); }
  const before = JSON.parse(JSON.stringify(saved));
  const now = Date.now();
  let added = 0; let already = 0; let refreshed = 0;
  for (const cat of CATEGORIES) {
    for (const gameType of GAMES) {
      const categoryId = `${gameType}:${cat.slug}`;
      const ownerUid = Object.values(saved).find((p) => p.gameType === gameType && p.ownerUid)?.ownerUid;
      const usedRecently = new Set();
      for (let mix = 1; mix <= 10; mix++) {
        const id = `cat-${gameType}-${cat.slug}-mix-${mix}`;
        if (saved[id] && refreshSlug !== cat.slug) {
          if (saved[id].gameType !== gameType || saved[id].categoryId !== categoryId) fail(`id ${id} pris par autre playlist`);
          already++; continue;
        }
        const tracks = pickTracks(cat, gameType, mix, SIZES[gameType], usedRecently);
        tracks.forEach((t) => usedRecently.add(t.deezerId));
        const questions = makeQuestions(cat, gameType, mix, tracks);
        const old = saved[id];
        saved[id] = {
          id, ...(ownerUid ? { ownerUid } : {}),
          title: `${cat.name} — Mix ${mix}`, gameType, categoryId,
          count: questions.length, savedAt: old?.savedAt ?? now + added, questions,
          theme: cat.name, difficulty: gameType === 'bingo_defi' ? 'moyen' : 'facile',
          source: 'generated', verified: questions.length,
          plays: old?.plays ?? 0, bestScore: old?.bestScore ?? 0, bestPlayer: old?.bestPlayer ?? '', updatedAt: now,
        };
        if (old) refreshed++; else added++;
      }
    }
  }
  let catsState = null;
  if (catsPath) {
    try { catsState = JSON.parse(fs.readFileSync(catsPath, 'utf8')); } catch (e) { fail(`cats illisible : ${e.message}`); }
    if (!Array.isArray(catsState.categories)) fail('cats : champ categories attendu');
    for (const cat of CATEGORIES) for (const gameType of GAMES) {
      const id = `${gameType}:${cat.slug}`;
      if (catsState.categories.some((c) => c.id === id)) continue;
      const sortOrder = Math.max(-1, ...catsState.categories.filter((c) => c.gameType === gameType).map((c) => c.sortOrder ?? -1)) + 1;
      catsState.categories.push({ id, gameType, name: cat.name, emoji: cat.emoji, visible: true, sortOrder, createdAt: now, updatedAt: now });
    }
    // Ordre canonique : historiques, nouvelles, puis saisonnières.
    const ORDER = ['tubes-ultra-connus','annees-80','annees-90','annees-2000','chanson-francaise','films-disney-generiques','musique-du-moment','annees-60-70','rap-rnb-francais','disney-100','rock-legende','generiques-tv','duos-celebres','noel','saint-valentin','paques','halloween','ete','anniversaire'];
    for (const c of catsState.categories) {
      const slug = c.id.split(':').pop();
      const idx = ORDER.indexOf(slug);
      if (idx >= 0) c.sortOrder = idx;
    }
    // Marqueur de semis aligné pour que le serveur ne re-sème pas.
    if (Array.isArray(catsState.seededDefaults)) {
      for (const cat of CATEGORIES) if (!catsState.seededDefaults.includes(cat.slug)) catsState.seededDefaults.push(cat.slug);
    }
  }
  const errors = [];
  for (const [id, pack] of Object.entries(before)) {
    const isRefreshed = refreshSlug && id.includes(`-${refreshSlug}-mix-`);
    if (!isRefreshed && JSON.stringify(saved[id]) !== JSON.stringify(pack)) errors.push(`playlist existante modifiée : ${id}`);
  }
  let total = 0; let tracksTotal = 0;
  for (const cat of CATEGORIES) for (const gameType of GAMES) {
    const packs = Object.values(saved).filter((p) => p.gameType === gameType && p.categoryId === `${gameType}:${cat.slug}`);
    if (packs.length !== 10) errors.push(`${gameType}/${cat.slug} : ${packs.length} playlists au lieu de 10`);
    for (const pack of packs) {
      total++; tracksTotal += pack.questions.length;
      if (pack.questions.length !== SIZES[gameType]) errors.push(`${pack.id} : taille ${pack.questions.length}`);
      if (pack.title !== `${cat.name} — Mix ${pack.id.split('-mix-')[1]}`) errors.push(`${pack.id} : nom ${pack.title}`);
      const ids = pack.questions.map((q) => String(q.url).match(/track\/(\d+)/)?.[1]);
      if (new Set(ids).size !== ids.length) errors.push(`${pack.id} : doublon deezerId`);
      if (new Set(pack.questions.map((q) => norm(q.title))).size !== ids.length) errors.push(`${pack.id} : doublon titre`);
      for (const q of pack.questions) {
        if (q.choices.length !== 4 || new Set(q.choices.map(norm)).size !== 4 || !(q.answer >= 0 && q.answer < 4)) errors.push(`${pack.id} : choix invalides ${q.title}`);
      }
    }
  }
  if (total !== 280) errors.push(`total ${total} playlists au lieu de 280`);
  if (tracksTotal !== 8750) errors.push(`total ${tracksTotal} titres au lieu de 8750`);
  if (errors.length) fail(`validation finale :\n  ${errors.slice(0, 20).join('\n  ')}`);
  const writeAtomic = (file, data) => {
    if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.bak-${now}`);
    const tmp = `${file}.${now}.tmp`; fs.writeFileSync(tmp, JSON.stringify(data, null, 2)); fs.renameSync(tmp, file);
  };
  writeAtomic(outSaved, saved);
  if (catsState) writeAtomic(outCats, catsState);
  console.log(JSON.stringify({ playlistsAvant: Object.keys(before).length, playlistsApres: Object.keys(saved).length, ajoutees: added, dejaPresentes: already, rafraichies: refreshed, totalNouvelles: total, titres: tracksTotal, categories: catsState?.categories.length ?? null, verificationDeezer: offline ? 'sautée (--offline)' : 'ok' }, null, 2));
}
main().catch((e) => fail(e.stack || e.message));
