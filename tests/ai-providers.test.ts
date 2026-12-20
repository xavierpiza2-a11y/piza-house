import { afterEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import {
  copyStudioConfig,
  defaultProviderChoice,
  defaultStudioConfig,
  isBlockCustom,
  normalizeStudioConfig,
  resetStudioBlock,
} from '../src/lib/aiStudio';
import { callAi, parseAiJson } from '../src/lib/claude';
import {
  AiError,
  aiProviderStatus,
  callAiProvider,
  validateAiRequest,
} from '../src/server/ai';

const jsonResponse = (body: any, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('Fournisseurs IA — défauts et migration', () => {
  test('défauts par usage : génération Claude, commentaires Gemini Flash', () => {
    expect(defaultProviderChoice('generation')).toEqual({ provider: 'claude', model: 'claude-sonnet-5-5' });
    expect(defaultProviderChoice('interlude')).toEqual({ provider: 'gemini', model: 'gemini-3.8-flash' });
    expect(defaultProviderChoice('finalScores')).toEqual({ provider: 'gemini', model: 'gemini-3.8-flash' });
    const config = defaultStudioConfig('bingo_classique');
    expect(config.settings.providers.generation.provider).toBe('claude');
    expect(config.settings.providers.interlude.provider).toBe('gemini');
  });

  test('anciens réglages sans fournisseur -> défauts, choix invalides corrigés', () => {
    const legacy = normalizeStudioConfig('blindtest', { settings: { comments: { style: 'taquin' } } });
    expect(legacy.settings.providers.interlude.provider).toBe('gemini');
    const legacyClaude = normalizeStudioConfig('blindtest', { settings: { providers: { generation: { provider: 'claude', model: 'claude-sonnet-4-6' } } } });
    expect(legacyClaude.settings.providers.generation.model).toBe('claude-sonnet-5-5');
    const bogus = normalizeStudioConfig('blindtest', {
      settings: { providers: { interlude: { provider: 'gemini', model: 'modele-invente' }, generation: { provider: 'autre', model: 'x' } } },
    });
    expect(bogus.settings.providers.interlude).toEqual({ provider: 'gemini', model: 'gemini-3.8-flash' });
    expect(bogus.settings.providers.generation).toEqual({ provider: 'claude', model: 'claude-sonnet-5-5' });
  });

  test('copie et reset transportent fournisseur/modèle', () => {
    const source = defaultStudioConfig('blindtest');
    source.settings.providers.interlude = { provider: 'claude', model: 'claude-sonnet-5-5' };
    source.settings.providers.generation = { provider: 'gemini', model: 'gemini-3.5-flash-lite' };
    const copied = copyStudioConfig(source, 'blindtest', 'bingo_defi', defaultStudioConfig('bingo_defi'));
    expect(copied.settings.providers.interlude.provider).toBe('claude');
    expect(copied.settings.providers.generation.model).toBe('gemini-3.5-flash-lite');
    expect(isBlockCustom('bingo_defi', copied, 'interlude')).toBe(true);

    const toOriginal = copyStudioConfig(source, 'blindtest', 'bingo_original', defaultStudioConfig('bingo_original'));
    expect(toOriginal.settings.providers.generation).toEqual(defaultProviderChoice('generation'));
    expect(toOriginal.settings.providers.interlude.provider).toBe('claude');

    const reset = resetStudioBlock('bingo_defi', copied, 'generation');
    expect(reset.settings.providers.generation).toEqual(defaultProviderChoice('generation'));
    expect(reset.settings.providers.interlude.provider).toBe('claude');
  });
});

describe('Fournisseurs IA — serveur (fetch mocké)', () => {
  test('routage Gemini : URL, en-tête clé, JSON, réflexion basse en commentaire', async () => {
    let seenUrl = '';
    let seenInit: any = null;
    const result = await callAiProvider(
      { provider: 'gemini', model: 'gemini-3.8-flash', system: 'sys', prompt: 'dis bonjour', usage: 'interlude', maxTokens: 500, temperature: 1 },
      {
        env: { GEMINI_API_KEY: 'cle-de-test' },
        fetchFn: (async (url: any, init: any) => {
          seenUrl = String(url); seenInit = init;
          return jsonResponse({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"comment":"salut","emoji":"🎱"}' }] } }] });
        }) as any,
      }
    );
    expect(seenUrl).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent');
    expect(seenInit.headers['x-goog-api-key']).toBe('cle-de-test');
    const body = JSON.parse(seenInit.body);
    expect(body.systemInstruction.parts[0].text).toBe('sys');
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    expect(body.generationConfig.thinkingConfig.thinkingLevel).toBe('LOW');
    expect(body.generationConfig.maxOutputTokens).toBe(1524);
    expect(result).toEqual({ text: '{"comment":"salut","emoji":"🎱"}', provider: 'gemini', model: 'gemini-3.8-flash' });
  });

  test('routage Claude et alias GOOGLE_AI_API_KEY', async () => {
    const claude = await callAiProvider(
      { provider: 'claude', prompt: 'x', usage: 'generation' },
      {
        env: { ANTHROPIC_API_KEY: 'cle-de-test' },
        fetchFn: (async () => jsonResponse({ content: [{ type: 'text', text: '[]' }] })) as any,
      }
    );
    expect(claude.provider).toBe('claude');
    expect(claude.model).toBe('claude-sonnet-5-5');

    const gemini = await callAiProvider(
      { provider: 'gemini', prompt: 'x' },
      {
        env: { GOOGLE_AI_API_KEY: 'cle-de-test', GEMINI_MODEL: 'gemini-3.5-flash-lite' },
        fetchFn: (async () => jsonResponse({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{}' }] } }] })) as any,
      }
    );
    expect(gemini.model).toBe('gemini-3.5-flash-lite');

    const claudeEnv = await callAiProvider(
      { provider: 'claude', model: 'claude-sonnet-5-5', prompt: 'x', usage: 'generation' },
      {
        env: { ANTHROPIC_API_KEY: 'cle-de-test', CLAUDE_MODEL: 'claude-modele-regle-env' },
        fetchFn: (async () => jsonResponse({ content: [{ type: 'text', text: '[]' }] })) as any,
      }
    );
    expect(claudeEnv.model).toBe('claude-modele-regle-env');
    expect(aiProviderStatus({ CLAUDE_MODEL: 'claude-modele-regle-env', GEMINI_MODEL: 'gemini-regle-env' }).claude.model)
      .toBe('claude-modele-regle-env');
    expect(aiProviderStatus({}).claude.model).toBe('claude-sonnet-5-5');
    expect(aiProviderStatus({}).gemini.model).toBe('gemini-3.8-flash');
  });

  test('clé absente, refus et statut sans secret', async () => {
    await expect(callAiProvider({ provider: 'gemini', prompt: 'x' }, { env: {} }))
      .rejects.toMatchObject({ code: 'not_configured', status: 400 });
    await expect(callAiProvider(
      { provider: 'gemini', prompt: 'x' },
      {
        env: { GEMINI_API_KEY: 'cle-de-test' },
        fetchFn: (async () => jsonResponse({ candidates: [{ finishReason: 'SAFETY', content: { parts: [] } }] })) as any,
      }
    )).rejects.toMatchObject({ code: 'refusal' });

    const status = aiProviderStatus({ ANTHROPIC_API_KEY: 'secret-claude' });
    expect(status.claude.configured).toBe(true);
    expect(status.gemini.configured).toBe(false);
    expect(JSON.stringify(status)).not.toContain('secret-claude');
  });

  test('bornes de validation', () => {
    expect(() => validateAiRequest({ provider: 'autre', prompt: 'x' })).toThrow(AiError);
    expect(() => validateAiRequest({ provider: 'gemini', prompt: '' })).toThrow(AiError);
    expect(() => validateAiRequest({ provider: 'gemini', prompt: 'x'.repeat(20001) })).toThrow(AiError);
    expect(() => validateAiRequest({ provider: 'gemini', model: 'claude-sonnet-4-6', prompt: 'x' })).toThrow(AiError);
    const bounded = validateAiRequest({ provider: 'claude', prompt: 'x', maxTokens: 99999, temperature: 9 });
    expect(bounded.maxTokens).toBe(4000);
    expect(bounded.temperature).toBe(2);
  });
});

describe('Fournisseurs IA — secours client (fetch mocké)', () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });

  test('Gemini en échec -> secours Claude, JSON validé', async () => {
    const providers: string[] = [];
    globalThis.fetch = (async (_url: any, init: any) => {
      const body = JSON.parse(init.body);
      providers.push(body.provider);
      if (body.provider === 'gemini') {
        return jsonResponse({ error: 'Clé GEMINI_API_KEY non configurée', code: 'not_configured' }, 400);
      }
      expect(body.model).toBe('claude-sonnet-5-5');
        return jsonResponse({ text: '{"comment":"secours","emoji":"🎱"}', provider: 'claude', model: body.model });
    }) as any;
    const result = await callAi(
      { provider: 'gemini', model: 'gemini-3.8-flash' },
      'prompt',
      { usage: 'interlude', validate: (d) => typeof d?.comment === 'string' }
    );
    expect(providers).toEqual(['gemini', 'claude']);
    expect(result?.fallbackUsed).toBe(true);
    expect(result?.data.comment).toBe('secours');
  });

  test('JSON invalide du premier -> secours, double échec -> null', async () => {
    let calls = 0;
    globalThis.fetch = (async (_url: any, init: any) => {
      calls++;
      const body = JSON.parse(init.body);
      return body.provider === 'claude'
        ? jsonResponse({ text: 'pas du json', provider: 'claude', model: 'claude-sonnet-5-5' })
        : jsonResponse({ text: '[{"artist":"A","title":"T","choices":["a","b","c"]}]', provider: 'gemini', model: 'gemini-3.8-flash' });
    }) as any;
    const result = await callAi(
      { provider: 'claude', model: 'claude-sonnet-5-5' },
      'prompt',
      { usage: 'generation', validate: (d) => Array.isArray(d) && d.length > 0 }
    );
    expect(result?.provider).toBe('gemini');
    expect(result?.fallbackUsed).toBe(true);
    expect(calls).toBe(2);

    globalThis.fetch = (async () => jsonResponse({ error: 'panne' }, 502)) as any;
    expect(await callAi({ provider: 'gemini', model: 'gemini-3.8-flash' }, 'prompt')).toBeNull();
  });

  test('parseAiJson tolère fences et texte autour', () => {
    expect(parseAiJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseAiJson('voici : [{"a":1}] merci')).toEqual([{ a: 1 }]);
  });

  test('interface : choix par usage, statut, comparaison Tester', () => {
    const panel = readFileSync('src/components/AiStudioPanel.tsx', 'utf8');
    expect(panel).toContain('Fournisseur IA pour cet usage');
    expect(panel).toContain('GEMINI_API_KEY');
    expect(panel).toContain('Comparer Claude vs Gemini');
    expect(panel).toContain('/api/ai/status');
    const routes = readFileSync('src/server/routes.ts', 'utf8');
    expect(routes).toContain("apiRouter.post('/ai'");
    expect(routes).toContain("apiRouter.post('/claude'");
  });
});
