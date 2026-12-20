import React from 'react';
import { DESIGN_AVATARS } from '../lib/constants';
import { equippedId, frameClass, frameImage } from './Cosmetics';

interface AvatarDisplayProps {
  player?: {
    avatar?: string;
    /** Couleur de halo de base (profil) : anneau visible sans cadre. */
    color?: string;
    guest?: boolean;
    // Cosmétiques équipés (joueur de salle : cosmetics,
    // profil de compte : equippedCosmetics)
    cosmetics?: any;
    equippedCosmetics?: any;
  } | string | null;
  size?: number;
  className?: string;
  /** Cadre forcé (aperçu boutique) ; sinon cadre équipé du joueur/profil. */
  frame?: string | null;
  /** Halo forcé (aperçu édition profil) ; sinon couleur du joueur/profil. */
  color?: string | null;
  cosmetics?: any;
}

export const AvatarDisplay: React.FC<AvatarDisplayProps> = ({
  player,
  size = 28,
  className = '',
  frame,
  color,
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

  // Règle halo/cadre : le cadre cosmétique équipé est prioritaire et
  // remplace l'anneau de base (pas de double anneau). Sans cadre, la
  // couleur de halo du profil entoure l'avatar partout. Les invités
  // neutres n'ont pas de halo coloré.
  const rawHalo =
    color !== undefined
      ? color
      : player && typeof player === 'object' && !player.guest
        ? player.color
        : null;
  const haloColor =
    !frameId && typeof rawHalo === 'string' && /^#[0-9a-fA-F]{6}$/.test(rawHalo)
      ? rawHalo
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
              className={`rounded-full object-cover shadow-sm ${frameId || haloColor ? '' : className}`}
            />
          );
        }
        return (
          <span
            className={`inline-flex items-center justify-center ${frameId || haloColor ? '' : className}`}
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
            className={`rounded-full object-cover shadow-sm ${frameId || haloColor ? '' : className}`}
          />
        );
      }
      return (
        <span
          className={`inline-flex items-center justify-center ${frameId || haloColor ? '' : className}`}
          dangerouslySetInnerHTML={{ __html: d.svg(s) }}
        />
      );
    }

    if (av) {
      return <span style={{ fontSize: Math.round(s * 0.55) }}>{av}</span>;
    }

    return <span style={{ fontSize: Math.round(s * 0.55) }}>👤</span>;
  };

  if (!frameId) {
    if (!haloColor) return <>{inner()}</>;
    return (
      <span
        className={`avatar-halo ${className}`}
        style={
          {
            width: `${s}px`,
            height: `${s}px`,
            '--avatar-halo': haloColor,
            '--avatar-halo-width': `${Math.max(2, Math.min(4, Math.round(s * 0.07)))}px`,
          } as React.CSSProperties
        }
        aria-hidden="true"
      >
        {inner()}
      </span>
    );
  }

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
