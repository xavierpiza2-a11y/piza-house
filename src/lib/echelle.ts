import type { EchelleMode, EchelleTheme, EchelleThemePackId, Room } from '../types';
import { ECHELLE_THEMES } from './echelleThemes';

export const ECHELLE_MODES: {id:EchelleMode;label:string;icon:string;help:string}[] = [
  {id:'phrase',label:'Dire une phrase',icon:'💬',help:'Réponse à voix haute, sans écrire'},
  {id:'mime',label:'Mimer',icon:'🎭',help:'Sans parler, avec tout le corps'},
  {id:'bruit',label:'Bruitage',icon:'🔊',help:'Sons et onomatopées seulement'},
  {id:'chant',label:'Chant fredonné',icon:'🎵',help:'Fredonner sans les paroles'},
  {id:'geste',label:'Geste sans parler',icon:'🖐️',help:'Un geste ou une posture, bouche fermée'},
];
// Règle Échelle Piza : autant de manches que de joueurs, pour que
// chacun soit capitaine exactement une fois. Dans le salon, le nombre
// suit les joueurs présents ; au départ, il est verrouillé.
export const echelleRoundsForPlayerCount = (count: unknown) => Math.max(0, Math.floor(Number(count) || 0));
export const echelleLobbyRounds = (room: Room) => echelleRoundsForPlayerCount(Object.keys(room.players || {}).length);
export function syncEchelleLobbyRounds(room: Room) {
  if (room.gameType !== 'echelle_piza') return 0;
  if (room.phase === 'lobby') room.echelleRounds = echelleLobbyRounds(room);
  return room.echelleRounds || echelleLobbyRounds(room);
}
export const lockedEchelleRounds = (room: Room) =>
  echelleRoundsForPlayerCount(room.echelle?.rounds || room.echelleRounds || room.echelleInternal?.captainOrder?.length || Object.keys(room.players || {}).length);

// Packs de thèmes choisis par l'hôte dans le salon, comme les
// catégories de playlists. Par défaut « Famille général » : thèmes
// généraux équilibrés entre toutes les familles, jamais typés Noël
// ni événement. Les thèmes saisonniers ne sortent que si l'hôte
// choisit explicitement le pack Événement saisonnier.
export const ECHELLE_THEME_PACKS: {id:EchelleThemePackId;label:string;icon:string;help:string;groups:[number,number][]}[] = [
  {id:'famille',label:'Famille général',icon:'🏠',help:'Tous les thèmes généraux, bien mélangés',groups:[[1,20],[21,40],[41,60],[61,80],[81,100],[101,120],[121,140]]},
  {id:'soiree',label:'Soirée',icon:'🎉',help:'Amis, émotions, jeux et musique',groups:[[121,140],[61,80],[21,40]]},
  {id:'ecole_travail',label:'École et travail',icon:'🎒',help:'Classe, entraide, inventions et idées',groups:[[41,60],[101,120],[1,20]]},
  {id:'vacances',label:'Vacances et nature',icon:'🌿',help:'Voyages, animaux, plein air et pique-niques',groups:[[81,100],[21,40],[121,140]]},
  {id:'maison_cuisine',label:'Maison et cuisine',icon:'🍕',help:'Vie de famille, repas et petites excuses',groups:[[1,20],[21,40],[121,140]]},
  {id:'jeux_imagination',label:'Jeux et imagination',icon:'✨',help:'Sport, musique, inventions et mondes imaginaires',groups:[[61,80],[101,120],[121,140]]},
  {id:'evenement',label:'Événement saisonnier',icon:'🎁',help:'Uniquement les thèmes de l’événement actif',groups:[]},
];
export const normalizeEchelleThemePack = (value:unknown):EchelleThemePackId =>
  ECHELLE_THEME_PACKS.some(p=>p.id===value) ? value as EchelleThemePackId : 'famille';
export const echelleThemePackLabel = (value:unknown) =>
  ECHELLE_THEME_PACKS.find(p=>p.id===normalizeEchelleThemePack(value))!.label;
export function setEchelleThemePack(room:Room,value:unknown,eventTheme?:string|null):boolean{
  if(room.gameType!=='echelle_piza'||room.phase!=='lobby')return false;
  if(!ECHELLE_THEME_PACKS.some(p=>p.id===value))return false;
  if(value==='evenement'&&!(ECHELLE_THEMES as EchelleTheme[]).some(t=>t.event===eventTheme))return false;
  room.echelleThemePack=value as EchelleThemePackId;
  return true;
}
const shuffle = <T,>(a: T[]) => { const x=[...a]; for(let i=x.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[x[i],x[j]]=[x[j],x[i]];} return x; };

export function recommendedEchelleModes(theme:EchelleTheme):EchelleMode[] {
  const t=`${theme.text} ${theme.low} ${theme.high}`.toLowerCase();
  const modes:EchelleMode[]=['phrase'];
  if(/mime|imite|danse|geste|posture|visage|animal|sport|balai|marche|course|nage|cuisine|range|décore|fabrique|construis|emballe|présente|célèbre/.test(t)) modes.push('mime','geste');
  if(/bruit|sonnette|instrument|animal|chat|chien|oiseau|fantôme|concert|orchestre|fanfare|cloche|porte qui grince/.test(t)) modes.push('bruit');
  if(/chante|chant|chanson|refrain|hymne|musique|danse|comédie musicale|rap|fredonne/.test(t)) modes.push('chant');
  return [...new Set(modes)];
}

export function pickEchelleThemes(rounds:number, eventTheme?:string|null, packValue:unknown='famille'): EchelleTheme[] {
  const all = ECHELLE_THEMES as EchelleTheme[];
  const pack = normalizeEchelleThemePack(packValue);
  if(pack==='evenement'){
    const seasonal = shuffle(all.filter(t=>t.event===eventTheme));
    if(seasonal.length) return seasonal.slice(0,rounds);
    // Événement terminé entre le salon et le départ : repli famille,
    // jamais un autre événement imposé.
    return pickEchelleThemes(rounds,null,'famille');
  }
  const def = ECHELLE_THEME_PACKS.find(p=>p.id===pack)!;
  const byNumber = new Map(all.filter(t=>!t.event).map(t=>[Number(t.id.replace('ech-','')),t]));
  const groups = def.groups.map(([from,to])=>shuffle(Array.from({length:to-from+1},(_,i)=>byNumber.get(from+i)).filter(Boolean) as EchelleTheme[]));
  const picked:EchelleTheme[]=[];
  // Tirage équilibré : on tourne entre les familles du pack pour
  // éviter une série de thèmes du même style.
  while(picked.length<rounds && groups.some(g=>g.length)){
    for(const group of groups){
      const next=group.shift(); if(next)picked.push(next);
      if(picked.length>=rounds)break;
    }
  }
  return picked;
}

export function initEchelleRoom(room:Room, eventTheme?:string|null){
  const players=Object.keys(room.players||{});
  // Verrouillage au départ : une manche par joueur présent, donc un
  // tour de capitaine exactement pour chacun.
  const rounds=players.length;
  room.echelleThemePack=normalizeEchelleThemePack(room.echelleThemePack);
  const themes=pickEchelleThemes(rounds,eventTheme,room.echelleThemePack);
  room.echelleRounds=rounds;
  // Aucun titre de thème dans les questions publiques : le capitaine le
  // reçoit seul, puis le lit à voix haute avant la distribution.
  room.questions=themes.map((_t,i)=>({id:`echelle-${i}`,url:'',title:'Échelle Piza',choices:['🪜','⭐'],answer:0}));
  room.echelleInternal={intensities:{},themeIds:themes.map(t=>t.id),captainOrder:players};
  startEchelleRound(room,0,themes);
}
export function startEchelleRound(room:Room, round:number, themes?:EchelleTheme[]){
  const players=Object.keys(room.players||{});
  const order=room.echelleInternal?.captainOrder?.filter(id=>players.includes(id))||players;
  for(const id of players) if(!order.includes(id)) order.push(id);
  // Capitaine tournant parmi tous les joueurs, hôte ou non.
  const captainId=order[round] || order[order.length-1];
  const theme=(themes||pickEchelleThemes(lockedEchelleRounds(room),null,room.echelleThemePack))[round] || (ECHELLE_THEMES as EchelleTheme[])[round%(ECHELLE_THEMES as any).length];
  const others=players.filter(id=>id!==captainId);
  // Aucun numéro n'existe avant que le capitaine ait lu le thème et
  // appuyé sur le type de réponse attendu.
  room.echelleInternal={intensities:{},assignments:{},themeIds:room.echelleInternal?.themeIds||[],captainOrder:order,currentTheme:theme};
  room.echelle={
    rounds:lockedEchelleRounds(room),maxIntensity:others.length,stage:'briefing',captainId,themePack:normalizeEchelleThemePack(room.echelleThemePack),
    // Thème masqué publiquement jusqu'à ce que le capitaine l'ait lu.
    theme:{id:'hidden',text:'',low:'',high:''},
    recommendedModes:recommendedEchelleModes(theme),
    turnOrder:shuffle(others),
    responses:Object.fromEntries(others.map(id=>[id,{text:'',submitted:false}])),
    ranking:[],history:room.echelle?.history||[],
  };
  room.currentQ=round; room.phase='music'; room.musicStartedAt=Date.now();
}
export function launchEchelleRound(room:Room,playerId:string,mode:string){
  const e=room.echelle; if(room.gameType!=='echelle_piza'||!e||e.stage!=='briefing') return {error:'Le tour a déjà commencé.',status:409};
  if(playerId!==e.captainId) return {error:'Seul le capitaine de cette manche peut lancer le tour.',status:403};
  if(!ECHELLE_MODES.some(m=>m.id===mode)) return {error:'Choisis un mode de réponse.',status:400};
  const theme=room.echelleInternal?.currentTheme; if(!theme) return {error:'Thème introuvable.',status:409};
  // À cet instant seulement : numéros secrets uniques de 1 à
  // joueurs-1 (6 joueurs -> 1 à 5, 9 joueurs -> 1 à 8).
  const others=e.turnOrder;
  const values=shuffle(Array.from({length:others.length},(_,i)=>i+1));
  room.echelleInternal!.intensities=Object.fromEntries(others.map((id,i)=>[id,values[i]]));
  room.echelleInternal!.assignments={};
  e.maxIntensity=others.length;
  e.theme=theme; e.mode=mode as EchelleMode;
  // Les joueurs répondent dans la vraie vie, sans validation un par
  // un ni ordre imposé par l'application : la seule étape à l'écran
  // est l'attribution du capitaine, jusqu'à sa validation.
  e.stage='ranking'; e.ranking=[...e.turnOrder];
  return {ok:true};
}
export function updateEchelleAssignments(room:Room,playerId:string,assignments:Record<string,number>){
  const e=room.echelle; if(room.gameType!=='echelle_piza'||!e||e.stage!=='ranking') return {error:'L’attribution commence après le choix du type de réponse.',status:409};
  if(playerId!==e.captainId) return {error:'Seul le capitaine attribue les numéros.',status:403};
  const ids=Object.keys(e.responses); const max=e.maxIntensity||ids.length;
  const entries=Object.entries(assignments||{});
  if(entries.some(([id,v])=>!ids.includes(id)||!Number.isInteger(Number(v))||Number(v)<1||Number(v)>max))
    return {error:`Attribue des numéros de 1 à ${max}.`,status:400};
  const clean=Object.fromEntries(entries.map(([id,v])=>[id,Number(v)]));
  if(new Set(Object.values(clean)).size!==Object.keys(clean).length)
    return {error:'Chaque numéro ne peut être attribué qu’à un seul joueur.',status:400};
  // Brouillon privé du capitaine, modifiable librement pendant que
  // les joueurs répondent à voix haute, jusqu'à sa validation.
  room.echelleInternal!.assignments=clean;
  return {ok:true,assignments:clean};
}
// Compatibilité : plus aucune réponse écrite.
export function submitEchelleResponse(room:Room,_playerId:string,_text:string){
  void room; return {error:'Échelle Piza se joue à voix haute : aucune réponse écrite.',status:409};
}
export function scoreEchelleAssignments(room:Room,assignments:Record<string,number>){
  const e=room.echelle!, internal=room.echelleInternal!;
  let points=0,exact=0;
  const attributionPoints:Record<string,number>={};
  const playerPoints:Record<string,number>={};
  for(const id of Object.keys(e.responses)){
    const d=Math.abs((assignments[id]||0)-internal.intensities[id]);
    const gained=d===0?100:d===1?50:d===2?25:0;
    if(d===0)exact++;
    attributionPoints[id]=gained;
    // Le joueur dont l'intensité est devinée reçoit la moitié des
    // points de l'attribution (25 -> 13, arrondi au point supérieur).
    playerPoints[id]=Math.round(gained/2);
    points+=gained;
  }
  const perfect=exact===Object.keys(e.responses).length; if(perfect)points+=250;
  const truth=Object.keys(e.responses).sort((a,b)=>internal.intensities[a]-internal.intensities[b]);
  return {points,captainPoints:points,attributionPoints,playerPoints,exact,perfect,truth};
}
export function submitEchelleRanking(room:Room,playerId:string,assignments:Record<string,number>){
  const e=room.echelle; if(room.gameType!=='echelle_piza'||!e||e.stage!=='ranking') return {error:'Ce n’est pas le moment d’attribuer les intensités.',status:409};
  if(playerId!==e.captainId) return {error:'Seul le capitaine attribue les intensités.',status:403};
  const ids=Object.keys(e.responses); const max=e.maxIntensity||ids.length;
  const source=assignments&&Object.keys(assignments).length?assignments:(room.echelleInternal?.assignments||{});
  const values=ids.map(id=>Number(source?.[id]));
  if(values.some(v=>!Number.isInteger(v)||v<1||v>max)||new Set(values).size!==ids.length)
    return {error:`Attribue un numéro différent de 1 à ${max} à chaque joueur.`,status:400};
  const clean=Object.fromEntries(ids.map(id=>[id,Number(source[id])]));
  const scored=scoreEchelleAssignments(room,clean);
  e.ranking=[...ids].sort((a,b)=>clean[a]-clean[b]); e.exactCount=scored.exact;
  if(e.secondChanceArmed&&!e.secondChanceUsed&&!scored.perfect){
    e.secondChanceUsed=true; e.secondChanceArmed=false;
    return {ok:true,secondChance:true,exactCount:scored.exact};
  }
  e.stage='reveal'; e.roundPoints=scored.points; e.captainRoundPoints=scored.captainPoints; e.roundPlayerPoints={...scored.playerPoints}; e.perfect=scored.perfect; room.phase='reveal';
  for(const id of ids){
    e.responses[id].intensity=room.echelleInternal!.intensities[id];
    e.responses[id].guessedIntensity=clean[id];
    e.responses[id].attributionPoints=scored.attributionPoints[id]||0;
    e.responses[id].playerPoints=scored.playerPoints[id]||0;
  }
  e.history=[...(e.history||[]).filter(h=>h.round!==room.currentQ),{round:room.currentQ,theme:e.theme,captainId:e.captainId,mode:e.mode,ranking:[...e.ranking],responses:JSON.parse(JSON.stringify(e.responses)),points:scored.points,captainPoints:scored.captainPoints,playerPoints:{...scored.playerPoints},perfect:scored.perfect}];
  if(!room.scores)room.scores={}; if(!room.answers)room.answers={}; if(!room.answers[room.currentQ])room.answers[room.currentQ]={};
  // Classement individuel cumulé : le capitaine marque tous les points
  // d'attribution (+250 si parfait), chaque joueur deviné marque la
  // moitié des points de sa propre attribution.
  for(const id of Object.keys(room.players||{})){
    const gained=id===e.captainId?scored.captainPoints:(scored.playerPoints[id]||0);
    room.scores[id]=(room.scores[id]||0)+gained;
    room.answers[room.currentQ][id]={choice:gained>0?0:1,points:gained,time:10,ts:Date.now()};
  }
  return {ok:true,...scored};
}
export function nextEchelleRound(room:Room){
  const rounds=lockedEchelleRounds(room);
  if(room.currentQ+1>=rounds){room.phase='scores';return {done:true};}
  const themes=(room.echelleInternal?.themeIds||[]).map(id=>(ECHELLE_THEMES as EchelleTheme[]).find(t=>t.id===id)).filter(Boolean) as EchelleTheme[];
  const history=room.echelle?.history||[];
  startEchelleRound(room,room.currentQ+1,themes.length?themes:undefined);
  if(room.echelle)room.echelle.history=history;
  return {done:false};
}
