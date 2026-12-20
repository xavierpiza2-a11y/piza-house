// Remplace les musiques de dessins animés en version non française par des
// versions françaises (ou d'autres titres animés en français) vérifiées Deezer.
// Usage: node scripts/french-animated-replacements.mjs <saved.json> <out-saved.json> <reservoirs-fr-films.json> <out-reservoirs.json>
import fs from 'fs';

const [savedPath, outSaved, reservoirPath, outReservoir] = process.argv.slice(2);
if (!savedPath || !outSaved || !reservoirPath || !outReservoir) {
  console.error('args manquants');
  process.exit(1);
}

// id Deezer non français -> remplacement français du même dessin animé si possible.
const PREFERRED = new Map([
  ['105413962', { id: '3697445192', title: 'Tout le monde veut devenir un cat', artist: 'José Germain', answer: 'Les Aristochats' }],
  ['3099838', { id: '3123626', title: 'La mer', artist: 'Charles Trenet', answer: 'Le Monde de Nemo' }],
  ['3117869', { id: '709964522', title: "L'amour brille sous les étoiles", artist: 'Anne Sila', answer: 'Le Roi Lion' }],
  ['1550821742', { id: '1550795102', title: 'Sous les apparences', artist: 'Ana Ka', answer: 'Encanto' }],
  ['3504033041', { id: '84793863', title: 'Pokémon (Attrapez-les tous !)', artist: 'Le Club des Juniors', answer: 'Pokémon' }],
  ['971146872', { id: '2443769155', title: "Quoi d'neuf Scooby-Doo ?", artist: 'Romain Ughetto', answer: 'Scooby-Doo' }],
]);

// Dessins animés sans version française disponible sur Deezer : remplacement
// par un autre titre animé en français du réservoir ci-dessous.
const GENERIC_BAD = new Set([
  '132635814', // Les Trolls — Can't Stop The Feeling
  '1565010', // Shrek — All Star
  '1564993', // Shrek — I'm A Believer
  '128948754', // Cars — Life Is A Highway
  '701326562', // Moi, moche et méchant 2 — Happy
  '2817563352', // Arcane — Enemy
  '118993056', // Zootopie — Try Everything
  '3118718', // Mary Poppins — Supercalifragilisticexpialidocious
  '629335', // Space Jam — I Believe I Can Fly
  '1529125812', // Tarzan — You'll Be In My Heart
  '565993122', // Tarzan — Toujours dans mon cœur, extrait Deezer indisponible
]);
const BAD = new Set([...PREFERRED.keys(), ...GENERIC_BAD]);

const POOL = [
  ['3864260611', 'Vers le ciel', 'Maéva Méline', 'Rebelle'],
  ['430264262', "Ne m'oublie pas", 'Damien Ferrette', 'Coco'],
  ['709964412', "L'histoire de la vie", 'China Moses', 'Le Roi Lion'],
  ['668944902', "Nuits d'Arabie", 'Bernard Alane', 'Aladdin'],
  ['84363861', 'Les Poissons', 'Gérard Rinaldi', 'La Petite Sirène'],
  ['85268730', 'Honneur à tous', 'Marie-Thérèse Orain', 'Mulan'],
  ['595453762', 'Où est la vraie vie ?', 'Maéva Méline', 'Raiponce'],
  ['72427141', 'Le Renouveau', 'Emmylou Homs', 'La Reine des neiges'],
  ['75574195', 'Être un homme comme vous', 'Ben L\'Oncle Soul', 'Le Livre de la jungle'],
  ['578513112', 'Un sourire en chantant', 'Rachel Pignot', 'Blanche-Neige et les Sept Nains'],
  ['72427143', 'Libérée, Délivrée', 'Anaïs Delva', 'La Reine des neiges'],
  ['709964492', 'Hakuna Matata', 'Jamel Debbouze', 'Le Roi Lion'],
  ['668944982', 'Ce rêve bleu', 'Karine Costa', 'Aladdin'],
  ['84363855', "Sous l'océan", 'Henri Salvador', 'La Petite Sirène'],
  ['84363781', 'Histoire éternelle', 'Lucie Dolène', 'La Belle et la Bête'],
  ['85268734', 'Comme un homme', 'Patrick Fiori', 'Mulan'],
  ['578513222', 'Un jour, mon prince viendra', 'Rachel Pignot', 'Blanche-Neige et les Sept Nains'],
  ['95732224', 'Les Chevaliers du Zodiaque', 'Bernard Minet', 'Les Chevaliers du Zodiaque'],
  ['709964442', 'Je voudrais déjà être roi', 'Ismaël El Marjou', 'Le Roi Lion'],
  ['668944972', 'Prince Ali', 'Richard Darbois', 'Aladdin'],
  ['84363773', "C'est la fête", 'Daniel Beretta', 'La Belle et la Bête'],
  ['85268732', 'Réflexion', 'Marie Galey', 'Mulan'],
  ['1550795112', 'Ne parlons pas de Bruno', 'Sharon Laloum', 'Encanto'],
  ['136864432', 'Le bleu lumière', 'Cerise Calixte', 'Vaiana'],
  ['595453812', 'Je veux y croire', 'Maéva Méline', 'Raiponce'],
  ['714372202', "L'air du vent", 'Laura Mayne', 'Pocahontas'],
  ['714369262', 'Quand on prie la bonne étoile', 'Christiane Legrand', 'Pinocchio'],
  ['804009232', 'Dans un autre monde', 'Charlotte Hervieux', 'La Reine des neiges 2'],
  ['682627302', 'Je suis ton meilleur ami', 'Anthony Kavanagh', 'Aladdin'],
  ['84363863', 'Embrasse-la', 'Henri Salvador', 'La Petite Sirène'],
  ['578513132', 'Sifflez en travaillant', 'Rachel Pignot', 'Blanche-Neige et les Sept Nains'],
  ['136864438', 'Pour les hommes', 'Anthony Kavanagh', 'Vaiana'],
  ['3697445112', 'Je suis ton ami', 'CharlElie Couture', 'Toy Story'],
  ['903759892', 'Bella Notte', 'Bernard Alane', 'La Belle et le Clochard'],
  ['77387395', 'Goldorak', 'Noam', 'Goldorak'],
  ['38892081', "Albator, le corsaire de l'espace", 'Éric Charden', "Albator, le corsaire de l'espace"],
  ['426623672', 'Ulysse 31', 'Lionel Leroy', 'Ulysse 31'],
  ['81670594', "Les Mystérieuses Cités d'or", 'Jacques Cardona', "Les Mystérieuses Cités d'or"],
  ['418649372', 'Inspecteur Gadget', 'Jacques Cardona', 'Inspecteur Gadget'],
  ['3744570', 'Au pays de Candy', 'Dominique Poulain', 'Candy'],
  ['97891482', "La chanson d'Heidi", 'Alexandra', 'Heidi'],
  ['1181039152', 'Hymne à la vie', 'Michel Legrand', 'Il était une fois... la Vie'],
  ['97642096', 'Dragon Ball Z', 'Ariane', 'Dragon Ball Z'],
  ['931362352', 'Miraculous', 'Lou', 'Miraculous, les aventures de Ladybug et Chat Noir'],
  ['38892121', 'Cobra', 'Olivier Constantin', 'Cobra'],
  ['38892111', "Signé Cat's Eyes", 'Isabelle Guillard', "Cat's Eyes"],
  ['16576202', 'Nicky Larson', 'Bernard Minet', 'Nicky Larson'],
].map(([id, title, artist, answer]) => ({ id, title, artist, answer }));

const trackId = (q) => String(q.url || '').match(/track\/(\d+)/)?.[1];
const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
const hash = (s) => [...s].reduce((h, c) => (Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0), 2166136261);

// Vérification Deezer : chaque remplacement doit avoir un extrait jouable.
const replacements = [...PREFERRED.values(), ...POOL];
const years = new Map();
for (const t of replacements) {
  const resp = await fetch(`https://api.deezer.com/track/${t.id}`);
  const data = await resp.json();
  if (!data?.preview) throw new Error(`Extrait Deezer indisponible pour ${t.id} ${t.title}`);
  years.set(t.id, Number(String(data.release_date || '').slice(0, 4)) || undefined);
}
console.log(`${replacements.length} remplacements français vérifiés Deezer (extraits présents)`);

const saved = JSON.parse(fs.readFileSync(savedPath, 'utf8'));
const packs = Object.values(saved);
let replaced = 0;
const touched = new Set();
const examples = [];

for (const pack of packs) {
  const present = new Set((pack.questions || []).map(trackId));
  pack.questions = (pack.questions || []).map((q, index) => {
    const id = trackId(q);
    if (!BAD.has(id)) return q;
    let replacement = PREFERRED.get(id);
    if (!replacement || present.has(replacement.id)) {
      const start = hash(`${pack.id}:${index}`) % POOL.length;
      replacement = [...POOL.slice(start), ...POOL.slice(0, start)].find((t) => !present.has(t.id));
    }
    if (!replacement) throw new Error(`Aucun remplacement français disponible pour ${pack.title}`);
    present.delete(id);
    present.add(replacement.id);
    const oldAnswer = q.choices[q.answer];
    const choices = [...q.choices];
    choices[q.answer] = replacement.answer;
    // Évite un doublon de choix si la nouvelle réponse figurait déjà en mauvaise réponse.
    for (let i = 0; i < choices.length; i++) {
      if (i !== q.answer && norm(choices[i]) === norm(replacement.answer)) choices[i] = oldAnswer;
    }
    replaced++;
    touched.add(pack.id);
    if (examples.length < 12) examples.push(`${oldAnswer} « ${q.title} » -> ${replacement.answer} « ${replacement.title} »`);
    return {
      ...q,
      url: `https://www.deezer.com/track/${replacement.id}`,
      title: replacement.title,
      choices,
    };
  });
  pack.count = pack.questions.length;
  pack.verified = pack.questions.length;
}

// Contrôles finaux : aucun titre non français ciblé, tailles et unicité internes.
for (const pack of packs) {
  const ids = pack.questions.map(trackId);
  if (ids.some((id) => BAD.has(id))) throw new Error(`Titre non français restant dans ${pack.title}`);
  if (new Set(ids).size !== ids.length) throw new Error(`Doublon interne dans ${pack.title}`);
}
console.log(`occurrences remplacées: ${replaced}, playlists touchées: ${touched.size}, playlists totales: ${packs.length}`);
for (const e of examples) console.log(' -', e);

// Réservoir films nettoyé pour les générations futures.
const reservoirs = JSON.parse(fs.readFileSync(reservoirPath, 'utf8'));
const films = reservoirs['films-disney-generiques'] || [];
const kept = films.filter((t) => !BAD.has(String(t.deezerId)));
const known = new Set(kept.map((t) => String(t.deezerId)));
for (const t of replacements) {
  if (known.has(t.id)) continue;
  kept.push({
    title: t.title,
    artist: t.artist,
    answer: t.answer,
    url: `https://www.deezer.com/track/${t.id}`,
    deezerId: Number(t.id),
    year: years.get(t.id),
  });
  known.add(t.id);
}
reservoirs['films-disney-generiques'] = kept;
console.log(`réservoir films: ${films.length} -> ${kept.length} titres`);

fs.writeFileSync(outSaved, JSON.stringify(saved, null, 2));
fs.writeFileSync(outReservoir, JSON.stringify(reservoirs, null, 2) + '\n');
