import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import { clientAssetFromUrl, isClientOutdated } from '../src/lib/clientVersion';
import { playableSwapIndex } from '../src/lib/playableQuestion';

const read = (path: string) => readFileSync(join(import.meta.dir, '..', path), 'utf8');

describe('bundle périmé : jamais de partie musicale silencieuse', () => {
  test('asset hashé extrait de l’URL du bundle chargé', () => {
    expect(clientAssetFromUrl('http://nevo:5641/assets/index-DPCFnTFA.js')).toBe('index-DPCFnTFA.js');
    expect(clientAssetFromUrl('https://piza-house.duckdns.org/assets/index-AbC_123-xy.js?v=2')).toBe('index-AbC_123-xy.js');
    expect(clientAssetFromUrl('/src/main.tsx')).toBeNull();
    expect(clientAssetFromUrl('')).toBeNull();
  });

  test('périmé seulement si les deux assets sont connus et différents', () => {
    expect(isClientOutdated('index-OLD.js', 'index-NEW.js')).toBe(true);
    expect(isClientOutdated('index-NEW.js', 'index-NEW.js')).toBe(false);
    expect(isClientOutdated(null, 'index-NEW.js')).toBe(false);
    expect(isClientOutdated('index-OLD.js', null)).toBe(false);
  });

  test('serveur : version exposée et démarrage musical refusé si périmé', () => {
    const routes = read('src/server/routes.ts');
    expect(routes).toContain("apiRouter.get('/client-version'");
    expect(routes).toContain('rejectOutdatedClient');
    expect(routes).toContain('res.status(426)');
    expect(routes).toContain("existing.phase === 'lobby' && body.phase === 'music' && isMusicalGameType(existing.gameType)");
  });

  test('client : asset envoyé à l’API, contrôle avant Démarrer, reload borné', () => {
    const api = read('src/lib/api.ts');
    const app = read('src/App.tsx');
    expect(api).toContain('CLIENT_ASSET_HEADER');
    expect(api).toContain('CURRENT_CLIENT_ASSET');
    expect(api).toContain('ensureCurrentClient');
    expect(api).toContain('res.status === 426');
    expect(app).toContain('await ensureCurrentClient()');
    expect(app).toContain('__pizaClientSafeToReload');
  });

  test('PWA : service worker enregistré aussi en standalone, mises à jour vérifiées', () => {
    const pwa = read('src/pwaInstall.js');
    const init = pwa.slice(pwa.indexOf('function initPwaInstall()'));
    expect(init.indexOf('initServiceWorkerAndUpdates();')).toBeLessThan(init.indexOf('if (isStandalone()'));
    expect(pwa).toContain('registration.update()');
    expect(pwa).toContain('controllerchange');
    expect(pwa).toContain('/api/client-version');
    expect(pwa).toContain('SKIP_WAITING');
    expect(pwa).toContain('activationTimer');
    expect(read('public/sw.js')).toContain('piza-house-static-v29');
    expect(read('public/sw.js')).toContain('SKIP_WAITING');
  });

  test('titre sans extrait Deezer : échange avec la première question jouable', () => {
    const questions = [1, 2, 3, 4].map((id) => ({
      id: String(id), url: `https://www.deezer.com/track/${id}`,
      title: `T${id}`, choices: ['A', 'B', 'C', 'D'], answer: 0,
    }));
    const previews = new Map<string, string | null>([
      ['1', null], ['2', null], ['3', 'https://preview/3.mp3'], ['4', 'https://preview/4.mp3'],
    ]);
    expect(playableSwapIndex(questions as any, 0, previews)).toBe(2);
    expect(playableSwapIndex(questions as any, 3, previews)).toBe(-1);
    const routes = read('src/server/routes.ts');
    const player = read('src/components/HostAudioPlayer.tsx');
    expect(routes).toContain("/rooms/:code/ensure-playable");
    expect(player).toContain('ensurePlayablePreview(roomCode, currentQ)');
    expect(player).toContain('ensurePlayablePreview(roomCode, nextRound)');
  });

  test('lecteur hôte : jamais muet en lecture réelle, chien de garde audible', () => {
    const player = read('src/components/HostAudioPlayer.tsx');
    expect(player).toContain('audio.muted = false;');
    expect(player).toContain('Chien de garde audible');
    expect(player).toContain('setBlockedRound(currentQ)');
  });
});
