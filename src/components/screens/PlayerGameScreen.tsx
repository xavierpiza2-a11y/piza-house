import React, { useEffect, useState } from 'react';
import { Player, Room, UserProfile } from '../../types';
import { CIRC, getAnswerTime, ts } from '../../lib/constants';
import { AvatarDisplay } from '../AvatarDisplay';
import { PlayerTitle } from '../Cosmetics';
import { JokerBar, useMyJoker } from '../JokerBar';
import { audioSyncPending, effectiveMusicStartedAt } from '../../lib/audioSync';
import { survieStatusLabel, survieDifficultyLabel, isSurvieSolo, survieAliveIds } from '../../lib/survie';

interface PlayerGameScreenProps {
  room: Room;
  roomCode: string;
  player: Player;
  profile?: UserProfile | null;
  onJokersChange?: (jokers: any) => void;
  isHostPlaying: boolean;
  onAnswer: (choiceIndex: number) => Promise<void>;
  onHostReveal: () => Promise<void>;
  onHostNextRound: () => Promise<void>;
  onOpenSoundboard: () => void;
}

const KAH_ICONS = ['▲', '◆', '●', '■'];

export const PlayerGameScreen: React.FC<PlayerGameScreenProps> = ({
  room,
  roomCode,
  player,
  profile = null,
  onJokersChange,
  isHostPlaying,
  onAnswer,
  onHostReveal,
  onHostNextRound,
  onOpenSoundboard,
}) => {
  const currentQ = room.questions[room.currentQ];
  const maxTime = getAnswerTime(room.gameType);
  const [timeLeft, setTimeLeft] = useState(maxTime);
  // Choix gardé localement : le serveur masque les choix avant révélation.
  const [localChoice, setLocalChoice] = useState<{ round: number; choice: number } | null>(null);

  useEffect(() => {
    if (room.phase !== 'music' || !room.musicStartedAt || room.pausedAt) return;
    const tick = () => {
      const remaining = Math.min(maxTime, Math.max(0, maxTime - (ts() - effectiveMusicStartedAt(room, ts())) / 1000));
      setTimeLeft(remaining);
    };
    tick();
    const interval = setInterval(tick, 200);
    return () => clearInterval(interval);
  }, [room, room.phase, room.musicStartedAt, room.audioStartedRound, maxTime]);

  const answers = room.answers?.[room.currentQ] || {};
  const myAns = answers[player.id];
  const myScore = room.scores?.[player.id] || 0;
  const isReveal = room.phase === 'reveal';
  const myChoice = isReveal ? myAns?.choice : localChoice?.round === room.currentQ ? localChoice.choice : undefined;
  const players = Object.values(room.players || {});
  const isLast = room.currentQ + 1 >= room.questions.length;
  const isSurvie = room.gameType === 'blind_survie';
  const aliveIds = isSurvie ? survieAliveIds(room) : players.map((p) => p.id);
  const ansCount = aliveIds.filter((id) => answers[id]).length;
  const mySurvie = isSurvie ? room.survie?.players[player.id] : undefined;
  const iAmEliminated = isSurvie && !!room.survie && !mySurvie?.alive;
  const survieFinished = isSurvie && !!room.survie?.finished;

  const audioPending = audioSyncPending(room, ts());
  const joker = useMyJoker({
    room,
    roomCode,
    player,
    profile,
    context: {
      answered: myAns !== undefined,
      expired: timeLeft <= 0,
      blocked: audioPending || !!room.pausedAt,
    },
    onJokersChange,
  });
  // Bonus personnel +5 s : les réponses restent actives même si le
  // compteur général est à 0, tant que le bonus court.
  const bonusActive = joker.bonusLeft > 0;
  const effectiveExpired = timeLeft <= 0 && !bonusActive;
  const qLabel = room.gameType === 'quiz' ? '🧠 Ta réponse ?' : audioPending ? '🎵 La musique démarre…' : '🎵 Écoute bien…';

  const qText = currentQ?.title || '';

  const arcOffset = CIRC * (1 - timeLeft / maxTime);
  const timerColor = timeLeft <= 0 ? 'rgba(255,255,255,.4)' : timeLeft <= 3 ? '#ffd7d0' : '#fff';

  return (
    <div className={`game-screen active ${isHostPlaying ? 'host-playing' : ''}`}>
      {/* Topbar */}
      <div className="g-topbar">
        <div className={`g-timer ${timeLeft <= 3 && timeLeft > 0 ? 'urgent' : ''}`}>
          <svg width="52" height="52" viewBox="0 0 52 52">
            <circle cx="26" cy="26" r="22" fill="none" stroke="rgba(255,255,255,.25)" strokeWidth="4" />
            <circle
              cx="26"
              cy="26"
              r="22"
              fill="none"
              stroke={timerColor}
              strokeWidth="4"
              strokeDasharray={CIRC}
              strokeDashoffset={arcOffset}
              strokeLinecap="round"
              style={{ transform: 'rotate(-90deg)', transformOrigin: 'center' }}
            />
          </svg>
          <span className="g-timer-num" style={{ color: timerColor }}>
            {Math.ceil(timeLeft)}
          </span>
        </div>
        <div className="g-label">{qLabel}</div>
        <div className="g-score">
          <span className="g-score-num">{myScore}</span>
          <span className="g-score-lbl">pts</span>
        </div>
      </div>

      {room.pausedAt && (
        <div className="final-comment" role="status">
          ⏸️ Pause — l'hôte s'est déconnecté, la partie reprendra à son retour
        </div>
      )}

      {isSurvie && (
        <div className="final-comment" role="status">
          {survieFinished
            ? isSurvieSolo(room)
              ? `👑 Solo Légende terminé : ${room.survie?.players[player.id]?.correctCount || 0} bonne${(room.survie?.players[player.id]?.correctCount || 0) > 1 ? 's' : ''} réponse${(room.survie?.players[player.id]?.correctCount || 0) > 1 ? 's' : ''} !`
              : room.survie?.winnerId === player.id
                ? '👑 Dernier survivant : tu gagnes la partie !'
                : `👑 ${room.players?.[room.survie?.winnerId || '']?.name || 'Un joueur'} est le dernier survivant !`
            : iAmEliminated
              ? '💀 Éliminé : tu es spectateur, tu vois les manches et le classement.'
              : `❤️ Survie ${survieDifficultyLabel(room.survieDifficulty)} · ${survieStatusLabel(room, player.id)}`}
          {isReveal && room.survie && (room.survie.lastEliminated.length > 0 || room.survie.lastLifeLost.length > 0 || room.survie.lastShieldSaved.length > 0) && (
            <div>
              {room.survie.lastEliminated.map((id) => (
                <div key={`elim-${id}`}>💀 {room.players?.[id]?.name || id} est éliminé et devient spectateur</div>
              ))}
              {room.survie.lastLifeLost.filter((id) => !room.survie!.lastEliminated.includes(id)).map((id) => (
                <div key={`life-${id}`}>💔 {room.players?.[id]?.name || id} perd une vie · {survieStatusLabel(room, id)}</div>
              ))}
              {room.survie.lastShieldSaved.map((id) => (
                <div key={`shield-${id}`}>🛡️ Le bouclier de {room.players?.[id]?.name || id} l’a sauvé !</div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Stage */}
      {!isReveal ? (
        <div className="g-stage">
          {room.gameType === 'blindtest' || isSurvie ? (
            <div className="music-visual">
              <div className="note-bg">🎵</div>
              <div className="bars">
                <div className="bar" />
                <div className="bar" />
                <div className="bar" />
                <div className="bar" />
                <div className="bar" />
                <div className="bar" />
              </div>
              <p className="playing-txt">{isHostPlaying ? 'La musique joue sur ton écran…' : "La musique joue chez l'hôte…"}</p>
            </div>
          ) : (
            <div className="quiz-q-box my-0 mx-1 max-w-[440px] w-full">
              {qText}
            </div>
          )}

          {/* Status Box */}
          <div className="status-box">
            {myAns !== undefined ? (
              <div className="answered">✅ Réponse enregistrée !</div>
            ) : bonusActive && timeLeft <= 0 ? (
              <div className="answered">⏱️ Temps bonus : encore {Math.ceil(joker.bonusLeft)} s pour toi !</div>
            ) : effectiveExpired ? (
              <div className="expired">⏱️ Temps écoulé</div>
            ) : null}
          </div>

          {/* Answers list */}
          <div className="ans-list-card">
            <div className="ans-bar-label">
              <span>Réponses</span>
              <span>
                {ansCount} / {aliveIds.length}
              </span>
            </div>
            <div>
              {players.map((p) => {
                const a = answers[p.id];
                const has = a !== undefined;
                return (
                  <div
                    key={p.id}
                    className={`p-row ${p.id === player.id ? 'me' : ''}`}
                  >
                    <div className="p-avatar">
                      <AvatarDisplay player={p} size={28} />
                    </div>
                    <div className="p-name">
                      <span className="p-name-main">{p.name}</span>
                      <PlayerTitle player={p} />
                    </div>
                    <div className="p-status">{isSurvie && room.survie && !room.survie.players[p.id]?.alive ? '💀' : has ? '✔️' : '⏳'}{isSurvie ? ` ${survieStatusLabel(room, p.id)}` : ''}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        /* Reveal view */
        <div className="g-stage">
          <div className="reveal-box">
            {myAns ? (
              myAns.choice === currentQ?.answer ? (
                <div className="result-win">🎉 Bravo ! +{myAns.points} points</div>
              ) : (
                <div className="result-lose">
                  😢 Raté ! C'était : {currentQ?.choices[currentQ.answer]}
                </div>
              )
            ) : (
              <div className="result-lose">⏱️ Trop lent cette fois…</div>
            )}
            <div className="reveal-label">Bonne réponse</div>
            <div className="reveal-name">{currentQ?.choices[currentQ?.answer]}</div>
          </div>

          <div className="ans-list-card">
            <div className="ans-bar-label">
              <span>Résultats</span>
              <span />
            </div>
            <div>
              {players.map((pl) => {
                const pa = answers[pl.id];
                const pok = pa && pa.choice === currentQ?.answer;
                return (
                  <div
                    key={pl.id}
                    className={`reveal-row ${pl.id === player.id ? 'me' : ''}`}
                  >
                    <div className="reveal-nm">
                      <span className="inline-flex items-center justify-center w-5 h-5">
                        <AvatarDisplay player={pl} size={22} />
                      </span>
                      <span className="p-name">
                        <span className="p-name-main">{pl.name}</span>
                        <PlayerTitle player={pl} />
                      </span>
                    </div>
                    <span className="reveal-pts">
                      {!pa ? '⏱️ —' : pok ? `✅ +${pa.points}` : '❌'}
                      {isSurvie ? ` · ${survieStatusLabel(room, pl.id)}` : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {!(isSurvie && (room.survieDifficulty === 'legende' || iAmEliminated)) && (
        <div className="joker-bar-wrap">
          <JokerBar joker={joker} />
        </div>
      )}

      {/* Choices Grid */}
      <div className="choices">
        {currentQ?.choices.map((c, ci) => {
          let cls = '';
          let disabled = false;

          if (isReveal) {
            const isCorrect = ci === currentQ.answer;
            const isChosen = myAns && myAns.choice === ci;
            cls = isCorrect ? 'correct' : isChosen ? 'wrong' : 'dim';
            disabled = true;
          } else {
            if (myAns !== undefined) {
              cls = myChoice === ci ? 'selected' : 'dim';
              disabled = true;
            } else if (joker.hintEliminated === ci) {
              // Indice : mauvaise réponse éliminée pour ce joueur seul
              cls = 'hint-eliminated';
              disabled = true;
            } else if (iAmEliminated || effectiveExpired || audioPending) {
              cls = 'dim';
              disabled = true;
            }
          }

          return (
            <button
              key={ci}
              type="button"
              className={`choice-btn enter-${ci + 1} ${cls}`}
              disabled={disabled}
              onClick={() => { setLocalChoice({ round: room.currentQ, choice: ci }); void onAnswer(ci); }}
            >
              <span className="ci">{isReveal && ci === currentQ.answer ? '✅' : isReveal && myAns?.choice === ci ? '❌' : !isReveal && joker.hintEliminated === ci ? '💡' : KAH_ICONS[ci]}</span>
              <span className={!isReveal && joker.hintEliminated === ci ? 'hint-eliminated-label' : ''}>
                {c}
                {!isReveal && joker.hintEliminated === ci ? ' (éliminée)' : ''}
              </span>
            </button>
          );
        })}
      </div>

      {/* Host FAB when host plays */}
      {isHostPlaying && (
        <div className="host-fab show">
          {!isReveal ? (
            <>
              <div className="fab-info">
                👑 {ansCount}/{aliveIds.length} en vie ont répondu
              </div>
              {!isSurvie && (
                <button type="button" className="fab-btn" onClick={onHostReveal}>
                  ⏹ Révéler
                </button>
              )}
              <button
                type="button"
                className="fab-btn-icon"
                title="Soundboard Hôte"
                onClick={onOpenSoundboard}
              >
                🔊
              </button>
            </>
          ) : (
            <>
              {isSurvie ? (
                <span className="fab-info">
                  {survieFinished || isLast ? '🏆 Scores finals…' : '⚡ Musique suivante…'}
                </span>
              ) : (
                <button type="button" className="fab-btn" onClick={onHostNextRound}>
                  {isLast ? '🏆 Scores finals' : '⏭ Manche suivante'}
                </button>
              )}
              <button
                type="button"
                className="fab-btn-icon"
                title="Soundboard Hôte"
                onClick={onOpenSoundboard}
              >
                🔊
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};
