import React, { useState } from 'react';
import { ICON_IMAGES, IconName } from '../lib/assets3d';

const FALLBACK: Record<IconName, string> = {
  home: '🏠', leaderboard: '🏆', friends: '👥', shop: '🛍️', profile: '👤',
  settings: '⚙️', share: '📤', voiceOn: '🔊', voiceOff: '🔇', pause: '⏸️',
  play: '▶️', draw: '🎱', end: '🏁', back: '←', create: '➕', join: '🚀',
  star: '⭐', trophy: '🏆', badge: '🎖️', random: '🎲',
};

export const Icon3D: React.FC<{
  name: IconName;
  size?: number;
  className?: string;
  label?: string;
}> = ({ name, size = 24, className = '', label }) => {
  const [failed, setFailed] = useState(false);
  if (failed || !ICON_IMAGES[name]) {
    return <span className={`icon3d-fallback ${className}`} style={{ fontSize: size }} aria-hidden="true">{FALLBACK[name]}</span>;
  }
  return (
    <img
      className={`icon3d ${className}`}
      src={ICON_IMAGES[name]}
      alt={label || ''}
      aria-hidden={label ? undefined : true}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => setFailed(true)}
    />
  );
};
