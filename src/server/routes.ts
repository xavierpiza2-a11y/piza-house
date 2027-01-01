import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import {
  DATA_DIR,
  deleteRoom,
  deleteSavedGame,
  deleteUser,
  ensurePlaylistCategoriesMigrated,
  mutatePlaylistCategoryState,
  getAllRooms,
  getAllSavedGames,
  getAllUsers,
  getAppConfig,
  getRoom,
  getUser,
  mutateSavedGame,
  mutateBoulierState,
  mutateTvState,
  mutateUser,
  peekAllSavedGames,
  mutateAllUsers,
  saveAppConfig,
  saveRoom,
  saveSavedGame,
  saveUser,
  updateRoom,
  getAdminState,
  lastBackupAt,
  mutateAdminState,
  purgeExpiredTrash,
} from './db';
import { addSseClient, broadcastToRoom, roomRealtimeVersion, roomSnapshot, sanitizeRoom } from './sse';
import { SOUNDBOARD_PROTOCOL, soundboardGate } from './soundboard';
import {
  autoPairTvFromPresence,
  claimTvPairing,
  claimTvPairingById,
  collectTvToken,
  createTvPairing,
  getTvHostStatus,
  listAdminTvScreens,
  normalizeTvPairingState,
  resolveTvState,
  revokeAllTvScreens,
  revokeTvPairingById,
  revokeTvSessionById,
  revokeTvSessionsForPresence,
  setTvListenEnabled,
  touchTvSession,
  tvListenEnabledForPresence,
  updateHostBoulierPresence,
  updateHostPresence as updateTvHostPresence,
} from './tvPairing';
import {
  advanceBoulierAuto,
  applyBoulierAction,
  authorizeBoulierController,
  closeBoulierSession,
  findBoulierSession,
  normalizeBoulierState,
  openBoulierSession,
  publicBoulierState,
  type BoulierAction,
  type BoulierSessionRecord,
} from './boulier';
import {
  AuthedRequest,
  clientIp,
  getSessionSecret,
  hashPassword,
  makeAuthMiddleware,
  rateLimit,
  requireAdmin,
  requireAuth,
  safeEqualString,
  signSessionToken,
  verifyPassword,
} from './auth';
import { isBingoType, isNumberGameType, isPlaylistGameType, normalizeGameType, GiftNotice, Player, PlaylistCategory, PlaylistGameType, Question, Room, SavedGame, UserProfile } from '../types';
import {
  cleanEquippedCosmetics,
  cleanJokerInventory,
  cleanJokersUsed,
  MAX_JOKERS_PER_GAME,
  cleanUnlockedCosmetics,
  cosmeticById,
  defaultJokerInventory,
  isCosmeticKind,
  isJokerId,
  collectionSlugForAvatarId,
  collectionSlugForCosmeticId,
  isSeasonalAvatarId,
  isSeasonalCosmeticId,
  jokerById,
  SHOP_COSMETICS,
} from '../lib/shop';
import {
  BADGE_BY_ID, LEVEL_REWARDS, cleanCount as cleanProgressCount, cleanProgression,
  evaluateBadges, levelForXp30, type MetricBag,
} from '../lib/progression';
import { ARCADE_ROUNDS, isArcadeType } from '../lib/arcade';
import { BINGO_PRESETS, dedupePool } from '../lib/bingo';
import { normalizeLotoVoiceId } from '../lib/lotoVoices';
import { completionCandidates, duplicatePackCopy, packMatchesRoomGame, packsForFolder } from '../lib/playlists';
import {
  categoryCounts,
  categoryMoveImbalanceWarning,
  isCategoryVisible,
  categorySlug,
  isSeasonalCategory,
  mixNumberForTitle,
  mixTitle,
  nextMixTitle,
  pickRandomPlaylist,
  validatePlaylistNaming,
} from '../lib/categories';
import {
  AppEvent,
  areEventCategoriesOpen,
  eventAssetVersion,
  eventStatus,
  SEASONAL_SHOP_COLLECTION_SLUGS,
  shopCollectionState,
  normalizeEvent,
  resolveActiveEvent,
} from '../lib/events';
import {
  AdminTrackMetadata,
  buildAdminQualityIssues,
  deezerTrackIdFromUrl,
  historyEntryFromRoom,
  isLikelyTestAccount,
  playlistSummary,
  TRASH_RETENTION_MS,
} from '../lib/admin';
import { AiError, aiProviderStatus, callAiProvider } from './ai';
import { buildContactEmail, buildPasswordResetEmail, buildVerificationEmail, sendMail } from './mail';
import { echelleLobbyRounds, initEchelleRoom, launchEchelleRound, nextEchelleRound, recommendedEchelleModes, setEchelleThemePack, submitEchelleRanking, syncEchelleLobbyRounds, updateEchelleAssignments } from '../lib/echelle';
import { LEGAL_VERSION } from '../lib/legal';
import {
  buildCommentPrompt,
  defaultProviderChoice,
  isStudioGameType,
  normalizeStudioConfig,
} from '../lib/aiStudio';
import { buildInterludeContext } from '../lib/interlude';
import { applyAudioStarted, audioSyncPending, effectiveMusicStartedAt, isMusicalGameType } from '../lib/audioSync';
import { COUNTDOWN_LEAD_MS, COUNTDOWN_TOTAL_MS } from '../lib/countdown';
import {
  applySurvieReveal, initSurvieState, isSurvieDifficulty, survieAllAliveAnswered,
  survieAliveIds, survieMinPlayers, SURVIE_REVEAL_FLASH_MS,
} from '../lib/survie';
import { pickSurviePlaylist, survieCategoriesPayload, survieThemeByCategoryId } from './surviePlaylists';
import { CLIENT_ASSET_HEADER, CLIENT_OUTDATED_CODE, isClientOutdated } from '../lib/clientVersion';
import { currentServerClientAsset } from './clientVersion';
import { playableSwapIndex } from '../lib/playableQuestion';
import { CommentSituation, loadCommentBank, pickBankComment } from './comments';
import {
  activateJoker,
  advanceBingoDraw,
  advanceOriginalAuto,
  ANSWER_GRACE_SEC,
  applyBingoReveal,
  resumeOriginalStage,
  awardBingoChallenge,
  claimInterludeComment,
  computePoints,
  ensureBingoGrid,
  initBingoState,
  markRoomFinished,
  markShieldProtection,
  pendingTimeExtensionUntil,
  privateJokerState,
  publishInterludeComment,
  recordBingoTap,
  resetRoomShopState,
  roomFinish,
  roomProgress,
  roundDeadline,
  setOriginalAutoPaused,
  setLotoCardsPerPlayer,
  setOriginalDrawIntervalSec,
  shieldProtectedRound,
  shiftTimeBonuses,
  validateArcadeEvent,
} from './game';

// Modes retirés de la création (remplacés par les bingos) : les anciennes
// salles/parties restent lisibles, mais on ne peut plus en créer.
const RETIRED_GAME_TYPES = ['quiz', 'catch', 'memory', 'reflex', 'frenzy'];

export const apiRouter = Router();

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || '').toLowerCase().trim();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const SESSION_SECRET = getSessionSecret(DATA_DIR);

apiRouter.use(makeAuthMiddleware(SESSION_SECRET, async (payload) => {
  const user = (await getUser(payload.uid)) as StoredUser | null;
  if (!user) return false;
  // Un nouveau compte non vérifié n'obtient aucune session complète.
  // Les anciens comptes sans champ sont migrés comme vérifiés.
  if (user.emailVerified === false) return false;
  return Number(payload.sv || 0) === Number(user.sessionVersion || 0);
}));

// Profil tel que stocké (avec hash), jamais renvoyé tel quel.
// awardedGames : marqueurs internes d'attribution de fin de partie
// (idempotence), jamais renvoyés aux clients.
type StoredUser = UserProfile & {
  passwordHash?: string;
  awardedGames?: string[];
  sessionVersion?: number;
  progressionRewardsJustGranted?: string[];
  emailVerificationTokenHash?: string;
  emailVerificationExpiresAt?: number;
  emailVerificationSendTimestamps?: number[];
  passwordResetTokenHash?: string;
  passwordResetExpiresAt?: number;
  passwordResetSendTimestamps?: number[];
};

// Catalogue avatar côté serveur (prix de la boutique) : la source client
// est src/lib/constants.ts, non importable ici (assets images).
const AVATAR_PRICES: Record<string, number> = {
  avatar_rockstar: 250,
  avatar_cyberdj: 350,
  avatar_pizachef: 450,
  avatar_goldmic: 600,
  avatar_spaceastro: 750,
  avatar_dragon: 1000,
  avatar_robot: 1200,
  avatar_lion: 200,
  avatar_fox: 200,
  avatar_panda: 200,
  avatar_dino: 200,
  avatar_frog_singer: 350,
  avatar_lotto_penguin: 400,
  avatar_owl_host: 500,
  avatar_disco_bear: 600,
  avatar_pizza_mascot: 750,
  avatar_unicorn_dj: 900,
  // Collection Noël 🎄
  avatar_noel_chat: 350,
  avatar_noel_pingouin: 400,
  avatar_noel_lutin: 500,
  avatar_noel_bonhomme: 600,
  avatar_noel_renne: 750,
  avatar_noel_pizza: 900,
  avatar_valentin_chat: 350, avatar_valentin_pingouins: 400, avatar_valentin_renard: 500,
  avatar_valentin_pizza: 600, avatar_valentin_cupidon: 750, avatar_valentin_licorne: 900,
  avatar_paques_lapin: 350, avatar_paques_poussin: 400, avatar_paques_chat: 500,
  avatar_paques_pizza: 600, avatar_paques_renard: 750, avatar_paques_licorne: 900,
  avatar_halloween_chat: 350, avatar_halloween_fantome: 400, avatar_halloween_citrouille: 500,
  avatar_halloween_pizza: 600, avatar_halloween_hibou: 750, avatar_halloween_licorne: 900,
  avatar_ete_chat: 350, avatar_ete_pingouin: 400, avatar_ete_renard: 500,
  avatar_ete_pizza: 600, avatar_ete_hibou: 750, avatar_ete_licorne: 900,
  avatar_anniversaire_chat: 350, avatar_anniversaire_pingouin: 400, avatar_anniversaire_renard: 500,
  avatar_anniversaire_pizza: 600, avatar_anniversaire_hibou: 750, avatar_anniversaire_licorne: 900,
};

function cleanBadges(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const b of value) {
    if (typeof b === 'string' && /^[a-z0-9_-]{1,60}$/.test(b) && !out.includes(b)) out.push(b);
    if (out.length >= 100) break;
  }
  return out;
}

function cleanUnlockedAvatars(value: unknown): string[] {
  if (!Array.isArray(value)) return ['avatar_rockstar'];
  const out = value.filter(
    (a): a is string => typeof a === 'string' && a in AVATAR_PRICES
  );
  return out.length ? Array.from(new Set(out)) : ['avatar_rockstar'];
}

const STAT_COUNT_KEYS = [
  'wins','podiums','perfectGames','bestStreak','fastAnswers','fastUnder2','bestFastInGame',
  'quines','doubles','cartons','firstBonuses','challengeWins','originalWins','lotoWins','echellePerfectCaptain',
  'hostedGames','tvGames','rematches','bigGames','nightGames','earlyGames',
  'eventGames','eventWins','noel2026Games','saintValentinGames','paquesGames','halloweenGames','eteGames','anniversaireGames','purchases','avatarPurchases',
  'cosmeticPurchases','jokerPurchases','seasonalPurchases','jokersSuccessful',
  'survieGames','survieWins','surviePodiums','survieGamesDebutant','survieGamesHabitue','survieGamesLegende',
  'survieWinsDebutant','survieWinsHabitue','survieWinsLegende',
  'surviePointsDebutant','surviePointsHabitue','surviePointsLegende',
  'surviePodiumsDebutant','surviePodiumsHabitue','surviePodiumsLegende',
  'survieRoundsSurvived','survieBestStreak',
  'survieRoundsSurvivedDebutant','survieRoundsSurvivedHabitue','survieRoundsSurvivedLegende',
  'survieBestStreakDebutant','survieBestStreakHabitue','survieBestStreakLegende',
  'survieLegendeCorrectBest','survieHabitueFlawlessWins','survieHabitueLastLifeWins','totalPoints',
] as const;
const STAT_GAME_TYPES = ['blindtest','blind_survie','bingo_classique','bingo_express','bingo_defi','bingo_original','loto_traditionnel','echelle_piza'];
function cleanStatMap(value: unknown): Record<string, number> {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const out: Record<string, number> = {};
  for (const key of STAT_GAME_TYPES) if (cleanProgressCount(raw[key])) out[key] = cleanProgressCount(raw[key]);
  return out;
}
function cleanBestScoreMap(value: unknown): Record<string, number> {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const out: Record<string, number> = {};
  // Un meilleur score de 0 prouvé par une partie terminée reste
  // présent : seule une clé absente signifie historique inconnu.
  for (const key of STAT_GAME_TYPES) {
    if (raw[key] !== undefined && raw[key] !== null) out[key] = cleanProgressCount(raw[key]);
  }
  return out;
}
function cleanStats(value: unknown): NonNullable<UserProfile['stats']> {
  const s = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const out: NonNullable<UserProfile['stats']> = {
    games: cleanProgressCount(s.games), correct: cleanProgressCount(s.correct),
    answered: cleanProgressCount(s.answered), best: cleanProgressCount(s.best),
    gamesByType: cleanStatMap(s.gamesByType),
    winsByType: cleanStatMap(s.winsByType),
    cartonByType: cleanStatMap(s.cartonByType),
  };
  for (const key of STAT_COUNT_KEYS) (out as any)[key] = cleanProgressCount(s[key]);
  // Points de la meilleure série Survie : absent reste absent
  // (historique inconnu), jamais transformé en 0 inventé.
  for (const key of ['survieBestStreakPoints','survieBestStreakPointsDebutant','survieBestStreakPointsHabitue','survieBestStreakPointsLegende']) {
    if (s[key] !== undefined && s[key] !== null) (out as any)[key] = cleanProgressCount(s[key]);
  }
  out.pointsByType = cleanStatMap(s.pointsByType);
  out.bestScoreByType = cleanBestScoreMap(s.bestScoreByType);
  out.podiumsByType = cleanStatMap(s.podiumsByType);
  out.survieWinCategories = Array.isArray(s.survieWinCategories)
    ? Array.from(new Set(s.survieWinCategories.filter((x): x is string => typeof x === 'string' && /^[a-z0-9-]{1,60}$/.test(x)))).slice(0, 20)
    : [];
  // Historique Survie antérieur à la ventilation par difficulté :
  // points, podiums, manches et série n'existaient qu'en total. On ne
  // répartit jamais au hasard. En revanche, si toutes les parties
  // comptées appartiennent à une seule difficulté, le total lui
  // appartient forcément : reprise exacte, sans passé inventé. Si
  // plusieurs difficultés ont été jouées avant la ventilation, le
  // reliquat reste visible uniquement dans « Toutes difficultés ».
  const survieCaps = ['Debutant', 'Habitue', 'Legende'] as const;
  const playedCaps = survieCaps.filter((cap) => ((out as any)[`survieGames${cap}`] || 0) > 0);
  if (playedCaps.length === 1 && (out.survieGames || 0) === ((out as any)[`survieGames${playedCaps[0]}`] || 0)) {
    const cap = playedCaps[0];
    const legacy: [string, number][] = [
      ['surviePoints', out.pointsByType?.blind_survie || 0],
      ['surviePodiums', out.surviePodiums || 0],
      ['survieRoundsSurvived', out.survieRoundsSurvived || 0],
      ['survieBestStreak', out.survieBestStreak || 0],
    ];
    for (const [prefix, total] of legacy) {
      const alreadySplit = survieCaps.some((c) => ((out as any)[`${prefix}${c}`] || 0) > 0);
      if (!alreadySplit && total > 0) (out as any)[`${prefix}${cap}`] = total;
    }
  }
  return out;
}

function progressionMetrics(user: StoredUser): MetricBag {
  const stats = cleanStats(user.stats);
  const progression = cleanProgression(user.progression, user.xp || 0, user.stars || 0);
  const cosmetics = cleanUnlockedCosmetics(user.unlockedCosmetics);
  const completeFamilies = ['frame','title','stamp','victory'].filter((kind) => {
    const all = SHOP_COSMETICS.filter((c) => c.kind === kind && !c.exclusive);
    return all.length > 0 && all.every((c) => cosmetics.includes(c.id));
  }).length;
  return {
    games: stats.games, correct: stats.correct,
    bestStreak: Math.max(stats.bestStreak || 0, (user.badges || []).includes('streak_10') ? 12 : (user.badges || []).includes('streak_5') ? 6 : 0),
    perfectGames: Math.max(stats.perfectGames || 0, (user.badges || []).includes('perfect_game') ? 2 : 0),
    fastUnder2: Math.max(stats.fastUnder2 || 0, (user.badges || []).includes('fast_draw') ? 3 : 0),
    bestFastInGame: Math.max(stats.bestFastInGame || 0, (user.badges || []).includes('speed_demon') ? 5 : 0),
    fastAnswers: stats.fastAnswers || 0, firstBonuses: stats.firstBonuses || 0,
    podiums: Math.max(stats.podiums || 0, (user.badges || []).includes('podium_3') ? 3 : 0),
    wins: Math.max(stats.wins || 0, (user.badges || []).includes('victory_1') ? 1 : 0),
    winGameTypes: Object.keys(stats.winsByType || {}).length,
    quines: stats.quines || 0, doubles: stats.doubles || 0, cartons: stats.cartons || 0,
    cartonGameTypes: Object.keys(stats.cartonByType || {}).length,
    challengeWins: stats.challengeWins || 0, originalWins: stats.originalWins || 0, lotoWins: stats.lotoWins || 0, echellePerfectCaptain: stats.echellePerfectCaptain || 0,
    hostedGames: stats.hostedGames || 0, bigGames: stats.bigGames || 0,
    tvGames: stats.tvGames || 0, rematches: stats.rematches || 0,
    nightGames: Math.max(stats.nightGames || 0, (user.badges || []).includes('night_owl') ? 1 : 0),
    earlyGames: Math.max(stats.earlyGames || 0, (user.badges || []).includes('early_bird') ? 1 : 0),
    purchases: Math.max(stats.purchases || 0, (user.badges || []).includes('shopaholic') ? 3 : 0),
    avatarPurchases: Math.max(stats.avatarPurchases || 0, Math.max(0, cleanUnlockedAvatars(user.unlockedAvatars).length - 1)),
    cosmeticsOwned: cosmetics.filter((id) => !SHOP_COSMETICS.find((c) => c.id === id)?.exclusive).length,
    completeFamilies, jokersSuccessful: stats.jokersSuccessful || 0,
    starsEarnedTotal: progression.starsEarnedTotal,
    eventGames: stats.eventGames || 0, eventWins: stats.eventWins || 0,
    seasonalPurchases: Math.max(stats.seasonalPurchases || 0,
      cosmetics.some((id) => isSeasonalCosmeticId(id)) || cleanUnlockedAvatars(user.unlockedAvatars).some((id) => isSeasonalAvatarId(id)) ? 1 : 0),
    survieGames: stats.survieGames || 0, survieWins: stats.survieWins || 0,
    surviePodiums: stats.surviePodiums || 0, survieWinsLegende: stats.survieWinsLegende || 0,
    survieLegendeCorrectBest: stats.survieLegendeCorrectBest || 0,
    survieWinCategories: (stats.survieWinCategories || []).length,
    survieHabitueFlawlessWins: stats.survieHabitueFlawlessWins || 0,
    survieHabitueLastLifeWins: stats.survieHabitueLastLifeWins || 0,
    noel2026Games: stats.noel2026Games || 0, saintValentinGames: stats.saintValentinGames || 0, paquesGames: stats.paquesGames || 0, halloweenGames: stats.halloweenGames || 0, eteGames: stats.eteGames || 0, anniversaireGames: stats.anniversaireGames || 0,
  };
}

function applyLevelRewards(user: StoredUser): string[] {
  const progression = cleanProgression(user.progression, user.xp || 0, user.stars || 0);
  user.progression = progression;
  const level = levelForXp30(user.xp || 0, progression.levelFloor).level;
  const granted: string[] = [];
  for (const reward of LEVEL_REWARDS) {
    if (level < reward.level || progression.claimedLevelRewards.includes(reward.id)) continue;
    progression.claimedLevelRewards.push(reward.id);
    if (reward.stars) {
      user.stars = (user.stars || 0) + reward.stars;
      progression.starsEarnedTotal += reward.stars;
    }
    if (reward.cosmetics?.length) {
      user.unlockedCosmetics = Array.from(new Set([...(user.unlockedCosmetics || []), ...reward.cosmetics]));
    }
    if (reward.joker) {
      const inventory = cleanJokerInventory(user.jokers);
      if (reward.joker in inventory) (inventory as any)[reward.joker] += 1;
      user.jokers = inventory;
    }
    granted.push(reward.label);
  }
  return granted;
}

function migrateProgression(user: StoredUser): StoredUser {
  user.stats = cleanStats(user.stats);
  user.progression = cleanProgression(user.progression, user.xp || 0, user.stars || 0);
  user.badges = cleanBadges(user.badges);
  const granted = applyLevelRewards(user);
  if (granted.length) user.progressionRewardsJustGranted = granted;
  evaluateBadges(user.badges, user.progression, progressionMetrics(user));
  user.progression.favoriteBadges = user.progression.favoriteBadges.filter((id) => user.badges?.includes(id));
  return user;
}



// Ne garde que les champs prévus d'un profil stocké : purge tout champ
// arbitraire hérité (password en clair, role, etc.) à la prochaine écriture.
let progressionMigrationPromise: Promise<void> | null = null;
// Migration persistante au démarrage : plancher de niveau, dates,
// statistiques durables et récompenses de niveaux écrits une seule fois,
// sans perte XP/étoiles/badges/inventaire. Idempotente.
export function ensureProgressionMigrated(): Promise<void> {
  if (!progressionMigrationPromise) {
    progressionMigrationPromise = mutateAllUsers((users) => {
      for (const [uid, stored] of Object.entries(users)) {
        users[uid] = sanitizeStoredUser(stored as StoredUser) as UserProfile;
      }
    }).catch((err) => {
      progressionMigrationPromise = null;
      throw err;
    });
  }
  return progressionMigrationPromise;
}

function cleanTimestampList(value: unknown, now = Date.now()): number[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is number => Number.isFinite(item) && Number(item) > now - 24 * 60 * 60 * 1000 && Number(item) <= now + 60 * 1000)
    .map((item) => Math.floor(Number(item)))
    .sort((a, b) => a - b)
    .slice(-20);
}

function cleanTokenHash(value: unknown): string | undefined {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value) ? value : undefined;
}

function cleanGiftNotices(value: unknown): GiftNotice[] {
  if (!Array.isArray(value)) return [];
  const types = ['stars', 'joker', 'cosmetic', 'avatar'];
  return value.filter((n: any) => n && typeof n === 'object'
    && typeof n.id === 'string' && n.id.length <= 100
    && Number.isFinite(n.at) && types.includes(n.type)
    && typeof n.detail === 'string' && typeof n.reason === 'string')
    .map((n: any) => ({
      id: n.id.slice(0, 100), at: Math.floor(Number(n.at)), type: n.type,
      detail: n.detail.slice(0, 240), reason: n.reason.slice(0, 240),
      ...(Number.isFinite(n.amount) ? { amount: Math.floor(Number(n.amount)) } : {}),
      ...(typeof n.itemId === 'string' ? { itemId: n.itemId.slice(0, 100) } : {}),
      ...(typeof n.batchId === 'string' ? { batchId: n.batchId.slice(0, 100) } : {}),
    })).slice(-20);
}

function makeGiftNotice(input: Omit<GiftNotice, 'id' | 'at'>): GiftNotice {
  return { id: `gift_${Date.now()}_${crypto.randomBytes(5).toString('hex')}`, at: Date.now(), ...input };
}

function sanitizeStoredUser(user: StoredUser): StoredUser {
  const unlockedAvatars = cleanUnlockedAvatars(user.unlockedAvatars);
  // Boutique : migration douce des comptes existants (inventaire vide,
  // aucun cosmétique) et nettoyage — équipement seulement possédé et
  // du bon type, quantités de jokers bornées.
  const unlockedCosmetics = cleanUnlockedCosmetics(user.unlockedCosmetics);
  const equippedCosmetics = cleanEquippedCosmetics(user.equippedCosmetics, unlockedCosmetics);
  const jokers = cleanJokerInventory(user.jokers);
  const avatar =
    typeof user.avatar === 'string' &&
    user.avatar in AVATAR_PRICES &&
    unlockedAvatars.includes(user.avatar)
      ? user.avatar
      : 'avatar_rockstar';
  return migrateProgression({
    uid: user.uid,
    email: typeof user.email === 'string' ? user.email : '',
    name: typeof user.name === 'string' && user.name.trim() ? user.name.trim().slice(0, 40) : 'Joueur',
    color:
      typeof user.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(user.color)
        ? user.color
        : '#F5C518',
    avatar,
    isAdmin: !!ADMIN_EMAIL && (user.email || '').toLowerCase() === ADMIN_EMAIL,
    xp: cleanProgressCount(user.xp),
    stars: cleanProgressCount(user.stars),
    unlockedAvatars,
    badges: cleanBadges(user.badges),
    stats: cleanStats(user.stats),
    progression: cleanProgression(user.progression, user.xp || 0, user.stars || 0),
    unlockedCosmetics,
    equippedCosmetics,
    jokers,
    ...(Number.isFinite(user.createdAt) && Number(user.createdAt) > 0
      ? { createdAt: Math.floor(Number(user.createdAt)) }
      : {}),
    ...(Number.isFinite(user.lastLoginAt) && Number(user.lastLoginAt) > 0
      ? { lastLoginAt: Math.floor(Number(user.lastLoginAt)) }
      : {}),
    // Migration e-mail : tout compte déjà présent sans champ est validé
    // automatiquement, sans envoi. Seuls les nouveaux comptes créés par
    // le parcours d'inscription portent explicitement false.
    emailVerified: user.emailVerified !== false,
    ...(user.emailVerified !== false
      ? {
          emailVerifiedAt:
            Number.isFinite(user.emailVerifiedAt) && Number(user.emailVerifiedAt) > 0
              ? Math.floor(Number(user.emailVerifiedAt))
              : Number.isFinite(user.createdAt) && Number(user.createdAt) > 0
                ? Math.floor(Number(user.createdAt))
                : Date.now(),
        }
      : {}),
    ...(Number.isFinite(user.termsAcceptedAt) && Number(user.termsAcceptedAt) > 0
      ? { termsAcceptedAt: Math.floor(Number(user.termsAcceptedAt)) }
      : {}),
    ...(typeof user.termsVersion === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(user.termsVersion)
      ? { termsVersion: user.termsVersion }
      : {}),
    ...(cleanTokenHash(user.emailVerificationTokenHash)
      ? { emailVerificationTokenHash: cleanTokenHash(user.emailVerificationTokenHash) }
      : {}),
    ...(Number.isFinite(user.emailVerificationExpiresAt) && Number(user.emailVerificationExpiresAt) > 0
      ? { emailVerificationExpiresAt: Math.floor(Number(user.emailVerificationExpiresAt)) }
      : {}),
    ...(cleanTimestampList(user.emailVerificationSendTimestamps).length
      ? { emailVerificationSendTimestamps: cleanTimestampList(user.emailVerificationSendTimestamps) }
      : {}),
    ...(cleanTokenHash(user.passwordResetTokenHash)
      ? { passwordResetTokenHash: cleanTokenHash(user.passwordResetTokenHash) }
      : {}),
    ...(Number.isFinite(user.passwordResetExpiresAt) && Number(user.passwordResetExpiresAt) > 0
      ? { passwordResetExpiresAt: Math.floor(Number(user.passwordResetExpiresAt)) }
      : {}),
    ...(cleanTimestampList(user.passwordResetSendTimestamps).length
      ? { passwordResetSendTimestamps: cleanTimestampList(user.passwordResetSendTimestamps) }
      : {}),
    ...(Number.isFinite(user.sessionVersion) && Number(user.sessionVersion) > 0
      ? { sessionVersion: Math.floor(Number(user.sessionVersion)) }
      : {}),
    ...(user.passwordHash ? { passwordHash: user.passwordHash } : {}),
    pendingGiftNotices: cleanGiftNotices(user.pendingGiftNotices),
    ...(Array.isArray(user.awardedGames)
      ? {
          awardedGames: user.awardedGames
            .filter((g): g is string => typeof g === 'string' && g.length <= 80)
            .slice(-200),
        }
      : {}),
  });
}

// Réponse profil : liste blanche explicite, aucun champ d'authentification
// ni marqueur interne, même si les données stockées en contiennent.
function publicUser(user: StoredUser): UserProfile {
  const clean = sanitizeStoredUser(user);
  return {
    uid: clean.uid,
    email: clean.email,
    name: clean.name,
    color: clean.color,
    avatar: clean.avatar,
    isAdmin: clean.isAdmin,
    xp: clean.xp,
    stars: clean.stars,
    unlockedAvatars: clean.unlockedAvatars,
    badges: clean.badges,
    stats: clean.stats,
    progression: clean.progression,
    unlockedCosmetics: clean.unlockedCosmetics,
    equippedCosmetics: clean.equippedCosmetics,
    jokers: clean.jokers,
    createdAt: clean.createdAt,
    lastLoginAt: clean.lastLoginAt,
    emailVerified: clean.emailVerified !== false,
    emailVerifiedAt: clean.emailVerifiedAt,
    termsAcceptedAt: clean.termsAcceptedAt,
    termsVersion: clean.termsVersion,
    isTestAccount: isLikelyTestAccount(clean),
    pendingGiftNotices: clean.pendingGiftNotices || [],
  };
}

function uidForEmail(email: string): string {
  return (
    'u_' +
    Buffer.from(email).toString('base64').replace(/=/g, '').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 24)
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getParam(param: string | string[] | undefined): string {
  if (Array.isArray(param)) return param[0] || '';
  return param || '';
}

// Client périmé (onglet / PWA gardé ouvert pendant un déploiement) :
// son JavaScript en mémoire peut ignorer un jeu ou un correctif audio
// alors que le serveur est à jour. On refuse alors de LANCER une
// partie musicale plutôt que de la lancer sans musique ; le client
// récent se recharge tout seul, l'ancien reste dans le salon et un
// rechargement complet suffit. En dev (asset inconnu), aucun refus.
function rejectOutdatedClient(req: Request, res: Response): boolean {
  const serverAsset = currentServerClientAsset();
  if (!serverAsset) return false;
  const clientAsset = String(req.headers[CLIENT_ASSET_HEADER] || '').trim();
  if (clientAsset && !isClientOutdated(clientAsset, serverAsset)) return false;
  res.status(426).json({
    error: 'Nouvelle version de Piza-House disponible : recharge complètement la page, puis relance la partie.',
    code: CLIENT_OUTDATED_CODE,
    asset: serverAsset,
  });
  return true;
}

function isSelfOrAdmin(req: AuthedRequest, uid: string): boolean {
  return !!req.auth && (req.auth.uid === uid || req.auth.isAdmin);
}

// ── Administration : confirmations et visibilités ──
// Suppression admin sensible = taper le nom exact (joueur, playlist,
// catégorie), vérifié côté serveur. Exception demandée par Xavier le
// 23 décembre 2026 : les salles se suppriment après une confirmation
// simple en un tap dans l'interface, sans saisie ; le serveur exige
// toujours le compte administrateur.
function confirmNameMatches(req: AuthedRequest, expected: string): boolean {
  const given = (req.body || {}).confirmName;
  return typeof given === 'string' && given === expected;
}

function confirmNameError(res: Response, expected: string) {
  return res.status(400).json({
    error: `Confirmation refusée : tape exactement « ${expected} » pour confirmer la suppression.`,
    code: 'confirm_name_mismatch',
  });
}

async function activeEvent(now = Date.now()): Promise<AppEvent | null> {
  const state = await getAdminState();
  return resolveActiveEvent(state.events, now);
}

async function isShopCollectionVisible(slug: string): Promise<boolean> {
  const state = await getAdminState();
  return shopCollectionState(state.events, slug, state.shopCollectionOverrides).visible;
}

function shopCollectionsPayload(state: Awaited<ReturnType<typeof getAdminState>>, now = Date.now()) {
  return Object.fromEntries(
    SEASONAL_SHOP_COLLECTION_SLUGS.map((slug) => [
      slug,
      shopCollectionState(state.events, slug, state.shopCollectionOverrides, now),
    ]),
  );
}
async function areSeasonalCategoriesOpen(category: PlaylistCategory): Promise<boolean> {
  const slug = categorySlug(category);
  if (!isSeasonalCategory(category)) return true;
  const state = await getAdminState();
  return areEventCategoriesOpen(state.events, slug);
}

async function recordFinishedRoom(code: string, room: Room | null | undefined): Promise<void> {
  const entry = historyEntryFromRoom(code, room);
  if (!entry) return;
  await mutateAdminState((state) => {
    const existing = state.history.findIndex((item) => item.id === entry.id);
    if (existing >= 0) {
      const previous = state.history[existing];
      state.history[existing] = { ...entry, finishedAt: previous.finishedAt || entry.finishedAt };
    } else {
      state.history.unshift(entry);
    }
    state.history = state.history
      .sort((a, b) => b.finishedAt - a.finishedAt)
      .slice(0, 200);
    return true;
  }).catch((err) => console.error('[ADMIN] history record error:', err));
}

async function recordFinishedRooms(rooms: Record<string, Room>): Promise<void> {
  for (const [code, room] of Object.entries(rooms)) {
    if (room.phase === 'scores') await recordFinishedRoom(code, room);
  }
}

async function addAdminJournal(entry: {
  adminUid: string;
  targetUid: string;
  targetName: string;
  type: 'gift-stars' | 'gift-joker' | 'gift-cosmetic' | 'gift-avatar' | 'password-reset' | 'rename' | 'email-verification-resend' | 'email-verified-manually' | 'direct-edit';
  detail: string;
  reason: string;
  batchId?: string;
}): Promise<void> {
  await mutateAdminState((state) => {
    state.journal.unshift({
      id: `journal_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      at: Date.now(),
      ...entry,
      detail: entry.detail.slice(0, 240),
      reason: entry.reason.slice(0, 240),
    });
    state.journal = state.journal.slice(0, 200);
    return true;
  });
}

// ── AUTHENTIFICATION : email + mot de passe simple, session longue durée ──
// Les invités jouent sans compte. Un compte garde profil/étoiles/badges.
// Parcours unique : l'interface demande d'abord l'e-mail, puis adapte
// l'écran (connexion, création, ou première protection d'un ancien compte).
// Compte existant sans mot de passe : la première connexion le définit
// (sauf admin, voir ADMIN_PASSWORD ci-dessous).

type AuthIntent = 'login' | 'register' | 'setup';

function cleanAuthEmail(value: unknown): string | null {
  if (!value || typeof value !== 'string' || value.length > 254) return null;
  const clean = value.toLowerCase().trim();
  return EMAIL_RE.test(clean) ? clean : null;
}


const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;
const AUTH_EMAIL_MIN_INTERVAL_MS = 60 * 1000;
const AUTH_EMAIL_MAX_PER_DAY = 5;

function hashAuthToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function newAuthToken(): { token: string; hash: string } {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, hash: hashAuthToken(token) };
}

function tokenHashMatches(token: string, storedHash: string | undefined): boolean {
  if (!token || token.length > 200 || !storedHash) return false;
  const given = Buffer.from(hashAuthToken(token), 'hex');
  const expected = Buffer.from(storedHash, 'hex');
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

function publicBaseUrl(req: Request): string {
  const configured = (process.env.PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\/[^/\s]+(?:\/[^\s]*)?$/.test(configured)) return configured;
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const proto = forwardedProto === 'https' || forwardedProto === 'http' ? forwardedProto : req.protocol;
  const host = req.get('host') || 'localhost';
  return `${proto}://${host}`;
}

function authEmailSendAllowed(timestamps: number[] | undefined, now = Date.now()): boolean {
  const recent = cleanTimestampList(timestamps, now);
  if (recent.length >= AUTH_EMAIL_MAX_PER_DAY) return false;
  const last = recent[recent.length - 1] || 0;
  return now - last >= AUTH_EMAIL_MIN_INTERVAL_MS;
}

async function issueAndSendVerificationEmail(
  uid: string,
  req: Request,
  options: { bypassStoredLimit?: boolean } = {}
): Promise<{ sent: boolean; rateLimited?: boolean }> {
  const now = Date.now();
  const { token, hash } = newAuthToken();
  let recipient: { email: string; name: string } | null = null;
  let rateLimited = false;
  const prepared = await mutateUser<boolean>(uid, (raw) => {
    const user = sanitizeStoredUser(raw as StoredUser);
    if (user.emailVerified !== false || !user.email) return { result: false };
    if (!options.bypassStoredLimit && !authEmailSendAllowed(user.emailVerificationSendTimestamps, now)) {
      rateLimited = true;
      return { result: false };
    }
    user.emailVerificationTokenHash = hash;
    user.emailVerificationExpiresAt = now + EMAIL_VERIFICATION_TTL_MS;
    recipient = { email: user.email, name: user.name };
    return { next: user as UserProfile, result: true };
  });
  if (!prepared || !recipient) return { sent: false, rateLimited };
  const url = `${publicBaseUrl(req)}/?verifyEmailToken=${encodeURIComponent(token)}`;
  const message = buildVerificationEmail(recipient.name, url);
  await sendMail({ ...message, to: recipient.email });
  await mutateUser<boolean>(uid, (raw) => {
    const user = sanitizeStoredUser(raw as StoredUser);
    if (user.emailVerificationTokenHash !== hash) return { result: false };
    user.emailVerificationSendTimestamps = [
      ...cleanTimestampList(user.emailVerificationSendTimestamps),
      Date.now(),
    ].slice(-20);
    return { next: user as UserProfile, result: true };
  });
  return { sent: true };
}

async function issueAndSendPasswordResetEmail(uid: string, req: Request): Promise<{ sent: boolean; rateLimited?: boolean }> {
  const now = Date.now();
  const { token, hash } = newAuthToken();
  let recipient: { email: string; name: string } | null = null;
  let rateLimited = false;
  const prepared = await mutateUser<boolean>(uid, (raw) => {
    const user = sanitizeStoredUser(raw as StoredUser);
    if (user.emailVerified === false || !user.passwordHash || !user.email) return { result: false };
    if (!authEmailSendAllowed(user.passwordResetSendTimestamps, now)) {
      rateLimited = true;
      return { result: false };
    }
    user.passwordResetTokenHash = hash;
    user.passwordResetExpiresAt = now + PASSWORD_RESET_TTL_MS;
    recipient = { email: user.email, name: user.name };
    return { next: user as UserProfile, result: true };
  });
  if (!prepared || !recipient) return { sent: false, rateLimited };
  const url = `${publicBaseUrl(req)}/?resetPasswordToken=${encodeURIComponent(token)}`;
  const message = buildPasswordResetEmail(recipient.name, url);
  await sendMail({ ...message, to: recipient.email });
  await mutateUser<boolean>(uid, (raw) => {
    const user = sanitizeStoredUser(raw as StoredUser);
    if (user.passwordResetTokenHash !== hash) return { result: false };
    user.passwordResetSendTimestamps = [
      ...cleanTimestampList(user.passwordResetSendTimestamps),
      Date.now(),
    ].slice(-20);
    return { next: user as UserProfile, result: true };
  });
  return { sent: true };
}

async function findUserByAuthToken(
  token: string,
  kind: 'verification' | 'reset'
): Promise<StoredUser | null> {
  const users = await getAllUsers();
  for (const raw of Object.values(users as Record<string, StoredUser>)) {
    const user = sanitizeStoredUser(raw);
    const hash = kind === 'verification' ? user.emailVerificationTokenHash : user.passwordResetTokenHash;
    if (tokenHashMatches(token, hash)) return user;
  }
  return null;
}

// Étape 1 du parcours : cette adresse a-t-elle déjà un compte ?
// Réponse minimale (aucun nom, avatar, étoile ni information de compte),
// limitée en débit par IP et par adresse hachée pour freiner l'énumération.
apiRouter.post('/auth/check-email', async (req: AuthedRequest, res: Response) => {
  try {
    const cleanEmail = cleanAuthEmail((req.body || {}).email);
    if (!cleanEmail) {
      return res.status(400).json({
        error: 'Adresse e-mail invalide. Vérifie-la puis réessaie.',
        code: 'invalid_email',
      });
    }
    const emailKey = crypto.createHash('sha256').update(cleanEmail).digest('hex').slice(0, 24);
    if (
      !rateLimit(`check-email:${clientIp(req)}`, 20, 15 * 60 * 1000) ||
      !rateLimit(`check-email-address:${emailKey}`, 10, 15 * 60 * 1000)
    ) {
      return res.status(429).json({
        error: 'Trop de vérifications. Réessaie dans quelques minutes.',
        code: 'rate_limited',
      });
    }
    const isAdmin = !!ADMIN_EMAIL && cleanEmail === ADMIN_EMAIL;
    const user = (await getUser(uidForEmail(cleanEmail))) as StoredUser | null;
    const exists = !!user || isAdmin;
    res.json({ exists, needsPasswordSetup: exists && !user?.passwordHash });
  } catch (err: unknown) {
    console.error('[AUTH] Internal check-email error:', err);
    res.status(500).json({ error: 'Vérification impossible pour le moment. Réessaie.' });
  }
});

apiRouter.post('/auth/login', async (req: AuthedRequest, res: Response) => {
  try {
    if (!rateLimit(`login:${clientIp(req)}`, 10, 15 * 60 * 1000)) {
      return res.status(429).json({ error: 'Trop de tentatives. Réessaie dans quelques minutes.' });
    }
    const { email, password, name, intent, acceptedTerms, termsVersion } = req.body || {};
    const cleanEmail = cleanAuthEmail(email);
    if (!cleanEmail) {
      return res.status(400).json({
        error: 'Adresse e-mail invalide. Vérifie-la puis réessaie.',
        code: 'invalid_email',
      });
    }
    if (!password || typeof password !== 'string' || password.length > 128) {
      return res.status(400).json({
        error: 'Mot de passe trop court : 6 caractères minimum.',
        code: 'password_too_short',
      });
    }
    if (password.length < 6) {
      return res.status(400).json({
        error: 'Mot de passe trop court : 6 caractères minimum.',
        code: 'password_too_short',
      });
    }
    const authIntent: AuthIntent | null =
      intent === 'login' || intent === 'register' || intent === 'setup' ? intent : null;

    const uid = uidForEmail(cleanEmail);
    const isAdmin = !!ADMIN_EMAIL && cleanEmail === ADMIN_EMAIL;
    const cleanName = name && String(name).trim() ? String(name).trim().slice(0, 40) : '';

    let user = (await getUser(uid)) as StoredUser | null;
    const accountExistedBefore = !!user;
    const accountExists = !!user || isAdmin;

    // L'intention vient de l'étape e-mail. Si l'état a changé entre-temps
    // (compte créé dans un autre onglet, par exemple), on le dit clairement
    // au lieu de créer/connecter autre chose que ce que l'écran annonçait.
    if (authIntent === 'register' && accountExists) {
      return res.status(409).json({
        error: user?.passwordHash
          ? 'Un compte existe déjà avec cette adresse e-mail. Connecte-toi avec ton mot de passe.'
          : 'Ce compte existe déjà, mais il n’a pas encore de mot de passe. Choisis-en un pour le protéger.',
        code: user?.passwordHash ? 'account_exists' : 'password_setup_required',
      });
    }
    if (authIntent === 'login' && !accountExists) {
      return res.status(409).json({
        error: 'Aucun compte n’existe encore avec cette adresse e-mail. Crée ton compte pour continuer.',
        code: 'account_not_found',
      });
    }
    if (authIntent === 'login' && !user?.passwordHash) {
      return res.status(409).json({
        error: 'Ce compte n’a pas encore de mot de passe. Choisis-en un pour le protéger.',
        code: 'password_setup_required',
      });
    }
    if (authIntent === 'setup' && !accountExists) {
      return res.status(409).json({
        error: 'Aucun compte n’existe encore avec cette adresse e-mail. Crée ton compte pour continuer.',
        code: 'account_not_found',
      });
    }
    if (authIntent === 'setup' && user?.passwordHash) {
      return res.status(409).json({
        error: 'Un compte existe déjà avec cette adresse e-mail. Connecte-toi avec ton mot de passe.',
        code: 'account_exists',
      });
    }
    if (authIntent === 'register' && !cleanName) {
      return res.status(400).json({
        error: 'Indique ton prénom ou ton pseudo pour créer ton compte.',
        code: 'name_required',
      });
    }
    // Case d'acceptation uniquement à la création d'un nouveau compte :
    // invités, connexions et anciens comptes ne sont jamais bloqués.
    if (!user && !isAdmin && (acceptedTerms !== true || termsVersion !== LEGAL_VERSION)) {
      return res.status(400).json({
        error: 'Coche la case d’acceptation des conditions d’utilisation et de la confidentialité pour créer ton compte.',
        code: 'terms_required',
      });
    }

    if (user?.passwordHash) {
      if (!verifyPassword(password, user.passwordHash)) {
        return res.status(401).json({
          error: 'Mot de passe incorrect. Vérifie-le puis réessaie.',
          code: 'invalid_password',
        });
      }
      if (user.emailVerified === false) {
        return res.status(403).json({
          error: 'Vérifie ton adresse e-mail avant de te connecter. Tu peux demander un nouvel e-mail de vérification.',
          code: 'email_verification_required',
          verificationRequired: true,
          email: cleanEmail,
        });
      }
    } else {
      // Création de compte, ou première protection d'un compte existant
      if (isAdmin) {
        if (!ADMIN_PASSWORD) {
          return res.status(403).json({
            error:
              "Compte administrateur pas encore protégé : définis ADMIN_PASSWORD dans le fichier .env du serveur, redémarre, puis connecte-toi avec ce mot de passe.",
          });
        }
        if (!safeEqualString(password, ADMIN_PASSWORD)) {
          return res.status(401).json({ error: 'Mot de passe administrateur incorrect.' });
        }
      }
      if (!user) {
        user = {
          uid,
          email: cleanEmail,
          name: cleanName || cleanEmail.split('@')[0].slice(0, 40),
          // Avatar Cat par défaut : aucun choix à la création, même si
          // un client envoie un autre avatar.
          avatar: 'avatar_rockstar',
          isAdmin,
          xp: 0,
          stars: 50,
          unlockedAvatars: ['avatar_rockstar'],
          badges: [],
          stats: { games: 0, correct: 0, answered: 0, best: 0 },
          unlockedCosmetics: [],
          equippedCosmetics: {},
          jokers: defaultJokerInventory(),
          createdAt: Date.now(),
          // Admin validé d'office ; tout nouveau compte familial doit
          // vérifier son adresse avant la première session complète.
          emailVerified: isAdmin,
          ...(isAdmin ? { emailVerifiedAt: Date.now() } : { termsAcceptedAt: Date.now(), termsVersion: LEGAL_VERSION }),
        };
      }
      user.passwordHash = hashPassword(password);
    }

    // Une simple connexion ne doit jamais écraser le prénom ou l'avatar
    // du compte avec des valeurs venues du client. L'avatar n'est jamais
    // pris depuis la création : Cat par défaut, changement ensuite au profil.
    if (authIntent !== 'login' && authIntent !== 'setup') {
      if (cleanName) user.name = cleanName;
    }
    user.email = cleanEmail;
    user.isAdmin = isAdmin;
    const isNewUnverifiedAccount = !accountExistedBefore && !isAdmin;
    if (!isNewUnverifiedAccount) user.lastLoginAt = Date.now();
    user = sanitizeStoredUser(user);
    await saveUser(user as UserProfile);

    if (isNewUnverifiedAccount) {
      let emailSent = false;
      try {
        emailSent = (await issueAndSendVerificationEmail(uid, req, { bypassStoredLimit: true })).sent;
      } catch (mailErr) {
        console.error('[AUTH] Verification email send failed:', mailErr);
      }
      return res.status(201).json({
        verificationRequired: true,
        email: cleanEmail,
        emailSent,
        message: emailSent
          ? 'Compte créé. Vérifie ton adresse e-mail : un lien valable 24 heures vient de t’être envoyé.'
          : 'Compte créé, mais l’e-mail de vérification n’a pas pu être envoyé pour le moment. Ton compte est conservé : réessaie l’envoi dans quelques minutes.',
      });
    }

    const token = signSessionToken({ uid, email: cleanEmail, isAdmin, sv: Number(user.sessionVersion || 0) }, SESSION_SECRET);
    res.json({ user: publicUser(user), token });
  } catch (err: unknown) {
    console.error('[AUTH] Internal login error:', err);
    res.status(500).json({ error: 'Connexion impossible pour le moment. Réessaie.' });
  }
});


// Renvoi de vérification : réponse générique pour ne pas révéler si un
// compte existe ou s'il est déjà vérifié. Limites IP + adresse + compte.
apiRouter.post('/auth/resend-verification', async (req: AuthedRequest, res: Response) => {
  const generic = {
    success: true,
    message: 'Si un compte en attente de vérification existe avec cette adresse, un nouvel e-mail vient d’être envoyé.',
  };
  try {
    const cleanEmail = cleanAuthEmail((req.body || {}).email);
    if (!cleanEmail) {
      return res.status(400).json({ error: 'Adresse e-mail invalide. Vérifie-la puis réessaie.', code: 'invalid_email' });
    }
    const emailKey = crypto.createHash('sha256').update(cleanEmail).digest('hex').slice(0, 24);
    if (
      !rateLimit(`resend-verification:${clientIp(req)}`, 10, 60 * 60 * 1000) ||
      !rateLimit(`resend-verification-address:${emailKey}`, 5, 24 * 60 * 60 * 1000)
    ) {
      return res.status(429).json({ error: 'Trop de demandes. Réessaie plus tard.', code: 'rate_limited' });
    }
    const user = (await getUser(uidForEmail(cleanEmail))) as StoredUser | null;
    if (user && user.emailVerified === false) {
      try {
        await issueAndSendVerificationEmail(user.uid, req);
      } catch (mailErr) {
        console.error('[AUTH] Verification resend failed:', mailErr);
      }
    }
    return res.json(generic);
  } catch (err) {
    console.error('[AUTH] Resend verification error:', err);
    return res.json(generic);
  }
});

apiRouter.post('/auth/verify-email', async (req: AuthedRequest, res: Response) => {
  try {
    if (!rateLimit(`verify-email:${clientIp(req)}`, 20, 15 * 60 * 1000)) {
      return res.status(429).json({ error: 'Trop de tentatives. Réessaie dans quelques minutes.', code: 'rate_limited' });
    }
    const token = String((req.body || {}).token || '');
    const found = await findUserByAuthToken(token, 'verification');
    if (!found) {
      return res.status(400).json({
        error: 'Ce lien de vérification est invalide ou a déjà été utilisé. Demande un nouvel e-mail.',
        code: 'invalid_verification_token',
      });
    }
    let failure = '';
    const updated = await mutateUser<StoredUser | null>(found.uid, (raw) => {
      const user = sanitizeStoredUser(raw as StoredUser);
      if (!tokenHashMatches(token, user.emailVerificationTokenHash)) {
        failure = 'Ce lien de vérification est invalide ou a déjà été utilisé. Demande un nouvel e-mail.';
        return { result: null };
      }
      if (!user.emailVerificationExpiresAt || user.emailVerificationExpiresAt <= Date.now()) {
        failure = 'Ce lien de vérification a expiré. Demande un nouvel e-mail.';
        return { result: null };
      }
      user.emailVerified = true;
      user.emailVerifiedAt = Date.now();
      delete user.emailVerificationTokenHash;
      delete user.emailVerificationExpiresAt;
      return { next: user as UserProfile, result: user };
    });
    if (!updated) return res.status(400).json({ error: failure, code: 'invalid_verification_token' });
    return res.json({
      success: true,
      email: updated.email,
      message: 'Adresse e-mail vérifiée. Tu peux maintenant te connecter.',
    });
  } catch (err) {
    console.error('[AUTH] Verify email error:', err);
    return res.status(500).json({ error: 'Vérification impossible pour le moment. Réessaie.' });
  }
});

// Mot de passe oublié : réponse toujours générique, envoi seulement si le
// compte existe, est vérifié et possède déjà un mot de passe.
apiRouter.post('/auth/forgot-password', async (req: AuthedRequest, res: Response) => {
  const generic = {
    success: true,
    message: 'Si un compte vérifié existe avec cette adresse, un e-mail de réinitialisation vient d’être envoyé.',
  };
  try {
    const cleanEmail = cleanAuthEmail((req.body || {}).email);
    if (!cleanEmail) {
      return res.status(400).json({ error: 'Adresse e-mail invalide. Vérifie-la puis réessaie.', code: 'invalid_email' });
    }
    const emailKey = crypto.createHash('sha256').update(cleanEmail).digest('hex').slice(0, 24);
    if (
      !rateLimit(`forgot-password:${clientIp(req)}`, 10, 60 * 60 * 1000) ||
      !rateLimit(`forgot-password-address:${emailKey}`, 5, 24 * 60 * 60 * 1000)
    ) {
      return res.status(429).json({ error: 'Trop de demandes. Réessaie plus tard.', code: 'rate_limited' });
    }
    const user = (await getUser(uidForEmail(cleanEmail))) as StoredUser | null;
    if (user && user.emailVerified !== false && user.passwordHash) {
      try {
        await issueAndSendPasswordResetEmail(user.uid, req);
      } catch (mailErr) {
        console.error('[AUTH] Password reset email send failed:', mailErr);
      }
    }
    return res.json(generic);
  } catch (err) {
    console.error('[AUTH] Forgot password error:', err);
    return res.json(generic);
  }
});

apiRouter.post('/auth/reset-password', async (req: AuthedRequest, res: Response) => {
  try {
    if (!rateLimit(`reset-password:${clientIp(req)}`, 20, 15 * 60 * 1000)) {
      return res.status(429).json({ error: 'Trop de tentatives. Réessaie dans quelques minutes.', code: 'rate_limited' });
    }
    const token = String((req.body || {}).token || '');
    const password = (req.body || {}).password;
    if (!password || typeof password !== 'string' || password.length < 6 || password.length > 128) {
      return res.status(400).json({
        error: 'Mot de passe trop court : 6 caractères minimum.',
        code: 'password_too_short',
      });
    }
    const found = await findUserByAuthToken(token, 'reset');
    if (!found) {
      return res.status(400).json({
        error: 'Ce lien de réinitialisation est invalide ou a déjà été utilisé. Demande un nouvel e-mail.',
        code: 'invalid_reset_token',
      });
    }
    const passwordHash = hashPassword(password);
    let failure = '';
    const updated = await mutateUser<StoredUser | null>(found.uid, (raw) => {
      const user = sanitizeStoredUser(raw as StoredUser);
      if (!tokenHashMatches(token, user.passwordResetTokenHash)) {
        failure = 'Ce lien de réinitialisation est invalide ou a déjà été utilisé. Demande un nouvel e-mail.';
        return { result: null };
      }
      if (!user.passwordResetExpiresAt || user.passwordResetExpiresAt <= Date.now()) {
        failure = 'Ce lien de réinitialisation a expiré. Demande un nouvel e-mail.';
        return { result: null };
      }
      user.passwordHash = passwordHash;
      user.emailVerified = true;
      if (!user.emailVerifiedAt) user.emailVerifiedAt = Date.now();
      delete user.passwordResetTokenHash;
      delete user.passwordResetExpiresAt;
      delete user.emailVerificationTokenHash;
      delete user.emailVerificationExpiresAt;
      user.sessionVersion = Number(user.sessionVersion || 0) + 1;
      return { next: user as UserProfile, result: user };
    });
    if (!updated) return res.status(400).json({ error: failure, code: 'invalid_reset_token' });
    return res.json({
      success: true,
      email: updated.email,
      message: 'Mot de passe réinitialisé. Tes anciennes sessions sont déconnectées : reconnecte-toi.',
    });
  } catch (err) {
    console.error('[AUTH] Reset password error:', err);
    return res.status(500).json({ error: 'Réinitialisation impossible pour le moment. Réessaie.' });
  }
});


// Module contact : destinataire fixe côté serveur, jamais choisi par
// l'expéditeur. Réponse directe vers l'adresse saisie, limites par IP
// et par adresse, aucun lien ni pièce jointe, champ piège anti-robot.
apiRouter.post('/contact', async (req: AuthedRequest, res: Response) => {
  try {
    const body = req.body || {};
    if (typeof body.website === 'string' && body.website.trim()) {
      return res.json({ success: true, message: 'Message envoyé, Xavier te répondra dès que possible.' });
    }
    const cleanName = typeof body.name === 'string' ? body.name.trim().slice(0, 60) : '';
    const cleanEmail = cleanAuthEmail(body.email);
    const cleanMessage = typeof body.message === 'string' ? body.message.trim() : '';
    if (!cleanName) {
      return res.status(400).json({ error: 'Indique ton prénom ou ton pseudo.', code: 'name_required' });
    }
    if (!cleanEmail) {
      return res.status(400).json({ error: 'Adresse e-mail invalide. Vérifie-la pour que Xavier puisse te répondre.', code: 'invalid_email' });
    }
    if (cleanMessage.length < 10) {
      return res.status(400).json({ error: 'Écris un message un peu plus précis, 10 caractères minimum.', code: 'message_too_short' });
    }
    if (cleanMessage.length > 2000) {
      return res.status(400).json({ error: 'Message trop long : 2 000 caractères maximum.', code: 'message_too_long' });
    }
    if (/(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|fr|net|org|io|gg|xyz|top|click)\b)/i.test(cleanMessage)) {
      return res.status(400).json({ error: 'Les liens ne sont pas acceptés dans ce formulaire. Décris le souci sans lien.', code: 'links_not_allowed' });
    }
    const emailKey = crypto.createHash('sha256').update(cleanEmail).digest('hex').slice(0, 24);
    if (
      !rateLimit(`contact:${clientIp(req)}`, 3, 60 * 60 * 1000) ||
      !rateLimit(`contact-address:${emailKey}`, 3, 24 * 60 * 60 * 1000) ||
      !rateLimit('contact-global', 30, 60 * 60 * 1000)
    ) {
      return res.status(429).json({ error: 'Trop de messages envoyés. Réessaie plus tard.', code: 'rate_limited' });
    }
    await sendMail(buildContactEmail({ name: cleanName, email: cleanEmail, message: cleanMessage }));
    return res.json({ success: true, message: 'Message envoyé, Xavier te répondra dès que possible.' });
  } catch (err) {
    console.error('[CONTACT] Send failed:', err);
    return res.status(502).json({
      error: 'Message impossible à envoyer pour le moment. Réessaie dans quelques minutes ou écris à nevo.pizahouse@gmail.com.',
      code: 'contact_send_failed',
    });
  }
});

// Session courante : permet au client de valider/restaurer son profil
// à partir du seul jeton (localStorage partiel, autre origine, etc.)
apiRouter.get('/auth/me', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const user = (await getUser(req.auth!.uid)) as StoredUser | null;
    if (!user) {
      return res.status(401).json({ error: 'Session invalide, reconnecte-toi.' });
    }
    res.json({ user: publicUser(user) });
  } catch (err) {
    console.error('[AUTH] /auth/me error:', err);
    res.status(500).json({ error: 'Échec de vérification de session' });
  }
});

// ── USERS ──
// Classement public : uniquement des champs d'affichage, aucun email
// Classements : général Piza-House et spécifique à chaque jeu.
// Sans paramètre : ancien format (top XP), compatibilité clients.
// ?game=general|blindtest|blind_survie|bingo_*|loto_traditionnel|echelle_piza
// ?difficulty=debutant|habitue|legende (Survie uniquement).
// Général : niveau puis XP, égalité victoires puis podiums.
// Autres jeux sauf Survie : meilleur score d'une partie terminée,
// égalité victoires, podiums puis points du jeu. Survie : meilleure
// série puis points de cette série. Aucun historique inventé ;
// victoires et podiums à partir de 3 joueurs, parties arrêtées exclues.
const LEADERBOARD_GAMES = ['general','blindtest','blind_survie','bingo_classique','bingo_express','bingo_defi','bingo_original','loto_traditionnel','echelle_piza'];
apiRouter.get('/leaderboard', async (req: Request, res: Response) => {
  try {
    const users = await getAllUsers();
    const game = typeof req.query.game === 'string' ? req.query.game : '';
    const difficulty = typeof req.query.difficulty === 'string' ? req.query.difficulty : '';
    const base = Object.values(users as Record<string, StoredUser>).map((raw) => {
      const u = sanitizeStoredUser(raw);
      const stats = cleanStats(u.stats);
      return { u, stats };
    });
    if (!game) {
      const list = base
        .map(({ u }) => ({
          uid: u.uid, name: u.name, avatar: u.avatar, color: u.color,
          xp: u.xp || 0, equippedCosmetics: u.equippedCosmetics,
          progression: u.progression,
        }))
        .sort((a, b) => b.xp - a.xp)
        .slice(0, 10);
      return res.json(list);
    }
    if (!LEADERBOARD_GAMES.includes(game)) {
      return res.status(400).json({ error: 'Classement inconnu.' });
    }
    if (difficulty && (game !== 'blind_survie' || !isSurvieDifficulty(difficulty))) {
      return res.status(400).json({ error: 'Difficulté invalide pour ce classement.' });
    }
    const cap = difficulty ? difficulty[0].toUpperCase() + difficulty.slice(1) : '';
    let legacyUnallocated = false;
    const entries = base.map(({ u, stats }) => {
      const isSurvie = game === 'blind_survie';
      const points = game === 'general'
        ? (stats.totalPoints || 0)
        : isSurvie && difficulty
          ? ((stats as any)[`surviePoints${cap}`] || 0)
          : (stats.pointsByType?.[game] || 0);
      if (isSurvie && difficulty) {
        const caps = ['Debutant', 'Habitue', 'Legende'];
        const splitPoints = caps.reduce((sum, c) => sum + ((stats as any)[`surviePoints${c}`] || 0), 0);
        const splitPodiums = caps.reduce((sum, c) => sum + ((stats as any)[`surviePodiums${c}`] || 0), 0);
        const splitRounds = caps.reduce((sum, c) => sum + ((stats as any)[`survieRoundsSurvived${c}`] || 0), 0);
        const splitStreak = Math.max(0, ...caps.map((c) => (stats as any)[`survieBestStreak${c}`] || 0));
        if ((stats.pointsByType?.blind_survie || 0) > splitPoints
          || (stats.surviePodiums || 0) > splitPodiums
          || (stats.survieRoundsSurvived || 0) > splitRounds
          || (stats.survieBestStreak || 0) > splitStreak) legacyUnallocated = true;
      }
      const wins = isSurvie
        ? (difficulty ? ((stats as any)[`survieWins${cap}`] || 0) : (stats.survieWins || 0))
        : game === 'general' ? (stats.wins || 0) : (stats.winsByType?.[game] || 0);
      const games = isSurvie
        ? (difficulty ? ((stats as any)[`survieGames${cap}`] || 0) : (stats.survieGames || 0))
        : game === 'general' ? (stats.games || 0) : (stats.gamesByType?.[game] || 0);
      return {
        uid: u.uid, name: u.name, avatar: u.avatar, color: u.color,
        xp: u.xp || 0, equippedCosmetics: u.equippedCosmetics,
        progression: u.progression,
        level: levelForXp30(u.xp || 0, cleanProgression(u.progression, u.xp || 0, u.stars || 0).levelFloor).level,
        points, wins, games,
        bestScore: game === 'general' || isSurvie
          ? null
          : (typeof stats.bestScoreByType?.[game] === 'number' ? stats.bestScoreByType[game] : null),
        podiums: isSurvie
          ? (difficulty ? ((stats as any)[`surviePodiums${cap}`] || 0) : (stats.surviePodiums || 0))
          : game === 'general' ? (stats.podiums || 0) : (stats.podiumsByType?.[game] || 0),
        ...(isSurvie ? {
          roundsSurvived: difficulty
            ? ((stats as any)[`survieRoundsSurvived${cap}`] || 0)
            : (stats.survieRoundsSurvived || 0),
          bestStreak: difficulty
            ? ((stats as any)[`survieBestStreak${cap}`] || 0)
            : (stats.survieBestStreak || 0),
          // Points marqués pendant cette meilleure série. null =
          // série historique sans points enregistrés, pas un zéro.
          bestStreakPoints: (() => {
            const value = difficulty
              ? (stats as any)[`survieBestStreakPoints${cap}`]
              : stats.survieBestStreakPoints;
            return typeof value === 'number' ? value : null;
          })(),
        } : {}),
      };
    })
      .filter((e) => e.games > 0 || e.points > 0 || e.wins > 0 || (game === 'general' && e.xp > 0) || e.bestScore != null)
      .sort((a, b) => game === 'blind_survie'
        // Survie, toutes difficultés : d'abord la meilleure série
        // (palier atteint), puis les points marqués pendant cette
        // série (rapidité comprise ; historique inconnu après les
        // points prouvés), puis manches survécues et victoires.
        ? ((b as any).bestStreak || 0) - ((a as any).bestStreak || 0)
          || ((b as any).bestStreakPoints ?? -1) - ((a as any).bestStreakPoints ?? -1)
          || ((b as any).roundsSurvived || 0) - ((a as any).roundsSurvived || 0)
          || b.wins - a.wins || b.points - a.points || b.xp - a.xp
        : game === 'general'
          ? b.level - a.level || b.xp - a.xp || b.wins - a.wins || b.podiums - a.podiums || b.points - a.points
          : (b.bestScore ?? -1) - (a.bestScore ?? -1)
            || b.wins - a.wins || b.podiums - a.podiums || b.points - a.points || b.xp - a.xp)
      .slice(0, 20);
    res.json({ game, ...(difficulty ? { difficulty } : {}), ...(legacyUnallocated ? { legacyUnallocated: true } : {}), entries });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch leaderboard' });
  }
});

apiRouter.get('/users', requireAdmin, async (_req: Request, res: Response) => {
  try {
    const users = await getAllUsers();
    res.json(Object.values(users as Record<string, StoredUser>).map(publicUser));
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

apiRouter.get('/users/:uid', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const uid = getParam(req.params.uid);
    if (!isSelfOrAdmin(req, uid)) {
      return res.status(403).json({ error: "Tu ne peux consulter que ton propre profil." });
    }
    const user = (await getUser(uid)) as StoredUser | null;
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(publicUser(user));
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

apiRouter.put('/users/:uid', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const uid = getParam(req.params.uid);
    if (!isSelfOrAdmin(req, uid)) {
      return res.status(403).json({ error: "Tu ne peux modifier que ton propre profil." });
    }
    const body = (req.body || {}) as Record<string, unknown>;
    // Liste blanche : seuls les champs d'affichage que l'interface modifie
    // légitimement sont pris en compte. Tout le reste (xp, stars, badges,
    // stats, unlockedAvatars, unlockedCosmetics, equippedCosmetics,
    // jokers, role, password, champ arbitraire…) est ignoré, admin compris
    // pour la boutique : les récompenses sont attribuées côté serveur en
    // fin de partie, les achats/équipements passent par leurs endpoints.
    // Mutation atomique : un achat simultané ne peut pas être écrasé.
    const merged = await mutateUser(uid, (stored) => {
    const merged = sanitizeStoredUser(stored as StoredUser);
    if (typeof body.name === 'string' && body.name.trim()) {
      merged.name = body.name.trim().slice(0, 40);
    }
    if (typeof body.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.color)) {
      merged.color = body.color;
    }
    if (
      typeof body.avatar === 'string' &&
      body.avatar in AVATAR_PRICES &&
      (merged.unlockedAvatars || []).includes(body.avatar)
    ) {
      merged.avatar = body.avatar;
    }
    if (Array.isArray(body.favoriteBadges)) {
      merged.progression = cleanProgression(merged.progression, merged.xp, merged.stars);
      merged.progression.favoriteBadges = Array.from(new Set(
        body.favoriteBadges.filter((id): id is string => typeof id === 'string' && id in BADGE_BY_ID && (merged.badges || []).includes(id))
      )).slice(0, 3);
    }
    if (req.auth?.isAdmin) {
      if (body.xp !== undefined) merged.xp = cleanProgressCount(body.xp);
      if (body.stars !== undefined) merged.stars = cleanProgressCount(body.stars);
      if (body.badges !== undefined) merged.badges = cleanBadges(body.badges);
      if (body.unlockedAvatars !== undefined) {
        merged.unlockedAvatars = cleanUnlockedAvatars(body.unlockedAvatars);
      }
      if (body.stats !== undefined) merged.stats = cleanStats(body.stats);
    }
    return { next: merged as UserProfile, result: merged };
    });
    if (!merged) return res.status(404).json({ error: 'User not found' });
    const profile = publicUser(merged);
    // Nom/avatar/halo modifiés : les salles où ce compte joue déjà
    // (salon, partie, scores, TV) reçoivent le nouveau profil.
    await refreshProfileInRooms(uid, profile);
    res.json(profile);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update user' });
  }
});

// Boutique avatar : prix, solde d'étoiles et déblocage vérifiés côté serveur.
apiRouter.post('/users/:uid/buy-avatar', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const uid = getParam(req.params.uid);
    if (!req.auth || req.auth.uid !== uid) {
      return res.status(403).json({ error: "Tu ne peux acheter un avatar que pour toi." });
    }
    const avatarId = (req.body || {}).avatarId;
    if (typeof avatarId !== 'string' || !(avatarId in AVATAR_PRICES)) {
      return res.status(400).json({ error: 'Avatar inconnu.' });
    }
    // Collection Noël masquée par l'admin : aucun nouvel achat, mais un
    // avatar déjà possédé reste portable (objets conservés).
    const avatarCollection = collectionSlugForAvatarId(avatarId);
    if (avatarCollection && !(await isShopCollectionVisible(avatarCollection))) {
      const owner = (await getUser(uid)) as StoredUser | null;
      const owned = owner ? cleanUnlockedAvatars(owner.unlockedAvatars).includes(avatarId) : false;
      if (!owned) {
        return res.status(403).json({
          error: 'Cette collection saisonnière est masquée pour le moment : cet avatar ne peut pas être acheté.',
          code: 'shop_collection_hidden',
        });
      }
    }
    const outcome = await mutateUser<{ status: number; error?: string; purchased?: boolean; profile?: UserProfile }>(uid, (stored) => {
      const user = sanitizeStoredUser(stored as StoredUser);
      const unlocked = user.unlockedAvatars || ['avatar_rockstar'];
      let purchased = false;
      if (!unlocked.includes(avatarId)) {
        const price = AVATAR_PRICES[avatarId];
        if ((user.stars || 0) < price) {
          return { result: { status: 400, error: "Pas assez d'étoiles pour cet avatar." } };
        }
        user.stars = (user.stars || 0) - price;
        user.unlockedAvatars = [...unlocked, avatarId];
        purchased = true;
        user.stats = cleanStats(user.stats);
        user.stats.purchases = (user.stats.purchases || 0) + 1;
        user.stats.avatarPurchases = (user.stats.avatarPurchases || 0) + 1;
        if (collectionSlugForAvatarId(avatarId)) user.stats.seasonalPurchases = (user.stats.seasonalPurchases || 0) + 1;
        migrateProgression(user);
      }
      user.avatar = avatarId;
      return { next: user as UserProfile, result: { status: 200, purchased, profile: publicUser(user) } };
    });
    if (!outcome) return res.status(404).json({ error: 'User not found' });
    if (outcome.status !== 200) return res.status(outcome.status).json({ error: outcome.error });
    await refreshProfileInRooms(uid, outcome.profile);
    res.json({ purchased: outcome.purchased, profile: outcome.profile });
  } catch (err) {
    res.status(500).json({ error: "Échec de l'achat avatar" });
  }
});

// ── Boutique cosmétiques + jokers ──
// Prix du catalogue partagé (src/lib/shop.ts), solde et propriété
// vérifiés ici, étoiles déduites atomiquement (mutateUser). Achat
// uniquement pour soi-même, compte requis (les invités n'ont ni
// cosmétiques ni jokers).
// Propagation du profil dans les salles existantes : nom affiché,
// avatar officiel, couleur de halo et cosmétiques équipés (cadre,
// titre…) suivent le compte partout (salon, jeu, scores, TV), sans
// attendre une nouvelle partie. Seuls les joueurs liés à ce compte
// (uid posé par le serveur) sont mis à jour ; un id usurpé sans uid
// lié et les invités ne sont jamais touchés.
async function refreshProfileInRooms(
  uid: string,
  profile: Pick<UserProfile, 'name' | 'avatar' | 'color' | 'equippedCosmetics' | 'progression' | 'xp'> | null | undefined
): Promise<void> {
  if (!profile) return;
  const rooms = await getAllRooms();
  for (const code of Object.keys(rooms)) {
    let changed = false;
    const updated = await updateRoom(code, (room) => {
      for (const player of Object.values(room.players || {})) {
        if (player.uid !== uid) continue;
        const next = {
          name: profile.name,
          avatar: profile.avatar,
          color: profile.color,
          cosmetics: { ...(profile.equippedCosmetics || {}) },
          favoriteBadges: [...(profile.progression?.favoriteBadges || [])],
          level: levelForXp30(profile.xp || 0, profile.progression?.levelFloor).level,
        };
        if (
          player.name !== next.name ||
          player.avatar !== next.avatar ||
          player.color !== next.color ||
          JSON.stringify(player.cosmetics || {}) !== JSON.stringify(next.cosmetics) ||
          JSON.stringify(player.favoriteBadges || []) !== JSON.stringify(next.favoriteBadges) ||
          player.level !== next.level
        ) {
          Object.assign(player, next);
          changed = true;
        }
      }
      return changed ? room : null;
    });
    if (updated && changed) broadcastToRoom(code, 'room:update', updated);
  }
}

apiRouter.post('/users/:uid/buy-cosmetic', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const uid = getParam(req.params.uid);
    if (!req.auth || req.auth.uid !== uid) {
      return res.status(403).json({ error: 'Tu ne peux acheter un cosmétique que pour toi.' });
    }
    const item = cosmeticById((req.body || {}).itemId);
    if (!item) return res.status(400).json({ error: 'Article inconnu.' });
    if (item.exclusive) return res.status(403).json({ error: 'Cet article exclusif se gagne en montant de niveau.' });
    // Collection Noël masquée : nouvel achat refusé côté serveur.
    // Déjà possédé : l'équipement reste possible via equip-cosmetic.
    const itemCollection = collectionSlugForCosmeticId(item.id);
    if (itemCollection && !(await isShopCollectionVisible(itemCollection))) {
      const owner = (await getUser(uid)) as StoredUser | null;
      const owned = owner ? cleanUnlockedCosmetics(owner.unlockedCosmetics).includes(item.id) : false;
      if (!owned) {
        return res.status(403).json({
          error: 'Cette collection saisonnière est masquée pour le moment : cet article ne peut pas être acheté.',
          code: 'shop_collection_hidden',
        });
      }
    }
    const outcome = await mutateUser<{ status: number; error?: string; purchased?: boolean; profile?: UserProfile }>(uid, (stored) => {
      const user = sanitizeStoredUser(stored as StoredUser);
      const unlocked = user.unlockedCosmetics || [];
      if (unlocked.includes(item.id)) {
        return { result: { status: 409, error: 'Tu possèdes déjà cet article.' } };
      }
      if ((user.stars || 0) < item.price) {
        return { result: { status: 400, error: "Pas assez d'étoiles pour cet article." } };
      }
      user.stars = (user.stars || 0) - item.price;
      user.unlockedCosmetics = [...unlocked, item.id];
      // Achat = équipement immédiat sur l'emplacement du type acheté.
      user.equippedCosmetics = { ...(user.equippedCosmetics || {}), [item.kind]: item.id };
      user.stats = cleanStats(user.stats);
      user.stats.purchases = (user.stats.purchases || 0) + 1;
      user.stats.cosmeticPurchases = (user.stats.cosmeticPurchases || 0) + 1;
      if (collectionSlugForCosmeticId(item.id)) user.stats.seasonalPurchases = (user.stats.seasonalPurchases || 0) + 1;
      migrateProgression(user);
      return { next: user as UserProfile, result: { status: 200, purchased: true, profile: publicUser(user) } };
    });
    if (!outcome) return res.status(404).json({ error: 'User not found' });
    if (outcome.status !== 200) return res.status(outcome.status).json({ error: outcome.error });
    await refreshProfileInRooms(uid, outcome.profile);
    res.json({ purchased: true, profile: outcome.profile });
  } catch (err) {
    res.status(500).json({ error: "Échec de l'achat" });
  }
});

apiRouter.post('/users/:uid/equip-cosmetic', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const uid = getParam(req.params.uid);
    if (!req.auth || req.auth.uid !== uid) {
      return res.status(403).json({ error: 'Tu ne peux équiper un cosmétique que pour toi.' });
    }
    const { kind, itemId } = req.body || {};
    if (!isCosmeticKind(kind)) return res.status(400).json({ error: 'Type de cosmétique invalide.' });
    if (itemId !== null && itemId !== undefined && typeof itemId !== 'string') {
      return res.status(400).json({ error: 'Article invalide.' });
    }
    const outcome = await mutateUser<{ status: number; error?: string; purchased?: boolean; profile?: UserProfile }>(uid, (stored) => {
      const user = sanitizeStoredUser(stored as StoredUser);
      const equipped = { ...(user.equippedCosmetics || {}) };
      if (itemId === null || itemId === undefined) {
        delete equipped[kind];
      } else {
        const item = cosmeticById(itemId);
        if (!item || item.kind !== kind) {
          return { result: { status: 400, error: "Cet article ne va pas dans cet emplacement." } };
        }
        if (!(user.unlockedCosmetics || []).includes(item.id)) {
          return { result: { status: 403, error: "Tu ne possèdes pas cet article." } };
        }
        equipped[kind] = item.id;
      }
      user.equippedCosmetics = equipped;
      return { next: user as UserProfile, result: { status: 200, profile: publicUser(user) } };
    });
    if (!outcome) return res.status(404).json({ error: 'User not found' });
    if (outcome.status !== 200) return res.status(outcome.status).json({ error: outcome.error });
    // Équipement en cours de partie : instantané mis à jour dans les
    // salles où le joueur est lié à ce compte.
    await refreshProfileInRooms(uid, outcome.profile);
    res.json({ profile: outcome.profile });
  } catch (err) {
    res.status(500).json({ error: "Échec de l'équipement" });
  }
});

apiRouter.post('/users/:uid/buy-joker', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const uid = getParam(req.params.uid);
    if (!req.auth || req.auth.uid !== uid) {
      return res.status(403).json({ error: 'Tu ne peux acheter un joker que pour toi.' });
    }
    const joker = jokerById((req.body || {}).jokerId);
    if (!joker) return res.status(400).json({ error: 'Joker inconnu.' });
    const outcome = await mutateUser<{ status: number; error?: string; purchased?: boolean; profile?: UserProfile }>(uid, (stored) => {
      const user = sanitizeStoredUser(stored as StoredUser);
      if ((user.stars || 0) < joker.price) {
        return { result: { status: 400, error: "Pas assez d'étoiles pour ce joker." } };
      }
      user.stars = (user.stars || 0) - joker.price;
      const inventory = cleanJokerInventory(user.jokers);
      inventory[joker.id] += 1;
      user.jokers = inventory;
      user.stats = cleanStats(user.stats);
      user.stats.purchases = (user.stats.purchases || 0) + 1;
      user.stats.jokerPurchases = (user.stats.jokerPurchases || 0) + 1;
      migrateProgression(user);
      return { next: user as UserProfile, result: { status: 200, purchased: true, profile: publicUser(user) } };
    });
    if (!outcome) return res.status(404).json({ error: 'User not found' });
    if (outcome.status !== 200) return res.status(outcome.status).json({ error: outcome.error });
    res.json({ purchased: true, profile: outcome.profile });
  } catch (err) {
    res.status(500).json({ error: "Échec de l'achat du joker" });
  }
});

apiRouter.delete('/users/:uid', requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    const uid = getParam(req.params.uid);
    if (req.auth && uid === req.auth.uid) {
      return res.status(400).json({ error: 'Impossible de supprimer ton propre compte.' });
    }
    const target = (await getUser(uid)) as StoredUser | null;
    if (!target) return res.status(404).json({ error: 'Joueur introuvable.' });
    if (ADMIN_EMAIL && (target.email || '').toLowerCase() === ADMIN_EMAIL) {
      return res.status(400).json({ error: 'Impossible de supprimer le compte administrateur.' });
    }
    if (!confirmNameMatches(req, target.name)) return confirmNameError(res, target.name);
    // Corbeille d'abord, suppression ensuite : en cas d'arrêt entre les
    // deux, le compte reste actif et la restauration signalera le
    // conflit au lieu d'écraser quoi que ce soit.
    const now = Date.now();
    await mutateAdminState((state) => {
      state.trash.users = state.trash.users.filter((e) => e.uid !== uid);
      state.trash.users.push({
        uid,
        deletedAt: now,
        expiresAt: now + TRASH_RETENTION_MS,
        user: target as unknown as Record<string, unknown>,
      });
      return true;
    });
    const ok = await deleteUser(uid);
    res.json({ success: ok, trashed: true, expiresAt: now + TRASH_RETENTION_MS });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete user' });
  }
});


// ── ROOMS & SERVER-SENT EVENTS (SSE) ──
// Création/join/réponses restent ouverts aux invités (étape 2 : intégrité).
// La suppression exige le jeton d'hôte remis à la création, ou un admin.
function hashHostToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

// Liste des parties : admin uniquement (écran admin). Les invités et
// joueurs rejoignent une partie par son code, jamais par la liste.
apiRouter.get('/rooms', requireAdmin, async (_req: Request, res: Response) => {
  try {
    const rooms = await getAllRooms();
    const safe: Record<string, Room> = {};
    for (const [code, room] of Object.entries(rooms)) safe[code] = sanitizeRoom(room);
    res.json(safe);
  } catch (err) {
    res.status(500).json({ error: 'Failed to get rooms' });
  }
});

apiRouter.get('/rooms/:code', async (req: Request, res: Response) => {
  try {
    const code = getParam(req.params.code);
    const room = await getRoom(code);
    if (!room) {
      // Code manuel ou lien deviné : seuls les échecs sont limités,
      // les reconnexions et lectures d'une vraie salle ne le sont pas.
      if (!rateLimit(`room-code-miss:${clientIp(req)}`, 30, 15 * 60 * 1000)) {
        return res.status(429).json({ error: 'Salle introuvable, vérifie le code.' });
      }
      return res.status(404).json({ error: 'Salle introuvable, vérifie le code.' });
    }
    res.json(roomSnapshot(code, room));
  } catch (err) {
    res.status(500).json({ error: 'Failed to get room' });
  }
});


// Instantané joueur nettoyé à la création / au join : uid et cosmétiques
// ne viennent que du compte authentifié (jeton), jamais du payload client.
// Un id de compte usurpé sans jeton correspondant devient un invité sans
// cosmétiques ni joker.
function cleanPlayerSnapshot(
  raw: any,
  authUid: string | undefined,
  profile: Pick<UserProfile, 'name' | 'avatar' | 'color' | 'equippedCosmetics' | 'progression' | 'xp'> | null
): Player | null {
  if (!raw || typeof raw.id !== 'string' || !raw.id || raw.id.length > 80) return null;
  const isAuthedSelf = !!authUid && raw.id === 'u' + authUid;
  // Compte connecté : nom, avatar, halo et cosmétiques viennent du
  // profil serveur, jamais d'un instantané client périmé (reconnexion,
  // reprise, invitation). Invité : pseudo/avatar envoyés, neutre.
  if (isAuthedSelf && profile) {
    return {
      id: raw.id,
      name: profile.name,
      avatar: profile.avatar,
      color: profile.color,
      guest: false,
      lvl: raw.lvl ? String(raw.lvl).slice(0, 10) : undefined,
      uid: authUid,
      cosmetics: { ...(profile.equippedCosmetics || {}) },
      favoriteBadges: [...(profile.progression?.favoriteBadges || [])],
      level: levelForXp30(profile.xp || 0, profile.progression?.levelFloor).level,
      jokersUsed: [],
      jokerUsed: null,
    };
  }
  return {
    id: raw.id,
    name: String(raw.name || 'Joueur').slice(0, 30),
    avatar: String(raw.avatar || 'avatar_rockstar').slice(0, 60),
    color:
      typeof raw.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.color)
        ? raw.color
        : undefined,
    guest: !!raw.guest || raw.id.startsWith('u'),
    lvl: raw.lvl ? String(raw.lvl).slice(0, 10) : undefined,
    cosmetics: {},
    jokerUsed: null,
  };
}

async function authProfileSnapshot(
  req: AuthedRequest
): Promise<Pick<UserProfile, 'name' | 'avatar' | 'color' | 'equippedCosmetics' | 'progression' | 'xp'> | null> {
  if (!req.auth) return null;
  const user = (await getUser(req.auth.uid)) as StoredUser | null;
  if (!user) return null;
  const clean = sanitizeStoredUser(user);
  return {
    name: clean.name,
    avatar: clean.avatar,
    color: clean.color,
    equippedCosmetics: clean.equippedCosmetics,
    progression: clean.progression,
    xp: clean.xp,
  };
}

apiRouter.post('/rooms', async (req: AuthedRequest, res: Response) => {
  try {
    const { code, room } = req.body || {};
    if (!code || !room || typeof code !== 'string' || code.length > 12) {
      return res.status(400).json({ error: 'Code and room data required' });
    }
    if (!rateLimit(`room-create:${clientIp(req)}`, 30, 60 * 60 * 1000) ||
        !rateLimit('room-create-global', 300, 60 * 60 * 1000)) {
      return res.status(429).json({ error: 'Trop de salles créées. Réessaie plus tard.' });
    }
    const normalized = code.toUpperCase();
    const existing = await getRoom(normalized);
    if (existing) {
      return res.status(409).json({ error: 'Room already exists' });
    }
    room.gameType = normalizeGameType(room.gameType);
    // Boutique / jokers : réglage hôte respecté (défaut activé), état
    // privé et marqueurs de récompenses jamais acceptés du client,
    // joueurs nettoyés (uid/cosmétiques seulement si authentifié).
    room.jokersEnabled = typeof room.jokersEnabled === 'boolean' ? room.jokersEnabled : true;
    // Nouvelle salle Original : cadence au défaut, l'hôte la règle ensuite
    // dans le salon ou pendant la partie (jamais acceptée à la création).
    if (isNumberGameType(room.gameType)) {
      room.originalDrawIntervalSec = 10;
      // Dernier choix de l'appareil hôte, validé serveur ; classique
      // par défaut. Le sélecteur du salon peut ensuite le changer.
      room.lotoVoiceStyle = normalizeLotoVoiceId(room.lotoVoiceStyle);
    } else {
      delete room.originalDrawIntervalSec;
      delete room.lotoVoiceStyle;
    }
    // Loto multi-cartons : défaut 1 à la création, l'hôte choisit ensuite
    // dans le salon (jamais accepté tel quel du client).
    if (room.gameType === 'loto_traditionnel') room.lotoCardsPerPlayer = 1;
    else delete room.lotoCardsPerPlayer;
    if(room.gameType==='echelle_piza'){
      room.echelleRounds=0;delete room.echelle;delete room.echelleInternal;
      // Pack choisi dans la fenêtre avant le salon, validé serveur :
      // événement saisonnier seulement si un événement est actif,
      // sinon repli Famille général (jamais un événement imposé).
      room.phase='lobby';
      const requestedPack=room.echelleThemePack;
      room.echelleThemePack='famille';
      if(requestedPack&&requestedPack!=='famille')setEchelleThemePack(room,requestedPack,(await activeEvent())?.theme);
    }else{delete room.echelleRounds;delete room.echelleThemePack;delete room.echelle;delete room.echelleInternal;}
    // Blind Test Survie : difficulté choisie après la catégorie,
    // validée serveur ; Légende = aucun joker, réglage forcé coupé.
    if (room.gameType === 'blind_survie') {
      if (!isSurvieDifficulty(room.survieDifficulty)) {
        return res.status(400).json({ error: 'Choisis une difficulté : Débutant, Habitué ou Légende.' });
      }
      if (room.survieDifficulty === 'legende') room.jokersEnabled = false;
      delete room.survie;
    } else {
      delete room.survieDifficulty;
      delete room.survie;
    }
    delete room.shopInternal;
    delete room.rewardsApplied;
    // Anciens champs du module retiré : tolérés en lecture, jamais
    // réenregistrés ni diffusés.
    delete (room as any).presenceSessionId;
    delete (room as any).presenceVisible;
    delete (room as any).hostDisplayName;
    delete (room as any).hostAvatar;
    delete room.finish;
    delete room.countdownId;
    room.countdownStartedAt = null;
    room.countdownEndsAt = null;
    room.phase = 'lobby';
    room.currentQ = 0;
    room.answers = {};
    room.scores = {};
    room.rematchCount = 0;
    room.packRecorded = false;
    {
      const profile = await authProfileSnapshot(req);
      const cleaned: Record<string, Player> = {};
      for (const rawPlayer of Object.values(room.players || {})) {
        const clean = cleanPlayerSnapshot(rawPlayer, req.auth?.uid, profile);
        if (clean) cleaned[clean.id] = clean;
      }
      room.players = cleaned;
    }
    if (room.gameType === 'echelle_piza') syncEchelleLobbyRounds(room);
    let questions = Array.isArray(room.questions) ? room.questions.slice(0, room.gameType === 'blind_survie' ? 150 : 80) : [];
    // Parcours joueur : catégorie choisie, playlist tirée au hasard côté
    // serveur. Le joueur ne voit jamais la bibliothèque ; le nom de la
    // playlist tirée est visible dans le salon d'attente (décision Xavier).
    if (room.categoryId && room.gameType === 'blind_survie') {
      // Playlists survie embarquées : 12 thèmes permanents, 5 playlists
      // de 150 titres sans doublon, tirage et mélange côté serveur.
      const picked = pickSurviePlaylist(String(room.categoryId));
      if (!picked) return res.status(404).json({ error: 'Thème survie introuvable. Choisis un des 12 thèmes permanents.' });
      room.categoryId = `blind_survie:${picked.theme.slug}`;
      room.categoryName = picked.theme.name;
      room.playlistTitle = picked.title;
      delete room.packId;
      room.title = String(room.title || `${picked.theme.name} — ${picked.title}`).slice(0, 80);
      questions = picked.questions;
      delete room.packOwnerUid;
      room.packRecorded = false;
    } else if (room.categoryId) {
      if (!isPlaylistGameType(room.gameType)) return res.status(400).json({ error: 'Catégorie invalide pour ce jeu.' });
      const state = await ensurePlaylistCategoriesMigrated();
      const category = state.categories.find((c) => c.id === String(room.categoryId) && c.gameType === room.gameType);
      if (!category) return res.status(404).json({ error: 'Catégorie introuvable pour ce jeu.' });
      // Catégorie masquée par l'admin : absente côté joueur, aucune
      // nouvelle partie dessus (l'admin connecté peut encore l'ouvrir
      // explicitement, ses données restent intactes).
      if (!isCategoryVisible(category) && !req.auth?.isAdmin) {
        return res.status(403).json({ error: 'Cette catégorie est masquée pour le moment.' });
      }
      // Événement terminé ou catégories coupées : aucune nouvelle partie
      // Noël, mais une partie déjà créée continue sans changement.
      if (isSeasonalCategory(category) && !req.auth?.isAdmin && !(await areSeasonalCategoriesOpen(category))) {
        return res.status(403).json({ error: `L'événement ${category.name} n'est pas actif pour le moment.` });
      }
      const key = `${room.gameType}:${category.id}`;
      const pack = pickRandomPlaylist(Object.values(await peekAllSavedGames()), room.gameType, category.id, [state.lastDrawn[key]]);
      if (!pack) return res.status(400).json({ error: 'Aucune playlist dans cette catégorie pour le moment.' });
      await mutatePlaylistCategoryState((st) => { st.lastDrawn[key] = pack.id; return true; });
      room.categoryId = category.id;
      room.categoryName = category.name;
      room.playlistTitle = pack.title;
      room.packId = pack.id;
      room.title = String(room.title || `${category.name} — ${pack.title}`).slice(0, 80);
      questions = (pack.questions || []).slice(0, 80);
      room.packOwnerUid = pack.ownerUid;
      room.packRecorded = false;
    } else if (isPlaylistGameType(room.gameType) && !room.packId) {
      return res.status(400).json({ error: 'Choisis une catégorie pour lancer la partie.' });
    }
    if (room.packId && !room.categoryId && !(req as AuthedRequest).auth?.isAdmin) {
      return res.status(403).json({ error: 'Les playlists se choisissent par catégorie.' });
    }
    // Pack rejoué : les questions viennent du serveur, jamais du client
    if (room.packId) {
      const pack = (await peekAllSavedGames())[String(room.packId)];
      const authed = req as AuthedRequest;
      if (!pack || (!room.categoryId && (!authed.auth || (pack.ownerUid !== authed.auth.uid && !authed.auth.isAdmin)))) {
        return res.status(403).json({ error: 'Pack introuvable ou non autorisé.' });
      }
      // Dossiers de playlists étanches : un pack ne peut alimenter que le
      // jeu de son dossier, exactement.
      if (!packMatchesRoomGame(pack, room.gameType)) {
        return res.status(403).json({
          error: 'Cette playlist appartient au dossier d\'un autre jeu. Ouvre le jeu correspondant pour l\'utiliser.',
        });
      }
      room.title = String(room.title || pack.title).slice(0, 80);
      questions = (pack.questions || []).slice(0, 80);
      room.packOwnerUid = pack.ownerUid;
      room.packRecorded = false;
    }
    if (RETIRED_GAME_TYPES.includes(room.gameType)) {
      return res.status(400).json({
        error: 'Ce mode n\'existe plus. Choisis le Blind Test ou un Bingo (Classique, Express, Défi ou Original).',
      });
    }
    if(room.gameType==='echelle_piza'){questions=Array.from({length:echelleLobbyRounds(room)},(_,i)=>({id:`echelle-${i}`,url:'',title:'Échelle Piza',choices:['🪜','⭐'],answer:0}));}
    let bingoCompleted = 0;
    if (isNumberGameType(room.gameType)) {
      // Jeux à numéros : aucun titre, aucun pack. Manches factices = tirages,
      // l'ordre réel des numéros est généré et gardé côté serveur.
      questions = Array.from({ length: BINGO_PRESETS[room.gameType].poolSize }, (_, i) => ({
        id: `draw-${i}`,
        url: '',
        title: '',
        choices: ['★', '★'],
        answer: 0,
      }));
    } else if (isBingoType(room.gameType)) {
      const preset = BINGO_PRESETS[room.gameType];
      questions = dedupePool(questions);
      if (questions.length < preset.poolSize) {
        // Pack trop petit : complétion sans doublon uniquement depuis les
        // playlists du même dossier (même jeu, même propriétaire).
        const authed = req as AuthedRequest;
        if (isPlaylistGameType(room.gameType)) {
          // Complétion sans fuite saisonnière : les playlists d'une
          // catégorie masquée ne complètent pas un pool visible.
          const catState = await ensurePlaylistCategoriesMigrated();
          const hiddenIds = new Set(
            catState.categories.filter((c) => !isCategoryVisible(c)).map((c) => c.id)
          );
          const completionPacks = Object.values(await peekAllSavedGames()).filter(
            (pack) => !pack.categoryId || !hiddenIds.has(pack.categoryId) || pack.categoryId === room.categoryId
          );
          const candidates = completionCandidates(
            completionPacks,
            room.gameType,
            authed.auth?.uid || '',
            true,
            questions
          );
          const shuffled = candidates.sort(() => Math.random() - 0.5);
          const needed = preset.poolSize - questions.length;
          const extra = shuffled.slice(0, needed);
          bingoCompleted = extra.length;
          questions = [...questions, ...extra];
        }
      }
      if (questions.length < preset.poolSize) {
        return res.status(400).json({
          error:
            `Il faut ${preset.poolSize} titres pour ce bingo, le pack n'en fournit que ${questions.length} ` +
            `et les playlists de ce jeu ne peuvent pas compléter. Génère une playlist de ce jeu ou choisis un bingo plus petit.`,
        });
      }
      // Ordre de jeu mélangé côté serveur, pool exact du preset
      questions = questions.sort(() => Math.random() - 0.5).slice(0, preset.poolSize);
    }
    if (isArcadeType(room.gameType)) {
      // Graine et manches générées côté serveur
      room.arcade = { seed: crypto.randomInt(1, 2 ** 31), events: {} };
      const rounds = ARCADE_ROUNDS[room.gameType] || 1;
      questions = Array.from({ length: rounds }, (_, i) => ({
        id: `arcade-${i}`,
        url: '',
        title: rounds > 1 ? `Manche ${i + 1}` : room.title || 'Mini-jeu',
        choices: ['🍕', '⭐'],
        answer: 0,
      }));
    } else {
      for (const q of questions) {
        if (!q || !Array.isArray(q.choices) || q.choices.length < 2 || q.choices.length > 6 ||
            !Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.choices.length) {
          return res.status(400).json({ error: 'Questions invalides.' });
        }
      }
    }
    room.questions = structuredClone(questions);
    if (isBingoType(room.gameType)) {
      room.bingo = undefined;
      initBingoState(room);
      if (room.bingo && bingoCompleted > 0) room.bingo.poolCompletedFromLibrary = bingoCompleted;
    } else if(room.gameType==='echelle_piza'){
      delete room.bingo; delete room.bingoInternal;
    } else {
      delete room.bingo;
      delete room.bingoInternal;
    }
    const hostToken = crypto.randomBytes(24).toString('base64url');
    const toSave: Room = { ...room, hostTokenHash: hashHostToken(hostToken) };
    const saved = await saveRoom(normalized, toSave);
    broadcastToRoom(normalized, 'room:update', saved);
    res.json({ room: sanitizeRoom(saved), hostToken });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create room' });
  }
});

function isRoomHost(req: AuthedRequest, room: Room): boolean {
  const hostToken = String(req.headers['x-host-token'] || '');
  if (hostToken && room.hostTokenHash && safeEqualString(hashHostToken(hostToken), room.hostTokenHash)) return true;
  return !!req.auth?.isAdmin;
}


// Bouclier de survie : armé avant la manche, il protège d'une vie
// perdue (Habitué) ou d'une élimination programmée (Débutant), une
// seule fois. Déjà consommé par la mauvaise réponse de la manche
// (markShieldProtection) = protection acquise pour cette manche.
function survieShieldHooks(room: Room) {
  return {
    shieldArmed: (playerId: string, round: number) => {
      const internal = room.shopInternal?.players?.[playerId];
      if (!internal) return false;
      if (internal.shieldProtectedRound === round) return true;
      return !!internal.shieldArmed && round >= (internal.shieldFromRound ?? 0)
        && internal.shieldProtectedRound === undefined;
    },
    consumeShield: (playerId: string, round: number) => {
      if (!room.shopInternal) room.shopInternal = { players: {} };
      if (!room.shopInternal.players[playerId]) room.shopInternal.players[playerId] = {};
      const internal = room.shopInternal.players[playerId];
      internal.shieldArmed = false;
      internal.shieldProtectedRound = round;
      const player = room.players?.[playerId];
      if (player) player.jokerState = { ...(player.jokerState || {}), shieldRound: round };
    },
  };
}

function applySurvieRevealWithShield(room: Room, round: number): void {
  applySurvieReveal(room, round, survieShieldHooks(room));
}

// ── Rythme défi Blind Test Survie ──
// Dès que tous les joueurs encore en vie ont répondu, la manche se
// termine immédiatement : révélation éclair (bonne réponse, vies,
// éliminations), puis musique suivante directe. Aucun interlude, aucun
// commentaire entre manches. Les spectateurs ne bloquent jamais. Si un
// survivant ne répond pas, l'échéance normale s'applique, prolongée
// seulement par son propre joker +5 s en Débutant/Habitué.
function survieRevealFlashMs(): number {
  const raw = Number(process.env.PIZA_SURVIE_REVEAL_MS);
  if (Number.isFinite(raw) && raw > 0) return Math.min(10_000, Math.max(10, Math.floor(raw)));
  return SURVIE_REVEAL_FLASH_MS;
}

function enterSurvieReveal(room: Room, now = Date.now()): boolean {
  if (room.gameType !== 'blind_survie' || room.phase !== 'music') return false;
  applySurvieRevealWithShield(room, room.currentQ);
  room.phase = 'reveal';
  room.interludeComment = null;
  room.survieRevealEndsAt = now + survieRevealFlashMs();
  return true;
}

function advanceSurvieAfterReveal(room: Room, now = Date.now()): boolean {
  if (room.gameType !== 'blind_survie' || room.phase !== 'reveal') return false;
  const revealedRound = room.currentQ;
  const endsAt = room.survieRevealEndsAt || now;
  room.survieRevealEndsAt = null;
  room.interludeComment = null;
  if (room.survie?.finished || revealedRound + 1 >= room.questions.length) {
    room.phase = 'scores';
    markRoomFinished(room, room.survie?.finished ? 'natural' : 'host_stopped', {
      completed: !!room.survie?.finished,
      progress: Math.min(room.questions.length, revealedRound + 1),
      now,
    });
    return true;
  }
  room.currentQ = revealedRound + 1;
  room.phase = 'music';
  // L'audio hôte/TV est programmé à l'échéance de révélation : aligner
  // l'horloge serveur dessus, le signal audible l'ajustera au réel.
  room.musicStartedAt = Math.min(now, endsAt);
  room.audioStartedRound = null;
  room.pausedAt = null;
  return true;
}

function survieAutoDeadline(room: Room, now = Date.now()): number | null {
  if (room.gameType !== 'blind_survie' || room.pausedAt) return null;
  if (room.phase === 'reveal') return room.survieRevealEndsAt || now;
  if (room.phase !== 'music' || !room.survie) return null;
  if (survieAllAliveAnswered(room)) return now;
  let deadline = roundDeadline(room, now);
  for (const id of survieAliveIds(room)) {
    if (room.answers?.[room.currentQ]?.[id]) continue;
    const state = room.players?.[id]?.jokerState;
    if (state?.timeRound === room.currentQ && state.timeBonusUntil) {
      deadline = Math.max(deadline, state.timeBonusUntil);
    }
  }
  return deadline + ANSWER_GRACE_SEC * 1000;
}

const survieAutoTimers = new Map<string, { key: string; timer: ReturnType<typeof setTimeout> }>();

function cancelSurvieAutoTimer(code: string): void {
  const entry = survieAutoTimers.get(code.toUpperCase());
  if (entry) clearTimeout(entry.timer);
  survieAutoTimers.delete(code.toUpperCase());
}

function scheduleSurvieAuto(code: string, room: Room | null | undefined): void {
  const normalized = code.toUpperCase();
  if (!room || room.gameType !== 'blind_survie') { cancelSurvieAutoTimer(normalized); return; }
  const deadline = survieAutoDeadline(room);
  if (deadline === null) { cancelSurvieAutoTimer(normalized); return; }
  const key = `${room.phase}:${room.currentQ}:${deadline}:${room.musicStartedAt || 0}:${room.audioStartedRound ?? ''}`;
  if (survieAutoTimers.get(normalized)?.key === key) return;
  cancelSurvieAutoTimer(normalized);
  const timer = setTimeout(() => void runSurvieAuto(normalized), Math.max(0, deadline - Date.now()));
  (timer as any).unref?.();
  survieAutoTimers.set(normalized, { key, timer });
}

async function runSurvieAuto(code: string): Promise<void> {
  const normalized = code.toUpperCase();
  cancelSurvieAutoTimer(normalized);
  const current = await getRoom(normalized).catch(() => null);
  if (!current || current.gameType !== 'blind_survie' || current.pausedAt) return;
  const deadline = survieAutoDeadline(current);
  if (deadline !== null && Date.now() < deadline - 25) {
    scheduleSurvieAuto(normalized, current);
    return;
  }
  const updated = await updateRoom(normalized, (room) => {
    if (room.gameType !== 'blind_survie' || room.pausedAt) return null;
    const due = survieAutoDeadline(room);
    if (due !== null && Date.now() < due - 25) return null;
    if (room.phase === 'music') return enterSurvieReveal(room) ? room : null;
    if (room.phase === 'reveal') return advanceSurvieAfterReveal(room) ? room : null;
    return null;
  });
  if (updated) {
    broadcastToRoom(normalized, 'room:update', updated);
    if (updated.phase === 'scores') await recordFinishedRoom(normalized, updated);
    scheduleSurvieAuto(normalized, updated);
  } else {
    const fresh = await getRoom(normalized).catch(() => null);
    scheduleSurvieAuto(normalized, fresh);
  }
}

// Filet de récupération après redémarrage serveur : les échéances sont
// dans la salle, ce balayage reprogramme les minuteurs orphelins.
let survieAutoSweepRunning = false;
const survieAutoSweep = setInterval(async () => {
  if (survieAutoSweepRunning) return;
  survieAutoSweepRunning = true;
  try {
    const rooms = await getAllRooms();
    for (const [code, room] of Object.entries(rooms)) {
      if (room.gameType === 'blind_survie' && (room.phase === 'music' || room.phase === 'reveal')) {
        scheduleSurvieAuto(code, room);
      }
    }
  } catch {
    // Le prochain balayage réessaiera.
  } finally {
    survieAutoSweepRunning = false;
  }
}, 500);
(survieAutoSweep as any).unref?.();

// ── Révélation différée par le joker temps ──
// Si l'hôte demande à quitter la manche (révélation, interlude, manche
// suivante, scores) pendant l'extension +5 s d'un joueur qui n'a pas
// encore joué, la transition est différée jusqu'à sa deadline personnelle
// (bornée à +5 s), ou appliquée dès qu'il répond. Le rythme des autres
// joueurs n'est pas cassé : ils voient la manche se terminer normalement,
// seule la révélation attend le joueur en extension.
interface DeferredTransition {
  fromQ: number;
  phase: Room['phase'];
  currentQ: number;
  interludeRound?: number;
  timer: ReturnType<typeof setTimeout>;
}
const deferredTransitions = new Map<string, DeferredTransition>();

async function applyDeferredTransition(code: string): Promise<void> {
  const deferred = deferredTransitions.get(code);
  if (!deferred) return;
  const room = await getRoom(code).catch(() => null);
  if (!room || room.phase !== 'music' || room.currentQ !== deferred.fromQ) {
    deferredTransitions.delete(code);
    return;
  }
  const pending = pendingTimeExtensionUntil(room, Date.now());
  if (pending) {
    scheduleDeferredTransition(code, deferred, pending);
    return;
  }
  deferredTransitions.delete(code);
  const updated = await updateRoom(code, (r) => {
    if (r.phase !== 'music' || r.currentQ !== deferred.fromQ) return null;
    if (pendingTimeExtensionUntil(r, Date.now())) return null;
    if (isBingoType(r.gameType) && !isNumberGameType(r.gameType)) {
      applyBingoReveal(r, deferred.fromQ);
    }
    if (r.gameType === 'blind_survie' && deferred.phase !== 'music') {
      applySurvieRevealWithShield(r, deferred.fromQ);
    }
    r.phase = deferred.phase;
    if (r.gameType === 'blind_survie') {
      r.interludeComment = null;
      if (r.phase === 'interlude') {
        // Ancien client : jamais d'interlude en Survie, enchaînement direct.
        if (r.survie?.finished || deferred.fromQ + 1 >= r.questions.length) {
          r.phase = 'scores';
        } else {
          r.phase = 'music';
          r.currentQ = deferred.fromQ + 1;
        }
      }
      r.survieRevealEndsAt = r.phase === 'reveal' ? Date.now() + survieRevealFlashMs() : null;
    }
    if (deferred.phase === 'scores') {
      const survieDone = r.gameType === 'blind_survie' && !!r.survie?.finished;
      markRoomFinished(r, survieDone ? 'natural' : 'host_stopped', {
        completed: survieDone,
        progress: Math.min(r.questions.length, deferred.fromQ + 1),
      });
    }
    if (deferred.phase === 'interlude') r.interludeRound = deferred.interludeRound ?? deferred.fromQ;
    if (deferred.phase === 'music') {
      r.currentQ = Math.min(Math.max(0, deferred.currentQ), Math.max(0, r.questions.length - 1));
      r.musicStartedAt = Date.now();
      r.audioStartedRound = null;
      r.pausedAt = null;
      advanceBingoDraw(r);
    }
    return r;
  });
  if (updated) {
    broadcastToRoom(code, 'room:update', updated);
    if (updated.phase === 'scores') await recordFinishedRoom(code, updated);
    scheduleSurvieAuto(code, updated);
  } else {
    // Extension apparue entre-temps : reprogrammer.
    const fresh = await getRoom(code).catch(() => null);
    const stillPending = fresh ? pendingTimeExtensionUntil(fresh, Date.now()) : null;
    if (fresh && stillPending && fresh.phase === 'music' && fresh.currentQ === deferred.fromQ) {
      scheduleDeferredTransition(code, deferred, stillPending);
    }
  }
}

function scheduleDeferredTransition(
  code: string,
  target: Omit<DeferredTransition, 'timer'>,
  until: number
): void {
  const previous = deferredTransitions.get(code);
  if (previous) clearTimeout(previous.timer);
  const timer = setTimeout(() => void applyDeferredTransition(code), Math.max(0, until - Date.now()));
  (timer as any).unref?.();
  deferredTransitions.set(code, { ...target, timer });
}

// Appelé après une réponse / un tap : si plus personne n'est en
// extension, la transition différée part tout de suite.
function maybeApplyDeferredTransition(code: string): void {
  if (deferredTransitions.has(code)) void applyDeferredTransition(code);
}

// ── Compte à rebours de départ (5, 4, 3, 2, 1, GO avec son) ──
// Quand l'hôte appuie sur Démarrer depuis le salon, le serveur pose
// la phase « countdown » avec une échéance commune : téléphones et
// TV affichent le même chiffre et jouent le même bip, synchronisés
// par l'échéance, sans événement par seconde. La manche ne commence
// qu'à l'échéance : aucun temps perdu, aucune réponse acceptée avant
// (toutes les routes de jeu exigent la phase « music »), et
// l'initialisation (grilles bingo, premier numéro, thème Échelle)
// n'a lieu qu'au GO, donc rien ne fuit pendant le compte à rebours.
// Annulation hôte : retour au salon, minuteur coupé.
// PIZA_COUNTDOWN_MS ne sert qu'aux tests automatisés (durée courte) ;
// en usage réel, la durée est COUNTDOWN_TOTAL_MS.
function countdownDurationMs(): number {
  const raw = Number(process.env.PIZA_COUNTDOWN_MS);
  if (Number.isFinite(raw) && raw > 0) return Math.min(10_000, Math.max(10, Math.floor(raw)));
  return COUNTDOWN_TOTAL_MS;
}

// Marge de diffusion avant le « cinq » (voir COUNTDOWN_LEAD_MS) :
// countdownStartedAt est dans le futur proche, countdownEndsAt =
// début + 5 s. Tous les écrans reçoivent l'état pendant la marge,
// affichent 5, puis entendent « cinq » au même instant.
// PIZA_COUNTDOWN_LEAD_MS ne sert qu'aux tests automatisés ; quand la
// durée est raccourcie pour les tests sans marge explicite, marge 0.
function countdownLeadMs(): number {
  const raw = Number(process.env.PIZA_COUNTDOWN_LEAD_MS);
  if (Number.isFinite(raw) && raw >= 0) return Math.min(10_000, Math.floor(raw));
  if (Number(process.env.PIZA_COUNTDOWN_MS) > 0) return 0;
  return COUNTDOWN_LEAD_MS;
}

const countdownTimers = new Map<string, { id: string; timer: ReturnType<typeof setTimeout> }>();

function clearCountdownFields(room: Room): void {
  delete room.countdownId;
  room.countdownStartedAt = null;
  room.countdownEndsAt = null;
}

function cancelCountdownTimer(code: string): void {
  const entry = countdownTimers.get(code.toUpperCase());
  if (entry) clearTimeout(entry.timer);
  countdownTimers.delete(code.toUpperCase());
}

function scheduleCountdown(code: string, id: string, endsAt: number): void {
  const normalized = code.toUpperCase();
  const existing = countdownTimers.get(normalized);
  if (existing?.id === id) return;
  if (existing) clearTimeout(existing.timer);
  const timer = setTimeout(() => void completeCountdown(normalized, id), Math.max(0, endsAt - Date.now()));
  (timer as any).unref?.();
  countdownTimers.set(normalized, { id, timer });
}

// Bascule compte à rebours → manche, une seule fois, sous verrou de
// salle : un double minuteur ou une annulation entre-temps ne peut
// ni démarrer deux fois ni démarrer après annulation.
async function completeCountdown(code: string, id: string): Promise<void> {
  const normalized = code.toUpperCase();
  const current = await getRoom(normalized).catch(() => null);
  if (!current || current.phase !== 'countdown' || current.countdownId !== id) {
    cancelCountdownTimer(normalized);
    return;
  }
  if (current.countdownEndsAt && Date.now() < current.countdownEndsAt - 25) {
    scheduleCountdown(normalized, id, current.countdownEndsAt);
    return;
  }
  const echelleEventTheme = current.gameType === 'echelle_piza' ? (await activeEvent())?.theme : null;
  const updated = await updateRoom(normalized, (room) => {
    if (room.phase !== 'countdown' || room.countdownId !== id) return null;
    clearCountdownFields(room);
    const count = Object.keys(room.players || {}).length;
    // Échelle Piza : joueurs verrouillés au départ, chacun capitaine
    // exactement une fois. Si le compte n'est plus bon à la fin du
    // compte à rebours, retour au salon plutôt que partie faussée.
    if (room.gameType === 'echelle_piza' && (count < 3 || count > 10)) {
      room.phase = 'lobby';
      room.musicStartedAt = null;
      syncEchelleLobbyRounds(room);
      return room;
    }
    // Blind Test Survie : Légende jouable seul, autres difficultés
    // minimum 3 joueurs, vérifié au GO aussi.
    if (room.gameType === 'blind_survie' && count < survieMinPlayers(room.survieDifficulty)) {
      room.phase = 'lobby';
      room.musicStartedAt = null;
      return room;
    }
    room.phase = 'music';
    room.currentQ = 0;
    room.answers = {};
    room.scores = {};
    // L'horloge démarre maintenant, pas à l'échéance théorique : si
    // le serveur a eu un retard, aucun temps de manche n'est perdu.
    room.musicStartedAt = Date.now();
    room.audioStartedRound = null;
    room.pausedAt = null;
    delete room.finish;
    if (room.gameType === 'echelle_piza') {
      initEchelleRoom(room, echelleEventTheme);
    } else if (room.gameType === 'blind_survie') {
      // Vies et survivants initialisés au GO seulement.
      initSurvieState(room);
    } else if (isBingoType(room.gameType)) {
      // Grilles fraîches et uniques pour tous les joueurs présents,
      // y compris ceux rejoints pendant le compte à rebours.
      initBingoState(room);
    }
    // Bingo Original / Loto : tirage du premier numéro, seulement ici.
    advanceBingoDraw(room);
    if (isNumberGameType(room.gameType) && room.bingo?.autoPaused) {
      room.bingo.autoPausedAt = Date.now();
    }
    return room;
  });
  cancelCountdownTimer(normalized);
  if (updated) {
    broadcastToRoom(normalized, 'room:update', updated);
    scheduleSurvieAuto(normalized, updated);
  }
}

// Filet de récupération : si le serveur redémarre pendant un compte
// à rebours, le minuteur en mémoire est perdu mais l'échéance est
// dans la salle. Ce balayage léger reprogramme ou termine les
// comptes à rebours orphelins, jamais de salle bloquée en countdown.
let countdownSweepRunning = false;
const countdownSweep = setInterval(async () => {
  if (countdownSweepRunning) return;
  countdownSweepRunning = true;
  try {
    const rooms = await getAllRooms();
    for (const [code, room] of Object.entries(rooms)) {
      if (room.phase !== 'countdown' || !room.countdownId) continue;
      if (countdownTimers.get(code.toUpperCase())?.id === room.countdownId) continue;
      if (!room.countdownEndsAt || room.countdownEndsAt <= Date.now()) {
        await completeCountdown(code, room.countdownId);
      } else {
        scheduleCountdown(code, room.countdownId, room.countdownEndsAt);
      }
    }
  } catch {
    // Le prochain balayage réessaiera ; ne jamais casser le serveur.
  } finally {
    countdownSweepRunning = false;
  }
}, 1000);
(countdownSweep as any).unref?.();

// Mise à jour par l'hôte uniquement (jeton d'hôte ou admin).
// questions/answers/scores ne sont jamais acceptés du client : intégrité du jeu.
apiRouter.put('/rooms/:code', async (req: AuthedRequest, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const existing = await getRoom(code);
    if (!existing) return res.status(404).json({ error: 'Room not found' });
    if (existing.hostTokenHash && !isRoomHost(req, existing)) {
      return res.status(403).json({ error: "Seul l'hôte peut piloter la partie." });
    }
    const body = { ...(req.body || {}) };
    // Démarrer une partie musicale depuis un bundle périmé peut la
    // lancer sans lecteur audio (incident Survie) : refus explicite.
    if (existing.phase === 'lobby' && body.phase === 'music' && isMusicalGameType(existing.gameType)
      && rejectOutdatedClient(req, res)) return;
    const echelleEventTheme = existing.gameType==='echelle_piza' ? (await activeEvent())?.theme : null;
    if ('echelleThemePack' in body && body.echelleThemePack !== existing.echelleThemePack) {
      if (!setEchelleThemePack({ ...existing }, body.echelleThemePack, echelleEventTheme)) {
        return res.status(400).json({ error: 'Pack de thèmes Échelle Piza : choix hôte dans le salon uniquement, événement saisonnier seulement si un événement est actif.' });
      }
    }
    if ('originalDrawIntervalSec' in body) {
      if (!isNumberGameType(existing.gameType) || !setOriginalDrawIntervalSec({ ...existing }, body.originalDrawIntervalSec)) {
        return res.status(400).json({ error: 'Vitesse des numéros : entre 5 et 20 secondes.' });
      }
    }
    if ('lotoCardsPerPlayer' in body && body.lotoCardsPerPlayer !== existing.lotoCardsPerPlayer) {
      if (!setLotoCardsPerPlayer({ ...existing }, body.lotoCardsPerPlayer)) {
        return res.status(400).json({ error: 'Cartons par joueur : 1 à 4, modifiable uniquement dans le salon du Loto.' });
      }
    }
    // Joker temps en cours : quitter la manche est différé (voir
    // scheduleDeferredTransition), le reste de la mise à jour passe.
    if (existing.phase === 'music') {
      const leavesRound =
        (typeof body.phase === 'string' && body.phase !== 'music') ||
        (Number.isInteger(body.currentQ) && body.currentQ !== existing.currentQ);
      const pendingUntil = leavesRound ? pendingTimeExtensionUntil(existing, Date.now()) : null;
      if (pendingUntil) {
        scheduleDeferredTransition(
          code,
          {
            fromQ: existing.currentQ,
            phase: (typeof body.phase === 'string' ? body.phase : 'music') as Room['phase'],
            currentQ: Number.isInteger(body.currentQ) ? body.currentQ : existing.currentQ,
            interludeRound: Number.isInteger(body.interludeRound) ? body.interludeRound : undefined,
          },
          pendingUntil
        );
        delete body.phase;
        delete body.currentQ;
      }
    }
    // Échelle Piza : aucun réglage du nombre de manches. Le serveur le
    // déduit des joueurs dans le salon puis le verrouille au départ ;
    // une ancienne valeur renvoyée par un client est simplement ignorée.
    const updated = await updateRoom(code, (room) => {
      const prevPhase = room.phase;
      const prevQ = room.currentQ;
      const prevInterludeRound = room.interludeRound;
      if (typeof body.title === 'string') room.title = body.title.slice(0, 80);
      if(room.gameType==='echelle_piza' && room.phase==='lobby') syncEchelleLobbyRounds(room);
      // hostPlays passe uniquement par /host-plays (salon + joueurs synchronisés).
      // Bingo Original : pause / reprise manuelle du défilement automatique
      if (typeof body.originalAutoPaused === 'boolean') {
        setOriginalAutoPaused(room, body.originalAutoPaused);
      }
      // Bingo Original : voix des numéros (hôte/TV), défaut actif
      if (typeof body.originalVoiceEnabled === 'boolean' && isNumberGameType(room.gameType) && room.bingo) {
        room.bingo.voiceEnabled = body.originalVoiceEnabled;
      }
      // Bibliothèque de voix : hôte uniquement (jeton déjà vérifié),
      // salon ou pleine partie. Aucun tirage n'est interrompu : l'état
      // diffusé fait parler la nouvelle voix au prochain numéro, et la
      // TV suit la même salle.
      if ('originalVoiceStyle' in body && isNumberGameType(room.gameType)) {
        room.lotoVoiceStyle = normalizeLotoVoiceId(body.originalVoiceStyle);
        if (room.bingo) room.bingo.voiceStyle = room.lotoVoiceStyle;
      }
      // Bingo Original : cadence réglable par l'hôte à tout moment
      // (salon, partie, pause, arrêt d'étape), effet immédiat.
      if ('originalDrawIntervalSec' in body) {
        setOriginalDrawIntervalSec(room, body.originalDrawIntervalSec);
      }
      // Loto multi-cartons : choix hôte dans le salon, verrouillé ensuite.
      // Une valeur identique renvoyée par un ancien client (PUT salle
      // entière) est ignorée : elle ne doit pas bloquer tirage/arrêt.
      if ('lotoCardsPerPlayer' in body && body.lotoCardsPerPlayer !== room.lotoCardsPerPlayer) {
        setLotoCardsPerPlayer(room, body.lotoCardsPerPlayer);
      }
      // Échelle Piza : pack de thèmes choisi par l'hôte dans le salon,
      // verrouillé au départ. Valeur identique d'un ancien client ignorée.
      if ('echelleThemePack' in body && body.echelleThemePack !== room.echelleThemePack) {
        setEchelleThemePack(room, body.echelleThemePack, echelleEventTheme);
      }
      if (Number.isInteger(body.currentQ) && prevPhase !== 'countdown') {
        room.currentQ = Math.min(Math.max(0, body.currentQ), Math.max(0, room.questions.length - 1));
      }
      if (Number.isInteger(body.interludeRound)) room.interludeRound = body.interludeRound;
      if ('interludeComment' in body) room.interludeComment = body.interludeComment;
      if ('finalComments' in body) room.finalComments = body.finalComments;
      // Compte à rebours de départ : Démarrer depuis le salon ne lance
      // pas la manche, il lance le 5, 4, 3, 2, 1, GO serveur. La
      // phase « countdown » n'est jamais acceptée du client.
      if (prevPhase === 'countdown') {
        if (body.phase === 'lobby' || body.phase === 'scores') {
          // Annulation hôte (bouton du compte à rebours ou arrêt de
          // partie) : retour au salon, partie non commencée.
          room.phase = 'lobby';
          room.currentQ = 0;
          room.musicStartedAt = null;
          room.audioStartedRound = null;
          room.pausedAt = null;
          clearCountdownFields(room);
          if (room.gameType === 'echelle_piza') syncEchelleLobbyRounds(room);
        } else {
          // Tout autre ordre pendant le compte à rebours est ignoré :
          // impossible de sauter le départ ou de changer de manche.
          room.phase = 'countdown';
          room.currentQ = 0;
        }
      } else if (prevPhase === 'lobby' && body.phase === 'music') {
        const count = Object.keys(room.players || {}).length;
        const echelleInvalid = room.gameType === 'echelle_piza' && (count < 3 || count > 10);
        const survieInvalid = room.gameType === 'blind_survie' && count < survieMinPlayers(room.survieDifficulty);
        if (count === 0 || echelleInvalid || survieInvalid) {
          room.phase = 'lobby';
        } else {
          const now = Date.now();
          room.phase = 'countdown';
          room.currentQ = 0;
          room.answers = {};
          room.scores = {};
          room.musicStartedAt = null;
          room.audioStartedRound = null;
          room.pausedAt = null;
          room.countdownId = crypto.randomBytes(9).toString('base64url');
          room.countdownStartedAt = now + countdownLeadMs();
          room.countdownEndsAt = room.countdownStartedAt + countdownDurationMs();
          delete room.finish;
        }
      } else if (['lobby', 'music', 'reveal', 'interlude', 'scores'].includes(body.phase)) {
        room.phase = body.phase;
      }
      // Bingo Original : pas de révélation ni d'interlude pendant le
      // défilement. Un arrêt d'étape (premier clic quine/double) gèle les
      // tirages tant que l'hôte n'a pas relancé vers l'étape suivante ;
      // après carton plein, direction scores. Salon et compte à
      // rebours exclus : le premier numéro n'est tiré qu'au GO.
      if (isNumberGameType(room.gameType) && prevPhase !== 'lobby' && prevPhase !== 'countdown') {
        if (room.bingo?.stageStop && body.phase !== 'scores') {
          if (room.phase === 'music' && room.currentQ > prevQ) {
            if (!resumeOriginalStage(room) || room.currentQ >= room.questions.length) {
              room.phase = 'scores';
              room.currentQ = prevQ;
            }
          } else if (body.phase !== undefined || body.currentQ !== undefined) {
            room.phase = prevPhase === 'reveal' || prevPhase === 'interlude' ? 'music' : prevPhase;
            room.currentQ = prevQ;
          }
        } else if (room.phase === 'reveal' || room.phase === 'interlude') {
          // Ancien client « Valider » : on tire directement le numéro suivant.
          if (prevQ + 1 >= room.questions.length) {
            room.phase = 'scores';
            room.currentQ = prevQ;
          } else {
            room.phase = 'music';
            room.currentQ = prevQ + 1;
          }
        }
        if (room.bingo) room.bingo.revealAt = null;
      }
      // Retour au lobby après les scores finaux : nouvelle partie,
      // jokers réinitialisés (la revanche passe par /rematch).
      if (prevPhase === 'scores' && room.phase === 'lobby') resetRoomShopState(room);
      // Bingo musical : quitter la manche (révélation, scores ou manche
      // suivante) applique tampons et points côté serveur, une seule fois.
      // Original : tamponnage immédiat au clic, rien à appliquer ici.
      if (isBingoType(room.gameType) && !isNumberGameType(room.gameType) && prevPhase === 'music' && (room.phase !== 'music' || room.currentQ !== prevQ)) {
        applyBingoReveal(room, prevQ);
      }
      // Blind Test Survie : vies et éliminations appliquées serveur à
      // la révélation, une seule fois par manche. Dernier survivant
      // connu : la manche suivante devient les scores finaux.
      if (room.gameType === 'blind_survie' && prevPhase === 'music' && (room.phase !== 'music' || room.currentQ !== prevQ)) {
        applySurvieRevealWithShield(room, prevQ);
      }
      if (room.gameType === 'blind_survie') {
        room.interludeComment = null;
        if (room.phase === 'interlude' && prevPhase !== 'lobby') {
          // Ancien client : jamais d'interlude en Survie.
          if (room.survie?.finished || prevQ + 1 >= room.questions.length) {
            room.phase = 'scores';
            room.currentQ = prevQ;
          } else {
            room.phase = 'music';
            room.currentQ = prevQ + 1;
          }
        }
        if (room.phase === 'reveal' && prevPhase === 'music') {
          room.survieRevealEndsAt = Date.now() + survieRevealFlashMs();
        } else if (room.phase !== 'reveal') {
          room.survieRevealEndsAt = null;
        }
      }
      if (room.gameType === 'blind_survie' && room.survie?.finished
        && room.phase === 'music' && prevPhase !== 'lobby') {
        room.phase = 'scores';
        room.currentQ = prevQ;
        room.survieRevealEndsAt = null;
      }
      if(room.gameType==='echelle_piza' && prevPhase==='lobby' && room.phase==='music'){
        const count=Object.keys(room.players||{}).length;
        if(count<3||count>10){room.phase='lobby';}
        else {room.answers={};room.scores={};initEchelleRoom(room,echelleEventTheme);}
      } else if(room.gameType==='echelle_piza' && prevPhase==='reveal' && room.phase==='music'){
        nextEchelleRound(room);
      }
      if (room.phase === 'music' && (prevPhase !== 'music' || room.currentQ !== prevQ)) {
        // Nouvelle manche : l'horloge démarre côté serveur, mais le
        // compteur des jeux musicaux reste gelé jusqu'au signal de
        // lecture de l'hôte (voir /audio-started, délai de grâce borné).
        room.musicStartedAt = Date.now();
        room.audioStartedRound = null;
        room.pausedAt = null;
        // Tirage manuel pendant une pause du défilement : le compteur
        // reste figé au début de la manche jusqu'à la reprise.
        if (isNumberGameType(room.gameType) && room.bingo?.autoPaused) {
          room.bingo.autoPausedAt = Date.now();
        }
        if (prevPhase === 'lobby') {
          room.answers = {};
          room.scores = {};
          room.currentQ = 0;
          // Grilles fraîches et uniques pour tous les joueurs présents
          if (isBingoType(room.gameType)) initBingoState(room);
        }
        // Bingo Original : tirage du numéro de cette manche (serveur)
        advanceBingoDraw(room);
      }
      // Raison de fin calculée par le serveur, jamais acceptée du client.
      if ((prevPhase === 'scores' && room.phase === 'lobby')
        || (prevPhase === 'lobby' && (room.phase === 'music' || room.phase === 'countdown'))) {
        delete room.finish;
      }
      if (room.phase === 'scores' && prevPhase !== 'scores') {
        const total = room.questions.length;
        if (isNumberGameType(room.gameType)) {
          const progress = roomProgress(room);
          const carton = Object.values(room.bingo?.milestones || {}).some((m) => !!m.carton)
            || (!!room.bingo?.stageStop && room.bingo.stageStop.nextStage === null
              && room.bingo.stageStop.completedStages.includes(3));
          if (carton) {
            markRoomFinished(room, 'natural', { completed: true, progress });
          } else if (progress >= total && body.phase !== 'scores') {
            markRoomFinished(room, 'natural', { completed: false, progress: total });
          } else {
            markRoomFinished(room, 'host_stopped', { completed: false, progress });
          }
        } else {
          const reached = prevPhase === 'lobby' ? 0 : prevPhase === 'interlude'
            ? (prevInterludeRound ?? prevQ) + 1
            : prevQ + 1;
          // Survie : vraie fin = dernier survivant désigné, pas les
          // 150 titres épuisés. Arrêt hôte avant = non comptabilisée.
          const survieCompleted = room.gameType === 'blind_survie' && !!room.survie?.finished;
          const completed = survieCompleted || (total > 0
            && (prevPhase === 'reveal' || prevPhase === 'interlude')
            && reached >= total);
          markRoomFinished(room, completed ? 'natural' : 'host_stopped', {
            completed,
            progress: room.gameType === 'blind_survie'
              ? Math.min(total, Math.max(0, reached))
              : completed ? total : Math.min(total, Math.max(0, reached)),
          });
        }
      } else if (room.phase === 'scores' && !room.finish) {
        const legacy = roomFinish(room);
        if (legacy) room.finish = legacy;
      }
      return room;
    });
    if (!updated) return res.status(404).json({ error: 'Room not found' });
    if (updated.phase === 'countdown' && updated.countdownId && updated.countdownEndsAt) {
      scheduleCountdown(code, updated.countdownId, updated.countdownEndsAt);
    } else {
      cancelCountdownTimer(code);
    }
    broadcastToRoom(code, 'room:update', updated);
    scheduleSurvieAuto(code, updated);
    if (updated.phase === 'scores') await recordFinishedRoom(code, updated);
    // Pack rejoué terminé : meilleur score + compteur dans son dossier
    if (updated.phase === 'scores' && roomFinish(updated)?.completed && updated.packId && !updated.packRecorded) {
      const pack = (await getAllSavedGames())[updated.packId];
      if (pack) {
        const entries = Object.entries(updated.scores || {});
        const [bestId, bestScore] = entries.sort((a, b) => b[1] - a[1])[0] || ['', 0];
        pack.plays = (pack.plays || 0) + 1;
        pack.lastPlayedAt = Date.now();
        if (bestScore > (pack.bestScore || 0)) {
          pack.bestScore = bestScore;
          pack.bestPlayer = updated.players?.[bestId]?.name || '';
        }
        await saveSavedGame(pack.id, pack);
      }
      await updateRoom(code, (room) => { room.packRecorded = true; return room; });
    }
    res.json(sanitizeRoom(updated));
  } catch (err) {
    res.status(500).json({ error: 'Failed to update room' });
  }
});


// Relancer le tirage de playlist dans la même catégorie (hôte, lobby)
apiRouter.post('/rooms/:code/reroll-playlist', async (req: AuthedRequest, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const existing = await getRoom(code);
    if (!existing) return res.status(404).json({ error: 'Room not found' });
    if (existing.hostTokenHash && !isRoomHost(req, existing)) return res.status(403).json({ error: "Seul l'hôte peut relancer le tirage." });
    if (existing.phase !== 'lobby' || !isPlaylistGameType(existing.gameType) || !existing.categoryId) {
      return res.status(400).json({ error: 'Tirage relançable uniquement dans le salon d\'attente d\'un jeu musical.' });
    }
    if (existing.gameType === 'blind_survie') {
      const picked = pickSurviePlaylist(existing.categoryId, [existing.playlistTitle]);
      if (!picked) return res.status(404).json({ error: 'Thème survie introuvable.' });
      const updatedSurvie = await updateRoom(code, (room) => {
        room.playlistTitle = picked.title;
        room.categoryName = picked.theme.name;
        room.title = `${picked.theme.name} — ${picked.title}`.slice(0, 80);
        room.questions = structuredClone(picked.questions);
        room.currentQ = 0; room.answers = {}; room.scores = {}; room.packRecorded = false;
        delete room.survie;
        return room;
      });
      broadcastToRoom(code, 'room:update', updatedSurvie);
      return res.json(sanitizeRoom(updatedSurvie));
    }
    const state = await ensurePlaylistCategoriesMigrated();
    const category = state.categories.find((c) => c.id === existing.categoryId && c.gameType === existing.gameType);
    if (!category) return res.status(404).json({ error: 'Catégorie introuvable.' });
    if (!isCategoryVisible(category) && !req.auth?.isAdmin) {
      return res.status(403).json({ error: 'Cette catégorie est masquée : le tirage ne peut pas être relancé. La partie déjà tirée peut continuer.' });
    }
    if (isSeasonalCategory(category) && !req.auth?.isAdmin && !(await areSeasonalCategoriesOpen(category))) {
      return res.status(403).json({ error: `L'événement ${category.name} est terminé : le tirage ne peut pas être relancé. La partie déjà tirée peut continuer.` });
    }
    const key = `${existing.gameType}:${category.id}`;
    const pack = pickRandomPlaylist(Object.values(await peekAllSavedGames()), existing.gameType, category.id, [existing.packId, state.lastDrawn[key]]);
    if (!pack) return res.status(400).json({ error: 'Aucune playlist dans cette catégorie.' });
    await mutatePlaylistCategoryState((st) => { st.lastDrawn[key] = pack.id; return true; });
    const updated = await updateRoom(code, (room) => {
      room.packId = pack.id;
      room.playlistTitle = pack.title;
      room.categoryName = category.name;
      room.title = `${category.name} — ${pack.title}`.slice(0, 80);
      room.questions = structuredClone((pack.questions || []).slice(0, 80));
      if (isBingoType(room.gameType)) {
        room.questions = dedupePool(room.questions).sort(() => Math.random() - 0.5).slice(0, BINGO_PRESETS[room.gameType].poolSize);
        initBingoState(room);
      }
      room.currentQ = 0; room.answers = {}; room.scores = {}; room.packRecorded = false;
      return room;
    });
    broadcastToRoom(code, 'room:update', updated);
    res.json(sanitizeRoom(updated));
  } catch (err) {
    res.status(500).json({ error: 'Failed to reroll playlist' });
  }
});

// Changer de catégorie sans changer de salle (hôte, salon uniquement).
// Le code, le QR, les joueurs, la TV appairée et les réglages du salon
// restent en place ; seule la playlist est retirée dans la nouvelle
// catégorie. « Autre playlist » ci-dessus reste le tirage dans la
// catégorie actuelle.
apiRouter.post('/rooms/:code/change-category', async (req: AuthedRequest, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const existing = await getRoom(code);
    if (!existing) return res.status(404).json({ error: 'Room not found' });
    if (existing.hostTokenHash && !isRoomHost(req, existing)) {
      return res.status(403).json({ error: "Seul l'hôte peut changer de catégorie." });
    }
    const categoryId = typeof req.body?.categoryId === 'string' ? req.body.categoryId.trim() : '';
    if (!categoryId) return res.status(400).json({ error: 'Choisis une catégorie.' });
    if (existing.phase !== 'lobby' || !isPlaylistGameType(existing.gameType) || !existing.categoryId) {
      return res.status(400).json({ error: 'Catégorie modifiable uniquement dans le salon d’attente d’un jeu musical.' });
    }
    if (categoryId === existing.categoryId) return res.json(sanitizeRoom(existing));

    const resetLobbyDraw = (room: Room) => {
      room.currentQ = 0;
      room.answers = {};
      room.scores = {};
      room.musicStartedAt = null;
      room.audioStartedRound = null;
      room.pausedAt = null;
      room.interludeComment = null;
      room.finalComments = null;
      room.packRecorded = false;
      delete room.finish;
      delete room.countdownId;
      room.countdownStartedAt = null;
      room.countdownEndsAt = null;
    };

    if (existing.gameType === 'blind_survie') {
      const picked = pickSurviePlaylist(categoryId);
      if (!picked) return res.status(404).json({ error: 'Thème survie introuvable. Choisis un des 12 thèmes permanents.' });
      const updatedSurvie = await updateRoom(code, (room) => {
        if (room.phase !== 'lobby' || room.gameType !== 'blind_survie') return null;
        room.categoryId = `blind_survie:${picked.theme.slug}`;
        room.categoryName = picked.theme.name;
        room.playlistTitle = picked.title;
        room.title = `${picked.theme.name} — ${picked.title}`.slice(0, 80);
        room.questions = structuredClone(picked.questions);
        delete room.packId;
        delete room.packOwnerUid;
        delete room.survie;
        resetLobbyDraw(room);
        return room;
      });
      if (!updatedSurvie) return res.status(400).json({ error: 'La partie a déjà démarré : catégorie verrouillée.' });
      broadcastToRoom(code, 'room:update', updatedSurvie);
      return res.json(sanitizeRoom(updatedSurvie));
    }

    const state = await ensurePlaylistCategoriesMigrated();
    const category = state.categories.find((c) => c.id === categoryId && c.gameType === existing.gameType);
    if (!category) return res.status(404).json({ error: 'Catégorie introuvable pour ce jeu.' });
    if (!isCategoryVisible(category) && !req.auth?.isAdmin) {
      return res.status(403).json({ error: 'Cette catégorie est masquée pour le moment.' });
    }
    if (isSeasonalCategory(category) && !req.auth?.isAdmin && !(await areSeasonalCategoriesOpen(category))) {
      return res.status(403).json({ error: `L'événement ${category.name} n'est pas actif pour le moment.` });
    }
    const allPacks = Object.values(await peekAllSavedGames());
    const key = `${existing.gameType}:${category.id}`;
    const pack = pickRandomPlaylist(allPacks, existing.gameType, category.id, [state.lastDrawn[key]]);
    if (!pack) return res.status(400).json({ error: 'Aucune playlist dans cette catégorie pour le moment.' });

    let questions = structuredClone((pack.questions || []).slice(0, 80));
    let bingoCompleted = 0;
    if (isBingoType(existing.gameType)) {
      const preset = BINGO_PRESETS[existing.gameType];
      questions = dedupePool(questions);
      if (questions.length < preset.poolSize) {
        const hiddenIds = new Set(
          state.categories.filter((c) => !isCategoryVisible(c)).map((c) => c.id)
        );
        const completionPacks = allPacks.filter(
          (candidate) => !candidate.categoryId || !hiddenIds.has(candidate.categoryId) || candidate.categoryId === category.id
        );
        const candidates = completionCandidates(
          completionPacks,
          existing.gameType,
          req.auth?.uid || '',
          true,
          questions
        ).sort(() => Math.random() - 0.5);
        const extra = candidates.slice(0, preset.poolSize - questions.length);
        bingoCompleted = extra.length;
        questions = [...questions, ...extra];
      }
      if (questions.length < preset.poolSize) {
        return res.status(400).json({
          error: `Il faut ${preset.poolSize} titres pour ce bingo, cette catégorie n'en fournit que ${questions.length}.`,
        });
      }
      questions = questions.sort(() => Math.random() - 0.5).slice(0, preset.poolSize);
    }

    const updated = await updateRoom(code, (room) => {
      if (room.phase !== 'lobby' || room.gameType !== existing.gameType) return null;
      room.categoryId = category.id;
      room.categoryName = category.name;
      room.packId = pack.id;
      room.packOwnerUid = pack.ownerUid;
      room.playlistTitle = pack.title;
      room.title = `${category.name} — ${pack.title}`.slice(0, 80);
      room.questions = structuredClone(questions);
      resetLobbyDraw(room);
      if (isBingoType(room.gameType)) {
        initBingoState(room);
        if (room.bingo) {
          if (bingoCompleted > 0) room.bingo.poolCompletedFromLibrary = bingoCompleted;
          else delete room.bingo.poolCompletedFromLibrary;
        }
      }
      return room;
    });
    if (!updated) return res.status(400).json({ error: 'La partie a déjà démarré : catégorie verrouillée.' });
    await mutatePlaylistCategoryState((st) => { st.lastDrawn[key] = pack.id; return true; });
    broadcastToRoom(code, 'room:update', updated);
    res.json(sanitizeRoom(updated));
  } catch (err) {
    res.status(500).json({ error: 'Failed to change category' });
  }
});

// ── Audio hôte : extrait Deezer natif + compteur synchronisé ──
// Le widget Deezer mettait 4 à 6 s à produire du son sur téléphone.
// L'hôte joue désormais l'extrait 30 s de l'API Deezer dans un <audio>
// natif préchargé, et signale le début réel de lecture : le serveur
// décale alors le départ du compteur à l'instant audible.
const previewCache = new Map<string, { preview: string | null; at: number }>();
const previewInFlight = new Map<string, Promise<string | null>>();

async function fetchDeezerPreview(trackId: string): Promise<string | null> {
  const cached = previewCache.get(trackId);
  // Cache positif 5 min, négatif 30 s seulement (échec transitoire Deezer)
  if (cached && Date.now() - cached.at < (cached.preview ? 5 * 60 * 1000 : 30 * 1000)) {
    return cached.preview;
  }
  // Coalescence : hôte + TV + préchargement demandent souvent le même
  // extrait en même temps, un seul appel Deezer part.
  const pending = previewInFlight.get(trackId);
  if (pending) return pending;
  const request = (async () => {
    let preview: string | null = null;
    try {
      const resp = await fetch(`https://api.deezer.com/track/${encodeURIComponent(trackId)}`, {
        signal: AbortSignal.timeout(5000),
      });
      if (resp.ok) {
        const data: any = await resp.json();
        preview = typeof data?.preview === 'string' && data.preview ? data.preview : null;
      }
    } catch (err) {
      console.error('[DEEZER] Track preview fetch error:', err);
    }
    previewCache.set(trackId, { preview, at: Date.now() });
    if (previewCache.size > 5000) {
      const oldest = previewCache.keys().next().value;
      if (oldest) previewCache.delete(oldest);
    }
    return preview;
  })();
  previewInFlight.set(trackId, request);
  try {
    return await request;
  } finally {
    previewInFlight.delete(trackId);
  }
}

// Extrait audio d'un titre (URL seule, aucun titre/artiste renvoyé)
apiRouter.get('/music/track/:id', async (req: Request, res: Response) => {
  const id = getParam(req.params.id);
  if (!/^\d{1,12}$/.test(id)) return res.status(400).json({ error: 'Id invalide.' });
  if (!rateLimit(`track:${clientIp(req)}`, 120, 60 * 1000)) {
    return res.status(429).json({ error: 'Trop de requêtes. Réessaie dans une minute.' });
  }
  const preview = await fetchDeezerPreview(id);
  res.json({ preview });
});

// Préchargement de la manche suivante pendant révélation/interlude :
// réservé à l'hôte (jeton), renvoie uniquement l'URL d'extrait de la
// manche suivante, sans titre, artiste ni identifiant de titre.
apiRouter.post('/rooms/:code/preload-next', async (req: AuthedRequest, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const room = await getRoom(code);
    if (!room) return res.status(404).json({ error: 'Room not found' });
    if (room.hostTokenHash && !isRoomHost(req, room)) {
      // TV appairée sur cette salle : même droit de préchargement,
      // URL d'extrait seule, aucun titre ni réponse.
      const header = req.headers.authorization || '';
      const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : '';
      const resolved = token
        ? await mutateTv((state) => ({ state, result: resolveTvState(state, token) }))
        : null;
      if (!resolved || resolved.roomCode !== code) {
        return res.status(403).json({ error: "Seul l'hôte peut précharger l'audio." });
      }
    }
    if (!isMusicalGameType(room.gameType)) return res.json({ round: null, preview: null });
    const baseRound = room.phase === 'interlude' ? (room.interludeRound ?? room.currentQ) : room.currentQ;
    const nextRound = room.phase === 'lobby' ? room.currentQ : baseRound + 1;
    const preloadPhases = room.gameType === 'blind_survie'
      ? ['lobby', 'music', 'reveal']
      : ['lobby', 'reveal', 'interlude'];
    if (!preloadPhases.includes(room.phase) || nextRound >= room.questions.length) {
      return res.json({ round: null, preview: null });
    }
    const url = room.questions[nextRound]?.url || '';
    const trackId = url.match(/track\/(\d+)/)?.[1];
    if (!trackId) return res.json({ round: nextRound, preview: null });
    const preview = await fetchDeezerPreview(trackId);
    res.json({ round: nextRound, preview });
  } catch (err) {
    console.error('[AUDIO] preload-next error:', err);
    res.status(500).json({ error: 'Préchargement impossible' });
  }
});

// Extrait Deezer disparu (droits, readable=false, preview vide) :
// l'hôte le signale au préchargement, le serveur échange la question
// visée avec la première suivante jouable. Jamais de manche
// silencieuse à cause d'un titre, jamais de réponse déjà donnée
// invalidée (échange refusé si la manche a des réponses).
const ensurePlayableInFlight = new Map<string, Promise<{ swapped: boolean; round: number; preview: string | null }>>();
apiRouter.post('/rooms/:code/ensure-playable', async (req: AuthedRequest, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const room = await getRoom(code);
    if (!room) return res.status(404).json({ error: 'Room not found' });
    if (room.hostTokenHash && !isRoomHost(req, room)) {
      return res.status(403).json({ error: "Seul l'hôte peut vérifier l'audio." });
    }
    const round = Number.isInteger(req.body?.round) ? req.body.round : -1;
    if (!isMusicalGameType(room.gameType) || round < 0 || round >= room.questions.length
      || !['lobby', 'countdown', 'music', 'reveal', 'interlude'].includes(room.phase)) {
      return res.json({ swapped: false, round, preview: null });
    }
    const key = `${code}:${round}`;
    let pending = ensurePlayableInFlight.get(key);
    if (!pending) {
      pending = (async () => {
        const fresh = await getRoom(code);
        if (!fresh || round >= fresh.questions.length) return { swapped: false, round, preview: null };
        if (fresh.phase === 'music' && round === fresh.currentQ
          && Object.keys(fresh.answers?.[round] || {}).length > 0) {
          return { swapped: false, round, preview: null };
        }
        const trackIdOf = (index: number) => fresh.questions[index]?.url.match(/track\/(\d+)/)?.[1] || null;
        const currentTrackId = trackIdOf(round);
        const currentPreview = currentTrackId ? await fetchDeezerPreview(currentTrackId) : null;
        if (currentPreview) return { swapped: false, round, preview: currentPreview };
        const previewByTrackId = new Map<string, string | null>();
        for (let i = round + 1; i < fresh.questions.length; i++) {
          const candidateId = trackIdOf(i);
          if (!candidateId || previewByTrackId.has(candidateId)) continue;
          const preview = await fetchDeezerPreview(candidateId);
          previewByTrackId.set(candidateId, preview);
          if (preview) break;
        }
        const swapIndex = playableSwapIndex(fresh.questions, round, previewByTrackId);
        if (swapIndex < 0) {
          // Dernière manche Survie sans extrait : aucun échange
          // possible dans la partie, on remplace par un titre jouable
          // du même thème, absent de la partie.
          if (fresh.gameType !== 'blind_survie' || !fresh.categoryId) {
            return { swapped: false, round, preview: null };
          }
          const theme = survieThemeByCategoryId(fresh.categoryId);
          if (!theme) return { swapped: false, round, preview: null };
          const usedUrls = new Set(fresh.questions.map((q) => q.url));
          let replacement: Question | null = null;
          let replacementPreview: string | null = null;
          let checked = 0;
          for (const playlist of theme.playlists) {
            for (const candidate of playlist.questions) {
              if (usedUrls.has(candidate.url) || checked >= 40) continue;
              const candidateId = candidate.url.match(/track\/(\d+)/)?.[1];
              if (!candidateId) continue;
              checked += 1;
              const preview = await fetchDeezerPreview(candidateId);
              if (preview) {
                replacement = candidate;
                replacementPreview = preview;
                break;
              }
            }
            if (replacement) break;
          }
          if (!replacement) return { swapped: false, round, preview: null };
          let replaced = false;
          const updated = await updateRoom(code, (current) => {
            if (round >= current.questions.length) return null;
            if (Object.keys(current.answers?.[round] || {}).length > 0) return null;
            current.questions[round] = { ...replacement! };
            replaced = true;
            return current;
          });
          if (updated && replaced) broadcastToRoom(code, 'room:update', updated);
          return { swapped: replaced, round, preview: replaced ? replacementPreview : null };
        }
        let swapped = false;
        const updated = await updateRoom(code, (current) => {
          if (round >= current.questions.length || swapIndex >= current.questions.length) return null;
          // La salle a pu avancer pendant les vérifications Deezer :
          // ne jamais échanger une manche déjà répondue ou dépassée.
          if (current.phase === 'music' && round < current.currentQ) return null;
          if (Object.keys(current.answers?.[round] || {}).length > 0) return null;
          const question = current.questions[round];
          current.questions[round] = current.questions[swapIndex];
          current.questions[swapIndex] = question;
          swapped = true;
          return current;
        });
        if (updated && swapped) broadcastToRoom(code, 'room:update', updated);
        const swappedTrackId = trackIdOf(swapIndex);
        return {
          swapped,
          round,
          preview: swapped && swappedTrackId ? previewByTrackId.get(swappedTrackId) || null : null,
        };
      })();
      ensurePlayableInFlight.set(key, pending);
      void pending.finally(() => ensurePlayableInFlight.delete(key));
    }
    res.json(await pending);
  } catch (err) {
    console.error('[AUDIO] ensure-playable error:', err);
    res.status(500).json({ error: 'Vérification audio impossible' });
  }
});

// Signal de l'hôte : l'audio de la manche joue réellement. Le serveur
// décale le départ du compteur à cet instant, une fois par manche.
apiRouter.post('/rooms/:code/audio-started', async (req: AuthedRequest, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const existing = await getRoom(code);
    if (!existing) return res.status(404).json({ error: 'Room not found' });
    if (existing.hostTokenHash && !isRoomHost(req, existing)) {
      return res.status(403).json({ error: "Seul l'hôte peut signaler la lecture." });
    }
    const round = Number.isInteger(req.body?.round) ? req.body.round : -1;
    let applied = false;
    const updated = await updateRoom(code, (room) => {
      const now = Date.now();
      const prevEffectiveStart = effectiveMusicStartedAt(room, now);
      applied = applyAudioStarted(room, round, now);
      // Deadline personnelle du joker temps décalée comme le compteur.
      if (applied && room.musicStartedAt) shiftTimeBonuses(room, room.musicStartedAt - prevEffectiveStart);
      return room;
    });
    if (updated && applied) {
      broadcastToRoom(code, 'room:update', updated);
      scheduleSurvieAuto(code, updated);
    }
    res.json({ applied });
  } catch (err) {
    console.error('[AUDIO] audio-started error:', err);
    res.status(500).json({ error: 'Signal de lecture impossible' });
  }
});

// Commentaire d'interlude : verrou de génération puis publication.
// Un seul onglet hôte génère (claim), premier commentaire publié gagne.
apiRouter.post('/rooms/:code/interlude-comment', async (req: AuthedRequest, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const existing = await getRoom(code);
    if (!existing) return res.status(404).json({ error: 'Room not found' });
    if (existing.hostTokenHash && !isRoomHost(req, existing)) {
      return res.status(403).json({ error: "Seul l'hôte peut générer le commentaire." });
    }
    const body = req.body || {};
    const round = Number.isInteger(body.round) ? body.round : -1;
    const claimId = typeof body.claimId === 'string' ? body.claimId.slice(0, 64) : '';
    if (round < 0 || !claimId) return res.status(400).json({ error: 'Requête invalide.' });
    let granted = false;
    const updated = await updateRoom(code, (room) => {
      granted = body.action === 'publish'
        ? publishInterludeComment(room, round, claimId, String(body.comment || '').slice(0, 500), String(body.emoji || '🎤').slice(0, 8))
        : claimInterludeComment(room, round, claimId);
      return room;
    });
    if (updated && granted) broadcastToRoom(code, 'room:update', updated);
    res.json({ granted });
  } catch (err) {
    res.status(500).json({ error: 'Interlude comment failed' });
  }
});

// ── Commentaires de partie : le serveur décide IA ou banque ──
// Règle de Xavier : seul l'administrateur génère des réponses grâce à
// l'IA. Hôte connecté en admin (jeton d'hôte + compte admin) et réglage
// « Commentaires IA (admin) » activé : génération IA comme avant
// (Studio IA, secours banque si échec). Sinon — hôte non-admin, invité,
// admin simple joueur, ou réglage désactivé — banque préenregistrée,
// aucun appel IA.
function hasHostToken(req: AuthedRequest, room: Room): boolean {
  const hostToken = String(req.headers['x-host-token'] || '');
  return !!hostToken && !!room.hostTokenHash &&
    safeEqualString(hashHostToken(hostToken), room.hostTokenHash);
}

function parseAiJsonServer(text: string): any {
  let clean = (text || '').trim();
  if (clean.startsWith('`')) clean = clean.slice(clean.indexOf('\n') + 1);
  const fenceEnd = clean.lastIndexOf('`');
  if (fenceEnd > 0 && clean.slice(fenceEnd - 2, fenceEnd + 1) === '```') {
    clean = clean.slice(0, fenceEnd - 2).trim();
  }
  const start = clean.indexOf('{');
  const end = clean.lastIndexOf('}');
  if (start > -1 && end > start) clean = clean.slice(start, end + 1);
  return JSON.parse(clean);
}

async function callCommentAi(
  choice: { provider: 'claude' | 'gemini'; model: string },
  built: { system: string; prompt: string },
  usage: 'interlude' | 'finalScores',
  validate: (data: any) => boolean
): Promise<any | null> {
  const attempt = async (c: { provider: 'claude' | 'gemini'; model: string }) => {
    const result = await callAiProvider({
      provider: c.provider,
      model: c.model,
      system: built.system,
      prompt: built.prompt,
      maxTokens: 1000,
      temperature: 1,
      usage,
    });
    const parsed = parseAiJsonServer(result.text);
    if (!validate(parsed)) throw new Error('Réponse IA inattendue');
    return parsed;
  };
  try {
    return await attempt(choice);
  } catch {
    const other = choice.provider === 'claude' ? 'gemini' : 'claude';
    const fallback = defaultProviderChoice(usage);
    try {
      return await attempt(
        fallback.provider === other
          ? fallback
          : { provider: other, model: other === 'claude' ? 'claude-sonnet-5-5' : 'gemini-3.8-flash' }
      );
    } catch {
      return null;
    }
  }
}

apiRouter.post('/rooms/:code/comment', async (req: AuthedRequest, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const room = await getRoom(code);
    if (!room) return res.status(404).json({ error: 'Room not found' });
    if (room.hostTokenHash && !hasHostToken(req, room)) {
      return res.status(403).json({ error: "Seul l'hôte peut demander le commentaire." });
    }
    const kind = (req.body || {}).kind;
    if (kind !== 'interlude' && kind !== 'final') {
      return res.status(400).json({ error: 'Type de commentaire invalide.' });
    }

    const players = Object.values(room.players || {});
    const sorted = [...players].sort((a, b) => (room.scores?.[b.id] || 0) - (room.scores?.[a.id] || 0));
    const leader = sorted[0];
    const loser = sorted[sorted.length - 1];
    const full = await getAppConfig();
    const studio = isStudioGameType(room.gameType)
      ? normalizeStudioConfig(room.gameType, full.prompts?.[room.gameType])
      : null;
    const style = studio?.settings.comments.style || 'drole';
    const aiAllowed =
      !!req.auth?.isAdmin &&
      hasHostToken(req, room) &&
      full.config?.commentMode !== 'bank' &&
      !!studio;
    const bank = loadCommentBank(DATA_DIR);
    const used = new Set(room.usedCommentKeys || []);
    const pick = (situation: CommentSituation, vars: Record<string, string | number>) => {
      const picked = pickBankComment(style, situation, vars, used, Math.random, bank);
      used.add(picked.key);
      return picked;
    };
    const baseVars = {
      leader: leader?.name || '',
      loser: loser?.name || '',
      winner: leader?.name || '',
    };

    if (kind === 'interlude') {
      const round = Number.isInteger((req.body || {}).round)
        ? (req.body as any).round
        : room.interludeRound ?? room.currentQ;
      if (room.interludeComment?.comment && room.interludeComment.round === round) {
        return res.json({
          source: 'existing',
          comment: room.interludeComment.comment,
          emoji: room.interludeComment.emoji || '🎤',
        });
      }
      const claimId = crypto.randomBytes(8).toString('hex');
      let granted = false;
      await updateRoom(code, (r) => {
        granted = claimInterludeComment(r, round, claimId);
        return r;
      });
      if (!granted) {
        const fresh = await getRoom(code);
        return res.json({
          source: 'existing',
          comment: fresh?.interludeComment?.comment || '',
          emoji: fresh?.interludeComment?.emoji || '🎤',
        });
      }
      const ctx = buildInterludeContext(room, round);
      let comment = '';
      let emoji = ctx.fallbackEmoji;
      let source: 'ai' | 'bank' = 'bank';
      if (aiAllowed && studio && isStudioGameType(room.gameType)) {
        const built = buildCommentPrompt(room.gameType, 'interlude', studio, {
          seed: Math.random().toString(36).slice(2, 6),
          round: round + 1,
          answer: ctx.answerLabel,
          correct: ctx.answeredCorrectly.length,
          total: players.length,
          found: ctx.answeredCorrectly.join(', ') || 'absolument personne 💀',
          scores: sorted.map((p) => `${p.name} ${room.scores?.[p.id] || 0}pts`).join(' | '),
          leader: leader?.name || '?',
          loser: loser?.name || '?',
          announcements: ctx.announcements,
          suspense: ctx.suspense,
          context: ctx.context,
        });
        const ai = await callCommentAi(
          studio.settings.providers.interlude,
          built,
          'interlude',
          (d) => typeof d?.comment === 'string' && !!d.comment.trim()
        );
        if (ai?.comment) {
          comment = String(ai.comment).slice(0, 500);
          emoji = String(ai.emoji || '🎤').slice(0, 8);
          source = 'ai';
        }
      }
      if (!comment) {
        const announcements = (room.bingo?.announcements || []).filter((a) => a.round === round);
        const top = announcements[announcements.length - 1];
        let situation: CommentSituation;
        let name = ctx.answeredCorrectly[0] || leader?.name || '';
        if (top && (top.kind === 'quine' || top.kind === 'double' || top.kind === 'carton')) {
          situation = top.kind;
          name = room.players?.[top.playerId]?.name || name;
        } else if (ctx.answeredCorrectly.length) {
          situation = 'correct';
        } else {
          const anyAnswer =
            Object.keys(room.answers?.[round] || {}).length > 0 ||
            Object.keys(room.bingo?.attempts?.[String(round)] || {}).length > 0;
          situation = anyAnswer ? 'wrong' : 'nobody';
          name = loser?.name || name;
        }
        const picked = pick(situation, {
          ...baseVars,
          name,
          answer: ctx.answerLabel,
          score: room.scores?.[sorted.find((p) => p.name === name)?.id || ''] || 0,
        });
        comment = picked.text;
        emoji = picked.emoji;
        source = 'bank';
      }
      const updated = await updateRoom(code, (r) => {
        publishInterludeComment(r, round, claimId, comment, emoji);
        r.usedCommentKeys = Array.from(used).slice(-200);
        return r;
      });
      if (updated) broadcastToRoom(code, 'room:update', updated);
      return res.json({ source, comment, emoji });
    }

    // Scores finaux
    if (room.finalComments?.globalComment) {
      return res.json({ source: 'existing', ...room.finalComments });
    }
    let globalComment = '';
    let playerComments: Record<string, string> = {};
    let source: 'ai' | 'bank' = 'bank';
    if (aiAllowed && studio && isStudioGameType(room.gameType)) {
      const ranking = sorted.map((p, i) => `${i + 1}. ${p.name} : ${room.scores?.[p.id] || 0} pts`).join('\n');
      const ecart = sorted.length > 1
        ? (room.scores?.[sorted[0].id] || 0) - (room.scores?.[sorted[sorted.length - 1].id] || 0)
        : 0;
      const built = buildCommentPrompt(room.gameType, 'finalScores', studio, {
        seed: Math.random().toString(36).slice(2, 6),
        ranking,
        ecart,
        playerIds: '{' + sorted.map((p) => `"${p.id}":"commentaire pour ${p.name}"`).join(',') + '}',
      });
      const ai = await callCommentAi(
        studio.settings.providers.finalScores,
        built,
        'finalScores',
        (d) => typeof d?.globalComment === 'string' && !!d.globalComment.trim()
      );
      if (ai?.globalComment) {
        globalComment = String(ai.globalComment).slice(0, 500);
        for (const p of sorted) {
          const c = ai.playerComments?.[p.id];
          if (typeof c === 'string' && c.trim()) playerComments[p.id] = c.slice(0, 300);
        }
        source = 'ai';
      }
    }
    if (!globalComment) {
      globalComment = pick('final', {
        ...baseVars,
        name: leader?.name || '',
        score: leader ? room.scores?.[leader.id] || 0 : 0,
      }).text;
      source = 'bank';
    }
    sorted.forEach((p, i) => {
      if (playerComments[p.id]) return;
      const situation: CommentSituation =
        sorted.length > 1 && i === sorted.length - 1 ? 'last' : i <= 2 ? 'podium' : 'final';
      playerComments[p.id] = pick(situation, {
        ...baseVars,
        name: p.name,
        score: room.scores?.[p.id] || 0,
      }).text;
    });
    const finalComments = { globalComment, playerComments };
    const updated = await updateRoom(code, (r) => {
      if (!r.finalComments?.globalComment) r.finalComments = finalComments;
      r.usedCommentKeys = Array.from(used).slice(-200);
      return r;
    });
    if (updated) broadcastToRoom(code, 'room:update', updated);
    return res.json({ source, ...finalComments });
  } catch (err) {
    res.status(500).json({ error: 'Commentaire de partie impossible' });
  }
});

// ── Récompenses de fin de partie, calculées côté serveur ──
// Le client ne fait que demander ; XP, étoiles, badges et stats sont
// recalculés depuis les réponses/scores stockés de la partie terminée,
// une seule fois par partie et par manche de revanche (marqueur interne).

apiRouter.post('/rooms/:code/award', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const room = await getRoom(code);
    if (!room) return res.status(404).json({ error: 'Room not found' });
    if (room.phase !== 'scores') {
      return res.status(409).json({ error: "La partie n'est pas terminée." });
    }
    const uid = req.auth!.uid;
    const myId = 'u' + uid;
    const playersList = Object.values(room.players || {});
    const me = playersList.find((p) => p.id === myId);
    if (!me || (me.uid && me.uid !== uid)) {
      return res.status(403).json({ error: "Tu n'as pas joué dans cette partie." });
    }
    // Spectateur survie arrivé après le départ : aucune récompense,
    // aucune statistique, il n'a pas joué la partie.
    if (room.gameType === 'blind_survie' && room.survie?.players[myId]?.spectator) {
      return res.status(403).json({ error: "Tu étais spectateur de cette partie survie." });
    }
    const marker = `${code}:${room.createdAt || 0}:${room.rematchCount || 0}`;
    // Double armé : état interne serveur uniquement (jamais le champ
    // public, qu'un client ne peut de toute façon pas écrire).
    const doubleArmed = !!room.shopInternal?.players?.[myId]?.doubleArmed;
    const protectedRound = shieldProtectedRound(room, myId);

    const sorted = [...playersList].sort(
      (a, b) => (room.scores?.[b.id] || 0) - (room.scores?.[a.id] || 0)
    );
    const finish = roomFinish(room);
    const completed = !!finish?.completed;
    const startedCount = room.gameType === 'blind_survie' && room.survie
      ? room.survie.startedPlayerIds.length : playersList.length;
    const countedRanking = completed && startedCount >= 3;
    let earned = 0;
    let correct = 0;
    let answered = 0;
    let fastCount = 0;
    let currentStreak = 0;
    let maxStreak = 0;
    let currentStreakPoints = 0;
    let maxStreakPoints = 0;
    let fastestTime = 99;
    // Survie : manches réellement jouées, pas les 150 titres.
    const nQ = room.gameType === 'blind_survie' && room.survie
      ? Math.min(room.questions.length, room.survie.lastAppliedRound + 1)
      : room.questions.length;
    for (let i = 0; i < nQ; i++) {
      const a = room.answers?.[i]?.[myId];
      if (a) {
        answered++;
        earned += 5;
        if (a.time != null && a.time > 0 && a.time < fastestTime) fastestTime = a.time;
        if (a.choice === room.questions[i].answer) {
          correct++;
          currentStreak++;
          currentStreakPoints += Math.max(0, a.points || 0);
          if (currentStreak > maxStreak
            || (currentStreak === maxStreak && currentStreakPoints > maxStreakPoints)) {
            maxStreak = currentStreak;
            maxStreakPoints = currentStreakPoints;
          }
          const timeTaken = a.time || 0;
          if (timeTaken > 0 && timeTaken < 3) {
            fastCount++;
            earned += 15;
          } else if (timeTaken > 0 && timeTaken < 5) {
            earned += 12;
          } else {
            earned += 10;
          }
        } else if (i === protectedRound) {
          // Bouclier : série préservée, manche toujours à 0 point et
          // pas comptée comme bonne réponse.
          continue;
        } else {
          currentStreak = 0;
          currentStreakPoints = 0;
        }
      } else {
        currentStreak = 0;
        currentStreakPoints = 0;
      }
    }
    const survieRank = room.gameType === 'blind_survie' ? room.survie?.players[myId]?.rank : undefined;
    const rank = survieRank ? survieRank - 1 : sorted.findIndex((p) => p.id === myId);
    // Échelle Piza : base coopérative pour tout le monde, plus une part
    // des points individuels cumulés ; le rang ajoute ensuite son bonus.
    if (room.gameType === 'echelle_piza' && completed) earned += 20 + Math.min(40, Math.floor((room.scores?.[myId] || 0) / 50));
    // Survie : base de fin + manches survécues + difficulté
    // (Légende > Habitué > Débutant), sans déséquilibrer l'économie.
    const survieMe = room.gameType === 'blind_survie' ? room.survie?.players[myId] : undefined;
    const survieDifficultyBonus = room.survieDifficulty === 'legende' ? 30 : room.survieDifficulty === 'habitue' ? 15 : 0;
    // Solo Légende : pas de prime forfaitaire farmable en échouant
    // tout de suite. Le bonus de fin est proportionnel aux bonnes
    // réponses ; victoires/podiums restent réservés à 3 joueurs et
    // plus (countedRanking), seuls points, manches survécues, série
    // et badges d'endurance comptent en solo.
    const survieSolo = room.gameType === 'blind_survie'
      && room.survieDifficulty === 'legende' && startedCount === 1;
    if (room.gameType === 'blind_survie' && completed) {
      earned += survieSolo
        ? Math.min(20, correct * 4) + Math.min(40, correct * 2) + Math.min(30, correct * 3)
        : 20 + Math.min(40, (survieMe?.survivedRounds || 0) * 2) + survieDifficultyBonus;
    }
    if (countedRanking && rank === 0) earned += 50;
    else if (countedRanking && rank === 1) earned += 30;
    else if (countedRanking && rank === 2) earned += 20;

    let baseStars = fastCount * 3;
    if(room.gameType==='echelle_piza'&&completed) baseStars += 20 + Math.min(30,Math.floor((room.scores?.[myId]||0)/100));
    if (room.gameType === 'blind_survie' && completed) {
      baseStars += survieSolo
        ? Math.min(15, correct * 3) + Math.min(25, correct) + Math.min(20, correct * 2)
        : 15 + Math.min(25, survieMe?.survivedRounds || 0)
          + (room.survieDifficulty === 'legende' ? 20 : room.survieDifficulty === 'habitue' ? 10 : 0);
    }
    if (maxStreak >= 10) baseStars += 40;
    else if (maxStreak >= 5) baseStars += 20;
    else if (maxStreak >= 3) baseStars += 8;
    if (countedRanking && rank === 0) baseStars += 30;
    else if (countedRanking && rank === 1) baseStars += 20;
    else if (countedRanking && rank === 2) baseStars += 10;
    else if (countedRanking) baseStars += 5;

    const currentEvent = await activeEvent();
    // Attribution atomique : marqueur anti-double, étoiles (doublées si
    // le joker double est armé et encore en inventaire, consommé ici
    // seulement), stats et badges dans la même mutation verrouillée.
    // Double clic / reconnexion : le second appel voit le marqueur.
    const outcome = await mutateUser<{
      awarded: boolean; earned: number; earnedStars: number; doubleApplied: boolean;
      newBadges: string[]; rewards: string[]; level: number; levelName: string;
      previousLevel: number; profile: UserProfile; completed: boolean; finish: typeof finish;
    }>(uid, (stored) => {
      const user = sanitizeStoredUser(stored as StoredUser);
      const progression = cleanProgression(user.progression, user.xp || 0, user.stars || 0);
      user.progression = progression;
      const previousLevel = levelForXp30(user.xp || 0, progression.levelFloor).level;
      if ((user.awardedGames || []).includes(marker)) {
        const lv = levelForXp30(user.xp || 0, progression.levelFloor);
        return { result: {
          awarded: false, earned: 0, earnedStars: 0, doubleApplied: false,
          newBadges: [], rewards: [], level: lv.level, levelName: lv.name,
          previousLevel, profile: publicUser(user), completed, finish,
        } };
      }
      const migrationRewards = [...(user.progressionRewardsJustGranted || [])];
      const inventory = cleanJokerInventory(user.jokers);
      const doubleApplied = completed && doubleArmed && inventory.double > 0;
      if (doubleApplied) inventory.double -= 1;
      const earnedStars = doubleApplied ? baseStars * 2 : baseStars;

      const stats = cleanStats(user.stats);
      const gameType = room.gameType;
      if (completed) stats.games += 1;
      stats.correct += correct;
      stats.answered += answered;
      stats.best = Math.max(stats.best, room.scores?.[myId] || 0);
      stats.gamesByType = stats.gamesByType || {};
      if (completed && STAT_GAME_TYPES.includes(gameType)) stats.gamesByType[gameType] = (stats.gamesByType[gameType] || 0) + 1;
      // Classements : points des parties terminées uniquement.
      if (completed && STAT_GAME_TYPES.includes(gameType)) {
        stats.pointsByType = stats.pointsByType || {};
        stats.pointsByType[gameType] = (stats.pointsByType[gameType] || 0) + (room.scores?.[myId] || 0);
        stats.totalPoints = (stats.totalPoints || 0) + (room.scores?.[myId] || 0);
        stats.bestScoreByType = stats.bestScoreByType || {};
        stats.bestScoreByType[gameType] = Math.max(
          stats.bestScoreByType[gameType] ?? -1,
          room.scores?.[myId] || 0,
        );
      }
      if (completed && gameType === 'blind_survie') {
        const diff = room.survieDifficulty || 'habitue';
        const capDiff = diff[0].toUpperCase() + diff.slice(1);
        stats.survieGames = (stats.survieGames || 0) + 1;
        (stats as any)[`survieGames${capDiff}`] = ((stats as any)[`survieGames${capDiff}`] || 0) + 1;
        (stats as any)[`surviePoints${capDiff}`] =
          ((stats as any)[`surviePoints${capDiff}`] || 0) + (room.scores?.[myId] || 0);
        stats.survieRoundsSurvived = (stats.survieRoundsSurvived || 0) + (survieMe?.survivedRounds || 0);
        (stats as any)[`survieRoundsSurvived${capDiff}`] =
          ((stats as any)[`survieRoundsSurvived${capDiff}`] || 0) + (survieMe?.survivedRounds || 0);
        // Record de série : une série plus longue remplace le
        // record et ses points ; à longueur égale, seuls des points
        // de série supérieurs et prouvés remplacent les anciens.
        // Une série inférieure ne remplace jamais rien. Si les
        // points du record historique sont inconnus, ils le restent
        // jusqu'à une série strictement plus longue.
        const updateStreakRecord = (streakKey: string, pointsKey: string) => {
          const storedStreak = (stats as any)[streakKey] || 0;
          const storedPoints = (stats as any)[pointsKey];
          if (maxStreak > storedStreak) {
            (stats as any)[streakKey] = maxStreak;
            (stats as any)[pointsKey] = maxStreakPoints;
          } else if (maxStreak === storedStreak && maxStreak > 0
            && typeof storedPoints === 'number' && maxStreakPoints > storedPoints) {
            (stats as any)[pointsKey] = maxStreakPoints;
          }
        };
        updateStreakRecord('survieBestStreak', 'survieBestStreakPoints');
        updateStreakRecord(`survieBestStreak${capDiff}`, `survieBestStreakPoints${capDiff}`);
        if (countedRanking && rank >= 0 && rank <= 2) {
          stats.surviePodiums = (stats.surviePodiums || 0) + 1;
          (stats as any)[`surviePodiums${capDiff}`] =
            ((stats as any)[`surviePodiums${capDiff}`] || 0) + 1;
        }
        if (diff === 'legende') {
          stats.survieLegendeCorrectBest = Math.max(stats.survieLegendeCorrectBest || 0, correct);
        }
        if (countedRanking && rank === 0) {
          stats.survieWins = (stats.survieWins || 0) + 1;
          (stats as any)[`survieWins${capDiff}`] = ((stats as any)[`survieWins${capDiff}`] || 0) + 1;
          const slug = (room.categoryId || '').replace('blind_survie:', '');
          if (slug) {
            stats.survieWinCategories = Array.from(new Set([...(stats.survieWinCategories || []), slug]));
          }
          if (diff === 'habitue' && (survieMe?.lives ?? 0) >= 3) {
            stats.survieHabitueFlawlessWins = (stats.survieHabitueFlawlessWins || 0) + 1;
          }
          if (diff === 'habitue' && (survieMe?.lives ?? 0) === 1) {
            stats.survieHabitueLastLifeWins = (stats.survieHabitueLastLifeWins || 0) + 1;
          }
        }
      }
      if (countedRanking && rank === 0) {
        stats.wins = (stats.wins || 0) + 1;
        stats.winsByType = stats.winsByType || {};
        if (STAT_GAME_TYPES.includes(gameType)) stats.winsByType[gameType] = (stats.winsByType[gameType] || 0) + 1;
        if (gameType === 'bingo_original') stats.originalWins = (stats.originalWins || 0) + 1;
        if (gameType === 'loto_traditionnel') stats.lotoWins = (stats.lotoWins || 0) + 1;
      }
      if (countedRanking && rank >= 0 && rank <= 2) {
        stats.podiums = (stats.podiums || 0) + 1;
        stats.podiumsByType = stats.podiumsByType || {};
        if (STAT_GAME_TYPES.includes(gameType)) {
          stats.podiumsByType[gameType] = (stats.podiumsByType[gameType] || 0) + 1;
        }
      }
      if (completed && answered >= Math.ceil(nQ / 2) && answered > 0 && correct === answered) stats.perfectGames = (stats.perfectGames || 0) + 1;
      stats.bestStreak = Math.max(stats.bestStreak || 0, maxStreak);
      stats.fastAnswers = (stats.fastAnswers || 0) + fastCount;
      if (fastestTime > 0 && fastestTime < 2) stats.fastUnder2 = (stats.fastUnder2 || 0) + 1;
      stats.bestFastInGame = Math.max(stats.bestFastInGame || 0, fastCount);
      const milestones = room.bingo?.milestones?.[myId] || {};
      if (milestones.quine) stats.quines = (stats.quines || 0) + 1;
      if (milestones.double) stats.doubles = (stats.doubles || 0) + 1;
      if (milestones.carton) {
        stats.cartons = (stats.cartons || 0) + 1;
        stats.cartonByType = stats.cartonByType || {};
        if (STAT_GAME_TYPES.includes(gameType)) stats.cartonByType[gameType] = (stats.cartonByType[gameType] || 0) + 1;
      }
      const firsts = room.bingo?.firstMilestones || {};
      stats.firstBonuses = (stats.firstBonuses || 0) +
        (['quine','double','carton'] as const).filter((k) => firsts[k]?.includes(myId)).length;
      if (Object.values(room.bingo?.challenges || {}).some((c) => c.playerId === myId)) {
        stats.challengeWins = (stats.challengeWins || 0) + 1;
      }
      if(completed&&room.gameType==='echelle_piza') stats.echellePerfectCaptain=(stats.echellePerfectCaptain||0)+(room.echelle?.history||[]).filter(h=>h.captainId===myId&&h.perfect).length;
      if (completed && room.hostId === myId) stats.hostedGames = (stats.hostedGames || 0) + 1;
      if (completed && room.tvUsed) stats.tvGames = (stats.tvGames || 0) + 1;
      if (completed && (room.rematchCount || 0) > 0) stats.rematches = (stats.rematches || 0) + 1;
      if (completed && playersList.length >= 4) stats.bigGames = (stats.bigGames || 0) + 1;
      const parisHour = Number(new Intl.DateTimeFormat('fr-FR', {
        hour: 'numeric', hour12: false, timeZone: 'Europe/Paris',
      }).format(new Date()));
      if (completed && (parisHour >= 22 || parisHour < 6)) stats.nightGames = (stats.nightGames || 0) + 1;
      if (completed && parisHour >= 6 && parisHour < 9) stats.earlyGames = (stats.earlyGames || 0) + 1;
      if (completed && currentEvent) {
        stats.eventGames = (stats.eventGames || 0) + 1;
        if (countedRanking && rank === 0) stats.eventWins = (stats.eventWins || 0) + 1;
        if (currentEvent.theme === 'noel') stats.noel2026Games = (stats.noel2026Games || 0) + 1;
        if (currentEvent.theme === 'saint-valentin') stats.saintValentinGames = (stats.saintValentinGames || 0) + 1;
        if (currentEvent.theme === 'paques') stats.paquesGames = (stats.paquesGames || 0) + 1;
        if (currentEvent.theme === 'halloween') stats.halloweenGames = (stats.halloweenGames || 0) + 1;
        if (currentEvent.theme === 'ete') stats.eteGames = (stats.eteGames || 0) + 1;
        if (currentEvent.theme === 'anniversaire') stats.anniversaireGames = (stats.anniversaireGames || 0) + 1;
      }
      const usedJokers = cleanJokersUsed(me.jokersUsed, me.jokerUsed);
      const successfulJokers = usedJokers.filter((id) =>
        id === 'double' ? doubleApplied
        : id === 'shield' ? protectedRound >= 0
        : correct > 0 || (countedRanking && rank <= 2)
      ).length;
      if (successfulJokers > 0) {
        stats.jokersSuccessful = (stats.jokersSuccessful || 0) + successfulJokers;
      }

      user.xp = (user.xp || 0) + earned;
      user.stars = (user.stars || 0) + earnedStars;
      progression.starsEarnedTotal += earnedStars;
      user.stats = stats;
      user.jokers = inventory;
      const before = new Set(user.badges || []);
      const rewards = [...migrationRewards, ...applyLevelRewards(user)];
      evaluateBadges(user.badges || (user.badges = []), progression, progressionMetrics(user));
      const newBadges = (user.badges || []).filter((b) => !before.has(b));
      const lv = levelForXp30(user.xp || 0, progression.levelFloor);
      user.awardedGames = [...(user.awardedGames || []), marker].slice(-200);
      delete user.progressionRewardsJustGranted;
      return {
        next: user as UserProfile,
        result: {
          awarded: true, earned, earnedStars, doubleApplied, newBadges, rewards,
          level: lv.level, levelName: lv.name, previousLevel, profile: publicUser(user), completed, finish,
        },
      };
    });
    if (!outcome) return res.status(404).json({ error: 'User not found' });
    // Marqueur salle (interne, jamais diffusé) + double désarmé.
    const marked = await updateRoom(code, (r) => {
      if (!r.rewardsApplied) r.rewardsApplied = {};
      r.rewardsApplied[uid] = true;
      if (outcome.doubleApplied) {
        const internal = r.shopInternal?.players?.[myId];
        if (internal) internal.doubleArmed = false;
        const player = r.players?.[myId];
        if (player?.jokerState) player.jokerState = { ...player.jokerState, doubleArmed: false };
      }
      if (outcome.awarded && (outcome.newBadges.length || outcome.level > outcome.previousLevel || outcome.rewards.length)) {
        r.progressionCelebrations = r.progressionCelebrations || {};
        r.progressionCelebrations[myId] = {
          playerId: myId, level: outcome.level, levelName: outcome.levelName,
          newBadges: outcome.newBadges, rewards: outcome.rewards, ts: Date.now(),
        };
      }
      return r;
    });
    if (marked) broadcastToRoom(code, 'room:update', marked);
    await recordFinishedRoom(code, marked || room);
    res.json(outcome);
  } catch (err) {
    res.status(500).json({ error: "Échec de l'attribution des récompenses" });
  }
});

// Hôte joueur ou animateur seulement : réglable dans le salon, avant le
// démarrage. Activer ajoute l'hôte aux joueurs (score, jokers,
// récompenses comme les autres) ; désactiver le retire. Blind Test
// uniquement côté interface, le serveur garde la même règle pour tous
// les jeux musicaux afin de ne pas créer d'état incohérent.
apiRouter.post('/rooms/:code/host-plays', async (req: AuthedRequest, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const existing = await getRoom(code);
    if (!existing) return res.status(404).json({ error: 'Room not found' });
    if (existing.hostTokenHash && !isRoomHost(req, existing)) {
      return res.status(403).json({ error: "Seul l'hôte peut changer ce réglage." });
    }
    if (existing.phase !== 'lobby') {
      return res.status(400).json({ error: 'Réglage modifiable uniquement dans le salon d\'attente.' });
    }
    const enabled = req.body?.enabled;
    if (typeof enabled !== 'boolean') return res.status(400).json({ error: 'enabled requis.' });
    const profile = await authProfileSnapshot(req);
    const clean = enabled ? cleanPlayerSnapshot(req.body?.player, req.auth?.uid, profile) : null;
    if (enabled && (!clean || clean.id !== existing.hostId)) {
      return res.status(400).json({ error: 'Joueur hôte invalide.' });
    }
    const updated = await updateRoom(code, (room) => {
      room.hostPlays = enabled;
      if (!room.players) room.players = {};
      if (enabled && clean) {
        const previous = room.players[clean.id];
        room.players[clean.id] = {
          ...clean,
          jokersUsed: cleanJokersUsed(previous?.jokersUsed, previous?.jokerUsed),
          jokerUsed: previous?.jokerUsed ?? clean.jokerUsed ?? null,
          jokerState: previous?.jokerState || clean.jokerState,
        };
        if (isBingoType(room.gameType)) {
          if (!room.bingo || !room.bingoInternal) initBingoState(room);
          else ensureBingoGrid(room, clean.id);
        }
      } else if (!enabled && room.hostId) {
        delete room.players[room.hostId];
        if (room.scores) delete room.scores[room.hostId];
      }
      if (room.gameType === 'echelle_piza') syncEchelleLobbyRounds(room);
      return room;
    });
    if (!updated) return res.status(404).json({ error: 'Room not found' });
    broadcastToRoom(code, 'room:update', updated);
    res.json({ ok: true, hostPlays: updated.hostPlays, room: sanitizeRoom(updated) });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update host plays' });
  }
});

// Revanche en un tap : mêmes joueurs, questions mélangées, scores remis à zéro
apiRouter.post('/rooms/:code/rematch', async (req: AuthedRequest, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const existing = await getRoom(code);
    if (!existing) return res.status(404).json({ error: 'Room not found' });
    if (existing.hostTokenHash && !isRoomHost(req, existing)) {
      return res.status(403).json({ error: "Seul l'hôte peut lancer la revanche." });
    }
    if (isMusicalGameType(existing.gameType) && rejectOutdatedClient(req, res)) return;
    const shuffle = <T,>(arr: T[]): T[] => {
      const a = [...arr];
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };
    const updated = await updateRoom(code, (room) => {
      if (isArcadeType(room.gameType)) {
        room.arcade = { seed: crypto.randomInt(1, 2 ** 31), events: {} };
      }
      room.questions = isArcadeType(room.gameType) ? room.questions : shuffle(room.questions).map((q) => {
        const order = shuffle(q.choices.map((_, i) => i));
        return { ...q, choices: order.map((i) => q.choices[i]), answer: order.indexOf(q.answer) };
      });
      // Bingo : nouvel ordre de pool, grilles régénérées au démarrage
      if (isBingoType(room.gameType)) initBingoState(room);
      if(room.gameType==='echelle_piza'){delete room.echelle;delete room.echelleInternal;room.phase='lobby';syncEchelleLobbyRounds(room);room.questions=Array.from({length:echelleLobbyRounds(room)},(_,i)=>({id:`echelle-${i}`,url:'',title:'Échelle Piza',choices:['🪜','⭐'],answer:0}));}
      room.phase = 'lobby';
      room.currentQ = 0;
      room.answers = {};
      room.scores = {};
      room.musicStartedAt = null;
      room.audioStartedRound = null;
      room.pausedAt = null;
      room.interludeComment = null;
      room.finalComments = null;
      room.rematchCount = (room.rematchCount || 0) + 1;
      delete room.finish;
      // Revanche : retour au salon, le prochain Démarrer relancera le
      // compte à rebours comme un début de partie.
      clearCountdownFields(room);
      // Nouvelle partie : jokers et marqueurs de récompenses remis à zéro
      // (un double armé non consommé dans la partie précédente le reste
      // en inventaire, il n'est consommé qu'à l'attribution).
      resetRoomShopState(room);
      room.usedCommentKeys = [];
      room.packRecorded = false;
      // Revanche survie : mêmes thème et difficulté, vies réinitialisées
      // au prochain GO, questions remélangées sans doublon.
      if (room.gameType === 'blind_survie') { delete room.survie; room.survieRevealEndsAt = null; }
      return room;
    });
    cancelCountdownTimer(code);
    cancelSurvieAutoTimer(code);
    broadcastToRoom(code, 'room:update', updated);
    res.json(sanitizeRoom(updated));
  } catch (err) {
    res.status(500).json({ error: 'Failed to start rematch' });
  }
});

// ── Pause automatique si l'hôte se déconnecte pendant une manche ──
const hostLastSeen = new Map<string, number>();

apiRouter.post('/rooms/:code/host-ping', async (req: AuthedRequest, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const existing = await getRoom(code);
    if (!existing) return res.status(404).json({ error: 'Room not found' });
    if (existing.hostTokenHash && !isRoomHost(req, existing)) {
      return res.status(403).json({ error: "Seul l'hôte peut signaler sa présence." });
    }
    hostLastSeen.set(code, Date.now());
    if (existing.pausedAt) {
      const updated = await updateRoom(code, (room) => {
        if (room.pausedAt) {
          const shift = Date.now() - room.pausedAt;
          if (room.phase === 'music' && room.musicStartedAt) {
            room.musicStartedAt += shift;
            shiftTimeBonuses(room, shift);
          }
          if (room.phase === 'reveal' && room.survieRevealEndsAt) {
            room.survieRevealEndsAt += shift;
          }
        }
        // Bingo Original : aucun numéro tiré en l'absence de l'hôte ;
        // le compte à rebours repart décalé ci-dessus, sans saut.
        room.pausedAt = null;
        room.hostConnected = true;
        return room;
      });
      broadcastToRoom(code, 'room:update', updated);
      scheduleSurvieAuto(code, updated);
    } else if (existing.hostConnected === false) {
      const updated = await updateRoom(code, (room) => {
        room.hostConnected = true;
        return room;
      });
      broadcastToRoom(code, 'room:update', updated);
      scheduleSurvieAuto(code, updated);
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Host ping failed' });
  }
});

// Présence hôte requise pour le défilement automatique Original : le
// ping arrive toutes les 4 s, au-delà de 8 s sans nouvelle l'hôte est
// considéré absent et aucun numéro n'est tiré.
const ORIGINAL_HOST_PRESENT_MS = 8000;

setInterval(async () => {
  const now = Date.now();
  for (const [code, seen] of hostLastSeen.entries()) {
    const room = await getRoom(code).catch(() => null);
    if (!room) {
      hostLastSeen.delete(code);
      continue;
    }
    // Bingo Original : pause dès l'absence constatée (8 s), pour ne
    // jamais tirer un nouveau numéro sans l'hôte.
    // Autres jeux : comportement historique (12 s, manche en cours).
    const isOriginal = isNumberGameType(room.gameType);
    const staleMs = isOriginal ? ORIGINAL_HOST_PRESENT_MS : 12000;
    if (now - seen < staleMs) continue;
    const pausable = isOriginal
      ? ['music', 'reveal', 'interlude'].includes(room.phase)
      : room.gameType === 'blind_survie'
        ? ['music', 'reveal'].includes(room.phase)
        : room.phase === 'music';
    if (pausable && !room.pausedAt) {
      const updated = await updateRoom(code, (r) => {
        r.pausedAt = now;
        r.hostConnected = false;
        return r;
      });
      if (updated) {
        broadcastToRoom(code, 'room:update', updated);
        scheduleSurvieAuto(code, updated);
      }
    }
  }
}, 1000);

// ── Bingo Original : défilement automatique des numéros ──
// Planificateur serveur unique : toutes les 250 ms, chaque salle
// Original tire le numéro suivant si la cadence réglée est écoulée, sans
// révélation ni interlude. La transition se fait sous verrou de salle
// (updateRoom) : plusieurs onglets hôte ne peuvent pas provoquer de
// double tirage. Arrêt d'étape, pause manuelle et absence de l'hôte
// bloquent le défilement.
let originalAutoTickRunning = false;
setInterval(async () => {
  if (originalAutoTickRunning) return;
  originalAutoTickRunning = true;
  try {
    const now = Date.now();
    // Seules les salles dont l'hôte pingue peuvent défiler : inutile de
    // relire toutes les salles à chaque tick.
    const presentCodes = [...hostLastSeen.entries()]
      .filter(([, seen]) => now - seen < ORIGINAL_HOST_PRESENT_MS)
      .map(([code]) => code);
    if (!presentCodes.length) return;
    for (const code of presentCodes) {
      const hostPresent = true;
      let changed = false;
      const updated = await updateRoom(code, (room) => {
        changed = advanceOriginalAuto(room, Date.now(), { hostPresent });
        return changed ? room : null;
      });
      if (updated && changed) {
        broadcastToRoom(code, 'room:update', updated);
        if (updated.phase === 'scores') await recordFinishedRoom(code, updated);
      }
    }
  } catch {
    // Le prochain tick réessaiera ; ne jamais casser le serveur pour ça.
  } finally {
    originalAutoTickRunning = false;
  }
}, 250);

// Nettoyage admin groupé : sélection explicite de salles, ou toutes
// les parties terminées. Même règle que la suppression unitaire :
// confirmation simple en un tap côté interface, compte admin exigé
// côté serveur, historique des parties finies conservé, joueurs des
// salles en cours informés par l'événement room:deleted.
apiRouter.post('/admin/rooms/delete', requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    const finishedOnly = req.body?.finishedOnly === true;
    const requested = Array.isArray(req.body?.codes) ? req.body.codes : [];
    if (!finishedOnly && (!requested.length || requested.length > 200)) {
      return res.status(400).json({ error: 'Sélection de salles invalide.' });
    }
    const rooms = await getAllRooms();
    const requestedCodes: string[] = [...new Set(
      (requested as unknown[])
        .filter((code: unknown): code is string => typeof code === 'string')
        .map((code: string) => code.trim().toUpperCase())
        .filter((code: string) => code.length > 0)
    )];
    const codes: string[] = finishedOnly
      ? Object.entries(rooms).filter(([, room]) => room.phase === 'scores').map(([code]) => code)
      : requestedCodes;
    const deleted: string[] = [];
    const missing: string[] = [];
    for (const code of codes) {
      const room = rooms[code];
      if (!room) { missing.push(code); continue; }
      // Recontrôle au moment de supprimer : en mode finishedOnly, une
      // salle relancée entre-temps (revanche) n'est pas supprimée.
      const fresh = await getRoom(code);
      if (!fresh || (finishedOnly && fresh.phase !== 'scores')) { missing.push(code); continue; }
      if (fresh.phase === 'scores') await recordFinishedRoom(code, fresh);
      if (await deleteRoom(code)) {
        cancelCountdownTimer(code);
        deleted.push(code);
        broadcastToRoom(code, 'room:deleted', {
          code,
          reason: 'admin',
          message: 'Cette salle a été fermée par l’administrateur.',
        });
      } else {
        missing.push(code);
      }
    }
    res.json({ success: true, deleted, missing, count: deleted.length });
  } catch (err) {
    res.status(500).json({ error: 'Échec de la suppression des salles' });
  }
});

apiRouter.delete('/rooms/:code', async (req: AuthedRequest, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const room = await getRoom(code);
    if (!room) return res.json({ success: false });
    const hostToken = String(req.headers['x-host-token'] || '');
    const isHost =
      !!hostToken && !!room.hostTokenHash && safeEqualString(hashHostToken(hostToken), room.hostTokenHash);
    const isAdmin = !!req.auth?.isAdmin;
    if (!isHost && !isAdmin) {
      return res.status(403).json({
        error: "Seul l'hôte de la salle (ou l'administrateur) peut la fermer.",
      });
    }
    // Admin : confirmation simple en un tap côté interface, aucune
    // saisie de code/nom. L'hôte qui ferme sa propre salle garde le
    // parcours actuel. Une partie finie est d'abord inscrite à
    // l'historique ; XP, étoiles, badges et stats déjà attribués
    // vivent dans les profils et ne sont jamais retirés ici.
    if (room.phase === 'scores') await recordFinishedRoom(code, room);
    const ok = await deleteRoom(code);
    if (ok) {
      cancelCountdownTimer(code);
      broadcastToRoom(code, 'room:deleted', {
        code,
        reason: isAdmin && !isHost ? 'admin' : 'host',
        message: isAdmin && !isHost
          ? 'Cette salle a été fermée par l’administrateur.'
          : 'Cette salle a été fermée par l’hôte.',
      });
    }
    res.json({ success: ok });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete room' });
  }
});

apiRouter.post('/rooms/:code/join', async (req: AuthedRequest, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const player: Player = req.body;
    if (!player || !player.id || typeof player.id !== 'string' || player.id.length > 80) {
      return res.status(400).json({ error: 'Player data with id required' });
    }
    // Liaison compte : uniquement si le jeton d'authentification
    // correspond à l'id joueur ('u' + uid). Un uid client sans jeton
    // (ou avec le jeton d'un autre) n'obtient ni cosmétiques ni jokers.
    const isAuthedSelf = !!req.auth && player.id === 'u' + req.auth.uid;
    if (!isAuthedSelf && player.id.startsWith('u')) {
      const impersonated = await getUser(player.id.slice(1));
      if (impersonated) {
        return res.status(403).json({
          error: 'Connecte-toi avec ce compte pour rejoindre la partie avec ce joueur.',
        });
      }
    }
    const profile = isAuthedSelf ? await authProfileSnapshot(req) : null;
    const clean = cleanPlayerSnapshot(player, isAuthedSelf ? req.auth!.uid : undefined, profile);
    if (!clean) return res.status(400).json({ error: 'Player data with id required' });
    let failure: { status: number; error: string } | null = null;
    const room = await updateRoom(code, (r) => {
      if (!r.players) r.players = {};
      const existing = r.players[clean.id];
      if (existing?.uid && existing.uid !== clean.uid) {
        failure = { status: 403, error: 'Ce joueur est lié à un compte connecté.' };
        return null;
      }
      // Reconnexion / rejoin : le joker déjà utilisé reste utilisé,
      // l'état de la partie n'est pas réinitialisé par un rejoin.
      if (existing) {
        clean.jokersUsed = cleanJokersUsed(existing.jokersUsed, existing.jokerUsed);
        clean.jokerUsed = existing.jokerUsed ?? null;
        clean.jokerState = existing.jokerState;
        if (!clean.uid && existing.uid) clean.uid = existing.uid;
      }
      if(r.gameType==='echelle_piza'&&!existing&&r.phase!=='lobby'){failure={status:409,error:'Partie Échelle Piza déjà commencée : joueurs et manches sont verrouillés pour que chacun soit capitaine exactement une fois.'};return null;}
      if(r.gameType==='echelle_piza'&&!existing&&Object.keys(r.players).length>=10){failure={status:409,error:'Échelle Piza se joue à 10 joueurs maximum.'};return null;}
      r.players[clean.id] = clean;
      // Survie déjà commencée : nouveau venu spectateur, il regarde
      // sans pouvoir répondre ni fausser les éliminations.
      if (r.gameType === 'blind_survie' && !existing && r.phase !== 'lobby' && r.survie) {
        r.survie.players[clean.id] = {
          alive: false, spectator: true, survivedRounds: 0, correctCount: 0,
        };
      }
      if (r.gameType === 'echelle_piza') syncEchelleLobbyRounds(r);
      // Bingo : grille unique générée côté serveur, même en retard
      if (isBingoType(r.gameType)) {
        if (!r.bingo || !r.bingoInternal) initBingoState(r);
        else ensureBingoGrid(r, clean.id);
      }
      return r;
    });
    if (failure) return res.status(failure.status).json({ error: failure.error });
    if (!room) return res.status(404).json({ error: 'Room not found' });
    broadcastToRoom(code, 'room:update', room);
    const { hintEliminated: _hint, ...publicState } = clean.jokerState || {};
    if (room.phase === 'music' && publicState.shieldRound === room.currentQ) {
      delete publicState.shieldRound;
    }
    broadcastToRoom(code, 'player:joined', {
      player: { ...clean, jokerState: Object.keys(publicState).length ? publicState : undefined },
    });
    res.json(sanitizeRoom(room));
  } catch (err) {
    res.status(500).json({ error: 'Failed to join room' });
  }
});

// Réponse d'un joueur : le client n'envoie que son choix.
// Temps écoulé et points sont calculés ici, jamais acceptés du client.
apiRouter.post('/rooms/:code/answer', async (req: Request, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const { playerId, round, choice } = req.body || {};
    const choiceIdx = Number.isInteger(choice) ? choice : Number(req.body?.answer?.choice);
    if (!playerId || typeof playerId !== 'string' || !Number.isInteger(choiceIdx)) {
      return res.status(400).json({ error: 'playerId et choice requis' });
    }
    let failure: { status: number; error: string } | null = null;
    let points = 0;
    const room = await updateRoom(code, (r) => {
      if (isArcadeType(r.gameType)) {
        failure = { status: 400, error: 'Utilise les événements arcade.' };
        return null;
      }
      if (isBingoType(r.gameType)) {
        failure = { status: 400, error: 'Utilise les taps bingo.' };
        return null;
      }
      if (r.phase !== 'music') {
        failure = { status: 409, error: 'La manche est terminée.' };
        return null;
      }
      if (r.pausedAt) {
        failure = { status: 409, error: 'Partie en pause, hôte déconnecté.' };
        return null;
      }
      // Compteur synchronisé sur l'audio audible chez l'hôte
      if (audioSyncPending(r, Date.now())) {
        failure = { status: 409, error: 'La musique démarre…' };
        return null;
      }
      if (round !== undefined && Number(round) !== r.currentQ) {
        failure = { status: 409, error: 'Mauvaise manche.' };
        return null;
      }
      if (!r.players?.[playerId]) {
        failure = { status: 403, error: "Joueur inconnu dans cette salle." };
        return null;
      }
      if (r.gameType === 'blind_survie' && r.survie && !r.survie.players[playerId]?.alive) {
        failure = { status: 409, error: 'Tu es éliminé : tu es spectateur pour le reste de la partie.' };
        return null;
      }
      const q = r.questions[r.currentQ];
      if (!q || choiceIdx < 0 || choiceIdx >= q.choices.length) {
        failure = { status: 400, error: 'Choix invalide.' };
        return null;
      }
      if (!r.answers) r.answers = {};
      if (!r.answers[r.currentQ]) r.answers[r.currentQ] = {};
      if (r.answers[r.currentQ][playerId]) {
        failure = { status: 409, error: 'Réponse déjà enregistrée.' };
        return null;
      }
      const now = Date.now();
      const startedAt = effectiveMusicStartedAt(r, now);
      const elapsed = Math.max(0, (now - startedAt) / 1000);
      // Joker temps : ce joueur peut répondre jusqu'à sa deadline
      // personnelle (+5 s), même grâce réseau que les autres.
      const jokerState = r.players[playerId].jokerState;
      const personalDeadline =
        jokerState?.timeRound === r.currentQ && jokerState.timeBonusUntil
          ? Math.max(roundDeadline(r, now), jokerState.timeBonusUntil)
          : roundDeadline(r, now);
      if (now > personalDeadline + ANSWER_GRACE_SEC * 1000) {
        failure = { status: 409, error: 'Temps écoulé.' };
        return null;
      }
      points = computePoints(r, playerId, choiceIdx, elapsed);
      r.answers[r.currentQ][playerId] = { choice: choiceIdx, points, time: elapsed, ts: now };
      // Bouclier de série : première mauvaise réponse protégée.
      markShieldProtection(r, playerId, r.currentQ, choiceIdx === q.answer);
      if (!r.scores) r.scores = {};
      r.scores[playerId] = (r.scores[playerId] || 0) + points;
      // Rythme défi : dernier survivant ayant répondu = fin immédiate,
      // révélation éclair puis musique suivante automatique.
      if (survieAllAliveAnswered(r)) enterSurvieReveal(r, now);
      return r;
    });
    if (failure) return res.status(failure.status).json({ error: failure.error });
    if (!room) return res.status(404).json({ error: 'Room not found' });
    broadcastToRoom(code, 'room:update', room);
    scheduleSurvieAuto(code, room);
    if (room.phase === 'scores') await recordFinishedRoom(code, room);
    maybeApplyDeferredTransition(code);
    // Accusé léger : l'état arrive par le correctif SSE regroupé,
    // renvoyer toute la salle à chaque réponse doublait le trafic.
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to record answer' });
  }
});

// Événement arcade : validé et scoré côté serveur, jamais de score libre
apiRouter.post('/rooms/:code/arcade-event', async (req: Request, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const { playerId, round, event } = req.body || {};
    if (!playerId || typeof playerId !== 'string' || !event || typeof event !== 'object') {
      return res.status(400).json({ error: 'playerId et event requis' });
    }
    let failure: { status: number; error: string } | null = null;
    let gained = 0;
    const room = await updateRoom(code, (r) => {
      if (round !== undefined && Number(round) !== r.currentQ) {
        failure = { status: 409, error: 'Mauvaise manche.' };
        return null;
      }
      const result = validateArcadeEvent(r, playerId, event, Date.now());
      if ('error' in result) {
        failure = result;
        return null;
      }
      gained = result.points;
      return r;
    });
    if (failure) return res.status(failure.status).json({ error: failure.error });
    if (!room) return res.status(404).json({ error: 'Room not found' });
    broadcastToRoom(code, 'room:update', room);
    res.json({ success: true, points: gained, score: room.scores?.[playerId] || 0 });
  } catch (err) {
    res.status(500).json({ error: 'Failed to record arcade event' });
  }
});

// Tap bingo : le client n'envoie que la case (ou null = pas sur ma grille).
// Musical : une tentative par manche, points à la révélation. Original :
// tamponnage immédiat de tout numéro déjà sorti, sans limite de clics.
apiRouter.post('/rooms/:code/bingo-tap', async (req: Request, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const { playerId, round, cellId } = req.body || {};
    if (!playerId || typeof playerId !== 'string' || (cellId !== null && typeof cellId !== 'string')) {
      return res.status(400).json({ error: 'playerId et cellId requis' });
    }
    let failure: { status: number; error: string } | null = null;
    let tapResult: { stamped?: boolean; points?: number; reason?: string } = {};
    const room = await updateRoom(code, (r) => {
      // Original : le rattrapage ignore la manche du clic, seul compte
      // que le numéro soit déjà sorti au moment de la validation serveur.
      if (!isNumberGameType(r.gameType) && round !== undefined && Number(round) !== r.currentQ) {
        failure = { status: 409, error: 'Mauvaise manche.' };
        return null;
      }
      const result = recordBingoTap(r, playerId, cellId, Date.now());
      if ('error' in result) {
        failure = result;
        return null;
      }
      tapResult = result;
      return r;
    });
    if (failure) return res.status(failure.status).json({ error: failure.error });
    if (!room) return res.status(404).json({ error: 'Room not found' });
    broadcastToRoom(code, 'room:update', room);
    if (room.phase === 'scores') await recordFinishedRoom(code, room);
    maybeApplyDeferredTransition(code);
    res.json({ success: true, ...tapResult });
  } catch (err) {
    res.status(500).json({ error: 'Failed to record bingo tap' });
  }
});

// Défi flash (Bingo musical Défi) : bonus validé par l'hôte uniquement.
apiRouter.post('/rooms/:code/bingo-challenge', async (req: AuthedRequest, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const existing = await getRoom(code);
    if (!existing) return res.status(404).json({ error: 'Room not found' });
    if (existing.hostTokenHash && !isRoomHost(req, existing)) {
      return res.status(403).json({ error: "Seul l'hôte peut valider un défi flash." });
    }
    const { playerId } = req.body || {};
    if (!playerId || typeof playerId !== 'string') {
      return res.status(400).json({ error: 'playerId requis' });
    }
    let failure: { status: number; error: string } | null = null;
    let gained = 0;
    const room = await updateRoom(code, (r) => {
      const result = awardBingoChallenge(r, playerId, Date.now());
      if ('error' in result) {
        failure = result;
        return null;
      }
      gained = result.points;
      return r;
    });
    if (failure) return res.status(failure.status).json({ error: failure.error });
    if (!room) return res.status(404).json({ error: 'Room not found' });
    broadcastToRoom(code, 'room:update', room);
    res.json({ success: true, points: gained });
  } catch (err) {
    res.status(500).json({ error: 'Failed to award bingo challenge' });
  }
});

// ── Échelle Piza : briefing capitaine, tour oral, attribution ──
apiRouter.get('/rooms/:code/echelle/my-intensity', async(req:Request,res:Response)=>{
  const code=getParam(req.params.code).toUpperCase(); const playerId=String(req.query.playerId||'');
  const room=await getRoom(code); if(!room)return res.status(404).json({error:'Room not found'});
  if(room.gameType!=='echelle_piza'||!room.players?.[playerId])return res.status(403).json({error:'Joueur inconnu.'});
  const captain=room.echelle?.captainId===playerId;
  const briefing=captain&&room.echelle?.stage==='briefing';
  res.json({
    // Le numéro n'est remis qu'après la lecture du thème par le capitaine.
    intensity:room.echelle?.stage==='briefing'?null:(room.echelleInternal?.intensities[playerId]??null),
    captain,round:room.currentQ,
    theme:briefing?room.echelleInternal?.currentTheme||null:null,
    recommendedModes:briefing&&room.echelleInternal?.currentTheme?recommendedEchelleModes(room.echelleInternal.currentTheme):[],
    maxIntensity:room.echelle?.maxIntensity||Math.max(0,Object.keys(room.players||{}).length-1),
    assignments:captain?(room.echelleInternal?.assignments||{}):{},
  });
});
apiRouter.post('/rooms/:code/echelle/launch', async(req:Request,res:Response)=>{
  const code=getParam(req.params.code).toUpperCase(); const {playerId,mode}=req.body||{};
  let failure:any=null; const room=await updateRoom(code,(r)=>{const out=launchEchelleRound(r,String(playerId||''),String(mode||'')); if('error' in out){failure=out;return null;} return r;});
  if(failure)return res.status(failure.status).json({error:failure.error}); if(!room)return res.status(404).json({error:'Room not found'});
  broadcastToRoom(code,'room:update',room); res.json({ok:true,room:sanitizeRoom(room)});
});
apiRouter.post('/rooms/:code/echelle/assign', async(req:Request,res:Response)=>{
  const code=getParam(req.params.code).toUpperCase(); const {playerId,assignments}=req.body||{};
  let failure:any=null; let result:any=null; const room=await updateRoom(code,(r)=>{const out=updateEchelleAssignments(r,String(playerId||''),assignments||{}); if('error' in out){failure=out;return null;} result=out; return r;});
  if(failure)return res.status(failure.status).json({error:failure.error}); if(!room)return res.status(404).json({error:'Room not found'});
  res.json({ok:true,...result});
});
apiRouter.post('/rooms/:code/echelle/rank', async(req:Request,res:Response)=>{
  const code=getParam(req.params.code).toUpperCase(); const {playerId,assignments}=req.body||{};
  let failure:any=null; let result:any=null; const room=await updateRoom(code,(r)=>{const out=submitEchelleRanking(r,String(playerId||''),assignments||{}); if('error' in out){failure=out;return null;} result=out; return r;});
  if(failure)return res.status(failure.status).json({error:failure.error}); if(!room)return res.status(404).json({error:'Room not found'});
  broadcastToRoom(code,'room:update',room); res.json({ok:true,...result,room:sanitizeRoom(room)});
});

// ── Jokers en partie ──
// Compte requis, joueur lié à ce compte, inventaire vérifié et consommé
// côté serveur (sauf double : armé sans consommer, consommé à
// l'attribution des étoiles). Jusqu'à 3 types différents par partie, double clic et
// reconnexion idempotents : la réclamation se fait sous verrou de salle.
apiRouter.post('/rooms/:code/use-joker', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const { playerId, jokerId, cellId } = req.body || {};
    if (!playerId || typeof playerId !== 'string' || !isJokerId(jokerId)) {
      return res.status(400).json({ error: 'playerId et jokerId requis.' });
    }
    const uid = req.auth!.uid;
    if (playerId !== 'u' + uid) {
      return res.status(403).json({
        error: 'Les jokers sont réservés aux joueurs connectés, pour leur propre joueur.',
      });
    }
    // Pré-contrôles salle avant inventaire : messages clairs (jokers
    // désactivés, déjà utilisé, Bingo Original) même sans stock.
    const roomBefore = await getRoom(code);
    if (!roomBefore) return res.status(404).json({ error: 'Room not found' });
    const playerBefore = roomBefore.players?.[playerId];
    if (!playerBefore || (playerBefore.uid && playerBefore.uid !== uid)) {
      return res.status(403).json({ error: "Tu n'es pas dans cette salle." });
    }
    if (roomBefore.jokersEnabled === false) {
      return res.status(409).json({ error: 'Les jokers sont désactivés pour cette partie.' });
    }
    const usedBefore = cleanJokersUsed(playerBefore.jokersUsed, playerBefore.jokerUsed);
    if (usedBefore.includes(jokerId)) {
      return res.status(409).json({ error: 'Ce type de joker a déjà été utilisé dans cette partie : choisis-en un autre.' });
    }
    if (usedBefore.length >= MAX_JOKERS_PER_GAME) {
      return res.status(409).json({ error: 'Maximum 3 jokers par partie : tu as déjà utilisé tes 3 jokers.' });
    }
    if (roomBefore.gameType === 'blind_survie' && roomBefore.survieDifficulty === 'legende') {
      return res.status(400).json({ error: 'En difficulté Légende, aucun joker n’est autorisé.' });
    }
    if (roomBefore.gameType === 'blind_survie' && roomBefore.survie && !roomBefore.survie.players[playerId]?.alive) {
      return res.status(409).json({ error: 'Tu es éliminé : tu es spectateur pour le reste de la partie.' });
    }
    if (isNumberGameType(roomBefore.gameType) && jokerId !== 'double') {
      return res.status(400).json({
        error: roomBefore.gameType === 'loto_traditionnel'
          ? 'Au Loto traditionnel, seul le joker Étoiles doublées est utilisable.'
          : 'Dans le Bingo Original, seul le joker Étoiles doublées est utilisable.',
      });
    }
    const existingUser = (await getUser(uid)) as StoredUser | null;
    if (!existingUser) return res.status(404).json({ error: 'User not found' });
    const profileBefore = sanitizeStoredUser(existingUser);
    if ((profileBefore.jokers?.[jokerId] || 0) <= 0) {
      return res.status(409).json({ error: "Tu n'as pas ce joker en stock. Achète-le en boutique !" });
    }

    // Consommation du stock d'abord, sous verrou utilisateur, sauf
    // double (consommé à l'attribution des étoiles). Si l'activation
    // en salle échoue ensuite (double clic, 4e joker, phase...), le
    // stock est remboursé : jamais de double consommation.
    let profile = publicUser(profileBefore);
    let stockConsumed = false;
    if (jokerId !== 'double') {
      const consumed = await mutateUser<{ ok: boolean; profile?: UserProfile }>(uid, (stored) => {
        const user = sanitizeStoredUser(stored as StoredUser);
        const inventory = cleanJokerInventory(user.jokers);
        if (inventory[jokerId] <= 0) return { result: { ok: false } };
        inventory[jokerId] -= 1;
        user.jokers = inventory;
        return { next: user as UserProfile, result: { ok: true, profile: publicUser(user) } };
      });
      if (!consumed?.ok) {
        return res.status(409).json({ error: "Tu n'as plus ce joker en stock." });
      }
      stockConsumed = true;
      profile = consumed.profile!;
    }
    const refundStock = async () => {
      if (!stockConsumed) return;
      await mutateUser(uid, (stored) => {
        const user = sanitizeStoredUser(stored as StoredUser);
        const inventory = cleanJokerInventory(user.jokers);
        inventory[jokerId] += 1;
        user.jokers = inventory;
        return { next: user as UserProfile, result: { ok: true } };
      });
    };

    const claimId = crypto.randomBytes(8).toString('hex');
    let failure: { status: number; error: string } | null = null;
    let activation: { jokersUsed?: string[]; jokersRemaining?: number; hintEliminated?: number; timeBonusUntil?: number; points?: number; cellId?: string; echelleHint?: string } = {};
    const room = await updateRoom(code, (r) => {
      const player = r.players?.[playerId];
      if (!player) {
        failure = { status: 403, error: "Tu n'es pas dans cette salle." };
        return null;
      }
      if (player.uid && player.uid !== uid) {
        failure = { status: 403, error: 'Ce joueur est lié à un autre compte.' };
        return null;
      }
      if (!player.uid) {
        player.uid = uid;
        player.guest = false;
        player.cosmetics = { ...(profileBefore.equippedCosmetics || {}) };
      }
      const result = activateJoker(r, playerId, jokerId, Date.now(), claimId, typeof cellId === 'string' ? cellId : undefined);
      if ('error' in result) {
        failure = result;
        return null;
      }
      activation = result;
      if (!r.shopInternal) r.shopInternal = { players: {} };
      if (!r.shopInternal.players[playerId]) r.shopInternal.players[playerId] = {};
      r.shopInternal.players[playerId].uid = uid;
      return r;
    });
    if (failure || !room) {
      await refundStock();
      if (failure) return res.status(failure.status).json({ error: failure.error });
      return res.status(404).json({ error: 'Room not found' });
    }

    broadcastToRoom(code, 'room:update', room);
    scheduleSurvieAuto(code, room);
    res.json({
      ok: true,
      jokerId,
      jokersUsed: activation.jokersUsed,
      jokersRemaining: activation.jokersRemaining,
      ...(activation.hintEliminated !== undefined
        ? { hintEliminated: activation.hintEliminated }
        : {}),
      ...(activation.timeBonusUntil !== undefined
        ? { timeBonusUntil: activation.timeBonusUntil }
        : {}),
      ...(activation.points !== undefined ? { points: activation.points } : {}),
      ...(activation.cellId ? { cellId: activation.cellId } : {}),
      ...(activation.echelleHint ? { echelleHint: activation.echelleHint } : {}),
      jokers: profile.jokers,
      profile,
      room: sanitizeRoom(room),
    });
  } catch (err) {
    res.status(500).json({ error: "Échec de l'utilisation du joker" });
  }
});

// État privé de reconnexion : uniquement pour le joueur connecté,
// indice de la manche courante inclus (jamais diffusé aux autres).
apiRouter.get('/rooms/:code/my-joker-state', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const playerId = typeof req.query.playerId === 'string' ? req.query.playerId : '';
    const uid = req.auth!.uid;
    if (!playerId || playerId !== 'u' + uid) {
      return res.status(403).json({ error: 'État de joker réservé à ton propre joueur connecté.' });
    }
    const room = await getRoom(code);
    if (!room) return res.status(404).json({ error: 'Room not found' });
    const player = room.players?.[playerId];
    if (!player || (player.uid && player.uid !== uid)) {
      return res.status(403).json({ error: "Tu n'es pas dans cette salle." });
    }
    const existingUser = (await getUser(uid)) as StoredUser | null;
    if (!existingUser) return res.status(404).json({ error: 'User not found' });
    const profile = publicUser(existingUser);
    res.json({
      ok: true,
      playerId,
      ...privateJokerState(room, playerId),
      jokers: profile.jokers,
      profile,
    });
  } catch (err) {
    res.status(500).json({ error: 'Échec de récupération du joker' });
  }
});

// Réglage hôte des jokers : salon d'attente uniquement, jeton d'hôte.
apiRouter.post('/rooms/:code/jokers-enabled', async (req: AuthedRequest, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const existing = await getRoom(code);
    if (!existing) return res.status(404).json({ error: 'Room not found' });
    if (existing.hostTokenHash && !isRoomHost(req, existing)) {
      return res.status(403).json({ error: "Seul l'hôte peut régler les jokers." });
    }
    const enabled = (req.body || {}).enabled;
    if (typeof enabled !== 'boolean') {
      return res.status(400).json({ error: 'enabled (booléen) requis.' });
    }
    let failure: { status: number; error: string } | null = null;
    const room = await updateRoom(code, (r) => {
      if (r.phase !== 'lobby') {
        failure = { status: 409, error: 'Les jokers se règlent dans le salon d’attente, avant le départ.' };
        return null;
      }
      if (r.gameType === 'blind_survie' && r.survieDifficulty === 'legende' && enabled) {
        failure = { status: 400, error: 'En difficulté Légende, aucun joker n’est autorisé.' };
        return null;
      }
      r.jokersEnabled = enabled;
      return r;
    });
    if (failure) return res.status(failure.status).json({ error: failure.error });
    if (!room) return res.status(404).json({ error: 'Room not found' });
    broadcastToRoom(code, 'room:update', room);
    res.json({ ok: true, jokersEnabled: room.jokersEnabled !== false, room: sanitizeRoom(room) });
  } catch (err) {
    res.status(500).json({ error: 'Échec du réglage des jokers' });
  }
});

const SOUNDBOARD_SOUNDS = new Set(['applause','laugh','buzz','airhorn','fanfare','drumroll','boom','dramatic','bell','victory','whistle','sad','phrase-bravo','phrase-suspense','phrase-gagne','phrase-oh-non','phrase-applaudit','phrase-derniere-manche','phrase-a-vous','phrase-qui-va-gagner']);
apiRouter.post('/rooms/:code/sfx', async (req: AuthedRequest, res: Response) => {
  try {
    const code = getParam(req.params.code).toUpperCase();
    const existing = await getRoom(code);
    if (!existing) return res.status(404).json({ error: 'Room not found' });
    if (existing.hostTokenHash && !isRoomHost(req, existing)) {
      return res.status(403).json({ error: "Seul l'hôte peut utiliser la soundboard." });
    }
    // Protocole v3 obligatoire, sans diffusion si ancien client : un
    // ancien client joue déjà localement au tap (et l'ancien état de
    // salle rejouait par-dessus). Le rejeter garantit qu'aucune
    // deuxième lecture ne part sur les autres appareils.
    if (req.body?.protocol !== SOUNDBOARD_PROTOCOL) {
      return res.status(426).json({
        error: 'Recharge Piza-House pour utiliser la soundboard.',
        code: 'SOUNDBOARD_PROTOCOL_OUTDATED',
      });
    }
    const sound = String(req.body?.sound || '');
    if (!SOUNDBOARD_SOUNDS.has(sound)) return res.status(400).json({ error: 'Son inconnu.' });
    const rawVolume = Number(req.body?.volume);
    const volume = Number.isFinite(rawVolume) ? Math.max(0, Math.min(1, rawVolume)) : 0.85;
    const requestedId = String(req.body?.id || '');
    const id = /^[A-Za-z0-9_-]{6,40}$/.test(requestedId) ? requestedId : Math.random().toString(36).substring(2, 10);

    // Purge de l'ancien déclencheur persisté, sans diffusion d'état :
    // la soundboard n'est plus un champ de salle que les clients
    // rejouent, mais un événement dédié diffusé une seule fois.
    if (existing.sfxTrigger) {
      await updateRoom(code, (r) => { delete r.sfxTrigger; return r; });
    }

    const begun = soundboardGate.begin(code, { id, sound, volume });
    if (begun.kind === 'spam') {
      return res.status(429).json({ error: 'Soundboard en pause anti-spam.' });
    }
    if (begun.kind === 'broadcast') {
      // Un seul événement pour toutes les connexions de la salle :
      // hôte, joueurs et TV jouent en même temps, chacun une fois.
      broadcastToRoom(code, 'sfx:trigger', begun.trigger);
    }
    res.json({ success: true, sfx: begun.trigger });
  } catch (err) {
    res.status(500).json({ error: 'Failed to trigger sound' });
  }
});

// SSE Stream
apiRouter.get('/rooms/:code/stream', async (req: Request, res: Response) => {
  const code = getParam(req.params.code).toUpperCase();
  const room = await getRoom(code);
  if (!room) return res.status(404).json({ error: 'Room not found' });
  const cleanup = addSseClient(code, res, room);
  req.on('close', cleanup);
});

// ── CATÉGORIES DE PLAYLISTS ──
// Joueur : catégories + compteurs uniquement. Admin : CRUD complet.

// ── Écran TV persistant ──
// La TV s'appaire une fois à la présence secrète de l'appareil hôte,
// puis suit automatiquement sa salle courante. Token TV lecture seule :
// il ne sert qu'à résoudre et lire la salle, jamais à jouer ou piloter.
function tvPresenceKey(presenceSecret: unknown): string | null {
  if (typeof presenceSecret !== 'string' || presenceSecret.length < 24 || presenceSecret.length > 256) {
    return null;
  }
  return crypto.createHash('sha256').update(`piza-house:tv-presence:${presenceSecret}`).digest('hex');
}

async function mutateTv<T>(fn: (state: ReturnType<typeof normalizeTvPairingState>) => { state: ReturnType<typeof normalizeTvPairingState>; result: T }): Promise<T> {
  const result = await mutateTvState((raw) => {
    const outcome = fn(normalizeTvPairingState(raw));
    raw.pairings = outcome.state.pairings;
    raw.sessions = outcome.state.sessions;
    raw.hostPresence = outcome.state.hostPresence;
    return outcome.result;
  });
  return result as T;
}

apiRouter.post('/tv/pairings', async (req: Request, res: Response) => {
  try {
    if (!rateLimit(`tv-pairing-create:${clientIp(req)}`, 30, 60 * 60 * 1000) ||
        !rateLimit('tv-pairing-create-global', 300, 60 * 60 * 1000)) {
      return res.status(429).json({ error: 'Trop de demandes d’appairage TV. Réessaie plus tard.' });
    }
    const created = await mutateTv((state) => {
      const result = createTvPairing(state);
      return {
        state: result.state,
        result: {
          pairingId: result.pairingId,
          pairingSecret: result.secret,
          code: result.code,
          expiresAt: result.expiresAt,
        },
      };
    });
    res.json(created);
  } catch {
    res.status(500).json({ error: 'Appairage TV impossible pour le moment.' });
  }
});

apiRouter.get('/tv/pairings/:id/status', async (req: Request, res: Response) => {
  try {
    if (!rateLimit(`tv-pairing-status:${clientIp(req)}`, 240, 60 * 1000)) {
      return res.status(429).json({ error: 'Trop de requêtes TV.' });
    }
    const pairingId = getParam(req.params.id);
    const secret = String(req.headers['x-tv-pairing-secret'] || '');
    const outcome = await mutateTv((state) => {
      const result = collectTvToken(state, pairingId, secret);
      return { state: result.state, result };
    });
    if (outcome.ok) {
      return res.json({ status: 'paired', token: outcome.token, expiresAt: outcome.expiresAt });
    }
    if ((outcome as any).reason === 'not-claimed') return res.json({ status: 'waiting' });
    return res.status((outcome as any).reason === 'invalid-secret' ? 403 : 410).json({
      status: (outcome as any).reason,
      error: 'Appairage TV expiré ou invalide.',
    });
  } catch {
    res.status(500).json({ error: 'Appairage TV impossible pour le moment.' });
  }
});

apiRouter.post('/tv/pairings/claim', async (req: Request, res: Response) => {
  try {
    if (!rateLimit(`tv-pairing-claim:${clientIp(req)}`, 30, 15 * 60 * 1000)) {
      return res.status(429).json({ error: 'Trop de tentatives d’appairage TV. Réessaie plus tard.' });
    }
    const presenceKey = tvPresenceKey(req.body?.presenceId);
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const pairingId = typeof req.body?.pairingId === 'string' ? req.body.pairingId : '';
    if (!presenceKey || (!code && !pairingId)) {
      return res.status(400).json({ error: 'Code d’appairage TV requis.' });
    }
    const outcome = await mutateTv((state) => {
      const result = code ? claimTvPairing(state, code, presenceKey) : claimTvPairingById(state, pairingId, presenceKey);
      return { state: result.state, result };
    });
    if (!outcome.ok || (pairingId && outcome.pairingId !== pairingId)) {
      return res.status(404).json({ error: 'Code TV introuvable, expiré ou déjà utilisé.' });
    }
    res.json({ ok: true, expiresAt: outcome.expiresAt });
  } catch {
    res.status(500).json({ error: 'Appairage TV impossible pour le moment.' });
  }
});

apiRouter.post('/tv/auto-pair', async (req: Request, res: Response) => {
  try {
    if (!rateLimit(`tv-auto-pair:${clientIp(req)}`, 30, 60 * 60 * 1000) ||
        !rateLimit('tv-auto-pair-global', 300, 60 * 60 * 1000)) {
      return res.status(429).json({ error: 'Trop de demandes d’appairage TV.' });
    }
    const presenceKey = tvPresenceKey(req.body?.presenceId);
    if (!presenceKey) return res.status(400).json({ error: 'Présence hôte invalide.' });
    const paired = await mutateTv((state) => {
      const result = autoPairTvFromPresence(state, presenceKey);
      return {
        state: result.state,
        result: { token: result.token, expiresAt: result.expiresAt },
      };
    });
    res.json(paired);
  } catch {
    res.status(500).json({ error: 'Appairage TV impossible pour le moment.' });
  }
});

apiRouter.post('/tv/host-presence', async (req: AuthedRequest, res: Response) => {
  try {
    const presenceKey = tvPresenceKey(req.body?.presenceId);
    if (!presenceKey) return res.status(400).json({ error: 'Présence hôte invalide.' });
    const roomCode = typeof req.body?.roomCode === 'string' && req.body.roomCode.trim()
      ? req.body.roomCode.trim().toUpperCase()
      : null;
    if (roomCode) {
      const room = await getRoom(roomCode);
      if (!room) return res.status(404).json({ error: 'Room not found' });
      if (room.hostTokenHash && !isRoomHost(req, room)) {
        return res.status(403).json({ error: "Seul l'hôte peut publier sa partie sur la TV." });
      }
    }
    await mutateTv((state) => {
      const result = updateTvHostPresence(state, presenceKey, roomCode);
      return { state: result.state, result: true };
    });
    res.json({ ok: true, roomCode });
  } catch {
    res.status(500).json({ error: 'Présence TV impossible pour le moment.' });
  }
});

apiRouter.get('/tv/state', async (req: Request, res: Response) => {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : '';
    if (!token) return res.status(401).json({ error: 'Écran TV non appairé.' });
    const resolved = await mutateTv((state) => {
      const touched = touchTvSession(state, token);
      return {
        state: touched.state,
        result: resolveTvState(touched.state, token),
      };
    });
    if (!resolved) return res.status(401).json({ error: 'Écran TV expiré ou déconnecté.' });
    if (resolved.boulierSessionId) {
      const boulier = await boulierPublicForTv(resolved.presenceId, resolved.boulierSessionId);
      if (boulier) {
        return res.json({
          activity: 'boulier',
          roomCode: null,
          room: null,
          boulier,
          version: boulier.version,
          changed: true,
          expiresAt: resolved.sessionExpiresAt,
        });
      }
    }
    const knownRoomCode = typeof req.query.roomCode === 'string' ? req.query.roomCode.toUpperCase() : null;
    const knownVersion = Number(req.query.version);
    // Poll léger : même salle et même version temps réel que ce que
    // la TV affiche déjà, aucune salle complète ne repart.
    if (resolved.roomCode && knownRoomCode === resolved.roomCode && Number.isInteger(knownVersion)) {
      const version = roomRealtimeVersion(resolved.roomCode);
      if (version !== null && version === knownVersion) {
        return res.json({
          activity: 'room',
          roomCode: resolved.roomCode,
          room: null,
          version,
          changed: false,
          expiresAt: resolved.sessionExpiresAt,
        });
      }
    }
    let room = resolved.roomCode ? await getRoom(resolved.roomCode) : null;
    if (room && !room.tvUsed) {
      room = await updateRoom(resolved.roomCode!, (r) => { r.tvUsed = true; return r; }) || room;
    }
    const snapshot = room ? roomSnapshot(resolved.roomCode!, room) : null;
    res.json({
      activity: room ? 'room' : null,
      roomCode: room ? resolved.roomCode : null,
      room: snapshot,
      version: snapshot?.realtimeVersion ?? null,
      changed: true,
      expiresAt: resolved.sessionExpiresAt,
    });
  } catch {
    res.status(500).json({ error: 'État TV impossible pour le moment.' });
  }
});

apiRouter.post('/tv/host-status', async (req: Request, res: Response) => {
  try {
    if (!rateLimit(`tv-host-status:${clientIp(req)}`, 120, 60 * 1000)) {
      return res.status(429).json({ error: 'Trop de requêtes TV.' });
    }
    const presenceKey = tvPresenceKey(req.body?.presenceId);
    if (!presenceKey) return res.status(400).json({ error: 'Présence hôte invalide.' });
    const status = await mutateTv((state) => ({
      state,
      result: getTvHostStatus(state, presenceKey),
    }));
    res.json({ ok: true, ...status });
  } catch {
    res.status(500).json({ error: 'État TV impossible pour le moment.' });
  }
});

apiRouter.post('/tv/revoke', async (req: Request, res: Response) => {
  try {
    const presenceKey = tvPresenceKey(req.body?.presenceId);
    if (!presenceKey) return res.status(400).json({ error: 'Présence hôte invalide.' });
    const revoked = await mutateTv((state) => {
      const result = revokeTvSessionsForPresence(state, presenceKey);
      return {
        state: result.state,
        result: {
          revokedSessions: result.revokedSessions,
          revokedPairings: result.revokedPairings,
        },
      };
    });
    res.json({ ok: true, ...revoked });
  } catch {
    res.status(500).json({ error: 'Révocation TV impossible pour le moment.' });
  }
});


// ── Mode « Boulier seul » ──
// Session légère sans joueurs : le téléphone contrôle, la TV appairée
// affiche, aucun XP, badge, classement ni historique n'est alimenté.
const boulierTimers = new Map<string, ReturnType<typeof setTimeout>>();

async function mutateBoulier<T>(
  fn: (state: ReturnType<typeof normalizeBoulierState>) => { state: ReturnType<typeof normalizeBoulierState>; result: T },
): Promise<T> {
  const result = await mutateBoulierState((raw) => {
    const outcome = fn(normalizeBoulierState(raw));
    raw.sessions = outcome.state.sessions;
    return outcome.result;
  });
  return result as T;
}

async function tvListenForPresence(presenceKey: string): Promise<boolean> {
  return mutateTv((state) => ({
    state,
    result: tvListenEnabledForPresence(state, presenceKey),
  }));
}

function scheduleBoulierAuto(session: BoulierSessionRecord | null): void {
  if (!session) return;
  const existing = boulierTimers.get(session.id);
  if (existing) clearTimeout(existing);
  boulierTimers.delete(session.id);
  if (session.status !== 'running' || session.mode !== 'auto' || !session.nextDrawAt) return;
  const delay = Math.max(200, Math.min(25_000, session.nextDrawAt - Date.now()));
  const timer = setTimeout(() => {
    boulierTimers.delete(session.id);
    void (async () => {
      const tvListenEnabled = await tvListenForPresence(session.presenceHash);
      const advanced = await mutateBoulier((state) => {
        const outcome = advanceBoulierAuto(state, session.id, { tvListenEnabled });
        return outcome
          ? { state: outcome.state, result: outcome.session }
          : { state, result: null };
      });
      scheduleBoulierAuto(advanced);
    })().catch((err) => console.warn('[Boulier] tirage automatique impossible', err));
  }, delay);
  if (typeof (timer as any).unref === 'function') (timer as any).unref();
  boulierTimers.set(session.id, timer);
}

async function boulierSessionAfterDue(
  presenceKey: string,
  sessionId: string,
): Promise<{ session: BoulierSessionRecord; tvListenEnabled: boolean } | null> {
  const tvListenEnabled = await tvListenForPresence(presenceKey);
  const session = await mutateBoulier((state) => {
    const outcome = advanceBoulierAuto(state, sessionId, { tvListenEnabled });
    return outcome
      ? { state: outcome.state, result: outcome.session }
      : { state, result: null };
  });
  scheduleBoulierAuto(session);
  return session ? { session, tvListenEnabled } : null;
}

async function boulierPublicForTv(presenceKey: string, sessionId: string) {
  const found = await boulierSessionAfterDue(presenceKey, sessionId);
  return found ? publicBoulierState(found.session, { tvListenEnabled: found.tvListenEnabled }) : null;
}

function boulierControllerFromRequest(req: Request): { presenceKey: string; token: string } | null {
  const presenceSecret = typeof req.body?.presenceId === 'string'
    ? req.body.presenceId
    : String(req.headers['x-presence-id'] || '');
  const presenceKey = tvPresenceKey(presenceSecret);
  const token = String(req.headers['x-boulier-token'] || '');
  return presenceKey ? { presenceKey, token } : null;
}

apiRouter.post('/boulier/session', async (req: Request, res: Response) => {
  try {
    if (!rateLimit(`boulier-open:${clientIp(req)}`, 60, 60 * 60 * 1000)) {
      return res.status(429).json({ error: 'Trop d’ouvertures du Boulier. Réessaie plus tard.' });
    }
    const presenceKey = tvPresenceKey(req.body?.presenceId);
    if (!presenceKey) return res.status(400).json({ error: 'Présence hôte invalide.' });
    const tvListenEnabled = await tvListenForPresence(presenceKey);
    const opened = await mutateBoulier((state) => {
      const outcome = openBoulierSession(state, presenceKey, { tvListenEnabled, voiceStyle: req.body?.voiceStyle });
      return {
        state: outcome.state,
        result: {
          session: outcome.session,
          controllerToken: outcome.controllerToken,
          resumed: outcome.resumed,
        },
      };
    });
    await mutateTv((state) => {
      const result = updateHostBoulierPresence(state, presenceKey, opened.session.id);
      return { state: result.state, result: true };
    });
    scheduleBoulierAuto(opened.session);
    res.json({
      ok: true,
      resumed: opened.resumed,
      controllerToken: opened.controllerToken,
      boulier: publicBoulierState(opened.session, { tvListenEnabled }),
    });
  } catch {
    res.status(500).json({ error: 'Boulier impossible pour le moment.' });
  }
});

apiRouter.get('/boulier/session/:id', async (req: Request, res: Response) => {
  try {
    const controller = boulierControllerFromRequest(req);
    if (!controller) return res.status(400).json({ error: 'Présence hôte invalide.' });
    const sessionId = getParam(req.params.id);
    const found = await boulierSessionAfterDue(controller.presenceKey, sessionId);
    if (!found || !authorizeBoulierController(found.session, controller.presenceKey, controller.token)) {
      return res.status(404).json({ error: 'Session Boulier introuvable ou expirée.' });
    }
    res.json({
      ok: true,
      boulier: publicBoulierState(found.session, { tvListenEnabled: found.tvListenEnabled }),
    });
  } catch {
    res.status(500).json({ error: 'Boulier impossible pour le moment.' });
  }
});

apiRouter.post('/boulier/session/:id/action', async (req: Request, res: Response) => {
  try {
    if (!rateLimit(`boulier-action:${clientIp(req)}`, 600, 60 * 1000)) {
      return res.status(429).json({ error: 'Trop d’actions Boulier.' });
    }
    const controller = boulierControllerFromRequest(req);
    if (!controller) return res.status(400).json({ error: 'Présence hôte invalide.' });
    const sessionId = getParam(req.params.id);
    const rawAction = req.body?.action;
    if (!rawAction || typeof rawAction.type !== 'string') {
      return res.status(400).json({ error: 'Action Boulier invalide.' });
    }
    const tvListenEnabled = await tvListenForPresence(controller.presenceKey);
    const outcome = await mutateBoulier((state) => {
      const current = findBoulierSession(state, sessionId);
      if (!current || !authorizeBoulierController(current, controller.presenceKey, controller.token)) {
        return { state, result: null };
      }
      const applied = applyBoulierAction(state, sessionId, rawAction as BoulierAction, { tvListenEnabled });
      return applied
        ? { state: applied.state, result: applied.session }
        : { state, result: null };
    });
    if (!outcome) return res.status(404).json({ error: 'Session Boulier introuvable ou expirée.' });
    scheduleBoulierAuto(outcome);
    res.json({
      ok: true,
      boulier: publicBoulierState(outcome, { tvListenEnabled }),
    });
  } catch {
    res.status(500).json({ error: 'Boulier impossible pour le moment.' });
  }
});

apiRouter.post('/boulier/session/:id/close', async (req: Request, res: Response) => {
  try {
    const controller = boulierControllerFromRequest(req);
    if (!controller) return res.status(400).json({ error: 'Présence hôte invalide.' });
    const sessionId = getParam(req.params.id);
    const closed = await mutateBoulier((state) => {
      const current = findBoulierSession(state, sessionId);
      if (!current || !authorizeBoulierController(current, controller.presenceKey, controller.token)) {
        return { state, result: false };
      }
      return { state: closeBoulierSession(state, sessionId), result: true };
    });
    if (!closed) return res.status(404).json({ error: 'Session Boulier introuvable ou expirée.' });
    const timer = boulierTimers.get(sessionId);
    if (timer) clearTimeout(timer);
    boulierTimers.delete(sessionId);
    await mutateTv((state) => {
      const result = updateHostBoulierPresence(state, controller.presenceKey, null);
      return { state: result.state, result: true };
    });
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Boulier impossible pour le moment.' });
  }
});

// Écoute TV signalée par l'écran appairé : si elle est active, la voix
// du Boulier part uniquement de la TV, sinon uniquement du téléphone.
apiRouter.post('/tv/listen', async (req: Request, res: Response) => {
  try {
    if (!rateLimit(`tv-listen:${clientIp(req)}`, 240, 60 * 1000)) {
      return res.status(429).json({ error: 'Trop de requêtes TV.' });
    }
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : '';
    if (!token) return res.status(401).json({ error: 'Écran TV non appairé.' });
    const outcome = await mutateTv((state) => {
      const result = setTvListenEnabled(state, token, req.body?.enabled === true);
      return { state: result.state, result: result.ok };
    });
    if (!outcome) return res.status(401).json({ error: 'Écran TV expiré ou déconnecté.' });
    res.json({ ok: true, enabled: req.body?.enabled === true });
  } catch {
    res.status(500).json({ error: 'Écoute TV impossible pour le moment.' });
  }
});

apiRouter.get('/playlist-categories', async (req: AuthedRequest, res: Response) => {
  try {
    const gameType = typeof req.query.gameType === 'string' ? req.query.gameType : '';
    if (!isPlaylistGameType(gameType)) return res.status(400).json({ error: 'Jeu musical invalide.' });
    // Joueur (admin compris en parcours joueur) : catégories visibles
    // seulement. includeHidden=1 est réservé à l'écran admin.
    const includeHidden = req.query.includeHidden === '1';
    if (includeHidden && !req.auth?.isAdmin) {
      return res.status(403).json({ error: "Les catégories masquées sont réservées à l'administrateur." });
    }
    if (gameType === 'blind_survie') {
      // Thèmes survie embarqués, permanents seulement pour le moment.
      return res.json(survieCategoriesPayload());
    }
    const state = await ensurePlaylistCategoriesMigrated();
    const packs = Object.values(await peekAllSavedGames());
    const seasonalOpen = new Map<string, boolean>();
    for (const c of state.categories) if (isSeasonalCategory(c)) seasonalOpen.set(c.id, includeHidden || await areSeasonalCategoriesOpen(c));
    const categories = categoryCounts(
      state.categories.filter(
        (c) => c.gameType === gameType && (includeHidden || isCategoryVisible(c)) &&
          (!isSeasonalCategory(c) || seasonalOpen.get(c.id))
      ),
      packs
    )
      .map((c) => ({ ...c, visible: isCategoryVisible(c) }))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    res.json(categories);
  } catch { res.status(500).json({ error: 'Failed to fetch categories' }); }
});

apiRouter.post('/playlist-categories', requireAdmin, async (req: AuthedRequest, res: Response) => {
  const gameType = String(req.body?.gameType || '');
  const name = String(req.body?.name || '').trim().slice(0, 60);
  if (!isPlaylistGameType(gameType) || !name) return res.status(400).json({ error: 'Jeu et nom de catégorie requis.' });
  const now = Date.now();
  const category = await mutatePlaylistCategoryState((state) => {
    const cat = { id: `${gameType}:cat-${now}-${crypto.randomBytes(3).toString('hex')}`, gameType, name, emoji: String(req.body?.emoji || '🎵').slice(0, 4), visible: req.body?.visible !== false, sortOrder: state.categories.filter((c) => c.gameType === gameType).length, createdAt: now, updatedAt: now };
    state.categories.push(cat);
    return cat;
  });
  res.json(category);
});

// Renommer et/ou montrer/masquer une catégorie (admin). Masquer ne
// supprime rien : playlists et données restent, réversible à tout moment.
apiRouter.put('/playlist-categories/:id', requireAdmin, async (req: AuthedRequest, res: Response) => {
  const id = getParam(req.params.id);
  const hasName = typeof req.body?.name === 'string';
  const name = String(req.body?.name || '').trim().slice(0, 60);
  const hasVisible = typeof req.body?.visible === 'boolean';
  if (hasName && !name) return res.status(400).json({ error: 'Nom requis.' });
  if (!hasName && !hasVisible && !req.body?.emoji && !Number.isInteger(req.body?.sortOrder)) {
    return res.status(400).json({ error: 'Rien à modifier : nom ou visibilité requis.' });
  }
  const beforeState = await ensurePlaylistCategoriesMigrated();
  const beforeCat = beforeState.categories.find((c) => c.id === id);
  if (!beforeCat) return res.status(404).json({ error: 'Catégorie introuvable.' });
  if (hasName && name !== beforeCat.name) {
    // « Noël » est réservé à la catégorie Noël (sous-thèmes) ; hors Noël,
    // un nom en double rendrait les « Catégorie — Mix N » ambigus.
    if (!isSeasonalCategory(beforeCat) && ['noël','saint-valentin','pâques'].includes(name.toLowerCase())) {
      return res.status(400).json({ error: `Le nom « ${name} » est réservé à sa catégorie saisonnière.` });
    }
    if (beforeState.categories.some(
      (c) => c.id !== id && c.gameType === beforeCat.gameType && c.name.toLowerCase() === name.toLowerCase()
    )) {
      return res.status(400).json({ error: `Une catégorie « ${name} » existe déjà pour ce jeu.` });
    }
  }
  const category = await mutatePlaylistCategoryState((state) => {
    const cat = state.categories.find((c) => c.id === id);
    if (!cat) return null;
    if (hasName) cat.name = name;
    if (hasVisible) cat.visible = req.body.visible;
    if (req.body?.emoji) cat.emoji = String(req.body.emoji).slice(0, 4);
    if (Number.isInteger(req.body?.sortOrder)) cat.sortOrder = req.body.sortOrder;
    cat.updatedAt = Date.now();
    return { ...cat, visible: isCategoryVisible(cat) };
  });
  if (!category) return res.status(404).json({ error: 'Catégorie introuvable.' });
  // Renommage hors Noël : les playlists suivent (« Ancien — Mix N »
  // devient « Nouveau — Mix N », thème aligné), sinon la règle de
  // nommage serait cassée par le seul renommage de la catégorie.
  let renamedPlaylists = 0;
  if (hasName && name !== beforeCat.name && !isSeasonalCategory(beforeCat)) {
    for (const pack of Object.values(await getAllSavedGames())) {
      if (pack.categoryId !== id) continue;
      const n = mixNumberForTitle(pack.title, beforeCat.name);
      if (n === null && pack.theme !== beforeCat.name) continue;
      await saveSavedGame(pack.id, {
        ...pack,
        title: n === null ? pack.title : mixTitle(name, n),
        theme: pack.theme === beforeCat.name ? name : pack.theme,
        updatedAt: Date.now(),
      });
      renamedPlaylists++;
    }
  }
  res.json({ ...category, renamedPlaylists });
});

apiRouter.delete('/playlist-categories/:id', requireAdmin, async (req: AuthedRequest, res: Response) => {
  const id = getParam(req.params.id);
  const state = await ensurePlaylistCategoriesMigrated();
  const category = state.categories.find((c) => c.id === id);
  if (!category) return res.status(404).json({ error: 'Catégorie introuvable.' });
  if (!confirmNameMatches(req, category.name)) return confirmNameError(res, category.name);
  const packs = Object.values(await getAllSavedGames());
  if (packs.some((p) => p.categoryId === id)) return res.status(400).json({ error: 'Catégorie non vide : déplace ou supprime ses playlists d\'abord.' });
  const done = await mutatePlaylistCategoryState((st) => {
    const before = st.categories.length;
    st.categories = st.categories.filter((c) => c.id !== id);
    return st.categories.length !== before ? true : null;
  });
  if (!done) return res.status(404).json({ error: 'Catégorie introuvable.' });
  res.json({ success: true });
});

// ── SAVED GAMES ──
// Bibliothèque réservée à l'admin : création/modification/suppression et
// liste complète. Le joueur passe par les catégories et le tirage serveur.
apiRouter.get('/saved', requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    // Dossier de playlists d'un seul jeu : gameType obligatoire et valide.
    // Sans dossier valide, on ne renvoie rien (pas de bibliothèque globale).
    const folder = typeof req.query.gameType === 'string' ? req.query.gameType : '';
    if (!isPlaylistGameType(folder)) {
      return res.status(400).json({
        error: 'Dossier de playlists invalide. Précise le jeu : blindtest, bingo_classique, bingo_express ou bingo_defi.',
      });
    }
    await ensurePlaylistCategoriesMigrated();
    const list = packsForFolder(Object.values(await getAllSavedGames()), folder, req.auth!.uid, true);
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch saved games' });
  }
});

function sanitizePack(input: any, existing?: SavedGame): SavedGame | null {
  if (!input || typeof input.id !== 'string' || !input.id || input.id.length > 80) return null;
  // Dossiers valides uniquement : blindtest, bingo_classique, bingo_express,
  // bingo_defi. Bingo Original (numéros) et les anciens types n'ont pas de
  // dossier ; normalizeGameType ne doit pas transformer une valeur invalide
  // en dossier par défaut.
  if (!isPlaylistGameType(input.gameType)) return null;
  const gameType = input.gameType;
  // Mise à jour d'un pack existant : il ne peut pas changer de dossier.
  if (existing && existing.gameType !== gameType) return null;
  const rawQuestions = Array.isArray(input.questions) ? input.questions.slice(0, 80) : [];
  const questions = [];
  for (const q of rawQuestions) {
    if (!q || !Array.isArray(q.choices) || q.choices.length < 2 || q.choices.length > 6 ||
        !Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.choices.length) return null;
    questions.push({
      id: typeof q.id === 'string' || typeof q.id === 'number' ? q.id : crypto.randomUUID(),
      url: String(q.url || '').slice(0, 300),
      title: String(q.title || '').slice(0, 200),
      choices: q.choices.map((c: any) => String(c).slice(0, 120)),
      answer: q.answer,
    });
  }
  if (!questions.length) return null;
  return {
    id: input.id,
    ownerUid: existing?.ownerUid,
    title: String(input.title || 'Pack sans titre').slice(0, 80),
    gameType,
    categoryId: typeof input.categoryId === 'string' ? input.categoryId : existing?.categoryId,
    count: questions.length,
    savedAt: existing?.savedAt || Number(input.savedAt) || Date.now(),
    questions,
    theme: input.theme ? String(input.theme).slice(0, 120) : existing?.theme,
    difficulty: input.difficulty ? String(input.difficulty).slice(0, 30) : existing?.difficulty,
    source: input.source === 'generated' ? 'generated' : 'manual',
    verified: Number.isInteger(input.verified) ? Math.min(input.verified, questions.length) : existing?.verified,
    plays: existing?.plays || 0,
    bestScore: existing?.bestScore || 0,
    bestPlayer: existing?.bestPlayer || '',
    lastPlayedAt: existing?.lastPlayedAt,
    updatedAt: Date.now(),
  };
}

apiRouter.post('/saved', requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    const game = req.body;
    if (!game || !game.id) return res.status(400).json({ error: 'Invalid game data' });
    const existing = (await getAllSavedGames())[game.id];
    const toSave = sanitizePack(game, existing);
    if (!toSave) return res.status(400).json({ error: 'Playlist invalide (dossier du jeu et questions complètes requis).' });
    const state = await ensurePlaylistCategoriesMigrated();
    const category = state.categories.find((c) => c.id === toSave.categoryId && c.gameType === toSave.gameType);
    if (!category) return res.status(400).json({ error: 'Catégorie invalide pour ce jeu.' });
    // Règle de nommage : hors Noël « Catégorie — Mix N », taille du jeu,
    // thème = catégorie, numéro Mix unique dans la catégorie.
    if (!isSeasonalCategory(category) && !toSave.theme) toSave.theme = category.name;
    const siblingTitles = Object.values(await getAllSavedGames())
      .filter((pack) => pack.id !== toSave.id && pack.categoryId === category.id)
      .map((pack) => pack.title);
    const namingError = validatePlaylistNaming({
      title: toSave.title,
      theme: toSave.theme,
      gameType: toSave.gameType as PlaylistGameType,
      category,
      trackCount: toSave.questions.length,
      siblingTitles,
    });
    if (namingError) return res.status(400).json({ error: namingError });
    const trackIds = toSave.questions.map((q) => deezerTrackIdFromUrl(q.url));
    if (trackIds.some((trackId) => !trackId)) {
      return res.status(400).json({ error: 'Chaque titre doit avoir un lien Deezer valide.' });
    }
    if (new Set(trackIds).size !== trackIds.length) {
      return res.status(400).json({ error: 'Doublon interne : le même titre Deezer apparaît plusieurs fois dans la playlist.' });
    }
    toSave.ownerUid = existing?.ownerUid || req.auth!.uid;
    const saved = await saveSavedGame(game.id, toSave);
    res.json(saved);
  } catch (err) {
    res.status(500).json({ error: 'Failed to save game' });
  }
});

// Renommer et/ou déplacer un pack. Hors Noël, le nom final doit être
// « Catégorie — Mix N » : un renommage explicite non conforme est
// refusé, un simple déplacement est renommé au premier Mix libre de la
// catégorie d'arrivée (thème aligné) avec avertissement si les
// catégories s'éloignent de la cible de 10 playlists.
apiRouter.put('/saved/:id', requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    const id = getParam(req.params.id);
    const all = await getAllSavedGames();
    const existing = all[id];
    if (!existing) return res.status(404).json({ error: 'Pack introuvable.' });
    if (!isPlaylistGameType(existing.gameType)) {
      return res.status(400).json({ error: 'Cette ancienne playlist n\'appartient à aucun dossier de jeu.' });
    }
    const hasTitle = typeof req.body?.title === 'string' && req.body.title.trim() !== '';
    let title = String(req.body?.title || existing.title).trim().slice(0, 80);
    if (!title) return res.status(400).json({ error: 'Titre requis.' });
    const state = await ensurePlaylistCategoriesMigrated();
    const sourceCategory = state.categories.find(
      (c) => c.id === existing.categoryId && c.gameType === existing.gameType
    );
    let category = sourceCategory;
    let warning: string | null = null;
    if (req.body?.categoryId) {
      category = state.categories.find(
        (c) => c.id === String(req.body.categoryId) && c.gameType === existing.gameType
      );
      if (!category) return res.status(400).json({ error: 'Catégorie invalide pour ce jeu.' });
    }
    if (!category) {
      return res.status(400).json({
        error: 'Playlist à classer : choisis d\'abord sa catégorie (aucun classement automatique dans Tubes).',
      });
    }
    const moving = category.id !== existing.categoryId;
    const siblings = Object.values(all).filter(
      (pack) => pack.id !== id && pack.categoryId === category!.id
    );
    if (moving) {
      const sourceCount = Object.values(all).filter(
        (pack) => pack.categoryId === existing.categoryId
      ).length;
      warning = categoryMoveImbalanceWarning(
        sourceCategory?.name || 'À classer',
        sourceCount,
        category.name,
        siblings.length
      );
      if (!hasTitle && !isSeasonalCategory(category)) {
        title = nextMixTitle(siblings.map((pack) => pack.title), category.name);
      }
    }
    const theme = isSeasonalCategory(category)
      ? existing.theme
      : category.name;
    const namingError = validatePlaylistNaming({
      title,
      theme,
      gameType: existing.gameType,
      category,
      // Pas de blocage sur la taille réelle ici : renommer/déplacer
      // doit rester possible pour corriger une playlist anormale,
      // le contrôle qualité signale la taille.
      siblingTitles: siblings.map((pack) => pack.title),
    });
    if (namingError) return res.status(400).json({ error: namingError });
    existing.title = title;
    existing.categoryId = category.id;
    existing.theme = theme;
    existing.updatedAt = Date.now();
    const saved = await saveSavedGame(id, existing);
    res.json(warning ? { ...saved, warning } : saved);
  } catch (err) {
    res.status(500).json({ error: 'Failed to rename pack' });
  }
});

// Dupliquer un pack
apiRouter.post('/saved/:id/duplicate', requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    const id = getParam(req.params.id);
    const existing = (await getAllSavedGames())[id];
    if (!existing) return res.status(404).json({ error: 'Pack introuvable.' });
    if (!isPlaylistGameType(existing.gameType)) {
      return res.status(400).json({ error: 'Cette ancienne playlist n\'appartient à aucun dossier de jeu.' });
    }
    const copy = duplicatePackCopy(
      existing,
      's' + Date.now() + Math.random().toString(36).slice(2, 7),
      req.auth!.uid,
      Date.now()
    );
    // Hors Noël, la copie prend le premier « Mix N » libre de sa
    // catégorie au lieu d'un suffixe « (copie) » non conforme.
    const state = await ensurePlaylistCategoriesMigrated();
    const category = state.categories.find(
      (c) => c.id === existing.categoryId && c.gameType === existing.gameType
    );
    let warning: string | null = null;
    if (category && !isSeasonalCategory(category)) {
      const siblings = Object.values(await getAllSavedGames())
        .filter((pack) => pack.categoryId === category.id);
      copy.title = nextMixTitle(siblings.map((pack) => pack.title), category.name);
      copy.theme = category.name;
      if (siblings.length >= 10) {
        warning = `Déséquilibre des catégories : « ${category.name} » passerait de ${siblings.length} à ${siblings.length + 1} playlists (cible : 10 par catégorie).`;
      }
    }
    const savedCopy = await saveSavedGame(copy.id, copy);
    res.json(warning ? { ...savedCopy, warning } : savedCopy);
  } catch (err) {
    res.status(500).json({ error: 'Failed to duplicate pack' });
  }
});

apiRouter.delete('/saved/:id', requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    const id = getParam(req.params.id);
    const existing = (await getAllSavedGames())[id];
    if (!existing) return res.status(404).json({ error: 'Playlist introuvable.' });
    if (!isPlaylistGameType(existing.gameType)) {
      return res.status(400).json({ error: 'Cette ancienne playlist n\'appartient à aucun dossier de jeu.' });
    }
    if (!confirmNameMatches(req, existing.title)) return confirmNameError(res, existing.title);
    const state = await ensurePlaylistCategoriesMigrated();
    const category = state.categories.find((c) => c.id === existing.categoryId);
    const now = Date.now();
    await mutateAdminState((adminState) => {
      adminState.trash.playlists = adminState.trash.playlists.filter((e) => e.id !== id);
      adminState.trash.playlists.push({
        id,
        deletedAt: now,
        expiresAt: now + TRASH_RETENTION_MS,
        categoryId: existing.categoryId,
        categoryName: category?.name,
        playlist: existing,
      });
      return true;
    });
    const ok = await deleteSavedGame(id);
    res.json({ success: ok, trashed: true, expiresAt: now + TRASH_RETENTION_MS });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete saved game' });
  }
});

// ── APP CONFIG & PROMPTS ──
// ── Administration : aperçu, qualité, comptes, historique, exports, TV ──

const deezerMetadataCache = new Map<string, { at: number; value: AdminTrackMetadata | null }>();
const deezerMetadataInFlight = new Map<string, Promise<AdminTrackMetadata | null>>();

function normalizeDeezerMetadata(raw: any): AdminTrackMetadata | null {
  if (!raw || raw.error || !raw.id || !raw.title) return null;
  const contributors = Array.isArray(raw.contributors)
    ? raw.contributors.map((c: any) => String(c?.name || '').trim()).filter(Boolean)
    : [];
  return {
    id: String(raw.id),
    title: String(raw.title).slice(0, 180),
    artist: String(raw.artist?.name || contributors[0] || '').slice(0, 180),
    contributors,
    album: raw.album?.title ? String(raw.album.title).slice(0, 180) : undefined,
    preview: raw.preview ? String(raw.preview) : null,
    explicit: !!(raw.explicit_lyrics || raw.explicit_content_lyrics === 1),
    releaseDate: raw.release_date ? String(raw.release_date) : null,
    rank: Number.isFinite(Number(raw.rank)) ? Number(raw.rank) : null,
  };
}

async function fetchDeezerTrackMetadata(trackId: string): Promise<AdminTrackMetadata | null> {
  const cached = deezerMetadataCache.get(trackId);
  const ttl = cached?.value ? 10 * 60 * 1000 : 30 * 1000;
  if (cached && Date.now() - cached.at < ttl) return cached.value;
  const pending = deezerMetadataInFlight.get(trackId);
  if (pending) return pending;
  const request = (async () => {
    let value: AdminTrackMetadata | null = null;
    try {
      const response = await fetch(`https://api.deezer.com/track/${encodeURIComponent(trackId)}`, {
        signal: AbortSignal.timeout(8000),
      });
      if (response.ok) value = normalizeDeezerMetadata(await response.json());
    } catch {
      value = null;
    }
    deezerMetadataCache.set(trackId, { at: Date.now(), value });
    if (deezerMetadataCache.size > 12000) {
      const oldest = deezerMetadataCache.keys().next().value;
      if (oldest) deezerMetadataCache.delete(oldest);
    }
    return value;
  })();
  deezerMetadataInFlight.set(trackId, request);
  try {
    return await request;
  } finally {
    deezerMetadataInFlight.delete(trackId);
  }
}

async function fetchDeezerMetadataBatch(ids: string[]): Promise<Map<string, AdminTrackMetadata | null>> {
  const result = new Map<string, AdminTrackMetadata | null>();
  let cursor = 0;
  const workers = Array.from({ length: Math.min(8, ids.length) }, async () => {
    while (cursor < ids.length) {
      const id = ids[cursor++];
      result.set(id, await fetchDeezerTrackMetadata(id));
    }
  });
  await Promise.all(workers);
  return result;
}

async function adminPlaylistWithCategory(id: string) {
  const [playlists, categoryState] = await Promise.all([
    getAllSavedGames(),
    ensurePlaylistCategoriesMigrated(),
  ]);
  const playlist = playlists[id];
  if (!playlist) return null;
  const categories = new Map(categoryState.categories.map((category) => [category.id, category]));
  const category = playlist.categoryId ? categories.get(playlist.categoryId) : undefined;
  const validCategory = category && category.gameType === playlist.gameType ? category : undefined;
  return { playlist, category: validCategory, categories };
}

function adminPlaylistDetail(playlist: SavedGame, category?: PlaylistCategory) {
  return {
    ...playlistSummary(playlist, category),
    questions: (playlist.questions || []).map((question, index) => ({
      index,
      id: question.id,
      title: question.title,
      url: question.url,
      trackId: deezerTrackIdFromUrl(question.url),
      choices: question.choices,
      answer: question.answer,
      answerText: question.choices?.[question.answer] || '',
    })),
  };
}

apiRouter.get('/admin/playlists/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const found = await adminPlaylistWithCategory(getParam(req.params.id));
    if (!found) return res.status(404).json({ error: 'Playlist introuvable.' });
    res.json(adminPlaylistDetail(found.playlist, found.category));
  } catch (err) {
    console.error('[ADMIN] playlist detail error:', err);
    res.status(500).json({ error: 'Aperçu de la playlist impossible.' });
  }
});

apiRouter.get('/admin/deezer/search', requireAdmin, async (req: Request, res: Response) => {
  const q = String(req.query.q || '').trim().slice(0, 120);
  if (q.length < 2) return res.status(400).json({ error: 'Recherche trop courte.' });
  try {
    const data = await fetchDeezerSearch(q) as any;
    const ids = (Array.isArray(data.data) ? data.data : [])
      .map((track: any) => String(track.id || ''))
      .filter((id: string) => /^\d{1,12}$/.test(id));
    const metadata = await fetchDeezerMetadataBatch(ids);
    res.json({
      results: ids.map((id) => metadata.get(id)).filter(Boolean),
    });
  } catch (err) {
    console.error('[ADMIN] Deezer search error:', err);
    res.status(502).json({ error: 'Recherche Deezer indisponible pour le moment.' });
  }
});

apiRouter.post('/admin/playlists/:id/replace-track', requireAdmin, async (req: Request, res: Response) => {
  try {
    const id = getParam(req.params.id);
    const found = await adminPlaylistWithCategory(id);
    if (!found) return res.status(404).json({ error: 'Playlist introuvable.' });
    if (!confirmNameMatches(req, found.playlist.title)) {
      return confirmNameError(res, found.playlist.title);
    }
    const index = Number(req.body?.index);
    const trackId = String(req.body?.trackId || '');
    if (!Number.isInteger(index) || index < 0 || index >= (found.playlist.questions || []).length) {
      return res.status(400).json({ error: 'Position du titre invalide.' });
    }
    if (!/^\d{1,12}$/.test(trackId)) {
      return res.status(400).json({ error: 'Titre Deezer invalide.' });
    }
    const metadata = await fetchDeezerTrackMetadata(trackId);
    if (!metadata) return res.status(404).json({ error: 'Titre Deezer introuvable.' });
    if (!metadata.preview) return res.status(400).json({ error: 'Ce titre n’a pas d’extrait Deezer jouable.' });
    if (metadata.explicit) return res.status(400).json({ error: 'Ce titre est signalé explicite par Deezer.' });
    const requestedAnswer = String(req.body?.answer || '').trim().slice(0, 180);
    const answerText = requestedAnswer || metadata.artist;
    if (!answerText) return res.status(400).json({ error: 'Réponse manquante.' });

    let failure = '';
    const updated = await mutateSavedGame(id, (playlist) => {
      if (playlist.title !== found.playlist.title || index >= playlist.questions.length) {
        failure = 'La playlist a changé pendant la modification. Rouvre son aperçu.';
        return null;
      }
      const duplicate = playlist.questions.some(
        (question, questionIndex) =>
          questionIndex !== index && deezerTrackIdFromUrl(question.url) === trackId
      );
      if (duplicate) {
        failure = 'Ce titre est déjà présent dans cette playlist.';
        return null;
      }
      const old = playlist.questions[index];
      const wrongChoices = (old.choices || []).filter((_, choiceIndex) => choiceIndex !== old.answer);
      if (wrongChoices.some((choice) => choice.trim().toLowerCase() === answerText.toLowerCase())) {
        failure = 'La nouvelle réponse existe déjà parmi les autres propositions. Corrige d’abord la réponse ou choisis un autre titre.';
        return null;
      }
      const choices = [...wrongChoices];
      const answer = Math.min(Math.max(0, old.answer || 0), choices.length);
      choices.splice(answer, 0, answerText);
      playlist.questions[index] = {
        id: old.id,
        url: `https://www.deezer.com/track/${trackId}`,
        title: metadata.title,
        choices,
        answer,
      };
      return playlist;
    });
    if (!updated) return res.status(failure ? 409 : 404).json({ error: failure || 'Playlist introuvable.' });
    const after = await adminPlaylistWithCategory(id);
    res.json({
      success: true,
      playlist: after ? adminPlaylistDetail(after.playlist, after.category) : null,
    });
  } catch (err) {
    console.error('[ADMIN] replace track error:', err);
    res.status(500).json({ error: 'Remplacement du titre impossible.' });
  }
});

apiRouter.post('/admin/playlists/:id/correct-answer', requireAdmin, async (req: Request, res: Response) => {
  try {
    const id = getParam(req.params.id);
    const found = await adminPlaylistWithCategory(id);
    if (!found) return res.status(404).json({ error: 'Playlist introuvable.' });
    if (!confirmNameMatches(req, found.playlist.title)) {
      return confirmNameError(res, found.playlist.title);
    }
    const index = Number(req.body?.index);
    const answerText = String(req.body?.answer || '').trim().slice(0, 180);
    if (!Number.isInteger(index) || index < 0 || index >= (found.playlist.questions || []).length) {
      return res.status(400).json({ error: 'Position du titre invalide.' });
    }
    if (!answerText) return res.status(400).json({ error: 'Réponse manquante.' });
    let failure = '';
    const updated = await mutateSavedGame(id, (playlist) => {
      if (playlist.title !== found.playlist.title || index >= playlist.questions.length) {
        failure = 'La playlist a changé pendant la modification. Rouvre son aperçu.';
        return null;
      }
      const question = playlist.questions[index];
      const duplicate = (question.choices || []).some(
        (choice, choiceIndex) =>
          choiceIndex !== question.answer && choice.trim().toLowerCase() === answerText.toLowerCase()
      );
      if (duplicate) {
        failure = 'Cette réponse existe déjà parmi les autres propositions.';
        return null;
      }
      question.choices[question.answer] = answerText;
      return playlist;
    });
    if (!updated) return res.status(failure ? 409 : 404).json({ error: failure || 'Playlist introuvable.' });
    const after = await adminPlaylistWithCategory(id);
    res.json({
      success: true,
      playlist: after ? adminPlaylistDetail(after.playlist, after.category) : null,
    });
  } catch (err) {
    console.error('[ADMIN] correct answer error:', err);
    res.status(500).json({ error: 'Correction de la réponse impossible.' });
  }
});

apiRouter.post('/admin/quality-check', requireAdmin, async (_req: Request, res: Response) => {
  try {
    const [playlistsById, categoryState] = await Promise.all([
      getAllSavedGames(),
      ensurePlaylistCategoriesMigrated(),
    ]);
    const categories = new Map(categoryState.categories.map((category) => [category.id, category]));
    const playlists = Object.values(playlistsById)
      .filter((playlist) => isPlaylistGameType(playlist.gameType))
      .sort((a, b) => a.gameType.localeCompare(b.gameType) || a.title.localeCompare(b.title, 'fr'));
    const ids = [...new Set(
      playlists.flatMap((playlist) =>
        (playlist.questions || [])
          .map((question) => deezerTrackIdFromUrl(question.url))
          .filter((id): id is string => !!id)
      )
    )];
    const metadata = await fetchDeezerMetadataBatch(ids);
    const issues = buildAdminQualityIssues(
      playlists.map((playlist) => {
        const category = playlist.categoryId ? categories.get(playlist.categoryId) : undefined;
        const validCategory = category && category.gameType === playlist.gameType ? category : undefined;
        return {
          id: playlist.id,
          title: playlist.title,
          gameType: playlist.gameType,
          categoryId: validCategory?.id,
          categoryName: validCategory?.name,
          theme: playlist.theme,
          questions: playlist.questions,
        };
      }),
      metadata
    );
    const byKind: Record<string, number> = {};
    for (const issue of issues) byKind[issue.kind] = (byKind[issue.kind] || 0) + 1;
    res.json({
      checkedAt: Date.now(),
      playlists: playlists.length,
      tracks: playlists.reduce((sum, playlist) => sum + (playlist.questions || []).length, 0),
      uniqueTracks: ids.length,
      errors: issues.filter((issue) => issue.severity === 'error').length,
      warnings: issues.filter((issue) => issue.severity === 'warning').length,
      byKind,
      issues: issues.slice(0, 1000),
      truncated: issues.length > 1000,
    });
  } catch (err) {
    console.error('[ADMIN] quality check error:', err);
    res.status(500).json({ error: 'Contrôle qualité impossible pour le moment.' });
  }
});

apiRouter.get('/admin/journal', requireAdmin, async (req: Request, res: Response) => {
  try {
    const state = await getAdminState();
    const targetUid = String(req.query.targetUid || '');
    const journal = targetUid
      ? state.journal.filter((entry) => entry.targetUid === targetUid)
      : state.journal;
    res.json({ journal: journal.slice(0, 100) });
  } catch (err) {
    console.error('[ADMIN] journal error:', err);
    res.status(500).json({ error: 'Journal indisponible.' });
  }
});


// Édition directe admin (refonte Modifier le joueur, 1er janvier 2027) :
// un seul appel atomique prénom/XP/étoiles/avatars/badges/cosmétiques/jokers,
// journalisé avec avant/après. expected = valeurs vues à l'ouverture ; si le
// joueur a changé entre-temps (partie terminée, cadeau), refus 409 plutôt
// qu'écrasement silencieux. Renommage confirmé par l'ancien prénom exact.
apiRouter.post('/admin/users/:uid/edit', requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    const uid = getParam(req.params.uid);
    const target = (await getUser(uid)) as StoredUser | null;
    if (!target) return res.status(404).json({ error: 'Joueur introuvable.' });
    const body = (req.body || {}) as Record<string, unknown>;
    const name = String(body.name || '').trim().slice(0, 60);
    if (!name) return res.status(400).json({ error: 'Prénom du joueur manquant.' });
    if (name !== target.name && !confirmNameMatches(req, target.name)) {
      return res.status(400).json({ error: `Confirmation refusée : tape exactement « ${target.name} » pour renommer.` });
    }
    const reason = String(body.reason || 'Édition directe').trim().slice(0, 240) || 'Édition directe';
    const expected = (body.expected || {}) as Record<string, unknown>;
    const sameList = (a: unknown, b: string[]) => Array.isArray(a) && a.length === b.length && a.every((v, i) => v === b[i]);
    let failure = '';
    let detail = '';
    const updated = await mutateUser<StoredUser | null>(uid, (raw) => {
      const user = sanitizeStoredUser(raw as StoredUser) as StoredUser;
      const before = {
        name: user.name, xp: cleanProgressCount(user.xp), stars: cleanProgressCount(user.stars),
        unlockedAvatars: cleanUnlockedAvatars(user.unlockedAvatars), badges: cleanBadges(user.badges),
        unlockedCosmetics: cleanUnlockedCosmetics(user.unlockedCosmetics), jokers: cleanJokerInventory(user.jokers),
      };
      if (expected.name !== undefined && expected.name !== before.name) failure = 'changed:name';
      if (expected.xp !== undefined && cleanProgressCount(expected.xp) !== before.xp) failure = 'changed:xp';
      if (expected.stars !== undefined && cleanProgressCount(expected.stars) !== before.stars) failure = 'changed:stars';
      if (expected.unlockedAvatars !== undefined && !sameList(expected.unlockedAvatars, before.unlockedAvatars)) failure = 'changed:avatars';
      if (expected.badges !== undefined && !sameList(expected.badges, before.badges)) failure = 'changed:badges';
      if (expected.unlockedCosmetics !== undefined && !sameList(expected.unlockedCosmetics, before.unlockedCosmetics)) failure = 'changed:cosmetics';
      if (expected.jokers !== undefined) {
        const exp = cleanJokerInventory(expected.jokers);
        if (JSON.stringify(exp) !== JSON.stringify(before.jokers)) failure = 'changed:jokers';
      }
      if (failure) return { result: null };
      const after = {
        name,
        xp: body.xp !== undefined ? cleanProgressCount(body.xp) : before.xp,
        stars: body.stars !== undefined ? cleanProgressCount(body.stars) : before.stars,
        unlockedAvatars: body.unlockedAvatars !== undefined ? cleanUnlockedAvatars(body.unlockedAvatars) : before.unlockedAvatars,
        badges: body.badges !== undefined ? cleanBadges(body.badges) : before.badges,
        unlockedCosmetics: body.unlockedCosmetics !== undefined ? cleanUnlockedCosmetics(body.unlockedCosmetics) : before.unlockedCosmetics,
        jokers: body.jokers !== undefined ? cleanJokerInventory(body.jokers) : before.jokers,
      };
      const parts: string[] = [];
      if (after.name !== before.name) parts.push(`prénom « ${before.name} » → « ${after.name} »`);
      if (after.xp !== before.xp) parts.push(`XP ${before.xp} → ${after.xp}`);
      if (after.stars !== before.stars) parts.push(`étoiles ${before.stars} → ${after.stars}`);
      const listDiff = (label: string, a: string[], b: string[]) => {
        const added = b.filter((x) => !a.includes(x)); const removed = a.filter((x) => !b.includes(x));
        if (added.length) parts.push(`${label} +${added.length} (${added.slice(0, 4).join(', ')}${added.length > 4 ? '…' : ''})`);
        if (removed.length) parts.push(`${label} −${removed.length} (${removed.slice(0, 4).join(', ')}${removed.length > 4 ? '…' : ''})`);
      };
      listDiff('avatars', before.unlockedAvatars, after.unlockedAvatars);
      listDiff('badges', before.badges, after.badges);
      listDiff('cosmétiques', before.unlockedCosmetics, after.unlockedCosmetics);
      const jokerParts = Object.keys(after.jokers).filter((k) => (after.jokers as any)[k] !== (before.jokers as any)[k])
        .map((k) => `${k} ${(before.jokers as any)[k]} → ${(after.jokers as any)[k]}`);
      if (jokerParts.length) parts.push(`jokers ${jokerParts.join(', ')}`);
      if (!parts.length) { failure = 'Aucun changement à enregistrer.'; return { result: null }; }
      detail = parts.join(' · ').slice(0, 500);
      user.name = after.name; user.xp = after.xp; user.stars = after.stars;
      user.unlockedAvatars = after.unlockedAvatars; user.badges = after.badges;
      user.unlockedCosmetics = after.unlockedCosmetics; user.jokers = after.jokers;
      // Cosmétique retiré mais équipé : déséquiper pour ne pas afficher un article non possédé.
      if (user.equippedCosmetics) {
        for (const kind of Object.keys(user.equippedCosmetics) as Array<keyof typeof user.equippedCosmetics>) {
          const equipped = user.equippedCosmetics[kind];
          if (equipped && !after.unlockedCosmetics.includes(equipped)) delete user.equippedCosmetics[kind];
        }
      }
      return { next: user, result: user };
    });
    if (!updated) {
      if (failure.startsWith('changed')) return res.status(409).json({ error: `Le joueur a changé pendant la modification (${failure.slice(8)}). Rouvre sa fiche pour repartir des valeurs actuelles.` });
      return res.status(400).json({ error: failure || 'Joueur introuvable.' });
    }
    let journalSaved = true;
    try {
      await addAdminJournal({ adminUid: req.auth!.uid, targetUid: uid, targetName: name, type: 'direct-edit', detail, reason });
    } catch (err) { journalSaved = false; console.error('[ADMIN] direct edit journal error:', err); }
    await refreshProfileInRooms(uid, publicUser(updated as StoredUser));
    res.json({ success: true, user: publicUser(updated as StoredUser), detail, journalSaved });
  } catch (err) {
    console.error('[ADMIN] direct edit error:', err);
    res.status(500).json({ error: 'Enregistrement impossible pour le moment.' });
  }
});

apiRouter.post('/admin/users/:uid/rename', requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    const uid = getParam(req.params.uid);
    const target = (await getUser(uid)) as StoredUser | null;
    if (!target) return res.status(404).json({ error: 'Joueur introuvable.' });
    if (!confirmNameMatches(req, target.name)) return confirmNameError(res, target.name);
    const name = String(req.body?.name || '').trim().slice(0, 60);
    if (!name) return res.status(400).json({ error: 'Nouveau prénom manquant.' });
    let failure = '';
    const updated = await mutateUser<StoredUser | null>(uid, (raw) => {
      const user = sanitizeStoredUser(raw as StoredUser) as StoredUser;
      if (user.name !== target.name) {
        failure = 'Le joueur a changé pendant la modification. Rouvre sa fiche.';
        return { result: null };
      }
      user.name = name;
      return { next: user, result: user };
    });
    if (!updated) return res.status(failure ? 409 : 404).json({ error: failure || 'Joueur introuvable.' });
    await addAdminJournal({
      adminUid: req.auth!.uid,
      targetUid: uid,
      targetName: name,
      type: 'rename',
      detail: `Prénom changé de « ${target.name} » en « ${name} »`,
      reason: String(req.body?.reason || 'Correction du prénom').trim().slice(0, 240),
    }).catch((err) => console.error('[ADMIN] rename journal error:', err));
    await refreshProfileInRooms(uid, publicUser(updated as StoredUser));
    res.json({ success: true, user: publicUser(updated as StoredUser) });
  } catch (err) {
    console.error('[ADMIN] rename error:', err);
    res.status(500).json({ error: 'Renommage impossible pour le moment.' });
  }
});

apiRouter.post('/admin/users/:uid/gift', requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    const uid = getParam(req.params.uid);
    const target = (await getUser(uid)) as StoredUser | null;
    if (!target) return res.status(404).json({ error: 'Joueur introuvable.' });
    if (!confirmNameMatches(req, target.name)) return confirmNameError(res, target.name);
    const type = String(req.body?.type || '');
    const reason = String(req.body?.reason || '').trim().slice(0, 240);
    if (!reason) return res.status(400).json({ error: 'Motif du cadeau requis.' });
    const amount = Number(req.body?.amount);
    const itemId = String(req.body?.itemId || '');
    let detail = '';
    let failure = '';
    const updated = await mutateUser<StoredUser | null>(uid, (raw) => {
      const user = sanitizeStoredUser(raw as StoredUser) as StoredUser;
      if (user.name !== target.name) {
        failure = 'Le joueur a changé pendant la modification. Rouvre sa fiche.';
        return { result: null };
      }
      if (type === 'stars') {
        if (!Number.isInteger(amount) || amount < 1 || amount > 10000) {
          failure = 'Nombre d’étoiles invalide (1 à 10 000).';
          return { result: null };
        }
        user.stars = Math.min(1000000, (user.stars || 0) + amount);
        detail = `${amount} étoile(s) offerte(s)`;
      } else if (type === 'joker') {
        if (!isJokerId(itemId) || !Number.isInteger(amount) || amount < 1 || amount > 20) {
          failure = 'Joker ou quantité invalide (1 à 20).';
          return { result: null };
        }
        const inventory = cleanJokerInventory(user.jokers);
        inventory[itemId] = Math.min(999, (inventory[itemId] || 0) + amount);
        user.jokers = inventory;
        detail = `${amount} joker(s) ${jokerById(itemId)?.name || itemId} offert(s)`;
      } else if (type === 'cosmetic') {
        const cosmetic = cosmeticById(itemId);
        if (!cosmetic) {
          failure = 'Cosmétique introuvable.';
          return { result: null };
        }
        const unlocked = cleanUnlockedCosmetics(user.unlockedCosmetics);
        if (unlocked.includes(itemId)) {
          failure = 'Ce cosmétique est déjà possédé.';
          return { result: null };
        }
        user.unlockedCosmetics = [...unlocked, itemId];
        detail = `Cosmétique « ${cosmetic.name} » offert`;
      } else if (type === 'avatar') {
        if (!(itemId in AVATAR_PRICES)) {
          failure = 'Avatar introuvable.';
          return { result: null };
        }
        const unlocked = Array.isArray(user.unlockedAvatars) ? user.unlockedAvatars : [];
        if (unlocked.includes(itemId)) {
          failure = 'Cet avatar est déjà possédé.';
          return { result: null };
        }
        user.unlockedAvatars = [...unlocked, itemId];
        detail = `Avatar « ${itemId} » offert`;
      } else {
        failure = 'Type de cadeau invalide.';
        return { result: null };
      }
      user.pendingGiftNotices = [
        ...cleanGiftNotices(user.pendingGiftNotices),
        makeGiftNotice({
          type: type as GiftNotice['type'], detail, reason,
          ...(type === 'stars' || type === 'joker' ? { amount } : {}),
          ...(type !== 'stars' ? { itemId } : {}),
        }),
      ].slice(-20);
      return { next: user, result: user };
    });
    if (!updated) return res.status(failure ? 409 : 404).json({ error: failure || 'Joueur introuvable.' });
    let journalSaved = true;
    try {
      await addAdminJournal({
        adminUid: req.auth!.uid,
        targetUid: uid,
        targetName: target.name,
        type: type === 'stars' ? 'gift-stars'
          : type === 'joker' ? 'gift-joker'
            : type === 'avatar' ? 'gift-avatar'
              : 'gift-cosmetic',
        detail,
        reason,
      });
    } catch (err) {
      journalSaved = false;
      console.error('[ADMIN] gift journal error:', err);
    }
    res.json({ success: true, user: publicUser(updated as StoredUser), detail, journalSaved });
  } catch (err) {
    console.error('[ADMIN] gift error:', err);
    res.status(500).json({ error: 'Cadeau impossible pour le moment.' });
  }
});



// Offrir des jokers à plusieurs joueurs sélectionnés : validation de
// toute la sélection avant écriture, une seule mutation atomique des
// comptes, notification en attente pour chacun et journal par personne
// relié par le même batchId. Confirmation explicite OFFRIR + motif.
apiRouter.post('/admin/users/gift-jokers', requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    const rawUids = Array.isArray(req.body?.uids) ? req.body.uids : [];
    const uids: string[] = Array.from(new Set(rawUids.filter((uid: unknown): uid is string =>
      typeof uid === 'string' && uid.length > 0 && uid.length <= 100)));
    const itemId = String(req.body?.itemId || '');
    const amount = Number(req.body?.amount);
    const reason = String(req.body?.reason || '').trim().slice(0, 240);
    if (!uids.length || uids.length > 100) {
      return res.status(400).json({ error: 'Sélectionne entre 1 et 100 joueurs.' });
    }
    if (!isJokerId(itemId) || !Number.isInteger(amount) || amount < 1 || amount > 20) {
      return res.status(400).json({ error: 'Joker ou quantité invalide (1 à 20).' });
    }
    if (!reason) return res.status(400).json({ error: 'Motif du cadeau requis.' });
    if (String(req.body?.confirmText || '').trim() !== 'OFFRIR') {
      return res.status(400).json({ error: 'Confirmation refusée : tape exactement OFFRIR.' });
    }
    const all = await getAllUsers() as Record<string, StoredUser>;
    const missing = uids.filter((uid) => !all[uid]);
    if (missing.length) return res.status(404).json({ error: 'Un joueur sélectionné est introuvable. Aucun cadeau envoyé.' });

    const batchId = `gift_batch_${Date.now()}_${crypto.randomBytes(5).toString('hex')}`;
    const detail = `${amount} joker(s) ${jokerById(itemId)?.name || itemId} offert(s) (envoi groupé à ${uids.length} joueur(s))`;
    const recipients: { uid: string; name: string }[] = [];
    let failure = '';
    await mutateAllUsers((users) => {
      // Recontrôle sous verrou : si la sélection a changé, rien n'est écrit.
      if (uids.some((uid) => !users[uid])) { failure = 'missing'; return; }
      for (const uid of uids) {
        const user = sanitizeStoredUser(users[uid] as StoredUser) as StoredUser;
        const inventory = cleanJokerInventory(user.jokers);
        inventory[itemId] = Math.min(999, (inventory[itemId] || 0) + amount);
        user.jokers = inventory;
        user.pendingGiftNotices = [
          ...cleanGiftNotices(user.pendingGiftNotices),
          makeGiftNotice({ type: 'joker', detail, reason, amount, itemId, batchId }),
        ].slice(-20);
        users[uid] = user;
        recipients.push({ uid, name: user.name });
      }
    });
    if (failure) return res.status(404).json({ error: 'Un joueur sélectionné est introuvable. Aucun cadeau envoyé.' });

    let journalSaved = true;
    for (const recipient of recipients) {
      try {
        await addAdminJournal({
          adminUid: req.auth!.uid, targetUid: recipient.uid, targetName: recipient.name,
          type: 'gift-joker', detail, reason, batchId,
        });
      } catch (err) {
        journalSaved = false;
        console.error('[ADMIN] bulk gift journal error:', err);
      }
    }
    res.json({ success: true, count: recipients.length, recipients, batchId, detail, journalSaved });
  } catch (err) {
    console.error('[ADMIN] bulk gift error:', err);
    res.status(500).json({ error: 'Cadeau groupé impossible pour le moment.' });
  }
});

// Le joueur connecté acquitte ses cadeaux affichés : ils disparaissent
// ensuite, le contenu offert reste acquis. Session existante suffisante.
apiRouter.post('/users/me/gift-notices/ack', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const ids = Array.isArray(req.body?.ids)
      ? req.body.ids.filter((id: unknown): id is string => typeof id === 'string').slice(0, 20)
      : [];
    const updated = await mutateUser<StoredUser | null>(req.auth!.uid, (raw) => {
      const user = sanitizeStoredUser(raw as StoredUser) as StoredUser;
      user.pendingGiftNotices = cleanGiftNotices(user.pendingGiftNotices)
        .filter((notice) => !ids.includes(notice.id));
      return { next: user, result: user };
    });
    if (!updated) return res.status(404).json({ error: 'Joueur introuvable.' });
    res.json({ success: true, user: publicUser(updated as StoredUser) });
  } catch (err) {
    console.error('[GIFTS] ack error:', err);
    res.status(500).json({ error: 'Impossible de fermer le cadeau pour le moment.' });
  }
});

apiRouter.post('/admin/users/:uid/resend-verification', requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    const uid = getParam(req.params.uid);
    const target = (await getUser(uid)) as StoredUser | null;
    if (!target) return res.status(404).json({ error: 'Joueur introuvable.' });
    if (target.emailVerified !== false) {
      return res.status(409).json({ error: 'Cette adresse e-mail est déjà vérifiée.' });
    }
    let outcome: { sent: boolean; rateLimited?: boolean };
    try {
      outcome = await issueAndSendVerificationEmail(uid, req);
    } catch (mailErr) {
      console.error('[ADMIN] Verification resend failed:', mailErr);
      return res.status(502).json({
        error: 'E-mail de vérification non envoyé : vérifie la configuration SMTP du serveur, puis réessaie.',
        code: 'mail_send_failed',
      });
    }
    if (!outcome.sent) {
      return res.status(429).json({
        error: 'Renvoi trop rapproché ou limite quotidienne atteinte. Réessaie plus tard ou valide manuellement.',
        code: 'rate_limited',
      });
    }
    let journalSaved = true;
    try {
      await addAdminJournal({
        adminUid: req.auth!.uid,
        targetUid: uid,
        targetName: target.name,
        type: 'email-verification-resend',
        detail: 'E-mail de vérification renvoyé par l’administrateur',
        reason: String(req.body?.reason || 'Renvoi demandé').trim().slice(0, 240),
      });
    } catch (err) {
      journalSaved = false;
      console.error('[ADMIN] verification resend journal error:', err);
    }
    return res.json({ success: true, journalSaved, message: 'E-mail de vérification renvoyé.' });
  } catch (err) {
    console.error('[ADMIN] verification resend error:', err);
    return res.status(500).json({ error: 'Renvoi impossible pour le moment.' });
  }
});

apiRouter.post('/admin/users/:uid/verify-email-manually', requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    const uid = getParam(req.params.uid);
    const target = (await getUser(uid)) as StoredUser | null;
    if (!target) return res.status(404).json({ error: 'Joueur introuvable.' });
    if (!confirmNameMatches(req, target.name)) return confirmNameError(res, target.name);
    if (target.emailVerified !== false) {
      return res.status(409).json({ error: 'Cette adresse e-mail est déjà vérifiée.' });
    }
    let failure = '';
    const updated = await mutateUser<StoredUser | null>(uid, (raw) => {
      const user = sanitizeStoredUser(raw as StoredUser);
      if (user.name !== target.name) {
        failure = 'Le joueur a changé pendant la modification. Rouvre sa fiche.';
        return { result: null };
      }
      user.emailVerified = true;
      user.emailVerifiedAt = Date.now();
      delete user.emailVerificationTokenHash;
      delete user.emailVerificationExpiresAt;
      return { next: user as UserProfile, result: user };
    });
    if (!updated) return res.status(failure ? 409 : 404).json({ error: failure || 'Joueur introuvable.' });
    let journalSaved = true;
    try {
      await addAdminJournal({
        adminUid: req.auth!.uid,
        targetUid: uid,
        targetName: target.name,
        type: 'email-verified-manually',
        detail: 'Adresse e-mail validée manuellement par l’administrateur',
        reason: String(req.body?.reason || 'Validation manuelle').trim().slice(0, 240),
      });
    } catch (err) {
      journalSaved = false;
      console.error('[ADMIN] manual verification journal error:', err);
    }
    return res.json({ success: true, user: publicUser(updated as StoredUser), journalSaved });
  } catch (err) {
    console.error('[ADMIN] manual verification error:', err);
    return res.status(500).json({ error: 'Validation manuelle impossible pour le moment.' });
  }
});

apiRouter.post('/admin/users/:uid/reset-password', requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    const uid = getParam(req.params.uid);
    const target = (await getUser(uid)) as StoredUser | null;
    if (!target) return res.status(404).json({ error: 'Joueur introuvable.' });
    if (!confirmNameMatches(req, target.name)) return confirmNameError(res, target.name);
    if (target.email?.toLowerCase() === ADMIN_EMAIL || uid === req.auth!.uid) {
      return res.status(400).json({
        error: 'Le mot de passe administrateur se change dans la configuration du serveur, pas ici.',
      });
    }
    const temporaryPassword = `Piza-${crypto.randomBytes(4).toString('hex')}-${crypto.randomBytes(3).toString('hex')}`;
    const passwordHash = hashPassword(temporaryPassword);
    let failure = '';
    const updated = await mutateUser<StoredUser | null>(uid, (raw) => {
      const user = sanitizeStoredUser(raw as StoredUser) as StoredUser;
      if (user.name !== target.name) {
        failure = 'Le joueur a changé pendant la modification. Rouvre sa fiche.';
        return { result: null };
      }
      user.passwordHash = passwordHash;
      user.sessionVersion = Number(user.sessionVersion || 0) + 1;
      return { next: user, result: user };
    });
    if (!updated) return res.status(failure ? 409 : 404).json({ error: failure || 'Joueur introuvable.' });
    let journalSaved = true;
    try {
      await addAdminJournal({
        adminUid: req.auth!.uid,
        targetUid: uid,
        targetName: target.name,
        type: 'password-reset',
        detail: 'Mot de passe réinitialisé et anciennes sessions déconnectées',
        reason: String(req.body?.reason || 'Réinitialisation demandée').trim().slice(0, 240),
      });
    } catch (err) {
      journalSaved = false;
      console.error('[ADMIN] password reset journal error:', err);
    }
    res.json({ success: true, temporaryPassword, journalSaved });
  } catch (err) {
    console.error('[ADMIN] password reset error:', err);
    res.status(500).json({ error: 'Réinitialisation impossible pour le moment.' });
  }
});

apiRouter.get('/admin/history', requireAdmin, async (_req: Request, res: Response) => {
  try {
    const rooms = await getAllRooms();
    await recordFinishedRooms(rooms);
    const state = await getAdminState();
    res.json({
      history: state.history.slice(0, 200),
      note: 'Les parties déjà purgées avant la mise en place de cet historique ne peuvent pas être reconstruites.',
    });
  } catch (err) {
    console.error('[ADMIN] history error:', err);
    res.status(500).json({ error: 'Historique indisponible.' });
  }
});

apiRouter.get('/admin/export/playlists', requireAdmin, async (_req: Request, res: Response) => {
  try {
    const [playlists, categoryState] = await Promise.all([
      getAllSavedGames(),
      ensurePlaylistCategoriesMigrated(),
    ]);
    const payload = {
      exportedAt: new Date().toISOString(),
      categories: [...categoryState.categories].sort(
        (a, b) => a.gameType.localeCompare(b.gameType) || a.sortOrder - b.sortOrder
      ),
      playlists: Object.values(playlists)
        .filter((playlist) => isPlaylistGameType(playlist.gameType))
        .sort((a, b) => a.gameType.localeCompare(b.gameType) || a.title.localeCompare(b.title, 'fr')),
    };
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="piza-house-playlists.json"');
    res.send(JSON.stringify(payload, null, 2));
  } catch (err) {
    console.error('[ADMIN] playlist export error:', err);
    res.status(500).json({ error: 'Export des playlists impossible.' });
  }
});

apiRouter.get('/admin/export/users', requireAdmin, async (_req: Request, res: Response) => {
  try {
    const users = await getAllUsers();
    const payload = {
      exportedAt: new Date().toISOString(),
      users: Object.values(users)
        .map((user) => publicUser(user as StoredUser))
        .sort((a, b) => a.name.localeCompare(b.name, 'fr')),
    };
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="piza-house-comptes.json"');
    res.send(JSON.stringify(payload, null, 2));
  } catch (err) {
    console.error('[ADMIN] user export error:', err);
    res.status(500).json({ error: 'Export des comptes impossible.' });
  }
});

apiRouter.get('/admin/tv-screens', requireAdmin, async (_req: Request, res: Response) => {
  try {
    const screens = await mutateTv((state) => ({
      state,
      result: listAdminTvScreens(state),
    }));
    res.json(screens);
  } catch (err) {
    console.error('[ADMIN] TV screens error:', err);
    res.status(500).json({ error: 'Liste des écrans TV indisponible.' });
  }
});

apiRouter.delete('/admin/tv-screens/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const id = getParam(req.params.id);
    const before = await mutateTv((state) => ({
      state,
      result: listAdminTvScreens(state),
    }));
    const screen = before.screens.find((item) => item.id === id);
    const pairing = before.pairings.find((item) => item.id === id);
    const expected = screen?.shortId || pairing?.shortId;
    if (!expected) return res.status(404).json({ error: 'Écran TV introuvable.' });
    if (!confirmNameMatches(req, expected)) return confirmNameError(res, expected);
    const outcome = await mutateTv((state) => {
      const session = revokeTvSessionById(state, id);
      if (session.revoked) return { state: session.state, result: { revoked: true, kind: 'screen' } };
      const pending = revokeTvPairingById(state, id);
      return { state: pending.state, result: { revoked: pending.revoked, kind: 'pairing' } };
    });
    if (!outcome.revoked) return res.status(404).json({ error: 'Écran TV introuvable.' });
    res.json({ success: true, kind: outcome.kind });
  } catch (err) {
    console.error('[ADMIN] TV revoke error:', err);
    res.status(500).json({ error: 'Déconnexion de l’écran TV impossible.' });
  }
});

apiRouter.post('/admin/tv-screens/revoke-all', requireAdmin, async (req: Request, res: Response) => {
  try {
    if (!confirmNameMatches(req, 'TOUS LES ÉCRANS')) {
      return confirmNameError(res, 'TOUS LES ÉCRANS');
    }
    const outcome = await mutateTv((state) => {
      const revoked = revokeAllTvScreens(state);
      return {
        state: revoked.state,
        result: {
          revokedSessions: revoked.revokedSessions,
          revokedPairings: revoked.revokedPairings,
        },
      };
    });
    res.json({ success: true, ...outcome });
  } catch (err) {
    console.error('[ADMIN] TV revoke all error:', err);
    res.status(500).json({ error: 'Déconnexion des écrans TV impossible.' });
  }
});


// Config publique minimale : seuls les réglages nécessaires aux jeux
// (interlude). Les prompts Studio IA et le mode commentaires sont
// réservés à l'admin — un joueur ou un invité ne les lit plus.
function publicAppConfig(config: any) {
  const c = config && typeof config === 'object' ? config : {};
  return {
    timer: Number.isFinite(c.timer) ? c.timer : 15,
    rounds: Number.isFinite(c.rounds) ? c.rounds : 10,
    interludeEnabled: c.interludeEnabled !== false,
    interludeFreq: Number.isInteger(c.interludeFreq) ? Math.min(5, Math.max(1, c.interludeFreq)) : 3,
    finalEnabled: c.finalEnabled !== false,
  };
}

apiRouter.get('/config', async (req: AuthedRequest, res: Response) => {
  try {
    const full = await getAppConfig();
    if (req.auth?.isAdmin) return res.json(full);
    res.json({ config: publicAppConfig(full.config) });
  } catch (err) {
    res.status(500).json({ error: 'Failed to get config' });
  }
});

apiRouter.get('/config/prompts', requireAdmin, async (_req: AuthedRequest, res: Response) => {
  try {
    const full = await getAppConfig();
    res.json(full.prompts || {});
  } catch (err) {
    res.status(500).json({ error: 'Failed to get prompts' });
  }
});

apiRouter.put('/config', requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    // Liste blanche : aucun champ arbitraire (ni secret) ne peut être
    // glissé dans la config par un appel direct, admin compris.
    const body = (req.body || {}) as Record<string, any>;
    const incoming = body.config && typeof body.config === 'object' ? body.config : {};
    const config: Record<string, unknown> = {};
    if (Number.isFinite(incoming.timer)) config.timer = Math.min(120, Math.max(1, Math.floor(incoming.timer)));
    if (Number.isFinite(incoming.rounds)) config.rounds = Math.min(80, Math.max(1, Math.floor(incoming.rounds)));
    if (typeof incoming.interludeEnabled === 'boolean') config.interludeEnabled = incoming.interludeEnabled;
    if (Number.isInteger(incoming.interludeFreq)) config.interludeFreq = Math.min(5, Math.max(1, incoming.interludeFreq));
    if (typeof incoming.finalEnabled === 'boolean') config.finalEnabled = incoming.finalEnabled;
    if (incoming.commentMode === 'ai' || incoming.commentMode === 'bank') config.commentMode = incoming.commentMode;
    const prompts: Record<string, any> = {};
    if (body.prompts && typeof body.prompts === 'object') {
      for (const key of ['blindtest', 'bingo_classique', 'bingo_express', 'bingo_defi', 'bingo_original', 'loto_traditionnel', 'echelle_piza', 'interlude', 'final']) {
        if (key in body.prompts) prompts[key] = body.prompts[key];
      }
    }
    const updated = await saveAppConfig({ config, prompts });
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update config' });
  }
});

// ── DEEZER MUSIC SEARCH PROXY ──
// Cache court + coalescence par requête normalisée : les mêmes
// recherches d'admin ne repartent pas chez Deezer en rafale.
const deezerSearchCache = new Map<string, { at: number; data: any }>();
const deezerSearchInFlight = new Map<string, Promise<any>>();

async function fetchDeezerSearch(q: string): Promise<any> {
  const key = q.trim().toLowerCase().replace(/\s+/g, ' ');
  const cached = deezerSearchCache.get(key);
  if (cached && Date.now() - cached.at < 60 * 1000) return cached.data;
  const pending = deezerSearchInFlight.get(key);
  if (pending) return pending;
  const request = (async () => {
    const resp = await fetch(
      `https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=15`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (!resp.ok) throw new Error(`Deezer HTTP ${resp.status}`);
    const data = await resp.json();
    deezerSearchCache.set(key, { at: Date.now(), data });
    if (deezerSearchCache.size > 500) {
      const oldest = deezerSearchCache.keys().next().value;
      if (oldest) deezerSearchCache.delete(oldest);
    }
    return data;
  })();
  deezerSearchInFlight.set(key, request);
  try {
    return await request;
  } finally {
    deezerSearchInFlight.delete(key);
  }
}

apiRouter.get('/music/search', async (req: Request, res: Response) => {
  try {
    const q = String(req.query.q || '').slice(0, 120);
    if (!q) return res.json({ data: [] });
    if (!rateLimit(`music:${clientIp(req)}`, 60, 60 * 1000)) {
      return res.status(429).json({ error: 'Trop de recherches. Réessaie dans une minute.' });
    }
    res.json(await fetchDeezerSearch(q));
  } catch (err) {
    console.error('[DEEZER] Music search proxy error:', err);
    res.status(502).json({ error: 'Failed to proxy Deezer search' });
  }
});

// ── IA : CLAUDE + GEMINI, CHOIX PAR USAGE ──
// Règle de Xavier : seul l'administrateur peut générer des réponses grâce
// à l'IA (génération de packs, Studio IA, bouton Tester, statut). Les
// commentaires de partie passent par /rooms/:code/comment, où le serveur
// décide IA (hôte admin + réglage activé) ou banque préenregistrée.
apiRouter.get('/ai/status', requireAdmin, (_req: AuthedRequest, res: Response) => {
  res.json(aiProviderStatus());
});

apiRouter.post('/ai', requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    const provider = req.body?.provider;
    if (provider !== 'claude' && provider !== 'gemini') {
      return res.status(400).json({ error: 'Fournisseur IA invalide (claude ou gemini).', code: 'invalid' });
    }
    if (!rateLimit(`ai:${provider}:${req.auth!.uid}`, 30, 60 * 60 * 1000)) {
      return res.status(429).json({
        error: 'Limite de génération IA atteinte pour cette heure. Réessaie plus tard.',
        code: 'rate_limit',
      });
    }
    const result = await callAiProvider(req.body || {});
    return res.json(result);
  } catch (err: unknown) {
    if (err instanceof AiError) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    console.error('[AI] Generation proxy error');
    return res.status(500).json({ error: 'Échec de la génération IA.', code: 'upstream' });
  }
});

// Compatibilité ancien endpoint Claude, même logique unifiée.
apiRouter.post('/claude', requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    if (!rateLimit(`ai:claude:${req.auth!.uid}`, 30, 60 * 60 * 1000)) {
      return res.status(429).json({
        error: 'Limite de génération IA atteinte pour cette heure. Réessaie plus tard.',
      });
    }
    const body = req.body || {};
    const messages = Array.isArray(body.messages) ? body.messages : [];
    const prompt = messages
      .filter((m: any) => m?.role === 'user' && typeof m.content === 'string')
      .map((m: any) => m.content)
      .join('\n');
    const result = await callAiProvider({
      provider: 'claude',
      system: body.system,
      prompt,
      maxTokens: body.max_tokens,
      temperature: body.temperature,
      usage: body.usage,
    });
    return res.json({
      content: [{ type: 'text', text: result.text }],
      provider: result.provider,
      model: result.model,
    });
  } catch (err: unknown) {
    if (err instanceof AiError) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    console.error('[AI] Claude compat proxy error');
    return res.status(500).json({ error: 'Échec de la génération IA.' });
  }
});


// ── ADMINISTRATION NIVEAU 1 ──
// Tableau de bord, métadonnées playlists, collection boutique Noël et
// corbeille 30 jours. Tout est réservé à l'admin côté serveur, aucun
// secret n'est renvoyé (état IA = booléens + modèles, corbeille =
// résumés sans hash, sauvegarde = date seule sans chemin).

apiRouter.get('/admin/dashboard', requireAdmin, async (_req: AuthedRequest, res: Response) => {
  try {
    await purgeExpiredTrash();
    const [users, rooms, saved, catState, adminState, backupAt] = await Promise.all([
      getAllUsers(),
      getAllRooms(),
      getAllSavedGames(),
      ensurePlaylistCategoriesMigrated(),
      getAdminState(),
      lastBackupAt(),
    ]);
    const packs = Object.values(saved).filter((pack) => isPlaylistGameType(pack.gameType));
    const tracksOf = (list: typeof packs) =>
      list.reduce((sum, pack) => sum + (pack.questions?.length || pack.count || 0), 0);
    const byGame = (['blindtest', 'bingo_classique', 'bingo_express', 'bingo_defi'] as const).map(
      (gameType) => {
        const cats = catState.categories.filter((c) => c.gameType === gameType);
        const gamePacks = packs.filter((pack) => pack.gameType === gameType);
        return {
          gameType,
          categories: cats.length,
          visibleCategories: cats.filter(isCategoryVisible).length,
          hiddenCategories: cats.filter((c) => !isCategoryVisible(c)).length,
          playlists: gamePacks.length,
          tracks: tracksOf(gamePacks),
        };
      }
    );
    const seasonalStats = (slug: string) => { const cats=catState.categories.filter(c=>categorySlug(c)===slug); const ids=new Set(cats.map(c=>c.id)); const list=packs.filter(p=>p.categoryId&&ids.has(p.categoryId)); return {categories:cats.length,visibleCategories:cats.filter(isCategoryVisible).length,playlists:list.length,tracks:tracksOf(list)}; };
    const roomList = Object.values(rooms);
    const now = Date.now();
    const trashEntries = [...adminState.trash.users, ...adminState.trash.playlists];
    res.json({
      generatedAt: now,
      accounts: {
        total: Object.keys(users).length,
        admins: Object.values(users as Record<string, StoredUser>).filter(
          (u) => !!ADMIN_EMAIL && (u.email || '').toLowerCase() === ADMIN_EMAIL
        ).length,
      },
      rooms: {
        total: roomList.length,
        active: roomList.filter((r) => r.phase !== 'scores').length,
        finished: roomList.filter((r) => r.phase === 'scores').length,
      },
      library: {
        categories: catState.categories.length,
        visibleCategories: catState.categories.filter(isCategoryVisible).length,
        hiddenCategories: catState.categories.filter((c) => !isCategoryVisible(c)).length,
        playlists: packs.length,
        tracks: tracksOf(packs),
        byGame,
        noel: seasonalStats('noel'),
        saintValentin: seasonalStats('saint-valentin'),
        paques: seasonalStats('paques'),
        halloween: seasonalStats('halloween'),
        ete: seasonalStats('ete'),
        anniversaire: seasonalStats('anniversaire'),
      },
      ai: aiProviderStatus(),
      shopCollections: shopCollectionsPayload(adminState, now),
      events: {
        total: adminState.events.length,
        active: resolveActiveEvent(adminState.events, now)?.name || null,
      },
      trash: {
        users: adminState.trash.users.length,
        playlists: adminState.trash.playlists.length,
        expiringWithin7Days: trashEntries.filter(
          (e) => e.expiresAt > now && e.expiresAt - now <= 7 * 24 * 60 * 60 * 1000
        ).length,
      },
      backup: backupAt
        ? { detected: true, at: backupAt }
        : { detected: false, at: null },
      health: {
        status: 'ok',
        checkedAt: now,
        uptimeSec: Math.floor(process.uptime()),
        dataReadable: true,
      },
    });
  } catch (err) {
    console.error('[ADMIN] dashboard error:', err);
    res.status(500).json({ error: 'Tableau de bord indisponible pour le moment.' });
  }
});

// Métadonnées de toutes les playlists (recherche/filtres/tri admin),
// sans les questions : léger même avec 280 playlists.
apiRouter.get('/admin/playlists', requireAdmin, async (_req: AuthedRequest, res: Response) => {
  try {
    const state = await ensurePlaylistCategoriesMigrated();
    const byId = new Map(state.categories.map((c) => [c.id, c]));
    const list = Object.values(await getAllSavedGames())
      .filter((pack) => isPlaylistGameType(pack.gameType))
      .map((pack) => playlistSummary(pack, pack.categoryId ? byId.get(pack.categoryId) : null))
      .sort((a, b) => a.title.localeCompare(b.title, 'fr'));
    res.json(list);
  } catch {
    res.status(500).json({ error: 'Playlists indisponibles pour le moment.' });
  }
});


// ── Moteur d'événements ──
// Public : événement actif seulement, récupéré à l'ouverture de l'app
// installée (aucune réinstallation, aucun cache de données).
apiRouter.get('/events/active', async (_req: Request, res: Response) => {
  try {
    const state = await getAdminState();
    const now = Date.now();
    const active = resolveActiveEvent(state.events, now);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      serverTime: now,
      timezone: 'Europe/Paris',
      assetVersion: eventAssetVersion(active),
      event: active,
    });
  } catch {
    res.status(500).json({ error: 'Événement actif indisponible.' });
  }
});

// Manifest dynamique : nom/couleurs/icône d'onglet suivent l'événement.
// Limite plateforme : l'icône déjà installée sur l'écran d'accueil
// Android/iOS n'est pas garantie de changer sans réinstallation.
apiRouter.get('/events/manifest.json', async (_req: Request, res: Response) => {
  const active = await activeEvent();
  const theme = active?.toggles.theme && (active.theme === 'noel' || active.theme === 'saint-valentin' || active.theme === 'paques' || active.theme === 'halloween' || active.theme === 'ete' || active.theme === 'anniversaire') ? active.theme : null; const noel = theme === 'noel';
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    id: '/',
    name: theme === 'noel' ? 'Piza-House 🎄' : theme === 'saint-valentin' ? 'Piza-House 💘' : theme === 'paques' ? 'Piza-House 🐣' : theme === 'halloween' ? 'Piza-House 🎃' : theme === 'ete' ? 'Piza-House ☀️' : theme === 'anniversaire' ? 'Piza-House 🎂' : 'Piza-House',
    short_name: 'Piza-House',
    description: 'Soirée jeux en famille : blind test, bingo et plus encore',
    start_url: `/?event=${encodeURIComponent(eventAssetVersion(active))}`,
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: noel ? '#071a12' : theme === 'saint-valentin' ? '#2b0a1a' : theme === 'paques' ? '#16240d' : theme === 'halloween' ? '#17082b' : theme === 'ete' ? '#082f49' : theme === 'anniversaire' ? '#2b0a1a' : '#0d0f1d',
    theme_color: noel ? '#7f1d1d' : theme === 'saint-valentin' ? '#831843' : theme === 'paques' ? '#365314' : theme === 'halloween' ? '#3b0764' : theme === 'ete' ? '#075985' : theme === 'anniversaire' ? '#831843' : '#0d0f1d',
    // Icônes séparées any / maskable : la version maskable garde le
    // logo entier (bonnet, casque, pizza) dans la zone sûre centrale
    // des masques rond/squircle, la version any est plus grande.
    icons: [
      { src: `/icons/icon${theme ? `-${theme}` : ''}-192.png?v=${encodeURIComponent(eventAssetVersion(active))}`, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: `/icons/icon${theme ? `-${theme}` : ''}-512.png?v=${encodeURIComponent(eventAssetVersion(active))}`, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: `/icons/icon${theme ? `-${theme}` : ''}-maskable-192.png?v=${encodeURIComponent(eventAssetVersion(active))}`, sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: `/icons/icon${theme ? `-${theme}` : ''}-maskable-512.png?v=${encodeURIComponent(eventAssetVersion(active))}`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: `/icons/apple-touch-icon${theme ? `-${theme}` : ''}.png?v=${encodeURIComponent(eventAssetVersion(active))}`, sizes: '180x180', type: 'image/png', purpose: 'any' },
    ],
  });
});

function adminEventsPayload(events: AppEvent[], now = Date.now()) {
  const active = resolveActiveEvent(events, now);
  return {
    serverTime: now,
    timezone: 'Europe/Paris',
    activeId: active?.id || null,
    events: events.map((event) => ({ ...event, status: eventStatus(event, active?.id || null, now) })),
  };
}

apiRouter.get('/admin/events', requireAdmin, async (_req: AuthedRequest, res: Response) => {
  const state = await getAdminState();
  res.json(adminEventsPayload(state.events));
});

apiRouter.post('/admin/events', requireAdmin, async (req: AuthedRequest, res: Response) => {
  const now = Date.now();
  const event = normalizeEvent({ ...req.body, createdAt: now, updatedAt: now }, now);
  if (!event) return res.status(400).json({ error: 'Nom d’événement requis.' });
  if (event.startsAt !== null && event.endsAt !== null && event.endsAt <= event.startsAt) {
    return res.status(400).json({ error: 'La date de fin doit être après la date de début.' });
  }
  const result = await mutateAdminState((state) => {
    if (state.events.some((e) => e.id === event.id)) return 'exists' as const;
    state.events.push(event);
    return 'created' as const;
  });
  if (result === 'exists') return res.status(409).json({ error: 'Un événement avec cet identifiant existe déjà.' });
  const state = await getAdminState();
  res.status(201).json(adminEventsPayload(state.events));
});

apiRouter.put('/admin/events/:id', requireAdmin, async (req: AuthedRequest, res: Response) => {
  const id = getParam(req.params.id);
  const now = Date.now();
  let updated: AppEvent | null = null;
  const result = await mutateAdminState((state) => {
    const index = state.events.findIndex((e) => e.id === id);
    if (index < 0) return 'missing' as const;
    const merged = normalizeEvent(
      { ...state.events[index], ...req.body, id, createdAt: state.events[index].createdAt, updatedAt: now },
      now
    );
    if (!merged) return 'invalid' as const;
    if (merged.startsAt !== null && merged.endsAt !== null && merged.endsAt <= merged.startsAt) {
      return 'dates' as const;
    }
    const previous = state.events[index];
    state.events[index] = merged;
    updated = merged;
    // Modifier l'interrupteur boutique de l'événement rend la main
    // au fonctionnement automatique : un ancien forçage Boutique
    // admin ne doit pas contredire ce nouveau réglage.
    if (previous.toggles.shop !== merged.toggles.shop || previous.collectionSlug !== merged.collectionSlug) {
      for (const slug of [previous.collectionSlug, merged.collectionSlug]) {
        if (slug && (SEASONAL_SHOP_COLLECTION_SLUGS as readonly string[]).includes(slug)) {
          delete state.shopCollectionOverrides[slug as keyof typeof state.shopCollectionOverrides];
        }
      }
    }
    if (merged.collectionSlug === 'noel') state.shopCollections.noel = merged.toggles.shop;
    return 'ok' as const;
  });
  if (result === 'missing') return res.status(404).json({ error: 'Événement introuvable.' });
  if (result === 'dates') return res.status(400).json({ error: 'La date de fin doit être après la date de début.' });
  if (result !== 'ok' || !updated) return res.status(400).json({ error: 'Événement invalide.' });
  const state = await getAdminState();
  res.json(adminEventsPayload(state.events));
});

apiRouter.delete('/admin/events/:id', requireAdmin, async (req: AuthedRequest, res: Response) => {
  const id = getParam(req.params.id);
  const stateBefore = await getAdminState();
  const event = stateBefore.events.find((e) => e.id === id);
  if (!event) return res.status(404).json({ error: 'Événement introuvable.' });
  if (!confirmNameMatches(req, event.name)) return confirmNameError(res, event.name);
  await mutateAdminState((state) => {
    state.events = state.events.filter((e) => e.id !== id);
    if (event.collectionSlug && (SEASONAL_SHOP_COLLECTION_SLUGS as readonly string[]).includes(event.collectionSlug)) {
      delete state.shopCollectionOverrides[event.collectionSlug as keyof typeof state.shopCollectionOverrides];
    }
    return true;
  });
  const state = await getAdminState();
  res.json(adminEventsPayload(state.events));
});

// État public des collections boutique : état réel côté joueur.
// Activer dans Boutique admin force l'apparition même hors
// événement ; désactiver retire le forçage et remet l'automatique.
apiRouter.get('/shop/collections', async (_req: Request, res: Response) => {
  try {
    const state = await getAdminState();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ collections: shopCollectionsPayload(state) });
  } catch {
    res.status(500).json({ error: 'Collections boutique indisponibles.' });
  }
});

apiRouter.put('/admin/shop-collections/:slug', requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    if (typeof req.body?.visible !== 'boolean' && req.body?.visible !== null) {
      return res.status(400).json({ error: 'visible requis : true pour forcer l’activation, false ou null pour revenir en automatique.' });
    }
    const visible = req.body.visible as boolean | null;
    const slug = getParam(req.params.slug);
    if (!(SEASONAL_SHOP_COLLECTION_SLUGS as readonly string[]).includes(slug)) {
      return res.status(404).json({ error: 'Collection inconnue.' });
    }
    await mutateAdminState((state) => {
      if (visible === true) {
        // Activation Boutique admin = forçage d'apparition et
        // d'achat, même hors événement ou pendant un autre événement.
        // L'interrupteur boutique de l'événement n'est pas modifié :
        // il doit retrouver son rôle dès le retour en automatique.
        state.shopCollectionOverrides[slug as keyof typeof state.shopCollectionOverrides] = true;
      } else {
        // Désactivation (false ou null) = retrait du forçage et
        // retour au fonctionnement automatique normal. Aucun
        // forçage masqué : visible seulement si l'événement est actif.
        delete state.shopCollectionOverrides[slug as keyof typeof state.shopCollectionOverrides];
      }
      return true;
    });
    const state = await getAdminState();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ collections: shopCollectionsPayload(state) });
  } catch {
    res.status(500).json({ error: 'Modification impossible pour le moment.' });
  }
});

// Corbeille : résumés uniquement, jamais le hash ni les questions.
apiRouter.get('/admin/trash', requireAdmin, async (_req: AuthedRequest, res: Response) => {
  try {
    await purgeExpiredTrash();
    const state = await getAdminState();
    res.json({
      retentionDays: 30,
      users: state.trash.users
        .map((e) => {
          const u = e.user as unknown as StoredUser;
          return {
            uid: e.uid,
            name: u.name || 'Joueur',
            email: u.email || '',
            xp: u.xp || 0,
            stars: u.stars || 0,
            deletedAt: e.deletedAt,
            expiresAt: e.expiresAt,
          };
        })
        .sort((a, b) => b.deletedAt - a.deletedAt),
      playlists: state.trash.playlists
        .map((e) => ({
          id: e.id,
          title: e.playlist.title,
          gameType: e.playlist.gameType,
          categoryId: e.categoryId,
          categoryName: e.categoryName,
          count: e.playlist.questions?.length || e.playlist.count || 0,
          deletedAt: e.deletedAt,
          expiresAt: e.expiresAt,
        }))
        .sort((a, b) => b.deletedAt - a.deletedAt),
    });
  } catch {
    res.status(500).json({ error: 'Corbeille indisponible pour le moment.' });
  }
});

apiRouter.post('/admin/trash/users/:uid/restore', requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    await purgeExpiredTrash();
    const uid = getParam(req.params.uid);
    const state = await getAdminState();
    const entry = state.trash.users.find((e) => e.uid === uid);
    if (!entry) return res.status(404).json({ error: 'Ce joueur n’est plus dans la corbeille (restauré, purgé ou délai de 30 jours écoulé).' });
    const trashed = entry.user as unknown as StoredUser;
    const email = (trashed.email || '').toLowerCase();
    const users = (await getAllUsers()) as Record<string, StoredUser>;
    const conflict = Object.values(users).find(
      (u) => u.uid === uid || (!!email && (u.email || '').toLowerCase() === email)
    );
    if (conflict) {
      // Compte recréé avec la même adresse : on n'écrase jamais.
      return res.status(409).json({
        error: `Restauration impossible : un compte actif (« ${conflict.name} ») utilise déjà cette adresse e-mail. Le joueur supprimé reste dans la corbeille ; supprime d’abord le compte actif ou purge définitivement l’ancien.`,
        code: 'restore_conflict',
      });
    }
    const restored = sanitizeStoredUser(trashed);
    await saveUser(restored as UserProfile);
    await mutateAdminState((adminState) => {
      adminState.trash.users = adminState.trash.users.filter((e) => e.uid !== uid);
      return true;
    });
    res.json({ success: true, user: publicUser(restored) });
  } catch {
    res.status(500).json({ error: 'Restauration impossible pour le moment.' });
  }
});

apiRouter.delete('/admin/trash/users/:uid', requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    const uid = getParam(req.params.uid);
    const state = await getAdminState();
    const entry = state.trash.users.find((e) => e.uid === uid);
    if (!entry) return res.status(404).json({ error: 'Ce joueur n’est plus dans la corbeille.' });
    const name = (entry.user as unknown as StoredUser).name || 'Joueur';
    if (!confirmNameMatches(req, name)) return confirmNameError(res, name);
    await mutateAdminState((adminState) => {
      adminState.trash.users = adminState.trash.users.filter((e) => e.uid !== uid);
      return true;
    });
    res.json({ success: true, purged: true });
  } catch {
    res.status(500).json({ error: 'Purge impossible pour le moment.' });
  }
});

apiRouter.post('/admin/trash/playlists/:id/restore', requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    await purgeExpiredTrash();
    const id = getParam(req.params.id);
    const state = await getAdminState();
    const entry = state.trash.playlists.find((e) => e.id === id);
    if (!entry) return res.status(404).json({ error: 'Cette playlist n’est plus dans la corbeille (restaurée, purgée ou délai de 30 jours écoulé).' });
    const existing = (await getAllSavedGames())[id];
    if (existing) {
      return res.status(409).json({
        error: `Restauration impossible : une playlist active (« ${existing.title} ») porte déjà cet identifiant. La playlist supprimée reste dans la corbeille.`,
        code: 'restore_conflict',
      });
    }
    const catState = await ensurePlaylistCategoriesMigrated();
    // Catégorie d'origine par id, ou recréée depuis avec le même nom
    // pour le même jeu. Sinon refus explicite, playlist conservée.
    const category =
      catState.categories.find(
        (c) => c.id === entry.categoryId && c.gameType === entry.playlist.gameType
      ) ||
      (entry.categoryName
        ? catState.categories.find(
            (c) =>
              c.gameType === entry.playlist.gameType &&
              c.name.toLowerCase() === entry.categoryName!.toLowerCase()
          )
        : undefined);
    if (!category) {
      return res.status(409).json({
        error: `Restauration impossible : la catégorie d’origine${entry.categoryName ? ` « ${entry.categoryName} »` : ''} n’existe plus pour ce jeu. Recrée une catégorie du même nom puis réessaie, ou purge définitivement la playlist. Elle reste dans la corbeille.`,
        code: 'restore_category_missing',
      });
    }
    const restored: SavedGame = { ...entry.playlist, categoryId: category.id, updatedAt: Date.now() };
    // Restauration conforme : hors Noël, un ancien nom non conforme ou
    // un numéro Mix déjà repris est renommé au premier Mix libre.
    let restoreWarning: string | null = null;
    if (!isSeasonalCategory(category)) {
      const siblings = Object.values(await getAllSavedGames())
        .filter((pack) => pack.categoryId === category.id);
      const namingError = validatePlaylistNaming({
        title: restored.title,
        theme: category.name,
        gameType: restored.gameType as PlaylistGameType,
        category,
        siblingTitles: siblings.map((pack) => pack.title),
      });
      if (namingError) {
        const oldTitle = restored.title;
        restored.title = nextMixTitle(siblings.map((pack) => pack.title), category.name);
        restoreWarning = `Playlist restaurée sous le nom conforme « ${restored.title} » (ancien nom : « ${oldTitle} »).`;
      }
      restored.theme = category.name;
      if (siblings.length >= 10) {
        restoreWarning = [restoreWarning,
          `Déséquilibre des catégories : « ${category.name} » passerait de ${siblings.length} à ${siblings.length + 1} playlists (cible : 10 par catégorie).`,
        ].filter(Boolean).join(' ');
      }
    }
    await saveSavedGame(id, restored);
    await mutateAdminState((adminState) => {
      adminState.trash.playlists = adminState.trash.playlists.filter((e) => e.id !== id);
      return true;
    });
    res.json({
      success: true,
      playlist: playlistSummary(restored, category),
      categoryVisible: isCategoryVisible(category),
      ...(restoreWarning ? { warning: restoreWarning } : {}),
    });
  } catch {
    res.status(500).json({ error: 'Restauration impossible pour le moment.' });
  }
});

apiRouter.delete('/admin/trash/playlists/:id', requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    const id = getParam(req.params.id);
    const state = await getAdminState();
    const entry = state.trash.playlists.find((e) => e.id === id);
    if (!entry) return res.status(404).json({ error: 'Cette playlist n’est plus dans la corbeille.' });
    if (!confirmNameMatches(req, entry.playlist.title)) return confirmNameError(res, entry.playlist.title);
    await mutateAdminState((adminState) => {
      adminState.trash.playlists = adminState.trash.playlists.filter((e) => e.id !== id);
      return true;
    });
    res.json({ success: true, purged: true });
  } catch {
    res.status(500).json({ error: 'Purge impossible pour le moment.' });
  }
});

// ── HEALTH CHECK ──
apiRouter.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', time: Date.now() });
});

// Version du bundle servi : un onglet/PWA resté ouvert pendant un
// déploiement compare son asset hashé et se recharge avant de jouer.
apiRouter.get('/client-version', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ asset: currentServerClientAsset() });
});

// ── API 404 CATCH-ALL ──
apiRouter.use((_req: Request, res: Response) => {
  res.status(404).json({ error: 'Endpoint not found' });
});
