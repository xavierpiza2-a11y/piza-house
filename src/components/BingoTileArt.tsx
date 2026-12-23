import React, { useId } from 'react';
import { BingoGameType } from '../types';

/**
 * Visuels des tuiles bingo, en SVG intégré (aucun poids d'image ajouté).
 * Palette et esprit repris des tuiles 3D existantes de l'app :
 * fond bleu nuit / indigo, néons cyan-violet-rose, doré, étoiles et confettis.
 * L'Original ne montre que des numéros (aucune note de musique).
 */

const NEON = ['#06b6d4', '#ec4899', '#8b5cf6', '#ffd700', '#10b981'];

function Sparkles({ points }: { points: [number, number, number, string][] }) {
  return (
    <g aria-hidden="true">
      {points.map(([x, y, s, c], i) => (
        <path
          key={i}
          d={`M ${x} ${y - s} L ${x + s * 0.28} ${y - s * 0.28} L ${x + s} ${y} L ${x + s * 0.28} ${y + s * 0.28} L ${x} ${y + s} L ${x - s * 0.28} ${y + s * 0.28} L ${x - s} ${y} L ${x - s * 0.28} ${y - s * 0.28} Z`}
          fill={c}
          opacity="0.95"
        />
      ))}
    </g>
  );
}

function Ball({
  cx, cy, r, fill, label, labelSize = 30, labelFill = '#1a1a2e',
}: {
  cx: number; cy: number; r: number; fill: string; label: string; labelSize?: number; labelFill?: string;
}) {
  return (
    <g aria-hidden="true">
      <circle cx={cx} cy={cy} r={r} fill={fill} stroke="rgba(255,255,255,.9)" strokeWidth="4" />
      <ellipse cx={cx - r * 0.34} cy={cy - r * 0.42} rx={r * 0.34} ry={r * 0.2} fill="rgba(255,255,255,.85)" transform={`rotate(-24 ${cx - r * 0.34} ${cy - r * 0.42})`} />
      <circle cx={cx} cy={cy} r={r * 0.58} fill="rgba(255,255,255,.92)" />
      <text
        x={cx}
        y={cy + labelSize * 0.36}
        textAnchor="middle"
        fontSize={labelSize}
        fontWeight="900"
        fill={labelFill}
        style={{ fontFamily: "'Nunito', sans-serif" }}
      >
        {label}
      </text>
    </g>
  );
}

function GridCard({
  x, y, size, n, rotate, stamped, glyphs,
}: {
  x: number; y: number; size: number; n: number; rotate: number;
  stamped: Record<number, string>; glyphs?: Record<number, string>;
}) {
  const cell = size / n;
  const cells = [];
  for (let i = 0; i < n * n; i++) {
    const cx = x + (i % n) * cell;
    const cy = y + Math.floor(i / n) * cell;
    const fill = stamped[i];
    cells.push(
      <g key={i}>
        <rect
          x={cx + 3}
          y={cy + 3}
          width={cell - 6}
          height={cell - 6}
          rx={cell * 0.22}
          fill={fill || 'rgba(255,255,255,.14)'}
          stroke={fill ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.35)'}
          strokeWidth="2"
        />
        {glyphs?.[i] && (
          <text
            x={cx + cell / 2}
            y={cy + cell / 2 + cell * 0.2}
            textAnchor="middle"
            fontSize={cell * 0.52}
            fontWeight="900"
            fill={fill ? '#1a1a2e' : 'rgba(255,255,255,.85)'}
            style={{ fontFamily: "'Nunito', sans-serif" }}
          >
            {glyphs[i]}
          </text>
        )}
      </g>
    );
  }
  return (
    <g transform={`rotate(${rotate} ${x + size / 2} ${y + size / 2})`} aria-hidden="true">
      <rect x={x - 12} y={y - 12} width={size + 24} height={size + 24} rx="30"
        fill="rgba(16,18,36,.82)" stroke="rgba(255,255,255,.4)" strokeWidth="3" />
      {cells}
    </g>
  );
}

export const BingoTileArt: React.FC<{ mode: BingoGameType }> = ({ mode }) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const bgId = `bingoBg${uid}`;
  const glowId = `bingoGlow${uid}`;
  const wide = mode === 'bingo_original';
  const W = wide ? 820 : 400;
  const H = 400;

  return (
    <svg
      className="bingo-tile-art"
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMid slice"
      role="img"
      aria-label={
        mode === 'bingo_classique' ? 'Grille de bingo musical 4 par 4 et boules'
          : mode === 'bingo_express' ? 'Grille de bingo musical 3 par 3 et éclair'
            : mode === 'bingo_defi' ? 'Grille de bingo musical défi avec catégories'
              : mode === 'loto_traditionnel' ? 'Boulier et carton de loto du village' : 'Boules de bingo numérotées B I N G O'
      }
    >
      <defs>
        <radialGradient id={bgId} cx="50%" cy="34%" r="85%">
          <stop offset="0%" stopColor="#3b2d7a" />
          <stop offset="45%" stopColor="#1d1b4b" />
          <stop offset="100%" stopColor="#0b0c16" />
        </radialGradient>
        <radialGradient id={glowId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.5" />
          <stop offset="60%" stopColor="#8b5cf6" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width={W} height={H} fill={`url(#${bgId})`} />
      <ellipse cx={W / 2} cy={H * 0.52} rx={W * 0.46} ry={H * 0.46} fill={`url(#${glowId})`} />

      {/* Projecteurs façon tuile Blind Test */}
      <g opacity="0.5" aria-hidden="true">
        <polygon points={`30,0 74,0 ${W * 0.42},${H * 0.72} ${W * 0.2},${H * 0.72}`} fill="#ec4899" opacity="0.35" />
        <polygon points={`${W - 74},0 ${W - 30},0 ${W * 0.8},${H * 0.72} ${W * 0.58},${H * 0.72}`} fill="#06b6d4" opacity="0.35" />
        <circle cx="52" cy="14" r="11" fill="#f9a8d4" />
        <circle cx={W - 52} cy="14" r="11" fill="#67e8f9" />
      </g>

      <Sparkles
        points={wide
          ? [[70, 70, 15, '#ffd700'], [W - 70, 66, 13, '#67e8f9'], [W / 2, 44, 11, '#f9a8d4'], [120, 330, 11, '#f9a8d4'], [W - 120, 336, 12, '#ffd700']]
          : [[46, 66, 14, '#ffd700'], [356, 58, 12, '#67e8f9'], [330, 330, 12, '#f9a8d4'], [58, 338, 10, '#67e8f9'], [200, 38, 10, '#f9a8d4']]}
      />

      {mode === 'bingo_classique' && (
        <>
          <GridCard x={78} y={76} size={212} n={4} rotate={-4}
            stamped={{ 0: '#ffd700', 5: '#06b6d4', 10: '#ec4899', 15: '#8b5cf6', 6: '#10b981' }}
            glyphs={{ 0: '♪', 5: '♫', 10: '♪', 15: '★', 6: '♬' }} />
          <text x="52" y="150" fontSize="44" fontWeight="900" fill="#67e8f9" aria-hidden="true">♪</text>
          <text x="322" y="128" fontSize="40" fontWeight="900" fill="#f9a8d4" aria-hidden="true">♫</text>
          <Ball cx={306} cy={292} r={58} fill="#f5c518" label="♪" labelSize={42} />
          <Ball cx={216} cy={330} r={40} fill="#ec4899" label="♫" labelSize={30} />
          <Ball cx={96} cy={322} r={34} fill="#06b6d4" label="★" labelSize={26} />
        </>
      )}

      {mode === 'bingo_express' && (
        <>
          <g stroke="#67e8f9" strokeWidth="7" strokeLinecap="round" opacity="0.75" aria-hidden="true">
            <line x1="18" y1="140" x2="86" y2="140" />
            <line x1="8" y1="190" x2="76" y2="190" />
            <line x1="24" y1="240" x2="84" y2="240" />
          </g>
          <GridCard x={104} y={84} size={204} n={3} rotate={3}
            stamped={{ 0: '#06b6d4', 4: '#ffd700', 8: '#ec4899' }}
            glyphs={{ 0: '♪', 4: '⚡', 8: '♫' }} />
          <path d="M 330 62 L 282 168 L 318 168 L 272 282 L 368 142 L 328 142 L 372 62 Z"
            fill="#ffd700" stroke="#fff7cc" strokeWidth="4" strokeLinejoin="round" aria-hidden="true" />
          <Ball cx={104} cy={324} r={42} fill="#8b5cf6" label="♪" labelSize={32} />
          <Ball cx={196} cy={338} r={34} fill="#ec4899" label="♬" labelSize={26} />
          <text x="332" y="352" fontSize="38" fontWeight="900" fill="#67e8f9" aria-hidden="true">♪</text>
        </>
      )}

      {mode === 'bingo_defi' && (
        <>
          <GridCard x={78} y={76} size={212} n={4} rotate={4}
            stamped={{ 1: '#8b5cf6', 6: '#ec4899', 9: '#ffd700', 14: '#06b6d4' }}
            glyphs={{ 0: '★', 1: '♪', 2: '?', 3: '♥', 5: '♫', 6: '🎭', 7: '8', 9: '⚡', 10: 'A', 11: '♬', 13: 'Z', 14: '★', 15: '?' }} />
          <Ball cx={308} cy={286} r={56} fill="#8b5cf6" label="?" labelSize={44} />
          <Ball cx={212} cy={332} r={40} fill="#ffd700" label="★" labelSize={30} />
          <Ball cx={94} cy={320} r={34} fill="#ec4899" label="♪" labelSize={26} />
          <text x="44" y="132" fontSize="40" fontWeight="900" fill="#f9a8d4" aria-hidden="true">★</text>
          <text x="326" y="120" fontSize="38" fontWeight="900" fill="#67e8f9" aria-hidden="true">♪</text>
        </>
      )}

      {mode === 'loto_traditionnel' && (
        <>
          <Ball cx={110} cy={150} r={56} fill="#ec4899" label="90" labelSize={36} />
          <Ball cx={250} cy={110} r={44} fill="#f5c518" label="7" labelSize={34} />
          <Ball cx={300} cy={250} r={52} fill="#06b6d4" label="42" labelSize={34} />
          <g aria-hidden="true">
            {Array.from({ length: 27 }, (_, i) => {
              const col = i % 9;
              const row = Math.floor(i / 9);
              const filled = (i + row) % 2 === 0;
              return (
                <rect key={i} x={52 + col * 34} y={292 + row * 30} width="29" height="25" rx="6"
                  fill={filled ? 'rgba(255,251,235,.92)' : 'rgba(255,255,255,.14)'}
                  stroke="rgba(255,215,0,.55)" strokeWidth="1.5" />
              );
            })}
          </g>
        </>
      )}

      {mode === 'bingo_original' && (
        <>
          {/* Numéros uniquement : lettres B-I-N-G-O et boules numérotées */}
          <g textAnchor="middle" fontWeight="900" style={{ fontFamily: "'Nunito', sans-serif" }} aria-hidden="true">
            {['B', 'I', 'N', 'G', 'O'].map((letter, i) => (
              <text key={letter} x={150 + i * 130} y="86" fontSize="54" fill={NEON[i]}
                style={{ filter: 'drop-shadow(0 3px 8px rgba(0,0,0,.6))' }}>
                {letter}
              </text>
            ))}
          </g>
          <Ball cx={150} cy={196} r={58} fill="#06b6d4" label="7" labelSize={40} />
          <Ball cx={280} cy={196} r={58} fill="#ec4899" label="23" labelSize={38} />
          <Ball cx={410} cy={196} r={58} fill="#8b5cf6" label="42" labelSize={38} />
          <Ball cx={540} cy={196} r={58} fill="#f5c518" label="58" labelSize={38} />
          <Ball cx={670} cy={196} r={58} fill="#10b981" label="71" labelSize={38} />
          <g aria-hidden="true">
            {Array.from({ length: 25 }, (_, i) => {
              const col = i % 5;
              const row = Math.floor(i / 5);
              const stampedCell = i === 0 || i === 6 || i === 12 || i === 18 || i === 24;
              return (
                <rect key={i} x={316 + col * 40} y={288 + row * 19} width="34" height="15" rx="5"
                  fill={stampedCell ? '#ffd700' : 'rgba(255,255,255,.16)'}
                  stroke="rgba(255,255,255,.35)" strokeWidth="1.5" />
              );
            })}
          </g>
        </>
      )}
    </svg>
  );
};
