import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const home = () => read('../src/components/screens/HomeScreen.tsx');
const entry = () => read('../src/components/screens/GameEntryScreen.tsx');
const app = () => read('../src/App.tsx');

describe('parcours créer / rejoindre dans le jeu', () => {
  test("l'accueil ne porte plus rejoindre, pseudo ni scanner", () => {
    const src = home();
    expect(src).not.toContain('<div className="sect-title">Rejoindre une partie</div>');
    expect(src).not.toContain('<QrScanner');
    expect(src).not.toContain('placeholder="Ton prénom"');
    expect(src).not.toContain('joinName');
    expect(src).toContain('Se connecter ou s’inscrire');
    expect(src).toContain('<TvConnectPanel collapsible />');
    expect(src).toContain('Reprendre la partie');
  });

  test('chaque jeu ouvre son écran d\'entrée', () => {
    const src = home();
    for (const game of ['blindtest', 'bingo_classique', 'bingo_express', 'bingo_defi', 'bingo_original']) {
      expect(src).toContain(`onOpenGame('${game}')`);
    }
    expect(app()).toContain("setScreen('game-entry')");
    expect(app()).toContain('<GameEntryScreen');
  });


  test("accueil : une seule grille Nos jeux, six jeux une seule fois, sans catégories", () => {
    const src = home();
    expect(src).toContain('<div className="sect-title">Nos jeux</div>');
    expect(src).not.toContain('Principaux jeux');
    expect(src).not.toContain('3 MODES');
    expect(src.match(/className="game-buttons-grid"/g)).toHaveLength(1);
    const games = ['blindtest', 'bingo_classique', 'bingo_express', 'bingo_defi', 'bingo_original', 'loto_traditionnel'];
    const positions = games.map((game) => src.indexOf(`onOpenGame('${game}')`));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    for (const game of games) {
      expect(src.match(new RegExp(`onOpenGame\\('${game}'\\)`, 'g'))).toHaveLength(1);
      expect(src.match(new RegExp(`gameType="${game}"`, 'g'))).toHaveLength(1);
    }
    expect(src).not.toContain('game-btn-original'); // 6 tuiles égales, aucune centrée
    expect(src).toContain('activeEvent={activeEvent}');
  });

  test('deux grosses pastilles créer et rejoindre, retour accueil', () => {
    const src = entry();
    expect(src).toContain('game-entry-pill create');
    expect(src).toContain('game-entry-pill join');
    expect(src).toContain('Créer une salle');
    expect(src).toContain('Rejoindre une partie');
    expect(src).toContain("Retour à l'accueil");
    expect(src).toContain('GAME_IMAGES[gameType]');
    const css = read('../src/index.css');
    expect(css).toContain('.game-entry-pills');
    expect(css).toContain('min-height: 168px');
  });

  test('créer mène à la préparation, retour vers le choix du jeu', () => {
    expect(app()).toContain('onCreate={handleCreateRoom}');
    expect(app()).toContain("setScreen('setup')");
    expect(app()).toContain("onBack={() => setScreen('game-entry')}");
  });

  test('rejoindre : pseudo invité neutre, compte sans saisie, QR et code manuel, sans salles ouvertes', () => {
    const src = entry();
    expect(src).toContain('placeholder="Ton prénom"');
    expect(src).toContain('Tu rejoins avec ton compte');
    expect(src).toContain('onBeforeStart={requireJoinName}');
    expect(src).toContain('<QrScanner');
    expect(src).toContain("result.type === 'join'");
    // Code manuel explicite en 5 caractères, espaces et minuscules tolérés.
    expect(src).toContain('Entrer le code de la salle');
    expect(src).toContain('manualCode');
    expect(src).toContain("manualCode.replace(/\\s+/g, '').toUpperCase()");
    expect(src).toContain('/^[A-Z0-9]{5}$/');
    // Module salles ouvertes / présence entièrement retiré.
    expect(src).not.toContain('Salles ouvertes');
    expect(src.toLowerCase()).not.toContain('presence');
    const api = read('../src/lib/api.ts');
    // La présence hôte TV préexistante reste ; seul le module soirée part.
    expect(api).not.toContain('unlockPresence');
    expect(api).not.toContain('PresenceGrant');
    expect(api).not.toContain('/presence/');
    const qr = read('../src/lib/qrScan.ts');
    expect(qr.toLowerCase()).not.toContain('presence');
    const routes = read('../src/server/routes.ts');
    expect(routes).not.toContain("'/presence");
    expect(routes).not.toContain('/presence/');
    expect(routes).toContain('room-code-miss');
    expect(routes).toContain('Salle introuvable, vérifie le code.');
  });

  test("appairage TV par scanner dans le bloc TV de l'accueil", () => {
    const panel = read('../src/components/TvConnectPanel.tsx');
    expect(panel).toContain('<QrScanner');
    expect(panel).toContain('Scanner le QR de la TV');
    expect(panel).toContain('claimTvPairing({ pairingId: result.tvPairId, code: result.pairCode })');
    expect(panel).toContain("result.type === 'join'");
  });

  test('lien invitation direct et reprise de partie inchangés', () => {
    const src = app();
    expect(src).toContain("get('join')");
    expect(src).toContain('<InviteJoinScreen');
    expect(src).toContain('invitedCode={invitedCode}');
    expect(entry()).toContain('Rejoindre la partie invitée');
    expect(home()).toContain('onReconnect');
    expect(src).toContain('handleReconnect');
  });
});
