import { afterAll, describe, expect, test } from 'bun:test';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import {
  cleanEquippedCosmetics,
  cleanJokerInventory,
  cleanUnlockedCosmetics,
  SHOP_COSMETICS,
  SHOP_JOKERS,
} from '../src/lib/shop';
import { initBingoState, recordBingoTap, sanitizeRoomForClient } from '../src/server/game';
import type { Room } from '../src/types';

// Requêtes via http natif : un autre test remplace le fetch global.
function request(
  method: string,
  pathname: string,
  token?: string,
  body?: unknown,
  extraHeaders: Record<string, string> = {}
): Promise<{ status: number; json: () => Promise<any> }> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request(
      `${base}${pathname}`,
      {
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(payload ? { 'Content-Type': 'application/json' } : {}),
          ...extraHeaders,
        },
      },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () =>
          resolve({ status: res.statusCode || 0, json: async () => JSON.parse(data) })
        );
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

// Base temporaire isolée, avant tout import du serveur
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-shop-jokers-'));
process.env.DATA_DIR = dataDir;
process.env.SESSION_SECRET = 'secret-test-boutique';
process.env.ADMIN_EMAIL = 'admin@exemple.com';

const HOST_TOKEN = 'jeton-hote-test';
const hostHash = crypto.createHash('sha256').update(HOST_TOKEN).digest('hex');
const hostHeaders = { 'x-host-token': HOST_TOKEN };

function baseUser(uid: string, extra: Record<string, unknown> = {}) {
  return {
    uid,
    email: `${uid}@exemple.com`,
    name: uid,
    color: '#F5C518',
    avatar: 'avatar_rockstar',
    isAdmin: false,
    xp: 0,
    stars: 1000,
    unlockedAvatars: ['avatar_rockstar'],
    badges: [],
    stats: { games: 0, correct: 0, answered: 0, best: 0 },
    passwordHash: 'hash-illisible',
    ...extra,
  };
}

fs.writeFileSync(
  path.join(dataDir, 'users.json'),
  JSON.stringify({
    u_joueur: baseUser('u_joueur', {
      unlockedCosmetics: ['frame_neon'],
      equippedCosmetics: { frame: 'frame_neon' },
      jokers: { hint: 2, time: 2, second: 1, shield: 2, double: 2 },
    }),
    // Compte hérité sans aucun champ boutique : migration douce attendue
    u_autre: baseUser('u_autre', { stars: 30 }),
    u_noel: baseUser('u_noel', { stars: 5000 }),
    u_trois: baseUser('u_trois', {
      stars: 500,
      unlockedCosmetics: ['stamp_star'],
      equippedCosmetics: { stamp: 'stamp_star' },
      jokers: { hint: 1, time: 1, second: 1, shield: 1, double: 1 },
    }),
  })
);
fs.writeFileSync(path.join(dataDir, 'rooms.json'), JSON.stringify({}));

const express = (await import('express')).default;
const { apiRouter } = await import('../src/server/routes');
const { signSessionToken } = await import('../src/server/auth');

const app = express();
app.use(express.json());
app.use('/api', apiRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as any).port}`;

const tokenFor = (uid: string) =>
  signSessionToken({ uid, email: `${uid}@exemple.com`, isAdmin: false }, process.env.SESSION_SECRET!);
const joueurToken = tokenFor('u_joueur');
const autreToken = tokenFor('u_autre');
const troisToken = tokenFor('u_trois');
const noelToken = tokenFor('u_noel');

afterAll(() => server.close());

// ── Helpers salles ──
function writeRoom(code: string, room: any): void {
  const file = path.join(dataDir, 'rooms.json');
  const rooms = JSON.parse(fs.readFileSync(file, 'utf-8'));
  rooms[code] = room;
  fs.writeFileSync(file, JSON.stringify(rooms));
}
function readRoom(code: string): any {
  return JSON.parse(fs.readFileSync(path.join(dataDir, 'rooms.json'), 'utf-8'))[code];
}
function storedUser(uid: string): any {
  return JSON.parse(fs.readFileSync(path.join(dataDir, 'users.json'), 'utf-8'))[uid];
}

const blindQuestions = [2, 0, 1, 3, 2, 0].map((answer, i) => ({
  id: i + 1,
  url: `https://www.deezer.com/track/${2000 + i}`,
  title: `Titre ${i}`,
  choices: ['A', 'B', 'C', 'D'],
  answer,
}));

function player(uid: string, extra: Record<string, unknown> = {}) {
  return {
    id: 'u' + uid,
    name: uid,
    avatar: 'avatar_rockstar',
    uid,
    cosmetics: {},
    jokerUsed: null,
    ...extra,
  };
}

function blindRoom(partial: Record<string, unknown> = {}): any {
  return {
    title: 'Blind test',
    gameType: 'blindtest',
    hostPlays: true,
    hostId: 'uu_joueur',
    questions: blindQuestions,
    phase: 'music',
    currentQ: 0,
    players: {
      uu_joueur: player('u_joueur', { cosmetics: { frame: 'frame_neon' } }),
      uu_trois: player('u_trois'),
      p_guest: { id: 'p_guest', name: 'Invité', avatar: 'a', guest: true, cosmetics: {}, jokerUsed: null },
    },
    answers: {},
    scores: {},
    musicStartedAt: Date.now(),
    audioStartedRound: 0,
    createdAt: 1700000000000,
    jokersEnabled: true,
    hostTokenHash: hostHash,
    ...partial,
  };
}

function bingoRoom(partial: Record<string, unknown> = {}): any {
  const questions = Array.from({ length: 25 }, (_, i) => ({
    id: i,
    url: `https://www.deezer.com/track/${3000 + i}`,
    title: `Titre ${i}`,
    choices: [`Artiste ${i}`, 'Faux 1', 'Faux 2', 'Faux 3'],
    answer: 0,
  }));
  const room: any = {
    title: 'Bingo express',
    gameType: 'bingo_express',
    hostPlays: true,
    hostId: 'uu_joueur',
    questions,
    phase: 'music',
    currentQ: 0,
    players: {
      uu_joueur: player('u_joueur'),
      uu_trois: player('u_trois'),
    },
    answers: {},
    scores: {},
    musicStartedAt: Date.now(),
    audioStartedRound: 0,
    createdAt: 1700000000000,
    jokersEnabled: true,
    hostTokenHash: hostHash,
    ...partial,
  };
  initBingoState(room as Room);
  return room;
}

function originalRoom(partial: Record<string, unknown> = {}): any {
  const room: any = {
    title: 'Bingo original',
    gameType: 'bingo_original',
    hostPlays: true,
    hostId: 'uu_joueur',
    questions: Array.from({ length: 75 }, (_, i) => ({
      id: `draw-${i}`, url: '', title: '', choices: ['★', '★'], answer: 0,
    })),
    phase: 'lobby',
    currentQ: 0,
    players: {
      uu_joueur: player('u_joueur'),
      uu_trois: player('u_trois'),
    },
    answers: {},
    scores: {},
    musicStartedAt: null,
    createdAt: 1700000000000,
    jokersEnabled: true,
    hostTokenHash: hostHash,
    ...partial,
  };
  initBingoState(room as Room);
  return room;
}

const useJoker = (code: string, token: string | undefined, playerId: string, jokerId: string) =>
  request('POST', `/api/rooms/${code}/use-joker`, token, { playerId, jokerId });

describe('catalogue boutique', () => {
  test('cosmétiques et prix du contrat', () => {
    expect(SHOP_COSMETICS).toHaveLength(86);
    const prices = Object.fromEntries(SHOP_COSMETICS.map((c) => [c.id, c.price]));
    expect(prices).toEqual({
      frame_neon: 150, frame_gold: 250, frame_pizza: 350, frame_flames: 450, frame_rainbow: 600,
      title_blind_king: 200, title_bingo_queen: 300, title_golden_ear: 400,
      title_loto_terror: 550, title_piza_legend: 800,
      stamp_pizza: 100, stamp_star: 175, stamp_micro: 250, stamp_cat: 325, stamp_crown: 400,
      stamp_lotto: 250, stamp_clover: 300, stamp_lightning: 350,
      victory_pizza: 300, victory_stars: 500, victory_neon: 700,
      frame_noel_garland: 450, frame_noel_snow: 600,
      title_noel_king: 300, title_noel_queen: 400, title_noel_sleigh: 550,
      stamp_noel_tree: 250, stamp_noel_gift: 300, stamp_noel_snowflake: 350, stamp_noel_hat: 400,
      victory_noel: 700,
      frame_valentin_hearts: 450, frame_valentin_roses: 600,
      title_valentin_king: 300, title_valentin_queen: 400, title_valentin_terror: 550,
      stamp_valentin_heart: 250, stamp_valentin_rose: 300, stamp_valentin_cupidon: 350, stamp_valentin_letter: 400,
      victory_valentin: 700,
      frame_paques_eggs: 450, frame_paques_flowers: 600,
      title_paques_king: 300, title_paques_queen: 400, title_paques_terror: 550,
      stamp_paques_egg: 250, stamp_paques_chick: 300, stamp_paques_bunny: 350, stamp_paques_carrot: 400,
      victory_paques: 700,
      frame_halloween_webs: 450, frame_halloween_pumpkins: 600,
      title_halloween_king: 300, title_halloween_queen: 400, title_halloween_terror: 550,
      stamp_halloween_pumpkin: 250, stamp_halloween_ghost: 300, stamp_halloween_bat: 350, stamp_halloween_candy: 400,
      victory_halloween: 700,
      frame_ete_waves: 450, frame_ete_palms: 600,
      title_ete_king: 300, title_ete_queen: 400, title_ete_terror: 550,
      stamp_ete_sun: 250, stamp_ete_icecream: 300, stamp_ete_buoy: 350, stamp_ete_palm: 400,
      victory_ete: 700,
      frame_anniversaire_balloons: 450, frame_anniversaire_confetti: 600,
      title_anniversaire_king: 300, title_anniversaire_queen: 400, title_anniversaire_terror: 550,
      stamp_anniversaire_cake: 250, stamp_anniversaire_candle: 300, stamp_anniversaire_balloon: 350, stamp_anniversaire_gift: 400,
      victory_anniversaire: 700,
      frame_level10: 0, title_level10: 0, victory_level20: 0,
      frame_level30: 0, title_level30: 0,
    });
    const names = Object.fromEntries(SHOP_COSMETICS.map((c) => [c.id, c.name]));
    expect(names.title_noel_king).toBe('Roi de Noël');
    expect(names.title_noel_queen).toBe('Reine des neiges');
    expect(names.title_noel_sleigh).toBe('Terreur du traîneau');
    for (const kind of ['frame', 'title', 'stamp', 'victory']) {
      expect(SHOP_COSMETICS.some((c) => c.kind === kind)).toBe(true);
    }
    for (const item of SHOP_COSMETICS) {
      expect(item.name.length).toBeGreaterThan(0);
      expect(item.desc.length).toBeGreaterThan(0);
      expect(item.icon.length).toBeGreaterThan(0);
    }
  });

  test('jokers et prix du contrat', () => {
    expect(Object.fromEntries(SHOP_JOKERS.map((j) => [j.id, j.price]))).toEqual({
      hint: 40, time: 40, second: 50, shield: 60, double: 80,
      catchup: 60, regrid: 70, souvenir: 40, swap: 80, echelle_hint: 40, echelle_swap: 50, echelle_second: 70,
    });
  });

  test('nettoyage / migration', () => {
    expect(cleanUnlockedCosmetics(['frame_neon', 'invente', 'frame_neon', 42])).toEqual(['frame_neon']);
    expect(cleanUnlockedCosmetics(undefined)).toEqual([]);
    // Mauvais type d'emplacement et non possédé : retirés
    expect(cleanEquippedCosmetics({ frame: 'title_blind_king', title: 'title_blind_king' }, ['frame_neon']))
      .toEqual({});
    expect(cleanEquippedCosmetics({ frame: 'frame_neon' }, ['frame_neon'])).toEqual({ frame: 'frame_neon' });
    // Collection Noël : possédée du bon type conservée, sinon retirée
    expect(cleanUnlockedCosmetics(['stamp_noel_tree', 'victory_noel', 'stamp_noel_tree']))
      .toEqual(['stamp_noel_tree', 'victory_noel']);
    expect(cleanEquippedCosmetics(
      { frame: 'frame_noel_snow', stamp: 'stamp_noel_hat', title: 'title_noel_queen', victory: 'victory_noel' },
      ['frame_noel_snow', 'stamp_noel_hat', 'title_noel_queen', 'victory_noel']
    )).toEqual({ frame: 'frame_noel_snow', stamp: 'stamp_noel_hat', title: 'title_noel_queen', victory: 'victory_noel' });
    expect(cleanEquippedCosmetics({ frame: 'frame_noel_garland' }, [])).toEqual({});
    expect(cleanJokerInventory(undefined)).toEqual({ hint: 0, time: 0, second: 0, shield: 0, double: 0, catchup: 0, regrid: 0, souvenir: 0, swap: 0, echelle_hint: 0, echelle_swap: 0, echelle_second: 0 });
    expect(cleanJokerInventory({ hint: 2.9, time: -3, double: 'x' }))
      .toEqual({ hint: 2, time: 0, second: 0, shield: 0, double: 0, catchup: 0, regrid: 0, souvenir: 0, swap: 0, echelle_hint: 0, echelle_swap: 0, echelle_second: 0 });
  });
});

describe('profil et achats', () => {
  test('compte hérité migré : inventaire vide, aucun cosmétique', async () => {
    const me = await (await request('GET', '/api/auth/me', autreToken)).json();
    expect(me.user.unlockedCosmetics).toEqual([]);
    expect(me.user.equippedCosmetics).toEqual({});
    expect(me.user.jokers).toEqual({ hint: 0, time: 0, second: 0, shield: 0, double: 0, catchup: 0, regrid: 0, souvenir: 0, swap: 0, echelle_hint: 0, echelle_swap: 0, echelle_second: 0 });
  });

  test('le client ne peut pas s’attribuer cosmétiques/jokers via le profil', async () => {
    const res = await request('PUT', '/api/users/u_joueur', joueurToken, {
      stars: 99999,
      unlockedCosmetics: ['frame_rainbow', 'title_piza_legend'],
      equippedCosmetics: { frame: 'frame_rainbow' },
      jokers: { hint: 99, time: 99, second: 99, shield: 99, double: 99 },
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.stars).toBe(1000);
    expect(data.unlockedCosmetics).toEqual(['frame_neon']);
    expect(data.equippedCosmetics).toEqual({ frame: 'frame_neon' });
    expect(data.jokers).toEqual({ hint: 2, time: 2, second: 1, shield: 2, double: 2, catchup: 0, regrid: 0, souvenir: 0, swap: 0, echelle_hint: 0, echelle_swap: 0, echelle_second: 0 });
  });

  test('achat cosmétique : étoiles déduites, possédé, équipé, badge', async () => {
    const res = await request('POST', '/api/users/u_joueur/buy-cosmetic', joueurToken, { itemId: 'frame_gold' });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.purchased).toBe(true);
    expect(data.profile.stars).toBe(750);
    expect(data.profile.unlockedCosmetics).toContain('frame_gold');
    expect(data.profile.equippedCosmetics.frame).toBe('frame_gold');
    expect(data.profile.badges).not.toContain('shopaholic'); // seuil durci : 3 achats
  });

  test('double achat, solde insuffisant, inconnu, autre compte, invité : refus', async () => {
    const again = await request('POST', '/api/users/u_joueur/buy-cosmetic', joueurToken, { itemId: 'frame_gold' });
    expect(again.status).toBe(409);
    const poor = await request('POST', '/api/users/u_joueur/buy-cosmetic', joueurToken, { itemId: 'title_piza_legend' });
    expect(poor.status).toBe(400);
    const unknown = await request('POST', '/api/users/u_joueur/buy-cosmetic', joueurToken, { itemId: 'frame_invente' });
    expect(unknown.status).toBe(400);
    const other = await request('POST', '/api/users/u_autre/buy-cosmetic', joueurToken, { itemId: 'stamp_pizza' });
    expect(other.status).toBe(403);
    const guest = await request('POST', '/api/users/u_joueur/buy-cosmetic', undefined, { itemId: 'stamp_pizza' });
    expect(guest.status).toBe(401);
    expect(storedUser('u_joueur').stars).toBe(750);
  });

  test('équipement : non possédé et mauvais emplacement refusés, déséquiper OK', async () => {
    const notOwned = await request('POST', '/api/users/u_joueur/equip-cosmetic', joueurToken, {
      kind: 'stamp', itemId: 'stamp_crown',
    });
    expect(notOwned.status).toBe(403);
    const wrongKind = await request('POST', '/api/users/u_joueur/equip-cosmetic', joueurToken, {
      kind: 'title', itemId: 'frame_gold',
    });
    expect(wrongKind.status).toBe(400);
    const unequip = await request('POST', '/api/users/u_joueur/equip-cosmetic', joueurToken, {
      kind: 'frame', itemId: null,
    });
    expect(unequip.status).toBe(200);
    expect((await unequip.json()).profile.equippedCosmetics.frame).toBeUndefined();
    const equip = await request('POST', '/api/users/u_joueur/equip-cosmetic', joueurToken, {
      kind: 'frame', itemId: 'frame_gold',
    });
    expect(equip.status).toBe(200);
    expect((await equip.json()).profile.equippedCosmetics.frame).toBe('frame_gold');
  });

  test('achat joker : prix catalogue, inventaire +1', async () => {
    const res = await request('POST', '/api/users/u_joueur/buy-joker', joueurToken, { jokerId: 'hint' });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.profile.stars).toBe(710);
    expect(data.profile.jokers.hint).toBe(3);
    const poor = await request('POST', '/api/users/u_autre/buy-joker', autreToken, { jokerId: 'double' });
    expect(poor.status).toBe(400);
    expect(storedUser('u_autre').stars).toBe(30);
  });

  test('nouveaux objets 3D : tampon acheté/équipé et avatar série soirée', async () => {
    const stamp = await request('POST', '/api/users/u_trois/buy-cosmetic', troisToken, { itemId: 'stamp_lotto' });
    // u_trois aura 350 étoiles après les achats simultanés ci-dessous si
    // l'ordre change ; ici il en a 500, le tampon à 250 passe.
    expect(stamp.status).toBe(200);
    const stampData = await stamp.json();
    expect(stampData.profile.equippedCosmetics.stamp).toBe('stamp_lotto');
    expect(stampData.profile.unlockedCosmetics).toContain('stamp_lotto');

    const avatar = await request('POST', '/api/users/u_joueur/buy-avatar', joueurToken, { avatarId: 'avatar_frog_singer' });
    expect(avatar.status).toBe(200);
    const avatarData = await avatar.json();
    expect(avatarData.profile.avatar).toBe('avatar_frog_singer');
    expect(avatarData.profile.unlockedAvatars).toContain('avatar_frog_singer');
    expect(avatarData.profile.stars).toBe(360);
  });

  test('collection Noël : achats, équipement, aucun double achat, invité refusé', async () => {
    const avatar = await request('POST', '/api/users/u_noel/buy-avatar', noelToken, { avatarId: 'avatar_noel_chat' });
    expect(avatar.status).toBe(200);
    const avatarData = await avatar.json();
    expect(avatarData.purchased).toBe(true);
    expect(avatarData.profile.avatar).toBe('avatar_noel_chat');
    expect(avatarData.profile.unlockedAvatars).toContain('avatar_noel_chat');
    expect(avatarData.profile.stars).toBe(4650);
    // Re-achat avatar déjà possédé : équipé, aucun débit
    const avatarAgain = await request('POST', '/api/users/u_noel/buy-avatar', noelToken, { avatarId: 'avatar_noel_chat' });
    expect(avatarAgain.status).toBe(200);
    const againData = await avatarAgain.json();
    expect(againData.purchased).toBe(false);
    expect(againData.profile.stars).toBe(4650);
    expect(againData.profile.unlockedAvatars.filter((a: string) => a === 'avatar_noel_chat')).toHaveLength(1);

    for (const [itemId, price] of [
      ['frame_noel_garland', 450], ['stamp_noel_tree', 250],
      ['title_noel_king', 300], ['victory_noel', 700],
    ] as const) {
      const before = storedUser('u_noel').stars;
      const res = await request('POST', '/api/users/u_noel/buy-cosmetic', noelToken, { itemId });
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.profile.stars).toBe(before - price);
      expect(data.profile.unlockedCosmetics).toContain(itemId);
      // Achat = équipé immédiatement sur son emplacement
      const kind = itemId.split('_')[0];
      expect(data.profile.equippedCosmetics[kind]).toBe(itemId);
      // Double achat cosmétique refusé, aucun débit
      const dup = await request('POST', '/api/users/u_noel/buy-cosmetic', noelToken, { itemId });
      expect(dup.status).toBe(409);
      expect(storedUser('u_noel').stars).toBe(before - price);
    }
    // Invité (sans compte) : ni avatar ni cosmétique Noël, défaut conservé
    expect((await request('POST', '/api/users/u_noel/buy-avatar', undefined, { avatarId: 'avatar_noel_renne' })).status).toBe(401);
    expect((await request('POST', '/api/users/u_noel/buy-cosmetic', undefined, { itemId: 'stamp_noel_gift' })).status).toBe(401);
    // Équipement d'un Noël non possédé refusé
    expect((await request('POST', '/api/users/u_noel/equip-cosmetic', noelToken, {
      kind: 'stamp', itemId: 'stamp_noel_gift',
    })).status).toBe(403);
  });

  test('classement : cosmétiques équipés, ni inventaire ni étoiles', async () => {
    const board = await (await request('GET', '/api/leaderboard')).json();
    const entry = board.find((u: any) => u.uid === 'u_joueur');
    expect(entry.equippedCosmetics).toEqual({ frame: 'frame_gold' });
    expect(entry.jokers).toBeUndefined();
    expect(entry.stars).toBeUndefined();
    expect(entry.email).toBeUndefined();
  });

  test('achats simultanés du même article : un seul passe', async () => {
    const [a, b] = await Promise.all([
      request('POST', '/api/users/u_trois/buy-cosmetic', troisToken, { itemId: 'frame_neon' }),
      request('POST', '/api/users/u_trois/buy-cosmetic', troisToken, { itemId: 'frame_neon' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(storedUser('u_trois').stars).toBe(100);
  });

  test('équipement met à jour l’instantané dans les salles actives', async () => {
    writeRoom('SNAP1', blindRoom({ phase: 'lobby', musicStartedAt: null }));
    const res = await request('POST', '/api/users/u_trois/equip-cosmetic', troisToken, {
      kind: 'stamp', itemId: null,
    });
    expect(res.status).toBe(200);
    const room = await (await request('GET', '/api/rooms/SNAP1')).json();
    expect(room.players.uu_trois.cosmetics).toEqual({ frame: 'frame_neon' });
    await request('POST', '/api/users/u_trois/equip-cosmetic', troisToken, {
      kind: 'stamp', itemId: 'stamp_star',
    });
    const room2 = await (await request('GET', '/api/rooms/SNAP1')).json();
    expect(room2.players.uu_trois.cosmetics).toEqual({ frame: 'frame_neon', stamp: 'stamp_star' });
  });
});

describe('création et join', () => {
  test('création : jokersEnabled respecté, usurpation et faux cosmétiques nettoyés', async () => {
    const room = originalRoom({ phase: 'lobby' });
    room.jokersEnabled = false;
    room.players = {
      uu_joueur: { id: 'uu_joueur', name: 'Joueur', avatar: 'a', cosmetics: { frame: 'frame_rainbow' }, jokerUsed: 'double' },
      uu_autre: { id: 'uu_autre', name: 'Usurpateur', avatar: 'a', uid: 'u_autre', cosmetics: { frame: 'frame_gold' } },
      p_guest: { id: 'p_guest', name: 'Invité', avatar: 'a', guest: true, uid: 'u_joueur', cosmetics: { title: 'title_piza_legend' } },
    };
    room.shopInternal = { players: { uu_joueur: { doubleArmed: true } } };
    const res = await request('POST', '/api/rooms', joueurToken, { code: 'CREA1', room });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.room.jokersEnabled).toBe(false);
    expect(data.room.shopInternal).toBeUndefined();
    // Hôte authentifié : liaison + instantané depuis le compte
    expect(data.room.players.uu_joueur.uid).toBe('u_joueur');
    expect(data.room.players.uu_joueur.cosmetics).toEqual({ frame: 'frame_gold' });
    expect(data.room.players.uu_joueur.jokerUsed).toBeNull();
    // Usurpé / invité : aucun uid, aucun cosmétique
    expect(data.room.players.uu_autre.uid).toBeUndefined();
    expect(data.room.players.uu_autre.cosmetics).toEqual({});
    expect(data.room.players.uu_autre.guest).toBe(true);
    expect(data.room.players.p_guest.uid).toBeUndefined();
    expect(data.room.players.p_guest.cosmetics).toEqual({});
  });

  test('création sans option : jokers activés par défaut', async () => {
    const room = originalRoom({ phase: 'lobby' });
    delete room.jokersEnabled;
    const res = await request('POST', '/api/rooms', joueurToken, { code: 'CREA2', room });
    expect(res.status).toBe(200);
    expect((await res.json()).room.jokersEnabled).toBe(true);
  });

  test('join : invité nettoyé, usurpation refusée, compte lié avec instantané', async () => {
    writeRoom('JOIN1', blindRoom({ phase: 'lobby', musicStartedAt: null, players: {} }));
    const guest = await request('POST', '/api/rooms/JOIN1/join', undefined, {
      id: 'p_nouveau', name: 'Invité', avatar: 'a', guest: true,
      uid: 'u_joueur', cosmetics: { frame: 'frame_rainbow' }, jokerUsed: 'double',
    });
    expect(guest.status).toBe(200);
    const guestRoom = await guest.json();
    expect(guestRoom.players.p_nouveau.uid).toBeUndefined();
    expect(guestRoom.players.p_nouveau.cosmetics).toEqual({});
    expect(guestRoom.players.p_nouveau.jokerUsed).toBeNull();

    const impersonate = await request('POST', '/api/rooms/JOIN1/join', undefined, {
      id: 'uu_autre', name: 'Usurpateur', avatar: 'a',
    });
    expect(impersonate.status).toBe(403);

    const authed = await request('POST', '/api/rooms/JOIN1/join', joueurToken, {
      id: 'uu_joueur', name: 'Joueur', avatar: 'a', cosmetics: { frame: 'frame_rainbow' },
    });
    expect(authed.status).toBe(200);
    const authedRoom = await authed.json();
    expect(authedRoom.players.uu_joueur.uid).toBe('u_joueur');
    expect(authedRoom.players.uu_joueur.cosmetics).toEqual({ frame: 'frame_gold' });
    expect(authedRoom.players.uu_joueur.guest).toBe(false);
  });
});

describe('réglage hôte des jokers', () => {
  test('lobby seulement, jeton hôte requis, désactivation effective', async () => {
    writeRoom('HOST1', blindRoom({ phase: 'lobby', musicStartedAt: null }));
    const noToken = await request('POST', '/api/rooms/HOST1/jokers-enabled', undefined, { enabled: false });
    expect(noToken.status).toBe(403);
    const off = await request('POST', '/api/rooms/HOST1/jokers-enabled', undefined, { enabled: false }, hostHeaders);
    expect(off.status).toBe(200);
    expect((await off.json()).jokersEnabled).toBe(false);

    const refused = await useJoker('HOST1', joueurToken, 'uu_joueur', 'double');
    expect(refused.status).toBe(409);
    expect((await refused.json()).error).toContain('désactivés');

    const on = await request('POST', '/api/rooms/HOST1/jokers-enabled', undefined, { enabled: true }, hostHeaders);
    expect(on.status).toBe(200);

    const room = readRoom('HOST1');
    room.phase = 'music';
    room.musicStartedAt = Date.now();
    writeRoom('HOST1', room);
    const tooLate = await request('POST', '/api/rooms/HOST1/jokers-enabled', undefined, { enabled: false }, hostHeaders);
    expect(tooLate.status).toBe(409);
  });
});

describe('joker indice', () => {
  test('élimine une mauvaise réponse, privé, consommé, types différents autorisés', async () => {
    writeRoom('HINT1', blindRoom());
    const before = storedUser('u_joueur').jokers.hint;
    const res = await useJoker('HINT1', joueurToken, 'uu_joueur', 'hint');
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.hintEliminated).not.toBe(blindQuestions[0].answer);
    expect(data.hintEliminated).toBeGreaterThanOrEqual(0);
    expect(storedUser('u_joueur').jokers.hint).toBe(before - 1);

    // La salle diffusée ne contient ni l'indice ni l'état privé
    const room = await (await request('GET', '/api/rooms/HINT1')).json();
    expect(JSON.stringify(room)).not.toContain('hintEliminated');
    expect(room.shopInternal).toBeUndefined();
    expect(room.players.uu_joueur.jokerUsed).toBe('hint');
    expect(room.players.uu_joueur.jokerState).toEqual({ hintRound: 0 });

    // Reconnexion : l'état privé redonne l'indice de la manche courante
    const state = await (await request(
      'GET', '/api/rooms/HINT1/my-joker-state?playerId=uu_joueur', joueurToken
    )).json();
    expect(state.jokerUsed).toBe('hint');
    expect(state.hintEliminated).toBe(data.hintEliminated);
    expect(state.jokers.hint).toBe(before - 1);

    // Un deuxième type différent est autorisé, le même type est refusé
    // sans nouvelle consommation de stock.
    const timeBefore = storedUser('u_joueur').jokers.time;
    const second = await useJoker('HINT1', joueurToken, 'uu_joueur', 'time');
    expect(second.status).toBe(200);
    expect((await second.json()).jokersUsed).toEqual(['hint', 'time']);
    expect(storedUser('u_joueur').jokers.time).toBe(timeBefore - 1);
    const hintBeforeRetry = storedUser('u_joueur').jokers.hint;
    const retry = await useJoker('HINT1', joueurToken, 'uu_joueur', 'hint');
    expect(retry.status).toBe(409);
    expect((await retry.json()).error).toContain('déjà été utilisé');
    expect(storedUser('u_joueur').jokers.hint).toBe(hintBeforeRetry);

    // Rejoin : le joker utilisé reste utilisé
    await request('POST', '/api/rooms/HINT1/join', joueurToken, { id: 'uu_joueur', name: 'Joueur', avatar: 'a' });
    const afterRejoin = await (await request('GET', '/api/rooms/HINT1')).json();
    expect(afterRejoin.players.uu_joueur.jokersUsed).toEqual(['hint', 'time']);
    expect(afterRejoin.players.uu_joueur.jokerUsed).toBe('time');
  });

  test('invité et usurpation refusés', async () => {
    writeRoom('HINT2', blindRoom());
    expect((await useJoker('HINT2', undefined, 'p_guest', 'hint')).status).toBe(401);
    expect((await useJoker('HINT2', autreToken, 'uu_joueur', 'hint')).status).toBe(403);
    expect((await useJoker('HINT2', joueurToken, 'p_guest', 'hint')).status).toBe(403);
    const state = await request('GET', '/api/rooms/HINT2/my-joker-state?playerId=uu_joueur', autreToken);
    expect(state.status).toBe(403);
  });

  test('sanitizeRoom retire indice, état privé et marqueurs', () => {
    const room = blindRoom();
    room.players.uu_joueur.jokerUsed = 'hint';
    room.players.uu_joueur.jokerState = { hintRound: 0, hintEliminated: 1 };
    room.shopInternal = { players: { uu_joueur: { hintRound: 0, hintEliminated: 1 } } };
    room.rewardsApplied = { u_joueur: true };
    const safe: any = sanitizeRoomForClient(room);
    expect(JSON.stringify(safe)).not.toContain('hintEliminated');
    expect(safe.shopInternal).toBeUndefined();
    expect(safe.rewardsApplied).toBeUndefined();
    expect(safe.jokersEnabled).toBe(true);
  });
});

describe('joker temps', () => {
  test('extension acceptée après la deadline normale, révélation différée puis appliquée', async () => {
    const startedAt = Date.now() - 14000; // deadline normale dans ~1 s
    writeRoom('TIME1', blindRoom({ musicStartedAt: startedAt }));
    const before = storedUser('u_joueur').jokers.time;
    const res = await useJoker('TIME1', joueurToken, 'uu_joueur', 'time');
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.timeBonusUntil).toBe(startedAt + 20000);
    expect(storedUser('u_joueur').jokers.time).toBe(before - 1);

    // L'hôte révèle pendant l'extension : différé, manche toujours en cours
    const reveal = await request('PUT', '/api/rooms/TIME1', undefined, { phase: 'reveal' }, hostHeaders);
    expect(reveal.status).toBe(200);
    expect((await reveal.json()).phase).toBe('music');

    // On avance l'horloge de manche au-delà de la deadline normale + grâce :
    // la réponse du joueur en extension reste acceptée, points sur durée étendue.
    const room = readRoom('TIME1');
    room.musicStartedAt = Date.now() - 18000;
    writeRoom('TIME1', room);
    const answer = await request('POST', '/api/rooms/TIME1/answer', joueurToken, {
      playerId: 'uu_joueur', round: 0, choice: blindQuestions[0].answer,
    });
    expect(answer.status).toBe(200);
    const answerData = await answer.json();
    // Aucun point divulgué avant révélation ; calcul interne vérifié en base.
    expect(answerData.points).toBeUndefined();
    const storedPoints = readRoom('TIME1').answers[0].uu_joueur.points;
    // 18 s écoulées sur 20 s étendues : base 100, pas de points négatifs
    expect(storedPoints).toBeGreaterThan(0);
    expect(storedPoints).toBeLessThanOrEqual(150);

    // La révélation différée part dès la réponse
    let phase = '';
    for (let i = 0; i < 20 && phase !== 'reveal'; i++) {
      phase = (await (await request('GET', '/api/rooms/TIME1')).json()).phase;
      if (phase !== 'reveal') await new Promise((r) => setTimeout(r, 50));
    }
    expect(phase).toBe('reveal');
  });

  test('refusé après avoir répondu', async () => {
    const room = blindRoom();
    room.answers = { 0: { uu_joueur: { choice: 0, points: 0, time: 1, ts: Date.now() } } };
    writeRoom('TIME2', room);
    const before = storedUser('u_joueur').jokers.time;
    expect((await useJoker('TIME2', joueurToken, 'uu_joueur', 'time')).status).toBe(409);
    expect(storedUser('u_joueur').jokers.time).toBe(before);
  });

  test('tap bingo accepté pendant l’extension, refusé sans', () => {
    const room = bingoRoom();
    const startedAt = Date.now() - 34000; // bingo 30 s + grâce 2 s dépassés
    room.musicStartedAt = startedAt;
    room.players.uu_joueur.jokerUsed = 'time';
    room.players.uu_joueur.jokerState = { timeRound: 0, timeBonusUntil: startedAt + 35000 };
    const cellId = room.bingo.grids.uu_joueur[0].id;
    expect(recordBingoTap(room as Room, 'uu_joueur', cellId, Date.now())).toEqual({ ok: true });

    const room2 = bingoRoom();
    room2.musicStartedAt = startedAt;
    const late = recordBingoTap(room2 as Room, 'uu_joueur', room2.bingo.grids.uu_joueur[0].id, Date.now());
    expect('error' in late).toBe(true);
  });
});

describe('joker seconde chance', () => {
  test('après tentative : le second tap remplace, le troisième est refusé', async () => {
    const room = bingoRoom();
    const grid = room.bingo.grids.uu_joueur;
    const mapping = room.bingoInternal.cellQuestion.uu_joueur;
    const correctCell = grid[0];
    room.currentQ = mapping[correctCell.id];
    room.audioStartedRound = room.currentQ;
    const wrongCell = grid.find((c: any) => mapping[c.id] !== room.currentQ);
    writeRoom('SEC1', room);

    const tap1 = await request('POST', '/api/rooms/SEC1/bingo-tap', joueurToken, {
      playerId: 'uu_joueur', round: room.currentQ, cellId: wrongCell.id,
    });
    expect(tap1.status).toBe(200);
    const before = storedUser('u_joueur').jokers.second;
    expect((await useJoker('SEC1', joueurToken, 'uu_joueur', 'second')).status).toBe(200);
    expect(storedUser('u_joueur').jokers.second).toBe(before - 1);

    const tap2 = await request('POST', '/api/rooms/SEC1/bingo-tap', joueurToken, {
      playerId: 'uu_joueur', round: room.currentQ, cellId: correctCell.id,
    });
    expect(tap2.status).toBe(200);
    expect((await tap2.json()).secondChanceUsed).toBe(true);
    expect(readRoom('SEC1').bingo.attempts[String(room.currentQ)].uu_joueur.cellId).toBe(correctCell.id);

    const tap3 = await request('POST', '/api/rooms/SEC1/bingo-tap', joueurToken, {
      playerId: 'uu_joueur', round: room.currentQ, cellId: null,
    });
    expect(tap3.status).toBe(409);

    // Révélation : tentative finale correcte, tamponnée
    await request('PUT', '/api/rooms/SEC1', undefined, { phase: 'reveal' }, hostHeaders);
    const after = await (await request('GET', '/api/rooms/SEC1')).json();
    const attempt = after.bingo.attempts[String(room.currentQ)].uu_joueur;
    expect(attempt.correct).toBe(true);
    expect(after.bingo.grids.uu_joueur.find((c: any) => c.id === correctCell.id).stamped).toBe(true);
  });

  test('avant tentative : première tentative normale puis changement autorisé', async () => {
    const room = bingoRoom();
    const grid = room.bingo.grids.uu_trois;
    const mapping = room.bingoInternal.cellQuestion.uu_trois;
    room.currentQ = mapping[grid[0].id];
    room.audioStartedRound = room.currentQ;
    const wrongCell = grid.find((c: any) => mapping[c.id] !== room.currentQ);
    writeRoom('SEC2', room);

    expect((await useJoker('SEC2', troisToken, 'uu_trois', 'second')).status).toBe(200);
    const tap1 = await request('POST', '/api/rooms/SEC2/bingo-tap', troisToken, {
      playerId: 'uu_trois', round: room.currentQ, cellId: wrongCell.id,
    });
    expect(tap1.status).toBe(200);
    expect((await tap1.json()).secondChanceUsed).toBeUndefined();
    const tap2 = await request('POST', '/api/rooms/SEC2/bingo-tap', troisToken, {
      playerId: 'uu_trois', round: room.currentQ, cellId: null,
    });
    expect(tap2.status).toBe(200);
    expect((await tap2.json()).secondChanceUsed).toBe(true);
    expect(readRoom('SEC2').bingo.attempts[String(room.currentQ)].uu_trois.cellId).toBeNull();
  });
});

describe('joker bouclier', () => {
  test('blind : série préservée une fois, manche à 0, pas de fuite avant révélation', async () => {
    const room = blindRoom({ currentQ: 3, audioStartedRound: 3 });
    room.answers = {
      0: { uu_joueur: { choice: 2, points: 500, time: 5, ts: 1 } },
      1: { uu_joueur: { choice: 0, points: 500, time: 5, ts: 2 } },
      2: { uu_joueur: { choice: 1, points: 500, time: 5, ts: 3 } },
    };
    room.scores = { uu_joueur: 1500 };
    writeRoom('SHLD1', room);
    const before = storedUser('u_joueur').jokers.shield;
    expect((await useJoker('SHLD1', joueurToken, 'uu_joueur', 'shield')).status).toBe(200);
    expect(storedUser('u_joueur').jokers.shield).toBe(before - 1);

    // Mauvaise réponse manche 3 (bonne = 3)
    const answer = await request('POST', '/api/rooms/SHLD1/answer', joueurToken, {
      playerId: 'uu_joueur', round: 3, choice: 0,
    });
    expect(answer.status).toBe(200);
    expect((await answer.json()).points).toBeUndefined();
    expect(readRoom('SHLD1').answers[3].uu_joueur.points).toBe(0);

    // Avant révélation, shieldRound ne fuit pas (il révélerait l'erreur)
    const during = await (await request('GET', '/api/rooms/SHLD1')).json();
    expect(during.players.uu_joueur.jokerState?.shieldRound).toBeUndefined();

    await request('PUT', '/api/rooms/SHLD1', undefined, { phase: 'reveal' }, hostHeaders);
    const revealed = await (await request('GET', '/api/rooms/SHLD1')).json();
    expect(revealed.players.uu_joueur.jokerState.shieldRound).toBe(3);

    // Manche suivante : série de 3 toujours vivante, points doublés
    await request('PUT', '/api/rooms/SHLD1', undefined, { phase: 'music', currentQ: 4 }, hostHeaders);
    // Signal audio de l'hôte : le compteur démarre
    await request('POST', '/api/rooms/SHLD1/audio-started', undefined, { round: 4 }, hostHeaders);
    const next = await request('POST', '/api/rooms/SHLD1/answer', joueurToken, {
      playerId: 'uu_joueur', round: 4, choice: blindQuestions[4].answer,
    });
    expect(next.status).toBe(200);
    expect((await next.json()).points).toBeUndefined();
    expect(readRoom('SHLD1').answers[4].uu_joueur.points).toBeGreaterThan(1500);
  });

  test('bingo : tentative incorrecte protégée à la révélation, 0 point', async () => {
    const room = bingoRoom();
    const grid = room.bingo.grids.uu_joueur;
    const mapping = room.bingoInternal.cellQuestion.uu_joueur;
    room.currentQ = mapping[grid[0].id];
    room.audioStartedRound = room.currentQ;
    const wrongCell = grid.find((c: any) => mapping[c.id] !== room.currentQ);
    writeRoom('SHLD2', room);

    expect((await useJoker('SHLD2', joueurToken, 'uu_joueur', 'shield')).status).toBe(200);
    await request('POST', '/api/rooms/SHLD2/bingo-tap', joueurToken, {
      playerId: 'uu_joueur', round: room.currentQ, cellId: wrongCell.id,
    });
    const during = await (await request('GET', '/api/rooms/SHLD2')).json();
    expect(during.players.uu_joueur.jokerState?.shieldRound).toBeUndefined();

    await request('PUT', '/api/rooms/SHLD2', undefined, { phase: 'reveal' }, hostHeaders);
    const after = await (await request('GET', '/api/rooms/SHLD2')).json();
    expect(after.players.uu_joueur.jokerState.shieldRound).toBe(room.currentQ);
    const attempt = after.bingo.attempts[String(room.currentQ)].uu_joueur;
    expect(attempt.correct).toBe(false);
    expect(attempt.points).toBe(0);
  });

  test('série finale : le bouclier compte pour les badges/étoiles de série', async () => {
    const room = blindRoom({ phase: 'scores', currentQ: 3, musicStartedAt: null });
    room.players = { uu_joueur: player('u_joueur', { jokerUsed: 'shield', jokerState: { shieldRound: 2 } }) };
    room.answers = {
      0: { uu_joueur: { choice: 2, points: 100, time: 10, ts: 1 } },
      1: { uu_joueur: { choice: 0, points: 100, time: 10, ts: 2 } },
      2: { uu_joueur: { choice: 0, points: 0, time: 10, ts: 3 } }, // mauvaise, protégée
      3: { uu_joueur: { choice: 3, points: 100, time: 10, ts: 4 } },
    };
    room.scores = { uu_joueur: 300 };
    room.players.p2 = { id: 'p2', name: 'Deux', guest: true };
    room.players.p3 = { id: 'p3', name: 'Trois', guest: true };
    room.finish = { reason: 'natural', completed: true, progress: 6, total: 6, unit: 'rounds', finishedAt: 1 };
    room.shopInternal = { players: { uu_joueur: { uid: 'u_joueur', shieldProtectedRound: 2 } } };
    writeRoom('SHLD3', room);
    const res = await request('POST', '/api/rooms/SHLD3/award', joueurToken, {});
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.awarded).toBe(true);
    // 1er = 30 étoiles + série de 3 préservée = 8
    expect(data.earnedStars).toBe(38);
    expect(data.profile.stats.bestStreak).toBeGreaterThanOrEqual(3);
    expect(data.profile.badges).not.toContain('streak_3');
    expect(data.profile.badges).not.toContain('perfect_game');
  });
});

describe('joker double et Bingo Original', () => {
  test('Original : seul le double est utilisable, armé sans consommer', async () => {
    writeRoom('ORIG1', originalRoom());
    for (const jokerId of ['hint', 'time', 'second', 'shield']) {
      const res = await useJoker('ORIG1', troisToken, 'uu_trois', jokerId);
      expect(res.status).toBe(400);
      expect((await res.json()).error).toContain('Bingo Original');
    }
    const before = storedUser('u_joueur').jokers.double;
    const res = await useJoker('ORIG1', joueurToken, 'uu_joueur', 'double');
    expect(res.status).toBe(200);
    // Armé sans consommer : partie abandonnée = joker conservé
    expect(storedUser('u_joueur').jokers.double).toBe(before);
    const state = await (await request(
      'GET', '/api/rooms/ORIG1/my-joker-state?playerId=uu_joueur', joueurToken
    )).json();
    expect(state.doubleArmed).toBe(true);
    expect(state.jokerUsed).toBe('double');
    // Étoiles doublées une seule fois : même type refusé ensuite
    expect((await useJoker('ORIG1', joueurToken, 'uu_joueur', 'double')).status).toBe(409);
  });

  test('double : étoiles doublées une fois à l’attribution, consommé alors seulement', async () => {
    const room = blindRoom({ phase: 'scores', currentQ: 1, musicStartedAt: null });
    room.players = {
      uu_joueur: player('u_joueur', { jokerUsed: 'double', jokerState: { doubleArmed: true } }),
      p2: { id: 'p2', name: 'Deux', guest: true },
      p3: { id: 'p3', name: 'Trois', guest: true },
    };
    room.finish = { reason: 'natural', completed: true, progress: 6, total: 6, unit: 'rounds', finishedAt: 1 };
    room.answers = {
      0: { uu_joueur: { choice: 2, points: 100, time: 10, ts: 1 } },
      1: { uu_joueur: { choice: 0, points: 100, time: 10, ts: 2 } },
    };
    room.scores = { uu_joueur: 200 };
    room.shopInternal = { players: { uu_joueur: { uid: 'u_joueur', doubleArmed: true } } };
    writeRoom('DBL1', room);

    const starsBefore = storedUser('u_joueur').stars;
    const doubleBefore = storedUser('u_joueur').jokers.double;
    const res = await request('POST', '/api/rooms/DBL1/award', joueurToken, {});
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.awarded).toBe(true);
    expect(data.doubleApplied).toBe(true);
    expect(data.earnedStars).toBe(60); // 30 (1er) doublées
    expect(data.profile.stars).toBe(starsBefore + 60);
    expect(data.profile.jokers.double).toBe(doubleBefore - 1);

    // Double finalize / reconnexion : rien de plus, inventaire inchangé
    const again = await request('POST', '/api/rooms/DBL1/award', joueurToken, {});
    const againData = await again.json();
    expect(againData.awarded).toBe(false);
    expect(againData.earnedStars).toBe(0);
    expect(storedUser('u_joueur').jokers.double).toBe(doubleBefore - 1);
    expect(storedUser('u_joueur').stars).toBe(starsBefore + 60);

    const stored = readRoom('DBL1');
    expect(stored.rewardsApplied.u_joueur).toBe(true);
    const safe = await (await request('GET', '/api/rooms/DBL1')).json();
    expect(safe.rewardsApplied).toBeUndefined();
    expect(safe.shopInternal).toBeUndefined();
  });

  test('double clic simultané : une seule activation', async () => {
    writeRoom('DBL2', blindRoom({ phase: 'lobby', musicStartedAt: null }));
    const [a, b] = await Promise.all([
      useJoker('DBL2', troisToken, 'uu_trois', 'double'),
      useJoker('DBL2', troisToken, 'uu_trois', 'double'),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
  });

  test('même joker dans deux parties simultanées : une seule consommation', async () => {
    writeRoom('RACE1', blindRoom());
    writeRoom('RACE2', blindRoom());
    // u_trois n'a qu'un indice en stock
    const [a, b] = await Promise.all([
      useJoker('RACE1', troisToken, 'uu_trois', 'hint'),
      useJoker('RACE2', troisToken, 'uu_trois', 'hint'),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(storedUser('u_trois').jokers.hint).toBe(0);
    const used = ['RACE1', 'RACE2'].filter(
      (code) => readRoom(code).players.uu_trois.jokerUsed === 'hint'
    );
    expect(used).toHaveLength(1);
  });

  test('revanche : jokers réinitialisés pour la nouvelle partie', async () => {
    const room = blindRoom({ phase: 'scores', currentQ: 5, musicStartedAt: null });
    room.players.uu_joueur.jokerUsed = 'double';
    room.players.uu_joueur.jokerState = { doubleArmed: true };
    room.shopInternal = { players: { uu_joueur: { doubleArmed: true } } };
    room.rewardsApplied = { u_joueur: true };
    writeRoom('RMCH1', room);
    const res = await request('POST', '/api/rooms/RMCH1/rematch', undefined, {}, hostHeaders);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.phase).toBe('lobby');
    expect(data.players.uu_joueur.jokersUsed).toEqual([]);
    expect(data.players.uu_joueur.jokerUsed).toBeNull();
    expect(data.players.uu_joueur.jokerState).toBeUndefined();
    expect(readRoom('RMCH1').shopInternal).toEqual({ players: {} });
    expect(readRoom('RMCH1').rewardsApplied).toEqual({});
  });
});


describe('maximum 3 jokers de types différents', () => {
  test('3 types cumulables, même type et 4e refusés sans consommer', async () => {
    const usersFile = path.join(dataDir, 'users.json');
    const users = JSON.parse(fs.readFileSync(usersFile, 'utf-8'));
    users.u_joueur.jokers = { hint: 3, time: 3, second: 3, shield: 3, double: 3 };
    fs.writeFileSync(usersFile, JSON.stringify(users));
    writeRoom('MAX3', blindRoom());

    for (const jokerId of ['hint', 'time', 'shield']) {
      const res = await useJoker('MAX3', joueurToken, 'uu_joueur', jokerId);
      expect(res.status).toBe(200);
    }
    const state = await (await request(
      'GET', '/api/rooms/MAX3/my-joker-state?playerId=uu_joueur', joueurToken
    )).json();
    expect(state.jokersUsed).toEqual(['hint', 'time', 'shield']);
    expect(state.jokersRemaining).toBe(0);
    // Effets cumulés : indice, extension temps et bouclier coexistent.
    expect(state.hintEliminated).toBeGreaterThanOrEqual(0);
    expect(state.timeBonusUntil).toBeGreaterThan(Date.now());
    expect(readRoom('MAX3').shopInternal.players.uu_joueur.shieldArmed).toBe(true);
    expect(storedUser('u_joueur').jokers).toEqual({ hint: 2, time: 2, second: 3, shield: 2, double: 3, catchup: 0, regrid: 0, souvenir: 0, swap: 0, echelle_hint: 0, echelle_swap: 0, echelle_second: 0 });

    const fourth = await useJoker('MAX3', joueurToken, 'uu_joueur', 'double');
    expect(fourth.status).toBe(409);
    expect((await fourth.json()).error).toContain('Maximum 3 jokers');
    const same = await useJoker('MAX3', joueurToken, 'uu_joueur', 'hint');
    expect(same.status).toBe(409);
    expect(storedUser('u_joueur').jokers).toEqual({ hint: 2, time: 2, second: 3, shield: 2, double: 3, catchup: 0, regrid: 0, souvenir: 0, swap: 0, echelle_hint: 0, echelle_swap: 0, echelle_second: 0 });

    // Reconnexion : les 3 types restent utilisés.
    await request('POST', '/api/rooms/MAX3/join', joueurToken, { id: 'uu_joueur', name: 'Joueur', avatar: 'a' });
    const room = await (await request('GET', '/api/rooms/MAX3')).json();
    expect(room.players.uu_joueur.jokersUsed).toEqual(['hint', 'time', 'shield']);
  });

  test('double clic simultané même type : une seule consommation', async () => {
    writeRoom('MAX3B', blindRoom());
    const before = storedUser('u_joueur').jokers.hint;
    const [a, b] = await Promise.all([
      useJoker('MAX3B', joueurToken, 'uu_joueur', 'hint'),
      useJoker('MAX3B', joueurToken, 'uu_joueur', 'hint'),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(storedUser('u_joueur').jokers.hint).toBe(before - 1);
    expect(readRoom('MAX3B').players.uu_joueur.jokersUsed).toEqual(['hint']);
  });
});
