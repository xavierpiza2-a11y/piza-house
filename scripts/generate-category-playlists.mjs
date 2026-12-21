// Remplit chaque catégorie de chaque jeu musical jusqu'à 10 playlists.
// Usage: node scripts/generate-category-playlists.mjs <saved.json> <reservoirs-dir> <out-saved.json> <out-categories.json>
// Réservoirs: reservoirs-*.json {slug:[{title,artist,answer,url,deezerId,year}]}
// Idempotent par catégorie: ne génère que le nombre manquant dans la cible,
// donc réutilisable en production sans dépasser 10 ni écraser l'existant.
import fs from 'fs';
import path from 'path';

const [savedPath, reservoirDir, outSaved, outCats] = process.argv.slice(2);
if (!savedPath || !reservoirDir || !outSaved || !outCats) { console.error('args manquants'); process.exit(1); }

const GAMES = ['blindtest', 'bingo_classique', 'bingo_express', 'bingo_defi'];
const SIZES = { blindtest: 20, bingo_classique: 40, bingo_express: 25, bingo_defi: 40 };
const CATS = [
  ['tubes-ultra-connus', 'Tubes ultra connus', '🔥'],
  ['annees-80', 'Années 80', '🪩'],
  ['annees-90', 'Années 90', '📼'],
  ['annees-2000', "Années 2000 à aujourd'hui", '📱'],
  ['chanson-francaise', 'Chanson française', '🇫🇷'],
  ['films-disney-generiques', 'Films, Disney et génériques', '🎬'],
];
const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function slugFor(pack) {
  const text = norm(`${pack.title} ${pack.theme || ''}`);
  if (/disney|generique|film|dessins animes/.test(text)) return 'films-disney-generiques';
  if (/annees 80|80s/.test(text)) return 'annees-80';
  if (/annees 90|90s/.test(text)) return 'annees-90';
  if (/annees 2000|annees 2010|pop 2020|2020|2010/.test(text)) return 'annees-2000';
  if (/chanson francaise|variete francaise|rap et r&b francais|france contre/.test(text)) return 'chanson-francaise';
  if (/tubes ultra connus/.test(text)) return 'tubes-ultra-connus';
  // Aucune catégorie par défaut : à classer à la main, jamais Tubes.
  return null;
}
// RNG déterministe (mulberry32) par graine texte
function rng(seedText) {
  let h = 2166136261;
  for (const c of seedText) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => { h += 0x6D2B79F5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function shuffled(arr, rand) { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const trackKey = (q) => {
  const m = String(q.url || '').match(/track\/(\d+)/);
  return m ? `dz:${m[1]}` : norm(`${q.title}|${q.choices?.[q.answer] || q.answerText || ''}`);
};
function defiScore(q) {
  const title = q.title || ''; const answer = q.choices ? q.choices[q.answer] : q.answerText;
  let score = 0;
  if (/&|feat\.?|avec|duet/i.test(answer || '')) score += 3;
  if (/\d/.test(title)) score += 3;
  if (title.trim().split(/\s+/).length === 1) score += 2;
  if (/love|amour/i.test(title)) score += 2;
  if (title.trim().split(/\s+/).length >= 4) score += 1;
  return score;
}

const saved = JSON.parse(fs.readFileSync(savedPath, 'utf8'));
const packs = Object.values(saved);
const now = Date.now();
const categories = GAMES.flatMap((gameType) => [
  ...CATS.map(([slug, name, emoji], i) => ({
    id: `${gameType}:${slug}`, gameType, name, emoji, visible: true, sortOrder: i, createdAt: now, updatedAt: now,
  })),
  // Noël fait partie des 28 catégories : ne jamais l'écraser en régénérant.
  { id: `${gameType}:noel`, gameType, name: 'Noël', emoji: '🎄', visible: true, sortOrder: CATS.length, createdAt: now, updatedAt: now },
]);

// Réservoirs par catégorie: fichiers vérifiés + questions existantes rangées
const pools = Object.fromEntries(CATS.map(([slug]) => [slug, new Map()]));
for (const file of fs.readdirSync(reservoirDir).filter((f) => f.startsWith('reservoirs-') && f.endsWith('.json'))) {
  const data = JSON.parse(fs.readFileSync(path.join(reservoirDir, file), 'utf8'));
  for (const [slug, tracks] of Object.entries(data)) {
    if (!pools[slug]) continue;
    for (const t of tracks) {
      const q = { title: t.title, url: t.url, answerText: t.answer || t.artist };
      if (q.title && q.url && q.answerText) pools[slug].set(trackKey(q), q);
    }
  }
}
for (const pack of packs) {
  if (!GAMES.includes(pack.gameType)) continue;
  const slug = pack.categoryId?.split(':')[1] || slugFor(pack);
  if (!pools[slug]) continue; // Noël ou à classer : hors réservoirs
  for (const q of pack.questions || []) {
    const item = { title: q.title, url: q.url, answerText: q.choices?.[q.answer] };
    if (item.title && item.url && item.answerText && !pools[slug].has(trackKey(item))) pools[slug].set(trackKey(item), item);
  }
}
for (const [slug, pool] of Object.entries(pools)) console.log(`réservoir ${slug}: ${pool.size} titres uniques`);
const minPool = Math.min(...Object.values(pools).map((p) => p.size));
if (minPool < 45) { console.error(`Réservoir trop petit (${minPool}) pour des playlists de 40 variées`); process.exit(1); }

function makeQuestions(slug, gameType, size, rand, excludeKeys = new Set()) {
  let pool = [...pools[slug].values()].filter((q) => !excludeKeys.has(trackKey(q)));
  if (gameType === 'bingo_defi') {
    // Favoriser les catégories Défi vérifiables sans exclure le reste
    const scored = shuffled(pool, rand).sort((a, b) => defiScore(b) - defiScore(a));
    const head = scored.slice(0, Math.ceil(size * 0.7));
    const tail = shuffled(scored.slice(Math.ceil(size * 0.7)), rand);
    pool = shuffled([...head, ...tail.slice(0, Math.max(0, size - head.length))], rand);
  } else {
    pool = shuffled(pool, rand);
  }
  const chosen = pool.slice(0, size);
  if (chosen.length < size) throw new Error(`Pool ${slug} insuffisant: ${chosen.length}/${size}`);
  const answers = [...new Map([...pools[slug].values()].map((q) => [norm(q.answerText), q.answerText])).values()];
  return chosen.map((q, i) => {
    const wrong = shuffled(answers.filter((a) => norm(a) !== norm(q.answerText)), rand).slice(0, 3);
    const choices = shuffled([q.answerText, ...wrong], rand);
    return { id: `q-${slug}-${trackKey(q).replace(/[^a-z0-9]/gi, '')}-${i}`, url: q.url, title: q.title, choices, answer: choices.indexOf(q.answerText) };
  });
}

// Migration + normalisation Blind Test à 20 manches (questions d'origine conservées en tête)
for (const pack of packs) {
  if (!GAMES.includes(pack.gameType)) continue;
  if (pack.categoryId?.endsWith(':noel')) continue; // Noël inchangé
  const existingSlug = pack.categoryId?.split(':')[1];
  const slug = CATS.some(([catSlug]) => catSlug === existingSlug) ? existingSlug : slugFor(pack);
  if (!slug) {
    // À classer : on ne devine pas Tubes, on signale et on laisse tel quel.
    console.log(`À CLASSER (inchangée) : ${pack.gameType} « ${pack.title} »`);
    delete pack.categoryId;
    continue;
  }
  pack.categoryId = `${pack.gameType}:${slug}`;
  if (pack.gameType === 'blindtest' && (pack.questions?.length || 0) < SIZES.blindtest) {
    const existing = pack.questions || [];
    const extra = makeQuestions(slug, 'blindtest', SIZES.blindtest - existing.length, rng(`pad:${pack.id}`), new Set(existing.map(trackKey)));
    pack.questions = [...existing, ...extra];
    pack.count = pack.questions.length;
    pack.verified = pack.questions.length;
    pack.updatedAt = now;
  }
}

// Remplissage jusqu'à 10 par catégorie et par jeu
let generated = 0;
for (const gameType of GAMES) {
  for (const [slug, name] of CATS) {
    const categoryId = `${gameType}:${slug}`;
    const existing = packs.filter((p) => p.gameType === gameType && p.categoryId === categoryId);
    const signatures = new Set(existing.map((p) => (p.questions || []).map(trackKey).sort().join(',')));
    let n = existing.length;
    let attempt = 0;
    while (n < 10) {
      attempt++;
      const rand = rng(`${gameType}:${slug}:mix:${n + 1}:${attempt}`);
      const questions = makeQuestions(slug, gameType, SIZES[gameType], rand);
      const signature = questions.map(trackKey).sort().join(',');
      if (signatures.has(signature)) continue;
      signatures.add(signature);
      n++;
      const id = `cat-${gameType}-${slug}-${n}`;
      if (saved[id]) { continue; }
      const pack = {
        id, ownerUid: existing[0]?.ownerUid, title: `${name} — Mix ${n}`, gameType, categoryId,
        count: questions.length, savedAt: now + generated, questions,
        theme: name, difficulty: 'facile', source: 'generated', verified: questions.length,
        plays: 0, bestScore: 0, bestPlayer: '', updatedAt: now,
      };
      saved[id] = pack;
      packs.push(pack);
      generated++;
    }
    console.log(`${gameType} / ${name}: ${packs.filter((p) => p.gameType === gameType && p.categoryId === categoryId).length} playlists`);
  }
}
console.log(`total playlists: ${Object.keys(saved).length}, générées: ${generated}`);
fs.writeFileSync(outSaved, JSON.stringify(saved, null, 2));
fs.writeFileSync(outCats, JSON.stringify({ categories, lastDrawn: {}, seededDefaults: [...CATS.map(([slug]) => slug), 'noel'] }, null, 2));
