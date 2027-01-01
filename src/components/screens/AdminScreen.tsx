import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppConfig, Room, UserProfile } from '../../types';
import {
  AdminDashboard,
  AdminTrash,
  CONFIG_REF,
  dbGet,
  dbSet,
  deleteRoomAdmin,
  deleteRoomsAdmin,
  deleteUserAdmin,
  getAdminDashboard,
  getAdminTrash,
  getShopCollections,
  giftJokersAdminUsers,
  purgeTrashPlaylist,
  purgeTrashUser,
  restoreTrashPlaylist,
  restoreTrashUser,
  setShopCollectionVisible,
  ShopCollectionState,
  USERS_REF,
} from '../../lib/api';
import { DESIGN_AVATARS, GAMES, levelFor } from '../../lib/constants';
import { isSeasonalAvatarId, isSeasonalCosmeticId, SHOP_COSMETICS, SHOP_JOKERS } from '../../lib/shop';
import {
  filterAndSortPlayers,
  isLikelyTestAccount,
  PLAYER_SORTS,
  PlayerSort,
  trashDaysLeft,
} from '../../lib/admin';
import { AvatarDisplay } from '../AvatarDisplay';
import { AiStudioPanel } from '../AiStudioPanel';
import { AdminPlaylistsPanel } from '../AdminPlaylistsPanel';
import { AdminHistoryPanel } from '../AdminHistoryPanel';
import { AdminTvPanel } from '../AdminTvPanel';
import { AdminEventsPanel } from '../AdminEventsPanel';
import { Icon3D } from '../Icon3D';
import { AdminAccordion } from '../AdminAccordion';
import { EVENT_REFRESH_EVENT } from '../../lib/events';

interface AdminScreenProps {
  currentProfile: UserProfile | null;
  onBack: () => void;
  onEditPlayer: (player: UserProfile) => void;
}

type AdminTab = 'dashboard' | 'events' | 'rooms' | 'profiles' | 'playlists' | 'shop' | 'history' | 'tv' | 'trash' | 'config';

const fmtDateTime = (at: number | null | undefined) =>
  at
    ? new Date(at).toLocaleString('fr-FR', {
        day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
      })
    : '—';

const fmtUptime = (sec: number) => {
  if (sec < 60) return `${sec} s`;
  if (sec < 3600) return `${Math.floor(sec / 60)} min`;
  if (sec < 86400) return `${Math.floor(sec / 3600)} h ${Math.floor((sec % 3600) / 60)} min`;
  return `${Math.floor(sec / 86400)} j ${Math.floor((sec % 86400) / 3600)} h`;
};

// Confirmation forte : taper le nom exact. Renvoie le nom tapé si exact.
function promptExactName(action: string, expected: string, extra = ''): string | null {
  const typed = prompt(
    `${action} « ${expected} » ?${extra}\n\nTape exactement ce nom pour confirmer :`
  );
  if (typed === null) return null;
  if (typed !== expected) {
    alert(`Confirmation refusée : tu as tapé « ${typed} » au lieu de « ${expected} ». Rien n'a été supprimé.`);
    return null;
  }
  return typed;
}

export const AdminScreen: React.FC<AdminScreenProps> = ({ currentProfile, onBack, onEditPlayer }) => {
  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [menuOpen, setMenuOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  const currentButtonRef = useRef<HTMLButtonElement>(null);
  const menuItemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState('');

  const [dashboard, setDashboard] = useState<AdminDashboard | null>(null);
  const [rooms, setRooms] = useState<{ code: string; room: Room }[]>([]);
  const [selectedRooms, setSelectedRooms] = useState<string[]>([]);
  const [profiles, setProfiles] = useState<UserProfile[]>([]);
  const [playerQuery, setPlayerQuery] = useState('');
  const [playerSort, setPlayerSort] = useState<PlayerSort>('xp-desc');
  const [playerFilter, setPlayerFilter] = useState<'all' | 'test' | 'real'>('all');
  const [selectedPlayers, setSelectedPlayers] = useState<string[]>([]);
  const [bulkGiftOpen, setBulkGiftOpen] = useState(false);
  const [bulkJokerId, setBulkJokerId] = useState(SHOP_JOKERS[0]?.id || '');
  const [bulkAmount, setBulkAmount] = useState(1);
  const [bulkReason, setBulkReason] = useState('');
  const [bulkConfirm, setBulkConfirm] = useState('');
  const [bulkMessage, setBulkMessage] = useState('');
  const [bulkError, setBulkError] = useState('');
  const [trash, setTrash] = useState<AdminTrash | null>(null);
  const [aiStatus, setAiStatus] = useState<AdminDashboard['ai'] | null>(null);
  const [shopCollections, setShopCollections] = useState<Record<string, ShopCollectionState> | null>(null);

  const [config, setConfig] = useState<AppConfig>({
    timer: 15,
    rounds: 10,
    interludeEnabled: true,
    interludeFreq: 3,
    finalEnabled: true,
    commentMode: 'ai',
  });

  const loadTabContent = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === 'dashboard') {
        setDashboard(await getAdminDashboard());
      } else if (tab === 'rooms') {
        const data = await dbGet<Record<string, Room>>('rooms');
        setRooms(
          data
            ? Object.entries(data)
                .sort((a, b) => (b[1].createdAt || 0) - (a[1].createdAt || 0))
                .map(([code, room]) => ({ code, room }))
            : []
        );
      } else if (tab === 'profiles') {
        const data = await dbGet<Record<string, UserProfile>>(USERS_REF);
        setProfiles(data ? Object.values(data) : []);
      } else if (tab === 'shop') {
        const shop = await getShopCollections();
        setShopCollections(shop.details);
      } else if (tab === 'trash') {
        setTrash(await getAdminTrash());
      } else if (tab === 'config') {
        const [cfg, dash] = await Promise.all([
          dbGet<AppConfig>(CONFIG_REF),
          getAdminDashboard(),
        ]);
        if (cfg) setConfig((prev) => ({ ...prev, ...cfg }));
        if (dash) setAiStatus(dash.ai);
      }
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    loadTabContent();
  }, [loadTabContent]);

  useEffect(() => {
    setSelectedRooms((prev) => prev.filter((code) => rooms.some((r) => r.code === code)));
  }, [rooms]);

  useEffect(() => {
    setSelectedPlayers((prev) => prev.filter((uid) => profiles.some((p) => p.uid === uid)));
  }, [profiles]);

  const visibleProfiles = useMemo(
    () => filterAndSortPlayers(profiles, playerQuery, playerSort).filter((profile) => {
      const testAccount = profile.isTestAccount ?? isLikelyTestAccount(profile);
      if (playerFilter === 'test') return testAccount;
      if (playerFilter === 'real') return !testAccount;
      return true;
    }),
    [profiles, playerQuery, playerSort, playerFilter]
  );

  const closeMenu = (restoreFocus = false) => {
    setMenuOpen(false);
    if (restoreFocus) currentButtonRef.current?.focus();
  };

  const chooseSection = (id: AdminTab) => {
    setTab(id);
    closeMenu(true);
  };

  // Menu déroulant de section : fermé au départ, tableau de bord
  // affiché par défaut, une seule section visible à la fois.
  // Fermeture à la sélection, au tap extérieur et à Échap.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      if (!pickerRef.current?.contains(event.target as Node)) closeMenu();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenu(true);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const onMenuKeyDown = (event: React.KeyboardEvent) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const items = menuItemRefs.current.filter(Boolean) as HTMLButtonElement[];
    if (!items.length) return;
    event.preventDefault();
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? items.length - 1
        : event.key === 'ArrowDown' ? (current + 1) % items.length
          : (current - 1 + items.length) % items.length;
    items[next]?.focus();
  };

  // Salles : confirmation simple en un tap, aucune saisie de code/nom
  // (demande Xavier du 23 décembre 2026). Le serveur exige toujours
  // le compte administrateur.
  const handleDeleteRoom = async (code: string, title: string, phase: string) => {
    const finished = phase === 'scores';
    const message = finished
      ? `Supprimer la salle terminée « ${title || 'Sans titre'} » (${code}) ?\n\nL’historique, les XP, étoiles, badges et stats déjà attribués sont conservés.`
      : `Supprimer la salle en cours « ${title || 'Sans titre'} » (${code}) ?\n\nLes joueurs présents seront informés et renvoyés à l’accueil. La partie ne sera pas comptabilisée comme terminée.`;
    if (!confirm(message)) return;
    setBusy(`room-${code}`);
    const r = await deleteRoomAdmin(code);
    setBusy('');
    if (!r.ok) alert(r.error || 'Suppression impossible.');
    loadTabContent();
  };

  const toggleRoomSelection = (code: string) => {
    setSelectedRooms((prev) => prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]);
  };

  const handleDeleteSelectedRooms = async () => {
    const selected = rooms.filter((r) => selectedRooms.includes(r.code));
    if (!selected.length) return;
    const ongoing = selected.filter((r) => r.room.phase !== 'scores').length;
    const finished = selected.length - ongoing;
    const message = `Supprimer ${selected.length} salle(s) sélectionnée(s) (${finished} terminée(s), ${ongoing} en cours) ?`
      + (ongoing ? '\n\nLes joueurs des salles en cours seront informés et renvoyés à l’accueil.' : '')
      + '\n\nHistorique, XP, étoiles, badges et stats déjà attribués sont conservés.';
    if (!confirm(message)) return;
    setBusy('rooms-selected');
    const r = await deleteRoomsAdmin({ codes: selected.map((room) => room.code) });
    setBusy('');
    if (!r.ok) alert(r.error || 'Suppression impossible.');
    else setSelectedRooms([]);
    loadTabContent();
  };

  const handlePurgeRooms = async () => {
    const finished = rooms.filter((r) => r.room.phase === 'scores');
    if (!finished.length) {
      alert('Aucune partie terminée.');
      return;
    }
    if (!confirm(
      `Nettoyer ${finished.length} partie(s) terminée(s) ?\n\nL’historique, les XP, étoiles, badges et stats déjà attribués sont conservés.`
    )) return;
    setBusy('rooms-finished');
    const r = await deleteRoomsAdmin({ finishedOnly: true });
    setBusy('');
    if (!r.ok) alert(r.error || 'Nettoyage impossible.');
    loadTabContent();
  };

  const togglePlayerSelection = (uid: string) => {
    setSelectedPlayers((prev) => prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]);
    setBulkMessage(''); setBulkError('');
  };

  const handleBulkGiftJokers = async () => {
    if (!selectedPlayers.length || bulkConfirm.trim() !== 'OFFRIR' || !bulkReason.trim()) return;
    setBusy('gift-jokers'); setBulkMessage(''); setBulkError('');
    const result = await giftJokersAdminUsers({
      uids: selectedPlayers, itemId: bulkJokerId, amount: bulkAmount,
      reason: bulkReason.trim(), confirmText: bulkConfirm.trim(),
    });
    setBusy('');
    if (!result.ok) { setBulkError(result.error || 'Cadeau groupé refusé.'); return; }
    const names = (result.data?.recipients || []).map((r: any) => r.name).join(', ');
    setBulkMessage(`Cadeau envoyé à ${result.data?.count || selectedPlayers.length} joueur(s) : ${names}. Chacun le verra à l’ouverture de l’application, sans se reconnecter.`);
    setSelectedPlayers([]); setBulkReason(''); setBulkConfirm('');
    loadTabContent();
  };

  const handleDeleteProfile = async (player: UserProfile) => {
    if (player.uid === currentProfile?.uid) {
      alert('Impossible de supprimer ton propre profil');
      return;
    }
    const typed = promptExactName(
      'Supprimer le joueur',
      player.name,
      '\nIl partira dans la corbeille 30 jours, restaurable depuis l’onglet Corbeille.'
    );
    if (!typed) return;
    const r = await deleteUserAdmin(player.uid, typed);
    if (!r.ok) alert(r.error || 'Suppression impossible.');
    loadTabContent();
  };

  const handleToggleConfig = async (key: 'interludeEnabled' | 'finalEnabled') => {
    const updated = { ...config, [key]: !config[key] };
    setConfig(updated);
    await dbSet(CONFIG_REF, updated);
  };

  const handleToggleCommentMode = async () => {
    const updated = {
      ...config,
      commentMode: config.commentMode === 'bank' ? ('ai' as const) : ('bank' as const),
    };
    setConfig(updated);
    await dbSet(CONFIG_REF, updated);
  };

  const handleUpdateFreq = async (delta: number) => {
    const newFreq = Math.min(5, Math.max(1, config.interludeFreq + delta));
    const updated = { ...config, interludeFreq: newFreq };
    setConfig(updated);
    await dbSet(CONFIG_REF, updated);
  };

  const applyShopCollections = (collections: Record<string, ShopCollectionState>) => {
    setShopCollections(collections);
    setDashboard((prev) => prev ? { ...prev, shopCollections: collections } : prev);
    // Même appareil : la boutique joueur relit l'état réel tout de suite.
    window.dispatchEvent(new CustomEvent(EVENT_REFRESH_EVENT));
  };

  const handleToggleShopCollection = async (slug: string) => {
    const current = shopCollections?.[slug];
    if (!current || busy) return;
    // L'interrupteur représente le forçage d'activation, pas la
    // visibilité automatique : éteint = retour au normal selon l'événement.
    const next = current.forced !== true;
    setBusy(`shop-${slug}`);
    const r = await setShopCollectionVisible(slug, next);
    setBusy('');
    if (!r.ok || !r.collections) {
      alert(r.error || 'Modification impossible.');
      loadTabContent();
      return;
    }
    // État réel renvoyé par le serveur, jamais un optimiste local :
    // forcée ici = visible et achetable côté joueur, même hors événement ;
    // désactivée ici = automatique, visible seulement si l'événement est actif.
    applyShopCollections(r.collections);
  };

  const trashAct = async (label: string, fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(label);
    const r = await fn();
    setBusy('');
    if (!r.ok) alert(r.error || 'Action impossible.');
    loadTabContent();
  };

  const phaseLabel = (p: string) =>
    p === 'lobby' ? '🕐 Lobby' : p === 'countdown' ? '🚦 Départ' : p === 'scores' ? '🏁 Terminée' : p === 'interlude' ? '🎙️ Interlude' : '🎵 En jeu';

  const sections: { id: AdminTab; name: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', name: 'Tableau de bord', icon: '📊' },
    { id: 'events', name: 'Événements', icon: '🎉' },
    { id: 'rooms', name: 'Salles', icon: '🗂️' },
    { id: 'profiles', name: 'Joueurs', icon: <Icon3D name="friends" size={24} /> },
    { id: 'playlists', name: 'Playlists', icon: '🎵' },
    { id: 'shop', name: 'Boutique', icon: <Icon3D name="shop" size={24} /> },
    { id: 'history', name: 'Historique', icon: '🏁' },
    { id: 'tv', name: 'Écrans TV', icon: '📺' },
    { id: 'trash', name: 'Corbeille', icon: '🗑️' },
    { id: 'config', name: 'Config', icon: <Icon3D name="settings" size={24} /> },
  ];
  const currentSection = sections.find((section) => section.id === tab) || sections[0];

  const shopFamilies = [
    {
      title: '🎭 Avatars',
      items: Object.values(DESIGN_AVATARS).map((item) => ({
        id: item.id, name: item.name, desc: item.desc, price: item.price, seasonal: isSeasonalAvatarId(item.id),
      })),
    },
    ...([
      ['frame', '🖼️ Cadres'],
      ['title', '🏷️ Titres'],
      ['stamp', '🟠 Tampons'],
      ['victory', '🎉 Effets de victoire'],
    ] as const).map(([kind, title]) => ({
      title,
      items: SHOP_COSMETICS.filter((item) => item.kind === kind).map((item) => ({
        id: item.id, name: `${item.icon} ${item.name}`, desc: item.desc, price: item.price, seasonal: isSeasonalCosmeticId(item.id),
      })),
    })),
    {
      title: '🃏 Jokers',
      items: SHOP_JOKERS.map((item) => ({
        id: item.id, name: `${item.icon} ${item.name}`, desc: item.desc, price: item.price, seasonal: false,
      })),
    },
  ];

  const statCard = (label: string, value: React.ReactNode, sub?: string) => (
    <div className="admin-stat-card" key={label}>
      <div className="admin-stat-value">{value}</div>
      <div className="admin-stat-label">{label}</div>
      {sub && <div className="admin-stat-sub">{sub}</div>}
    </div>
  );

  return (
    <div className="game-screen active overflow-y-auto bg-[var(--bg)]">
      <div className="admin-header">
        <button type="button" className="btn-back" onClick={onBack} aria-label="Retour">
          <Icon3D name="back" size={34} />
        </button>
        <Icon3D name="settings" size={40} />
        <div className="admin-header-info">
          <div className="admin-header-title">Panneau Admin</div>
          <div className="admin-header-sub">{currentProfile?.name} · Administrateur</div>
        </div>
      </div>

      <div className="admin-content">
        <div className="admin-picker" ref={pickerRef}>
          <button
            ref={currentButtonRef}
            type="button"
            className="admin-current"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-controls="admin-section-menu"
            aria-label={`Section actuelle : ${currentSection.name}. Changer de section`}
            onClick={() => setMenuOpen((open) => !open)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' && !menuOpen) {
                event.preventDefault();
                setMenuOpen(true);
                window.setTimeout(() => menuItemRefs.current[0]?.focus(), 0);
              }
            }}
          >
            <span className="admin-current-text">
              <span className="admin-current-kicker">Section actuelle</span>
              <span className="admin-current-name">
                <span className="admin-choice-icon" aria-hidden="true">{currentSection.icon}</span>
                {currentSection.name}
              </span>
            </span>
            <span className="admin-current-action">
              Changer <span className={`admin-chevron ${menuOpen ? 'open' : ''}`} aria-hidden="true">▾</span>
            </span>
          </button>

          {menuOpen && (
            <div
              id="admin-section-menu"
              className="admin-menu"
              role="menu"
              aria-label="Choisir une section admin"
              onKeyDown={onMenuKeyDown}
            >
              <div className="admin-menu-title">⚙️ Choisis ta section</div>
              <div className="admin-choice-grid">
                {sections.map((section, index) => (
                  <button
                    key={section.id}
                    ref={(el) => { menuItemRefs.current[index] = el; }}
                    type="button"
                    role="menuitemradio"
                    aria-checked={tab === section.id}
                    className={`admin-choice ${tab === section.id ? 'selected' : ''}`}
                    onClick={() => chooseSection(section.id)}
                  >
                    <span className="admin-choice-icon" aria-hidden="true">{section.icon}</span>
                    <span className="admin-choice-name">{section.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {loading && tab !== 'events' && tab !== 'playlists' && tab !== 'history' && tab !== 'tv' ? (
          <div className="spin-load"><span className="spin-icon">⏳</span></div>
        ) : tab === 'dashboard' ? (
          dashboard ? (
            <div>
              <div className="admin-section">
                <div className="admin-section-title">📊 Tableau de bord</div>
                <div className="admin-stat-grid">
                  {statCard('Comptes', dashboard.accounts.total, `${dashboard.accounts.admins} admin`)}
                  {statCard('Salles actives', dashboard.rooms.active, `${dashboard.rooms.total} au total · ${dashboard.rooms.finished} terminée(s)`)}
                  {statCard('Catégories', dashboard.library.categories, `${dashboard.library.visibleCategories} visible(s) · ${dashboard.library.hiddenCategories} masquée(s)`)}
                  {statCard('Playlists', dashboard.library.playlists, `${dashboard.library.tracks} titres`)}
                  {statCard('🗑️ Corbeille', dashboard.trash.users + dashboard.trash.playlists, `${dashboard.trash.users} joueur(s) · ${dashboard.trash.playlists} playlist(s)${dashboard.trash.expiringWithin7Days ? ` · ⚠️ ${dashboard.trash.expiringWithin7Days} expire(nt) sous 7 jours` : ''}`)}
                </div>
              </div>

              <div className="admin-accordions">
                <AdminAccordion icon="🎉" title="Bibliothèque des événements" detail="6 événements · catégories, playlists et titres">
                  <div className="admin-stat-grid">
                  {statCard('💘 Saint-Valentin', `${dashboard.library.saintValentin.playlists} playlists`, `${dashboard.library.saintValentin.categories} catégories (${dashboard.library.saintValentin.visibleCategories} visible(s)) · ${dashboard.library.saintValentin.tracks} titres`)}
                  {statCard('🐣 Pâques', `${dashboard.library.paques.playlists} playlists`, `${dashboard.library.paques.categories} catégories (${dashboard.library.paques.visibleCategories} visible(s)) · ${dashboard.library.paques.tracks} titres`)}
                  {statCard('🎃 Halloween', `${dashboard.library.halloween.playlists} playlists`, `${dashboard.library.halloween.categories} catégories (${dashboard.library.halloween.visibleCategories} visible(s)) · ${dashboard.library.halloween.tracks} titres`)}
                  {statCard('☀️ Été', `${dashboard.library.ete.playlists} playlists`, `${dashboard.library.ete.categories} catégories (${dashboard.library.ete.visibleCategories} visible(s)) · ${dashboard.library.ete.tracks} titres`)}
                  {statCard('🎂 Anniversaire', `${dashboard.library.anniversaire.playlists} playlists`, `${dashboard.library.anniversaire.categories} catégories (${dashboard.library.anniversaire.visibleCategories} visible(s)) · ${dashboard.library.anniversaire.tracks} titres`)}
                  {statCard('🎄 Noël', `${dashboard.library.noel.playlists} playlists`, `${dashboard.library.noel.categories} catégories (${dashboard.library.noel.visibleCategories} visible(s)) · ${dashboard.library.noel.tracks} titres`)}
                  </div>
                </AdminAccordion>


                <AdminAccordion icon="🎵" title="Bibliothèque par jeu" detail="8 jeux · catégories, playlists et titres">
                {dashboard.library.byGame.map((g) => (
                  <div key={g.gameType} className="a-item">
                    <div className="text-2xl">{GAMES[g.gameType].emoji}</div>
                    <div className="a-item-info">
                      <div className="a-item-name">{GAMES[g.gameType].name}</div>
                      <div className="a-item-meta">
                        {g.categories} catégories ({g.visibleCategories} visible(s)
                        {g.hiddenCategories ? `, ${g.hiddenCategories} masquée(s)` : ''}) ·{' '}
                        {g.playlists} playlists · {g.tracks} titres
                      </div>
                    </div>
                  </div>
                ))}
                </AdminAccordion>

                <AdminAccordion icon="🤖" title="Intelligence artificielle et collections" detail="Claude, Gemini et collections saisonnières">
                {(['claude', 'gemini'] as const).map((provider) => (
                  <div key={provider} className="a-item">
                    <div className="text-2xl">{provider === 'claude' ? '🟠' : '🔵'}</div>
                    <div className="a-item-info">
                      <div className="a-item-name">{provider === 'claude' ? 'Claude' : 'Gemini'}</div>
                      <div className="a-item-meta">
                        {dashboard.ai[provider].configured ? '✅ Configuré' : '⚠️ Non configuré'} · modèle par défaut {dashboard.ai[provider].model}
                      </div>
                    </div>
                  </div>
                ))}
                <div className="a-item">
                  <div className="text-2xl">🎄</div>
                  <div className="a-item-info">
                    <div className="a-item-name">Collection saisonnière Noël</div>
                    <div className="a-item-meta">
                      {dashboard.shopCollections.noel.visible
                        ? '👁️ Visible : nouveaux achats possibles'
                        : '🙈 Masquée : nouveaux achats refusés, objets possédés conservés'}
                    </div>
                  </div>
                </div>
                <div className="a-item"><div className="text-2xl">💘</div><div className="a-item-info"><div className="a-item-name">Collection saisonnière Saint-Valentin</div><div className="a-item-meta">{dashboard.shopCollections['saint-valentin'].visible ? '👁️ Visible : nouveaux achats possibles' : '🙈 Masquée : nouveaux achats refusés, objets possédés conservés'}</div></div></div>
                <div className="a-item"><div className="text-2xl">🐣</div><div className="a-item-info"><div className="a-item-name">Collection saisonnière Pâques</div><div className="a-item-meta">{dashboard.shopCollections.paques.visible ? '👁️ Visible : nouveaux achats possibles' : '🙈 Masquée : nouveaux achats refusés, objets possédés conservés'}</div></div></div>
                <div className="a-item"><div className="text-2xl">🎃</div><div className="a-item-info"><div className="a-item-name">Collection saisonnière Halloween</div><div className="a-item-meta">{dashboard.shopCollections.halloween.visible ? '👁️ Visible : nouveaux achats possibles' : '🙈 Masquée : nouveaux achats refusés, objets possédés conservés'}</div></div></div>
                <div className="a-item"><div className="text-2xl">☀️</div><div className="a-item-info"><div className="a-item-name">Collection saisonnière Été</div><div className="a-item-meta">{dashboard.shopCollections.ete.visible ? '👁️ Visible : nouveaux achats possibles' : '🙈 Masquée : nouveaux achats refusés, objets possédés conservés'}</div></div></div>
                <div className="a-item"><div className="text-2xl">🎂</div><div className="a-item-info"><div className="a-item-name">Collection saisonnière Anniversaire</div><div className="a-item-meta">{dashboard.shopCollections.anniversaire.visible ? '👁️ Visible : nouveaux achats possibles' : '🙈 Masquée : nouveaux achats refusés, objets possédés conservés'}</div></div></div>
                </AdminAccordion>

                <AdminAccordion icon="🩺" title="Santé et sauvegarde" detail="État du serveur et dernière sauvegarde">
                <div className="a-item">
                  <div className="text-2xl">💚</div>
                  <div className="a-item-info">
                    <div className="a-item-name">Serveur {dashboard.health.status === 'ok' ? 'en forme' : dashboard.health.status}</div>
                    <div className="a-item-meta">
                      Données lisibles · en marche depuis {fmtUptime(dashboard.health.uptimeSec)} · vérifié le {fmtDateTime(dashboard.health.checkedAt)}
                    </div>
                  </div>
                </div>
                <div className="a-item">
                  <div className="text-2xl">💾</div>
                  <div className="a-item-info">
                    <div className="a-item-name">Dernière sauvegarde</div>
                    <div className="a-item-meta">
                      {dashboard.backup.detected
                        ? fmtDateTime(dashboard.backup.at)
                        : 'Non détectable depuis l’application (dossier de sauvegarde non accessible au serveur).'}
                    </div>
                  </div>
                </div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={loadTabContent}>
                  🔄 Actualiser
                </button>
                </AdminAccordion>
              </div>
            </div>
          ) : (
            <div className="text-white/70 text-center py-5">
              Tableau de bord indisponible.
              <div><button type="button" className="btn btn-secondary btn-sm mt-3" onClick={loadTabContent}>Réessayer</button></div>
            </div>
          )
        ) : tab === 'events' ? (
          <AdminEventsPanel />
        ) : tab === 'rooms' ? (
          <div className="admin-section">
            <div className="admin-section-title">Salles ({rooms.length})</div>
            <div className="a-item-meta" style={{ marginBottom: 10 }}>
              Suppression en un tap après confirmation, sans code à taper. Coche plusieurs salles pour les supprimer ensemble.
            </div>
            {rooms.length === 0 ? (
              <div className="text-white/70 text-center py-5">Aucune salle</div>
            ) : (
              rooms.map(({ code, room }) => {
                const def = GAMES[room.gameType] || GAMES.blindtest;
                const selected = selectedRooms.includes(code);
                return (
                  <div key={code} className="a-item">
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => toggleRoomSelection(code)}
                      aria-label={`Sélectionner la salle ${code}`}
                      style={{ width: 22, height: 22, flex: '0 0 auto' }}
                    />
                    <div className="text-2xl">{def.emoji}</div>
                    <div className="a-item-info">
                      <div className="a-item-name">{room.title || 'Sans titre'} · {code}</div>
                      <div className="a-item-meta">
                        {def.name} · {phaseLabel(room.phase)} · {Object.keys(room.players || {}).length} joueur(s) · {(room.questions || []).length} manche(s)
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-icon"
                      disabled={busy === `room-${code}`}
                      onClick={() => handleDeleteRoom(code, room.title, room.phase)}
                      title={`Supprimer la salle ${code}`}
                      aria-label={`Supprimer la salle ${code}`}
                    >
                      🗑
                    </button>
                  </div>
                );
              })
            )}
            {rooms.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-2">
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={!selectedRooms.length || busy === 'rooms-selected'}
                  onClick={handleDeleteSelectedRooms}
                >
                  🗑 Supprimer la sélection ({selectedRooms.length})
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={busy === 'rooms-finished' || !rooms.some((r) => r.room.phase === 'scores')}
                  onClick={handlePurgeRooms}
                >
                  🧹 Nettoyer les parties terminées ({rooms.filter((r) => r.room.phase === 'scores').length})
                </button>
              </div>
            )}
          </div>
        ) : tab === 'playlists' ? (
          <AdminPlaylistsPanel />
        ) : tab === 'profiles' ? (
          <div className="admin-section">
            <div className="admin-section-title">
              Joueurs ({visibleProfiles.length}{visibleProfiles.length !== profiles.length ? ` / ${profiles.length}` : ''})
            </div>
            <div className="admin-search-row">
              <input
                className="inp mb-0"
                type="search"
                placeholder="🔎 Rechercher un joueur (nom ou e-mail)…"
                value={playerQuery}
                onChange={(e) => setPlayerQuery(e.target.value)}
                aria-label="Rechercher un joueur"
              />
              <select
                className="inp mb-0"
                value={playerSort}
                onChange={(e) => setPlayerSort(e.target.value as PlayerSort)}
                aria-label="Trier les joueurs"
              >
                {PLAYER_SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </div>
            <div className="flex flex-wrap gap-1.5 mt-3">
              {([
                ['all', 'Tous les comptes'],
                ['real', 'Comptes joueurs'],
                ['test', 'Comptes de test possibles'],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`admin-filter-chip ${playerFilter === id ? 'is-active' : ''}`}
                  onClick={() => setPlayerFilter(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="admin-gift-panel">
              <button type="button" className="admin-player-acc-head" aria-expanded={bulkGiftOpen}
                onClick={() => setBulkGiftOpen(!bulkGiftOpen)}>
                <span className="admin-player-acc-title">🃏 Offrir des jokers</span>
                <span className="admin-player-acc-summary">
                  {selectedPlayers.length ? `${selectedPlayers.length} sélectionné(s)` : 'Individuel ou groupé'}
                </span>
                <span aria-hidden="true">{bulkGiftOpen ? '▾' : '▸'}</span>
              </button>
              {bulkGiftOpen && (
                <div className="admin-player-acc-body admin-gift-body">
                  <p className="text-sm">
                    Pour une personne : Éditer → Offrir. Pour plusieurs personnes : coche les joueurs
                    dans la liste ci-dessous, puis confirme ici. Chacun verra son cadeau à l’ouverture
                    de l’application, sans avoir besoin de se reconnecter.
                  </p>
                  <div className="admin-player-grid2">
                    <button type="button" className="btn-sm btn-ghost"
                      onClick={() => setSelectedPlayers(Array.from(new Set([...selectedPlayers, ...visibleProfiles.map((p) => p.uid)])))}>
                      Tout sélectionner ({visibleProfiles.length})
                    </button>
                    <button type="button" className="btn-sm btn-ghost" disabled={!selectedPlayers.length}
                      onClick={() => setSelectedPlayers([])}>
                      Tout désélectionner
                    </button>
                  </div>
                  <div className="admin-gift-selected" aria-live="polite">
                    <strong>Sélectionner les joueurs :</strong>{' '}
                    {selectedPlayers.length
                      ? profiles.filter((p) => selectedPlayers.includes(p.uid)).map((p) => p.name).join(', ')
                      : 'aucun joueur coché pour le moment.'}
                  </div>
                  <label className="admin-label" htmlFor="bulk-gift-joker">Joker offert à chacun</label>
                  <select id="bulk-gift-joker" className="inp" value={bulkJokerId}
                    onChange={(e) => setBulkJokerId(e.target.value)}>
                    {SHOP_JOKERS.map((j) => <option key={j.id} value={j.id}>{j.icon} {j.name}</option>)}
                  </select>
                  <label className="admin-label" htmlFor="bulk-gift-amount">Quantité par personne</label>
                  <input id="bulk-gift-amount" type="number" min={1} max={20} className="inp"
                    value={bulkAmount} onChange={(e) => setBulkAmount(parseInt(e.target.value, 10) || 0)} />
                  <label className="admin-label" htmlFor="bulk-gift-reason">Motif</label>
                  <input id="bulk-gift-reason" className="inp" maxLength={240} value={bulkReason}
                    placeholder="Ex. cadeau après la soirée" onChange={(e) => setBulkReason(e.target.value)} />
                  <label className="admin-label" htmlFor="bulk-gift-confirm">Tape OFFRIR pour confirmer</label>
                  <input id="bulk-gift-confirm" className="inp" autoComplete="off" value={bulkConfirm}
                    onChange={(e) => setBulkConfirm(e.target.value)} />
                  {bulkError && <div className="admin-alert admin-alert-error">{bulkError}</div>}
                  {bulkMessage && <div className="admin-alert admin-alert-ok">{bulkMessage}</div>}
                  <button type="button" className="btn btn-primary w-full mt-3"
                    disabled={busy === 'gift-jokers' || !selectedPlayers.length || bulkConfirm.trim() !== 'OFFRIR' || !bulkReason.trim() || bulkAmount < 1 || bulkAmount > 20}
                    onClick={() => void handleBulkGiftJokers()}>
                    {busy === 'gift-jokers' ? 'Envoi…' : `Offrir à la sélection (${selectedPlayers.length})`}
                  </button>
                </div>
              )}
            </div>
            {visibleProfiles.length === 0 && (
              <div className="text-white/70 text-center py-5">Aucun joueur ne correspond à ces critères.</div>
            )}
            {visibleProfiles.map((p) => {
              const lv = levelFor(p.xp, p.progression?.levelFloor);
              return (
                <div key={p.uid} className="a-item">
                  <input type="checkbox" className="admin-player-select"
                    checked={selectedPlayers.includes(p.uid)}
                    onChange={() => togglePlayerSelection(p.uid)}
                    aria-label={`Sélectionner ${p.name} pour offrir des jokers`} />
                  <div className="rank-avatar"><AvatarDisplay player={p} size={40} /></div>
                  <div className="a-item-info">
                    <div className="a-item-name">
                      {p.name}{' '}
                      {p.isAdmin && <span className="text-[10px] bg-[var(--dark)] py-0.5 px-1.5 rounded-md">ADMIN</span>}
                      {(p.isTestAccount ?? isLikelyTestAccount(p)) && (
                        <span className="admin-badge is-warning ml-1">Test possible</span>
                      )}
                    </div>
                    <div className="a-item-meta">
                      {p.email ? `${p.email} · ` : ''}{lv.icon} {lv.name} · {p.xp || 0} XP · ⭐ {p.stars || 0} · 🎭 {(p.unlockedAvatars || []).length} · 🏆 {(p.badges || []).length}
                      <br />Parties jouées : {p.stats?.games || 0} · Dernière connexion : {p.lastLoginAt ? fmtDateTime(p.lastLoginAt) : 'inconnue'}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <button type="button" className="btn-sm btn-primary py-1.5 px-3 text-xs" onClick={() => onEditPlayer(p)}>
                      ✏️ Éditer
                    </button>
                    {!p.isAdmin && (
                      <button type="button" className="btn-icon" onClick={() => handleDeleteProfile(p)} title={`Supprimer ${p.name} (corbeille 30 jours)`}>
                        🗑
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : tab === 'shop' ? (
          <div>
            <div className="admin-section">
              <div className="admin-section-title">🛍️ Boutique</div>
              <p className="text-xs text-white/70 mb-3">
                Ces interrupteurs forcent l’activation d’une collection : activée ici, elle apparaît
                automatiquement dans la boutique joueur et devient achetable tout de suite, même hors
                événement ou pendant un autre événement. Désactivée ici, tout se remet normalement
                en automatique : elle n’apparaît que si son événement est actif.
              </p>
              {([
                ['noel', '🎄 Collection saisonnière Noël', 'Forcer l’activation de la collection Noël', 'Noël'],
                ['saint-valentin', '💘 Collection saisonnière Saint-Valentin', 'Forcer l’activation de la collection Saint-Valentin', 'Saint-Valentin'],
                ['paques', '🐣 Collection saisonnière Pâques', 'Forcer l’activation de la collection Pâques', 'Pâques'],
                ['halloween', '🎃 Collection saisonnière Halloween', 'Forcer l’activation de la collection Halloween', 'Halloween'],
                ['ete', '☀️ Collection saisonnière Été', 'Forcer l’activation de la collection Été', 'Été'],
                ['anniversaire', '🎂 Collection saisonnière Anniversaire', 'Forcer l’activation de la collection Anniversaire', 'Anniversaire'],
              ] as const).map(([slug, label, ariaLabel, shortName]) => {
                const state = shopCollections?.[slug];
                return (
                  <div key={slug} className="card dark py-1.5 px-3.5 mt-3">
                    <div className="config-row">
                      <div>
                        <div className="config-label">{label}</div>
                        <div className="config-sub">
                          {!state
                            ? 'État inconnu pour le moment.'
                            : state.forced === true
                              ? `Activation forcée ici : visible côté joueur même hors événement, les joueurs peuvent acheter les articles ${shortName}. Éteindre l’interrupteur remet l’automatique.`
                              : state.visible
                                ? `Automatique : visible côté joueur car l’événement est actif, les joueurs peuvent acheter les articles ${shortName}.`
                                : 'Automatique : masquée côté joueur car l’événement n’est pas actif ou sa boutique est coupée. Nouveaux achats refusés, articles déjà achetés ou équipés conservés.'}
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={state?.forced === true}
                        aria-label={ariaLabel}
                        disabled={!state || !!busy}
                        className={`cfg-toggle ${state?.forced === true ? 'on' : ''}`}
                        onClick={() => handleToggleShopCollection(slug)}
                      />
                    </div>
                  </div>
                );
              })}
              <p className="text-xs text-white/70 mt-3">Catalogue et prix en lecture seule. Les articles saisonniers sont signalés.</p>
            </div>

            <div className="admin-accordions">
            {shopFamilies.map((family) => (
              <AdminAccordion key={family.title} title={`${family.title} (${family.items.length})`} detail="Catalogue et prix en lecture seule">
                {family.items.map((item) => (
                  <div key={item.id} className="a-item">
                    <div className="a-item-info">
                      <div className="a-item-name">
                        {item.name}{' '}
                        {item.seasonal && <span className="text-[10px] bg-[var(--dark)] py-0.5 px-1.5 rounded-md">Saisonnière</span>}
                      </div>
                      <div className="a-item-meta">{item.desc}</div>
                    </div>
                    <div className="font-black whitespace-nowrap">{item.price} ⭐</div>
                  </div>
                ))}
              </AdminAccordion>
            ))}
            </div>
          </div>
        ) : tab === 'history' ? (
          <AdminHistoryPanel />
        ) : tab === 'tv' ? (
          <AdminTvPanel />
        ) : tab === 'trash' ? (
          <div>
            <div className="admin-section">
              <div className="admin-section-title">🗑️ Corbeille — restauration pendant 30 jours</div>
              <p className="text-xs text-white/70 mb-3">
                Joueurs et playlists supprimés restent restaurables 30 jours, puis sont purgés
                définitivement. La purge manuelle demande de taper le nom exact.
              </p>
              {!trash || (trash.users.length === 0 && trash.playlists.length === 0) ? (
                <div className="text-white/70 text-center py-5">Corbeille vide 🎉</div>
              ) : (
                <>
                  {trash.users.map((u) => (
                    <div key={u.uid} className="a-item">
                      <div className="text-2xl">👤</div>
                      <div className="a-item-info">
                        <div className="a-item-name">{u.name}</div>
                        <div className="a-item-meta">
                          {u.email} · {u.xp} XP · ⭐ {u.stars} · supprimé le {fmtDateTime(u.deletedAt)} ·{' '}
                          {trashDaysLeft(u.expiresAt)} jour(s) restant(s)
                        </div>
                        <div className="pack-actions">
                          <button type="button" className="btn btn-secondary btn-sm" disabled={!!busy}
                            onClick={() => trashAct('restore-user', () => restoreTrashUser(u.uid))}>
                            ↩️ Restaurer
                          </button>
                          <button type="button" className="btn btn-danger btn-sm" disabled={!!busy}
                            onClick={() => {
                              const typed = promptExactName('Purger définitivement le joueur', u.name, '\nCette purge est irréversible.');
                              if (typed) trashAct('purge-user', () => purgeTrashUser(u.uid, typed));
                            }}>
                            Purger définitivement
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                  {trash.playlists.map((pl) => (
                    <div key={pl.id} className="a-item">
                      <div className="text-2xl">🎵</div>
                      <div className="a-item-info">
                        <div className="a-item-name">{pl.title}</div>
                        <div className="a-item-meta">
                          {GAMES[pl.gameType as keyof typeof GAMES]?.name || pl.gameType}
                          {pl.categoryName ? ` · catégorie d’origine « ${pl.categoryName} »` : ''} · {pl.count} titres ·{' '}
                          supprimée le {fmtDateTime(pl.deletedAt)} · {trashDaysLeft(pl.expiresAt)} jour(s) restant(s)
                        </div>
                        <div className="pack-actions">
                          <button type="button" className="btn btn-secondary btn-sm" disabled={!!busy}
                            onClick={() => trashAct('restore-playlist', () => restoreTrashPlaylist(pl.id))}>
                            ↩️ Restaurer
                          </button>
                          <button type="button" className="btn btn-danger btn-sm" disabled={!!busy}
                            onClick={() => {
                              const typed = promptExactName('Purger définitivement la playlist', pl.title, '\nCette purge est irréversible.');
                              if (typed) trashAct('purge-playlist', () => purgeTrashPlaylist(pl.id, typed));
                            }}>
                            Purger définitivement
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>
        ) : (
          <div>
            <div className="admin-section">
              <div className="admin-section-title">🤖 État de l’IA</div>
              <div className="card dark py-1.5 px-3.5">
                {(['claude', 'gemini'] as const).map((provider) => (
                  <div key={provider} className="config-row">
                    <div>
                      <div className="config-label">{provider === 'claude' ? '🟠 Claude' : '🔵 Gemini'}</div>
                      <div className="config-sub">
                        {aiStatus
                          ? `${aiStatus[provider].configured ? '✅ Configuré' : '⚠️ Non configuré (clé absente du serveur)'} · modèle par défaut ${aiStatus[provider].model}`
                          : 'État inconnu pour le moment.'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="admin-section">
              <div className="admin-section-title">Paramètres</div>
              <div className="card dark py-1.5 px-3.5">
                <div className="config-row">
                  <div>
                    <div className="config-label">Commentaires interlude</div>
                    <div className="config-sub">Xav commente entre les manches (Blind Test et bingos)</div>
                  </div>
                  <div onClick={() => handleToggleConfig('interludeEnabled')}>
                    <div className={`cfg-toggle ${config.interludeEnabled ? 'on' : ''}`} />
                  </div>
                </div>

                <div
                  className="config-row"
                  style={{
                    opacity: config.interludeEnabled ? 1 : 0.4,
                    pointerEvents: config.interludeEnabled ? 'auto' : 'none',
                  }}
                >
                  <div>
                    <div className="config-label">Fréquence interlude</div>
                    <div className="config-sub">Toutes les N manches (1 = chaque manche)</div>
                  </div>
                  <div className="config-val">
                    <button type="button" className="config-btn" onClick={() => handleUpdateFreq(-1)}>−</button>
                    <span>{config.interludeFreq}</span>
                    <button type="button" className="config-btn" onClick={() => handleUpdateFreq(1)}>+</button>
                  </div>
                </div>

                <div className="config-row">
                  <div>
                    <div className="config-label">🤖 Commentaires IA (admin)</div>
                    <div className="config-sub">
                      {config.commentMode === 'bank'
                        ? 'Désactivé : commentaires préenregistrés pour tout le monde'
                        : 'Activé : IA quand tu héberges, préenregistrés sinon'}
                    </div>
                  </div>
                  <div onClick={handleToggleCommentMode}>
                    <div className={`cfg-toggle ${config.commentMode !== 'bank' ? 'on' : ''}`} />
                  </div>
                </div>

                <div className="config-row">
                  <div>
                    <div className="config-label">Commentaires scores finaux</div>
                    <div className="config-sub">Xav analyse le podium</div>
                  </div>
                  <div onClick={() => handleToggleConfig('finalEnabled')}>
                    <div className={`cfg-toggle ${config.finalEnabled ? 'on' : ''}`} />
                  </div>
                </div>
              </div>
            </div>

            <div className="admin-accordions">
              <AdminAccordion icon="🎛️" title="Studio IA" detail="Prompts et réglages par jeu">
                <AiStudioPanel />
              </AdminAccordion>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
