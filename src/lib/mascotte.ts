// Mascotte vivante Piza-House : réglage local par appareil.
// Activée par défaut, désactivable dans le profil ; le choix est
// mémorisé sur le téléphone, jamais envoyé au serveur.
export const MASCOTTE_SETTING_KEY = 'bt:mascotte';
export const MASCOTTE_CHANGE_EVENT = 'piza:mascotte-change';

export function mascotteEnabled(storage: Pick<Storage, 'getItem'> | null | undefined): boolean {
  try {
    return storage?.getItem(MASCOTTE_SETTING_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setMascotteEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(MASCOTTE_SETTING_KEY, enabled ? 'on' : 'off');
  } catch {
    // Stockage indisponible : le réglage vaut pour la session via l'événement.
  }
  window.dispatchEvent(new CustomEvent<boolean>(MASCOTTE_CHANGE_EVENT, { detail: enabled }));
}

// Durée de la transition résultats : jamais bloquante
// (pointer-events none), un tap la passe à tout moment.
// Aucune transition d'entrée dans les jeux.
export const MASCOTTE_TRANSITION_MS = {
  results: 4700,
} as const;

// Balade v2 sur l'accueil, puis cachette dans le coin au bout de ce
// délai sans qu'on la touche ; un tap la fait ressortir et relance
// le délai d'inactivité.
export const MASCOTTE_HIDE_AFTER_MS = 10000;

export type MascotteTransitionKind = keyof typeof MASCOTTE_TRANSITION_MS;

export interface MascotteTransition {
  id: number;
  kind: MascotteTransitionKind;
  label: string;
}

// Réactions selon le nombre de taps rapprochés sur la mascotte :
// 1 salut, 2 saut, 3 danse, 4 applaudissements avec confettis,
// 5 et plus combo avec phrases variées. Chaque nouveau tap dans la
// fenêtre prolonge le combo et repousse la cachette.
export const MASCOTTE_TAP_COMBO_WINDOW_MS = 900;

export interface MascotteTapReaction {
  pose: 'marche' | 'saut' | 'danse';
  anim: 'jump' | 'dance' | null;
  phrase: string;
  confetti: boolean;
}

const MASCOTTE_COMBO_PHRASES = [
  'Combo ! Quelle ambiance !',
  'Encore ! On continue !',
  'Tu me fais danser !',
  'Quelle soirée !',
  'Bravo, bravo !',
] as const;

export function mascotteTapReaction(tapCount: number): MascotteTapReaction {
  if (tapCount <= 1) {
    return { pose: 'marche', anim: null, phrase: 'Coucou ! On joue ?', confetti: false };
  }
  if (tapCount === 2) {
    return { pose: 'saut', anim: 'jump', phrase: 'Hop ! Salut la famille !', confetti: false };
  }
  if (tapCount === 3) {
    return { pose: 'danse', anim: 'dance', phrase: 'Quelle ambiance !', confetti: false };
  }
  if (tapCount === 4) {
    return { pose: 'danse', anim: 'dance', phrase: 'Bravo !', confetti: true };
  }
  return {
    pose: tapCount % 2 === 0 ? 'danse' : 'saut',
    anim: tapCount % 2 === 0 ? 'dance' : 'jump',
    phrase: `Combo x${tapCount} ! ${MASCOTTE_COMBO_PHRASES[(tapCount - 5) % MASCOTTE_COMBO_PHRASES.length]}`,
    confetti: true,
  };
}
