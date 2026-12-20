import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import {
  claimTvPairing,
  collectTvToken,
  createTvPairing,
  emptyTvPairingState,
  getTvHostStatus,
} from '../src/server/tvPairing';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const NOW = 1_800_000_000_000;

describe('bloc écran TV accueil réduit et dépliant', () => {
  test("l'accueil monte le bloc en mode dépliant, sans titre de section", () => {
    const home = read('../src/components/screens/HomeScreen.tsx');
    expect(home).toContain('<TvConnectPanel collapsible />');
    expect(home).not.toContain('<div className="sect-title">📺 Écran TV</div>');
    expect(home).toContain('Reprendre la partie');
    expect(home).not.toContain('Rejoindre une partie</div>');
  });

  test('réduit par défaut, déplier/replier, état visible sans déplier', () => {
    const panel = read('../src/components/TvConnectPanel.tsx');
    expect(panel).toContain('useState(!collapsible)');
    expect(panel).toContain('aria-expanded={expanded}');
    expect(panel).toContain('tv-connect-toggle');
    expect(panel).toContain('📺 Écran TV');
    expect(panel).toContain('Déplier ▾');
    expect(panel).toContain('Replier ▴');
    expect(panel).toContain("'Connecté'");
    expect(panel).toContain("'Non connecté'");
    expect(panel).toContain("'Appairage en cours'");
    expect(panel).toContain('{expanded && (');
    const css = read('../src/index.css');
    expect(css).toContain('.tv-connect-panel.is-collapsible');
    expect(css).toContain('min-height:52px');
  });

  test('déplié : ouvrir la TV, scanner, code manuel et déconnexion accessibles', () => {
    const panel = read('../src/components/TvConnectPanel.tsx');
    expect(panel).toContain("Mettre l'écran TV");
    expect(panel).toContain('?tv=1');
    expect(panel).toContain('<QrScanner');
    expect(panel).toContain('Scanner le QR de la TV');
    expect(panel).toContain('Code affiché sur la TV');
    expect(panel).toContain('Déconnecter les écrans TV');
    expect(panel).toContain('claimTvPairing({ pairingId: result.tvPairId, code: result.pairCode })');
  });

  test('le salon hôte ne contient plus aucun accès TV', () => {
    const lobby = read('../src/components/screens/HostLobbyScreen.tsx');
    expect(lobby).not.toContain('TvConnectPanel');
    expect(lobby).not.toContain("Mettre l'écran TV");
    const badge = read('../src/components/RoomCodeBadge.tsx');
    expect(badge).not.toContain("Mettre l'écran TV");
    expect(badge).toContain('<InviteQr roomCode={roomCode} />');
  });

  test("état serveur : non appairé, en cours, puis connecté", () => {
    const created = createTvPairing(emptyTvPairingState(), { now: NOW });
    expect(getTvHostStatus(created.state, 'hote-test', { now: NOW })).toEqual({
      pairedScreens: 0,
      pendingPairings: 0,
    });
    const claimed = claimTvPairing(created.state, created.code, 'hote-test', { now: NOW + 1000 });
    if (!claimed.ok) throw new Error('réclamation inattendue en échec');
    expect(getTvHostStatus(claimed.state, 'hote-test', { now: NOW + 1000 })).toEqual({
      pairedScreens: 0,
      pendingPairings: 1,
    });
    const collected = collectTvToken(claimed.state, created.pairingId, created.secret, {
      now: NOW + 2000,
    });
    if (!collected.ok) throw new Error('récupération inattendue en échec');
    expect(getTvHostStatus(collected.state, 'hote-test', { now: NOW + 2000 })).toEqual({
      pairedScreens: 1,
      pendingPairings: 0,
    });
    expect(getTvHostStatus(collected.state, 'autre-hote', { now: NOW + 2000 })).toEqual({
      pairedScreens: 0,
      pendingPairings: 0,
    });
  });

  test("l'API client lit l'état sans créer de présence", () => {
    const api = read('../src/lib/api.ts');
    expect(api).toContain('/tv/host-status');
    expect(api).toContain("lsGet<string>('piza_host_presence_id')");
    const routes = read('../src/server/routes.ts');
    expect(routes).toContain("apiRouter.post('/tv/host-status'");
    expect(routes).toContain('getTvHostStatus(state, presenceKey)');
  });
});
