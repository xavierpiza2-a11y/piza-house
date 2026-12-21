import React, { useEffect, useState } from 'react';
import { sendContactMessage } from '../lib/api';
import { CONTACT_EMAIL, type LegalPage } from '../lib/legal';
import { LegalLinks } from './LegalModal';

interface ContactModalProps {
  isOpen: boolean;
  initialName?: string;
  initialEmail?: string;
  onClose: () => void;
  onOpenLegal: (page: LegalPage) => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LINK_RE = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|fr|net|org|io|gg|xyz|top|click)\b)/i;

export const ContactModal: React.FC<ContactModalProps> = ({ isOpen, initialName = '', initialEmail = '', onClose, onOpenLegal }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setName(initialName || '');
    setEmail(initialEmail || '');
    setMessage('');
    setWebsite('');
    setError('');
    setSent(false);
    setLoading(false);
  }, [isOpen, initialName, initialEmail]);

  if (!isOpen) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanMessage = message.trim();
    if (!cleanName) { setError('Indique ton prénom ou ton pseudo.'); return; }
    if (!EMAIL_RE.test(cleanEmail)) { setError('Adresse e-mail invalide. Vérifie-la pour que Xavier puisse te répondre.'); return; }
    if (cleanMessage.length < 10) { setError('Écris un message un peu plus précis, 10 caractères minimum.'); return; }
    if (cleanMessage.length > 2000) { setError('Message trop long : 2 000 caractères maximum.'); return; }
    if (LINK_RE.test(cleanMessage)) { setError('Les liens ne sont pas acceptés dans ce formulaire. Décris le souci sans lien.'); return; }

    setLoading(true);
    setError('');
    try {
      await sendContactMessage({ name: cleanName, email: cleanEmail, message: cleanMessage, website });
      setSent(true);
      setMessage('');
    } catch (err: any) {
      setError(err?.message || 'Message impossible à envoyer pour le moment. Réessaie dans quelques minutes.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal-box contact-modal" role="dialog" aria-modal="true" aria-label="Nous contacter">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-3xl mb-1">✉️</div>
            <h2 className="modal-title font-black text-xl">Nous contacter</h2>
            <p className="text-xs text-white/70 mt-1">
              Un souci de connexion, d’e-mail ou de partie ? Écris à Xavier. Ton message part vers {CONTACT_EMAIL}.
            </p>
          </div>
          <button type="button" className="hdr-btn ghost" onClick={onClose} aria-label="Fermer">✕</button>
        </div>

        {sent ? (
          <div className="mt-4 space-y-3">
            <div className="bg-emerald-500/20 text-emerald-100 border border-emerald-400/40 rounded-xl p-3 text-sm font-bold" role="status">
              ✅ Message envoyé, Xavier te répondra dès que possible.
            </div>
            <button type="button" className="btn btn-primary w-full py-3 text-sm font-black justify-center" onClick={onClose}>Fermer</button>
          </div>
        ) : (
          <form onSubmit={submit} className="text-left space-y-3 mt-4">
            {error && (
              <div className="bg-red-500/20 text-red-200 border border-red-500/40 rounded-xl p-2.5 text-xs font-bold" role="alert">⚠️ {error}</div>
            )}
            <div>
              <label className="text-[11px] font-bold text-white/80 uppercase tracking-wider block mb-1" htmlFor="contact-name">Prénom ou pseudo</label>
              <input id="contact-name" className="inp" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required autoComplete="nickname" placeholder="ex: Sophie" />
            </div>
            <div>
              <label className="text-[11px] font-bold text-white/80 uppercase tracking-wider block mb-1" htmlFor="contact-email">Adresse e-mail de réponse</label>
              <input id="contact-email" type="email" className="inp" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" inputMode="email" placeholder="ex: joueur@exemple.com" />
            </div>
            <div>
              <label className="text-[11px] font-bold text-white/80 uppercase tracking-wider block mb-1" htmlFor="contact-message">Message</label>
              <textarea id="contact-message" className="inp contact-textarea" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={2000} required rows={6} placeholder="Explique le souci : connexion, e-mail non reçu, partie bloquée…" />
              <div className="text-[11px] text-white/60 text-right">{message.trim().length} / 2000 · aucun lien ni pièce jointe</div>
            </div>
            <label className="contact-honeypot" aria-hidden="true">
              Site web
              <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
            </label>
            <button type="submit" className="btn btn-primary w-full py-3 text-sm font-black justify-center" disabled={loading}>
              {loading ? '⏳ Envoi…' : '📨 Envoyer le message'}
            </button>
          </form>
        )}

        <LegalLinks className="mt-3" hideContact onOpenContact={() => undefined} onOpenLegal={onOpenLegal} />
      </div>
    </div>
  );
};
