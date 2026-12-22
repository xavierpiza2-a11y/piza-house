import React from 'react';
import { BADGE_FAMILY_IMAGES, BADGE_IMAGES } from '../lib/assets3d';
import type { BadgeDefinition } from '../lib/progression';

export const BadgeMedallion: React.FC<{
  def: BadgeDefinition; unlocked: boolean; size?: number;
}> = ({ def, unlocked, size = 72 }) => (
  <span
    className={`badge-medallion tier-${def.tier}${unlocked ? ' is-unlocked' : ' is-locked'}`}
    style={{ width: size, height: size }}
    aria-label={`${def.name}${unlocked ? ' débloqué' : ' verrouillé'}`}
  >
    <img src={BADGE_IMAGES[def.id] || BADGE_FAMILY_IMAGES[def.family]} alt="" aria-hidden="true" draggable={false} />
    {!unlocked && <span className="badge-lock" aria-hidden="true">🔒</span>}
  </span>
);
