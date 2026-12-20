import React, { useEffect, useRef, useState } from 'react';
import {
  ORIGINAL_DRAW_INTERVAL_MAX_SEC,
  ORIGINAL_DRAW_INTERVAL_MIN_SEC,
  normalizeOriginalDrawIntervalSec,
} from '../lib/bingo';

interface OriginalSpeedSliderProps {
  seconds: number;
  onChange: (seconds: number) => Promise<void> | void;
  onPreview?: (seconds: number) => void;
  compact?: boolean;
}

// Curseur hôte de cadence du Bingo Original. La valeur locale suit le
// pouce immédiatement (compteur recalculé sans attendre le serveur),
// l'envoi est regroupé sur 150 ms pour ne pas inonder l'API pendant le
// glissement. La diffusion serveur resynchronise ensuite tout le monde.
export const OriginalSpeedSlider: React.FC<OriginalSpeedSliderProps> = ({
  seconds,
  onChange,
  onPreview,
  compact = false,
}) => {
  const serverSeconds = normalizeOriginalDrawIntervalSec(seconds);
  const [value, setValue] = useState(serverSeconds);
  const draggingRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestRef = useRef(serverSeconds);

  useEffect(() => {
    if (!draggingRef.current) {
      setValue(serverSeconds);
      latestRef.current = serverSeconds;
    }
  }, [serverSeconds]);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const commit = (next: number) => {
    latestRef.current = next;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      void onChange(latestRef.current);
    }, 150);
  };

  return (
    <div className={`original-speed ${compact ? 'compact' : ''}`}>
      <label className="original-speed-label" htmlFor={compact ? 'original-speed-game' : 'original-speed-lobby'}>
        <span>⏱️ Vitesse des numéros</span>
        <strong>{value} s</strong>
      </label>
      <input
        id={compact ? 'original-speed-game' : 'original-speed-lobby'}
        className="original-speed-range"
        type="range"
        min={ORIGINAL_DRAW_INTERVAL_MIN_SEC}
        max={ORIGINAL_DRAW_INTERVAL_MAX_SEC}
        step={1}
        value={value}
        aria-label="Vitesse des numéros, secondes entre chaque numéro"
        aria-valuetext={`${value} secondes entre chaque numéro`}
        onPointerDown={() => { draggingRef.current = true; }}
        onPointerUp={() => { draggingRef.current = false; }}
        onPointerCancel={() => { draggingRef.current = false; }}
        onChange={(e) => {
          const next = normalizeOriginalDrawIntervalSec(Number(e.target.value));
          setValue(next);
          onPreview?.(next);
          commit(next);
        }}
      />
      {!compact && (
        <div className="original-speed-hint">
          Un nouveau numéro toutes les {value} secondes. Réglable aussi pendant la partie.
        </div>
      )}
    </div>
  );
};
