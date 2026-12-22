import { describe, expect, test } from 'bun:test';
import fs from 'fs';
import path from 'path';

const root = path.join(import.meta.dir, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

function pngSize(p: string): [number, number] {
  const buf = fs.readFileSync(path.join(root, p));
  expect(buf.subarray(1, 4).toString()).toBe('PNG');
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}

const THEMES = ['', 'noel', 'saint-valentin', 'paques', 'halloween', 'ete', 'anniversaire'];

describe('icônes app — zone sûre maskable', () => {
  test('chaque thème a ses icônes any, maskable et apple aux bonnes tailles', () => {
    for (const theme of THEMES) {
      const suffix = theme ? `-${theme}` : '';
      expect(pngSize(`public/icons/icon${suffix}-192.png`)).toEqual([192, 192]);
      expect(pngSize(`public/icons/icon${suffix}-512.png`)).toEqual([512, 512]);
      // Versions maskable dédiées : logo entier dans la zone sûre,
      // plus jamais le même fichier serré déclaré « any maskable ».
      expect(pngSize(`public/icons/icon${suffix}-maskable-192.png`)).toEqual([192, 192]);
      expect(pngSize(`public/icons/icon${suffix}-maskable-512.png`)).toEqual([512, 512]);
      expect(pngSize(`public/icons/apple-touch-icon${suffix}.png`)).toEqual([180, 180]);
      const any = fs.readFileSync(path.join(root, `public/icons/icon${suffix}-512.png`));
      const maskable = fs.readFileSync(path.join(root, `public/icons/icon${suffix}-maskable-512.png`));
      expect(maskable.equals(any)).toBe(false);
      expect(fs.existsSync(path.join(root, `public/splash/banner${suffix}.webp`))).toBe(true);
    }
    expect(pngSize('public/icons/favicon-64.png')).toEqual([64, 64]);
    expect(pngSize('public/icons/favicon-32.png')).toEqual([32, 32]);
    expect(pngSize('public/icons/favicon-16.png')).toEqual([16, 16]);
  });

  test('générateur : marges explicites any 84 %, maskable 66 %, apple 78 %', () => {
    const script = read('scripts/generate-app-icons.py');
    expect(script).toContain('ANY_SCALE = 0.84');
    expect(script).toContain('MASKABLE_SCALE = 0.66');
    expect(script).toContain('APPLE_SCALE = 0.78');
    expect(script).toContain('zone sûre');
  });

  test('manifest statique et dynamique séparent any et maskable', () => {
    const manifest = JSON.parse(read('public/manifest.json'));
    const purposes = manifest.icons.map((i: any) => `${i.sizes}:${i.purpose}`);
    expect(purposes).toContain('192x192:any');
    expect(purposes).toContain('512x512:any');
    expect(purposes).toContain('192x192:maskable');
    expect(purposes).toContain('512x512:maskable');
    expect(manifest.icons.some((i: any) => i.purpose === 'any maskable')).toBe(false);
    expect(manifest.icons.some((i: any) => i.src.includes('icon-maskable-512'))).toBe(true);

    const routes = read('src/server/routes.ts');
    expect(routes).toContain("-maskable-192.png");
    expect(routes).toContain("-maskable-512.png");
    expect(routes).toContain("purpose: 'maskable'");
    expect(routes).not.toContain("purpose: 'any maskable'");
  });

  test('favicon dynamique pour tous les événements, Anniversaire compris', () => {
    const theme = read('src/components/EventTheme.tsx');
    expect(theme).toContain("theme === 'anniversaire'\n      ? `/icons/icon-${theme}-192.png");
    expect(theme).toContain("theme === 'anniversaire'\n      ? `/icons/apple-touch-icon-${theme}.png");
    const index = read('index.html');
    expect(index).toContain('/icons/favicon-64.png');
    expect(index).toContain('/icons/favicon-32.png');
    expect(index).toContain('/icons/favicon-16.png');
    expect(index).toContain('rel="apple-touch-icon"');
  });
});

describe('écran de chargement pleine page', () => {
  test('logo animé événementiel, fondu accueil, jamais bloquant', () => {
    const index = read('index.html');
    expect(index).toContain('id="piza-splash"');
    expect(index).toContain('piza-splash-logo');
    expect(index).toContain('/splash/banner');
    expect(index).toContain('Bienvenue dans l’univers Piza-House');
    expect(index).toContain('@keyframes pizaSplashFloat');
    expect(index).toContain('@keyframes pizaSplashBar');
    expect(index).toContain('prefers-reduced-motion: reduce');
    expect(index).toContain('piza:last-event-theme');
    expect(index).toContain('__pizaSetSplashTheme');
    expect(index).toContain('__pizaHideSplash');
    // Filet de sécurité 4 s et pas de splash sur l'écran TV.
    expect(index).toContain('setTimeout(window.__pizaHideSplash, 4000)');
    expect(index).toContain("has('tv')");
    // Transition de sortie en fondu.
    expect(index).toContain('.piza-splash-hide');
    expect(index).toContain('transition: opacity .55s ease');
  });

  test('app : fondu après événement connu, thème mémorisé hors aperçu', () => {
    const app = read('src/App.tsx');
    expect(app).toContain('__pizaHideSplash');
    expect(app).toContain('hideSplash()');
    const theme = read('src/components/EventTheme.tsx');
    expect(theme).toContain("localStorage.setItem('piza:last-event-theme', event.theme)");
    expect(theme).toContain("assetVersion.startsWith('preview-')");
    expect(theme).toContain('__pizaSetSplashTheme');
  });
});
