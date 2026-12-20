import { isPlaylistGameType, PlaylistGameType, Question, SavedGame } from '../types';
import { dedupePool, poolKey } from './bingo';

// Dossiers de playlists : chaque pack appartient au dossier de son jeu
// (gameType) et n'est accessible que depuis ce jeu. Les anciens types
// (quiz, arcade…) n'appartiennent à aucun dossier.

export function packsForFolder(
  packs: SavedGame[],
  folder: string,
  uid: string,
  isAdmin = false
): SavedGame[] {
  if (!isPlaylistGameType(folder)) return [];
  return packs.filter(
    (g) => g.gameType === folder && (isAdmin || g.ownerUid === uid)
  );
}

export function packMatchesRoomGame(pack: SavedGame, roomGameType: string): boolean {
  return isPlaylistGameType(roomGameType) && pack.gameType === roomGameType;
}

// Candidats de complétion d'un pool bingo trop petit : uniquement les
// playlists du même dossier, sans doublon avec le pool déjà fourni.
export function completionCandidates(
  packs: SavedGame[],
  folder: PlaylistGameType,
  uid: string,
  isAdmin: boolean,
  existing: Question[]
): Question[] {
  const seen = new Set(existing.map(poolKey));
  const candidates = packsForFolder(packs, folder, uid, isAdmin)
    .flatMap((g) => g.questions || [])
    .filter((q) => q.url && !seen.has(poolKey(q)));
  return dedupePool(candidates);
}

export function duplicatePackCopy(existing: SavedGame, newId: string, ownerUid: string, now: number): SavedGame {
  return {
    ...existing,
    id: newId,
    ownerUid,
    // La copie reste dans le dossier du pack d'origine.
    gameType: existing.gameType,
    categoryId: existing.categoryId,
    title: `${existing.title} (copie)`.slice(0, 80),
    savedAt: now,
    updatedAt: now,
    plays: 0,
    bestScore: 0,
    bestPlayer: '',
    lastPlayedAt: undefined,
    questions: (existing.questions || []).map((q) => ({ ...q, choices: [...q.choices] })),
  };
}
