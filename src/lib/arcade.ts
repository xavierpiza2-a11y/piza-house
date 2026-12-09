// Mini-jeux arcade : schedules déterministes partagés client/serveur.
// Le serveur génère la graine, les deux côtés dérivent le même déroulé,
// et le serveur valide chaque événement contre ce schedule (anti-triche).
import { GameType } from '../types';

export const ARCADE_TYPES: GameType[] = ['catch', 'frenzy', 'memory', 'reflex'];
export const isArcadeType = (t?: string): boolean => !!t && (ARCADE_TYPES as string[]).includes(t);

export const ARCADE_ROUNDS: Record<string, number> = { catch: 1, frenzy: 1, memory: 5, reflex: 5 };
export const ARCADE_DURATION_MS: Record<string, number> = {
  catch: 30000,
  frenzy: 30000,
  memory: 45000,
  reflex: 9000,
};

// RNG déterministe (mulberry32)
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ArcadeItem {
  id: string;
  atMs: number;      // apparition (relatif au début de manche)
  lifeMs: number;    // durée de vie / chute
  x: number;         // 0..1 position horizontale
  y: number;         // 0..1 position verticale (frenzy)
  kind: 'normal' | 'gold' | 'bomb' | 'rotten';
  emoji: string;
  points: number;
}

const CATCH_EMOJIS = ['🍕', '🍅', '🧀', '🍄', '🫒', '🌶️', '🧅', '🥓'];
const FRENZY_EMOJIS = ['🍕', '🍕', '🍕', '🧀', '🍅'];

// Pizza Catch : ingrédients qui tombent, bombes à éviter, dorés x3
export function catchSchedule(seed: number): ArcadeItem[] {
  const r = rng(seed);
  const items: ArcadeItem[] = [];
  let t = 600;
  let i = 0;
  while (t < 28500) {
    const roll = r();
    const kind = roll < 0.14 ? 'bomb' : roll < 0.24 ? 'gold' : 'normal';
    items.push({
      id: `c${i++}`,
      atMs: Math.round(t),
      lifeMs: Math.round(2100 - Math.min(900, t / 40) + r() * 500),
      x: 0.08 + r() * 0.84,
      y: 0,
      kind,
      emoji: kind === 'bomb' ? '💣' : kind === 'gold' ? '⭐' : CATCH_EMOJIS[Math.floor(r() * CATCH_EMOJIS.length)],
      points: kind === 'bomb' ? -150 : kind === 'gold' ? 300 : 100,
    });
    t += 620 - Math.min(260, t / 130) + r() * 260;
  }
  return items;
}

// Frénésie Pizza : cibles éphémères à taper, dorées x3, moisies pénalité
export function frenzySchedule(seed: number): ArcadeItem[] {
  const r = rng(seed ^ 0x9e3779b9);
  const items: ArcadeItem[] = [];
  let t = 500;
  let i = 0;
  while (t < 28800) {
    const roll = r();
    const kind = roll < 0.16 ? 'rotten' : roll < 0.3 ? 'gold' : 'normal';
    items.push({
      id: `f${i++}`,
      atMs: Math.round(t),
      lifeMs: Math.round(1250 - Math.min(450, t / 70) + r() * 350),
      x: 0.1 + r() * 0.8,
      y: 0.1 + r() * 0.78,
      kind,
      emoji: kind === 'rotten' ? '🤢' : kind === 'gold' ? '🌟' : FRENZY_EMOJIS[Math.floor(r() * FRENZY_EMOJIS.length)],
      points: kind === 'rotten' ? -120 : kind === 'gold' ? 300 : 100,
    });
    t += 560 - Math.min(220, t / 150) + r() * 240;
  }
  return items;
}

export const MEMORY_INGREDIENTS = ['🍅', '🧀', '🍄', '🫒', '🌶️', '🧅'];

// Mémoire du Chef : séquence de la manche (3 + manche éléments)
export function memorySequence(seed: number, round: number): number[] {
  const r = rng(seed ^ (0x51ed * (round + 1)));
  const len = 3 + round;
  return Array.from({ length: len }, () => Math.floor(r() * MEMORY_INGREDIENTS.length));
}

// Réflexe Éclair : délai avant le vert (ms) pour la manche
export function reflexDelayMs(seed: number, round: number): number {
  const r = rng(seed ^ (0x2545 * (round + 1)));
  return Math.round(1800 + r() * 3800);
}

export function arcadeSchedule(gameType: GameType, seed: number): ArcadeItem[] {
  if (gameType === 'catch') return catchSchedule(seed);
  if (gameType === 'frenzy') return frenzySchedule(seed);
  return [];
}

export const ARCADE_MAX_POINTS: Record<string, number> = {
  catch: 9000,
  frenzy: 9000,
  memory: 5000,
  reflex: 5000,
};
