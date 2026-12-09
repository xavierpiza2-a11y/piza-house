import { describe, expect, test } from 'bun:test';

// Mocks navigateur avant import du module client
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
};
let fetchImpl: (url: string) => Promise<any> = async () => ({ status: 500, ok: false });
(globalThis as any).fetch = (url: string) => fetchImpl(url);

const api = await import('../src/lib/api');

describe('ensureAuthCurrentUser', () => {
  test('sans jeton : non connecté', async () => {
    store.clear();
    expect(await api.ensureAuthCurrentUser()).toBeNull();
  });

  test('jeton seul sans profil en cache : profil restauré via /auth/me', async () => {
    store.clear();
    store.set('piza_auth_token', JSON.stringify('jeton-valide'));
    fetchImpl = async (url) => {
      expect(url).toContain('/auth/me');
      return {
        status: 200,
        ok: true,
        json: async () => ({ user: { uid: 'u_x', email: 'x@exemple.com', name: 'Xav', photoURL: '' } }),
      };
    };
    const user = await api.ensureAuthCurrentUser();
    expect(user?.uid).toBe('u_x');
    expect(api.getAuthCurrentUser()?.displayName).toBe('Xav');
    expect(store.get('piza_auth_user')).toContain('u_x');
  });

  test('401 confirmé par /auth/me : session effacée', async () => {
    fetchImpl = async () => ({ status: 401, ok: false, json: async () => ({}) });
    expect(await api.ensureAuthCurrentUser()).toBeNull();
    expect(store.has('piza_auth_token')).toBe(false);
    expect(api.getAuthCurrentUser()).toBeNull();
  });

  test('erreur réseau : le profil en cache est conservé', async () => {
    store.set('piza_auth_token', JSON.stringify('jeton-valide'));
    api.setAuthCurrentUser({ uid: 'u_x', email: 'x@exemple.com', displayName: 'Xav' });
    fetchImpl = async () => {
      throw new Error('réseau coupé');
    };
    const user = await api.ensureAuthCurrentUser();
    expect(user?.uid).toBe('u_x');
    expect(store.has('piza_auth_token')).toBe(true);
  });
});
