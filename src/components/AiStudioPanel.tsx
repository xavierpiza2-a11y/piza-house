import React, { useEffect, useRef, useState } from 'react';
import { apiFetch, CONFIG_REF, dbGet, dbRemove, dbSet } from '../lib/api';
import { StudioTestEntry, testStudioComment } from '../lib/claude';
import {
  AI_MODELS,
  AI_PROVIDERS,
  AiProvider,
  Audience,
  BLOCK_VARIABLES,
  CommentLength,
  COMMENT_STYLES,
  copyStudioConfig,
  DECADES,
  defaultStudioConfig,
  defaultTemplate,
  GenerationDifficulty,
  isBlockCustom,
  isGameCustom,
  LanguageMix,
  lockedRules,
  normalizeStudioConfig,
  previewPrompt,
  resetStudioBlock,
  serializeStudioConfig,
  StudioBlock,
  StudioConfig,
  StudioGameType,
  STUDIO_GAMES,
  studioBlocksForGame,
  StyleIntensity,
  unknownVariables,
} from '../lib/aiStudio';

const BLOCK_META: Record<StudioBlock, { title: string; emoji: string; desc: string }> = {
  generation: {
    title: 'Génération de playlist',
    emoji: '✨',
    desc: 'Titres générés par l’IA puis vérifiés sur Deezer, rangés dans le dossier de ce jeu.',
  },
  interlude: {
    title: 'Commentaires de manche',
    emoji: '💬',
    desc: 'Xav commente entre les manches (style commun avec les scores finaux).',
  },
  finalScores: {
    title: 'Scores finaux',
    emoji: '🏆',
    desc: 'Xav analyse le podium en fin de partie (style commun avec les manches).',
  },
};

type ConfigMap = Record<StudioGameType, StudioConfig>;

const emptyMap = (): ConfigMap => ({
  blindtest: defaultStudioConfig('blindtest'),
  blind_survie: defaultStudioConfig('blind_survie'),
  bingo_classique: defaultStudioConfig('bingo_classique'),
  bingo_express: defaultStudioConfig('bingo_express'),
  bingo_defi: defaultStudioConfig('bingo_defi'),
  bingo_original: defaultStudioConfig('bingo_original'),
  loto_traditionnel: defaultStudioConfig('loto_traditionnel'),
  echelle_piza: defaultStudioConfig('echelle_piza'),
});

const Badge: React.FC<{ custom: boolean }> = ({ custom }) => (
  <span className={`ai-studio-badge ${custom ? 'custom' : ''}`}>
    {custom ? 'Personnalisé' : 'Par défaut'}
  </span>
);

function PillGroup<T extends string>(props: {
  label: string;
  value: T;
  options: { id: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="ai-studio-field">
      <div className="lbl">{props.label}</div>
      <div className="pill-row">
        {props.options.map((opt) => (
          <button
            key={opt.id}
            type="button"
            className={`pill ${props.value === opt.id ? 'active' : ''}`}
            onClick={() => props.onChange(opt.id)}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export const AiStudioPanel: React.FC = () => {
  const [configs, setConfigs] = useState<ConfigMap>(emptyMap);
  const [saved, setSaved] = useState<ConfigMap>(emptyMap);
  const [game, setGame] = useState<StudioGameType>('blindtest');
  const [openBlock, setOpenBlock] = useState<StudioBlock>('generation');
  const [advancedOpen, setAdvancedOpen] = useState<Partial<Record<StudioBlock, boolean>>>({});
  const [copyFrom, setCopyFrom] = useState<StudioGameType | ''>('');
  const [status, setStatus] = useState('');
  const [testState, setTestState] = useState<
    Partial<Record<StudioBlock, { loading?: boolean; entries?: StudioTestEntry[]; styleLabel?: string; error?: string }>>
  >({});
  const [providerStatus, setProviderStatus] = useState<
    Record<AiProvider, { configured: boolean; model: string }> | null
  >(null);
  const textareaRefs = useRef<Partial<Record<StudioBlock, HTMLTextAreaElement | null>>>({});

  useEffect(() => {
    let cancelled = false;
    dbGet<any>(`${CONFIG_REF}/prompts`).then((raw) => {
      if (cancelled) return;
      const map = emptyMap();
      for (const g of STUDIO_GAMES) map[g.id] = normalizeStudioConfig(g.id, raw?.[g.id]);
      setConfigs(map);
      setSaved(map);
    });
    apiFetch('/api/ai/status')
      .then((r) => r.json())
      .then((data) => { if (!cancelled && data?.claude && data?.gemini) setProviderStatus(data); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const config = configs[game];
  const dirty = JSON.stringify(config) !== JSON.stringify(saved[game]);
  const blocks = studioBlocksForGame(game);
  const gameMeta = STUDIO_GAMES.find((g) => g.id === game)!;

  const update = (next: StudioConfig) => {
    setConfigs((prev) => ({ ...prev, [game]: next }));
    setStatus('');
  };

  const switchGame = (next: StudioGameType) => {
    setGame(next);
    setCopyFrom('');
    setStatus('');
    setOpenBlock(studioBlocksForGame(next)[0]);
  };

  const handleSave = async () => {
    await dbSet(`${CONFIG_REF}/prompts/${game}`, serializeStudioConfig(config));
    setSaved((prev) => ({ ...prev, [game]: config }));
    setStatus(`✅ Studio IA ${gameMeta.name} enregistré.`);
  };

  const handleResetGame = async () => {
    if (!confirm(`Réinitialiser tout le Studio IA de ${gameMeta.name} ?`)) return;
    await dbRemove(`${CONFIG_REF}/prompts/${game}`);
    const fresh = defaultStudioConfig(game);
    setConfigs((prev) => ({ ...prev, [game]: fresh }));
    setSaved((prev) => ({ ...prev, [game]: fresh }));
    setStatus(`↺ ${gameMeta.name} revenu aux réglages par défaut.`);
  };

  const handleResetBlock = (block: StudioBlock) => {
    const note = block === 'generation'
      ? 'Réinitialiser la génération de ce jeu ?'
      : 'Réinitialiser ce bloc ? Le style commun des commentaires reviendra aussi par défaut.';
    if (!confirm(note)) return;
    update(resetStudioBlock(game, config, block));
    setStatus('Bloc réinitialisé — pense à enregistrer.');
  };

  const handleCopy = () => {
    if (!copyFrom || copyFrom === game) return;
    const sourceMeta = STUDIO_GAMES.find((g) => g.id === copyFrom)!;
    if (!confirm(`Copier les réglages Studio IA de ${sourceMeta.name} vers ${gameMeta.name} ?`)) return;
    update(copyStudioConfig(configs[copyFrom], copyFrom, game, config));
    setStatus(`📋 Réglages copiés depuis ${sourceMeta.name} — pense à enregistrer.`);
  };

  const setCommentSetting = <K extends keyof StudioConfig['settings']['comments']>(
    key: K,
    value: StudioConfig['settings']['comments'][K]
  ) => update({
    ...config,
    settings: { ...config.settings, comments: { ...config.settings.comments, [key]: value } },
  });

  const setGenerationSetting = <K extends keyof StudioConfig['settings']['generation']>(
    key: K,
    value: StudioConfig['settings']['generation'][K]
  ) => update({
    ...config,
    settings: { ...config.settings, generation: { ...config.settings.generation, [key]: value } },
  });

  const toggleDecade = (decade: string) => {
    const current = config.settings.generation.decades;
    const next = current.includes(decade)
      ? current.filter((d) => d !== decade)
      : DECADES.filter((d) => [...current, decade].includes(d));
    setGenerationSetting('decades', next);
  };

  const setTemplate = (block: StudioBlock, value: string) => {
    const templates = { ...config.templates };
    if (!value.trim() || value === defaultTemplate(game, block)) delete templates[block];
    else templates[block] = value;
    update({ ...config, templates });
  };

  const insertVariable = (block: StudioBlock, name: string) => {
    const el = textareaRefs.current[block];
    const current = config.templates[block] || defaultTemplate(game, block);
    const token = `{${name}}`;
    if (el && typeof el.selectionStart === 'number') {
      const start = el.selectionStart;
      const end = el.selectionEnd ?? start;
      setTemplate(block, current.slice(0, start) + token + current.slice(end));
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start + token.length, start + token.length);
      });
    } else {
      setTemplate(block, `${current} ${token}`);
    }
  };

  const handleTest = async (block: 'interlude' | 'finalScores') => {
    setTestState((prev) => ({ ...prev, [block]: { loading: true } }));
    try {
      const result = await testStudioComment(game, block, config);
      setTestState((prev) => ({ ...prev, [block]: { entries: result.entries, styleLabel: result.styleLabel } }));
    } catch (err: any) {
      setTestState((prev) => ({
        ...prev,
        [block]: { error: err?.message || 'Test IA impossible, réessaie.' },
      }));
    }
  };

  const setProviderChoice = (block: StudioBlock, provider: AiProvider, model?: string) => update({
    ...config,
    settings: {
      ...config.settings,
      providers: {
        ...config.settings.providers,
        [block]: { provider, model: model || AI_MODELS[provider][0].id },
      },
    },
  });

  const renderProviderSettings = (block: StudioBlock) => {
    const choice = config.settings.providers[block];
    const other: AiProvider = choice.provider === 'claude' ? 'gemini' : 'claude';
    const otherLabel = AI_PROVIDERS.find((x) => x.id === other)?.label;
    return (
      <>
        <div className="ai-studio-field">
          <div className="lbl">Fournisseur IA pour cet usage</div>
          <div className="pill-row">
            {AI_PROVIDERS.map((provider) => (
              <button
                key={provider.id}
                type="button"
                className={`pill ${choice.provider === provider.id ? 'active' : ''}`}
                onClick={() => setProviderChoice(block, provider.id)}
              >
                {provider.emoji} {provider.label}
                {providerStatus && !providerStatus[provider.id].configured ? ' (non configuré)' : ''}
              </button>
            ))}
          </div>
          <p className="ai-studio-hint">
            Secours automatique : si {AI_PROVIDERS.find((x) => x.id === choice.provider)?.label} est
            indisponible, refuse ou répond mal, {otherLabel} prend le relais.
          </p>
        </div>
        <div className="ai-studio-field">
          <div className="lbl">Modèle</div>
          <div className="pill-row">
            {AI_MODELS[choice.provider].map((model) => (
              <button
                key={model.id}
                type="button"
                className={`pill ${choice.model === model.id ? 'active' : ''}`}
                title={model.desc}
                onClick={() => setProviderChoice(block, choice.provider, model.id)}
              >
                {model.label}
              </button>
            ))}
          </div>
          <p className="ai-studio-hint">
            {AI_MODELS[choice.provider].find((m) => m.id === choice.model)?.desc}
            {' '}({choice.model})
          </p>
        </div>
      </>
    );
  };

  const renderSimpleSettings = (block: StudioBlock) => {
    if (block === 'generation') {
      const gen = config.settings.generation;
      return (
        <>
          {renderProviderSettings(block)}
          <PillGroup<GenerationDifficulty>
            label="Difficulté par défaut"
            value={gen.difficulty}
            options={[
              { id: 'facile', label: '😊 Facile' },
              { id: 'moyen', label: '🎯 Moyen' },
              { id: 'difficile', label: '🔥 Difficile' },
            ]}
            onChange={(v) => setGenerationSetting('difficulty', v)}
          />
          <div className="ai-studio-field">
            <div className="lbl">Décennies</div>
            <div className="pill-row">
              <button
                type="button"
                className={`pill ${gen.decades.length === 0 ? 'active' : ''}`}
                onClick={() => setGenerationSetting('decades', [])}
              >
                Toutes
              </button>
              {DECADES.map((d) => (
                <button
                  key={d}
                  type="button"
                  className={`pill ${gen.decades.includes(d) ? 'active' : ''}`}
                  onClick={() => toggleDecade(d)}
                >
                  Années {d}
                </button>
              ))}
            </div>
          </div>
          <PillGroup<LanguageMix>
            label="Français / international"
            value={gen.languageMix}
            options={[
              { id: 'surtout-francais', label: '🇫🇷 Surtout français' },
              { id: 'equilibre', label: '⚖️ Équilibré' },
              { id: 'surtout-international', label: '🌍 Surtout international' },
            ]}
            onChange={(v) => setGenerationSetting('languageMix', v)}
          />
          <PillGroup<Audience>
            label="Public"
            value={gen.audience}
            options={[
              { id: 'famille', label: '👨‍👩‍👧 Famille' },
              { id: 'tout-public', label: '🎉 Tout public' },
              { id: 'connaisseurs', label: '🎧 Connaisseurs' },
            ]}
            onChange={(v) => setGenerationSetting('audience', v)}
          />
        </>
      );
    }

    const comments = config.settings.comments;
    const selectedStyle = COMMENT_STYLES.find((s) => s.id === comments.style);
    return (
      <>
        {renderProviderSettings(block)}
        <div className="ai-studio-field">
          <div className="lbl">Style de réponse de Xav</div>
          <div className="pill-row">
            {COMMENT_STYLES.map((style) => (
              <button
                key={style.id}
                type="button"
                className={`pill ${comments.style === style.id ? 'active' : ''}`}
                onClick={() => setCommentSetting('style', style.id)}
              >
                {style.emoji} {style.label}
              </button>
            ))}
          </div>
          {selectedStyle && <p className="ai-studio-hint">{selectedStyle.desc}</p>}
        </div>
        <PillGroup<StyleIntensity>
          label="Intensité du style"
          value={comments.intensity}
          options={[
            { id: 'doux', label: '🌤️ Doux' },
            { id: 'normal', label: '🔥 Normal' },
            { id: 'a-fond', label: '🌋 À fond' },
          ]}
          onChange={(v) => setCommentSetting('intensity', v)}
        />
        <PillGroup<CommentLength>
          label="Longueur des commentaires"
          value={comments.length}
          options={[
            { id: 'tres-court', label: '⚡ Très court' },
            { id: 'court', label: '✂️ Court' },
            { id: 'normal', label: '💬 Normal' },
          ]}
          onChange={(v) => setCommentSetting('length', v)}
        />
      </>
    );
  };

  const renderAdvanced = (block: StudioBlock) => {
    const template = config.templates[block] || defaultTemplate(game, block);
    const unknown = unknownVariables(template, block);
    const test = testState[block];
    return (
      <div className="ai-studio-advanced">
        <div className="lbl">Texte d’instruction (mode avancé)</div>
        <textarea
          ref={(el) => { textareaRefs.current[block] = el; }}
          className="inp ai-studio-textarea"
          value={template}
          onChange={(e) => setTemplate(block, e.target.value)}
          rows={7}
        />
        <div className="lbl">Variables — un tap pour insérer</div>
        <div className="pill-row ai-studio-vars">
          {BLOCK_VARIABLES[block].map((v) => (
            <button
              key={v.name}
              type="button"
              className="pill ai-studio-var"
              title={v.label}
              onClick={() => insertVariable(block, v.name)}
            >
              {`{${v.name}}`}
            </button>
          ))}
        </div>
        {unknown.length > 0 && (
          <p className="ai-studio-warning" role="alert">
            ⚠️ Variable{unknown.length > 1 ? 's' : ''} inconnue{unknown.length > 1 ? 's' : ''} :{' '}
            {unknown.map((u) => `{${u}}`).join(', ')} — elle{unknown.length > 1 ? 's' : ''} sera
            {unknown.length > 1 ? 'ont' : ''} retirée{unknown.length > 1 ? 's' : ''} du prompt envoyé.
          </p>
        )}
        {block === 'generation' && (
          <p className="ai-studio-hint">
            Fournisseur choisi : {config.settings.providers.generation.provider === 'claude' ? '🟠 Claude' : '🔵 Gemini'}
            {' '}· {config.settings.providers.generation.model} — aperçu seulement,
            aucune génération complète depuis l’admin.
          </p>
        )}
        <div className="lbl">Aperçu du prompt final (données d’exemple)</div>
        <pre className="ai-studio-preview">{previewPrompt(game, block, config)}</pre>
        <div className="lbl">🔒 Règles verrouillées, ajoutées automatiquement</div>
        <pre className="ai-studio-preview locked">
          {lockedRules(game, block, block === 'generation'
            ? (game === 'bingo_express' ? 25 : game === 'blindtest' ? 10 : 40)
            : undefined)}
        </pre>
        {block !== 'generation' && (
          <div className="ai-studio-test">
            <button
              type="button"
              className="btn btn-secondary text-xs"
              disabled={!!test?.loading}
              onClick={() => handleTest(block)}
            >
              {test?.loading ? '⏳ Claude et Gemini réfléchissent…' : '🧪 Comparer Claude vs Gemini (fausses données)'}
            </button>
            <p className="ai-studio-hint">
              Appels réels aux deux fournisseurs, joueurs et scores d’exemple uniquement,
              sans secours masqué : chacun répond sous son nom.
            </p>
            {test?.entries && (
              <div role="status">
                {test.styleLabel && <div className="ai-studio-hint">Style utilisé : {test.styleLabel}</div>}
                <div className="ai-studio-compare">
                  {test.entries.map((entry) => (
                    <div key={entry.provider} className="ai-studio-test-result">
                      <div className="ai-studio-hint">
                        {entry.provider === 'claude' ? '🟠 Claude' : '🔵 Gemini'} · {entry.model}
                        {' '}· {(entry.ms / 1000).toFixed(1)} s
                        {config.settings.providers[block].provider === entry.provider ? ' · choix actuel' : ''}
                      </div>
                      {entry.text
                        ? <div style={{ whiteSpace: 'pre-wrap' }}>{entry.text}</div>
                        : <div className="ai-studio-warning">⚠️ {entry.error}</div>}
                    </div>
                  ))}
                </div>
              </div>
            )}
            {test?.error && <p className="ai-studio-warning" role="alert">⚠️ {test.error}</p>}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="admin-section ai-studio">
      <div className="admin-section-title">🎛️ Studio IA — prompts par jeu</div>
      <p className="ai-studio-hint" style={{ marginBottom: 12 }}>
        Réglages simples d’abord, texte avancé si tu veux. Chaque jeu a ses propres
        réglages ; le Bingo Original et le Loto traditionnel n’ont pas de génération, que des numéros.
      </p>

      {providerStatus && (
        <div className="ai-studio-test-result" role="status" style={{ marginBottom: 12 }}>
          <div>
            🟠 Claude : {providerStatus.claude.configured ? '✅ configuré' : '❌ non configuré'}
            {' '}· modèle effectif {providerStatus.claude.model}
            <br />
            🔵 Gemini : {providerStatus.gemini.configured ? '✅ configuré' : '❌ non configuré'}
            {' '}· modèle effectif {providerStatus.gemini.model}
            <p className="ai-studio-hint" style={{ marginTop: 6 }}>
              CLAUDE_MODEL et GEMINI_MODEL dans le fichier .env du serveur règlent le modèle effectif.
            </p>
          </div>
          {!providerStatus.gemini.configured && (
            <p className="ai-studio-hint" style={{ marginTop: 6 }}>
              Pour activer Gemini, ajoute <strong>GEMINI_API_KEY</strong> dans l’environnement
              du serveur (fichier env de l’instance), puis redémarre le conteneur.
              En attendant, les usages réglés sur Gemini basculent automatiquement sur Claude.
            </p>
          )}
          {!providerStatus.claude.configured && (
            <p className="ai-studio-hint" style={{ marginTop: 6 }}>
              Pour activer Claude, ajoute <strong>ANTHROPIC_API_KEY</strong> dans l’environnement
              du serveur, puis redémarre le conteneur.
            </p>
          )}
        </div>
      )}

      <div className="pill-row mb-3.5">
        {STUDIO_GAMES.map((g) => (
          <button
            key={g.id}
            type="button"
            className={`pill ${game === g.id ? 'active' : ''}`}
            onClick={() => switchGame(g.id)}
          >
            {g.emoji} {g.name}
            {isGameCustom(g.id, configs[g.id]) ? ' •' : ''}
          </button>
        ))}
      </div>

      <div className="ai-studio-game-head">
        <span className="font-extrabold text-sm">{gameMeta.emoji} {gameMeta.name}</span>
        <Badge custom={isGameCustom(game, config)} />
        {dirty && <span className="ai-studio-badge dirty">Non enregistré</span>}
      </div>

      {blocks.map((block) => {
        const meta = BLOCK_META[block];
        const open = openBlock === block;
        return (
          <div key={block} className="ai-studio-block">
            <button
              type="button"
              className="ai-studio-block-head"
              aria-expanded={open}
              onClick={() => setOpenBlock(open ? ('' as StudioBlock) : block)}
            >
              <span>{meta.emoji} {meta.title}</span>
              <span className="ai-studio-block-head-right">
                <Badge custom={isBlockCustom(game, config, block)} />
                <span aria-hidden="true">{open ? '▾' : '▸'}</span>
              </span>
            </button>
            {open && (
              <div className="ai-studio-block-body">
                <p className="ai-studio-hint">{meta.desc}</p>
                {renderSimpleSettings(block)}
                <button
                  type="button"
                  className="btn btn-ghost text-xs ai-studio-advanced-toggle"
                  aria-expanded={!!advancedOpen[block]}
                  onClick={() => setAdvancedOpen((prev) => ({ ...prev, [block]: !prev[block] }))}
                >
                  {advancedOpen[block] ? '▾ Masquer le mode avancé' : '▸ Mode avancé : texte, variables, aperçu'}
                </button>
                {advancedOpen[block] && renderAdvanced(block)}
                <button
                  type="button"
                  className="btn btn-secondary text-xs"
                  onClick={() => handleResetBlock(block)}
                >
                  ↺ Réinitialiser ce bloc
                </button>
              </div>
            )}
          </div>
        );
      })}

      <div className="ai-studio-field" style={{ marginTop: 14 }}>
        <div className="lbl">Copier les réglages depuis un autre jeu</div>
        <div className="pill-row">
          {STUDIO_GAMES.filter((g) => g.id !== game).map((g) => (
            <button
              key={g.id}
              type="button"
              className={`pill ${copyFrom === g.id ? 'active' : ''}`}
              onClick={() => setCopyFrom(g.id)}
            >
              {g.emoji} {g.name}
            </button>
          ))}
          <button
            type="button"
            className="pill"
            disabled={!copyFrom}
            style={{ opacity: copyFrom ? 1 : 0.45 }}
            onClick={handleCopy}
          >
            📋 Copier vers {gameMeta.name}
          </button>
        </div>
      </div>

      <div className="flex gap-2" style={{ marginTop: 14 }}>
        <button type="button" className="btn btn-secondary flex-1 text-xs" onClick={handleResetGame}>
          ↺ Réinitialiser le jeu
        </button>
        <button type="button" className="btn btn-primary flex-1 text-xs" onClick={handleSave}>
          💾 Enregistrer {gameMeta.name}
        </button>
      </div>
      {status && <p className="ai-studio-status" role="status">{status}</p>}
    </div>
  );
};
