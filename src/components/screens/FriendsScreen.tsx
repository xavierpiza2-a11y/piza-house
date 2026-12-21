import React, { useEffect, useState } from 'react';
import { UserProfile } from '../../types';
import { getLeaderboard } from '../../lib/api';
import { AvatarDisplay } from '../AvatarDisplay';
import { PlayerTitle } from '../Cosmetics';
import { levelFor } from '../../lib/constants';
import { Icon3D } from '../Icon3D';

// Onglet Amis simple : la bande de la Piza-House (classement des comptes)
// + invitation facile. Pas de graphe social compliqué, esprit famille.
export const FriendsScreen: React.FC = () => {
  const [friends, setFriends] = useState<UserProfile[]>([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    getLeaderboard().then(setFriends).catch(() => setFriends([]));
  }, []);

  const invite = async () => {
    const link = `${window.location.origin}${window.location.pathname}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Piza-House',
          text: 'Rejoins-nous pour une soirée Piza-House !',
          url: link,
        });
        return;
      } catch {
        /* partage annulé */
      }
    }
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      prompt('Copie ce lien :', link);
    }
  };

  return (
    <div className="wrap">
      <div className="app-header">
        <div className="hdr-info">
          <div className="hdr-name hdr-name-icon"><Icon3D name="friends" size={30} /> Amis</div>
          <div className="hdr-hi">Ta bande de la Piza-House</div>
        </div>
      </div>

      <button type="button" className="btn btn-primary" onClick={invite}>
        {copied ? '✅ Lien copié !' : '📤 Inviter un ami à la soirée'}
      </button>
      <p className="text-xs text-white/70 font-bold mb-4">
        Tes invités jouent sans compte : ils ouvrent le lien, choisissent un pseudo, et c'est parti.
        Pendant une partie, le QR code de la salle les fait entrer en un scan.
      </p>

      <div className="sect-title">La bande</div>
      {friends.length === 0 ? (
        <div className="placeholder">
          <div className="ph-icon"><Icon3D name="friends" size={72} /></div>
          <h3>Personne pour l'instant</h3>
          <p>Les comptes de la famille apparaîtront ici dès leur première partie.</p>
        </div>
      ) : (
        <div className="final-list">
          {friends.map((f, i) => {
            const lvl = levelFor(f.xp || 0, f.progression?.levelFloor);
            return (
              <div key={f.uid} className="final-row">
                <span className="fr-medal">{i + 1}.</span>
                <span className="fr-avatar inline-flex items-center justify-center">
                  <AvatarDisplay player={f} size={32} />
                </span>
                <div className="fr-info">
                  <div className="fr-name">{f.name}</div>
                  <PlayerTitle player={f} />
                  <div className="fr-comment">
                    {lvl.icon} {lvl.name} · niveau {lvl.level}
                  </div>
                </div>
                <span className="fr-pts">{f.xp || 0} XP</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
