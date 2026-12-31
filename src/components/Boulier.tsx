import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BOULIER_MAX,
  BOULIER_MAX_SPEED_SEC,
  BOULIER_MIN_SPEED_SEC,
  boulierBallTone,
  boulierExpression,
  boulierStageLabel,
  type BoulierAction,
  type BoulierPublicState,
  type BoulierStage,
} from '../lib/boulier';
import {
  boulierAction,
  closeBoulierSession,
  getBoulierSession,
  openBoulierSession,
} from '../lib/api';
import {
  ORIGINAL_EVENT_PHRASES,
  OriginalVoicePlayer,
  originalEventVoiceUrl,
  originalNumberVoiceUrl,
  pickOriginalEventPhraseIndex,
  type OriginalVoiceEventCategory,
} from '../lib/originalVoice';
import { LOTO_BACKGROUND_IMAGE } from '../lib/assets3d';
import {
  lotoVoiceDefinition,
  lotoVoiceEventUrl,
  normalizeLotoVoiceId,
  rememberLotoVoiceId,
  type LotoVoiceId,
} from '../lib/lotoVoices';
import { LotoVoicePicker } from './LotoVoicePicker';
import { Icon3D } from './Icon3D';

/** Boule de loto en vraie sphère 3D CSS : reflet, bord assombri, disque blanc lisible. */
export const BoulierBall: React.FC<{
  number: number | null;
  gold?: boolean;
  className?: string;
  label?: string;
}> = ({ number, gold = false, className = '', label }) => (
  <span
    className={`boulier-ball${gold ? ' is-gold' : number != null ? ` tone-${boulierBallTone(number)}` : ' is-empty'} ${className}`}
    role="img"
    aria-label={label || (number != null ? `Boule ${number}` : 'Boule en attente')}
  >
    <span className="boulier-ball-disc" aria-hidden="true">{number ?? '?'}</span>
  </span>
);

export const BoulierGrid: React.FC<{ state: BoulierPublicState; compact?: boolean }> = ({ state, compact = false }) => {
  const drawn = useMemo(() => new Set(state.drawnNumbers), [state.drawnNumbers]);
  return (
    <div className={`boulier-grid${compact ? ' is-compact' : ''}`} aria-label="Grille des numéros sortis">
      {Array.from({ length: BOULIER_MAX }, (_, i) => i + 1).map((n) => (
        drawn.has(n) ? (
          <BoulierBall
            key={n}
            number={n}
            gold={n === state.currentNumber}
            className={`boulier-grid-ball${n === state.currentNumber ? ' is-current' : ''}`}
            label={`${n}, sorti${n === state.currentNumber ? ', dernier tiré' : ''}`}
          />
        ) : (
          <span key={n} className="boulier-grid-undrawn" aria-label={`${n}, pas encore sorti`}>{n}</span>
        )
      ))}
    </div>
  );
};

function useBoulierVoice(
  state: BoulierPublicState | null,
  device: 'phone' | 'tv',
  localEnabled: boolean,
) {
  const playerRef = useRef<OriginalVoicePlayer | null>(null);
  if (!playerRef.current) playerRef.current = new OriginalVoicePlayer();
  const seenRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);
  const lastStagePhraseRef = useRef<Record<string, number>>({});
  const playSequenceRef = useRef(0);
  const pendingRef = useRef<string | null>(null);
  const [blocked, setBlocked] = useState(false);

  // Préchargement de la seule voix choisie : numéros 1 à 90, annonces
  // d'étape et relances. Un changement en partie précharge la nouvelle
  // banque sans interrompre l'annonce déjà émise.
  useEffect(() => {
    const audios: HTMLAudioElement[] = [];
    const preload = (url: string) => {
      const audio = new Audio(url);
      audio.preload = 'auto';
      audio.load();
      audios.push(audio);
    };
    const style = normalizeLotoVoiceId(state?.voiceStyle);
    for (let n = 1; n <= BOULIER_MAX; n += 1) preload(originalNumberVoiceUrl(n, style));
    (['quine', 'double', 'carton'] as OriginalVoiceEventCategory[]).forEach((category) => {
      ORIGINAL_EVENT_PHRASES[category].forEach((_, i) => preload(originalEventVoiceUrl(category, i, style)));
    });
    if (style !== 'classique') {
      for (let i = 0; i < 7; i += 1) preload(lotoVoiceEventUrl('relance', i, style));
    }
    return () => audios.forEach((audio) => { audio.pause(); audio.removeAttribute('src'); });
  }, [state?.voiceStyle]);

  useEffect(() => () => playerRef.current?.stop(), []);

  const playUrl = useCallback(async (url: string, fallbackUrl?: string) => {
    const result = await playerRef.current!.playUrlAndWait(url, fallbackUrl);
    if (result === 'blocked') {
      pendingRef.current = url;
      setBlocked(true);
    } else if (result === 'played') {
      pendingRef.current = null;
      setBlocked(false);
    }
    return result;
  }, []);

  // Premier geste sur l'appareil : amorce le lecteur unique en silence.
  useEffect(() => {
    const unlock = () => {
      const player = playerRef.current!;
      if (player.isUnlocked) return;
      void player.unlock().then((ok) => {
        if (!ok || !pendingRef.current) return;
        const pending = pendingRef.current;
        pendingRef.current = null;
        setBlocked(false);
        void playUrl(pending);
      });
    };
    window.addEventListener('pointerdown', unlock, { capture: true });
    window.addEventListener('keydown', unlock, { capture: true });
    return () => {
      window.removeEventListener('pointerdown', unlock, { capture: true });
      window.removeEventListener('keydown', unlock, { capture: true });
    };
  }, [playUrl]);

  useEffect(() => {
    const event = state?.voiceEvent;
    const firstObservation = !initializedRef.current;
    initializedRef.current = true;
    if (!event || seenRef.current.has(event.id)) return;
    seenRef.current.add(event.id);
    // Source unique : seul l'appareil désigné par le serveur parle.
    if (firstObservation || !localEnabled || event.target !== device) return;
    if (Date.now() - event.at > 15_000) return;
    const style = normalizeLotoVoiceId(event.voiceStyle ?? state?.voiceStyle);
    if (event.kind === 'number' && event.number != null) {
      const sequence = ++playSequenceRef.current;
      void (async () => {
        await playUrl(originalNumberVoiceUrl(event.number!, style), originalNumberVoiceUrl(event.number!));
        if (sequence !== playSequenceRef.current) return;
        if (style !== 'classique' && event.relanceIndex != null) {
          await playUrl(lotoVoiceEventUrl('relance', event.relanceIndex, style));
        }
      })();
    } else if (event.kind === 'stage' && event.stage) {
      playSequenceRef.current += 1;
      const category = event.stage as OriginalVoiceEventCategory;
      const lastKey = `${style}:${category}`;
      const index = pickOriginalEventPhraseIndex(
        category,
        lastStagePhraseRef.current[lastKey] ?? -1,
        Math.random,
        style,
      );
      lastStagePhraseRef.current[lastKey] = index;
      void playUrl(
        originalEventVoiceUrl(category, index, style),
        originalEventVoiceUrl(category, index),
      );
    }
  }, [state?.voiceEvent, device, localEnabled, playUrl]);

  const replayPending = useCallback(() => {
    const pending = pendingRef.current;
    if (!pending) return;
    pendingRef.current = null;
    setBlocked(false);
    void playUrl(pending);
  }, [playUrl]);

  return { blocked, replayPending };
}

function useServerCountdown(state: BoulierPublicState | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!state?.nextDrawAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(timer);
  }, [state?.nextDrawAt]);
  if (!state?.nextDrawAt) return null;
  const offset = state.serverNow - now;
  return Math.max(0, Math.ceil((state.nextDrawAt - (now + offset)) / 1000));
}

function recentPrevious(state: BoulierPublicState, count = 5): number[] {
  return state.drawnNumbers.slice(0, -1).slice(-count).reverse();
}

export const BoulierScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [state, setState] = useState<BoulierPublicState | null>(null);
  const [controllerToken, setControllerToken] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [gridOpen, setGridOpen] = useState(false);
  const [confirm, setConfirm] = useState<'restart' | 'quit' | null>(null);
  const [voicePickerOpen, setVoicePickerOpen] = useState(false);
  const [busyVoice, setBusyVoice] = useState<LotoVoiceId | null>(null);
  const stateRef = useRef<BoulierPublicState | null>(null);
  const tokenRef = useRef('');
  const countdown = useServerCountdown(state);
  const voice = useBoulierVoice(state, 'phone', !!state?.voiceEnabled);

  const applyState = useCallback((next: BoulierPublicState | null) => {
    if (!next) return;
    stateRef.current = next;
    setState(next);
    setError('');
  }, []);

  const open = useCallback(async () => {
    setBusy(true);
    const opened = await openBoulierSession();
    setBusy(false);
    if (!opened) {
      setError('Impossible d’ouvrir le Boulier. Vérifie la connexion puis réessaie.');
      return;
    }
    tokenRef.current = opened.controllerToken;
    setControllerToken(opened.controllerToken);
    applyState(opened.boulier);
  }, [applyState]);

  useEffect(() => { void open(); }, [open]);

  // État serveur suivi en continu : tirage auto, source vocale TV/téléphone.
  useEffect(() => {
    if (!state?.id || !controllerToken) return;
    let cancelled = false;
    const poll = async () => {
      const next = await getBoulierSession(state.id, controllerToken);
      if (!cancelled && next && next.version >= (stateRef.current?.version || 0)) applyState(next);
    };
    const timer = window.setInterval(() => void poll(), 800);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [state?.id, controllerToken, applyState]);

  const act = useCallback(async (action: BoulierAction): Promise<boolean> => {
    const current = stateRef.current;
    if (!current || !tokenRef.current || busy) return false;
    setBusy(true);
    const next = await boulierAction(current.id, tokenRef.current, action);
    setBusy(false);
    if (next) applyState(next);
    else setError('Action impossible pour le moment. Réessaie dans un instant.');
    return !!next;
  }, [applyState, busy]);

  const chooseVoice = useCallback(async (voiceStyle: LotoVoiceId) => {
    setBusyVoice(voiceStyle);
    try {
      const ok = await act({ type: 'set-voice-style', voiceStyle });
      if (ok) rememberLotoVoiceId(voiceStyle);
    } finally {
      setBusyVoice(null);
    }
  }, [act]);

  const quit = useCallback(async () => {
    const current = stateRef.current;
    if (current && tokenRef.current) await closeBoulierSession(current.id, tokenRef.current);
    onBack();
  }, [onBack]);

  if (!state) {
    return (
      <div className="wrap boulier-wrap">
        <div className="setup-head">
          <button type="button" className="btn-back" onClick={onBack} aria-label="Retour au menu Loto">
            <Icon3D name="back" size={34} />
          </button>
          <h2>🎱 Boulier seul</h2>
        </div>
        <div className="card dark boulier-loading">
          <BoulierBall number={null} gold className="boulier-ball-loading" />
          <p>{error || 'Préparation du boulier…'}</p>
          {error && <button type="button" className="btn btn-primary" onClick={() => void open()}>Réessayer</button>}
        </div>
      </div>
    );
  }

  const expression = boulierExpression(state.currentNumber);
  const previous = recentPrevious(state);
  const voiceSource = !state.voiceEnabled
    ? 'Voix coupée'
    : state.voiceTarget === 'tv'
      ? 'Voix sur la TV'
      : 'Voix sur ce téléphone';
  const statusText = state.status === 'ready'
    ? 'Cartons papier prêts ? Lance le tirage quand tout le monde est prêt.'
    : state.status === 'stage'
      ? `${boulierStageLabel(state.stage)} Tirage en pause, vérifiez le carton.`
      : state.status === 'finished'
        ? state.drawnNumbers.length >= BOULIER_MAX ? 'Tous les numéros sont sortis !' : 'Partie terminée.'
        : state.status === 'paused'
          ? 'Tirage en pause.'
          : state.mode === 'manual'
            ? 'Mode manuel : tire le prochain numéro quand tu veux.'
            : countdown != null
              ? `Prochain numéro dans ${countdown} s`
              : 'Tirage automatique en cours.';

  return (
    <div className="wrap boulier-wrap">
      <div className="setup-head boulier-head">
        <button
          type="button"
          className="btn-back"
          onClick={() => (state.drawnNumbers.length && state.status !== 'finished' ? setConfirm('quit') : void quit())}
          aria-label="Quitter le Boulier"
        >
          <Icon3D name="back" size={34} />
        </button>
        <h2>🎱 Boulier seul</h2>
        <span className="boulier-voice-source">{state.voiceTarget === 'tv' ? '📺' : '🔊'} {voiceSource}</span>
      </div>

      {state.status === 'stage' && (
        <div className="boulier-stage-banner" role="status">
          <strong>{boulierStageLabel(state.stage)}</strong>
          <span>Tirage en pause</span>
        </div>
      )}

      <section className="boulier-stage-card" aria-live="polite">
        <div className="boulier-counts">
          <span>{state.drawnNumbers.length} tiré{state.drawnNumbers.length > 1 ? 's' : ''}</span>
          <span>{state.remainingCount} restant{state.remainingCount > 1 ? 's' : ''}</span>
        </div>
        {state.mode === 'manual' && state.status === 'running' ? (
          <button
            type="button"
            className="boulier-big-ball-button"
            onClick={() => void act({ type: 'draw' })}
            disabled={busy}
            aria-label="Tirer le prochain numéro"
          >
            <BoulierBall number={state.currentNumber} gold className="boulier-ball-big" />
          </button>
        ) : (
          <BoulierBall number={state.currentNumber} gold className="boulier-ball-big" />
        )}
        <div className="boulier-expression">
          {state.currentNumber == null
            ? 'Prêt à tirer'
            : expression
              ? `${expression}, le ${state.currentNumber} !`
              : `Le ${state.currentNumber} !`}
        </div>
        <p className="boulier-status">{statusText}</p>
        {state.status === 'running' && state.mode === 'auto' && countdown != null && (
          <div className="boulier-countdown" aria-hidden="true">
            <span style={{ width: `${Math.max(0, Math.min(100, (countdown / state.speedSec) * 100))}%` }} />
          </div>
        )}
        <div className="boulier-recent" aria-label="Derniers numéros sortis">
          <span className="boulier-recent-label">Derniers sortis</span>
          <div className="boulier-recent-row">
            {previous.length ? previous.map((n) => (
              <BoulierBall key={n} number={n} className="boulier-ball-recent" />
            )) : <span className="boulier-recent-empty">—</span>}
          </div>
        </div>
      </section>

      {voice.blocked && (
        <button type="button" className="voice-unlock-pill boulier-voice-unlock" onClick={voice.replayPending}>
          🔊 Toucher pour activer la voix
        </button>
      )}
      {error && <p className="err show">{error}</p>}

      <div className="boulier-primary-controls">
        {state.status === 'ready' && (
          <button type="button" className="btn btn-primary boulier-primary" disabled={busy} onClick={() => void act({ type: 'start' })}>
            ▶️ Démarrer le tirage
          </button>
        )}
        {state.status === 'running' && (
          <>
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void act({ type: 'pause' })}>⏸️ Pause</button>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void act({ type: 'draw' })}>🎱 Tirer maintenant</button>
          </>
        )}
        {state.status === 'paused' && (
          <>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void act({ type: 'resume' })}>▶️ Reprendre</button>
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void act({ type: 'draw' })}>🎱 Tirer maintenant</button>
          </>
        )}
        {state.status === 'stage' && state.stage !== 'carton' && (
          <button type="button" className="btn btn-primary boulier-primary" disabled={busy} onClick={() => void act({ type: 'resume' })}>
            ▶️ Reprendre le tirage
          </button>
        )}
        {(state.status === 'finished' || (state.status === 'stage' && state.stage === 'carton')) && (
          <>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => setConfirm('restart')}>🔄 Recommencer</button>
            {state.status === 'stage' && (
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void act({ type: 'resume' })}>Reprendre quand même</button>
            )}
          </>
        )}
      </div>

      <section className="card dark boulier-stages">
        <h3>Quelqu’un a gagné une étape ?</h3>
        <div className="boulier-stage-buttons">
          {(['quine', 'double', 'carton'] as BoulierStage[]).map((stage) => (
            <button
              key={stage}
              type="button"
              className={`btn ${stage === 'carton' ? 'btn-primary' : 'btn-secondary'}`}
              disabled={busy || state.currentNumber == null || state.status === 'finished'}
              onClick={() => void act({ type: 'stage', stage })}
            >
              {stage === 'quine' ? '🎱 Quine' : stage === 'double' ? '🎱🎱 Double quine' : '🏆 Carton plein'}
            </button>
          ))}
        </div>
      </section>


      <div className="boulier-secondary-controls">
        <button
          type="button"
          className="btn btn-secondary"
          disabled={busy || state.currentNumber == null || !state.voiceEnabled}
          onClick={() => void act({ type: 'repeat' })}
        >
          🔊 Répéter
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          aria-pressed={state.voiceEnabled}
          disabled={busy}
          onClick={() => void act({ type: 'set-voice', enabled: !state.voiceEnabled })}
        >
          <Icon3D name={state.voiceEnabled ? 'voiceOn' : 'voiceOff'} size={22} />
          {state.voiceEnabled ? 'Voix activée' : 'Voix coupée'}
        </button>
        <button
          type="button"
          className="btn btn-secondary loto-voice-open-btn"
          aria-haspopup="dialog"
          aria-expanded={voicePickerOpen}
          onClick={() => setVoicePickerOpen(true)}
        >
          🎙️ Voix : {lotoVoiceDefinition(state.voiceStyle).label}
        </button>
      </div>

      <section className="card dark boulier-settings">
        <div className="boulier-mode-switch" role="group" aria-label="Mode de tirage">
          <button
            type="button"
            className={state.mode === 'auto' ? 'is-active' : ''}
            aria-pressed={state.mode === 'auto'}
            disabled={busy}
            onClick={() => void act({ type: 'set-mode', mode: 'auto' })}
          >
            Automatique
          </button>
          <button
            type="button"
            className={state.mode === 'manual' ? 'is-active' : ''}
            aria-pressed={state.mode === 'manual'}
            disabled={busy}
            onClick={() => void act({ type: 'set-mode', mode: 'manual' })}
          >
            Manuel
          </button>
        </div>
        <label className="boulier-speed">
          <span>Vitesse automatique <strong>{state.speedSec} s</strong></span>
          <input
            type="range"
            min={BOULIER_MIN_SPEED_SEC}
            max={BOULIER_MAX_SPEED_SEC}
            step={1}
            value={state.speedSec}
            disabled={busy}
            aria-label="Vitesse du tirage automatique en secondes"
            onChange={(event) => void act({ type: 'set-speed', speedSec: Number(event.target.value) })}
          />
          <span className="boulier-speed-bounds"><span>{BOULIER_MIN_SPEED_SEC} s</span><span>{BOULIER_MAX_SPEED_SEC} s</span></span>
        </label>
      </section>

      <section className="card dark boulier-voice-picker-card">
        <LotoVoicePicker
          value={state.voiceStyle}
          busyVoice={busyVoice}
          onChoose={chooseVoice}
        />
      </section>

      <section className="card dark boulier-grid-card">
        <button
          type="button"
          className="boulier-accordion-head"
          aria-expanded={gridOpen}
          onClick={() => setGridOpen((open) => !open)}
        >
          <span>🔢 Numéros sortis ({state.drawnNumbers.length}/{BOULIER_MAX})</span>
          <span aria-hidden="true">{gridOpen ? '▲' : '▼'}</span>
        </button>
        {gridOpen && <BoulierGrid state={state} />}
      </section>

      {state.status !== 'ready' && state.status !== 'finished' && !(state.status === 'stage' && state.stage === 'carton') && (
        <button type="button" className="btn btn-ghost boulier-restart" disabled={busy} onClick={() => setConfirm('restart')}>
          🔄 Recommencer un nouveau tirage
        </button>
      )}

      {voicePickerOpen && (
        <div className="loto-voice-sheet-backdrop" role="dialog" aria-modal="true" aria-label="Choisir la voix du loto">
          <div className="loto-voice-sheet">
            <div className="loto-voice-sheet-head">
              <strong>🎙️ Changer de voix</strong>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setVoicePickerOpen(false)}>
                Fermer
              </button>
            </div>
            <LotoVoicePicker
              value={state.voiceStyle}
              busyVoice={busyVoice}
              onChoose={chooseVoice}
            />
            <p className="loto-voice-sheet-note">
              Le tirage continue sans interruption : la nouvelle voix parlera au prochain numéro, sur ce téléphone ou sur la TV selon la source active.
            </p>
          </div>
        </div>
      )}

      {confirm && (
        <div className="boulier-confirm" role="alertdialog" aria-modal="true" aria-label={confirm === 'restart' ? 'Confirmer le recommencement' : 'Confirmer la sortie'}>
          <div className="boulier-confirm-card">
            <h3>{confirm === 'restart' ? 'Recommencer le tirage ?' : 'Quitter le Boulier ?'}</h3>
            <p>
              {confirm === 'restart'
                ? 'Les numéros déjà sortis seront effacés et un nouveau tirage commencera.'
                : 'La session et l’affichage TV du Boulier seront fermés.'}
            </p>
            <div className="boulier-confirm-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setConfirm(null)}>Annuler</button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => {
                  const kind = confirm;
                  setConfirm(null);
                  if (kind === 'restart') void act({ type: 'restart' });
                  else void quit();
                }}
              >
                {confirm === 'restart' ? 'Oui, recommencer' : 'Oui, quitter'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const TvBoulierScreen: React.FC<{
  state: BoulierPublicState;
  listenEnabled: boolean;
}> = ({ state, listenEnabled }) => {
  const countdown = useServerCountdown(state);
  const voice = useBoulierVoice(state, 'tv', listenEnabled);
  const expression = boulierExpression(state.currentNumber);
  const previous = recentPrevious(state, 6);
  const statusText = state.status === 'ready'
    ? 'Cartons papier prêts ? Le tirage va commencer.'
    : state.status === 'stage'
      ? `${boulierStageLabel(state.stage)} Tirage en pause, vérifiez le carton.`
      : state.status === 'finished'
        ? 'Tous les numéros sont sortis !'
        : state.status === 'paused'
          ? 'Tirage en pause.'
          : state.mode === 'manual'
            ? 'Tirage manuel depuis le téléphone.'
            : countdown != null
              ? `Prochain numéro dans ${countdown} s`
              : 'Tirage automatique en cours.';

  return (
    <div
      className="boulier-tv-root"
      style={{ '--boulier-tv-bg': `url(${LOTO_BACKGROUND_IMAGE})` } as React.CSSProperties}
    >
      <div className="boulier-tv-stage">
        <header className="boulier-tv-head">
          <span>🎱 LOTO PIZA-HOUSE</span>
          <span>Boulier seul · cartons papier</span>
          <span>{state.drawnNumbers.length} tirés · {state.remainingCount} restants</span>
        </header>
        <main className="boulier-tv-main">
          <section className="boulier-tv-current" aria-live="polite">
            {state.status === 'stage' && (
              <div className="boulier-tv-stage-banner">{boulierStageLabel(state.stage)}</div>
            )}
            <BoulierBall number={state.currentNumber} gold className="boulier-ball-tv" />
            <div className="boulier-tv-expression">
              {state.currentNumber == null
                ? 'Prêt à tirer'
                : expression
                  ? `${expression}, le ${state.currentNumber} !`
                  : `Le ${state.currentNumber} !`}
            </div>
            <p>{statusText}</p>
            {state.status === 'running' && state.mode === 'auto' && countdown != null && (
              <div className="boulier-countdown boulier-tv-countdown" aria-hidden="true">
                <span style={{ width: `${Math.max(0, Math.min(100, (countdown / state.speedSec) * 100))}%` }} />
              </div>
            )}
          </section>
          <aside className="boulier-tv-side">
            <h2 className="boulier-tv-side-title">Derniers sortis</h2>
            <div className="boulier-tv-recent">
              {previous.length ? previous.map((n) => (
                <BoulierBall key={n} number={n} className="boulier-ball-tv-recent" />
              )) : <span>—</span>}
            </div>
            <h2 className="boulier-tv-side-title boulier-tv-grid-title">Numéros sortis</h2>
            <BoulierGrid state={state} compact />
          </aside>
        </main>
        <footer className="boulier-tv-foot">
          <span>{state.mode === 'auto' ? `Automatique · ${state.speedSec} s` : 'Manuel'}</span>
          <span>{!state.voiceEnabled ? 'Voix coupée' : `${lotoVoiceDefinition(state.voiceStyle).label} · ${listenEnabled ? 'voix sur la TV' : 'voix sur le téléphone'}`}</span>
        </footer>
        {voice.blocked && (
          <button type="button" className="voice-unlock-pill boulier-tv-voice-unlock" onClick={voice.replayPending}>
            🔊 Toucher pour activer la voix TV
          </button>
        )}
      </div>
    </div>
  );
};
