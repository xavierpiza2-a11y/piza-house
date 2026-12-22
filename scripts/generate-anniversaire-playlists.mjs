// Ajoute la catégorie d'événement « Anniversaire » (🎂) aux 4 jeux
// musicaux de Piza-House : 10 playlists par jeu (2 par sous-thème),
// tailles 20/40/25/40, soit +40 playlists / 1 250 titres.
//
// Sous-thèmes (2 playlists chacun, réservoir de 58 titres uniques
// par sous-thème, 290 au total, aucun doublon entre sous-thèmes)
// et règles de contenu :
//   Tubes fête français : tubes de fête francophones, chantés
//     en français (créole pour le zouk),
//     (Les Lacs du Connemara, Alexandrie Alexandra, Alors on
//     danse, La fête...), réponse = artiste.
//   Tubes internationaux soirée : tubes internationaux de
//     soirée (Dancing Queen, Y.M.C.A., Birthday, 22...),
//     réponse = artiste.
//   Chansons anniversaire famille : chansons d'anniversaire et
//     classiques familiaux à chanter ensemble (Joyeux
//     anniversaire, Happy Birthday, Il venait d'avoir 18 ans,
//     Les copains d'abord...), réponse = artiste.
//   Disney films fête : chansons festives de Disney/Pixar
//     (Un joyeux non-anniversaire, La fête des fous, C'est la
//     fête, Prince Ali...), réponse = titre du film en
//     français, jamais l'artiste. Versions françaises des
//     bandes originales quand elles existent sur Deezer ; à
//     défaut, bande originale du film (Lilo et Stitch, Cars,
//     Soul, Zootopie...), jamais une reprise générique bas de
//     gamme.
//   Années naissance musique : tubes de décennies variées, des
//     années 1960 aux années 2020, pour deviner l'année de
//     naissance en musique, réponse = artiste.
// Aucun titre explicite, aucun live/karaoké/remix douteux ni
// version générique bas de gamme dans le réservoir quand
// l'original existe (vérifié à sa création, revérifié ci-dessous
// pour l'explicite et l'extrait preview). Familial. Certains
// titres existent déjà dans d'autres catégories d'événement
// (Été, Pâques, Halloween...) : les catégories d'événement ne
// sont pas ouvertes en même temps, comme pour les kits
// précédents.
// Comme Noël, Saint-Valentin, Pâques, Halloween et Été, les
// playlists portent le sous-thème préfixé :
// « Anniversaire — <sous-thème> <1|2> », thème
// « Anniversaire — <sous-thème> ». L'id encode aussi le
// sous-thème (cat-<jeu>-anniversaire-<sous-thème>-<1|2>).
// Les catégories créées restent visible: true : c'est le moteur
// d'événement serveur qui ferme Anniversaire hors dates ou
// interrupteur éteint ; visible: false la masquerait aussi
// pendant l'événement.
//
// Les playlists existantes ne sont jamais modifiées. Idempotent :
// relancer le script sur un saved.json déjà pourvu ne rajoute rien.
//
// Usage :
//   node scripts/generate-anniversaire-playlists.mjs <saved.json> \
//        <out-saved.json> [playlist-categories.json <out-categories.json>] \
//        [--offline] [--reservoir scripts/reservoirs-anniversaire.json]
//   node scripts/generate-anniversaire-playlists.mjs \
//        --data-dir <dossier-données> --out-dir <dossier-sortie> \
//        [--offline] [--reservoir <path>]
//   (avec --data-dir, saved.json et playlist-categories.json sont
//   lus dans le dossier de données ; --out-dir, distinct, reçoit
//   les fichiers du même nom. Deux chemins positionnels de sortie
//   peuvent remplacer --out-dir.)
//
// - <out-saved.json> est obligatoire et doit différer de l'entrée : le
//   fichier d'origine n'est jamais écrasé. Si la sortie existe déjà, une
//   copie <sortie>.bak-<horodatage> est conservée avant remplacement.
// - Fournir aussi playlist-categories.json est fortement recommandé :
//   sans la catégorie « Anniversaire » dans ce fichier, le serveur
//   reclasserait ces playlists dans une catégorie par défaut au
//   démarrage (migratePackCategories).
// - Par défaut chaque titre du réservoir est revérifié via l'API
//   publique Deezer (extrait preview présent, non explicite), avec une
//   concurrence faible (4) et des retries espacés en cas de 403/429
//   (le WAF Deezer bloque par intermittence). --offline saute ce
//   contrôle réseau (réservoir vérifié à sa création) et le signale.
//   ANNIVERSAIRE_DEEZER_API_BASE permet de pointer une autre base
//   API (tests).
// - Toute validation échouée (comptes, tailles, doublons, previews,
//   explicite) fait échouer le script SANS rien écrire.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const args = process.argv.slice(2);
const offline = args.includes('--offline');
let reservoirPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'reservoirs-anniversaire.json');
let dataDir = null; let outDir = null;
const positional = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--offline') continue;
  if (args[i] === '--reservoir') { reservoirPath = args[++i]; continue; }
  if (args[i] === '--data-dir') { dataDir = args[++i]; continue; }
  if (args[i] === '--out-dir') { outDir = args[++i]; continue; }
  positional.push(args[i]);
}
let savedPath; let outSaved; let catsPath; let outCats;
if (dataDir) {
  // Entrées lues dans le dossier de données ; sorties soit dans
  // --out-dir (mêmes noms de fichiers), soit les 2 positionnels.
  savedPath = path.join(dataDir, 'saved.json');
  catsPath = path.join(dataDir, 'playlist-categories.json');
  if (outDir && positional.length === 0) {
    outSaved = path.join(outDir, 'saved.json');
    outCats = path.join(outDir, 'playlist-categories.json');
  } else if (!outDir && positional.length === 2) {
    [outSaved, outCats] = positional;
  }
} else if (!outDir && (positional.length === 2 || positional.length === 4)) {
  [savedPath, outSaved, catsPath, outCats] = positional;
}
if (!savedPath || !outSaved || (catsPath && !outCats)) {
  console.error('Usage: node scripts/generate-anniversaire-playlists.mjs <saved.json> <out-saved.json> [playlist-categories.json <out-categories.json>] [--offline] [--reservoir <path>]');
  console.error('   ou: node scripts/generate-anniversaire-playlists.mjs --data-dir <dossier-données> (--out-dir <dossier-sortie> | <out-saved.json> <out-categories.json>) [--offline] [--reservoir <path>]');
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
const CATEGORY = { slug: 'anniversaire', name: 'Anniversaire', emoji: '🎂' };
const THEMES = [
  ['tubes-fete-francais', 'Tubes fête français'],
  ['tubes-internationaux-soiree', 'Tubes internationaux soirée'],
  ['chansons-anniversaire-famille', 'Chansons anniversaire famille'],
  ['disney-films-fete', 'Disney films fête'],
  ['annees-naissance-musique', 'Années naissance musique'],
];
const ANSWER_CAPS = { 'disney-films-fete': 2 }; // max même film par playlist (défaut 3)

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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── Réservoir : validation structurelle ─────────────────────────────────────
let reservoir;
try { reservoir = JSON.parse(fs.readFileSync(reservoirPath, 'utf8')); }
catch (e) { fail(`réservoir illisible ${reservoirPath} : ${e.message}`); }
for (const [slug] of THEMES) {
  const pool = reservoir[slug];
  if (!Array.isArray(pool) || !pool.length) fail(`sous-thème absent ou vide dans le réservoir : ${slug}`);
  const ids = new Set(); const titles = new Set();
  for (const t of pool) {
    if (!t.title || !t.artist || !t.answer || !t.deezerId) fail(`entrée incomplète (${slug}) : ${JSON.stringify(t)}`);
    if (t.url !== `https://www.deezer.com/track/${t.deezerId}`) fail(`url incohérente (${slug}) : ${t.title}`);
    if (ids.has(t.deezerId)) fail(`doublon deezerId ${t.deezerId} dans ${slug}`);
    ids.add(t.deezerId); titles.add(norm(t.title));
    if (slug === 'disney-films-fete' && norm(t.answer) === norm(t.artist)) {
      fail(`réponse film = artiste (${slug}) : ${t.title} (${t.answer})`);
    }
  }
  if (titles.size < 50) fail(`sous-thème ${slug} : ${titles.size} titres distincts, 50 minimum pour les playlists de 40 sans doublon de titre`);
}
const uniqueIds = [...new Set(THEMES.flatMap(([slug]) => reservoir[slug].map((t) => t.deezerId)))];
if (uniqueIds.length !== THEMES.reduce((n, [slug]) => n + reservoir[slug].length, 0)) {
  fail('doublon deezerId entre sous-thèmes dans le réservoir');
}
console.log(`Réservoir : ${THEMES.map(([s, n]) => `${n} ${reservoir[s].length}`).join(', ')} ; ${uniqueIds.length} titres uniques`);

// ── Vérification Deezer (preview + non explicite) ───────────────────────────
async function verifyDeezer() {
  if (offline) {
    console.log('⚠ --offline : vérification Deezer sautée (réservoir vérifié à sa création, à revérifier en ligne avant mise en production).');
    return;
  }
  const base = (process.env.ANNIVERSAIRE_DEEZER_API_BASE || 'https://api.deezer.com').replace(/\/$/, '');
  const problems = [];
  let done = 0;
  const queue = [...uniqueIds];
  async function worker() {
    while (queue.length) {
      const id = queue.shift();
      let data = null; let lastErr = null;
      for (let attempt = 0; attempt < 15 && !data; attempt++) {
        try {
          const res = await fetch(`${base}/track/${id}`, {
            signal: AbortSignal.timeout(15000),
            headers: {
              'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
              'Accept': 'application/json',
              'Accept-Language': 'fr-FR,fr;q=0.9',
              'Referer': 'https://www.deezer.com/',
            },
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const json = await res.json();
          if (json.error) throw new Error(JSON.stringify(json.error));
          data = json;
        } catch (e) {
          lastErr = e;
          // 403/429 intermittents du WAF Deezer : retry espacé.
          await sleep(2500 + Math.random() * 1500);
        }
      }
      if (!data) problems.push(`${id} : API injoignable (${lastErr?.message})`);
      else if (Number(data.id) !== Number(id)) problems.push(`${id} : id renvoyé différent (${data.id})`);
      else if (!data.preview) problems.push(`${id} ${data.title} : aucun extrait preview`);
      else if (data.explicit_lyrics) problems.push(`${id} ${data.title} : explicite`);
      if (++done % 50 === 0) console.log(`Deezer : ${done}/${uniqueIds.length}`);
      await sleep(250); // rythme doux
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  if (problems.length) fail(`vérification Deezer : ${problems.length} problème(s)\n  ${problems.slice(0, 20).join('\n  ')}`);
  console.log(`Deezer : ${uniqueIds.length} titres vérifiés, preview présent, aucun explicite.`);
}

// ── Génération des questions ────────────────────────────────────────────────
function pickTracks(slug, gameType, mix, size, avoidIds) {
  const rand = rng(`anniversaire:${gameType}:${slug}:${mix}`);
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
  fail(`sous-thème ${slug} : impossible de composer ${size} titres sans doublon`);
}

function makeQuestions(slug, gameType, mix, tracks) {
  const rand = rng(`anniversaire:choices:${gameType}:${slug}:${mix}`);
  const answers = [...new Map(reservoir[slug].map((t) => [norm(t.answer), t.answer])).values()];
  if (answers.length < 4) fail(`sous-thème ${slug} : moins de 4 réponses distinctes pour les choix`);
  return tracks.map((t, i) => {
    const wrong = shuffled(answers.filter((a) => norm(a) !== norm(t.answer)), rand).slice(0, 3);
    const choices = shuffled([t.answer, ...wrong], rand);
    return {
      id: `q-anniversaire-${slug}-${t.deezerId}-${i}`,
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
    for (const [slug] of THEMES) for (const mix of [1, 2]) expectedIds.add(`cat-${gameType}-anniversaire-${slug}-${mix}`);
  }
  for (const pack of Object.values(saved)) {
    if (pack.categoryId?.endsWith(`:${CATEGORY.slug}`) && !expectedIds.has(pack.id)) {
      fail(`playlist Anniversaire inattendue déjà présente (${pack.id}) : revue manuelle nécessaire, rien écrit`);
    }
  }

  let added = 0; let already = 0;
  for (const gameType of GAMES) {
    const categoryId = `${gameType}:${CATEGORY.slug}`;
    const ownerUid = Object.values(saved).find((p) => p.gameType === gameType && p.ownerUid)?.ownerUid;
    THEMES.forEach(([slug, themeName]) => {
      const mixes = [1, 2].map((mix) => ({ mix, id: `cat-${gameType}-anniversaire-${slug}-${mix}` }));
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
          title: `${CATEGORY.name} — ${themeName} ${mix}`,
          gameType, categoryId,
          count: questions.length, savedAt: now + added, questions,
          theme: `${CATEGORY.name} — ${themeName}`,
          difficulty: gameType === 'bingo_defi' ? 'moyen' : 'facile',
          source: 'generated', verified: questions.length,
          plays: 0, bestScore: 0, bestPlayer: '', updatedAt: now,
        };
        added++;
      }
    });
  }

  // Catégories (fichier séparé) : ajout idempotent par jeu,
  // visible: true (le moteur d'événement gère l'ouverture).
  let catsState = null;
  if (catsPath) {
    try { catsState = JSON.parse(fs.readFileSync(catsPath, 'utf8')); }
    catch (e) { fail(`playlist-categories.json illisible : ${e.message}`); }
    if (!Array.isArray(catsState.categories)) fail('playlist-categories.json : champ categories (tableau) attendu');
    for (const gameType of GAMES) {
      const id = `${gameType}:${CATEGORY.slug}`;
      if (catsState.categories.some((c) => c.id === id)) continue;
      const sortOrder = Math.max(-1, ...catsState.categories.filter((c) => c.gameType === gameType).map((c) => c.sortOrder ?? -1)) + 1;
      catsState.categories.push({ id, gameType, name: CATEGORY.name, emoji: CATEGORY.emoji, visible: true, sortOrder, createdAt: now, updatedAt: now });
    }
  } else {
    console.log('⚠ playlist-categories.json non fourni : penser à ajouter la catégorie « Anniversaire » (🎂) aux 4 jeux, sinon le serveur reclassera ces playlists au démarrage.');
  }

  // ── Validation finale, avant toute écriture ─────────────────────────────
  const errors = [];
  for (const [id, pack] of Object.entries(before)) {
    if (JSON.stringify(saved[id]) !== JSON.stringify(pack)) errors.push(`playlist existante modifiée : ${id}`);
  }
  let annivTotal = 0; let annivTracks = 0;
  for (const gameType of GAMES) {
    const packs = Object.values(saved).filter((p) => p.gameType === gameType && p.categoryId === `${gameType}:${CATEGORY.slug}`);
    if (packs.length !== 10) errors.push(`${gameType} : ${packs.length} playlists Anniversaire au lieu de 10`);
    for (const pack of packs) {
      annivTotal++; annivTracks += (pack.questions || []).length;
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
  if (annivTotal !== 40) errors.push(`total Anniversaire : ${annivTotal} playlists au lieu de 40`);
  if (annivTracks !== 1250) errors.push(`total Anniversaire : ${annivTracks} titres au lieu de 1250`);
  if (catsState) {
    for (const gameType of GAMES) {
      if (!catsState.categories.some((c) => c.id === `${gameType}:${CATEGORY.slug}` && c.gameType === gameType)) {
        errors.push(`catégorie Anniversaire absente pour ${gameType}`);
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
    anniversaireAjoutees: added, anniversaireDejaPresentes: already,
    anniversaireTotal: annivTotal, anniversaireTitres: annivTracks,
    parJeu: Object.fromEntries(GAMES.map((g) => [g, {
      playlists: Object.values(saved).filter((p) => p.gameType === g && p.categoryId === `${g}:${CATEGORY.slug}`).length,
      titresParPlaylist: SIZES[g],
    }])),
    categories: catsState ? catsState.categories.length : null,
    verificationDeezer: offline ? 'sautée (--offline)' : 'ok',
  }, null, 2));
}

main().catch((e) => fail(e.stack || e.message));
