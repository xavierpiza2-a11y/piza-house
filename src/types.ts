import type { ProgressionState } from './lib/progression';
import type {
  EquippedCosmetics,
  JokerId,
  JokerInventory,
  JokerState,
} from './lib/shop';
import type { LotoVoiceId } from './lib/lotoVoices';
export type { LotoVoiceId };

export type { ProgressionState };
export type { CosmeticKind, EquippedCosmetics, JokerId, JokerInventory, JokerState } from './lib/shop';

export type BingoGameType = 'bingo_express' | 'bingo_classique' | 'bingo_defi' | 'bingo_original' | 'loto_traditionnel';
export type GameType =
  | 'blindtest'
  | 'blind_survie'
  | 'echelle_piza'
  | BingoGameType
  // Anciens modes : lisibles pour les salles/parties enregistrées héritées,
  // mais retirés de l'accueil et de la création (remplacés par les bingos,
  // Frénésie Pizza supprimée elle aussi le 13 décembre 2026).
  | 'frenzy'
  | 'quiz'
  | 'catch'
  | 'memory'
  | 'reflex';

export const BINGO_GAME_TYPES: BingoGameType[] = [
  'bingo_express',
  'bingo_classique',
  'bingo_defi',
  'bingo_original',
  'loto_traditionnel',
];
export const isBingoType = (t?: string): t is BingoGameType =>
  !!t && (BINGO_GAME_TYPES as string[]).includes(t);
// Jeux à numéros partageant le moteur du Bingo Original (tirage serveur,
// étapes quine/double/carton, voix, cadence) : Bingo Original 1-75 et
// Loto traditionnel 1-90.
export const NUMBER_GAME_TYPES = ['bingo_original', 'loto_traditionnel'] as const;
export const isNumberGameType = (t?: string): t is (typeof NUMBER_GAME_TYPES)[number] =>
  !!t && (NUMBER_GAME_TYPES as readonly string[]).includes(t);

// Dossiers de playlists : un par jeu musical, accessibles uniquement
// depuis le jeu correspondant. Bingo Original (numéros) n'a pas de dossier.
export type PlaylistGameType = 'blindtest' | 'blind_survie' | 'bingo_classique' | 'bingo_express' | 'bingo_defi';
export const PLAYLIST_GAME_TYPES: PlaylistGameType[] = [
  'blindtest',
  'blind_survie',
  'bingo_classique',
  'bingo_express',
  'bingo_defi',
];
export const isPlaylistGameType = (t?: string): t is PlaylistGameType =>
  !!t && (PLAYLIST_GAME_TYPES as string[]).includes(t);

// Anciens modes retirés (parties enregistrées/salles héritées)
export function normalizeGameType(t?: string): GameType {
  if (
    t === 'blindtest' || t === 'blind_survie' || t === 'echelle_piza' || t === 'frenzy' || t === 'quiz' || t === 'catch' ||
    t === 'memory' || t === 'reflex' || isBingoType(t)
  ) return t as GameType;
  return 'quiz';
}

export interface Question {
  id: number | string;
  url: string;
  title: string;
  choices: string[];
  answer: number;
}

export interface Player {
  id: string;
  name: string;
  avatar: string;
  color?: string;
  guest?: boolean;
  lvl?: string;
  // Compte lié côté serveur (jamais un uid client non authentifié) et
  // instantané des cosmétiques équipés au moment de rejoindre / équiper.
  uid?: string;
  cosmetics?: EquippedCosmetics;
  // Jokers utilisés dans la partie : jusqu'à 3 types différents
  // (public). jokerUsed reste le dernier type utilisé, pour compatibilité.
  // hintEliminated n'y figure jamais dans la salle diffusée.
  jokersUsed?: JokerId[];
  jokerUsed?: JokerId | null;
  jokerState?: JokerState;
  favoriteBadges?: string[];
  level?: number;
}

export interface Answer {
  choice: number;
  points: number;
  time: number;
  ts: number;
}

// ── Bingo musical ──
// Grille publique d'un joueur : libellés + tampons uniquement.
// La correspondance case -> titre du pool reste côté serveur (bingoInternal,
// jamais renvoyé aux clients) pour que la validation soit 100 % serveur.
export interface BingoCell {
  id: string;
  kind: 'track' | 'category' | 'free' | 'number' | 'empty';
  label: string;
  sublabel?: string;
  stamped: boolean;
}

export interface BingoAttempt {
  cellId: string | null; // null = « pas sur ma grille »
  ts: number;
  // Renseignés seulement à la révélation (jamais avant, anti-fuite)
  correct?: boolean;
  points?: number;
  // Détail des points, renseigné seulement à la révélation musicale
  speedBonus?: number;
  firstBonus?: number;
  // Vrai quand cellId est masqué avant révélation (anti-copie entre joueurs)
  masked?: boolean;
}

export interface BingoAnnouncement {
  round: number;
  playerId: string;
  kind: 'quine' | 'double' | 'carton' | 'challenge';
  points: number;
  // Part « premier de la partie » incluse dans points, si applicable
  firstBonus?: number;
  ts: number;
}

// Bingo Original en 3 étapes (loto classique) : arrêt au premier clic
// qui complète la quine, puis la double quine, puis le carton plein.
// État décidé côté serveur au clic ; seul l'hôte relance.
export interface BingoStageStop {
  round: number;
  completedStages: number[]; // étapes franchies sur ce tirage (1, 2 et/ou 3)
  winners: Record<string, string[]>; // étape -> joueurs ayant franchi l'étape
  nextStage: number | null; // null = carton plein, direction scores finaux
}

export interface BingoState {
  size: number; // colonnes de la grille/carton
  rows?: number; // lignes (Loto traditionnel : 3, absent = carré)
  poolSize: number;
  grids: Record<string, BingoCell[]>;
  // Loto traditionnel multi-cartons : 1 à 4 cartons par joueur, choisis
  // par l'hôte dans le salon puis verrouillés au lancement. grids[player]
  // reste le premier carton (compatibilité anciens écrans/anciennes salles).
  cardsPerPlayer?: number;
  cards?: Record<string, BingoCell[][]>;
  attempts: Record<string, Record<string, BingoAttempt>>;
  milestones: Record<string, { quine?: boolean; double?: boolean; carton?: boolean }>;
  // Premier(s) joueur(s) de la partie par étape (égalité exacte partagée)
  firstMilestones?: Partial<Record<'quine' | 'double' | 'carton', string[]>>;
  // Totaux affichés aux scores finaux
  speedBonusTotals?: Record<string, number>;
  firstBonusTotals?: Record<string, number>;
  announcements: BingoAnnouncement[];
  challenges?: Record<string, { label: string; playerId: string; points: number; ts: number }>;
  poolCompletedFromLibrary?: number;
  // Bingo Original (numéros) : tirages publics, ordre futur côté serveur uniquement
  drawnNumbers?: number[];
  currentNumber?: number | null;
  // Bingo Original : étape en cours (1 quine, 2 double quine, 3 carton plein)
  originalStage?: number;
  stageStop?: BingoStageStop | null;
  // Bingo Original : défilement automatique des numéros (défaut actif),
  // sans révélation. autoPaused = pause manuelle de l'hôte ;
  // autoPausedAt fige le compte à rebours. revealAt : hérité, inutilisé.
  autoPaused?: boolean;
  autoPausedAt?: number | null;
  // Bingo Original : voix des numéros chez l'hôte et sur la TV
  // (défaut actif, coupable par l'hôte, mémorisé pour la partie).
  voiceEnabled?: boolean;
  // Voix du loto choisie par l'hôte, modifiable en pleine partie :
  // effet au prochain numéro, TV synchronisée par la salle.
  voiceStyle?: LotoVoiceId;
  revealAt?: number | null;
}

export type EchelleMode = 'phrase'|'mime'|'bruit'|'chant'|'geste';
export type EchelleThemePackId = 'famille'|'soiree'|'ecole_travail'|'vacances'|'maison_cuisine'|'jeux_imagination'|'evenement';
export interface EchelleTheme { id:string; text:string; low:string; high:string; event?:string }
export interface EchelleResponse { text:string; submitted:boolean; intensity?:number; guessedIntensity?:number; attributionPoints?:number; playerPoints?:number }
export interface EchelleHistory { round:number; theme:EchelleTheme; captainId:string; mode?:EchelleMode; ranking:string[]; responses:Record<string,EchelleResponse>; points:number; captainPoints?:number; playerPoints?:Record<string,number>; perfect:boolean }
export interface EchelleState {
  rounds:number; maxIntensity:number; stage:'briefing'|'ranking'|'reveal'; captainId:string; theme:EchelleTheme; themePack?:EchelleThemePackId;
  mode?:EchelleMode; recommendedModes?:EchelleMode[]; turnOrder:string[];
  responses:Record<string,EchelleResponse>; ranking:string[]; roundPoints?:number; captainRoundPoints?:number; roundPlayerPoints?:Record<string,number>; perfect?:boolean;
  exactCount?:number; secondChanceArmed?:boolean; secondChanceUsed?:boolean; history:EchelleHistory[];
}

// ── Blind Test Survie ──
// Débutant : survie par points, élimination progressive du dernier.
// Habitué : 3 vies. Légende : 1 erreur ou pas de réponse = éliminé,
// aucun joker. État public : vies, éliminés spectateurs, gagnant.
export type SurvieDifficulty = 'debutant' | 'habitue' | 'legende';
export interface SurviePlayerState {
  alive: boolean;
  lives?: number; // Habitué uniquement (3 au départ)
  eliminatedRound?: number;
  rank?: number; // rang final quand il est connu (1 = dernier survivant)
  survivedRounds: number;
  correctCount: number;
  spectator?: boolean; // rejoint après le départ : regarde, ne joue pas
  shieldSaved?: boolean; // le bouclier a déjà sauvé ce joueur
}
export interface SurvieState {
  difficulty: SurvieDifficulty;
  players: Record<string, SurviePlayerState>;
  startedPlayerIds: string[];
  lastAppliedRound: number; // dernière manche dont les éliminations sont appliquées
  lastEliminated: string[];
  lastLifeLost: string[];
  lastShieldSaved: string[];
  winnerId?: string;
  finished: boolean;
}

export interface RoomFinish {
  reason: 'natural' | 'host_stopped';
  completed: boolean;
  progress: number;
  total: number;
  unit: 'rounds' | 'numbers';
  finishedAt: number;
}

export interface Room {
  title: string;
  gameType: GameType;
  hostPlays: boolean;
  hostId?: string;
  questions: Question[];
  phase: 'lobby' | 'countdown' | 'music' | 'reveal' | 'interlude' | 'scores';
  currentQ: number;
  // Compte à rebours de départ (5, 4, 3, 2, 1, GO), posé par le
  // serveur quand l'hôte appuie sur Démarrer : la manche ne commence
  // qu'à countdownEndsAt, aucun temps perdu, aucune réponse avant.
  countdownId?: string;
  countdownStartedAt?: number | null;
  countdownEndsAt?: number | null;
  players?: Record<string, Player>;
  answers?: Record<string | number, Record<string, Answer>>;
  scores?: Record<string, number>;
  musicStartedAt: number | null;
  // Manche dont l'audio est confirmé audible chez l'hôte : le compteur
  // ne démarre qu'à ce signal (voir src/lib/audioSync.ts)
  audioStartedRound?: number | null;
  createdAt: number;
  interludeRound?: number;
  interludeComment?: {
    emoji: string;
    comment: string;
    round?: number;
    // Verrou de génération : un seul onglet hôte génère le commentaire.
    generating?: boolean;
    claimId?: string;
    claimedAt?: number;
  } | null;
  finalComments?: {
    globalComment: string;
    playerComments?: Record<string, string>;
  } | null;
  // Pause automatique si l'hôte se déconnecte pendant une manche
  pausedAt?: number | null;
  hostConnected?: boolean;
  rematchCount?: number;
  // Mini-jeux arcade : graine serveur, événements validés côté serveur
  arcade?: { seed: number; events?: Record<string, Record<string, { points: number; count: number; lastAt: number; combo: number }>> };
  // Pack de la bibliothèque rejoué (enregistrement du meilleur score)
  packId?: string;
  categoryId?: string;
  categoryName?: string;
  playlistTitle?: string;
  packOwnerUid?: string;
  packRecorded?: boolean;
  // Bingo musical : état public (grilles, tampons, annonces)
  bingo?: BingoState;
  echelle?: EchelleState;
  echelleRounds?: number;
  echelleThemePack?: EchelleThemePackId;
  // Blind Test Survie : difficulté choisie par l'hôte avant le salon
  // (catégorie puis difficulté), état public des vies/éliminations.
  survieDifficulty?: SurvieDifficulty;
  survie?: SurvieState;
  // Rythme défi Survie : fin de la révélation éclair, échéance
  // commune serveur pour enchaîner la musique suivante sans trou.
  survieRevealEndsAt?: number | null;
  echelleInternal?: { intensities:Record<string,number>; assignments?:Record<string,number>; themeIds:string[]; captainOrder:string[]; currentTheme?:EchelleTheme; hint?:{playerId:string;range:string;round:number} };
  // Interne serveur uniquement : jamais renvoyé aux clients
  // (correspondance case -> index du pool / prédicat catégorie, justesse des tentatives)
  bingoInternal?: {
    cellQuestion: Record<string, Record<string, number>>;
    cellCategory: Record<string, Record<string, string>>;
    attemptCorrect: Record<string, Record<string, boolean>>;
    revealedRounds: number[];
    cellNumber?: Record<string, Record<string, number>>;
    drawOrder?: number[];
  };
  hostTokenHash?: string;
  // Boutique / jokers : réglage hôte (défaut activé, modifiable en lobby)
  jokersEnabled?: boolean;
  // Bingo Original : cadence du défilement en secondes (5 à 20, défaut 10),
  // réglée par l'hôte avant ou pendant la partie, conservée en revanche.
  originalDrawIntervalSec?: number;
  // Loto traditionnel : nombre de cartons par joueur (1 à 4), réglage
  // hôte du salon uniquement, conservé en revanche.
  lotoCardsPerPlayer?: number;
  // Bibliothèque de voix du loto : choix hôte porté par la salle
  // (salon et pleine partie), classique par défaut, revanche conservée.
  lotoVoiceStyle?: LotoVoiceId;
  // Interne serveur : récompenses déjà attribuées (uid -> vrai),
  // anti double étoiles. Jamais renvoyé aux clients.
  rewardsApplied?: Record<string, boolean>;
  // Interne serveur : état privé des jokers par joueur (indice éliminé,
  // bouclier armé/protégé, seconde chance, double armé). Jamais diffusé ;
  // seul le joueur concerné récupère son état via l'API dédiée.
  shopInternal?: {
    players: Record<
      string,
      {
        uid?: string;
        claimId?: string;
        hintRound?: number;
        hintEliminated?: number;
        shieldArmed?: boolean;
        shieldFromRound?: number;
        shieldProtectedRound?: number;
        secondArmedRound?: number;
        secondConsumedRound?: number;
        doubleArmed?: boolean;
        // Nouveaux jokers musicaux : seconde grille armée/consommée,
        // tampon souvenir (case + première manche éligible).
        regridArmedRound?: number;
        regridConsumedRound?: number;
        souvenirCellId?: string;
        souvenirFromRound?: number;
        souvenirDone?: boolean;
      }
    >;
  };
  // Interne serveur : clés de commentaires banque déjà servies (anti-répétition)
  usedCommentKeys?: string[];
  tvUsed?: boolean;
  // Raison de fin calculée côté serveur : seule une fin complète
  // compte comme partie jouée dans les statistiques et badges.
  finish?: RoomFinish;
  progressionCelebrations?: Record<string, {
    playerId: string; level: number; levelName: string;
    newBadges: string[]; rewards: string[]; ts: number;
  }>;
  sfxTrigger?: {
    sound: string;
    volume?: number;
    ts: number;
    id: string;
  };
  // Version du flux temps réel, ajoutée uniquement aux instantanés
  // assainis diffusés aux clients. Jamais acceptée ni stockée comme
  // réglage de salle.
  realtimeVersion?: number;
}

export interface UserStats {
  games: number;
  correct: number;
  answered: number;
  best: number;
  gamesByType?: Record<string, number>;
  winsByType?: Record<string, number>;
  cartonByType?: Record<string, number>;
  wins?: number; podiums?: number; perfectGames?: number;
  bestStreak?: number; fastAnswers?: number; fastUnder2?: number; bestFastInGame?: number;
  quines?: number; doubles?: number; cartons?: number; firstBonuses?: number;
  challengeWins?: number; originalWins?: number; lotoWins?: number; echellePerfectCaptain?: number;
  hostedGames?: number; tvGames?: number; rematches?: number; bigGames?: number;
  nightGames?: number; earlyGames?: number;
  eventGames?: number; eventWins?: number; noel2026Games?: number; saintValentinGames?: number; paquesGames?: number; halloweenGames?: number; eteGames?: number; anniversaireGames?: number;
  purchases?: number; avatarPurchases?: number; cosmeticPurchases?: number;
  jokerPurchases?: number; seasonalPurchases?: number; jokersSuccessful?: number;
  // Blind Test Survie : parties/victoires par difficulté, manches
  // survécues, meilleure série, catégories gagnées, podiums survie.
  survieGames?: number; survieWins?: number; surviePodiums?: number;
  survieGamesDebutant?: number; survieGamesHabitue?: number; survieGamesLegende?: number;
  survieWinsDebutant?: number; survieWinsHabitue?: number; survieWinsLegende?: number;
  surviePointsDebutant?: number; surviePointsHabitue?: number; surviePointsLegende?: number;
  surviePodiumsDebutant?: number; surviePodiumsHabitue?: number; surviePodiumsLegende?: number;
  survieRoundsSurvived?: number; survieBestStreak?: number;
  survieRoundsSurvivedDebutant?: number; survieRoundsSurvivedHabitue?: number; survieRoundsSurvivedLegende?: number;
  survieBestStreakDebutant?: number; survieBestStreakHabitue?: number; survieBestStreakLegende?: number;
  // Points marqués pendant la meilleure série (rapidité comprise).
  // Absent = série historique dont les points n'étaient pas
  // enregistrés : jamais inventés, affichage honnête.
  survieBestStreakPoints?: number;
  survieBestStreakPointsDebutant?: number; survieBestStreakPointsHabitue?: number; survieBestStreakPointsLegende?: number;
  survieWinCategories?: string[]; survieLegendeCorrectBest?: number;
  survieHabitueFlawlessWins?: number; survieHabitueLastLifeWins?: number;
  // Classements : points des parties terminées par jeu + général.
  pointsByType?: Record<string, number>; totalPoints?: number;
  // Meilleur score d'une partie terminée, par jeu. Clé absente =
  // historique antérieur non enregistré, jamais inventé.
  bestScoreByType?: Record<string, number>;
  podiumsByType?: Record<string, number>;
}

export interface GiftNotice {
  id: string;
  at: number;
  type: 'stars' | 'joker' | 'cosmetic' | 'avatar';
  detail: string;
  reason: string;
  amount?: number;
  itemId?: string;
  batchId?: string;
}

export interface UserProfile {
  uid: string;
  email?: string;
  name: string;
  color?: string;
  avatar: string;
  isAdmin?: boolean;
  xp: number;
  stars?: number;
  unlockedAvatars?: string[];
  badges?: string[];
  stats?: UserStats;
  progression?: ProgressionState;
  // Boutique : possédés / équipés / inventaire de jokers.
  // Jamais modifiables via la mise à jour de profil : achats et
  // équipement passent par les endpoints dédiés, prix serveur.
  unlockedCosmetics?: string[];
  equippedCosmetics?: EquippedCosmetics;
  jokers?: JokerInventory;
  createdAt?: number;
  lastLoginAt?: number;
  emailVerified?: boolean;
  emailVerifiedAt?: number;
  termsAcceptedAt?: number;
  termsVersion?: string;
  isTestAccount?: boolean;
  pendingGiftNotices?: GiftNotice[];
}

export interface LevelInfo {
  level: number;
  name: string;
  icon: string;
  curMin: number;
  nextMin: number;
  progress: number;
  isMax: boolean;
  xp: number;
}

export interface GameDefinition {
  id: GameType;
  name: string;
  emoji: string;
  hostPlays: boolean;
  timer: number;
  tag?: string;
}

export interface Badge {
  id: string;
  icon: string;
  name: string;
  desc: string;
}

export interface DesignAvatar {
  id: string;
  name: string;
  price: number;
  desc: string;
  svg: (size: number) => string;
  image?: string;
}

export interface AppConfig {
  timer: number;
  rounds: number;
  interludeEnabled: boolean;
  interludeFreq: number;
  finalEnabled: boolean;
  // Commentaires de partie quand l'admin héberge : 'ai' = générés par IA,
  // 'bank' = banque préenregistrée. Hôte non-admin : toujours la banque.
  commentMode?: 'ai' | 'bank';
}

export interface PlaylistCategory {
  id: string;
  gameType: PlaylistGameType;
  name: string;
  emoji?: string;
  // Absent = visible (anciennes bases).
  // false = masquée aux joueurs, conservée côté admin et en données.
  visible?: boolean;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface SavedGame {
  id: string;
  ownerUid?: string;
  title: string;
  gameType: GameType;
  categoryId?: string;
  count: number;
  savedAt: number;
  questions?: Question[];
  // Playlist du dossier gameType (un dossier par jeu musical), rejouable
  theme?: string;
  difficulty?: string;
  source?: 'generated' | 'manual';
  verified?: number;
  plays?: number;
  bestScore?: number;
  bestPlayer?: string;
  lastPlayedAt?: number;
  updatedAt?: number;
}

export interface SessionData {
  role: 'mj' | 'player';
  code: string;
  playerId?: string;
  name?: string;
  avatar?: string;
  hostPlays?: boolean;
  saveId?: string | null;
  title?: string;
  savedAt?: number;
}
