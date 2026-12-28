import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (rel: string) => readFileSync(join(import.meta.dir, '..', rel), 'utf8');

describe('écran TV v3 : classement large, réponses carrées, fond statique', () => {
  test('classement large, noms et statuts complets sans ellipsis', () => {
    const css = read('src/index.css');
    const v3 = css.slice(css.indexOf('ÉCRAN TV v3'));
    expect(v3).toContain('grid-template-columns: minmax(0, 1fr) calc(var(--u) * 36.5)');
    expect(v3).toContain('.tvs-rank-name');
    expect(v3).toContain('white-space: normal; overflow: visible; text-overflow: clip');
    expect(v3).toContain('.tvs-rank-status');
    // Titre cosmétique et unité pts retirés du classement : la place va
    // au nom complet et à la réponse complète.
    const tv = read('src/components/screens/TvScreen.tsx');
    const rail = tv.slice(tv.indexOf('tvs-rail-rows'));
    expect(rail).not.toContain('<PlayerTitle');
    expect(rail).not.toContain('tvs-rank-unit');
  });

  test('réponses complètes à la révélation, anti-fuite pendant la manche', () => {
    const tv = read('src/components/screens/TvScreen.tsx');
    expect(tv).toContain('Réponse ${CHOICE_LETTERS[answer.choice]');
    expect(tv).toContain('Case : ${cellLabel');
    expect(tv).toContain('Vrai n° ${r?.intensity');
    expect(tv).toContain("label: '✅ a répondu'");
    expect(tv).toContain("label: '✅ a tenté'");
    // Le libellé complet n'est construit que si showResult.
    expect(tv.indexOf('if (!showResult) return')).toBeLessThan(tv.indexOf('Réponse ${CHOICE_LETTERS'));
  });

  test('réponses plus petites, format carré étroit', () => {
    const css = read('src/index.css');
    const v3 = css.slice(css.indexOf('ÉCRAN TV v3'));
    expect(v3).toContain('width: min(94%, calc(var(--u) * 37))');
    expect(v3).toContain('min-height: calc(var(--u) * 9.6)');
  });

  test('fond comme avant mais statique, zéro animation événement sur TV', () => {
    const css = read('src/index.css');
    const v3 = css.slice(css.indexOf('ÉCRAN TV v3'));
    expect(v3).toContain('.tvs-stage::before { display: none; }');
    expect(v3).toContain('animation: none !important');
    expect(v3).toContain('transition: none !important');
    expect(v3).toContain('backdrop-filter: none');
    const app = read('src/App.tsx');
    expect(app).toContain('{!tvMode && <div');
    expect(app).toContain('{!tvMode && <EventThemeLayer');
  });

  test('fluidité : minuteur isolé et salle dédupliquée', () => {
    const tv = read('src/components/screens/TvScreen.tsx');
    expect(tv).toContain('const TvHeaderTimer');
    expect(tv.match(/setInterval/g)?.length).toBe(1);
    const persistent = read('src/components/PersistentTv.tsx');
    expect(persistent).toContain('setRoomIfChanged');
    expect(persistent).toContain('roomSignatureRef');
    expect(persistent).not.toContain('setRoom(data');
    expect(persistent).not.toContain('setRoom(result.room');
  });
});
