import React, { useEffect, useRef, useState } from 'react';
import { Room } from '../types';
import { effectiveMusicStartedAt, HOST_AUDIO_UNLOCK_EVENT, isMusicalGameType, previewFadeVolume } from '../lib/audioSync';
import { extractDeezerTrackId } from '../lib/deezer';
import { ensurePlayablePreview, fetchTrackPreview, preloadNextPreview, reportAudioStarted } from '../lib/api';
import { TvListenPill } from './TvListenPill';

// Lecteur audio de l'hôte (bingos musicaux + Blind Test), monté une
// seule fois dans App pour survivre aux changements d'écran.
//
// Avant : une iframe widget Deezer créée au début de chaque manche et
// démontée à la révélation, 4 à 6 s avant le premier son sur téléphone,
// pendant que le compteur tournait déjà.
//
// Maintenant : extrait 30 s de l'API Deezer joué dans un <audio> natif
// totalement masqué (aucun titre, pochette ou contrôle : aucun indice),
// préchargé dès le salon d'attente pour la première manche et pendant
// la révélation / l'interlude pour la suivante. Dès que l'audio joue
// réellement (événement « playing »), l'hôte le signale au serveur qui
// démarre le compteur à cet instant : les joueurs gardent leurs 30 s
// (15 s en Blind Test) de musique audible. Widget Deezer en repli si
// l'extrait est indisponible, bouton manuel si le navigateur bloque
// la lecture automatique.
export const HostAudioPlayer: React.FC<{
  room: Room;
  roomCode: string;
  tvMode?: boolean;
  listenEnabled?: boolean;
  onListenEnabledChange?: (enabled: boolean) => void;
}> = ({ room, roomCode, tvMode = false, listenEnabled: controlledListen, onListenEnabledChange }) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const loadedRef = useRef<{ roomCode: string; round: number; preview: string | null } | null>(null);
  const signaledRef = useRef<Set<string>>(new Set());
  // Départ musical programmé à l'échéance du compte à rebours :
  // la musique part à « partez » sans attendre la diffusion de la
  // phase « music » (avant : GO affiché, puis bascule serveur,
  // diffusion, effet client, play() — décalage audible).
  const scheduledRef = useRef<{ roomCode: string; round: number; timer: number } | null>(null);
  const primedRef = useRef<string>('');
  const duckUntilRef = useRef(0);
  const pendingSignalRef = useRef<number | null>(null);
  const lastActionRef = useRef<string>('');
  const [blockedRound, setBlockedRound] = useState<number | null>(null);
  const [fallback, setFallback] = useState<{ round: number; trackId: string } | null>(null);
  const [unavailableRound, setUnavailableRound] = useState<number | null>(null);
  // Écran TV séparé : le son ne démarre qu'après un tap explicite sur
  // la pastille discrète de son TV (politique autoplay des navigateurs
  // et téléviseurs). Chez l'hôte, écoute active d'emblée comme avant.
  const [internalListenEnabled, setInternalListenEnabled] = useState(!tvMode);
  const listenEnabled = controlledListen ?? internalListenEnabled;
  const setListenEnabled = (enabled: boolean) => {
    setInternalListenEnabled(enabled);
    onListenEnabledChange?.(enabled);
  };

  const musical = isMusicalGameType(room.gameType);
  const phase = room.phase;
  const currentQ = room.currentQ;
  const currentTrackId = room.questions[currentQ]?.url
    ? extractDeezerTrackId(room.questions[currentQ].url)
    : null;

  const signal = (round: number) => {
    // La TV écoute en spectatrice : seul l'hôte signale le début
    // audible qui démarre le compteur, sinon double signal.
    if (tvMode) return;
    const signalKey = `${roomCode}:${round}`;
    if (signaledRef.current.has(signalKey)) return;
    signaledRef.current.add(signalKey);
    void reportAudioStarted(roomCode, round);
  };

  const loadPreview = (round: number, preview: string | null) => {
    loadedRef.current = { roomCode, round, preview };
    const audio = audioRef.current;
    if (!audio) return;
    if (preview) {
      if (audio.src !== preview) {
        audio.src = preview;
        audio.load();
      }
    } else {
      audio.removeAttribute('src');
      audio.load();
    }
  };

  const playRound = (round: number, duckMs = 0) => {
    const audio = audioRef.current;
    if (!audio) return;
    if (tvMode && !listenEnabled) return;
    // Sur la TV, se caler sur le temps déjà écoulé de la manche pour
    // entendre la même chose que l'hôte, même en rejoignant en cours.
    const elapsed = tvMode && phase === 'music'
      ? Math.max(0, (Date.now() - effectiveMusicStartedAt(room, Date.now())) / 1000)
      : 0;
    audio.currentTime = Math.min(elapsed, 29);
    // « Partez » par-dessus l'intro : musique en retrait ~650 ms
    // puis pleine, pour entendre la voix sans retarder le départ.
    duckUntilRef.current = duckMs > 0 ? Date.now() + duckMs : 0;
    audio.volume = duckMs > 0 ? 0.25 : 1;
    // Jamais de musique muette : un amorçage encore en vol a pu
    // laisser muted=true, la lecture réelle le retire toujours.
    audio.muted = false;
    const promise = audio.play();
    if (promise) {
      promise
        .then(() => setBlockedRound((r) => (r === round ? null : r)))
        .catch(() => setBlockedRound(round));
    }
  };

  // Amorçage muet du décodeur et déverrouillage du lecteur unique.
  // Appelé pendant le compte à rebours et, via l'événement
  // HOST_AUDIO_UNLOCK_EVENT, dans le geste même du tap Démarrer
  // (hôte) ou de l'activation de l'écoute (TV) : la lecture
  // programmée à « partez » arrive hors geste et ne doit pas être
  // bloquée par le navigateur. Aucun son audible, aucun doublon.
  const primePreview = (endsAt: number | null, force = false) => {
    const el = audioRef.current;
    if (!el || !musical) return;
    if (tvMode && !listenEnabled && !force) return;
    if (!loadedRef.current?.preview || loadedRef.current.roomCode !== roomCode) return;
    const primeKey = `${roomCode}:${loadedRef.current.round}:${el.src}`;
    if (primedRef.current === primeKey) return;
    primedRef.current = primeKey;
    el.muted = true;
    void el.play().then(() => {
      // Si « partez » est déjà passé, la musique programmée est en
      // cours sur ce même lecteur : surtout ne pas la mettre en
      // pause, seulement retirer le muet de l'amorçage.
      if (!endsAt || Date.now() < endsAt) {
        el.pause();
        try { el.currentTime = 0; } catch { /* déjà fermé */ }
      }
      el.muted = false;
    }).catch(() => {
      // Amorçage refusé : oublier la marque pour réessayer au
      // prochain geste ou pendant le compte à rebours.
      if (primedRef.current === primeKey) primedRef.current = '';
      el.muted = false;
    });
  };

  useEffect(() => {
    if (!musical) return;
    const onUnlock = (event: Event) => {
      if (phase !== 'lobby' && phase !== 'countdown' && phase !== 'reveal' && phase !== 'interlude') return;
      const force = !!(event as CustomEvent<{ force?: boolean }>).detail?.force;
      primePreview(phase === 'countdown' ? room.countdownEndsAt ?? null : null, force);
    };
    window.addEventListener(HOST_AUDIO_UNLOCK_EVENT, onUnlock);
    return () => window.removeEventListener(HOST_AUDIO_UNLOCK_EVENT, onUnlock);
    // primePreview lit l'état courant via les valeurs dérivées.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [musical, phase, roomCode, currentQ, room.countdownEndsAt, listenEnabled]);

  useEffect(() => {
    if (!musical) return;
    const audio = audioRef.current;
    if (!audio) return;
    let cancelled = false;

    if (phase === 'scores') {
      audio.pause();
      setFallback(null);
      setBlockedRound(null);
      lastActionRef.current = 'scores';
      return;
    }

    // Salon d'attente : précharger la première manche.
    // Compte à rebours : en plus, amorcer le décodeur (lecture muette
    // brève puis retour à zéro) et PROGRAMMER la lecture exactement
    // à l'échéance serveur, pour que la musique parte sur « partez »
    // sans attendre la diffusion de la phase « music ».
    if (phase === 'lobby' || phase === 'countdown') {
      const endsAt = phase === 'countdown' ? room.countdownEndsAt : null;
      const key = `${phase}:${roomCode}:${currentQ}:${currentTrackId || ''}:${endsAt || ''}:${listenEnabled ? 'on' : 'off'}`;
      if (lastActionRef.current === key) return;
      lastActionRef.current = key;
      if (scheduledRef.current) {
        window.clearTimeout(scheduledRef.current.timer);
        scheduledRef.current = null;
      }
      audio.pause();
      setFallback(null);
      const ensurePreview = async (): Promise<boolean> => {
        if (loadedRef.current?.roomCode === roomCode && loadedRef.current?.round === currentQ && loadedRef.current.preview) {
          return true;
        }
        if (!currentTrackId) return false;
        const preview = await fetchTrackPreview(currentTrackId);
        if (cancelled) return false;
        if (!preview && !tvMode) {
          // Titre sans extrait (droits Deezer) : le serveur échange
          // la question, la diffusion relance cet effet avec le
          // nouveau titre. Sans échange possible, repli widget.
          const ensured = await ensurePlayablePreview(roomCode, currentQ);
          if (cancelled || ensured.swapped) return false;
          if (ensured.preview) {
            loadPreview(currentQ, ensured.preview);
            return true;
          }
        }
        loadPreview(currentQ, preview);
        return !!preview;
      };
      void ensurePreview().then((ready) => {
        if (cancelled || !ready) return;
        const el = audioRef.current;
        if (!el) return;
        // Amorçage décodeur/réseau : sans lui, play() à l'échéance
        // peut encore attendre le premier buffer Deezer. Le même
        // amorçage a déjà pu avoir lieu dans le geste Démarrer.
        primePreview(endsAt);
        if (phase === 'countdown' && endsAt && (!tvMode || listenEnabled)) {
          const delay = Math.max(0, endsAt - Date.now());
          const timer = window.setTimeout(() => {
            scheduledRef.current = null;
            playRound(currentQ, 650);
          }, delay);
          scheduledRef.current = { roomCode, round: currentQ, timer };
        }
      });
      return () => {
        cancelled = true;
        if (scheduledRef.current?.roomCode === roomCode && scheduledRef.current?.round === currentQ) {
          window.clearTimeout(scheduledRef.current.timer);
          scheduledRef.current = null;
        }
      };
    }

    // Révélation / interlude : couper le son, précharger la manche
    // suivante (URL d'extrait seule, fournie par le serveur à l'hôte).
    if (phase === 'reveal' || phase === 'interlude') {
      const baseRound = phase === 'interlude' ? (room.interludeRound ?? currentQ) : currentQ;
      const nextRound = baseRound + 1;
      const key = `${phase}:${roomCode}:${baseRound}`;
      if (lastActionRef.current === key) return;
      lastActionRef.current = key;
      audio.pause();
      setFallback(null);
      setBlockedRound(null);
      if (!tvMode && nextRound < room.questions.length && (loadedRef.current?.roomCode !== roomCode || loadedRef.current?.round !== nextRound)) {
        void preloadNextPreview(roomCode).then(async ({ round, preview }) => {
          if (cancelled || round !== nextRound) return;
          if (!preview) {
            const ensured = await ensurePlayablePreview(roomCode, nextRound);
            if (cancelled || ensured.swapped) return;
            loadPreview(nextRound, ensured.preview);
            return;
          }
          loadPreview(nextRound, preview);
        });
      }
      return;
    }

    if (phase !== 'music') return;
    const key = `music:${roomCode}:${currentQ}:${currentTrackId || ''}:${listenEnabled ? 'on' : 'off'}`;
    if (lastActionRef.current === key) return;
    lastActionRef.current = key;
    setUnavailableRound(null);
    // Lecture déjà programmée/partie à « partez » : ne pas la
    // relancer, signaler le début audible maintenant que le serveur
    // est en phase music.
    if (!audio.paused && loadedRef.current?.roomCode === roomCode && loadedRef.current?.round === currentQ && loadedRef.current.preview) {
      setFallback(null);
      signal(currentQ);
      return;
    }

    // Extrait déjà préchargé pour cette manche : lecture quasi immédiate.
    if (loadedRef.current?.roomCode === roomCode && loadedRef.current?.roomCode === roomCode && loadedRef.current?.round === currentQ && loadedRef.current.preview) {
      setFallback(null);
      playRound(currentQ);
      return;
    }

    if (!currentTrackId) {
      // Aucun lecteur possible : démarrer le compteur sans attendre.
      setUnavailableRound(currentQ);
      signal(currentQ);
      return;
    }

    // Pas de préchargement (première manche sans lobby, reprise…) :
    // récupérer l'extrait puis jouer ; repli widget si indisponible.
    void fetchTrackPreview(currentTrackId).then(async (preview) => {
      if (cancelled) return;
      if (preview) {
        loadPreview(currentQ, preview);
        setFallback(null);
        playRound(currentQ);
        return;
      }
      if (!tvMode) {
        const ensured = await ensurePlayablePreview(roomCode, currentQ);
        if (cancelled || ensured.swapped) return;
        if (ensured.preview) {
          loadPreview(currentQ, ensured.preview);
          setFallback(null);
          playRound(currentQ);
          return;
        }
      }
      loadedRef.current = { roomCode, round: currentQ, preview: null };
      setFallback({ round: currentQ, trackId: currentTrackId });
    });

    return () => {
      cancelled = true;
    };
    // room.questions / interludeRound lus via les valeurs dérivées ci-dessus
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [musical, phase, currentQ, currentTrackId, roomCode, room.interludeRound, room.questions.length, room.countdownEndsAt, listenEnabled]);

  // Chien de garde audible : si, manche lancée, le lecteur est en
  // pause, muet ou n'avance pas (amorçage tardif, autoplay refusé
  // sans rejet, pause parasite), on relance une fois puis on affiche
  // le bouton « Lancer la musique » plutôt qu'un silence inexpliqué.
  useEffect(() => {
    if (!musical || phase !== 'music' || !listenEnabled) return;
    if (fallback && fallback.round === currentQ) return;
    let retried = false;
    const check = () => {
      const audio = audioRef.current;
      if (!audio || !loadedRef.current?.preview || loadedRef.current.round !== currentQ) return;
      const audible = !audio.paused && !audio.muted && audio.volume > 0 && audio.currentTime > 0.05;
      if (audible) return;
      if (!retried) {
        retried = true;
        audio.muted = false;
        if (audio.volume <= 0) audio.volume = 1;
        void audio.play().catch(() => setBlockedRound(currentQ));
      } else {
        setBlockedRound(currentQ);
      }
    };
    const first = window.setTimeout(check, 1500);
    const second = window.setTimeout(check, 3500);
    return () => { window.clearTimeout(first); window.clearTimeout(second); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [musical, phase, currentQ, listenEnabled, fallback]);

  if (!musical) return null;

  return (
    <>
      <div className="bingo-hidden-player" aria-hidden="true">
        <audio
          ref={audioRef}
          preload="auto"
          tabIndex={-1}
          onTimeUpdate={(e) => {
            const el = e.currentTarget;
            const duck = Date.now() < duckUntilRef.current ? 0.25 : 1;
            el.volume = previewFadeVolume(room.gameType, el.currentTime, el.duration) * duck;
          }}
          onPlaying={() => {
            if (loadedRef.current?.roomCode !== roomCode || loadedRef.current?.round !== currentQ) return;
            if (phase === 'music') {
              setBlockedRound(null);
              signal(currentQ);
            } else if (phase === 'countdown') {
              // Partie à « partez » avant l'arrivée locale de la
              // phase music : signal émis dès la bascule (effet
              // ci-dessus), le compteur part sur l'audible réel.
              pendingSignalRef.current = currentQ;
            }
          }}
        />
        {fallback && phase === 'music' && fallback.round === currentQ && listenEnabled && (
          <iframe
            title="Lecteur audio masqué"
            scrolling="no"
            frameBorder="0"
            tabIndex={-1}
            allow="autoplay;clipboard-write;encrypted-media;fullscreen;picture-in-picture"
            src={`https://widget.deezer.com/widget/dark/track/${fallback.trackId}?autoplay=1`}
            onLoad={() => {
              // Le widget ne signale pas le début audible : délai borné
              // après chargement, le compteur démarre alors.
              const round = fallback.round;
              setTimeout(() => signal(round), 3000);
            }}
          />
        )}
      </div>
      {tvMode && controlledListen === undefined && !listenEnabled && (
        <button
          type="button"
          className="tv-listen-pill"
          aria-pressed={false}
          aria-label="Activer le son de la TV"
          title="Activer le son de la TV"
          onClick={() => {
            setListenEnabled(true);
            const audio = audioRef.current;
            if (phase === 'music') {
              if (loadedRef.current?.roomCode === roomCode && loadedRef.current?.roomCode === roomCode && loadedRef.current?.round === currentQ && loadedRef.current.preview) {
                // Lecture dans le geste du tap, calée sur la manche.
                const elapsed = Math.max(0, (Date.now() - effectiveMusicStartedAt(room, Date.now())) / 1000);
                if (audio) {
                  audio.currentTime = Math.min(elapsed, 29);
                  audio.volume = 1;
                  audio.muted = false;
                  void audio.play().catch(() => setBlockedRound(currentQ));
                }
              } else if (currentTrackId) {
                void fetchTrackPreview(currentTrackId).then((preview) => {
                  if (preview) {
                    loadPreview(currentQ, preview);
                    const el = audioRef.current;
                    if (el) {
                      const elapsed = Math.max(0, (Date.now() - effectiveMusicStartedAt(room, Date.now())) / 1000);
                      el.currentTime = Math.min(elapsed, 29);
                      el.volume = 1;
                      el.muted = false;
                      void el.play().catch(() => setBlockedRound(currentQ));
                    }
                  } else {
                    setFallback({ round: currentQ, trackId: currentTrackId });
                  }
                });
              }
            } else if (audio && audio.src) {
              // Amorcer le lecteur dans le geste, sans bruit dans le salon.
              audio.muted = true;
              void audio.play().then(() => {
                audio.pause();
                audio.currentTime = 0;
                audio.muted = false;
              }).catch(() => { audio.muted = false; });
            }
          }}
        >
          <span aria-hidden="true">🔇</span>
        </button>
      )}
      {tvMode && controlledListen === undefined && listenEnabled && (
        <TvListenPill
          enabled
          onToggle={() => {
            setListenEnabled(false);
            audioRef.current?.pause();
            setFallback(null);
          }}
        />
      )}
      {blockedRound === currentQ && phase === 'music' && listenEnabled && (
        tvMode ? (
          <TvListenPill enabled onToggle={() => playRound(currentQ)} />
        ) : (
          <button
            type="button"
            className="host-audio-blocked"
            onClick={() => playRound(currentQ)}
          >
            ▶️ Lancer la musique
          </button>
        )
      )}
      {unavailableRound === currentQ && phase === 'music' && (
        <div className="host-audio-blocked" role="status">
          ⚠️ Lecteur indisponible pour ce titre
        </div>
      )}
    </>
  );
};
