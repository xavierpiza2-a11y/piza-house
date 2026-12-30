import { describe, expect, test } from 'bun:test';
import { readFileSync, existsSync } from 'node:fs';
import { mascotteEnabled, mascotteTapReaction, MASCOTTE_HIDE_AFTER_MS, MASCOTTE_TAP_COMBO_WINDOW_MS, MASCOTTE_TRANSITION_MS } from '../src/lib/mascotte';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('mascotte vivante', () => {
  test('activée par défaut, désactivable par appareil', () => {
    expect(mascotteEnabled(null)).toBe(true);
    expect(mascotteEnabled({ getItem: () => null })).toBe(true);
    expect(mascotteEnabled({ getItem: () => 'on' })).toBe(true);
    expect(mascotteEnabled({ getItem: () => 'off' })).toBe(false);
  });

  test('transition résultats uniquement, aucune entrée de jeu animée', () => {
    expect(MASCOTTE_TRANSITION_MS.results).toBe(4700);
    expect('game' in MASCOTTE_TRANSITION_MS).toBe(false);
    const css = read('../src/index.css');
    expect(css).toContain('.mascotte-transition{position:fixed;inset:0;z-index:95;pointer-events:none');
    expect(css).toContain('.mascotte-home{position:fixed');
    expect(css).toContain('pointer-events:none}');
    expect(css).not.toContain('.mascotte-curtain');
    expect(css).toContain('.mascotte-skip');
    const component = read('../src/components/Mascotte.tsx');
    // Un tap passe la transition sans empêcher le bouton visé.
    expect(component).toContain("{ passive: true, once: true }");
    expect(component).not.toContain('.preventDefault(');
    // Aucune séquence rideau d'entrée de jeu.
    expect(component).not.toContain('mascotte-curtain');
    expect(component).not.toContain("'closing'");
    expect(component).not.toContain("'opened'");
    expect(component).toContain("at(600, 'suspense')");
    expect(component).toContain('Et le vainqueur est…');
    expect(component).toContain('C’est gagné ! Incroyable !');
    expect(component).toContain('mascotte-confetti');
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

  test('balade v2 sur l’accueil, réactions au tap, réglage profil', () => {
    const component = read('../src/components/Mascotte.tsx');
    // État initial : balade libre comme le prototype v2, pas cachée.
    expect(component).toContain("useState<MascotteMode>('wander')");
    expect(component).toContain("say('Salut la famille !', 2200)");
    const lib = read('../src/lib/mascotte.ts');
    expect(lib).toContain('Coucou ! On joue ?');
    expect(lib).toContain('Quelle ambiance !');
    expect(lib).toContain('Bravo !');
    expect(component).toContain('requestAnimationFrame');
    expect(component).toContain('role="switch"');
    const css = read('../src/index.css');
    // Petite mascotte 96 px, respiration et marche rebondissante v2.
    expect(css).toContain('.mascotte-walker{position:absolute;left:0;bottom:0;width:96px;height:128px');
    expect(css).toContain('animation:mascotte-breathe 2.4s');
    expect(css).toContain('animation:mascotte-walkbob .34s');
    expect(css).toContain('animation:mascotte-jump .72s');
    expect(css).toContain('animation:mascotte-dance .3s');
    expect(css).toContain('animation:mascotte-tremble .07s');
    const profile = read('../src/components/screens/ProfileScreen.tsx');
    expect(profile.match(/<MascotteSettingToggle \/>/g)).toHaveLength(2);
  });

  test('déclencheur résultats seulement dans App, entrée directe', () => {
    const app = read('../src/App.tsx');
    expect(app).toContain('<MascotteHome');
    expect(app).toContain('<MascotteTransitionOverlay');
    expect(app).not.toContain("kind: 'game'");
    expect(app).toContain("kind: 'results'");
    // Entrée dans un jeu : écran direct, aucun déclenchement mascotte.
    const openGame = app.slice(app.indexOf('const handleOpenGame'), app.indexOf('const handleOpenGame') + 320);
    expect(openGame).toContain("setScreen('game-entry')");
    expect(openGame).not.toContain('setMascotteTransition');
    expect(app).toContain("room.phase !== 'scores'");
    // Jamais sur l'écran TV séparé.
    expect(app).toContain('active={!tvMode');
  });

  test('cachette après inactivité, sortie au tap, re-balade puis recache', () => {
    expect(MASCOTTE_HIDE_AFTER_MS).toBe(10000);
    const component = read('../src/components/Mascotte.tsx');
    // Après le délai sans toucher : retour au coin puis cachée,
    // seule une partie dépasse jusqu'au tap qui la fait ressortir.
    expect(component).toContain('now - lastTouchRef.current >= MASCOTTE_HIDE_AFTER_MS');
    expect(component).toContain("setModeBoth('returning')");
    expect(component).toContain("setModeBoth('hidden')");
    expect(component).toContain('window.innerWidth - 48');
    expect(component).toContain('est cachée dans le coin, touche-la pour la faire sortir');
    // Le tap relance le délai d'inactivité et la remet en balade.
    expect(component).toContain('lastTouchRef.current = performance.now()');
    expect(component).toContain("setModeBoth('wander')");
    const css = read('../src/index.css');
    expect(css).toContain('.mascotte-bubble-peek');
    expect(css).toContain('.mascotte-hidden .mascotte-shadow{display:none}');
  });
});

describe('réactions mascotte selon les taps', () => {
  test('1 salut, 2 saut, 3 danse, 4 applaudissements confettis, 5+ combo', () => {
    expect(MASCOTTE_TAP_COMBO_WINDOW_MS).toBe(900);
    expect(mascotteTapReaction(1)).toEqual({ pose: 'marche', anim: null, phrase: 'Coucou ! On joue ?', confetti: false });
    expect(mascotteTapReaction(2)).toEqual({ pose: 'saut', anim: 'jump', phrase: 'Hop ! Salut la famille !', confetti: false });
    expect(mascotteTapReaction(3)).toEqual({ pose: 'danse', anim: 'dance', phrase: 'Quelle ambiance !', confetti: false });
    expect(mascotteTapReaction(4)).toEqual({ pose: 'danse', anim: 'dance', phrase: 'Bravo !', confetti: true });
    expect(mascotteTapReaction(5).phrase).toContain('Combo x5 !');
    expect(mascotteTapReaction(6).phrase).toContain('Combo x6 !');
    expect(mascotteTapReaction(5).confetti).toBe(true);
    const component = read('../src/components/Mascotte.tsx');
    expect(component).toContain('tapComboRef.current + 1');
    expect(component).toContain('mascotteTapReaction(tapComboRef.current)');
    expect(component).toContain('mascotte-home-confetti');
    const css = read('../src/index.css');
    expect(css).toContain('.mascotte-home-confetti{position:fixed;inset:0;z-index:94;pointer-events:none');
  });
});
