import React, { useEffect, useRef, useState } from 'react';
import { playAudioEffect, preloadSoundboard, unlockSoundboard } from '../lib/audio';
import { triggerSoundboard } from '../lib/api';
import { ts } from '../lib/constants';

interface SoundboardProps {
  roomCode?: string | null;
  isOpen?: boolean;
  onClose?: () => void;
  isInline?: boolean;
}

const PHRASE_LIST = [
  { id: 'phrase-bravo', icon: '🎉', label: 'Bravo !' },
  { id: 'phrase-suspense', icon: '😱', label: 'Suspense !' },
  { id: 'phrase-gagne', icon: '🏆', label: "C'est gagné !" },
  { id: 'phrase-oh-non', icon: '😬', label: 'Oh non…' },
  { id: 'phrase-applaudit', icon: '👏', label: 'On applaudit !' },
  { id: 'phrase-derniere-manche', icon: '🔥', label: 'Dernière manche' },
  { id: 'phrase-a-vous', icon: '🎤', label: 'À vous de jouer !' },
  { id: 'phrase-qui-va-gagner', icon: '🤔', label: 'Qui va gagner ?' },
];

const SFX_LIST = [
  { id: 'applause', icon: '👏', label: 'Bravo !' },
  { id: 'laugh', icon: '🤣', label: 'Rires' },
  { id: 'buzz', icon: '🚨', label: 'Buzzer' },
  { id: 'airhorn', icon: '📯', label: 'Airhorn' },
  { id: 'fanfare', icon: '🏆', label: 'Fanfare' },
  { id: 'drumroll', icon: '🥁', label: 'Tambour' },
  { id: 'boom', icon: '💥', label: 'Boom !' },
  { id: 'dramatic', icon: '😱', label: 'Suspense' },
  { id: 'bell', icon: '🔔', label: 'Cloche' },
  { id: 'victory', icon: '🎺', label: 'Victoire' },
  { id: 'whistle', icon: '🟨', label: 'Sifflet' },
  { id: 'sad', icon: '🎷', label: 'Oh non…' },
];

export const Soundboard: React.FC<SoundboardProps> = ({ roomCode, isOpen = false, onClose, isInline = false }) => {
  const [volume, setVolume] = useState(() => {
    const saved = Number(localStorage.getItem('piza_soundboard_volume'));
    return Number.isFinite(saved) && saved >= 0 && saved <= 1 ? saved : 0.85;
  });
  const [cooling, setCooling] = useState(false);
  const [status, setStatus] = useState('');
  const lastTriggerRef = useRef(0);
  useEffect(() => { preloadSoundboard({ immediate: true }); }, []);
  useEffect(() => { localStorage.setItem('piza_soundboard_volume', String(volume)); }, [volume]);
  const handleTrigger = async (soundId: string) => {
    const now = Date.now();
    if (now - lastTriggerRef.current < 700) return;
    lastTriggerRef.current = now;
    setCooling(true);
    setStatus('');
    window.setTimeout(() => setCooling(false), 700);
    const id = `${ts()}_${Math.random().toString(36).substring(2, 8)}`;
    // Geste hôte : déverrouille le lecteur unique (silencieusement).
    void unlockSoundboard();
    if (!roomCode) {
      playAudioEffect(soundId, volume, id);
      return;
    }
    // Aucune lecture locale au tap : le serveur diffuse le son à tous
    // les téléphones et à la TV, et ce téléphone le joue via cette
    // même diffusion. C'est ce qui supprime le doublon sur l'hôte
    // (avant : lecture locale + diffusion reçue = deux sons superposés).
    const result = await triggerSoundboard(roomCode, { id, sound: soundId, volume });
    if (!result) {
      setStatus('Son non envoyé. Recharge la page puis réessaie.');
      return;
    }
    setStatus('Son envoyé sur tous les téléphones.');
    // Repli uniquement si la diffusion n'est jamais arrivée sur ce
    // téléphone (SSE coupé) : même identifiant, donc si la diffusion
    // a été reçue, la déduplication bloque ce second appel.
    window.setTimeout(() => playAudioEffect(soundId, volume, id), 1500);
  };
  const volumeControl = (
    <label className="soundboard-volume">
      <span>🔈 Volume</span>
      <input aria-label="Volume de la soundboard" type="range" min="0" max="1" step="0.05" value={volume} onChange={(e) => setVolume(Number(e.target.value))} />
      <strong>{Math.round(volume * 100)} %</strong>
    </label>
  );

  const renderGrid = (list: typeof SFX_LIST) => (
    <div className="soundboard-grid">
      {list.map((s) => (
        <button key={s.id} type="button" className="sfx-btn" disabled={cooling} onClick={() => handleTrigger(s.id)}>
          <span>{s.icon}</span>
          <span>{s.label}</span>
        </button>
      ))}
    </div>
  );

  const grid = (
    <div className="soundboard-sections">
      <div className="soundboard-heading">🎤 Phrases de l’animateur</div>
      {renderGrid(PHRASE_LIST)}
      <div className="soundboard-heading">🔊 Sons de soirée</div>
      {renderGrid(SFX_LIST)}
    </div>
  );

  if (isInline) {
    return (
      <div className="card dark mt-3">
        <div className="text-[11px] font-extrabold uppercase tracking-wider text-white/70 mb-2 flex justify-between items-center">
          <span>🔊 Soundboard Hôte</span>
          <span className="text-[10px] text-white/70 font-semibold">En direct 📢</span>
        </div>
        {grid}
        {status && <div className="soundboard-status" role="status">{status}</div>}
        {volumeControl}
      </div>
    );
  }

  if (!isOpen) return null;

  return (
    <div
      className="modal-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget && onClose) onClose();
      }}
    >
      <div className="modal-box text-center max-w-[440px]">
        <div className="modal-title mb-3.5">🔊 Soundboard Hôte en Direct</div>
        {grid}
        {status && <div className="soundboard-status" role="status">{status}</div>}
        {volumeControl}
        <button
          type="button"
          className="btn btn-secondary mt-4 w-full"
          onClick={onClose}
        >
          Fermer
        </button>
      </div>
    </div>
  );
};
