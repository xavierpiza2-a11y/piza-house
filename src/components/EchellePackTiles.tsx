import React from 'react';
import { ECHELLE_THEME_PACKS, normalizeEchelleThemePack } from '../lib/echelle';
import { GAME_IMAGES, categoryImage, gameImageForEvent } from '../lib/assets3d';
import type { AppEvent } from '../lib/events';

interface EchellePackTilesProps {
  selected?: string;
  activeEvent?: AppEvent | null;
  busyPack?: string | null;
  onChoose: (pack: string) => void;
}

/** Tuiles des packs de thèmes Échelle Piza, comme les catégories de
 * playlists : écran de choix avant le salon, et fenêtre de changement
 * depuis le salon. */
export const EchellePackTiles: React.FC<EchellePackTilesProps> = ({ selected, activeEvent, busyPack, onChoose }) => (
  <div className="category-grid echelle-pack-grid" role="group" aria-label="Pack de thèmes Échelle Piza">
    {ECHELLE_THEME_PACKS.map((pack) => {
      const isSelected = normalizeEchelleThemePack(selected) === pack.id;
      const eventUnavailable = pack.id === 'evenement' && !activeEvent;
      const image = pack.id === 'evenement'
        ? (gameImageForEvent('echelle_piza', activeEvent) || categoryImage({ name: activeEvent?.theme || '' }) || GAME_IMAGES.echelle_piza)
        : pack.id === 'soiree' ? GAME_IMAGES.blindtest
        : pack.id === 'ecole_travail' ? GAME_IMAGES.bingo_defi
        : pack.id === 'vacances' ? GAME_IMAGES.loto_traditionnel
        : pack.id === 'maison_cuisine' ? GAME_IMAGES.bingo_original
        : pack.id === 'jeux_imagination' ? GAME_IMAGES.bingo_classique
        : GAME_IMAGES.echelle_piza;
      return (
        <button
          key={pack.id}
          type="button"
          className={`category-tile echelle-pack-tile ${isSelected ? 'on' : ''}`}
          aria-pressed={isSelected}
          disabled={!!busyPack || eventUnavailable}
          onClick={() => onChoose(pack.id)}
        >
          <img src={image} alt="" aria-hidden="true" draggable={false} className="category-img" />
          <span className="category-name">{pack.icon} {pack.label}</span>
          <span className="category-count">{eventUnavailable ? 'Aucun événement actif' : busyPack === pack.id ? 'Ouverture…' : pack.help}</span>
          {isSelected && <span className="echelle-pack-selected">✅ Choisi</span>}
        </button>
      );
    })}
  </div>
);
