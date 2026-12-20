import React, { useState } from 'react';
import { InviteQr } from './InviteQr';

// Code de la salle toujours retrouvable pendant la partie, sans surcharger
// l'écran : une petite pastille discrète, un tap ouvre QR + copie/partage.
// Utile quand un joueur se déconnecte : l'hôte (ou un autre joueur) peut
// lui redonner le code à tout moment, pas seulement dans le salon.
export const RoomCodeBadge: React.FC<{ roomCode: string }> = ({ roomCode }) => {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className="room-code-badge"
        onClick={() => setOpen(true)}
        aria-label={`Code de la salle ${roomCode}, toucher pour inviter ou partager`}
      >
        🔑 {roomCode}
      </button>
      {open && (
        <div className="room-code-overlay" role="dialog" aria-modal="true" aria-label="Inviter dans la salle">
          <div className="room-code-sheet">
            <div className="room-code-sheet-title">
              Salle <span>{roomCode}</span>
            </div>
            <p className="room-code-sheet-help">
              Un joueur déconnecté peut revenir en scannant ce QR code depuis l’application, ou avec le lien d’invitation.
            </p>
            <InviteQr roomCode={roomCode} />
            <a
              className="tv-open-btn"
              href={`${window.location.pathname}?tv=1`}
              target="_blank"
              rel="noreferrer"
            >
              <span className="tv-open-btn-title">📺 Mettre l'écran TV</span>
              <span className="tv-open-btn-sub">Une seule fois : il suivra automatiquement toutes tes parties</span>
            </a>
            <button type="button" className="btn btn-secondary w-full" onClick={() => setOpen(false)}>
              Fermer
            </button>
          </div>
        </div>
      )}
    </>
  );
};
