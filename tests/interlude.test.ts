import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import {
  buildInterludeContext,
  isInterludeEligible,
  shouldShowInterlude,
} from '../src/lib/interlude';
import { buildCommentPrompt, defaultStudioConfig } from '../src/lib/aiStudio';
import {
  advanceBingoDraw,
  applyBingoReveal,
  claimInterludeComment,
  initBingoState,
  publishInterludeComment,
  recordBingoTap,
} from '../src/server/game';
import { GameType, Question, Room } from '../src/types';

function makePool(n: number): Question[] {
  return Array.from({ length: n }, (_, i) => ({
    id: i,
    url: `https://www.deezer.com/track/${1000 + i}`,
    title: `Titre ${i}`,
    choices: [`Artiste ${i}`, 'Faux 1', 'Faux 2', 'Faux 3'],
    answer: 0,
  }));
}

function makeRoom(gameType: GameType, poolSize: number): Room {
  return {
    title: 'Test interlude',
    gameType,
    hostPlays: true,
    questions: makePool(poolSize),
    phase: 'music',
    currentQ: 0,
    players: {
      p1: { id: 'p1', name: 'Léa', avatar: 'a' },
      p2: { id: 'p2', name: 'Hugo', avatar: 'a' },
    },
    answers: {},
    scores: {},
    musicStartedAt: Date.now(),
    createdAt: Date.now(),
  };
}

describe('interlude IA — éligibilité et rythme', () => {
  test('bingos musicaux et Blind Test éligibles, Original et anciens arcade exclus', () => {
    for (const g of ['blindtest', 'bingo_classique', 'bingo_express', 'bingo_defi']) {
      expect(isInterludeEligible(g)).toBe(true);
    }
    for (const g of ['catch', 'frenzy', 'memory', 'reflex', 'bingo_original']) {
      expect(isInterludeEligible(g)).toBe(false);
    }
  });

  test('fréquence respectée : défaut 3, fréquence 1 = chaque manche', () => {
    const base = { gameType: 'bingo_classique' as GameType, totalRounds: 40, enabled: true };
    expect(shouldShowInterlude({ ...base, currentQ: 0, freq: 3 })).toBe(false);
    expect(shouldShowInterlude({ ...base, currentQ: 1, freq: 3 })).toBe(false);
    expect(shouldShowInterlude({ ...base, currentQ: 2, freq: 3 })).toBe(true);
    expect(shouldShowInterlude({ ...base, currentQ: 5, freq: 3 })).toBe(true);
    expect(shouldShowInterlude({ ...base, currentQ: 0, freq: 1 })).toBe(true);
    expect(shouldShowInterlude({ ...base, currentQ: 7, freq: 1 })).toBe(true);
    for (const g of ['bingo_express', 'bingo_defi', 'blindtest'] as GameType[]) {
      expect(shouldShowInterlude({ gameType: g, currentQ: 2, totalRounds: 40, enabled: true, freq: 3 })).toBe(true);
    }
  });

  test('pas d’interlude après la dernière manche, ni si désactivé', () => {
    expect(shouldShowInterlude({
      gameType: 'bingo_original', currentQ: 74, totalRounds: 75, enabled: true, freq: 1,
    })).toBe(false);
    expect(shouldShowInterlude({
      gameType: 'bingo_classique', currentQ: 39, totalRounds: 40, enabled: true, freq: 1,
    })).toBe(false);
    expect(shouldShowInterlude({
      gameType: 'bingo_defi', currentQ: 2, totalRounds: 40, enabled: false, freq: 3,
    })).toBe(false);
    expect(shouldShowInterlude({
      gameType: 'catch', currentQ: 0, totalRounds: 5, enabled: true, freq: 1,
    })).toBe(false);
  });

  test('App ne contient plus l’exclusion bingo', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    expect(app).not.toContain('!isBingoType(room.gameType)) {');
    expect(app).toContain('shouldShowInterlude');
    expect(app).toContain('buildInterludeContext');
  });
});

describe('interlude IA — contexte bingo', () => {
  test('bingo musical : titre + artiste, tamponnés juste, annonces, suspense', () => {
    const room = makeRoom('bingo_classique', 40);
    initBingoState(room);
    // Léa tamponne juste (case du titre 0 si présente, sinon tentative forcée)
    room.bingo!.attempts['0'] = {
      p1: { cellId: 'x', ts: Date.now(), correct: true, points: 10 },
      p2: { cellId: 'y', ts: Date.now(), correct: false, points: 0 },
    };
    room.bingo!.announcements.push({ round: 0, playerId: 'p1', kind: 'quine', points: 100, ts: Date.now() });
    // Hugo à une case d'une ligne : tamponner toute la première ligne sauf une
    const grid = room.bingo!.grids.p2;
    grid.slice(0, 3).forEach((c) => { c.stamped = true; });

    const ctx = buildInterludeContext(room, 0);
    expect(ctx.answerLabel).toBe('Titre 0 — Artiste 0');
    expect(ctx.answeredCorrectly).toEqual(['Léa']);
    expect(ctx.announcements).toContain('QUINE');
    expect(ctx.announcements).toContain('Léa');
    expect(ctx.suspense).toContain('Hugo');
    expect(ctx.context).toContain('Événements de la manche');
    expect(ctx.fallbackComment).toContain('QUINE');
    // Aucun indice sur la manche suivante
    expect(ctx.context).not.toContain('Titre 1');
    expect(ctx.answerLabel).not.toContain('Titre 1');
  });

  test('Bingo Original : numéro tiré, aucune musique, secours adapté', () => {
    const room = makeRoom('bingo_original', 75);
    room.questions = room.questions.map((q, i) => ({ ...q, title: '', choices: ['★', '★'], answer: 0, id: `draw-${i}` }));
    initBingoState(room);
    advanceBingoDraw(room);
    const drawn = room.bingo!.currentNumber!;
    room.bingo!.attempts['0'] = {
      p1: { cellId: 'x', ts: Date.now(), correct: true, points: 10 },
    };
    const ctx = buildInterludeContext(room, 0);
    expect(ctx.answerLabel).toBe(`le ${drawn}`);
    expect(ctx.answeredCorrectly).toEqual(['Léa']);
    expect(ctx.context).toContain('jamais de musique');
    expect(ctx.fallbackComment).toContain(`le ${drawn}`);
    expect(ctx.fallbackComment).toContain('tamponné');
  });

  test('contexte injecté dans le prompt Studio IA, même template avancé sans variables', () => {
    const config = defaultStudioConfig('bingo_defi');
    config.templates.interlude = 'Commente la manche {round}, réponse {answer}.';
    const built = buildCommentPrompt('bingo_defi', 'interlude', config, {
      seed: 'x', round: 3, answer: 'Titre — Artiste', correct: 1, total: 2,
      found: 'Léa', scores: 'Léa 100pts', leader: 'Léa', loser: 'Hugo',
      announcements: '🎭 Défi flash validé pour Léa (+50 pts)',
      suspense: 'Hugo (plus qu’une case pour une ligne)',
      context: 'Événements de la manche : 🎭 Défi flash validé pour Léa (+50 pts).\nSuspense : Hugo à une case.',
    });
    expect(built.prompt).toContain('Contexte de la manche');
    expect(built.prompt).toContain('Défi flash');
    // Style du jeu toujours appliqué
    expect(built.styleUsed?.id).toBe('drole');
  });
});

describe('interlude IA — verrou anti-double génération', () => {
  test('un seul onglet génère, premier publié gagne, verrou expiré reprenable', () => {
    const room = makeRoom('bingo_classique', 40);
    room.phase = 'interlude';
    room.interludeRound = 2;
    room.interludeComment = null;
    const now = Date.now();
    expect(claimInterludeComment(room, 2, 'onglet-a', now)).toBe(true);
    expect(claimInterludeComment(room, 2, 'onglet-b', now + 1000)).toBe(false);
    expect(publishInterludeComment(room, 2, 'onglet-b', 'volé', '😈', now + 2000)).toBe(false);
    expect(publishInterludeComment(room, 2, 'onglet-a', 'Belle manche !', '🎱', now + 3000)).toBe(true);
    expect(room.interludeComment?.comment).toBe('Belle manche !');
    expect(claimInterludeComment(room, 2, 'onglet-b', now + 4000)).toBe(false);
    expect(publishInterludeComment(room, 2, 'onglet-b', 'trop tard', '😈', now + 5000)).toBe(false);

    // Onglet fermé en pleine génération : reprise après 30 s
    const room2 = makeRoom('bingo_express', 25);
    room2.phase = 'interlude';
    room2.interludeRound = 0;
    expect(claimInterludeComment(room2, 0, 'onglet-a', now)).toBe(true);
    expect(claimInterludeComment(room2, 0, 'onglet-b', now + 31000)).toBe(true);
  });
});

describe('interlude IA — transition reveal -> interlude -> music', () => {
  test('Original : aucun interlude, tampon immédiat, points une seule fois', () => {
    const room = makeRoom('bingo_original', 75);
    room.questions = room.questions.map((q, i) => ({ ...q, title: '', choices: ['★', '★'], answer: 0, id: `draw-${i}` }));
    initBingoState(room);
    const cell = room.bingo!.grids.p1.find((c) => c.kind === 'number')!;
    const n = room.bingoInternal!.cellNumber!.p1[cell.id];
    room.bingoInternal!.drawOrder = [n, ...room.bingoInternal!.drawOrder!.filter((x) => x !== n)];
    room.currentQ = 0;
    room.musicStartedAt = Date.now();
    advanceBingoDraw(room);
    expect(room.bingo!.drawnNumbers).toEqual([n]);
    expect(recordBingoTap(room, 'p1', cell.id, Date.now())).toMatchObject({ ok: true, stamped: true, points: 20, speedBonus: 10 });
    expect(room.scores!.p1).toBe(20);
    expect(cell.stamped).toBe(true);
    // Pas de révélation ni d'interlude en Original, même rejoués
    applyBingoReveal(room, 0);
    expect(room.scores!.p1).toBe(20);
    expect(shouldShowInterlude({ gameType: 'bingo_original', currentQ: 2, totalRounds: 75, enabled: true, freq: 1 })).toBe(false);
    expect(isInterludeEligible('bingo_original')).toBe(false);
  });

  test('bingo musical : interlude ne réapplique ni tampons ni points', () => {
    const room = makeRoom('bingo_classique', 40);
    initBingoState(room);
    room.bingo!.attempts['0'] = {
      p1: { cellId: room.bingo!.grids.p1[0].id, ts: Date.now() },
    };
    room.bingoInternal!.attemptCorrect['0'] = { p1: true };
    room.phase = 'reveal';
    applyBingoReveal(room, 0);
    const scoreAfterReveal = room.scores!.p1;
    expect(scoreAfterReveal).toBeGreaterThanOrEqual(10);
    room.phase = 'interlude';
    room.interludeRound = 0;
    applyBingoReveal(room, 0);
    expect(room.scores!.p1).toBe(scoreAfterReveal);
    room.phase = 'music';
    room.currentQ = 1;
    advanceBingoDraw(room); // no-op hors Original
    expect(room.scores!.p1).toBe(scoreAfterReveal);
  });
});
