import React, { useEffect, useRef, useState } from 'react';
import {
  LOTO_VOICES,
  lotoVoicePreviewUrl,
  normalizeLotoVoiceId,
  type LotoVoiceId,
} from '../lib/lotoVoices';

/**
 * Sélecteur de la bibliothèque de voix du loto.
 * Cases toutes de même longueur, lavande légèrement transparent et halo
 * doré comme les classements. Écouter joue l'échantillon sans changer le
 * choix ; toucher la case choisit la voix pour le prochain numéro.
 */
export const LotoVoicePicker: React.FC<{
  value: unknown;
  disabled?: boolean;
  busyVoice?: LotoVoiceId | null;
  onChoose: (voice: LotoVoiceId) => void | Promise<void>;
  compact?: boolean;
}> = ({ value, disabled = false, busyVoice = null, onChoose, compact = false }) => {
  const selected = normalizeLotoVoiceId(value);
  const previewRef = useRef<HTMLAudioElement | null>(null);
  const [previewing, setPreviewing] = useState<LotoVoiceId | null>(null);

  const stopPreview = () => {
    previewRef.current?.pause();
    if (previewRef.current) previewRef.current.currentTime = 0;
    setPreviewing(null);
  };

  useEffect(() => () => {
    previewRef.current?.pause();
    previewRef.current = null;
  }, []);

  const togglePreview = (voice: LotoVoiceId) => {
    if (previewing === voice) {
      stopPreview();
      return;
    }
    stopPreview();
    const audio = new Audio(lotoVoicePreviewUrl(voice));
    previewRef.current = audio;
    audio.onended = () => setPreviewing(null);
    audio.onerror = () => setPreviewing(null);
    setPreviewing(voice);
    void audio.play().catch(() => setPreviewing(null));
  };

  return (
    <div className={`loto-voice-picker${compact ? ' is-compact' : ''}`}>
      <div className="loto-voice-picker-head">
        <strong>🎙️ Voix du loto</strong>
        <span>Effet au prochain numéro</span>
      </div>
      <div className="loto-voice-grid" role="group" aria-label="Choisir la voix du loto">
        {LOTO_VOICES.map((voice) => {
          const active = voice.id === selected;
          const busy = busyVoice === voice.id;
          return (
            <div key={voice.id} className={`loto-voice-case${active ? ' is-active' : ''}`}>
              <button
                type="button"
                className="loto-voice-choice"
                aria-pressed={active}
                aria-label={`Choisir la voix ${voice.label}`}
                disabled={disabled || busyVoice != null}
                onClick={() => {
                  stopPreview();
                  void onChoose(voice.id);
                }}
              >
                <span className="loto-voice-emoji" aria-hidden="true">{voice.emoji}</span>
                <span className="loto-voice-text">
                  <strong>{busy ? 'Changement…' : voice.label}</strong>
                  <small>{voice.description}</small>
                </span>
                {active && <span className="loto-voice-check" aria-hidden="true">✓</span>}
              </button>
              <button
                type="button"
                className="loto-voice-listen"
                aria-pressed={previewing === voice.id}
                aria-label={`${previewing === voice.id ? 'Arrêter' : 'Écouter'} la voix ${voice.label}`}
                onClick={() => togglePreview(voice.id)}
              >
                {previewing === voice.id ? '⏹' : '▶'} Écouter
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
