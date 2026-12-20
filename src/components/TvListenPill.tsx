import React from 'react';

/**
 * Pastille son TV discrète, dans un coin de l'écran.
 * Remplace l'ancien gros bouton « Activer l'écoute sur la TV » :
 * le son reste sur le téléphone hôte par défaut, et cette pastille
 * n'est rendue que lorsque l'appelant sait que le son TV est
 * possible mais encore bloqué par le navigateur (geste requis).
 */
export const TvListenPill: React.FC<{
  enabled: boolean;
  onToggle: () => void;
}> = ({ enabled, onToggle }) => (
  <button
    type="button"
    className={`tv-listen-pill${enabled ? ' is-on' : ''}`}
    aria-pressed={enabled}
    aria-label={enabled
      ? 'Écoute TV activée, toucher pour couper le son de la TV'
      : 'Activer le son de la TV'}
    title={enabled ? 'Son TV activé — toucher pour couper' : 'Activer le son de la TV'}
    onClick={onToggle}
  >
    <span aria-hidden="true">{enabled ? '🔊' : '🔇'}</span>
  </button>
);
