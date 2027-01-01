import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BingoCell, Player, Room, UserProfile, isNumberGameType } from '../../types';
import { GAMES, getAnswerTime, ts } from '../../lib/constants';
import { BINGO_ORIGINAL_FORMAT, bestBingoCard, bingoChallengeForRound, numberGameMax, originalDrawIntervalSec, originalStageLabel, playerBingoCards, recentDrawnNumbers } from '../../lib/bingo';
import { awardBingoChallenge, sendBingoTap } from '../../lib/api';
import { audioSyncPending, effectiveMusicStartedAt } from '../../lib/audioSync';
import { AvatarDisplay } from '../AvatarDisplay';
import { PlayerTitle, StampArt, equippedId, stampIcon } from '../Cosmetics';
import { JokerBar, useMyJoker } from '../JokerBar';
import { OriginalSpeedSlider } from '../OriginalSpeedSlider';
import { AnnouncementBanner } from '../AnnouncementBanner';
import { Icon3D } from '../Icon3D';
import { LotoVoicePicker } from '../LotoVoicePicker';
import { lotoVoiceDefinition, type LotoVoiceId } from '../../lib/lotoVoices';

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
  onHostSetVoiceStyle?: (voice: LotoVoiceId) => Promise<boolean>;
  onHostSetOriginalSpeed?: (seconds: number) => Promise<void>;
  profile?: UserProfile | null;
  onJokersChange?: (jokers: any) => void;
}

function computeTimeLeft(room: Room, maxTime: number, now: number): number {
  if (room.phase !== 'music' || !room.musicStartedAt) return maxTime;
  const frozenAt = room.pausedAt
    || (isNumberGameType(room.gameType) && room.bingo?.autoPaused
      ? room.bingo.autoPausedAt
      : null);
  const at = frozenAt || now;
  return Math.min(maxTime, Math.max(0, maxTime - (at - effectiveMusicStartedAt(room, at)) / 1000));
}

// Compteur isolé : son tic de 200 ms ne re-rend que lui, pas les
// cartons ni les scores de tout l'écran de jeu.
const BingoCountdown: React.FC<{
  room: Room;
  maxTime: number;
  isOriginal: boolean;
  autoPaused: boolean;
  audioPending: boolean;
  bonusLeft: number;
}> = ({ room, maxTime, isOriginal, autoPaused, audioPending, bonusLeft }) => {
  const [, setTick] = useState(0);
  const frozen = !!room.pausedAt || autoPaused;
  useEffect(() => {
    if (room.phase !== 'music' || frozen) return;
    const interval = setInterval(() => setTick((t) => t + 1), 200);
    return () => clearInterval(interval);
  }, [room.phase, room.musicStartedAt, room.currentQ, frozen]);
  const timeLeft = computeTimeLeft(room, maxTime, ts());
  const expired = timeLeft <= 0 && bonusLeft <= 0;
  const urgent = timeLeft <= 3 && timeLeft > 0 && !frozen;
  return (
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
              : bonusLeft > 0 && timeLeft <= 0
                ? `⏱️ Temps bonus : encore ${Math.ceil(bonusLeft)} s pour toi`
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
          style={{ transform: `scaleX(${Math.max(0, Math.min(1, timeLeft / maxTime))})` }}
        />
      </div>
    </div>
  );
};


// Case mémoïsée : en Loto multi-cartons, 54 cases sont visibles. Une
// diffusion SSE qui ne change qu'un score ou un tampon ne doit pas
// re-rendre/repeindre toutes les cases. Les props sont primitives et
// le callback de tap est stable (voir tapRef plus bas).
const BingoCellButton = memo(function BingoCellButton({
  cell, className, disabled, showStamp, wrongStamp, stampId, ariaLabel, onTap, souvenir,
}: {
  cell: BingoCell;
  className: string;
  disabled: boolean;
  showStamp: boolean;
  wrongStamp: boolean;
  stampId?: string | null;
  ariaLabel: string;
  onTap: (cellId: string) => void;
  souvenir?: boolean;
}) {
  return (
    <button
      type="button"
      className={className}
      disabled={disabled}
      onClick={() => onTap(cell.id)}
      aria-label={ariaLabel}
    >
      <span className="bingo-cell-label">{cell.label}</span>
      {cell.sublabel && <span className="bingo-cell-sub">{cell.sublabel}</span>}
      {showStamp && (
        <span className={`bingo-stamp ${wrongStamp ? 'wrong-stamp' : ''}`} aria-hidden="true">
          <StampArt stampId={stampId} />
        </span>
      )}
      {souvenir && !showStamp && (
        <span className="bingo-souvenir-pin" aria-hidden="true">📌</span>
      )}
    </button>
  );
}, (prev, next) => (
  prev.cell.id === next.cell.id
  && prev.cell.kind === next.cell.kind
  && prev.cell.label === next.cell.label
  && prev.cell.sublabel === next.cell.sublabel
  && prev.className === next.className
  && prev.disabled === next.disabled
  && prev.showStamp === next.showStamp
  && prev.wrongStamp === next.wrongStamp
  && prev.stampId === next.stampId
  && prev.ariaLabel === next.ariaLabel
  && prev.onTap === next.onTap
  && prev.souvenir === next.souvenir
));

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
  onHostSetVoiceStyle,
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
  const [, setClockTick] = useState(0);
  const [localStamped, setLocalStamped] = useState<Set<string>>(new Set());
  const [sending, setSending] = useState(false);
  const [shakeCell, setShakeCell] = useState<string | null>(null);
  const [showDrawn, setShowDrawn] = useState(false);
  const [voicePickerOpen, setVoicePickerOpen] = useState(false);
  const [busyLotoVoice, setBusyLotoVoice] = useState<LotoVoiceId | null>(null);
  const [lotoCardPage, setLotoCardPage] = useState(0);
  const lotoTouchX = useRef<number | null>(null);
  const [freshCurrentKey, setFreshCurrentKey] = useState<string | null>(null);
  // Case gardée localement : le serveur masque les tentatives avant révélation.
  const [localAttempt, setLocalAttempt] = useState<{ round: number; cellId: string | null } | null>(null);

  useEffect(() => {
    if (speedPreview != null && speedPreview === serverIntervalSec) setSpeedPreview(null);
  }, [speedPreview, serverIntervalSec]);

  const timeLeft = computeTimeLeft(room, maxTime, ts());
  // Le parent ne se réveille qu'aux échéances utiles (fin du délai de
  // grâce audio, compteur à zéro) ; l'affichage du compteur vit dans
  // BingoCountdown. Avant : re-rendu complet de l'écran 5 fois/s.
  useEffect(() => {
    if (room.phase !== 'music' || !room.musicStartedAt || room.pausedAt) return;
    if (isNumberGameType(room.gameType) && room.bingo?.autoPaused) return;
    const now = ts();
    const wakes = [effectiveMusicStartedAt(room, now) + maxTime * 1000];
    if (audioSyncPending(room, now)) wakes.push(room.musicStartedAt + 8000);
    const timers = wakes
      .filter((at) => at > now)
      .map((at) => setTimeout(() => setClockTick((t) => t + 1), at - now + 20));
    return () => timers.forEach(clearTimeout);
  }, [room.phase, room.musicStartedAt, room.audioStartedRound, room.currentQ, room.pausedAt, room.bingo?.autoPaused, maxTime]);

  const bingo = room.bingo;
  const originalActionCount = 1 + (isHost ? 1 : 0) + (isHost && onHostSetVoiceStyle ? 1 : 0);
  const size = bingo?.size || 4;
  const myCards = playerBingoCards(bingo, player.id);
  const myGrid = myCards[0] || [];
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
  const lotoCardCount = isLoto ? Math.max(1, myCards.length) : 1;
  const lotoPageCount = Math.max(1, Math.ceil(lotoCardCount / 2));
  const safeLotoPage = Math.min(lotoCardPage, lotoPageCount - 1);
  const visibleLotoCards = isLoto ? myCards.slice(safeLotoPage * 2, safeLotoPage * 2 + 2) : myCards;
  const drawnSet = useMemo(() => new Set(drawnNumbers), [drawnNumbers]);
  const currentDrawKey = isLoto && currentNumber != null ? `${drawnNumbers.length}:${currentNumber}` : null;
  // Le numéro qui vient de sortir pulse brièvement (~2 s), puis il ne
  // reste qu'une marque discrète : pas d'entourage permanent coûteux
  // ni d'aide trop insistante pendant tout l'intervalle.
  useEffect(() => {
    if (!currentDrawKey) { setFreshCurrentKey(null); return; }
    setFreshCurrentKey(currentDrawKey);
    const timer = setTimeout(() => setFreshCurrentKey((key) => (key === currentDrawKey ? null : key)), 2000);
    return () => clearTimeout(timer);
  }, [currentDrawKey]);
  const freshCurrent = !!currentDrawKey && freshCurrentKey === currentDrawKey;
  const cardAlertCount = (card: typeof myGrid) => card.filter((c) => c.kind === 'number' && !c.stamped && !localStamped.has(c.id) && drawnSet.has(Number(c.label))).length;
  const myBestCard = bestBingoCard(myCards, room.gameType, size);



  // Tampon optimiste confirmé par le serveur : on retire la copie
  // locale pour ne pas la resservir sur une revanche (mêmes ids).
  useEffect(() => {
    if (!localStamped.size) return;
    const confirmed = new Set(myCards.flat().filter((c) => c.stamped).map((c) => c.id));
    if ([...localStamped].some((id) => confirmed.has(id))) {
      setLocalStamped((prev) => new Set([...prev].filter((id) => !confirmed.has(id))));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.bingo?.cards, room.bingo?.grids]);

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
  // Seconde chance / seconde grille : grille réactivée pour un seul
  // changement de tampon.
  const canChangeAttempt = !!myAttempt && (joker.secondAvailable || joker.regridAvailable) && !isReveal;
  const myStampId = equippedId(room.players?.[player.id] || player, 'stamp');
  const myStamp = stampIcon(myStampId);

  const tap = async (cellId: string | null) => {
    if (isOriginal) {
      // Original : clics libres et illimités sur tout numéro déjà sorti,
      // y compris en rattrapage et pendant la pause manuelle. Gelés
      // uniquement pendant un arrêt d'étape.
      if (!cellId || stageStop || localStamped.has(cellId)) return;
      // Tampon optimiste : affiché dès le tap si le numéro est sorti,
      // sans attendre l'aller-retour serveur + diffusion SSE. Le
      // serveur reste juge : refus = tampon retiré + secousse.
      const cell = myCards.flat().find((c) => c.id === cellId);
      const optimistic = !!cell && cell.kind === 'number' && drawnSet.has(Number(cell.label));
      if (optimistic) setLocalStamped((prev) => new Set(prev).add(cellId));
      const res = await sendBingoTap(roomCode, player.id, room.currentQ, cellId);
      if (!res.stamped) {
        if (optimistic) setLocalStamped((prev) => { const next = new Set(prev); next.delete(cellId); return next; });
        setShakeCell(cellId);
        setTimeout(() => setShakeCell((c) => (c === cellId ? null : c)), 450);
      }
      return;
    }
    // Joker en mode choix de case (rattrapage / souvenir / échange) :
    // le tap sur la case consomme le joker, validé côté serveur.
    if (joker.selecting && cellId) {
      joker.useOnCell(cellId);
      return;
    }
    if (sending || isReveal || effectiveExpired || audioPending) return;
    if (myAttempt && !joker.secondAvailable && !joker.regridAvailable) return;
    const isSecondChange = !!myAttempt && joker.secondAvailable;
    const isRegridChange = !!myAttempt && !joker.secondAvailable && joker.regridAvailable;
    setSending(true);
    setLocalAttempt({ round: room.currentQ, cellId });
    try {
      const res = await sendBingoTap(roomCode, player.id, room.currentQ, cellId);
      if (isSecondChange && res.success) joker.markSecondConsumed();
      if (isRegridChange && res.success) joker.markRegridConsumed();
    } finally {
      setSending(false);
    }
  };

  const tapRef = useRef(tap);
  tapRef.current = tap;
  const stableTap = useCallback((cellId: string) => { void tapRef.current(cellId); }, []);

  const autoPaused = isOriginal && !!bingo?.autoPaused;
  const audioPending = audioPendingEarly;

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
    <BingoCountdown
      room={room}
      maxTime={maxTime}
      isOriginal={isOriginal}
      autoPaused={autoPaused}
      audioPending={audioPending}
      bonusLeft={joker.bonusLeft}
    />
  );
  return (
    <div className={`game-screen active bingo-fit ${isOriginal ? 'original-fit' : 'musical-fit'} ${isLoto ? 'loto-fit' : ''} ${isLoto && lotoCardCount > 1 ? 'loto-multi' : ''}`}>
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

          {isOriginal && stageStop && (() => {
            const s = stageStop.completedStages[stageStop.completedStages.length - 1];
            const first = announcements.find((x) => x.kind === (s === 3 ? 'carton' : s === 2 ? 'double' : 'quine') && x.firstBonus);
            return (
              <div className="bingo-stage-stop" role="status">
                <span className="bingo-stage-stop-line">
                  {s === 3 ? '🏆' : s === 2 ? '🎱🎱' : '🎱'} {originalStageLabel(s)} pour {stageWinners(s)} !
                  {first ? ` 🥇 +${first.firstBonus} pts` : ''}
                  <span className="bingo-stage-stop-sub">
                    {stageStop.nextStage
                      ? isHost ? ' · relance quand tout le monde est prêt' : ` · l’hôte relancera vers la ${originalStageLabel(stageStop.nextStage).toLowerCase()}`
                      : ' · carton plein, fin de la partie !'}
                  </span>
                </span>
              </div>
            );
          })()}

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
            <AnnouncementBanner announcements={announcements} players={room.players} gameType={room.gameType} />
          )}


          {room.gameType === 'bingo_original' && (
            <div className="bingo-letters" aria-hidden="true">
              {BINGO_ORIGINAL_FORMAT.letters.map((l) => (
                <div key={l}>{l}</div>
              ))}
            </div>
          )}

          {/* Grille du joueur / cartons Loto : 2 cartons par vue */}
          {isLoto && lotoCardCount > 1 && (
            <div
              className="loto-card-tabs"
              role="tablist"
              aria-label="Tes cartons de loto"
              style={{ gridTemplateColumns: `repeat(${myCards.length}, minmax(0, 1fr))` }}
            >
              {myCards.map((card, index) => {
                const alerts = cardAlertCount(card);
                const visible = index >= safeLotoPage * 2 && index < safeLotoPage * 2 + 2;
                return (
                  <button
                    key={index}
                    type="button"
                    role="tab"
                    aria-selected={visible}
                    className={`loto-card-tab ${visible ? 'on' : ''} ${alerts ? 'has-alert' : ''}`}
                    onClick={() => setLotoCardPage(Math.floor(index / 2))}
                  >
                    Carton {index + 1}
                    {alerts > 0 && <span className="loto-card-alert" aria-label={`${alerts} numéro${alerts > 1 ? 's' : ''} sorti${alerts > 1 ? 's' : ''} à tamponner`}>{alerts}</span>}
                  </button>
                );
              })}
              <span className="loto-card-view-label">2 par vue · glisse pour changer</span>
            </div>
          )}
          <div
            className={isLoto && visibleLotoCards.length > 1 ? 'loto-cards-view' : 'loto-single-view'}
            onTouchStart={(e) => { lotoTouchX.current = e.touches[0]?.clientX ?? null; }}
            onTouchEnd={(e) => {
              if (!isLoto || lotoPageCount < 2 || lotoTouchX.current == null) return;
              const dx = (e.changedTouches[0]?.clientX ?? lotoTouchX.current) - lotoTouchX.current;
              if (Math.abs(dx) > 48) {
                setLotoCardPage((page) => Math.min(lotoPageCount - 1, Math.max(0, page + (dx < 0 ? 1 : -1))));
              }
              lotoTouchX.current = null;
            }}
          >
            {(isLoto ? visibleLotoCards : [myGrid]).map((card, visibleIndex) => {
              const cardIndex = isLoto ? safeLotoPage * 2 + visibleIndex : 0;
              return (
                <div key={cardIndex} className="loto-card-wrap">
                  {isLoto && lotoCardCount > 1 && (
                    <div className="loto-card-title">
                      <span>Carton {cardIndex + 1}</span>
                      <span>{card.filter((c) => c.kind === 'number' && (c.stamped || localStamped.has(c.id))).length}/15</span>
                      {cardAlertCount(card) > 0 && <span className="loto-card-title-alert">🔔 {cardAlertCount(card)} sorti{cardAlertCount(card) > 1 ? 's' : ''}</span>}
                    </div>
                  )}
                  <div
                    className={`bingo-grid ${isOriginal ? 'original-grid' : ''} ${isLoto ? 'loto-grid' : ''}`}
                    style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}
                    role="grid"
                    aria-label={isLoto ? `Ton carton de loto ${cardIndex + 1}` : `Ta grille ${g.name}`}
                  >
                    {card.map((cell) => {
                      const isMine = myAttemptCellId === cell.id;
                      let cls = '';
                      const visualStamped = cell.stamped || localStamped.has(cell.id);
                      if (visualStamped) cls = 'stamped';
                      if (cell.kind === 'free') cls += ' free';
                      if (cell.kind === 'category') cls += ' category';
                      if (cell.kind === 'number') cls += ' number';
                      if (cell.kind === 'empty') cls += ' empty';
                      if (isLoto && cell.kind === 'number' && !visualStamped && Number(cell.label) === currentNumber && freshCurrent) cls += ' current-hit';
                      else if (isLoto && cell.kind === 'number' && !visualStamped && drawnSet.has(Number(cell.label))) cls += ' drawn-hit';
                      if (!isOriginal && isMine && !isReveal) cls += ' pending';
                      if (!isOriginal && isMine && isReveal) cls += myAttempt?.correct ? ' stamped' : ' wrong';
                      const isSouvenir = !isOriginal && joker.souvenirCellId === cell.id && !visualStamped;
                      if (isSouvenir) cls += ' souvenir';
                      if (!isOriginal && joker.selecting && !visualStamped && cell.kind !== 'free') cls += ' joker-selectable';
                      if (isOriginal && shakeCell === cell.id) cls += ' shake';
                      const disabled = isOriginal
                        ? visualStamped || cell.kind === 'free' || cell.kind === 'empty' || !!stageStop
                        : joker.selecting
                          ? cell.stamped || cell.kind === 'free' || !!joker.busy
                          : cell.stamped || (!!myAttempt && !canChangeAttempt) || isReveal || effectiveExpired || sending || audioPending;
                      return (
                        <BingoCellButton
                          key={cell.id}
                          cell={cell}
                          className={`bingo-cell ${cls}`}
                          disabled={disabled}
                          showStamp={(visualStamped || (!isOriginal && isMine)) && cell.kind !== 'free' && cell.kind !== 'empty'}
                          wrongStamp={!isOriginal && isMine && isReveal && !myAttempt?.correct}
                          stampId={myStampId}
                          ariaLabel={`${isLoto ? `Carton ${cardIndex + 1}, ` : ''}${cell.label}${cell.sublabel ? `, ${cell.sublabel}` : ''}${visualStamped ? ', tamponnée' : ''}${isSouvenir ? ', tampon souvenir posé' : ''}`}
                          onTap={stableTap}
                          souvenir={isSouvenir}
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {!isOriginal && (
            <div className="joker-bar-wrap musical-jokers">
              <JokerBar joker={joker} />
            </div>
          )}

          {isOriginal ? (
            <div className={`original-actions-row actions-${originalActionCount}`}>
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
                  <Icon3D name={bingo?.voiceEnabled === false ? 'voiceOff' : 'voiceOn'} size={24} /> {bingo?.voiceEnabled === false ? 'Voix coupée' : 'Voix activée'}
                </button>
              )}
              {isHost && onHostSetVoiceStyle && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm loto-voice-open-btn"
                  aria-haspopup="dialog"
                  aria-expanded={voicePickerOpen}
                  onClick={() => setVoicePickerOpen(true)}
                >
                  🎙️ Voix : {lotoVoiceDefinition(room.lotoVoiceStyle ?? bingo?.voiceStyle).label}
                </button>
              )}
              <div className="text-center text-xs font-bold text-white/70 original-played-count">
                {myStamp} {isLoto && lotoCardCount > 1 ? `meilleur carton ${myBestCard.index + 1} : ${myBestCard.stamped}/15` : `${myGrid.filter((c) => c.stamped && c.kind !== 'free').length}/${isLoto ? 15 : 24} tamponnées`}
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
                  ? joker.secondAvailable
                    ? '🔁 Seconde chance : change ton tampon, ou déclare « pas sur ma grille »'
                    : '🔄 Seconde grille : nouvel essai sans bonus rapidité'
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
            <div className="drawn-panel-sub">{isLoto ? 'Clique les cases de tes cartons dont le numéro est sorti, même en rattrapage.' : 'Clique les cases de ta grille dont le numéro est sorti, même en rattrapage.'}</div>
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
            <div className="bingo-host-next-controls">
              <button type="button" className="btn btn-primary mb-0" onClick={onHostNextRound}>
                {stageStop
                  ? stageStop.nextStage
                    ? <><Icon3D name="play" size={24} /> Continuer vers la {originalStageLabel(stageStop.nextStage).toLowerCase()}</>
                    : <><Icon3D name="trophy" size={24} /> Scores finals</>
                  : isLast ? <><Icon3D name="trophy" size={24} /> Scores finals</> : isOriginal ? <><Icon3D name="draw" size={24} /> Tirer le numéro suivant</> : <><Icon3D name="play" size={24} /> Titre suivant</>}
              </button>
              {!isLast && !(stageStop && !stageStop.nextStage) && (
                <button type="button" className="btn btn-dark mb-0" onClick={onHostEnd}>
                  <Icon3D name="end" size={24} /> Terminer
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {isOriginal && isHost && voicePickerOpen && onHostSetVoiceStyle && (
        <div className="loto-voice-sheet-backdrop" role="dialog" aria-modal="true" aria-label="Choisir la voix du loto">
          <div className="loto-voice-sheet">
            <div className="loto-voice-sheet-head">
              <strong>🎙️ Changer de voix</strong>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setVoicePickerOpen(false)}>
                Fermer
              </button>
            </div>
            <LotoVoicePicker
              value={room.lotoVoiceStyle ?? bingo?.voiceStyle}
              busyVoice={busyLotoVoice}
              onChoose={async (voice) => {
                setBusyLotoVoice(voice);
                try { await onHostSetVoiceStyle(voice); } finally { setBusyLotoVoice(null); }
              }}
            />
            <p className="loto-voice-sheet-note">
              Le tirage continue sans interruption : la nouvelle voix parlera au prochain numéro, chez l'hôte et sur la TV.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
