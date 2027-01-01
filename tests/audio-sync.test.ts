import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  AUDIO_SYNC_GRACE_MS,
  applyAudioStarted,
  audioPreviewIdentity,
  isCurrentAudioPreview,
  audioSyncPending,
  effectiveMusicStartedAt,
  isMusicalGameType,
  previewFadeVolume,
} from '../src/lib/audioSync';
import { recordBingoTap } from '../src/server/game';
import { Room } from '../src/types';

const T0 = 1_000_000;

function bingoRoom(partial: Partial<Room> = {}): Room {
  return {
    title: 'Test',
    gameType: 'bingo_classique',
    hostPlays: true,
    questions: Array.from({ length: 40 }, (_, i) => ({
      id: i + 1,
      url: `https://www.deezer.com/track/${1000 + i}`,
      title: `Titre ${i + 1}`,
      choices: [`Artiste ${i + 1}`, 'Faux 1', 'Faux 2', 'Faux 3'],
      answer: 0,
    })),
    phase: 'music',
    currentQ: 0,
    players: { p1: { id: 'p1', name: 'P1', avatar: 'a' } },
    answers: {},
    scores: {},
    musicStartedAt: T0,
    createdAt: T0,
    bingo: {
      size: 4,
      poolSize: 40,
      grids: { p1: [{ id: 'c1', kind: 'song', label: 'Titre 1', stamped: false }] },
      attempts: {},
      milestones: {},
      announcements: [],
    },
    bingoInternal: {
      cellQuestion: { p1: { c1: 0 } },
      cellCategory: { p1: {} },
      attemptCorrect: {},
      revealedRounds: [],
    },
    ...partial,
  } as Room;
}

describe('synchronisation audio / compteur', () => {
  test('jeux musicaux : blind test, survie et bingos musicaux, pas Original ni quiz', () => {
    expect(isMusicalGameType('blindtest')).toBe(true);
    // Régression Légende solo sans son : sans blind_survie ici, le
    // lecteur hôte ne se monte pas et aucun extrait Deezer ne part.
    expect(isMusicalGameType('blind_survie')).toBe(true);
    expect(isMusicalGameType('bingo_classique')).toBe(true);
    expect(isMusicalGameType('bingo_express')).toBe(true);
    expect(isMusicalGameType('bingo_defi')).toBe(true);
    expect(isMusicalGameType('bingo_original')).toBe(false);
    expect(isMusicalGameType('quiz')).toBe(false);
  });

  test('avant le signal de lecture, le compteur est en attente et gelé', () => {
    const room = bingoRoom();
    expect(audioSyncPending(room, T0 + 4000)).toBe(true);
    expect(effectiveMusicStartedAt(room, T0 + 4000)).toBe(T0 + AUDIO_SYNC_GRACE_MS);
  });

  test('le signal hôte décale le départ du compteur au moment audible', () => {
    const room = bingoRoom();
    expect(applyAudioStarted(room, 0, T0 + 4500)).toBe(true);
    expect(room.musicStartedAt).toBe(T0 + 4500);
    expect(room.audioStartedRound).toBe(0);
    expect(audioSyncPending(room, T0 + 4600)).toBe(false);
    expect(effectiveMusicStartedAt(room, T0 + 4600)).toBe(T0 + 4500);
    // Un second signal pour la même manche ne redécale rien
    expect(applyAudioStarted(room, 0, T0 + 9000)).toBe(false);
    expect(room.musicStartedAt).toBe(T0 + 4500);
  });

  test('Blind Test Survie : compteur gelé avant le son, signal audible accepté', () => {
    const room = bingoRoom({ gameType: 'blind_survie' as Room['gameType'] });
    expect(audioSyncPending(room, T0 + 1000)).toBe(true);
    expect(effectiveMusicStartedAt(room, T0 + 1000)).toBe(T0 + AUDIO_SYNC_GRACE_MS);
    expect(applyAudioStarted(room, 0, T0 + 1200)).toBe(true);
    expect(room.musicStartedAt).toBe(T0 + 1200);
    expect(room.audioStartedRound).toBe(0);
    expect(audioSyncPending(room, T0 + 1300)).toBe(false);
  });

  test('revanche Survie : ancien extrait manche 0 et ancien signal ne sont pas réutilisés', () => {
    const oldLoaded = {
      roomCode: 'SURV1', rematchCount: 0, round: 0, trackId: '111', preview: 'old.mp3',
    };
    // Même salle et même manche 0 après revanche, mais nouvelle partie
    // et nouveau titre : l'ancien extrait doit être rejeté.
    expect(isCurrentAudioPreview(oldLoaded, 'SURV1', 1, 0, '222')).toBe(false);
    expect(isCurrentAudioPreview(oldLoaded, 'SURV1', 0, 0, '222')).toBe(false);
    expect(isCurrentAudioPreview(oldLoaded, 'SURV1', 0, 0, '111')).toBe(true);
    expect(audioPreviewIdentity('SURV1', 0, 0, '111')).not.toBe(
      audioPreviewIdentity('SURV1', 1, 0, '222'),
    );
    const player = readFileSync(join(import.meta.dir, '../src/components/HostAudioPlayer.tsx'), 'utf8');
    expect(player).toContain('room.rematchCount');
    expect(player).toContain('isCurrentAudioPreview');
    const routes = readFileSync(join(import.meta.dir, '../src/server/routes.ts'), 'utf8');
    const rematch = routes.slice(routes.indexOf("apiRouter.post('/rooms/:code/rematch'"));
    expect(rematch.slice(0, 3000)).toContain('room.audioStartedRound = null;');
  });

  test('signal refusé : mauvaise manche, phase révélation, Original', () => {
    expect(applyAudioStarted(bingoRoom(), 1, T0 + 1000)).toBe(false);
    expect(applyAudioStarted(bingoRoom({ phase: 'reveal' }), 0, T0 + 1000)).toBe(false);
    expect(applyAudioStarted(bingoRoom({ gameType: 'bingo_original' }), 0, T0 + 1000)).toBe(false);
  });

  test('sans signal, le compteur démarre après le délai de grâce borné', () => {
    const room = bingoRoom();
    const after = T0 + AUDIO_SYNC_GRACE_MS + 1000;
    expect(audioSyncPending(room, after)).toBe(false);
    expect(effectiveMusicStartedAt(room, after)).toBe(T0 + AUDIO_SYNC_GRACE_MS);
  });

  test('tap bingo refusé pendant le démarrage, accepté dès la musique audible', () => {
    const room = bingoRoom();
    const early = recordBingoTap(room, 'p1', 'c1', T0 + 3000);
    expect('error' in early).toBe(true);
    applyAudioStarted(room, 0, T0 + 4500);
    const ok = recordBingoTap(room, 'p1', 'c1', T0 + 5000);
    expect('error' in ok).toBe(false);
  });

  test('tap bingo accepté après le délai de grâce même sans signal', () => {
    const room = bingoRoom();
    const ok = recordBingoTap(room, 'p1', 'c1', T0 + AUDIO_SYNC_GRACE_MS + 1000);
    expect('error' in ok).toBe(false);
  });
});

describe('fondu de fin d’extrait bingo 30 s', () => {
  test('volume plein puis fondu sur les 1,5 dernières secondes', () => {
    expect(previewFadeVolume('bingo_classique', 10, 30)).toBe(1);
    expect(previewFadeVolume('bingo_express', 28.5, 30)).toBe(1);
    expect(previewFadeVolume('bingo_defi', 29.25, 30)).toBeCloseTo(0.5);
    expect(previewFadeVolume('bingo_classique', 30, 30)).toBe(0);
  });
  test('Blind Test, Survie et Original : aucun fondu', () => {
    expect(previewFadeVolume('blindtest', 14.9, 30)).toBe(1);
    expect(previewFadeVolume('blind_survie', 14.9, 30)).toBe(1);
    expect(previewFadeVolume('bingo_original', 29.9, 30)).toBe(1);
    expect(previewFadeVolume('bingo_classique', 29, NaN)).toBe(1);
  });
});

describe('lecteur hôte : extrait natif préchargé, widget en repli', () => {
  const player = readFileSync(join(import.meta.dir, '../src/components/HostAudioPlayer.tsx'), 'utf8');
  const bingoScreen = readFileSync(
    join(import.meta.dir, '../src/components/screens/BingoGameScreen.tsx'),
    'utf8'
  );
  const indexHtml = readFileSync(join(import.meta.dir, '../index.html'), 'utf8');
  const app = readFileSync(join(import.meta.dir, '../src/App.tsx'), 'utf8');
  const audioLib = readFileSync(join(import.meta.dir, '../src/lib/audio.ts'), 'utf8');
  const persistentTv = readFileSync(join(import.meta.dir, '../src/components/PersistentTv.tsx'), 'utf8');
  const serviceWorker = readFileSync(join(import.meta.dir, '../public/sw.js'), 'utf8');

  test('audio natif masqué, préchargement lobby et manche suivante', () => {
    expect(player).toContain('<audio');
    expect(player).toContain('preload="auto"');
    expect(player).toContain('preloadNextPreview');
    expect(player).toContain("phase === 'lobby'");
    expect(player).toContain('reportAudioStarted');
    expect(player).not.toContain('currentQ.title');
  });

  test('widget Deezer uniquement en repli, plus dans l’écran bingo', () => {
    expect(player).toContain('widget.deezer.com');
    expect(bingoScreen).not.toContain('widget.deezer.com');
    expect(bingoScreen).not.toContain('<iframe');
  });

  test('geste Démarrer : voix et lecteur musical amorcés avant tout await', () => {
    const start = app.slice(app.indexOf('const handleStartGame'));
    const unlockAt = start.indexOf('void unlockSoundboard();');
    const hostUnlockAt = start.indexOf('requestHostAudioUnlock();');
    const awaitAt = start.indexOf('await dbSet');
    expect(unlockAt).toBeGreaterThan(-1);
    expect(hostUnlockAt).toBeGreaterThan(-1);
    expect(unlockAt).toBeLessThan(awaitAt);
    expect(hostUnlockAt).toBeLessThan(awaitAt);
    expect(player).toContain('HOST_AUDIO_UNLOCK_EVENT');
    expect(player).toContain('primePreview(endsAt)');
    expect(persistentTv).toContain('requestHostAudioUnlock(true)');
    // L'amorçage silencieux ne coupe jamais un son réel en cours,
    // et un premier échec ne consomme pas le seul geste autorisé.
    expect(audioLib).toContain("!player.paused && player.src && !player.src.startsWith('data:')");
    expect(app).not.toContain("window.addEventListener('pointerdown', unlock, { once: true })");
    // Nouveau cache statique : le téléphone récupère le bundle corrigé.
    expect(serviceWorker).toContain('piza-house-static-v33');
  });

  test('preconnect aux domaines Deezer', () => {
    expect(indexHtml).toContain('https://api.deezer.com');
    expect(indexHtml).toContain('https://widget.deezer.com');
  });
});
