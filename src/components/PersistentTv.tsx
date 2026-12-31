import React, { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import type { Room } from '../types';
import {
  autoPairTvFromThisBrowser,
  dbOn,
  getTvState,
  reportTvListen,
  startTvPairing,
  tvPairingStatus,
  type SoundboardTrigger,
} from '../lib/api';
import { TvScreen } from './screens/TvScreen';
import { TvBoulierScreen } from './Boulier';
import type { BoulierPublicState } from '../lib/boulier';
import { HostAudioPlayer } from './HostAudioPlayer';
import { OriginalNumberVoice } from './OriginalNumberVoice';
import { TvListenPill } from './TvListenPill';
import type { AppEvent } from '../lib/events';
import { BACKGROUND_IMAGES, backgroundImageForEvent, backgroundKindForTv, logoImageForEvent } from '../lib/assets3d';
import { playSoundboardTrigger, preloadSoundboard, unlockSoundboard } from '../lib/audio';
import { requestHostAudioUnlock } from '../lib/audioSync';
import { useCountdownSound } from './CountdownOverlay';

const TOKEN_KEY = 'piza_tv_token';
const AUTO_DISABLED_KEY = 'piza_tv_auto_pair_disabled';

interface Pairing {
  pairingId: string;
  pairingSecret: string;
  code: string;
  expiresAt: number;
}

/**
 * Page TV persistante : ouverte une seule fois sur le deuxième écran ou la
 * télé, elle suit automatiquement l'appareil hôte auquel elle est appairée,
 * quel que soit le jeu ou la partie. Ancien lien ?tv=CODE encore accepté.
 */
export const PersistentTv: React.FC<{ legacyRoomCode?: string | null; activeEvent?: AppEvent | null }> = ({ legacyRoomCode, activeEvent }) => {
  const [token, setToken] = useState<string | null>(() => {
    try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
  });
  const [pairing, setPairing] = useState<Pairing | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(legacyRoomCode || null);
  const [room, setRoom] = useState<Room | null>(null);
  const [boulier, setBoulier] = useState<BoulierPublicState | null>(null);
  const [status, setStatus] = useState('');
  const [listenEnabled, setListenEnabled] = useState(false);
  // Son TV : rien d'encombrant par défaut (musique et voix restent
  // sur le téléphone hôte). La pastille discrète n'apparaît que si
  // cet écran a une sortie audio utilisable et que le navigateur
  // bloque encore la lecture sans geste de l'utilisateur.
  const [tvAudioState, setTvAudioState] = useState<'unknown' | 'blocked' | 'unavailable' | 'ready'>('unknown');
  const [pairQrUrl, setPairQrUrl] = useState('');
  const initStartedRef = useRef(false);
  const listenEnabledRef = useRef(false);
  const roomSignatureRef = useRef<string | null>(null);
  const roomCodeRef = useRef<string | null>(legacyRoomCode || null);
  const roomVersionRef = useRef<number | null>(null);
  // Déduplication par version temps réel : le polling léger et le SSE
  // renvoient souvent le même état ; ne remplacer l'objet que si la
  // version a changé, sans comparer toute la salle en JSON.
  const setRoomIfChanged = useCallback((next: Room | null) => {
    const signature = next
      ? (typeof next.realtimeVersion === 'number'
          ? `v:${next.realtimeVersion}:${next.createdAt || ''}`
          : JSON.stringify(next))
      : null;
    if (signature === roomSignatureRef.current) return;
    roomSignatureRef.current = signature;
    roomVersionRef.current = typeof next?.realtimeVersion === 'number' ? next.realtimeVersion : null;
    setRoom(next);
  }, []);
  useEffect(() => { listenEnabledRef.current = listenEnabled; }, [listenEnabled]);

  // Source vocale unique du Boulier : cet écran signale son écoute au
  // serveur, qui fait alors parler la TV au lieu du téléphone.
  useEffect(() => {
    if (!token || legacyRoomCode) return;
    void reportTvListen(token, listenEnabled);
    const timer = window.setInterval(() => void reportTvListen(token, listenEnabledRef.current), 10_000);
    return () => window.clearInterval(timer);
  }, [token, legacyRoomCode, listenEnabled]);

  // Compte à rebours de départ : bips et GO sur la TV seulement si
  // son écoute est activée, comme la soundboard et la musique.
  useCountdownSound(room, listenEnabled);

  const storeToken = useCallback((next: string | null) => {
    setToken(next);
    try {
      if (next) {
        localStorage.setItem(TOKEN_KEY, next);
        localStorage.removeItem(AUTO_DISABLED_KEY);
      } else {
        localStorage.removeItem(TOKEN_KEY);
      }
    } catch { /* stockage indisponible : la session reste en mémoire */ }
  }, []);

  const beginPairing = useCallback(async () => {
    const created = await startTvPairing();
    if (created) {
      setPairing(created);
      setStatus('');
    } else {
      setStatus('Connexion au serveur impossible. Nouvel essai dans quelques secondes…');
      window.setTimeout(() => { void beginPairing(); }, 5000);
    }
  }, []);

  // Initialisation : ancien lien salle, token existant, auto-appairage si
  // cette page est ouverte dans le navigateur de l'hôte, sinon QR + code.
  useEffect(() => {
    if (legacyRoomCode || token || initStartedRef.current) return;
    initStartedRef.current = true;
    void (async () => {
      let autoDisabled = false;
      try { autoDisabled = localStorage.getItem(AUTO_DISABLED_KEY) === '1'; } catch { /* ignore */ }
      if (!autoDisabled) {
        const auto = await autoPairTvFromThisBrowser();
        if (auto?.token) {
          storeToken(auto.token);
          return;
        }
      }
      await beginPairing();
    })();
  }, [legacyRoomCode, token, beginPairing, storeToken]);

  // Attente de validation de l'appairage par l'hôte.
  useEffect(() => {
    if (!pairing || token) return;
    let cancelled = false;
    const poll = async () => {
      const result = await tvPairingStatus(pairing.pairingId, pairing.pairingSecret);
      if (cancelled) return;
      if (result?.status === 'paired' && result.token) {
        setPairing(null);
        storeToken(result.token);
      } else if (result && result.status !== 'waiting') {
        setPairing(null);
        setStatus('Le code d’appairage a expiré, en voici un nouveau.');
        void beginPairing();
      }
    };
    void poll();
    const interval = window.setInterval(() => void poll(), 1500);
    return () => { cancelled = true; window.clearInterval(interval); };
  }, [pairing, token, beginPairing, storeToken]);

  // Suivi de la salle courante de l'hôte : changement de jeu, de partie,
  // retour accueil, revanche… tout est détecté ici, sans rouvrir la page.
  // Poll adaptatif et léger : 1,2 s en attente d'une salle, 5 s en
  // secours quand une salle est affichée (le SSE porte le temps réel,
  // le poll ne renvoie alors qu'un accusé de version).
  useEffect(() => {
    if (!token || legacyRoomCode) return;
    let cancelled = false;
    let timer: number | null = null;
    const poll = async () => {
      const result = await getTvState(token, {
        roomCode: roomCodeRef.current,
        version: roomVersionRef.current,
      });
      if (cancelled) return;
      let delay = 1200;
      if (result.status === 'invalid') {
        try { localStorage.setItem(AUTO_DISABLED_KEY, '1'); } catch { /* ignore */ }
        storeToken(null);
        setRoomIfChanged(null);
        setBoulier(null);
        roomCodeRef.current = null;
        setRoomCode(null);
        setStatus('Écran TV déconnecté ou expiré. Scanne le nouveau QR code pour le reconnecter.');
        initStartedRef.current = true;
        void beginPairing();
        return;
      }
      if (result.status === 'ok') {
        roomCodeRef.current = result.roomCode;
        setRoomCode(result.roomCode);
        if (result.activity === 'boulier' && result.boulier) {
          setRoomIfChanged(null);
          setBoulier(result.boulier);
          delay = 1000;
        } else {
          setBoulier(null);
          if (!result.roomCode) setRoomIfChanged(null);
          else if (result.changed && result.room) setRoomIfChanged(result.room as Room);
          delay = result.roomCode ? 5000 : 1200;
        }
      }
      timer = window.setTimeout(() => void poll(), delay);
    };
    void poll();
    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [token, legacyRoomCode, beginPairing, storeToken, setRoomIfChanged]);

  // Temps réel de la salle affichée + soundboard diffusée à tous.
  // La TV joue le même événement que les téléphones, une seule fois
  // (déduplication par identifiant dans le lecteur), seulement si son
  // écoute est activée.
  useEffect(() => {
    if (!roomCode) return;
    roomCodeRef.current = roomCode;
    const onSfx = (trigger: SoundboardTrigger) => {
      if (trigger.protocol !== 3) return;
      if (!listenEnabledRef.current) return;
      playSoundboardTrigger(trigger);
    };
    const unsub = dbOn(`rooms/${roomCode}`, (data) => {
      setRoomIfChanged(data ? (data as Room) : null);
    }, undefined, onSfx);
    return () => unsub.close();
  }, [roomCode, setRoomIfChanged]);

  useEffect(() => {
    if (!pairing) { setPairQrUrl(''); return; }
    const pairUrl = `${window.location.origin}${window.location.pathname}?tvPair=${encodeURIComponent(pairing.pairingId)}&pairCode=${encodeURIComponent(pairing.code)}`;
    QRCode.toDataURL(pairUrl, { width: 720, margin: 1 })
      .then(setPairQrUrl)
      .catch(() => setPairQrUrl(''));
  }, [pairing]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx && typeof Audio === 'undefined') {
          if (!cancelled) setTvAudioState('unavailable');
          return;
        }
        // Aucune sortie audio énumérée = écran sans son : pas de pastille.
        // Certains navigateurs n'énumèrent pas les sorties : on ne
        // conclut alors rien et on s'appuie sur l'état AudioContext.
        try {
          const devices = await navigator.mediaDevices?.enumerateDevices?.();
          if (devices && devices.length > 0
            && devices.some((d) => d.kind === 'audioinput' || d.kind === 'videoinput')
            && !devices.some((d) => d.kind === 'audiooutput')) {
            if (!cancelled) setTvAudioState('unavailable');
            return;
          }
        } catch { /* énumération refusée : état AudioContext ci-dessous */ }
        if (!AudioCtx) {
          if (!cancelled) setTvAudioState('blocked');
          return;
        }
        const ctx = new AudioCtx();
        const state = ctx.state;
        void ctx.close().catch(() => undefined);
        if (!cancelled) setTvAudioState(state === 'running' ? 'ready' : 'blocked');
      } catch {
        if (!cancelled) setTvAudioState('unavailable');
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const enableListen = () => {
    // Déblocage audio dans le geste utilisateur, une seule fois pour toute
    // la durée de vie de cette page TV persistante.
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        void ctx.resume().catch(() => undefined);
      }
    } catch { /* le bouton des lecteurs reste en secours */ }
    void unlockSoundboard();
    preloadSoundboard({ immediate: true });
    // Amorcer aussi le lecteur musical TV dans ce geste, pour la
    // lecture programmée à « partez » (force : l'état écoute n'est
    // pas encore à jour dans le lecteur au moment de l'événement).
    requestHostAudioUnlock(true);
    setListenEnabled(true);
  };

  // Pastille discrète uniquement : son possible mais bloqué par le
  // navigateur, ou écoute déjà activée (état + coupure). Sinon rien.
  const bgKind = backgroundKindForTv(null, pairing ? 'pairing' : 'waiting');
  const tvBackgroundStyle = {
    '--tvs-bg-image': `url(${backgroundImageForEvent(bgKind, activeEvent)})`,
    '--tvs-bg-fallback': `url(${BACKGROUND_IMAGES[bgKind]})`,
  } as React.CSSProperties;

  const listenButton = (listenEnabled || tvAudioState === 'blocked') ? (
    <TvListenPill
      enabled={listenEnabled}
      onToggle={() => (listenEnabled ? setListenEnabled(false) : enableListen())}
    />
  ) : null;

  const audio = room && roomCode ? (
    <>
      <HostAudioPlayer
        room={room}
        roomCode={roomCode}
        tvMode
        tvToken={token}
        listenEnabled={listenEnabled}
        onListenEnabledChange={setListenEnabled}
      />
      <OriginalNumberVoice
        room={room}
        roomCode={roomCode}
        tvMode
        listenEnabled={listenEnabled}
        onListenEnabledChange={setListenEnabled}
      />
    </>
  ) : null;

  if (boulier) {
    return (
      <>
        <TvBoulierScreen state={boulier} listenEnabled={listenEnabled} />
        {listenButton}
      </>
    );
  }

  if (room && roomCode) {
    return (
      <>
        {audio}
        <TvScreen room={room} roomCode={roomCode} activeEvent={activeEvent} />
        {listenButton}
      </>
    );
  }

  if (pairing && !legacyRoomCode) {
    return (
      <div className="persistent-tv-shell" data-bg-kind={bgKind} style={tvBackgroundStyle}>
        <div className="persistent-tv-card">
          <div className="persistent-tv-brand"><img src={logoImageForEvent(activeEvent)} alt="Piza-House" /></div>
          <h1>Connecter cet écran TV</h1>
          <p>
            Depuis ton téléphone, ouvre Piza-House et scanne ce QR code avec le scanner de l’accueil.
            Tu peux aussi taper ce code dans « Mettre l’écran TV ».
          </p>
          <div className="persistent-tv-qr">
            {pairQrUrl ? <img src={pairQrUrl} alt="QR code d’appairage de l’écran TV" /> : <span>QR code…</span>}
          </div>
          <div className="persistent-tv-code">{pairing.code}</div>
          <p className="persistent-tv-note">
            Une seule fois : ensuite, cet écran suivra automatiquement tous tes jeux et toutes tes parties.
          </p>
          {status && <p className="persistent-tv-status" role="status">{status}</p>}
          {listenButton}
        </div>
      </div>
    );
  }

  return (
    <div className="persistent-tv-shell" data-bg-kind={bgKind} style={tvBackgroundStyle}>
      <div className="persistent-tv-card">
        <div className="persistent-tv-brand"><img src={logoImageForEvent(activeEvent)} alt="Piza-House" /></div>
        <h1>Écran TV prêt</h1>
        <p>En attente du prochain jeu… Lance une partie depuis ton téléphone, elle s’affichera ici automatiquement.</p>
        {status && <p className="persistent-tv-status" role="status">{status}</p>}
        {listenButton}
      </div>
    </div>
  );
};
