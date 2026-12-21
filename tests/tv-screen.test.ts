import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (rel: string) => readFileSync(join(import.meta.dir, '..', rel), 'utf8');

describe('écran TV persistant et QR codes', () => {
  test('TV uniquement depuis l’accueil, aucun panneau TV dans le salon hôte', () => {
    const lobby = read('src/components/screens/HostLobbyScreen.tsx');
    expect(lobby).not.toContain('TvConnectPanel');
    expect(lobby).not.toContain("Mettre l'écran TV");
    expect(lobby).not.toContain('Code affiché sur la TV');
    expect(lobby).not.toContain('Déconnecter les écrans TV');
    const home = read('src/components/screens/HomeScreen.tsx');
    expect(home).toContain('<TvConnectPanel collapsible />');
    const panel = read('src/components/TvConnectPanel.tsx');
    expect(panel).toContain("Mettre l'écran TV");
    expect(panel).toContain('?tv=1');
    expect(panel).not.toContain('?tv=${roomCode}');
  });

  test('QR salon grand et entièrement visible sur téléphone, Démarrer sans recouvrement', () => {
    const lobby = read('src/components/screens/HostLobbyScreen.tsx');
    expect(lobby).toContain('host-lobby');
    expect(lobby).toContain('<InviteQr roomCode={roomCode} size={220} />');
    expect(lobby).toContain('host-lobby-actions');
    const css = read('src/index.css');
    expect(css).toContain('width: min(220px, 58vw, 32dvh)');
    expect(css).toContain('.host-lobby-stage');
    expect(css).toContain('justify-content: flex-start');
    // Modèle 360x640 : topbar 56 + stage 8 + code ~86 + QR card ~294 + actions ~114 = 558.
    // Modèle 390x844 : QR 220, total ~573, très inférieur à la hauteur disponible.
    const qr360 = Math.min(220, 360 * 0.58, 640 * 0.32);
    const qr390 = Math.min(220, 390 * 0.58, 844 * 0.32);
    expect(qr360).toBeGreaterThan(200);
    expect(qr390).toBe(220);
    expect(56 + 8 + 86 + 8 + (20 + 21 + qr360 + 8 + 40) + 114).toBeLessThan(640);
    expect(56 + 8 + 86 + 8 + (20 + 21 + qr390 + 8 + 40) + 114).toBeLessThan(844);
  });

  test('QR de la salle dans le salon hôte, avant la liste des joueurs', () => {
    const lobby = read('src/components/screens/HostLobbyScreen.tsx');
    const qrAt = lobby.indexOf('<InviteQr roomCode={roomCode} size={220} />');
    const playersAt = lobby.indexOf('Players chips');
    expect(qrAt).toBeGreaterThan(-1);
    expect(qrAt).toBeLessThan(playersAt);
    const invite = read('src/components/InviteQr.tsx');
    expect(invite).toContain('?join=${roomCode}');
    expect(invite).toContain('QRCode.toDataURL');
    expect(invite).toContain('QR code pour rejoindre la salle');
  });

  test('pastille code de partie : QR et partage, sans accès TV pendant la partie', () => {
    const badge = read('src/components/RoomCodeBadge.tsx');
    expect(badge).toContain('<InviteQr roomCode={roomCode} />');
    expect(badge).not.toContain("Mettre l'écran TV");
    expect(badge).not.toContain('?tv=1');
  });

  test('QR grand format sur l’écran TV dans le salon', () => {
    const tv = read('src/components/screens/TvScreen.tsx');
    expect(tv).toContain('<InviteQr roomCode={roomCode} size={260} />');
    expect(tv.indexOf('InviteQr')).toBeLessThan(tv.indexOf('<GameRules'));
  });

  test('lecteur musique monté sur la TV sans gros bouton d’écoute, sans signal hôte', () => {
    const app = read('src/App.tsx');
    expect(app).toContain('isMJ && !tvMode');
    expect(app).toContain('<PersistentTv legacyRoomCode={legacyTvRoomCode} activeEvent={activeEvent} />');
    const persistentTv = read('src/components/PersistentTv.tsx');
    expect(persistentTv).toContain('<HostAudioPlayer');
    expect(persistentTv).toContain('tvMode');
    expect(persistentTv).toContain('listenEnabled={listenEnabled}');
    expect(persistentTv).not.toContain("Activer l’écoute sur la TV");
    expect(persistentTv).toContain('<TvListenPill');
    expect(persistentTv).toContain("tvAudioState === 'blocked'");
    expect(persistentTv).toContain("setTvAudioState('unavailable')");
    const player = read('src/components/HostAudioPlayer.tsx');
    expect(player).not.toContain("Activer l'écoute sur la TV");
    expect(player).toContain('tv-listen-pill');
    expect(player).toContain('<TvListenPill');
    expect(player).toContain('if (tvMode) return;');
    expect(player).toContain('!tvMode && nextRound < room.questions.length');
  });

  test('voix des numéros sur la TV avec pastille son discrète seulement', () => {
    const persistentTv = read('src/components/PersistentTv.tsx');
    expect(persistentTv).toContain('<OriginalNumberVoice');
    expect(persistentTv).toContain('roomCode={roomCode}');
    expect(persistentTv).toContain('listenEnabled={listenEnabled}');
    expect(persistentTv).not.toContain("Activer l’écoute sur la TV");
    const voice = read('src/components/OriginalNumberVoice.tsx');
    expect(voice).not.toContain("Activer l'écoute sur la TV");
    expect(voice).toContain('tv-listen-pill');
    expect(voice).toContain('<TvListenPill');
    expect(voice).toContain('tvMode && !listenEnabled');
  });
});


describe('pastille son TV discrète (19 décembre 2026)', () => {
  test('plus aucun gros bouton écoute TV dans les sources', () => {
    for (const rel of [
      'src/components/PersistentTv.tsx',
      'src/components/HostAudioPlayer.tsx',
      'src/components/OriginalNumberVoice.tsx',
      'src/index.css',
    ]) {
      const src = read(rel);
      expect(src).not.toContain('tv-listen-btn');
      expect(src).not.toContain('persistent-tv-listen');
      expect(src).not.toContain('Activer l’écoute sur la TV');
      expect(src).not.toContain("Activer l'écoute sur la TV");
    }
    const css = read('src/index.css');
    expect(css).toContain('.tv-listen-pill');
    expect(css).toContain('width:44px;height:44px');
  });

  test('pastille conditionnelle : son possible mais bloqué, ou déjà activé', () => {
    const persistentTv = read('src/components/PersistentTv.tsx');
    expect(persistentTv).toContain("listenEnabled || tvAudioState === 'blocked'");
    expect(persistentTv).toContain('enumerateDevices');
    expect(persistentTv).toContain("d.kind === 'audiooutput'");
    // Son sur le téléphone hôte par défaut : écoute TV éteinte au départ.
    expect(persistentTv).toContain('useState(false)');
    // Coupure possible depuis la pastille quand elle est activée.
    expect(persistentTv).toContain('setListenEnabled(false)');
    const pill = read('src/components/TvListenPill.tsx');
    expect(pill).toContain('aria-pressed={enabled}');
    expect(pill).toContain('toucher pour couper le son de la TV');
  });
});
