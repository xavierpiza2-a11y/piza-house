import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (rel: string) => readFileSync(join(import.meta.dir, '..', rel), 'utf8');

describe('fond écran TV et événement', () => {
  test('attente, appairage et salon en fond menu, jeu ensuite', () => {
    const assets = read('src/lib/assets3d.ts');
    expect(assets).toContain('export function backgroundKindForTv');
    expect(assets).toContain("phase === 'lobby' || phase === 'waiting' || phase === 'pairing'");
    expect(assets).toContain("if (gameType === 'blindtest') return 'blindtest'");
    expect(assets).toContain("gameType.startsWith('bingo_') || gameType==='echelle_piza') return 'quiz'");
    expect(assets).toContain("return 'arcade'");
    const persistent = read('src/components/PersistentTv.tsx');
    expect(persistent).toContain("backgroundKindForTv(null, pairing ? 'pairing' : 'waiting')");
    expect(persistent).toContain('backgroundImageForEvent(bgKind, activeEvent)');
    const tv = read('src/components/screens/TvScreen.tsx');
    expect(tv).toContain('backgroundKindForTv(room.gameType, phase)');
    expect(tv).toContain('backgroundImageForEvent(bgKind, activeEvent)');
  });

  test('variante Noël événement, repli classique et bascule par activeEvent', () => {
    const assets = read('src/lib/assets3d.ts');
    expect(assets).toContain('BACKGROUND_IMAGES_SAINT_VALENTIN[kind]');
    expect(assets).toContain('BACKGROUND_IMAGES[kind]');
    for (const rel of ['src/components/screens/TvScreen.tsx', 'src/components/PersistentTv.tsx']) {
      const src = read(rel);
      expect(src).toContain("'--tvs-bg-image'");
      expect(src).toContain("'--tvs-bg-fallback'");
      expect(src).toContain('data-bg-kind={bgKind}');
    }
    const app = read('src/App.tsx');
    // activeEvent contient aussi l'aperçu local admin : activation,
    // désactivation et aperçu rebascule donc le fond TV immédiatement.
    expect(app).toContain('setActiveEvent(preview)');
    expect(app).toContain('<PersistentTv legacyRoomCode={legacyTvRoomCode} activeEvent={activeEvent} />');
  });

  test('voile léger, contenu au-dessus, scène 16:9 sans défilement', () => {
    const css = read('src/index.css');
    expect(css).toContain('.tvs-stage::before');
    expect(css).toContain('background-image: var(--tvs-bg-image), var(--tvs-bg-fallback)');
    expect(css).toContain('rgba(8, 10, 24, .14) 0%, rgba(8, 10, 24, .42) 100%');
    expect(css).toContain('.tvs-stage > * { position: relative; z-index: 1; }');
    expect(css).toContain('width: calc(var(--u) * 100)');
    expect(css).toContain('height: calc(var(--u) * 56.25)');
    expect(css).toContain('.persistent-tv-shell::before');
    expect(css).toContain('.persistent-tv-card { position: relative; z-index: 1;');
    // Modèle 720p / 1080p : la scène garde exactement le ratio 16:9.
    for (const [w, h] of [[1280, 720], [1920, 1080]]) {
      const u = Math.min(w / 100, h / 56.25);
      expect(Math.round(u * 100)).toBe(w);
      expect(Math.round(u * 56.25)).toBe(h);
    }
  });
});
