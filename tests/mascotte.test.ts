import { describe, expect, test } from 'bun:test';
import { readFileSync, existsSync } from 'node:fs';
import { mascotteEnabled, MASCOTTE_TRANSITION_MS } from '../src/lib/mascotte';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('mascotte vivante', () => {
  test('activée par défaut, désactivable par appareil', () => {
    expect(mascotteEnabled(null)).toBe(true);
    expect(mascotteEnabled({ getItem: () => null })).toBe(true);
    expect(mascotteEnabled({ getItem: () => 'on' })).toBe(true);
    expect(mascotteEnabled({ getItem: () => 'off' })).toBe(false);
  });

  test('transitions courtes, jamais bloquantes', () => {
    expect(MASCOTTE_TRANSITION_MS.game).toBeLessThanOrEqual(1600);
    expect(MASCOTTE_TRANSITION_MS.results).toBeLessThanOrEqual(2000);
    const css = read('../src/index.css');
    expect(css).toContain('.mascotte-transition{position:fixed;inset:0;z-index:95;pointer-events:none');
    expect(css).toContain('.mascotte-home{position:fixed');
    expect(css).toContain('pointer-events:none}');
    const component = read('../src/components/Mascotte.tsx');
    // Un tap passe la transition sans empêcher le bouton visé.
    expect(component).toContain("{ passive: true, once: true }");
    expect(component).not.toContain('.preventDefault(');
  });

  test('animations réduites du téléphone respectées', () => {
    const component = read('../src/components/Mascotte.tsx');
    expect(component).toContain("prefers-reduced-motion: reduce");
    expect(component).toContain('!reducedMotion');
    const css = read('../src/index.css');
    expect(css).toContain('.mascotte-home,.mascotte-transition{display:none}');
  });

  test('poses du prototype avatar présentes et légères', () => {
    for (const pose of ['idle', 'marche', 'saut', 'danse', 'cloche']) {
      const path = new URL(`../src/assets/images/mascotte/mascotte-${pose}.webp`, import.meta.url);
      expect(existsSync(path)).toBe(true);
    }
    const component = read('../src/components/Mascotte.tsx');
    for (const pose of ['idle', 'marche', 'saut', 'danse', 'cloche']) {
      expect(component).toContain(`mascotte-${pose}.webp`);
    }
  });

  test('cachette coin, sortie au tap, balade brève, retour, réglage profil', () => {
    const component = read('../src/components/Mascotte.tsx');
    expect(component).toContain('Salut la famille !');
    expect(component).toContain('requestAnimationFrame');
    expect(component).toContain('role="switch"');
    const profile = read('../src/components/screens/ProfileScreen.tsx');
    expect(profile.match(/<MascotteSettingToggle \/>/g)).toHaveLength(2);
  });

  test('déclencheurs entrée de jeu et résultats dans App', () => {
    const app = read('../src/App.tsx');
    expect(app).toContain('<MascotteHome');
    expect(app).toContain('<MascotteTransitionOverlay');
    expect(app).toContain("kind: 'game'");
    expect(app).toContain("kind: 'results'");
    expect(app).toContain("room.phase !== 'scores'");
    // Jamais sur l'écran TV séparé.
    expect(app).toContain('active={!tvMode');
  });

  test('cachée dans le coin, seule une partie dépasse jusqu\'au tap', () => {
    const component = read('../src/components/Mascotte.tsx');
    // État initial caché, sortie au tap, retour automatique au coin.
    expect(component).toContain("useState<MascotteMode>('hidden')");
    expect(component).toContain("setModeBoth('out')");
    expect(component).toContain("setModeBoth('returning')");
    expect(component).toContain("setModeBoth('hidden')");
    expect(component).toContain('window.innerWidth - 52');
    expect(component).toContain('se cache dans le coin, touche-la pour la faire sortir');
    const css = read('../src/index.css');
    // Bouton plus large que l'image : zone tactile du coin confortable,
    // mais seule une partie de la mascotte reste visible.
    expect(css).toContain('.mascotte-walker{position:absolute;left:0;bottom:0;width:108px');
    expect(css).toContain('.mascotte-bubble-peek');
  });
});
