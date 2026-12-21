// Boutique Piza-House : catalogue partagé client + serveur.
// Le serveur importe ce même catalogue et reste la source de vérité
// pour les prix : le client n'envoie jamais de montant.

export type CosmeticKind = 'frame' | 'title' | 'stamp' | 'victory';
export type JokerId = 'hint' | 'time' | 'second' | 'shield' | 'double';

export interface ShopCosmetic {
  id: string;
  kind: CosmeticKind;
  name: string;
  desc: string;
  price: number;
  icon: string;
  exclusive?: boolean;
}

export interface ShopJoker {
  id: JokerId;
  name: string;
  desc: string;
  price: number;
  icon: string;
}

export const SHOP_COSMETICS: ShopCosmetic[] = [
  // Cadres d'avatar
  { id: 'frame_neon', kind: 'frame', name: 'Cadre néon violet', desc: 'Un halo néon violet autour de ton avatar.', price: 150, icon: '🟣' },
  { id: 'frame_gold', kind: 'frame', name: 'Cadre or', desc: 'Un cadre doré digne des champions.', price: 250, icon: '👑' },
  { id: 'frame_pizza', kind: 'frame', name: 'Cadre pizza', desc: 'Une croûte dorée et du fromage fondu.', price: 350, icon: '🍕' },
  { id: 'frame_flames', kind: 'frame', name: 'Cadre flammes', desc: 'Des flammes pour les séries qui brûlent.', price: 450, icon: '🔥' },
  { id: 'frame_rainbow', kind: 'frame', name: 'Cadre arc-en-ciel animé', desc: 'Un arc-en-ciel animé qui tourne autour de ton avatar.', price: 600, icon: '🌈' },
  // Collection Noël 🎄
  { id: 'frame_noel_garland', kind: 'frame', name: 'Cadre guirlande de Noël', desc: 'Une guirlande lumineuse de Noël autour de ton avatar.', price: 450, icon: '🎄' },
  { id: 'frame_noel_snow', kind: 'frame', name: 'Cadre neige de Noël', desc: 'Un anneau de neige et de flocons autour de ton avatar.', price: 600, icon: '❄️' },
  // Titres
  { id: 'title_blind_king', kind: 'title', name: 'Roi du Blind Test', desc: 'Le titre des oreilles les plus rapides.', price: 200, icon: '🎧' },
  { id: 'title_bingo_queen', kind: 'title', name: 'Reine du Bingo', desc: 'Le titre de celles qui tamponnent juste.', price: 300, icon: '👸' },
  { id: 'title_golden_ear', kind: 'title', name: "Oreille d'Or", desc: 'Une oreille en or, rien que ça.', price: 400, icon: '👂' },
  { id: 'title_loto_terror', kind: 'title', name: 'Terreur du Loto', desc: 'Les numéros tremblent quand tu arrives.', price: 550, icon: '🎱' },
  { id: 'title_piza_legend', kind: 'title', name: 'Légende Piza', desc: 'Le titre ultime de la maison Piza.', price: 800, icon: '🏆' },
  { id: 'title_noel_king', kind: 'title', name: 'Roi de Noël', desc: 'Le roi incontesté des fêtes de fin d’année.', price: 300, icon: '👑' },
  { id: 'title_noel_queen', kind: 'title', name: 'Reine des neiges', desc: 'La reine des neiges et des soirées d’hiver.', price: 400, icon: '❄️' },
  { id: 'title_noel_sleigh', kind: 'title', name: 'Terreur du traîneau', desc: 'Même les rennes tremblent quand tu arrives.', price: 550, icon: '🛷' },
  // Tampons bingo
  { id: 'stamp_pizza', kind: 'stamp', name: 'Tampon pizza', desc: 'Tamponne tes cases avec une part de pizza.', price: 100, icon: '🍕' },
  { id: 'stamp_star', kind: 'stamp', name: 'Tampon étoile', desc: 'Une étoile brillante sur chaque case juste.', price: 175, icon: '⭐' },
  { id: 'stamp_micro', kind: 'stamp', name: 'Tampon micro', desc: 'Le micro des stars du blind test.', price: 250, icon: '🎤' },
  { id: 'stamp_cat', kind: 'stamp', name: 'Tampon chat', desc: 'Un petit chat qui valide tes cases.', price: 325, icon: '🐱' },
  { id: 'stamp_crown', kind: 'stamp', name: 'Tampon couronne', desc: 'La couronne des rois et reines du bingo.', price: 400, icon: '👑' },
  { id: 'stamp_lotto', kind: 'stamp', name: 'Tampon boule de loto', desc: 'La boule de loto géante qui couvre toute la case.', price: 250, icon: '🎱' },
  { id: 'stamp_clover', kind: 'stamp', name: 'Tampon trèfle', desc: 'Un trèfle porte-bonheur plein case.', price: 300, icon: '🍀' },
  { id: 'stamp_lightning', kind: 'stamp', name: 'Tampon éclair', desc: 'Un éclair néon qui foudroie la case.', price: 350, icon: '⚡' },
  { id: 'stamp_noel_tree', kind: 'stamp', name: 'Tampon sapin de Noël', desc: 'Un sapin de Noël plein case sur chaque case juste.', price: 250, icon: '🎄' },
  { id: 'stamp_noel_gift', kind: 'stamp', name: 'Tampon cadeau', desc: 'Un cadeau de Noël plein case, à déballer en gagnant.', price: 300, icon: '🎁' },
  { id: 'stamp_noel_snowflake', kind: 'stamp', name: 'Tampon flocon', desc: 'Un flocon de neige plein case qui couvre la case.', price: 350, icon: '❄️' },
  { id: 'stamp_noel_hat', kind: 'stamp', name: 'Tampon bonnet de Noël', desc: 'Le bonnet du père Noël plein case sur tes cases justes.', price: 400, icon: '🎅' },
  // Effets de victoire
  { id: 'victory_pizza', kind: 'victory', name: 'Confettis pizza', desc: 'Une pluie de confettis pizza quand tu gagnes.', price: 300, icon: '🍕' },
  { id: 'victory_stars', kind: 'victory', name: "Pluie d'étoiles", desc: "Une pluie d'étoiles pour célébrer ta victoire.", price: 500, icon: '🌟' },
  { id: 'victory_neon', kind: 'victory', name: "Feu d'artifice néon", desc: "Un feu d'artifice néon digne d'une grande finale.", price: 700, icon: '🎆' },
  { id: 'victory_noel', kind: 'victory', name: 'Neige et cadeaux de Noël', desc: 'Une pluie de neige et de cadeaux quand tu gagnes.', price: 700, icon: '🎁' },
  // Récompenses de niveaux : jamais achetables, attribuées par le serveur.
  { id: 'frame_level10', kind: 'frame', name: 'Cadre As de la soirée', desc: 'Cadre exclusif du niveau 10.', price: 0, icon: '🎤', exclusive: true },
  { id: 'title_level10', kind: 'title', name: 'As de la soirée', desc: 'Titre exclusif du niveau 10.', price: 0, icon: '🎤', exclusive: true },
  { id: 'victory_level20', kind: 'victory', name: 'Légende néon', desc: 'Effet de victoire exclusif du niveau 20.', price: 0, icon: '💎', exclusive: true },
  { id: 'frame_level30', kind: 'frame', name: 'Cadre doré de la maison', desc: 'Cadre doré exclusif du niveau 30.', price: 0, icon: '🏆', exclusive: true },
  { id: 'title_level30', kind: 'title', name: 'Légende de la maison', desc: 'Titre exclusif du niveau 30.', price: 0, icon: '🏆', exclusive: true },
];

export const SHOP_JOKERS: ShopJoker[] = [
  { id: 'hint', name: 'Indice', desc: 'Élimine une mauvaise réponse au Blind Test.', price: 40, icon: '💡' },
  { id: 'time', name: '+5 secondes', desc: 'Ajoute 5 secondes à ton compteur sur une manche.', price: 40, icon: '⏱️' },
  { id: 'second', name: 'Seconde chance', desc: 'Change ton tampon une fois au bingo musical.', price: 50, icon: '🔁' },
  { id: 'shield', name: 'Bouclier de série', desc: 'Une mauvaise réponse ne casse pas ta série.', price: 60, icon: '🛡️' },
  { id: 'double', name: 'Étoiles doublées', desc: 'Double les étoiles gagnées en fin de partie.', price: 80, icon: '✨' },
];

export interface EquippedCosmetics {
  frame?: string;
  title?: string;
  stamp?: string;
  victory?: string;
}

export type JokerInventory = Record<JokerId, number>;

// État public d'un joker en partie. hintEliminated est l'exception :
// il ne doit jamais être diffusé aux autres joueurs (le serveur le
// retire de la salle publique et ne le renvoie qu'au joueur concerné
// via la réponse d'utilisation / l'état privé de reconnexion).
export interface JokerState {
  hintRound?: number;
  hintEliminated?: number;
  timeRound?: number;
  timeBonusUntil?: number;
  secondRound?: number;
  secondConsumedRound?: number;
  shieldRound?: number;
  doubleArmed?: boolean;
}

export const COSMETIC_KINDS: CosmeticKind[] = ['frame', 'title', 'stamp', 'victory'];
export const JOKER_IDS: JokerId[] = ['hint', 'time', 'second', 'shield', 'double'];
export const MAX_JOKERS_PER_GAME = 3;

// Types de jokers déjà utilisés dans une partie : liste nettoyée,
// sans doublon, avec repli sur l'ancien champ unique jokerUsed pour
// les salles créées avant la règle des 3 types différents.
export function cleanJokersUsed(value: unknown, legacy?: unknown): JokerId[] {
  const out: JokerId[] = [];
  const push = (id: unknown) => {
    if (isJokerId(id) && !out.includes(id) && out.length < MAX_JOKERS_PER_GAME) out.push(id);
  };
  if (Array.isArray(value)) value.forEach(push);
  push(legacy);
  return out;
}

export function isCosmeticKind(value: unknown): value is CosmeticKind {
  return typeof value === 'string' && (COSMETIC_KINDS as string[]).includes(value);
}

export function isJokerId(value: unknown): value is JokerId {
  return typeof value === 'string' && (JOKER_IDS as string[]).includes(value);
}

// Collection boutique Noël : cosmétiques + avatars saisonniers.
// Masquer la collection bloque les nouveaux achats, jamais les objets
// déjà possédés/équipés (voir routes buy-avatar / buy-cosmetic).
export const NOEL_AVATAR_IDS = [
  'avatar_noel_chat', 'avatar_noel_pingouin', 'avatar_noel_lutin',
  'avatar_noel_bonhomme', 'avatar_noel_renne', 'avatar_noel_pizza',
] as const;

export function isNoelAvatarId(id: unknown): boolean {
  return typeof id === 'string' && (NOEL_AVATAR_IDS as readonly string[]).includes(id);
}

export function isNoelCosmeticId(id: unknown): boolean {
  return typeof id === 'string' && SHOP_COSMETICS.some(
    (c) => c.id === id && (c.id.includes('_noel_') || c.id === 'victory_noel')
  );
}

export function cosmeticById(id: unknown): ShopCosmetic | undefined {
  return typeof id === 'string' ? SHOP_COSMETICS.find((c) => c.id === id) : undefined;
}

export function jokerById(id: unknown): ShopJoker | undefined {
  return typeof id === 'string' ? SHOP_JOKERS.find((j) => j.id === id) : undefined;
}

export function defaultJokerInventory(): JokerInventory {
  return { hint: 0, time: 0, second: 0, shield: 0, double: 0 };
}

function cleanCount(value: unknown, max = 9999): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(max, Math.floor(n));
}

// Migration / nettoyage : seuls les cosmétiques du catalogue survivent.
export function cleanUnlockedCosmetics(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const id of value) {
    if (typeof id === 'string' && cosmeticById(id) && !out.includes(id)) out.push(id);
  }
  return out;
}

// Équipement valide : chaque emplacement ne garde qu'un cosmétique
// du bon type et, si la liste des possédés est fournie, possédé.
export function cleanEquippedCosmetics(
  value: unknown,
  unlocked?: string[]
): EquippedCosmetics {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const out: EquippedCosmetics = {};
  for (const kind of COSMETIC_KINDS) {
    const item = cosmeticById(raw[kind]);
    if (item && item.kind === kind && (!unlocked || unlocked.includes(item.id))) {
      out[kind] = item.id;
    }
  }
  return out;
}

export function cleanJokerInventory(value: unknown): JokerInventory {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const out = defaultJokerInventory();
  for (const id of JOKER_IDS) out[id] = cleanCount(raw[id]);
  return out;
}
