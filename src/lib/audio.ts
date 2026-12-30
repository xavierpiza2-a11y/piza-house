// Soundboard Piza-House : uniquement les fichiers audio générés dans
// public/audio/soundboard. Aucun ancien effet synthétique, aucun repli :
// si le navigateur bloque la lecture, on ne joue rien d'autre à la place.
//
// Diffusion (protocole v3) : le serveur envoie UN événement sfx:trigger
// à tous les appareils de la salle (hôte, joueurs, TV). L'hôte ne joue
// PAS localement au tap : il joue via la même diffusion que tout le
// monde, donc un seul chemin de lecture par appareil. Trois verrous
// empêchent tout doublon sur un même téléphone :
//  1. un seul élément Audio réutilisé (le précédent son est coupé) ;
//  2. déduplication par identifiant de déclenchement dans l'onglet ;
//  3. revendication partagée entre onglets du même navigateur
//     (localStorage) : PWA + onglet Chrome ouverts en même temps sur
//     le même téléphone ne jouent qu'une fois à eux deux.

export const SOUNDBOARD_SOUNDS = [
  'applause', 'laugh', 'buzz', 'airhorn', 'fanfare', 'drumroll',
  'boom', 'dramatic', 'bell', 'victory', 'whistle', 'sad',
  'phrase-bravo', 'phrase-suspense', 'phrase-gagne', 'phrase-oh-non',
  'phrase-applaudit', 'phrase-derniere-manche', 'phrase-a-vous',
  'phrase-qui-va-gagner',
] as const;

// Compte à rebours de départ : voix du Loto (masculine chaleureuse
// et grave, variante française) — cinq, quatre, trois, deux, un,
// partez. Même lecteur unique que la soundboard : un seul son à la
// fois sur l'appareil, le précédent est coupé, jamais de superposition.
export const COUNTDOWN_SOUNDS = ['cinq', 'quatre', 'trois', 'deux', 'un', 'partez'] as const;
export type CountdownSound = typeof COUNTDOWN_SOUNDS[number];

const SOUND_VERSION = 4;
const ONCE_KEY = 'piza_sfx_once_v3';
const ONCE_WINDOW_MS = 30000;
// WAV silencieux de 0 échantillon : sert uniquement à déverrouiller le
// lecteur pendant un geste. Avant, le déverrouillage jouait la cloche
// volume 0 sur le même élément : en course avec le vrai son (volume
// remonté avant le démarrage effectif), il pouvait s'entendre par-dessus.
const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';

const recentSfxIds = new Set<string>();
let player: HTMLAudioElement | null = null;
let generation = 0;
let unlocked = false;
let unlockPromise: Promise<boolean> | null = null;
let lastSfxAt = 0;
let preloaded = false;

function ensurePlayer(): HTMLAudioElement {
  if (!player) {
    player = new Audio();
    player.preload = 'auto';
  }
  return player;
}

export function preloadSoundboard(options: { immediate?: boolean } = {}): void {
  if (preloaded) return;
  // Préchargement sélectif : en économie de données ou connexion très
  // lente, les sons partiront à la demande (cache long ensuite). Sur
  // connexion normale, chargement différé et étalé pour ne pas
  // concurrencer l'entrée en salle ni le premier extrait Deezer.
  const connection = (navigator as any).connection;
  if (!options.immediate && (connection?.saveData || ['slow-2g', '2g'].includes(connection?.effectiveType))) {
    return;
  }
  preloaded = true;
  // Les voix du compte à rebours partent en premier : elles doivent
  // être prêtes dès le premier Démarrer, elles sont minuscules.
  const hrefs = [
    ...COUNTDOWN_SOUNDS.map((id) => `/audio/countdown/${id}.mp3?v=${SOUND_VERSION}`),
    ...SOUNDBOARD_SOUNDS.map((id) => `/audio/soundboard/${id}.mp3?v=${SOUND_VERSION}`),
  ];
  const loadBatch = (start: number) => {
    for (const href of hrefs.slice(start, start + 4)) {
      const link = document.createElement('link');
      link.rel = 'preload';
      link.as = 'audio';
      link.href = href;
      document.head.appendChild(link);
    }
    if (start + 4 < hrefs.length) {
      window.setTimeout(() => loadBatch(start + 4), options.immediate ? 60 : 350);
    }
  };
  if (options.immediate) {
    loadBatch(0);
  } else if (typeof (window as any).requestIdleCallback === 'function') {
    (window as any).requestIdleCallback(() => loadBatch(0), { timeout: 3000 });
  } else {
    window.setTimeout(() => loadBatch(0), 2500);
  }
}

// Revendique un déclenchement pour CE navigateur, tous onglets confondus.
function claimTrigger(triggerId: string): boolean {
  if (recentSfxIds.has(triggerId)) return false;
  recentSfxIds.add(triggerId);
  window.setTimeout(() => recentSfxIds.delete(triggerId), ONCE_WINDOW_MS);
  try {
    const now = Date.now();
    const raw = localStorage.getItem(ONCE_KEY);
    const seen: Record<string, number> = raw ? JSON.parse(raw) : {};
    for (const [id, at] of Object.entries(seen)) {
      if (now - at > ONCE_WINDOW_MS) delete seen[id];
    }
    if (seen[triggerId]) return false;
    seen[triggerId] = now;
    localStorage.setItem(ONCE_KEY, JSON.stringify(seen));
  } catch { /* stockage indisponible : déduplication d'onglet seulement */ }
  return true;
}

// À appeler pendant un vrai geste. Aucun son audible : source
// silencieuse + muet, et si un vrai son démarre entre-temps
// (génération changée), on ne touche plus au lecteur.
export function unlockSoundboard(): Promise<boolean> {
  if (unlocked) return Promise.resolve(true);
  if (unlockPromise) return unlockPromise;
  // Un vrai son est déjà en cours de lecture (voix du compte à
  // rebours ou soundboard) : ne jamais le couper pour un amorçage
  // silencieux. Le prochain geste réessaiera si besoin.
  if (player && !player.paused && player.src && !player.src.startsWith('data:')) {
    return Promise.resolve(false);
  }
  const audio = ensurePlayer();
  const currentGeneration = generation;
  unlockPromise = (async () => {
    try {
      audio.muted = true;
      audio.volume = 0;
      audio.src = SILENT_WAV;
      await audio.play();
      if (currentGeneration !== generation) return unlocked;
      audio.pause();
      try { audio.currentTime = 0; } catch { /* flux déjà fermé */ }
      audio.muted = false;
      unlocked = true;
      return true;
    } catch {
      if (currentGeneration === generation) audio.muted = false;
      return false;
    } finally {
      unlockPromise = null;
    }
  })();
  return unlockPromise;
}

function startSound(type: string, volume: number, folder: 'soundboard' | 'countdown' = 'soundboard'): boolean {
  generation += 1;
  const currentGeneration = generation;
  const audio = ensurePlayer();
  audio.pause();
  try { audio.currentTime = 0; } catch { /* flux déjà fermé */ }
  audio.muted = false;
  audio.src = `/audio/${folder}/${type}.mp3?v=${SOUND_VERSION}`;
  audio.volume = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.85));
  audio.load();
  void audio.play()
    .then(() => { if (currentGeneration === generation) unlocked = true; })
    .catch(() => { if (currentGeneration === generation) unlocked = false; });
  return true;
}

export function playSoundboardSound(type: string, volume = 0.85, triggerId?: string): boolean {
  if (!(SOUNDBOARD_SOUNDS as readonly string[]).includes(type)) return false;
  if (triggerId && !claimTrigger(triggerId)) return false;
  const nowMs = Date.now();
  if (nowMs - lastSfxAt < 450) return false;
  lastSfxAt = nowMs;
  return startSound(type, volume);
}

// Diffusion serveur : même événement, même délai de départ pour tous
// les appareils. Revendication dès la réception : le repli hôte
// éventuel (même identifiant) sera bloqué, jamais un deuxième son.
export function playSoundboardTrigger(trigger: {
  id: string; sound: string; volume?: number; delayMs?: number;
}): boolean {
  if (!(SOUNDBOARD_SOUNDS as readonly string[]).includes(trigger.sound)) return false;
  if (!claimTrigger(trigger.id)) return false;
  const delay = Math.max(0, Math.min(2000, Number(trigger.delayMs) || 0));
  window.setTimeout(() => {
    lastSfxAt = Date.now();
    startSound(trigger.sound, trigger.volume ?? 0.85);
  }, delay);
  return true;
}

export function playAudioEffect(type: string, volume = 0.85, triggerId?: string): void {
  playSoundboardSound(type, volume, triggerId);
}

/**
 * Voix du compte à rebours de départ. Même politique que la
 * soundboard : jouée sur tous les téléphones et sur la TV si son
 * écoute est activée, un seul lecteur par appareil (le son précédent
 * est coupé), déduplication par identifiant d'étape y compris entre
 * onglets du même navigateur. Pas d'anti-spam soundboard : la voix
 * coupe un éventuel son de soundboard au lieu d'être bloquée par lui.
 */
export function playCountdownSound(kind: CountdownSound, triggerId: string): boolean {
  if (!(COUNTDOWN_SOUNDS as readonly string[]).includes(kind)) return false;
  if (!claimTrigger(triggerId)) return false;
  lastSfxAt = Date.now();
  return startSound(kind, 0.9, 'countdown');
}

/** Annulation du départ : couper la voix en cours, sans toucher au reste. */
export function stopCountdownSound(): void {
  if (!player) return;
  if (!player.src.includes('/audio/countdown/')) return;
  generation += 1;
  player.pause();
  try { player.currentTime = 0; } catch { /* flux déjà fermé */ }
}
