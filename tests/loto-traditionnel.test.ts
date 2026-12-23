import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  completedGameLines,
  generateDrawOrder,
  generateLotoCard,
  isCartonPlein,
  missingOne,
} from '../src/lib/bingo';
import { applicableJokersForGame } from '../src/lib/shop';
import { gameRulesFor } from '../src/lib/gameRules';
import { planOriginalVoiceEvents, originalSuspensePlayerIds } from '../src/lib/originalVoice';
import {
  advanceBingoDraw,
  advanceOriginalAuto,
  initBingoState,
  recordBingoTap,
  resumeOriginalStage,
  sanitizeRoomForClient,
} from '../src/server/game';
import { Question, Room } from '../src/types';

function makeRoom(): Room {
  const questions: Question[] = Array.from({ length: 90 }, (_, i) => ({
    id: `draw-${i}`, url: '', title: '', choices: ['★', '★'], answer: 0,
  }));
  const room: Room = {
    title: 'Loto test', gameType: 'loto_traditionnel', hostPlays: true,
    questions, phase: 'music', currentQ: 0,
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

function numberCells(room: Room, playerId: string) {
  return room.bingo!.grids[playerId].filter((c) => c.kind === 'number');
}

describe('Loto traditionnel : carton 3×9', () => {
  test('15 numéros, 5 par ligne, 1 à 3 par colonne, dizaines et ordre croissant', () => {
    for (let k = 0; k < 500; k++) {
      const { cells, cellNumber } = generateLotoCard();
      expect(cells.length).toBe(27);
      const nums = cells.filter((c) => c.kind === 'number');
      expect(nums.length).toBe(15);
      expect(new Set(nums.map((c) => c.label)).size).toBe(15);
      for (let r = 0; r < 3; r++) {
        expect(cells.slice(r * 9, r * 9 + 9).filter((c) => c.kind === 'number').length).toBe(5);
      }
      for (let c = 0; c < 9; c++) {
        const col = [0, 1, 2].map((r) => cells[r * 9 + c])
          .filter((x) => x.kind === 'number').map((x) => Number(x.label));
        expect(col.length).toBeGreaterThanOrEqual(1);
        expect(col.length).toBeLessThanOrEqual(3);
        const lo = c === 0 ? 1 : c * 10;
        const hi = c === 0 ? 9 : c === 8 ? 90 : c * 10 + 9;
        for (const n of col) { expect(n).toBeGreaterThanOrEqual(lo); expect(n).toBeLessThanOrEqual(hi); }
        expect(col).toEqual([...col].sort((a, b) => a - b));
      }
      for (const cell of nums) expect(cellNumber[cell.id]).toBe(Number(cell.label));
    }
  });

  test('tirage 1-90 sans doublon, ordre futur jamais diffusé', () => {
    const order = generateDrawOrder(Math.random, 90);
    expect(order.length).toBe(90);
    expect(new Set(order).size).toBe(90);
    expect(Math.min(...order)).toBe(1);
    expect(Math.max(...order)).toBe(90);
    const room = makeRoom();
    advanceBingoDraw(room);
    const pub = sanitizeRoomForClient(room) as Room;
    expect(pub.bingoInternal).toBeUndefined();
    expect(pub.bingo!.drawnNumbers!.length).toBe(1);
    expect(pub.bingo!.currentNumber).toBe(room.bingoInternal!.drawOrder![0]);
  });

  test('cartons uniques par joueur, lignes horizontales uniquement', () => {
    const room = makeRoom();
    const sigs = Object.values(room.bingo!.grids).map((g) => g.map((c) => c.label).join('|'));
    expect(new Set(sigs).size).toBe(3);
    expect(room.bingo!.size).toBe(9);
    expect(room.bingo!.rows).toBe(3);
    const grid = room.bingo!.grids.p1.map((c) => ({ ...c }));
    // Une colonne entière tamponnée ne fait pas une quine au loto.
    for (let r = 0; r < 3; r++) grid[r * 9].stamped = true;
    expect(completedGameLines('loto_traditionnel', grid, 9)).toBe(0);
    // Première ligne complète = quine.
    for (let c = 0; c < 9; c++) if (grid[c].kind === 'number') grid[c].stamped = true;
    expect(completedGameLines('loto_traditionnel', grid, 9)).toBe(1);
    expect(isCartonPlein(grid)).toBe(false);
    for (const c of grid) if (c.kind === 'number') c.stamped = true;
    expect(isCartonPlein(grid)).toBe(true);
    expect(completedGameLines('loto_traditionnel', grid, 9)).toBe(3);
  });
});

describe('Loto traditionnel : étapes, points, rattrapage', () => {
  test('quine au premier clic, arrêt, relance, double, carton plein compté', () => {
    const room = makeRoom();
    const grid = room.bingo!.grids.p1;
    const row0 = grid.slice(0, 9).filter((c) => c.kind === 'number');
    for (const c of row0.slice(0, 4)) c.stamped = true;
    const target = row0[4];
    const n = room.bingoInternal!.cellNumber!.p1[target.id];
    room.bingo!.currentNumber = n;
    room.bingo!.drawnNumbers = [n];
    room.musicStartedAt = Date.now();
    const res = recordBingoTap(room, 'p1', target.id, Date.now());
    expect('ok' in res && res.stamped).toBe(true);
    expect(room.scores!.p1).toBe(170); // case 20 (10 + rapidité 10) + quine 100 + premier 50
    expect(room.bingo!.stageStop).toMatchObject({ completedStages: [1], nextStage: 2 });
    // Clics gelés pendant l'arrêt
    const other = numberCells(room, 'p2')[0];
    room.bingo!.drawnNumbers.push(room.bingoInternal!.cellNumber!.p2[other.id]);
    expect('error' in recordBingoTap(room, 'p2', other.id, Date.now())).toBe(true);
    expect(resumeOriginalStage(room)).toBe(true);
    expect(room.bingo!.originalStage).toBe(2);

    // Double quine puis carton plein
    const row1 = grid.slice(9, 18).filter((c) => c.kind === 'number');
    for (const c of row1.slice(0, 4)) c.stamped = true;
    const t2 = row1[4];
    const n2 = room.bingoInternal!.cellNumber!.p1[t2.id];
    room.bingo!.currentNumber = n2;
    room.bingo!.drawnNumbers.push(n2);
    room.musicStartedAt = Date.now();
    recordBingoTap(room, 'p1', t2.id, Date.now());
    expect(room.bingo!.stageStop).toMatchObject({ completedStages: [2], nextStage: 3 });
    expect(resumeOriginalStage(room)).toBe(true);

    const row2 = grid.slice(18, 27).filter((c) => c.kind === 'number');
    for (const c of row2.slice(0, 4)) c.stamped = true;
    const t3 = row2[4];
    const n3 = room.bingoInternal!.cellNumber!.p1[t3.id];
    room.bingo!.currentNumber = n3;
    room.bingo!.drawnNumbers.push(n3);
    room.musicStartedAt = Date.now();
    recordBingoTap(room, 'p1', t3.id, Date.now());
    expect(room.bingo!.stageStop!.nextStage).toBeNull();
    expect(room.phase).toBe('scores');
    expect(room.finish).toMatchObject({ completed: true, unit: 'numbers' });
  });

  test('rattrapage ancien numéro = 10 pts, numéro non sorti = rien, case vide = rien', () => {
    const room = makeRoom();
    const cells = numberCells(room, 'p1');
    const old = cells[0];
    const oldN = room.bingoInternal!.cellNumber!.p1[old.id];
    const current = cells[1];
    const curN = room.bingoInternal!.cellNumber!.p1[current.id];
    room.bingo!.drawnNumbers = [oldN, curN];
    room.bingo!.currentNumber = curN;
    room.musicStartedAt = Date.now() - 60_000;
    const res = recordBingoTap(room, 'p1', old.id, Date.now());
    expect('ok' in res && res.points).toBe(10);
    const notDrawn = cells.find((c) => !room.bingo!.drawnNumbers!.includes(room.bingoInternal!.cellNumber!.p1[c.id]))!;
    const res2 = recordBingoTap(room, 'p1', notDrawn.id, Date.now());
    expect('ok' in res2 && res2.stamped).toBe(false);
    const empty = room.bingo!.grids.p1.find((c) => c.kind === 'empty')!;
    const res3 = recordBingoTap(room, 'p1', empty.id, Date.now());
    expect('ok' in res3 && res3.stamped).toBe(false);
  });

  test('défilement auto, pause et vitesse comme le Bingo Original', () => {
    const room = makeRoom();
    advanceBingoDraw(room);
    const first = room.bingo!.currentNumber;
    room.musicStartedAt = Date.now() - 11_000;
    expect(advanceOriginalAuto(room, Date.now(), { hostPresent: true })).toBe(true);
    expect(room.currentQ).toBe(1);
    expect(room.bingo!.drawnNumbers!.length).toBe(2);
    expect(room.bingo!.currentNumber).not.toBe(first);
    room.bingo!.autoPaused = true;
    room.musicStartedAt = Date.now() - 60_000;
    expect(advanceOriginalAuto(room, Date.now(), { hostPresent: true })).toBe(false);
  });

  test('voix : numéro 90 annoncé au loto, suspense carton', () => {
    const room = makeRoom();
    room.bingo!.drawnNumbers = [90];
    room.bingo!.currentNumber = 90;
    room.currentQ = 0;
    room.musicStartedAt = Date.now();
    const events = planOriginalVoiceEvents(room, 'ABCDE', Date.now());
    expect(events.length).toBe(1);
    expect(events[0].number).toBe(90);
    // Suspense : p1 à un numéro de la quine
    const row0 = room.bingo!.grids.p1.slice(0, 9).filter((c) => c.kind === 'number');
    for (const c of row0.slice(0, 4)) c.stamped = true;
    room.bingo!.drawnNumbers = [1];
    room.bingo!.currentNumber = 1;
    expect(originalSuspensePlayerIds(room)).toContain('p1');
    expect(missingOne(room.bingo!.grids.p1, 9, 'loto_traditionnel')).toBe('ligne');
  });
});

describe('jokers affichés selon le mode', () => {
  test('listes exactes par jeu', () => {
    expect(applicableJokersForGame('blindtest')).toEqual(['hint', 'time', 'shield', 'double']);
    for (const g of ['bingo_classique', 'bingo_express', 'bingo_defi']) {
      expect(applicableJokersForGame(g)).toEqual(['time', 'second', 'regrid', 'catchup', 'souvenir', 'swap', 'shield', 'double']);
    }
    expect(applicableJokersForGame('bingo_original')).toEqual(['double']);
    expect(applicableJokersForGame('loto_traditionnel')).toEqual(['double']);
  });

  test('la barre ne rend que les jokers du mode', () => {
    const bar = readFileSync(join(import.meta.dir, '../src/components/JokerBar.tsx'), 'utf8');
    expect(bar).toContain('joker.applicableIds.map');
    expect(bar).not.toContain('JOKER_ORDER.map');
  });
});

describe('tampons par-dessus les numéros', () => {
  test('DOM : libellé avant tampon, CSS tampon au-dessus sans pastille redessinée', () => {
    const screen = readFileSync(
      join(import.meta.dir, '../src/components/screens/BingoGameScreen.tsx'), 'utf8'
    );
    const labelIdx = screen.indexOf('<span className="bingo-cell-label">{cell.label}</span>');
    const stampIdx = screen.indexOf('<span className={`bingo-stamp');
    expect(labelIdx).toBeGreaterThan(0);
    expect(stampIdx).toBeGreaterThan(labelIdx);
    const css = readFileSync(join(import.meta.dir, '../src/index.css'), 'utf8');
    expect(css).toContain('.bingo-cell .bingo-stamp {\n  position: absolute; inset: 0; z-index: 3;');
    expect(css).toContain('opacity: .72');
    const stampedLabel = css.slice(css.indexOf('.bingo-cell.stamped .bingo-cell-label,'));
    expect(stampedLabel.slice(0, stampedLabel.indexOf('}'))).not.toContain('background:');
  });
});

describe('accueil, règles, TV', () => {
  test('six jeux à l’accueil, règles loto, titre TV Loto Piza-House', () => {
    const home = readFileSync(join(import.meta.dir, '../src/components/screens/HomeScreen.tsx'), 'utf8');
    expect(home).toContain("onOpenGame('loto_traditionnel')");
    expect(home).toContain('Loto traditionnel · 1-90');
    const rules = gameRulesFor('loto_traditionnel');
    expect(rules?.title).toContain('Loto traditionnel');
    expect(rules?.lines.join(' ')).toContain('15 numéros');
    expect(rules?.lines.join(' ')).toContain('jamais affichés');
    const tv = readFileSync(join(import.meta.dir, '../src/components/screens/TvScreen.tsx'), 'utf8');
    expect(tv).toContain('LOTO PIZA-HOUSE');
    expect(tv).not.toContain('Loto du village');
  });
});
