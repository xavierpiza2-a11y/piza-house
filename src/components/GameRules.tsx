import React, { useEffect, useState } from 'react';
import { gameRulesFor } from '../lib/gameRules';

// Règles du jeu. Sur l'écran TV (large), elles restent affichées en
// grand format dans le salon. Sur téléphone (salons hôte et joueur),
// GameRulesSheet ci-dessous les ouvre en feuille plein écran depuis un
// bouton visible au premier écran, sans enterrer le reste du salon.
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

// Bouton « Règles du jeu » + feuille plein écran (salons hôte et joueur).
// Réutilise les classes modales existantes (modal-overlay / modal-sheet).
export const GameRulesSheet: React.FC<{ gameType?: string; className?: string }> = ({ gameType, className = '' }) => {
  const rules = gameRulesFor(gameType);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!rules) return null;

  return (
    <>
      <button
        type="button"
        className={`btn btn-secondary lobby-tool-btn lobby-rules-btn ${className}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        📖 Règles du jeu
      </button>
      {open && (
        <div
          className="modal-overlay rules-sheet-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="modal-sheet rules-sheet" role="dialog" aria-modal="true" aria-label={rules.title}>
            <div className="modal-header">
              <div className="modal-title">{rules.title}</div>
              <button type="button" className="modal-close" onClick={() => setOpen(false)}>
                Fermer
              </button>
            </div>
            <div className="modal-body">
              <ul className="rules-sheet-list">
                {rules.lines.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
              <button type="button" className="btn btn-primary w-full" onClick={() => setOpen(false)}>
                C'est parti !
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
