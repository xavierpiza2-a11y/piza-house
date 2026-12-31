import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  LOTO_VOICES,
  LOTO_VOICE_PHRASES,
  lotoVoiceEventUrl,
  lotoVoiceNumberUrl,
  lotoVoicePreviewUrl,
  lotoVoiceRelanceIndex,
  normalizeLotoVoiceId,
} from '../src/lib/lotoVoices';
import {
  ORIGINAL_EVENT_PHRASES,
  originalEventPhrases,
  originalEventVoiceUrl,
  originalNumberVoiceUrl,
} from '../src/lib/originalVoice';
import {
  applyBoulierAction,
  emptyBoulierState,
  openBoulierSession,
  publicBoulierState,
} from '../src/server/boulier';
import { initBingoState } from '../src/server/game';
import type { Room } from '../src/types';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const asset = (url: string) => join(import.meta.dir, '..', 'public', url.replace(/^\//, ''));
const NOW = 1_800_000_000_000;

describe('bibliothèque de voix du loto', () => {
  test('six voix, classique par défaut, identifiant inconnu ramené à classique', () => {
    expect(LOTO_VOICES.map((voice) => voice.id)).toEqual([
      'classique',
      'enervee',
      'presentateur-village',
      'taquine-famille',
      'mamie',
      'commentatrice-sportive',
    ]);
    expect(normalizeLotoVoiceId(undefined)).toBe('classique');
    expect(normalizeLotoVoiceId('nimporte-quoi')).toBe('classique');
    expect(normalizeLotoVoiceId('mamie')).toBe('mamie');
  });

  test('classique inchangée : anciennes URL numéros et événements, aucune relance', () => {
    expect(originalNumberVoiceUrl(88)).toBe('/audio/original-numbers/88.mp3');
    expect(originalNumberVoiceUrl(88, 'classique')).toBe('/audio/original-numbers/88.mp3');
    expect(originalEventVoiceUrl('quine', 0)).toBe('/audio/original-events/quine-1.mp3');
    expect(lotoVoiceEventUrl('relance', 0, 'classique')).toBe('');
    expect(originalEventPhrases('quine')).toEqual(ORIGINAL_EVENT_PHRASES.quine);
  });

  test('nouvelles voix : URL dédiées et phrases spécifiques 7 par catégorie', () => {
    for (const voice of LOTO_VOICES.slice(1)) {
      expect(lotoVoiceNumberUrl(88, voice.id)).toBe(`/audio/loto-voices/${voice.id}/numbers/88.mp3`);
      expect(lotoVoicePreviewUrl(voice.id)).toBe(`/audio/loto-voices/${voice.id}/preview.mp3`);
      for (const category of ['suspense', 'quine', 'double', 'carton'] as const) {
        expect(originalEventPhrases(category, voice.id)).toHaveLength(7);
        expect(originalEventVoiceUrl(category, 6, voice.id))
          .toBe(`/audio/loto-voices/${voice.id}/events/${category}-7.mp3`);
      }
      expect(LOTO_VOICE_PHRASES[voice.id]?.relance).toHaveLength(7);
    }
    expect(originalEventPhrases('quine', 'enervee').join(' ')).not.toContain('Mamie');
  });

  test('relances toutes les 5 à 8 boules, jamais deux fois la même phrase', () => {
    const hits: Array<[number, number]> = [];
    for (let drawn = 1; drawn <= 90; drawn += 1) {
      const index = lotoVoiceRelanceIndex('salle:test:0', drawn);
      if (index != null) hits.push([drawn, index]);
    }
    expect(hits.length).toBeGreaterThanOrEqual(10);
    expect(hits.length).toBeLessThanOrEqual(18);
    expect(hits[0][0]).toBeGreaterThanOrEqual(5);
    expect(hits[0][0]).toBeLessThanOrEqual(8);
    for (let i = 1; i < hits.length; i += 1) {
      expect(hits[i][0] - hits[i - 1][0]).toBeGreaterThanOrEqual(5);
      expect(hits[i][0] - hits[i - 1][0]).toBeLessThanOrEqual(8);
      expect(hits[i][1]).not.toBe(hits[i - 1][1]);
    }
  });

  test('banques audio complètes : 90 numéros, 28 événements, 7 relances, preview', () => {
    for (const voice of LOTO_VOICES.slice(1)) {
      let total = 0;
      for (let n = 1; n <= 90; n += 1) {
        const file = asset(lotoVoiceNumberUrl(n, voice.id));
        expect(existsSync(file)).toBe(true);
        const size = statSync(file).size;
        expect(size).toBeGreaterThan(1_000);
        expect(size).toBeLessThan(64_000);
        total += size;
      }
      for (const category of ['suspense', 'quine', 'double', 'carton', 'relance'] as const) {
        for (let i = 0; i < 7; i += 1) {
          const file = asset(lotoVoiceEventUrl(category, i, voice.id));
          expect(existsSync(file)).toBe(true);
          const size = statSync(file).size;
          expect(size).toBeGreaterThan(1_000);
          expect(size).toBeLessThan(96_000);
          total += size;
        }
      }
      const preview = asset(lotoVoicePreviewUrl(voice.id));
      expect(existsSync(preview)).toBe(true);
      expect(statSync(preview).size).toBeGreaterThan(20_000);
      expect(total).toBeLessThan(4_000_000);
    }
    expect(existsSync(asset(lotoVoicePreviewUrl('classique')))).toBe(true);
  });

  test('Boulier : dernier choix à l’ouverture, changement en partie sans interrompre', () => {
    const opened = openBoulierSession(emptyBoulierState(), 'presence', {
      now: NOW,
      voiceStyle: 'enervee',
    });
    expect(publicBoulierState(opened.session, { now: NOW }).voiceStyle).toBe('enervee');

    let outcome = applyBoulierAction(opened.state, opened.session.id, { type: 'start' }, { now: NOW })!;
    const firstEvent = outcome.session.voiceEvent;
    const nextDrawAt = outcome.session.nextDrawAt;
    expect(firstEvent?.voiceStyle).toBe('enervee');

    outcome = applyBoulierAction(
      outcome.state,
      outcome.session.id,
      { type: 'set-voice-style', voiceStyle: 'mamie' },
      { now: NOW + 1_000 },
    )!;
    expect(outcome.session.voiceStyle).toBe('mamie');
    expect(outcome.session.nextDrawAt).toBe(nextDrawAt);
    expect(outcome.session.voiceEvent).toEqual(firstEvent);
    expect(outcome.session.drawnCount).toBe(1);

    outcome = applyBoulierAction(outcome.state, outcome.session.id, { type: 'draw' }, { now: NOW + 2_000 })!;
    expect(outcome.session.voiceEvent?.voiceStyle).toBe('mamie');

    const resumed = openBoulierSession(outcome.state, 'presence', {
      now: NOW + 3_000,
      voiceStyle: 'classique',
    });
    expect(resumed.session.voiceStyle).toBe('mamie');
  });

  test('salle numéros : choix conservé au démarrage, classique par défaut', () => {
    const room = {
      title: 'Loto', gameType: 'loto_traditionnel', hostPlays: true,
      questions: [], phase: 'lobby', currentQ: 0, players: {}, answers: {}, scores: {},
      musicStartedAt: null, createdAt: NOW, lotoVoiceStyle: 'taquine-famille',
    } as unknown as Room;
    initBingoState(room);
    expect(room.lotoVoiceStyle).toBe('taquine-famille');
    expect(room.bingo?.voiceStyle).toBe('taquine-famille');

    const classic = { ...room, bingo: undefined, lotoVoiceStyle: undefined } as unknown as Room;
    initBingoState(classic);
    expect(classic.lotoVoiceStyle).toBe('classique');
    expect(classic.bingo?.voiceStyle).toBe('classique');
  });

  test('sélecteur salon, pleine partie et Boulier, écouter, cases même longueur', () => {
    const picker = read('src/components/LotoVoicePicker.tsx');
    expect(picker).toContain('Écouter');
    expect(picker).toContain('Effet au prochain numéro');
    expect(read('src/components/screens/HostLobbyScreen.tsx')).toContain('<LotoVoicePicker');
    const game = read('src/components/screens/BingoGameScreen.tsx');
    expect(game).toContain('voicePickerOpen');
    expect(game).toContain('Le tirage continue sans interruption');
    const boulier = read('src/components/Boulier.tsx');
    expect(boulier).toContain('voicePickerOpen');
    expect(boulier).toContain("type: 'set-voice-style'");
    const css = read('src/index.css');
    expect(css).toContain('.loto-voice-grid');
    expect(css).toContain('grid-template-columns: repeat(2, minmax(0, 1fr))');
    expect(css).toContain('.loto-voice-case');
    expect(read('public/sw.js')).toContain('piza-house-static-v28');
  });

  test('dernier choix appareil, création salle et ouverture Boulier', () => {
    expect(read('src/lib/lotoVoices.ts')).toContain("piza:loto-voice-style");
    expect(read('src/App.tsx')).toContain('lotoVoiceStyle: storedLotoVoiceId()');
    expect(read('src/lib/api.ts')).toContain('voiceStyle: storedLotoVoiceId()');
    expect(read('src/lib/api.ts')).toContain('rememberLotoVoiceId(normalized)');
    expect(read('src/components/Boulier.tsx')).toContain('rememberLotoVoiceId(voiceStyle)');
  });

  test('repli classique et source unique TV/téléphone conservée', () => {
    const player = read('src/lib/originalVoice.ts');
    expect(player).toContain('fallbackUrl');
    expect(player).toContain("name !== 'NotAllowedError'");
    expect(read('src/components/OriginalNumberVoice.tsx')).toContain('fallbackUrl: originalNumberVoiceUrl(ev.number)');
    expect(read('src/components/Boulier.tsx')).toContain('event.voiceStyle');
    expect(read('src/server/boulier.ts')).toContain("return tvListenEnabled ? 'tv' : 'phone'");
  });
});
