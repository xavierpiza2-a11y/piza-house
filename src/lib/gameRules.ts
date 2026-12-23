// Règles affichées dans le salon d'attente, pendant que les joueurs se
// connectent. Source unique pour le lobby hôte, le lobby joueur et la TV :
// les textes décrivent le barème réel du serveur (src/server/game.ts).
import { GameType } from '../types';
import { BINGO_FIRST_BONUS, BINGO_POINTS } from './bingo';

export interface GameRules {
  title: string;
  lines: string[];
}

const BINGO_POINTS_LINE =
  `Case tamponnée : ${BINGO_POINTS.cell} pts + bonus rapidité jusqu’à +10 selon ton temps de réponse · ` +
  `Quine : +${BINGO_POINTS.quine} · Double ligne : +${BINGO_POINTS.double} · Carton plein : +${BINGO_POINTS.carton}. ` +
  `Le premier de la partie sur chaque étape touche en plus +${BINGO_FIRST_BONUS.quine} / +${BINGO_FIRST_BONUS.double} / +${BINGO_FIRST_BONUS.carton} pts.`;

export const GAME_RULES: Partial<Record<GameType, GameRules>> = {
  blindtest: {
    title: '🎤 Règles du Blind Test',
    lines: [
      'Écoute l’extrait qui joue chez l’hôte et choisis la bonne réponse parmi 4 propositions.',
      'Tu as 15 secondes par manche, une seule réponse possible.',
      'Plus tu réponds vite, plus tu marques : jusqu’à 1 000 points par manche.',
      'Série de 3 bonnes réponses ou plus : points doublés !',
      'La partie se termine à la fin des manches, ou quand l’hôte la termine. Le plus de points gagne.',
    ],
  },
  bingo_express: {
    title: '⚡ Règles du Bingo musical Express',
    lines: [
      'Ta grille 3×3 est unique. Écoute l’extrait chez l’hôte : si le titre est sur ta grille, tape sa case.',
      '30 secondes par titre, une seule tentative par manche. Le titre n’est pas toujours sur ta grille !',
      BINGO_POINTS_LINE + '.',
      '25 titres en tout. La partie ne s’arrête ni à la quine ni au carton plein : le plus de points à la fin gagne.',
    ],
  },
  bingo_classique: {
    title: '🎱 Règles du Bingo musical Classique',
    lines: [
      'Ta grille 4×4 est unique. Écoute l’extrait chez l’hôte : si le titre est sur ta grille, tape sa case.',
      '30 secondes par titre, une seule tentative par manche. Le titre n’est pas toujours sur ta grille !',
      BINGO_POINTS_LINE + '.',
      '40 titres en tout. La partie ne s’arrête ni à la quine ni au carton plein : le plus de points à la fin gagne.',
    ],
  },
  bingo_defi: {
    title: '🎭 Règles du Bingo musical Défi',
    lines: [
      'Ta grille 4×4 est unique, avec des cases catégories : tape la case si le titre joué correspond.',
      '30 secondes par titre, une seule tentative par manche.',
      BINGO_POINTS_LINE + '.',
      `Toutes les 5 manches, un défi flash (chanter, danser, mimer…) : l’hôte valide le gagnant, +${BINGO_POINTS.challenge} pts.`,
      '40 titres en tout. Le plus de points à la fin gagne.',
    ],
  },
  bingo_original: {
    title: '⭐ Règles du Bingo Original',
    lines: [
      'Ta grille 5×5 de numéros (1 à 75) est unique, le centre est déjà tamponné. Aucune musique, que des numéros !',
      'Les numéros défilent tout seuls, un nouveau toutes les 10 secondes par défaut (l’hôte peut régler la vitesse de 5 à 20 secondes, même pendant la partie), sans révélation. Dès qu’un numéro sorti est sur ta grille, clique sa case : elle est validée tout de suite.',
      'Aucune limite de clics : tu peux rattraper à tout moment tes numéros déjà sortis, dans n’importe quel ordre, pour les points de base. Le bonus rapidité ne concerne que le numéro en cours. Un numéro pas encore sorti ne valide rien, sans pénalité.',
      BINGO_POINTS_LINE + '.',
      'Partie en 3 étapes : le jeu s’arrête dès le premier clic qui complète la quine, puis la double quine, puis le carton plein. L’hôte relance entre chaque étape, sur les mêmes grilles.',
      'Après le carton plein, scores finaux. Le plus de points gagne.',
    ],
  },
  loto_traditionnel: {
    title: '🎱 Règles du Loto traditionnel',
    lines: [
      'Tes cartons 3 lignes × 9 colonnes sont uniques : 15 numéros par carton, 5 par ligne, colonnes par dizaines. L’hôte choisit dans le salon 1, 2, 3 ou 4 cartons par joueur, verrouillé au départ ; sur téléphone, 2 cartons par vue, les suivants par onglet ou glissement. Aucune musique, que des numéros, comme au loto du village !',
      'Les numéros de 1 à 90 défilent tout seuls, un nouveau toutes les 10 secondes par défaut (l’hôte peut régler la vitesse de 5 à 20 secondes, même pendant la partie). Dès qu’un numéro sorti est sur ton carton, clique sa case : elle est tamponnée tout de suite. Les numéros à venir ne sont jamais affichés.',
      'Aucune limite de clics : tu peux rattraper à tout moment tes numéros déjà sortis, dans n’importe quel ordre, pour les points de base. Le bonus rapidité ne concerne que le numéro en cours. Un numéro pas encore sorti ne valide rien, sans pénalité.',
      BINGO_POINTS_LINE + '.',
      'Partie en 3 étapes, comptées par carton : le jeu s’arrête dès le premier clic qui complète la quine (une ligne), puis la double quine (deux lignes), puis le carton plein (les 15 numéros d’un même carton). Bonus d’étape une seule fois par joueur, même avec plusieurs cartons. L’hôte relance entre chaque étape, sur les mêmes cartons.',
      'Après le carton plein, scores finaux. Le plus de points gagne.',
    ],
  },
};

const MUSICAL_JOKERS_LINE =
  'Jokers bingo musical (boutique, max 3 types différents) : +5 secondes, Seconde chance, Seconde grille (nouvel essai après une tentative, sans rapidité), Rattrapage (case oubliée tamponnée à la révélation ou à la manche suivante, sans rapidité), Tampon souvenir (case marquée qui se tamponne seule si le titre sort), Échange (case contre le réservoir, avant la moitié), Bouclier de série et Étoiles doublées.';

const COUNTED_GAME_LINE =
  'Badges : une partie compte seulement si elle va jusqu’à sa vraie fin (carton plein au Bingo Original et au Loto traditionnel). Victoires et podiums comptent à partir de 3 joueurs. Si l’hôte arrête avant, les réponses et actions réussies comptent, mais pas la partie.';

export function gameRulesFor(gameType?: string): GameRules | null {
  if (!gameType) return null;
  const rules = GAME_RULES[gameType as GameType];
  if (!rules) return null;
  const musical = ['bingo_classique', 'bingo_express', 'bingo_defi'].includes(gameType);
  return { ...rules, lines: [...rules.lines, ...(musical ? [MUSICAL_JOKERS_LINE] : []), COUNTED_GAME_LINE] };
}
