import React from 'react';
import { Room, isBingoType, isNumberGameType } from '../../types';
import { GAMES, MEDALS } from '../../lib/constants';
import { missingOneCards, playerBingoCards } from '../../lib/bingo';
import { AvatarDisplay } from '../AvatarDisplay';
import { PlayerTitle } from '../Cosmetics';

interface InterludeScreenProps {
  room: Room;
  isHost: boolean;
  onContinue: () => Promise<void>;
}

const ANNOUNCE: Record<string, string> = {
  quine: '🎱 QUINE !', double: '🎱🎱 DOUBLE LIGNE !', carton: '🏆 CARTON PLEIN !', challenge: '🎭 Défi flash !',
};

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
  const suspense = isBingo && room.bingo
    ? players
        .map((p) => ({ p, near: missingOneCards(playerBingoCards(room.bingo, p.id), room.bingo!.size, room.gameType) }))
        .filter((x) => x.near)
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
          <div className="bingo-announce interlude-announce">
            {announcements.map((a, i) => (
              <div key={i} className="announce-line">{ANNOUNCE[a.kind]}{' '}{room.players?.[a.playerId] && <AvatarDisplay player={room.players[a.playerId]} size={22} />}{' '}{room.players?.[a.playerId]?.name || ''} +{a.points} pts{a.firstBonus ? ` (dont +${a.firstBonus} premier 🥇)` : ''}</div>
            ))}
          </div>
        )}
        {suspense.length > 0 && (
          <div className="bingo-suspense interlude-announce">
            {suspense.map(({ p, near }) => (
              <div key={p.id} className="announce-line">🔥 Plus qu'une case {near === 'carton' ? 'pour le CARTON PLEIN' : 'pour une ligne'} : <AvatarDisplay player={p} size={22} /> {p.name} !</div>
            ))}
          </div>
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
