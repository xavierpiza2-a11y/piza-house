import type { Question } from '../types';

/**
 * Un titre Deezer peut perdre son extrait (droits, readable=false,
 * preview vide) après la vérification des playlists. Plutôt qu'une
 * manche silencieuse, on échange la question visée avec la première
 * question suivante dont l'extrait est présent. L'ordre des autres
 * manches et le contenu de la partie ne changent pas.
 */
export function playableSwapIndex(
  questions: Question[],
  targetRound: number,
  previewByTrackId: Map<string, string | null>,
): number {
  for (let i = targetRound + 1; i < questions.length; i++) {
    const trackId = questions[i]?.url.match(/track\/(\d+)/)?.[1];
    if (trackId && previewByTrackId.get(trackId)) return i;
  }
  return -1;
}
