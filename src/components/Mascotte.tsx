import React, { useEffect, useRef, useState } from 'react';
import idlePose from '../assets/images/mascotte/mascotte-idle.webp';
import marchePose from '../assets/images/mascotte/mascotte-marche.webp';
import sautPose from '../assets/images/mascotte/mascotte-saut.webp';
import dansePose from '../assets/images/mascotte/mascotte-danse.webp';
import clochePose from '../assets/images/mascotte/mascotte-cloche.webp';
import {
  MASCOTTE_CHANGE_EVENT,
  MASCOTTE_TRANSITION_MS,
  mascotteEnabled,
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

type Pose = keyof typeof POSES;

const REACTIONS: Array<{ pose: Pose; phrase: string }> = [
  { pose: 'saut', phrase: 'Salut la famille !' },
  { pose: 'danse', phrase: 'Quelle ambiance !' },
  { pose: 'marche', phrase: 'Coucou ! On joue ?' },
  { pose: 'danse', phrase: 'Bravo !' },
];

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
        <span>Elle se cache dans un coin de l’accueil, sort quand on la touche et présente les jeux et les résultats.</span>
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

/**
 * Petite mascotte vivante sur l'accueil, en mode cachette : elle reste
 * cachée dans le coin bas droit, seule une partie d'elle dépasse
 * (casque, œil, main) jusqu'à ce qu'on la touche. Au tap, elle sort,
 * réagit, se balade brièvement en bas de l'écran, puis retourne se
 * cacher dans son coin. Seul son propre bouton capte le toucher ;
 * tout le reste traverse, aucun jeu n'est masqué durablement.
 */
type MascotteMode = 'hidden' | 'out' | 'returning';

export const MascotteHome: React.FC<{ active: boolean }> = ({ active }) => {
  const enabled = useMascotteEnabled();
  const reducedMotion = usePrefersReducedMotion();
  const [pose, setPose] = useState<Pose>('idle');
  const [phrase, setPhrase] = useState<string | null>(null);
  const [facing, setFacing] = useState<1 | -1>(-1);
  const [mode, setMode] = useState<MascotteMode>('hidden');
  const walkerRef = useRef<HTMLButtonElement | null>(null);
  const reactionIndexRef = useRef(0);
  const reactingUntilRef = useRef(0);
  const phraseTimerRef = useRef<number | null>(null);
  const modeRef = useRef<MascotteMode>('hidden');
  const outUntilRef = useRef(0);
  const xRef = useRef<number | null>(null);
  const targetXRef = useRef<number | null>(null);
  const pauseUntilRef = useRef(0);

  const visible = active && enabled && !reducedMotion;

  const setModeBoth = (next: MascotteMode) => {
    modeRef.current = next;
    setMode(next);
  };

  // Préchargement des poses pour des réactions immédiates.
  useEffect(() => {
    if (!visible) return;
    Object.values(POSES).forEach((src) => {
      const img = new Image();
      img.src = src;
    });
  }, [visible]);

  // Machine à états : cachée dans le coin -> sortie/balade -> retour.
  // Position cachée : bouton de 108 px dont seuls ~52 px dépassent du
  // bord droit, l'image de 84 px n'en montre que ~40 (casque, œil, main).
  useEffect(() => {
    if (!visible) return;
    let raf = 0;
    let last = performance.now();
    const hideX = () => window.innerWidth - 52;
    const maxOutX = () => Math.max(8, window.innerWidth - 116);
    if (xRef.current === null) xRef.current = hideX();

    const step = (now: number) => {
      const dt = Math.min(64, now - last) / 1000;
      last = now;
      let x = xRef.current ?? hideX();
      const reacting = now < reactingUntilRef.current;
      let y = 0;
      let rotate = 0;

      if (modeRef.current === 'hidden') {
        // Elle guette depuis son coin : léger balancement, tête penchée.
        x = hideX();
        y = 14 + Math.sin(now / 850) * 3;
        rotate = -7 + Math.sin(now / 850) * 2;
      } else if (modeRef.current === 'out') {
        if (now >= outUntilRef.current && !reacting) {
          setModeBoth('returning');
          setPhrase(null);
          setPose('marche');
          setFacing(1);
        } else if (!reacting) {
          if (targetXRef.current === null && now >= pauseUntilRef.current) {
            targetXRef.current = 8 + Math.random() * Math.max(1, maxOutX() - 8);
          }
          const target = targetXRef.current;
          if (target !== null) {
            const delta = target - x;
            if (Math.abs(delta) < 3) {
              targetXRef.current = null;
              pauseUntilRef.current = now + 500 + Math.random() * 900;
              setPose('idle');
            } else {
              setPose('marche');
              setFacing(delta > 0 ? 1 : -1);
              x += Math.sign(delta) * Math.min(Math.abs(delta), 58 * dt);
            }
          }
        }
      } else {
        // Retour au coin : elle marche jusqu'à se recacher.
        const target = hideX();
        const delta = target - x;
        if (Math.abs(delta) < 3) {
          x = target;
          setModeBoth('hidden');
          setPose('idle');
          setFacing(-1);
          setPhrase(null);
        } else {
          setPose('marche');
          setFacing(1);
          x += Math.sign(delta) * Math.min(Math.abs(delta), 72 * dt);
          // Elle s'enfonce progressivement dans le coin en arrivant.
          const remaining = Math.abs(delta);
          y = remaining < 90 ? (1 - remaining / 90) * 14 : 0;
          rotate = remaining < 90 ? (1 - remaining / 90) * -7 : 0;
        }
      }

      xRef.current = x;
      if (walkerRef.current) {
        walkerRef.current.style.transform =
          `translate3d(${x}px, ${y}px, 0) rotate(${rotate}deg)`;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [visible]);

  // De temps en temps, un petit « Coucou ! » depuis sa cachette,
  // sans insister, pour inviter à la toucher.
  useEffect(() => {
    if (!visible) return;
    const timer = window.setInterval(() => {
      if (modeRef.current !== 'hidden' || Math.random() < 0.5) return;
      setPhrase('Coucou !');
      if (phraseTimerRef.current) window.clearTimeout(phraseTimerRef.current);
      phraseTimerRef.current = window.setTimeout(() => setPhrase(null), 2200);
    }, 14000);
    return () => window.clearInterval(timer);
  }, [visible]);

  if (!visible) return null;

  const react = () => {
    const reaction = REACTIONS[reactionIndexRef.current % REACTIONS.length];
    reactionIndexRef.current += 1;
    reactingUntilRef.current = performance.now() + 1300;
    // Elle sort de sa cachette (ou prolonge sa sortie) puis se baladera
    // brièvement avant de retourner se cacher toute seule.
    setModeBoth('out');
    outUntilRef.current = performance.now() + 6500;
    targetXRef.current = null;
    pauseUntilRef.current = performance.now() + 1400;
    setFacing(-1);
    setPose(reaction.pose);
    setPhrase(reaction.phrase);
    if (phraseTimerRef.current) window.clearTimeout(phraseTimerRef.current);
    phraseTimerRef.current = window.setTimeout(() => {
      setPhrase(null);
      if (modeRef.current === 'out') setPose('idle');
    }, 1600);
  };

  return (
    <div className="mascotte-home">
      <button
        ref={walkerRef}
        type="button"
        className={`mascotte-walker mascotte-${mode}`}
        onClick={react}
        aria-label={
          mode === 'hidden'
            ? 'La mascotte Piza-House se cache dans le coin, touche-la pour la faire sortir'
            : 'Mascotte Piza-House, touche-la pour la faire réagir'
        }
      >
        {phrase && (
          <span className={`mascotte-bubble${mode === 'hidden' ? ' mascotte-bubble-peek' : ''}`}>
            {phrase}
          </span>
        )}
        <img
          src={POSES[pose]}
          alt=""
          aria-hidden="true"
          draggable={false}
          className={`mascotte-img mascotte-pose-${pose}`}
          style={{ transform: `scaleX(${facing})` }}
        />
        {mode !== 'hidden' && <span className="mascotte-shadow" aria-hidden="true" />}
      </button>
    </div>
  );
};

/**
 * Transition d'entrée de jeu ou de résultats : la mascotte vient au
 * centre, ouvre les rideaux ou soulève sa cloche dorée.
 * Purement visuelle : aucun blocage des boutons (pointer-events none),
 * aucun retard sur le son ni le compteur, un tap la passe.
 */
export const MascotteTransitionOverlay: React.FC<{
  transition: MascotteTransition | null;
  onDone: () => void;
}> = ({ transition, onDone }) => {
  const enabled = useMascotteEnabled();
  const reducedMotion = usePrefersReducedMotion();
  const [current, setCurrent] = useState<MascotteTransition | null>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    if (!transition || !enabled || reducedMotion) {
      if (transition) onDoneRef.current();
      return;
    }
    setCurrent(transition);
    const finish = () => {
      setCurrent(null);
      onDoneRef.current();
    };
    const timer = window.setTimeout(finish, MASCOTTE_TRANSITION_MS[transition.kind]);
    // Un tap passe la transition sans empêcher le toucher d'atteindre
    // le bouton visé : écoute passive, jamais de preventDefault.
    const skip = () => {
      window.clearTimeout(timer);
      finish();
    };
    const armTimer = window.setTimeout(() => {
      window.addEventListener('pointerdown', skip, { passive: true, once: true });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(armTimer);
      window.removeEventListener('pointerdown', skip);
    };
  }, [transition, enabled, reducedMotion]);

  if (!current || !enabled || reducedMotion) return null;

  const isResults = current.kind === 'results';
  return (
    <div className={`mascotte-transition mascotte-transition-${current.kind}`} aria-hidden="true">
      <div className="mascotte-curtain mascotte-curtain-left" />
      <div className="mascotte-curtain mascotte-curtain-right" />
      <div className="mascotte-transition-center">
        <img
          src={isResults ? clochePose : sautPose}
          alt=""
          draggable={false}
          className="mascotte-transition-img"
        />
        <div className="mascotte-transition-label">{current.label}</div>
        {isResults && <div className="mascotte-transition-sub">C’est gagné ! Incroyable !</div>}
      </div>
    </div>
  );
};
