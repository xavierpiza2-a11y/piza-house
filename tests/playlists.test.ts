import { describe, expect, test } from 'bun:test';
import { completionCandidates, duplicatePackCopy, packMatchesRoomGame, packsForFolder } from '../src/lib/playlists';
import { isPlaylistGameType, Question, SavedGame } from '../src/types';

function q(id: number, title = `Titre ${id}`): Question {
  return { id, url: `https://www.deezer.com/track/${id}`, title, choices: [`Artiste ${id}`, 'Faux 1', 'Faux 2', 'Faux 3'], answer: 0 };
}
function pack(id: string, gameType: SavedGame['gameType'], questions: Question[], ownerUid = 'u1'): SavedGame {
  return { id, ownerUid, title: `Pack ${id}`, gameType, count: questions.length, savedAt: 1, questions };
}

const packs: SavedGame[] = [
  pack('bt1', 'blindtest', [q(1), q(2)]),
  pack('bc1', 'bingo_classique', [q(3), q(4)]),
  pack('be1', 'bingo_express', [q(5)]),
  pack('bd1', 'bingo_defi', [q(6)]),
  pack('old', 'quiz', [q(7)]),
  pack('arc', 'frenzy', [q(8)]),
  pack('other', 'bingo_express', [q(9)], 'u2'),
];

describe('dossiers de playlists par jeu', () => {
  test('dossiers valides : 4 jeux musicaux, pas Original ni anciens types', () => {
    expect(isPlaylistGameType('blindtest')).toBe(true);
    expect(isPlaylistGameType('bingo_classique')).toBe(true);
    expect(isPlaylistGameType('bingo_express')).toBe(true);
    expect(isPlaylistGameType('bingo_defi')).toBe(true);
    expect(isPlaylistGameType('bingo_original')).toBe(false);
    expect(isPlaylistGameType('quiz')).toBe(false);
    expect(isPlaylistGameType('frenzy')).toBe(false);
    expect(isPlaylistGameType(undefined)).toBe(false);
  });

  test('filtrage par dossier : uniquement le jeu demandé, anciens types jamais retournés', () => {
    expect(packsForFolder(packs, 'blindtest', 'u1').map((p) => p.id)).toEqual(['bt1']);
    expect(packsForFolder(packs, 'bingo_classique', 'u1').map((p) => p.id)).toEqual(['bc1']);
    expect(packsForFolder(packs, 'bingo_express', 'u1').map((p) => p.id)).toEqual(['be1']);
    expect(packsForFolder(packs, 'bingo_defi', 'u1').map((p) => p.id)).toEqual(['bd1']);
    expect(packsForFolder(packs, 'quiz', 'u1')).toEqual([]);
    expect(packsForFolder(packs, '', 'u1')).toEqual([]);
    // Admin : voit les packs du dossier, pas ceux des autres dossiers
    expect(packsForFolder(packs, 'bingo_express', 'admin', true).map((p) => p.id).sort()).toEqual(['be1', 'other']);
  });

  test('création de salle : refus cross-dossier, acceptation même dossier', () => {
    const express = packs.find((p) => p.id === 'be1')!;
    expect(packMatchesRoomGame(express, 'bingo_express')).toBe(true);
    expect(packMatchesRoomGame(express, 'bingo_classique')).toBe(false);
    expect(packMatchesRoomGame(express, 'blindtest')).toBe(false);
    expect(packMatchesRoomGame(express, 'bingo_original')).toBe(false);
    const blind = packs.find((p) => p.id === 'bt1')!;
    expect(packMatchesRoomGame(blind, 'bingo_defi')).toBe(false);
  });

  test('complétion pool : uniquement le même dossier, sans doublon', () => {
    const existing = [q(5)]; // déjà dans le pool Express
    const candidates = completionCandidates(
      [...packs, pack('be2', 'bingo_express', [q(5), q(10), q(11)])],
      'bingo_express', 'u1', false, existing
    );
    expect(candidates.map((c) => c.id).sort()).toEqual([10, 11]);
  });

  test('duplication : la copie reste dans le même dossier', () => {
    const copy = duplicatePackCopy(packs.find((p) => p.id === 'bd1')!, 'new', 'u1', 123);
    expect(copy.gameType).toBe('bingo_defi');
    expect(copy.id).toBe('new');
    expect(copy.questions).toHaveLength(1);
    expect(copy.plays).toBe(0);
  });
});
