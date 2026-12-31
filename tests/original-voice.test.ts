import { describe, expect, test } from 'bun:test';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Room } from '../src/types';
import {
  ORIGINAL_EVENT_PHRASES,
  ORIGINAL_NUMBER_EXPRESSIONS,
  OriginalVoicePlayer,
  originalEventVoiceUrl,
  originalNumberVoiceUrl,
  originalStageVoiceCategory,
  originalSuspensePlayerIds,
  pickOriginalEventPhraseIndex,
  planOriginalVoiceEvents,
} from '../src/lib/originalVoice';
import { initBingoState } from '../src/server/game';

const T0 = 1_000_000;
function originalRoom(patch: Partial<Room> = {}): Room {
  return {
    title: 'Original', gameType: 'bingo_original', hostPlays: true,
    questions: Array.from({ length: 75 }, (_, i) => ({ url: '', title: `Tirage ${i + 1}`, choices: ['a', 'b'], answer: 0 })),
    phase: 'music', currentQ: 1, players: {}, answers: {}, scores: {},
    musicStartedAt: T0, createdAt: T0,
    bingo: {
      size: 5, poolSize: 75, grids: {}, attempts: {}, milestones: {}, announcements: [],
      drawnNumbers: [3, 42], currentNumber: 42, originalStage: 1, stageStop: null,
      autoPaused: false, autoPausedAt: null, voiceEnabled: true,
    },
    ...patch,
  } as Room;
}

describe('voix des numéros du Bingo Original', () => {
  test('annonce unique à la sortie, aucune répétition', () => {
    const events = planOriginalVoiceEvents(originalRoom(), 'ABCD', T0);
    expect(events.map((e) => [e.kind, e.number, e.delayMs])).toEqual([
      ['first', 42, 0],
    ]);
    const played = new Set(events.map((e) => e.key));
    // Ni à la 5e seconde, ni plus tard : pas de deuxième annonce
    expect(planOriginalVoiceEvents(originalRoom(), 'ABCD', T0 + 5_000, played)).toEqual([]);
    expect(planOriginalVoiceEvents(originalRoom(), 'ABCD', T0 + 6_000, played)).toEqual([]);
    expect(planOriginalVoiceEvents(originalRoom(), 'ABCD', T0 + 5_000)).toEqual([]);
  });

  test('arrivée tardive : annonce non rejouée', () => {
    expect(planOriginalVoiceEvents(originalRoom(), 'ABCD', T0 + 3_000)).toEqual([]);
  });

  test('expressions de loto : liste exacte validée, 44/59/66 sans expression', () => {
    expect(Object.keys(ORIGINAL_NUMBER_EXPRESSIONS).map(Number).sort((a, b) => a - b)).toEqual([
      1, 4, 6, 7, 8, 9, 11, 13, 18, 31, 32, 33, 36, 51, 65, 69, 75, 80, 88, 89, 90,
    ]);
    expect(ORIGINAL_NUMBER_EXPRESSIONS[18]).toBe('Les pompiers');
    expect(ORIGINAL_NUMBER_EXPRESSIONS[44]).toBeUndefined();
    expect(ORIGINAL_NUMBER_EXPRESSIONS[59]).toBeUndefined();
    expect(ORIGINAL_NUMBER_EXPRESSIONS[66]).toBeUndefined();
  });

  test('pause, arrêt d’étape, déconnexion hôte et son coupé : silence', () => {
    const paused = originalRoom(); paused.bingo!.autoPaused = true;
    const stopped = originalRoom();
    stopped.bingo!.stageStop = { round: 1, completedStages: [1], winners: { '1': ['p1'] }, nextStage: 2 };
    const disconnected = originalRoom({ pausedAt: T0 + 1_000 });
    const muted = originalRoom(); muted.bingo!.voiceEnabled = false;
    for (const room of [paused, stopped, disconnected, muted]) {
      expect(planOriginalVoiceEvents(room, 'ABCD', T0)).toEqual([]);
    }
  });

  test('reprise après pause : pas de doublon, annonce décalée si pas encore jouée', () => {
    const room = originalRoom();
    const first = planOriginalVoiceEvents(room, 'ABCD', T0)[0];
    // Pause puis reprise 60 s plus tard : le serveur décale musicStartedAt
    room.musicStartedAt = T0 + 60_000;
    expect(planOriginalVoiceEvents(room, 'ABCD', T0 + 60_000, new Set([first.key]))).toEqual([]);
    const events = planOriginalVoiceEvents(room, 'ABCD', T0 + 60_500);
    expect(events.map((e) => [e.kind, e.delayMs])).toEqual([['first', 0]]);
  });

  test('le jeu reste en 1 à 75, jamais d’annonce au-delà', () => {
    const room = originalRoom(); room.bingo!.currentNumber = 76;
    expect(planOriginalVoiceEvents(room, 'ABCD', T0)).toEqual([]);
    expect(originalNumberVoiceUrl(75)).toBe('/audio/original-numbers/75.mp3');
  });

  test('banque complète 1 à 90 présente, fichiers légers', () => {
    let total = 0;
    for (let n = 1; n <= 90; n++) {
      const file = join(import.meta.dir, '..', 'public', 'audio', 'original-numbers', `${n}.mp3`);
      expect(existsSync(file)).toBe(true);
      const size = statSync(file).size;
      expect(size).toBeGreaterThan(1_000);
      expect(size).toBeLessThan(48_000);
      total += size;
    }
    expect(total).toBeLessThan(2_000_000);
  });

  test('voix active par défaut et choix de l’hôte préservé à la relance', () => {
    const room = originalRoom({ phase: 'lobby', currentQ: 0, musicStartedAt: null });
    room.bingo = undefined;
    initBingoState(room);
    expect(room.bingo?.voiceEnabled).toBe(true);
    room.bingo!.voiceEnabled = false;
    initBingoState(room);
    expect(room.bingo?.voiceEnabled).toBe(false);
  });

  test('« Tirer maintenant » : l’état optimiste périmé ne ré-annonce pas le numéro précédent', () => {
    // Reproduction du bug signalé par Xavier : au clic, l'écran passe en
    // optimiste à la manche suivante (currentQ + 1, horloge relancée)
    // alors que currentNumber/drawnNumbers décrivent encore le tirage
    // précédent, en attendant la réponse du serveur.
    for (const clickAt of [T0 + 200, T0 + 1_000, T0 + 9_500]) {
      const optimistic = originalRoom({ currentQ: 2, musicStartedAt: clickAt });
      expect(planOriginalVoiceEvents(optimistic, 'ABCD', clickAt)).toEqual([]);
      // Réponse serveur : nouveau numéro tiré, état cohérent, une seule
      // annonce, celle du nouveau numéro.
      const server = originalRoom({ currentQ: 2, musicStartedAt: clickAt + 300 });
      server.bingo!.currentNumber = 18;
      server.bingo!.drawnNumbers = [3, 42, 18];
      const events = planOriginalVoiceEvents(server, 'ABCD', clickAt + 300);
      expect(events.map((e) => e.number)).toEqual([18]);
    }
    // État incohérent dans l'autre sens : numéro courant absent des tirés
    const incoherent = originalRoom();
    incoherent.bingo!.currentNumber = 18;
    expect(planOriginalVoiceEvents(incoherent, 'ABCD', T0)).toEqual([]);
  });

  test('lecture unique : une nouvelle annonce interrompt la précédente, jamais de superposition', async () => {
    const made: Array<{ url: string; src: string; volume: number; preload: string; currentTime: number; paused: boolean; resolve?: () => void; reject?: (e?: unknown) => void; play(): Promise<void>; pause(): void; load(): void }> = [];
    const player = new OriginalVoicePlayer((url) => {
      const audio = {
        url, src: url, volume: 1, preload: '', currentTime: 1.2, paused: false,
        resolve: undefined as (() => void) | undefined,
        reject: undefined as ((e?: unknown) => void) | undefined,
        play() { return new Promise<void>((res, rej) => { audio.resolve = res; audio.reject = rej; }); },
        pause() { audio.paused = true; },
        load() {},
      };
      made.push(audio);
      return audio;
    });
    const first = player.play(18);
    const firstReject = made[0].reject!;
    const second = player.play(42);
    // Même élément audio réutilisé : c'est lui qui garde le déverrouillage navigateur.
    expect(made).toHaveLength(1);
    expect(made[0].src).toContain('/42.mp3');
    expect(made[0].paused).toBe(true);
    expect(made[0].currentTime).toBe(0);
    firstReject({ name: 'AbortError' });
    expect(await first).toBe('superseded');
    made[0].resolve!();
    expect(await second).toBe('played');
    expect(player.isUnlocked).toBe(true);
    const third = player.play(7);
    const thirdReject = made[0].reject!;
    player.stop();
    expect(made[0].paused).toBe(true);
    thirdReject({ name: 'AbortError' });
    expect(await third).toBe('superseded');
    // Vrai blocage autoplay seulement si NotAllowedError.
    const blockedPlayer = new OriginalVoicePlayer((url) => ({
      url, src: url, volume: 1, preload: '', currentTime: 0, paused: false,
      play: () => Promise.reject({ name: 'NotAllowedError' }),
      pause() {}, load() {},
    } as never));
    expect(await blockedPlayer.play(9)).toBe('blocked');
    expect(blockedPlayer.isUnlocked).toBe(false);
    // Erreur fichier/réseau : pas de cadre « activer la voix ».
    const errorPlayer = new OriginalVoicePlayer((url) => ({
      url, src: url, volume: 1, preload: '', currentTime: 0, paused: false,
      play: () => Promise.reject({ name: 'NotSupportedError' }),
      pause() {}, load() {},
    } as never));
    expect(await errorPlayer.play(9)).toBe('error');
  });

  test('déverrouillage au geste : amorce silencieuse du lecteur unique', async () => {
    const volumes: number[] = [];
    let created = 0;
    const player = new OriginalVoicePlayer((url) => {
      created += 1;
      const audio = {
        url, src: url, preload: '', currentTime: 0, paused: false,
        _volume: 1,
        get volume() { return this._volume; },
        set volume(v: number) { this._volume = v; volumes.push(v); },
        play: () => Promise.resolve(),
        pause() { audio.paused = true; },
        load() {},
      };
      return audio as never;
    });
    expect(await player.unlock()).toBe(true);
    expect(player.isUnlocked).toBe(true);
    expect(volumes).toContain(0);
    expect(await player.play(16)).toBe('played');
    expect(created).toBe(1);
  });

  test('28 phrases d’événements exactes, fichiers présents et légers', () => {
    expect(Object.values(ORIGINAL_EVENT_PHRASES).map((arr) => arr.length)).toEqual([7, 7, 7, 7]);
    expect(ORIGINAL_EVENT_PHRASES.suspense[0]).toBe("Attention… plus qu'un numéro !");
    expect(ORIGINAL_EVENT_PHRASES.quine[6]).toBe("Et c'est la quine ! On applaudit, même les jaloux !");
    expect(ORIGINAL_EVENT_PHRASES.double[4]).toBe("Double quine ! Il y en a un qui a mangé du lion ce soir !");
    expect(ORIGINAL_EVENT_PHRASES.carton[6]).toBe("C'est le carton plein ! On range les jetons et on sort les félicitations !");
    let total = 0;
    for (const category of ['suspense', 'quine', 'double', 'carton'] as const) {
      for (let i = 0; i < 7; i++) {
        expect(originalEventVoiceUrl(category, i)).toBe(`/audio/original-events/${category}-${i + 1}.mp3`);
        const file = join(import.meta.dir, '..', 'public', 'audio', 'original-events', `${category}-${i + 1}.mp3`);
        expect(existsSync(file)).toBe(true);
        const size = statSync(file).size;
        expect(size).toBeGreaterThan(8_000);
        expect(size).toBeLessThan(64_000);
        total += size;
      }
    }
    expect(total).toBeLessThan(1_200_000);
  });

  test('tirage aléatoire sans répétition consécutive dans une catégorie', () => {
    for (const category of ['suspense', 'quine', 'double', 'carton'] as const) {
      let last = -1;
      // rand déterministe balayant toutes les valeurs, y compris les bornes
      for (const r of [0, 0.01, 0.2, 0.4, 0.6, 0.8, 0.99, 0, 0.5, 0.5, 0.99]) {
        const index = pickOriginalEventPhraseIndex(category, last, () => r);
        expect(index).not.toBe(last);
        expect(index).toBeGreaterThanOrEqual(0);
        expect(index).toBeLessThan(7);
        last = index;
      }
    }
  });

  function gridWith(stampedIndexes: number[]) {
    return Array.from({ length: 25 }, (_, i) => ({
      id: `n${i}`, kind: i === 12 ? 'free' as const : 'number' as const,
      label: i === 12 ? '★' : String(i + 1), stamped: i === 12 || stampedIndexes.includes(i),
    }));
  }

  test('suspense : à un numéro de l’étape en cours, une fois par joueur/étape', () => {
    const room = originalRoom();
    room.bingo!.drawnNumbers = [3, 42];
    // p1 : ligne du haut à une case (le 5, pas encore sorti)
    // p2 : même situation, une seule phrase pour les deux côté composant
    room.bingo!.grids = { p1: gridWith([0, 1, 2, 3]), p2: gridWith([20, 21, 22, 23]), p3: gridWith([0, 1]) };
    expect(originalSuspensePlayerIds(room).sort()).toEqual(['p1', 'p2']);
    // Si le numéro attendu est déjà sorti, le joueur n'attend plus un
    // tirage : pas de suspense, il lui suffit de cliquer.
    room.bingo!.drawnNumbers = [3, 42, 5, 25];
    expect(originalSuspensePlayerIds(room)).toEqual([]);
    // Étape 2 : une ligne complète + une deuxième à une case
    room.bingo!.drawnNumbers = [3, 42];
    room.bingo!.originalStage = 2;
    room.bingo!.grids = { p1: gridWith([0, 1, 2, 3, 4, 5, 6, 7, 8]), p2: gridWith([0, 1, 2, 3]) };
    expect(originalSuspensePlayerIds(room)).toEqual(['p1']);
    // Étape 3 : carton à une case
    room.bingo!.originalStage = 3;
    room.bingo!.grids = {
      p1: gridWith(Array.from({ length: 25 }, (_, i) => i).filter((i) => i !== 24)),
      p2: gridWith([0, 1, 2, 3, 4]),
    };
    expect(originalSuspensePlayerIds(room)).toEqual(['p1']);
    // Pendant un arrêt d'étape : aucun suspense, évalué à la relance
    room.bingo!.stageStop = { round: 1, completedStages: [2], winners: { '2': ['p2'] }, nextStage: 3 };
    expect(originalSuspensePlayerIds(room)).toEqual([]);
  });

  test('annonces d’étape : catégorie de l’étape la plus haute, saut d’étape inclus', () => {
    const room = originalRoom();
    expect(originalStageVoiceCategory(room)).toBeNull();
    room.bingo!.stageStop = { round: 1, completedStages: [1], winners: { '1': ['p1'] }, nextStage: 2 };
    expect(originalStageVoiceCategory(room)).toBe('quine');
    room.bingo!.stageStop = { round: 1, completedStages: [2], winners: { '2': ['p1'] }, nextStage: 3 };
    expect(originalStageVoiceCategory(room)).toBe('double');
    // Saut direct quine + double, puis carton en phase scores
    room.bingo!.stageStop = { round: 1, completedStages: [1, 2], winners: { '1': ['p1'], '2': ['p1'] }, nextStage: 3 };
    expect(originalStageVoiceCategory(room)).toBe('double');
    room.phase = 'scores';
    room.bingo!.stageStop = { round: 1, completedStages: [1, 2, 3], winners: { '3': ['p1'] }, nextStage: null };
    expect(originalStageVoiceCategory(room)).toBe('carton');
  });

  test('enchaînement numéro puis suspense sans superposition, étape prioritaire', async () => {
    const made: Array<{ url: string; src: string; volume: number; preload: string; currentTime: number; paused: boolean; onended?: ((...args: never[]) => void) | null; resolve?: () => void; play(): Promise<void>; pause(): void; load(): void }> = [];
    const player = new OriginalVoicePlayer((url) => {
      const audio = {
        url, src: url, volume: 1, preload: '', currentTime: 0, paused: false,
        onended: null as ((...args: never[]) => void) | null,
        resolve: undefined as (() => void) | undefined,
        play() { return new Promise<void>((res) => { audio.resolve = res; }); },
        pause() { audio.paused = true; },
        load() {},
      };
      made.push(audio);
      return audio;
    });
    // File séquentielle : le suspense attend la fin du numéro
    let suspenseStarted = false;
    const chain = player.playUrlAndWait('/audio/original-numbers/18.mp3')
      .then(() => { suspenseStarted = true; return player.playUrlAndWait('/audio/original-events/suspense-1.mp3'); });
    made[0].resolve!();
    await Promise.resolve();
    expect(suspenseStarted).toBe(false); // numéro encore en cours
    made[0].onended!();
    await new Promise((r) => setTimeout(r, 0));
    expect(suspenseStarted).toBe(true);
    expect(made).toHaveLength(1);
    expect(made[0].src).toContain('suspense-1');
    made[0].resolve!(); // lecture du suspense démarrée
    // Annonce d'étape prioritaire : elle interrompt le suspense
    const stage = player.playUrlAndWait('/audio/original-events/quine-1.mp3');
    expect(made[0].paused).toBe(true);
    made[0].resolve!();
    made[0].onended!();
    expect(await stage).toBe('played');
    await chain;
  });

  test('montée uniquement chez l’hôte et sur la TV, bouton son hôte', async () => {
    const app = await Bun.file(join(import.meta.dir, '..', 'src', 'App.tsx')).text();
    expect(app).toContain("isNumberGameType(room.gameType) && isMJ && !tvMode");
    const persistentTv = await Bun.file(join(import.meta.dir, '..', 'src', 'components', 'PersistentTv.tsx')).text();
    expect(persistentTv).toContain('<OriginalNumberVoice');
    expect(persistentTv).toContain('tvMode');
    expect(persistentTv).toContain('listenEnabled={listenEnabled}');
    expect(app).toContain('<OriginalNumberVoice');
    const screen = await Bun.file(join(import.meta.dir, '..', 'src', 'components', 'screens', 'BingoGameScreen.tsx')).text();
    expect(screen).toContain('original-voice-toggle');
    expect(screen).toContain("'voiceOn'");
    expect(screen).toContain("'voiceOff'");
    expect(screen).toContain('Voix activée');
    expect(screen).toContain('Voix coupée');
    const voice = await Bun.file(join(import.meta.dir, '..', 'src', 'components', 'OriginalNumberVoice.tsx')).text();
    expect(voice).toContain("enqueueEvent('suspense')");
    expect(voice).toContain('enqueueEvent(stageCategory, true)');
    expect(voice).toContain('originalEventVoiceUrl(category, i, voiceStyle)');
    expect(voice).toContain("window.addEventListener('pointerdown', unlockFromGesture");
    expect(voice).toContain('voice-unlock-pill');
    expect(voice).not.toContain("bottom: 'calc(16px");
    const css = await Bun.file(join(import.meta.dir, '..', 'src', 'index.css')).text();
    expect(css).toContain('.voice-unlock-pill{position:fixed;right:');
    expect(css).toContain('bottom:calc(104px + env(safe-area-inset-bottom))');
  });
});
