import React, { useEffect, useState } from 'react';
import { dbGet, dbRemove, duplicatePack, ensureAuthCurrentUser, renamePack, SAVED_REF } from '../lib/api';
import { GAMES, fmtDate } from '../lib/constants';
import { normalizeGameType, SavedGame } from '../types';

interface SavedGamesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoadGame: (game: SavedGame) => void;
  onReplayGame: (game: SavedGame) => void;
}

export const SavedGamesModal: React.FC<SavedGamesModalProps> = ({ isOpen, onClose, onLoadGame, onReplayGame }) => {
  const [games, setGames] = useState<SavedGame[]>([]);
  const [loading, setLoading] = useState(false);
  const [authed, setAuthed] = useState<boolean | null>(null);

  useEffect(() => {
    if (isOpen) {
      loadList();
    }
  }, [isOpen]);

  const loadList = async () => {
    setLoading(true);
    setAuthed(!!(await ensureAuthCurrentUser()));
    const data = await dbGet<Record<string, SavedGame>>(SAVED_REF);
    if (!data) {
      setGames([]);
    } else {
      setGames(Object.values(data).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0)));
    }
    setLoading(false);
  };

  const handleRename = async (g: SavedGame) => {
    const title = prompt('Nouveau nom du pack :', g.title);
    if (!title?.trim()) return;
    await renamePack(g.id, title.trim());
    loadList();
  };

  const handleDuplicate = async (id: string) => {
    await duplicatePack(id);
    loadList();
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Supprimer cette partie ?')) return;
    await dbRemove(`${SAVED_REF}/${id}`);
    loadList();
  };

  if (!isOpen) return null;

  return (
    <div
      className="modal-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-box">
        <div className="modal-title text-center mb-4 font-black text-lg">📚 Ma bibliothèque de packs</div>

        {loading ? (
          <div className="text-center py-6">
            <span className="spin-icon">⏳</span>
          </div>
        ) : authed === false ? (
          <div className="text-center text-white/70 py-6 font-bold">
            Connecte-toi avec ton compte pour retrouver tes parties enregistrées.
          </div>
        ) : games.length === 0 ? (
          <div className="text-center text-white/70 py-6 font-bold">
            Aucune partie enregistrée 😢
          </div>
        ) : (
          <div className="max-h-[60vh] overflow-y-auto">
            {games.map((g) => {
              const def = GAMES[normalizeGameType(g.gameType)] || GAMES.blindtest;
              return (
                <div key={g.id} className="a-item">
                  <div className="text-2xl">{def.emoji}</div>
                  <div
                    className="a-item-info cursor-pointer"
                    onClick={() => {
                      onLoadGame(g);
                      onClose();
                    }}
                  >
                    <div className="a-item-name">{g.title}</div>
                    <div className="a-item-meta">
                      {def.name} · {g.count} manche{g.count > 1 ? 's' : ''} · {fmtDate(g.savedAt)}
                      {g.theme ? ` · 🎯 ${g.theme}` : ''}
                      {g.difficulty ? ` · ${g.difficulty}` : ''}
                      {g.bestScore ? ` · 🏆 ${g.bestScore} pts${g.bestPlayer ? ` (${g.bestPlayer})` : ''}` : ''}
                      {g.plays ? ` · ▶️ ${g.plays} partie${g.plays > 1 ? 's' : ''}` : ''}
                    </div>
                    <div className="pack-actions">
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => { onReplayGame(g); onClose(); }}>▶️ Rejouer</button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => { onLoadGame(g); onClose(); }}>✏️ Modifier</button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleRename(g)}>Renommer</button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleDuplicate(g.id)}>Dupliquer</button>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-icon"
                    onClick={() => handleDelete(g.id)}
                    title="Supprimer"
                    aria-label={`Supprimer ${g.title}`}
                  >
                    🗑
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <div className="modal-actions mt-3.5">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};
