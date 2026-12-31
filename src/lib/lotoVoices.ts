// Bibliothèque de voix du Loto : registre unique partagé par le salon,
// la partie, le Boulier seul et la TV. La classique conserve ses anciens
// chemins et ses phrases exactes ; les autres voix ont leurs banques.
export const LOTO_VOICE_IDS = [
  'classique',
  'enervee',
  'presentateur-village',
  'taquine-famille',
  'mamie',
  'commentatrice-sportive',
] as const;
export type LotoVoiceId = typeof LOTO_VOICE_IDS[number];
export type LotoVoiceEventCategory = 'suspense' | 'quine' | 'double' | 'carton' | 'relance';

export interface LotoVoiceDefinition {
  id: LotoVoiceId;
  label: string;
  description: string;
  emoji: string;
}

export const LOTO_VOICES: LotoVoiceDefinition[] = [
  {
    "id": "classique",
    "label": "Classique",
    "description": "La voix actuelle, chaleureuse et grave.",
    "emoji": "🎱"
  },
  {
    "id": "enervee",
    "label": "Énervée",
    "description": "Bougonne et impatiente, sans insulte.",
    "emoji": "😤"
  },
  {
    "id": "presentateur-village",
    "label": "Présentateur de village",
    "description": "Micro de salle des fêtes, joyeux et clair.",
    "emoji": "🎤"
  },
  {
    "id": "taquine-famille",
    "label": "Taquine famille",
    "description": "Petites piques gentilles aux jaloux.",
    "emoji": "😏"
  },
  {
    "id": "mamie",
    "label": "Mamie salle des fêtes",
    "description": "Douce, bienveillante et très lisible.",
    "emoji": "👵"
  },
  {
    "id": "commentatrice-sportive",
    "label": "Commentatrice sportive",
    "description": "Suspense de finale, tension maximale.",
    "emoji": "🏟️"
  }
];

export const LOTO_VOICE_PHRASES: Partial<Record<LotoVoiceId, Record<LotoVoiceEventCategory, string[]>>> = {
  "commentatrice-sportive": {
    "carton": [
      "Carton plein ! C'est terminé, victoire éclatante, quel moment de loto !",
      "Carton plein ! C'est terminé, victoire éclatante !",
      "Carton plein ! Quel exploit, quel moment de loto !",
      "Et c'est le carton plein ! Le public est debout, quelle finale !",
      "C'est terminé ! Carton plein, champion incontesté de la soirée !",
      "Carton plein ! Victoire totale, la salle explose !",
      "Il l'a fait ! Carton plein, quel retournement jusqu'au bout !"
    ],
    "double": [
      "Double quine ! On entre dans les dernières secondes de cette finale !",
      "Double quine ! On entre dans le money-time de cette partie !",
      "Double quine ! Plus qu'une ligne pour la victoire !",
      "Et de deux ! Double quine, quel parcours exceptionnel !",
      "Double quine ! La tension est maximale, tout peut basculer !",
      "Voilà la double quine ! Le public retient son souffle !",
      "Double quine ! Incroyable, on se rapproche du titre !"
    ],
    "quine": [
      "Quine ! Incroyable retournement, le public est debout !",
      "Quine ! Quel retournement de situation !",
      "Quine ! Le public est debout, c'est incroyable !",
      "Et c'est la quine ! Première étape arrachée dans cette finale !",
      "Quine ! Quelle accélération, le carton prend les commandes !",
      "Voilà la quine ! Le suspense monte d'un cran !",
      "Quine ! Incroyable, la salle explose !"
    ],
    "relance": [
      "Le suspense est total !",
      "Tout peut basculer !",
      "Quelle tension dans la salle !",
      "Le public retient son souffle !",
      "On entre dans le money-time !",
      "Incroyable retournement possible !",
      "La finale continue, attention !"
    ],
    "suspense": [
      "Le suspense est à son comble, tout peut basculer !",
      "Attention, ce numéro peut changer le destin du carton !",
      "La salle retient son souffle, le tirage est décisif !",
      "Plus qu'un numéro ! On entre dans les dernières secondes de cette finale !",
      "Incroyable tension, le prochain numéro peut tout décider !",
      "Attention, c'est le moment de vérité dans cette partie !",
      "Le public est debout, un seul numéro peut faire la différence !"
    ]
  },
  "enervee": {
    "carton": [
      "Carton plein ! Eh ben voilà, c'était pas si compliqué !",
      "Carton plein ! Enfin ! On peut respirer !",
      "Carton plein ! Bon, bravo quand même !",
      "Et c'est le carton plein ! On applaudit, allez, un effort !",
      "Carton plein ! Partie terminée, et sans s'endormir !",
      "Carton plein ! Voilà, quelqu'un a suivi jusqu'au bout !",
      "C'est le carton plein ! On range les jetons, et vite !"
    ],
    "double": [
      "Double quine ! Ça commence à devenir sérieux, là !",
      "Double quine ! Là, ça ne rigole plus !",
      "Double quine ! Les autres, on se dépêche !",
      "Et de deux ! Double quine ! On suit derrière, s'il vous plaît !",
      "Double quine ! Plus qu'une ligne, alors on reste concentrés !",
      "Double quine ! Il y en a un qui ne lâche rien, lui !",
      "Voilà la double quine ! On vérifie, et on ne traîne pas !"
    ],
    "quine": [
      "Quine ! Ah, enfin quelqu'un qui suit !",
      "Quine ! Bon, on vérifie, et vite !",
      "Quine ! Quelqu'un a enfin ouvert les yeux !",
      "Et c'est la quine ! On applaudit, même en râlant !",
      "Quine ! Première étape, et pas trop tôt !",
      "Quine ! Les autres, on se réveille maintenant !",
      "Voilà la quine ! On vérifie le carton, sans discuter !"
    ],
    "relance": [
      "On suit, là !",
      "Les cartons, pas les téléphones !",
      "Allez, allez, on coche !",
      "On se réveille, là-dedans !",
      "Et on suit, s'il vous plaît !",
      "Bon, tout le monde est là ?",
      "On écoute, ça continue !"
    ],
    "suspense": [
      "Allez, on arrête de discuter, ça va tomber !",
      "Je sens que ça va râler dans la salle…",
      "Attention, le prochain va faire des heureux et des jaloux !",
      "Plus qu'un numéro ! Et qu'on ne vienne pas pleurer après !",
      "Ça chauffe ! Tout le monde suit, là, oui ou non ?",
      "Un seul numéro ! On ouvre les yeux, bon sang !",
      "Attention ! Le prochain peut tout changer, et ça va râler !"
    ]
  },
  "mamie": {
    "carton": [
      "Carton plein ! Eh bien, voilà un beau carton, félicitations !",
      "Carton plein ! Eh bien, quel beau carton, félicitations !",
      "Carton plein ! Allez, on applaudit bien fort !",
      "Et c'est le carton plein ! Bravo mon petit, quelle belle partie !",
      "Carton plein ! Je suis très fière de toi, félicitations !",
      "C'est le carton plein ! Voilà un champion de la salle des fêtes !",
      "Carton plein ! On range les jetons tranquillement, bravo à tous !"
    ],
    "double": [
      "Double quine ! Oh là là, tu es en forme ce soir !",
      "Double quine ! Oh là là, plus qu'une petite ligne !",
      "Double quine ! Tu as bien mangé ta soupe, toi !",
      "Et de deux ! Double quine, bravo mon petit !",
      "Voilà la double quine ! On vérifie tranquillement.",
      "Double quine ! Comme je suis fière de toi !",
      "Double quine ! Allez, plus qu'une ligne, courage !"
    ],
    "quine": [
      "Une quine ! Bravo mon petit, on vérifie doucement.",
      "Une quine ! Bravo, on vérifie tranquillement !",
      "Quine ! Comme c'est bien, je suis fière de toi !",
      "Et voilà une quine ! On applaudit bien fort, mes petits !",
      "Quine ! Première étape réussie, bravo !",
      "Une belle quine ! On prend le temps de vérifier le carton.",
      "Quine ! Eh bien, tu es en forme ce soir !"
    ],
    "relance": [
      "Allez mes petits !",
      "On coche tranquillement !",
      "Prenez votre temps !",
      "On écoute bien, mes petits !",
      "Doucement, on vérifie son carton !",
      "Allez, on continue tranquillement !",
      "Attention mes petits, ça arrive !"
    ],
    "suspense": [
      "Attention mes petits, le prochain numéro arrive…",
      "On écoute bien, il va y avoir un heureux !",
      "Chut, chut, le boulier nous prépare une surprise…",
      "Plus qu'un petit numéro, on coche tranquillement…",
      "Attention mes petits, ça va être le bon, je le sens !",
      "On retient son souffle, doucement, le prochain arrive…",
      "Plus qu'un numéro, prenez votre temps pour vérifier !"
    ]
  },
  "presentateur-village": {
    "carton": [
      "Carton plein ! Quelle soirée, mesdames et messieurs !",
      "Carton plein ! La salle est debout !",
      "Carton plein ! Quel beau moment de loto !",
      "Et c'est le carton plein ! Bravo à notre champion !",
      "Mesdames et messieurs, nous avons un carton plein !",
      "Carton plein ! Quelle finale dans notre salle des fêtes !",
      "C'est le carton plein ! Applaudissements pour le gagnant !"
    ],
    "double": [
      "Double quine ! Le public retient son souffle !",
      "Double quine ! La tension monte dans la salle des fêtes !",
      "Double quine ! Plus qu'une ligne, mesdames et messieurs !",
      "Et de deux ! Double quine, quel parcours !",
      "Mesdames et messieurs, nous avons une double quine !",
      "Double quine ! La salle retient son souffle !",
      "Voilà la double quine ! Applaudissez bien fort !"
    ],
    "quine": [
      "Et nous avons une quine ! La salle est en ébullition !",
      "Et c'est une quine ! Applaudissements pour notre gagnant !",
      "Quine dans la salle ! On vérifie le carton !",
      "Mesdames et messieurs, voilà la quine !",
      "Quine ! Quelle belle première étape !",
      "Et c'est la quine ! On applaudit bien fort !",
      "Quine ! Le public est debout !"
    ],
    "relance": [
      "Attention, mesdames et messieurs !",
      "Le boulier a parlé !",
      "On applaudit bien fort !",
      "La salle est en ébullition !",
      "Mesdames et messieurs, on écoute !",
      "Quel suspense dans la salle !",
      "Attention, le tirage continue !"
    ],
    "suspense": [
      "Mesdames et messieurs, le silence dans la salle…",
      "Attention, le boulier prépare quelque chose !",
      "On retient son souffle, le prochain numéro arrive !",
      "Plus qu'un numéro, mesdames et messieurs, quel suspense !",
      "La salle est en ébullition, tout peut basculer !",
      "Attention, attention, le prochain numéro peut tout changer !",
      "Mesdames et messieurs, préparez vos applaudissements !"
    ]
  },
  "taquine-famille": {
    "carton": [
      "Carton plein ! Bravo, mais ne frime pas trop quand même !",
      "Carton plein ! Bravo champion, la gloire est à toi !",
      "Carton plein ! Les jaloux, on applaudit quand même !",
      "Et c'est le carton plein ! La famille a un nouveau champion !",
      "Carton plein ! Les autres ont joué, toi tu as gagné, nuance !",
      "C'est le carton plein ! On sort les félicitations, et un peu de jalousie !",
      "Carton plein ! Quel exploit, on ne va plus t'entendre que là-dessus !"
    ],
    "double": [
      "Double quine ! Il va falloir s'accrocher !",
      "Double quine ! Là, les voisins commencent à regarder de travers !",
      "Double quine ! On garde son calme, enfin, on essaie !",
      "Et de deux ! Double quine, ça commence à frimer sérieusement !",
      "Double quine ! Plus qu'une ligne, les jaloux transpirent !",
      "Voilà la double quine ! Les autres cartons font semblant d'aller bien !",
      "Double quine ! Bravo, mais la famille te surveille !"
    ],
    "quine": [
      "Quine ! Eh oui, ça pique un peu pour les autres !",
      "Quine ! Les autres, on sourit, c'est obligatoire !",
      "Quine ! Ça y est, il y en a un qui frime déjà !",
      "Et c'est la quine ! Les jaloux, respirez un grand coup !",
      "Quine ! Première étape, bravo champion du carton !",
      "Voilà la quine ! On applaudit, même si ça pique !",
      "Quine ! Quelqu'un vient de voler la vedette à la famille !"
    ],
    "relance": [
      "Allez les champions !",
      "On ne triche pas, hein !",
      "Ça coche ou ça rêve ?",
      "Les jaloux, respirez un grand coup !",
      "On ouvre grand les oreilles !",
      "Attention les champions du carton !",
      "Ça pique déjà pour certains !"
    ],
    "suspense": [
      "Je sens un carton qui commence à transpirer…",
      "Attention, quelqu'un va faire semblant de ne pas être jaloux !",
      "Le prochain numéro va piquer, je le sens !",
      "Plus qu'un numéro ! Les champions du carton retiennent leur souffle !",
      "Ça chauffe ! Les jaloux peuvent déjà préparer leur sourire !",
      "Attention, le prochain numéro peut faire très mal aux voisins !",
      "Un seul numéro ! Qui va frimer dans la pièce ?"
    ]
  }
};

export const LOTO_VOICE_STORAGE_KEY = 'piza:loto-voice-style';

export function normalizeLotoVoiceId(value: unknown): LotoVoiceId {
  return LOTO_VOICE_IDS.includes(value as LotoVoiceId) ? value as LotoVoiceId : 'classique';
}

export function lotoVoiceDefinition(value: unknown): LotoVoiceDefinition {
  const id = normalizeLotoVoiceId(value);
  return LOTO_VOICES.find((voice) => voice.id === id) || LOTO_VOICES[0];
}

export function storedLotoVoiceId(): LotoVoiceId {
  try {
    const raw = localStorage.getItem(LOTO_VOICE_STORAGE_KEY);
    return normalizeLotoVoiceId(raw ? JSON.parse(raw) : null);
  } catch {
    return 'classique';
  }
}

export function rememberLotoVoiceId(value: unknown): LotoVoiceId {
  const id = normalizeLotoVoiceId(value);
  try { localStorage.setItem(LOTO_VOICE_STORAGE_KEY, JSON.stringify(id)); } catch {}
  return id;
}

export function lotoVoiceNumberUrl(number: number, voice: unknown = 'classique'): string {
  const id = normalizeLotoVoiceId(voice);
  return id === 'classique'
    ? `/audio/original-numbers/${number}.mp3`
    : `/audio/loto-voices/${id}/numbers/${number}.mp3`;
}

export function lotoVoiceEventUrl(
  category: LotoVoiceEventCategory,
  index: number,
  voice: unknown = 'classique',
): string {
  const id = normalizeLotoVoiceId(voice);
  if (id === 'classique') {
    // La classique inchangée n'a pas de relances : repli silencieux côté
    // appelant, jamais une phrase d'une autre voix.
    return category === 'relance' ? '' : `/audio/original-events/${category}-${index + 1}.mp3`;
  }
  return `/audio/loto-voices/${id}/events/${category}-${index + 1}.mp3`;
}

export function lotoVoicePreviewUrl(voice: unknown): string {
  const id = normalizeLotoVoiceId(voice);
  return id === 'classique'
    ? '/audio/loto-voices/classique/preview.mp3'
    : `/audio/loto-voices/${id}/preview.mp3`;
}

function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Relance de style toutes les 5 à 8 boules, déterministe pour que
 * l'hôte et la TV choisissent la même phrase sans état serveur ajouté.
 * Jamais deux fois la même phrase d'affilée dans une même partie.
 */
export function lotoVoiceRelanceIndex(seed: string, drawnCount: number): number | null {
  if (!Number.isInteger(drawnCount) || drawnCount < 5) return null;
  let threshold = 5 + (hashSeed(`${seed}:gap:0`) % 4);
  let occurrence = 0;
  while (threshold < drawnCount) {
    occurrence += 1;
    threshold += 5 + (hashSeed(`${seed}:gap:${occurrence}`) % 4);
  }
  if (threshold !== drawnCount) return null;
  let index = hashSeed(`${seed}:phrase:${occurrence}`) % 7;
  if (occurrence > 0) {
    const previous = hashSeed(`${seed}:phrase:${occurrence - 1}`) % 7;
    if (index === previous) index = (index + 1 + (hashSeed(`${seed}:shift:${occurrence}`) % 6)) % 7;
  }
  return index;
}
