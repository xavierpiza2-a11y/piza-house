import React, { useEffect, useState } from 'react';
import { GameType, isNumberGameType, isPlaylistGameType, Question } from '../../types';
import { BINGO_PRESETS } from '../../lib/bingo';
import { GAMES } from '../../lib/constants';
import { listPlaylistCategories, PlaylistCategoryWithCount } from '../../lib/api';
import { categoryImage } from '../../lib/assets3d';
import { Icon3D } from '../Icon3D';
import { EchellePackTiles } from '../EchellePackTiles';
import type { AppEvent } from '../../lib/events';

interface SetupScreenProps {
  gameType: GameType;
  onBack: () => void;
  onLaunchGame: (title: string, questions: Question[], packId?: string, jokersEnabled?: boolean, category?: PlaylistCategoryWithCount, hostPlays?: boolean, echelleThemePack?: string) => Promise<void>;
  activeEvent?: AppEvent | null;
  onLaunchCategory: (category: PlaylistCategoryWithCount, jokersEnabled?: boolean, hostPlays?: boolean) => Promise<void>;
}

export const SetupScreen: React.FC<SetupScreenProps> = ({ gameType, onBack, onLaunchGame, onLaunchCategory, activeEvent }) => {
  const g = GAMES[gameType] || GAMES.blindtest;
  const preset = isNumberGameType(gameType) ? BINGO_PRESETS[gameType] : null;
  const isOriginal = isNumberGameType(gameType) || gameType==='echelle_piza';
  const [categories, setCategories] = useState<PlaylistCategoryWithCount[]>([]);
  const [loading, setLoading] = useState(!isOriginal);
  const [launching, setLaunching] = useState<string | null>(null);

  useEffect(() => {
    if (!isPlaylistGameType(gameType)) return;
    let cancelled = false;
    setLoading(true);
    listPlaylistCategories(gameType).then((cats) => {
      if (!cancelled) { setCategories(cats); setLoading(false); }
    });
    return () => { cancelled = true; };
  }, [gameType]);


  if (gameType === 'echelle_piza') {
    return (
      <div className="wrap echelle-setup-wrap">
        <div className="setup-head"><button type="button" className="btn-back" onClick={onBack} aria-label="Retour"><Icon3D name="back" size={34} /></button><h2>{g.emoji} {g.name}</h2></div>
        <p className="text-center text-sm font-bold text-white/80 mb-4">Choisis le style des thèmes, comme une catégorie : la salle s’ouvre ensuite 🎨</p>
        <EchellePackTiles
          activeEvent={activeEvent}
          busyPack={launching}
          onChoose={async (pack) => {
            setLaunching(pack);
            try { await onLaunchGame(`${g.name} Piza-House`, [], undefined, true, undefined, undefined, pack); }
            finally { setLaunching(null); }
          }}
        />
        <p className="text-[11px] text-white/70 font-bold mt-4 text-center">3 à 10 joueurs, autant de manches que de joueurs, chacun capitaine exactement une fois. Le style choisi reste modifiable dans le salon.</p>
      </div>
    );
  }

  if (isOriginal) {
    return (
      <div className="wrap">
        <div className="setup-head"><button type="button" className="btn-back" onClick={onBack} aria-label="Retour"><Icon3D name="back" size={34} /></button><h2>{g.emoji} Nouveau {g.name}</h2></div>
        <div className="ai-panel text-center">
          <div className="text-5xl mb-2">{g.emoji}</div>
          <p className="font-bold text-sm">{preset?.desc}</p>
          <button type="button" className="btn btn-primary mb-0 mt-4" onClick={() => onLaunchGame(`${g.name} Piza-House`, [], undefined, true)}><Icon3D name="create" size={24} /> Ouvrir la salle !</button>
          <p className="text-[11px] text-white/70 font-bold mt-3">{gameType === 'loto_traditionnel' ? 'Chaque joueur reçoit son carton de 15 numéros, les numéros défilent tout seuls. Invite la famille avec le QR code dans le lobby.' : 'Chaque joueur reçoit sa grille de numéros, les numéros défilent tout seuls. Invite la famille avec le QR code dans le lobby.'}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="wrap">
      <div className="setup-head"><button type="button" className="btn-back" onClick={onBack} aria-label="Retour"><Icon3D name="back" size={34} /></button><h2>{g.emoji} {g.name}</h2></div>
      <p className="text-center text-sm font-bold text-white/80 mb-4">Choisis une catégorie : une playlist sera tirée au hasard pour la partie 🎲</p>
      {loading ? (
        <div className="text-center py-8"><span className="spin-icon">⏳</span></div>
      ) : categories.length === 0 ? (
        <div className="ai-panel text-center font-bold">Aucune catégorie pour l'instant. L'admin doit d'abord créer les playlists.</div>
      ) : (
        <div className="category-grid">
          {categories.map((cat) => (
            <button key={cat.id} type="button" className="category-tile" disabled={!!launching || cat.playlistCount === 0}
              onClick={async () => { setLaunching(cat.id); try { await onLaunchCategory(cat, true, true); } finally { setLaunching(null); } }}>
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
