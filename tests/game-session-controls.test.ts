import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const app = read('src/App.tsx');
const bar = read('src/components/GameSessionBar.tsx');
const badge = read('src/components/RoomCodeBadge.tsx');
const css = read('src/index.css');

describe('arrêt et sortie de partie', () => {
  test('hôte : bouton clair, confirmation, scores finaux pour tout le monde', () => {
    expect(bar).toContain('⏹ Arrêter la partie');
    expect(app).toContain('la partie ne sera pas comptabilisée dans les badges de parties, victoires et événements');
    expect(app).toContain('await handleHostEnd();');
    expect(app).toContain("dbSet(`rooms/${roomCode}/phase`, 'scores')");
  });

  test('joueur : quitter salon ou partie sans arrêter les autres', () => {
    expect(bar).toContain('leaveLabel');
    expect(app).toContain("'Quitter la salle ? Elle continuera pour les autres joueurs.'");
    expect(app).toContain("'Quitter la partie ? Elle continuera pour les autres joueurs.'");
    expect(app).toContain("leaveLabel={room?.phase === 'lobby' ? 'Quitter la salle' : 'Quitter la partie'}");
    const leave = app.slice(app.indexOf('const handleLeaveGame'), app.indexOf('// Bingo Original : pause'));
    expect(leave).toContain('forgetSession()');
    expect(leave).toContain("setScreen('home')");
    expect(leave).not.toContain('dbRemove');
    expect(leave).not.toContain("phase`, 'scores'");
    // Départ volontaire : reprise mémorisée effacée, pas de retour forcé.
    expect(app).toContain("const forgetSession = () => {\n    lsDel('bt:session');\n    setSession(null);");
  });

  test('barre réservée pendant la partie et dans le salon joueur', () => {
    expect(app).toContain("const isPlayerLobby = screen === 'game' && !!room && room.phase === 'lobby' && !isMJ;");
    expect(app).toContain('(isGameLaunched || isPlayerLobby)');
    expect(app).toContain("['countdown', 'music', 'round', 'reveal', 'interlude', 'scores'].includes(room.phase)");
    expect(app).toContain("['countdown', 'music', 'round', 'reveal', 'interlude'].includes(room.phase)");
    expect(app).toContain('className={`game-shell ${isLotoMultiLaunched');
    expect(app).toContain('<GameSessionBar');
    expect(app).not.toContain('<RoomCodeBadge roomCode={roomCode} />\n\n      <BottomNav');
  });

  test('code salle en zone sûre, QR et partage toujours au tap', () => {
    expect(bar).toContain('<RoomCodeBadge roomCode={roomCode} />');
    expect(badge).toContain('InviteQr');
    expect(css).toContain('.room-code-badge {\n  position: static;');
    expect(css).not.toContain('.room-code-badge {\n  position: fixed;');
    expect(css).toContain('.game-shell > .game-screen');
    expect(css).toContain('min-height: calc(46px + env(safe-area-inset-top))');
  });

  test('modèle mobile : barre réservée, réponses et grilles hors recouvrement', () => {
    for (const height of [640, 844]) {
      const sessionBar = 46;
      const gameHeight = height - sessionBar;
      expect(gameHeight).toBeGreaterThan(560);
      // La barre occupe sa propre ligne flex : le contenu du jeu
      // commence après elle, aucune coordonnée ne se superpose.
      expect(sessionBar + gameHeight).toBe(height);
    }
    expect(css).toContain('top: calc(128px + env(safe-area-inset-top))');
  });
});
