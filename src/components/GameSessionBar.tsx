import React from 'react';
import { RoomCodeBadge } from './RoomCodeBadge';

interface GameSessionBarProps {
  roomCode: string;
  isHost: boolean;
  canAct: boolean;
  leaveLabel?: string;
  onStopGame: () => Promise<void>;
  onLeaveGame: () => void;
}

// Barre de session réservée au-dessus de l'écran de jeu : le code de
// salle et l'action d'arrêt/sortie ont leur propre hauteur, ils ne
// recouvrent jamais réponses, grille, jokers ni contrôles du jeu.
export const GameSessionBar: React.FC<GameSessionBarProps> = ({
  roomCode,
  isHost,
  canAct,
  leaveLabel = 'Quitter la partie',
  onStopGame,
  onLeaveGame,
}) => (
  <div className="game-session-bar">
    <RoomCodeBadge roomCode={roomCode} />
    {canAct && (
      <button
        type="button"
        className={`game-session-action ${isHost ? 'is-host' : 'is-player'}`}
        onClick={isHost ? onStopGame : onLeaveGame}
      >
        {isHost ? '⏹ Arrêter la partie' : `🚪 ${leaveLabel}`}
      </button>
    )}
  </div>
);
