import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import {
  advanceBingoDraw,
  advanceOriginalAuto,
  initBingoState,
  resumeOriginalStage,
  setOriginalAutoPaused,
  setOriginalDrawIntervalSec,
} from '../src/server/game';
import { normalizeOriginalDrawIntervalSec, originalDrawIntervalSec } from '../src/lib/bingo';
import { Question, Room } from '../src/types';

const T0 = 2_000_000;

function makeRoom(interval?: number): Room {
  const questions: Question[] = Array.from({ length: 75 }, (_, i) => ({
    id: `draw-${i}`, url: '', title: '', choices: ['★', '★'], answer: 0,
  }));
  const room: Room = {
    title: 'Vitesse', gameType: 'bingo_original', hostPlays: true,
    questions, phase: 'music', currentQ: 0,
    players: { p1: { id: 'p1', name: 'Léa', avatar: 'a' } },
    answers: {}, scores: {}, musicStartedAt: T0, createdAt: T0,
    originalDrawIntervalSec: interval,
  };
  initBingoState(room);
  advanceBingoDraw(room);
  return room;
}

describe('Bingo Original — vitesse des numéros réglable par l’hôte', () => {
  test('défaut 10 s, bornes 5 à 20 s, valeurs invalides refusées', () => {
    const room = makeRoom();
    expect(originalDrawIntervalSec(room)).toBe(10);
    expect(normalizeOriginalDrawIntervalSec(undefined)).toBe(10);
    expect(normalizeOriginalDrawIntervalSec(1)).toBe(5);
    expect(normalizeOriginalDrawIntervalSec(99)).toBe(20);
    for (const bad of [4, 21, 7.5, '8', null, NaN]) {
      expect(setOriginalDrawIntervalSec(room, bad)).toBe(false);
      expect(room.originalDrawIntervalSec).toBe(10);
    }
    expect(setOriginalDrawIntervalSec(room, 5)).toBe(true);
    expect(setOriginalDrawIntervalSec(room, 20)).toBe(true);
    const other = { ...room, gameType: 'bingo_classique' as const };
    expect(setOriginalDrawIntervalSec(other, 8)).toBe(false);
  });

  test('accélérer sous le temps écoulé : prochain numéro au tick suivant, une seule fois', () => {
    const room = makeRoom(10);
    const current = room.bingo!.currentNumber;
    // À 8 s du numéro courant, l'hôte passe à 5 s : effet immédiat,
    // sans changer le numéro courant ni relancer son annonce.
    expect(setOriginalDrawIntervalSec(room, 5)).toBe(true);
    expect(room.bingo!.currentNumber).toBe(current);
    expect(room.musicStartedAt).toBe(T0);
    expect(advanceOriginalAuto(room, T0 + 8_000, { hostPresent: true })).toBe(true);
    expect(room.currentQ).toBe(1);
    expect(room.bingo!.drawnNumbers).toHaveLength(2);
    // Même tick rejoué : pas de double tirage.
    expect(advanceOriginalAuto(room, T0 + 8_000, { hostPresent: true })).toBe(false);
    expect(room.bingo!.drawnNumbers).toHaveLength(2);
    // La nouvelle cadence de 5 s s'applique ensuite.
    expect(advanceOriginalAuto(room, T0 + 12_999, { hostPresent: true })).toBe(false);
    expect(advanceOriginalAuto(room, T0 + 13_000, { hostPresent: true })).toBe(true);
  });

  test('ralentir allonge le compteur en cours', () => {
    const room = makeRoom(10);
    expect(setOriginalDrawIntervalSec(room, 20)).toBe(true);
    expect(advanceOriginalAuto(room, T0 + 10_000, { hostPresent: true })).toBe(false);
    expect(advanceOriginalAuto(room, T0 + 19_999, { hostPresent: true })).toBe(false);
    expect(advanceOriginalAuto(room, T0 + 20_000, { hostPresent: true })).toBe(true);
  });

  test('réglage pendant la pause : appliqué à la reprise, sans saut', () => {
    const room = makeRoom(10);
    expect(setOriginalAutoPaused(room, true, T0 + 4_000)).toBe(true);
    expect(setOriginalDrawIntervalSec(room, 6)).toBe(true);
    expect(advanceOriginalAuto(room, T0 + 60_000, { hostPresent: true })).toBe(false);
    expect(setOriginalAutoPaused(room, false, T0 + 60_000)).toBe(true);
    // 4 s écoulées avant pause, cadence 6 s : encore 2 s après reprise.
    expect(advanceOriginalAuto(room, T0 + 61_999, { hostPresent: true })).toBe(false);
    expect(advanceOriginalAuto(room, T0 + 62_000, { hostPresent: true })).toBe(true);
  });

  test('cadence conservée entre étapes, au redémarrage et en revanche', () => {
    const room = makeRoom(7);
    room.bingo!.stageStop = {
      round: 0, completedStages: [1], winners: { '1': ['p1'] }, nextStage: 2,
    };
    expect(setOriginalDrawIntervalSec(room, 14)).toBe(true);
    expect(resumeOriginalStage(room)).toBe(true);
    expect(room.originalDrawIntervalSec).toBe(14);
    // initBingoState est appelé au démarrage et par la revanche serveur.
    initBingoState(room);
    expect(room.originalDrawIntervalSec).toBe(14);
    // Salle neuve sans réglage : défaut 10 s.
    expect(makeRoom().originalDrawIntervalSec).toBe(10);
  });

  test('route hôte uniquement et curseur présent salon + partie', () => {
    const routes = readFileSync('src/server/routes.ts', 'utf8');
    const put = routes.slice(routes.indexOf("apiRouter.put('/rooms/:code'"), routes.indexOf("apiRouter.post('/rooms/:code/reroll-playlist'"));
    expect(put).toContain("Seul l'hôte peut piloter la partie.");
    expect(put).toContain('originalDrawIntervalSec');
    expect(put).toContain('Vitesse des numéros : entre 5 et 20 secondes.');
    // Nouvelle salle : cadence forcée au défaut à la création.
    expect(routes).toContain("if (room.gameType === 'bingo_original') room.originalDrawIntervalSec = 10;");
    const slider = readFileSync('src/components/OriginalSpeedSlider.tsx', 'utf8');
    expect(slider).toContain('Vitesse des numéros');
    expect(slider).toContain('type="range"');
    expect(slider).toContain('step={1}');
    const screen = readFileSync('src/components/screens/BingoGameScreen.tsx', 'utf8');
    expect(screen).toContain('OriginalSpeedSlider');
    expect(screen).toContain('Tirer maintenant');
    const lobby = readFileSync('src/components/screens/HostLobbyScreen.tsx', 'utf8');
    expect(lobby).toContain('OriginalSpeedSlider');
    const tv = readFileSync('src/components/screens/TvScreen.tsx', 'utf8');
    expect(tv).toContain('tvs-original-speed');
    expect(tv).toContain('originalDrawIntervalSec(room)');
    expect(tv).toContain('s / numéro');
    const playerLobby = readFileSync('src/components/screens/PlayerLobbyScreen.tsx', 'utf8');
    expect(playerLobby).toContain('Vitesse des numéros');
  });
});
