import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import { bestBingoCard, gridSignature, lotoCardsPerPlayer, missingOneCards, normalizeLotoCardsPerPlayer, playerBingoCards } from '../src/lib/bingo';
import { ensureBingoGrid, initBingoState, recordBingoTap, resumeOriginalStage, setLotoCardsPerPlayer } from '../src/server/game';
import { Question, Room } from '../src/types';

function makeRoom(cards = 3, phase: Room['phase'] = 'lobby'): Room {
  const questions: Question[] = Array.from({ length: 90 }, (_, i) => ({
    id: `draw-${i}`, url: '', title: '', choices: ['★', '★'], answer: 0,
  }));
  const room: Room = {
    title: 'Loto multi', gameType: 'loto_traditionnel', hostPlays: true,
    questions, phase, currentQ: 0, lotoCardsPerPlayer: cards,
    players: {
      p1: { id: 'p1', name: 'Léa', avatar: 'a' },
      p2: { id: 'p2', name: 'Hugo', avatar: 'a' },
      p3: { id: 'p3', name: 'Mia', avatar: 'a' },
    },
    answers: {}, scores: {}, musicStartedAt: Date.now(), createdAt: Date.now(),
  };
  initBingoState(room);
  return room;
}

describe('Loto multi-cartons : réglage hôte', () => {
  test('normalisation 1 à 4, défaut 1', () => {
    expect(normalizeLotoCardsPerPlayer(undefined)).toBe(1);
    expect(normalizeLotoCardsPerPlayer(0)).toBe(1);
    expect(normalizeLotoCardsPerPlayer(2)).toBe(2);
    expect(normalizeLotoCardsPerPlayer(4)).toBe(4);
    expect(normalizeLotoCardsPerPlayer(9)).toBe(4);
    expect(lotoCardsPerPlayer(makeRoom(2))).toBe(2);
  });

  test('choix salon régénère, verrouillé après lancement', () => {
    const room = makeRoom(1);
    expect(room.bingo!.cards!.p1.length).toBe(1);
    expect(setLotoCardsPerPlayer(room, 4)).toBe(true);
    expect(room.lotoCardsPerPlayer).toBe(4);
    expect(room.bingo!.cardsPerPlayer).toBe(4);
    for (const pid of ['p1', 'p2', 'p3']) expect(room.bingo!.cards![pid].length).toBe(4);
    expect(setLotoCardsPerPlayer(room, 5)).toBe(false);
    room.phase = 'music';
    expect(setLotoCardsPerPlayer(room, 1)).toBe(false);
    expect(room.bingo!.cards!.p1.length).toBe(4);
  });

  test('cartons uniques, 15 numéros chacun, premier carton = grille legacy', () => {
    const room = makeRoom(3);
    const all = Object.values(room.bingo!.cards!).flat();
    expect(all.length).toBe(9);
    expect(new Set(all.map(gridSignature)).size).toBe(9);
    for (const card of all) {
      expect(card.length).toBe(27);
      expect(card.filter((c) => c.kind === 'number').length).toBe(15);
    }
    expect(room.bingo!.grids.p1).toBe(room.bingo!.cards!.p1[0]);
    // Joueur tardif : même nombre de cartons, uniques aussi.
    room.players!.p4 = { id: 'p4', name: 'Noa', avatar: 'a' };
    ensureBingoGrid(room, 'p4');
    expect(room.bingo!.cards!.p4.length).toBe(3);
    const sigs = Object.values(room.bingo!.cards!).flat().map(gridSignature);
    expect(new Set(sigs).size).toBe(12);
  });
});

describe('Loto multi-cartons : jeu', () => {
  test('quine sur le 2e carton, bonus joueur unique même si autre carton complète', () => {
    const room = makeRoom(3, 'music');
    const cards = room.bingo!.cards!.p1;
    const row = cards[1].slice(0, 9).filter((c) => c.kind === 'number');
    for (const c of row.slice(0, 4)) c.stamped = true;
    const target = row[4];
    const n = room.bingoInternal!.cellNumber!.p1[target.id];
    room.bingo!.drawnNumbers = [n];
    room.bingo!.currentNumber = n;
    room.musicStartedAt = Date.now();
    const res = recordBingoTap(room, 'p1', target.id, Date.now());
    expect('ok' in res && res.stamped).toBe(true);
    expect(room.scores!.p1).toBe(170); // case 20 + quine 100 + premier 50
    expect(room.bingo!.stageStop).toMatchObject({ completedStages: [1], nextStage: 2 });
    expect(resumeOriginalStage(room)).toBe(true);

    // Une ligne complète sur le carton 1 ensuite : pas de second bonus quine.
    const row0 = cards[0].slice(0, 9).filter((c) => c.kind === 'number');
    for (const c of row0.slice(0, 4)) c.stamped = true;
    const t0 = row0[4];
    const n0 = room.bingoInternal!.cellNumber!.p1[t0.id];
    room.bingo!.drawnNumbers.push(n0);
    room.bingo!.currentNumber = n0;
    room.musicStartedAt = Date.now() - 60_000; // rattrapage, pas de rapidité
    const before = room.scores!.p1;
    recordBingoTap(room, 'p1', t0.id, Date.now());
    expect(room.scores!.p1 - before).toBe(10);
    expect(room.bingo!.announcements.filter((a) => a.kind === 'quine').length).toBe(1);
  });

  test('carton plein sur le 3e carton termine la partie', () => {
    const room = makeRoom(3, 'music');
    room.bingo!.originalStage = 3;
    room.bingo!.milestones.p1 = { quine: true, double: true };
    const card = room.bingo!.cards!.p1[2];
    const nums = card.filter((c) => c.kind === 'number');
    for (const c of nums.slice(0, 14)) c.stamped = true;
    const target = nums[14];
    const n = room.bingoInternal!.cellNumber!.p1[target.id];
    room.bingo!.drawnNumbers = [n];
    room.bingo!.currentNumber = n;
    room.musicStartedAt = Date.now();
    recordBingoTap(room, 'p1', target.id, Date.now());
    expect(room.phase).toBe('scores');
    expect(room.finish).toMatchObject({ completed: true, unit: 'numbers' });
    expect(room.bingo!.milestones.p1.carton).toBe(true);
  });

  test('meilleur carton et suspense multi-cartons', () => {
    const room = makeRoom(3, 'music');
    const cards = playerBingoCards(room.bingo, 'p1');
    for (const c of cards[2].filter((x) => x.kind === 'number').slice(0, 7)) c.stamped = true;
    for (const c of cards[0].filter((x) => x.kind === 'number').slice(0, 3)) c.stamped = true;
    expect(bestBingoCard(cards, 'loto_traditionnel', 9)).toMatchObject({ index: 2, stamped: 7, total: 15 });
    const row = cards[1].slice(0, 9).filter((c) => c.kind === 'number');
    for (const c of row.slice(0, 4)) c.stamped = true;
    expect(missingOneCards(cards, 9, 'loto_traditionnel')).toBe('ligne');
  });
});

describe('Loto multi-cartons : interface', () => {
  test('salon hôte 1/2/3/4, joueur et TV informés, 2 cartons par vue + alertes', () => {
    const host = readFileSync(join(import.meta.dir, '../src/components/screens/HostLobbyScreen.tsx'), 'utf8');
    expect(host).toContain('Cartons par joueur');
    expect(host).toContain('[1, 2, 3, 4].map');
    expect(host).toContain('2 cartons par vue');
    const player = readFileSync(join(import.meta.dir, '../src/components/screens/PlayerLobbyScreen.tsx'), 'utf8');
    expect(player).toContain('carton');
    expect(player).toContain('lotoCardsPerPlayer(room)');
    const screen = readFileSync(join(import.meta.dir, '../src/components/screens/BingoGameScreen.tsx'), 'utf8');
    expect(screen).toContain('visibleLotoCards');
    expect(screen).toContain('safeLotoPage * 2');
    expect(screen).toContain('loto-card-alert');
    expect(screen).toContain('onTouchEnd');
    expect(screen).toContain('meilleur carton');
    const tv = readFileSync(join(import.meta.dir, '../src/components/screens/TvScreen.tsx'), 'utf8');
    expect(tv).toContain('bestBingoCard');
    expect(tv).toContain('carton ${best.index + 1}');
    const routes = readFileSync(join(import.meta.dir, '../src/server/routes.ts'), 'utf8');
    expect(routes).toContain("body.lotoCardsPerPlayer !== existing.lotoCardsPerPlayer");
    expect(routes).toContain('1 à 4, modifiable uniquement dans le salon du Loto');
  });
});
