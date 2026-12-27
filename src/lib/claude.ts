import { ts } from './constants';
import { GameType, Question } from '../types';
import { apiFetch, lsGet, lsSet } from './api';
import {
  AiProvider,
  AiProviderChoice,
  buildCommentPrompt,
  defaultProviderChoice,
  buildGenerationPrompt,
  isStudioGameType,
  normalizeStudioConfig,
  StudioConfig,
  StudioGameType,
} from './aiStudio';

let lastClaudeError = '';

export interface AiCallResult {
  data: any;
  provider: AiProvider;
  model: string;
  fallbackUsed: boolean;
  ms: number;
}

export function parseAiJson(text: string): any {
  let clean = (text || '').trim();
  if (clean.startsWith('`')) clean = clean.slice(clean.indexOf('\n') + 1);
  const fenceEnd = clean.lastIndexOf('`');
  if (fenceEnd > 0 && clean.slice(fenceEnd - 2, fenceEnd + 1) === '```') {
    clean = clean.slice(0, fenceEnd - 2).trim();
  }
  const arrStart = clean.indexOf('[');
  const arrEnd = clean.lastIndexOf(']');
  if (arrStart > -1 && arrEnd > arrStart) {
    clean = clean.slice(arrStart, arrEnd + 1);
  } else {
    const objStart = clean.indexOf('{');
    const objEnd = clean.lastIndexOf('}');
    if (objStart > -1 && objEnd > objStart) clean = clean.slice(objStart, objEnd + 1);
  }
  return JSON.parse(clean);
}

const DEFAULT_SYSTEM = `Tu es Xav, le présentateur légendaire et hilarant d'une soirée jeux en famille.
Tu as un humour décapant, tu taquines les joueurs par leur prénom, tu fais des comparaisons absurdes.
Chaque commentaire est UNIQUE. Réponds TOUJOURS en JSON valide uniquement, sans backticks ni markdown.`;

// Un appel à un fournisseur précis, sans secours. Lève en cas d'erreur,
// de refus ou de JSON invalide / forme inattendue.
export async function callAiOnce(
  choice: AiProviderChoice,
  prompt: string,
  options: {
    system?: string;
    max_tokens?: number;
    temperature?: number;
    usage?: 'generation' | 'interlude' | 'finalScores';
    validate?: (data: any) => boolean;
  } = {}
): Promise<AiCallResult> {
  const started = Date.now();
  const r = await apiFetch('/api/ai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider: choice.provider,
      model: choice.model,
      system: options.system || DEFAULT_SYSTEM,
      prompt,
      maxTokens: options.max_tokens || 1000,
      temperature: options.temperature ?? 1,
      usage: options.usage || 'interlude',
    }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || data.error || typeof data.text !== 'string') {
    const message = typeof data.error === 'string' ? data.error : 'Réponse invalide du fournisseur IA.';
    throw new Error(message);
  }
  let parsed: any;
  try {
    parsed = parseAiJson(data.text);
  } catch {
    throw new Error(`JSON invalide renvoyé par ${choice.provider}.`);
  }
  if (options.validate && !options.validate(parsed)) {
    throw new Error(`Réponse inattendue de ${choice.provider}.`);
  }
  return {
    data: parsed,
    provider: data.provider || choice.provider,
    model: data.model || choice.model,
    fallbackUsed: false,
    ms: Date.now() - started,
  };
}

// Appel avec secours automatique vers l'autre fournisseur (clé absente,
// erreur, refus/filtre, JSON invalide), puis null si tout échoue.
export async function callAi(
  choice: AiProviderChoice,
  prompt: string,
  options: Parameters<typeof callAiOnce>[2] = {}
): Promise<AiCallResult | null> {
  try {
    lastClaudeError = '';
    return await callAiOnce(choice, prompt, options);
  } catch (firstError: any) {
    const other: AiProvider = choice.provider === 'claude' ? 'gemini' : 'claude';
    const fallbackChoice: AiProviderChoice = {
      provider: other,
      model: defaultProviderChoice(options.usage || 'interlude').provider === other
        ? defaultProviderChoice(options.usage || 'interlude').model
        : other === 'claude' ? 'claude-sonnet-5-5' : 'gemini-3.8-flash',
    };
    try {
      const result = await callAiOnce(fallbackChoice, prompt, options);
      return { ...result, fallbackUsed: true };
    } catch (secondError: any) {
      lastClaudeError = secondError?.message || firstError?.message || 'Erreur IA inconnue';
      console.error('IA, les deux fournisseurs ont échoué :', lastClaudeError);
      return null;
    }
  }
}

function toStudioConfig(game: StudioGameType, raw: any): StudioConfig {
  // Ancienne signature : un template texte seul.
  if (typeof raw === 'string') return normalizeStudioConfig(game, { interlude: raw, finalScores: raw });
  return normalizeStudioConfig(game, raw);
}

export async function generateQuestions(
  gameType: GameType,
  theme: string,
  count: number = 10,
  diff: string = 'facile',
  studioRaw?: any
): Promise<Question[]> {
  const seed = Math.random().toString(36).slice(2, 8);

  if ((gameType === 'bingo_original' || gameType === 'loto_traditionnel')) {
    throw new Error('Le Bingo Original est un bingo à numéros : aucune génération de playlist.');
  }
  if (!isStudioGameType(gameType)) {
    throw new Error('La génération de packs concerne le Blind Test et les bingos musicaux.');
  }

  const config = toStudioConfig(gameType, studioRaw);
  const built = buildGenerationPrompt(gameType, config, { seed, theme, count, difficulty: diff });
  let prompt = built.prompt;
  const system = built.system;

  // Anti-répétition : on demande à l'IA d'éviter les questions déjà jouées ici
  const seen = lsGet<string[]>('bt:seen-questions') || [];
  if (seen.length) {
    prompt += `
Évite absolument ces questions déjà jouées : ${seen.slice(-40).join(' | ')}`;
  }

  const aiResult = await callAi(config.settings.providers.generation, prompt, {
    system, max_tokens: 4000, temperature: 0.9, usage: 'generation',
    validate: (d) => Array.isArray(d) && d.length > 0,
  });
  const result = aiResult?.data ?? null;
  if (!Array.isArray(result) || !result.length) {
    throw new Error(lastClaudeError ? `Génération IA impossible : ${lastClaudeError}` : 'Réponse invalide de l\'IA, réessaie.');
  }

  const seenSet = new Set(seen.map((t) => t.toLowerCase().trim()));
  const unique = result.filter((q: any) => {
    const key = String(q.question || q.title || '').toLowerCase().trim();
    if (!key || seenSet.has(key)) return false;
    seenSet.add(key);
    return true;
  });

  const questions: Question[] = unique.slice(0, count).map((q: any) => {
    const pos = Math.floor(Math.random() * 4);
    const choices = [...(q.choices || ['???', '???', '???'])];
    while (choices.length < 3) choices.push('???');
    choices.splice(pos, 0, q.artist);
    return {
      id: ts() + Math.random(),
      url: '',
      title: q.title || '',
      choices,
      answer: pos,
    };
  });

  lsSet('bt:seen-questions', [...seen, ...questions.map((q) => q.title)].slice(-200));
  return questions;
}

// Test admin du Studio IA : fausses données étiquetées comme telles,
// comparaison Claude vs Gemini côte à côte, sans secours masqué :
// chaque fournisseur répond ou échoue sous son propre nom.
export interface StudioTestEntry {
  provider: AiProvider;
  model: string;
  ms: number;
  text?: string;
  error?: string;
}

export async function testStudioComment(
  game: StudioGameType,
  block: 'interlude' | 'finalScores',
  config: StudioConfig
): Promise<{ entries: StudioTestEntry[]; styleLabel: string; chosen: AiProviderChoice }> {
  const players = [
    { id: 'exemple-lea', name: 'Léa (exemple)' },
    { id: 'exemple-hugo', name: 'Hugo (exemple)' },
    { id: 'exemple-mia', name: 'Mia (exemple)' },
    { id: 'exemple-noah', name: 'Noah (exemple)' },
  ];
  const scores = { 'exemple-lea': 900, 'exemple-hugo': 640, 'exemple-mia': 410, 'exemple-noah': 120 };
  const seed = Math.random().toString(36).slice(2, 6);

  const built = block === 'interlude'
    ? buildCommentPrompt(game, block, config, {
        seed, round: 3,
        answer: (game === 'bingo_original' || game === 'loto_traditionnel') ? '42 (numéro d’exemple)' : 'Bonne réponse d’exemple',
        correct: 2, total: 4,
        found: 'Léa (exemple), Hugo (exemple)',
        scores: 'Léa (exemple) 300pts | Hugo (exemple) 180pts | Mia (exemple) 90pts | Noah (exemple) 40pts',
        leader: 'Léa (exemple)', loser: 'Noah (exemple)',
        announcements: game === 'blindtest' ? 'aucune annonce cette manche' : '🎱 QUINE pour Léa (exemple) (+100 pts)',
        suspense: game === 'blindtest' ? 'personne à une case près' : 'Hugo (exemple) (plus qu’une case pour une ligne)',
        context: game === 'blindtest' ? '' : 'Événements de la manche : 🎱 QUINE pour Léa (exemple) (+100 pts).\nSuspense : Hugo (exemple) à une case d’une ligne.',
      })
    : buildCommentPrompt(game, block, config, {
        seed,
        ranking: players.map((p, i) => `${i + 1}. ${p.name} : ${scores[p.id as keyof typeof scores]} pts`).join('\n'),
        ecart: 780,
        playerIds: '{' + players.map((p) => `"${p.id}":"commentaire pour ${p.name}"`).join(',') + '}',
      });

  const chosen = config.settings.providers[block];
  const choices: AiProviderChoice[] = (['claude', 'gemini'] as AiProvider[]).map((provider) =>
    provider === chosen.provider
      ? chosen
      : { provider, model: provider === 'claude' ? 'claude-sonnet-5-5' : 'gemini-3.8-flash' }
  );

  const entries = await Promise.all(choices.map(async (choice): Promise<StudioTestEntry> => {
    const started = Date.now();
    try {
      const result = await callAiOnce(choice, built.prompt, {
        system: built.system,
        usage: block,
        validate: block === 'interlude'
          ? (d) => typeof d?.comment === 'string' && !!d.comment.trim()
          : (d) => typeof d?.globalComment === 'string' && !!d.globalComment.trim(),
      });
      const res = result.data;
      const text = block === 'interlude'
        ? `${res.emoji || ''} ${res.comment}`.trim()
        : [res.globalComment, players
            .map((pl) => res.playerComments?.[pl.id] ? `${pl.name} : ${res.playerComments[pl.id]}` : '')
            .filter(Boolean).join('\n')].filter(Boolean).join('\n');
      return { provider: result.provider, model: result.model, ms: result.ms, text };
    } catch (err: any) {
      return {
        provider: choice.provider,
        model: choice.model,
        ms: Date.now() - started,
        error: err?.message || 'Test IA impossible, réessaie.',
      };
    }
  }));

  return {
    entries,
    styleLabel: built.styleUsed ? `${built.styleUsed.emoji} ${built.styleUsed.label}` : '',
    chosen,
  };
}
