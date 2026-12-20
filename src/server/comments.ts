// Banque de commentaires préenregistrés de Piza-House.
//
// Règle de Xavier (17 décembre 2026) : seul l'administrateur peut générer
// des réponses grâce à l'IA. Quand l'hôte n'est pas l'admin, ou quand le
// réglage admin est sur « préenregistrés », les commentaires de partie
// viennent de cette banque, sans aucun appel IA.
//
// La banque vit dans les données de l'application
// (DATA_DIR/comments-bank.json, semée au premier usage depuis le contenu
// ci-dessous, éditable ensuite sans toucher au code). Le contenu de
// départ reprend et enrichit les anciens commentaires de secours
// (interlude.ts / App.tsx) : par style du Studio IA et par situation,
// avec variables {name} {answer} {score} {winner} {leader} {loser}
// remplies en direct. Garde-fous : taquineries limitées aux prénoms,
// scores et ratés du jeu, jamais apparence/santé/origine/vie privée.

import fs from 'fs';
import path from 'path';
import { CommentStyle, CONCRETE_STYLES, resolveCommentStyle } from '../lib/aiStudio';

export type CommentSituation =
  | 'correct'
  | 'wrong'
  | 'nobody'
  | 'quine'
  | 'double'
  | 'carton'
  | 'final'
  | 'podium'
  | 'last';

export const COMMENT_SITUATIONS: CommentSituation[] = [
  'correct', 'wrong', 'nobody', 'quine', 'double', 'carton', 'final', 'podium', 'last',
];

export type CommentBank = Record<string, Partial<Record<CommentSituation, string[]>>>;

export interface CommentVars {
  name?: string;
  answer?: string;
  score?: number;
  winner?: string;
  leader?: string;
  loser?: string;
}

// Cadres par situation : le fond du commentaire, variables incluses.
const FRAMES: Record<CommentSituation, string[]> = {
  correct: [
    '{name} a reconnu {answer} avant même que la sono ait fini de se réveiller !',
    '{answer} : {name} tamponne juste, les autres regardent le plafond avec dignité.',
    'Bien vu {name} ! {answer}, c’était ça, et ça fait {score} points au compteur.',
    '{name} fonce sur {answer} comme sur la dernière part de pizza. Respect.',
    'Réponse éclair de {name} sur {answer} : la table applaudit, les grilles tremblent.',
    '{answer} tombe, {name} aussi — mais du bon côté du classement.',
  ],
  wrong: [
    '{name} a visé à côté : c’était {answer}. La grille fait semblant de ne pas être vexée.',
    'Raté pour {name} ! {answer} passe sous son nez, le tampon reste en l’air.',
    '{answer}… et {name} a choisi autre chose, avec une confiance admirable.',
    'Aïe, {name} : ce n’était pas ça, c’était {answer}. On respire, on continue.',
    '{name} répond à côté sur {answer}, le score de {score} points ne bouge pas d’un poil.',
    'Fausse piste pour {name} : {answer} était la réponse, la manche suivante pardonnera.',
  ],
  nobody: [
    '{answer}… et personne n’a trouvé. Le silence de la table restera dans les annales.',
    'Aucune grille n’a bougé sur {answer} : les tampons sont en grève collective.',
    '{answer} passe, tout le monde passe aussi — à côté. {leader} garde la tête par défaut.',
    'Zéro bonne réponse sur {answer} : la honte est partagée, donc plus légère.',
    'Personne sur {answer} ! Même la sono a l’air déçue.',
    '{answer} était la réponse, et la table entière a préféré admirer le mur.',
  ],
  quine: [
    'QUINE pour {name} ! Première ligne complétée, {score} points, la table tremble !',
    '{name} claque la quine ! Les autres grilles viennent de prendre un coup de vieux.',
    'Ligne complète pour {name} : la quine est là, et elle fait du bruit.',
    'Quine ! {name} lève les bras, {leader} n’a plus qu’à bien se tenir.',
    '{name} complète sa ligne : quine validée, suspense relancé pour tout le monde.',
    'Et c’est la quine de {name} ! {score} points et un sourire jusqu’aux oreilles.',
  ],
  double: [
    'DOUBLE QUINE pour {name} ! Deux lignes, {score} points, la grille est en feu !',
    '{name} enchaîne la double ligne : les autres commencent à compter leurs cases.',
    'Double quine ! {name} ne laisse que des miettes de suspense à la table.',
    '{name} valide sa deuxième ligne : plus qu’une avant le carton, tout le monde retient son souffle.',
    'Deux lignes pour {name} : la double quine fait monter la température du salon.',
    'DOUBLE pour {name} ! {leader} regarde son avance fondre comme neige au soleil.',
  ],
  carton: [
    'CARTON PLEIN pour {name} ! Grille complète, {score} points, soirée pliée en beauté !',
    '{name} remplit tout : carton plein, les tampons peuvent se reposer, la légende commence.',
    'CARTON ! {name} a tout coché, tout tamponné, tout gagné. La table est debout.',
    'Grille pleine pour {name} : c’est le carton plein, et il est magnifique.',
    '{name} boucle le carton plein avec {score} points : on peut ranger les boules, le champion est là.',
    'Et le carton plein de {name} ! {loser} applaudit, un peu jaune, mais applaudit.',
  ],
  final: [
    'Quelle soirée ! {winner} termine en tête avec {score} points, les neurones ont chauffé.',
    'Clap de fin : {winner} gagne avec {score} points, {loser} promet une revanche sanglante.',
    'Podium bouclé, {winner} au sommet : la famille unie dans la victoire… et la défaite.',
    'Fin de partie : {winner} l’emporte, {score} points, et un titre à défendre la prochaine fois.',
    'Les scores sont tombés : {winner} champion du soir, la table réclame déjà la revanche.',
    'Soirée terminée, {winner} repart avec la couronne et {score} points au compteur.',
  ],
  podium: [
    '{name} sur le podium avec {score} points : champion incontesté du soir !',
    'Bravo {name} ! {score} points et une place au soleil du classement.',
    '{name} termine dans le trio de tête : {score} points, la classe.',
    'Podium pour {name} : régulier, précis, et maintenant insupportable à table.',
    '{score} points pour {name} : le podium lui va comme un gant.',
    '{name} accroche le podium, les autres prennent des notes pour la revanche.',
  ],
  last: [
    '{name} ferme le classement avec {score} points : la lenteur a ses charmes.',
    'Dernier pour {name}, {score} points : y a du boulot, mais quelle ambiance !',
    '{name} termine lanterne rouge : la revanche sera son heure de gloire, paraît-il.',
    '{score} points pour {name} : le classement commence par la fin, c’est un choix.',
    '{name} a participé avec panache : dernier, mais jamais ridicule… enfin, presque.',
    'Lanterne rouge pour {name} : {score} points et un titre officieux de meilleur public.',
  ],
};

// Voix par style : ouvertures et chutes qui colorent chaque cadre.
const VOICES: Record<string, { openers: string[]; closers: string[]; emoji: string }> = {
  drole: {
    emoji: '😂',
    openers: ['Alors là,', 'Énorme :', 'Je vous le dis,', 'Scène de ménage musical :'],
    closers: ['La sono est jalouse.', 'On en reparlera au dessert.', 'Le salon valide.', 'La famille approuve, en riant.'],
  },
  vulgaire: {
    emoji: '🤬',
    openers: ['Putain,', 'Bordel,', 'Eh ben merde alors :', 'Nom d’un tampon :'],
    closers: ['Même le juke-box a honte.', 'Ça claque, bordel.', 'On continue, et que ça saute.', 'La table en redemande, les cochons.'],
  },
  mechant: {
    emoji: '😈',
    openers: ['Pathétique et magnifique :', 'Sans pitié :', 'Le classement a parlé :', 'Aucune clémence :'],
    closers: ['Le sous-sol du classement est occupé.', 'La pitié n’est pas au programme.', 'On note, on n’oublie rien.', 'La honte est servie chaude.'],
  },
  'humour-noir': {
    emoji: '💀',
    openers: ['On enterre ce qui reste :', 'Minute de silence fictive :', 'Le corbillard des scores passe :', 'Éloge funèbre du jeu :'],
    closers: ['La grille n’a même pas eu le temps de souffrir.', 'Fleurs ni couronnes, juste des tampons.', 'Le score repose en paix.', 'On referme le cercueil des illusions.'],
  },
  taquin: {
    emoji: '😏',
    openers: ['On fait semblant de rien, mais', 'Petit clin d’œil :', 'Entre nous,', 'Je dis ça, je dis rien :'],
    closers: ['On sait tous la vérité.', 'Sans rancune, promis.', 'La revanche réglera ça.', 'Qui aime bien châtie bien.'],
  },
  'jeux-de-mots': {
    emoji: '🃏',
    openers: ['Attention, calembour :', 'Jeu de mots en approche :', 'On carton-ne s’y attendait pas :', 'Notez bien :'],
    closers: ['C’était le mot de la fin, en musique.', 'La grille a pris un coup de tampon… de maître.', 'On applaudit le calembour, ou on fuit.', 'La note était juste, le jeu de mots aussi.'],
  },
  absurde: {
    emoji: '🦄',
    openers: ['Dans un univers parallèle,', 'Le grille-pain en vacances confirme :', 'Les licornes du salon ont voté :', 'Logique en congés :'],
    closers: ['Le score vient d’être dépassé par un flan.', 'La gravité décline toute responsabilité.', 'Les chaussettes applaudissent.', 'C’est officiel dans trois galaxies.'],
  },
  'commentateur-sportif': {
    emoji: '🏟️',
    openers: ['INCROYABLE,', 'Mesdames et messieurs,', 'À la dernière seconde :', 'Le stade est debout :'],
    closers: ['Quelle finale, quel suspense !', 'Les statistiques inventées sont formelles.', 'Le salon entier est debout !', 'On revit ce moment au ralenti.'],
  },
  'presentateur-tele': {
    emoji: '📺',
    openers: ['Mesdames et messieurs, sous vos applaudissements :', 'Prime time oblige :', 'Le plateau retient son souffle :', 'Suspense fabriqué, mais efficace :'],
    closers: ['Applaudissements imaginaires, s’il vous plaît.', 'Restez avec nous, la suite après la pub.', 'Le public est conquis.', 'Quelle émission, quel plateau !'],
  },
};

// Banque de départ : chaque style × situation reçoit les cadres colorés
// par la voix du style (ouvertures et chutes en rotation), soit
// 9 styles × 9 situations × 12 commentaires = 972 entrées.
function buildDefaultBank(): CommentBank {
  const bank: CommentBank = {};
  for (const style of CONCRETE_STYLES) {
    const voice = VOICES[style.id];
    bank[style.id] = {};
    for (const situation of COMMENT_SITUATIONS) {
      const frames = FRAMES[situation];
      const entries: string[] = [];
      frames.forEach((frame, i) => {
        const opener = voice.openers[i % voice.openers.length];
        const closer = voice.closers[i % voice.closers.length];
        entries.push(`${opener} ${frame.charAt(0).toLowerCase()}${frame.slice(1)}`);
        entries.push(`${frame} ${closer}`);
      });
      bank[style.id][situation] = entries;
    }
  }
  return bank;
}

export const DEFAULT_COMMENT_BANK: CommentBank = buildDefaultBank();

export function commentBankStats(bank: CommentBank = DEFAULT_COMMENT_BANK) {
  const byStyle: Record<string, number> = {};
  const bySituation: Record<string, number> = {};
  let total = 0;
  for (const [style, situations] of Object.entries(bank)) {
    for (const [situation, entries] of Object.entries(situations)) {
      const n = Array.isArray(entries) ? entries.length : 0;
      byStyle[style] = (byStyle[style] || 0) + n;
      bySituation[situation] = (bySituation[situation] || 0) + n;
      total += n;
    }
  }
  return { total, byStyle, bySituation };
}

function fillVars(template: string, vars: CommentVars): string {
  return template
    .replace(/\{name\}/g, vars.name || 'Quelqu’un')
    .replace(/\{answer\}/g, vars.answer || 'la bonne réponse')
    .replace(/\{score\}/g, String(vars.score ?? 0))
    .replace(/\{winner\}/g, vars.winner || vars.leader || vars.name || 'Le gagnant')
    .replace(/\{leader\}/g, vars.leader || vars.winner || vars.name || 'Le leader')
    .replace(/\{loser\}/g, vars.loser || 'le dernier');
}

export interface PickedComment {
  text: string;
  emoji: string;
  key: string;
  style: string;
  situation: CommentSituation;
}

// Tirage dans la banque, sans répétition pendant une partie : `used`
// contient les clés déjà servies dans la salle. Si tout a été servi,
// on repart du pool complet plutôt que de se taire.
export function pickBankComment(
  style: CommentStyle,
  situation: CommentSituation,
  vars: CommentVars,
  used: Set<string> = new Set(),
  rand: () => number = Math.random,
  bank: CommentBank = DEFAULT_COMMENT_BANK
): PickedComment {
  const resolved = resolveCommentStyle(style, rand);
  const entries =
    bank[resolved.id]?.[situation]?.length
      ? bank[resolved.id]![situation]!
      : DEFAULT_COMMENT_BANK[resolved.id][situation]!;
  const fresh = entries
    .map((template, i) => ({ template, key: `${resolved.id}:${situation}:${i}` }))
    .filter((e) => !used.has(e.key));
  const pool = fresh.length
    ? fresh
    : entries.map((template, i) => ({ template, key: `${resolved.id}:${situation}:${i}` }));
  const idx = Math.min(pool.length - 1, Math.floor(rand() * pool.length));
  const chosen = pool[idx];
  return {
    text: fillVars(chosen.template, vars),
    emoji: VOICES[resolved.id]?.emoji || '🎤',
    key: chosen.key,
    style: resolved.id,
    situation,
  };
}

// Banque stockée dans les données de l'app : semée au premier usage,
// relue à chaque commentaire pour que les retouches de l'admin dans le
// fichier comptent sans redémarrage. Toute cellule absente ou invalide
// retombe sur la banque de départ.
export function loadCommentBank(dataDir: string): CommentBank {
  const file = path.join(dataDir, 'comments-bank.json');
  try {
    if (!fs.existsSync(file)) {
      fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(file, JSON.stringify(DEFAULT_COMMENT_BANK, null, 2), { mode: 0o600 });
      return DEFAULT_COMMENT_BANK;
    }
    const raw = JSON.parse(fs.readFileSync(file, 'utf-8'));
    if (!raw || typeof raw !== 'object') return DEFAULT_COMMENT_BANK;
    const bank: CommentBank = {};
    for (const style of CONCRETE_STYLES) {
      bank[style.id] = {};
      for (const situation of COMMENT_SITUATIONS) {
        const cell = raw[style.id]?.[situation];
        const clean = Array.isArray(cell)
          ? cell.filter((e: unknown) => typeof e === 'string' && e.trim()).slice(0, 200)
          : [];
        bank[style.id][situation] = clean.length
          ? clean
          : DEFAULT_COMMENT_BANK[style.id][situation];
      }
    }
    return bank;
  } catch {
    return DEFAULT_COMMENT_BANK;
  }
}
