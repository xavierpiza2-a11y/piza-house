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

// Durées des transitions : courtes, jamais bloquantes, un tap les passe.
export const MASCOTTE_TRANSITION_MS = {
  game: 1500,
  results: 1900,
} as const;

export type MascotteTransitionKind = keyof typeof MASCOTTE_TRANSITION_MS;

export interface MascotteTransition {
  id: number;
  kind: MascotteTransitionKind;
  label: string;
}
