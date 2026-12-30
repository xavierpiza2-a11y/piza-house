import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import {
  buildCommentPrompt,
  buildGenerationPrompt,
  COMMENT_STYLES,
  CONCRETE_STYLES,
  copyStudioConfig,
  defaultStudioConfig,
  defaultTemplate,
  DISNEY_RULE,
  isBlockCustom,
  isGameCustom,
  LEGACY_DEFAULT_FINAL,
  LEGACY_DEFAULT_INTERLUDE,
  normalizeStudioConfig,
  previewPrompt,
  resetStudioBlock,
  resolveCommentStyle,
  serializeStudioConfig,
  STUDIO_GAMES,
  studioBlocksForGame,
  unknownVariables,
} from '../src/lib/aiStudio';
import { generatePack } from '../src/lib/packGeneration';
import { generateQuestions } from '../src/lib/claude';

const interludeValues = {
  seed: 'test', round: 2, answer: 'Réponse', correct: 1, total: 3,
  found: 'Léa', scores: 'Léa 100pts', leader: 'Léa', loser: 'Hugo',
};
const finalValues = {
  seed: 'test', ranking: '1. Léa : 300 pts\n2. Hugo : 100 pts', ecart: 200,
  playerIds: '{"a":"commentaire pour Léa"}',
};

describe('Studio IA — jeux et blocs', () => {
  test('huit jeux actuels, pas de Quiz', () => {
    expect(STUDIO_GAMES.map((g) => g.id)).toEqual([
      'blindtest', 'blind_survie', 'bingo_classique', 'bingo_express', 'bingo_defi', 'bingo_original', 'loto_traditionnel', 'echelle_piza',
    ]);
  });

  test('Original sans génération, autres jeux avec les trois blocs', () => {
    expect(studioBlocksForGame('bingo_original')).toEqual(['finalScores']);
    expect(studioBlocksForGame('loto_traditionnel')).toEqual(['finalScores']);
    expect(studioBlocksForGame('echelle_piza')).toEqual(['finalScores']);
    expect(studioBlocksForGame('blind_survie')).toEqual(['interlude', 'finalScores']);
    for (const game of ['blindtest', 'bingo_classique', 'bingo_express', 'bingo_defi'] as const) {
      expect(studioBlocksForGame(game)).toEqual(['generation', 'interlude', 'finalScores']);
    }
  });

  test('génération refusée pour l’Original', async () => {
    await expect(generateQuestions('bingo_original', 'test', 25, 'facile')).rejects.toThrow('numéros');
    await expect(generatePack('bingo_original', 'test', 25, 'facile')).rejects.toThrow('bingos musicaux');
    await expect(generateQuestions('loto_traditionnel', 'test', 25, 'facile')).rejects.toThrow('numéros');
    expect(() => buildGenerationPrompt('bingo_original', defaultStudioConfig('bingo_original'), {
      seed: 'x', theme: 't', count: 25, difficulty: 'facile',
    })).toThrow('numéros');
  });
});

describe('Studio IA — styles de réponse', () => {
  test('styles demandés par Xavier plus styles soirée, défaut Drôle', () => {
    const labels = COMMENT_STYLES.map((s) => s.label);
    for (const label of ['Drôle', 'Vulgaire', 'Méchant', 'Humour noir', 'Taquin', 'Jeux de mots',
      'Absurde', 'Commentateur sportif', 'Présentateur télé', 'Mélange surprise']) {
      expect(labels).toContain(label);
    }
    expect(defaultStudioConfig('bingo_classique').settings.comments).toEqual({
      style: 'drole', intensity: 'normal', length: 'court',
    });
  });

  test('chaque style concret injecte son instruction dans le prompt', () => {
    for (const style of CONCRETE_STYLES) {
      const config = defaultStudioConfig('bingo_classique');
      config.settings.comments.style = style.id;
      const built = buildCommentPrompt('bingo_classique', 'interlude', config, interludeValues);
      expect(built.prompt).toContain(style.instruction);
      expect(built.system).toContain(style.instruction);
      expect(built.styleUsed?.id).toBe(style.id);
    }
  });

  test('mélange surprise tire un style concret de la liste', () => {
    const first = resolveCommentStyle('melange-surprise', () => 0);
    const last = resolveCommentStyle('melange-surprise', () => 0.999);
    expect(CONCRETE_STYLES.map((s) => s.id)).toContain(first.id);
    expect(CONCRETE_STYLES.map((s) => s.id)).toContain(last.id);
    expect(first.id).not.toBe(last.id);

    const config = defaultStudioConfig('blindtest');
    config.settings.comments.style = 'melange-surprise';
    const built = buildCommentPrompt('blindtest', 'finalScores', config, finalValues, () => 0.5);
    expect(built.styleUsed?.id).not.toBe('melange-surprise');
    expect(built.prompt).toContain(built.styleUsed!.instruction);
  });

  test('intensité et longueur injectées, garde-fous verrouillés présents', () => {
    const config = defaultStudioConfig('bingo_defi');
    config.settings.comments = { style: 'vulgaire', intensity: 'a-fond', length: 'tres-court' };
    const built = buildCommentPrompt('bingo_defi', 'interlude', config, interludeValues);
    expect(built.prompt).toContain('À FOND');
    expect(built.prompt).toContain('10 mots maximum');
    expect(built.prompt).toContain('Jamais d’attaque sur l’apparence, la santé, l’origine');
    expect(built.prompt).toContain('{"comment":"ta phrase","emoji":"1 emoji"}');
  });
});

describe('Studio IA — défauts par jeu', () => {
  test('génération : comptes et spécificités par jeu, règle Disney verrouillée', () => {
    const cases = [
      ['blindtest', 10, 'bonne réponse est l’artiste'],
      ['bingo_classique', 40, 'grille 4×4'],
      ['bingo_express', 25, 'ultra-connus'],
      ['bingo_defi', 40, 'cases catégories'],
    ] as const;
    for (const [game, count, marker] of cases) {
      const built = buildGenerationPrompt(game, defaultStudioConfig(game), {
        seed: 'x', theme: 'Soirée', count, difficulty: 'facile',
      });
      expect(built.prompt).toContain(`exactement ${count} titres`);
      expect(built.prompt).toContain(marker);
      expect(built.prompt).toContain(DISNEY_RULE);
      expect(built.prompt).toContain('Aucun doublon dans le pack');
      expect(built.prompt).toContain('vérifié sur Deezer');
      expect(built.prompt).toContain('[{"artist":"Nom","title":"Titre"');
    }
    const defi = buildGenerationPrompt('bingo_defi', defaultStudioConfig('bingo_defi'), {
      seed: 'x', theme: 't', count: 40, difficulty: 'moyen',
    });
    for (const marker of ['duos', 'chiffres dans le titre', 'un seul mot', 'love']) {
      expect(defi.prompt.toLowerCase()).toContain(marker);
    }
  });

  test('commentaires finaux : vocabulaire de chaque jeu, jamais Blind Test hors Blind Test', () => {
    for (const game of STUDIO_GAMES) {
      const tpl = defaultTemplate(game.id, 'finalScores');
      if (game.id === 'blindtest') expect(tpl).toContain('Blind Test terminé');
      else expect(tpl).not.toContain('Blind Test terminé');
    }
    expect(defaultTemplate('bingo_classique', 'finalScores')).toContain('carton plein');
    expect(defaultTemplate('bingo_original', 'finalScores')).toContain('numéro');
    expect(defaultTemplate('bingo_original', 'interlude')).toContain('Aucune musique');
    expect(defaultTemplate('bingo_defi', 'interlude')).toContain('défis flash');
  });

  test('réglages génération injectés : décennies, langue, public, difficulté', () => {
    const config = defaultStudioConfig('bingo_classique');
    config.settings.generation = {
      difficulty: 'difficile', decades: ['80', '90'],
      languageMix: 'surtout-francais', audience: 'connaisseurs',
    };
    const built = buildGenerationPrompt('bingo_classique', config, {
      seed: 'x', theme: 'Variété', count: 40, difficulty: 'difficile',
    });
    expect(built.prompt).toContain('années 80, années 90');
    expect(built.prompt).toContain('surtout des titres français');
    expect(built.prompt).toContain('Public connaisseurs');
    expect(built.prompt).toContain('faces B');
  });
});

describe('Studio IA — migration et personnalisation', () => {
  test('ancienne forme {interlude, finalScores} reprise sans perte', () => {
    const config = normalizeStudioConfig('blindtest', {
      interlude: 'Mon prompt manche {round} {answer}',
      finalScores: 'Mon prompt final {ranking}',
    });
    expect(config.templates.interlude).toBe('Mon prompt manche {round} {answer}');
    expect(config.templates.finalScores).toBe('Mon prompt final {ranking}');
    expect(isBlockCustom('blindtest', config, 'interlude')).toBe(true);
    const built = buildCommentPrompt('blindtest', 'interlude', config, interludeValues);
    expect(built.prompt).toContain('Mon prompt manche 2 Réponse');
    expect(built.prompt).toContain('RÈGLES VERROUILLÉES');
  });

  test('anciens défauts sauvegardés tels quels = pas personnalisés', () => {
    const config = normalizeStudioConfig('blindtest', {
      interlude: LEGACY_DEFAULT_INTERLUDE,
      finalScores: LEGACY_DEFAULT_FINAL,
    });
    expect(config.templates).toEqual({});
    expect(isGameCustom('blindtest', config)).toBe(false);
  });

  test('nouvelle forme relue, valeurs invalides retombent sur les défauts', () => {
    const config = normalizeStudioConfig('bingo_express', {
      version: 2,
      settings: {
        comments: { style: 'mechant', intensity: 'nimporte', length: 'normal' },
        generation: { difficulty: 'moyen', decades: ['80', '1800'], languageMix: 'equilibre', audience: 'famille' },
      },
      templates: { generation: 'Pool express {count}' },
    });
    expect(config.settings.comments.style).toBe('mechant');
    expect(config.settings.comments.intensity).toBe('normal');
    expect(config.settings.generation.decades).toEqual(['80']);
    expect(config.templates.generation).toBe('Pool express {count}');
    expect(isGameCustom('bingo_express', config)).toBe(true);

    const roundTrip = normalizeStudioConfig('bingo_express', serializeStudioConfig(config));
    expect(roundTrip).toEqual(config);
  });

  test('réinitialisation par bloc et copie entre jeux', () => {
    const config = defaultStudioConfig('bingo_classique');
    config.settings.comments.style = 'taquin';
    config.settings.generation.decades = ['90'];
    config.templates.interlude = 'Perso {round}';

    const resetGen = resetStudioBlock('bingo_classique', config, 'generation');
    expect(resetGen.settings.generation.decades).toEqual([]);
    expect(resetGen.settings.comments.style).toBe('taquin');

    const resetInterlude = resetStudioBlock('bingo_classique', config, 'interlude');
    expect(resetInterlude.templates.interlude).toBeUndefined();
    expect(resetInterlude.settings.comments.style).toBe('drole');

    const toOriginal = copyStudioConfig(config, 'bingo_classique', 'bingo_original', defaultStudioConfig('bingo_original'));
    expect(toOriginal.settings.comments.style).toBe('taquin');
    expect(toOriginal.templates.generation).toBeUndefined();

    const current = defaultStudioConfig('bingo_express');
    current.settings.generation.decades = ['2000'];
    const fromOriginal = copyStudioConfig(toOriginal, 'bingo_original', 'bingo_express', current);
    expect(fromOriginal.settings.comments.style).toBe('taquin');
    expect(fromOriginal.settings.generation.decades).toEqual(['2000']);
  });
});

describe('Studio IA — variables et aperçu', () => {
  test('variables inconnues détectées par bloc', () => {
    expect(unknownVariables('Thème {theme}, {count} titres, {bidule}', 'generation')).toEqual(['bidule']);
    expect(unknownVariables('{round} {answer} {theme}', 'interlude')).toEqual(['theme']);
    expect(unknownVariables(defaultTemplate('bingo_defi', 'generation'), 'generation')).toEqual([]);
    expect(unknownVariables(defaultTemplate('bingo_original', 'finalScores'), 'finalScores')).toEqual([]);
  });

  test('aperçu construit avec données d’exemple et règles verrouillées', () => {
    const preview = previewPrompt('bingo_express', 'generation', defaultStudioConfig('bingo_express'));
    expect(preview).toContain('Soirée famille');
    expect(preview).toContain('exactement 25 titres');
    expect(preview).toContain(DISNEY_RULE);
    const finalPreview = previewPrompt('bingo_original', 'finalScores', defaultStudioConfig('bingo_original'));
    expect(finalPreview).toContain('Bingo Original terminé');
    expect(finalPreview).not.toContain('Blind Test terminé');
  });
});

describe('Studio IA — interface', () => {
  const panel = readFileSync(new URL('../src/components/AiStudioPanel.tsx', import.meta.url), 'utf-8');
  const admin = readFileSync(new URL('../src/components/screens/AdminScreen.tsx', import.meta.url), 'utf-8');
  const setup = readFileSync(new URL('../src/components/AdminPlaylistsPanel.tsx', import.meta.url), 'utf-8');

  test('panneau Studio IA branché dans l’admin, Quiz retiré', () => {
    expect(admin).toContain('<AiStudioPanel />');
    expect(admin).not.toContain('💡 Quiz');
    expect(panel).toContain('Studio IA — prompts par jeu');
    expect(panel).toContain('Style de réponse de Xav');
    expect(panel).toContain('Comparer Claude vs Gemini (fausses données)');
    expect(panel).toContain('Copier les réglages depuis un autre jeu');
  });

  test('admin playlists : réglages du jeu chargés et passés à la génération', () => {
    expect(setup).toContain('normalizeStudioConfig(gameType, raw)');
    expect(setup).toContain('studio.settings.generation.difficulty');
    expect(setup).toContain('savePackAdmin');
  });
});
