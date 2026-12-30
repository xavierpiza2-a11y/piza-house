import React, { useEffect, useState } from 'react';
import { Player, Room, isBingoType, isNumberGameType } from '../../types';
import { GAMES, MEDALS, getAnswerTime, ts } from '../../lib/constants';
import { BADGE_BY_ID } from '../../lib/progression';
import { BadgeMedallion } from '../BadgeMedallion';
import { AvatarDisplay } from '../AvatarDisplay';
import { PlayerTitle } from '../Cosmetics';
import { bestBingoCard, lotoCardsPerPlayer, originalDrawIntervalSec, originalStageLabel, playerBingoCards, recentDrawnNumbers } from '../../lib/bingo';
import { GameRules } from '../GameRules';
import { AnnouncementBanner } from '../AnnouncementBanner';
import { InviteQr } from '../InviteQr';
import { audioSyncPending, effectiveMusicStartedAt } from '../../lib/audioSync';
import type { AppEvent } from '../../lib/events';
import { BACKGROUND_IMAGES, LOTO_BACKGROUND_IMAGE, backgroundImageForEvent, backgroundKindForTv, logoImageForEvent } from '../../lib/assets3d';
import { echelleThemePackLabel } from '../../lib/echelle';
import { survieRanking, survieStatusLabel, survieDifficultyLabel, survieAliveIds } from '../../lib/survie';
import { TvCountdown } from '../CountdownOverlay';

/**
 * Écran TV / spectateur : grand écran 16:9 en lecture seule, aucun joueur
 * ajouté, aucun défilement (pensé 720p et 1080p, marges de sécurité TV).
 *
 * Mise en page fixe, quelle que soit la phase :
 *   haut   : jeu + code de la salle + manche/étape + compteur
 *   centre : la scène (salon, manche, révélation, interlude, podium…)
 *   droite : classement en direct (avatar + cadre, titre, score, qui a joué)
 *   bas    : infos de partie (état, joueurs, emplacement écoute)
 *
 * Anti-fuite : avant la phase « reveal », ni le titre du morceau, ni la
 * bonne réponse, ni le choix d'un joueur, ni les points de la manche ne
 * sont rendus (même si l'état reçu les contenait déjà) : on ne montre que
 * qui a joué, jamais quoi.
 *
 * Props optionnelles (compatibilité ascendante, l'appel actuel
 * { room, roomCode } reste inchangé) :
 *   waiting        : true ou contenu à afficher en voile d'attente
 *                    (ex. connexion à la salle en cours) par-dessus la scène.
 *   pairingContent : contenu d'appairage affiché sous le QR du salon
 *                    (ex. instructions d'association de la TV).
 *   listenContent  : contenu d'écoute affiché au centre du bas de l'écran
 *                    (pastille son TV discrète dans un coin), zone
 *                    réservée pour ne pas recouvrir les infos.
 */
export interface TvScreenProps {
  room: Room;
  roomCode: string;
  waiting?: boolean | React.ReactNode;
  pairingContent?: React.ReactNode;
  listenContent?: React.ReactNode;
  activeEvent?: AppEvent | null;
}

const CHOICE_LETTERS = 'ABCDEFGH';

/** Avatar (+ cadre équipé) dimensionné par le CSS TV, quelle que soit la résolution. */
const TvAvatar: React.FC<{ player: Player; className?: string }> = ({ player, className = '' }) => (
  <span className={`tvs-avatar ${className}`} aria-hidden="true">
    <AvatarDisplay player={player} size={72} />
  </span>
);

/**
 * Compteur TV isolé : son tick ne re-rend que l'en-tête et la barre,
 * jamais la scène ni le classement (fluidité navigateur TV).
 */
const TvHeaderTimer: React.FC<{
  room: Room; phase: Room['phase']; currentQ: number; totalRounds: number;
  maxTime: number; isOriginal: boolean; isEchelle: boolean;
  roundLabel: string; gameEmoji: string; gameName: string; sub?: string; roomCode: string;
}> = ({ room, phase, currentQ, totalRounds, maxTime, isOriginal, isEchelle, roundLabel, gameEmoji, gameName, sub, roomCode }) => {
  const [timeLeft, setTimeLeft] = useState(maxTime);
  useEffect(() => { setTimeLeft(maxTime); }, [phase, currentQ, maxTime]);
  useEffect(() => {
    if (phase !== 'music' || !room.musicStartedAt) return;
    const frozenAt = room.pausedAt || (isOriginal && room.bingo?.autoPaused ? room.bingo.autoPausedAt : null);
    if (frozenAt) {
      setTimeLeft(Math.max(0, maxTime - (frozenAt - room.musicStartedAt) / 1000));
      return;
    }
    const tick = () => setTimeLeft(Math.min(maxTime, Math.max(0, maxTime - (ts() - effectiveMusicStartedAt(room, ts())) / 1000)));
    tick();
    const interval = setInterval(tick, 200);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, room.musicStartedAt, room.audioStartedRound, room.pausedAt, room.bingo?.autoPaused, room.bingo?.autoPausedAt, isOriginal, maxTime]);
  const syncPending = phase === 'music' && !room.pausedAt && audioSyncPending(room, ts());
  const timerFrozen = !!room.pausedAt || (isOriginal && !!room.bingo?.autoPaused) || !!(isOriginal && room.bingo?.stageStop);
  const timerValue = phase !== 'music' || isEchelle ? '—' : syncPending || !room.musicStartedAt ? '🎵' : String(Math.ceil(timeLeft));
  const timerUrgent = phase === 'music' && !timerFrozen && !syncPending && timeLeft <= 5.05 && timeLeft > 0;
  const barPct = phase === 'music' && !isEchelle
    ? Math.max(0, Math.min(100, (timeLeft / Math.max(1, maxTime)) * 100))
    : totalRounds > 0
      ? Math.max(0, Math.min(100, ((Math.min(currentQ + (phase === 'scores' ? 1 : 0), totalRounds)) / totalRounds) * 100))
      : 0;
  return (
    <>
      <header className="tvs-header">
        <div className="tvs-header-game">
          <span className="tvs-header-emoji" aria-hidden="true">{gameEmoji}</span>
          <span className="tvs-header-titles">
            <span className="tvs-header-name">{gameName}</span>
            {sub && <span className="tvs-header-sub">{sub}</span>}
          </span>
        </div>
        <div className="tvs-header-code" aria-label={`Code de la salle : ${roomCode}`}>
          <span className="tvs-header-code-label">Code</span>
          <span className="tvs-header-code-value">{roomCode}</span>
        </div>
        <div className="tvs-header-round">
          <span className="tvs-header-round-label">{roundLabel}</span>
          <span className={`tvs-timer${timerUrgent ? ' is-urgent' : ''}${timerFrozen && phase === 'music' ? ' is-frozen' : ''}`} role="timer" aria-label={phase === 'music' ? `Temps restant : ${timerValue}` : roundLabel}>
            {timerFrozen && phase === 'music' ? '⏸️ ' : ''}{timerValue}
            {phase === 'music' && !syncPending && room.musicStartedAt ? <span className="tvs-timer-unit">s</span> : null}
          </span>
        </div>
      </header>
      <div className="tvs-progress" aria-hidden="true">
        <div className={`tvs-progress-fill${timerUrgent ? ' is-urgent' : ''}`} style={{ width: `${barPct}%` }} />
      </div>
    </>
  );
};

export const TvScreen: React.FC<TvScreenProps> = ({ room, roomCode, waiting, pairingContent, listenContent, activeEvent }) => {
  const g = GAMES[room.gameType] || GAMES.blindtest;
  const players = Object.values(room.players || {});
  const isSurvie = room.gameType === 'blind_survie';
  const sorted = isSurvie
    ? survieRanking(room).map((id) => room.players[id]).filter(Boolean)
    : [...players].sort(
        (a, b) => (room.scores?.[b.id] || 0) - (room.scores?.[a.id] || 0) || a.name.localeCompare(b.name),
      );
  const isBingo = isBingoType(room.gameType);
  const isOriginal = isNumberGameType(room.gameType);
  const isLoto = room.gameType === 'loto_traditionnel';
  const isBlind = room.gameType === 'blindtest' || isSurvie;
  const isEchelle = room.gameType==='echelle_piza';
  const phase = room.phase;
  const isReveal = phase === 'reveal';
  // Manche dont on montre l'état « qui a joué / résultat » : en interlude,
  // c'est la manche qui vient d'être révélée, pas forcément currentQ.
  const statusRound = phase === 'interlude' ? room.interludeRound ?? room.currentQ : room.currentQ;
  const currentQ = room.questions?.[room.currentQ];
  const statusQ = room.questions?.[statusRound];
  const totalRounds = room.questions?.length || 0;
  const maxTime = isOriginal ? originalDrawIntervalSec(room) : getAnswerTime(room.gameType);
  const answers = room.answers?.[statusRound] || {};
  const bingoAttempts = room.bingo?.attempts?.[String(statusRound)] || {};
  const drawn = room.bingo?.drawnNumbers || [];
  const currentNumber = room.bingo?.currentNumber ?? (drawn.length ? drawn[drawn.length - 1] : null);
  const previousNumbers = recentDrawnNumbers(
    currentNumber != null && drawn[drawn.length - 1] === currentNumber ? drawn.slice(0, -1) : drawn,
    4,
  );
  const stageStop = isOriginal ? room.bingo?.stageStop : null;
  const originalStage = stageStop
    ? stageStop.completedStages[stageStop.completedStages.length - 1] || 1
    : room.bingo?.originalStage || 1;
  const stageWinnerIds = new Set(stageStop ? Object.values(stageStop.winners || {}).flat() : []);

  const announceRound = phase === 'interlude' ? statusRound : room.currentQ;
  const announcements = (room.bingo?.announcements || []).filter((a) => a.round === announceRound);

  /** État public d'un joueur pour la manche : a joué ou non, résultat seulement après révélation. */
  const playerStatus = (p: Player): { played: boolean; result: 'correct' | 'wrong' | null; gain: number; label: string } => {
    if (phase === 'countdown') {
      return { played: false, result: null, gain: 0, label: p.id === room.hostId ? '👑 hôte · prêt' : '⏳ prêt' };
    }
    if (isOriginal) {
      const cards = playerBingoCards(room.bingo, p.id);
      const best = bestBingoCard(cards, room.gameType, room.bingo?.size || 9);
      const winner = stageWinnerIds.has(p.id);
      return {
        played: best.stamped > 0,
        result: winner ? 'correct' : null,
        gain: 0,
        label: winner ? '⭐ étape !' : cards.length ? `🎱 ${isLoto && cards.length > 1 ? `carton ${best.index + 1} · ` : ''}${best.stamped}/${best.total}` : '',
      };
    }
    if (phase !== 'music' && phase !== 'reveal' && phase !== 'interlude') {
      return { played: false, result: null, gain: 0, label: p.id === room.hostId ? '👑 hôte' : '' };
    }
    const showResult = isReveal || phase === 'interlude';
    if (isBingo) {
      const attempt = bingoAttempts[p.id];
      if (!attempt) return { played: false, result: null, gain: 0, label: phase === 'music' ? '⏳ réfléchit…' : '— pas joué' };
      if (!showResult) return { played: true, result: null, gain: 0, label: '✅ a tenté' };
      const correct = attempt.correct === true;
      const cell = attempt.cellId ? (room.bingo?.grids?.[p.id] || []).find((c) => c.id === attempt.cellId) : undefined;
      const cellLabel = cell ? `${cell.label}${cell.sublabel ? ` — ${cell.sublabel}` : ''}` : '';
      return {
        played: true,
        result: correct ? 'correct' : 'wrong',
        gain: correct ? attempt.points || 0 : 0,
        label: attempt.cellId === null ? '🙅 Pas sur sa grille' : `Case : ${cellLabel || 'case tentée'}${correct ? ' ✅' : ' ❌'}`,
      };
    }
    if(isEchelle){
      if(room.echelle?.stage==='reveal'){
        if(p.id===room.echelle.captainId)return{played:true,result:room.echelle.perfect?'correct':null,gain:room.echelle.captainRoundPoints??room.echelle.roundPoints??0,label:'🧭 Capitaine'};
        const r=room.echelle.responses?.[p.id];
        return{played:true,result:r?.intensity===r?.guessedIntensity?'correct':'wrong',gain:r?.playerPoints||0,label:`Vrai n° ${r?.intensity ?? '—'} · deviné ${r?.guessedIntensity ?? '—'}`};
      }
      if(p.id===room.echelle?.captainId)return{played:true,result:null,gain:0,label:'🧭 capitaine'};
      return{played:true,result:null,gain:0,label:room.echelle?.stage==='ranking'?'🎙️ répond à voix haute':'⏳ écoute le thème'};
    }
    const survieLabel = isSurvie ? survieStatusLabel(room, p.id) : '';
    if (isSurvie && room.survie && !room.survie.players[p.id]?.alive && room.survie.winnerId !== p.id) {
      return { played: false, result: null, gain: 0, label: survieLabel };
    }
    const answer = answers[p.id];
    if (!answer) return { played: false, result: null, gain: 0, label: `${phase === 'music' ? '⏳ réfléchit…' : '— pas répondu'}${survieLabel ? ` · ${survieLabel}` : ''}` };
    if (!showResult) return { played: true, result: null, gain: 0, label: `✅ a répondu${survieLabel ? ` · ${survieLabel}` : ''}` };
    const correct = !!statusQ && answer.choice === statusQ.answer;
    const choiceText = statusQ?.choices?.[answer.choice];
    return {
      played: true,
      result: correct ? 'correct' : 'wrong',
      gain: correct ? answer.points || 0 : 0,
      label: `${choiceText ? `Réponse ${CHOICE_LETTERS[answer.choice] || answer.choice + 1} — ${choiceText}${correct ? ' ✅' : ' ❌'}` : correct ? '✅ bonne réponse' : '❌ raté'}${isSurvie ? ` · ${survieStatusLabel(room, p.id)}` : ''}`,
    };
  };

  const playedCount = players.filter((p) => playerStatus(p).played).length;
  const syncPending = phase === 'music' && !room.pausedAt && audioSyncPending(room, ts());
  const roundLabel = phase === 'countdown'
    ? 'Départ'
    : isOriginal
    ? phase === 'lobby'
      ? 'Salon'
      : phase === 'scores'
        ? 'Classement final'
        : `Étape ${originalStage}/3 · ${originalStageLabel(originalStage)}`
    : phase === 'lobby'
      ? 'Salon'
      : phase === 'scores'
        ? 'Classement final'
        : phase === 'interlude'
          ? `Interlude${totalRounds ? ` · manche ${Math.min(statusRound + 1, totalRounds)}/${totalRounds}` : ''}`
          : isSurvie
            ? `❤️ Survie ${survieDifficultyLabel(room.survieDifficulty)} · Manche ${room.currentQ + 1} · ${survieAliveIds(room).length} en vie`
            : totalRounds
              ? `Manche ${Math.min(room.currentQ + 1, totalRounds)}/${totalRounds}`
              : 'Manche';

  const footerStatus = room.pausedAt
    ? "⏸️ Pause — en attente du retour de l'hôte"
    : phase === 'lobby'
      ? `📱 Scannez le QR code depuis l’application pour rejoindre, sans compte`
      : phase === 'countdown'
        ? '🚦 Préparez-vous, la partie commence…'
      : phase === 'music'
        ? isOriginal
          ? stageStop
            ? "⏸️ Arrêt d'étape — l'hôte relance quand tout le monde est prêt"
            : room.bingo?.autoPaused
              ? "⏸️ Défilement en pause — l'hôte relance quand il veut"
              : `🎱 ${drawn.length} numéro${drawn.length > 1 ? 's' : ''} tiré${drawn.length > 1 ? 's' : ''} · cliquez vos cases sorties !`
          : syncPending
            ? "🎵 Le son démarre chez l'hôte…"
            : isEchelle ? `🪜 Capitaine ${room.players?.[room.echelle?.captainId||'']?.name||''} · ${room.echelle?.stage==='briefing'?'lit le thème à voix haute':room.echelle?.stage==='ranking'?'les joueurs répondent, le capitaine attribue les numéros':'révélation'}` : isBingo
              ? `🎱 ${playedCount}/${players.length} ont tenté leur chance`
              : `🎵 ${playedCount}/${players.length} ont répondu`
        : phase === 'reveal'
          ? '✨ Révélation — la manche suivante arrive…'
          : phase === 'interlude'
            ? '🎙️ Interlude — on souffle, la suite arrive…'
            : '🏆 Merci à toutes et tous, belle soirée !';

  const density = players.length > 20 ? ' tvs-rail--xxdense' : players.length > 14 ? ' tvs-rail--xdense' : players.length > 10 ? ' tvs-rail--dense' : players.length > 7 ? ' tvs-rail--compact' : '';
  const bgKind = backgroundKindForTv(room.gameType, phase);
  const bgImage = isLoto ? LOTO_BACKGROUND_IMAGE : backgroundImageForEvent(bgKind, activeEvent);
  const fallbackBgImage = isLoto ? LOTO_BACKGROUND_IMAGE : BACKGROUND_IMAGES[bgKind];
  const tvBackgroundStyle = {
    '--tvs-bg-image': `url(${bgImage})`,
    '--tvs-bg-fallback': `url(${fallbackBgImage})`,
  } as React.CSSProperties;

  const announceBlock = announcements.length > 0 && (
    <AnnouncementBanner announcements={announcements} players={room.players} gameType={room.gameType} variant="tv" />
  );


  const musicVisual = (
    <div className="tvs-music" aria-hidden="true">
      <span className="tvs-music-note">{isBingo ? '🎱' : '🎵'}</span>
      <span className="tvs-bars">
        {Array.from({ length: 7 }).map((_, i) => (
          <span key={i} className="tvs-bar" />
        ))}
      </span>
    </div>
  );

  const choicesBlock = currentQ && currentQ.choices.length > 0 && (
    <div className={`tvs-choices${currentQ.choices.some((c) => c.length > 30) ? ' tvs-choices--long' : ''}`}>
      {currentQ.choices.map((c, ci) => {
        const votes = isReveal ? Object.values(answers).filter((a) => a.choice === ci).length : 0;
        const state = !isReveal ? '' : ci === currentQ.answer ? ' is-correct' : ' is-dim';
        return (
          <div key={ci} className={`tvs-choice tvs-choice--${ci % 4}${state}`}>
            <span className="tvs-choice-letter" aria-hidden="true">{CHOICE_LETTERS[ci] || ci + 1}</span>
            <span className="tvs-choice-text">{c}</span>
            {isReveal && ci === currentQ.answer && <span className="tvs-choice-badge" aria-label="bonne réponse">✅</span>}
            {isReveal && votes > 0 && <span className="tvs-choice-votes">{votes} voix</span>}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className={`tvs-root${isLoto ? ' tv-loto' : ''}`} data-bg-kind={bgKind} style={tvBackgroundStyle}>
      <div className="tvs-stage">
        <TvHeaderTimer room={room} phase={phase} currentQ={room.currentQ} totalRounds={totalRounds} maxTime={maxTime} isOriginal={isOriginal} isEchelle={isEchelle} roundLabel={roundLabel} gameEmoji={g.emoji} gameName={isLoto ? 'LOTO PIZA-HOUSE' : g.name} sub={room.title || room.categoryName} roomCode={roomCode} />

        <div className="tvs-main">
          {/* ── Centre : la scène ── */}
          <section className="tvs-scene">
            {room.pausedAt && phase !== 'lobby' && (
              <div className="tvs-paused" role="status">⏸️ Pause — l'hôte s'est déconnecté, la partie reprendra à son retour</div>
            )}

            <TvCountdown room={room} />

            {phase === 'lobby' && (
              <div className="tvs-lobby">
                <div className="tvs-lobby-qr">
                  <InviteQr roomCode={roomCode} size={260} />
                  <div className="tvs-lobby-code">{roomCode}</div>
                  {pairingContent ? <div className="tvs-pairing">{pairingContent}</div> : null}
                </div>
                <div className="tvs-lobby-side">
                  <h1 className="tvs-lobby-title">
                    En attente des joueurs… <span className="tvs-lobby-count">({players.length})</span>
                  </h1>
                  <div className="tvs-lobby-settings">
                    <span className="tvs-pill">{room.jokersEnabled === false ? '🚫 Jokers désactivés' : '🃏 Jokers autorisés'}</span>
                    {room.categoryName && <span className="tvs-pill">🗂️ {room.categoryName}</span>}
                    {isEchelle && <span className="tvs-pill">🪜 {players.length} manche{players.length>1?'s':''} · {players.length} joueur{players.length>1?'s':''} · chacun capitaine exactement une fois</span>}
                    {isLoto && (
                      <span className="tvs-pill">🎱 {lotoCardsPerPlayer(room)} carton{lotoCardsPerPlayer(room) > 1 ? 's' : ''} par joueur</span>
                    )}
                    {isOriginal ? (
                      <span className="tvs-pill">⏱️ Numéros toutes les {originalDrawIntervalSec(room)} s</span>
                    ) : !isEchelle && totalRounds > 0 ? (
                      <span className="tvs-pill">🎯 {totalRounds} manche{totalRounds > 1 ? 's' : ''} · {maxTime} s par manche</span>
                    ) : null}
                  </div>
                  <div className={`tvs-lobby-players${players.length > 10 ? ' is-dense' : ''}`}>
                    {players.length === 0 && <span className="tvs-lobby-empty">Personne pour le moment — à vous de scanner ! 📱</span>}
                    {players.map((p) => (
                      <span key={p.id} className="tvs-lobby-chip">
                        <TvAvatar player={p} className="tvs-avatar--chip" />
                        <span className="tvs-lobby-chip-name">
                          <span>{p.id === room.hostId ? '👑 ' : ''}{p.name}</span>
                          <PlayerTitle player={p} />
                        </span>
                      </span>
                    ))}
                  </div>
                  <div className="tvs-lobby-rules">
                    <GameRules gameType={room.gameType} large />
                  </div>
                </div>
              </div>
            )}

            {(phase === 'music' || phase === 'reveal') && isOriginal && (
              <div className="tvs-original">
                <div className="tvs-stage-steps" aria-label={`Étape ${originalStage} sur 3 : ${originalStageLabel(originalStage)}`}>
                  {[1, 2, 3].map((s) => (
                    <span
                      key={s}
                      className={`tvs-stage-step${s < originalStage || (stageStop && stageStop.completedStages.includes(s)) ? ' is-done' : s === originalStage ? ' is-current' : ''}`}
                    >
                      {s === 1 ? '🎱' : s === 2 ? '🎱🎱' : '🏆'} {originalStageLabel(s)}
                    </span>
                  ))}
                  <span className="tvs-pill tvs-original-speed">⏱️ {originalDrawIntervalSec(room)} s / numéro</span>
                </div>
                <div className="tvs-original-center">
                  <div
                    className={`tvs-ball${stageStop ? ' is-stop' : ''}`}
                    key={currentNumber ?? 'none'}
                    role="status"
                    aria-live="polite"
                    aria-label={currentNumber != null ? `Numéro tiré : ${currentNumber}` : 'En attente du premier numéro'}
                  >
                    <span className="tvs-ball-label">Numéro tiré</span>
                    <span className="tvs-ball-number">{currentNumber ?? '…'}</span>
                  </div>
                  <div className="tvs-original-side">
                    <div className="tvs-recent" aria-label={`Derniers numéros avant celui-ci : ${previousNumbers.join(', ') || 'aucun'}`}>
                      <span className="tvs-recent-label">Derniers</span>
                      <span className="tvs-recent-row">
                        {Array.from({ length: 4 - previousNumbers.length }).map((_, i) => (
                          <span key={`empty-${i}`} className="tvs-recent-ball is-empty" aria-hidden="true">·</span>
                        ))}
                        {previousNumbers.map((n, i, arr) => (
                          <span key={`${n}-${drawn.length - (arr.length - i)}`} className={`tvs-recent-ball age-${arr.length - 1 - i}`} aria-hidden="true">{n}</span>
                        ))}
                      </span>
                    </div>
                    <div className="tvs-original-state" role="status">
                      {stageStop
                        ? `⏸️ ${originalStageLabel(originalStage)} ! ${[...stageWinnerIds].map((id) => room.players?.[id]?.name).filter(Boolean).join(', ')} — l'hôte relance quand tout le monde est prêt`
                        : room.bingo?.autoPaused
                          ? '⏸️ Défilement en pause'
                          : `▶️ Numéros automatiques · ${drawn.length} tiré${drawn.length > 1 ? 's' : ''}`}
                    </div>
                    {announceBlock}
                  </div>
                </div>
              </div>
            )}

            {(phase==='music'||phase==='reveal')&&isEchelle&&room.echelle&&(
              <div className="tvs-round">
                <div className="tvs-reveal-label">🪜 Capitaine {room.players?.[room.echelle.captainId]?.name}</div>
                {room.echelle.stage==='briefing'?<>
                  <h1 className="tvs-prompt">👂 Le capitaine lit le thème à voix haute…</h1>
                  <div className="tvs-played-big">Écoutez bien, vos numéros secrets arrivent ensuite</div>
                </>:<>
                  <h1 className="tvs-prompt">{room.echelle.theme.text}</h1>
                  <div className="tvs-pill">1 · {room.echelle.theme.low} → {room.echelle.theme.high} · {room.echelle.maxIntensity||room.echelle.turnOrder.length}</div>
                  {room.echelle.stage==='ranking'&&<><div className="tvs-played-big">🎨 {echelleThemePackLabel(room.echelle.themePack)} · 🎙️ Les joueurs répondent à voix haute · 🧭 le capitaine attribue les numéros…</div>
                    <div className="tvs-echelle-list">{room.echelle.turnOrder.map(id=><div key={id} className="tvs-echelle-row"><b>🎙️</b><span><strong>{room.players?.[id]?.name}</strong> · répond à voix haute, rien à valider</span></div>)}</div></>}
                  {room.echelle.stage==='reveal'&&<>
                    <div className="tvs-echelle-list">{[...room.echelle.turnOrder].sort((a,b)=>(room.echelle!.responses[a]?.intensity||0)-(room.echelle!.responses[b]?.intensity||0)).map(id=><div key={id} className="tvs-echelle-row"><b>{room.echelle!.responses[id]?.intensity}</b><span><strong>{room.players?.[id]?.name}</strong> avait le numéro {room.echelle!.responses[id]?.intensity} · deviné {room.echelle!.responses[id]?.guessedIntensity} · capitaine +{room.echelle!.responses[id]?.attributionPoints||0} · joueur +{room.echelle!.responses[id]?.playerPoints||0}</span></div>)}</div>
                    <div className="tvs-played-big">{room.echelle.perfect?'🏆 Attribution parfaite !':'✨ Révélation'} · 🧭 {room.players?.[room.echelle.captainId]?.name} +{room.echelle.captainRoundPoints??room.echelle.roundPoints??0} pts</div>
                  </>}
                </>}
              </div>
            )}
            {(phase === 'music' || phase === 'reveal') && !isOriginal && !isEchelle && (
              <div className="tvs-round">
                {isReveal && currentQ ? (
                  <div className="tvs-reveal-head">
                    <div className="tvs-reveal-label">{isBingo ? '🎱 C’était…' : '✨ La bonne réponse'}</div>
                    <h1 className="tvs-reveal-title">
                      {isBingo
                        ? `${currentQ.title}${currentQ.choices[currentQ.answer] ? ` — ${currentQ.choices[currentQ.answer]}` : ''}`
                        : currentQ.title}
                    </h1>
                  </div>
                ) : (
                  <h1 className="tvs-prompt">
                    {isBingo
                      ? '🎱 Écoute bien… tape ta case !'
                      : isBlind
                        ? '🎵 Écoute bien… à toi de trouver !'
                        : currentQ?.title || '🎯 À vous de jouer !'}
                  </h1>
                )}

                {phase === 'music' && musicVisual}
                {phase === 'music' && syncPending && <div className="tvs-sync">🎵 Le son démarre chez l'hôte, préparez-vous…</div>}

                {isBingo ? (
                  <>
                    {announceBlock}
                    <div className="tvs-played-big" role="status">
                      {phase === 'music'
                        ? `${playedCount}/${players.length} ont tenté leur chance`
                        : `${Object.values(bingoAttempts).filter((a) => a.correct === true).length} case${Object.values(bingoAttempts).filter((a) => a.correct === true).length > 1 ? 's' : ''} juste${Object.values(bingoAttempts).filter((a) => a.correct === true).length > 1 ? 's' : ''} sur ${Object.keys(bingoAttempts).length} tentative${Object.keys(bingoAttempts).length > 1 ? 's' : ''}`}
                    </div>
                  </>
                ) : (
                  choicesBlock
                )}
              </div>
            )}

            {phase === 'interlude' && (
              <div className="tvs-interlude">
                <div className="tvs-interlude-emoji" aria-hidden="true">{room.interludeComment?.emoji || '🎯'}</div>
                <h1 className="tvs-interlude-comment">{room.interludeComment?.comment || 'Xav prépare son commentaire… 🎤'}</h1>
                {announceBlock}
                {sorted[0] && (
                  <div className="tvs-interlude-leader">
                    <TvAvatar player={sorted[0]} className="tvs-avatar--leader" />
                    <span>
                      En tête : <strong>{sorted[0].name}</strong> · {room.scores?.[sorted[0].id] || 0} pts
                    </span>
                  </div>
                )}
              </div>
            )}

            {phase === 'scores' && (
              <div className="tvs-final">
                <h1 className="tvs-final-title">🏆 Classement final</h1>
                {isEchelle && <div className="tvs-pill">🪜 {totalRounds} manche{totalRounds>1?'s':''} · chaque joueur a été capitaine exactement une fois</div>}
                {sorted.length > 0 ? (
                  <div className="tvs-podium">
                    {[sorted[1], sorted[0], sorted[2]].map((p, col) =>
                      p ? (
                        <div key={p.id} className={`tvs-pod tvs-pod--${col === 1 ? 1 : col === 0 ? 2 : 3}`}>
                          <TvAvatar player={p} className="tvs-avatar--pod" />
                          <div className="tvs-pod-name">{col === 1 ? '👑 ' : ''}{p.name}</div>
                          <PlayerTitle player={p} />
                          <div className="tvs-pod-pts">{room.scores?.[p.id] || 0} pts</div>
                          <div className="tvs-pod-block" aria-hidden="true">{MEDALS[col === 1 ? 0 : col === 0 ? 1 : 2]}</div>
                        </div>
                      ) : (
                        <div key={`empty-${col}`} className="tvs-pod tvs-pod--empty" aria-hidden="true" />
                      ),
                    )}
                  </div>
                ) : (
                  <div className="tvs-final-empty">Aucun joueur dans cette partie.</div>
                )}
                {sorted[0] && room.progressionCelebrations?.[sorted[0].id] && (
                  <div className="tvs-progression-celebration" role="status">
                    <strong>🎉 {sorted[0].name} · Niveau {room.progressionCelebrations[sorted[0].id].level} {room.progressionCelebrations[sorted[0].id].levelName}</strong>
                    <span className="tvs-celebration-badges">
                      {room.progressionCelebrations[sorted[0].id].newBadges.map((id) => BADGE_BY_ID[id] ? (
                        <span key={id} className="tvs-celebration-badge">
                          <BadgeMedallion def={BADGE_BY_ID[id]} unlocked size={54} /> {BADGE_BY_ID[id].name}
                        </span>
                      ) : null)}
                    </span>
                    {room.progressionCelebrations[sorted[0].id].rewards.map((reward) => (
                      <span key={reward}>🎁 {reward}</span>
                    ))}
                  </div>
                )}
                <div className="tvs-final-comment">
                  {room.finalComments?.globalComment || '💬 Xav analyse votre soirée… 🤖'}
                </div>
              </div>
            )}

            {waiting ? (
              <div className="tvs-waiting" role="status" aria-live="polite">
                {waiting === true ? (
                  <>
                    <div className="tvs-waiting-emoji" aria-hidden="true">📺</div>
                    <div className="tvs-waiting-text">En attente de la partie…</div>
                    <div className="tvs-waiting-sub">Salle {roomCode}</div>
                  </>
                ) : (
                  waiting
                )}
              </div>
            ) : null}
          </section>

          {/* ── Droite : classement en direct ── */}
          <aside className={`tvs-rail${density}`} aria-label="Classement en direct">
            <div className="tvs-rail-title">
              <span>🏆 Classement</span>
              <span className="tvs-rail-count">{players.length} joueur{players.length > 1 ? 's' : ''}</span>
            </div>
            <div className="tvs-rail-rows">
              {sorted.length === 0 && <div className="tvs-rail-empty">En attente de joueurs…</div>}
              {sorted.map((p, i) => {
                const st = playerStatus(p);
                return (
                  <div
                    key={p.id}
                    className={`tvs-rank${i === 0 && phase !== 'lobby' && phase !== 'countdown' ? ' is-leader' : ''}${st.result === 'correct' ? ' is-correct' : st.result === 'wrong' ? ' is-wrong' : ''}`}
                  >
                    <span className="tvs-rank-pos" aria-label={`Position ${i + 1}`}>{MEDALS[i] || `${i + 1}.`}</span>
                    <TvAvatar player={p} />
                    <span className="tvs-rank-info">
                      <span className="tvs-rank-name">
                        {p.name}
                        {(p.jokersUsed?.length || (p.jokerUsed ? 1 : 0)) ? <span className="tvs-rank-joker" title="Jokers utilisés"> 🃏×{p.jokersUsed?.length || 1}</span> : null}
                      </span>
                      {st.label && <span className={`tvs-rank-status${st.played ? ' has-played' : ''}`}>{st.label}</span>}
                    </span>
                    <span className="tvs-rank-score">
                      {room.scores?.[p.id] || 0}
                      {st.gain > 0 && <span className="tvs-rank-gain">+{st.gain}</span>}
                    </span>
                  </div>
                );
              })}
            </div>
          </aside>
        </div>

        {/* ── Bas : infos ── */}
        <footer className="tvs-footer">
          <span className="tvs-footer-status" role="status">{footerStatus}</span>
          <span className="tvs-footer-listen">{listenContent || null}</span>
          <span className="tvs-footer-brand">
            <img src={logoImageForEvent(activeEvent)} alt="" aria-hidden="true" />
            Piza-House · {players.length} joueur{players.length > 1 ? 's' : ''}
            {phase === 'music' && !isOriginal ? ` · ${playedCount}/${players.length} ont joué` : ''}
          </span>
        </footer>
      </div>
    </div>
  );
};
