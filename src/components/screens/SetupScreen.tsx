import React, { useEffect, useState } from 'react';
import { GameType, isPlaylistGameType, Question } from '../../types';
import { BINGO_PRESETS } from '../../lib/bingo';
import { GAMES } from '../../lib/constants';
import { listPlaylistCategories, PlaylistCategoryWithCount } from '../../lib/api';
import { categoryImage } from '../../lib/assets3d';
import { Icon3D } from '../Icon3D';

interface SetupScreenProps {
  gameType: GameType;
  onBack: () => void;
  onLaunchGame: (title: string, questions: Question[], packId?: string, jokersEnabled?: boolean, category?: PlaylistCategoryWithCount, hostPlays?: boolean) => Promise<void>;
  onLaunchCategory: (category: PlaylistCategoryWithCount, jokersEnabled?: boolean, hostPlays?: boolean) => Promise<void>;
}

export const SetupScreen: React.FC<SetupScreenProps> = ({ gameType, onBack, onLaunchGame, onLaunchCategory }) => {
  const g = GAMES[gameType] || GAMES.blindtest;
  const preset = gameType === 'bingo_original' ? BINGO_PRESETS.bingo_original : null;
  const isOriginal = gameType === 'bingo_original';
  const [categories, setCategories] = useState<PlaylistCategoryWithCount[]>([]);
  const [loading, setLoading] = useState(!isOriginal);
  const [launching, setLaunching] = useState<string | null>(null);
  const [jokersEnabled, setJokersEnabled] = useState(true);
  const [hostPlays, setHostPlays] = useState(true);

  useEffect(() => {
    if (!isPlaylistGameType(gameType)) return;
    let cancelled = false;
    setLoading(true);
    listPlaylistCategories(gameType).then((cats) => {
      if (!cancelled) { setCategories(cats); setLoading(false); }
    });
    return () => { cancelled = true; };
  }, [gameType]);

  const jokersToggle = (
    <div className="jokers-setting">
      <div className="jokers-setting-text">
        <div className="jokers-setting-title">🃏 Autoriser les jokers</div>
        <div className="jokers-setting-sub">
          {jokersEnabled
            ? 'Les joueurs connectés pourront utiliser jusqu’à 3 jokers de types différents dans la partie.'
            : 'Aucun joker dans cette partie, à la loyale !'}
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={jokersEnabled}
        aria-label="Autoriser les jokers"
        className={`cfg-toggle ${jokersEnabled ? 'on' : ''}`}
        onClick={() => setJokersEnabled((v) => !v)}
      />
    </div>
  );

  const hostPlaysToggle = gameType === 'blindtest' ? (
    <div className="jokers-setting">
      <div className="jokers-setting-text">
        <div className="jokers-setting-title">🎤 Je joue aussi</div>
        <div className="jokers-setting-sub">
          {hostPlays
            ? 'Tu réponds depuis ton écran, avec score et jokers, tout en animant la partie.'
            : "J'anime seulement : tu pilotes la partie sans répondre."}
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={hostPlays}
        aria-label="Je joue aussi"
        className={`cfg-toggle ${hostPlays ? 'on' : ''}`}
        onClick={() => setHostPlays((v) => !v)}
      />
    </div>
  ) : null;

  if (isOriginal) {
    return (
      <div className="wrap">
        <div className="setup-head"><button type="button" className="btn-back" onClick={onBack} aria-label="Retour"><Icon3D name="back" size={34} /></button><h2>{g.emoji} Nouveau {g.name}</h2></div>
        <div className="ai-panel text-center">
          <div className="text-5xl mb-2">{g.emoji}</div>
          <p className="font-bold text-sm">{preset?.desc}</p>
          {jokersToggle}
          <button type="button" className="btn btn-primary mb-0 mt-4" onClick={() => onLaunchGame(`${g.name} Piza-House`, [], undefined, jokersEnabled)}><Icon3D name="create" size={24} /> Ouvrir la salle !</button>
          <p className="text-[11px] text-white/70 font-bold mt-3">Chaque joueur reçoit sa grille de numéros, les numéros défilent tout seuls. Invite la famille avec le QR code dans le lobby.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="wrap">
      <div className="setup-head"><button type="button" className="btn-back" onClick={onBack} aria-label="Retour"><Icon3D name="back" size={34} /></button><h2>{g.emoji} {g.name}</h2></div>
      <p className="text-center text-sm font-bold text-white/80 mb-4">Choisis une catégorie : une playlist sera tirée au hasard pour la partie 🎲</p>
      {hostPlaysToggle}
      {jokersToggle}
      {loading ? (
        <div className="text-center py-8"><span className="spin-icon">⏳</span></div>
      ) : categories.length === 0 ? (
        <div className="ai-panel text-center font-bold">Aucune catégorie pour l'instant. L'admin doit d'abord créer les playlists.</div>
      ) : (
        <div className="category-grid">
          {categories.map((cat) => (
            <button key={cat.id} type="button" className="category-tile" disabled={!!launching || cat.playlistCount === 0}
              onClick={async () => { setLaunching(cat.id); try { await onLaunchCategory(cat, jokersEnabled, hostPlays); } finally { setLaunching(null); } }}>
              {categoryImage(cat) ? (
                <img
                  src={categoryImage(cat)!}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                  className="category-img"
                  onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
                />
              ) : (
                <span className="category-emoji">{cat.emoji || '🎵'}</span>
              )}
              <span className="category-name">{cat.name}</span>
              {launching === cat.id && <span className="category-count">Tirage…</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
