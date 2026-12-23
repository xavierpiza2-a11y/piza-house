import { Badge, DesignAvatar, GameDefinition, GameType, LevelInfo, Room } from '../types';
import {
  avatarCatDjImg,
  avatarCatRockstarImg,
  avatarChillPandaImg,
  avatarFireDragonImg,
  avatarGamerFoxImg,
  avatarGoldMicImg,
  avatarLionKingImg,
  avatarPartyDinoImg,
  avatarPizzaChefImg,
  avatarSpaceAstroImg,
  avatarXavRobotImg,
} from '../assets/images';
import { NEW_AVATAR_IMAGES } from './assets3d';
import { BADGE_DEFINITIONS, LEGACY_BADGES, LEVEL_TITLES_30, levelForXp30 } from './progression';

export const ANSWER_TIME = 15;
export const CIRC = 2 * Math.PI * 22;

export const EMOJIS = ['🎵','🎸','🎹','🎺','🥁','🎤','🎧','🌟','🔥','💫','👑','🚀','😎','🎯','🍕','🎲','🎮'];
export const COLORS = ['#F5C518','#2ABFBF','#ec4899','#8b5cf6','#10b981','#3b82f6','#ef4444','#06b6d4','#a855f7','#f59e0b'];
export const MEDALS = ['🥇','🥈','🥉'];
export const FUNNY_EMOJIS = ['🤣','😭','🎯','🔥','💀','🤯','👻','🎸','🎺','🦜','🐸','🤦','😤','🥴'];

export const GAMES: Record<GameType, GameDefinition> = {
  blindtest: { id: 'blindtest', name: 'Blind Test', emoji: '🎤', hostPlays: true, timer: 15 },
  bingo_classique: { id: 'bingo_classique', name: 'Bingo musical Classique', emoji: '🎱', hostPlays: true, timer: 30, tag: '🎱 BINGO MUSICAL 4×4' },
  bingo_express: { id: 'bingo_express', name: 'Bingo musical Express', emoji: '⚡', hostPlays: true, timer: 30, tag: '🎱 BINGO MUSICAL 3×3' },
  bingo_defi: { id: 'bingo_defi', name: 'Bingo musical Défi', emoji: '🎭', hostPlays: true, timer: 30, tag: '🎱 BINGO MUSICAL DÉFI' },
  bingo_original: { id: 'bingo_original', name: 'Bingo Original', emoji: '⭐', hostPlays: true, timer: 10, tag: '🎱 BINGO 5×5' },
  loto_traditionnel: { id: 'loto_traditionnel', name: 'Loto traditionnel', emoji: '🎱', hostPlays: true, timer: 10, tag: '🎱 LOTO 1-90' },
  // Anciens modes remplacés/supprimés : définitions conservées pour
  // afficher les salles/parties enregistrées héritées, plus proposés à la création.
  echelle_piza: { id: 'echelle_piza', name: 'Échelle Piza', emoji: '🪜', hostPlays: true, timer: 90, tag: '🪜 ÉCHELLE 1-10' },
  frenzy: { id: 'frenzy', name: 'Frénésie Pizza', emoji: '👆', hostPlays: true, timer: 30, tag: '👆 ARCADE' },
  quiz: { id: 'quiz', name: 'Quiz Culture G.', emoji: '💡', hostPlays: true, timer: 20 },
  catch: { id: 'catch', name: 'Pizza Catch', emoji: '🍕', hostPlays: true, timer: 30, tag: '🍕 ARCADE' },
  memory: { id: 'memory', name: 'Mémoire du Chef', emoji: '🧠', hostPlays: true, timer: 45, tag: '🧠 ARCADE' },
  reflex: { id: 'reflex', name: 'Réflexe Éclair', emoji: '⚡', hostPlays: true, timer: 9, tag: '⚡ ARCADE' },
};

export const LEVEL_TITLES = LEVEL_TITLES_30;

export function levelFor(xp: number, levelFloor = 1): LevelInfo {
  return levelForXp30(xp, levelFloor);
}

export const DESIGN_AVATARS: Record<string, DesignAvatar> = {
  avatar_rockstar: {
    id: 'avatar_rockstar',
    name: 'Cat Rockstar 🎸',
    price: 250,
    desc: 'Chat déjanté aux lunettes noires et guitare électrique.',
    image: avatarCatRockstarImg,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#1e1b4b"/><circle cx="50" cy="55" r="30" fill="#fb7185"/><rect x="25" y="42" width="50" height="18" rx="6" fill="#0f172a"/></svg>`,
  },
  avatar_cyberdj: {
    id: 'avatar_cyberdj',
    name: 'Cyber DJ 🎧',
    price: 350,
    desc: 'Casque néon à résonance électro-spatiale.',
    image: avatarCatDjImg,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#0284c7"/><circle cx="50" cy="56" r="22" fill="#0f172a"/></svg>`,
  },
  avatar_pizachef: {
    id: 'avatar_pizachef',
    name: 'Pizza Chef 🍕',
    price: 450,
    desc: 'La tranche sacrée de la Piza-House avec sa toque.',
    image: avatarPizzaChefImg,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#78350f"/><polygon points="50,22 18,82 82,82" fill="#f59e0b"/></svg>`,
  },
  avatar_goldmic: {
    id: 'avatar_goldmic',
    name: "Micro d'Or 🎤",
    price: 600,
    desc: 'Microphone trophée serti de diamants et couronne.',
    image: avatarGoldMicImg,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#1c1917"/><rect x="42" y="18" width="16" height="30" rx="8" fill="#f59e0b"/></svg>`,
  },
  avatar_spaceastro: {
    id: 'avatar_spaceastro',
    name: 'Astronaute 👨‍🚀',
    price: 750,
    desc: 'Casque galactique aux reflets nébuleux et étoiles.',
    image: avatarSpaceAstroImg,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#090d16"/><circle cx="50" cy="50" r="36" fill="#e2e8f0"/></svg>`,
  },
  avatar_dragon: {
    id: 'avatar_dragon',
    name: 'Dragon de Feu 🐉',
    price: 1000,
    desc: "Bébé dragon mythique cracheur d'étincelles dorées.",
    image: avatarFireDragonImg,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#450a0a"/><circle cx="50" cy="50" r="36" fill="#ef4444"/></svg>`,
  },
  avatar_robot: {
    id: 'avatar_robot',
    name: 'Xav Robot 🤖',
    price: 1200,
    desc: "L'incarnation cybernétique de votre hôte favori.",
    image: avatarXavRobotImg,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#0f172a"/><rect x="24" y="28" width="52" height="44" rx="10" fill="#94a3b8"/></svg>`,
  },
  avatar_lion: {
    id: 'avatar_lion',
    name: 'Lion King 🦁',
    price: 200,
    desc: 'Le roi félin de la savane aux lunettes dorées.',
    image: avatarLionKingImg,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#d97706"/><circle cx="50" cy="50" r="30" fill="#fde68a"/></svg>`,
  },
  avatar_fox: {
    id: 'avatar_fox',
    name: 'Gamer Fox 🦊',
    price: 200,
    desc: 'Renard ultra-connecté au micro-casque néon.',
    image: avatarGamerFoxImg,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#0e7490"/><circle cx="50" cy="50" r="30" fill="#fb923c"/></svg>`,
  },
  avatar_panda: {
    id: 'avatar_panda',
    name: 'Chill Panda 🐼',
    price: 200,
    desc: 'Panda épicurien savourant sa part de pizza.',
    image: avatarChillPandaImg,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#b45309"/><circle cx="50" cy="50" r="30" fill="#f1f5f9"/></svg>`,
  },
  avatar_dino: {
    id: 'avatar_dino',
    name: 'Party Dino 🦖',
    price: 200,
    desc: 'Bébé T-Rex festif coiffé de son chapeau confettis.',
    image: avatarPartyDinoImg,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#15803d"/><circle cx="50" cy="50" r="30" fill="#86efac"/></svg>`,
  },
  // Série soirée 3D (18 décembre 2026)
  avatar_frog_singer: {
    id: 'avatar_frog_singer',
    name: 'Grenouille Chanteuse 🐸',
    price: 350,
    desc: 'La grenouille crooner au micro doré et nœud papillon.',
    image: NEW_AVATAR_IMAGES.avatar_frog_singer,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#14532d"/><circle cx="50" cy="55" r="30" fill="#4ade80"/></svg>`,
  },
  avatar_lotto_penguin: {
    id: 'avatar_lotto_penguin',
    name: 'Pingouin du Loto 🐧',
    price: 400,
    desc: 'Le pingouin porte-bonheur qui couve sa boule de loto.',
    image: NEW_AVATAR_IMAGES.avatar_lotto_penguin,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#1e3a8a"/><circle cx="50" cy="55" r="30" fill="#e2e8f0"/></svg>`,
  },
  avatar_owl_host: {
    id: 'avatar_owl_host',
    name: 'Hibou Animateur 🦉',
    price: 500,
    desc: 'Le hibou présentateur au micro doré, maître de cérémonie.',
    image: NEW_AVATAR_IMAGES.avatar_owl_host,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#312e81"/><circle cx="50" cy="55" r="30" fill="#a78bfa"/></svg>`,
  },
  avatar_disco_bear: {
    id: 'avatar_disco_bear',
    name: 'Ours Disco 🪩',
    price: 600,
    desc: 'Ours afro et lunettes disco, roi de la piste de danse.',
    image: NEW_AVATAR_IMAGES.avatar_disco_bear,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#831843"/><circle cx="50" cy="55" r="30" fill="#f59e0b"/></svg>`,
  },
  avatar_pizza_mascot: {
    id: 'avatar_pizza_mascot',
    name: 'Mascotte Pizza 🍕',
    price: 750,
    desc: 'La part de pizza mascotte, lunettes de soleil et bras levés.',
    image: NEW_AVATAR_IMAGES.avatar_pizza_mascot,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#78350f"/><polygon points="50,22 18,82 82,82" fill="#f59e0b"/></svg>`,
  },
  avatar_unicorn_dj: {
    id: 'avatar_unicorn_dj',
    name: 'Licorne DJ 🦄',
    price: 900,
    desc: 'Licorne DJ arc-en-ciel aux platines de la soirée.',
    image: NEW_AVATAR_IMAGES.avatar_unicorn_dj,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#701a75"/><circle cx="50" cy="55" r="30" fill="#f9a8d4"/></svg>`,
  },
  // Collection Noël 🎄
  avatar_noel_chat: {
    id: 'avatar_noel_chat',
    name: 'Chat de Noël 🐱',
    price: 350,
    desc: 'Le chat de la maison, bonnet de Noël et air malicieux.',
    image: NEW_AVATAR_IMAGES.avatar_noel_chat,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#14532d"/><circle cx="50" cy="55" r="30" fill="#fca5a5"/></svg>`,
  },
  avatar_noel_pingouin: {
    id: 'avatar_noel_pingouin',
    name: 'Pingouin de Noël 🐧',
    price: 400,
    desc: 'Pingouin emmitouflé, prêt pour la soirée de Noël.',
    image: NEW_AVATAR_IMAGES.avatar_noel_pingouin,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#0c4a6e"/><circle cx="50" cy="55" r="30" fill="#e2e8f0"/></svg>`,
  },
  avatar_noel_lutin: {
    id: 'avatar_noel_lutin',
    name: 'Lutin de Noël 🧝',
    price: 500,
    desc: 'Le lutin farceur qui prépare les cadeaux en musique.',
    image: NEW_AVATAR_IMAGES.avatar_noel_lutin,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#166534"/><circle cx="50" cy="55" r="30" fill="#fde68a"/></svg>`,
  },
  avatar_noel_bonhomme: {
    id: 'avatar_noel_bonhomme',
    name: 'Bonhomme de neige ⛄',
    price: 600,
    desc: 'Bonhomme de neige souriant, écharpe et carotte au vent.',
    image: NEW_AVATAR_IMAGES.avatar_noel_bonhomme,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#155e75"/><circle cx="50" cy="55" r="30" fill="#f8fafc"/></svg>`,
  },
  avatar_noel_renne: {
    id: 'avatar_noel_renne',
    name: 'Renne de Noël 🦌',
    price: 750,
    desc: 'Le renne au nez lumineux qui guide le traîneau.',
    image: NEW_AVATAR_IMAGES.avatar_noel_renne,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#7f1d1d"/><circle cx="50" cy="55" r="30" fill="#d6a05a"/></svg>`,
  },
  avatar_noel_pizza: {
    id: 'avatar_noel_pizza',
    name: 'Pizza de Noël 🍕',
    price: 900,
    desc: 'La part de pizza des fêtes, guirlande et boules de Noël.',
    image: NEW_AVATAR_IMAGES.avatar_noel_pizza,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#78350f"/><polygon points="50,22 18,82 82,82" fill="#f59e0b"/></svg>`,
  },
  // Collection Saint-Valentin 💘
  avatar_valentin_chat: {
    id: 'avatar_valentin_chat', name: 'Chat amoureux 🐱', price: 350, desc: 'Le chat de la maison, cœur et air malicieux.', image: NEW_AVATAR_IMAGES.avatar_valentin_chat,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#831843"/><circle cx="50" cy="55" r="30" fill="#f9a8d4"/></svg>`,
  },
  avatar_valentin_pingouins: {
    id: 'avatar_valentin_pingouins', name: 'Pingouins en couple 🐧', price: 400, desc: 'Deux pingouins amoureux, prêts pour la soirée.', image: NEW_AVATAR_IMAGES.avatar_valentin_pingouins,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#831843"/><circle cx="50" cy="55" r="30" fill="#f9a8d4"/></svg>`,
  },
  avatar_valentin_renard: {
    id: 'avatar_valentin_renard', name: 'Renard romantique 🦊', price: 500, desc: 'Le renard charmeur qui prépare la soirée en musique.', image: NEW_AVATAR_IMAGES.avatar_valentin_renard,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#831843"/><circle cx="50" cy="55" r="30" fill="#f9a8d4"/></svg>`,
  },
  avatar_valentin_pizza: {
    id: 'avatar_valentin_pizza', name: 'Pizza cœur 🍕', price: 600, desc: 'La part de pizza des amoureux, cœur fondant.', image: NEW_AVATAR_IMAGES.avatar_valentin_pizza,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#831843"/><circle cx="50" cy="55" r="30" fill="#f9a8d4"/></svg>`,
  },
  avatar_valentin_cupidon: {
    id: 'avatar_valentin_cupidon', name: 'Cupidon DJ 🏹', price: 750, desc: 'Cupidon aux platines, flèches et tubes d’amour.', image: NEW_AVATAR_IMAGES.avatar_valentin_cupidon,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#831843"/><circle cx="50" cy="55" r="30" fill="#f9a8d4"/></svg>`,
  },
  avatar_valentin_licorne: {
    id: 'avatar_valentin_licorne', name: 'Licorne rose 🦄', price: 900, desc: 'Licorne rose aux platines de la Saint-Valentin.', image: NEW_AVATAR_IMAGES.avatar_valentin_licorne,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#831843"/><circle cx="50" cy="55" r="30" fill="#f9a8d4"/></svg>`,
  },
  // Collection Pâques 🐣
  avatar_paques_lapin: {
    id: 'avatar_paques_lapin', name: 'Lapin de Pâques 🐰', price: 350, desc: 'Le lapin de Pâques, panier d’œufs et air malicieux.', image: NEW_AVATAR_IMAGES.avatar_paques_lapin,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#365314"/><circle cx="50" cy="55" r="30" fill="#fde68a"/></svg>`,
  },
  avatar_paques_poussin: {
    id: 'avatar_paques_poussin', name: 'Poussin chanteur 🐣', price: 400, desc: 'Le poussin qui chante dès la sortie de l’œuf.', image: NEW_AVATAR_IMAGES.avatar_paques_poussin,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#365314"/><circle cx="50" cy="55" r="30" fill="#fde68a"/></svg>`,
  },
  avatar_paques_chat: {
    id: 'avatar_paques_chat', name: 'Chat aux œufs 🐱', price: 500, desc: 'Le chat de la maison, œufs décorés et air malicieux.', image: NEW_AVATAR_IMAGES.avatar_paques_chat,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#365314"/><circle cx="50" cy="55" r="30" fill="#f9a8d4"/></svg>`,
  },
  avatar_paques_pizza: {
    id: 'avatar_paques_pizza', name: 'Pizza œuf 🍕', price: 600, desc: 'La part de pizza de Pâques, œuf décoré fondant.', image: NEW_AVATAR_IMAGES.avatar_paques_pizza,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#365314"/><circle cx="50" cy="55" r="30" fill="#fde68a"/></svg>`,
  },
  avatar_paques_renard: {
    id: 'avatar_paques_renard', name: 'Renard printanier 🦊', price: 750, desc: 'Le renard du printemps qui prépare la chasse aux œufs en musique.', image: NEW_AVATAR_IMAGES.avatar_paques_renard,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#365314"/><circle cx="50" cy="55" r="30" fill="#f9a8d4"/></svg>`,
  },
  avatar_paques_licorne: {
    id: 'avatar_paques_licorne', name: 'Licorne fleurie 🦄', price: 900, desc: 'Licorne fleurie aux platines du printemps.', image: NEW_AVATAR_IMAGES.avatar_paques_licorne,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#365314"/><circle cx="50" cy="55" r="30" fill="#f9a8d4"/></svg>`,
  },
  // Collection Halloween 🎃
  avatar_halloween_chat: {
    id: 'avatar_halloween_chat', name: 'Chat sorcier 🐱', price: 350, desc: 'Le chat sorcier de la maison, chapeau pointu et air malicieux.', image: NEW_AVATAR_IMAGES.avatar_halloween_chat,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#3b0764"/><circle cx="50" cy="55" r="30" fill="#f97316"/></svg>`,
  },
  avatar_halloween_fantome: {
    id: 'avatar_halloween_fantome', name: 'Fantôme chanteur 👻', price: 400, desc: 'Le fantôme qui chante dès la tombée de la nuit.', image: NEW_AVATAR_IMAGES.avatar_halloween_fantome,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#3b0764"/><circle cx="50" cy="55" r="30" fill="#f8fafc"/></svg>`,
  },
  avatar_halloween_citrouille: {
    id: 'avatar_halloween_citrouille', name: 'Citrouille DJ 🎃', price: 500, desc: 'La citrouille lumineuse aux platines de la soirée déguisée.', image: NEW_AVATAR_IMAGES.avatar_halloween_citrouille,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#3b0764"/><circle cx="50" cy="55" r="30" fill="#f97316"/></svg>`,
  },
  avatar_halloween_pizza: {
    id: 'avatar_halloween_pizza', name: 'Pizza vampire 🍕', price: 600, desc: 'La part de pizza vampire, cape et crocs fondants.', image: NEW_AVATAR_IMAGES.avatar_halloween_pizza,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#3b0764"/><circle cx="50" cy="55" r="30" fill="#f97316"/></svg>`,
  },
  avatar_halloween_hibou: {
    id: 'avatar_halloween_hibou', name: 'Hibou sorcier 🦉', price: 750, desc: 'Le hibou sorcier qui veille sur la soirée en musique.', image: NEW_AVATAR_IMAGES.avatar_halloween_hibou,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#3b0764"/><circle cx="50" cy="55" r="30" fill="#a855f7"/></svg>`,
  },
  avatar_halloween_licorne: {
    id: 'avatar_halloween_licorne', name: 'Licorne sombre 🦄', price: 900, desc: 'Licorne sombre aux platines d’Halloween.', image: NEW_AVATAR_IMAGES.avatar_halloween_licorne,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#3b0764"/><circle cx="50" cy="55" r="30" fill="#a855f7"/></svg>`,
  },
  // Collection Été ☀️
  avatar_ete_chat: {
    id: 'avatar_ete_chat', name: 'Chat en vacances 🐱', price: 350, desc: 'Le chat de la maison en vacances, lunettes de soleil et glace à la main.', image: NEW_AVATAR_IMAGES.avatar_ete_chat,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#075985"/><circle cx="50" cy="55" r="30" fill="#facc15"/></svg>`,
  },
  avatar_ete_pingouin: {
    id: 'avatar_ete_pingouin', name: 'Pingouin surfeur 🐧', price: 400, desc: 'Le pingouin qui surfe dès les premières vagues de l’été.', image: NEW_AVATAR_IMAGES.avatar_ete_pingouin,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#075985"/><circle cx="50" cy="55" r="30" fill="#38bdf8"/></svg>`,
  },
  avatar_ete_renard: {
    id: 'avatar_ete_renard', name: 'Renard campeur 🦊', price: 500, desc: 'Le renard campeur, tente montée et guitare au coin du feu.', image: NEW_AVATAR_IMAGES.avatar_ete_renard,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#075985"/><circle cx="50" cy="55" r="30" fill="#fb923c"/></svg>`,
  },
  avatar_ete_pizza: {
    id: 'avatar_ete_pizza', name: 'Pizza soleil 🍕', price: 600, desc: 'La part de pizza soleil, rayons dorés et fromage fondant.', image: NEW_AVATAR_IMAGES.avatar_ete_pizza,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#075985"/><circle cx="50" cy="55" r="30" fill="#facc15"/></svg>`,
  },
  avatar_ete_hibou: {
    id: 'avatar_ete_hibou', name: 'Hibou lifeguard 🦉', price: 750, desc: 'Le hibou sauveteur qui veille sur la plage en musique.', image: NEW_AVATAR_IMAGES.avatar_ete_hibou,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#075985"/><circle cx="50" cy="55" r="30" fill="#f87171"/></svg>`,
  },
  avatar_ete_licorne: {
    id: 'avatar_ete_licorne', name: 'Licorne plage 🦄', price: 900, desc: 'Licorne plage aux platines de la soirée d’été.', image: NEW_AVATAR_IMAGES.avatar_ete_licorne,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#075985"/><circle cx="50" cy="55" r="30" fill="#f9a8d4"/></svg>`,
  },
  // Collection Anniversaire 🎂
  avatar_anniversaire_chat: {
    id: 'avatar_anniversaire_chat', name: 'Chat de fête 🐱', price: 350, desc: 'Le chat de la maison avec son chapeau de fête.', image: NEW_AVATAR_IMAGES.avatar_anniversaire_chat,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#831843"/><circle cx="50" cy="55" r="30" fill="#f472b6"/></svg>`,
  },
  avatar_anniversaire_pingouin: {
    id: 'avatar_anniversaire_pingouin', name: 'Pingouin cadeau 🐧', price: 400, desc: 'Le pingouin qui apporte le cadeau en musique.', image: NEW_AVATAR_IMAGES.avatar_anniversaire_pingouin,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#831843"/><circle cx="50" cy="55" r="30" fill="#facc15"/></svg>`,
  },
  avatar_anniversaire_renard: {
    id: 'avatar_anniversaire_renard', name: 'Renard confettis 🦊', price: 500, desc: 'Le renard confettis, roi de la piste de danse.', image: NEW_AVATAR_IMAGES.avatar_anniversaire_renard,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#831843"/><circle cx="50" cy="55" r="30" fill="#fb923c"/></svg>`,
  },
  avatar_anniversaire_pizza: {
    id: 'avatar_anniversaire_pizza', name: 'Pizza gâteau 🍕', price: 600, desc: 'La part de pizza gâteau, bougies allumées.', image: NEW_AVATAR_IMAGES.avatar_anniversaire_pizza,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#831843"/><circle cx="50" cy="55" r="30" fill="#fde68a"/></svg>`,
  },
  avatar_anniversaire_hibou: {
    id: 'avatar_anniversaire_hibou', name: 'Hibou de fête 🦉', price: 750, desc: 'Le hibou animateur qui lance la soirée d’anniversaire.', image: NEW_AVATAR_IMAGES.avatar_anniversaire_hibou,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#831843"/><circle cx="50" cy="55" r="30" fill="#a855f7"/></svg>`,
  },
  avatar_anniversaire_licorne: {
    id: 'avatar_anniversaire_licorne', name: 'Licorne ballon 🦄', price: 900, desc: 'Licorne ballon aux platines de la fête.', image: NEW_AVATAR_IMAGES.avatar_anniversaire_licorne,
    svg: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#831843"/><circle cx="50" cy="55" r="30" fill="#f9a8d4"/></svg>`,
  },
};

export const BADGES: Badge[] = BADGE_DEFINITIONS.map((b) => ({
  id: b.id, icon: b.icon, name: b.name, desc: b.desc,
}));
export { LEGACY_BADGES };

export function getAnswerTime(gameType?: GameType): number {
  if (gameType && GAMES[gameType]?.timer) {
    return GAMES[gameType].timer;
  }
  return 15;
}

export function getPlayerStreak(room: Room, playerId: string, uptoRound: number): number {
  let streak = 0;
  for (let i = 0; i < uptoRound; i++) {
    const q = room.questions[i];
    const ans = room.answers?.[i]?.[playerId];
    if (ans && q && ans.choice === q.answer) streak++;
    else streak = 0;
  }
  return streak;
}


export function ts(): number {
  return Date.now();
}

export function genCode(): string {
  return Math.random().toString(36).substring(2, 7).toUpperCase();
}

export function randAvatar(): string {
  // Avatar invité tiré au hasard, hors collection Noël (boutique).
  const keys = Object.keys(DESIGN_AVATARS).filter((id) => !id.startsWith('avatar_noel_') && !id.startsWith('avatar_valentin_') && !id.startsWith('avatar_paques_') && !id.startsWith('avatar_halloween_') && !id.startsWith('avatar_ete_') && !id.startsWith('avatar_anniversaire_'));
  return keys[Math.floor(Math.random() * keys.length)] || 'avatar_rockstar';
}

export function randItem<T>(a: T[]): T {
  return a[Math.floor(Math.random() * a.length)];
}

export function randomColor(): string {
  return COLORS[Math.floor(Math.random() * COLORS.length)];
}

export function esc(s: string): string {
  return (s || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;');
}

export function fmtDate(t: number): string {
  return new Date(t).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
}
