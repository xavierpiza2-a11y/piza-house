import React, { useEffect, useMemo, useState } from 'react';
import { BingoAnnouncement, Player } from '../types';
import { announcementLabel, announcementWindow } from '../lib/announcements';
import { AvatarDisplay } from './AvatarDisplay';

interface AnnouncementBannerProps {
  announcements: BingoAnnouncement[];
  players?: Record<string, Player>;
  gameType?: string;
  variant?: 'phone' | 'tv' | 'interlude';
}

// Annonces déjà gagnées uniquement (ligne/quine, double,
// carton plein) : deux lignes maximum à hauteur fixe, priorité au
// carton plein, rotation et compteur +N. Une manche où beaucoup de
// joueurs marquent ne pousse donc jamais la grille hors de l'écran.
export const AnnouncementBanner: React.FC<AnnouncementBannerProps> = ({
  announcements,
  players,
  gameType,
  variant = 'phone',
}) => {
  const [offset, setOffset] = useState(0);
  const signature = useMemo(
    () => announcements.map((a) => `${a.playerId}:${a.kind}:${a.ts}`).join('|'),
    [announcements],
  );

  useEffect(() => {
    setOffset(0);
  }, [signature]);

  useEffect(() => {
    if (announcements.length <= 2) return;
    const timer = setInterval(() => {
      setOffset((current) => announcementWindow(announcements, current).nextOffset);
    }, 3200);
    return () => clearInterval(timer);
  }, [announcements, signature]);

  if (!announcements.length) return null;
  const { visible, hidden } = announcementWindow(announcements, offset);
  const avatarSize = variant === 'tv' ? 34 : 22;

  return (
    <div
      className={`announcement-banner announcement-banner--${variant}`}
      role="status"
      aria-label={`${announcements.length} annonce${announcements.length > 1 ? 's' : ''} de bingo`}
    >
      <div className="announcement-banner-lines">
        {visible.map((a) => {
          const player = players?.[a.playerId];
          return (
            <div key={`${a.playerId}-${a.kind}-${a.ts}`} className={`announcement-banner-line is-${a.kind}`}>
              <span className="announcement-banner-kind">{announcementLabel(gameType, a.kind)}</span>
              {player && <AvatarDisplay player={player} size={avatarSize} />}
              <strong className="announcement-banner-name">{player?.name || ''}</strong>
              <span className="announcement-banner-points">
                +{a.points} pts{a.firstBonus ? ` · 🥇 +${a.firstBonus}` : ''}
              </span>
            </div>
          );
        })}
      </div>
      {hidden > 0 && (
        <span className="announcement-banner-more" aria-label={`et ${hidden} autre${hidden > 1 ? 's' : ''} annonce${hidden > 1 ? 's' : ''}`}>
          +{hidden}
        </span>
      )}
    </div>
  );
};
