import { describe, expect, test } from 'bun:test';
import { readFileSync, statSync } from 'node:fs';
const read=(r:string)=>readFileSync(new URL(`../${r}`,import.meta.url),'utf8');
const sounds=['applause','laugh','buzz','airhorn','fanfare','drumroll','boom','dramatic','bell','victory','whistle','sad'];
const phrases=['phrase-bravo','phrase-suspense','phrase-gagne','phrase-oh-non','phrase-applaudit','phrase-derniere-manche','phrase-a-vous','phrase-qui-va-gagner'];
describe('soundboard vrais sons et phrases animateur',()=>{
 test('12 effets et 8 phrases audio originaux présents et non vides',()=>{
  for(const id of [...sounds,...phrases]){const f=new URL(`../public/audio/soundboard/${id}.mp3`,import.meta.url);expect(statSync(f).size).toBeGreaterThan(10000);}
  expect(read('public/audio/soundboard/README.md')).toContain('sans échantillon externe');
  expect(read('public/audio/soundboard/README.md')).toContain('phrases d’animateur');
 });
 test('aucun ancien son synthétique ni repli, lecteur unique dédupliqué',()=>{
  const audio=read('src/lib/audio.ts');
  expect(audio).toContain('SOUND_VERSION = 3');
  expect(audio).toContain('claimTrigger');
  expect(audio).toContain('SILENT_WAV');
  expect(audio).not.toContain('bell.mp3');
  expect(audio).toContain('recentSfxIds');
  expect(audio).toContain('preloadSoundboard');
  expect(audio).toContain('unlockSoundboard');
  expect(audio).toContain('ensurePlayer');
  expect(audio).not.toContain('AudioContext');
  expect(audio).not.toContain('createOscillator');
  expect(audio).not.toContain('playSynthetic');
  expect(audio).not.toContain('cloneNode');
 });
 test('phrases, volume, anti-spam et liste blanche serveur',()=>{
  const board=read('src/components/Soundboard.tsx');const routes=read('src/server/routes.ts');const app=read('src/App.tsx');const tv=read('src/components/PersistentTv.tsx');
  expect(board).toContain('Phrases de l’animateur');
  expect(board).toContain('Sons de soirée');
  expect(board).toContain('Dernière manche');
  expect(board).toContain('Volume de la soundboard');
  expect(board).toContain('700');
  for(const id of phrases){expect(board).toContain(id);expect(routes).toContain(id);}
  expect(routes).toContain('SOUNDBOARD_SOUNDS');
  expect(routes).toContain("Seul l'hôte peut utiliser la soundboard");
  expect(read('src/server/soundboard.ts')).toContain('SOUNDBOARD_ANTI_SPAM_MS = 650');
  expect(routes).toContain('Math.min(1, rawVolume)');
  expect(app).toContain('unlockSoundboard');
  expect(app).not.toContain('fresh.sfxTrigger');
  expect(tv).toContain('playSoundboardTrigger(trigger)');
  expect(tv).not.toContain('ackTvSoundboard');
  expect(tv).toContain('listenEnabled');
 });
 test('Échelle Piza pack avant salon conservée',()=>{
  expect(read('src/components/screens/SetupScreen.tsx')).toContain('Choisis le style des thèmes');
  expect(read('src/components/EchellePackTiles.tsx')).toContain('EchellePackTiles');
 });
});
