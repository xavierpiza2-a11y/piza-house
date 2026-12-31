import React, { useEffect, useRef, useState } from 'react';
import { Room, isNumberGameType } from '../types';
import { numberGameMax } from '../lib/bingo';
import { ts } from '../lib/constants';
import {
  ORIGINAL_EVENT_PHRASES,
  OriginalVoiceEventCategory,
  OriginalVoicePlayer,
  originalEventVoiceUrl,
  originalNumberVoiceUrl,
  originalStageVoiceCategory,
  originalSuspensePlayerIds,
  pickOriginalEventPhraseIndex,
  planOriginalVoiceEvents,
} from '../lib/originalVoice';
import {
  lotoVoiceEventUrl,
  lotoVoiceRelanceIndex,
  normalizeLotoVoiceId,
} from '../lib/lotoVoices';
import { TvListenPill } from './TvListenPill';

// Voix du Bingo Original : numéros et annonces d'événements (suspense,
// quine, double quine, carton plein). Monté uniquement chez l'hôte et
// sur l'écran TV (jamais sur les téléphones des joueurs) dès le salon
// d'attente pour précharger les banques. Une seule lecture à la fois :
// le suspense s'enchaîne après l'annonce du numéro, une annonce
// d'étape est prioritaire et interrompt proprement ce qui joue, et
// toute transition (pause, coupure du son, fin de partie) annule les
// événements périmés, jamais de superposition ni de rejeu.
export const OriginalNumberVoice: React.FC<{
  room: Room;
  roomCode: string;
  tvMode?: boolean;
  listenEnabled?: boolean;
  onListenEnabledChange?: (enabled: boolean) => void;
}> = ({ room, roomCode, tvMode = false, listenEnabled: controlledListen, onListenEnabledChange }) => {
  const playedRef = useRef<Set<string>>(new Set());
  const suspenseSeenRef = useRef<Set<string>>(new Set());
  const stageSeenRef = useRef<Set<string>>(new Set());
  const lastPhraseRef = useRef<Record<string, number>>({});
  const playerRef = useRef<OriginalVoicePlayer | null>(null);
  if (!playerRef.current) playerRef.current = new OriginalVoicePlayer();
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const queueGenerationRef = useRef(0);
  const sessionRef = useRef<string | null>(null);
  const initializedRef = useRef(false);
  const pendingBlockedRef = useRef<{ url: string; fallbackUrl?: string; key?: string } | null>(null);
  const voiceStyle = normalizeLotoVoiceId(room.lotoVoiceStyle ?? room.bingo?.voiceStyle);
  const [blocked, setBlocked] = useState(false);
  // Écran TV séparé : pastille son discrète pour débloquer le son
  // du téléviseur au tap, sans gros bouton encombrant.
  const [internalListenEnabled, setInternalListenEnabled] = useState(!tvMode);
  const listenEnabled = controlledListen ?? internalListenEnabled;
  const setListenEnabled = (enabled: boolean) => {
    setInternalListenEnabled(enabled);
    onListenEnabledChange?.(enabled);
  };

  // Préchargement de la seule voix choisie dès le lobby : numéros,
  // 28 annonces d'événements et relances. Changer de voix en partie
  // précharge la nouvelle banque sans interrompre l'annonce en cours.
  useEffect(() => {
    const audios: HTMLAudioElement[] = [];
    const preload = (url: string) => {
      const a = new Audio(url);
      a.preload = 'auto';
      a.load();
      audios.push(a);
    };
    for (let n = 1; n <= numberGameMax(room.gameType); n++) preload(originalNumberVoiceUrl(n, voiceStyle));
    (Object.keys(ORIGINAL_EVENT_PHRASES) as OriginalVoiceEventCategory[]).forEach((category) => {
      ORIGINAL_EVENT_PHRASES[category].forEach((_, i) => preload(originalEventVoiceUrl(category, i, voiceStyle)));
    });
    if (voiceStyle !== 'classique') {
      for (let i = 0; i < 7; i += 1) preload(lotoVoiceEventUrl('relance', i, voiceStyle));
    }
    return () => audios.forEach((a) => { a.pause(); a.removeAttribute('src'); });
  }, [room.gameType, voiceStyle]);

  // Démontage : aucune annonce ne survit à l'écran
  useEffect(() => () => {
    queueGenerationRef.current += 1;
    playerRef.current?.stop();
  }, []);

  const bingo = room.bingo;
  const hardSilent = (tvMode && !listenEnabled)
    || !isNumberGameType(room.gameType)
    || !!room.pausedAt
    || !!bingo?.autoPaused
    || bingo?.voiceEnabled === false;

  // Déverrouillage navigateur : le premier toucher de l'hôte (démarrer,
  // tamponner, bouton Voix…) amorce le lecteur unique en silence. Ainsi
  // les numéros suivants parlent sans cadre, même si la partie a été
  // lancée avant que le navigateur autorise le son. Si une annonce était
  // réellement bloquée, elle repart juste après ce geste.
  useEffect(() => {
    const unlockFromGesture = () => {
      const player = playerRef.current!;
      if (player.isUnlocked) return;
      void player.unlock().then((ok) => {
        if (!ok || hardSilent) return;
        const pending = pendingBlockedRef.current;
        if (!pending) return;
        pendingBlockedRef.current = null;
        setBlocked(false);
        if (pending.key) playedRef.current.add(pending.key);
        queueGenerationRef.current += 1;
        const generation = queueGenerationRef.current;
        queueRef.current = player.playUrlAndWait(pending.url, pending.fallbackUrl).then((result) => {
          if (generation !== queueGenerationRef.current) return;
          if (result === 'blocked') {
            pendingBlockedRef.current = pending;
            setBlocked(true);
          } else if (result === 'played') {
            setBlocked(false);
          }
        });
      });
    };
    window.addEventListener('pointerdown', unlockFromGesture, { capture: true });
    window.addEventListener('keydown', unlockFromGesture, { capture: true });
    return () => {
      window.removeEventListener('pointerdown', unlockFromGesture, { capture: true });
      window.removeEventListener('keydown', unlockFromGesture, { capture: true });
    };
  }, [hardSilent]);

  useEffect(() => {
    const player = playerRef.current!;
    const session = `${roomCode}:${room.createdAt}:${room.rematchCount || 0}`;
    if (sessionRef.current !== session) {
      sessionRef.current = session;
      playedRef.current = new Set();
      suspenseSeenRef.current = new Set();
      stageSeenRef.current = new Set();
      initializedRef.current = false;
      queueGenerationRef.current += 1;
      queueRef.current = Promise.resolve();
      player.stop();
    }

    const stage = bingo?.originalStage || 1;
    const suspenseIds = originalSuspensePlayerIds(room);
    const suspenseKeys = suspenseIds.map((id) => `${stage}:${id}`);
    const stageCategory = originalStageVoiceCategory(room);
    const stageKey = bingo?.stageStop
      ? `${bingo.stageStop.round}:${bingo.stageStop.completedStages.join('-')}:${Object.values(bingo.stageStop.winners).flat().join(',')}`
      : null;

    const markSeen = () => {
      suspenseKeys.forEach((key) => suspenseSeenRef.current.add(key));
      if (stageKey) stageSeenRef.current.add(stageKey);
    };

    const enqueue = (url: string, options: { priority?: boolean; key?: string; delayMs?: number; fallbackUrl?: string } = {}) => {
      if (options.priority) {
        // Prioritaire (nouveau numéro, annonce d'étape) : la file est
        // annulée et la lecture en cours interrompue tout de suite.
        queueGenerationRef.current += 1;
        queueRef.current = Promise.resolve();
        player.stop();
      }
      const generation = queueGenerationRef.current;
      queueRef.current = queueRef.current.then(async () => {
        if (options.delayMs) await new Promise((resolve) => setTimeout(resolve, options.delayMs));
        if (generation !== queueGenerationRef.current) return;
        const result = await player.playUrlAndWait(url, options.fallbackUrl);
        if (generation !== queueGenerationRef.current) return;
        if (result === 'played') {
          pendingBlockedRef.current = null;
          setBlocked(false);
        }
        if (result === 'blocked') {
          // Lecture automatique bloquée par le navigateur (surtout TV) :
          // un tap activera le son et jouera cette annonce, sans boucle.
          if (options.key) playedRef.current.delete(options.key);
          pendingBlockedRef.current = { url, fallbackUrl: options.fallbackUrl, key: options.key };
          setBlocked(true);
        }
        // 'superseded' : remplacée par plus récent, rien à signaler.
      });
    };

    const enqueueEvent = (category: OriginalVoiceEventCategory, priority = false) => {
      const style = voiceStyle;
      const lastKey = `${style}:${category}`;
      const index = pickOriginalEventPhraseIndex(
        category,
        lastPhraseRef.current[lastKey] ?? -1,
        Math.random,
        style,
      );
      lastPhraseRef.current[lastKey] = index;
      enqueue(originalEventVoiceUrl(category, index, style), {
        priority,
        fallbackUrl: originalEventVoiceUrl(category, index),
      });
    };

    // Première observation (montage ou nouvelle partie) : l'état déjà
    // présent n'est pas rejoué, seuls les nouveaux événements parlent.
    const firstObservation = !initializedRef.current;
    initializedRef.current = true;

    if (hardSilent || room.phase === 'lobby' || room.phase === 'countdown') {
      queueGenerationRef.current += 1;
      queueRef.current = Promise.resolve();
      player.stop();
      markSeen();
      return;
    }

    // Annonce d'étape : prioritaire, une seule phrase pour l'étape la
    // plus haute franchie, même en cas de saut d'étape.
    if (stageCategory && stageKey && !stageSeenRef.current.has(stageKey)) {
      stageSeenRef.current.add(stageKey);
      markSeen();
      if (!firstObservation) enqueueEvent(stageCategory, true);
      return;
    }
    if (bingo?.stageStop || room.phase !== 'music') {
      // Arrêt d'étape déjà annoncé, scores ou autre phase : silence,
      // et le suspense de l'étape suivante sera évalué à la relance.
      if (room.phase === 'scores' && !bingo?.stageStop) {
        queueGenerationRef.current += 1;
        queueRef.current = Promise.resolve();
        player.stop();
      }
      markSeen();
      return;
    }

    // Numéro sortant : prioritaire sur un suspense encore en file.
    const events = planOriginalVoiceEvents(room, roomCode, ts(), playedRef.current);
    events.forEach((ev) => {
      if (playedRef.current.has(ev.key)) return;
      playedRef.current.add(ev.key);
      const style = voiceStyle;
      enqueue(originalNumberVoiceUrl(ev.number, style), {
        priority: true,
        key: ev.key,
        delayMs: ev.delayMs,
        fallbackUrl: originalNumberVoiceUrl(ev.number),
      });
      if (style !== 'classique') {
        const relanceIndex = lotoVoiceRelanceIndex(
          `${roomCode}:${room.createdAt}:${room.rematchCount || 0}`,
          (bingo?.drawnNumbers || []).length,
        );
        if (relanceIndex != null) {
          enqueue(lotoVoiceEventUrl('relance', relanceIndex, style));
        }
      }
    });

    // Suspense : une seule phrase si un ou plusieurs joueurs passent
    // à un numéro de l'étape en cours, enchaînée après le numéro.
    const newSuspense = suspenseKeys.filter((key) => !suspenseSeenRef.current.has(key));
    markSeen();
    if (newSuspense.length > 0 && !firstObservation) {
      enqueueEvent('suspense');
    }

    // room entier : toute transition (tirage, tampon, pause, arrêt,
    // relance, toggle son) recalcule sans doublon grâce aux refs.
  }, [room, roomCode, hardSilent, bingo?.originalStage, bingo?.stageStop]);

  if (tvMode && controlledListen === undefined && !listenEnabled && bingo?.voiceEnabled !== false) {
    return (
      <button
        type="button"
        className="tv-listen-pill"
        aria-pressed={false}
        aria-label="Activer le son de la TV"
        title="Activer le son de la TV"
        onClick={() => {
          setListenEnabled(true);
          // Amorcer le son dans le geste du tap, sans bruit.
          const primer = new Audio(originalNumberVoiceUrl(1));
          primer.volume = 0;
          void primer.play().then(() => primer.pause()).catch(() => {});
          const pending = pendingBlockedRef.current;
          if (pending) {
            pendingBlockedRef.current = null;
            setBlocked(false);
            if (pending.key) playedRef.current.add(pending.key);
            queueGenerationRef.current += 1;
            const generation = queueGenerationRef.current;
            queueRef.current = playerRef.current!.playUrlAndWait(pending.url, pending.fallbackUrl).then((result) => {
              if (generation === queueGenerationRef.current && result === 'blocked') {
                pendingBlockedRef.current = pending;
                setBlocked(true);
              }
            });
          }
        }}
      >
        <span aria-hidden="true">🔇</span>
      </button>
    );
  }
  if (!blocked || hardSilent) {
    return tvMode && controlledListen === undefined && listenEnabled && bingo?.voiceEnabled !== false ? (
      <TvListenPill enabled onToggle={() => setListenEnabled(false)} />
    ) : null;
  }
  if (tvMode) {
    return (
      <TvListenPill
        enabled={listenEnabled}
        onToggle={() => {
          const pending = pendingBlockedRef.current;
          setBlocked(false);
          if (!pending) return;
          pendingBlockedRef.current = null;
          if (pending.key) playedRef.current.add(pending.key);
          queueGenerationRef.current += 1;
          const generation = queueGenerationRef.current;
          queueRef.current = playerRef.current!.playUrlAndWait(pending.url, pending.fallbackUrl).then((result) => {
            if (generation === queueGenerationRef.current && result === 'blocked') {
              pendingBlockedRef.current = pending;
              setBlocked(true);
            }
          });
        }}
      />
    );
  }
  return (
    <button
      type="button"
      className="voice-unlock-pill"
      aria-label="Activer la voix des numéros"
      onClick={() => {
        const pending = pendingBlockedRef.current;
        setBlocked(false);
        if (!pending) return;
        pendingBlockedRef.current = null;
        if (pending.key) playedRef.current.add(pending.key);
        queueGenerationRef.current += 1;
        const generation = queueGenerationRef.current;
        queueRef.current = playerRef.current!.playUrlAndWait(pending.url, pending.fallbackUrl).then((result) => {
          if (generation === queueGenerationRef.current && result === 'blocked') {
            pendingBlockedRef.current = pending;
            setBlocked(true);
          }
        });
      }}
    >
      🔊 Toucher pour activer la voix
    </button>
  );
};
