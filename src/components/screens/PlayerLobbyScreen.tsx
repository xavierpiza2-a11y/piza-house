import React from 'react';
import { Player, Room, isNumberGameType } from '../../types';
import { AvatarDisplay } from '../AvatarDisplay';
import { GameRulesSheet } from '../GameRules';
import { PlayerTitle } from '../Cosmetics';
import { lotoCardsPerPlayer, originalDrawIntervalSec } from '../../lib/bingo';
import { echelleThemePackLabel } from '../../lib/echelle';
import { survieDifficultyLabel } from '../../lib/survie';

interface PlayerLobbyScreenProps {
  room: Room;
  player: Player;
}

// Salon joueur : identité, joueurs, état des jokers (réglage de l'hôte)
// et bouton Règles visible au premier écran. Les pastilles jokers ne
// s'affichent que pendant la partie.
export const PlayerLobbyScreen: React.FC<PlayerLobbyScreenProps> = ({ room, player }) => {
  const jokersEnabled = (room as any).jokersEnabled !== false;
  const me = room.players?.[player.id] || player;
  const players = Object.values(room.players || {});

  return (
    <div className="game-screen active player-lobby">
      <div className="g-stage bingo-stage player-lobby-stage">
        <div className="text-center w-full max-w-[380px] player-lobby-content">
          <div className="flex justify-center player-lobby-avatar">
            <AvatarDisplay player={me} size={56} />
          </div>
          <h2 className="text-2xl font-black mb-1 text-white">{player.name}</h2>
          <div className="mb-1"><PlayerTitle player={me} /></div>
          <p className="text-white/70 text-sm font-bold player-lobby-title">{room.title}</p>

          <div className="card dark text-left player-players-card">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-white/70 player-players-title">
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

          <div className="waiting-dots player-waiting-dots">
            <div className="waiting-dot" />
            <div className="waiting-dot" />
            <div className="waiting-dot" />
          </div>
          <p className="text-white/70 text-xs font-bold">L'hôte prépare la soirée… 🎲</p>
          {isNumberGameType(room.gameType) && (
            <div className="jokers-state on" role="status">
              ⏱️ Vitesse des numéros : {originalDrawIntervalSec(room)} s
            </div>
          )}
          {room.gameType === 'loto_traditionnel' && (
            <div className="jokers-state on" role="status">
              🎱 {lotoCardsPerPlayer(room)} carton{lotoCardsPerPlayer(room) > 1 ? 's' : ''} par joueur
            </div>
          )}
          {room.gameType==='echelle_piza' && <div className="jokers-state on" role="status">🪜 {players.length} manche{players.length>1?'s':''} · {players.length} joueur{players.length>1?'s':''} · chacun capitaine exactement une fois · 🎨 {echelleThemePackLabel(room.echelleThemePack)}</div>}
          {room.gameType === 'blind_survie' && (
            <div className="jokers-state on" role="status">
              ❤️ {room.categoryName ? `${room.categoryName} · ` : ''}Difficulté {survieDifficultyLabel(room.survieDifficulty)}
              {room.survieDifficulty === 'legende' ? ' · 1 erreur = éliminé' : room.survieDifficulty === 'habitue' ? ' · 3 vies' : ' · survie par points'}
            </div>
          )}
          <div className={`jokers-state ${jokersEnabled ? 'on' : 'off'}`} role="status">
            {room.gameType === 'blind_survie' && room.survieDifficulty === 'legende'
              ? '🚫 Aucun joker en Légende'
              : jokersEnabled ? '🃏 Jokers autorisés (jusqu’à 3 par joueur connecté, types différents)' : '🚫 Jokers désactivés pour cette partie'}
          </div>

          <div className="lobby-tools player-lobby-tools">
            <GameRulesSheet gameType={room.gameType} className="w-full" />
          </div>
        </div>
      </div>
    </div>
  );
};
