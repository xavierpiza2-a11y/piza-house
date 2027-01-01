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
  blind_survie: {
    title: '❤️ Règles du Blind Test Survie',
    lines: [
      'Écoute l’extrait chez l’hôte et choisis la bonne réponse parmi 4 propositions, 15 secondes par manche, une seule réponse.',
      'Débutant : survie par points. 5 manches sans élimination, puis le dernier au classement est éliminé toutes les 3 manches.',
      'Habitué : 3 vies en cœurs. Une erreur ou pas de réponse coûte une vie ; à 0 vie, tu deviens spectateur.',
      'Légende : une seule erreur, ou pas de réponse, et tu es éliminé. Aucun joker en Légende, sans exception. Jouable tout seul : la partie se termine à ta première erreur, ton score et tes manches survécues comptent.',
      'Jokers en Débutant et Habitué : Indice, +5 secondes, Bouclier de survie (protège d’une vie perdue ou d’une élimination programmée) et Étoiles doublées. Maximum 3 types différents.',
      'Rythme défi : dès que tous les joueurs encore en vie ont répondu, la manche se termine immédiatement, révélation éclair de la bonne réponse, des vies et des éliminations, puis la musique suivante part directement, sans interlude. Si tu ne réponds pas, le temps va jusqu’au bout.',
      'Les éliminés restent spectateurs et voient les manches et le classement. Le dernier survivant gagne ; si tous tombent la même manche, le meilleur score de la manche départage.',
      'Playlists longues de 150 titres sans doublon, 12 thèmes permanents. Légende dès 1 joueur, Débutant et Habitué minimum 3 joueurs pour démarrer.',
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
  echelle_piza: {
    title: '🪜 Règles d’Échelle Piza',
    lines: [
      'Jeu oral de 3 à 10 joueurs, rien à écrire sur les téléphones : on joue ensemble, avec un petit classement individuel aux points.',
      'Dans le salon, l’hôte choisit le style des thèmes comme une catégorie : Famille général par défaut, Soirée, École et travail, Vacances et nature, Maison et cuisine, Jeux et imagination, ou Événement saisonnier. Sans ce dernier choix, aucun thème d’événement ne s’impose.',
      'À chaque manche, le capitaine change : c’est le joueur qui reçoit le thème en secret sur son téléphone. Il le lit à voix haute à tout le monde, puis choisit le mode de réponse : dire une phrase, mimer, bruitage, chant fredonné ou geste sans parler. Les modes adaptés au thème sont signalés.',
      'Quand il appuie sur le type de réponse, chaque autre joueur reçoit secrètement un numéro unique de 1 au nombre de joueurs moins le capitaine : à 6 joueurs, de 1 à 5 ; à 9 joueurs, de 1 à 8. Chacun répond ensuite à voix haute ou en mime dans la vraie vie, sans jamais dire son numéro et sans rien valider sur son téléphone.',
      'La seule étape dans l’application est côté capitaine : pendant que les joueurs répondent, il voit les autres joueurs sur son écran et leur attribue un numéro, chaque numéro une seule fois. Il peut changer autant de fois qu’il veut, puis il valide quand il pense que c’est bon : tout le monde voit les résultats en même temps.',
      'Révélation : on découvre qui avait quel numéro. Chaque attribution rapporte au capitaine 100 points si elle est exacte, 50 à un numéro près, 25 à deux près, plus 250 si tout est exact. Le joueur dont le numéro est deviné marque la moitié des points de son attribution (50, 25 ou 13). Les points se cumulent manche après manche dans le classement, avec podium à la fin.',
      'Jokers du capitaine : Indice, Échange de deux numéros, Seconde chance d’attribution, plus Étoiles doublées. Maximum 3 types différents par partie.',
      'Il y a exactement autant de manches que de joueurs : chacun est capitaine exactement une fois. Le nombre se met à jour dans le salon selon les joueurs présents, puis se verrouille au départ. Badge Capitaine parfait pour une attribution sans faute.',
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
