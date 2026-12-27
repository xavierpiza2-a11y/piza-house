import React from 'react';
import { UserProfile } from '../../types';
import { levelFor } from '../../lib/constants';
import { BADGE_DEFINITIONS, BADGE_FAMILIES, LEGACY_BADGES, badgeProgress, profileMetrics } from '../../lib/progression';
import { BadgeMedallion } from '../BadgeMedallion';
import { AvatarDisplay } from '../AvatarDisplay';
import { SHOP_COSMETICS } from '../../lib/shop';
import { Icon3D } from '../Icon3D';
import { LegalLinks } from '../LegalModal';
import { MascotteSettingToggle } from '../Mascotte';
import type { LegalPage } from '../../lib/legal';
import {
  JOKER_FALLBACK,
  JOKER_ORDER,
  PlayerTitle,
  StampArt,
  equippedId,
  inventoryCount,
  jokerImage,
  itemId,
  itemName,
  normalizeCatalog,
  titleLabel,
} from '../Cosmetics';

interface ProfileScreenProps {
  profile: UserProfile | null;
  onOpenLogin: () => void;
  onOpenEditProfile: () => void;
  onOpenAdmin: () => void;
  onLogout: () => void;
  onOpenShop?: () => void;
  onToggleFavoriteBadge?: (badgeId: string) => void;
  onOpenContact: () => void;
  onOpenLegal: (page: LegalPage) => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  profile,
  onOpenLogin,
  onOpenEditProfile,
  onOpenAdmin,
  onLogout,
  onOpenShop,
  onToggleFavoriteBadge,
  onOpenContact,
  onOpenLegal,
}) => {
  if (!profile) {
    return (
      <div className="wrap">
        <div className="app-header">
          <div className="hdr-info">
            <div className="hdr-name hdr-name-icon"><Icon3D name="profile" size={30} /> Profil</div>
            <div className="hdr-hi">Mode invité</div>
          </div>
        </div>
        <div className="guest-banner mt-2">
          <h3>🔒 Connecte-toi pour ta progression</h3>
          <p>
            En mode invité, ton XP, ton niveau et tes badges ne sont pas sauvegardés. Crée un compte
            pour tout garder !
          </p>
          <button type="button" className="btn-signup" onClick={onOpenLogin}>
            ✨ Se connecter ou s’inscrire
          </button>
        </div>
        <MascotteSettingToggle />
        <LegalLinks className="profile-legal-links" onOpenContact={onOpenContact} onOpenLegal={onOpenLegal} />
      </div>
    );
  }

  const lv = levelFor(profile.xp || 0, profile.progression?.levelFloor);
  const st = profile.stats || { games: 0, correct: 0, answered: 0, best: 0 };
  const taux = st.answered ? Math.round((100 * (st.correct || 0)) / st.answered) : 0;
  const unlockedBadges = profile.badges || [];
  const catalog = normalizeCatalog(SHOP_COSMETICS);
  const nameOf = (id: string | null) =>
    id ? itemName(catalog.find((c) => itemId(c) === id) || { id }) : null;
  const equippedFrame = equippedId(profile, 'frame');
  const equippedTitle = equippedId(profile, 'title');
  const equippedStamp = equippedId(profile, 'stamp');
  const equippedVictory = equippedId(profile, 'victory');
  const jokerInventory = (profile as any).jokers;

  return (
    <div className="wrap">
      <div className="app-header">
        <div className="hdr-info">
          <div className="hdr-name hdr-name-icon"><Icon3D name="profile" size={30} /> Mon profil</div>
        </div>
        <button type="button" className="hdr-btn ghost" onClick={onOpenEditProfile}>
          ✏️ Éditer
        </button>
      </div>

      <div className="profile-hero">
        <div className="profile-avatar">
          <AvatarDisplay player={profile} size={110} />
        </div>
        <div className="profile-name">{profile.name}</div>
        <PlayerTitle player={profile} className="profile-title" />
        <div className="profile-email">{profile.email || ''}</div>
        <div className="level-badge">
          <span className="text-xl">{lv.icon}</span> {lv.name}{' '}
          <span className="lvl-num">· Niv. {lv.level}</span>
        </div>
        <div className="flex items-center gap-1.5 text-base font-black text-[#ffd700] mb-3">
          <Icon3D name="star" size={24} /> {profile.stars || 0} Étoiles
        </div>
        <div className="xp-bar-wrap">
          <div className="xp-bar-labels">
            <span>{profile.xp || 0} XP</span>
            <span>{lv.isMax ? 'MAX' : `${lv.nextMin} XP`}</span>
          </div>
          <div className="xp-bar-track">
            <div
              className="xp-bar-fill"
              style={{ width: `${Math.round(lv.progress * 100)}%` }}
            />
          </div>
        </div>
      </div>

      <div className="stats-grid">
        <div className="stat-box">
          <div className="sv">{st.games || 0}</div>
          <div className="sl">Parties</div>
        </div>
        <div className="stat-box">
          <div className="sv">{taux}%</div>
          <div className="sl">Bonnes rép.</div>
        </div>
        <div className="stat-box">
          <div className="sv">{st.best || 0}</div>
          <div className="sl">Best score</div>
        </div>
      </div>

      {/* Style équipé + jokers */}
      <div className="sect-title my-6 font-black text-base text-white">✨ Mon style</div>
      <div className="profile-style-grid">
        <div className="profile-style-box">
          <span className="profile-style-label">🖼️ Cadre</span>
          <strong>{nameOf(equippedFrame) || 'Aucun'}</strong>
        </div>
        <div className="profile-style-box">
          <span className="profile-style-label">✨ Halo de base</span>
          <strong className="profile-halo-name">
            <span
              className="profile-halo-dot"
              style={{ background: profile.color || '#F5C518' }}
              aria-hidden="true"
            />
            {equippedFrame ? 'Remplacé par le cadre' : 'Visible partout'}
          </strong>
        </div>
        <div className="profile-style-box">
          <span className="profile-style-label">👑 Titre</span>
          <strong>{titleLabel(equippedTitle) || nameOf(equippedTitle) || 'Aucun'}</strong>
        </div>
        <div className="profile-style-box">
          <span className="profile-style-label">🎱 Tampon</span>
          <strong className="profile-stamp-name">
            <span className="profile-stamp-thumb"><StampArt stampId={equippedStamp} /></span>
            {equippedStamp ? nameOf(equippedStamp) || '' : 'Par défaut'}
          </strong>
        </div>
        <div className="profile-style-box">
          <span className="profile-style-label">🎆 Victoire</span>
          <strong>{nameOf(equippedVictory) || 'Aucun'}</strong>
        </div>
      </div>

      <div className="sect-title my-6 font-black text-base text-white">🃏 Mes jokers</div>
      <div className="profile-jokers">
        {JOKER_ORDER.map((id) => (
          <span key={id} className={`profile-joker-chip ${inventoryCount(jokerInventory, id) ? '' : 'empty'}`}>
            {jokerImage(id) ? (
              <img src={jokerImage(id)!} alt="" aria-hidden="true" draggable={false} className="profile-joker-img"
                onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }} />
            ) : JOKER_FALLBACK[id].emoji}{' '}
            {JOKER_FALLBACK[id].name} ×{inventoryCount(jokerInventory, id)}
          </span>
        ))}
      </div>
      {onOpenShop && (
        <button type="button" className="btn btn-primary mt-2.5" onClick={onOpenShop}>
          <Icon3D name="shop" size={24} /> Ouvrir la boutique
        </button>
      )}

      {/* Badges & Succès : familles, paliers, progression, favoris */}
      <div className="sect-title my-6 font-black text-base text-white flex items-center justify-between">
        <span className="hdr-name-icon"><Icon3D name="badge" size={26} /> Badges &amp; Succès</span>
        <span className="text-sm text-[#ffd700] font-extrabold">
          {BADGE_DEFINITIONS.filter((b) => unlockedBadges.includes(b.id)).length} / {BADGE_DEFINITIONS.length}
        </span>
      </div>
      <p className="badge-fav-hint">Épingle jusqu’à 3 badges favoris ⭐ pour les montrer au classement.</p>
      {BADGE_FAMILIES.map((family) => (
        <div key={family.id} className="badge-family">
          <div className="badge-family-title">{family.icon} {family.name}</div>
          <div className="badges-grid">
            {BADGE_DEFINITIONS.filter((b) => b.family === family.id).map((b) => {
              const isUnlocked = unlockedBadges.includes(b.id);
              const progress = badgeProgress(b, profileMetrics(profile));
              const date = profile.progression?.badgeDates?.[b.id];
              const favorite = (profile.progression?.favoriteBadges || []).includes(b.id);
              return (
                <div key={b.id} className={`badge-card ${isUnlocked ? 'unlocked' : ''}`}>
                  <div className="badge-status">{isUnlocked ? '✅' : '🔒'}</div>
                  <BadgeMedallion def={b} unlocked={isUnlocked} size={72} />
                  <div className="badge-name">{b.icon} {b.name}</div>
                  <div className="badge-rarity">{b.rarity} · {b.tier}</div>
                  <div className="badge-desc">{b.desc}</div>
                  <div className="badge-progress" aria-label={`Progression ${progress.value} sur ${progress.target}`}>
                    <span style={{ width: `${Math.round(progress.ratio * 100)}%` }} />
                  </div>
                  <div className="badge-progress-label">{progress.value} / {progress.target}</div>
                  {isUnlocked && date && (
                    <div className="badge-date">Obtenu le {new Date(date).toLocaleDateString('fr-FR')}</div>
                  )}
                  {isUnlocked && onToggleFavoriteBadge && (
                    <button type="button" className={`badge-fav-btn${favorite ? ' is-fav' : ''}`}
                      onClick={() => onToggleFavoriteBadge(b.id)}
                      aria-pressed={favorite}>
                      {favorite ? '⭐ Favori' : '☆ Épingler'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
      {LEGACY_BADGES.some((b) => unlockedBadges.includes(b.id)) && (
        <div className="badge-family">
          <div className="badge-family-title">🕰️ Anciens succès</div>
          <div className="badges-grid">
            {LEGACY_BADGES.filter((b) => unlockedBadges.includes(b.id)).map((b) => (
              <div key={b.id} className="badge-card unlocked legacy">
                <div className="badge-status">✅</div>
                <div className="badge-icon">{b.icon}</div>
                <div className="badge-name">{b.name}</div>
                <div className="badge-desc">{b.desc}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {profile.isAdmin && (
        <button
          type="button"
          className="btn btn-dark mt-2.5"
          onClick={onOpenAdmin}
        >
          <Icon3D name="settings" size={24} /> Panneau Admin
        </button>
      )}

      <button
        type="button"
        className="btn btn-secondary mt-2.5"
        onClick={onLogout}
      >
        <Icon3D name="back" size={24} /> Se déconnecter
      </button>
      <MascotteSettingToggle />
      <LegalLinks className="profile-legal-links" onOpenContact={onOpenContact} onOpenLegal={onOpenLegal} />
    </div>
  );
};
