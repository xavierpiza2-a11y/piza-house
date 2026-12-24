import React,{useEffect,useState} from 'react';
import type {EchelleMode,Player,Room,UserProfile} from '../../types';
import {AvatarDisplay} from '../AvatarDisplay';
import {JokerBar,useMyJoker} from '../JokerBar';
import {advanceEchelleTurn,getEchellePrivate,launchEchelleRound,submitEchelleRanking,updateEchelleAssignments} from '../../lib/api';
import {ECHELLE_MODES} from '../../lib/echelle';
import {Icon3D} from '../Icon3D';

export const EchelleGameScreen:React.FC<{room:Room;roomCode:string;player:Player;isHost:boolean;profile:UserProfile|null;onJokersChange?:(j:any)=>void;onRoomUpdate?:(room:Room)=>void;onHostNext:()=>void;onHostEnd:()=>void}>=({room,roomCode,player,isHost,profile,onJokersChange,onRoomUpdate,onHostNext,onHostEnd})=>{
 const e=room.echelle;
 const [intensity,setIntensity]=useState<number|null>(null);
 const [privateTheme,setPrivateTheme]=useState<any>(null);
 const [mode,setMode]=useState<EchelleMode>('phrase');
 const [assignments,setAssignments]=useState<Record<string,number>>({});
 const [busy,setBusy]=useState(false); const [launchingMode,setLaunchingMode]=useState<EchelleMode|null>(null); const [error,setError]=useState(''); const [swapFirst,setSwapFirst]=useState<string|null>(null);
 const joker=useMyJoker({room,roomCode,player,profile,onJokersChange});
 useEffect(()=>{
   let alive=true;
   getEchellePrivate(roomCode,player.id).then(d=>{if(!alive||!d)return;setIntensity(d.intensity);setPrivateTheme(d.theme);if(d.assignments)setAssignments(d.assignments);if(d.recommendedModes?.length)setMode(d.recommendedModes[0] as EchelleMode);});
   return()=>{alive=false;};
 },[roomCode,player.id,room.currentQ,e?.stage]);
 useEffect(()=>{setAssignments({});setSwapFirst(null);},[room.currentQ]);
 if(!e)return <div className="game-screen active"><div className="g-stage"><div className="card dark">Préparation de l’échelle…</div></div></div>;
 const captain=room.players?.[e.captainId]; const isCaptain=e.captainId===player.id;
 const theme=e.stage==='briefing'?(isCaptain?privateTheme:null):e.theme;
 const modeInfo=ECHELLE_MODES.find(m=>m.id===e.mode);
 const spoken=e.turnOrder.filter(id=>e.responses[id]?.spoken).length; const maxIntensity=e.maxIntensity||e.turnOrder.length;
 const act=async(fn:()=>Promise<any>)=>{setBusy(true);setError('');try{const result=await fn();if(result?.room)onRoomUpdate?.(result.room);return result;}catch(err:any){setError(err?.message||'Action impossible, réessaie.');}finally{setBusy(false);}};
 const chooseMode=async(nextMode:EchelleMode)=>{
   if(busy||launchingMode)return;
   setMode(nextMode);setLaunchingMode(nextMode);setError('');
   try{
     // Si le thème privé n'a pas encore été récupéré (réseau lent),
     // on le relit avant de lancer : jamais de clic sans effet ni de
     // lancement avant que le capitaine ait pu lire le thème.
     if(!privateTheme){
       const fresh=await getEchellePrivate(roomCode,player.id);
       if(!fresh?.theme)throw new Error('Le thème n’est pas encore chargé. Vérifie la connexion puis touche à nouveau le type de réponse.');
       setPrivateTheme(fresh.theme);
     }
     const result=await launchEchelleRound(roomCode,player.id,nextMode);
     if(result?.room)onRoomUpdate?.(result.room);
   }catch(err:any){
     setError(err?.message||'Impossible de lancer le tour. Touche à nouveau le type de réponse.');
   }finally{setLaunchingMode(null);}
 };
 const assign=(id:string,value:number)=>{
   const next={...assignments};
   const other=Object.keys(next).find(k=>k!==id&&next[k]===value);
   if(other){ if(next[id]) next[other]=next[id]; else delete next[other]; }
   next[id]=value; setAssignments(next);
   // Brouillon privé sauvegardé côté serveur : modifiable librement,
   // retrouvé après reconnexion, invisible pour les autres joueurs.
   updateEchelleAssignments(roomCode,player.id,next).catch((err:any)=>setError(err.message));
 };
 const tapPlayer=(id:string)=>{
   if(joker.selecting==='echelle_hint'){joker.useOnCell(id);return;}
   if(joker.selecting==='echelle_swap'){
     if(!swapFirst){setSwapFirst(id);return;}
     if(swapFirst!==id&&assignments[swapFirst]&&assignments[id]){const next={...assignments,[swapFirst]:assignments[id],[id]:assignments[swapFirst]};setAssignments(next);updateEchelleAssignments(roomCode,player.id,next).catch((err:any)=>setError(err.message));}
     setSwapFirst(null);joker.useOnCell(id);
   }
 };
 const revealOrder=[...e.turnOrder].sort((a,b)=>(e.responses[a]?.intensity||0)-(e.responses[b]?.intensity||0));
 const standings=Object.values(room.players||{}).sort((a,b)=>(room.scores?.[b.id]||0)-(room.scores?.[a.id]||0));
 const orderList=(interactive=false)=><div className="echelle-ranking">{e.turnOrder.map((id,i)=>{
   const p=room.players?.[id]; const done=e.responses[id]?.spoken; const current=e.currentSpeakerId===id;
   return <div key={id} onClick={()=>interactive&&tapPlayer(id)} className={`echelle-row ${current?'current':''} ${swapFirst===id?'selected':''}`}>
     <span className="echelle-rank">{done?'✅':i+1}</span>{p&&<AvatarDisplay player={p} size={34}/>}
     <span className="echelle-answer"><strong>{p?.name}{id===player.id?' · toi':''}</strong><small>{current?'🎙️ À lui de jouer':done?'A fait sa réponse':'En attente de son tour'}</small></span>
     {interactive&&<span className="echelle-assigned">{assignments[id]||'?'}</span>}
   </div>;
 })}</div>;
 const assignmentPanel=<>
   <div className="card dark"><p className="font-black text-center">🧭 Attribue un numéro de 1 à {maxIntensity} à chaque joueur</p>
     <p className="text-white/70 text-sm font-bold text-center mt-1">Tu peux commencer pendant les réponses et changer autant de fois que tu veux avant de valider.</p>
     {joker.echelleHint&&<p className="echelle-hint">🧭 Indice : numéro {joker.echelleHint}</p>}
     {e.secondChanceUsed&&<p className="echelle-hint">🪜 Seconde chance : {e.exactCount} numéro(s) exact(s), retouche ton attribution.</p>}</div>
   <div className="echelle-ranking">{e.turnOrder.map(id=>{const p=room.players?.[id];const done=e.responses[id]?.spoken;const current=e.currentSpeakerId===id;return <div key={id} className={`echelle-assign-card ${swapFirst===id?'selected':''}`}>
     <div className="echelle-row" onClick={()=>tapPlayer(id)}>{p&&<AvatarDisplay player={p} size={34}/>}<span className="echelle-answer"><strong>{p?.name}</strong><small>{current?'🎙️ En train de répondre':done?'✅ A répondu':'En attente de son tour'}</small></span><span className="echelle-assigned">{assignments[id]||'?'}</span></div>
     <div className="echelle-number-grid">{Array.from({length:maxIntensity},(_,i)=>i+1).map(v=>{
       const takenBy=Object.keys(assignments).find(k=>k!==id&&assignments[k]===v);
       return <button key={v} type="button" className={assignments[id]===v?'on':takenBy?'taken':''} onClick={()=>assign(id,v)}>{v}</button>;
     })}</div>
   </div>;})}</div>
 </>;
 return <div className="game-screen active echelle-screen">
  <div className="g-topbar"><div className="text-[26px]">🪜</div><div className="g-label">Échelle Piza · Manche {room.currentQ+1}/{e.rounds}</div><div className="g-score"><span className="g-score-num text-sm">{room.scores?.[player.id]||0}</span><span className="g-score-lbl">pts</span></div></div>
  <div className="g-stage bingo-stage echelle-stage"><div className="w-full max-w-[440px] echelle-content">
   <div className="card dark echelle-theme">
     <div className="echelle-kicker">🧭 Capitaine de cette manche : {captain?.name||'—'}{isCaptain?' · c’est toi !':''}</div>
     {theme?<><h2>{theme.text}</h2><div className="echelle-scale"><span>1 · {theme.low}</span><span>{theme.high} · {maxIntensity}</span></div>
     <div className="echelle-steps">{Array.from({length:maxIntensity},(_,i)=><span key={i} className={intensity===i+1?'on':''}>{i+1}</span>)}</div></>
     :<><h2>Le capitaine reçoit le thème…</h2><p className="text-white/75 font-bold">Écoute-le bien : il va le lire à voix haute. Ton numéro secret arrive juste après.</p></>}
     {modeInfo&&e.stage!=='briefing'&&<p className="echelle-hint">{modeInfo.icon} Mode choisi par le capitaine : {modeInfo.label}</p>}
   </div>

   {e.stage==='briefing'&&(isCaptain
     ?<div className="card dark">
        <p className="font-black text-center">📣 Lis le thème à voix haute, puis touche le type de réponse : les numéros secrets seront distribués tout de suite.</p>
        <div className="echelle-modes">{ECHELLE_MODES.map(m=>{const reco=(e.recommendedModes||[]).includes(m.id);const launching=launchingMode===m.id;return <button key={m.id} type="button" disabled={busy||!!launchingMode} aria-busy={launching} className={`echelle-mode ${mode===m.id?'on':''} ${launching?'launching':''}`} onClick={()=>chooseMode(m.id)}>
          <span className="text-2xl">{launching?'⏳':m.icon}</span><strong>{launching?'Distribution des numéros…':m.label}</strong><small>{launching?'Le tour démarre':m.help}</small>{reco&&!launching&&<em>Adapté au thème</em>}
        </button>;})}</div>
        {error&&<p className="err show echelle-launch-error" role="alert">{error}</p>}
      </div>
     :<div className="card dark text-center"><div className="text-4xl mb-2">👂</div><p className="font-black">{captain?.name} lit le thème à voix haute…</p><p className="text-white/70 font-bold mt-2">Rien à écrire : tout se fera à l’oral, chacun son tour.</p></div>)}

   {e.stage==='speaking'&&<>
     {!isCaptain&&<div className="card dark"><div className="echelle-secret">Ton numéro secret<strong>{intensity??'…'}</strong><span>Ne le dis à personne !</span></div>
       <p className="font-black text-center">{e.currentSpeakerId===player.id?`${modeInfo?.icon||''} À toi ! Réponds en mode « ${modeInfo?.label} », calibré sur ${intensity}/${maxIntensity}.`:'Écoute les autres et prépare ta réponse.'}</p></div>}
     {isCaptain&&<div className="card dark text-center"><div className="text-4xl mb-2">🧭</div><p className="font-black">Écoute chaque réponse et attribue les numéros au fur et à mesure.</p><p className="text-white/70 font-bold mt-2">{spoken}/{e.turnOrder.length} joueurs ont répondu</p></div>}
     {!isCaptain&&<div className="card dark"><p className="font-black text-center mb-2">🎙️ Ordre de passage</p>{orderList()}</div>}
     {isCaptain&&assignmentPanel}
     {(e.currentSpeakerId===player.id||isCaptain)&&<button className="btn btn-primary" disabled={busy} onClick={()=>act(()=>advanceEchelleTurn(roomCode,player.id))}>
       {spoken+1>=e.turnOrder.length?'Terminé, au capitaine d’attribuer':'J’ai terminé, joueur suivant'}</button>}
   </>}

   {e.stage==='ranking'&&<>
     {isCaptain?assignmentPanel:<div className="card dark"><p className="font-black text-center">Le capitaine attribue vos numéros…</p><p className="text-white/70 text-sm font-bold text-center mt-1">Il peut encore les changer avant de valider.</p>{orderList()}</div>}
     {isCaptain&&<button className="btn btn-primary" disabled={busy||Object.keys(assignments).length<e.turnOrder.length} onClick={async()=>{
       const r=await act(()=>submitEchelleRanking(roomCode,player.id,assignments));
       if(r?.secondChance)setError(`Seconde chance : ${r.exactCount} numéro(s) exact(s).`);
     }}>Valider mon choix et voir les résultats</button>}
   </>}

   {e.stage==='reveal'&&<>
     <div className="card dark text-center"><div className="text-4xl mb-1">{e.perfect?'🏆':'✨'}</div><p className="font-black text-xl">{e.perfect?'Attribution parfaite !':'Qui avait quel numéro ?'}</p><p className="echelle-points">🧭 {captain?.name} +{e.captainRoundPoints??e.roundPoints??0} pts{e.perfect?' · dont +250 parfait':''}</p><p className="text-white/75 font-bold">Chaque joueur deviné marque la moitié de ses points d’attribution.</p></div>
     <div className="echelle-ranking">{revealOrder.map(id=>{const p=room.players?.[id],r=e.responses[id];const exact=r?.intensity===r?.guessedIntensity;return <div key={id} className="echelle-row reveal">
       <span className="echelle-rank">{r?.intensity}</span>{p&&<AvatarDisplay player={p} size={34}/>}
       <span className="echelle-answer"><strong>{p?.name}</strong><small>avait le numéro {r?.intensity} · capitaine +{r?.attributionPoints||0} · {p?.name} +{r?.playerPoints||0}</small></span>
       <span className="echelle-placed">{exact?'✅ exact':`deviné ${r?.guessedIntensity}`}</span></div>;})}</div>
     <div className="card dark"><p className="font-black text-center mb-2">🏆 Classement</p><div className="echelle-ranking">{standings.map((p,i)=><div key={p.id} className="echelle-row"><span className="echelle-rank">{i+1}</span><AvatarDisplay player={p} size={34}/><span className="echelle-answer"><strong>{p.name}{p.id===player.id?' · toi':''}</strong></span><span className="echelle-placed">{room.scores?.[p.id]||0} pts</span></div>)}</div></div>
     {isHost&&<button className="btn btn-primary" onClick={onHostNext}><Icon3D name="play" size={22}/> {room.currentQ+1>=e.rounds?'Scores finaux':'Manche suivante'}</button>}
   </>}
   {error&&e.stage!=='briefing'&&<p className="err show" role="alert">{error}</p>}
   <JokerBar joker={joker}/>
   {isHost&&e.stage!=='reveal'&&<button className="btn btn-danger btn-sm w-full" onClick={onHostEnd}>Arrêter la partie</button>}
  </div></div>
 </div>;
};
