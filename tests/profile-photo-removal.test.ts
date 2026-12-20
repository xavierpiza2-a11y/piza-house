import { describe, expect, test } from 'bun:test';
import fs from 'fs';
import os from 'os';
import path from 'path';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'piza-profile-photo-removal-'));
process.env.DATA_DIR = dataDir;
fs.mkdirSync(path.join(dataDir, 'uploads'), { recursive: true });
fs.writeFileSync(path.join(dataDir, 'uploads', 'avatar_old.jpg'), 'ancienne-photo');
fs.writeFileSync(path.join(dataDir, 'users.json'), JSON.stringify({
  u_lea: {
    uid: 'u_lea', email: 'lea@exemple.com', name: 'Léa', avatar: 'avatar_lion',
    customPhoto: '/api/uploads/avatar_old.jpg', photoURL: 'https://example.invalid/lea.jpg',
    xp: 123, stars: 456, unlockedAvatars: ['avatar_rockstar', 'avatar_lion'],
    unlockedCosmetics: ['frame_gold'], equippedCosmetics: { frame: 'frame_gold' },
    jokers: { hint: 2 }, badges: ['first_game'],
  },
}));
fs.writeFileSync(path.join(dataDir, 'rooms.json'), JSON.stringify({
  TEST: { players: { p1: { id: 'p1', name: 'Léa', avatar: 'avatar_lion', customPhoto: '/x.jpg', photoURL: '/y.jpg' } } },
}));
fs.writeFileSync(path.join(dataDir, 'saved.json'), JSON.stringify({ s1: { players: [{ photoUrl: '/z.jpg' }] } }));
fs.writeFileSync(path.join(dataDir, 'admin-state.json'), JSON.stringify({
  trash: { users: [{ uid: 'u_old', user: { uid: 'u_old', customPhoto: '/old.jpg', stars: 9 } }], playlists: [] },
}));

const { initDatabase } = await import('../src/server/db');

describe('suppression import photo de profil', () => {
  test('migration idempotente purge champs et fichiers sans perdre le compte', async () => {
    await initDatabase();
    await initDatabase();
    const users = JSON.parse(fs.readFileSync(path.join(dataDir, 'users.json'), 'utf-8'));
    expect(users.u_lea.customPhoto).toBeUndefined();
    expect(users.u_lea.photoURL).toBeUndefined();
    expect(users.u_lea.avatar).toBe('avatar_lion');
    expect(users.u_lea.xp).toBe(123);
    expect(users.u_lea.stars).toBe(456);
    expect(users.u_lea.unlockedCosmetics).toEqual(['frame_gold']);
    expect(users.u_lea.jokers).toEqual({ hint: 2 });
    const rooms = JSON.parse(fs.readFileSync(path.join(dataDir, 'rooms.json'), 'utf-8'));
    expect(rooms.TEST.players.p1.customPhoto).toBeUndefined();
    expect(rooms.TEST.players.p1.photoURL).toBeUndefined();
    expect(fs.existsSync(path.join(dataDir, 'uploads'))).toBe(false);
  });

  test('aucun parcours import photo dans interface, API client ou serveur', () => {
    const files = [
      'src/components/UserProfileModal.tsx',
      'src/components/AvatarDisplay.tsx',
      'src/lib/api.ts',
      'src/App.tsx',
      'src/types.ts',
      'server.ts',
      'README.md',
      'package.json',
    ];
    const content = files.map((f) => fs.readFileSync(path.join(process.cwd(), f), 'utf-8')).join('\n');
    expect(content).not.toContain('Importer une photo personnalisée');
    expect(content).not.toContain('uploadUserPhoto');
    expect(content).not.toContain('upload-photo');
    expect(content).not.toContain('/api/uploads');
    expect(content).not.toContain('multer');
  });
});
