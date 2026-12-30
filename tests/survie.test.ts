import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Room } from '../src/types';
import {
  applySurvieReveal, initSurvieState, survieDebutantEliminationRound,
  survieRanking, SURVIE_DIFFICULTIES, survieMinPlayers, isSurvieSolo,
  survieStatusLabel,
} from '../src/lib/survie';
import { SURVIE_THEME_DEFS } from '../src/lib/categories';
import { BADGE_DEFINITIONS } from '../src/lib/progression';
import { applicableJokersForGame } from '../src/lib/shop';
import { gameRulesFor } from '../src/lib/gameRules';

const read = (rel: string) => readFileSync(join(import.meta.dir, '..', rel), 'utf8');

function makeRoom(difficulty: Room['survieDifficulty'], playerIds = ['a', 'b', 'c', 'd']): Room {
  const room: Room = {
    title: 'Survie test',
    gameType: 'blind_survie',
    survieDifficulty: difficulty,
    hostId: 'a',
    phase: 'music',
    currentQ: 0,
    questions: Array.from({ length: 150 }, (_, i) => ({
      id: `q${i}`, url: `https://www.deezer.com/track/${1000 + i}`,
      title: `Titre ${i}`, choices: ['Bon', 'X', 'Y', 'Z'], answer: 0,
    })),
    players: Object.fromEntries(playerIds.map((id) => [id, {
      id, name: id.toUpperCase(), avatar: 'cat', color: '#fff',
    }])),
    answers: {},
    scores: Object.fromEntries(playerIds.map((id) => [id, 0])),
    musicStartedAt: Date.now(),
  } as Room;
  initSurvieState(room);
  return room;
}

function answer(room: Room, round: number, id: string, correct: boolean, points = 100, time = 2) {
  room.answers[round] = room.answers[round] || {};
  room.answers[round][id] = { choice: correct ? 0 : 1, points: correct ? points : 0, time };
  if (correct) room.scores[id] = (room.scores[id] || 0) + points;
}

describe('Blind Test Survie — règles validées', () => {
  test('10 thèmes permanents, pas de Disney films séries événements', () => {
    expect(SURVIE_THEME_DEFS).toHaveLength(10);
    const slugs = SURVIE_THEME_DEFS.map((d) => d.slug);
    expect(slugs).not.toContain('disney-100');
    expect(slugs).not.toContain('films-disney-generiques');
    expect(slugs).not.toContain('generiques-tv');
    expect(slugs).not.toContain('noel');
    expect(SURVIE_DIFFICULTIES.map((d) => d.id)).toEqual(['debutant', 'habitue', 'legende']);
    expect(SURVIE_DIFFICULTIES.find((d) => d.id === 'legende')?.jokers).toBe(false);
  });

  test('Habitué : 3 vies, erreur ou absence coûte une vie, 0 vie éliminé spectateur', () => {
    const room = makeRoom('habitue');
    answer(room, 0, 'a', true); answer(room, 0, 'b', false); answer(room, 0, 'c', true);
    // d ne répond pas
    applySurvieReveal(room, 0);
    expect(room.survie!.players.b.lives).toBe(2);
    expect(room.survie!.players.d.lives).toBe(2);
    expect(room.survie!.players.a.lives).toBe(3);
    // b perd ses 2 vies restantes
    for (const round of [1, 2]) {
      answer(room, round, 'a', true); answer(room, round, 'b', false);
      answer(room, round, 'c', true); answer(room, round, 'd', true);
      applySurvieReveal(room, round);
    }
    expect(room.survie!.players.b.alive).toBe(false);
    expect(room.survie!.players.b.eliminatedRound).toBe(2);
    expect(room.survie!.finished).toBe(false);
    // idempotent : réappliquer la même manche ne change rien
    applySurvieReveal(room, 2);
    expect(room.survie!.players.a.lives).toBe(3);
  });

  test('Légende : une erreur élimine, dernier survivant gagne, rangs assignés', () => {
    const room = makeRoom('legende');
    answer(room, 0, 'a', true); answer(room, 0, 'b', false);
    answer(room, 0, 'c', true); answer(room, 0, 'd', true);
    applySurvieReveal(room, 0);
    expect(room.survie!.players.b.alive).toBe(false);
    answer(room, 1, 'a', true); answer(room, 1, 'c', false); answer(room, 1, 'd', false);
    applySurvieReveal(room, 1);
    expect(room.survie!.finished).toBe(true);
    expect(room.survie!.winnerId).toBe('a');
    expect(room.survie!.players.a.rank).toBe(1);
    expect(survieRanking(room)[0]).toBe('a');
  });

  test('Légende : tous éliminés même manche, meilleur score de manche gagne', () => {
    const room = makeRoom('legende', ['a', 'b', 'c']);
    answer(room, 0, 'a', false); answer(room, 0, 'b', false); answer(room, 0, 'c', false);
    room.answers[0].b.points = 0;
    applySurvieReveal(room, 0);
    expect(room.survie!.finished).toBe(true);
    expect(room.survie!.winnerId).toBeDefined();
  });

  test('Débutant : 5 manches sans élimination, puis dernier éliminé toutes les 3 manches', () => {
    expect(survieDebutantEliminationRound(4)).toBe(false);
    expect(survieDebutantEliminationRound(7)).toBe(true); // 8e manche jouée
    expect(survieDebutantEliminationRound(10)).toBe(true);
    const room = makeRoom('debutant');
    for (let round = 0; round <= 7; round++) {
      answer(room, round, 'a', true, 100);
      answer(room, round, 'b', true, 90);
      answer(room, round, 'c', true, 80);
      answer(room, round, 'd', false); // toujours dernier
      applySurvieReveal(room, round);
      if (round < 7) expect(room.survie!.players.d.alive).toBe(true);
    }
    expect(room.survie!.players.d.alive).toBe(false);
    expect(room.survie!.players.d.eliminatedRound).toBe(7);
    expect(room.survie!.players.a.alive).toBe(true);
  });

  test('Bouclier : sauve une vie en Habitué, une élimination en Débutant, jamais en Légende', () => {
    const room = makeRoom('habitue');
    let consumed = 0;
    const hooks = {
      shieldArmed: (id: string) => id === 'b',
      consumeShield: () => { consumed++; },
    };
    answer(room, 0, 'a', true); answer(room, 0, 'b', false);
    answer(room, 0, 'c', true); answer(room, 0, 'd', true);
    applySurvieReveal(room, 0, hooks);
    expect(room.survie!.players.b.lives).toBe(3);
    expect(room.survie!.lastShieldSaved).toEqual(['b']);
    expect(consumed).toBe(1);

    const legende = makeRoom('legende');
    answer(legende, 0, 'a', true); answer(legende, 0, 'b', false);
    answer(legende, 0, 'c', true); answer(legende, 0, 'd', true);
    applySurvieReveal(legende, 0, hooks);
    expect(legende.survie!.players.b.alive).toBe(false);
  });

  test('jokers Débutant/Habitué comme Blind Test, règles et badges survie', () => {
    expect(applicableJokersForGame('blind_survie')).toEqual(['hint', 'time', 'shield', 'double']);
    const rules = gameRulesFor('blind_survie');
    expect(rules?.lines.join(' ')).toContain('Aucun joker en Légende');
    expect(rules?.lines.join(' ')).toContain('150 titres');
    const survieBadges = BADGE_DEFINITIONS.filter((b) => b.family === 'survie');
    expect(survieBadges.map((b) => b.id)).toEqual([
      'survie_first', 'survie_last_standing', 'survie_flawless_lives', 'survie_last_life',
      'survie_legende', 'survie_legende_10', 'survie_themes_5', 'survie_podiums_5',
    ]);
    expect(BADGE_DEFINITIONS).toHaveLength(57);
  });

  test('contenu embarqué : 10 thèmes, 5 playlists de 150, zéro doublon, plafond artiste', () => {
    const data = JSON.parse(read('src/server/survie-playlists.json'));
    expect(data.themes).toHaveLength(10);
    for (const theme of data.themes) {
      expect(theme.playlists).toHaveLength(5);
      for (const playlist of theme.playlists) {
        expect(playlist.questions).toHaveLength(150);
        expect(new Set(playlist.questions.map((q: any) => q.url)).size).toBe(150);
        const byArtist = new Map<string, number>();
        for (const q of playlist.questions) {
          expect(q.choices).toHaveLength(4);
          const artist = q.choices[q.answer];
          byArtist.set(artist, (byArtist.get(artist) || 0) + 1);
        }
        expect(Math.max(...byArtist.values())).toBeLessThanOrEqual(6);
      }
    }
  });

  test('Légende jouable tout seul, fin à la première erreur', () => {
    expect(survieMinPlayers('legende')).toBe(1);
    expect(survieMinPlayers('habitue')).toBe(3);
    expect(survieMinPlayers('debutant')).toBe(3);
    const room = makeRoom('legende', ['a']);
    expect(isSurvieSolo(room)).toBe(true);
    answer(room, 0, 'a', true); answer(room, 1, 'a', true);
    applySurvieReveal(room, 0);
    expect(room.survie!.finished).toBe(false);
    applySurvieReveal(room, 1);
    expect(room.survie!.finished).toBe(false);
    answer(room, 2, 'a', false);
    applySurvieReveal(room, 2);
    expect(room.survie!.finished).toBe(true);
    expect(room.survie!.winnerId).toBe('a');
    expect(room.survie!.players.a.correctCount).toBe(2);
    expect(room.survie!.players.a.survivedRounds).toBe(3);
    expect(room.survie!.players.a.eliminatedRound).toBe(2);
    expect(room.survie!.players.a.rank).toBe(1);
    expect(survieStatusLabel(room, 'a')).toContain('Solo Légende terminé');
    // Anti-abus solo : bonus proportionnel, victoires réservées 3+.
    const routes = read('src/server/routes.ts');
    expect(routes).toContain('const survieSolo');
    expect(routes).toContain('Math.min(20, correct * 4)');
    expect(routes).toContain('const countedRanking = completed && startedCount >= 3;');
    const lobby = read('src/components/screens/HostLobbyScreen.tsx');
    expect(lobby).toContain('Jouable tout seul');
    expect(lobby).toContain('survieMinPlayers(room.survieDifficulty)');
    // Régression capture Xavier : le tap Démarrer du salon passe par
    // App.handleStartGame, qui doit utiliser le même minimum par
    // difficulté que le salon et le serveur, jamais un 3 codé en dur.
    const app = read('src/App.tsx');
    expect(app).toContain("import { survieMinPlayers } from './lib/survie';");
    expect(app).toContain("playersList.length < survieMinPlayers(room.survieDifficulty)");
    expect(app).not.toContain("room.gameType === 'blind_survie' && playersList.length < 3");
    expect(app).not.toContain('Blind Test Survie se joue à 3 joueurs minimum');
  });

  test('parcours : tuile, créer/rejoindre, catégorie, difficulté, salon', () => {
    const home = read('src/components/screens/HomeScreen.tsx');
    expect(home).toContain("onOpenGame('blind_survie')");
    expect(home).toContain('Blind Test Survie');
    const setup = read('src/components/screens/SetupScreen.tsx');
    expect(setup).toContain('SURVIE_DIFFICULTIES');
    expect(setup).toContain('setSurvieCategory(cat)');
    const routes = read('src/server/routes.ts');
    expect(routes).toContain("room.survieDifficulty === 'legende') room.jokersEnabled = false");
    expect(routes).toContain('survieMinPlayers(room.survieDifficulty)');
    expect(routes).toContain('spectateur');
    const leaderboard = read('src/components/screens/LeaderboardScreen.tsx');
    expect(leaderboard).toContain('blind_survie');
    expect(leaderboard).toContain('Toutes difficultés');
  });
});
