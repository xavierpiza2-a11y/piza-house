import React, { useState } from 'react';
import { gameRulesFor } from '../lib/gameRules';

// Règles du jeu affichées dans le salon d'attente, le temps que les
// joueurs se connectent. Repliable pour ne jamais masquer le code de la
// salle, la liste des joueurs ni le bouton démarrer.
export const GameRules: React.FC<{ gameType?: string; large?: boolean }> = ({ gameType, large }) => {
  const rules = gameRulesFor(gameType);
  const [open, setOpen] = useState(true);
  if (!rules) return null;

  if (large) {
    return (
      <div
        className="game-rules large"
        style={{ maxWidth: 1100, margin: '28px auto 0', fontSize: 'clamp(18px,2.6vw,32px)' }}
      >
        <div className="game-rules-title">{rules.title}</div>
        <ul>
          {rules.lines.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className="game-rules card dark">
      <button
        type="button"
        className="game-rules-toggle"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span>{rules.title}</span>
        <span aria-hidden="true">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <ul>
          {rules.lines.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      )}
    </div>
  );
};
