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

  test('rejoindre : pseudo invité neutre, compte sans saisie, scanner QR', () => {
    const src = entry();
    expect(src).toContain('placeholder="Ton prénom"');
    expect(src).toContain('Tu rejoins avec ton compte');
    expect(src).toContain('onBeforeStart={requireJoinName}');
    expect(src).toContain('<QrScanner');
    expect(src).toContain("result.type === 'join'");
    expect(src).not.toContain('Code de la salle');
    expect(src).not.toContain('joinCode');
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
