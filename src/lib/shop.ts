// Boutique Piza-House : catalogue partagé client + serveur.
// Le serveur importe ce même catalogue et reste la source de vérité
// pour les prix : le client n'envoie jamais de montant.

export type CosmeticKind = 'frame' | 'title' | 'stamp' | 'victory';
export type JokerId = 'hint' | 'time' | 'second' | 'shield' | 'double' | 'catchup' | 'regrid' | 'souvenir' | 'swap' | 'echelle_hint' | 'echelle_swap' | 'echelle_second';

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
  { id: 'frame_valentin_hearts', kind: 'frame', name: 'Cadre cœurs Saint-Valentin', desc: 'Une guirlande de cœurs autour de ton avatar.', price: 450, icon: '💘' },
  { id: 'frame_valentin_roses', kind: 'frame', name: 'Cadre roses Saint-Valentin', desc: 'Un anneau de roses autour de ton avatar.', price: 600, icon: '🌹' },
  { id: 'frame_paques_eggs', kind: 'frame', name: 'Cadre œufs de Pâques', desc: 'Des œufs décorés autour de ton avatar.', price: 450, icon: '🥚' },
  { id: 'frame_paques_flowers', kind: 'frame', name: 'Cadre fleurs de printemps', desc: 'Un anneau de fleurs de printemps autour de ton avatar.', price: 600, icon: '🌸' },
  { id: 'frame_halloween_webs', kind: 'frame', name: 'Cadre toiles d’araignée', desc: 'Des toiles d’araignée autour de ton avatar.', price: 450, icon: '🕸️' },
  { id: 'frame_halloween_pumpkins', kind: 'frame', name: 'Cadre citrouilles lumineuses', desc: 'Un anneau de citrouilles lumineuses autour de ton avatar.', price: 600, icon: '🎃' },
  { id: 'frame_ete_waves', kind: 'frame', name: 'Cadre vagues turquoise', desc: 'Des vagues turquoise autour de ton avatar.', price: 450, icon: '🌊' },
  { id: 'frame_ete_palms', kind: 'frame', name: 'Cadre palmiers et soleil', desc: 'Un anneau de palmiers et de soleil autour de ton avatar.', price: 600, icon: '🌴' },
  { id: 'frame_anniversaire_balloons', kind: 'frame', name: 'Cadre guirlande de ballons', desc: 'Une guirlande de ballons de fête autour de ton avatar.', price: 450, icon: '🎈' },
  { id: 'frame_anniversaire_confetti', kind: 'frame', name: 'Cadre confettis dorés', desc: 'Un anneau de confettis dorés autour de ton avatar.', price: 600, icon: '🎉' },
  // Titres
  { id: 'title_blind_king', kind: 'title', name: 'Roi du Blind Test', desc: 'Le titre des oreilles les plus rapides.', price: 200, icon: '🎧' },
  { id: 'title_bingo_queen', kind: 'title', name: 'Reine du Bingo', desc: 'Le titre de celles qui tamponnent juste.', price: 300, icon: '👸' },
  { id: 'title_golden_ear', kind: 'title', name: "Oreille d'Or", desc: 'Une oreille en or, rien que ça.', price: 400, icon: '👂' },
  { id: 'title_loto_terror', kind: 'title', name: 'Terreur du Loto', desc: 'Les numéros tremblent quand tu arrives.', price: 550, icon: '🎱' },
  { id: 'title_piza_legend', kind: 'title', name: 'Légende Piza', desc: 'Le titre ultime de la maison Piza.', price: 800, icon: '🏆' },
  { id: 'title_noel_king', kind: 'title', name: 'Roi de Noël', desc: 'Le roi incontesté des fêtes de fin d’année.', price: 300, icon: '👑' },
  { id: 'title_noel_queen', kind: 'title', name: 'Reine des neiges', desc: 'La reine des neiges et des soirées d’hiver.', price: 400, icon: '❄️' },
  { id: 'title_noel_sleigh', kind: 'title', name: 'Terreur du traîneau', desc: 'Même les rennes tremblent quand tu arrives.', price: 550, icon: '🛷' },
  { id: 'title_valentin_king', kind: 'title', name: 'Roi des cœurs', desc: 'Le roi incontesté des cœurs de la soirée.', price: 300, icon: '👑' },
  { id: 'title_valentin_queen', kind: 'title', name: 'Reine de la Saint-Valentin', desc: 'La reine des soirées romantiques.', price: 400, icon: '💘' },
  { id: 'title_valentin_terror', kind: 'title', name: 'Terreur des cœurs', desc: 'Même Cupidon tremble quand tu arrives.', price: 550, icon: '🏹' },
  { id: 'title_paques_king', kind: 'title', name: 'Roi de la chasse aux œufs', desc: 'Le roi incontesté de la chasse aux œufs.', price: 300, icon: '👑' },
  { id: 'title_paques_queen', kind: 'title', name: 'Reine du printemps', desc: 'La reine du printemps et des soirées en famille.', price: 400, icon: '🌸' },
  { id: 'title_paques_terror', kind: 'title', name: 'Terreur du terrier', desc: 'Même le lapin de Pâques tremble quand tu arrives.', price: 550, icon: '🐰' },
  { id: 'title_halloween_king', kind: 'title', name: 'Roi des citrouilles', desc: 'Le roi incontesté des citrouilles de la soirée.', price: 300, icon: '👑' },
  { id: 'title_halloween_queen', kind: 'title', name: 'Reine de la nuit', desc: 'La reine de la nuit et des soirées déguisées.', price: 400, icon: '🌙' },
  { id: 'title_halloween_terror', kind: 'title', name: 'Terreur du manoir', desc: 'Même les fantômes tremblent quand tu arrives.', price: 550, icon: '👻' },
  { id: 'title_ete_king', kind: 'title', name: 'Roi de la plage', desc: 'Le roi incontesté de la plage et des soirées d’été.', price: 300, icon: '👑' },
  { id: 'title_ete_queen', kind: 'title', name: 'Reine de l’été', desc: 'La reine de l’été et des vacances en famille.', price: 400, icon: '☀️' },
  { id: 'title_ete_terror', kind: 'title', name: 'Terreur du barbecue', desc: 'Même les merguez tremblent quand tu arrives.', price: 550, icon: '🍖' },
  { id: 'title_anniversaire_king', kind: 'title', name: 'Roi de la fête', desc: 'Le roi incontesté de la fête et des anniversaires.', price: 300, icon: '👑' },
  { id: 'title_anniversaire_queen', kind: 'title', name: 'Reine de l’anniversaire', desc: 'La reine de l’anniversaire, bougies soufflées en musique.', price: 400, icon: '🎂' },
  { id: 'title_anniversaire_terror', kind: 'title', name: 'Terreur des bougies', desc: 'Même les bougies tremblent quand tu arrives.', price: 550, icon: '🕯️' },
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
  { id: 'stamp_valentin_heart', kind: 'stamp', name: 'Tampon cœur', desc: 'Un cœur plein case sur chaque case juste.', price: 250, icon: '💘' },
  { id: 'stamp_valentin_rose', kind: 'stamp', name: 'Tampon rose', desc: 'Une rose plein case, à offrir en gagnant.', price: 300, icon: '🌹' },
  { id: 'stamp_valentin_cupidon', kind: 'stamp', name: 'Tampon Cupidon', desc: 'La flèche de Cupidon plein case qui couvre la case.', price: 350, icon: '🏹' },
  { id: 'stamp_valentin_letter', kind: 'stamp', name: 'Tampon lettre d’amour', desc: 'Une lettre d’amour plein case sur tes cases justes.', price: 400, icon: '💌' },
  { id: 'stamp_paques_egg', kind: 'stamp', name: 'Tampon œuf de Pâques', desc: 'Un œuf décoré plein case sur chaque case juste.', price: 250, icon: '🥚' },
  { id: 'stamp_paques_chick', kind: 'stamp', name: 'Tampon poussin', desc: 'Un poussin plein case, à éclore en gagnant.', price: 300, icon: '🐣' },
  { id: 'stamp_paques_bunny', kind: 'stamp', name: 'Tampon lapin', desc: 'Le lapin de Pâques plein case qui couvre la case.', price: 350, icon: '🐰' },
  { id: 'stamp_paques_carrot', kind: 'stamp', name: 'Tampon carotte', desc: 'Une carotte plein case sur tes cases justes.', price: 400, icon: '🥕' },
  { id: 'stamp_halloween_pumpkin', kind: 'stamp', name: 'Tampon citrouille', desc: 'Une citrouille pleine case sur chaque case juste.', price: 250, icon: '🎃' },
  { id: 'stamp_halloween_ghost', kind: 'stamp', name: 'Tampon fantôme', desc: 'Un fantôme plein case, à faire peur en gagnant.', price: 300, icon: '👻' },
  { id: 'stamp_halloween_bat', kind: 'stamp', name: 'Tampon chauve-souris', desc: 'Une chauve-souris pleine case qui couvre la case.', price: 350, icon: '🦇' },
  { id: 'stamp_halloween_candy', kind: 'stamp', name: 'Tampon bonbon', desc: 'Un bonbon plein case sur tes cases justes.', price: 400, icon: '🍬' },
  { id: 'stamp_ete_sun', kind: 'stamp', name: 'Tampon soleil', desc: 'Un soleil pleine case sur chaque case juste.', price: 250, icon: '☀️' },
  { id: 'stamp_ete_icecream', kind: 'stamp', name: 'Tampon glace', desc: 'Une glace pleine case, à savourer en gagnant.', price: 300, icon: '🍦' },
  { id: 'stamp_ete_buoy', kind: 'stamp', name: 'Tampon bouée', desc: 'Une bouée pleine case qui couvre la case.', price: 350, icon: '🛟' },
  { id: 'stamp_ete_palm', kind: 'stamp', name: 'Tampon palmier', desc: 'Un palmier plein case sur tes cases justes.', price: 400, icon: '🌴' },
  { id: 'stamp_anniversaire_cake', kind: 'stamp', name: 'Tampon gâteau', desc: 'Un gâteau d’anniversaire pleine case sur chaque case juste.', price: 250, icon: '🎂' },
  { id: 'stamp_anniversaire_candle', kind: 'stamp', name: 'Tampon bougie', desc: 'Une bougie pleine case, à souffler en gagnant.', price: 300, icon: '🕯️' },
  { id: 'stamp_anniversaire_balloon', kind: 'stamp', name: 'Tampon ballon', desc: 'Un ballon de fête pleine case qui couvre la case.', price: 350, icon: '🎈' },
  { id: 'stamp_anniversaire_gift', kind: 'stamp', name: 'Tampon cadeau', desc: 'Un cadeau plein case sur tes cases justes.', price: 400, icon: '🎁' },
  // Effets de victoire
  { id: 'victory_pizza', kind: 'victory', name: 'Confettis pizza', desc: 'Une pluie de confettis pizza quand tu gagnes.', price: 300, icon: '🍕' },
  { id: 'victory_stars', kind: 'victory', name: "Pluie d'étoiles", desc: "Une pluie d'étoiles pour célébrer ta victoire.", price: 500, icon: '🌟' },
  { id: 'victory_neon', kind: 'victory', name: "Feu d'artifice néon", desc: "Un feu d'artifice néon digne d'une grande finale.", price: 700, icon: '🎆' },
  { id: 'victory_noel', kind: 'victory', name: 'Neige et cadeaux de Noël', desc: 'Une pluie de neige et de cadeaux quand tu gagnes.', price: 700, icon: '🎁' },
  { id: 'victory_valentin', kind: 'victory', name: 'Pluie de cœurs et pétales', desc: 'Une pluie de cœurs et de pétales quand tu gagnes.', price: 700, icon: '💘' },
  { id: 'victory_paques', kind: 'victory', name: 'Pluie d’œufs et de fleurs', desc: 'Une pluie d’œufs décorés et de fleurs quand tu gagnes.', price: 700, icon: '🐣' },
  { id: 'victory_halloween', kind: 'victory', name: 'Pluie de bonbons et chauves-souris', desc: 'Une pluie de bonbons et de chauves-souris quand tu gagnes.', price: 700, icon: '🎃' },
  { id: 'victory_ete', kind: 'victory', name: 'Pluie de soleils et de glaces', desc: 'Une pluie de soleils et de glaces quand tu gagnes.', price: 700, icon: '☀️' },
  { id: 'victory_anniversaire', kind: 'victory', name: 'Pluie de confettis et ballons', desc: 'Une pluie de confettis et de ballons quand tu gagnes.', price: 700, icon: '🎉' },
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
  // Nouveaux jokers bingos musicaux (validés par Xavier, 23 décembre 2026) :
  // rattraper une erreur ou un oubli de tampon.
  { id: 'catchup', name: 'Rattrapage', desc: 'Bingo musical : tamponne une case oubliée à la révélation ou à la manche suivante, points sans bonus rapidité.', price: 60, icon: '🩹' },
  { id: 'regrid', name: 'Seconde grille', desc: 'Bingo musical : après une tentative, rouvre ta grille pour un nouvel essai, sans bonus rapidité.', price: 70, icon: '🔄' },
  { id: 'souvenir', name: 'Tampon souvenir', desc: 'Bingo musical : marque une case dont tu n’es pas sûr ; si le titre sort plus tard, elle se tamponne toute seule.', price: 40, icon: '📌' },
  { id: 'echelle_hint', name: 'Indice du capitaine', desc: 'Échelle Piza : révèle la zone d’intensité d’un joueur choisi.', price: 40, icon: '🧭' },
  { id: 'echelle_swap', name: 'Échange du capitaine', desc: 'Échelle Piza : échange les intensités attribuées à deux joueurs.', price: 50, icon: '🔀' },
  { id: 'echelle_second', name: 'Seconde chance du capitaine', desc: 'Échelle Piza : si ton attribution n’est pas parfaite, tu peux la retoucher une fois.', price: 70, icon: '🪜' },
  { id: 'swap', name: 'Échange', desc: 'Bingo musical : échange une case non tamponnée contre un titre du réservoir, avant la moitié de la partie.', price: 80, icon: '🔀' },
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
  // Nouveaux jokers musicaux : case souvenir marquée (grille publique,
  // aucun secret), manches d'armement pour l'affichage du joueur.
  souvenirCellId?: string;
  regridRound?: number;
  regridConsumedRound?: number;
}

export const COSMETIC_KINDS: CosmeticKind[] = ['frame', 'title', 'stamp', 'victory'];
export const JOKER_IDS: JokerId[] = ['hint', 'time', 'second', 'shield', 'double', 'catchup', 'regrid', 'souvenir', 'swap', 'echelle_hint', 'echelle_swap', 'echelle_second'];

// Jokers qui demandent de choisir une case de la grille après le tap
// sur la pastille (le serveur valide la case choisie).
export const SELECTION_JOKERS: JokerId[] = ['catchup', 'souvenir', 'swap', 'echelle_hint', 'echelle_swap'];
export const MAX_JOKERS_PER_GAME = 3;

// Jokers réellement utilisables selon le mode (demande Xavier,
// 23 décembre 2026) : on n'affiche que ceux-là en partie.
// Blind Test : indice, temps, bouclier, double. Bingos musicaux :
// temps, seconde chance, rattrapage, seconde grille, tampon souvenir,
// échange, bouclier, double. Jeux à numéros (Bingo
// Original, Loto traditionnel) : étoiles doublées uniquement.
export function applicableJokersForGame(gameType?: string): JokerId[] {
  if (gameType === 'blindtest') return ['hint', 'time', 'shield', 'double'];
  if (gameType === 'bingo_classique' || gameType === 'bingo_express' || gameType === 'bingo_defi') {
    return ['time', 'second', 'regrid', 'catchup', 'souvenir', 'swap', 'shield', 'double'];
  }
  if (gameType === 'echelle_piza') return ['echelle_hint', 'echelle_swap', 'echelle_second', 'double'];
  if (gameType === 'bingo_original' || gameType === 'loto_traditionnel') return ['double'];
  return [];
}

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
export const VALENTIN_AVATAR_IDS = [
  'avatar_valentin_chat', 'avatar_valentin_pingouins', 'avatar_valentin_renard',
  'avatar_valentin_pizza', 'avatar_valentin_cupidon', 'avatar_valentin_licorne',
] as const;
export const PAQUES_AVATAR_IDS = [
  'avatar_paques_lapin', 'avatar_paques_poussin', 'avatar_paques_chat',
  'avatar_paques_pizza', 'avatar_paques_renard', 'avatar_paques_licorne',
] as const;
export const HALLOWEEN_AVATAR_IDS = [
  'avatar_halloween_chat', 'avatar_halloween_fantome', 'avatar_halloween_citrouille',
  'avatar_halloween_pizza', 'avatar_halloween_hibou', 'avatar_halloween_licorne',
] as const;
export const ETE_AVATAR_IDS = [
  'avatar_ete_chat', 'avatar_ete_pingouin', 'avatar_ete_renard',
  'avatar_ete_pizza', 'avatar_ete_hibou', 'avatar_ete_licorne',
] as const;
export const ANNIVERSAIRE_AVATAR_IDS = [
  'avatar_anniversaire_chat', 'avatar_anniversaire_pingouin', 'avatar_anniversaire_renard',
  'avatar_anniversaire_pizza', 'avatar_anniversaire_hibou', 'avatar_anniversaire_licorne',
] as const;

export type SeasonalCollectionSlug = 'noel' | 'saint-valentin' | 'paques' | 'halloween' | 'ete' | 'anniversaire';
export function collectionSlugForAvatarId(id: unknown): SeasonalCollectionSlug | null {
  if (typeof id !== 'string') return null;
  if ((NOEL_AVATAR_IDS as readonly string[]).includes(id)) return 'noel';
  if ((VALENTIN_AVATAR_IDS as readonly string[]).includes(id)) return 'saint-valentin';
  if ((PAQUES_AVATAR_IDS as readonly string[]).includes(id)) return 'paques';
  if ((HALLOWEEN_AVATAR_IDS as readonly string[]).includes(id)) return 'halloween';
  if ((ETE_AVATAR_IDS as readonly string[]).includes(id)) return 'ete';
  if ((ANNIVERSAIRE_AVATAR_IDS as readonly string[]).includes(id)) return 'anniversaire';
  return null;
}
export function collectionSlugForCosmeticId(id: unknown): SeasonalCollectionSlug | null {
  if (typeof id !== 'string' || !SHOP_COSMETICS.some((c) => c.id === id)) return null;
  if (id.includes('_noel_') || id === 'victory_noel') return 'noel';
  if (id.includes('_valentin_') || id === 'victory_valentin') return 'saint-valentin';
  if (id.includes('_paques_') || id === 'victory_paques') return 'paques';
  if (id.includes('_halloween_') || id === 'victory_halloween') return 'halloween';
  if (id.includes('_ete_') || id === 'victory_ete') return 'ete';
  if (id.includes('_anniversaire_') || id === 'victory_anniversaire') return 'anniversaire';
  return null;
}
export function isSeasonalAvatarId(id: unknown): boolean { return collectionSlugForAvatarId(id) !== null; }
export function isSeasonalCosmeticId(id: unknown): boolean { return collectionSlugForCosmeticId(id) !== null; }
export function isNoelAvatarId(id: unknown): boolean { return collectionSlugForAvatarId(id) === 'noel'; }
export function isNoelCosmeticId(id: unknown): boolean { return collectionSlugForCosmeticId(id) === 'noel'; }

export function cosmeticById(id: unknown): ShopCosmetic | undefined {
  return typeof id === 'string' ? SHOP_COSMETICS.find((c) => c.id === id) : undefined;
}

export function jokerById(id: unknown): ShopJoker | undefined {
  return typeof id === 'string' ? SHOP_JOKERS.find((j) => j.id === id) : undefined;
}

export function defaultJokerInventory(): JokerInventory {
  return { hint: 0, time: 0, second: 0, shield: 0, double: 0, catchup: 0, regrid: 0, souvenir: 0, swap: 0, echelle_hint: 0, echelle_swap: 0, echelle_second: 0 };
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
