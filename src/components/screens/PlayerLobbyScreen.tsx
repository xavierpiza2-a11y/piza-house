import React from 'react';
import { Player, Room, UserProfile } from '../../types';
import { AvatarDisplay } from '../AvatarDisplay';
import { GameRules } from '../GameRules';
import { PlayerTitle } from '../Cosmetics';
import { JokerBar, useMyJoker } from '../JokerBar';
import { originalDrawIntervalSec } from '../../lib/bingo';

interface PlayerLobbyScreenProps {
  room: Room;
  player: Player;
  roomCode?: string;
  profile?: UserProfile | null;
  onJokersChange?: (jokers: any) => void;
}

export const PlayerLobbyScreen: React.FC<PlayerLobbyScreenProps> = ({ room, player, roomCode = '', profile = null, onJokersChange }) => {
  const jokersEnabled = (room as any).jokersEnabled !== false;
  const me = room.players?.[player.id] || player;
  const joker = useMyJoker({ room, roomCode, player, profile, onJokersChange });
  const players = Object.values(room.players || {});

  return (
    <div className="game-screen active">
      <div className="g-stage bingo-stage">
        <div className="text-center w-full max-w-[380px]">
          <div className="text-6xl mb-3 flex justify-center">
            <AvatarDisplay player={me} size={64} />
          </div>
          <h2 className="text-2xl font-black mb-1.5 text-white">{player.name}</h2>
          <div className="mb-2"><PlayerTitle player={me} /></div>
          <p className="text-white/70 text-sm font-bold mb-5">{room.title}</p>

          <div className="card dark text-left">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-white/70 mb-3">
              👥 {players.length} joueur{players.length > 1 ? 's' : ''} connecté{players.length > 1 ? 's' : ''}
            </div>
            <div className="chips">
              {players.map((p) => (
                <div key={p.id} className="chip">
                  <span className="inline-flex items-center justify-center w-5 h-5">
                    <AvatarDisplay player={p} size={20} />
                  </span>
                  <span className="chip-name">
                    <span>{p.name}</span>
                    <PlayerTitle player={p} />
                  </span>
                  {p.lvl && <span>{p.lvl}</span>}
                  {p.guest && <span className="badge-guest">Invité</span>}
                </div>
              ))}
            </div>
          </div>

          <div className="waiting-dots">
            <div className="waiting-dot" />
            <div className="waiting-dot" />
            <div className="waiting-dot" />
          </div>
          <p className="text-white/70 text-xs font-bold">L'hôte prépare la soirée… 🎲</p>
          {room.gameType === 'bingo_original' && (
            <div className="jokers-state on" role="status">
              ⏱️ Vitesse des numéros : {originalDrawIntervalSec(room)} s
            </div>
          )}
          <div className={`jokers-state ${jokersEnabled ? 'on' : 'off'}`} role="status">
            {jokersEnabled ? '🃏 Jokers autorisés (jusqu’à 3 par joueur connecté, types différents)' : '🚫 Jokers désactivés pour cette partie'}
          </div>
          <JokerBar joker={joker} />

          <div className="text-left mt-4">
            <GameRules gameType={room.gameType} />
          </div>
        </div>
      </div>
    </div>
  );
};
