import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (rel: string) => readFileSync(join(import.meta.dir, '..', rel), 'utf8');
const screen = read('src/components/screens/AdminScreen.tsx');
const accordion = read('src/components/AdminAccordion.tsx');
const css = read('src/index.css');
const adminCss = css.slice(css.indexOf('ADMIN : MENU DÉROULANT + ACCORDÉONS'));

describe('page admin : menu déroulant de section', () => {
  test('section actuelle, menu fermé et tableau de bord par défaut', () => {
    expect(screen).toContain("useState<AdminTab>('dashboard')");
    expect(screen).toContain('useState(false)');
    expect(screen).toContain('Section actuelle');
    expect(screen).toContain('aria-haspopup="menu"');
    expect(screen).toContain('aria-expanded={menuOpen}');
    expect(screen).toContain('aria-controls="admin-section-menu"');
    expect(screen).toContain('Choisis ta section');
    expect(screen).not.toContain('role="tablist"');
    expect(screen).not.toContain('role="tab"');
    expect(screen).not.toContain('admin-tabs');
  });

  test('10 sections, une seule visible à la fois, contenu sous le sélecteur', () => {
    for (const section of [
      "id: 'dashboard', name: 'Tableau de bord'",
      "id: 'events', name: 'Événements'",
      "id: 'rooms', name: 'Salles'",
      "id: 'profiles', name: 'Joueurs'",
      "id: 'playlists', name: 'Playlists'",
      "id: 'shop', name: 'Boutique'",
      "id: 'history', name: 'Historique'",
      "id: 'tv', name: 'Écrans TV'",
      "id: 'trash', name: 'Corbeille'",
      "id: 'config', name: 'Config'",
    ]) expect(screen).toContain(section);
    expect(screen.indexOf('admin-picker')).toBeLessThan(screen.indexOf(") : tab === 'dashboard' ? ("));
    for (const tab of ['dashboard', 'events', 'rooms', 'playlists', 'profiles', 'shop', 'history', 'tv', 'trash']) {
      expect(screen).toContain(`tab === '${tab}'`);
    }
    // Config reste le dernier panneau affiché quand aucune autre
    // section n'est sélectionnée.
    expect(screen).toContain('<AiStudioPanel />');
  });

  test('fermeture à la sélection, au tap extérieur et à Échap, clavier navigable', () => {
    expect(screen).toContain('const chooseSection');
    expect(screen).toContain('closeMenu(true)');
    expect(screen).toContain("document.addEventListener('pointerdown', onPointerDown)");
    expect(screen).toContain("event.key === 'Escape'");
    expect(screen).toContain("['ArrowDown', 'ArrowUp', 'Home', 'End']");
    expect(screen).toContain('role="menuitemradio"');
    expect(screen).toContain('aria-checked={tab === section.id}');
  });

  test('aucune recherche globale, recherches internes conservées', () => {
    expect(screen).not.toContain('Rechercher dans l’admin');
    expect(screen).not.toContain('Recherche admin globale');
    expect(screen).toContain('Rechercher un joueur (nom ou e-mail)');
    expect(read('src/components/AdminPlaylistsPanel.tsx')).toContain('Rechercher un titre, un thème, une catégorie');
    expect(read('src/components/AdminHistoryPanel.tsx')).toContain('Rechercher un code, un joueur, une playlist');
  });

  test('accordéons des sous-blocs longs, contenu conservé monté', () => {
    expect(accordion).toContain('aria-expanded={open}');
    expect(accordion).toContain('hidden={!open}');
    for (const title of [
      'Bibliothèque des événements',
      'Bibliothèque par jeu',
      'Intelligence artificielle et collections',
      'Santé et sauvegarde',
      'Studio IA',
    ]) expect(screen).toContain(title);
    expect(screen).toContain('shopFamilies.map');
    expect(read('src/components/AdminPlaylistsPanel.tsx')).toContain('Visibilité des catégories');
    expect(read('src/components/AdminPlaylistsPanel.tsx')).toContain('Contrôle qualité des playlists');
    expect(read('src/components/AdminPlaylistsPanel.tsx')).toContain('Générer une playlist');
    expect(read('src/components/AdminHistoryPanel.tsx')).toContain('Exports téléchargeables');
    expect(read('src/components/AdminEventsPanel.tsx')).toContain('defaultOpen');
  });

  test('aucune fonction ni confirmation supprimée', () => {
    for (const kept of [
      'promptExactName',
      'handleDeleteRoom',
      'handleDeleteSelectedRooms',
      'handlePurgeRooms',
      'handleDeleteProfile',
      'handleToggleShopCollection',
      'restoreTrashUser',
      'purgeTrashUser',
      'restoreTrashPlaylist',
      'purgeTrashPlaylist',
      'handleToggleConfig',
      'handleToggleCommentMode',
      'handleUpdateFreq',
    ]) expect(screen).toContain(kept);
    expect(screen).toContain('Tape exactement ce nom pour confirmer');
    expect(screen).toContain('Suppression en un tap après confirmation, sans code à taper');
  });

  test('cases de même longueur, lavande légèrement transparent, halo doré', () => {
    expect(adminCss).toContain('grid-template-columns: repeat(2, minmax(0, 1fr))');
    expect(adminCss).toContain('.admin-choice {');
    expect(adminCss).toContain('width: 100%');
    expect(adminCss).toContain('height: 58px');
    expect(adminCss).toContain('text-align: left');
    expect(adminCss).toContain('background: var(--lav-bg)');
    expect(adminCss).toContain('background: var(--cream-bg)');
    expect(adminCss).toContain('box-shadow: var(--cream-halo)');
    expect(adminCss).toContain('.admin-accordion {');
    expect(adminCss).toContain('@media (prefers-reduced-motion: reduce)');
  });

  test('cache téléphone purgé pour recevoir la page admin', () => {
    expect(read('public/sw.js')).toContain('piza-house-static-v28');
  });
});
