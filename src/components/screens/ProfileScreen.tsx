import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  TitleArt,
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

type ProfileSection = 'style' | 'jokers' | 'badges' | 'settings' | 'help' | 'admin';
type BadgeFilter = 'all' | 'unlocked' | 'locked' | 'favorites';


const SECTION_META: Record<ProfileSection, { name: string; icon: string; detail: string }> = {
  style: { name: 'Mon style', icon: '✨', detail: 'Cadre, halo, titre, tampon et victoire' },
  jokers: { name: 'Mes jokers', icon: '🃏', detail: 'Inventaire et boutique' },
  badges: { name: 'Badges & Succès', icon: '🏅', detail: 'Familles, progression et favoris' },
  settings: { name: 'Réglages', icon: '⚙️', detail: 'Profil, mascotte et déconnexion' },
  help: { name: 'Aide et légal', icon: '✉️', detail: 'Contact et informations légales' },
  admin: { name: 'Admin', icon: '🛠️', detail: 'Panneau d’administration' },
};

const BADGE_FILTERS: { id: BadgeFilter; name: string; icon: string }[] = [
  { id: 'all', name: 'Tous', icon: '🏅' },
  { id: 'unlocked', name: 'Obtenus', icon: '✅' },
  { id: 'locked', name: 'À débloquer', icon: '🔒' },
  { id: 'favorites', name: 'Favoris', icon: '⭐' },
];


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
  const [section, setSection] = useState<ProfileSection>('style');
  const [badgeFilter, setBadgeFilter] = useState<BadgeFilter>('all');
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [openFamilies, setOpenFamilies] = useState<string[]>(() => BADGE_FAMILIES[0] ? [BADGE_FAMILIES[0].id] : []);
  const filterPickerRef = useRef<HTMLDivElement>(null);
  const sectionRefs = useRef<Partial<Record<ProfileSection, HTMLElement | null>>>({});
  const filterItemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const sections = useMemo<ProfileSection[]>(() => (
    profile?.isAdmin
      ? ['style', 'jokers', 'badges', 'settings', 'help', 'admin']
      : ['style', 'jokers', 'badges', 'settings', 'help']
  ), [profile?.isAdmin]);

  useEffect(() => {
    if (!filterMenuOpen) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      if (filterMenuOpen && !filterPickerRef.current?.contains(event.target as Node)) setFilterMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setFilterMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [filterMenuOpen]);


  const openSection = (next: ProfileSection, scroll = true) => {
    setSection(next);
    if (scroll) {
      window.setTimeout(() => {
        sectionRefs.current[next]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 30);
    }
  };

  const menuKeyboard = (
    event: React.KeyboardEvent,
    refs: React.MutableRefObject<(HTMLButtonElement | null)[]>,
  ) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const items = refs.current.filter(Boolean) as HTMLButtonElement[];
    if (!items.length) return;
    event.preventDefault();
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? items.length - 1
        : event.key === 'ArrowDown' ? (current + 1) % items.length
          : (current - 1 + items.length) % items.length;
    items[next]?.focus();
  };

  if (!profile) {
    return (
      <div className="wrap profile-screen">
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
        <div className="profile-guest-grid">
          <div className="profile-guest-card">
            <div className="profile-section-kicker">Réglages</div>
            <MascotteSettingToggle />
          </div>
          <div className="profile-guest-card">
            <div className="profile-section-kicker">Aide et légal</div>
            <LegalLinks className="profile-legal-links" onOpenContact={onOpenContact} onOpenLegal={onOpenLegal} />
          </div>
        </div>
      </div>
    );
  }

  const lv = levelFor(profile.xp || 0, profile.progression?.levelFloor);
  const st = profile.stats || { games: 0, correct: 0, answered: 0, best: 0 };
  const taux = st.answered ? Math.round((100 * (st.correct || 0)) / st.answered) : 0;
  const unlockedBadges = profile.badges || [];
  const favoriteBadges = profile.progression?.favoriteBadges || [];
  const catalog = normalizeCatalog(SHOP_COSMETICS);
  const nameOf = (id: string | null) =>
    id ? itemName(catalog.find((c) => itemId(c) === id) || { id }) : null;
  const equippedFrame = equippedId(profile, 'frame');
  const equippedTitle = equippedId(profile, 'title');
  const equippedStamp = equippedId(profile, 'stamp');
  const equippedVictory = equippedId(profile, 'victory');
  const jokerInventory = (profile as any).jokers;
  const metrics = profileMetrics(profile);
  const unlockedCount = BADGE_DEFINITIONS.filter((b) => unlockedBadges.includes(b.id)).length;

  const badgeVisible = (badgeId: string) => {
    const unlocked = unlockedBadges.includes(badgeId);
    if (badgeFilter === 'unlocked') return unlocked;
    if (badgeFilter === 'locked') return !unlocked;
    if (badgeFilter === 'favorites') return favoriteBadges.includes(badgeId);
    return true;
  };

  const toggleFamily = (familyId: string) => {
    setOpenFamilies((families) => families.includes(familyId)
      ? families.filter((id) => id !== familyId)
      : [...families, familyId]);
  };

  const renderBadge = (badge: typeof BADGE_DEFINITIONS[number]) => {
    const isUnlocked = unlockedBadges.includes(badge.id);
    const progress = badgeProgress(badge, metrics);
    const date = profile.progression?.badgeDates?.[badge.id];
    const favorite = favoriteBadges.includes(badge.id);
    return (
      <div
        key={badge.id}
        className={`badge-card ${isUnlocked ? 'unlocked' : ''}`}
      >
        <div className="badge-status">{isUnlocked ? '✅' : '🔒'}</div>
        <BadgeMedallion def={badge} unlocked={isUnlocked} size={72} />
        <div className="badge-name">{badge.icon} {badge.name}</div>
        <div className="badge-rarity">{badge.rarity} · {badge.tier}</div>
        <div className="badge-desc">{badge.desc}</div>
        <div className="badge-progress" aria-label={`Progression ${progress.value} sur ${progress.target}`}>
          <span style={{ width: `${Math.round(progress.ratio * 100)}%` }} />
        </div>
        <div className="badge-progress-label">{progress.value} / {progress.target}</div>
        {isUnlocked && date && (
          <div className="badge-date">Obtenu le {new Date(date).toLocaleDateString('fr-FR')}</div>
        )}
        {isUnlocked && onToggleFavoriteBadge && (
          <button
            type="button"
            className={`badge-fav-btn${favorite ? ' is-fav' : ''}`}
            onClick={() => onToggleFavoriteBadge(badge.id)}
            aria-pressed={favorite}
          >
            {favorite ? '⭐ Favori' : '☆ Épingler'}
          </button>
        )}
      </div>
    );
  };

  const sectionContent = (id: ProfileSection) => {
    if (id === 'style') {
      return (
        <div className="profile-style-grid">
          <div className="profile-style-box">
            <span className="profile-style-label">🖼️ Cadre</span>
            <strong>{nameOf(equippedFrame) || 'Aucun'}</strong>
          </div>
          <div className="profile-style-box">
            <span className="profile-style-label">✨ Halo de base</span>
            <strong className="profile-halo-name">
              <span className="profile-halo-dot" style={{ background: profile.color || '#F5C518' }} aria-hidden="true" />
              {equippedFrame ? 'Remplacé par le cadre' : 'Visible partout'}
            </strong>
          </div>
          <div className="profile-style-box">
            <span className="profile-style-label">👑 Titre</span>
            <strong className="profile-title-name">
              {equippedTitle && <span className="profile-title-thumb"><TitleArt titleId={equippedTitle} /></span>}
              {nameOf(equippedTitle) || titleLabel(equippedTitle)?.replace(/^\S+\s+/, '') || 'Aucun'}
            </strong>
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
          {onOpenShop && (
            <button type="button" className="profile-style-box profile-style-shop" onClick={onOpenShop}>
              <span className="profile-style-label">🛍️ Boutique</span>
              <strong>Changer mon style</strong>
            </button>
          )}
        </div>
      );
    }

    if (id === 'jokers') {
      return (
        <>
          <div className="profile-jokers">
            {JOKER_ORDER.map((jokerId) => {
              return (
                <span
                  key={jokerId}
                            className={`profile-joker-chip ${inventoryCount(jokerInventory, jokerId) ? '' : 'empty'}`}
                >
                  {jokerImage(jokerId) ? (
                    <img
                      src={jokerImage(jokerId)!}
                      alt=""
                      aria-hidden="true"
                      draggable={false}
                      className="profile-joker-img"
                      onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
                    />
                  ) : JOKER_FALLBACK[jokerId].emoji}{' '}
                  {JOKER_FALLBACK[jokerId].name} ×{inventoryCount(jokerInventory, jokerId)}
                </span>
              );
            })}
          </div>
          {onOpenShop && (
            <button type="button" className="btn btn-primary profile-full-action" onClick={onOpenShop}>
              <Icon3D name="shop" size={24} /> Ouvrir la boutique
            </button>
          )}
        </>
      );
    }

    if (id === 'badges') {
      const currentFilter = BADGE_FILTERS.find((filter) => filter.id === badgeFilter) || BADGE_FILTERS[0];
      const legacyBadges = LEGACY_BADGES.filter((badge) => unlockedBadges.includes(badge.id) && badgeVisible(badge.id));
      return (
        <>
          <div className="profile-badges-head">
            <span>{unlockedCount} / {BADGE_DEFINITIONS.length} badges obtenus</span>
            <span>⭐ {favoriteBadges.length} / 3 favoris</span>
          </div>
          <p className="badge-fav-hint">Épingle jusqu’à 3 badges favoris ⭐ pour les montrer au classement.</p>

          <div className="profile-picker profile-filter-picker" ref={filterPickerRef}>
            <button
              type="button"
              className="profile-current"
              aria-haspopup="menu"
              aria-expanded={filterMenuOpen}
              aria-controls="profile-badge-filter-menu"
              aria-label={`Filtre actuel : ${currentFilter.name}. Changer de filtre`}
              onClick={() => setFilterMenuOpen((open) => !open)}
            >
              <span className="profile-current-text">
                <span className="profile-current-kicker">Filtre actuel</span>
                <span className="profile-current-name"><span aria-hidden="true">{currentFilter.icon}</span> {currentFilter.name}</span>
              </span>
              <span className="profile-current-action">Changer <span className={`profile-chevron ${filterMenuOpen ? 'open' : ''}`} aria-hidden="true">▾</span></span>
            </button>
            {filterMenuOpen && (
              <div
                id="profile-badge-filter-menu"
                className="profile-menu"
                role="menu"
                aria-label="Choisir un filtre de badges"
                onKeyDown={(event) => menuKeyboard(event, filterItemRefs)}
              >
                <div className="profile-menu-title">🏅 Choisis ton filtre</div>
                <div className="profile-choice-grid">
                  {BADGE_FILTERS.map((filter, index) => (
                    <button
                      key={filter.id}
                      ref={(el) => { filterItemRefs.current[index] = el; }}
                      type="button"
                      role="menuitemradio"
                      aria-checked={badgeFilter === filter.id}
                      className={`profile-choice ${badgeFilter === filter.id ? 'selected' : ''}`}
                      onClick={() => {
                        setBadgeFilter(filter.id);
                        setFilterMenuOpen(false);
                      }}
                    >
                      <span className="profile-choice-icon" aria-hidden="true">{filter.icon}</span>
                      <span className="profile-choice-name">{filter.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {BADGE_FAMILIES.map((family) => {
            const familyBadges = BADGE_DEFINITIONS.filter((badge) => badge.family === family.id);
            const visibleBadges = familyBadges.filter((badge) => badgeVisible(badge.id));
            const familyUnlocked = familyBadges.filter((badge) => unlockedBadges.includes(badge.id)).length;
            const open = openFamilies.includes(family.id);
            if (!visibleBadges.length && badgeFilter !== 'all') return null;
            return (
              <div key={family.id} className="badge-family profile-badge-family">
                <button
                  type="button"
                  className="profile-family-toggle"
                  aria-expanded={open}
                  aria-controls={`profile-family-${family.id}`}
                  onClick={() => toggleFamily(family.id)}
                >
                  <span className="profile-family-name">{family.icon} {family.name}</span>
                  <span className="profile-family-meta">{familyUnlocked} / {familyBadges.length}</span>
                  <span className={`profile-chevron ${open ? 'open' : ''}`} aria-hidden="true">▾</span>
                </button>
                <div className="profile-family-progress" aria-hidden="true">
                  <span style={{ width: `${familyBadges.length ? Math.round((familyUnlocked / familyBadges.length) * 100) : 0}%` }} />
                </div>
                {open && (
                  <div id={`profile-family-${family.id}`} className="badges-grid">
                    {visibleBadges.map(renderBadge)}
                  </div>
                )}
              </div>
            );
          })}

          {legacyBadges.length > 0 && (
            <div className="badge-family profile-badge-family">
              <button
                type="button"
                className="profile-family-toggle"
                aria-expanded={openFamilies.includes('legacy')}
                aria-controls="profile-family-legacy"
                onClick={() => toggleFamily('legacy')}
              >
                <span className="profile-family-name">🕰️ Anciens succès</span>
                <span className="profile-family-meta">{legacyBadges.length}</span>
                <span className={`profile-chevron ${openFamilies.includes('legacy') ? 'open' : ''}`} aria-hidden="true">▾</span>
              </button>
              {openFamilies.includes('legacy') && (
                <div id="profile-family-legacy" className="badges-grid">
                  {legacyBadges.map((badge) => {
                                    return (
                      <div key={badge.id} className="badge-card unlocked legacy">
                        <div className="badge-status">✅</div>
                        <div className="badge-icon">{badge.icon}</div>
                        <div className="badge-name">{badge.name}</div>
                        <div className="badge-desc">{badge.desc}</div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {badgeFilter === 'favorites' && favoriteBadges.length === 0 && (
            <p className="profile-empty-note">Aucun badge favori pour le moment. Ouvre « Tous » ou « Obtenus » pour en épingler.</p>
          )}
        </>
      );
    }

    if (id === 'settings') {
      return (
        <div className="profile-settings-grid">
          <button
            type="button"
            className="profile-setting-action"
            onClick={onOpenEditProfile}
          >
            <span aria-hidden="true">✏️</span>
            <span><strong>Éditer mon profil</strong><small>Nom, avatar et halo</small></span>
          </button>
          <div>
            <MascotteSettingToggle />
          </div>
          <button
            type="button"
            className="btn btn-secondary profile-full-action"
            onClick={onLogout}
          >
            <Icon3D name="back" size={24} /> Se déconnecter
          </button>
        </div>
      );
    }

    if (id === 'help') {
      return (
        <div className="profile-help-card">
          <p>Une question, un souci ou une idée ? Écris-nous, ou consulte les informations légales.</p>
          <LegalLinks className="profile-legal-links" onOpenContact={onOpenContact} onOpenLegal={onOpenLegal} />
        </div>
      );
    }

    return (
      <button
        type="button"
        className="btn btn-dark profile-full-action profile-admin-action"
        onClick={onOpenAdmin}
      >
        <Icon3D name="settings" size={24} /> Panneau Admin
      </button>
    );
  };


  return (
    <div className="wrap profile-screen">
      <div className="profile-hero profile-summary">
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
            <div className="xp-bar-fill" style={{ width: `${Math.round(lv.progress * 100)}%` }} />
          </div>
        </div>
      </div>

      <div className="stats-grid profile-stats-grid">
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

      <div className="profile-accordions">
        {sections.map((id) => {
          const open = section === id;
          return (
            <section
              key={id}
              ref={(el) => { sectionRefs.current[id] = el; }}
              className={`profile-accordion ${open ? 'open' : ''}`}
            >
              <button
                type="button"
                className="profile-accordion-toggle"
                aria-expanded={open}
                aria-controls={`profile-section-${id}`}
                onClick={() => openSection(id, false)}
              >
                <span className="profile-choice-icon" aria-hidden="true">{SECTION_META[id].icon}</span>
                <span className="profile-accordion-text">
                  <strong>{SECTION_META[id].name}</strong>
                  <small>{SECTION_META[id].detail}</small>
                </span>
                <span className={`profile-chevron ${open ? 'open' : ''}`} aria-hidden="true">▾</span>
              </button>
              {open && (
                <div id={`profile-section-${id}`} className="profile-accordion-body">
                  {sectionContent(id)}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
};
