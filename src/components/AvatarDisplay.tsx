import React from 'react';
import { DESIGN_AVATARS } from '../lib/constants';
import { equippedId, frameClass, frameImage } from './Cosmetics';

interface AvatarDisplayProps {
  player?: {
    avatar?: string;
    photoURL?: string;
    customPhoto?: string;
    // Cosmétiques équipés (joueur de salle : cosmetics,
    // profil de compte : equippedCosmetics)
    cosmetics?: any;
    equippedCosmetics?: any;
  } | string | null;
  size?: number;
  className?: string;
  /** Cadre forcé (aperçu boutique) ; sinon cadre équipé du joueur/profil. */
  frame?: string | null;
  cosmetics?: any;
}

export const AvatarDisplay: React.FC<AvatarDisplayProps> = ({
  player,
  size = 28,
  className = '',
  frame,
  cosmetics,
}) => {
  const s = size;
  const frameId =
    frame !== undefined
      ? frame
      : cosmetics !== undefined
        ? equippedId(cosmetics, 'frame')
        : player && typeof player === 'object'
          ? equippedId(player, 'frame')
          : null;

  const inner = (): React.ReactNode => {
    if (!player) {
      return <span style={{ fontSize: Math.round(s * 0.55) }}>👤</span>;
    }

    if (typeof player === 'string') {
      const d = DESIGN_AVATARS[player];
      if (d) {
        if (d.image) {
          return (
            <img
              src={d.image}
              alt={d.name}
              style={{ width: `${s}px`, height: `${s}px` }}
              className={`rounded-full object-cover shadow-sm ${frameId ? '' : className}`}
            />
          );
        }
        return (
          <span
            className={`inline-flex items-center justify-center ${frameId ? '' : className}`}
            dangerouslySetInnerHTML={{ __html: d.svg(s) }}
          />
        );
      }
      return <span style={{ fontSize: Math.round(s * 0.55) }}>{player}</span>;
    }

    const av = player.avatar;
    if (av && DESIGN_AVATARS[av]) {
      const d = DESIGN_AVATARS[av];
      if (d.image) {
        return (
          <img
            src={d.image}
            alt={d.name}
            style={{ width: `${s}px`, height: `${s}px` }}
            className={`rounded-full object-cover shadow-sm ${frameId ? '' : className}`}
          />
        );
      }
      return (
        <span
          className={`inline-flex items-center justify-center ${frameId ? '' : className}`}
          dangerouslySetInnerHTML={{ __html: d.svg(s) }}
        />
      );
    }

    const photo = player.customPhoto || player.photoURL;
    if (photo) {
      return (
        <img
          src={photo}
          alt=""
          style={{ width: `${s}px`, height: `${s}px` }}
          className={`rounded-full object-cover shadow-sm ${frameId ? '' : className}`}
          onError={(e) => {
            (e.target as HTMLElement).style.display = 'none';
          }}
        />
      );
    }

    if (av) {
      return <span style={{ fontSize: Math.round(s * 0.55) }}>{av}</span>;
    }

    return <span style={{ fontSize: Math.round(s * 0.55) }}>👤</span>;
  };

  if (!frameId) return <>{inner()}</>;

  // Cadre 3D équipé : le wrapper garde exactement la taille demandée,
  // l'avatar est légèrement réduit au centre et l'anneau 3D transparent
  // se pose par-dessus, sans décaler la mise en page. Repli : ancien
  // anneau CSS si l'image est absente ou ne charge pas.
  const img = frameImage(frameId);
  return (
    <span
      className={`${frameClass(frameId)} ${img ? 'has-frame-img' : ''} ${className}`}
      style={{ width: `${s}px`, height: `${s}px` }}
      aria-hidden="true"
    >
      <span className="avatar-frame-inner">{inner()}</span>
      {img && (
        <img
          src={img}
          alt=""
          draggable={false}
          className="avatar-frame-img"
          onError={(e) => {
            (e.target as HTMLElement).style.display = 'none';
          }}
        />
      )}
    </span>
  );
};
