import React from 'react';
import { SHOP_COSMETICS } from '../lib/shop';
import { DEFAULT_STAMP_IMAGE, FRAME_IMAGES, JOKER_IMAGES, STAMP_IMAGES, TITLE_IMAGES, VICTORY_IMAGES } from '../lib/assets3d';

// Helpers d'affichage boutique / cosmétiques / jokers.
// Le catalogue et les prix viennent de src/lib/shop.ts (backend) ; ces
// helpers normalisent les formes possibles (tableau, objet par id, objet
// par catégorie) et fournissent des libellés de secours pour que l'UI
// reste lisible quelle que soit la forme exacte renvoyée.

export type CosmeticKindUi = 'frame' | 'title' | 'stamp' | 'victory';

export const COSMETIC_SECTIONS: { kind: CosmeticKindUi; label: string; emoji: string }[] = [
  { kind: 'frame', label: 'Cadres', emoji: '🖼️' },
  { kind: 'title', label: 'Titres', emoji: '👑' },
  { kind: 'stamp', label: 'Tampons bingo', emoji: '🎱' },
  { kind: 'victory', label: 'Effets de victoire', emoji: '🎆' },
];

export const TITLE_LABELS: Record<string, string> = {
  title_blind_king: '👑 Roi du Blind Test',
  title_bingo_queen: '🎱 Reine du Bingo',
  title_golden_ear: '👂 Oreille d’or',
  title_loto_terror: '😱 Terreur du Loto',
  title_piza_legend: '🍕 Légende Piza-House',
  title_noel_king: '👑 Roi de Noël',
  title_noel_queen: '❄️ Reine des neiges',
  title_noel_sleigh: '🛷 Terreur du traîneau', title_valentin_king:'👑 Roi des cœurs', title_valentin_queen:'💘 Reine de la Saint-Valentin', title_valentin_terror:'🏹 Terreur des cœurs', title_paques_king:'👑 Roi de la chasse aux œufs', title_paques_queen:'🌸 Reine du printemps', title_paques_terror:'🐰 Terreur du terrier', title_halloween_king:'👑 Roi des citrouilles', title_halloween_queen:'🌙 Reine de la nuit', title_halloween_terror:'👻 Terreur du manoir', title_ete_king:'👑 Roi de la plage', title_ete_queen:'☀️ Reine de l’été', title_ete_terror:'🍖 Terreur du barbecue', title_anniversaire_king:'👑 Roi de la fête', title_anniversaire_queen:'🎂 Reine de l’anniversaire', title_anniversaire_terror:'🕯️ Terreur des bougies',
  title_level10: '🎤 As de la soirée',
  title_level30: '🏆 Légende de la maison',
};

export const STAMP_ICONS: Record<string, string> = {
  stamp_pizza: '🍕',
  stamp_star: '⭐',
  stamp_micro: '🎤',
  stamp_cat: '🐱',
  stamp_crown: '👑',
  stamp_lotto: '🎱',
  stamp_clover: '🍀',
  stamp_lightning: '⚡',
  stamp_noel_tree: '🎄',
  stamp_noel_gift: '🎁',
  stamp_noel_snowflake: '❄️',
  stamp_noel_hat: '🎅', stamp_valentin_heart:'💘', stamp_valentin_rose:'🌹', stamp_valentin_cupidon:'🏹', stamp_valentin_letter:'💌', stamp_paques_egg:'🥚', stamp_paques_chick:'🐣', stamp_paques_bunny:'🐰', stamp_paques_carrot:'🥕', stamp_halloween_pumpkin:'🎃', stamp_halloween_ghost:'👻', stamp_halloween_bat:'🦇', stamp_halloween_candy:'🍬', stamp_ete_sun:'☀️', stamp_ete_icecream:'🍦', stamp_ete_buoy:'🛟', stamp_ete_palm:'🌴', stamp_anniversaire_cake:'🎂', stamp_anniversaire_candle:'🕯️', stamp_anniversaire_balloon:'🎈', stamp_anniversaire_gift:'🎁',
};

export const VICTORY_ICONS: Record<string, string> = {
  victory_pizza: '🍕',
  victory_stars: '⭐',
  victory_neon: '🎆',
  victory_noel: '🎁', victory_valentin:'💘', victory_paques:'🐣', victory_halloween:'🎃', victory_ete:'☀️', victory_anniversaire:'🎉',
  victory_level20: '💎',
};

export const JOKER_FALLBACK: Record<
  string,
  { name: string; emoji: string; price: number; desc: string }
> = {
  hint: {
    name: 'Indice',
    emoji: '💡',
    price: 40,
    desc: 'Blind Test : élimine une mauvaise réponse de la manche en cours, avant de répondre.',
  },
  time: {
    name: '+5 secondes',
    emoji: '⏱️',
    price: 40,
    desc: 'Blind Test et bingo musical : 5 secondes de plus rien que pour toi, avant de répondre ou de tamponner.',
  },
  second: {
    name: 'Seconde chance',
    emoji: '🔁',
    price: 50,
    desc: 'Bingo musical : change ton tampon une fois, avant la révélation du titre.',
  },
  shield: {
    name: 'Bouclier de série',
    emoji: '🛡️',
    price: 60,
    desc: 'Blind Test et bingo musical : une mauvaise réponse ne casse pas ta série de bonnes réponses.',
  },
  double: {
    name: 'Étoiles doublées',
    emoji: '✨',
    price: 80,
    desc: 'Les étoiles que tu gagnes en fin de partie sont doublées. À activer avant ou pendant la partie.',
  },
  catchup: {
    name: 'Rattrapage',
    emoji: '🩹',
    price: 60,
    desc: 'Bingo musical : à la révélation ou à la manche suivante, tamponne la case que tu avais oubliée. Points sans bonus rapidité.',
  },
  regrid: {
    name: 'Seconde grille',
    emoji: '🔄',
    price: 70,
    desc: 'Bingo musical : après une tentative, rouvre ta grille pour un nouvel essai sur la même manche, sans bonus rapidité.',
  },
  souvenir: {
    name: 'Tampon souvenir',
    emoji: '📌',
    price: 40,
    desc: 'Bingo musical : marque une case dont tu n’es pas sûr ; si le titre sort plus tard, elle se tamponne toute seule.',
  },
  echelle_hint:{name:'Indice du capitaine',emoji:'🧭',price:40,desc:'Échelle Piza : révèle la zone d’intensité d’une réponse choisie.'},
  echelle_swap:{name:'Échange du capitaine',emoji:'🔀',price:50,desc:'Échelle Piza : échange deux réponses de ton classement.'},
  echelle_second:{name:'Seconde chance du capitaine',emoji:'🪜',price:70,desc:'Échelle Piza : retouche ton classement une fois s’il n’est pas parfait.'},
  swap: {
    name: 'Échange',
    emoji: '🔀',
    price: 80,
    desc: 'Bingo musical : avant la moitié de la partie, échange une case non tamponnée contre un titre du réservoir.',
  },
};

export const JOKER_ORDER = ['hint', 'time', 'second', 'regrid', 'catchup', 'souvenir', 'swap', 'echelle_hint', 'echelle_swap', 'echelle_second', 'shield', 'double'];

/** Normalise un catalogue backend (tableau / record par id / record par catégorie). */
export function normalizeCatalog(raw: unknown): any[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.filter(Boolean);
  if (typeof raw === 'object') {
    const out: any[] = [];
    for (const [key, value] of Object.entries(raw as Record<string, any>)) {
      if (Array.isArray(value)) {
        for (const item of value) {
          if (item && typeof item === 'object') out.push({ kind: key, ...item });
        }
      } else if (value && typeof value === 'object') {
        out.push({ id: key, ...value });
      }
    }
    return out;
  }
  return [];
}

export const itemId = (item: any): string => String(item?.id ?? item?.itemId ?? '');

export function cosmeticKindOf(item: any): CosmeticKindUi | null {
  const raw = String(item?.kind ?? item?.category ?? item?.type ?? '');
  if (raw === 'frame' || raw === 'frames') return 'frame';
  if (raw === 'title' || raw === 'titles') return 'title';
  if (raw === 'stamp' || raw === 'stamps') return 'stamp';
  if (raw === 'victory' || raw === 'victories') return 'victory';
  const id = itemId(item);
  if (id.startsWith('frame_')) return 'frame';
  if (id.startsWith('title_')) return 'title';
  if (id.startsWith('stamp_')) return 'stamp';
  if (id.startsWith('victory_')) return 'victory';
  return null;
}

export const itemName = (item: any): string =>
  String(item?.name ?? item?.label ?? item?.title ?? TITLE_LABELS[itemId(item)] ?? itemId(item));

export const itemDesc = (item: any): string =>
  String(item?.desc ?? item?.description ?? item?.detail ?? '');

export const itemPrice = (item: any): number | null => {
  const p = item?.price ?? item?.cost ?? item?.stars;
  return typeof p === 'number' && Number.isFinite(p) ? p : null;
};

export const itemEmoji = (item: any): string => {
  const e = item?.emoji ?? item?.icon;
  if (typeof e === 'string' && e) return e;
  const id = itemId(item);
  return STAMP_ICONS[id] || VICTORY_ICONS[id] || (TITLE_LABELS[id] ? TITLE_LABELS[id].split(' ')[0] : '✨');
};

/**
 * Id équipé pour un type donné, depuis un joueur, un profil ou directement
 * l'objet cosmetics/equippedCosmetics (formes tolérées : {frame}, {frameId},
 * tableau d'ids…).
 */
export function equippedId(source: any, kind: CosmeticKindUi): string | null {
  if (!source) return null;
  const cosmetics =
    source.cosmetics ?? source.equippedCosmetics ?? source.equipped ?? source;
  if (!cosmetics) return null;
  if (Array.isArray(cosmetics)) {
    const found = cosmetics.find(
      (id) => typeof id === 'string' && id.startsWith(`${kind}_`),
    );
    return found || null;
  }
  if (typeof cosmetics === 'object') {
    const v =
      cosmetics[kind] ??
      cosmetics[`${kind}Id`] ??
      cosmetics[`${kind}s`] ??
      null;
    return typeof v === 'string' && v ? v : null;
  }
  return null;
}

export const frameClass = (frameId?: string | null): string =>
  frameId ? `avatar-frame frame-${frameId.replace(/^frame_/, '')}` : '';

export const titleLabel = (titleId?: string | null): string | null => {
  if (!titleId) return null;
  const item = SHOP_COSMETICS.find((c) => c.id === titleId);
  if (item) return `${item.icon} ${item.name}`;
  return TITLE_LABELS[titleId] || null;
};

export const stampIcon = (stampId?: string | null): string =>
  (stampId && STAMP_ICONS[stampId]) || '⭐';

export const stampImage = (stampId?: string | null): string =>
  (stampId && STAMP_IMAGES[stampId]) || DEFAULT_STAMP_IMAGE;

export const frameImage = (frameId?: string | null): string | null =>
  (frameId && FRAME_IMAGES[frameId]) || null;

export const jokerImage = (jokerId?: string | null): string | null =>
  (jokerId && JOKER_IMAGES[jokerId]) || null;

export const victoryImage = (effectId?: string | null): string | null =>
  (effectId && VICTORY_IMAGES[effectId]) || null;

export const titleImage = (titleId?: string | null): string | null =>
  (titleId && TITLE_IMAGES[titleId]) || null;

/** Médaillon 3D d'un titre ; repli emoji si l'image ne charge pas. */
export const TitleArt: React.FC<{
  titleId?: string | null;
  className?: string;
  decorative?: boolean;
}> = ({ titleId, className = '', decorative = true }) => {
  const [broken, setBroken] = React.useState(false);
  const img = titleImage(titleId);
  if (!img || broken) {
    return (
      <span className={`title-art-fallback ${className}`} aria-hidden="true">
        {titleId ? itemEmoji({ id: titleId }) : '👑'}
      </span>
    );
  }
  return (
    <img
      src={img}
      alt={decorative ? '' : titleLabel(titleId) || ''}
      aria-hidden={decorative || undefined}
      draggable={false}
      loading="lazy"
      decoding="async"
      onError={() => setBroken(true)}
      className={`title-art-img ${className}`}
    />
  );
};

/** Gros tampon 3D plein case ; repli emoji si l'image ne charge pas. */
export const StampArt: React.FC<{ stampId?: string | null; className?: string }> = ({
  stampId,
  className = '',
}) => {
  const [broken, setBroken] = React.useState(false);
  if (broken) {
    return (
      <span className={`bingo-stamp-fallback ${className}`} aria-hidden="true">
        {stampIcon(stampId)}
      </span>
    );
  }
  return (
    <img
      src={stampImage(stampId)}
      alt=""
      aria-hidden="true"
      draggable={false}
      onError={() => setBroken(true)}
      className={`bingo-stamp-img ${className}`}
    />
  );
};

export function inventoryCount(inventory: any, jokerId: string): number {
  if (!inventory) return 0;
  if (Array.isArray(inventory)) {
    return inventory.filter((x) => x === jokerId || x?.id === jokerId).length;
  }
  const v = inventory[jokerId];
  return typeof v === 'number' && v > 0 ? Math.floor(v) : 0;
}

/** Titre équipé sous le pseudo (salon, TV, scores, classement, profil…). */
export const PlayerTitle: React.FC<{
  player?: any;
  titleId?: string | null;
  className?: string;
}> = ({ player, titleId, className = '' }) => {
  const resolvedId = titleId ?? equippedId(player, 'title');
  const item = resolvedId ? SHOP_COSMETICS.find((c) => c.id === resolvedId) : undefined;
  const label = item?.name || titleLabel(resolvedId)?.replace(/^\S+\s+/, '');
  if (!label || !resolvedId) return null;
  return (
    <span className={`player-title ${className}`}>
      <TitleArt titleId={resolvedId} className="player-title-art" />
      <span className="player-title-text">{label}</span>
    </span>
  );
};
