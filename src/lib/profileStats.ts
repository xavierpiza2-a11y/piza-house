import type { UserProfile } from '../types';

// Statistiques complètes du profil (option A validée par Xavier) :
// accordéon « Mes statistiques », menu déroulant Général + 8 jeux,
// mini-cartes de même longueur. Aucun passé inventé : un meilleur
// score ou des points de série Survie anciens non enregistrés
// s'affichent « — », jamais zéro.

export interface ProfileStatCard {
  label: string;
  value: string;
  detail?: string;
}

export interface ProfileStatBlock {
  title: string;
  cards: ProfileStatCard[];
}

export interface ProfileStatsView {
  main: ProfileStatCard[];
  blocks: ProfileStatBlock[];
  footer: ProfileStatCard[];
}

export const PROFILE_STAT_BOARDS: { id: string; name: string; emoji: string }[] = [
  { id: 'general', name: 'Général', emoji: '🏆' },
  { id: 'blindtest', name: 'Blind Test', emoji: '🎤' },
  { id: 'blind_survie', name: 'Blind Test Survie', emoji: '❤️' },
  { id: 'bingo_classique', name: 'Bingo musical Classique', emoji: '🎵' },
  { id: 'bingo_express', name: 'Bingo musical Express', emoji: '⚡' },
  { id: 'bingo_defi', name: 'Bingo musical Défi', emoji: '🎯' },
  { id: 'bingo_original', name: 'Bingo Original', emoji: '🔢' },
  { id: 'loto_traditionnel', name: 'Loto traditionnel', emoji: '🎱' },
  { id: 'echelle_piza', name: 'Échelle Piza', emoji: '🪜' },
];

const BINGO_BOARDS = ['bingo_classique', 'bingo_express', 'bingo_defi', 'bingo_original', 'loto_traditionnel'];

const fmt = (value: number) => Math.round(value).toLocaleString('fr-FR');
const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
const card = (label: string, value: string, detail?: string): ProfileStatCard => ({ label, value, detail });
const count = (label: string, value: unknown, detail?: string) => card(label, fmt(num(value)), detail);
const unknown = (label: string) => card(label, '—', 'non enregistré');
const percent = (label: string, part: number, total: number, detail?: string) =>
  total > 0 ? card(label, `${Math.round((100 * part) / total)} %`, detail) : card(label, '—', detail);

export function buildProfileStats(
  profile: UserProfile,
  board: string,
  extras: { badgesUnlocked: number; badgesTotal: number; jokerStock: number; jokerTypes: number },
): ProfileStatsView {
  const st: any = profile.stats || {};
  const footer: ProfileStatCard[] = [
    card('Badges obtenus', `${fmt(extras.badgesUnlocked)} / ${fmt(extras.badgesTotal)}`),
    card('Jokers en stock', fmt(extras.jokerStock), `${fmt(extras.jokerTypes)} types possédés`),
    count('Parties animées', st.hostedGames),
  ];

  if (board === 'general') {
    const games = num(st.games);
    const wins = num(st.wins);
    const answered = num(st.answered);
    const correct = num(st.correct);
    return {
      main: [
        count('Parties terminées', games),
        count('Victoires', wins),
        count('Podiums', st.podiums),
        percent('Taux de victoire', wins, games, 'victoires / parties terminées'),
        games > 0 && !num(st.totalPoints)
          ? unknown('Points totaux')
          : card('Points totaux', fmt(num(st.totalPoints)), 'parties terminées'),
        count('Parties parfaites', st.perfectGames),
        card('Bonnes réponses', fmt(correct), `sur ${fmt(answered)} réponses`),
        percent('Bonnes réponses', correct, answered, 'pourcentage'),
        count('Meilleure série', st.bestStreak, 'bonnes réponses de suite'),
        count('Réponses rapides', st.fastAnswers, 'en moins de 3 s'),
        count('Parties éclair', st.fastUnder2, 'une réponse en moins de 2 s'),
        count('Record de rapidité', st.bestFastInGame, 'réponses rapides en une partie'),
      ],
      blocks: [
        {
          title: 'Soirées',
          cards: [
            count('Parties animées', st.hostedGames),
            count('Parties avec TV', st.tvGames),
            count('Revanches', st.rematches),
            count('Grandes parties', st.bigGames, '4 joueurs et plus'),
            count('Parties d’événement', st.eventGames),
            count('Victoires d’événement', st.eventWins),
            count('Parties de nuit', st.nightGames),
            count('Parties du matin', st.earlyGames),
          ],
        },
        {
          title: 'Collection',
          cards: [
            card('Badges obtenus', `${fmt(extras.badgesUnlocked)} / ${fmt(extras.badgesTotal)}`),
            card('Jokers en stock', fmt(extras.jokerStock), `${fmt(extras.jokerTypes)} types possédés`),
            count('Jokers réussis', st.jokersSuccessful),
            count('Achats boutique', st.purchases),
            count('Avatars achetés', st.avatarPurchases),
            count('Cosmétiques achetés', st.cosmeticPurchases),
            count('Articles saisonniers', st.seasonalPurchases),
            count('Jokers achetés', st.jokerPurchases),
          ],
        },
      ],
      footer: [],
    };
  }

  const games = board === 'blind_survie'
    ? num(st.survieGames) || num(st.gamesByType?.[board])
    : num(st.gamesByType?.[board]);
  const wins = board === 'blind_survie'
    ? num(st.survieWins) || num(st.winsByType?.[board])
    : num(st.winsByType?.[board]);
  const podiumsKnown = board === 'blind_survie' || st.podiumsByType?.[board] !== undefined || games === 0;
  const podiums = board === 'blind_survie' ? num(st.surviePodiums) : num(st.podiumsByType?.[board]);
  const pointsKnown = st.pointsByType?.[board] !== undefined || games === 0;
  const points = num(st.pointsByType?.[board]);
  const bestKnown = st.bestScoreByType?.[board] !== undefined;
  const best = num(st.bestScoreByType?.[board]);

  const main: ProfileStatCard[] = [
    count('Parties terminées', games),
    count('Victoires', wins),
    podiumsKnown ? count('Podiums', podiums) : unknown('Podiums'),
    percent('Taux de victoire', wins, games, 'victoires / parties terminées'),
    pointsKnown
      ? card('Points totaux', fmt(points), 'parties terminées')
      : unknown('Points totaux'),
    bestKnown
      ? card('Meilleur score', fmt(best), 'une partie terminée')
      : unknown('Meilleur score'),
    pointsKnown && games > 0
      ? card('Moyenne', fmt(points / games), 'points par partie terminée')
      : card('Moyenne', '—', 'points par partie terminée'),
  ];

  const blocks: ProfileStatBlock[] = [];

  if (board === 'blind_survie') {
    const streak = num(st.survieBestStreak);
    const streakPoints = st.survieBestStreakPoints;
    main.push(
      count('Manches survécues', st.survieRoundsSurvived),
      count('Meilleure série', streak, 'bonnes réponses de suite'),
      typeof streakPoints === 'number'
        ? card('Points de la série', fmt(streakPoints), 'pendant la meilleure série')
        : streak > 0
          ? unknown('Points de la série')
          : card('Points de la série', '0', 'pendant la meilleure série'),
    );
    const difficulties = [
      { cap: 'Debutant', name: 'Débutant' },
      { cap: 'Habitue', name: 'Habitué' },
      { cap: 'Legende', name: 'Légende' },
    ];
    for (const { cap, name } of difficulties) {
      const dGames = num(st[`survieGames${cap}`]);
      const dWins = num(st[`survieWins${cap}`]);
      const dStreak = num(st[`survieBestStreak${cap}`]);
      const dStreakPoints = st[`survieBestStreakPoints${cap}`];
      blocks.push({
        title: `Difficulté ${name}`,
        cards: [
          count('Parties terminées', dGames),
          count('Victoires', dWins),
          count('Podiums', st[`surviePodiums${cap}`]),
          percent('Taux de victoire', dWins, dGames, 'victoires / parties terminées'),
          card('Points totaux', fmt(num(st[`surviePoints${cap}`])), 'parties terminées'),
          count('Manches survécues', st[`survieRoundsSurvived${cap}`]),
          count('Meilleure série', dStreak, 'bonnes réponses de suite'),
          typeof dStreakPoints === 'number'
            ? card('Points de la série', fmt(dStreakPoints), 'pendant la meilleure série')
            : dStreak > 0
              ? unknown('Points de la série')
              : card('Points de la série', '0', 'pendant la meilleure série'),
        ],
      });
    }
    blocks.push({
      title: 'Records Survie',
      cards: [
        count('Catégories gagnées', Array.isArray(st.survieWinCategories) ? st.survieWinCategories.length : 0),
        count('Record Légende', st.survieLegendeCorrectBest, 'bonnes réponses en solo ou partie'),
        count('Habitué sans faute', st.survieHabitueFlawlessWins, 'victoires 3 vies intactes'),
        count('Habitué dernier souffle', st.survieHabitueLastLifeWins, 'victoires à 1 vie'),
      ],
    });
  } else if (BINGO_BOARDS.includes(board)) {
    const cards: ProfileStatCard[] = [
      count('Cartons pleins', st.cartonByType?.[board], 'dans ce jeu'),
      count('Quines', st.quines, 'tous bingos et Loto'),
      count('Doubles quines', st.doubles, 'tous bingos et Loto'),
      count('Cartons pleins', st.cartons, 'tous bingos et Loto'),
      count('Bonus premiers', st.firstBonuses, 'tous bingos et Loto'),
    ];
    if (board === 'bingo_defi') cards.push(count('Défis gagnés', st.challengeWins));
    blocks.push({ title: 'Quines et cartons', cards });
  } else if (board === 'blindtest') {
    blocks.push({
      title: 'Oreille et rapidité',
      cards: [
        count('Parties parfaites', st.perfectGames, 'tous jeux confondus'),
        count('Meilleure série', st.bestStreak, 'tous jeux confondus'),
        card('Bonnes réponses', fmt(num(st.correct)), `sur ${fmt(num(st.answered))} réponses, tous jeux`),
        count('Réponses rapides', st.fastAnswers, 'en moins de 3 s, tous jeux'),
      ],
    });
  } else if (board === 'echelle_piza') {
    blocks.push({
      title: 'Capitaine',
      cards: [
        count('Capitaines parfaits', st.echellePerfectCaptain, 'attributions sans faute'),
      ],
    });
  }

  return { main, blocks, footer };
}
