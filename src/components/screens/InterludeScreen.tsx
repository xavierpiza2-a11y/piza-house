import React from 'react';
import { Player, Room, isBingoType, isNumberGameType } from '../../types';
import { GAMES, MEDALS } from '../../lib/constants';
import { AvatarDisplay } from '../AvatarDisplay';
import { PlayerTitle } from '../Cosmetics';
import { AnnouncementBanner } from '../AnnouncementBanner';

interface InterludeScreenProps {
  room: Room;
  isHost: boolean;
  onContinue: () => Promise<void>;
}

// Écran interlude : commentaire de Xav entre les manches (Blind Test et
// bingos), scores, annonces de la manche terminée. Aucun indice sur la
// manche suivante.
export const InterludeScreen: React.FC<InterludeScreenProps> = ({ room, isHost, onContinue }) => {
  const players = Object.values(room.players || {});
  const sorted = [...players].sort((a, b) => (room.scores?.[b.id] || 0) - (room.scores?.[a.id] || 0));
  const g = GAMES[room.gameType] || GAMES.blindtest;
  const roundIdx = room.interludeRound !== undefined ? room.interludeRound : room.currentQ;
  const isBingo = isBingoType(room.gameType);
  const announcements = isBingo
    ? (room.bingo?.announcements || []).filter((a) => a.round === roundIdx)
    : [];

  const emoji = room.interludeComment?.emoji || '🎯';
  const comment = room.interludeComment?.comment || 'Xav prépare son commentaire… 🎤';

  return (
    <div className="game-screen active">
      <div className="interlude">
        <div className="interlude-game">
          {g.emoji} {g.name} · {isNumberGameType(room.gameType) ? `tirage ${roundIdx + 1}` : `manche ${roundIdx + 1}`}
        </div>
        {room.pausedAt && (
          <div className="final-comment" role="status">
            ⏸️ Pause — l'hôte s'est déconnecté, la partie reprendra à son retour
          </div>
        )}
        <div className="interlude-emoji">{emoji}</div>
        <div className="interlude-comment">{comment}</div>

        {announcements.length > 0 && (
          <AnnouncementBanner announcements={announcements} players={room.players} gameType={room.gameType} variant="interlude" />
        )}

        <div className="mini-scores">
          {sorted.map((p, i) => (
            <div key={p.id} className="mini-row">
              <span className="mini-pos">{MEDALS[i] || `${i + 1}.`}</span>
              <span className="inline-flex items-center justify-center w-6 h-6">
                <AvatarDisplay player={p} size={24} />
              </span>
              <span className="mini-nm">
                <span className="p-name-main">{p.name}</span>
                <PlayerTitle player={p} />
              </span>
              <span className="mini-pts">{room.scores?.[p.id] || 0} pts</span>
            </div>
          ))}
        </div>

        {isHost ? (
          <button
            type="button"
            className="btn btn-primary max-w-[360px] w-full"
            onClick={onContinue}
          >
            ➡️ Manche suivante
          </button>
        ) : (
          <p className="wait-lbl">⏳ En attente de l'hôte…</p>
        )}
      </div>
    </div>
  );
};
