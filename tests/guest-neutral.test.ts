import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import {
  clearGuestName,
  normalizeGuestIdentity,
  withGuestName,
} from '../src/lib/guestIdentity';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('mode invité neutre', () => {
  test('un invité neuf démarre sans pseudo', () => {
    const guest = normalizeGuestIdentity(null, () => 'p-new', () => 'avatar_rockstar');
    expect(guest).toEqual({
      id: 'p-new',
      name: '',
      avatar: 'avatar_rockstar',
      nameSource: '',
      version: 2,
    });
  });

  test('nettoie un ancien pseudo local sans provenance invité', () => {
    const guest = normalizeGuestIdentity(
      { id: 'p-old', name: 'xavier', avatar: 'avatar_rockstar' },
      () => 'p-new',
      () => 'avatar_rockstar',
    );
    expect(guest.id).toBe('p-old');
    expect(guest.name).toBe('');
    expect(guest.nameSource).toBe('');
  });

  test('conserve séparément un pseudo explicitement saisi en invité', () => {
    const guest = normalizeGuestIdentity(
      { id: 'p-guest', name: ' Léa ', avatar: 'avatar_pop', nameSource: 'guest', version: 2 },
      () => 'p-new',
      () => 'avatar_rockstar',
    );
    expect(guest.name).toBe('Léa');
    expect(withGuestName(guest, '  Noah  ').name).toBe('Noah');
    expect(withGuestName(guest, '  Noah  ').nameSource).toBe('guest');
  });

  test('la déconnexion repart sur un invité neutre', () => {
    const guest = withGuestName(
      normalizeGuestIdentity(null, () => 'p-new', () => 'avatar_rockstar'),
      'Léa',
    );
    expect(clearGuestName(guest)).toEqual({ ...guest, name: '', nameSource: '' });
  });

  test('accueil invité neutre, pseudo vide à saisir dans le jeu', () => {
    const home = read('../src/components/screens/HomeScreen.tsx');
    expect(home).toContain("'Bienvenue'");
    expect(home).toContain('👤');
    expect(home).not.toContain('guestAvatar');
    expect(home).not.toContain('placeholder="Ton prénom"');
    const entry = read('../src/components/screens/GameEntryScreen.tsx');
    expect(entry).toContain('placeholder="Ton prénom"');
    expect(entry).toContain('Entre ton prénom avant de rejoindre la partie ou de scanner le QR code !');
    expect(entry).toContain('onBeforeStart={requireJoinName}');
  });

  test('compte connecté et mémorisation du pseudo invité restent distincts', () => {
    const app = read('../src/App.tsx');
    expect(app).toContain('normalizeGuestIdentity');
    expect(app).toContain('clearGuestName');
    expect(app).toContain('rememberGuestName(name)');
    expect(app).toContain('name: profile.name');
  });
});
