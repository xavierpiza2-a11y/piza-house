import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { GAMES } from '../src/lib/constants';
import { GAME_RULES } from '../src/lib/gameRules';
import { STUDIO_GAMES, defaultTemplate } from '../src/lib/aiStudio';
import { BADGE_DEFINITIONS } from '../src/lib/progression';

const expected = {
  bingo_classique: 'Bingo musical Classique',
  bingo_express: 'Bingo musical Express',
  bingo_defi: 'Bingo musical Défi',
} as const;

describe('noms des bingos musicaux', () => {
  test('libellés renommés, identifiants inchangés', () => {
    for (const [id, name] of Object.entries(expected)) {
      expect(GAMES[id as keyof typeof expected].id).toBe(id);
      expect(GAMES[id as keyof typeof expected].name).toBe(name);
      expect(GAME_RULES[id as keyof typeof expected]?.title).toContain(name);
      expect(STUDIO_GAMES.find((game) => game.id === id)?.name).toBe(name);
      expect(defaultTemplate(id as keyof typeof expected, 'interlude')).toContain(name);
      expect(defaultTemplate(id as keyof typeof expected, 'finalScores')).toContain(name);
    }
    expect(BADGE_DEFINITIONS.find((badge) => badge.id === 'challenge_1')?.desc)
      .toContain('Bingo musical Défi');
  });

  test('accueil sans anciens libellés', () => {
    const home = readFileSync(new URL('../src/components/screens/HomeScreen.tsx', import.meta.url), 'utf8');
    for (const name of Object.values(expected)) expect(home).toContain(name);
    expect(home).not.toContain('label="Bingo Classique"');
    expect(home).not.toContain('label="Bingo Express"');
    expect(home).not.toContain('label="Bingo Défi"');
  });
});
