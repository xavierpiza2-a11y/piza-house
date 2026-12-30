import React from 'react';
import { Room, isNumberGameType } from '../../types';
import { MEDALS } from '../../lib/constants';
import { AvatarDisplay } from '../AvatarDisplay';
import { PlayerTitle, equippedId } from '../Cosmetics';
import { VictoryEffect } from '../VictoryEffect';
import { trophyGoldImg } from '../../assets/images';
import { Icon3D } from '../Icon3D';
import { BADGE_BY_ID } from '../../lib/progression';
import { BadgeMedallion } from '../BadgeMedallion';
import { survieRanking, survieStatusLabel, survieDifficultyLabel, isSurvieSolo } from '../../lib/survie';

interface FinalScoresScreenProps {
  room: Room;
  isHost: boolean;
  progressionToast?: {
    earned: number; earnedStars: number; newBadges: string[];
    rewards: string[]; level: number; levelName: string; previousLevel: number;
  } | null;
  onRestart: () => void;
  onHome: () => void;
}

export const FinalScoresScreen: React.FC<FinalScoresScreenProps> = ({
  room,
  isHost,
  progressionToast,
  onRestart,
  onHome,
}) => {
  const players = Object.values(room.players || {});
  const isSurvie = room.gameType === 'blind_survie';
  const sorted = isSurvie
    ? survieRanking(room).map((id) => room.players[id]).filter(Boolean)
    : [...players].sort((a, b) => (room.scores?.[b.id] || 0) - (room.scores?.[a.id] || 0));

  const podium = sorted.slice(0, 3);
  const order = [2, 0, 1]; // 2nd on left, 1st in center, 3rd on right
  const heights = [70, 120, 95];

  const globalComment = room.finalComments?.globalComment || '💬 Xav analyse votre soirée… 🤖';
  const playerComments = room.finalComments?.playerComments || {};

  const winner = sorted[0];

  return (
    <div className="game-screen active overflow-y-auto">
      <VictoryEffect effectId={winner ? equippedId(winner, 'victory') : null} winnerName={winner?.name} />
      <div className="final">
        <div className="flex justify-center mb-2">
          <img
            src={trophyGoldImg}
            alt="Trophée d'or"
            className="w-20 h-20 rounded-2xl object-cover shadow-xl border-2 border-[#ffd700]/60 animate-bounce"
            style={{ animationDuration: '3s' }}
          />
        </div>
        <div className="final-title hdr-name-icon"><Icon3D name="trophy" size={34} /> Classement final</div>
        {isNumberGameType(room.gameType) && room.bingo?.stageStop && !room.bingo.stageStop.nextStage && (
          <div className="bingo-stage-stop" role="status" style={{ marginBottom: 12 }}>
            🏆 CARTON PLEIN pour {(room.bingo.stageStop.winners['3'] || []).map((id) => room.players?.[id]?.name || id).join(', ')} !
          </div>
        )}
        <p className="text-white/70 text-xs font-bold mb-4">{room.title}</p>
        {isSurvie && room.survie?.finished && winner && (
          <div className="bingo-stage-stop" role="status" style={{ marginBottom: 12 }}>
            {isSurvieSolo(room)
              ? `👑 Solo Légende terminé : ${room.survie?.players[winner.id]?.correctCount || 0} bonne${(room.survie?.players[winner.id]?.correctCount || 0) > 1 ? 's' : ''} réponse${(room.survie?.players[winner.id]?.correctCount || 0) > 1 ? 's' : ''}, ${room.survie?.players[winner.id]?.survivedRounds || 0} manche${(room.survie?.players[winner.id]?.survivedRounds || 0) > 1 ? 's' : ''} survécue${(room.survie?.players[winner.id]?.survivedRounds || 0) > 1 ? 's' : ''} !`
              : `👑 ${winner.name} est le dernier survivant en difficulté ${survieDifficultyLabel(room.survieDifficulty)} !`}
          </div>
        )}
        {room.finish && !room.finish.completed && (
          <div className="bingo-stage-stop" role="status" style={{ marginBottom: 12 }}>
            Partie arrêtée à {room.finish.progress}{room.gameType === 'blind_survie' ? '' : `/${room.finish.total}`} {room.finish.unit === 'numbers' ? 'numéro(s)' : 'manche(s)'} : réponses et actions réussies comptent, mais cette partie ne compte pas dans les badges de parties, victoires et événements.
          </div>
        )}

        {progressionToast && (
          <div id="xpToast" className="progression-toast" role="status">
            <div className="xp-toast">
              ✨ +{progressionToast.earned} XP · ⭐ +{progressionToast.earnedStars} Étoiles
              {progressionToast.level > progressionToast.previousLevel &&
                ` · Niveau ${progressionToast.level} ${progressionToast.levelName} !`}
            </div>
            {progressionToast.rewards.map((reward) => (
              <div key={reward} className="xp-toast reward-toast">🎁 Récompense : {reward}</div>
            ))}
            {progressionToast.newBadges.map((id) => {
              const def = BADGE_BY_ID[id];
              return def ? (
                <div key={id} className="xp-toast badge-toast badge-unlock">
                  <BadgeMedallion def={def} unlocked size={54} />
                  <span><strong>Nouveau badge : {def.name}</strong><small>{def.desc}</small></span>
                </div>
              ) : null;
            })}
          </div>
        )}

        {globalComment && (
          <div className="final-comment">{globalComment}</div>
        )}

        {/* Podium */}
        <div className="podium">
          {order.map((rankIdx, col) => {
            const p = podium[rankIdx];
            if (!p) return <div key={col} className="pod-col" />;
            return (
              <div
                key={p.id}
                className="pod-col"
                style={{ animation: `pop 0.5s ease ${col * 0.15}s both` }}
              >
                <div className="pod-avatar flex items-center justify-center">
                  <AvatarDisplay player={p} size={50} />
                </div>
                <div className="pod-name">{p.name}</div>
                <PlayerTitle player={p} className="pod-title" />
                <div className="pod-pts">{room.scores?.[p.id] || 0}</div>
                <div
                  className={`pod-block pod-${rankIdx + 1}`}
                  style={{ height: `${heights[col]}px` }}
                >
                  {MEDALS[rankIdx] || ''}
                </div>
              </div>
            );
          })}
        </div>

        {/* Final list */}
        <div className="final-list">
          {sorted.map((p, i) => (
            <div
              key={p.id}
              className="final-row"
              style={{ animation: `slideUp 0.4s ease ${i * 0.08}s both` }}
            >
              <span className="fr-medal">{MEDALS[i] || `${i + 1}.`}</span>
              <span className="fr-avatar inline-flex items-center justify-center">
                <AvatarDisplay player={p} size={28} />
              </span>
              <div className="fr-info">
                <div className="fr-name">
                  {p.name} {p.guest && <span className="badge-guest">Invité</span>}
                </div>
                <PlayerTitle player={p} />
                <div className="fr-comment">
                  {playerComments[p.id] ? `💬 ${playerComments[p.id]}` : '💬 …'}
                </div>
                {isSurvie && room.survie?.players[p.id] && (
                  <div className="fr-comment">
                    {survieStatusLabel(room, p.id)} · {room.survie.players[p.id].survivedRounds} manche{room.survie.players[p.id].survivedRounds > 1 ? 's' : ''} survécue{room.survie.players[p.id].survivedRounds > 1 ? 's' : ''}
                    {room.survie.players[p.id].eliminatedRound !== undefined && (room.survie.winnerId !== p.id || isSurvieSolo(room))
                      ? ` · ${isSurvieSolo(room) ? 'première erreur' : 'éliminé'} manche ${room.survie.players[p.id].eliminatedRound! + 1}` : ''}
                  </div>
                )}
                {room.bingo && ((room.bingo.speedBonusTotals?.[p.id] || 0) > 0 || (room.bingo.firstBonusTotals?.[p.id] || 0) > 0) && (
                  <div className="fr-comment">
                    ⚡ Rapidité +{room.bingo.speedBonusTotals?.[p.id] || 0} pts
                    {(room.bingo.firstBonusTotals?.[p.id] || 0) > 0 ? ` · 🥇 Premier +${room.bingo.firstBonusTotals?.[p.id]} pts` : ''}
                  </div>
                )}
              </div>
              <span className="fr-pts">{room.scores?.[p.id] || 0} pts</span>
            </div>
          ))}
        </div>

        {isHost && (
          <button
            type="button"
            className="btn btn-primary max-w-[400px] w-full"
            onClick={onRestart}
          >
            <Icon3D name="random" size={24} /> Revanche !
          </button>
        )}

        <button
          type="button"
          className="btn btn-secondary max-w-[400px] w-full"
          onClick={onHome}
        >
          <Icon3D name="home" size={24} /> Accueil
        </button>
      </div>
    </div>
  );
};
