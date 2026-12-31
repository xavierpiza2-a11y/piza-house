// Voix des numéros du Bingo Original : banque pré-générée (voix 1 choisie
// par Xavier, masculine chaleureuse). Chaque numéro est annoncé UNE SEULE
// FOIS à sa sortie, précédé de « le » (« Le 42 ») ; pour les numéros à
// expression, l'expression typique du loto est dite avant le numéro, dans
// la même annonce (« Les pompiers, le 18 ! »). Bingo Original en 1 à 75,
// Loto traditionnel en 1 à 90 : la banque complète 1-90 est utilisée.
import { Room, isNumberGameType } from '../types';
import { completedGameLines, isCartonPlein, numberGameMax, playerBingoCards } from './bingo';
import {
  LOTO_VOICE_PHRASES,
  lotoVoiceEventUrl,
  lotoVoiceNumberUrl,
  normalizeLotoVoiceId,
  type LotoVoiceId,
} from './lotoVoices';

export const ORIGINAL_VOICE_FIRST_GRACE_MS = 1_500;
// Premier numéro de la partie : le passage salon -> partie (requête de
// démarrage, changement d'écran, diffusion) peut prendre plus de 1,5 s
// sur téléphone ; fenêtre élargie pour qu'il soit toujours annoncé,
// sans rejouer un numéro déjà ancien en cas d'arrivée tardive.
export const ORIGINAL_VOICE_FIRST_DRAW_GRACE_MS = 4_000;

// Expressions de loto validées par Xavier le 17 décembre 2026 (44, 59 et
// 66 explicitement retirés). 80, 88, 89 et 90 servent au Loto traditionnel.
export const ORIGINAL_NUMBER_EXPRESSIONS: Record<number, string> = {
  1: 'Le petit',
  4: 'La chaise',
  6: "La queue en l'air",
  7: 'Le chanceux',
  8: 'La cacahuète',
  9: 'La queue en bas',
  11: 'Les gambettes',
  13: 'Le porte-bonheur',
  18: 'Les pompiers',
  31: 'La Haute-Garonne',
  32: 'Les dents de la mer',
  33: "L'âge du Christ",
  36: 'Les congés payés',
  51: 'Le pastis',
  65: 'Un miracle',
  69: "L'endroit vaut l'envers",
  75: 'Les Parigots',
  80: 'Dans le coin-coin',
  88: 'Les deux cacahuètes',
  89: 'La Mamie',
  90: 'Le Papi',
};

// Annonces d'événements validées par Xavier le 17 décembre 2026 : 7
// phrases par catégorie, tirées au hasard sans répétition consécutive
// dans une catégorie. Fichiers pré-générés dans la même voix 1.
export type OriginalVoiceEventCategory = 'suspense' | 'quine' | 'double' | 'carton';

export const ORIGINAL_EVENT_PHRASES: Record<OriginalVoiceEventCategory, string[]> = {
  suspense: [
    "Attention… plus qu'un numéro !",
    "Ça chauffe, plus qu'un seul numéro !",
    "Suspense… il n'en manque plus qu'un !",
    "On retient son souffle, plus qu'un numéro !",
    "Plus qu'un numéro, sortez les mouchoirs, ça va pleurer de joie ou de rage !",
    "Un seul numéro, et quelqu'un va hurler dans la pièce !",
    "Attention, le prochain numéro peut tout changer, accrochez vos cartons !",
  ],
  quine: [
    "Quine ! Première étape remportée !",
    "Et c'est la quine ! Bravo !",
    "Quine ! La première manche est gagnée !",
    "Voilà la quine ! On s'arrête là pour la première étape !",
    "Quine ! Quelqu'un vient de voler la vedette à tout le monde !",
    "Quine ! Les autres peuvent ranger leur sourire, pour l'instant !",
    "Et c'est la quine ! On applaudit, même les jaloux !",
  ],
  double: [
    "Double quine ! Deuxième étape remportée !",
    "Et de deux, double quine ! Bravo !",
    "Double quine ! Plus qu'une étape avant le carton plein !",
    "Voilà la double quine ! Le suspense monte !",
    "Double quine ! Il y en a un qui a mangé du lion ce soir !",
    "Double quine ! Les cartons des autres commencent à transpirer !",
    "Et de deux ! À ce rythme, il va falloir vérifier son carton deux fois !",
  ],
  carton: [
    "Carton plein ! Partie terminée, bravo !",
    "Et c'est le carton plein ! Quel champion !",
    "Carton plein ! Fin de la partie, félicitations !",
    "Il l'a fait, carton plein ! Bravo à tous !",
    "Carton plein ! Il peut rentrer chez lui en héros, enfin, il est déjà chez lui !",
    "Carton plein ! Les autres ont joué, lui a gagné, nuance !",
    "C'est le carton plein ! On range les jetons et on sort les félicitations !",
  ],
};

export function originalEventPhrases(
  category: OriginalVoiceEventCategory,
  voice: unknown = 'classique',
): string[] {
  const id = normalizeLotoVoiceId(voice);
  return id === 'classique'
    ? ORIGINAL_EVENT_PHRASES[category]
    : LOTO_VOICE_PHRASES[id]?.[category] || ORIGINAL_EVENT_PHRASES[category];
}

export function originalEventVoiceUrl(
  category: OriginalVoiceEventCategory,
  index: number,
  voice: unknown = 'classique',
): string {
  return lotoVoiceEventUrl(category, index, voice);
}

// Tirage aléatoire d'une phrase, jamais deux fois la même d'affilée
// dans la catégorie (lastIndex = phrase précédente, -1 au départ).
export function pickOriginalEventPhraseIndex(
  category: OriginalVoiceEventCategory,
  lastIndex = -1,
  rand: () => number = Math.random,
  voice: unknown = 'classique'
): number {
  const count = originalEventPhrases(category, voice).length;
  const candidates = Array.from({ length: count }, (_, i) => i).filter((i) => i !== lastIndex);
  return candidates[Math.min(candidates.length - 1, Math.floor(rand() * candidates.length))];
}

// Joueurs à un numéro de l'étape en cours : tamponner une seule case
// encore non sortie leur ferait franchir l'étape (quine, double quine
// ou carton plein). Pendant un arrêt d'étape, aucun suspense : l'état
// d'attente de l'étape suivante sera évalué à la relance.
export function originalSuspensePlayerIds(room: Room): string[] {
  if (!isNumberGameType(room.gameType) || room.phase !== 'music' || !room.bingo) return [];
  const bingo = room.bingo;
  if (bingo.stageStop) return [];
  const stage = bingo.originalStage || 1;
  const drawn = new Set(bingo.drawnNumbers || []);
  const ids: string[] = [];
  for (const playerId of Object.keys(bingo.grids || {})) {
    const cards = playerBingoCards(bingo, playerId);
    const waiting = cards.some((grid) => {
      if (!grid?.length || isCartonPlein(grid)) return false;
      const unstamped = grid
        .map((cell, index) => ({ cell, index }))
        .filter(({ cell }) => !cell.stamped && cell.kind === 'number' && !drawn.has(Number(cell.label)));
      if (stage >= 3) {
        return grid.filter((cell) => cell.kind !== 'empty' && !cell.stamped).length === 1 && unstamped.length === 1;
      }
      if (completedGameLines(room.gameType, grid, bingo.size) >= stage) return false;
      return unstamped.some(({ index }) => {
        const trial = grid.map((cell, i) => (i === index ? { ...cell, stamped: true } : cell));
        return completedGameLines(room.gameType, trial, bingo.size) >= stage;
      });
    });
    if (waiting) ids.push(playerId);
  }
  return ids;
}

// Catégorie d'annonce d'un arrêt d'étape : l'étape la plus haute
// franchie, une seule phrase même en cas de saut d'étape.
export function originalStageVoiceCategory(room: Room): OriginalVoiceEventCategory | null {
  if (!isNumberGameType(room.gameType) || !room.bingo?.stageStop) return null;
  if (room.phase !== 'music' && room.phase !== 'scores') return null;
  const highest = Math.max(...room.bingo.stageStop.completedStages);
  return highest >= 3 ? 'carton' : highest === 2 ? 'double' : 'quine';
}

export function originalNumberVoiceUrl(n: number, voice: unknown = 'classique'): string {
  return lotoVoiceNumberUrl(n, voice);
}

export type { LotoVoiceId };

export interface OriginalVoiceEvent {
  key: string;
  number: number;
  kind: 'first';
  delayMs: number;
}

// Annonce vocale encore à jouer pour le tirage courant, calculée depuis
// l'horloge serveur (musicStartedAt, décalée par les pauses). Une seule
// annonce par numéro, à sa sortie, sans répétition. Aucune annonce
// pendant une pause, un arrêt d'étape, une déconnexion hôte ou si l'hôte a
// coupé le son. Une arrivée tardive sur l'écran ne rejoue pas l'annonce.
export function planOriginalVoiceEvents(
  room: Room,
  roomCode: string,
  now: number,
  played: ReadonlySet<string> = new Set()
): OriginalVoiceEvent[] {
  if (!isNumberGameType(room.gameType) || room.phase !== 'music') return [];
  const bingo = room.bingo;
  const n = bingo?.currentNumber;
  if (!bingo || n == null || n < 1 || n > numberGameMax(room.gameType)) return [];
  if (bingo.voiceEnabled === false) return [];
  if (room.pausedAt || bingo.autoPaused || bingo.stageStop) return [];
  // Garde anti-état périmé : « Tirer maintenant » met d'abord l'écran à
  // jour de façon optimiste (currentQ + 1, horloge relancée) alors que
  // bingo.currentNumber contient encore le numéro précédent, en attendant
  // la réponse du serveur qui tire le nouveau. Sans cette garde, l'ancien
  // numéro était ré-annoncé sous une nouvelle clé, en même temps que le
  // nouveau. On n'annonce que si le tirage est cohérent : le numéro
  // courant est le dernier tiré et leur nombre correspond à la manche.
  const drawn = bingo.drawnNumbers || [];
  if (drawn.length !== room.currentQ + 1 || drawn[drawn.length - 1] !== n) return [];
  if (!room.musicStartedAt) return [];
  const elapsed = now - room.musicStartedAt;
  const key = `${roomCode}:${room.currentQ}:${n}:first`;
  const graceMs = room.currentQ === 0
    ? ORIGINAL_VOICE_FIRST_DRAW_GRACE_MS
    : ORIGINAL_VOICE_FIRST_GRACE_MS;
  if (!played.has(key) && elapsed <= graceMs) {
    return [{ key, number: n, kind: 'first', delayMs: Math.max(0, -elapsed) }];
  }
  return [];
}

// Lecteur vocal à lecture unique : une seule annonce à la fois, côté hôte
// comme côté TV. Toute nouvelle annonce interrompt proprement la
// précédente (pause + retour au début), et une lecture remplacée ne peut
// ni signaler un blocage autoplay ni être rejouée après coup.
export interface OriginalVoiceAudioLike {
  preload: string;
  currentTime: number;
  src?: string;
  volume?: number;
  onended?: ((...args: never[]) => void) | null;
  onerror?: ((...args: never[]) => void) | null;
  error?: unknown;
  load?: () => void;
  play(): Promise<void>;
  pause(): void;
}

export type OriginalVoicePlayResult = 'played' | 'blocked' | 'superseded' | 'error';

export class OriginalVoicePlayer {
  private audio: OriginalVoiceAudioLike | null = null;
  private unlocked = false;
  private generation = 0;
  private endedResolve: (() => void) | null = null;
  private endedPromise: Promise<void> = Promise.resolve();

  constructor(
    private createAudio: (url: string) => OriginalVoiceAudioLike = (url) => new Audio(url)
  ) {}

  get isUnlocked(): boolean {
    return this.unlocked;
  }

  private ensureAudio(url: string): OriginalVoiceAudioLike {
    if (!this.audio) this.audio = this.createAudio(url);
    return this.audio;
  }

  // À appeler pendant un vrai geste (toucher le téléphone, démarrer la
  // partie, basculer le bouton Voix). Le même élément audio est ensuite
  // réutilisé pour tous les numéros : créer un nouvel Audio à chaque
  // tirage faisait rebloquer Chrome Android malgré la voix activée.
  async unlock(): Promise<boolean> {
    if (this.unlocked) return true;
    const audio = this.ensureAudio(originalNumberVoiceUrl(1));
    const generation = this.generation;
    try {
      audio.volume = 0;
      await audio.play();
      if (generation !== this.generation) return this.unlocked;
      audio.pause();
      try { audio.currentTime = 0; } catch { /* flux déjà fermé */ }
      audio.volume = 1;
      this.unlocked = true;
      return true;
    } catch {
      audio.volume = 1;
      return false;
    }
  }

  stop(): void {
    this.generation += 1;
    this.endedResolve?.();
    this.endedResolve = null;
    if (this.audio) {
      this.audio.pause();
      try { this.audio.currentTime = 0; } catch { /* flux déjà fermé */ }
      // Ne pas jeter l'élément : c'est lui qui porte le déverrouillage
      // audio accordé par le navigateur pendant le geste de l'hôte.
    }
  }

  async play(number: number, voice: unknown = 'classique'): Promise<OriginalVoicePlayResult> {
    return this.playUrl(originalNumberVoiceUrl(number, voice), originalNumberVoiceUrl(number));
  }

  async playUrl(url: string, fallbackUrl?: string): Promise<OriginalVoicePlayResult> {
    this.stop();
    const generation = this.generation;
    const audio = this.ensureAudio(url);
    this.endedPromise = new Promise<void>((resolve) => { this.endedResolve = resolve; });
    audio.preload = 'auto';
    audio.volume = 1;
    if (audio.src !== undefined && !audio.src.endsWith(url)) {
      audio.src = url;
      audio.load?.();
    }
    audio.onerror = () => {
      if (generation === this.generation) {
        this.endedResolve?.();
        this.endedResolve = null;
      }
    };
    audio.onended = () => {
      if (generation === this.generation) {
        this.endedResolve?.();
        this.endedResolve = null;
      }
    };
    try {
      await audio.play();
      if (generation !== this.generation) return 'superseded';
      if ((audio as OriginalVoiceAudioLike).error) throw new Error('audio-error');
      this.unlocked = true;
      return 'played';
    } catch (error) {
      if (generation !== this.generation) return 'superseded';
      const name = (error as { name?: string } | null)?.name;
      if (fallbackUrl && fallbackUrl !== url && name !== 'NotAllowedError') {
        return this.playUrl(fallbackUrl);
      }
      if (name === 'NotAllowedError') {
        this.unlocked = false;
        return 'blocked';
      }
      return 'error';
    }
  }

  // Joue une annonce et attend sa fin (ou son interruption) : permet
  // d'enchaîner numéro puis suspense sans jamais superposer deux voix.
  async playUrlAndWait(url: string, fallbackUrl?: string): Promise<OriginalVoicePlayResult> {
    const result = await this.playUrl(url, fallbackUrl);
    if (result !== 'played') return result;
    await this.endedPromise;
    return result;
  }
}
