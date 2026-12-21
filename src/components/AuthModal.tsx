import React, { useEffect, useRef, useState } from 'react';
import {
  AuthApiError,
  AuthIntent,
  checkEmailAccount,
  forgotPassword,
  loginWithEmail,
  resendVerificationEmail,
  resetPasswordWithToken,
  verifyEmailToken,
} from '../lib/api';
import { UserProfile } from '../types';
import { LEGAL_DATE_LABEL, type LegalPage } from '../lib/legal';
import { LegalLinks } from './LegalModal';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (user: UserProfile) => void;
  initialVerifyToken?: string | null;
  initialResetToken?: string | null;
  onOpenContact?: () => void;
  onOpenLegal?: (page: LegalPage) => void;
}

type AuthStep = 'email' | AuthIntent | 'verify' | 'forgot' | 'reset';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Parcours unique « Se connecter ou s'inscrire » :
// 1) adresse e-mail, 2) écran adapté selon que le compte existe ou non.
// Les nouveaux comptes vérifient leur adresse avant la première session.
// Les comptes existants sont validés automatiquement côté serveur.
export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialVerifyToken,
  initialResetToken,
  onOpenContact,
  onOpenLegal,
}) => {
  const [step, setStep] = useState<AuthStep>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [emailSentNotice, setEmailSentNotice] = useState(false);
  const handledVerifyToken = useRef<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setPassword('');
    setPasswordConfirm('');
    setError('');
    setMessage('');
    setAcceptedTerms(false);
    setEmailSentNotice(false);
    setLoading(false);
    if (initialResetToken) {
      setStep('reset');
      return;
    }
    if (initialVerifyToken) {
      setStep('verify');
      if (handledVerifyToken.current === initialVerifyToken) return;
      handledVerifyToken.current = initialVerifyToken;
      setLoading(true);
      verifyEmailToken(initialVerifyToken)
        .then((data) => {
          if (data.email) setEmail(data.email);
          setMessage(data.message || 'Adresse e-mail vérifiée. Tu peux maintenant te connecter.');
          setStep('login');
        })
        .catch((err: any) => {
          setError(err?.message || 'Ce lien de vérification est invalide ou expiré.');
          setStep('verify');
        })
        .finally(() => setLoading(false));
      return;
    }
    setStep('email');
  }, [isOpen, initialVerifyToken, initialResetToken]);

  if (!isOpen) return null;

  const cleanEmail = email.trim().toLowerCase();

  const backToEmail = () => {
    setStep('email');
    setPassword('');
    setPasswordConfirm('');
    setError('');
    setMessage('');
    setAcceptedTerms(false);
    setEmailSentNotice(false);
  };

  const handleCheckEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!EMAIL_RE.test(cleanEmail)) {
      setError('Adresse e-mail invalide. Vérifie-la puis réessaie.');
      return;
    }
    setLoading(true);
    setError('');
    setMessage('');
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
    if (step !== 'login' && step !== 'register' && step !== 'setup') return;
    if (step === 'register' && !name.trim()) {
      setError('Indique ton prénom ou ton pseudo pour créer ton compte.');
      return;
    }
    if (password.length < 6) {
      setError('Mot de passe trop court : 6 caractères minimum.');
      return;
    }
    if (step === 'register' && !acceptedTerms) {
      setError('Coche la case d’acceptation des conditions d’utilisation et de la confidentialité pour créer ton compte.');
      return;
    }

    setLoading(true);
    setError('');
    setMessage('');
    try {
      const result = await loginWithEmail(
        cleanEmail,
        password,
        step === 'register' ? name.trim() : undefined,
        step === 'register' ? 'avatar_rockstar' : undefined,
        step,
        step === 'register' ? acceptedTerms : undefined
      );
      if (result.verificationRequired) {
        setEmail(result.email);
        setPassword('');
        setMessage(result.message);
        setEmailSentNotice(!!result.emailSent);
        setStep('verify');
        return;
      }
      onSuccess((result as { user: UserProfile }).user);
      onClose();
    } catch (err: any) {
      const code = err instanceof AuthApiError ? err.code : undefined;
      if (code === 'account_exists') setStep('login');
      else if (code === 'account_not_found') setStep('register');
      else if (code === 'password_setup_required') setStep('setup');
      else if (code === 'email_verification_required') setStep('verify');
      setPassword('');
      setError(err?.message || 'Connexion échouée. Réessaie.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!EMAIL_RE.test(cleanEmail)) {
      setError('Adresse e-mail invalide. Vérifie-la puis réessaie.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await resendVerificationEmail(cleanEmail);
      setMessage(data.message || 'Si un compte en attente existe, un nouvel e-mail vient d’être envoyé.');
      setEmailSentNotice(true);
    } catch (err: any) {
      setError(err?.message || 'Renvoi impossible pour le moment. Réessaie.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!EMAIL_RE.test(cleanEmail)) {
      setError('Adresse e-mail invalide. Vérifie-la puis réessaie.');
      return;
    }
    setLoading(true);
    setError('');
    setMessage('');
    try {
      const data = await forgotPassword(cleanEmail);
      setMessage(data.message || 'Si un compte vérifié existe avec cette adresse, un e-mail vient d’être envoyé.');
      setEmailSentNotice(true);
    } catch (err: any) {
      setError(err?.message || 'Demande impossible pour le moment. Réessaie.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!initialResetToken) {
      setError('Ce lien de réinitialisation est invalide ou expiré. Demande un nouvel e-mail.');
      return;
    }
    if (password.length < 6) {
      setError('Mot de passe trop court : 6 caractères minimum.');
      return;
    }
    if (password !== passwordConfirm) {
      setError('Les deux mots de passe ne correspondent pas.');
      return;
    }
    setLoading(true);
    setError('');
    setMessage('');
    try {
      const data = await resetPasswordWithToken(initialResetToken, password);
      if (data.email) setEmail(data.email);
      setPassword('');
      setPasswordConfirm('');
      setMessage(data.message || 'Mot de passe réinitialisé. Tu peux maintenant te connecter.');
      setStep('login');
    } catch (err: any) {
      setError(err?.message || 'Réinitialisation impossible pour le moment. Réessaie.');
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
          : step === 'setup'
            ? 'Protéger mon compte'
            : step === 'verify'
              ? 'Vérifie ton adresse e-mail'
              : step === 'forgot'
                ? 'Mot de passe oublié'
                : 'Nouveau mot de passe';

  const subtitle =
    step === 'email'
      ? 'Entre ton adresse e-mail : on te dira ensuite si tu dois te connecter ou créer ton compte. Les invités peuvent toujours jouer sans compte.'
      : step === 'login'
        ? 'Ce compte existe déjà. Entre ton mot de passe pour te connecter.'
        : step === 'register'
          ? 'Cette adresse est nouvelle. Choisis ton prénom et un mot de passe simple, puis vérifie ton adresse e-mail pour garder ton profil, tes étoiles et tes badges.'
          : step === 'setup'
            ? 'Ce compte existe déjà, mais il n’a pas encore de mot de passe. Choisis-en un simple pour le protéger : ta progression, tes étoiles et tes badges sont conservés.'
            : step === 'verify'
              ? 'Clique sur le lien envoyé par Piza-House. Il est valable 24 heures.'
              : step === 'forgot'
                ? 'Entre ton adresse e-mail : si un compte vérifié existe, tu recevras un lien valable 1 heure.'
                : 'Choisis un nouveau mot de passe. Tes anciennes sessions seront déconnectées.';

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

        {message && (
          <div className="bg-emerald-500/20 text-emerald-100 border border-emerald-400/40 rounded-xl p-2.5 mb-3 text-xs font-bold text-left" role="status">
            ✅ {message}
          </div>
        )}
        {emailSentNotice && cleanEmail && (
          <div className="bg-amber-500/20 text-amber-100 border border-amber-400/40 rounded-xl p-2.5 mb-3 text-xs font-bold text-left" role="status">
            📬 E-mail envoyé à {cleanEmail}. Pense à vérifier tes courriers indésirables (spams) si tu ne le vois pas dans quelques minutes. Si tu le trouves là, marque-le comme non-spam pour recevoir les prochains directement.
          </div>
        )}
        {error && (
          <div className="bg-red-500/20 text-red-200 border border-red-500/40 rounded-xl p-2.5 mb-3 text-xs font-bold text-left" role="alert">
            ⚠️ {error}
          </div>
        )}

        {step === 'email' || step === 'forgot' ? (
          <form onSubmit={step === 'forgot' ? handleForgotPassword : handleCheckEmail} className="text-left space-y-3">
            <div>
              <label className="text-[11px] font-bold text-white/80 uppercase tracking-wider block mb-1">Adresse e-mail</label>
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
            <button type="submit" className="btn btn-primary w-full py-3 text-sm font-black justify-center" disabled={loading}>
              {loading ? '⏳ Un instant…' : step === 'forgot' ? '📧 Envoyer le lien' : 'Continuer'}
            </button>
            {step === 'forgot' && (
              <button type="button" className="w-full text-[#ffd700] text-xs font-bold hover:underline" onClick={backToEmail} disabled={loading}>
                Retour à la connexion
              </button>
            )}
          </form>
        ) : step === 'verify' ? (
          <div className="text-left space-y-3">
            <div className="rounded-xl bg-white/5 border border-white/10 px-3 py-2 text-xs font-bold text-white/90 break-all">
              {cleanEmail || 'Lien de vérification'}
            </div>
            <button type="button" className="btn btn-primary w-full py-3 text-sm font-black justify-center" onClick={handleResendVerification} disabled={loading || !cleanEmail}>
              {loading ? '⏳ Un instant…' : '📧 Renvoyer l’e-mail de vérification'}
            </button>
            <button type="button" className="w-full text-[#ffd700] text-xs font-bold hover:underline" onClick={() => { setStep('login'); setError(''); }} disabled={loading}>
              J’ai vérifié mon adresse, me connecter
            </button>
            <button type="button" className="w-full text-white/70 text-xs font-bold hover:underline" onClick={backToEmail} disabled={loading}>
              Changer d’adresse
            </button>
          </div>
        ) : step === 'reset' ? (
          <form onSubmit={handleResetPassword} className="text-left space-y-3">
            <div>
              <label className="text-[11px] font-bold text-white/80 uppercase tracking-wider block mb-1">Nouveau mot de passe</label>
              <input type="password" className="inp" placeholder="6 caractères minimum" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} autoFocus autoComplete="new-password" />
            </div>
            <div>
              <label className="text-[11px] font-bold text-white/80 uppercase tracking-wider block mb-1">Confirme le mot de passe</label>
              <input type="password" className="inp" placeholder="Le même mot de passe" value={passwordConfirm} onChange={(e) => setPasswordConfirm(e.target.value)} required minLength={6} autoComplete="new-password" />
            </div>
            <button type="submit" className="btn btn-primary w-full py-3 text-sm font-black justify-center" disabled={loading}>
              {loading ? '⏳ Un instant…' : '🔐 Réinitialiser mon mot de passe'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSubmit} className="text-left space-y-3">
            <div className="flex items-center justify-between gap-2 rounded-xl bg-white/5 border border-white/10 px-3 py-2">
              <span className="text-xs font-bold text-white/90 truncate">{cleanEmail}</span>
              <button type="button" className="text-[#ffd700] text-xs font-bold hover:underline shrink-0" onClick={backToEmail} disabled={loading}>
                Changer d’adresse
              </button>
            </div>

            {step === 'register' && (
              <div>
                <label className="text-[11px] font-bold text-white/80 uppercase tracking-wider block mb-1">Prénom ou pseudo</label>
                <input type="text" className="inp" placeholder="ex: Sophie, Alex…" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} required autoFocus autoComplete="nickname" />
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
              <label className="flex items-start gap-2 rounded-xl bg-white/5 border border-white/10 px-3 py-2.5 text-xs font-bold text-white/85 cursor-pointer">
                <input type="checkbox" className="mt-0.5 shrink-0" checked={acceptedTerms} onChange={(e) => setAcceptedTerms(e.target.checked)} required />
                <span>
                  J’accepte les{' '}
                  <button type="button" className="text-[#ffd700] underline" onClick={(e) => { e.preventDefault(); onOpenLegal?.('conditions'); }}>conditions d’utilisation</button>
                  {' '}et la{' '}
                  <button type="button" className="text-[#ffd700] underline" onClick={(e) => { e.preventDefault(); onOpenLegal?.('confidentialite'); }}>confidentialité</button>
                  {' '}(version du {LEGAL_DATE_LABEL}).
                </span>
              </label>
            )}
            <button type="submit" className="btn btn-primary w-full py-3 text-sm font-black justify-center" disabled={loading}>
              {loading ? '⏳ Un instant…' : step === 'login' ? '🔑 Se connecter' : step === 'register' ? '🚀 Créer mon compte' : '🔐 Protéger mon compte'}
            </button>
            {step === 'login' && (
              <button type="button" className="w-full text-[#ffd700] text-xs font-bold hover:underline" onClick={() => { setStep('forgot'); setPassword(''); setError(''); setMessage(''); }} disabled={loading}>
                Mot de passe oublié ?
              </button>
            )}
          </form>
        )}
        {onOpenContact && onOpenLegal && (
          <LegalLinks className="mt-3" onOpenContact={onOpenContact} onOpenLegal={onOpenLegal} />
        )}
      </div>
    </div>
  );
};
