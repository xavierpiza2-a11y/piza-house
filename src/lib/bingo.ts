// Moteur bingo musical partagé (client + serveur).
// Le serveur génère les grilles et valide tout ; le client ne fait qu'afficher
// l'état public et envoyer la case tapée (une tentative par manche).
import { BingoCell, BingoGameType, Question } from '../types';

export interface BingoPreset {
  gameType: BingoGameType;
  kind: 'music' | 'numbers';
  size: number; // grille size × size
  poolSize: number; // nombre de titres joués (extraits)
  freeCenter: boolean;
  categoryCells: number; // cases catégories (Bingo Défi)
  timer: number; // secondes par extrait
  desc: string;
}

export const BINGO_PRESETS: Record<BingoGameType, BingoPreset> = {
  bingo_express: {
    gameType: 'bingo_express', kind: 'music', size: 3, poolSize: 25, freeCenter: false,
    categoryCells: 0, timer: 30,
    desc: 'Grille 3×3, 25 titres. Parties de 3 à 4 minutes, parfait pour les enfants et les revanches.',
  },
  bingo_classique: {
    gameType: 'bingo_classique', kind: 'music', size: 4, poolSize: 40, freeCenter: false,
    categoryCells: 0, timer: 30,
    desc: 'Grille 4×4, 40 titres. Quine, double ligne, puis carton plein : le format soirée.',
  },
  bingo_defi: {
    gameType: 'bingo_defi', kind: 'music', size: 4, poolSize: 40, freeCenter: false,
    categoryCells: 4, timer: 30,
    desc: 'Grille 4×4 avec cases catégories et défis flash (chanter, danser, mimer) validés par l\'hôte.',
  },
  bingo_original: {
    // PAS musical : numéros classiques uniquement, tirage serveur sans doublon.
    gameType: 'bingo_original', kind: 'numbers', size: 5, poolSize: 75, freeCenter: true,
    categoryCells: 0, timer: 10,
    desc: 'Le bingo original : grille 5×5 B-I-N-G-O, numéros 1 à 75 tirés par l\'hôte, centre libre. Aucune musique, que des numéros !',
  },
};

// Format du Bingo Original, isolé ici pour basculer facilement si Xavier
// demande un autre format (ex. 1-90 : changer max + plages de colonnes,
// le reste du moteur suit).
export const BINGO_ORIGINAL_FORMAT = {
  letters: ['B', 'I', 'N', 'G', 'O'],
  max: 75,
  columns: [
    [1, 15],
    [16, 30],
    [31, 45],
    [46, 60],
    [61, 75],
  ] as [number, number][],
};

// Bingo Original : cadence réglable par l'hôte pendant la partie.
// 5 s minimum pour laisser finir l'annonce vocale avec expression.
export const ORIGINAL_DRAW_INTERVAL_DEFAULT_SEC = 10;
export const ORIGINAL_DRAW_INTERVAL_MIN_SEC = 5;
export const ORIGINAL_DRAW_INTERVAL_MAX_SEC = 20;
export function normalizeOriginalDrawIntervalSec(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return ORIGINAL_DRAW_INTERVAL_DEFAULT_SEC;
  return Math.min(
    ORIGINAL_DRAW_INTERVAL_MAX_SEC,
    Math.max(ORIGINAL_DRAW_INTERVAL_MIN_SEC, Math.round(value))
  );
}
export function originalDrawIntervalSec(room?: { originalDrawIntervalSec?: number } | null): number {
  return normalizeOriginalDrawIntervalSec(room?.originalDrawIntervalSec);
}

export const BINGO_POINTS = { cell: 10, quine: 100, double: 200, carton: 300, challenge: 50 };

// Bonus unique pour le premier joueur de la partie à franchir chaque
// étape, en plus du bonus d'étape normal touché par tous les suivants.
export const BINGO_FIRST_BONUS = { quine: 50, double: 100, carton: 150 } as const;
export type BingoMilestoneKind = keyof typeof BINGO_FIRST_BONUS;

// Bonus rapidité d'une case correcte : 0 à 10 pts, décroissance
// régulière sur la fenêtre de réponse. Exemples sur 30 s : 1 s -> +10,
// 5 s -> +8, 10 s -> +7, 20 s -> +3, 30 s et au-delà -> +0.
export function bingoSpeedBonus(elapsedMs: number, windowSec: number): number {
  if (!Number.isFinite(elapsedMs) || !Number.isFinite(windowSec) || windowSec <= 0) return 0;
  const ratio = Math.max(0, Math.min(1, elapsedMs / (windowSec * 1000)));
  return Math.round(10 * (1 - ratio));
}

// Bingo Original en 3 étapes avec arrêts (demande Xavier, 16 décembre 2026)
export const ORIGINAL_STAGES = [
  { stage: 1, kind: 'quine', label: 'Quine', emoji: '🎱', points: BINGO_POINTS.quine },
  { stage: 2, kind: 'double', label: 'Double quine', emoji: '🎱🎱', points: BINGO_POINTS.double },
  { stage: 3, kind: 'carton', label: 'Carton plein', emoji: '🏆', points: BINGO_POINTS.carton },
] as const;

export function originalStageLabel(stage: number): string {
  return ORIGINAL_STAGES.find((s) => s.stage === stage)?.label || 'Quine';
}

// Rangée des derniers numéros tirés (Bingo Original) : les `count` plus
// récents, du plus ancien au plus récent. À chaque nouveau tirage, le plus
// ancien sort de la rangée.
export function recentDrawnNumbers(drawnNumbers: number[] = [], count = 4): number[] {
  if (count <= 0) return [];
  return drawnNumbers.slice(-count);
}

export const BINGO_CHALLENGES = [
  '🎤 Chante le refrain à pleins poumons !',
  '💃 Danse comme si personne ne regardait !',
  '🎭 Mime l\'artiste ou le titre !',
  '🎸 Air-guitar ou air-batterie endiablé !',
  '👏 Fais applaudir toute la table en rythme !',
];

export function bingoChallengeForRound(round: number): string | null {
  // Défi flash toutes les 5 manches (à la révélation)
  if ((round + 1) % 5 !== 0) return null;
  return BINGO_CHALLENGES[Math.floor(round / 5) % BINGO_CHALLENGES.length];
}

// ── Lignes gagnantes ──
export function bingoLines(size: number): number[][] {
  const lines: number[][] = [];
  for (let r = 0; r < size; r++) lines.push(Array.from({ length: size }, (_, c) => r * size + c));
  for (let c = 0; c < size; c++) lines.push(Array.from({ length: size }, (_, r) => r * size + c));
  lines.push(Array.from({ length: size }, (_, i) => i * size + i));
  lines.push(Array.from({ length: size }, (_, i) => i * size + (size - 1 - i)));
  return lines;
}

export function completedLines(cells: BingoCell[], size: number): number {
  return bingoLines(size).filter((line) => line.every((i) => cells[i]?.stamped)).length;
}

export function isCartonPlein(cells: BingoCell[]): boolean {
  return cells.length > 0 && cells.every((c) => c.stamped);
}

// Suspense : joueurs à une case d'une ligne (ou du carton plein)
export function missingOne(cells: BingoCell[], size: number): 'ligne' | 'carton' | null {
  if (isCartonPlein(cells)) return null;
  const unstamped = cells.filter((c) => !c.stamped).length;
  if (unstamped === 1) return 'carton';
  const nearLine = bingoLines(size).some(
    (line) => line.filter((i) => !cells[i]?.stamped).length === 1
  );
  return nearLine ? 'ligne' : null;
}

// ── Catégories du Bingo Défi ──
// Honnêteté des données : les packs actuels n'ont ni décennie, ni genre,
// ni métadonnées film/duo. On ne fabrique donc aucune catégorie invérifiable.
// Les seules catégories proposées sont déductibles de façon certaine du
// titre et de la réponse affichée (choices[answer]) du titre joué.
export interface BingoCategory {
  id: string;
  label: string;
  test: (q: Question) => boolean;
}

const answerOf = (q: Question) => (q.choices[q.answer] || '').trim();
const titleOf = (q: Question) => (q.title || '').trim();

export const BINGO_CATEGORIES: BingoCategory[] = [
  {
    id: 'duo',
    label: '🤝 Duo / featuring',
    test: (q) => /(&|feat\.?|ft\.?|avec|\bx\b)/i.test(answerOf(q)),
  },
  {
    id: 'number',
    label: '🔢 Titre avec un chiffre',
    test: (q) => /\d/.test(titleOf(q)),
  },
  {
    id: 'one-word',
    label: '☝️ Titre en un seul mot',
    test: (q) => titleOf(q).length > 0 && !/\s/.test(titleOf(q)),
  },
  {
    id: 'long-title',
    label: '📏 Titre de 4 mots ou plus',
    test: (q) => titleOf(q).split(/\s+/).filter(Boolean).length >= 4,
  },
  {
    id: 'initial-a-m',
    label: '🔤 Artiste / réponse de A à M',
    test: (q) => /^[a-mà-ÿ]/i.test(answerOf(q).normalize('NFD').replace(/[̀-ͯ]/g, '')),
  },
  {
    id: 'initial-n-z',
    label: '🔤 Artiste / réponse de N à Z',
    test: (q) => /^[n-z]/i.test(answerOf(q).normalize('NFD').replace(/[̀-ͯ]/g, '')),
  },
  {
    id: 'question-title',
    label: '❓ Titre avec un point d\'interrogation',
    test: (q) => titleOf(q).includes('?'),
  },
  {
    id: 'love',
    label: '❤️ « Love » ou « Amour » dans le titre',
    test: (q) => /\b(love|amour)\b/i.test(titleOf(q)),
  },
];

export function categoryById(id: string): BingoCategory | undefined {
  return BINGO_CATEGORIES.find((c) => c.id === id);
}

// Catégories utilisables pour un pool : assez de titres qui matchent pour
// que la case soit jouable, mais pas tellement qu'elle soit automatique.
export function usableCategories(pool: Question[]): BingoCategory[] {
  return BINGO_CATEGORIES.filter((cat) => {
    const n = pool.filter((q) => cat.test(q)).length;
    return n >= 3 && n <= Math.ceil(pool.length / 2);
  });
}

// ── Génération de grille ──
export interface GeneratedGrid {
  cells: BingoCell[];
  cellQuestion: Record<string, number>; // interne serveur
  cellCategory: Record<string, string>; // interne serveur
}

function shuffle<T>(arr: T[], rand: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function cellLabel(q: Question): { label: string; sublabel?: string } {
  // Règle Xavier : pour Disney / films / génériques, la réponse affichée
  // (choices[answer]) est le titre du film/série — on l'affiche en sous-libellé,
  // le titre de la chanson reste le libellé principal de la case.
  const answer = answerOf(q);
  if (titleOf(q)) return { label: titleOf(q), sublabel: answer || undefined };
  return { label: answer || '🎵 Titre mystère' };
}

export function generateGrid(
  preset: BingoPreset,
  pool: Question[],
  rand: () => number = Math.random,
  idPrefix = 'c'
): GeneratedGrid {
  const total = preset.size * preset.size;
  const center = preset.freeCenter ? Math.floor(total / 2) : -1;
  const categoryCount = Math.min(preset.categoryCells, total - 1);
  const trackCount = total - categoryCount - (preset.freeCenter ? 1 : 0);

  if (pool.length < trackCount) {
    throw new Error(`Pool trop petit : ${pool.length} titres pour ${trackCount} cases.`);
  }

  const categories = shuffle(usableCategories(pool), rand).slice(0, categoryCount);
  // Si le pool ne permet pas assez de catégories vérifiables, on complète
  // par des cases titres plutôt que d'inventer des catégories fausses.
  const realCategoryCount = categories.length;
  const realTrackCount = total - realCategoryCount - (preset.freeCenter ? 1 : 0);
  const trackIndexes = shuffle(pool.map((_, i) => i), rand).slice(0, realTrackCount);

  type Slot =
    | { kind: 'track'; questionIndex: number }
    | { kind: 'category'; categoryId: string; label: string }
    | { kind: 'free' };
  const slots: Slot[] = shuffle(
    [
      ...trackIndexes.map((questionIndex): Slot => ({ kind: 'track', questionIndex })),
      ...categories.map((c): Slot => ({ kind: 'category', categoryId: c.id, label: c.label })),
    ],
    rand
  );
  if (preset.freeCenter) slots.splice(center, 0, { kind: 'free' });

  const cells: BingoCell[] = [];
  const cellQuestion: Record<string, number> = {};
  const cellCategory: Record<string, string> = {};
  slots.forEach((slot, i) => {
    const id = `${idPrefix}${i}`;
    if (slot.kind === 'free') {
      cells.push({ id, kind: 'free', label: '⭐ Piza', stamped: true });
    } else if (slot.kind === 'category') {
      cells.push({ id, kind: 'category', label: slot.label, sublabel: 'Catégorie', stamped: false });
      cellCategory[id] = slot.categoryId;
    } else {
      const { label, sublabel } = cellLabel(pool[slot.questionIndex]);
      cells.push({ id, kind: 'track', label, sublabel, stamped: false });
      cellQuestion[id] = slot.questionIndex;
    }
  });
  return { cells, cellQuestion, cellCategory };
}

export function gridSignature(cells: BingoCell[]): string {
  return cells.map((c) => `${c.kind}:${c.label}`).join('|');
}

// Le titre joué correspond-il à cette case ? (validation serveur uniquement)
export function cellMatchesQuestion(
  cellId: string,
  questionIndex: number,
  pool: Question[],
  cellQuestion: Record<string, number>,
  cellCategory: Record<string, string>
): boolean {
  if (cellQuestion[cellId] !== undefined) return cellQuestion[cellId] === questionIndex;
  const catId = cellCategory[cellId];
  if (catId) {
    const cat = categoryById(catId);
    const q = pool[questionIndex];
    return !!cat && !!q && cat.test(q);
  }
  return false;
}

// Normalisation pour dédupliquer un pool (même titre + même réponse)
export function poolKey(q: Question): string {
  const norm = (s: string) =>
    (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  return `${norm(q.title)}|${norm(answerOf(q))}`;
}

export function dedupePool(questions: Question[]): Question[] {
  const seen = new Set<string>();
  return questions.filter((q) => {
    const key = poolKey(q);
    if (!key.replace('|', '') || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// ── Bingo Original : grille de numéros B-I-N-G-O ──
// Uniquement des numéros dans les cases, centre libre, grille unique par joueur.
export interface GeneratedNumberGrid {
  cells: BingoCell[];
  cellNumber: Record<string, number>; // interne serveur
}

export function generateNumberGrid(
  rand: () => number = Math.random,
  idPrefix = 'n'
): GeneratedNumberGrid {
  const { columns } = BINGO_ORIGINAL_FORMAT;
  const size = columns.length;
  const center = Math.floor((size * size) / 2);
  // Une colonne = 5 numéros tirés dans sa plage, ordre aléatoire dans la colonne
  const byColumn = columns.map(([lo, hi]) => {
    const range = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
    return shuffle(range, rand).slice(0, size);
  });
  const cells: BingoCell[] = [];
  const cellNumber: Record<string, number> = {};
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const i = r * size + c;
      const id = `${idPrefix}${i}`;
      if (i === center) {
        cells.push({ id, kind: 'free', label: '★', stamped: true });
      } else {
        const n = byColumn[c][r];
        cells.push({ id, kind: 'number', label: String(n), stamped: false });
        cellNumber[id] = n;
      }
    }
  }
  return { cells, cellNumber };
}

// Ordre de tirage complet, généré et gardé côté serveur (sans doublon)
export function generateDrawOrder(rand: () => number = Math.random): number[] {
  return shuffle(
    Array.from({ length: BINGO_ORIGINAL_FORMAT.max }, (_, i) => i + 1),
    rand
  );
}
