import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (rel: string) => readFileSync(join(import.meta.dir, '..', rel), 'utf8');

describe('écran TV persistant et QR codes', () => {
  test('accès TV visible dès le haut du salon hôte, avant joueurs et réglages', () => {
    const lobby = read('src/components/screens/HostLobbyScreen.tsx');
    expect(lobby).toContain('<TvConnectPanel compact />');
    const panel = read('src/components/TvConnectPanel.tsx');
    expect(panel).toContain("Mettre l'écran TV");
    expect(panel).toContain('?tv=1');
    expect(panel).not.toContain('?tv=${roomCode}');
    const tvAt = lobby.indexOf('<TvConnectPanel compact />');
    const playersAt = lobby.indexOf('Players chips');
    const jokersAt = lobby.indexOf('Autoriser les jokers');
    expect(tvAt).toBeGreaterThan(-1);
    expect(tvAt).toBeLessThan(playersAt);
    expect(tvAt).toBeLessThan(jokersAt);
  });

  test('QR de la salle dans le salon hôte, avant la liste des joueurs', () => {
    const lobby = read('src/components/screens/HostLobbyScreen.tsx');
    const qrAt = lobby.indexOf('<InviteQr roomCode={roomCode} />');
    const playersAt = lobby.indexOf('Players chips');
    expect(qrAt).toBeGreaterThan(-1);
    expect(qrAt).toBeLessThan(playersAt);
    const invite = read('src/components/InviteQr.tsx');
    expect(invite).toContain('?join=${roomCode}');
    expect(invite).toContain('QRCode.toDataURL');
    expect(invite).toContain('QR code pour rejoindre la salle');
  });

  test('pastille code de partie : QR, partage et accès TV pendant la partie', () => {
    const badge = read('src/components/RoomCodeBadge.tsx');
    expect(badge).toContain('<InviteQr roomCode={roomCode} />');
    expect(badge).toContain("Mettre l'écran TV");
    expect(badge).toContain('?tv=1');
    expect(badge).not.toContain('?tv=${roomCode}');
  });

  test('QR grand format sur l’écran TV dans le salon', () => {
    const tv = read('src/components/screens/TvScreen.tsx');
    expect(tv).toContain('<InviteQr roomCode={roomCode} size={260} />');
    expect(tv.indexOf('InviteQr')).toBeLessThan(tv.indexOf('<GameRules'));
  });

  test('lecteur musique monté sur la TV sans gros bouton d’écoute, sans signal hôte', () => {
    const app = read('src/App.tsx');
    expect(app).toContain('isMJ && !tvMode');
    expect(app).toContain('<PersistentTv legacyRoomCode={legacyTvRoomCode} />');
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
