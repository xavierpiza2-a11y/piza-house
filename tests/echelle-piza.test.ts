import {describe,expect,test} from 'bun:test';
import fs from 'fs';import path from 'path';
import {ECHELLE_THEMES} from '../src/lib/echelleThemes';
import {ECHELLE_THEME_PACKS,echelleLobbyRounds,initEchelleRoom,launchEchelleRound,nextEchelleRound,pickEchelleThemes,recommendedEchelleModes,scoreEchelleAssignments,setEchelleThemePack,submitEchelleRanking,submitEchelleResponse,syncEchelleLobbyRounds,updateEchelleAssignments} from '../src/lib/echelle';
import {sanitizeRoomForClient,activateJoker} from '../src/server/game';
import {applicableJokersForGame,SHOP_JOKERS} from '../src/lib/shop';
import {gameImageForEvent,GAME_IMAGES} from '../src/lib/assets3d';
import {gameRulesFor} from '../src/lib/gameRules';
import {BADGE_DEFINITIONS} from '../src/lib/progression';
const root=path.join(import.meta.dir,'..');const read=(p:string)=>fs.readFileSync(path.join(root,p),'utf8');
function room(n=4):any{return{title:'Échelle',gameType:'echelle_piza',hostPlays:true,hostId:'p1',questions:[],phase:'lobby',currentQ:0,players:Object.fromEntries(Array.from({length:n},(_,i)=>[`p${i+1}`,{id:`p${i+1}`,name:`Joueur ${i+1}`,avatar:'avatar_rockstar',jokersUsed:[]}])),answers:{},scores:{},musicStartedAt:null,createdAt:1,echelleRounds:8,jokersEnabled:true};}
describe('Échelle Piza',()=>{
 test('200 thèmes originaux, 10 par événement',()=>{
  expect(ECHELLE_THEMES).toHaveLength(200);expect(new Set(ECHELLE_THEMES.map(t=>t.id)).size).toBe(200);expect(new Set(ECHELLE_THEMES.map(t=>t.text)).size).toBe(200);
  for(const e of ['noel','saint-valentin','paques','halloween','ete','anniversaire'])expect(ECHELLE_THEMES.filter(t=>t.event===e)).toHaveLength(10);
 });
 test('capitaine tournant oral, thème privé, attribution directe sans validation joueur',()=>{
  const r=room();initEchelleRoom(r,'noel');expect(r.echelleThemePack).toBe('famille');expect(r.echelleInternal.themeIds.every((id:string)=>Number(id.replace('ech-',''))<=140)).toBe(true);expect(r.echelleRounds).toBe(4);expect(r.echelle.rounds).toBe(4);expect(r.questions).toHaveLength(4);expect(r.echelle.captainId).toBe('p1');
  expect(r.echelle.stage).toBe('briefing');expect(r.echelle.theme.text).toBe('');expect(r.echelle.maxIntensity).toBe(3);expect(r.echelleInternal.intensities).toEqual({});expect(updateEchelleAssignments(r,'p1',{p2:1})).toHaveProperty('error');
  const safe:any=sanitizeRoomForClient(r);expect(safe.echelleInternal).toBeUndefined();expect(JSON.stringify(safe)).not.toContain(r.echelleInternal.currentTheme.text);
  expect(launchEchelleRound(r,'p2','mime')).toHaveProperty('error');
  expect(launchEchelleRound(r,'p1','mime')).toEqual({ok:true});expect(r.echelle.stage).toBe('ranking');expect(r.echelle.mode).toBe('mime');
  expect(submitEchelleResponse(r,'p2','écrit')).toHaveProperty('error');
  expect(Object.values(r.echelleInternal.intensities).sort()).toEqual([1,2,3]);
  // Attribution libre pendant les réponses à voix haute, modifiable, privée.
  // Aucune étape joueur : pas de tour validé un par un.
  expect(updateEchelleAssignments(r,'p2',{p2:1})).toHaveProperty('error');
  expect(updateEchelleAssignments(r,'p1',{p2:1,p3:2,p4:3})).toHaveProperty('ok');
  expect(updateEchelleAssignments(r,'p1',{p2:3,p3:2,p4:1})).toHaveProperty('ok');
  expect(updateEchelleAssignments(r,'p1',{p2:4})).toHaveProperty('error');
  expect(sanitizeRoomForClient(r).echelleInternal).toBeUndefined();
  const order=[...r.echelle.turnOrder];expect(order.sort()).toEqual(['p2','p3','p4']);
  expect(r.echelle.stage).toBe('ranking');
  const exact={...r.echelleInternal.intensities};
  const out:any=submitEchelleRanking(r,'p1',exact);expect(out.perfect).toBe(true);expect(out.points).toBe(550);
  expect(r.scores).toEqual({p1:550,p2:50,p3:50,p4:50});expect(r.echelle.history[0].perfect).toBe(true);
  expect(r.echelle.captainRoundPoints).toBe(550);expect(r.echelle.roundPlayerPoints).toEqual({p2:50,p3:50,p4:50});
  expect(r.echelle.responses.p2.attributionPoints).toBe(100);expect(r.echelle.responses.p2.playerPoints).toBe(50);
  expect(r.echelle.responses.p2.guessedIntensity).toBe(exact.p2);
  nextEchelleRound(r);expect(r.echelle.captainId).toBe('p2');expect(r.currentQ).toBe(1);expect(r.echelle.stage).toBe('briefing');
  // Cumul individuel sur la manche suivante : capitaine p2 parfait.
  launchEchelleRound(r,'p2','phrase');
  const out2:any=submitEchelleRanking(r,'p2',{...r.echelleInternal.intensities});
  expect(out2.captainPoints).toBe(550);expect(r.scores).toEqual({p1:600,p2:600,p3:100,p4:100});
  expect(r.answers[1].p2.points).toBe(550);expect(r.answers[1].p1.points).toBe(50);
  expect(recommendedEchelleModes({id:'x',text:'Imite le bruit d’un animal en chantant',low:'doux',high:'fort'})).toEqual(expect.arrayContaining(['phrase','mime','bruit','chant','geste']));
 });

 test('numéros 1 à joueurs-1 : 6 joueurs 1 à 5, 9 joueurs 1 à 8, seulement après choix du mode',()=>{
  for(const [n,max] of [[6,5],[9,8]]){
   const r=room(n);initEchelleRoom(r);expect(r.echelle.maxIntensity).toBe(max);expect(r.echelleInternal.intensities).toEqual({});
   launchEchelleRound(r,r.echelle.captainId,'mime');
   expect(Object.values(r.echelleInternal.intensities).sort((a:any,b:any)=>a-b)).toEqual(Array.from({length:max},(_,i)=>i+1));
  }
  expect(read('src/components/screens/EchelleGameScreen.tsx')).toContain('assignmentPanel');
  expect(read('src/components/screens/EchelleGameScreen.tsx')).toContain('Valider mon choix et voir les résultats');
  const screen=read('src/components/screens/EchelleGameScreen.tsx');
  // Régression 24 décembre : toucher un type de réponse doit lancer
  // immédiatement la distribution, pas seulement sélectionner le mode.
  expect(screen).toContain('onClick={()=>chooseMode(m.id)}');
  expect(screen).toContain('launchEchelleRound(roomCode,player.id,nextMode)');
  expect(screen).toContain('Distribution des numéros…');
  expect(screen).toContain('role="alert"');
  expect(screen).not.toContain('Thème lu, lancer le tour');
  expect(read('src/App.tsx')).toContain('onRoomUpdate={setRoom}');
  const css=read('src/index.css');
  expect(css).toContain('.g-stage.bingo-stage.echelle-stage{overflow-y:auto');
  expect(css).toContain('.echelle-mode:last-child{grid-column:1/-1}');
  expect(css).toContain('@media (max-width:480px)');
  expect(css).toContain('.echelle-mode{min-height:68px');
  expect(screen).toContain('Rien d’autre à faire sur ton téléphone');
  expect(screen).toContain('Seule étape à l’écran');
  expect(screen).not.toContain('Ordre de passage');
  expect(screen).not.toContain('joueur suivant');
  expect(read('src/lib/api.ts')).not.toContain('advanceEchelleTurn');
  expect(read('src/server/routes.ts')).not.toContain('echelle/next-turn');
  expect(read('src/components/screens/TvScreen.tsx')).toContain('Les joueurs répondent à voix haute');
  expect(read('src/components/screens/TvScreen.tsx')).not.toContain('Au tour de');
  expect(gameRulesFor('echelle_piza')?.lines.join(' ')).toContain('à 6 joueurs, de 1 à 5');
  expect(gameRulesFor('echelle_piza')?.lines.join(' ')).toContain('changer autant de fois');
  expect(gameRulesFor('echelle_piza')?.lines.join(' ')).toContain('sans rien valider sur son téléphone');
  expect(gameRulesFor('echelle_piza')?.lines.join(' ')).toContain('tout le monde voit les résultats en même temps');
 });

 test('packs de thèmes hôte : famille par défaut sans événement, événement seulement si choisi',()=>{
  expect(ECHELLE_THEME_PACKS.map(p=>p.id)).toEqual(['famille','soiree','ecole_travail','vacances','maison_cuisine','jeux_imagination','evenement']);
  // Même pendant Noël, le défaut ne tire aucun thème Noël.
  for(let i=0;i<30;i++)expect(pickEchelleThemes(10,'noel').every(t=>!t.event)).toBe(true);
  // Famille général équilibré : 7 manches couvrent les 7 familles générales.
  const famille=pickEchelleThemes(7,'noel','famille').map(t=>Math.floor((Number(t.id.replace('ech-',''))-1)/20));
  expect(new Set(famille).size).toBe(7);
  // Packs ciblés : uniquement leurs plages générales.
  const inRanges=(pack:string,ranges:[number,number][])=>pickEchelleThemes(10,'noel',pack).every(t=>{const n=Number(t.id.replace('ech-',''));return !t.event&&ranges.some(([a,b])=>n>=a&&n<=b);});
  expect(inRanges('soiree',[[121,140],[61,80],[21,40]])).toBe(true);
  expect(inRanges('ecole_travail',[[41,60],[101,120],[1,20]])).toBe(true);
  expect(inRanges('vacances',[[81,100],[21,40],[121,140]])).toBe(true);
  // Événement : seulement si choisi, uniquement l'événement actif.
  expect(pickEchelleThemes(10,'noel','evenement').every(t=>t.event==='noel')).toBe(true);
  expect(pickEchelleThemes(10,null,'evenement').every(t=>!t.event)).toBe(true);
  const r=room();expect(setEchelleThemePack(r,'evenement',null)).toBe(false);
  expect(setEchelleThemePack(r,'evenement','noel')).toBe(true);initEchelleRoom(r,'noel');
  expect(r.echelle.themePack).toBe('evenement');
  expect(r.echelleInternal.themeIds.every((id:string)=>id.startsWith('ech-noel-'))).toBe(true);
  expect(setEchelleThemePack(r,'famille','noel')).toBe(false); // verrouillé après départ
  const host=read('src/components/screens/HostLobbyScreen.tsx');
  expect(host).toContain('Style des thèmes');expect(host).toContain('host-echelle-pack-reminder');expect(host).toContain('Changer');expect(host).toContain('Retour au salon');
  expect(read('src/components/EchellePackTiles.tsx')).toContain('Aucun événement actif');
  // Régression 25 décembre : packs coupés sous Démarrer, salon non défilant.
  expect(host).toContain('host-lobby-echelle');expect(host).toContain('choisi avant le salon, modifiable ici');
  const lobbyCss=read('src/index.css');
  expect(lobbyCss).toContain('.g-stage.bingo-stage.host-lobby-stage{overflow-y:auto');
  expect(lobbyCss).toContain('.echelle-pack-sheet{width:min(460px,100%);max-height:88dvh;overflow-y:auto');
  expect(lobbyCss).toContain('.echelle-setup-wrap .echelle-pack-tile{min-height:150px}');
  expect(read('src/components/screens/SetupScreen.tsx')).toContain('Choisis le style des thèmes, comme une catégorie');
  expect(read('src/components/EchellePackTiles.tsx')).toContain('category-tile echelle-pack-tile');
  expect(read('src/App.tsx')).toContain('echelleThemePack: (echelleThemePack');
  expect(read('src/server/routes.ts')).toContain('requestedPack');expect(read('src/server/routes.ts')).toContain('Pack choisi dans la fenêtre avant le salon');
  expect(gameRulesFor('echelle_piza')?.lines.join(' ')).toContain('Famille général par défaut');
 });
 test('manches = joueurs, recalcul salon, verrouillage et capitaine exactement une fois',()=>{
  for(const n of [3,4,7,10]){
   const r=room(n);r.echelleRounds=8;
   expect(syncEchelleLobbyRounds(r)).toBe(n);expect(echelleLobbyRounds(r)).toBe(n);
   // Recalcul dans le salon quand un joueur arrive puis repart.
   r.players.extra={id:'extra',name:'Extra',avatar:'avatar_rockstar',jokersUsed:[]};
   expect(syncEchelleLobbyRounds(r)).toBe(n+1);delete r.players.extra;
   expect(syncEchelleLobbyRounds(r)).toBe(n);
   initEchelleRoom(r);
   expect(r.echelleRounds).toBe(n);expect(r.echelle.rounds).toBe(n);expect(r.questions).toHaveLength(n);
   const captains:string[]=[];
   for(let round=0;round<n;round++){
    captains.push(r.echelle.captainId);
    expect(launchEchelleRound(r,r.echelle.captainId,'phrase')).toEqual({ok:true});
    expect(submitEchelleRanking(r,r.echelle.captainId,{...r.echelleInternal.intensities})).toHaveProperty('ok');
    const next=nextEchelleRound(r);
    if(round<n-1)expect(next.done).toBe(false);else{expect(next.done).toBe(true);expect(r.phase).toBe('scores');}
   }
   expect(captains).toEqual(Array.from({length:n},(_,i)=>`p${i+1}`));
   expect(new Set(captains).size).toBe(n);
  }
  const host=read('src/components/screens/HostLobbyScreen.tsx');
  expect(host).not.toContain('[3,5,8]');expect(host).toContain('chacun sera capitaine exactement une fois');
  expect(read('src/lib/api.ts')).not.toContain('setEchelleRounds');
  expect(read('src/server/routes.ts')).toContain('joueurs et manches sont verrouillés');
  expect(gameRulesFor('echelle_piza')?.lines.join(' ')).toContain('exactement autant de manches que de joueurs');
  expect(read('src/components/screens/TvScreen.tsx')).toContain('chaque joueur a été capitaine exactement une fois');
 });
 test('attributions partielles : capitaine 100/50/25/0, joueur moitié',()=>{
  const r:any={gameType:'echelle_piza',echelle:{responses:{a:{},b:{},c:{},d:{}}},echelleInternal:{intensities:{a:2,b:5,c:8,d:10}}};
  const out=scoreEchelleAssignments(r,{a:2,b:6,c:6,d:1});
  expect(out.attributionPoints).toEqual({a:100,b:50,c:25,d:0});
  expect(out.playerPoints).toEqual({a:50,b:25,c:13,d:0});
  expect(out.captainPoints).toBe(175);expect(out.perfect).toBe(false);
 });
 test('jokers capitaine prix et modes',()=>{
  expect(applicableJokersForGame('echelle_piza')).toEqual(['echelle_hint','echelle_swap','echelle_second','double']);
  const prices=Object.fromEntries(SHOP_JOKERS.map(j=>[j.id,j.price]));expect(prices.echelle_hint).toBe(40);expect(prices.echelle_swap).toBe(50);expect(prices.echelle_second).toBe(70);
  const r=room();initEchelleRoom(r);launchEchelleRound(r,'p1','phrase');
  const hint:any=activateJoker(r,'p1','echelle_hint',Date.now(),'c','p2');expect(hint.echelleHint).toMatch(/1 à 1|2 à 2|3 à 3/);
  expect(activateJoker(r,'p2','echelle_swap',Date.now())).toHaveProperty('error');
 });
 test('tuiles classique et événements, accueil septième jeu, règles badge',()=>{
  const variants=['noel','saint-valentin','paques','halloween','ete','anniversaire'].map(theme=>gameImageForEvent('echelle_piza',{theme,toggles:{theme:true}} as any));
  expect(new Set(variants).size).toBe(6);expect(variants).not.toContain(GAME_IMAGES.echelle_piza);
  expect(read('src/components/screens/HomeScreen.tsx')).toContain("onOpenGame('echelle_piza')");
  expect(gameRulesFor('echelle_piza')?.lines.join(' ')).toContain('rien à écrire');expect(gameRulesFor('echelle_piza')?.lines.join(' ')).toContain('chant fredonné');expect(gameRulesFor('echelle_piza')?.lines.join(' ')).toContain('classement');expect(gameRulesFor('echelle_piza')?.lines.join(' ')).toContain('moitié');
  expect(BADGE_DEFINITIONS.find(b=>b.id==='echelle_capitaine_parfait')?.name).toBe('Capitaine parfait');
  expect(BADGE_DEFINITIONS).toHaveLength(49);
 });
});
