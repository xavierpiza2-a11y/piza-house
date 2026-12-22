import React, { useEffect, useMemo, useState } from 'react';
import { VICTORY_ICONS, victoryImage } from './Cosmetics';

interface VictoryEffectProps {
  /** Id de l'effet équipé par le vainqueur (victory_pizza/stars/neon/noel). */
  effectId?: string | null;
  winnerName?: string;
}

// Effet de victoire du vainqueur sur l'écran des scores finaux :
// pluie de mini pizzas 3D, pluie d'étoiles 3D, feu d'artifice néon 3D
// ou neige et cadeaux de Noël (image 3D alternée avec flocons/cadeaux).
// Repli emoji si l'image 3D ne charge pas.
// Overlay purement décoratif : pointer-events none, ne masque pas les
// scores, s'efface tout seul, et respecte prefers-reduced-motion.
export const VictoryEffect: React.FC<VictoryEffectProps> = ({ effectId, winnerName }) => {
  const [visible, setVisible] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [imageBroken, setImageBroken] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    if (!effectId) return;
    setVisible(true);
    setImageBroken(false);
    const t = setTimeout(() => setVisible(false), 6500);
    return () => clearTimeout(t);
  }, [effectId]);

  const pieces = useMemo(() => {
    if (!effectId) return [];
    const icon = VICTORY_ICONS[effectId] || '🎉';
    const count = effectId === 'victory_neon' ? 14 : effectId === 'victory_noel' || effectId === 'victory_valentin' || effectId === 'victory_halloween' || effectId === 'victory_ete' || effectId === 'victory_anniversaire' ? 32 : 26;
    return Array.from({ length: count }, (_, i) => ({
      id: i,
      icon:
        effectId === 'victory_neon'
          ? ['🎆', '✨', '💜', '💙'][i % 4]
          : effectId === 'victory_noel'
            ? ['❄️', '🎁', '🎄', '⭐'][i % 4]
            : effectId === 'victory_valentin'
              ? ['💘', '🌹', '💌', '✨'][i % 4]
              : effectId === 'victory_halloween'
                ? ['🎃', '🦇', '🍬', '👻'][i % 4]
                : effectId === 'victory_ete'
                  ? ['☀️', '🍦', '🌴', '🛟'][i % 4]
                  : effectId === 'victory_anniversaire'
                    ? ['🎉', '🎈', '🎂', '🎁'][i % 4]
            : icon,
      left: (i * 37 + 11) % 100,
      top: (i * 23 + 7) % 55,
      size: 18 + ((i * 13) % 22),
      duration: 2.6 + ((i * 7) % 20) / 10,
      delay: ((i * 11) % 18) / 10,
      drift: ((i * 17) % 60) - 30,
    }));
  }, [effectId]);

  if (!effectId || !visible) return null;

  const img = imageBroken ? null : victoryImage(effectId);

  if (reducedMotion) {
    return (
      <div className="victory-effect-static" role="status">
        {img ? (
          <img src={img} alt="" aria-hidden="true" draggable={false}
            className="victory-static-img" onError={() => setImageBroken(true)} />
        ) : (
          VICTORY_ICONS[effectId] || '🎉'
        )}
        {winnerName ? ` Victoire de ${winnerName} !` : ' Victoire !'}
      </div>
    );
  }

  const kind = effectId.replace(/^victory_/, '');
  return (
    <div className={`victory-effect victory-${kind}`} aria-hidden="true">
      {pieces.map((p) => (
        <span
          key={p.id}
          className="victory-piece"
          style={
            kind === 'neon'
              ? {
                  left: `${p.left}vw`,
                  top: `${p.top}vh`,
                  fontSize: `${p.size + 10}px`,
                  animationDuration: `${p.duration}s`,
                  animationDelay: `${p.delay}s`,
                }
              : {
                  left: `${p.left}vw`,
                  fontSize: `${p.size}px`,
                  animationDuration: `${p.duration}s`,
                  animationDelay: `${p.delay}s`,
                  ['--drift' as string]: `${p.drift}px`,
                }
          }
        >
          {img && !((kind === 'noel' || kind === 'valentin') && p.id % 2 === 1) ? (
            <img src={img} alt="" aria-hidden="true" draggable={false}
              className="victory-piece-img"
              style={{
                width: kind === 'neon' ? `${p.size + 44}px` : `${p.size + 14}px`,
                height: kind === 'neon' ? `${p.size + 44}px` : `${p.size + 14}px`,
              }}
              onError={() => setImageBroken(true)} />
          ) : (
            p.icon
          )}
        </span>
      ))}
    </div>
  );
};
