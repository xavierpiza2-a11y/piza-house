// Abstraction fournisseur IA côté serveur : Claude (Anthropic) et Gemini
// (Google AI). Les clés restent dans l'environnement du serveur, jamais
// exposées au client ni journalisées.

import { AI_MODELS, AiProvider, DEFAULT_CLAUDE_MODEL, DEFAULT_GEMINI_MODEL, StudioBlock } from '../lib/aiStudio';

export type AiUsage = StudioBlock;

export interface AiRequest {
  provider: AiProvider;
  model?: string;
  system?: string;
  prompt: string;
  maxTokens?: number;
  temperature?: number;
  usage?: AiUsage;
}

export interface AiResult {
  text: string;
  provider: AiProvider;
  model: string;
}

export class AiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type FetchFn = typeof fetch;
type Env = Record<string, string | undefined>;

const MAX_PROMPT_CHARS = 20000;
const MAX_SYSTEM_CHARS = 4000;
const MAX_TOKENS_CAP = 4000;
const TIMEOUT_MS = 45000;

export function providerConfigured(provider: AiProvider, env: Env = process.env): boolean {
  return provider === 'claude'
    ? !!(env.ANTHROPIC_API_KEY || env.CLAUDE_API_KEY)
    : !!(env.GEMINI_API_KEY || env.GOOGLE_AI_API_KEY);
}

export function defaultModel(provider: AiProvider, env: Env = process.env): string {
  if (provider === 'claude') return env.CLAUDE_MODEL?.trim() || DEFAULT_CLAUDE_MODEL;
  return env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
}

// Le fichier .env de l'instance règle le modèle effectif : CLAUDE_MODEL /
// GEMINI_MODEL, quand ils sont définis, priment sur le modèle transmis par
// le Studio IA. Sans eux, le choix Studio IA puis le défaut s'appliquent.
export function effectiveModel(provider: AiProvider, requested: string | undefined, env: Env = process.env): string {
  const fromEnv = provider === 'claude' ? env.CLAUDE_MODEL?.trim() : env.GEMINI_MODEL?.trim();
  return fromEnv || requested || defaultModel(provider, env);
}

// Statut admin : booléens et modèles par défaut uniquement, aucun secret.
export function aiProviderStatus(env: Env = process.env) {
  return {
    claude: { configured: providerConfigured('claude', env), model: defaultModel('claude', env) },
    gemini: { configured: providerConfigured('gemini', env), model: defaultModel('gemini', env) },
  };
}

export function validateAiRequest(body: any): Required<Omit<AiRequest, 'model'>> & { model?: string } {
  const provider = body?.provider;
  if (provider !== 'claude' && provider !== 'gemini') {
    throw new AiError(400, 'invalid', 'Fournisseur IA invalide (claude ou gemini).');
  }
  const prompt = body?.prompt;
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > MAX_PROMPT_CHARS) {
    throw new AiError(400, 'invalid', 'Requête IA invalide.');
  }
  const system = typeof body?.system === 'string' ? body.system.slice(0, MAX_SYSTEM_CHARS) : '';
  const usage: AiUsage = ['generation', 'interlude', 'finalScores'].includes(body?.usage)
    ? body.usage : 'interlude';
  const maxTokens = Math.min(MAX_TOKENS_CAP, Math.max(1, Math.floor(Number(body?.maxTokens) || 1000)));
  const temperature = typeof body?.temperature === 'number' && Number.isFinite(body.temperature)
    ? Math.min(2, Math.max(0, body.temperature)) : 1;
  let model: string | undefined;
  if (body?.model !== undefined) {
    if (typeof body.model !== 'string' || !AI_MODELS[provider].some((m) => m.id === body.model)) {
      throw new AiError(400, 'invalid', 'Modèle IA non autorisé pour ce fournisseur.');
    }
    model = body.model;
  }
  return { provider, model, system, prompt, maxTokens, temperature, usage };
}

async function fetchJson(fetchFn: FetchFn, url: string, init: RequestInit): Promise<any> {
  let resp: Response;
  try {
    resp = await fetchFn(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new AiError(502, 'upstream', 'Le fournisseur IA ne répond pas, réessaie.');
  }
  const data = await resp.json().catch(() => null);
  if (!resp.ok) {
    // Message fournisseur tronqué, sans jamais inclure de clé ni d'en-tête.
    const detail = String(data?.error?.message || data?.error || '').slice(0, 200);
    const refused = resp.status === 400 && /safety|blocked|refus/i.test(detail);
    throw new AiError(
      refused ? 422 : 502,
      refused ? 'refusal' : 'upstream',
      detail || `Le fournisseur IA a répondu ${resp.status}.`
    );
  }
  return data;
}

async function callClaude(req: ReturnType<typeof validateAiRequest>, env: Env, fetchFn: FetchFn): Promise<AiResult> {
  const apiKey = env.ANTHROPIC_API_KEY || env.CLAUDE_API_KEY;
  if (!apiKey) {
    throw new AiError(400, 'not_configured',
      'Clé ANTHROPIC_API_KEY non configurée dans l’environnement du serveur.');
  }
  const model = effectiveModel('claude', req.model, env);
  const data = await fetchJson(fetchFn, 'https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: req.maxTokens,
      temperature: Math.min(1, req.temperature),
      ...(req.system ? { system: req.system } : {}),
      messages: [{ role: 'user', content: req.prompt }],
    }),
  });
  if (data?.stop_reason === 'refusal') {
    throw new AiError(422, 'refusal', 'Claude a refusé de générer ce contenu.');
  }
  const text = (data?.content || [])
    .filter((c: any) => c?.type === 'text')
    .map((c: any) => c.text || '')
    .join('')
    .trim();
  if (!text) throw new AiError(502, 'invalid', 'Réponse vide de Claude.');
  return { text, provider: 'claude', model };
}

async function callGemini(req: ReturnType<typeof validateAiRequest>, env: Env, fetchFn: FetchFn): Promise<AiResult> {
  const apiKey = env.GEMINI_API_KEY || env.GOOGLE_AI_API_KEY;
  if (!apiKey) {
    throw new AiError(400, 'not_configured',
      'Clé GEMINI_API_KEY non configurée dans l’environnement du serveur.');
  }
  const model = effectiveModel('gemini', req.model, env);
  // Les tokens de réflexion comptent dans la sortie : on laisse de la marge
  // pour que le JSON ne soit jamais tronqué, réflexion au plus bas niveau
  // utile (LOW partout ; MINIMAL est refusé par gemini-3.8-flash).
  const data = await fetchJson(
    fetchFn,
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        ...(req.system ? { systemInstruction: { parts: [{ text: req.system }] } } : {}),
        contents: [{ role: 'user', parts: [{ text: req.prompt }] }],
        generationConfig: {
          temperature: req.temperature,
          maxOutputTokens: Math.min(8192, req.maxTokens + 1024),
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: req.usage === 'generation' ? 'MEDIUM' : 'LOW' },
        },
      }),
    }
  );
  const candidate = data?.candidates?.[0];
  const finish = candidate?.finishReason || data?.promptFeedback?.blockReason;
  if (finish && finish !== 'STOP' && finish !== 'MAX_TOKENS') {
    throw new AiError(422, 'refusal', 'Gemini a bloqué ou refusé de générer ce contenu.');
  }
  const text = (candidate?.content?.parts || [])
    .filter((part: any) => typeof part?.text === 'string' && !part.thought)
    .map((part: any) => part.text)
    .join('')
    .trim();
  if (!text) throw new AiError(502, 'invalid', 'Réponse vide de Gemini.');
  return { text, provider: 'gemini', model };
}

export async function callAiProvider(
  body: any,
  deps: { env?: Env; fetchFn?: FetchFn } = {}
): Promise<AiResult> {
  const req = validateAiRequest(body);
  const env = deps.env || process.env;
  const fetchFn = deps.fetchFn || fetch;
  return req.provider === 'claude' ? callClaude(req, env, fetchFn) : callGemini(req, env, fetchFn);
}
