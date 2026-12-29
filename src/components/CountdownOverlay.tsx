import React, { useEffect, useState } from 'react';
import type { Room } from '../types';
import { GAMES } from '../lib/constants';
import { countdownDisplay, COUNTDOWN_GO_MS, COUNTDOWN_VOICE_STEPS, type CountdownDisplay } from '../lib/countdown';
import { playCountdownSound, stopCountdownSound } from '../lib/audio';
import { useMascotteEnabled } from './Mascotte';
import sautPose from '../assets/images/mascotte/mascotte-saut.webp';
import dansePose from '../assets/images/mascotte/mascotte-danse.webp';
import clochePose from '../assets/images/mascotte/mascotte-cloche.webp';

/**
 * Compte à rebours de départ cinq, quatre, trois, deux, un, partez
 * (demande Xavier, voix du Loto).
 *
 * Le serveur pose la phase « countdown » et l'heure de fin ; tous les
 * appareils calculent le même chiffre depuis cette échéance commune,
 * donc téléphones et TV restent synchronisés sans événement par
 * seconde. La manche ne commence qu'à la fin : aucun temps perdu,
 * aucune réponse possible avant, rien du jeu n'est initialisé avant
 * le GO (grilles, numéro, thème restent côté serveur).
 *
 * Son : voix du Loto à chaque étape, « partez » exactement à
 * l'échéance en même temps que la musique programmée chez l'hôte,
 * sur tous les téléphones et sur la TV si son écoute est activée —
 * même politique que la soundboard, lecteur unique, jamais de
 * superposition. Avant, « GO » s'affichait 700 ms avant la bascule
 * serveur puis la musique attendait la diffusion : décalage corrigé.
 */

interface CountdownMemory { id: string; endsAt: number }

/**
 * Mémorise le compte à rebours en cours pour continuer à afficher
 * « PARTEZ » et jouer la voix à l'échéance exacte, même quand la
 * phase serveur est déjà passée en « music » (le serveur efface
 * countdownEndsAt à la bascule). Annulation (retour salon avant
 * l'échéance) : mémoire effacée, rien ne se joue.
 */
function useCountdownMemory(room: Room | null): CountdownMemory | null {
  const [memory, setMemory] = useState<CountdownMemory | null>(null);
  const phase = room?.phase;
  const id = phase === 'countdown' ? room?.countdownId : null;
  const endsAt = phase === 'countdown' ? room?.countdownEndsAt : null;
  useEffect(() => {
    if (id && endsAt) {
      setMemory((prev) => (prev?.id === id && prev.endsAt === endsAt ? prev : { id, endsAt }));
      return;
    }
    if (phase === 'lobby' || phase === 'scores' || !phase) {
      setMemory((prev) => {
        // Retour salon avant l'échéance = annulation : on oublie.
        // Après l'échéance, le hook d'affichage nettoie tout seul.
        if (prev && Date.now() < prev.endsAt) return null;
        return prev;
      });
    }
  }, [id, endsAt, phase]);
  // Dérivé synchrone : dès le premier rendu avec la phase countdown,
  // l'affichage et la voix partent de l'échéance reçue, sans attendre
  // l'effet qui mémorise (un rendu vide de plus ne doit pas manger
  // le « 5 »). La mémoire ne sert qu'à survivre à la bascule music.
  if (id && endsAt) return { id, endsAt };
  return memory;
}

function useCountdownDisplay(room: Room | null): { display: CountdownDisplay | null; memory: CountdownMemory | null } {
  const memory = useCountdownMemory(room);
  const [display, setDisplay] = useState<CountdownDisplay | null>(
    () => (memory ? countdownDisplay(memory.endsAt - Date.now()) : null),
  );
  useEffect(() => {
    if (!memory) { setDisplay(null); return; }
    let timer = 0;
    const tick = () => {
      const remaining = memory.endsAt - Date.now();
      const current = countdownDisplay(remaining);
      setDisplay(current);
      if (current === null) return;
      // Réveil exactement à la prochaine frontière de seconde (ou à
      // l'échéance / fin du PARTEZ), pas un intervalle de 50 ms qui
      // peut afficher et jouer jusqu'à 50 ms en retard.
      const nextIn = remaining > 0
        ? Math.max(1, remaining - (Math.ceil(remaining / 1000) - 1) * 1000)
        : Math.max(1, remaining + COUNTDOWN_GO_MS);
      timer = window.setTimeout(tick, nextIn);
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [memory]);
  return { display, memory };
}

/**
 * Joue la voix du compte à rebours sur cet appareil, chaque étape
 * programmée à son instant exact par rapport à l'échéance serveur :
 * « cinq » à -5 s … « un » à -1 s, « partez » à l'échéance, en même
 * temps que le départ programmé de la musique chez l'hôte / TV.
 * `enabled` : toujours vrai sur les téléphones, écoute TV activée
 * sur l'écran TV. Un appareil qui rejoint en cours joue à partir de
 * l'étape courante, sans rattrapage.
 */
export function useCountdownSound(room: Room | null, enabled: boolean): void {
  const memory = useCountdownMemory(room);
  useEffect(() => {
    if (!memory || !enabled) return;
    const timers: number[] = [];
    const now = Date.now();
    for (const step of COUNTDOWN_VOICE_STEPS) {
      const at = memory.endsAt - step.beforeMs;
      // Étape déjà passée de plus de 400 ms : pas de rattrapage.
      if (at < now - 400) continue;
      timers.push(window.setTimeout(() => {
        playCountdownSound(step.sound, `countdown:${memory.id}:${step.display}`);
      }, Math.max(0, at - now)));
    }
    return () => { for (const t of timers) window.clearTimeout(t); };
  }, [memory, enabled]);
  // Annulation avant l'échéance : couper la voix en cours.
  const phase = room?.phase;
  useEffect(() => {
    if ((phase === 'lobby' || phase === 'scores') && memory && Date.now() < memory.endsAt) {
      stopCountdownSound();
    }
  }, [phase, memory]);
}

const CountdownFace: React.FC<{
  room: Room;
  display: CountdownDisplay;
  showMascotte: boolean;
  tv?: boolean;
}> = ({ room, display, showMascotte, tv }) => {
  const gameName = GAMES[room.gameType]?.name || 'Piza-House';
  const isGo = display === 'GO';
  const pose = isGo ? clochePose : display === 1 ? dansePose : sautPose;
  return (
    <div className={`countdown-face${tv ? ' countdown-face--tv' : ''}`} role="status" aria-live="polite"
      aria-label={isGo ? 'Partez, la partie commence !' : `La partie commence dans ${display}`}>
      <div className="countdown-game">{gameName}</div>
      {showMascotte && (
        <img src={pose} alt="" aria-hidden="true" draggable={false}
          className={`countdown-mascotte${isGo ? ' is-go' : ''}`} />
      )}
      {/* key : chaque chiffre repart avec son animation d'entrée */}
      <div key={String(display)} className={`countdown-value${isGo ? ' is-go' : ''}`} aria-hidden="true">
        {isGo ? 'PARTEZ !' : display}
      </div>
      <div className="countdown-sub">{isGo ? 'À vous de jouer !' : 'Préparez-vous…'}</div>
      <div className="countdown-dots" aria-hidden="true">
        {[5, 4, 3, 2, 1].map((n) => (
          <span key={n} className={`countdown-dot${isGo || (typeof display === 'number' && display <= n) ? ' is-on' : ''}`} />
        ))}
      </div>
    </div>
  );
};

/** Plein écran téléphone : par-dessus le salon, jamais bloquant. */
export const CountdownOverlay: React.FC<{
  room: Room;
  isHost: boolean;
  onCancel?: () => void;
}> = ({ room, isHost, onCancel }) => {
  const { display } = useCountdownDisplay(room);
  const mascotteEnabled = useMascotteEnabled();
  useCountdownSound(room, true);
  if (display === null || (room.phase !== 'countdown' && room.phase !== 'music')) return null;
  return (
    <div className="countdown-overlay">
      <CountdownFace room={room} display={display} showMascotte={mascotteEnabled} />
      {isHost && onCancel && (
        <button type="button" className="countdown-cancel" onClick={onCancel}>
          ✕ Annuler le départ
        </button>
      )}
    </div>
  );
};

/** Scène TV : le classement de droite reste visible, mascotte incluse. */
export const TvCountdown: React.FC<{ room: Room }> = ({ room }) => {
  const { display } = useCountdownDisplay(room);
  if (display === null || (room.phase !== 'countdown' && room.phase !== 'music')) return null;
  return (
    <div className="tvs-countdown">
      <CountdownFace room={room} display={display} showMascotte tv />
    </div>
  );
};
