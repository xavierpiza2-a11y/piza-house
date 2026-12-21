import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const host = read('src/components/screens/HostLobbyScreen.tsx');
const player = read('src/components/screens/PlayerLobbyScreen.tsx');
const rules = read('src/components/GameRules.tsx');
const invite = read('src/components/InviteQr.tsx');
const soundboard = read('src/components/Soundboard.tsx');
const tv = read('src/components/screens/TvScreen.tsx');
const css = read('src/index.css');

describe('salon : pastilles jokers uniquement pendant la partie', () => {
  test('aucune pastille joker dans les salons hôte et joueur', () => {
    for (const src of [host, player]) {
      expect(src).not.toContain('JokerBar');
      expect(src).not.toContain('useMyJoker');
      expect(src).not.toContain('joker-pill');
    }
    // Le réglage hôte et l'état annoncé au joueur sont conservés.
    expect(host).toContain('🃏 Autoriser les jokers');
    expect(host).toContain('onToggleJokers');
    expect(player).toContain('jokers-state');
    expect(player).toContain('Jokers autorisés');
  });

  test('pastilles toujours présentes en partie (Blind Test et bingos)', () => {
    expect(read('src/components/screens/PlayerGameScreen.tsx')).toContain('<JokerBar');
    const bingo = read('src/components/screens/BingoGameScreen.tsx');
    expect(bingo.split('<JokerBar').length - 1).toBe(2);
  });
});

describe('salon hôte : QR en avant, code discret, plus de grande carte code', () => {
  test('grande carte code retirée, code discret sous le QR', () => {
    expect(host).not.toContain('code-box');
    expect(host).not.toContain('code-val');
    expect(host).not.toContain('host-lobby-top');
    expect(css).not.toContain('.code-box');
    expect(host).toContain('<InviteQr roomCode={roomCode} size={220} showRoomCode />');
    // Dans InviteQr : QR, puis code, puis Copier/Partager.
    expect(invite.indexOf('invite-qr-img')).toBeLessThan(invite.indexOf('invite-qr-code'));
    expect(invite.indexOf('invite-qr-code')).toBeLessThan(invite.indexOf('invite-qr-actions'));
    expect(invite).toContain('Code de la salle');
    expect(invite).toContain('Copier le lien');
    expect(invite).toContain('Partager');
    // Discret : 12 px, pas les 52 px de l'ancienne carte.
    expect(css).toContain('.invite-qr-code {\n  margin-top: 4px;\n  font-size: 12px;');
    expect(css).toContain('grid-template-areas: "title title" "qr actions" "code actions"');
  });

  test('modèle premier écran 360×640, 390×844 et navigateur 412×800', () => {
    expect(css).toContain('width: min(168px, 46vw, 23dvh)');
    expect(css).toContain('height: min(168px, 46vw, 23dvh)');
    for (const [width, height] of [[360, 640], [390, 844], [412, 800]] as const) {
      const qr = Math.min(168, width * 0.46, height * 0.23);
      const stage = height - 46 - 102; // topbar + Démarrer/Fermer en flux réservé
      const inviteCard = 16 + 13 + 4 + qr + 4 + 15; // padding, titre, QR, code discret
      const players = 54;
      const category = width <= 360 ? 76 : 64;
      const settings = width <= 360 ? 78 : 64;
      const tools = 44; // boutons Règles du jeu + Sons
      const total = 5 + inviteCard + 7 + players + 7 + category + 7 + settings + 7 + tools;
      expect(qr).toBeGreaterThanOrEqual(147);
      expect(total).toBeLessThanOrEqual(stage);
      // Colonne Copier/Partager à côté du QR, sans débordement horizontal.
      const actionsCol = width - 24 - 24 - 12 - qr;
      expect(actionsCol).toBeGreaterThan(140);
    }
    // Actions toujours en flux réservé : aucun recouvrement.
    expect(css).toContain('.host-lobby-actions {\n  flex: 0 0 auto;');
    expect(css).not.toContain('.host-lobby-actions {\n  position: fixed');
  });
});

describe('salon : bouton Règles du jeu et feuille plein écran', () => {
  test('bouton visible dans les deux salons, avant les actions hôte', () => {
    expect(host).toContain('<GameRulesSheet gameType={room.gameType} />');
    expect(player).toContain('<GameRulesSheet gameType={room.gameType}');
    expect(host.indexOf('host-settings-grid')).toBeLessThan(host.indexOf('lobby-tools'));
    expect(host.indexOf('lobby-tools')).toBeLessThan(host.indexOf('host-lobby-actions'));
    expect(player.indexOf('jokers-state')).toBeLessThan(player.indexOf('player-lobby-tools'));
    expect(host).not.toContain('<GameRules gameType');
    expect(player).not.toContain('<GameRules gameType');
  });

  test('la feuille ouvre, ferme (bouton, fond, Échap) et liste les règles', () => {
    expect(rules).toContain('📖 Règles du jeu');
    expect(rules).toContain('aria-haspopup="dialog"');
    expect(rules).toContain('aria-expanded={open}');
    expect(rules).toContain('onClick={() => setOpen(true)}');
    expect(rules).toContain('role="dialog"');
    expect(rules).toContain('aria-modal="true"');
    expect(rules).toContain('modal-overlay rules-sheet-overlay');
    expect(rules).toContain('modal-sheet rules-sheet');
    expect(rules).toContain('e.target === e.currentTarget');
    expect(rules).toContain("e.key === 'Escape'");
    expect(rules).toContain('rules.lines.map');
    expect(css).toContain('.rules-sheet {\n  height: min(92dvh, 92vh);');
    expect(css).toContain('.lobby-tool-btn {\n  min-height: 44px;\n  padding: 10px 8px;');
  });

  test('modèle premier écran joueur, barre de session comprise', () => {
    for (const height of [640, 844]) {
      const stage = height - 46; // GameSessionBar
      // padding, avatar, nom, titre, salle, joueurs plafonnés, attente,
      // état jokers (2 lignes), bouton Règles.
      const total = 10 + 62 + 36 + 24 + 30 + 122 + 25 + 16 + 60 + 54;
      expect(total).toBeLessThanOrEqual(stage);
      // Bingo Original : ligne vitesse en plus, toujours au premier écran.
      expect(total + 52).toBeLessThanOrEqual(stage);
    }
    expect(css).toContain('.player-players-card {\n  max-height: 118px;');
  });
});

describe('salon hôte : Sons en modale, TV inchangée', () => {
  test('bouton Sons ouvre la modale soundboard, plus rien en inline', () => {
    expect(host).toContain('🔊 Sons');
    expect(host).toContain('setSoundboardOpen(true)');
    expect(host).toContain('isOpen={soundboardOpen}');
    expect(host).toContain('onClose={() => setSoundboardOpen(false)}');
    expect(host).not.toContain('isInline');
    expect(soundboard).toContain('modal-overlay');
    expect(soundboard).toContain('Soundboard Hôte en Direct');
  });

  test('TV : règles grand format et QR sans code discret ajouté', () => {
    expect(tv).toContain('<GameRules gameType={room.gameType} large />');
    expect(tv).toContain('<InviteQr roomCode={roomCode} size={260} />');
    expect(tv).not.toContain('GameRulesSheet');
    expect(tv).not.toContain('showRoomCode');
    expect(css).toContain('.game-rules.large {');
    expect(rules).toContain("fontSize: 'clamp(18px,2.6vw,32px)'");
  });
});
