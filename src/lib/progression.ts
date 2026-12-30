// Progression Piza-House : 30 niveaux et succès en familles.
// Module partagé client + serveur, sans asset, pour que les seuils,
// les badges et les récompenses soient identiques partout.

export type BadgeFamilyId =
  | 'parcours' | 'oreille' | 'rapidite' | 'victoires'
  | 'bingo' | 'soiree' | 'collection' | 'evenements' | 'survie';
export type BadgeTier = 'bronze' | 'argent' | 'or' | 'diamant';
export type BadgeRarity = 'Commun' | 'Rare' | 'Épique' | 'Légendaire' | 'Événement';

export interface BadgeDefinition {
  id: string;
  family: BadgeFamilyId;
  icon: string;
  name: string;
  desc: string;
  metric: string;
  target: number;
  tier: BadgeTier;
  rarity: BadgeRarity;
}

export const BADGE_FAMILIES: { id: BadgeFamilyId; name: string; icon: string }[] = [
  { id: 'parcours', name: 'Parcours', icon: '🏠' },
  { id: 'oreille', name: 'Oreille musicale', icon: '🎧' },
  { id: 'rapidite', name: 'Rapidité', icon: '⚡' },
  { id: 'victoires', name: 'Victoires', icon: '🏆' },
  { id: 'bingo', name: 'Bingo', icon: '🎱' },
  { id: 'soiree', name: 'Soirée et famille', icon: '🎉' },
  { id: 'collection', name: 'Collection', icon: '🛍️' },
  { id: 'evenements', name: 'Événements', icon: '🎄' },
  { id: 'survie', name: 'Blind Test Survie', icon: '❤️' },
];

const B = (
  id: string, family: BadgeFamilyId, icon: string, name: string, desc: string,
  metric: string, target: number, tier: BadgeTier, rarity: BadgeRarity,
): BadgeDefinition => ({ id, family, icon, name, desc, metric, target, tier, rarity });

export const BADGE_DEFINITIONS: BadgeDefinition[] = [
  B('first_game','parcours','🎵','Première Note','Jouer sa première partie.','games',1,'bronze','Commun'),
  B('veteran_10','parcours','🎮','Mélomane Accro','Jouer 15 parties.','games',15,'bronze','Commun'),
  B('games_25','parcours','🏠','Habitué de la maison','Jouer 40 parties.','games',40,'argent','Rare'),
  B('veteran_50','parcours','🛡️','Vétéran Piza','Jouer 80 parties.','games',80,'or','Épique'),
  B('games_100','parcours','👑','Pilier de la maison','Jouer 150 parties.','games',150,'diamant','Légendaire'),

  B('correct_50','oreille','👂','Fine Oreille','Cumuler 75 bonnes réponses.','correct',75,'bronze','Commun'),
  B('correct_200','oreille','📚','Encyclopédie','Cumuler 300 bonnes réponses.','correct',300,'argent','Rare'),
  B('correct_500','oreille','🎼','Oreille absolue','Cumuler 800 bonnes réponses.','correct',800,'or','Épique'),
  B('streak_5','oreille','🔥','Roi de la Série','6 bonnes réponses consécutives.','bestStreak',6,'argent','Rare'),
  B('streak_10','oreille','🚀','Inarrêtable','12 bonnes réponses consécutives.','bestStreak',12,'or','Épique'),
  B('perfect_game','oreille','💯','Sans Faute !','100 % de bonnes réponses dans 2 parties.','perfectGames',2,'argent','Rare'),

  B('fast_draw','rapidite','⚡','Éclair de Génie','3 bonnes réponses en moins de 2 secondes.','fastUnder2',3,'bronze','Commun'),
  B('speed_demon','rapidite','⏱️','Doigts de Fée','5 bonnes réponses en moins de 3 secondes dans une partie.','bestFastInGame',5,'argent','Rare'),
  B('fast_25','rapidite','🌠','Réflexes néon','50 bonnes réponses en moins de 3 secondes.','fastAnswers',50,'or','Épique'),
  B('first_bonus_1','rapidite','🥇','Premier !','Gagner 3 bonus premier au bingo.','firstBonuses',3,'argent','Rare'),

  B('podium_3','victoires','🥉','Sur le Podium','Finir 3 fois dans les 3 premiers.','podiums',3,'bronze','Commun'),
  B('victory_1','victoires','🏆','Premier Champion','Terminer premier d’une partie.','wins',1,'bronze','Commun'),
  B('wins_5','victoires','👑','Habitué du podium','Gagner 8 parties.','wins',8,'argent','Rare'),
  B('wins_10','victoires','💎','Champion de la maison','Gagner 15 parties.','wins',15,'or','Épique'),
  B('wins_all_games','victoires','🌈','Touche-à-tout','Gagner dans chacun des 8 jeux.','winGameTypes',8,'diamant','Légendaire'),

  B('quine_1','bingo','🎱','Première quine','Compléter 3 lignes de bingo.','quines',3,'bronze','Commun'),
  B('double_1','bingo','🎯','Double quine','Compléter 2 doubles lignes.','doubles',2,'argent','Rare'),
  B('carton_1','bingo','🎉','Carton plein !','Compléter 2 cartons pleins.','cartons',2,'or','Épique'),
  B('carton_all_bingo','bingo','🌟','Maître des cartons','Carton plein dans les 4 bingos et au Loto traditionnel.','cartonGameTypes',5,'diamant','Légendaire'),
  B('challenge_1','bingo','🎭','Défi relevé','Réussir 3 défis flash au Bingo musical Défi.','challengeWins',3,'argent','Rare'),
  B('original_win','bingo','🔢','Roi du loto','Gagner 2 Bingo Original.','originalWins',2,'argent','Rare'),
  B('loto_win','bingo','🎱','Champion du village','Gagner 2 Loto traditionnel.','lotoWins',2,'argent','Rare'),

  B('echelle_capitaine_parfait','soiree','🪜','Capitaine parfait','Classer parfaitement une manche d’Échelle Piza en capitaine.','echellePerfectCaptain',1,'or','Rare'),
  B('host_1','soiree','🎤','Maître de soirée','Héberger 3 parties terminées.','hostedGames',3,'bronze','Commun'),
  B('players_4','soiree','👨‍👩‍👧‍👦','Grande tablée','Jouer 3 parties à au moins 4 joueurs.','bigGames',3,'bronze','Commun'),
  B('tv_1','soiree','📺','Soirée télé','Jouer 3 parties affichées sur l’écran TV.','tvGames',3,'argent','Rare'),
  B('rematch_1','soiree','🔁','On remet ça !','Jouer 3 revanches.','rematches',3,'bronze','Commun'),
  B('night_owl','soiree','🌙','Joueur Nocturne','Partie jouée entre 22 h et 6 h.','nightGames',1,'argent','Rare'),
  B('early_bird','soiree','🌅','Lève-Tôt','Partie jouée entre 6 h et 9 h.','earlyGames',1,'argent','Rare'),

  B('shopaholic','collection','🛒','Fashion Victim','Acheter 3 articles en boutique.','purchases',3,'bronze','Commun'),
  B('avatar_vip','collection','🎭','Look VIP','Posséder 2 avatars achetés en boutique.','avatarPurchases',2,'bronze','Commun'),
  B('cosmetics_5','collection','✨','Collectionneur','Posséder 8 cosmétiques.','cosmeticsOwned',8,'argent','Rare'),
  B('collection_family','collection','🧩','Famille complète','Compléter une famille de cosmétiques.','completeFamilies',1,'or','Épique'),
  B('joker_success','collection','🃏','Joker gagnant','Utiliser 3 jokers avec succès.','jokersSuccessful',3,'argent','Rare'),
  B('stars_earned_300','collection','🌌','Constellation','Gagner 600 étoiles au total.','starsEarnedTotal',600,'or','Épique'),


  B('survie_first','survie','❤️','Premier survivant','Terminer une partie de Blind Test Survie.','survieGames',1,'bronze','Commun'),
  B('survie_last_standing','survie','👑','Dernier debout','Gagner une partie de Blind Test Survie, dernier survivant.','survieWins',1,'argent','Rare'),
  B('survie_flawless_lives','survie','💖','Trois vies intactes','Gagner en Habitué sans perdre une seule vie.','survieHabitueFlawlessWins',1,'or','Épique'),
  B('survie_last_life','survie','💔','Dernier souffle','Gagner en Habitué avec une seule vie restante.','survieHabitueLastLifeWins',1,'or','Épique'),
  B('survie_legende','survie','🏆','Légende vivante','Gagner en difficulté Légende, sans aucun joker.','survieWinsLegende',1,'diamant','Légendaire'),
  B('survie_legende_10','survie','🎯','Sans faute légendaire','10 bonnes réponses dans une même partie Légende.','survieLegendeCorrectBest',10,'or','Épique'),
  B('survie_themes_5','survie','🗺️','Maître des thèmes','Gagner une survie dans 5 catégories différentes.','survieWinCategories',5,'or','Épique'),
  B('survie_podiums_5','survie','🔥','Série de survie','Finir 5 fois sur le podium en Blind Test Survie.','surviePodiums',5,'argent','Rare'),
  B('event_game_1','evenements','🎊','Première fête','Jouer 3 parties pendant un événement.','eventGames',3,'bronze','Événement'),
  B('event_win_1','evenements','🏅','Victoire de fête','Gagner 2 parties pendant un événement.','eventWins',2,'argent','Événement'),
  B('seasonal_purchase_1','evenements','🎁','Souvenir de saison','Acheter 2 articles saisonniers.','seasonalPurchases',2,'argent','Événement'),
  B('noel_2026','evenements','🎄','Noël','Jouer 3 parties pendant l’événement Noël.','noel2026Games',3,'or','Événement'),
  B('saint_valentin','evenements','💘','Saint-Valentin','Jouer 3 parties pendant l’événement Saint-Valentin.','saintValentinGames',3,'or','Événement'),
  B('paques','evenements','🐣','Pâques','Jouer 3 parties pendant l’événement Pâques.','paquesGames',3,'or','Événement'),
  B('halloween','evenements','🎃','Halloween','Jouer 3 parties pendant l’événement Halloween.','halloweenGames',3,'or','Événement'),
  B('ete','evenements','☀️','Été','Jouer 3 parties pendant l’événement Été.','eteGames',3,'or','Événement'),
  B('anniversaire','evenements','🎂','Anniversaire','Jouer 3 parties pendant l’événement Anniversaire.','anniversaireGames',3,'or','Événement'),
];

export const BADGE_BY_ID: Record<string, BadgeDefinition> = Object.fromEntries(
  BADGE_DEFINITIONS.map((b) => [b.id, b]),
);

export const LEGACY_BADGES = [
  { id: 'streak_3', icon: '🔥', name: 'Série de 3', desc: 'Ancien succès : 3 bonnes réponses consécutives.' },
  { id: 'star_collector_50', icon: '⭐', name: 'Petite Étoile', desc: 'Ancien succès : solde de 50 étoiles.' },
  { id: 'star_collector_300', icon: '🌌', name: 'Constellation', desc: 'Ancien succès : solde de 300 étoiles.' },
  { id: 'level_10', icon: '🎖️', name: 'Niveau 10', desc: 'Ancien succès : atteindre le niveau 10.' },
  { id: 'level_25', icon: '💎', name: 'Légende Vivante', desc: 'Ancien succès : atteindre le niveau 25.' },
  { id: 'score_800', icon: '🎯', name: 'Expert des Points', desc: 'Ancien succès : 800 points dans une partie.' },
  { id: 'score_950', icon: '👑', name: 'Maître Pur', desc: 'Ancien succès : 950 points dans une partie.' },
];

// ── Niveaux : 30 niveaux durcis modérément le 21 décembre 2026
// (105 × (niveau-1)^1,6). Le plancher ci-dessous conserve tout niveau
// déjà acquis, y compris sur la première échelle 30 niveaux en test.
export const MAX_LEVEL = 30;
export const LEVEL_TITLES_30 = [
  { lvl: 1, name: 'Recrue', icon: '🐣' },
  { lvl: 2, name: 'Débutant', icon: '🎵' },
  { lvl: 3, name: 'Amateur', icon: '🎧' },
  { lvl: 4, name: 'Challenger', icon: '🎮' },
  { lvl: 5, name: 'Mélomane', icon: '🎶' },
  { lvl: 6, name: 'Initié', icon: '⭐' },
  { lvl: 7, name: 'Régulier', icon: '🎯' },
  { lvl: 8, name: 'Connaisseur', icon: '📻' },
  { lvl: 9, name: 'Virtuose', icon: '🎻' },
  { lvl: 10, name: 'As de la soirée', icon: '🎤' },
  { lvl: 12, name: 'Maître des salles', icon: '👑' },
  { lvl: 15, name: 'Star du salon', icon: '🌟' },
  { lvl: 18, name: 'Génie musical', icon: '⚡' },
  { lvl: 20, name: 'Légende Piza-House', icon: '💎' },
  { lvl: 25, name: 'Titan du bingo', icon: '🎱' },
  { lvl: 30, name: 'Légende de la maison', icon: '🏆' },
];

export function xpForLevel(level: number): number {
  const lvl = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level || 1)));
  return lvl <= 1 ? 0 : Math.floor(105 * Math.pow(lvl - 1, 1.6));
}

export function oldLevelForXp(xp: number): number {
  const safe = Math.max(0, xp || 0);
  let lvl = 1;
  while (lvl < 50 && safe >= Math.floor(120 * Math.pow(lvl, 1.65))) lvl++;
  return lvl;
}

export interface LevelInfo30 {
  level: number; name: string; icon: string;
  curMin: number; nextMin: number; progress: number; isMax: boolean; xp: number;
}

export function levelForXp30(xp: number, levelFloor = 1): LevelInfo30 {
  const safeXp = Math.max(0, Math.floor(xp || 0));
  let lvl = 1;
  while (lvl < MAX_LEVEL && safeXp >= xpForLevel(lvl + 1)) lvl++;
  lvl = Math.max(lvl, Math.min(MAX_LEVEL, Math.floor(levelFloor || 1)));
  const curMin = xpForLevel(lvl);
  const nextMin = lvl >= MAX_LEVEL ? curMin : xpForLevel(lvl + 1);
  const progress = lvl >= MAX_LEVEL ? 1
    : Math.min(1, Math.max(0, (safeXp - curMin) / Math.max(1, nextMin - curMin)));
  let title = LEVEL_TITLES_30[0];
  for (const t of LEVEL_TITLES_30) if (lvl >= t.lvl) title = t;
  return { level: lvl, name: title.name, icon: title.icon, curMin, nextMin, progress, isMax: lvl >= MAX_LEVEL, xp: safeXp };
}

export interface LevelReward {
  level: number; id: string; label: string;
  stars?: number; joker?: string; cosmetics?: string[];
}
export const LEVEL_REWARDS: LevelReward[] = [
  { level: 5, id: 'level_5_stars', label: '50 étoiles', stars: 50 },
  { level: 10, id: 'level_10_exclusive', label: 'Cadre et titre exclusifs As de la soirée', cosmetics: ['frame_level10', 'title_level10'] },
  { level: 15, id: 'level_15_joker', label: 'Joker Étoiles doublées', joker: 'double' },
  { level: 20, id: 'level_20_victory', label: 'Effet de victoire exclusif Légende', cosmetics: ['victory_level20'] },
  { level: 30, id: 'level_30_legend', label: 'Titre et cadre doré Légende de la maison', cosmetics: ['frame_level30', 'title_level30'] },
];

export interface ProgressionState {
  levelFloor: number;
  starsEarnedTotal: number;
  badgeDates: Record<string, number>;
  favoriteBadges: string[];
  claimedLevelRewards: string[];
  hardeningFloorApplied?: boolean;
}

export function cleanCount(value: unknown, max = 10_000_000): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? Math.min(max, Math.floor(n)) : 0;
}

function previous30LevelForXp(xp: number): number {
  const safe = Math.max(0, xp || 0);
  let lvl = 1;
  while (lvl < MAX_LEVEL && safe >= Math.floor(90 * Math.pow(lvl, 1.55))) lvl++;
  return lvl;
}

export function cleanProgression(value: unknown, xp = 0, stars = 0): ProgressionState {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, any>;
  const dates: Record<string, number> = {};
  if (raw.badgeDates && typeof raw.badgeDates === 'object') {
    for (const [id, ts] of Object.entries(raw.badgeDates)) {
      if (/^[a-z0-9_-]{1,60}$/.test(id) && Number.isFinite(Number(ts)) && Number(ts) > 0) {
        dates[id] = Math.floor(Number(ts));
      }
    }
  }
  const favorites = Array.isArray(raw.favoriteBadges)
    ? Array.from(new Set(raw.favoriteBadges.filter((id: unknown) => typeof id === 'string' && id in BADGE_BY_ID))).slice(0, 3)
    : [];
  const claimed = Array.isArray(raw.claimedLevelRewards)
    ? Array.from(new Set(raw.claimedLevelRewards.filter((id: unknown) => LEVEL_REWARDS.some((r) => r.id === id))))
    : [];
  const hadProgression = !!value && typeof value === 'object' && Object.keys(raw).length > 0;
  const hardeningFloorApplied = raw.hardeningFloorApplied === true;
  const storedFloor = cleanCount(raw.levelFloor);
  // Plancher : ancien niveau 50 pour les comptes historiques ; pour les
  // comptes déjà migrés en test sur la première échelle 30, on fige une
  // seule fois leur niveau atteint avant durcissement. Jamais de baisse.
  const floor = hadProgression && !hardeningFloorApplied
    ? Math.max(storedFloor, previous30LevelForXp(xp))
    : storedFloor || Math.min(MAX_LEVEL, oldLevelForXp(xp));
  return {
    levelFloor: Math.max(1, Math.min(MAX_LEVEL, floor)),
    hardeningFloorApplied: true,
    starsEarnedTotal: Math.max(cleanCount(stars), cleanCount(raw.starsEarnedTotal)),
    badgeDates: dates,
    favoriteBadges: favorites,
    claimedLevelRewards: claimed,
  };
}

export type MetricBag = Record<string, number>;

export function badgeProgress(def: BadgeDefinition, metrics: MetricBag): { value: number; target: number; ratio: number; unlocked: boolean } {
  const value = Math.max(0, Math.floor(metrics[def.metric] || 0));
  return { value: Math.min(value, def.target), target: def.target, ratio: Math.min(1, value / def.target), unlocked: value >= def.target };
}

/** Ajoute les badges éligibles, avec date, sans jamais retirer l'existant. */
export function evaluateBadges(
  badges: string[], progression: ProgressionState, metrics: MetricBag, now = Date.now(),
): string[] {
  const owned = new Set(badges || []);
  const fresh: string[] = [];
  for (const def of BADGE_DEFINITIONS) {
    if (!owned.has(def.id) && badgeProgress(def, metrics).unlocked) {
      owned.add(def.id);
      fresh.push(def.id);
      if (!progression.badgeDates[def.id]) progression.badgeDates[def.id] = now;
    }
  }
  badges.length = 0;
  badges.push(...owned);
  return fresh;
}

export function nextBadge(metrics: MetricBag, owned: string[]): { def: BadgeDefinition; value: number; target: number; ratio: number } | null {
  let best: { def: BadgeDefinition; value: number; target: number; ratio: number } | null = null;
  for (const def of BADGE_DEFINITIONS) {
    if (owned.includes(def.id)) continue;
    const p = badgeProgress(def, metrics);
    if (p.value <= 0) continue;
    if (!best || p.ratio > best.ratio) best = { def, ...p };
  }
  return best;
}

/** Métriques affichables depuis un profil public (même logique que le serveur). */
export function profileMetrics(profile: {
  xp?: number; stars?: number; badges?: string[]; stats?: any; progression?: ProgressionState;
  unlockedAvatars?: string[]; unlockedCosmetics?: string[];
}): MetricBag {
  const stats = profile.stats || {};
  const badges = profile.badges || [];
  const cosmetics: string[] = profile.unlockedCosmetics || [];
  // Familles complètes calculées sans importer le catalogue boutique ici :
  // le serveur reste la source qui débloque, le client affiche le badge possédé.
  return {
    games: stats.games || 0, correct: stats.correct || 0,
    bestStreak: Math.max(stats.bestStreak || 0, badges.includes('streak_10') ? 12 : badges.includes('streak_5') ? 6 : 0),
    perfectGames: Math.max(stats.perfectGames || 0, badges.includes('perfect_game') ? 2 : 0),
    fastUnder2: Math.max(stats.fastUnder2 || 0, badges.includes('fast_draw') ? 3 : 0),
    bestFastInGame: Math.max(stats.bestFastInGame || 0, badges.includes('speed_demon') ? 5 : 0),
    fastAnswers: stats.fastAnswers || 0, firstBonuses: stats.firstBonuses || 0,
    podiums: Math.max(stats.podiums || 0, badges.includes('podium_3') ? 3 : 0),
    wins: Math.max(stats.wins || 0, badges.includes('victory_1') ? 1 : 0),
    winGameTypes: Object.keys(stats.winsByType || {}).length,
    quines: stats.quines || 0, doubles: stats.doubles || 0, cartons: stats.cartons || 0,
    cartonGameTypes: Object.keys(stats.cartonByType || {}).length,
    challengeWins: stats.challengeWins || 0, echellePerfectCaptain: stats.echellePerfectCaptain || 0, originalWins: stats.originalWins || 0, lotoWins: stats.lotoWins || 0,
    hostedGames: stats.hostedGames || 0, bigGames: stats.bigGames || 0,
    tvGames: stats.tvGames || 0, rematches: stats.rematches || 0,
    nightGames: Math.max(stats.nightGames || 0, badges.includes('night_owl') ? 1 : 0),
    earlyGames: Math.max(stats.earlyGames || 0, badges.includes('early_bird') ? 1 : 0),
    purchases: Math.max(stats.purchases || 0, badges.includes('shopaholic') ? 3 : 0),
    avatarPurchases: Math.max(stats.avatarPurchases || 0, Math.max(0, (profile.unlockedAvatars || []).length - 1)),
    cosmeticsOwned: cosmetics.filter((id) => !id.includes('_level')).length,
    completeFamilies: badges.includes('collection_family') ? 1 : 0,
    jokersSuccessful: stats.jokersSuccessful || 0,
    starsEarnedTotal: profile.progression?.starsEarnedTotal ?? profile.stars ?? 0,
    eventGames: stats.eventGames || 0, eventWins: stats.eventWins || 0,
    seasonalPurchases: stats.seasonalPurchases || 0,
    survieGames: stats.survieGames || 0, survieWins: stats.survieWins || 0,
    surviePodiums: stats.surviePodiums || 0,
    survieWinsLegende: stats.survieWinsLegende || 0,
    survieLegendeCorrectBest: stats.survieLegendeCorrectBest || 0,
    survieWinCategories: Array.isArray(stats.survieWinCategories) ? stats.survieWinCategories.length : 0,
    survieHabitueFlawlessWins: stats.survieHabitueFlawlessWins || 0,
    survieHabitueLastLifeWins: stats.survieHabitueLastLifeWins || 0,
    noel2026Games: stats.noel2026Games || 0, saintValentinGames: stats.saintValentinGames || 0, paquesGames: stats.paquesGames || 0, halloweenGames: stats.halloweenGames || 0, eteGames: stats.eteGames || 0, anniversaireGames: stats.anniversaireGames || 0,
  };
}
