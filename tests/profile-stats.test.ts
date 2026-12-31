import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PROFILE_STAT_BOARDS, buildProfileStats } from '../src/lib/profileStats';

const root = join(import.meta.dir, '..');
const screen = readFileSync(join(root, 'src/components/screens/ProfileScreen.tsx'), 'utf8');
const css = readFileSync(join(root, 'src/index.css'), 'utf8');
const sw = readFileSync(join(root, 'public/sw.js'), 'utf8');

const profile: any = {
  uid: 'u_test',
  name: 'Test',
  avatar: 'avatar_rockstar',
  xp: 8810,
  stars: 966,
  badges: ['a', 'b'],
  stats: {
    games: 43,
    correct: 300,
    answered: 400,
    best: 29712,
    wins: 7,
    podiums: 11,
    perfectGames: 2,
    bestStreak: 9,
    fastAnswers: 40,
    fastUnder2: 5,
    bestFastInGame: 6,
    totalPoints: 50000,
    gamesByType: { blindtest: 10, blind_survie: 12, bingo_classique: 5, loto_traditionnel: 4, echelle_piza: 3 },
    winsByType: { blindtest: 2, blind_survie: 3, bingo_classique: 1 },
    podiumsByType: { blindtest: 4 },
    pointsByType: { blindtest: 20000, blind_survie: 20280 },
    bestScoreByType: { blindtest: 29712, blind_survie: 0 },
    cartonByType: { bingo_classique: 2, loto_traditionnel: 1 },
    quines: 8,
    doubles: 4,
    cartons: 3,
    firstBonuses: 5,
    challengeWins: 1,
    echellePerfectCaptain: 2,
    hostedGames: 20,
    tvGames: 15,
    rematches: 6,
    bigGames: 9,
    eventGames: 12,
    eventWins: 3,
    purchases: 10,
    jokersSuccessful: 14,
    survieGames: 12,
    survieWins: 3,
    surviePodiums: 5,
    survieRoundsSurvived: 80,
    survieBestStreak: 9,
    survieGamesLegende: 12,
    survieWinsLegende: 3,
    surviePodiumsLegende: 5,
    surviePointsLegende: 20280,
    survieRoundsSurvivedLegende: 80,
    survieBestStreakLegende: 9,
    survieWinCategories: ['tubes', 'annees-80'],
    survieLegendeCorrectBest: 9,
  },
};
const extras = { badgesUnlocked: 20, badgesTotal: 57, jokerStock: 9, jokerTypes: 4 };
const find = (cards: any[], label: string) => cards.find((c) => c.label === label);

describe('statistiques complètes du profil', () => {
  test('menu Général + 8 jeux, accordéon avant Mon style', () => {
    expect(PROFILE_STAT_BOARDS).toHaveLength(9);
    expect(PROFILE_STAT_BOARDS.map((b) => b.id)).toEqual([
      'general', 'blindtest', 'blind_survie', 'bingo_classique', 'bingo_express',
      'bingo_defi', 'bingo_original', 'loto_traditionnel', 'echelle_piza',
    ]);
    expect(screen).toContain('Mes statistiques');
    expect(screen).toContain('Statistiques de');
    expect(screen).toContain('Choisis ton jeu');
    expect(screen.indexOf("'stats', 'style'")).toBeGreaterThan(-1);
    expect(screen).toContain('profile-stats-picker');
    expect(screen).toContain('profile-stat-mini-grid');
  });

  test('cartes du haut : parties, bonnes réponses, victoires, plus de best score', () => {
    expect(screen).toContain('<div className="sl">Parties</div>');
    expect(screen).toContain('<div className="sl">Bonnes rép.</div>');
    expect(screen).toContain('{st.wins || 0}');
    expect(screen).toContain('<div className="sl">Victoires</div>');
    expect(screen).not.toContain('Best score');
    expect(screen).not.toContain('{st.best || 0}');
  });

  test('général complet : progression, soirée et collection', () => {
    const view = buildProfileStats(profile, 'general', extras);
    expect(find(view.main, 'Parties terminées').value).toBe('43');
    expect(find(view.main, 'Victoires').value).toBe('7');
    expect(find(view.main, 'Taux de victoire').value).toBe('16 %');
    expect(find(view.main, 'Bonnes réponses').value).toBe('300');
    expect(view.blocks.map((b) => b.title)).toEqual(['Soirées', 'Collection']);
    expect(find(view.blocks[0].cards, 'Parties animées').value).toBe('20');
    expect(find(view.blocks[1].cards, 'Badges obtenus').value).toBe('20 / 57');
    expect(find(view.blocks[1].cards, 'Jokers en stock').value).toBe('9');
  });

  test('jeu hors Survie : meilleur score nommé, moyenne, historique inconnu en tiret', () => {
    const blind = buildProfileStats(profile, 'blindtest', extras);
    expect(find(blind.main, 'Meilleur score').value).toContain('29');
    expect(find(blind.main, 'Meilleur score').detail).toBe('une partie terminée');
    expect(find(blind.main, 'Moyenne').value).toContain('2');
    expect(blind.footer.map((c) => c.label)).toEqual(['Badges obtenus', 'Jokers en stock', 'Parties animées']);

    const bingo = buildProfileStats(profile, 'bingo_classique', extras);
    expect(find(bingo.main, 'Meilleur score').value).toBe('—');
    expect(find(bingo.main, 'Points totaux').value).toBe('—');
    expect(find(bingo.main, 'Podiums').value).toBe('—');
    expect(bingo.blocks[0].title).toBe('Quines et cartons');
    expect(bingo.blocks[0].cards[0]).toEqual({ label: 'Cartons pleins', value: '2', detail: 'dans ce jeu' });
    expect(find(bingo.blocks[0].cards, 'Quines').detail).toBe('tous bingos et Loto');
  });

  test('Survie : difficultés, série et points de série inconnus en tiret', () => {
    const survie = buildProfileStats(profile, 'blind_survie', extras);
    expect(find(survie.main, 'Manches survécues').value).toBe('80');
    expect(find(survie.main, 'Meilleure série').value).toBe('9');
    expect(find(survie.main, 'Points de la série').value).toBe('—');
    expect(find(survie.main, 'Meilleur score').value).toBe('0');
    expect(survie.blocks.map((b) => b.title)).toEqual([
      'Difficulté Débutant', 'Difficulté Habitué', 'Difficulté Légende', 'Records Survie',
    ]);
    const legende = survie.blocks[2].cards;
    expect(find(legende, 'Parties terminées').value).toBe('12');
    expect(find(legende, 'Points de la série').value).toBe('—');
    expect(find(survie.blocks[3].cards, 'Catégories gagnées').value).toBe('2');
  });

  test('Échelle et Loto ont leur bloc spécifique', () => {
    const echelle = buildProfileStats(profile, 'echelle_piza', extras);
    expect(echelle.blocks[0].title).toBe('Capitaine');
    expect(find(echelle.blocks[0].cards, 'Capitaines parfaits').value).toBe('2');
    const loto = buildProfileStats(profile, 'loto_traditionnel', extras);
    expect(loto.blocks[0].cards[0].value).toBe('1');
  });

  test('mini-cartes de même longueur, lavande halo doré, cache v28', () => {
    expect(css).toContain('.profile-stat-mini-grid {');
    expect(css).toContain('grid-template-columns: repeat(2, minmax(0, 1fr));');
    expect(css).toContain('.profile-stat-mini {');
    expect(css).toContain('height: 92px;');
    expect(css).toContain('background: var(--lav-bg);');
    expect(css).toContain('rgba(250,204,21,.78)');
    expect(sw).toContain('piza-house-static-v28');
  });
});
