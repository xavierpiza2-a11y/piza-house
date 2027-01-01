import React from 'react';
import { BingoAnnouncement, Player } from '../types';
import { announcementLabel, latestAnnouncement } from '../lib/announcements';
import { AvatarDisplay } from './AvatarDisplay';

interface AnnouncementBannerProps {
  announcements: BingoAnnouncement[];
  players?: Record<string, Player>;
  gameType?: string;
  variant?: 'phone' | 'tv' | 'interlude';
}

// Annonces déjà gagnées uniquement (ligne/quine, double, carton
// plein) : une seule petite ligne, le nouvel événement remplace le
// précédent. Aucune rotation, aucun compteur : les cartons et
// grilles gardent toute la place (demande Xavier, 1er janvier 2027).
export const AnnouncementBanner: React.FC<AnnouncementBannerProps> = ({
  announcements,
  players,
  gameType,
  variant = 'phone',
}) => {
  const latest = latestAnnouncement(announcements);
  if (!latest) return null;
  const player = players?.[latest.playerId];
  const avatarSize = variant === 'tv' ? 26 : 20;

  return (
    <div
      className={`announcement-banner announcement-banner--${variant}`}
      role="status"
      aria-label={`${announcementLabel(gameType, latest.kind)} ${player?.name || ''}`}
    >
      <div className="announcement-banner-lines">
        <div key={`${latest.playerId}-${latest.kind}-${latest.ts}`} className={`announcement-banner-line is-${latest.kind}`}>
          <span className="announcement-banner-kind">{announcementLabel(gameType, latest.kind)}</span>
          {player && <AvatarDisplay player={player} size={avatarSize} />}
          <strong className="announcement-banner-name">{player?.name || ''}</strong>
          <span className="announcement-banner-points">
            +{latest.points} pts{latest.firstBonus ? ` · 🥇 +${latest.firstBonus}` : ''}
          </span>
        </div>
      </div>
    </div>
  );
};
