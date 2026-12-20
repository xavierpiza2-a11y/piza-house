import React, { useEffect, useState } from 'react';
import { AuthApiError, AuthIntent, checkEmailAccount, loginWithEmail } from '../lib/api';
import { DESIGN_AVATARS } from '../lib/constants';
import { UserProfile } from '../types';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (user: UserProfile) => void;
}

type AuthStep = 'email' | AuthIntent;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Parcours unique « Se connecter ou s'inscrire » :
// 1) adresse e-mail, 2) écran adapté selon que le compte existe ou non.
// L'utilisateur ne choisit plus lui-même entre connexion et inscription.
export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const [step, setStep] = useState<AuthStep>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState('avatar_rockstar');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Chaque ouverture repart proprement à l'étape e-mail, sans mot de passe
  // conservé d'une tentative précédente.
  useEffect(() => {
    if (isOpen) {
      setStep('email');
      setPassword('');
      setError('');
      setLoading(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const cleanEmail = email.trim().toLowerCase();

  const backToEmail = () => {
    setStep('email');
    setPassword('');
    setError('');
  };

  const handleCheckEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!EMAIL_RE.test(cleanEmail)) {
      setError('Adresse e-mail invalide. Vérifie-la puis réessaie.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const account = await checkEmailAccount(cleanEmail);
      setStep(!account.exists ? 'register' : account.needsPasswordSetup ? 'setup' : 'login');
    } catch (err: any) {
      setError(err?.message || 'Vérification impossible pour le moment. Réessaie.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step === 'email') return;
    if (step === 'register' && !name.trim()) {
      setError('Indique ton prénom ou ton pseudo pour créer ton compte.');
      return;
    }
    if (password.length < 6) {
      setError('Mot de passe trop court : 6 caractères minimum.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const user = await loginWithEmail(
        cleanEmail,
        password,
        step === 'register' ? name.trim() : undefined,
        step === 'register' ? avatar : undefined,
        step
      );
      onSuccess(user);
      onClose();
    } catch (err: any) {
      const code = err instanceof AuthApiError ? err.code : undefined;
      // L'état du compte a changé entre les deux étapes : on bascule
      // directement sur le bon écran au lieu de laisser l'utilisateur bloqué.
      if (code === 'account_exists') setStep('login');
      else if (code === 'account_not_found') setStep('register');
      else if (code === 'password_setup_required') setStep('setup');
      setPassword('');
      setError(err?.message || 'Connexion échouée. Réessaie.');
    } finally {
      setLoading(false);
    }
  };

  const title =
    step === 'email'
      ? 'Se connecter ou s’inscrire'
      : step === 'login'
        ? 'Bon retour !'
        : step === 'register'
          ? 'Créer mon compte'
          : 'Protéger mon compte';

  const subtitle =
    step === 'email'
      ? 'Entre ton adresse e-mail : on te dira ensuite si tu dois te connecter ou créer ton compte. Les invités peuvent toujours jouer sans compte.'
      : step === 'login'
        ? 'Ce compte existe déjà. Entre ton mot de passe pour te connecter.'
        : step === 'register'
          ? 'Cette adresse est nouvelle. Choisis ton prénom, ton avatar et un mot de passe simple : il protégera ton compte, tes étoiles et tes badges.'
          : 'Ce compte existe déjà, mais il n’a pas encore de mot de passe. Choisis-en un simple pour le protéger : ta progression, tes étoiles et tes badges sont conservés.';

  return (
    <div
      className="modal-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-box text-center max-w-sm">
        <div className="text-3xl mb-1">🍕</div>
        <div className="modal-title font-black text-xl mb-1">{title}</div>
        <p className="text-xs text-white/70 mb-4">{subtitle}</p>

        {error && (
          <div
            className="bg-red-500/20 text-red-200 border border-red-500/40 rounded-xl p-2.5 mb-3 text-xs font-bold text-left"
            role="alert"
          >
            ⚠️ {error}
          </div>
        )}

        {step === 'email' ? (
          <form onSubmit={handleCheckEmail} className="text-left space-y-3">
            <div>
              <label className="text-[11px] font-bold text-white/80 uppercase tracking-wider block mb-1">
                Adresse e-mail
              </label>
              <input
                type="email"
                className="inp"
                placeholder="ex: joueur@exemple.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
                autoComplete="email"
                inputMode="email"
              />
            </div>
            <div className="pt-2">
              <button
                type="submit"
                className="btn btn-primary w-full py-3 text-sm font-black justify-center"
                disabled={loading}
              >
                {loading ? '⏳ Vérification…' : 'Continuer'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSubmit} className="text-left space-y-3">
            <div className="flex items-center justify-between gap-2 rounded-xl bg-white/5 border border-white/10 px-3 py-2">
              <span className="text-xs font-bold text-white/90 truncate">{cleanEmail}</span>
              <button
                type="button"
                className="text-[#ffd700] text-xs font-bold hover:underline shrink-0"
                onClick={backToEmail}
                disabled={loading}
              >
                Changer d’adresse
              </button>
            </div>

            {step === 'register' && (
              <div>
                <label className="text-[11px] font-bold text-white/80 uppercase tracking-wider block mb-1">
                  Prénom ou pseudo
                </label>
                <input
                  type="text"
                  className="inp"
                  placeholder="ex: Sophie, Alex…"
                  maxLength={20}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  autoFocus
                  autoComplete="nickname"
                />
              </div>
            )}

            <div>
              <label className="text-[11px] font-bold text-white/80 uppercase tracking-wider block mb-1">
                {step === 'login' ? 'Mot de passe' : 'Choisis ton mot de passe'}
              </label>
              <input
                type="password"
                className="inp"
                placeholder="6 caractères minimum"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                autoFocus={step !== 'register'}
                autoComplete={step === 'login' ? 'current-password' : 'new-password'}
              />
            </div>

            {step === 'register' && (
              <div>
                <label className="text-[11px] font-bold text-white/80 uppercase tracking-wider block mb-1">
                  Choisis ton avatar 3D
                </label>
                <div className="grid grid-cols-4 gap-1.5 max-h-36 overflow-y-auto pr-1">
                  {Object.values(DESIGN_AVATARS).map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      className={`flex flex-col items-center p-1 rounded-xl border transition-all ${
                        avatar === a.id
                          ? 'border-[#ffd700] bg-yellow-400/20 shadow-md scale-105'
                          : 'border-white/10 bg-white/5 hover:border-white/30'
                      }`}
                      onClick={() => setAvatar(a.id)}
                    >
                      {a.image ? (
                        <img src={a.image} alt={a.name} className="w-9 h-9 rounded-full object-cover" />
                      ) : (
                        <div dangerouslySetInnerHTML={{ __html: a.svg(32) }} />
                      )}
                      <span className="text-[9px] text-white/90 truncate max-w-full mt-0.5">
                        {a.name.split(' ')[0]}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-2">
              <button
                type="submit"
                className="btn btn-primary w-full py-3 text-sm font-black justify-center"
                disabled={loading}
              >
                {loading
                  ? '⏳ Un instant…'
                  : step === 'login'
                    ? '🔑 Se connecter'
                    : step === 'register'
                      ? '🚀 Créer mon compte'
                      : '🔐 Protéger mon compte'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
