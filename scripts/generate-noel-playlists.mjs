// Ajoute la catégorie saisonnière « Noël » aux 4 jeux musicaux de Piza-House.
// 10 playlists par jeu (2 par thème), tailles 20/40/25/40, soit +40 playlists.
// Les playlists existantes ne sont jamais modifiées. Idempotent : relancer le
// script sur un saved.json déjà pourvu ne rajoute rien.
//
// Usage :
//   node scripts/generate-noel-playlists.mjs <saved.json> <out-saved.json> \
//        [playlist-categories.json <out-categories.json>] [--offline] \
//        [--reservoir scripts/reservoirs-noel.json]
//
// - <out-saved.json> est obligatoire et doit différer de l'entrée : le fichier
//   d'origine n'est jamais écrasé. Si la sortie existe déjà, une copie
//   <sortie>.bak-<horodatage> est conservée avant remplacement.
// - Fournir aussi playlist-categories.json est fortement recommandé : sans la
//   catégorie « Noël » dans ce fichier, le serveur reclasserait les playlists
//   Noël dans une catégorie par défaut au démarrage (migratePackCategories).
// - Par défaut chaque titre du réservoir est revérifié via l'API publique
//   Deezer (extrait preview présent, non explicite). --offline saute ce
//   contrôle réseau (réservoir vérifié à sa création) et le signale.
//   NOEL_DEEZER_API_BASE permet de pointer une autre base API (tests).
// - Toute validation échouée (comptes, tailles, doublons, previews, explicite)
//   fait échouer le script SANS rien écrire.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const args = process.argv.slice(2);
const offline = args.includes('--offline');
let reservoirPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'reservoirs-noel.json');
const positional = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--offline') continue;
  if (args[i] === '--reservoir') { reservoirPath = args[++i]; continue; }
  positional.push(args[i]);
}
const [savedPath, outSaved, catsPath, outCats] = positional;
if (!savedPath || !outSaved || (catsPath && !outCats) || positional.length > 4) {
  console.error('Usage: node scripts/generate-noel-playlists.mjs <saved.json> <out-saved.json> [playlist-categories.json <out-categories.json>] [--offline] [--reservoir <path>]');
  process.exit(1);
}
for (const [inp, out] of [[savedPath, outSaved], [catsPath, outCats]]) {
  if (inp && path.resolve(inp) === path.resolve(out)) {
    console.error(`Refus : la sortie ${out} écrase l'entrée. Choisis un autre chemin de sortie.`);
    process.exit(1);
  }
}

const GAMES = ['blindtest', 'bingo_classique', 'bingo_express', 'bingo_defi'];
const SIZES = { blindtest: 20, bingo_classique: 40, bingo_express: 25, bingo_defi: 40 };
const CATEGORY = { slug: 'noel', name: 'Noël', emoji: '🎄' };
const THEMES = [
  ['classiques-francais', 'Classiques français'],
  ['tubes-internationaux', 'Tubes internationaux'],
  ['disney-films-noel', 'Disney et films de Noël'],
  ['annees-80-90', 'Noël années 80/90'],
  ['soiree-famille', 'Soirée famille'],
];
const ANSWER_CAPS = { 'disney-films-noel': 2 }; // max même film par playlist (défaut 3)

const norm = (s) => (s || '').toLowerCase().normalize('NFD')
  .replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
function rng(seedText) {
  let h = 2166136261;
  for (const c of seedText) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => {
    h += 0x6D2B79F5; let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffled(arr, rand) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const fail = (msg) => { console.error(`ÉCHEC (rien écrit) : ${msg}`); process.exit(1); };

// ── Réservoir : validation structurelle ─────────────────────────────────────
let reservoir;
try { reservoir = JSON.parse(fs.readFileSync(reservoirPath, 'utf8')); }
catch (e) { fail(`réservoir illisible ${reservoirPath} : ${e.message}`); }
for (const [slug] of THEMES) {
  const pool = reservoir[slug];
  if (!Array.isArray(pool) || !pool.length) fail(`thème absent ou vide dans le réservoir : ${slug}`);
  const ids = new Set(); const titles = new Set();
  for (const t of pool) {
    if (!t.title || !t.artist || !t.answer || !t.deezerId) fail(`entrée incomplète (${slug}) : ${JSON.stringify(t)}`);
    if (t.url !== `https://www.deezer.com/track/${t.deezerId}`) fail(`url incohérente (${slug}) : ${t.title}`);
    if (ids.has(t.deezerId)) fail(`doublon deezerId ${t.deezerId} dans ${slug}`);
    ids.add(t.deezerId); titles.add(norm(t.title));
    if (slug === 'annees-80-90' && !(t.year >= 1980 && t.year <= 1999)) {
      fail(`année hors 1980-1999 (${slug}) : ${t.title} (${t.year ?? 'absente'})`);
    }
  }
  if (titles.size < 40) fail(`thème ${slug} : ${titles.size} titres distincts, 40 minimum pour les playlists de 40 sans doublon de titre`);
}
const uniqueIds = [...new Set(THEMES.flatMap(([slug]) => reservoir[slug].map((t) => t.deezerId)))];
console.log(`Réservoir : ${THEMES.map(([s, n]) => `${n} ${reservoir[s].length}`).join(', ')} ; ${uniqueIds.length} titres uniques`);

// ── Vérification Deezer (preview + non explicite) ───────────────────────────
async function verifyDeezer() {
  if (offline) {
    console.log('⚠ --offline : vérification Deezer sautée (réservoir vérifié à sa création, à revérifier en ligne avant mise en production).');
    return;
  }
  const base = (process.env.NOEL_DEEZER_API_BASE || 'https://api.deezer.com').replace(/\/$/, '');
  const problems = [];
  let done = 0;
  const queue = [...uniqueIds];
  async function worker() {
    while (queue.length) {
      const id = queue.shift();
      let data = null; let lastErr = null;
      for (let attempt = 0; attempt < 6 && !data; attempt++) {
        try {
          const res = await fetch(`${base}/track/${id}`, { signal: AbortSignal.timeout(15000) });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const json = await res.json();
          if (json.error) throw new Error(JSON.stringify(json.error));
          data = json;
        } catch (e) {
          lastErr = e;
          await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
        }
      }
      if (!data) problems.push(`${id} : API injoignable (${lastErr?.message})`);
      else if (Number(data.id) !== Number(id)) problems.push(`${id} : id renvoyé différent (${data.id})`);
      else if (!data.preview) problems.push(`${id} ${data.title} : aucun extrait preview`);
      else if (data.explicit_lyrics) problems.push(`${id} ${data.title} : explicite`);
      if (++done % 50 === 0) console.log(`Deezer : ${done}/${uniqueIds.length}`);
    }
  }
  await Promise.all(Array.from({ length: 3 }, worker));
  if (problems.length) fail(`vérification Deezer : ${problems.length} problème(s)\n  ${problems.slice(0, 20).join('\n  ')}`);
  console.log(`Deezer : ${uniqueIds.length} titres vérifiés, preview présent, aucun explicite.`);
}

// ── Génération des questions ────────────────────────────────────────────────
function pickTracks(slug, gameType, mix, size, avoidIds) {
  const rand = rng(`noel:${gameType}:${slug}:${mix}`);
  const pool = shuffled(reservoir[slug], rand)
    .sort((a, b) => (avoidIds.has(a.deezerId) ? 1 : 0) - (avoidIds.has(b.deezerId) ? 1 : 0));
  const baseCap = ANSWER_CAPS[slug] ?? 3;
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
  fail(`thème ${slug} : impossible de composer ${size} titres sans doublon`);
}

function makeQuestions(slug, gameType, mix, tracks) {
  const rand = rng(`noel:choices:${gameType}:${slug}:${mix}`);
  const answers = [...new Map(reservoir[slug].map((t) => [norm(t.answer), t.answer])).values()];
  if (answers.length < 4) fail(`thème ${slug} : moins de 4 réponses distinctes pour les choix`);
  return tracks.map((t, i) => {
    const wrong = shuffled(answers.filter((a) => norm(a) !== norm(t.answer)), rand).slice(0, 3);
    const choices = shuffled([t.answer, ...wrong], rand);
    return {
      id: `q-noel-${slug}-${t.deezerId}-${i}`,
      url: t.url, title: t.title, choices, answer: choices.indexOf(t.answer),
    };
  });
}

// ── Application sur saved.json (+ catégories) ───────────────────────────────
async function main() {
  await verifyDeezer();

  let saved;
  try { saved = JSON.parse(fs.readFileSync(savedPath, 'utf8')); }
  catch (e) { fail(`saved.json illisible : ${e.message}`); }
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) fail('saved.json : objet attendu (id -> playlist)');
  const before = JSON.parse(JSON.stringify(saved));
  const now = Date.now();
  const expectedIds = new Set();
  for (const gameType of GAMES) {
    for (const [slug] of THEMES) for (const mix of [1, 2]) expectedIds.add(`cat-${gameType}-noel-${slug}-${mix}`);
  }
  for (const pack of Object.values(saved)) {
    if (pack.categoryId?.endsWith(`:${CATEGORY.slug}`) && !expectedIds.has(pack.id)) {
      fail(`playlist Noël inattendue déjà présente (${pack.id}) : revue manuelle nécessaire, rien écrit`);
    }
  }

  let added = 0; let already = 0;
  for (const gameType of GAMES) {
    const categoryId = `${gameType}:${CATEGORY.slug}`;
    const ownerUid = Object.values(saved).find((p) => p.gameType === gameType && p.ownerUid)?.ownerUid;
    for (const [slug, themeName] of THEMES) {
      const mixes = [1, 2].map((mix) => ({ mix, id: `cat-${gameType}-noel-${slug}-${mix}` }));
      // Le mix 2 évite les titres du mix 1 (existant ou généré) quand c'est possible.
      let mix1Ids = new Set();
      for (const { mix, id } of mixes) {
        if (saved[id]) {
          const pack = saved[id];
          if (pack.gameType !== gameType || pack.categoryId !== categoryId) {
            fail(`id ${id} déjà pris par une autre playlist (${pack.gameType}/${pack.categoryId})`);
          }
          already++;
          if (mix === 1) mix1Ids = new Set((pack.questions || []).map((q) => Number(String(q.url).match(/track\/(\d+)/)?.[1])));
          continue;
        }
        const tracks = pickTracks(slug, gameType, mix, SIZES[gameType], mix === 2 ? mix1Ids : new Set());
        if (mix === 1) mix1Ids = new Set(tracks.map((t) => t.deezerId));
        const questions = makeQuestions(slug, gameType, mix, tracks);
        saved[id] = {
          id, ...(ownerUid ? { ownerUid } : {}),
          title: `Noël — ${themeName} ${mix}`,
          gameType, categoryId,
          count: questions.length, savedAt: now + added, questions,
          theme: `Noël — ${themeName}`,
          difficulty: gameType === 'bingo_defi' ? 'moyen' : 'facile',
          source: 'generated', verified: questions.length,
          plays: 0, bestScore: 0, bestPlayer: '', updatedAt: now,
        };
        added++;
      }
    }
  }

  // Catégories (fichier séparé) : ajout idempotent par jeu.
  let catsState = null;
  if (catsPath) {
    try { catsState = JSON.parse(fs.readFileSync(catsPath, 'utf8')); }
    catch (e) { fail(`playlist-categories.json illisible : ${e.message}`); }
    if (!Array.isArray(catsState.categories)) fail('playlist-categories.json : champ categories (tableau) attendu');
    for (const gameType of GAMES) {
      const id = `${gameType}:${CATEGORY.slug}`;
      if (catsState.categories.some((c) => c.id === id)) continue;
      const sortOrder = Math.max(-1, ...catsState.categories.filter((c) => c.gameType === gameType).map((c) => c.sortOrder ?? -1)) + 1;
      catsState.categories.push({ id, gameType, name: CATEGORY.name, emoji: CATEGORY.emoji, sortOrder, createdAt: now, updatedAt: now });
    }
  } else {
    console.log('⚠ playlist-categories.json non fourni : penser à ajouter la catégorie « Noël » (🎄) aux 4 jeux, sinon le serveur reclassera ces playlists au démarrage.');
  }

  // ── Validation finale, avant toute écriture ─────────────────────────────
  const errors = [];
  for (const [id, pack] of Object.entries(before)) {
    if (JSON.stringify(saved[id]) !== JSON.stringify(pack)) errors.push(`playlist existante modifiée : ${id}`);
  }
  let noelTotal = 0;
  for (const gameType of GAMES) {
    const packs = Object.values(saved).filter((p) => p.gameType === gameType && p.categoryId === `${gameType}:${CATEGORY.slug}`);
    if (packs.length !== 10) errors.push(`${gameType} : ${packs.length} playlists Noël au lieu de 10`);
    for (const pack of packs) {
      noelTotal++;
      const qs = pack.questions || [];
      if (qs.length !== SIZES[gameType]) errors.push(`${pack.id} : ${qs.length} titres au lieu de ${SIZES[gameType]}`);
      if (pack.count !== qs.length) errors.push(`${pack.id} : count incohérent`);
      const ids = qs.map((q) => String(q.url).match(/track\/(\d+)/)?.[1]);
      if (new Set(ids).size !== ids.length) errors.push(`${pack.id} : doublon de titre (deezerId)`);
      if (new Set(qs.map((q) => norm(q.title))).size !== qs.length) errors.push(`${pack.id} : doublon de titre (nom)`);
      for (const q of qs) {
        if (!Array.isArray(q.choices) || q.choices.length !== 4) errors.push(`${pack.id} : choix != 4 (${q.title})`);
        else if (new Set(q.choices.map(norm)).size !== 4) errors.push(`${pack.id} : choix en double (${q.title})`);
        else if (!(q.answer >= 0 && q.answer < 4)) errors.push(`${pack.id} : index réponse invalide (${q.title})`);
      }
    }
  }
  if (catsState) {
    for (const gameType of GAMES) {
      if (!catsState.categories.some((c) => c.id === `${gameType}:${CATEGORY.slug}` && c.gameType === gameType)) {
        errors.push(`catégorie Noël absente pour ${gameType}`);
      }
    }
  }
  if (errors.length) fail(`validation finale :\n  ${errors.slice(0, 20).join('\n  ')}`);

  // ── Écriture atomique, avec sauvegarde de la sortie si elle existait ────
  const writeAtomic = (file, data) => {
    if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.bak-${now}`);
    const tmp = `${file}.${now}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, file);
  };
  writeAtomic(outSaved, saved);
  if (catsState) writeAtomic(outCats, catsState);

  console.log(JSON.stringify({
    playlistsAvant: Object.keys(before).length,
    playlistsApres: Object.keys(saved).length,
    noelAjoutees: added, noelDejaPresentes: already, noelTotal,
    parJeu: Object.fromEntries(GAMES.map((g) => [g, {
      playlists: Object.values(saved).filter((p) => p.gameType === g && p.categoryId === `${g}:${CATEGORY.slug}`).length,
      titresParPlaylist: SIZES[g],
    }])),
    categories: catsState ? catsState.categories.length : null,
    verificationDeezer: offline ? 'sautée (--offline)' : 'ok',
  }, null, 2));
}

main().catch((e) => fail(e.stack || e.message));
