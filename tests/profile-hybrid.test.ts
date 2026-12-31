import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dir, '..');
const screen = readFileSync(join(root, 'src/components/screens/ProfileScreen.tsx'), 'utf8');
const css = readFileSync(join(root, 'src/index.css'), 'utf8');
const sw = readFileSync(join(root, 'public/sw.js'), 'utf8');

describe('profil accordéons directs sans section actuelle ni accès rapide', () => {
  test('résumé puis accordéons directs, sans recherche, section actuelle ni accès rapide', () => {
    expect(screen).toContain('profile-summary');
    expect(screen).not.toContain('Rechercher dans mon profil');
    expect(screen).not.toContain('profile-search');
    expect(screen).not.toContain('Section actuelle');
    expect(screen).not.toContain('Choisis ta section');
    expect(screen).not.toContain('profile-section-menu');
    expect(screen).not.toContain('profile-quick-grid');
    expect(screen).not.toContain('Accès rapide au profil');
    expect(screen).not.toContain("(['style', 'jokers', 'badges', 'settings']");
    expect(screen).toContain('profile-accordions');
  });

  test('cadre supérieur Mon profil Éditer supprimé, édition conservée dans les réglages', () => {
    expect(screen).not.toContain('> Mon profil</div>');
    expect(screen).not.toContain('✏️ Éditer\n');
    expect(screen).toContain('profile-summary');
    expect(screen).toContain('profile-avatar');
    expect(screen).toContain('className="profile-setting-action"');
    expect(screen).toContain('<strong>Éditer mon profil</strong>');
    expect(screen.match(/onOpenEditProfile/g)).toHaveLength(3);
  });

  test('aucun élément du profil n’est supprimé', () => {
    for (const label of [
      'Mon style', 'Mes jokers', 'Badges & Succès', 'Réglages', 'Aide et légal', 'Admin',
      'Cadre', 'Halo de base', 'Titre', 'Tampon', 'Victoire', 'Ouvrir la boutique',
      'Anciens succès', 'Éditer mon profil', 'MascotteSettingToggle', 'Se déconnecter',
      'LegalLinks', 'Panneau Admin', 'Mode invité', 'Se connecter ou s’inscrire',
    ]) {
      expect(screen).toContain(label);
    }
    expect(screen).toContain('PlayerTitle');
    expect(screen).toContain('TitleArt');
    expect(screen).toContain('favoriteBadges');
  });

  test('recherche profil et son code mort sont supprimés, navigation conservée', () => {
    for (const removed of [
      'SearchEntry', 'normalizeSearch', 'searchEntries', 'searchResults', 'goToSearchEntry',
      'profile-search-input', 'profile-highlighted', 'const [query', 'const [highlighted',
    ]) {
      expect(screen).not.toContain(removed);
    }
    expect(css).not.toContain('.profile-search');
    expect(css).not.toContain('.profile-highlighted');
    expect(screen).not.toContain('Section actuelle');
    expect(screen).not.toContain('const [menuOpen');
    expect(screen).not.toContain('pickerRef');
    expect(screen).not.toContain('menuItemRefs');
    expect(screen).not.toContain('currentSection');
    expect(screen).not.toContain('profile-quick-grid');
    expect(screen).toContain('profile-accordions');
    expect(screen).toContain('className="profile-setting-action"');
    expect(screen).toContain('scrollIntoView');
  });

  test('badges filtrés par menu déroulant et familles en accordéons', () => {
    expect(screen).toContain('Filtre actuel');
    expect(screen).toContain('Choisis ton filtre');
    for (const filter of ['Tous', 'Obtenus', 'À débloquer', 'Favoris']) {
      expect(screen).toContain(filter);
    }
    expect(screen).toContain('profile-family-toggle');
    expect(screen).toContain('profile-family-progress');
  });

  test('cases de même longueur, lavande et halo doré, cache purgé', () => {
    expect(css).toContain('.profile-choice-grid {');
    expect(css).toContain('grid-template-columns: repeat(2, minmax(0, 1fr));');
    expect(css).toContain('.profile-choice {');
    expect(css).toContain('height: 58px;');
    expect(css).toContain('background: var(--lav-bg);');
    expect(css).toContain('rgba(250,204,21,.78)');
    expect(css).toContain('.profile-screen .profile-jokers');
    expect(sw).toContain('piza-house-static-v28');
  });
});
