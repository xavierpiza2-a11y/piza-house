import React, { useEffect, useMemo, useRef, useState } from 'react';
import idlePose from '../assets/images/mascotte/mascotte-idle.webp';
import marchePose from '../assets/images/mascotte/mascotte-marche.webp';
import sautPose from '../assets/images/mascotte/mascotte-saut.webp';
import dansePose from '../assets/images/mascotte/mascotte-danse.webp';
import clochePose from '../assets/images/mascotte/mascotte-cloche.webp';
import {
  MASCOTTE_CHANGE_EVENT,
  MASCOTTE_HIDE_AFTER_MS,
  MASCOTTE_TAP_COMBO_WINDOW_MS,
  MASCOTTE_TRANSITION_MS,
  mascotteEnabled,
  mascotteTapReaction,
  setMascotteEnabled,
  type MascotteTransition,
} from '../lib/mascotte';

const POSES = {
  idle: idlePose,
  marche: marchePose,
  saut: sautPose,
  danse: dansePose,
  cloche: clochePose,
} as const;

const CONFETTI_COLORS = ['#ec4899', '#f59e0b', '#06b6d4', '#a855f7', '#22c55e', '#fde68a'];

type Pose = keyof typeof POSES;
type Anim = 'jump' | 'dance' | 'tremble' | null;

/**
 * Réactions selon les taps rapprochés : 1 salut, 2 saut, 3 danse,
 * 4 applaudissements avec confettis, 5 et plus combo varié.
 * Le détail des poses et phrases vit dans lib/mascotte.ts.
 */

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(query.matches);
    query.addEventListener?.('change', onChange);
    return () => query.removeEventListener?.('change', onChange);
  }, []);
  return reduced;
}

export function useMascotteEnabled(): boolean {
  const [enabled, setEnabled] = useState(() => mascotteEnabled(window.localStorage));
  useEffect(() => {
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<boolean>).detail;
      setEnabled(typeof detail === 'boolean' ? detail : mascotteEnabled(window.localStorage));
    };
    window.addEventListener(MASCOTTE_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(MASCOTTE_CHANGE_EVENT, onChange);
  }, []);
  return enabled;
}

/** Interrupteur du profil : mascotte animée activée ou coupée sur cet appareil. */
export const MascotteSettingToggle: React.FC = () => {
  const enabled = useMascotteEnabled();
  return (
    <div className="mascotte-setting">
      <img src={idlePose} alt="" aria-hidden="true" draggable={false} className="mascotte-setting-img" />
      <div className="mascotte-setting-text">
        <strong>Mascotte animée</strong>
        <span>Elle se balade sur l’accueil, réagit quand on la touche, se cache dans un coin si on la laisse tranquille, et présente les jeux et les résultats.</span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label="Mascotte animée"
        className={`mascotte-switch${enabled ? ' on' : ''}`}
        onClick={() => setMascotteEnabled(!enabled)}
      >
        <span aria-hidden="true" />
      </button>
    </div>
  );
};

/** Corps de la mascotte : poses 3D en fondu croisé, comme le prototype v2. */
const MascotteBody: React.FC<{
  pose: Pose;
  anim: Anim;
  walking: boolean;
  facing: 1 | -1;
}> = ({ pose, anim, walking, facing }) => (
  <>
    <span className="mascotte-shadow" aria-hidden="true" />
    <span
      className={`mascotte-body${walking ? ' mascotte-walking' : ''}${anim ? ` mascotte-anim-${anim}` : ''}`}
      style={{ transform: `scaleX(${facing})` }}
    >
      {(Object.keys(POSES) as Pose[]).map((name) => (
        <img
          key={name}
          src={POSES[name]}
          alt=""
          aria-hidden="true"
          draggable={false}
          className={`mascotte-pose-img${name === pose ? ' on' : ''}`}
        />
      ))}
    </span>
  </>
);

/**
 * Mascotte vivante de l'accueil, comportement du prototype v2 validé :
 * petite mascotte avatar (96 px) qui se balade toute seule en bas de
 * l'écran — marche rebondissante, pauses respiration, demi-tours,
 * bulle « Salut la famille ! » à l'arrivée — et réagit au tap.
 * Au bout d'un délai sans qu'on la touche, elle va se cacher dans le
 * coin bas droit, seule une partie d'elle dépasse ; un tap la fait
 * ressortir et se re-balader, puis elle se recache après inactivité.
 * Seul son propre bouton capte le toucher, tout le reste traverse.
 */
type MascotteMode = 'wander' | 'returning' | 'hidden';

const MASCOTTE_W = 96;

export const MascotteHome: React.FC<{ active: boolean }> = ({ active }) => {
  const enabled = useMascotteEnabled();
  const reducedMotion = usePrefersReducedMotion();
  const [pose, setPose] = useState<Pose>('idle');
  const [anim, setAnim] = useState<Anim>(null);
  const [walking, setWalking] = useState(false);
  const [phrase, setPhrase] = useState<string | null>(null);
  const [facing, setFacing] = useState<1 | -1>(1);
  const [mode, setMode] = useState<MascotteMode>('wander');
  const walkerRef = useRef<HTMLButtonElement | null>(null);
  const tapComboRef = useRef(0);
  const lastTapRef = useRef(0);
  const comboTimerRef = useRef<number | null>(null);
  const reactionTimerRef = useRef<number | null>(null);
  const [reactionNonce, setReactionNonce] = useState(0);
  const [confettiBurst, setConfettiBurst] = useState(0);
  const reactingUntilRef = useRef(0);
  const phraseTimerRef = useRef<number | null>(null);
  const modeRef = useRef<MascotteMode>('wander');
  const lastTouchRef = useRef(performance.now());
  const greetedRef = useRef(false);
  const posRef = useRef<{ x: number; y: number } | null>(null);
  const targetRef = useRef<{ x: number; y: number } | null>(null);
  const pauseUntilRef = useRef(0);

  const visible = active && enabled && !reducedMotion;

  const setModeBoth = (next: MascotteMode) => {
    modeRef.current = next;
    setMode(next);
  };

  const say = (text: string, ms = 1700) => {
    setPhrase(text);
    if (phraseTimerRef.current) window.clearTimeout(phraseTimerRef.current);
    phraseTimerRef.current = window.setTimeout(() => setPhrase(null), ms);
  };

  // Préchargement des poses pour des réactions immédiates.
  useEffect(() => {
    if (!visible) return;
    Object.values(POSES).forEach((src) => {
      const img = new Image();
      img.src = src;
    });
  }, [visible]);

  useEffect(() => () => {
    if (comboTimerRef.current) window.clearTimeout(comboTimerRef.current);
    if (reactionTimerRef.current) window.clearTimeout(reactionTimerRef.current);
    if (phraseTimerRef.current) window.clearTimeout(phraseTimerRef.current);
  }, []);

  // Arrivée sur l'accueil : « Salut la famille ! » comme le prototype v2.
  useEffect(() => {
    if (!visible || greetedRef.current) return;
    greetedRef.current = true;
    lastTouchRef.current = performance.now();
    const timer = window.setTimeout(() => say('Salut la famille !', 2200), 500);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // Balade v2 puis cachette après inactivité, sortie au tap.
  useEffect(() => {
    if (!visible) return;
    let raf = 0;
    let last = performance.now();
    const hideX = () => window.innerWidth - 48;
    const wanderTarget = () => ({
      x: 14 + Math.random() * Math.max(20, window.innerWidth - MASCOTTE_W - 28),
      y: Math.random() * 90,
    });
    if (posRef.current === null) {
      posRef.current = { x: Math.max(14, window.innerWidth / 2 - MASCOTTE_W / 2), y: 46 };
      pauseUntilRef.current = performance.now() + 800 + Math.random() * 2000;
    }

    const step = (now: number) => {
      const dt = Math.min(64, now - last) / 1000;
      last = now;
      const pos = posRef.current!;
      const reacting = now < reactingUntilRef.current;
      let rotate = 0;

      if (modeRef.current === 'wander') {
        if (!reacting && now - lastTouchRef.current >= MASCOTTE_HIDE_AFTER_MS) {
          // Laissée tranquille assez longtemps : elle va se cacher.
          setModeBoth('returning');
          setPhrase(null);
          targetRef.current = null;
        } else if (!reacting) {
          if (targetRef.current === null && now >= pauseUntilRef.current) {
            targetRef.current = wanderTarget();
          }
          const target = targetRef.current;
          if (target !== null) {
            const dx = target.x - pos.x;
            const dy = target.y - pos.y;
            const dist = Math.hypot(dx, dy);
            if (dist < 4) {
              targetRef.current = null;
              pauseUntilRef.current = now + 800 + Math.random() * 2000;
              setPose('idle');
              setWalking(false);
            } else {
              const speed = Math.min(dist, 114 * dt);
              pos.x += (dx / dist) * speed;
              pos.y += (dy / dist) * speed;
              setPose('marche');
              setWalking(true);
              if (Math.abs(dx) > 2) setFacing(dx > 0 ? 1 : -1);
            }
          }
        }
      } else if (modeRef.current === 'returning') {
        const target = { x: hideX(), y: -14 };
        const dx = target.x - pos.x;
        const dy = target.y - pos.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 4) {
          pos.x = target.x;
          pos.y = target.y;
          setModeBoth('hidden');
          setPose('idle');
          setWalking(false);
          setFacing(-1);
        } else {
          const speed = Math.min(dist, 160 * dt);
          pos.x += (dx / dist) * speed;
          pos.y += (dy / dist) * speed;
          setPose('marche');
          setWalking(true);
          setFacing(1);
          const remaining = Math.abs(dx);
          rotate = remaining < 90 ? (1 - remaining / 90) * -7 : 0;
        }
      } else {
        // Cachée dans le coin : seule une partie dépasse, tête penchée
        // qui guette avec un léger balancement, jusqu'au tap.
        pos.x = hideX();
        pos.y = -14 + Math.sin(now / 850) * 3;
        rotate = -7 + Math.sin(now / 850) * 2;
      }

      if (walkerRef.current) {
        walkerRef.current.style.transform =
          `translate3d(${pos.x}px, ${-pos.y}px, 0) rotate(${rotate}deg)`;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [visible]);

  if (!visible) return null;

  const react = () => {
    const now = performance.now();
    tapComboRef.current =
      now - lastTapRef.current <= MASCOTTE_TAP_COMBO_WINDOW_MS ? tapComboRef.current + 1 : 1;
    lastTapRef.current = now;
    const reaction = mascotteTapReaction(tapComboRef.current);
    const duration = tapComboRef.current >= 4 ? 2200 : 1500;
    lastTouchRef.current = now;
    reactingUntilRef.current = now + duration;
    // Cachée ou en route vers son coin : elle ressort et se re-balade.
    if (modeRef.current !== 'wander') {
      setModeBoth('wander');
      setFacing(-1);
      if (posRef.current) posRef.current.y = Math.max(posRef.current.y, 10);
    }
    targetRef.current = null;
    pauseUntilRef.current = now + duration + 800 + Math.random() * 2000;
    setWalking(false);
    setPose(reaction.pose);
    setAnim(reaction.anim);
    setReactionNonce((nonce) => nonce + 1);
    if (reaction.confetti) setConfettiBurst(now);
    say(reaction.phrase, duration);
    if (comboTimerRef.current) window.clearTimeout(comboTimerRef.current);
    comboTimerRef.current = window.setTimeout(() => {
      tapComboRef.current = 0;
    }, MASCOTTE_TAP_COMBO_WINDOW_MS + 50);
    if (reactionTimerRef.current) window.clearTimeout(reactionTimerRef.current);
    reactionTimerRef.current = window.setTimeout(() => {
      setAnim(null);
      setConfettiBurst(0);
      if (modeRef.current === 'wander' && performance.now() >= reactingUntilRef.current) {
        setPose('idle');
      }
    }, duration);
  };
  return (
    <div className="mascotte-home">
      {confettiBurst > 0 && (
        <div key={confettiBurst} className="mascotte-home-confetti" aria-hidden="true">
          {Array.from({ length: 42 }, (_, i) => (
            <i
              key={i}
              style={{
                left: `${(i * 37) % 100}%`,
                background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
                animationDelay: `${(i % 10) * 0.045}s`,
              }}
            />
          ))}
        </div>
      )}
      <button
        ref={walkerRef}
        type="button"
        className={`mascotte-walker mascotte-${mode}`}
        onClick={react}
        aria-label={
          mode === 'hidden'
            ? 'La mascotte Piza-House est cachée dans le coin, touche-la pour la faire sortir'
            : 'Mascotte Piza-House, touche-la une ou plusieurs fois pour la faire réagir'
        }
      >
        {phrase && (
          <span className={`mascotte-bubble${mode === 'hidden' ? ' mascotte-bubble-peek' : ''}`}>
            {phrase}
          </span>
        )}
        <MascotteBody key={reactionNonce} pose={pose} anim={anim} walking={walking} facing={facing} />
      </button>
    </div>
  );
};

type TransitionPhase =
  | 'run'
  | 'wave'
  | 'closing'
  | 'jump'
  | 'opened'
  | 'cloche'
  | 'suspense'
  | 'celebrate'
  | 'leaving';

/**
 * Transitions du prototype v2, purement visuelles et jamais bloquantes
 * (pointer-events none, un tap les passe sans empêcher le toucher
 * d'atteindre le bouton visé, aucun retard sur le son ni le compteur) :
 * - ouvrir un jeu : elle court au centre, salue « Salut la famille ! »,
 *   saute pour ouvrir les rideaux violets, le nom du jeu apparaît,
 *   « À vous de jouer ! », elle se pousse sur le côté en saluant ;
 * - résultats : elle vient au centre avec sa cloche dorée,
 *   « Et le vainqueur est… », tremble de suspense, puis confettis,
 *   danse d'applaudissements « C'est gagné ! Incroyable ! ».
 */
export const MascotteTransitionOverlay: React.FC<{
  transition: MascotteTransition | null;
  onDone: () => void;
}> = ({ transition, onDone }) => {
  const enabled = useMascotteEnabled();
  const reducedMotion = usePrefersReducedMotion();
  const [current, setCurrent] = useState<MascotteTransition | null>(null);
  const [phase, setPhase] = useState<TransitionPhase>('run');
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const confetti = useMemo(
    () =>
      Array.from({ length: 70 }, (_, i) => ({
        left: Math.random() * 100,
        delay: Math.random() * 0.45,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      })),
    [current?.id],
  );

  useEffect(() => {
    if (!transition || !enabled || reducedMotion) {
      if (transition) onDoneRef.current();
      return;
    }
    setCurrent(transition);
    setPhase('run');
    const timers: number[] = [];
    const at = (ms: number, next: TransitionPhase) => {
      timers.push(window.setTimeout(() => setPhase(next), ms));
    };
    if (transition.kind === 'game') {
      at(600, 'wave');
      at(1600, 'closing');
      at(2250, 'jump');
      at(2750, 'opened');
      at(MASCOTTE_TRANSITION_MS.game - 300, 'leaving');
    } else {
      at(600, 'suspense');
      at(2000, 'celebrate');
      at(MASCOTTE_TRANSITION_MS.results - 300, 'leaving');
    }
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      setCurrent(null);
      onDoneRef.current();
    };
    timers.push(window.setTimeout(finish, MASCOTTE_TRANSITION_MS[transition.kind]));
    // Un tap passe la transition sans empêcher le toucher d'atteindre
    // le bouton visé : écoute passive, jamais de preventDefault.
    const armTimer = window.setTimeout(() => {
      window.addEventListener('pointerdown', finish, { passive: true, once: true });
    }, 250);
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      window.clearTimeout(armTimer);
      window.removeEventListener('pointerdown', finish);
    };
  }, [transition, enabled, reducedMotion]);

  if (!current || !enabled || reducedMotion) return null;

  const isResults = current.kind === 'results';
  const pose: Pose = isResults
    ? phase === 'run'
      ? 'marche'
      : phase === 'celebrate' || phase === 'leaving'
        ? 'danse'
        : 'cloche'
    : phase === 'jump'
      ? 'saut'
      : 'marche';
  const anim: Anim =
    phase === 'jump'
      ? 'jump'
      : phase === 'suspense'
        ? 'tremble'
        : phase === 'celebrate'
          ? 'dance'
          : null;
  const walking = phase === 'run' || phase === 'opened';
  const bubble = isResults
    ? phase === 'suspense' || phase === 'cloche'
      ? 'Et le vainqueur est…'
      : phase === 'celebrate'
        ? 'C’est gagné ! Incroyable !'
        : null
    : phase === 'run' || phase === 'wave'
      ? 'Salut la famille !'
      : phase === 'opened'
        ? 'À vous de jouer !'
        : null;
  const curtainsClosed = phase === 'closing' || phase === 'jump';

  return (
    <div
      className={`mascotte-transition mascotte-transition-${current.kind} mascotte-phase-${phase}`}
      aria-hidden="true"
    >
      {!isResults && (
        <>
          <div className={`mascotte-curtain mascotte-curtain-left${curtainsClosed ? ' closed' : ''}`} />
          <div className={`mascotte-curtain mascotte-curtain-right${curtainsClosed ? ' closed' : ''}`} />
        </>
      )}
      {isResults && phase === 'celebrate' && (
        <div className="mascotte-confetti">
          {confetti.map((piece, i) => (
            <i
              key={i}
              style={{
                left: `${piece.left}%`,
                background: piece.color,
                animationDelay: `${piece.delay}s`,
              }}
            />
          ))}
        </div>
      )}
      {(phase === 'opened' || phase === 'leaving') && !isResults && (
        <div className="mascotte-transition-center">
          <div className="mascotte-transition-label">{current.label}</div>
          <div className="mascotte-transition-sub">À vous de jouer !</div>
        </div>
      )}
      {isResults && (phase === 'celebrate' || phase === 'leaving') && (
        <div className="mascotte-transition-center">
          <div className="mascotte-transition-label">{current.label}</div>
          <div className="mascotte-transition-sub">C’est gagné ! Incroyable !</div>
        </div>
      )}
      <div className="mascotte-transition-actor">
        {bubble && <span className="mascotte-bubble">{bubble}</span>}
        <MascotteBody pose={pose} anim={anim} walking={walking} facing={phase === 'opened' ? -1 : 1} />
      </div>
      <div className="mascotte-skip">Tap pour passer</div>
    </div>
  );
};
