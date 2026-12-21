import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
const lobby = readFileSync(new URL('../src/components/screens/HostLobbyScreen.tsx', import.meta.url), 'utf8');
const setup = readFileSync(new URL('../src/components/screens/SetupScreen.tsx', import.meta.url), 'utf8');

describe('salon hôte mobile : catégorie et réglages essentiels au premier écran', () => {
  test('QR en avant, catégorie et réglages compacts dans le salon', () => {
    expect(lobby).toContain('showRoomCode');
    expect(lobby).not.toContain('code-box');
    expect(lobby).toContain('host-category-card');
    expect(lobby).toContain('host-category-label">Catégorie</div>');
    expect(lobby).toContain('host-category-reroll');
    expect(lobby).toContain('host-settings-grid');
    expect(lobby).toContain('🎤 Je joue aussi');
    expect(lobby).toContain('🃏 Autoriser les jokers');
    expect(lobby).toContain('lobby-tools');
    expect(lobby).toContain('🔊 Sons');
    expect(css).toContain('grid-template-areas: "title title" "qr actions" "code actions"');
    expect(css).toContain('grid-template-columns: repeat(2, minmax(0, 1fr))');
    expect(css).toContain('.host-category-label');
    expect(css).toContain('overflow-wrap: anywhere');
  });

  test('actions en flux réservé et zone salon défilante avec marge basse', () => {
    expect(css).toContain('.host-lobby-stage');
    expect(css).toContain('overflow-y: auto');
    expect(css).toContain('overflow-x: hidden');
    expect(css).toContain('padding: 5px 12px 16px');
    expect(css).toContain('scroll-padding-bottom: 16px');
    expect(css).toContain('.host-lobby-actions');
    expect(css).toContain('flex: 0 0 auto');
    expect(css).not.toContain('.host-lobby-actions {\n  position: fixed');
  });

  test('QR scannable et catégorie + Je joue aussi visibles avant Démarrer', () => {
    expect(css).toContain('width: min(168px, 46vw, 23dvh)');
    expect(css).toContain('height: min(168px, 46vw, 23dvh)');

    // Modèle prudent du salon Blind Test, barre navigateur comprise dans
    // la hauteur de viewport : topbar 46 px, actions Démarrer/Fermer
    // 102 px, QR en avant avec Copier/Partager à côté et code discret
    // dessous, joueurs plafonnés, catégorie sur deux lignes de playlist,
    // tuiles réglages côte à côte, boutons Règles/Sons. QR ≥ 147 px CSS.
    for (const [width, height] of [[360, 640], [390, 844], [412, 800]] as const) {
      const qr = Math.min(168, width * 0.46, height * 0.23);
      const stage = height - 46 - 102;
      const inviteCard = 16 + 13 + 4 + qr + 4 + 15;
      const players = 54;
      const category = width <= 360 ? 76 : 64;
      const settings = width <= 360 ? 78 : 64;
      const tools = 44;
      const toolsEnd = 5 + inviteCard + 7 + players + 7 + category + 7 + settings + 7 + tools;
      expect(qr).toBeGreaterThanOrEqual(147);
      expect(toolsEnd).toBeLessThanOrEqual(stage);
    }
  });

  test('autres jeux : jokers seul ou avec vitesse Original dans la même grille', () => {
    expect(css).toContain('.host-settings-grid > :only-child { grid-column: 1 / -1; }');
    expect(css).toContain('.host-settings-grid .original-speed');
    expect(css).toContain('.host-settings-grid .original-speed-hint { display: none; }');
    expect(lobby.indexOf('host-settings-grid')).toBeLessThan(lobby.indexOf('<GameRulesSheet'));
    expect(lobby.lastIndexOf('OriginalSpeedSlider')).toBeGreaterThan(lobby.indexOf('host-settings-grid'));
  });

  test('tuiles catégories création sans débordement horizontal', () => {
    expect(setup).toContain('Choisis une catégorie');
    expect(css).toContain('grid-template-columns:repeat(2,minmax(0,1fr))');
    expect(css).toContain('.category-tile{display:flex;flex-direction:column;align-items:center;gap:6px;min-width:0;width:100%');
    expect(css).toContain('.category-name{max-width:100%');
    expect(css).toContain('@media (max-width: 400px), (max-height: 700px)');
    for (const width of [360, 390]) {
      const tile = (width - 32 - 10) / 2;
      expect(tile).toBeGreaterThan(150);
      expect(tile * 2 + 10 + 32).toBe(width);
    }
  });
});
