// Compte à rebours de départ, décidé par Xavier : cinq, quatre,
// trois, deux, un, partez, avec la voix du Loto, synchronisé
// téléphones et TV, avant chaque début de partie
// (revanche comprise, puisqu'elle repasse par le salon puis Démarrer).
//
// Le serveur est la source de vérité : il pose countdownStartedAt /
// countdownEndsAt et ne bascule en phase « music » qu'à la fin du
// compte à rebours. Aucun temps de manche n'est donc perdu, aucune
// réponse n'est acceptée avant (les routes exigent la phase music),
// et l'initialisation du jeu (grilles, premier numéro, thème Échelle)
// n'a lieu qu'au GO : rien ne fuit pendant le compte à rebours.

/** Durée totale : 5 chiffres d'une seconde. « Partez » tombe
 * exactement à l'échéance, en même temps que le départ de la manche
 * et de la musique (avant : GO affiché 700 ms avant la musique,
 * d'où le décalage signalé par Xavier). */
export const COUNTDOWN_TOTAL_MS = 5000;
/** Marge de diffusion avant le « cinq » : le serveur pose l'échéance
 * 1,5 s avant le début audible du compte à rebours, le temps que
 * l'état atteigne hôte, joueurs et TV (diffusion regroupée, poll TV,
 * montage de l'écran). Pendant cette marge, l'affichage reste sur 5 ;
 * ensuite chaque chiffre dure une seconde et « partez » tombe
 * exactement à l'échéance, avec la musique. Sans cette marge, la
 * première seconde était consommée avant l'arrivée de l'état sur
 * certains écrans et le compte à rebours commençait visiblement à 4
 * (signalé par Xavier). */
export const COUNTDOWN_LEAD_MS = 1500;
/** Durée d'affichage de « PARTEZ » après l'échéance, par-dessus le
 * début de manche déjà lancé. */
export const COUNTDOWN_GO_MS = 700;

export type CountdownDisplay = 5 | 4 | 3 | 2 | 1 | 'GO';

/**
 * Chiffre à afficher pour un temps restant donné (ms avant le début
 * réel de la manche) : 5, 4, 3, 2, 1 chaque seconde, puis « GO »
 * (affiché « PARTEZ ») pendant COUNTDOWN_GO_MS APRÈS l'échéance,
 * quand la manche et la musique sont déjà parties.
 */
export function countdownDisplay(remainingMs: number): CountdownDisplay | null {
  if (!Number.isFinite(remainingMs)) return null;
  if (remainingMs <= 0) return remainingMs > -COUNTDOWN_GO_MS ? 'GO' : null;
  const value = Math.ceil(remainingMs / 1000);
  return Math.min(5, Math.max(1, value)) as CountdownDisplay;
}

/** Étapes vocales : instant (ms avant échéance) et fichier voix. */
export const COUNTDOWN_VOICE_STEPS = [
  { display: 5, beforeMs: 5000, sound: 'cinq' },
  { display: 4, beforeMs: 4000, sound: 'quatre' },
  { display: 3, beforeMs: 3000, sound: 'trois' },
  { display: 2, beforeMs: 2000, sound: 'deux' },
  { display: 1, beforeMs: 1000, sound: 'un' },
  { display: 'GO', beforeMs: 0, sound: 'partez' },
] as const;

/** Affichage courant d'une salle en compte à rebours, ou null. */
export function roomCountdownDisplay(
  room: { phase?: string; countdownEndsAt?: number | null } | null | undefined,
  now: number = Date.now(),
): CountdownDisplay | null {
  if (!room || !room.countdownEndsAt) return null;
  if (room.phase !== 'countdown' && room.phase !== 'music') return null;
  return countdownDisplay(room.countdownEndsAt - now);
}
