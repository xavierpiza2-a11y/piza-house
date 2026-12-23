import React, { useEffect, useState } from 'react';
import { Player, Room, UserProfile, isNumberGameType } from '../../types';
import { GAMES, getAnswerTime, ts } from '../../lib/constants';
import { BINGO_ORIGINAL_FORMAT, bingoChallengeForRound, missingOne, numberGameMax, originalDrawIntervalSec, originalStageLabel, recentDrawnNumbers } from '../../lib/bingo';
import { awardBingoChallenge, sendBingoTap } from '../../lib/api';
import { audioSyncPending, effectiveMusicStartedAt } from '../../lib/audioSync';
import { AvatarDisplay } from '../AvatarDisplay';
import { PlayerTitle, StampArt, equippedId, stampIcon } from '../Cosmetics';
import { JokerBar, useMyJoker } from '../JokerBar';
import { OriginalSpeedSlider } from '../OriginalSpeedSlider';
import { Icon3D } from '../Icon3D';

interface BingoGameScreenProps {
  room: Room;
  roomCode: string;
  player: Player;
  isHost: boolean;
  onHostReveal: () => Promise<void>;
  onHostNextRound: () => Promise<void>;
  onHostEnd: () => Promise<void>;
  onHostToggleAuto?: () => Promise<void>;
  onHostToggleVoice?: () => Promise<void>;
  onHostSetOriginalSpeed?: (seconds: number) => Promise<void>;
  profile?: UserProfile | null;
  onJokersChange?: (jokers: any) => void;
}

const ANNOUNCE_LABEL: Record<string, string> = {
  quine: '🎱 QUINE !',
  double: '🎱🎱 DOUBLE LIGNE !',
  carton: '🏆 CARTON PLEIN !',
  challenge: '🎭 Défi flash réussi !',
};

export const BingoGameScreen: React.FC<BingoGameScreenProps> = ({
  room,
  roomCode,
  player,
  isHost,
  onHostReveal,
  onHostNextRound,
  onHostEnd,
  onHostToggleAuto,
  onHostToggleVoice,
  onHostSetOriginalSpeed,
  profile = null,
  onJokersChange,
}) => {
  const g = GAMES[room.gameType] || GAMES.bingo_classique;
  const currentQ = room.questions[room.currentQ];
  const serverIntervalSec = originalDrawIntervalSec(room);
  const [speedPreview, setSpeedPreview] = useState<number | null>(null);
  const intervalSec = isHost && speedPreview != null ? speedPreview : serverIntervalSec;
  const maxTime = isNumberGameType(room.gameType) ? intervalSec : getAnswerTime(room.gameType);
  const [timeLeft, setTimeLeft] = useState(maxTime);
  const [sending, setSending] = useState(false);
  const [shakeCell, setShakeCell] = useState<string | null>(null);
  const [showDrawn, setShowDrawn] = useState(false);
  // Case gardée localement : le serveur masque les tentatives avant révélation.
  const [localAttempt, setLocalAttempt] = useState<{ round: number; cellId: string | null } | null>(null);

  useEffect(() => {
    if (speedPreview != null && speedPreview === serverIntervalSec) setSpeedPreview(null);
  }, [speedPreview, serverIntervalSec]);

  useEffect(() => {
    if (room.phase !== 'music' || !room.musicStartedAt) return;
    // Pause (hôte déconnecté ou défilement mis en pause par l'hôte) :
    // compteur figé au moment de la pause
    const frozenAt = room.pausedAt
      || (isNumberGameType(room.gameType) && room.bingo?.autoPaused
        ? room.bingo.autoPausedAt
        : null);
    if (frozenAt) {
      setTimeLeft(Math.max(0, maxTime - (frozenAt - room.musicStartedAt) / 1000));
      return;
    }
    const tick = () =>
      setTimeLeft(Math.min(maxTime, Math.max(0, maxTime - (ts() - effectiveMusicStartedAt(room, ts())) / 1000)));
    tick();
    const interval = setInterval(tick, 200);
    return () => clearInterval(interval);
  }, [room, room.phase, room.musicStartedAt, room.audioStartedRound, room.pausedAt, room.bingo?.autoPaused, room.bingo?.autoPausedAt, maxTime]);

  const bingo = room.bingo;
  const size = bingo?.size || 4;
  const myGrid = bingo?.grids[player.id] || [];
  const attempts = bingo?.attempts[String(room.currentQ)] || {};
  const myAttempt = attempts[player.id];
  const myAttemptCellId = room.phase === 'reveal'
    ? myAttempt?.cellId
    : localAttempt?.round === room.currentQ
      ? localAttempt.cellId
      : myAttempt?.masked ? undefined : myAttempt?.cellId;
  const isReveal = room.phase === 'reveal';
  const isLast = room.currentQ + 1 >= room.questions.length;
  const players = Object.values(room.players || {});
  const sorted = [...players].sort((a, b) => (room.scores?.[b.id] || 0) - (room.scores?.[a.id] || 0));
  const myScore = room.scores?.[player.id] || 0;
  const announcements = (bingo?.announcements || []).filter((a) => a.round === room.currentQ);
  const challenge = room.gameType === 'bingo_defi' ? bingoChallengeForRound(room.currentQ) : null;
  const challengeAwarded = bingo?.challenges?.[String(room.currentQ)];
  const isOriginal = isNumberGameType(room.gameType);
  const isLoto = room.gameType === 'loto_traditionnel';
  const rows = bingo?.rows || size;
  const maxNumber = numberGameMax(room.gameType);
  // Bingo Original en 3 étapes : étape en cours et arrêt éventuel (serveur)
  const stageStop = isOriginal ? bingo?.stageStop : null;
  const currentStage = stageStop
    ? stageStop.completedStages[stageStop.completedStages.length - 1]
    : bingo?.originalStage || 1;
  const stageWinners = (stage: number) =>
    (stageStop?.winners[String(stage)] || [])
      .map((id) => room.players?.[id]?.name || id)
      .join(', ');
  const currentNumber = bingo?.currentNumber;
  const drawnNumbers = bingo?.drawnNumbers || [];
  const recentNumbers = recentDrawnNumbers(drawnNumbers, 4);

  // Suspense : joueurs à une case d'une ligne ou du carton plein
  // (hôte en musical, tout le monde en Original)
  const suspense = isHost || isOriginal
    ? players
        .map((p) => ({ p, near: bingo?.grids[p.id] ? missingOne(bingo.grids[p.id], size, room.gameType) : null }))
        .filter((x) => x.near)
    : [];

  const audioPendingEarly = !isOriginal && !isReveal && audioSyncPending(room, ts());
  const joker = useMyJoker({
    room,
    roomCode,
    player,
    profile,
    context: {
      attempted: !!myAttempt,
      expired: timeLeft <= 0,
      blocked: audioPendingEarly || !!room.pausedAt,
    },
    onJokersChange,
  });
  // Bonus personnel +5 s : tampon actif même compteur général à 0.
  const bonusActive = joker.bonusLeft > 0;
  const effectiveExpired = timeLeft <= 0 && !bonusActive;
  // Seconde chance : grille réactivée pour un seul changement de tampon.
  const canChangeAttempt = !!myAttempt && joker.secondAvailable && !isReveal;
  const myStampId = equippedId(room.players?.[player.id] || player, 'stamp');
  const myStamp = stampIcon(myStampId);

  const tap = async (cellId: string | null) => {
    if (isOriginal) {
      // Original : clics libres et illimités sur tout numéro déjà sorti,
      // y compris en rattrapage et pendant la pause manuelle. Gelés
      // uniquement pendant un arrêt d'étape.
      if (!cellId || stageStop) return;
      const res = await sendBingoTap(roomCode, player.id, room.currentQ, cellId);
      if (!res.stamped) {
        setShakeCell(cellId);
        setTimeout(() => setShakeCell((c) => (c === cellId ? null : c)), 450);
      }
      return;
    }
    if (sending || isReveal || effectiveExpired || audioPending) return;
    if (myAttempt && !joker.secondAvailable) return;
    const isSecondChange = !!myAttempt;
    setSending(true);
    setLocalAttempt({ round: room.currentQ, cellId });
    try {
      const res = await sendBingoTap(roomCode, player.id, room.currentQ, cellId);
      if (isSecondChange && res.success) joker.markSecondConsumed();
    } finally {
      setSending(false);
    }
  };

  const autoPaused = isOriginal && !!bingo?.autoPaused;
  const audioPending = audioPendingEarly;
  const urgent = timeLeft <= 3 && timeLeft > 0 && !room.pausedAt && !autoPaused;
  const expired = effectiveExpired;

  const recentEl = (
<div className="recent-numbers" role="status" aria-label={currentNumber != null ? `Numéro tiré : ${currentNumber}. Derniers numéros : ${recentNumbers.join(', ')}` : 'Aucun numéro tiré'}>
              <span className="recent-numbers-label">Derniers</span>
              <div className="recent-numbers-row">
                {Array.from({ length: 4 - recentNumbers.length }).map((_, i) => (
                  <span key={`empty-${i}`} className="recent-ball empty" aria-hidden="true">·</span>
                ))}
                {recentNumbers.map((n, i) => {
                  const age = recentNumbers.length - 1 - i;
                  return (
                    <span key={`${n}-${drawnNumbers.length - age}`} className={`recent-ball age-${age}`} aria-hidden="true">
                      {n}
                    </span>
                  );
                })}
              </div>
            </div>
  );
  const countdownEl = !isReveal && !(isOriginal && stageStop) && (
            <div
              className={`bingo-countdown ${isOriginal ? 'compact' : ''} ${urgent ? 'urgent' : ''} ${expired ? 'expired' : ''}`}
              role="timer"
              aria-label={isOriginal ? `Prochain numéro dans ${Math.ceil(timeLeft)} secondes` : expired ? 'Temps écoulé' : `Temps restant pour répondre : ${Math.ceil(timeLeft)} secondes`}
            >
              <div className="bingo-countdown-label">
                {room.pausedAt || autoPaused
                  ? '⏸️ En pause'
                  : isOriginal
                    ? expired ? '🎱 Nouveau numéro…' : '🎱 Prochain numéro dans'
                    : audioPending
                      ? '🎵 La musique démarre…'
                      : bonusActive && timeLeft <= 0
                        ? `⏱️ Temps bonus : encore ${Math.ceil(joker.bonusLeft)} s pour toi`
                        : expired
                          ? '⏱️ Temps écoulé'
                          : '🎵 Temps pour répondre'}
              </div>
              <div className="bingo-countdown-num">
                {Math.ceil(timeLeft)}
                <span className="bingo-countdown-unit">s</span>
              </div>
              <div className="bingo-countdown-bar" aria-hidden="true">
                <div
                  className="bingo-countdown-fill"
                  style={{ width: `${Math.max(0, Math.min(100, (timeLeft / maxTime) * 100))}%` }}
                />
              </div>
            </div>
  );

  return (
    <div className={`game-screen active bingo-fit ${isOriginal ? 'original-fit' : 'musical-fit'} ${isLoto ? 'loto-fit' : ''}`}>
      <div className="g-topbar">
        <div style={{ width: 54, flexShrink: 0 }} aria-hidden="true" />
        <div className="g-label">
          {g.emoji} {g.name} · {isOriginal
            ? `Étape ${currentStage}/3 ${originalStageLabel(currentStage)} · ${intervalSec} s${autoPaused ? ' · ⏸️' : ''}`
            : `${room.currentQ + 1}/${room.questions.length}`}
        </div>
        <div className="g-score">
          <span className="g-score-num">{myScore}</span>
          <span className="g-score-lbl">pts</span>
        </div>
      </div>

      <div className={`g-stage bingo-stage ${isOriginal ? 'original-stage' : ''}`}>
        <div className={`bingo-stage-inner ${isOriginal ? 'original-inner' : ''}`}>
          {room.pausedAt && (
            <div className="final-comment" role="status">
              ⏸️ Pause — l'hôte s'est déconnecté, la partie reprendra à son retour
            </div>
          )}

          {isOriginal && stageStop && (
            <div className="bingo-stage-stop" role="status">
              {stageStop.completedStages.map((s) => (
                <div key={s}>
                  {s === 3 ? '🏆' : s === 2 ? '🎱🎱' : '🎱'} {originalStageLabel(s)} pour {stageWinners(s)} !
                  {(() => { const a = announcements.find((x) => x.kind === (s === 3 ? 'carton' : s === 2 ? 'double' : 'quine') && x.firstBonus); return a ? ` 🥇 Premier : +${a.firstBonus} pts bonus` : ''; })()}
                </div>
              ))}
              <div className="bingo-stage-stop-sub">
                {stageStop.nextStage
                  ? isHost
                    ? `⏸️ Arrêt d’étape — relance quand tout le monde est prêt, mêmes grilles.`
                    : `⏸️ Arrêt d’étape — l’hôte relancera vers la ${originalStageLabel(stageStop.nextStage).toLowerCase()}.`
                  : '🏁 Carton plein, fin de la partie !'}
              </div>
            </div>
          )}

          {isOriginal ? (
            <div className="original-head">{recentEl}{countdownEl}</div>
          ) : countdownEl}

          {/* Extrait musical : joué chez l'hôte par HostAudioPlayer
              (audio natif masqué, préchargé), aucun indice à l'écran. */}

          {isReveal && currentQ && !isOriginal && (
            <div className={`reveal-box mb-2 ${isOriginal ? 'original-reveal' : ''}`}>
              {!isOriginal && (
                <>
                  <div className="reveal-label">C'était</div>
                  <div className="reveal-name">
                    {`${currentQ.title}${currentQ.choices[currentQ.answer] ? ` — ${currentQ.choices[currentQ.answer]}` : ''}`}
                  </div>
                </>
              )}
              <div className={myAttempt?.correct ? 'result-win' : 'result-lose'}>
                {!myAttempt
                  ? '⏱️ Pas de tentative cette manche'
                  : myAttempt.cellId === null
                    ? '🙈 Pas sur ta grille, noté !'
                    : myAttempt.correct
                      ? `✅ Case tamponnée ! +${myAttempt.points || 0} points${myAttempt.speedBonus ? ` (dont +${myAttempt.speedBonus} rapidité)` : ''}${myAttempt.firstBonus ? ` (dont +${myAttempt.firstBonus} premier)` : ''}`
                      : isOriginal ? '❌ Ce n\'était pas ce numéro…' : '❌ Ce n\'était pas cette case…'}
              </div>
            </div>
          )}

          {announcements.length > 0 && !(isOriginal && stageStop) && (
            <div className="bingo-announce" role="status">
              {announcements.slice(-3).map((a, i) => (
                <div key={i} className="announce-line">
                  {ANNOUNCE_LABEL[a.kind]}{' '}
                  {room.players?.[a.playerId] && <AvatarDisplay player={room.players[a.playerId]} size={22} />}{' '}
                  {room.players?.[a.playerId]?.name || ''} +{a.points} pts{a.firstBonus ? ` (dont +${a.firstBonus} premier 🥇)` : ''}
                </div>
              ))}
            </div>
          )}

          {suspense.length > 0 && (isOriginal ? !stageStop : !isReveal) && (
            <div className="bingo-suspense" role="status">
              {suspense.map(({ p, near }) => (
                <div key={p.id} className="announce-line">
                  🔥 Plus qu'une case {near === 'carton' ? 'pour le CARTON PLEIN' : 'pour une ligne'} :{' '}
                  <AvatarDisplay player={p} size={22} /> {p.name} !
                </div>
              ))}
            </div>
          )}

          {room.gameType === 'bingo_original' && (
            <div className="bingo-letters" aria-hidden="true">
              {BINGO_ORIGINAL_FORMAT.letters.map((l) => (
                <div key={l}>{l}</div>
              ))}
            </div>
          )}

          {/* Grille du joueur */}
          <div
            className={`bingo-grid ${isOriginal ? 'original-grid' : ''} ${isLoto ? 'loto-grid' : ''}`}
            style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}
            role="grid"
            aria-label={isLoto ? 'Ton carton de loto' : `Ta grille ${g.name}`}
          >
            {myGrid.map((cell) => {
              const isMine = myAttemptCellId === cell.id;
              let cls = '';
              if (cell.stamped) cls = 'stamped';
              if (cell.kind === 'free') cls += ' free';
              if (cell.kind === 'category') cls += ' category';
              if (cell.kind === 'number') cls += ' number';
              if (cell.kind === 'empty') cls += ' empty';
              if (!isOriginal && isMine && !isReveal) cls += ' pending';
              if (!isOriginal && isMine && isReveal) cls += myAttempt?.correct ? ' stamped' : ' wrong';
              if (isOriginal && shakeCell === cell.id) cls += ' shake';
              const disabled = isOriginal
                ? cell.stamped || cell.kind === 'free' || cell.kind === 'empty' || !!stageStop
                : cell.stamped || (!!myAttempt && !canChangeAttempt) || isReveal || effectiveExpired || sending || audioPending;
              return (
                <button
                  key={cell.id}
                  type="button"
                  className={`bingo-cell ${cls}`}
                  disabled={disabled}
                  onClick={() => tap(cell.id)}
                  aria-label={`${cell.label}${cell.sublabel ? `, ${cell.sublabel}` : ''}${cell.stamped ? ', tamponnée' : ''}`}
                >
                  <span className="bingo-cell-label">{cell.label}</span>
                  {cell.sublabel && <span className="bingo-cell-sub">{cell.sublabel}</span>}
                  {(cell.stamped || (!isOriginal && isMine)) && cell.kind !== 'free' && cell.kind !== 'empty' && (
                    <span className={`bingo-stamp ${!isOriginal && isMine && isReveal && !myAttempt?.correct ? 'wrong-stamp' : ''}`} aria-hidden="true">
                      <StampArt stampId={myStampId} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {!isOriginal && (
            <div className="joker-bar-wrap musical-jokers">
              <JokerBar joker={joker} />
            </div>
          )}

          {isOriginal ? (
            <div className="original-actions-row">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowDrawn(true)}
                aria-haspopup="dialog"
              >
                🔢 Numéros sortis ({drawnNumbers.length})
              </button>
              {isHost && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm original-voice-toggle"
                  onClick={onHostToggleVoice}
                  aria-pressed={bingo?.voiceEnabled !== false}
                  aria-label={bingo?.voiceEnabled === false ? 'Activer la voix des numéros' : 'Couper la voix des numéros'}
                >
                  <Icon3D name={bingo?.voiceEnabled === false ? 'voiceOff' : 'voiceOn'} size={24} /> Voix
                </button>
              )}
              <div className="text-center text-xs font-bold text-white/70 original-played-count">
                {myStamp} {myGrid.filter((c) => c.stamped && c.kind !== 'free').length}/{isLoto ? 15 : 24} tamponnées
              </div>
            </div>
          ) : (
          <div className="musical-actions-row">
            {!isReveal && (
              <button
                type="button"
                className="btn btn-secondary btn-sm musical-pass-btn"
                disabled={(!!myAttempt && !canChangeAttempt) || effectiveExpired || sending || audioPending}
                onClick={() => tap(null)}
              >
                {canChangeAttempt
                  ? '🔁 Seconde chance : change ton tampon, ou déclare « pas sur ma grille »'
                  : myAttempt
                    ? myAttemptCellId === null
                      ? '🙈 Noté : pas sur ta grille'
                      : '✅ Tentative enregistrée, verdict à la révélation…'
                    : '🙈 Pas sur ma grille'}
              </button>
            )}
            <div className="musical-played-count" aria-label={`${Object.keys(attempts).length} joueurs sur ${players.length} ont joué cette manche`}>
              {Object.keys(attempts).length}/{players.length} 🎯
            </div>
          </div>
          )}

          {/* Défi flash (Bingo musical Défi) : validé par l'hôte */}
          {isReveal && challenge && (
            <div className="ai-panel mt-3 text-center">
              <div className="font-black text-sm mb-2">{challenge}</div>
              {challengeAwarded ? (
                <div className="text-sm font-bold">
                  ✅ +{challengeAwarded.points} pts pour {room.players?.[challengeAwarded.playerId]?.name}
                </div>
              ) : isHost ? (
                <>
                  <div className="text-xs font-bold text-white/70 mb-2">
                    Qui a relevé le défi ? (+50 pts)
                  </div>
                  <div className="flex flex-wrap gap-2 justify-center">
                    {players.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className="pill"
                        onClick={() => awardBingoChallenge(roomCode, p.id)}
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <div className="text-xs font-bold text-white/70">L'hôte validera le défi (+50 pts)</div>
              )}
            </div>
          )}

          {/* Scores : bandeau horizontal compact en Original (tout doit
              tenir à l'écran), liste complète pour les autres bingos */}
          {isOriginal ? (
            <div className="original-scores" aria-label="Scores">
              {sorted.map((p, i) => (
                <span key={p.id} className={`original-score-chip ${p.id === player.id ? 'me' : ''}`}>
                  <span className="original-score-rank">{i + 1}.</span>
                  <AvatarDisplay player={p} size={20} />
                  <span className="musical-score-name">
                    <span className="musical-score-pseudo">
                      {p.name}
                      {bingo?.milestones[p.id]?.carton ? ' 🏆' : bingo?.milestones[p.id]?.double ? ' 🎱🎱' : bingo?.milestones[p.id]?.quine ? ' 🎱' : ''}
                    </span>
                    <PlayerTitle player={p} />
                  </span>
                  <strong>{room.scores?.[p.id] || 0}</strong>
                </span>
              ))}
            </div>
          ) : (
          <div className="original-scores musical-scores" aria-label="Scores">
            {sorted.map((p, i) => (
              <span key={p.id} className={`original-score-chip musical-score-chip ${p.id === player.id ? 'me' : ''}`}>
                <span className="original-score-rank">{i + 1}.</span>
                <span className="musical-score-avatar"><AvatarDisplay player={p} size={22} /></span>
                <span className="musical-score-name">
                  <span className="musical-score-pseudo">
                    {p.name}
                    {bingo?.milestones[p.id]?.carton ? ' 🏆' : bingo?.milestones[p.id]?.double ? ' 🎱🎱' : bingo?.milestones[p.id]?.quine ? ' 🎱' : ''}
                  </span>
                  <PlayerTitle player={p} />
                </span>
                <strong>{room.scores?.[p.id] || 0}</strong>
              </span>
            ))}
          </div>
          )}
        </div>
      </div>

      {isOriginal && (
        <div className="joker-bar-wrap original-jokers">
          <JokerBar joker={joker} />
        </div>
      )}

      {isOriginal && showDrawn && (
        <div className="drawn-overlay" role="dialog" aria-modal="true" aria-label="Numéros déjà sortis">
          <div className="drawn-panel">
            <div className="drawn-panel-head">
              <strong>🔢 Numéros sortis ({drawnNumbers.length}/{maxNumber})</strong>
              <button type="button" className="drawn-close" onClick={() => setShowDrawn(false)} aria-label="Fermer">✕</button>
            </div>
            <div className="drawn-grid">
              {Array.from({ length: maxNumber }, (_, i) => i + 1).map((n) => (
                <span key={n} className={`drawn-chip ${drawnNumbers.includes(n) ? 'out' : ''} ${n === currentNumber ? 'current' : ''}`}>
                  {n}
                </span>
              ))}
            </div>
            <div className="drawn-panel-sub">{isLoto ? 'Clique les cases de ton carton dont le numéro est sorti, même en rattrapage.' : 'Clique les cases de ta grille dont le numéro est sorti, même en rattrapage.'}</div>
          </div>
        </div>
      )}

      {isHost && (
        <div className={`shrink-0 max-w-[480px] w-full mx-auto bingo-controls ${isOriginal ? 'original-controls' : 'musical-controls'}`}>
          {isOriginal && onHostSetOriginalSpeed && (
            <OriginalSpeedSlider
              compact
              seconds={serverIntervalSec}
              onPreview={setSpeedPreview}
              onChange={onHostSetOriginalSpeed}
            />
          )}
          {isOriginal && !stageStop ? (
            <div className="original-auto-controls">
              <button
                type="button"
                className={`btn ${autoPaused ? 'btn-primary' : 'btn-dark'} mb-0`}
                onClick={onHostToggleAuto}
                aria-pressed={autoPaused}
              >
                <Icon3D name={autoPaused ? 'play' : 'pause'} size={24} /> {autoPaused ? 'Reprendre le défilement' : 'Pause du défilement'}
              </button>
              <button type="button" className="btn btn-secondary mb-0" onClick={onHostNextRound}>
                <Icon3D name={isLast ? 'trophy' : 'draw'} size={24} /> {isLast ? 'Scores finals' : 'Tirer maintenant'}
              </button>
              <button type="button" className="btn btn-dark mb-0" onClick={onHostEnd}>
                <Icon3D name="end" size={24} /> Terminer
              </button>
            </div>
          ) : !isReveal && !stageStop ? (
            <button type="button" className="btn btn-primary" onClick={onHostReveal}>
              ⏹ Révéler le titre
            </button>
          ) : (
            <div className="flex gap-2">
              <button type="button" className="btn btn-primary flex-1 mb-0" onClick={onHostNextRound}>
                {stageStop
                  ? stageStop.nextStage
                    ? <><Icon3D name="play" size={24} /> Continuer vers la {originalStageLabel(stageStop.nextStage).toLowerCase()}</>
                    : <><Icon3D name="trophy" size={24} /> Scores finals</>
                  : isLast ? <><Icon3D name="trophy" size={24} /> Scores finals</> : isOriginal ? <><Icon3D name="draw" size={24} /> Tirer le numéro suivant</> : <><Icon3D name="play" size={24} /> Titre suivant</>}
              </button>
              {!isLast && !(stageStop && !stageStop.nextStage) && (
                <button type="button" className="btn btn-dark flex-1 mb-0" onClick={onHostEnd}>
                  <Icon3D name="end" size={24} /> Terminer
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
