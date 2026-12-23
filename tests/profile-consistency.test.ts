import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';

function request(method: string, pathname: string, token?: string, body?: unknown) {
  return new Promise<{ status: number; json: () => Promise<any> }>((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request(
      `${base}${pathname}`,
      {
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(payload ? { 'Content-Type': 'application/json' } : {}),
        },
      },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => resolve({ status: res.statusCode || 0, json: async () => JSON.parse(data) }));
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-profile-consistency-'));
process.env.DATA_DIR = dataDir;
process.env.SESSION_SECRET = 'secret-test-profil-coherence';
process.env.ADMIN_EMAIL = 'admin@exemple.com';

const user = {
  uid: 'u_xav',
  email: 'xav@exemple.com',
  name: 'Ancien Nom',
  color: '#F5C518',
  avatar: 'avatar_rockstar',
  isAdmin: false,
  xp: 100,
  stars: 2000,
  unlockedAvatars: ['avatar_rockstar', 'avatar_lion'],
  unlockedCosmetics: ['frame_neon', 'title_blind_king'],
  equippedCosmetics: {},
  badges: [],
  stats: { games: 0, correct: 0, answered: 0, best: 0 },
  passwordHash: 'hash-illisible',
};
fs.writeFileSync(path.join(dataDir, 'users.json'), JSON.stringify({ u_xav: user }));

const questions = [{ id: 1, url: 'https://deezer.example/1', title: 'Titre', choices: ['A', 'B'], answer: 0 }];
function roomWith(players: Record<string, any>) {
  return {
    title: 'Soirée',
    gameType: 'blindtest',
    hostPlays: true,
    hostId: 'uu_xav',
    questions,
    phase: 'lobby',
    currentQ: 0,
    players,
    answers: {},
    scores: {},
    musicStartedAt: null,
    createdAt: 1700000000000,
    jokersEnabled: true,
  };
}
fs.writeFileSync(
  path.join(dataDir, 'rooms.json'),
  JSON.stringify({
    SALON1: roomWith({
      uu_xav: {
        id: 'uu_xav', uid: 'u_xav', name: 'Ancien Nom', avatar: 'avatar_rockstar',
        color: '#F5C518', guest: false, cosmetics: {}, jokerUsed: null,
      },
      p_invite: {
        id: 'p_invite', name: 'Invité', avatar: 'avatar_rockstar',
        color: '#1A1A2E', guest: true, cosmetics: {}, jokerUsed: null,
      },
      // Id de compte sans uid lié (usurpation ancienne) : jamais propagé.
      uu_faux: {
        id: 'uu_faux', name: 'Faux', avatar: 'avatar_rockstar',
        color: '#000000', guest: true, cosmetics: {}, jokerUsed: null,
      },
    }),
  })
);

const express = (await import('express')).default;
const { apiRouter } = await import('../src/server/routes');
const { signSessionToken } = await import('../src/server/auth');
const app = express();
app.use(express.json());
app.use('/api', apiRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as any).port}`;
const token = signSessionToken(
  { uid: 'u_xav', email: 'xav@exemple.com', isAdmin: false },
  process.env.SESSION_SECRET
);
afterAll(() => server.close());

async function roomPlayer(code: string, id: string) {
  const room = await (await request('GET', `/api/rooms/${code}`)).json();
  return room.players[id];
}

describe('Cohérence profil — propagation serveur', () => {
  test('nom/avatar/halo modifiés dans le profil arrivent dans la salle existante', async () => {
    const res = await request('PUT', '/api/users/u_xav', token, {
      name: 'Xavier',
      color: '#2ABFBF',
      avatar: 'avatar_lion',
    });
    expect(res.status).toBe(200);
    const p = await roomPlayer('SALON1', 'uu_xav');
    expect(p.name).toBe('Xavier');
    expect(p.avatar).toBe('avatar_lion');
    expect(p.color).toBe('#2ABFBF');
    // Invité neutre et id non lié inchangés.
    const guest = await roomPlayer('SALON1', 'p_invite');
    expect(guest.name).toBe('Invité');
    expect(guest.color).toBe('#1A1A2E');
    const faux = await roomPlayer('SALON1', 'uu_faux');
    expect(faux.name).toBe('Faux');
    expect(faux.color).toBe('#000000');
  });

  test('classement/amis renvoient le même nom, avatar et halo', async () => {
    const board = await (await request('GET', '/api/leaderboard')).json();
    const entry = board.find((u: any) => u.uid === 'u_xav');
    expect(entry.name).toBe('Xavier');
    expect(entry.avatar).toBe('avatar_lion');
    expect(entry.color).toBe('#2ABFBF');
  });

  test('cadre et titre équipés, puis cadre retiré : salle à jour', async () => {
    await request('POST', '/api/users/u_xav/equip-cosmetic', token, { kind: 'frame', itemId: 'frame_neon' });
    await request('POST', '/api/users/u_xav/equip-cosmetic', token, { kind: 'title', itemId: 'title_blind_king' });
    let p = await roomPlayer('SALON1', 'uu_xav');
    expect(p.cosmetics.frame).toBe('frame_neon');
    expect(p.cosmetics.title).toBe('title_blind_king');
    expect(p.color).toBe('#2ABFBF'); // halo conservé sous le cadre
    await request('POST', '/api/users/u_xav/equip-cosmetic', token, { kind: 'frame', itemId: null });
    p = await roomPlayer('SALON1', 'uu_xav');
    expect(p.cosmetics.frame).toBeUndefined();
    expect(p.cosmetics.title).toBe('title_blind_king');
  });

  test('join/reconnexion avec instantané client périmé : profil serveur gagne', async () => {
    const res = await request('POST', '/api/rooms/SALON1/join', token, {
      id: 'uu_xav', name: 'Périmé', avatar: 'avatar_rockstar', color: '#000000', guest: false,
    });
    expect(res.status).toBe(200);
    const p = await roomPlayer('SALON1', 'uu_xav');
    expect(p.name).toBe('Xavier');
    expect(p.avatar).toBe('avatar_lion');
    expect(p.color).toBe('#2ABFBF');
    expect(p.cosmetics.title).toBe('title_blind_king');
  });

  test('nouvelle salle créée avec instantané périmé : profil serveur gagne', async () => {
    const room = {
      ...roomWith({
        uu_xav: { id: 'uu_xav', name: 'Périmé', avatar: 'avatar_rockstar', color: '#000000' },
      }),
      gameType: 'bingo_original',
      questions: [],
    };
    const res = await request('POST', '/api/rooms', token, { code: 'NOUV1', room });
    expect(res.status).toBeLessThan(300);
    const p = await roomPlayer('NOUV1', 'uu_xav');
    expect(p.name).toBe('Xavier');
    expect(p.avatar).toBe('avatar_lion');
    expect(p.color).toBe('#2ABFBF');
  });

  test('avatar acheté/porté en boutique : salle à jour', async () => {
    const res = await request('POST', '/api/users/u_xav/buy-avatar', token, { avatarId: 'avatar_panda' });
    expect(res.status).toBe(200);
    const p = await roomPlayer('SALON1', 'uu_xav');
    expect(p.avatar).toBe('avatar_panda');
    expect(p.color).toBe('#2ABFBF');
  });
});

describe('Cohérence profil — rendu unique halo/cadre', () => {
  const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf-8');

  test('AvatarDisplay : halo sans cadre, cadre prioritaire, invité neutre', () => {
    const src = read('src/components/AvatarDisplay.tsx');
    expect(src).toContain('avatar-halo');
    expect(src).toContain('!frameId');
    expect(src).toContain('!player.guest');
    const css = read('src/index.css');
    expect(css).toContain('.avatar-halo');
    expect(css).toContain('var(--avatar-halo)');
  });

  test('toutes les surfaces passent par AvatarDisplay', () => {
    const surfaces = [
      'src/components/screens/HomeScreen.tsx',
      'src/components/screens/ProfileScreen.tsx',
      'src/components/screens/ShopScreen.tsx',
      'src/components/screens/LeaderboardScreen.tsx',
      'src/components/screens/FriendsScreen.tsx',
      'src/components/screens/HostLobbyScreen.tsx',
      'src/components/screens/PlayerLobbyScreen.tsx',
      'src/components/screens/HostGameScreen.tsx',
      'src/components/screens/PlayerGameScreen.tsx',
      'src/components/screens/BingoGameScreen.tsx',
      'src/components/screens/InterludeScreen.tsx',
      'src/components/screens/FinalScoresScreen.tsx',
      'src/components/screens/TvScreen.tsx',
      'src/components/screens/GameEntryScreen.tsx',
      'src/components/UserProfileModal.tsx',
    ];
    for (const rel of surfaces) {
      expect(read(rel)).toContain('AvatarDisplay');
    }
    // Annonces gagnées et scores Original portent aussi l'avatar.
    const bingo = read('src/components/screens/BingoGameScreen.tsx');
    expect(bingo).toContain('AnnouncementBanner');
    expect(read('src/components/AnnouncementBanner.tsx')).toContain('AvatarDisplay');
    expect(bingo).toContain('original-score-chip');
  });
});
