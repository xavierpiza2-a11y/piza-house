import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'fs'; import http from 'http'; import os from 'os'; import path from 'path';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-categories-'));
process.env.DATA_DIR = dataDir;
process.env.SESSION_SECRET = 'secret-test-categories-0123456789abcdef';
process.env.ADMIN_EMAIL = 'admin@exemple.com';
const q = (id:number) => ({ id, url:`https://www.deezer.com/track/${id}`, title:`Titre ${id}`, choices:[`Artiste ${id}`,'X','Y','Z'], answer:0 });
const pack = (id:string,title:string) => ({ id, ownerUid:'u_admin', title, gameType:'blindtest', categoryId:'blindtest:annees-80', count:20, savedAt:1, questions:Array.from({length:20},(_,i)=>q(id.charCodeAt(1)*100+i)) });
fs.writeFileSync(path.join(dataDir,'saved.json'), JSON.stringify({ p1:pack('p1','Mix A'), p2:pack('p2','Mix B') }));
fs.writeFileSync(path.join(dataDir,'rooms.json'), '{}');
fs.writeFileSync(path.join(dataDir, 'users.json'), JSON.stringify({
  u_admin: { uid: 'u_admin', name: 'Admin', email: 'admin@exemple.com', avatar: 'avatar_rockstar', xp: 0, stars: 0, unlockedAvatars: ['avatar_rockstar'], badges: [] },
  u_joueur: { uid: 'u_joueur', name: 'Joueur', email: 'joueur@exemple.com', avatar: 'avatar_rockstar', xp: 0, stars: 0, unlockedAvatars: ['avatar_rockstar'], badges: [] },
}));


const express = (await import('express')).default;
const { apiRouter } = await import('../src/server/routes');
const { signSessionToken } = await import('../src/server/auth');
const app = express(); app.use(express.json()); app.use('/api', apiRouter);
const server = app.listen(0); const base = `http://127.0.0.1:${(server.address() as any).port}`;
const adminToken = signSessionToken({uid:'u_admin',email:'admin@exemple.com',isAdmin:true}, process.env.SESSION_SECRET);
const userToken = signSessionToken({uid:'u_joueur',email:'joueur@exemple.com',isAdmin:false}, process.env.SESSION_SECRET);
afterAll(() => server.close());

function req(method:string, pathname:string, token?:string, body?:any, headers:any={}):Promise<{status:number,json:()=>Promise<any>}> {
  return new Promise((resolve,reject)=>{
    const data = body ? JSON.stringify(body) : undefined;
    const r = http.request(`${base}${pathname}`, {method, headers:{...(token?{Authorization:`Bearer ${token}`}:{}), ...(data?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(data)}:{}), ...headers}}, (res)=>{
      let b=''; res.on('data',c=>b+=c); res.on('end',()=>resolve({status:res.statusCode||0,json:async()=>JSON.parse(b)}));
    }); r.on('error',reject); if(data) r.write(data); r.end();
  });
}

describe('catégories et bibliothèque admin', () => {
  test('joueur: catégories visibles, bibliothèque et création refusées', async () => {
    const cats = await req('GET','/api/playlist-categories?gameType=blindtest');
    expect(cats.status).toBe(200);
    const list = await cats.json();
    expect(list).toHaveLength(14);
    expect(list.find((c:any)=>c.id==='blindtest:noel')).toMatchObject({ name: 'Noël', emoji: '🎄', playlistCount: 0 });
    expect(list.find((c:any)=>c.id==='blindtest:annees-80').playlistCount).toBe(2);
    expect((await req('GET','/api/saved?gameType=blindtest')).status).toBe(401);
    expect((await req('GET','/api/saved?gameType=blindtest',userToken)).status).toBe(403);
    expect((await req('POST','/api/saved',userToken,pack('p3','Interdit'))).status).toBe(403);
    expect((await req('POST','/api/playlist-categories',userToken,{gameType:'blindtest',name:'Interdite'})).status).toBe(403);
    expect((await req('DELETE','/api/saved/p1',userToken)).status).toBe(403);
  });
  test('admin: bibliothèque et CRUD catégories', async () => {
    const saved = await req('GET','/api/saved?gameType=blindtest',adminToken);
    expect(saved.status).toBe(200); expect(await saved.json()).toHaveLength(2);
    const created = await req('POST','/api/playlist-categories',adminToken,{gameType:'blindtest',name:'Test admin'});
    expect(created.status).toBe(200);
    const cat = await created.json();
    expect((await req('PUT',`/api/playlist-categories/${encodeURIComponent(cat.id)}`,adminToken,{name:'Test renommée'})).status).toBe(200);
    expect((await req('DELETE',`/api/playlist-categories/${encodeURIComponent(cat.id)}`,adminToken,{confirmName:'Test renommée'})).status).toBe(200);
  });
  test('admin: Noël gérable comme les autres, suppression non ressuscitée', async () => {
    const cats = await (await req('GET','/api/playlist-categories?gameType=bingo_defi')).json();
    expect(cats.find((c:any)=>c.id==='bingo_defi:noel')).toMatchObject({ name: 'Noël', emoji: '🎄' });
    expect((await req('PUT',`/api/playlist-categories/${encodeURIComponent('bingo_defi:noel')}`,adminToken,{name:'Noël en famille'})).status).toBe(200);
    expect((await req('DELETE',`/api/playlist-categories/${encodeURIComponent('bingo_defi:noel')}`,userToken)).status).toBe(403);
    expect((await req('DELETE',`/api/playlist-categories/${encodeURIComponent('bingo_defi:noel')}`,adminToken,{confirmName:'Noël en famille'})).status).toBe(200);
    const after = await (await req('GET','/api/playlist-categories?gameType=bingo_defi')).json();
    expect(after.some((c:any)=>c.id==='bingo_defi:noel')).toBe(false);
    expect(after).toHaveLength(13);
  });
  test('tirage catégorie puis reroll différent, nom visible', async () => {
    const room = { title:'Blind', gameType:'blindtest', categoryId:'blindtest:annees-80', hostPlays:true, hostId:'h1', questions:[], phase:'lobby', currentQ:0, players:{h1:{id:'h1',name:'Hôte',avatar:'x'}}, answers:{}, scores:{}, musicStartedAt:null, createdAt:Date.now() };
    const created = await req('POST','/api/rooms',undefined,{code:'CAT01',room});
    expect(created.status).toBe(200);
    const data = await created.json();
    expect(data.room.categoryName).toBe('Années 80');
    expect(['Mix A','Mix B']).toContain(data.room.playlistTitle);
    expect(data.room.questions).toHaveLength(20);
    const rerolled = await req('POST','/api/rooms/CAT01/reroll-playlist',undefined,undefined,{'x-host-token':data.hostToken});
    expect(rerolled.status).toBe(200);
    const room2 = await rerolled.json();
    expect(room2.playlistTitle).not.toBe(data.room.playlistTitle);
  });
});
