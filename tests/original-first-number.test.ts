import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { planOriginalVoiceEvents } from '../src/lib/originalVoice';
import { Room } from '../src/types';

const T0 = 1_700_000_000_000;

function firstDrawRoom(): Room {
  return {
    title: 'Original', gameType: 'bingo_original', hostPlays: true, hostId: 'h1',
    questions: [], phase: 'music', currentQ: 0,
    players: {}, answers: {}, scores: {}, musicStartedAt: T0, createdAt: T0,
    originalDrawIntervalSec: 10,
    bingo: {
      size: 5, poolSize: 75, grids: {}, attempts: {}, milestones: {},
      announcements: [], challenges: {}, drawnNumbers: [18], currentNumber: 18,
      originalStage: 1, stageStop: null, autoPaused: false, autoPausedAt: null,
      voiceEnabled: true, revealAt: null,
    },
  } as Room;
}

describe('Bingo Original — premier numéro au lancement de la partie', () => {
  test('l’hôte applique la salle renvoyée par le serveur, pas son état de salon périmé', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    const start = app.slice(
      app.indexOf('const handleStartGame'),
      app.indexOf('const handleQuitRoom')
    );
    // Le serveur tire le premier numéro au passage lobby -> music et
    // renvoie bingo.currentNumber/drawnNumbers. Réappliquer `updated`
    // (état de salon : currentNumber null, drawnNumbers vide) après
    // l'appel écrasait le premier numéro reçu par SSE : il n'apparaissait
    // pas chez l'hôte et la voix ne le voyait jamais passer.
    expect(start).toContain('const saved = await dbSet');
    expect(start).toContain('if (saved) setRoom(saved)');
    expect(start).not.toContain('setRoom(updated)');
  });

  test('le premier numéro est annoncé une seule fois, même si le démarrage prend un peu de temps', () => {
    const room = firstDrawRoom();
    const events = planOriginalVoiceEvents(room, 'ABCD', T0 + 2_500);
    expect(events).toEqual([
      { key: 'ABCD:0:18:first', number: 18, kind: 'first', delayMs: 0 },
    ]);
    // Pas de rejeu une fois annoncé.
    expect(planOriginalVoiceEvents(room, 'ABCD', T0 + 2_600, new Set([events[0].key]))).toEqual([]);
    // Arrivée vraiment tardive : on ne rejoue pas un numéro déjà ancien.
    expect(planOriginalVoiceEvents(room, 'ABCD', T0 + 6_000)).toEqual([]);
  });
});
