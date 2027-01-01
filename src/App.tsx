import React, { useEffect, useRef, useState } from 'react';
import {
  AuthUser,
  CONFIG_REF,
  dbGet,
  dbOff,
  dbOn,
  dbRemove,
  dbSet,
  logoutUser,
  lsDel,
  lsGet,
  lsSet,
  onAuthStateChanged,
  hostPing,
  interludeCommentAction,
  roomComment,
  setOriginalAutoPaused,
  setOriginalVoiceEnabled,
  setOriginalVoiceStyle,
  setOriginalDrawIntervalSec,
  setLotoCardsPerPlayer,
  setEchelleThemePack,
  rematchRoom,
  ensureCurrentClient,
  reloadForClientUpdate,
  awardRoomRewards,
  setFavoriteBadges,
  buyAvatar,
  buyCosmetic,
  equipCosmetic,
  buyJoker,
  setRoomJokersEnabled,
  rerollPlaylist,
  changeRoomCategory,
  setRoomHostPlays,
  updateHostPresence,
  PlaylistCategoryWithCount,
  editAdminUser,
  ackGiftNotices,
  getActiveEvent,
  USERS_REF,
} from './lib/api';
import { AuthModal } from './components/AuthModal';
import { ContactModal } from './components/ContactModal';
import { LegalModal } from './components/LegalModal';
import type { LegalPage } from './lib/legal';
import { BACKGROUND_IMAGES, backgroundImageForEvent, type BackgroundKind } from './lib/assets3d';
import {
  AppConfig,
  GameType,
  Player,
  Question,
  Room,
  SessionData,
  UserProfile, isNumberGameType } from './types';
import {
  DESIGN_AVATARS,
  genCode,
  GAMES,
  levelFor,
  randAvatar,
  ts,
} from './lib/constants';
import { playSoundboardTrigger, preloadSoundboard, unlockSoundboard } from './lib/audio';
import { requestHostAudioUnlock } from './lib/audioSync';
import { BottomNav, TabType } from './components/BottomNav';
import { Confetti } from './components/Confetti';
import { Soundboard } from './components/Soundboard';
import { UserProfileModal } from './components/UserProfileModal';
import { AdminPlayerModal } from './components/AdminPlayerModal';
import { HostAudioPlayer } from './components/HostAudioPlayer';
import { OriginalNumberVoice } from './components/OriginalNumberVoice';

// Screens
import { HomeScreen } from './components/screens/HomeScreen';
import { GameEntryScreen, InviteJoinScreen } from './components/screens/GameEntryScreen';
import { LeaderboardScreen } from './components/screens/LeaderboardScreen';
import { FriendsScreen } from './components/screens/FriendsScreen';
import { ShopScreen } from './components/screens/ShopScreen';
import { ProfileScreen } from './components/screens/ProfileScreen';
import { SetupScreen } from './components/screens/SetupScreen';
import { HostLobbyScreen } from './components/screens/HostLobbyScreen';
import { PlayerLobbyScreen } from './components/screens/PlayerLobbyScreen';
import { HostGameScreen } from './components/screens/HostGameScreen';
import { PlayerGameScreen } from './components/screens/PlayerGameScreen';
import { InterludeScreen } from './components/screens/InterludeScreen';
import { FinalScoresScreen } from './components/screens/FinalScoresScreen';
import { AdminScreen } from './components/screens/AdminScreen';
import { PersistentTv } from './components/PersistentTv';
import { ArcadeGameScreen } from './components/screens/ArcadeGameScreen';
import { EchelleGameScreen } from './components/screens/EchelleGameScreen';
import { BingoGameScreen } from './components/screens/BingoGameScreen';
import { BoulierScreen } from './components/Boulier';
import { isArcadeType } from './lib/arcade';
import { survieMinPlayers } from './lib/survie';
import { storedLotoVoiceId, type LotoVoiceId } from './lib/lotoVoices';
import { buildInterludeContext, shouldShowInterlude } from './lib/interlude';
import { isBingoType } from './types';
import {
  normalizeReconnectSession,
  reconnectDecision,
  stampReconnectSession,
  type RoomLookup,
} from './lib/reconnect';
import { GameSessionBar } from './components/GameSessionBar';
import { MascotteHome, MascotteTransitionOverlay } from './components/Mascotte';
import { CountdownOverlay } from './components/CountdownOverlay';
import type { MascotteTransition } from './lib/mascotte';
import { EventThemeLayer, applyEventDocumentTheme } from './components/EventTheme';
import { EVENT_PREVIEW_KEY, EVENT_REFRESH_EVENT, type AppEvent } from './lib/events';
import {
  clearGuestName,
  normalizeGuestIdentity,
  withGuestName,
  type GuestIdentity,
} from './lib/guestIdentity';

export const App: React.FC = () => {
  // Auth state
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [guest, setGuest] = useState<GuestIdentity>(() =>
    normalizeGuestIdentity(null, () => 'p' + ts(), randAvatar),
  );

  // App Navigation
  const [currentTab, setCurrentTab] = useState<TabType>('home');
  const [screen, setScreen] = useState<string>('home');
  const [adminReturnTab, setAdminReturnTab] = useState<'home' | 'profile'>('home');
  // Anti-double génération d'interlude dans cet onglet (clé salle:manche -> ts)
  const interludeGenRef = useRef<Map<string, number>>(new Map());

  // Room state
  const [isMJ, setIsMJ] = useState<boolean>(false);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [player, setPlayer] = useState<Player | null>(null);
  const [gameType, setGameType] = useState<GameType>('blindtest');
  const [saveId, setSaveId] = useState<string | null>(null);
  const [tvParam] = useState<string | null>(() => new URLSearchParams(window.location.search).get('tv'));
  const [invitedCode] = useState(() => (new URLSearchParams(window.location.search).get('join') || '').toUpperCase());
  const [inviteDismissed, setInviteDismissed] = useState(false);
  const tvMode = tvParam !== null;
  const legacyTvRoomCode = tvParam && tvParam !== '1' && tvParam.length >= 5 ? tvParam.toUpperCase() : null;

  // Mise à jour du bundle : un onglet/PWA resté ouvert pendant un
  // déploiement garde l'ancien JavaScript en mémoire (incident
  // Survie sans musique). pwaInstall compare la version au retour au
  // premier plan et ne recharge que hors manche en cours : accueil,
  // salon ou scores. La TV se recharge aussi, elle se réappaire seule.
  useEffect(() => {
    const safe = tvMode || screen !== 'game' || !room
      || room.phase === 'lobby' || room.phase === 'scores';
    (window as any).__pizaClientSafeToReload = safe;
  }, [tvMode, screen, room]);

  // Session
  const [session, setSession] = useState<SessionData | null>(null);

  // Modals & FX
  const [confettiTrigger, setConfettiTrigger] = useState(0);
  // Mascotte vivante : transition résultats uniquement, non
  // bloquante. Aucune animation d'entrée dans les jeux.
  const [mascotteTransition, setMascotteTransition] = useState<MascotteTransition | null>(null);
  const mascotteScoresRef = useRef<string | null>(null);
  const [soundboardOpen, setSoundboardOpen] = useState(false);
  const [userProfileModalOpen, setUserProfileModalOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [legalModal, setLegalModal] = useState<LegalPage | null>(null);
  const [authVerifyToken] = useState<string | null>(() => new URLSearchParams(window.location.search).get('verifyEmailToken'));
  const [authResetToken] = useState<string | null>(() => new URLSearchParams(window.location.search).get('resetPasswordToken'));

  // Liens e-mail : ouvrir directement la modale, puis retirer le jeton
  // de l'adresse visible pour éviter de le recopier ou le partager.
  useEffect(() => {
    if (!authVerifyToken && !authResetToken) return;
    setAuthModalOpen(true);
    const url = new URL(window.location.href);
    url.searchParams.delete('verifyEmailToken');
    url.searchParams.delete('resetPasswordToken');
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
  }, [authVerifyToken, authResetToken]);
  const [adminPlayerModalOpen, setAdminPlayerModalOpen] = useState(false);
  const [editingPlayer, setEditingPlayer] = useState<UserProfile | null>(null);
  const [giftAckBusy, setGiftAckBusy] = useState(false);
  const [progressionToast, setProgressionToast] = useState<null | { earned: number; earnedStars: number; newBadges: string[]; rewards: string[]; level: number; levelName: string; previousLevel: number }>(null);
  // Toucher dans la salle : déverrouille le lecteur soundboard /
  // compte à rebours de ce téléphone, hôte comme joueur. Pas de
  // « once » : si un premier amorçage échoue, le geste suivant
  // réessaie ; une fois déverrouillé, l'appel ne fait rien, et il ne
  // coupe jamais un son réel déjà en cours. Le son diffusé par le
  // serveur est joué sur tous les téléphones en même temps (et TV).
  useEffect(() => {
    if (!roomCode || tvMode) return;
    preloadSoundboard();
    const unlock = () => { void unlockSoundboard(); };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [roomCode, tvMode]);
  const [activeEvent, setActiveEvent] = useState<AppEvent | null>(null);
  const [eventPreview, setEventPreview] = useState(false);

  // Événement actif récupéré à l'ouverture (app installée comprise),
  // puis revérifié régulièrement et au retour au premier plan :
  // bascule de date sans réinstallation ni redémarrage, partie en
  // cours intacte (seul le thème visuel suit).
  useEffect(() => {
    let cancelled = false;
    // Écran de chargement pleine page (index.html) : fondu vers
    // l'accueil dès l'événement connu, après un court minimum pour
    // profiter du logo animé. Filet de sécurité à 4 s dans index.html,
    // donc jamais bloquant si le serveur tarde.
    const splashStartedAt = Date.now();
    let splashHidden = false;
    const hideSplash = () => {
      if (splashHidden || tvMode) return;
      splashHidden = true;
      const wait = Math.max(0, 850 - (Date.now() - splashStartedAt));
      window.setTimeout(() => {
        (window as unknown as { __pizaHideSplash?: () => void }).__pizaHideSplash?.();
      }, wait);
    };
    const load = async () => {
      const preview = lsGet<AppEvent>(EVENT_PREVIEW_KEY);
      if (preview && typeof preview === 'object' && preview.id) {
        if (!cancelled) {
          setEventPreview(true);
          setActiveEvent(preview);
          applyEventDocumentTheme(preview, `preview-${preview.updatedAt || 0}`);
          hideSplash();
        }
        return;
      }
      const payload = await getActiveEvent();
      if (cancelled) return;
      if (!payload) {
        hideSplash();
        return;
      }
      setEventPreview(false);
      setActiveEvent(payload.event);
      applyEventDocumentTheme(payload.event, payload.assetVersion);
      hideSplash();
    };
    load();
    const interval = setInterval(load, 60000);
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    const onRefresh = () => { load(); };
    window.addEventListener(EVENT_REFRESH_EVENT, onRefresh);
    return () => {
      cancelled = true;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener(EVENT_REFRESH_EVENT, onRefresh);
    };
  }, []);

  // Reprise après déconnexion : l'appareil mémorise sa dernière partie
  // (code/rôle/identité/horodatage, aucun secret). Le jeton hôte reste
  // dans sa clé séparée.
  const rememberSession = (sess: SessionData) => {
    const stamped = stampReconnectSession(sess);
    lsSet('bt:session', stamped);
    setSession(stamped);
  };
  const forgetSession = () => {
    lsDel('bt:session');
    setSession(null);
  };

  // Au chargement : proposer la reprise si la partie existe encore
  // (vérification par son code, jamais par la liste des salles).
  useEffect(() => {
    const stored = normalizeReconnectSession(lsGet('bt:session'));
    if (!stored) {
      if (lsGet('bt:session')) lsDel('bt:session');
      return;
    }
    let cancelled = false;
    (async () => {
      let lookup: RoomLookup;
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(stored.code)}`);
        if (res.status === 404) lookup = { status: 'missing' };
        else if (!res.ok) lookup = { status: 'unknown' };
        else lookup = { status: 'found', room: await res.json() };
      } catch {
        lookup = { status: 'unknown' };
      }
      if (cancelled) return;
      const decision = reconnectDecision(stored, lookup);
      if (decision === 'offer') {
        // Horodater les anciennes sessions acceptées pour l'expiration.
        const stamped = stored.savedAt ? stored : stampReconnectSession(stored);
        if (!stored.savedAt) lsSet('bt:session', stamped);
        setSession(stamped);
      } else if (decision === 'clear') {
        lsDel('bt:session');
        setSession(null);
      }
      // 'keep' : erreur passagère, mémoire conservée sans proposition.
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // 1. Initialize guest identity. Les anciens pseudos locaux sans
  // provenance invité sont nettoyés : ils pouvaient venir d'un compte.
  useEffect(() => {
    const g = normalizeGuestIdentity(
      lsGet<Partial<GuestIdentity>>('bt:guest'),
      () => 'p' + ts() + Math.random().toString(36).slice(2, 6),
      randAvatar,
    );
    lsSet('bt:guest', g);
    setGuest(g);
  }, []);

  const rememberGuestName = (name: string) => {
    setGuest((current) => {
      const updated = withGuestName(current, name);
      lsSet('bt:guest', updated);
      return updated;
    });
  };

  // Mode TV persistant (?tv=1) ou ancien lien salle (?tv=CODE) :
  // PersistentTv gère appairage, attente et suivi automatique de l'hôte.

  // Présence de l'hôte : ping régulier, pause auto côté serveur si déconnexion
  useEffect(() => {
    if (!isMJ || !roomCode) return;
    hostPing(roomCode);
    const interval = setInterval(() => hostPing(roomCode), 4000);
    return () => clearInterval(interval);
  }, [isMJ, roomCode]);

  // Écran TV persistant : cet appareil signale sa partie d'hôte
  // courante. La TV appairée suit automatiquement les changements de
  // jeu, de partie, le retour à l'accueil et les nouvelles salles.
  const hasHostedRef = useRef(false);
  useEffect(() => {
    if (tvMode) return;
    const publish = () => {
      if (isMJ && roomCode) {
        hasHostedRef.current = true;
        void updateHostPresence(roomCode);
      } else if (hasHostedRef.current) {
        // Retour accueil / fin de partie depuis cet onglet : la TV repasse
        // en attente. Un simple onglet accueil ouvert à côté ne doit pas
        // effacer la partie publiée par l'onglet hôte.
        hasHostedRef.current = false;
        void updateHostPresence(null);
      }
    };
    publish();
    // Changement de salle publié immédiatement par l'effet ; ensuite
    // simple battement de présence toutes les 30 s.
    const interval = setInterval(publish, 30000);
    return () => clearInterval(interval);
  }, [tvMode, isMJ, roomCode]);

  // 2. Auth state listener
  useEffect(() => {
    const unsub = onAuthStateChanged(async (user) => {
      if (user) {
        setCurrentUser(user);
        // Le serveur est la source de vérité (profil + isAdmin)
        const existing = await dbGet<UserProfile>(`${USERS_REF}/${user.uid}`);
        if (existing) {
          existing.xp = existing.xp ?? 0;
          existing.stars = existing.stars ?? 0;
          existing.badges = existing.badges ?? [];
          setProfile(existing);
        } else {
          // Session locale sans profil serveur valide : repasser en invité
          setCurrentUser(null);
          setProfile(null);
        }
      } else {
        setCurrentUser(null);
        setProfile(null);
      }

    });

    return () => unsub();
  }, []);

  // Cadeaux admin : relire le profil serveur à l'ouverture avec la
  // session existante, au retour au premier plan et régulièrement
  // quand l'application est visible. Aucune reconnexion nécessaire :
  // le cadeau et sa notification arrivent dans le profil frais.
  useEffect(() => {
    if (!currentUser || tvMode) return undefined;
    let cancelled = false;
    const refreshProfile = async () => {
      if (document.visibilityState !== 'visible') return;
      const fresh = await dbGet<UserProfile>(`${USERS_REF}/${currentUser.uid}`);
      if (!cancelled && fresh && fresh.uid === currentUser.uid) {
        fresh.xp = fresh.xp ?? 0;
        fresh.stars = fresh.stars ?? 0;
        fresh.badges = fresh.badges ?? [];
        fresh.pendingGiftNotices = fresh.pendingGiftNotices ?? [];
        setProfile(fresh);
      }
    };
    void refreshProfile();
    const onVisible = () => { if (document.visibilityState === 'visible') void refreshProfile(); };
    const onFocus = () => { void refreshProfile(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onFocus);
    const interval = setInterval(() => { void refreshProfile(); }, 30000);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onFocus);
      clearInterval(interval);
    };
  }, [currentUser, tvMode]);

  const pendingGiftNotices = profile?.pendingGiftNotices || [];
  const showGiftNotices = !tvMode && !!currentUser && pendingGiftNotices.length > 0
    && !adminPlayerModalOpen && !authModalOpen
    && (screen !== 'game' || !room || room.phase === 'lobby' || room.phase === 'scores');
  const handleAckGiftNotices = async () => {
    if (giftAckBusy || !pendingGiftNotices.length) return;
    setGiftAckBusy(true);
    const updated = await ackGiftNotices(pendingGiftNotices.map((notice) => notice.id));
    setGiftAckBusy(false);
    if (updated) setProfile(updated);
    else if (profile) setProfile({ ...profile, pendingGiftNotices: [] });
  };

  const myIdentity = () => {
    if (currentUser && profile) {
      return {
        id: 'u' + currentUser.uid,
        name: profile.name,
        avatar: profile.avatar || 'avatar_rockstar',
        color: profile.color || '#F5C518',
        connected: true,
        lvl: levelFor(profile.xp, profile.progression?.levelFloor).icon,
        stars: profile.stars || 0,
        cosmetics: profile.equippedCosmetics,
      };
    }
    return {
      id: guest.id,
      name: guest.name || 'Invité',
      avatar: guest.avatar || 'avatar_rockstar',
      color: '#1A1A2E',
      connected: false,
      guest: true,
      stars: 0,
      cosmetics: undefined,
    };
  };

  const ensureName = (): boolean => {
    const idn = myIdentity();
    if (idn.connected) return true;
    if (idn.name && idn.name !== 'Invité') return true;
    const n = prompt('Choisis ton pseudo :', '');
    if (!n || !n.trim()) return false;
    rememberGuestName(n);
    return true;
  };

  const playerFromIdentity = (nameOverride?: string): Player => {
    const idn = myIdentity();
    return {
      id: idn.id,
      name: nameOverride || idn.name,
      avatar: idn.avatar,
      color: idn.color,
      guest: !idn.connected,
      lvl: idn.connected ? idn.lvl : '',
      cosmetics: idn.cosmetics,
    };
  };

  // 3. Room real-time watcher
  useEffect(() => {
    if (!roomCode) return;
    const ref = dbOn<Room>(`rooms/${roomCode}`, async (fresh) => {
      if (!fresh) return;

      setRoom(fresh);

      // Handle phase changes & interlude generation
      // Blind Test et les 4 bingos : commentaire IA entre les manches,
      // contexte adapté au jeu, un seul onglet hôte génère (verrou serveur).
      if (fresh.phase === 'interlude' && isMJ && !fresh.interludeComment?.comment) {
        const roundIdx = fresh.interludeRound !== undefined ? fresh.interludeRound : fresh.currentQ;
        const genKey = `${roomCode}:${roundIdx}`;
        const lastAttempt = interludeGenRef.current.get(genKey) || 0;
        // Réessai seulement après expiration du verrou serveur (30 s)
        if (Date.now() - lastAttempt > 32000) {
          interludeGenRef.current.set(genKey, Date.now());
          // Le serveur décide : IA si l'hôte est l'admin et le réglage
          // est activé, sinon banque de commentaires préenregistrés.
          const result = await roomComment(roomCode, 'interlude', roundIdx);
          if (!result?.comment) {
            const ctx = buildInterludeContext(fresh, roundIdx);
            const claimId = Math.random().toString(36).slice(2, 12);
            const granted = await interludeCommentAction(roomCode, 'claim', roundIdx, claimId);
            if (granted) {
              await interludeCommentAction(
                roomCode, 'publish', roundIdx, claimId,
                ctx.fallbackComment, ctx.fallbackEmoji
              );
            }
          }
        }
      }

      // Handle final scores & commentary
      if (fresh.phase === 'scores' && isMJ && !fresh.finalComments) {
        setConfettiTrigger(Date.now());
        const playersList = Object.values(fresh.players || {});
        // Même règle que l'interlude : IA réservée à l'hôte admin,
        // sinon banque préenregistrée, décidée par le serveur.
        const result = await roomComment(roomCode, 'final');

        const fbGlobal = [
          'Quelle soirée ! Les neurones ont chauffé 🔥',
          "Certains ont brillé, d'autres… ont participé 😅",
          'La famille unie dans la défaite… et la victoire ! 🎉',
        ];
        const fbPlayer = [
          '🏆 Champion incontesté !',
          '😤 Pas loin du podium…',
          '😅 Y a du boulot !',
          '🐢 La lenteur a ses charmes…',
        ];

        const globalComment = result?.globalComment || fbGlobal[Math.floor(Math.random() * fbGlobal.length)];
        const playerComments: Record<string, string> = {};
        const sorted = [...playersList].sort((a, b) => (fresh.scores?.[b.id] || 0) - (fresh.scores?.[a.id] || 0));
        sorted.forEach((p, i) => {
          playerComments[p.id] = result?.playerComments?.[p.id] || fbPlayer[Math.min(i, fbPlayer.length - 1)];
        });

        if (!result?.globalComment) {
          await dbSet(`rooms/${roomCode}/finalComments`, {
            globalComment,
            playerComments,
          });
        }
      }

      // Calculate XP on scores screen for connected user
      if (fresh.phase === 'scores') {
        setConfettiTrigger(Date.now());
        awardXP(fresh);
      }
    }, (notice) => {
      // Salle supprimée (admin ou hôte) : sortir proprement, effacer
      // la reprise mémorisée et informer le joueur, au lieu de rester
      // bloqué sur un écran figé.
      const closedBySelf = notice.reason === 'host' && isMJ;
      forgetSession();
      setRoomCode(null);
      setRoom(null);
      setIsMJ(false);
      setPlayer(null);
      setScreen('home');
      setCurrentTab('home');
      if (!closedBySelf) {
        alert(notice.message || 'Cette salle a été fermée.');
      }
    }, (trigger) => {
      // Soundboard diffusée à tous : ce téléphone joue une seule fois,
      // dédupliqué par identifiant dans le lecteur (voir lib/audio).
      if (trigger.protocol === 3) playSoundboardTrigger(trigger);
    });

    return () => {
      dbOff(ref);
    };
  }, [roomCode, isMJ]);

  // Award XP and badges on game end — calculés et attribués par le serveur,
  // le client ne fait qu'afficher le résultat.
  const awardXP = async (freshRoom: Room) => {
    if (!currentUser || !profile || !roomCode) return;
    const myId = 'u' + currentUser.uid;
    const key = `bt:xp:${roomCode}:${freshRoom.rematchCount || 0}`;
    if (lsGet(key)) return;
    const playersList = Object.values(freshRoom.players || {});
    if (!playersList.find((p) => p.id === myId)) return;

    const prevLvl = levelFor(profile.xp, profile.progression?.levelFloor).level;
    const result = await awardRoomRewards(roomCode);
    if (!result) return;
    lsSet(key, true);
    setProfile(result.profile);
    if (!result.awarded || (result.earned <= 0 && result.earnedStars <= 0)) return;

    const newLvl = levelFor(result.profile.xp, result.profile.progression?.levelFloor);
    setProgressionToast({
      earned: result.earned, earnedStars: result.earnedStars,
      newBadges: result.newBadges || [], rewards: result.rewards || [],
      level: result.level ?? newLvl.level, levelName: result.levelName ?? newLvl.name,
      previousLevel: result.previousLevel ?? prevLvl,
    });
  };

  // User Login / Signup
  const handleOpenLogin = () => {
    setAuthModalOpen(true);
  };

  const handleLogout = async () => {
    await logoutUser();
    setCurrentUser(null);
    setProfile(null);
    // Repartir en invité neutre : jamais le prénom du compte déconnecté.
    setGuest((current) => {
      const neutral = clearGuestName(current);
      lsSet('bt:guest', neutral);
      return neutral;
    });
    setCurrentTab('home');
    setScreen('home');
  };

  // Entrée dans un jeu : choix créer une salle ou rejoindre une
  // partie, directement, sans animation de transition.
  const handleOpenGame = (gType: GameType) => {
    setGameType(gType);
    setScreen('game-entry');
  };

  // Résultats : la mascotte présente le podium une fois par partie
  // terminée, sans retarder l'écran des scores déjà affiché dessous.
  useEffect(() => {
    if (tvMode || screen !== 'game' || !room || room.phase !== 'scores' || !roomCode) return;
    const key = `${roomCode}:${room.createdAt || ''}`;
    if (mascotteScoresRef.current === key) return;
    mascotteScoresRef.current = key;
    setMascotteTransition({ id: Date.now(), kind: 'results', label: 'Résultats' });
  }, [tvMode, screen, room, roomCode]);

  // Créer une salle : parcours de préparation actuel.
  const handleCreateRoom = () => {
    setSaveId(null);
    setScreen('setup');
  };

  // Launch Host Game
  const handleLaunchGame = async (
    title: string,
    questions: Question[],
    packId?: string,
    jokersEnabled: boolean = true,
    category?: PlaylistCategoryWithCount,
    hostPlaysChoice?: boolean,
    echelleThemePack?: string,
    survieDifficulty?: Room['survieDifficulty']
  ) => {
    if (!ensureName()) return;
    const def = GAMES[gameType] || GAMES.blindtest;
    const hostPlays = typeof hostPlaysChoice === 'boolean' ? hostPlaysChoice : def.hostPlays;
    const code = genCode();
    const idn = myIdentity();
    const hostPlayer = playerFromIdentity();

    const newRoom: Room = {
      title,
      gameType,
      hostPlays,
      hostId: idn.id,
      questions,
      phase: 'lobby',
      currentQ: 0,
      players: hostPlays ? { [idn.id]: hostPlayer } : {},
      answers: {},
      scores: {},
      musicStartedAt: null,
      createdAt: ts(),
      interludeComment: null,
      finalComments: null,
      packId: packId || undefined,
      categoryId: category?.id,
      categoryName: category?.name,
      jokersEnabled,
      ...(gameType === 'echelle_piza' ? { echelleThemePack: (echelleThemePack || 'famille') as Room['echelleThemePack'] } : {}),
      ...(gameType === 'blind_survie' ? { survieDifficulty: survieDifficulty || 'habitue' } : {}),
      ...(isNumberGameType(gameType) ? { lotoVoiceStyle: storedLotoVoiceId() } : {}),
    };

    await dbSet(`rooms/${code}`, newRoom);
    // Le serveur peut refuser (ex. pool bingo trop petit non complétable) :
    // on vérifie que la salle existe avant d'entrer dans le lobby.
    const created = await dbGet<Room>(`rooms/${code}`);
    if (!created) {
      alert(
        isBingoType(gameType)
          ? "Salle non créée : il faut assez de titres pour ce bingo. Génère une playlist de ce jeu, puis réessaie."
          : "Salle non créée, réessaie."
      );
      return;
    }
    // Si la création n'a pas retenu le réglage, on le pose explicitement.
    if (created.jokersEnabled !== jokersEnabled) {
      await setRoomJokersEnabled(code, jokersEnabled);
      created.jokersEnabled = jokersEnabled;
    }
    setIsMJ(true);
    setRoomCode(code);
    setRoom(created);
    if (hostPlays) setPlayer(hostPlayer);
    else setPlayer(null);

    const sess: SessionData = {
      role: 'mj',
      code,
      playerId: idn.id,
      hostPlays,
      saveId,
      title,
    };
    rememberSession(sess);
    setScreen('game');
  };

  const handleLaunchCategory = async (category: PlaylistCategoryWithCount, jokersEnabled: boolean = true, hostPlaysChoice?: boolean, survieDifficulty?: Room['survieDifficulty']) => {
    await handleLaunchGame(`${category.name} — ${GAMES[gameType].name}`, [], undefined, jokersEnabled, category, hostPlaysChoice, undefined, survieDifficulty);
  };

  // Réglage hôte dans le salon, avant le démarrage
  const handleToggleJokers = async (enabled: boolean): Promise<boolean> => {
    if (!roomCode) return false;
    const res: any = await setRoomJokersEnabled(roomCode, enabled);
    const ok = res === true || res?.ok === true || (res != null && res.ok !== false);
    if (ok) setRoom((prev) => (prev ? { ...prev, jokersEnabled: enabled } : prev));
    return ok;
  };

  const handleToggleHostPlays = async (enabled: boolean): Promise<boolean> => {
    if (!roomCode) return false;
    const updated = await setRoomHostPlays(roomCode, enabled, playerFromIdentity());
    if (!updated) return false;
    setRoom(updated);
    setPlayer(enabled ? (updated.players?.[myIdentity().id] || playerFromIdentity()) : null);
    if (session && session.code === roomCode) rememberSession({ ...session, hostPlays: enabled });
    return true;
  };

  const handleJokersChange = (jokers: any) => {
    setProfile((prev) => (prev ? { ...prev, jokers } : prev));
  };

  const handleRerollPlaylist = async () => {
    if (!roomCode) return;
    const updated = await rerollPlaylist(roomCode);
    if (updated) setRoom(updated);
    else alert('Impossible de relancer le tirage pour le moment.');
  };

  const handleChangeCategory = async (categoryId: string): Promise<boolean> => {
    if (!roomCode) return false;
    const result = await changeRoomCategory(roomCode, categoryId);
    if (result.room) {
      setRoom(result.room);
      return true;
    }
    alert(result.error || 'Impossible de changer de catégorie pour le moment.');
    return false;
  };

  // Join Room
  const handleJoinRoom = async (name: string, code: string) => {
    if (!currentUser || !profile) rememberGuestName(name);
    const r = await dbGet<Room>(`rooms/${code}`);
    if (!r) {
      alert('Salle introuvable. Vérifie le code !');
      return;
    }
    if (r.phase === 'scores') {
      setIsMJ(false);
      setRoomCode(code);
      setRoom(r);
      setPlayer(null);
      rememberSession({
        role: 'player',
        code,
        playerId: myIdentity().id,
        name,
        title: r.title,
      });
      setScreen('game');
      return;
    }

    const idn = myIdentity();
    const playerData: Player = {
      id: idn.id,
      name,
      avatar: idn.avatar,
      color: idn.color,
      guest: !idn.connected,
      lvl: idn.connected ? idn.lvl : '',
      cosmetics: idn.cosmetics,
    };

    await dbSet(`rooms/${code}/players/${idn.id}`, playerData);
    setIsMJ(false);
    setRoomCode(code);
    setGameType(r.gameType || 'blindtest');
    setPlayer(playerData);
    setRoom({ ...r, players: { ...(r.players || {}), [idn.id]: playerData } });

    const sess: SessionData = {
      role: 'player',
      code,
      playerId: idn.id,
      name,
      avatar: playerData.avatar,
      title: r.title,
    };
    rememberSession(sess);
    setScreen('game');
  };

  // Reconnection
  const handleReconnect = async () => {
    if (!session) return;
    const r = await dbGet<Room>(`rooms/${session.code}`);
    if (!r) {
      forgetSession();
      alert('Cette partie est déjà terminée.');
      return;
    }
    rememberSession(session);
    setRoomCode(session.code);
    setRoom(r);
    setGameType(r.gameType || 'blindtest');

    if (session.role === 'mj') {
      setIsMJ(true);
      setSaveId(session.saveId || null);
      if (r.hostPlays) {
        setPlayer(r.players?.[session.playerId || ''] || playerFromIdentity());
      } else {
        setPlayer(null);
      }
    } else {
      setIsMJ(false);
      const existing = r.players?.[session.playerId || ''];
      const isMyAccount =
        !!currentUser && !!profile && session.playerId === 'u' + currentUser.uid;
      const p: Player = isMyAccount
        ? { ...playerFromIdentity(), guest: false }
        : {
            id: session.playerId || 'p' + ts(),
            name: existing?.name || session.name || 'Joueur',
            avatar: existing?.avatar || session.avatar || '🎵',
            guest: existing?.guest,
            color: existing?.color,
            cosmetics: existing?.cosmetics,
          };
      setPlayer(p);
      // Reprise : réémettre l'instantané rafraîchit nom/avatar/halo/
      // cosmétiques côté serveur (le join conserve jokers et grille).
      if (session.playerId && (!existing || isMyAccount)) {
        await dbSet(`rooms/${session.code}/players/${session.playerId}`, p);
      }
    }
    setScreen('game');
  };

  const handleDismissReconnect = () => {
    forgetSession();
  };

  // Game Engine Actions
  const handleStartGame = async () => {
    if (!room || !roomCode) return;
    const playersList = Object.values(room.players || {});
    if(room.gameType==='echelle_piza'&&(playersList.length<3||playersList.length>10)){
      alert('Échelle Piza se joue de 3 à 10 joueurs. Invite encore la famille avec le QR code !');return;
    }
    if (room.gameType === 'blind_survie' && playersList.length < survieMinPlayers(room.survieDifficulty)) {
      alert('Blind Test Survie Débutant et Habitué se jouent à 3 joueurs minimum. Invite encore la famille avec le QR code !'); return;
    }
    if (!playersList.length) {
      alert("Attends qu'au moins un joueur rejoigne la salle !");
      return;
    }

    // Dans le geste même du tap Démarrer, avant tout await :
    // déverrouiller la voix du compte à rebours et amorcer en muet
    // le lecteur musical hôte. Le « cinq » part 1,5 s plus tard et
    // la musique à « partez », hors du geste : sans cet amorçage,
    // un navigateur mobile peut bloquer les deux lectures.
    preloadSoundboard({ immediate: true });
    void unlockSoundboard();
    requestHostAudioUnlock();

    // Bundle périmé (page gardée ouverte pendant un déploiement) :
    // ne jamais lancer une partie que ce code ne sait pas sonoriser.
    // On recharge pour récupérer la version à jour, salon conservé.
    if (!(await ensureCurrentClient())) {
      alert('Nouvelle version de Piza-House : je recharge la page, puis tu pourras relancer la partie.');
      reloadForClientUpdate();
      return;
    }

    const updated: Room = {
      ...room,
      phase: 'music',
      currentQ: 0,
      answers: {},
      scores: {},
      musicStartedAt: ts(),
    };
    const saved = await dbSet(`rooms/${roomCode}`, updated);
    // Le serveur ne lance pas la manche tout de suite : il pose le
    // compte à rebours cinq… partez (phase « countdown »), puis
    // démarre la partie à l'échéance. Ne jamais réappliquer `updated` :
    // c'est l'état de salon, sans l'échéance ni le premier numéro tiré
    // par le serveur au GO. Le serveur renvoie son état officiel ; à
    // défaut, la diffusion SSE fait foi.
    if (saved) setRoom(saved);
  };

  // Annulation du départ pendant le compte à rebours : retour au
  // salon pour tout le monde, la partie n'a pas commencé.
  const handleCancelCountdown = async () => {
    if (!roomCode || !isMJ) return;
    const saved = await dbSet(`rooms/${roomCode}/phase`, 'lobby');
    if (saved) setRoom(saved);
  };

  const handleQuitRoom = async () => {
    if (!confirm('Fermer la salle ?')) return;
    if (roomCode) {
      await dbRemove(`rooms/${roomCode}`);
    }
    forgetSession();
    setRoomCode(null);
    setRoom(null);
    setIsMJ(false);
    setPlayer(null);
    setScreen('home');
  };

  const handleStopRound = async () => {
    if (!roomCode) return;
    await dbSet(`rooms/${roomCode}/phase`, 'reveal');
  };

  // L'hôte peut arrêter la partie en cours, tous jeux : passage aux
  // scores finaux, joueurs informés par la diffusion de la salle et
  // récompenses calculées comme une fin anticipée existante.
  const handleHostEnd = async () => {
    if (!roomCode) return;
    const saved = await dbSet(`rooms/${roomCode}/phase`, 'scores');
    if (saved) setRoom(saved);
    else alert("L'arrêt n'a pas été accepté par le serveur, réessaie dans un instant.");
  };

  const handleStopGame = async () => {
    if (!roomCode || !isMJ || !room) return;
    if (room.phase === 'countdown') {
      if (!confirm('Annuler le départ et revenir au salon ?')) return;
      await handleCancelCountdown();
      return;
    }
    const complete = isNumberGameType(room.gameType)
      ? Object.values(room.bingo?.milestones || {}).some((m) => !!m.carton)
      : (room.phase === 'reveal' || room.phase === 'interlude')
        && room.currentQ + 1 >= room.questions.length;
    const message = complete
      ? 'Terminer la partie maintenant ? Tout le monde verra les scores finaux.'
      : 'Arrêter la partie maintenant ? Tout le monde verra les scores, mais la partie ne sera pas comptabilisée dans les badges de parties, victoires et événements. Les réponses et actions déjà réussies compteront.';
    if (!confirm(message)) return;
    await handleHostEnd();
  };

  // Joueur non hôte, salon ou partie : sortie locale uniquement, la
  // salle continue pour les autres, son score reste dedans et la
  // reprise mémorisée est effacée pour ne pas le ramener de force.
  const handleLeaveGame = () => {
    if (isMJ) return;
    const inLobby = room?.phase === 'lobby';
    if (!confirm(inLobby
      ? 'Quitter la salle ? Elle continuera pour les autres joueurs.'
      : 'Quitter la partie ? Elle continuera pour les autres joueurs.')) return;
    forgetSession();
    setRoomCode(null);
    setRoom(null);
    setIsMJ(false);
    setPlayer(null);
    setScreen('home');
    setCurrentTab('home');
  };

  // Bingo Original : pause / reprise du défilement automatique
  const handleToggleOriginalAuto = async () => {
    if (!room || !roomCode || !isNumberGameType(room.gameType)) return;
    await setOriginalAutoPaused(roomCode, !room.bingo?.autoPaused);
  };

  // Bingo Original : voix des numéros chez l'hôte et sur la TV
  const handleToggleOriginalVoice = async () => {
    if (!room || !roomCode || !isNumberGameType(room.gameType)) return;
    await setOriginalVoiceEnabled(roomCode, room.bingo?.voiceEnabled === false);
  };

  // Bibliothèque de voix : changement hôte au salon ou en pleine
  // partie, sans interrompre le tirage ; effet au prochain numéro,
  // TV synchronisée par la salle, dernier choix gardé sur l'appareil.
  const handleSetOriginalVoiceStyle = async (voiceStyle: LotoVoiceId): Promise<boolean> => {
    if (!room || !roomCode || !isNumberGameType(room.gameType)) return false;
    const previous = room.lotoVoiceStyle ?? room.bingo?.voiceStyle;
    setRoom((prev) => (prev ? {
      ...prev,
      lotoVoiceStyle: voiceStyle,
      bingo: prev.bingo ? { ...prev.bingo, voiceStyle } : prev.bingo,
    } : prev));
    const ok = await setOriginalVoiceStyle(roomCode, voiceStyle);
    if (!ok) {
      setRoom((prev) => (prev ? {
        ...prev,
        lotoVoiceStyle: previous,
        bingo: prev.bingo ? { ...prev.bingo, voiceStyle: previous } : prev.bingo,
      } : prev));
    }
    return ok;
  };

  // Bingo Original : cadence du défilement, réglable pendant la partie
  const handleSetOriginalSpeed = async (seconds: number) => {
    if (!room || !roomCode || !isNumberGameType(room.gameType)) return;
    await setOriginalDrawIntervalSec(roomCode, seconds);
  };

  // Loto multi-cartons : choix hôte dans le salon (1 à 4 par joueur)
  const handleSetLotoCards = async (count: number) => {
    if (!room || !roomCode || room.gameType !== 'loto_traditionnel' || room.phase !== 'lobby') return;
    await setLotoCardsPerPlayer(roomCode, count);
  };

  // Échelle Piza : pack de thèmes choisi par l'hôte dans le salon
  const handleSetEchelleThemePack = async (pack: string) => {
    if (!room || !roomCode || room.gameType !== 'echelle_piza' || room.phase !== 'lobby') return;
    const ok = await setEchelleThemePack(roomCode, pack);
    if (ok) setRoom((prev) => (prev ? { ...prev, echelleThemePack: pack as Room['echelleThemePack'] } : prev));
  };

  const handleNextRound = async () => {
    if (!room || !roomCode) return;
    const nextQ = room.currentQ + 1;
    const isLast = nextQ >= room.questions.length;
    // Survie terminée : dernier survivant désigné, direction podium.
    if (room.gameType === 'blind_survie' && room.survie?.finished) {
      await dbSet(`rooms/${roomCode}/phase`, 'scores');
      return;
    }
    if (isLast) {
      await dbSet(`rooms/${roomCode}/phase`, 'scores');
      return;
    }

    if(room.gameType==='echelle_piza'){
      const saved=await dbSet(`rooms/${roomCode}/phase`,'music'); if(saved)setRoom(saved); return;
    }
    // Bingo Original : défilement continu sans révélation ni interlude.
    // « Tirer maintenant » et la relance après arrêt d'étape passent
    // directement au numéro suivant (ou aux scores après carton plein).
    if (isNumberGameType(room.gameType)) {
      if (room.bingo?.stageStop && !room.bingo.stageStop.nextStage) {
        await dbSet(`rooms/${roomCode}/phase`, 'scores');
        return;
      }
      const updated: Room = { ...room, phase: 'music', currentQ: nextQ, musicStartedAt: ts() };
      const saved = await dbSet(`rooms/${roomCode}`, updated);
      // Ne jamais réappliquer `updated` : il contient encore l'ancien
      // numéro. Le serveur renvoie le numéro fraîchement tiré ; à défaut,
      // la diffusion SSE déjà reçue fait foi.
      if (saved) setRoom(saved);
      return;
    }

    const cfg = (await dbGet<AppConfig>(CONFIG_REF)) || {
      timer: 15,
      rounds: 10,
      interludeEnabled: true,
      interludeFreq: 3,
      finalEnabled: true,
    };
    // Interlude IA : Blind Test et bingos musicaux, au rythme du réglage
    // admin (toggle + fréquence, défaut 3, 1 = chaque manche), jamais
    // après la dernière manche. Anciens arcade toujours exclus.
    if (shouldShowInterlude({
      gameType: room.gameType,
      currentQ: room.currentQ,
      totalRounds: room.questions.length,
      enabled: cfg.interludeEnabled !== false,
      freq: cfg.interludeFreq || 3,
    })) {
      const updated: Room = {
        ...room,
        phase: 'interlude',
        interludeRound: room.currentQ,
        interludeComment: null,
      };
      await dbSet(`rooms/${roomCode}`, updated);
      setRoom(updated);
    } else {
      const updated: Room = {
        ...room,
        phase: 'music',
        currentQ: nextQ,
        musicStartedAt: ts(),
      };
      await dbSet(`rooms/${roomCode}`, updated);
      setRoom(updated);
    }
  };

  const handleInterludeContinue = async () => {
    if (!room || !roomCode) return;
    const nextQ = (room.interludeRound !== undefined ? room.interludeRound : room.currentQ) + 1;
    if (room.gameType === 'blind_survie' && room.survie?.finished) {
      await dbSet(`rooms/${roomCode}/phase`, 'scores');
      return;
    }
    if (nextQ >= room.questions.length) {
      await dbSet(`rooms/${roomCode}/phase`, 'scores');
      return;
    }
    const updated: Room = {
      ...room,
      phase: 'music',
      currentQ: nextQ,
      musicStartedAt: ts(),
    };
    await dbSet(`rooms/${roomCode}`, updated);
    setRoom(updated);
  };

  const handleAnswer = async (choiceIndex: number) => {
    if (!room || !roomCode || !player) return;
    if (room.pausedAt) return;
    if (room.answers?.[room.currentQ]?.[player.id]) return;
    // Seul le choix est envoyé : temps et points sont calculés par le serveur
    await dbSet(`rooms/${roomCode}/answers/${room.currentQ}/${player.id}`, {
      choice: choiceIndex,
    });
  };

  // Revanche en un tap : mêmes joueurs, questions mélangées, retour au lobby
  const handleRematch = async () => {
    if (!roomCode) return;
    const ok = await rematchRoom(roomCode);
    if (!ok) alert("Impossible de lancer la revanche.");
    else if (session && session.code === roomCode) rememberSession(session);
  };

  // Shop avatar purchase / equip — prix et solde vérifiés par le serveur
  const handleBuyAvatar = async (id: string) => {
    if (!currentUser || !profile) {
      setAuthModalOpen(true);
      return { ok: false, error: 'Connecte-toi pour accéder à la boutique.' };
    }
    if (!DESIGN_AVATARS[id]) return { ok: false, error: 'Avatar introuvable.' };
    const result = await buyAvatar(currentUser.uid, id);
    if (!result) {
      return { ok: false, error: 'Achat refusé : solde d’étoiles insuffisant ou erreur, réessaie.' };
    }
    setProfile(result.profile);
    if (result.purchased) setConfettiTrigger(Date.now());
    return { ok: true };
  };

  // Boutique style/jokers — prix, solde et propriété vérifiés par le serveur.
  // Le profil renvoyé fait foi ; sinon on le relit pour resynchroniser.
  const shopAction = async (
    action: () => Promise<any>,
    celebrate = false
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!currentUser || !profile) {
      setAuthModalOpen(true);
      return { ok: false, error: 'Connecte-toi pour accéder à la boutique.' };
    }
    try {
      const res: any = await action();
      if (res?.profile) setProfile(res.profile);
      else if (res?.uid) setProfile(res);
      if (!res || res.ok === false || (res.error && !res.profile)) {
        const fresh = await dbGet<UserProfile>(`${USERS_REF}/${currentUser.uid}`);
        if (fresh) setProfile(fresh);
        return {
          ok: false,
          error:
            res?.error ||
            res?.message ||
            'Refusé : solde d’étoiles insuffisant ou erreur, réessaie.',
        };
      }
      if (!res.profile && !res.uid) {
        const fresh = await dbGet<UserProfile>(`${USERS_REF}/${currentUser.uid}`);
        if (fresh) setProfile(fresh);
      }
      if (celebrate) setConfettiTrigger(Date.now());
      return { ok: true };
    } catch (e: any) {
      return {
        ok: false,
        error: e?.message || 'Ça n’a pas marché, réessaie dans un instant.',
      };
    }
  };

  const handleBuyCosmetic = (itemId: string) =>
    shopAction(() => buyCosmetic(currentUser!.uid, itemId), true);
  const handleEquipCosmetic = (kind: 'frame' | 'title' | 'stamp' | 'victory', itemId: string | null) =>
    shopAction(() => equipCosmetic(currentUser!.uid, kind, itemId));
  const handleBuyJoker = (jokerId: string) =>
    shopAction(() => buyJoker(currentUser!.uid, jokerId as any), true);

  // Admin save player : un seul appel atomique journalisé (avant/après),
  // avec les valeurs vues à l'ouverture pour refuser tout écrasement si le
  // joueur a changé entre-temps. Renommage confirmé dans la modale.
  const handleAdminSavePlayer = async (
    updated: UserProfile,
    options: { baseline: UserProfile; confirmName: string; reason: string }
  ): Promise<UserProfile> => {
    const nextName = updated.name.trim();
    if (!nextName) throw new Error('Le prénom du joueur ne peut pas être vide.');
    const result = await editAdminUser(updated.uid, {
      name: nextName,
      xp: updated.xp || 0,
      stars: updated.stars || 0,
      unlockedAvatars: updated.unlockedAvatars || [],
      badges: updated.badges || [],
      unlockedCosmetics: updated.unlockedCosmetics || [],
      jokers: updated.jokers || {},
      confirmName: options.confirmName,
      reason: options.reason,
      expected: {
        name: options.baseline.name,
        xp: options.baseline.xp || 0,
        stars: options.baseline.stars || 0,
        unlockedAvatars: options.baseline.unlockedAvatars || [],
        badges: options.baseline.badges || [],
        unlockedCosmetics: options.baseline.unlockedCosmetics || [],
        jokers: options.baseline.jokers || {},
      },
    });
    if (!result.ok) throw new Error(result.error || 'Enregistrement refusé par le serveur.');
    const saved = (result.data?.user || updated) as UserProfile;
    setEditingPlayer(saved);
    if (currentUser && saved.uid === currentUser.uid) setProfile(saved);
    return saved;
  };

  // Render content based on screen / tabs
  const renderCurrentScreen = () => {
    if (tvMode) {
      return <PersistentTv legacyRoomCode={legacyTvRoomCode} activeEvent={activeEvent} />;
    }
    // If inside an active game room
    if (screen === 'game' && room) {
      const pureMJ = isMJ && !room.hostPlays;

      // Salon, y compris pendant le compte à rebours de départ :
      // l'overlay 5, 4, 3, 2, 1, GO se pose par-dessus (voir plus bas).
      if (room.phase === 'lobby' || room.phase === 'countdown') {
        if (isMJ) {
          return (
            <HostLobbyScreen
              room={room}
              roomCode={roomCode!}
              onStartGame={handleStartGame}
              onQuitRoom={handleQuitRoom}
              onRerollPlaylist={handleRerollPlaylist}
              onChangeCategory={handleChangeCategory}
              onToggleJokers={handleToggleJokers}
              onToggleHostPlays={handleToggleHostPlays}
              onSetOriginalSpeed={handleSetOriginalSpeed}
              onSetLotoVoice={handleSetOriginalVoiceStyle}
              onSetLotoCards={handleSetLotoCards}
              onSetEchelleThemePack={handleSetEchelleThemePack}
              activeEvent={activeEvent}
            />
          );
        }
        return (
          <PlayerLobbyScreen
            room={room}
            player={player || playerFromIdentity()}
          />
        );
      }

      if (room.phase === 'music' || room.phase === 'reveal') {
        if(room.gameType==='echelle_piza'){
          return <EchelleGameScreen room={room} roomCode={roomCode!} player={player||playerFromIdentity()} isHost={isMJ} profile={profile} onJokersChange={handleJokersChange} onRoomUpdate={setRoom} onHostNext={handleNextRound} onHostEnd={handleHostEnd}/>;
        }
        if (isBingoType(room.gameType)) {
          return (
            <BingoGameScreen
              room={room}
              roomCode={roomCode!}
              player={player || playerFromIdentity()}
              isHost={isMJ}
              onHostReveal={handleStopRound}
              onHostNextRound={handleNextRound}
              onHostEnd={handleHostEnd}
              onHostToggleAuto={handleToggleOriginalAuto}
              onHostToggleVoice={handleToggleOriginalVoice}
              onHostSetVoiceStyle={handleSetOriginalVoiceStyle}
              onHostSetOriginalSpeed={handleSetOriginalSpeed}
              profile={profile}
              onJokersChange={handleJokersChange}
            />
          );
        }
        if (isArcadeType(room.gameType)) {
          return (
            <ArcadeGameScreen
              room={room}
              roomCode={roomCode!}
              player={player || playerFromIdentity()}
              isHostPlaying={isMJ}
              onHostReveal={handleStopRound}
              onHostNextRound={handleNextRound}
            />
          );
        }
        if (pureMJ) {
          return (
            <HostGameScreen
              room={room}
              roomCode={roomCode!}
              onStopRound={handleStopRound}
              onNextRound={handleNextRound}
            />
          );
        }
        return (
          <PlayerGameScreen
            room={room}
            roomCode={roomCode!}
            player={player || playerFromIdentity()}
            profile={profile}
            onJokersChange={handleJokersChange}
            isHostPlaying={isMJ && room.hostPlays}
            onAnswer={handleAnswer}
            onHostReveal={handleStopRound}
            onHostNextRound={handleNextRound}
            onOpenSoundboard={() => setSoundboardOpen(true)}
          />
        );
      }

      if (room.phase === 'interlude') {
        return (
          <InterludeScreen
            room={room}
            isHost={isMJ}
            onContinue={handleInterludeContinue}
          />
        );
      }

      if (room.phase === 'scores') {
        return (
          <FinalScoresScreen
            room={room}
            isHost={isMJ}
            progressionToast={progressionToast}
            onRestart={handleRematch}
            onHome={() => {
              forgetSession();
              setRoomCode(null);
              setRoom(null);
              setIsMJ(false);
              setPlayer(null);
              setScreen('home');
              setCurrentTab('home');
            }}
          />
        );
      }
    }

    // Entrée du jeu : deux pastilles créer / rejoindre.
    if (screen === 'game-entry') {
      return (
        <GameEntryScreen
          gameType={gameType}
          profile={profile}
          guestName={guest.name}
          onBack={() => {
            setScreen('home');
            setCurrentTab('home');
          }}
          onCreate={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onBoulier={() => setScreen('boulier')}
          activeEvent={activeEvent}
        />
      );
    }

    // Boulier seul : cartons papier, session légère sans joueurs.
    if (screen === 'boulier') {
      return <BoulierScreen onBack={() => setScreen('game-entry')} />;
    }

    // Lien d'invitation direct : entrée directe dans la salle invitée.
    if (screen === 'home' && currentTab === 'home' && invitedCode && !inviteDismissed) {
      return (
        <InviteJoinScreen
          profile={profile}
          guestName={guest.name}
          invitedCode={invitedCode}
          onBack={() => setInviteDismissed(true)}
          onJoinRoom={handleJoinRoom}
        />
      );
    }

    // Setup screen
    if (screen === 'setup') {
      return (
        <SetupScreen
          gameType={gameType}
          onBack={() => setScreen('game-entry')}
          onLaunchGame={handleLaunchGame}
          onLaunchCategory={handleLaunchCategory}
          activeEvent={activeEvent}
        />
      );
    }

    // Admin Screen (réservé au compte administrateur, vérifié côté serveur)
    if (screen === 'admin') {
      if (!profile?.isAdmin) {
        return null;
      }
      return (
        <AdminScreen
          currentProfile={profile}
          onBack={() => {
            setScreen('home');
            setCurrentTab(adminReturnTab);
          }}
          onEditPlayer={(p) => {
            setEditingPlayer(p);
            setAdminPlayerModalOpen(true);
          }}
        />
      );
    }

    // Main shell tabs
    switch (currentTab) {
      case 'leaderboard':
        return (
          <LeaderboardScreen
            currentUid={currentUser?.uid}
            onOpenLogin={handleOpenLogin}
          />
        );
      case 'friends':
        return <FriendsScreen />;
      case 'shop':
        return (
          <ShopScreen
            profile={profile}
            onOpenLogin={handleOpenLogin}
            onBuyAvatar={handleBuyAvatar}
            onBuyCosmetic={handleBuyCosmetic}
            onEquipCosmetic={handleEquipCosmetic}
            onBuyJoker={handleBuyJoker}
          />
        );
      case 'profile':
        return (
          <ProfileScreen
            profile={profile}
            onOpenLogin={handleOpenLogin}
            onOpenContact={() => setContactModalOpen(true)}
            onOpenLegal={(page) => setLegalModal(page)}
            onOpenEditProfile={() => setUserProfileModalOpen(true)}
            onOpenAdmin={() => {
              if (profile?.isAdmin) { setAdminReturnTab('profile'); setScreen('admin'); }
            }}
            onLogout={handleLogout}
            onOpenShop={() => setCurrentTab('shop')}
            onToggleFavoriteBadge={async (badgeId) => {
              if (!profile) return;
              const current = profile.progression?.favoriteBadges || [];
              const next = current.includes(badgeId)
                ? current.filter((id) => id !== badgeId)
                : [...current, badgeId].slice(-3);
              const updated = await setFavoriteBadges(profile.uid, next);
              if (updated) setProfile(updated);
            }}
          />
        );
      case 'home':
      default:
        return (
          <HomeScreen
            profile={profile}
            onOpenProfile={() => {
              if (profile) setCurrentTab('profile');
              else setUserProfileModalOpen(true);
            }}
            onOpenLogin={handleOpenLogin}
            onOpenContact={() => setContactModalOpen(true)}
            onOpenLegal={(page) => setLegalModal(page)}
            onOpenGame={handleOpenGame}
            onJoinRoom={handleJoinRoom}
            session={session}
            onReconnect={handleReconnect}
            onDismissReconnect={handleDismissReconnect}
            activeEvent={activeEvent}
          />
        );
    }
  };

  const isNavVisible = !tvMode && screen === 'home' && ['home', 'leaderboard', 'friends', 'shop', 'profile'].includes(currentTab);

  // Background selection: Menu screens vs. Specific in-game launched
  const isGameLaunched = screen === 'game' && !!room && ['countdown', 'music', 'round', 'reveal', 'interlude', 'scores'].includes(room.phase);
  const isLotoMultiLaunched = isGameLaunched && room?.gameType === 'loto_traditionnel' && (room.lotoCardsPerPlayer || room.bingo?.cardsPerPlayer || 1) > 1;
  const isPlayerLobby = screen === 'game' && !!room && room.phase === 'lobby' && !isMJ;
  const showGameSessionBar = !tvMode && screen === 'game' && !!room && !!roomCode && (isGameLaunched || isPlayerLobby);
  const canActInGameSession = !!room && (['countdown', 'music', 'round', 'reveal', 'interlude'].includes(room.phase) || isPlayerLobby);

  let currentBgKind: BackgroundKind = screen === 'boulier' ? 'quiz' : 'menu';
  if (isGameLaunched && room) {
    const activeType = room.gameType || gameType;
    if (activeType === 'blindtest') currentBgKind = 'blindtest';
    else if (activeType === 'quiz' || activeType==='echelle_piza' || isBingoType(activeType)) currentBgKind = 'quiz';
    else currentBgKind = 'arcade';
  }
  const currentBgImage = backgroundImageForEvent(currentBgKind, activeEvent);
  const fallbackBgImage = BACKGROUND_IMAGES[currentBgKind];

  return (
    <>
      {/* Background layer for all menu screens and specific game launched */}
      {!tvMode && <div
        className="app-bg-layer"
        style={{
          backgroundImage: `url(${currentBgImage}), url(${fallbackBgImage})`,
        }}
      />}

      {!tvMode && <EventThemeLayer event={activeEvent} preview={eventPreview} reducedParticles={isGameLaunched} particlesOff={isLotoMultiLaunched} onExitPreview={() => {
        lsDel(EVENT_PREVIEW_KEY);
        window.dispatchEvent(new CustomEvent(EVENT_REFRESH_EVENT));
      }} />}
      <Confetti trigger={confettiTrigger} />

      {/* Mascotte vivante : balade sur l'accueil et transition
          résultats, jamais bloquante pour les boutons. */}
      <MascotteHome
        active={!tvMode && screen === 'home' && currentTab === 'home' && !authModalOpen && !contactModalOpen && !legalModal && !userProfileModalOpen}
      />
      <MascotteTransitionOverlay
        transition={mascotteTransition}
        onDone={() => setMascotteTransition(null)}
      />

      {/* Compte à rebours de départ 5, 4, 3, 2, 1, GO avec son et
          mascotte, synchronisé téléphones et TV par l'échéance
          serveur. Non bloquant, annulation hôte retour salon. */}
      {!tvMode && screen === 'game' && room && (room.phase === 'countdown' || room.phase === 'music') && (
        <CountdownOverlay room={room} isHost={isMJ} onCancel={handleCancelCountdown} />
      )}

      {showGameSessionBar ? (
        <div className={`game-shell ${isLotoMultiLaunched ? 'loto-multi-shell' : ''}`}>
          <GameSessionBar
            roomCode={roomCode!}
            isHost={isMJ}
            canAct={canActInGameSession}
            leaveLabel={room?.phase === 'lobby' ? 'Quitter la salle' : 'Quitter la partie'}
            onStopGame={handleStopGame}
            onLeaveGame={handleLeaveGame}
          />
          {renderCurrentScreen()}
        </div>
      ) : renderCurrentScreen()}

      {/* Audio des jeux musicaux chez l'hôte et sur l'écran TV séparé :
          lecteur persistant préchargé dès le lobby. Chez l'hôte, le
          compteur est synchronisé sur la lecture ; sur la TV, un bouton
          La pastille son TV discrète débloque le son de l'appareil. */}
      {screen === 'game' && room && roomCode && isMJ && !tvMode && (
        <HostAudioPlayer room={room} roomCode={roomCode} />
      )}

      {/* Voix des numéros du Bingo Original : hôte et TV uniquement,
          préchargée dès le salon d'attente, jamais chez les joueurs */}
      {screen === 'game' && room && roomCode && isNumberGameType(room.gameType) && isMJ && !tvMode && (
        <OriginalNumberVoice room={room} roomCode={roomCode} />
      )}

      <BottomNav
        currentTab={currentTab}
        onChangeTab={(t) => {
          setScreen('home');
          setCurrentTab(t);
        }}
        isVisible={isNavVisible}
      />

      {/* Floating Soundboard Modal */}
      <Soundboard
        roomCode={roomCode}
        isOpen={soundboardOpen}
        onClose={() => setSoundboardOpen(false)}
      />

      {/* User Profile Modal */}
      <UserProfileModal
        isOpen={userProfileModalOpen}
        onClose={() => setUserProfileModalOpen(false)}
        user={currentUser}
        profile={profile}
        onProfileUpdated={(updated) => {
          setProfile(updated);
        }}
      />

      {/* Native Internal Auth Modal */}
      <AuthModal
        isOpen={authModalOpen}
        initialVerifyToken={authVerifyToken}
        initialResetToken={authResetToken}
        onClose={() => setAuthModalOpen(false)}
        onOpenContact={() => setContactModalOpen(true)}
        onOpenLegal={(page) => setLegalModal(page)}
        onSuccess={(updated) => {
          setProfile(updated);
        }}
      />

      <ContactModal
        isOpen={contactModalOpen}
        initialName={profile?.name || guest.name || ''}
        initialEmail={profile?.email || currentUser?.email || ''}
        onClose={() => setContactModalOpen(false)}
        onOpenLegal={(page) => setLegalModal(page)}
      />

      <LegalModal
        isOpen={legalModal !== null}
        initialPage={legalModal || 'mentions'}
        onClose={() => setLegalModal(null)}
        onOpenContact={() => { setLegalModal(null); setContactModalOpen(true); }}
      />

      {/* Cadeau admin reçu : affiché à l'ouverture, session existante */} 
      {showGiftNotices && (
        <div className="modal-overlay gift-notice-overlay" role="dialog" aria-modal="true" aria-label="Tu as reçu un cadeau">
          <div className="modal-box gift-notice-box max-w-[440px] p-5">
            <div className="gift-notice-icon" aria-hidden="true">🎁</div>
            <div className="modal-title text-center text-xl font-black">
              {pendingGiftNotices.length > 1 ? 'Tu as reçu des cadeaux !' : 'Tu as reçu un cadeau !'}
            </div>
            <div className="gift-notice-list">
              {pendingGiftNotices.map((notice) => (
                <div key={notice.id} className="gift-notice-item">
                  <strong>
                    {notice.type === 'joker' ? '🃏 ' : notice.type === 'stars' ? '⭐ ' : notice.type === 'avatar' ? '🎭 ' : '🎨 '}
                    {notice.detail}
                  </strong>
                  {notice.reason && <span>Motif : {notice.reason}</span>}
                </div>
              ))}
            </div>
            <p className="text-sm text-center opacity-80">
              C’est déjà ajouté à ton compte, tu peux l’utiliser tout de suite.
            </p>
            <button type="button" className="btn btn-primary w-full mt-3" disabled={giftAckBusy}
              onClick={() => void handleAckGiftNotices()}>
              {giftAckBusy ? 'Un instant…' : 'Super, merci !'}
            </button>
          </div>
        </div>
      )}

      {/* Admin Edit Player Modal */}
      {adminPlayerModalOpen && editingPlayer && (
        <AdminPlayerModal
          onClose={() => {
            setAdminPlayerModalOpen(false);
            setEditingPlayer(null);
          }}
          player={editingPlayer}
          onSave={handleAdminSavePlayer}
        />
      )}
    </>
  );
};
