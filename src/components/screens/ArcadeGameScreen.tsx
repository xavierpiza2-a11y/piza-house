import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Player, Room } from '../../types';
import { GAMES, ts } from '../../lib/constants';
import { arcadeSchedule, MEMORY_INGREDIENTS, memorySequence, reflexDelayMs } from '../../lib/arcade';
import { sendArcadeEvent } from '../../lib/api';
import { playAudioEffect } from '../../lib/audio';
import { AvatarDisplay } from '../AvatarDisplay';

interface Props {
  room: Room;
  roomCode: string;
  player: Player;
  isHostPlaying: boolean;
  onHostReveal: () => Promise<void>;
  onHostNextRound: () => Promise<void>;
}

const buzz = (ms: number) => { try { navigator.vibrate?.(ms); } catch { /* ignore */ } };

export const ArcadeGameScreen: React.FC<Props> = ({ room, roomCode, player, isHostPlaying, onHostReveal, onHostNextRound }) => {
  const g = GAMES[room.gameType];
  const seed = room.arcade?.seed || 1;
  const durationMs = g.timer * 1000;
  const [now, setNow] = useState(ts());
  const [localScore, setLocalScore] = useState(0);
  const [feedback, setFeedback] = useState('');
  const sentRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    sentRef.current = new Set();
    setLocalScore(0);
    setFeedback('');
  }, [room.currentQ, seed, room.phase === 'lobby']);

  useEffect(() => {
    if (room.phase !== 'music' || room.pausedAt) return;
    let raf = 0;
    const tick = () => { setNow(ts()); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [room.phase, room.pausedAt, room.currentQ]);

  const elapsed = room.musicStartedAt
    ? Math.max(0, (room.pausedAt || now) - room.musicStartedAt)
    : 0;
  const timeLeft = Math.max(0, Math.ceil((durationMs - elapsed) / 1000));
  const myScore = room.scores?.[player.id] || 0;
  const players = Object.values(room.players || {});
  const sorted = [...players].sort((a, b) => (room.scores?.[b.id] || 0) - (room.scores?.[a.id] || 0));
  const isReveal = room.phase === 'reveal';
  const isLast = room.currentQ + 1 >= room.questions.length;

  const send = async (event: any, label?: string) => {
    const res = await sendArcadeEvent(roomCode, player.id, room.currentQ, event);
    if (res) {
      setLocalScore(res.score);
      if (label) setFeedback(label.replace('{pts}', String(res.points)));
      if (res.points < 0) { buzz(120); }
      else if (res.points > 0) buzz(25);
    }
    return res;
  };

  return (
    <div className="game-screen active">
      <div className="g-topbar">
        <div className={`g-timer ${timeLeft <= 3 && room.phase === 'music' ? 'urgent' : ''}`} aria-label={`Temps restant ${timeLeft} secondes`}>
          <span className="g-timer-num" style={{ position: 'static' }}>{room.phase === 'music' ? timeLeft : '🏁'}</span>
        </div>
        <div className="g-label">{g.emoji} {g.name}{room.questions.length > 1 ? ` · Manche ${room.currentQ + 1}/${room.questions.length}` : ''}</div>
        <div className="g-score"><span className="g-score-num">{Math.max(myScore, localScore)}</span><span className="g-score-lbl">pts</span></div>
      </div>

      {room.pausedAt && <div className="final-comment" role="status">⏸️ Pause — l'hôte s'est déconnecté</div>}
      {feedback && <div className="arcade-feedback" role="status">{feedback}</div>}

      {!isReveal ? (
        <>
          {room.gameType === 'catch' && <CatchGame seed={seed} elapsed={elapsed} paused={!!room.pausedAt} sentRef={sentRef} onCatch={(id) => send({ kind: 'catch', itemId: id }, '{pts} pts')} />}
          {room.gameType === 'frenzy' && <FrenzyGame seed={seed} elapsed={elapsed} paused={!!room.pausedAt} sentRef={sentRef} onTap={(id) => send({ kind: 'tap', itemId: id }, '{pts} pts')} />}
          {room.gameType === 'memory' && <MemoryGame seed={seed} round={room.currentQ} elapsed={elapsed} onSubmit={(seq) => send({ kind: 'sequence', sequence: seq }, 'Séquence envoyée : {pts} pts')} />}
          {room.gameType === 'reflex' && <ReflexGame seed={seed} round={room.currentQ} elapsed={elapsed} onTap={() => send({ kind: 'reflex' }, '{pts} pts')} />}
        </>
      ) : (
        <div className="g-stage">
          <div className="reveal-box">
            <div className="result-win">{g.emoji} Manche terminée !</div>
            <div className="reveal-label">Ton score</div>
            <div className="reveal-name">{myScore} pts</div>
          </div>
          <div className="ans-list-card">
            <div className="ans-bar-label"><span>Classement</span><span /></div>
            {sorted.map((p, i) => (
              <div key={p.id} className={`reveal-row ${p.id === player.id ? 'me' : ''}`}>
                <div className="reveal-nm"><span>{i + 1}.</span><AvatarDisplay player={p} size={22} /><span>{p.name}</span></div>
                <span className="reveal-pts">{room.scores?.[p.id] || 0} pts</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {isHostPlaying && (
        <div className="host-fab show">
          <div className="fab-info">👑 {sorted[0] ? `${sorted[0].name} mène` : ''}</div>
          {!isReveal ? (
            <button type="button" className="fab-btn" onClick={onHostReveal}>⏹ Terminer la manche</button>
          ) : (
            <button type="button" className="fab-btn" onClick={onHostNextRound}>{isLast ? '🏆 Scores finals' : '⏭ Manche suivante'}</button>
          )}
        </div>
      )}
    </div>
  );
};

// ── Pizza Catch ──
const CatchGame: React.FC<{ seed: number; elapsed: number; paused: boolean; sentRef: React.MutableRefObject<Set<string>>; onCatch: (id: string) => void }> = ({ seed, elapsed, paused, sentRef, onCatch }) => {
  const items = useMemo(() => arcadeSchedule('catch', seed), [seed]);
  const [plateX, setPlateX] = useState(0.5);
  const plateRef = useRef(0.5);
  const areaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (paused) return;
    for (const item of items) {
      if (sentRef.current.has(item.id)) continue;
      const progress = (elapsed - item.atMs) / item.lifeMs;
      if (progress >= 0.86 && progress <= 1.05 && Math.abs(item.x - plateRef.current) < 0.13) {
        sentRef.current.add(item.id);
        if (item.kind === 'bomb') playAudioEffect('boom');
        onCatch(item.id);
      } else if (progress > 1.1) {
        sentRef.current.add(item.id); // manqué
      }
    }
  }, [elapsed, items, paused]);

  const move = (clientX: number) => {
    const rect = areaRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = Math.min(0.95, Math.max(0.05, (clientX - rect.left) / rect.width));
    plateRef.current = x;
    setPlateX(x);
  };

  return (
    <div
      ref={areaRef}
      className="arcade-area"
      role="application"
      aria-label="Pizza Catch : glisse ton doigt pour déplacer l'assiette et attraper les ingrédients, évite les bombes"
      onPointerMove={(e) => move(e.clientX)}
      onPointerDown={(e) => move(e.clientX)}
      style={{ touchAction: 'none' }}
    >
      <div className="arcade-hint">🍽️ Glisse pour attraper, évite les 💣</div>
      {items.map((item) => {
        const progress = (elapsed - item.atMs) / item.lifeMs;
        if (progress < 0 || progress > 1.05 || sentRef.current.has(item.id)) return null;
        return (
          <div key={item.id} className="arcade-falling" style={{ left: `${item.x * 100}%`, top: `${progress * 88}%` }} aria-hidden="true">
            {item.emoji}
          </div>
        );
      })}
      <div className="arcade-plate" style={{ left: `${plateX * 100}%` }} aria-hidden="true">🍽️</div>
    </div>
  );
};

// ── Frénésie Pizza ──
const FrenzyGame: React.FC<{ seed: number; elapsed: number; paused: boolean; sentRef: React.MutableRefObject<Set<string>>; onTap: (id: string) => void }> = ({ seed, elapsed, paused, sentRef, onTap }) => {
  const items = useMemo(() => arcadeSchedule('frenzy', seed), [seed]);
  const [, force] = useState(0);
  return (
    <div className="arcade-area" role="application" aria-label="Frénésie Pizza : tape les pizzas, évite les moisies">
      <div className="arcade-hint">👆 Tape les pizzas, évite les 🤢</div>
      {items.map((item) => {
        const alive = elapsed >= item.atMs && elapsed <= item.atMs + item.lifeMs && !sentRef.current.has(item.id);
        if (!alive) return null;
        const scale = 1 - 0.35 * ((elapsed - item.atMs) / item.lifeMs);
        return (
          <button
            key={item.id}
            type="button"
            className="arcade-target"
            aria-label={item.kind === 'rotten' ? 'Pizza moisie, à éviter' : 'Pizza à taper'}
            style={{ left: `${item.x * 100}%`, top: `${item.y * 100}%`, transform: `translate(-50%,-50%) scale(${scale})` }}
            onPointerDown={() => {
              if (paused) return;
              sentRef.current.add(item.id);
              force((n) => n + 1);
              onTap(item.id);
            }}
          >
            {item.emoji}
          </button>
        );
      })}
    </div>
  );
};

// ── Mémoire du Chef ──
const MemoryGame: React.FC<{ seed: number; round: number; elapsed: number; onSubmit: (seq: number[]) => void }> = ({ seed, round, elapsed, onSubmit }) => {
  const sequence = useMemo(() => memorySequence(seed, round), [seed, round]);
  const [input, setInput] = useState<number[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const showUntil = 900 + sequence.length * 700;
  const showing = elapsed < showUntil;
  const litIndex = showing && elapsed > 900 ? Math.floor((elapsed - 900) / 700) : -1;
  const lit = litIndex >= 0 && litIndex < sequence.length ? sequence[litIndex] : -1;

  useEffect(() => { setInput([]); setSubmitted(false); }, [round, seed]);

  const tap = (i: number) => {
    if (showing || submitted) return;
    buzz(20);
    const next = [...input, i];
    setInput(next);
    if (next.length >= sequence.length) {
      setSubmitted(true);
      onSubmit(next);
    }
  };

  return (
    <div className="arcade-area arcade-memory" role="application" aria-label="Mémoire du Chef : mémorise la séquence puis reproduis-la">
      <div className="arcade-hint">{showing ? '👀 Mémorise la séquence…' : submitted ? '✅ Séquence envoyée !' : `👆 À toi : ${input.length}/${sequence.length}`}</div>
      <div className="memory-grid">
        {MEMORY_INGREDIENTS.map((emoji, i) => (
          <button
            key={i}
            type="button"
            className={`memory-pad ${lit === i ? 'lit' : ''}`}
            aria-label={`Ingrédient ${emoji}`}
            disabled={showing || submitted}
            onPointerDown={() => tap(i)}
          >
            {emoji}
          </button>
        ))}
      </div>
      <div className="memory-progress" aria-hidden="true">
        {sequence.map((_, i) => <span key={i} className={i < input.length ? 'done' : ''} />)}
      </div>
      {!showing && !submitted && input.length > 0 && (
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setSubmitted(true); onSubmit(input); }}>
          Valider maintenant
        </button>
      )}
    </div>
  );
};

// ── Réflexe Éclair ──
const ReflexGame: React.FC<{ seed: number; round: number; elapsed: number; onTap: () => void }> = ({ seed, round, elapsed, onTap }) => {
  const delay = useMemo(() => reflexDelayMs(seed, round), [seed, round]);
  const [tapped, setTapped] = useState(false);
  const [reaction, setReaction] = useState<number | null>(null);
  useEffect(() => { setTapped(false); setReaction(null); }, [round, seed]);
  const green = elapsed >= delay;
  return (
    <button
      type="button"
      className={`arcade-reflex ${tapped ? 'done' : green ? 'green' : 'red'}`}
      aria-label={green ? 'Vert ! Tape maintenant' : 'Attends le vert'}
      disabled={tapped}
      onPointerDown={() => {
        if (tapped) return;
        setTapped(true);
        setReaction(Math.round(elapsed - delay));
        if (green) playAudioEffect('fanfare');
        else playAudioEffect('buzz');
        onTap();
      }}
    >
      {tapped
        ? reaction !== null && reaction < 0
          ? '😬 Faux départ !'
          : `⚡ ${reaction} ms`
        : green
          ? '🟢 TAPE !'
          : '🔴 Attends le vert…'}
    </button>
  );
};
