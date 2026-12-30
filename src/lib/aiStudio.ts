// Studio IA par jeu : réglages simples, styles de réponse, templates avancés
// et construction des prompts. Module pur (aucun accès réseau/stockage) pour
// être testable et partagé entre l'admin, le setup et la génération.

export type StudioGameType =
  | 'blindtest'
  | 'blind_survie'
  | 'bingo_classique'
  | 'bingo_express'
  | 'bingo_defi'
  | 'bingo_original'
  | 'loto_traditionnel'
  | 'echelle_piza';

export const STUDIO_GAMES: { id: StudioGameType; name: string; emoji: string }[] = [
  { id: 'blindtest', name: 'Blind Test', emoji: '🎤' },
  { id: 'blind_survie', name: 'Blind Test Survie', emoji: '❤️' },
  { id: 'bingo_classique', name: 'Bingo musical Classique', emoji: '🎱' },
  { id: 'bingo_express', name: 'Bingo musical Express', emoji: '⚡' },
  { id: 'bingo_defi', name: 'Bingo musical Défi', emoji: '🎭' },
  { id: 'bingo_original', name: 'Bingo Original', emoji: '⭐' },
  { id: 'loto_traditionnel', name: 'Loto traditionnel', emoji: '🎱' },
  { id: 'echelle_piza', name: 'Échelle Piza', emoji: '🪜' },
];

export const isStudioGameType = (t?: string): t is StudioGameType =>
  !!t && STUDIO_GAMES.some((g) => g.id === t);

export type StudioBlock = 'generation' | 'interlude' | 'finalScores';

export function studioBlocksForGame(game: StudioGameType): StudioBlock[] {
  // L'Original est un bingo à numéros en défilement continu : aucune
  // génération de playlist, aucun interlude pendant la partie. Seuls les
  // commentaires de scores finaux restent.
  if (game === 'blind_survie') return ['interlude', 'finalScores'];
  return game === 'bingo_original' || game === 'loto_traditionnel' || game === 'echelle_piza'
    ? ['finalScores']
    : ['generation', 'interlude', 'finalScores'];
}

export type CommentStyle =
  | 'drole'
  | 'vulgaire'
  | 'mechant'
  | 'humour-noir'
  | 'taquin'
  | 'jeux-de-mots'
  | 'absurde'
  | 'commentateur-sportif'
  | 'presentateur-tele'
  | 'melange-surprise';

export interface CommentStyleDef {
  id: CommentStyle;
  label: string;
  emoji: string;
  desc: string;
  instruction: string;
}

export const COMMENT_STYLES: CommentStyleDef[] = [
  {
    id: 'drole', label: 'Drôle', emoji: '😂',
    desc: 'Humour de soirée, direct et bon enfant.',
    instruction:
      'Style DRÔLE : humour de soirée direct, comparaisons imagées, chute nette. ' +
      'Exemple de tournure : « Léa a reconnu le titre avant même le refrain, la sono est jalouse. »',
  },
  {
    id: 'vulgaire', label: 'Vulgaire', emoji: '🤬',
    desc: 'Jurons de comptoir entre proches, sans filtre.',
    instruction:
      'Style VULGAIRE : parle comme au comptoir entre potes, jurons et expressions crues assumés ' +
      '(« putain », « bordel », « merde »…), phrases qui claquent. La vulgarité vise la situation, ' +
      'le score et les ratés du jeu, jamais une insulte identitaire. ' +
      'Exemple de tournure : « Putain, Hugo, trois manches à côté de la plaque, même le juke-box a honte. »',
  },
  {
    id: 'mechant', label: 'Méchant', emoji: '😈',
    desc: 'Piques cinglantes sur les scores et les ratés.',
    instruction:
      'Style MÉCHANT : piques cinglantes et moquerie assumée sur les scores, la lenteur et les ratés ' +
      'dans le jeu. C’est le présentateur qui chambre sans pitié, comme entre proches qui ont choisi ce style. ' +
      'Exemple de tournure : « Hugo, ton score est tellement bas qu’il sert de sous-sol au classement. »',
  },
  {
    id: 'humour-noir', label: 'Humour noir', emoji: '💀',
    desc: 'Macabre léger et fictif, second degré.',
    instruction:
      'Style HUMOUR NOIR : macabre léger, images d’enterrement fictif du score, de la grille ou de la dignité ' +
      'musicale, toujours au second degré et uniquement sur le jeu. Aucune référence à un deuil, une maladie ' +
      'ou un événement réel. Exemple de tournure : « On enterre la grille de Hugo, elle n’a même pas eu le temps de souffrir. »',
  },
  {
    id: 'taquin', label: 'Taquin', emoji: '😏',
    desc: 'Chambrage affectueux, clins d’œil.',
    instruction:
      'Style TAQUIN : chambrage affectueux, clins d’œil, fausse mauvaise foi, on titille sans blesser. ' +
      'Exemple de tournure : « Léa fait semblant de réfléchir, mais on sait tous qu’elle connaissait la réponse. »',
  },
  {
    id: 'jeux-de-mots', label: 'Jeux de mots', emoji: '🃏',
    desc: 'Calembours et références musicales.',
    instruction:
      'Style JEUX DE MOTS : au moins un calembour ou une référence détournée au titre, à l’artiste, ' +
      'au numéro ou au bingo dans chaque commentaire. Exemple de tournure : « Hugo a cartonné… enfin, surtout les autres. »',
  },
  {
    id: 'absurde', label: 'Absurde', emoji: '🦄',
    desc: 'Comparaisons délirantes, logique en vacances.',
    instruction:
      'Style ABSURDE : comparaisons délirantes et logique en vacances, images impossibles mais compréhensibles. ' +
      'Exemple de tournure : « Le score de Hugo vient d’être dépassé par un grille-pain en vacances. »',
  },
  {
    id: 'commentateur-sportif', label: 'Commentateur sportif', emoji: '🏟️',
    desc: 'Finale de coupe du monde à chaque manche.',
    instruction:
      'Style COMMENTATEUR SPORTIF : commente comme une finale de coupe du monde, suspense, statistiques inventées ' +
      'sur le jeu, envolées lyriques sur un tampon ou une réponse. ' +
      'Exemple de tournure : « INCROYABLE, Léa tamponne à la dernière seconde, le salon est debout ! »',
  },
  {
    id: 'presentateur-tele', label: 'Présentateur télé', emoji: '📺',
    desc: 'Grand show, applaudissements, suspense de plateau.',
    instruction:
      'Style PRÉSENTATEUR TÉLÉ : grand show de plateau, annonces solennelles, suspense fabriqué, ' +
      'applaudissements imaginaires et formules de prime time. ' +
      'Exemple de tournure : « Mesdames et messieurs, sous vos applaudissements, le carton plein de Léa ! »',
  },
  {
    id: 'melange-surprise', label: 'Mélange surprise', emoji: '🎲',
    desc: 'Un style tiré au sort à chaque commentaire.',
    instruction: 'Style MÉLANGE SURPRISE : un style est tiré au sort à chaque commentaire.',
  },
];

export const CONCRETE_STYLES = COMMENT_STYLES.filter((s) => s.id !== 'melange-surprise');

export function resolveCommentStyle(
  style: CommentStyle,
  rand: () => number = Math.random
): CommentStyleDef {
  if (style !== 'melange-surprise') {
    return COMMENT_STYLES.find((s) => s.id === style) || COMMENT_STYLES[0];
  }
  const idx = Math.min(CONCRETE_STYLES.length - 1, Math.floor(rand() * CONCRETE_STYLES.length));
  return CONCRETE_STYLES[idx];
}

// ── Fournisseurs IA, choix par usage ──

export type AiProvider = 'claude' | 'gemini';

export interface AiProviderChoice { provider: AiProvider; model: string; }

export const AI_PROVIDERS: { id: AiProvider; label: string; emoji: string }[] = [
  { id: 'claude', label: 'Claude', emoji: '🟠' },
  { id: 'gemini', label: 'Gemini', emoji: '🔵' },
];

export const DEFAULT_CLAUDE_MODEL = 'claude-sonnet-5-5';
export const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';
// Ancien défaut Studio IA : migré vers le nouveau défaut lors de la
// normalisation, car il n'était pas un choix distinct proposé à l'admin.
export const LEGACY_DEFAULT_CLAUDE_MODEL = 'claude-sonnet-4-6';

export const AI_MODELS: Record<AiProvider, { id: string; label: string; desc: string }[]> = {
  claude: [
    { id: DEFAULT_CLAUDE_MODEL, label: 'Sonnet 5.5', desc: 'Qualité et nuance, génération de playlists.' },
  ],
  gemini: [
    { id: 'gemini-3.8-flash', label: 'Flash 3.8', desc: 'Rapide, défaut des commentaires.' },
    { id: 'gemini-3.5-flash-lite', label: 'Flash-Lite 3.5', desc: 'Économique, commentaires courts.' },
    { id: 'gemini-3.1-flash-lite', label: 'Flash-Lite 3.1', desc: 'Le plus économique.' },
  ],
};

export function defaultProviderChoice(block: StudioBlock): AiProviderChoice {
  return block === 'generation'
    ? { provider: 'claude', model: DEFAULT_CLAUDE_MODEL }
    : { provider: 'gemini', model: DEFAULT_GEMINI_MODEL };
}

export function normalizeProviderChoice(block: StudioBlock, raw: any): AiProviderChoice {
  const fallback = defaultProviderChoice(block);
  const provider: AiProvider = raw?.provider === 'gemini' || raw?.provider === 'claude'
    ? raw.provider : fallback.provider;
  const models = AI_MODELS[provider];
  const rawModel = provider === 'claude' && raw?.model === LEGACY_DEFAULT_CLAUDE_MODEL
    ? DEFAULT_CLAUDE_MODEL
    : raw?.model;
  const model = models.some((m) => m.id === rawModel) ? rawModel : models[0].id;
  return { provider, model };
}

export type StyleIntensity = 'doux' | 'normal' | 'a-fond';
export type CommentLength = 'tres-court' | 'court' | 'normal';
export type GenerationDifficulty = 'facile' | 'moyen' | 'difficile';
export type LanguageMix = 'surtout-francais' | 'equilibre' | 'surtout-international';
export type Audience = 'famille' | 'tout-public' | 'connaisseurs';

export const DECADES = ['70', '80', '90', '2000', '2010', '2020'] as const;

export interface StudioSettings {
  comments: {
    style: CommentStyle;
    intensity: StyleIntensity;
    length: CommentLength;
  };
  generation: {
    difficulty: GenerationDifficulty;
    decades: string[]; // [] = toutes
    languageMix: LanguageMix;
    audience: Audience;
  };
  providers: Record<StudioBlock, AiProviderChoice>;
}

export interface StudioConfig {
  version: 2;
  settings: StudioSettings;
  templates: Partial<Record<StudioBlock, string>>;
}

export function defaultStudioSettings(game: StudioGameType): StudioSettings {
  const generation: StudioSettings['generation'] = {
    difficulty: 'facile',
    decades: [],
    languageMix: 'equilibre',
    audience: 'famille',
  };
  if (game === 'bingo_defi') {
    generation.difficulty = 'moyen';
    generation.audience = 'tout-public';
  }
  if (game === 'blindtest' || game === 'blind_survie') generation.audience = 'tout-public';
  return {
    comments: { style: 'drole', intensity: 'normal', length: 'court' },
    generation,
    providers: {
      generation: defaultProviderChoice('generation'),
      interlude: defaultProviderChoice('interlude'),
      finalScores: defaultProviderChoice('finalScores'),
    },
  };
}

export function defaultStudioConfig(game: StudioGameType): StudioConfig {
  return { version: 2, settings: defaultStudioSettings(game), templates: {} };
}

const oneOf = <T extends string>(value: any, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value) ? value : fallback;

// Anciens prompts par défaut (avant Studio IA) : s'ils ont été sauvegardés
// tels quels, ce ne sont pas des personnalisations.
export const LEGACY_DEFAULT_INTERLUDE = `[SEED:{seed}] Manche {round} terminée. Bonne réponse : "{answer}".
Joueurs ayant trouvé ({correct}/{total}) : {found}
Scores : {scores}
Leader : {leader} | Lanterne rouge : {loser}

Génère un commentaire COURT (1 phrase, 15 mots max). Direct et drôle.
JAMAIS "Quelle manche !" ou "Bien joué !".
Réponds UNIQUEMENT avec ce JSON :
{"comment":"ta phrase","emoji":"1 emoji"}`;

export const LEGACY_DEFAULT_FINAL = `[SEED:{seed}] Blind test terminé ! Classement :
{ranking}
Écart 1er/dernier : {ecart} pts

Commentaire global : 1 phrase (15 mots), résume la soirée avec humour.
Chaque joueur : 1 phrase courte selon son rang.
Réponds UNIQUEMENT avec ce JSON :
{"globalComment":"phrase","playerComments":{playerIds}}`;

// Lecture tolérante : nouvelle forme {version, settings, templates},
// ancienne forme {interlude, finalScores} (reprise sans perte en template
// avancé personnalisé), ou rien.
export function normalizeStudioConfig(game: StudioGameType, raw: any): StudioConfig {
  const defaults = defaultStudioSettings(game);
  const data = raw && typeof raw === 'object' ? raw : {};
  const s = data.settings && typeof data.settings === 'object' ? data.settings : {};
  const comments = s.comments && typeof s.comments === 'object' ? s.comments : {};
  const generation = s.generation && typeof s.generation === 'object' ? s.generation : {};

  const settings: StudioSettings = {
    comments: {
      style: oneOf(comments.style, COMMENT_STYLES.map((x) => x.id), defaults.comments.style),
      intensity: oneOf(comments.intensity, ['doux', 'normal', 'a-fond'] as const, defaults.comments.intensity),
      length: oneOf(comments.length, ['tres-court', 'court', 'normal'] as const, defaults.comments.length),
    },
    generation: {
      difficulty: oneOf(generation.difficulty, ['facile', 'moyen', 'difficile'] as const, defaults.generation.difficulty),
      decades: Array.isArray(generation.decades)
        ? DECADES.filter((d) => generation.decades.map(String).includes(d))
        : [...defaults.generation.decades],
      languageMix: oneOf(
        generation.languageMix,
        ['surtout-francais', 'equilibre', 'surtout-international'] as const,
        defaults.generation.languageMix
      ),
      audience: oneOf(generation.audience, ['famille', 'tout-public', 'connaisseurs'] as const, defaults.generation.audience),
    },
    providers: {
      generation: normalizeProviderChoice('generation', s.providers?.generation),
      interlude: normalizeProviderChoice('interlude', s.providers?.interlude),
      finalScores: normalizeProviderChoice('finalScores', s.providers?.finalScores),
    },
  };

  const templates: Partial<Record<StudioBlock, string>> = {};
  const rawTemplates = data.templates && typeof data.templates === 'object' ? data.templates : {};
  for (const block of ['generation', 'interlude', 'finalScores'] as StudioBlock[]) {
    const value = rawTemplates[block];
    if (typeof value === 'string' && value.trim()) templates[block] = value;
  }
  // Ancienne forme : interlude/finalScores à la racine.
  if (!templates.interlude && typeof data.interlude === 'string' && data.interlude.trim()
      && data.interlude !== LEGACY_DEFAULT_INTERLUDE) {
    templates.interlude = data.interlude;
  }
  if (!templates.finalScores && typeof data.finalScores === 'string' && data.finalScores.trim()
      && data.finalScores !== LEGACY_DEFAULT_FINAL) {
    templates.finalScores = data.finalScores;
  }
  if (game === 'bingo_original' || game === 'loto_traditionnel' || game === 'echelle_piza' || game === 'blind_survie') delete templates.generation;

  return { version: 2, settings, templates };
}

// Forme stockée sous prompts/{game}. Les miroirs interlude/finalScores
// gardent l'ancienne lecture possible et écrasent proprement les anciennes
// valeurs (null quand le template avancé a été retiré).
export function serializeStudioConfig(config: StudioConfig): Record<string, any> {
  return {
    version: 2,
    settings: config.settings,
    templates: config.templates,
    interlude: config.templates.interlude || null,
    finalScores: config.templates.finalScores || null,
  };
}

const sameJson = (a: any, b: any) => JSON.stringify(a) === JSON.stringify(b);

export function isBlockCustom(game: StudioGameType, config: StudioConfig, block: StudioBlock): boolean {
  const defaults = defaultStudioSettings(game);
  if (config.templates[block]) return true;
  if (!sameJson(config.settings.providers[block], defaults.providers[block])) return true;
  if (block === 'generation') return !sameJson(config.settings.generation, defaults.generation);
  return !sameJson(config.settings.comments, defaults.comments);
}

export function isGameCustom(game: StudioGameType, config: StudioConfig): boolean {
  return studioBlocksForGame(game).some((block) => isBlockCustom(game, config, block));
}

export function resetStudioBlock(
  game: StudioGameType,
  config: StudioConfig,
  block: StudioBlock
): StudioConfig {
  const defaults = defaultStudioSettings(game);
  const next: StudioConfig = {
    version: 2,
    settings: {
      comments: { ...config.settings.comments },
      generation: { ...config.settings.generation, decades: [...config.settings.generation.decades] },
      providers: {
        generation: { ...config.settings.providers.generation },
        interlude: { ...config.settings.providers.interlude },
        finalScores: { ...config.settings.providers.finalScores },
      },
    },
    templates: { ...config.templates },
  };
  delete next.templates[block];
  next.settings.providers[block] = defaultProviderChoice(block);
  if (block === 'generation') {
    next.settings.generation = { ...defaults.generation, decades: [...defaults.generation.decades] };
  } else {
    // Le style est commun aux commentaires de manche et finaux :
    // réinitialiser un bloc commentaires réinitialise ces réglages communs.
    next.settings.comments = { ...defaults.comments };
  }
  return next;
}

export function copyStudioConfig(
  source: StudioConfig,
  sourceGame: StudioGameType,
  targetGame: StudioGameType,
  currentTarget: StudioConfig
): StudioConfig {
  const copied: StudioConfig = {
    version: 2,
    settings: {
      comments: { ...source.settings.comments },
      generation: { ...source.settings.generation, decades: [...source.settings.generation.decades] },
      providers: {
        generation: { ...source.settings.providers.generation },
        interlude: { ...source.settings.providers.interlude },
        finalScores: { ...source.settings.providers.finalScores },
      },
    },
    templates: { ...source.templates },
  };
  if (targetGame === 'bingo_original' || targetGame === 'loto_traditionnel' || targetGame === 'echelle_piza' || targetGame === 'blind_survie') {
    // Pas de génération pour l'Original : on ne copie ni template ni réglages musique.
    delete copied.templates.generation;
    copied.settings.generation = defaultStudioSettings(targetGame).generation;
    copied.settings.providers.generation = defaultProviderChoice('generation');
  } else if (sourceGame === 'bingo_original' || sourceGame === 'loto_traditionnel' || sourceGame === 'echelle_piza' || sourceGame === 'blind_survie') {
    // L'Original n'a pas de réglages de génération : on garde ceux du jeu cible.
    copied.settings.generation = {
      ...currentTarget.settings.generation,
      decades: [...currentTarget.settings.generation.decades],
    };
    copied.settings.providers.generation = { ...currentTarget.settings.providers.generation };
    if (currentTarget.templates.generation) {
      copied.templates.generation = currentTarget.templates.generation;
    } else {
      delete copied.templates.generation;
    }
  }
  return copied;
}

// ── Variables des templates avancés ──

export const BLOCK_VARIABLES: Record<StudioBlock, { name: string; label: string }[]> = {
  generation: [
    { name: 'seed', label: 'Graine aléatoire' },
    { name: 'theme', label: 'Thème demandé' },
    { name: 'count', label: 'Nombre de titres' },
    { name: 'difficulty', label: 'Difficulté' },
    { name: 'game', label: 'Nom du jeu' },
  ],
  interlude: [
    { name: 'seed', label: 'Graine aléatoire' },
    { name: 'round', label: 'Manche' },
    { name: 'answer', label: 'Bonne réponse' },
    { name: 'correct', label: 'Nombre ayant trouvé' },
    { name: 'total', label: 'Nombre de joueurs' },
    { name: 'found', label: 'Joueurs ayant trouvé' },
    { name: 'scores', label: 'Scores' },
    { name: 'leader', label: 'Leader' },
    { name: 'loser', label: 'Lanterne rouge' },
    { name: 'announcements', label: 'Annonces bingo de la manche' },
    { name: 'suspense', label: 'Joueurs à une case près' },
    { name: 'context', label: 'Contexte complet de la manche' },
    { name: 'game', label: 'Nom du jeu' },
  ],
  finalScores: [
    { name: 'seed', label: 'Graine aléatoire' },
    { name: 'ranking', label: 'Classement' },
    { name: 'ecart', label: 'Écart 1er/dernier' },
    { name: 'playerIds', label: 'Joueurs (format JSON)' },
    { name: 'game', label: 'Nom du jeu' },
  ],
};

export function unknownVariables(template: string, block: StudioBlock): string[] {
  const allowed = new Set(BLOCK_VARIABLES[block].map((v) => v.name));
  const found = new Set<string>();
  for (const match of template.matchAll(/\{([A-Za-z][A-Za-z0-9_]*)\}/g)) {
    if (!allowed.has(match[1])) found.add(match[1]);
  }
  return [...found];
}

export function renderTemplate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g, (_m, name) =>
    values[name] !== undefined ? String(values[name]) : ''
  );
}

// ── Instructions par défaut, par jeu ──

const GAME_LABEL: Record<StudioGameType, string> = {
  blindtest: 'Blind Test',
  blind_survie: 'Blind Test Survie',
  bingo_classique: 'Bingo musical Classique',
  bingo_express: 'Bingo musical Express',
  bingo_defi: 'Bingo musical Défi',
  bingo_original: 'Bingo Original',
  loto_traditionnel: 'Loto traditionnel',
  echelle_piza: 'Échelle Piza',
};

export function defaultTemplate(game: StudioGameType, block: StudioBlock): string {
  if (block === 'generation') {
    const specific: Record<string, string> = {
      blindtest:
        'Chaque manche est un extrait à reconnaître : la bonne réponse est l’artiste ' +
        '(ou le titre du film/série pour Disney, films, génériques TV et dessins animés), ' +
        'avec 3 mauvaises réponses plausibles et amusantes.',
      bingo_classique:
        'Pool de 40 titres pour une grille 4×4 : hits famille/soirée que tout le monde peut ' +
        'reconnaître en quelques secondes. Chaque case affiche le titre de la chanson et la ' +
        'réponse (artiste, ou titre du film/série pour Disney, films, génériques TV et dessins animés), ' +
        'avec 3 mauvaises réponses plausibles.',
      bingo_express:
        'Pool de 25 titres pour une grille 3×3 : uniquement des titres ultra-connus, ' +
        'reconnaissance immédiate dès les premières notes, parfaits pour les enfants et les revanches. ' +
        'Chaque case affiche le titre et la réponse (artiste, ou titre du film/série pour Disney, ' +
        'films, génériques TV et dessins animés), avec 3 mauvaises réponses plausibles.',
      bingo_defi:
        'Pool de 40 titres pour une grille 4×4 avec cases catégories : favorise les titres qui ' +
        'alimentent des catégories vérifiables — duos et featuring (réponse avec « & » ou « feat. »), ' +
        'chiffres dans le titre, titres en un seul mot, titres longs de 4 mots ou plus, ' +
        '« love » ou « amour » dans le titre, réponses commençant de A à M et de N à Z. ' +
        'Chaque case affiche le titre et la réponse (artiste, ou titre du film/série pour Disney, ' +
        'films, génériques TV et dessins animés), avec 3 mauvaises réponses plausibles.',
    };
    return `[SEED:{seed}]
Génère exactement {count} titres pour le jeu {game}. Thème : "{theme}". Difficulté : {difficulty}.
${specific[game] || specific.blindtest}`;
  }

  if (block === 'interlude') {
    const context: Record<StudioGameType, string> = {
      blindtest: 'Manche {round} du Blind Test terminée. Bonne réponse : "{answer}".',
    blind_survie: 'Manche {round} du Blind Test Survie terminée. Bonne réponse : "{answer}". Vocabulaire : vies, cœurs, éliminés spectateurs, dernier survivant.',
      bingo_classique:
        'Manche {round} du Bingo musical Classique terminée. Titre joué, bonne réponse : "{answer}". ' +
        'Vocabulaire du jeu : grille, tampon, quine, double ligne, carton plein.',
      bingo_express:
        'Manche {round} du Bingo musical Express terminée. Titre joué, bonne réponse : "{answer}". ' +
        'Vocabulaire du jeu : grille 3×3, tampon, quine, carton plein, partie éclair.',
      bingo_defi:
        'Manche {round} du Bingo musical Défi terminée. Titre joué, bonne réponse : "{answer}". ' +
        'Vocabulaire du jeu : grille, cases catégories, défis flash, quine, double ligne, carton plein.',
      bingo_original:
        'Tirage {round} du Bingo Original terminé. Numéro tiré : "{answer}". ' +
        'Vocabulaire du jeu : numéros, boules, grille 5×5, quine, double ligne, carton plein. Aucune musique.',
      loto_traditionnel:
        'Tirage {round} du Loto traditionnel terminé. Numéro tiré : "{answer}". ' +
        'Vocabulaire du jeu : numéros 1 à 90, boules, carton 3×9, quine, double quine, carton plein, ambiance salle des fêtes du village. Aucune musique.',
      echelle_piza: 'Manche {round} d’Échelle Piza terminée. Thème : "{answer}". Vocabulaire : capitaine, numéro secret de 1 au nombre de joueurs moins le capitaine, attribution coopérative des intensités.',
    };
    const bingoEvents = game === 'blindtest' || game === 'blind_survie'
      ? ''
      : '\nÉvénements de la manche : {announcements}\nSuspense : {suspense}';
    return `[SEED:{seed}] ${context[game]}
Joueurs ayant trouvé ({correct}/{total}) : {found}
Scores : {scores}
Leader : {leader} | Lanterne rouge : {loser}${bingoEvents}

Commente cette manche en t’adressant aux joueurs par leur prénom.`;
  }

  const finalContext: Record<StudioGameType, string> = {
    blindtest: 'Blind Test terminé ! Classement :',
    blind_survie: 'Blind Test Survie terminé, dernier survivant couronné ! Classement :',
    bingo_classique: 'Bingo musical Classique terminé, grilles tamponnées jusqu’au carton plein ! Classement :',
    bingo_express: 'Bingo musical Express terminé, partie éclair bouclée ! Classement :',
    bingo_defi: 'Bingo musical Défi terminé, catégories et défis flash relevés ! Classement :',
    bingo_original: 'Bingo Original terminé, dernier numéro tiré et carton plein ! Classement :',
    loto_traditionnel: 'Loto traditionnel terminé, dernier numéro tiré et carton plein à la salle des fêtes ! Classement :',
    echelle_piza: 'Échelle Piza terminé, échelle gravie en équipe ! Classement :',
  };
  return `[SEED:{seed}] ${finalContext[game]}
{ranking}
Écart 1er/dernier : {ecart} pts

Résume la partie avec humour, puis un mot pour chaque joueur selon son rang, en utilisant les prénoms.`;
}

// ── Règles verrouillées (ajoutées au runtime, non éditables) ──

export const DISNEY_RULE =
  'Règle Disney / films / génériques TV / dessins animés : la bonne réponse est le titre du film, ' +
  'de la série ou du dessin animé, jamais l’artiste, le chanteur ou le compositeur.';

export function lockedRules(game: StudioGameType, block: StudioBlock, count?: number): string {
  if (block === 'generation') {
    const specific: Record<string, string> = {
      blindtest: 'Format blind test : réponse = artiste (hors règle Disney), 3 mauvaises réponses plausibles.',
      bingo_classique: 'Format Bingo musical Classique : pool de 40 titres, grille 4×4, cases titre + réponse.',
      bingo_express: 'Format Bingo musical Express : pool de 25 titres ultra-connus, grille 3×3, reconnaissance immédiate.',
      bingo_defi:
        'Format Bingo musical Défi : pool de 40 titres, grille 4×4, favoriser duos/featuring, chiffres dans le titre, ' +
        'titres en un mot, titres longs, « love/amour » pour les cases catégories vérifiables.',
    };
    return [
      'RÈGLES VERROUILLÉES (prioritaires sur toute instruction ci-dessus) :',
      `- Génère exactement ${count ?? '{count}'} titres, ni plus ni moins.`,
      `- ${specific[game] || specific.blindtest}`,
      `- ${DISNEY_RULE}`,
      '- Aucun doublon dans le pack : ni même titre, ni même artiste deux fois si évitable.',
      '- Titres réels et existants uniquement, orthographe exacte : chaque extrait sera vérifié sur Deezer ensuite.',
      '- Réponds UNIQUEMENT avec un tableau JSON valide, sans markdown ni texte autour.',
      '- Format exact : [{"artist":"Nom","title":"Titre","choices":["Faux1","Faux2","Faux3"]},...]',
      '  "artist" = bonne réponse affichée, "title" = titre exact de la chanson, "choices" = 3 mauvaises réponses sans la bonne.',
    ].join('\n');
  }

  const vocabulary: Record<StudioGameType, string> = {
    blindtest: 'Vocabulaire : blind test, manches, extraits, artistes.',
    blind_survie: 'Vocabulaire : blind test survie, vies, cœurs, éliminés spectateurs, dernier survivant.',
    bingo_classique: 'Vocabulaire : bingo musical, grille, tampons, quine, double ligne, carton plein.',
    bingo_express: 'Vocabulaire : bingo musical express, grille 3×3, tampons, quine, carton plein.',
    bingo_defi: 'Vocabulaire : bingo musical défi, cases catégories, défis flash, quine, double ligne, carton plein.',
    bingo_original: 'Vocabulaire : bingo à numéros, boules tirées, grille 5×5, quine, double ligne, carton plein. Aucune musique.',
    loto_traditionnel: 'Vocabulaire : loto traditionnel, boules tirées 1 à 90, carton 3×9, quine, double quine, carton plein, salle des fêtes du village. Aucune musique.',
    echelle_piza: 'Vocabulaire : Échelle Piza, capitaine tournant, numéro secret de 1 au nombre de joueurs moins le capitaine, réponses orales calibrées, attribution coopérative des intensités.',
  };
  const format = block === 'interlude'
    ? '- Réponds UNIQUEMENT avec ce JSON : {"comment":"ta phrase","emoji":"1 emoji"}'
    : '- Réponds UNIQUEMENT avec ce JSON : {"globalComment":"phrase","playerComments":{playerIds}}';
  return [
    'RÈGLES VERROUILLÉES (prioritaires sur toute instruction ci-dessus) :',
    `- ${vocabulary[game]}`,
    '- On taquine uniquement les prénoms, les scores et les ratés de la partie en cours.',
    '- Jamais d’attaque sur l’apparence, la santé, l’origine, la vie privée ou l’identité des joueurs.',
    '- Chaque commentaire est unique, jamais de formule toute faite répétée.',
    format,
  ].join('\n');
}

// ── Construction des prompts ──

const INTENSITY_INSTRUCTION: Record<StyleIntensity, string> = {
  doux: 'Intensité DOUCE : style en arrière-plan, reste léger et bienveillant.',
  normal: 'Intensité NORMALE : style bien présent, sans forcer chaque phrase.',
  'a-fond': 'Intensité À FOND : pousse le style au maximum à chaque commentaire, c’est le choix assumé de l’hôte pour cette soirée entre proches.',
};

const LENGTH_INSTRUCTION: Record<CommentLength, string> = {
  'tres-court': 'Longueur TRÈS COURT : 1 phrase, 10 mots maximum.',
  court: 'Longueur COURT : 1 phrase, 15 mots maximum.',
  normal: 'Longueur NORMALE : 1 à 2 phrases, 30 mots maximum.',
};

export interface BuiltPrompt {
  system: string;
  prompt: string;
  styleUsed?: CommentStyleDef;
}

export function buildCommentPrompt(
  game: StudioGameType,
  block: 'interlude' | 'finalScores',
  config: StudioConfig,
  values: Record<string, string | number>,
  rand: () => number = Math.random
): BuiltPrompt {
  const style = resolveCommentStyle(config.settings.comments.style, rand);
  const template = config.templates[block] || defaultTemplate(game, block);
  const rendered = renderTemplate(template, { game: GAME_LABEL[game], ...values });
  // Contexte de manche (annonces bingo, suspense…) : injecté même si le
  // template avancé personnalisé n’utilise pas {context}/{announcements}.
  const extraContext = block === 'interlude' && values.context
    && !template.includes('{context}') && !template.includes('{announcements}')
    ? ['', 'Contexte de la manche :', String(values.context)]
    : [];
  const prompt = [
    rendered,
    ...extraContext,
    '',
    'Réglages Studio IA :',
    `- ${style.instruction}`,
    `- ${INTENSITY_INSTRUCTION[config.settings.comments.intensity]}`,
    `- ${LENGTH_INSTRUCTION[config.settings.comments.length]}`,
    '',
    lockedRules(game, block),
  ].join('\n');
  const system =
    'Tu es Xav, le présentateur légendaire d’une soirée jeux Piza-House entre proches. ' +
    `${style.instruction} ${INTENSITY_INSTRUCTION[config.settings.comments.intensity]} ` +
    'Tu t’adresses aux joueurs par leur prénom et tu ne vises que leurs scores et leurs ratés dans le jeu. ' +
    'Réponds TOUJOURS en JSON valide uniquement, sans backticks ni markdown.';
  return { system, prompt, styleUsed: style };
}

const DIFFICULTY_INSTRUCTION: Record<string, string> = {
  facile: 'Difficulté facile : uniquement des hits très connus.',
  moyen: 'Difficulté moyenne : mélange de hits connus et de titres moins évidents.',
  difficile: 'Difficulté difficile : titres moins connus, faces B, pour connaisseurs.',
};

const LANGUAGE_INSTRUCTION: Record<LanguageMix, string> = {
  'surtout-francais': 'Répartition : surtout des titres français (environ 3 sur 4).',
  equilibre: 'Répartition : équilibre entre titres français et internationaux.',
  'surtout-international': 'Répartition : surtout des titres internationaux (environ 3 sur 4).',
};

const AUDIENCE_INSTRUCTION: Record<Audience, string> = {
  famille: 'Public famille : titres fédérateurs, enfants et grands-parents doivent pouvoir suivre.',
  'tout-public': 'Public tout public : soirée entre amis, références largement partagées.',
  connaisseurs: 'Public connaisseurs : références pointues acceptées, moins de tubes évidents.',
};

export function buildGenerationPrompt(
  game: StudioGameType,
  config: StudioConfig,
  values: { seed: string; theme: string; count: number; difficulty: string }
): BuiltPrompt {
  if (game === 'bingo_original' || game === 'loto_traditionnel' || game === 'echelle_piza') {
    throw new Error('Les jeux à numéros n’ont aucune génération de playlist.');
  }
  const template = config.templates.generation || defaultTemplate(game, 'generation');
  const rendered = renderTemplate(template, {
    game: GAME_LABEL[game],
    seed: values.seed,
    theme: values.theme,
    count: values.count,
    difficulty: values.difficulty,
  });
  const decades = config.settings.generation.decades;
  const prompt = [
    rendered,
    '',
    'Réglages Studio IA :',
    `- ${DIFFICULTY_INSTRUCTION[values.difficulty] || DIFFICULTY_INSTRUCTION.facile}`,
    decades.length
      ? `- Décennies ciblées : ${decades.map((d) => `années ${d}`).join(', ')} (répartis les titres sur ces décennies).`
      : '- Décennies : toutes, répartis les titres sur plusieurs décennies.',
    `- ${LANGUAGE_INSTRUCTION[config.settings.generation.languageMix]}`,
    `- ${AUDIENCE_INSTRUCTION[config.settings.generation.audience]}`,
    '',
    lockedRules(game, 'generation', values.count),
  ].join('\n');
  const system =
    `Tu es un générateur de playlists musicales pour le jeu ${GAME_LABEL[game]} de Piza-House. ` +
    'Tu réponds UNIQUEMENT avec un tableau JSON valide, sans texte, sans markdown, sans backticks.';
  return { system, prompt };
}

// Aperçu admin : prompt final construit avec des données d'exemple.
export function previewPrompt(
  game: StudioGameType,
  block: StudioBlock,
  config: StudioConfig
): string {
  if (block === 'generation') {
    const count = game === 'bingo_express' ? 25 : game === 'blindtest' ? 10 : 40;
    return buildGenerationPrompt(game, config, {
      seed: 'exemple',
      theme: 'Soirée famille',
      count,
      difficulty: config.settings.generation.difficulty,
    }).prompt;
  }
  if (block === 'interlude') {
    return buildCommentPrompt(game, block, config, {
      seed: 'exemple', round: 3,
      answer: game === 'bingo_original' || game === 'loto_traditionnel' || game === 'echelle_piza' ? '42' : 'Exemple de bonne réponse',
      correct: 2, total: 4, found: 'Léa, Hugo',
      scores: 'Léa 300pts | Hugo 180pts | Mia 90pts | Noah 40pts',
      leader: 'Léa', loser: 'Noah',
      announcements: game === 'blindtest' ? 'aucune annonce cette manche' : '🎱 QUINE pour Léa (+100 pts)',
      suspense: game === 'blindtest' ? 'personne à une case près' : 'Hugo (plus qu\'une case pour une ligne)',
      context: game === 'blindtest' ? '' : 'Événements de la manche : 🎱 QUINE pour Léa (+100 pts).\nSuspense : Hugo à une case d\'une ligne.',
    }, () => 0).prompt;
  }
  return buildCommentPrompt(game, block, config, {
    seed: 'exemple',
    ranking: '1. Léa : 900 pts\n2. Hugo : 640 pts\n3. Mia : 410 pts\n4. Noah : 120 pts',
    ecart: 780,
    playerIds: '{"exemple-lea":"commentaire pour Léa","exemple-hugo":"commentaire pour Hugo"}',
  }, () => 0).prompt;
}

