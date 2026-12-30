// Synchronisation compteur / audio audible (bingos musicaux, Blind Test
// et Blind Test Survie).
//
// Bug du 17 décembre 2026 : le compteur démarrait côté serveur dès la
// transition de manche, alors que le widget Deezer (iframe créée à ce
// moment-là, démontée à la révélation) mettait 4 à 6 s à produire du son
// sur le téléphone de l'hôte. Les joueurs perdaient ce temps sur leurs
// 30 s (15 s en Blind Test).
//
// Principe : le compteur ne démarre que lorsque l'hôte signale que
// l'audio joue réellement (événement « playing » du lecteur natif).
// Le serveur décale alors musicStartedAt à cet instant. Si le signal
// n'arrive jamais (ancien client, audio bloqué), le compteur démarre
// après un délai de grâce borné pour ne jamais bloquer la partie.

export const AUDIO_SYNC_GRACE_MS = 8000;
export const AUDIO_SYNC_MAX_SHIFT_MS = 30000;

// Source unique des jeux dont l'extrait Deezer est joué par le
// lecteur hôte/TV. Blind Test Survie doit y figurer : sans lui,
// HostAudioPlayer ne se monte pas, aucun extrait n'est préchargé ni
// programmé à « partez », et le signal « musique audible » est refusé
// côté serveur (bug Légende solo signalé par Xavier, aucun son).
const MUSICAL_GAME_TYPES = ['blindtest', 'blind_survie', 'bingo_classique', 'bingo_express', 'bingo_defi'];

export function isMusicalGameType(gameType?: string | null): boolean {
  return !!gameType && MUSICAL_GAME_TYPES.includes(gameType);
}

/**
 * Demande au lecteur hôte/TV de s'amorcer en muet pendant le geste
 * utilisateur courant (tap Démarrer chez l'hôte, activation de
 * l'écoute sur la TV). Le départ musical programmé à « partez »
 * arrive plusieurs secondes après le geste : sans cet amorçage dans
 * le geste, certains navigateurs mobiles peuvent encore bloquer la
 * lecture programmée. Aucun son audible, aucun doublon : le lecteur
 * unique est seulement déverrouillé, puis remis à zéro.
 */
export const HOST_AUDIO_UNLOCK_EVENT = 'piza:unlock-host-audio';

export function requestHostAudioUnlock(force = false): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(HOST_AUDIO_UNLOCK_EVENT, { detail: { force } }));
}

export interface AudioSyncRoomLike {
  gameType?: string | null;
  phase?: string;
  currentQ?: number;
  musicStartedAt?: number | null;
  audioStartedRound?: number | null;
}

// Vrai tant que la musique de la manche n'est pas confirmée audible et
// que le délai de grâce n'est pas écoulé : compteur gelé, réponses fermées.
export function audioSyncPending(room: AudioSyncRoomLike, now: number): boolean {
  if (!isMusicalGameType(room.gameType)) return false;
  if (room.phase !== 'music' || !room.musicStartedAt) return false;
  if (room.audioStartedRound === room.currentQ) return false;
  return now < room.musicStartedAt + AUDIO_SYNC_GRACE_MS;
}

// Instant de départ effectif du compteur : celui du signal de lecture
// quand il a eu lieu (musicStartedAt a été décalé par le serveur), sinon
// départ de manche + délai de grâce.
export function effectiveMusicStartedAt(room: AudioSyncRoomLike, now: number): number {
  const startedAt = room.musicStartedAt || now;
  if (!isMusicalGameType(room.gameType)) return startedAt;
  if (room.audioStartedRound === room.currentQ) return startedAt;
  return startedAt + AUDIO_SYNC_GRACE_MS;
}

// Signal « l'audio joue » de l'hôte : décale le départ du compteur à
// l'instant audible, une seule fois par manche. Renvoie vrai si appliqué.
export function applyAudioStarted(
  room: AudioSyncRoomLike & { musicStartedAt: number | null; audioStartedRound?: number | null },
  round: number,
  now: number
): boolean {
  if (!isMusicalGameType(room.gameType)) return false;
  if (room.phase !== 'music' || !room.musicStartedAt) return false;
  if (round !== room.currentQ) return false;
  if (room.audioStartedRound === round) return false;
  const shift = now - room.musicStartedAt;
  if (shift < -1000 || shift > AUDIO_SYNC_MAX_SHIFT_MS) return false;
  room.musicStartedAt = now;
  room.audioStartedRound = round;
  return true;
}

// Fin d'extrait Deezer (30 s) alignée sur le compteur bingo de 30 s :
// fondu propre sur les 1,5 dernières secondes plutôt qu'une coupure
// nette. Blind Test (15 s) : volume plein, la révélation coupe avant.
export function previewFadeVolume(
  gameType: string | null | undefined,
  currentTime: number,
  duration: number
): number {
  if (!gameType || !(gameType.startsWith('bingo_') && gameType !== 'bingo_original')) return 1;
  if (!Number.isFinite(duration) || duration <= 0) return 1;
  const remaining = duration - currentTime;
  if (remaining >= 1.5) return 1;
  return Math.max(0, Math.min(1, remaining / 1.5));
}

// Identité complète d'un extrait chargé dans le lecteur persistant.
// Une revanche réutilise la même salle et repart à la manche 0 avec
// les questions remélangées : roomCode + round seuls désignaient
// encore l'ancien titre, et le signal « audio démarré » déjà émis
// pour la manche 0 bloquait les réponses jusqu'au délai de grâce.
// La partie (rematchCount), la manche et le titre font donc partie
// de l'identité, jamais la salle seule.
export interface LoadedAudioPreview {
  roomCode: string;
  rematchCount: number;
  round: number;
  trackId: string | null;
  preview: string | null;
}

export function audioPreviewIdentity(
  roomCode: string,
  rematchCount: number | null | undefined,
  round: number,
  trackId?: string | null,
): string {
  return `${roomCode}:${rematchCount || 0}:${round}:${trackId || ''}`;
}

export function isCurrentAudioPreview(
  loaded: LoadedAudioPreview | null | undefined,
  roomCode: string,
  rematchCount: number | null | undefined,
  round: number,
  trackId?: string | null,
): boolean {
  if (!loaded?.preview) return false;
  if (loaded.roomCode !== roomCode) return false;
  if ((loaded.rematchCount || 0) !== (rematchCount || 0)) return false;
  if (loaded.round !== round) return false;
  // Titre courant connu et extrait identifié : un autre titre est
  // périmé, même dans la même partie (échange de question, revanche).
  // Un préchargement de manche future arrive sans titre exposé :
  // partie + manche suffisent alors, la revanche l'invalide.
  if (trackId && loaded.trackId && loaded.trackId !== trackId) return false;
  return true;
}
