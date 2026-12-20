import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';

const root = join(import.meta.dir, '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

describe('parcours unique se connecter ou s’inscrire', () => {
  test('un seul libellé d’entrée partout, plus de faux bouton Google', () => {
    for (const rel of [
      'src/components/screens/HomeScreen.tsx',
      'src/components/screens/ProfileScreen.tsx',
      'src/components/screens/ShopScreen.tsx',
      'src/components/screens/LeaderboardScreen.tsx',
    ]) {
      expect(read(rel)).toContain('Se connecter ou s’inscrire');
    }
    expect(read('src/components/screens/ProfileScreen.tsx')).not.toContain('Continuer avec Google');
    expect(read('src/components/screens/HomeScreen.tsx')).not.toContain("S'inscrire\n");
    // Un seul bouton de connexion par écran invité : pas de doublon en-tête + bandeau sur l’accueil.
    for (const rel of [
      'src/components/screens/HomeScreen.tsx',
      'src/components/screens/ProfileScreen.tsx',
      'src/components/screens/ShopScreen.tsx',
      'src/components/screens/LeaderboardScreen.tsx',
    ]) {
      expect(read(rel).match(/Se connecter ou s’inscrire/g)).toHaveLength(1);
    }
    const home = read('src/components/screens/HomeScreen.tsx');
    expect(home).toContain('className="btn-signup" onClick={onOpenLogin}');
    expect(home).not.toContain('className="hdr-btn" onClick={onOpenLogin}');
    expect(home).toContain('<Icon3D name="profile" size={22} /> Profil');
  });

  test('étape e-mail puis écran adapté, retour changer d’adresse, aucun basculeur manuel', () => {
    const modal = read('src/components/AuthModal.tsx');
    expect(modal).toContain("useState<AuthStep>('email')");
    expect(modal).toContain('checkEmailAccount(cleanEmail)');
    expect(modal).toContain("account.needsPasswordSetup ? 'setup' : 'login'");
    expect(modal).toContain("'register'");
    expect(modal).toContain('Changer d’adresse');
    expect(modal).toContain('Bon retour !');
    expect(modal).toContain('Créer mon compte');
    expect(modal).toContain('Protéger mon compte');
    expect(modal).not.toContain('Choisis ton avatar');
    expect(modal).not.toContain('DESIGN_AVATARS');
    expect(modal).toContain("'avatar_rockstar'");
    expect(modal).not.toContain('isRegister');
    expect(modal).not.toContain('Nouveau joueur ?');
    expect(modal).not.toContain('Déjà un compte ?');
  });

  test('erreurs claires et bascule automatique si le compte a changé entre-temps', () => {
    const modal = read('src/components/AuthModal.tsx');
    expect(modal).toContain('Adresse e-mail invalide');
    expect(modal).toContain('Mot de passe trop court : 6 caractères minimum.');
    expect(modal).toContain("code === 'account_exists'");
    expect(modal).toContain("code === 'account_not_found'");
    expect(modal).toContain("code === 'password_setup_required'");
  });

  test('serveur : vérification e-mail minimale, limitée, intentions vérifiées', () => {
    const routes = read('src/server/routes.ts');
    expect(routes).toContain("apiRouter.post('/auth/check-email'");
    expect(routes).toContain('rateLimit(`check-email:${clientIp(req)}`, 20');
    expect(routes).toContain('check-email-address:');
    expect(routes).toContain('res.json({ exists, needsPasswordSetup:');
    expect(routes).toContain("authIntent === 'register' && accountExists");
    expect(routes).toContain("authIntent === 'login' && !accountExists");
    expect(routes).toContain("authIntent === 'setup' && user?.passwordHash");
    expect(routes).toContain('Un compte existe déjà avec cette adresse e-mail');
    expect(routes).toContain('Mot de passe incorrect. Vérifie-le puis réessaie.');
    // Une connexion ne réécrit ni prénom ni avatar depuis le client.
    expect(routes).toContain("authIntent !== 'login' && authIntent !== 'setup'");
  });
});

// Client API : check-email, intention transmise, code d'erreur conservé.
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
};
let fetchImpl: (url: string, init?: any) => Promise<any> = async () => ({ status: 500, ok: false });
(globalThis as any).fetch = (url: string, init?: any) => fetchImpl(url, init);

const api = await import('../src/lib/api');

describe('client auth deux étapes', () => {
  test('checkEmailAccount renvoie exists / needsPasswordSetup', async () => {
    fetchImpl = async (url, init) => {
      expect(url).toContain('/auth/check-email');
      expect(JSON.parse(init.body)).toEqual({ email: 'joueur@exemple.com' });
      return {
        status: 200,
        ok: true,
        json: async () => ({ exists: true, needsPasswordSetup: false }),
      };
    };
    expect(await api.checkEmailAccount('joueur@exemple.com')).toEqual({
      exists: true,
      needsPasswordSetup: false,
    });
  });

  test('loginWithEmail transmet l’intention et conserve le code d’erreur', async () => {
    fetchImpl = async (url, init) => {
      expect(url).toContain('/auth/login');
      const body = JSON.parse(init.body);
      expect(body.intent).toBe('register');
      expect(body.name).toBe('Sophie');
      expect(body.avatar).toBe('avatar_rockstar');
      return {
        status: 409,
        ok: false,
        json: async () => ({
          error: 'Un compte existe déjà avec cette adresse e-mail. Connecte-toi avec ton mot de passe.',
          code: 'account_exists',
        }),
      };
    };
    try {
      await api.loginWithEmail('joueur@exemple.com', 'pizza-maison', 'Sophie', 'avatar_rockstar', 'register');
      throw new Error('aurait dû échouer');
    } catch (err: any) {
      expect(err).toBeInstanceOf(api.AuthApiError);
      expect(err.code).toBe('account_exists');
      expect(err.message).toContain('existe déjà');
    }
  });
});
