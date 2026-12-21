// Migration playlists « Catégorie — Mix N » (21 décembre 2026, règle Xavier).
//
// Usage :
//   node scripts/migrate-playlists-mix-20261221.mjs \
//     <saved.json> <playlist-categories.json> <out-saved.json> <rapport.json> [--offline]
//
// Règle : hors Noël, noms « Catégorie — Mix N » sans suffixe de taille ni
// thème étranger ; 28 catégories, 10 playlists par catégorie et par jeu,
// tailles Blind 20 / Classique 40 / Express 25 / Défi 40 (280 / 8 750).
// Noël inchangé (sous-thèmes conservés tels quels).
//
// - Les 7 anciennes Blind Test « Tubes ultra connus » au thème étranger
//   (années 70/disco, duos, mix décennies/famille/soirée, rock, tubes de
//   l'été…) sont recréées proprement depuis le réservoir Tubes familiaux
//   déjà corrigé : les playlists Tubes conformes (bingos + Blind Mix),
//   extraits Deezer présents, aucun explicite, aucun doublon interne.
//   Identifiant, propriétaire et statistiques (plays, bestScore,
//   bestPlayer, lastPlayedAt, savedAt) sont conservés.
// - Les autres anciennes playlists hors Noël au contenu adapté à leur
//   catégorie (audit du 21/12 : décennies, chanson française chantée,
//   réponses films/Disney/génériques = titre de l'œuvre, bingos Tubes)
//   sont renommées au premier numéro Mix manquant, thème aligné sur la
//   catégorie, contenu et statistiques inchangés.
// - Idempotent : relancé sur une base déjà migrée, il ne recrée et ne
//   renomme rien. Toute anomalie de structure (compte, taille, doublon
//   interne, extrait absent, explicite) fait échouer SANS rien écrire.
// - Par défaut, chaque titre unique est revérifié via l'API Deezer
//   (preview + explicite), à rythme doux (4 requêtes à la fois).
//   --offline saute ce contrôle et le signale dans le rapport
//   (réservoir vérifié à sa création le 20/12/2026).
//   --deezer-cache <fichier> mémorise les titres vérifiés : en cas de
//   blocage Deezer (403/429), le script s'arrête sans rien écrire et
//   une relance ultérieure reprend depuis le cache au lieu de tout
//   redemander. Un titre invérifiable n'est jamais confondu avec un
//   titre sans extrait ou explicite.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const args = process.argv.slice(2);
const offline = args.includes('--offline');
let deezerCachePath = null;
const positional = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--offline') continue;
  if (args[i] === '--deezer-cache') { deezerCachePath = args[++i]; continue; }
  positional.push(args[i]);
}
const [savedPath, catsPath, outPath, reportPath] = positional;
if (!savedPath || !catsPath || !outPath || !reportPath) {
  console.error('Usage: node scripts/migrate-playlists-mix-20261221.mjs <saved.json> <playlist-categories.json> <out-saved.json> <rapport.json> [--offline]');
  process.exit(1);
}
for (const [inp, out] of [[savedPath, outPath], [savedPath, reportPath], [catsPath, outPath]]) {
  if (path.resolve(inp) === path.resolve(out)) {
    console.error(`Refus : la sortie ${out} écrase l'entrée ${inp}. Choisis un autre chemin.`);
    process.exit(1);
  }
}

const GAMES = ['blindtest', 'bingo_classique', 'bingo_express', 'bingo_defi'];
const SIZES = { blindtest: 20, bingo_classique: 40, bingo_express: 25, bingo_defi: 40 };
const PER_CATEGORY = 10;
const fail = (msg) => { console.error(`ÉCHEC (rien écrit) : ${msg}`); process.exit(1); };
const dzid = (q) => String(q?.url || '').match(/track\/(\d+)/)?.[1] || null;
const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const hash = (s) => {
  let h = 2166136261;
  for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
};
const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');

const saved = JSON.parse(fs.readFileSync(savedPath, 'utf8'));
const catState = JSON.parse(fs.readFileSync(catsPath, 'utf8'));
const categories = catState.categories || [];
const catById = new Map(categories.map((c) => [c.id, c]));
const packs = Object.values(saved);
const isNoel = (pack) => pack.categoryId?.endsWith(':noel');
const mixNumber = (title, categoryName) => {
  const prefix = `${categoryName} — Mix `;
  if (!String(title).startsWith(prefix)) return null;
  const rest = String(title).slice(prefix.length);
  return /^[1-9]\d*$/.test(rest) ? Number(rest) : null;
};

// ── Validation de structure avant toute modification ──
if (categories.length !== 28) fail(`${categories.length} catégories au lieu de 28.`);
for (const game of GAMES) {
  const gameCats = categories.filter((c) => c.gameType === game);
  if (gameCats.length !== 7) fail(`${game} : ${gameCats.length} catégories au lieu de 7.`);
}
const byCategory = new Map(categories.map((c) => [c.id, []]));
for (const pack of packs) {
  if (!GAMES.includes(pack.gameType)) fail(`Playlist hors jeux musicaux : ${pack.id} (${pack.gameType}).`);
  const category = catById.get(pack.categoryId);
  if (!category || category.gameType !== pack.gameType) {
    fail(`Playlist à classer ou catégorie invalide : ${pack.gameType} « ${pack.title} » (${pack.categoryId || 'sans catégorie'}). Classement manuel requis, aucun défaut Tubes.`);
  }
  if ((pack.questions?.length || 0) !== SIZES[pack.gameType]) {
    fail(`Taille non conforme : ${pack.gameType} « ${pack.title} » a ${pack.questions?.length || 0} titres, ${SIZES[pack.gameType]} attendus.`);
  }
  const seen = new Set();
  for (const q of pack.questions) {
    const id = dzid(q);
    if (!id) fail(`Lien Deezer invalide dans « ${pack.title} » : ${q.title}.`);
    if (seen.has(id)) fail(`Doublon interne dans « ${pack.title} » : titre Deezer ${id}.`);
    seen.add(id);
    if (!Array.isArray(q.choices) || q.choices.length !== 4 ||
        new Set(q.choices.map(norm)).size !== 4 || !q.choices[q.answer]) {
      fail(`Propositions invalides dans « ${pack.title} » : ${q.title}.`);
    }
  }
  byCategory.get(pack.categoryId).push(pack);
}
for (const [categoryId, list] of byCategory) {
  if (list.length !== PER_CATEGORY) {
    fail(`Catégorie ${categoryId} : ${list.length} playlists au lieu de ${PER_CATEGORY}. Migration refusée plutôt que suppression arbitraire.`);
  }
}
const noelBefore = sha256(JSON.stringify(
  packs.filter(isNoel).sort((a, b) => a.id.localeCompare(b.id))
));

// ── Réservoir Tubes familiaux propre (playlists Tubes déjà conformes) ──
const properTubes = packs.filter((pack) => {
  if (!pack.categoryId.endsWith(':tubes-ultra-connus')) return false;
  if (pack.gameType !== 'blindtest') return true; // bingos Tubes héritées propres
  return mixNumber(pack.title, catById.get(pack.categoryId).name) !== null;
});
const reservoir = new Map();
const reservoirUsage = new Map();
for (const pack of [...properTubes].sort((a, b) => a.title.localeCompare(b.title, 'fr'))) {
  for (const q of pack.questions) {
    const id = dzid(q);
    if (!reservoir.has(id)) {
      reservoir.set(id, { id, title: q.title, answer: q.choices[q.answer] });
      reservoirUsage.set(id, 0);
    }
    reservoirUsage.set(id, reservoirUsage.get(id) + 1);
  }
}
if (reservoir.size < SIZES.blindtest) fail(`Réservoir Tubes trop petit : ${reservoir.size} titres uniques.`);

// ── Vérification Deezer (preview + explicite) de tous les titres uniques ──
async function deezerMeta(id) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`https://api.deezer.com/track/${id}`, {
        signal: AbortSignal.timeout(10000),
      });
      if (res.status === 403 || res.status === 429) return { blocked: res.status };
      if (res.ok) {
        const data = await res.json();
        if (data && !data.error) return { data };
        return { data: null };
      }
    } catch { /* nouvel essai */ }
    await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
  }
  return { data: null };
}
const uniqueTrackIds = [...new Set(packs.flatMap((p) => p.questions.map(dzid)))];
const deezer = new Map();
let deezerFromCache = 0;
if (!offline) {
  if (deezerCachePath && fs.existsSync(deezerCachePath)) {
    const cache = JSON.parse(fs.readFileSync(deezerCachePath, 'utf8'));
    for (const [id, entry] of Object.entries(cache)) {
      if (uniqueTrackIds.includes(id)) { deezer.set(id, entry); deezerFromCache++; }
    }
    console.log(`Cache Deezer : ${deezerFromCache} titre(s) déjà vérifié(s).`);
  }
  const saveCache = () => {
    if (!deezerCachePath) return;
    const cache = {};
    for (const [id, d] of deezer) {
      if (d) cache[id] = {
        preview: d.preview || null,
        explicit_lyrics: !!d.explicit_lyrics,
        explicit_content_lyrics: d.explicit_content_lyrics || 0,
        title: d.title, checkedAt: d.checkedAt || new Date().toISOString(),
      };
    }
    fs.writeFileSync(deezerCachePath, JSON.stringify(cache, null, 2));
  };
  const todo = uniqueTrackIds.filter((id) => !deezer.has(id));
  let blockedStatus = null;
  for (let i = 0; i < todo.length && !blockedStatus; i += 4) {
    const batch = todo.slice(i, i + 4);
    const results = await Promise.all(batch.map(deezerMeta));
    results.forEach((result, j) => {
      if (result.blocked) blockedStatus = result.blocked;
      else deezer.set(batch[j], result.data);
    });
    if (i % 128 === 0) console.log(`Deezer ${Math.min(i + 4, todo.length)}/${todo.length} (cache : ${deezerFromCache})`);
    await new Promise((r) => setTimeout(r, 250));
  }
  saveCache();
  if (blockedStatus) {
    const remaining = uniqueTrackIds.filter((id) => !deezer.has(id));
    fail(
      `Deezer a bloqué les requêtes (HTTP ${blockedStatus}) : ${remaining.length} titre(s) invérifiable(s) ` +
      `pour le moment, ${deezer.size} vérifié(s)${deezerCachePath ? ` et mis en cache dans ${deezerCachePath}` : ''}. ` +
      'Ce n\'est pas une preuve d\'extrait absent ni d\'explicite : relancer plus tard' +
      (deezerCachePath ? ' avec le même --deezer-cache pour reprendre.' : ' avec --deezer-cache pour reprendre sans tout redemander.')
    );
  }
  const bad = uniqueTrackIds.filter((id) => {
    const d = deezer.get(id);
    return !d || !d.preview || d.explicit_lyrics || d.explicit_content_lyrics === 1;
  });
  if (bad.length) {
    const detail = bad.slice(0, 20).map((id) => {
      const d = deezer.get(id);
      const why = !d ? 'introuvable' : !d.preview ? 'sans extrait'
        : 'explicite';
      return `${id} (${why})`;
    }).join(', ');
    fail(`${bad.length} titre(s) sans extrait, explicite(s) ou introuvable(s) sur Deezer : ${detail}.`);
  }
}

// ── Renommages et recréations ──
const now = Date.now();
const report = {
  generatedAt: new Date(now).toISOString(),
  offline,
  deezerChecked: !offline,
  before: {
    categories: categories.length,
    playlists: packs.length,
    tracks: packs.reduce((sum, p) => sum + p.questions.length, 0),
    uniqueTracks: uniqueTrackIds.length,
  },
  reservoirTubes: { properPlaylists: properTubes.length, uniqueTracks: reservoir.size },
  recreated: [],
  renamed: [],
  unchangedNoelPlaylists: packs.filter(isNoel).length,
};
const answersPool = [...new Set([...reservoir.values()].map((t) => t.answer))];
const blindTubesSignatures = new Set(
  packs
    .filter((p) => p.gameType === 'blindtest' && p.categoryId.endsWith(':tubes-ultra-connus'))
    .map((p) => p.questions.map(dzid).sort().join(','))
);

function recreateBlindTubes(pack, newTitle, category) {
  const usage = new Map(reservoirUsage);
  for (const entry of report.recreated) {
    for (const id of entry.trackIds) usage.set(id, (usage.get(id) || 0) + 1);
  }
  const candidates = [...reservoir.values()].sort((a, b) =>
    (usage.get(a.id) - usage.get(b.id)) ||
    (hash(`${pack.id}:${newTitle}:${a.id}`) - hash(`${pack.id}:${newTitle}:${b.id}`))
  );
  let chosen = candidates.slice(0, SIZES.blindtest);
  let guard = 0;
  while (blindTubesSignatures.has(chosen.map((t) => t.id).sort().join(',')) && guard++ < 50) {
    // Signature déjà présente : décaler d'un cran dans les candidats.
    chosen = candidates.slice(guard, guard + SIZES.blindtest);
  }
  if (chosen.length !== SIZES.blindtest) fail(`Réservoir insuffisant pour recréer « ${newTitle} ».`);
  blindTubesSignatures.add(chosen.map((t) => t.id).sort().join(','));
  const questions = chosen.map((track, i) => {
    const wrong = answersPool
      .filter((a) => norm(a) !== norm(track.answer))
      .sort((a, b) => hash(`${pack.id}:${track.id}:${a}`) - hash(`${pack.id}:${track.id}:${b}`))
      .slice(0, 3);
    const choices = [...wrong];
    const answer = hash(`${pack.id}:${track.id}:pos`) % 4;
    choices.splice(answer, 0, track.answer);
    return {
      id: `q-tubes-${track.id}-${i}`,
      url: `https://www.deezer.com/track/${track.id}`,
      title: track.title,
      choices,
      answer,
    };
  });
  const old = {
    id: pack.id, title: pack.title, theme: pack.theme || '',
    plays: pack.plays || 0, bestScore: pack.bestScore || 0,
    bestPlayer: pack.bestPlayer || '', lastPlayedAt: pack.lastPlayedAt || null,
    savedAt: pack.savedAt,
  };
  pack.title = newTitle;
  pack.theme = category.name;
  pack.questions = questions;
  pack.count = questions.length;
  pack.verified = questions.length;
  pack.source = 'generated';
  pack.updatedAt = now;
  report.recreated.push({
    ...old, newTitle, categoryId: pack.categoryId,
    trackIds: chosen.map((t) => t.id),
    statsPreserved: true,
  });
}

for (const [categoryId, list] of byCategory) {
  const category = catById.get(categoryId);
  if (categoryId.endsWith(':noel')) continue; // Noël inchangé
  const conforming = [];
  const toFix = [];
  const seenNumbers = new Set();
  for (const pack of [...list].sort((a, b) =>
    (a.savedAt || 0) - (b.savedAt || 0) || a.title.localeCompare(b.title, 'fr') || a.id.localeCompare(b.id)
  )) {
    const n = mixNumber(pack.title, category.name);
    if (n !== null && n >= 1 && n <= PER_CATEGORY && !seenNumbers.has(n)) {
      seenNumbers.add(n);
      conforming.push(pack);
    } else {
      toFix.push(pack);
    }
  }
  const missing = [];
  for (let n = 1; n <= PER_CATEGORY; n++) if (!seenNumbers.has(n)) missing.push(n);
  if (missing.length !== toFix.length) {
    fail(`Catégorie ${categoryId} : ${toFix.length} playlist(s) à renommer pour ${missing.length} numéro(s) Mix libre(s).`);
  }
  toFix.forEach((pack, i) => {
    const newTitle = `${category.name} — Mix ${missing[i]}`;
    const isBlindTubes = pack.gameType === 'blindtest' &&
      categoryId.endsWith(':tubes-ultra-connus');
    if (isBlindTubes) {
      recreateBlindTubes(pack, newTitle, category);
    } else {
      report.renamed.push({
        id: pack.id, gameType: pack.gameType, categoryId,
        oldTitle: pack.title, oldTheme: pack.theme || '', newTitle,
        plays: pack.plays || 0, bestScore: pack.bestScore || 0,
        bestPlayer: pack.bestPlayer || '', statsPreserved: true,
        contentPreserved: true,
      });
      pack.title = newTitle;
      pack.theme = category.name;
      pack.updatedAt = now;
    }
  });
  // Thème aligné aussi sur les playlists déjà conformes au nom.
  for (const pack of conforming) {
    if (pack.theme !== category.name) {
      report.renamed.push({
        id: pack.id, gameType: pack.gameType, categoryId,
        oldTitle: pack.title, oldTheme: pack.theme || '', newTitle: pack.title,
        themeOnly: true, statsPreserved: true, contentPreserved: true,
      });
      pack.theme = category.name;
      pack.updatedAt = now;
    }
  }
}

// ── Audit final, avant écriture ──
const audit = {
  categories: categories.length,
  playlists: packs.length,
  tracks: packs.reduce((sum, p) => sum + p.questions.length, 0),
  perGameCategory: {},
  nameErrors: [],
  sizeErrors: [],
  internalDuplicates: 0,
  deezer: offline
    ? { checked: false }
    : {
        checked: true,
        uniqueTracks: uniqueTrackIds.length,
        fromCache: deezerFromCache,
        missingPreview: uniqueTrackIds.filter((id) => !deezer.get(id)?.preview).length,
        explicit: uniqueTrackIds.filter(
          (id) => deezer.get(id)?.explicit_lyrics || deezer.get(id)?.explicit_content_lyrics === 1
        ).length,
      },
  noelUnchanged: sha256(JSON.stringify(
    packs.filter(isNoel).sort((a, b) => a.id.localeCompare(b.id))
  )) === noelBefore,
};
for (const [categoryId, list] of byCategory) {
  const category = catById.get(categoryId);
  audit.perGameCategory[categoryId] = list.length;
  const numbers = list
    .map((p) => mixNumber(p.title, category.name))
    .filter((n) => n !== null)
    .sort((a, b) => a - b);
  if (!categoryId.endsWith(':noel') &&
      JSON.stringify(numbers) !== JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])) {
    audit.nameErrors.push(`${categoryId} : numéros Mix ${numbers.join(',')}`);
  }
  for (const pack of list) {
    if (pack.questions.length !== SIZES[pack.gameType]) {
      audit.sizeErrors.push(`${pack.gameType} « ${pack.title} » : ${pack.questions.length}`);
    }
    if (!categoryId.endsWith(':noel') && pack.theme !== category.name) {
      audit.nameErrors.push(`${pack.gameType} « ${pack.title} » : thème « ${pack.theme || ''} »`);
    }
    const seen = new Set();
    for (const q of pack.questions) {
      const id = dzid(q);
      if (seen.has(id)) audit.internalDuplicates++;
      seen.add(id);
    }
  }
}
report.after = audit;
if (audit.playlists !== 280 || audit.tracks !== 8750 || audit.categories !== 28 ||
    audit.nameErrors.length || audit.sizeErrors.length ||
    audit.internalDuplicates !== 0 || !audit.noelUnchanged ||
    (!offline && (audit.deezer.missingPreview !== 0 || audit.deezer.explicit !== 0))) {
  console.error(JSON.stringify(report, null, 2));
  fail('Audit final non conforme, rien écrit.');
}

if (fs.existsSync(outPath)) {
  const backup = `${outPath}.bak-${new Date(now).toISOString().replace(/[:.]/g, '-')}`;
  fs.copyFileSync(outPath, backup);
  console.log(`Sortie existante conservée : ${backup}`);
}
fs.writeFileSync(outPath, JSON.stringify(saved, null, 2));
fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
console.log(JSON.stringify({
  before: report.before,
  reservoirTubes: report.reservoirTubes,
  recreated: report.recreated.map((r) => `${r.title} -> ${r.newTitle} (${r.id})`),
  renamed: report.renamed.map((r) => `${r.oldTitle} -> ${r.newTitle} (${r.id})`),
  after: {
    categories: audit.categories, playlists: audit.playlists, tracks: audit.tracks,
    internalDuplicates: audit.internalDuplicates, deezer: audit.deezer,
    noelUnchanged: audit.noelUnchanged,
  },
}, null, 2));
