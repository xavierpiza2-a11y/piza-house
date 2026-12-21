import React, { useEffect, useState } from 'react';
import { CONTACT_EMAIL, LEGAL_PAGES, type LegalPage } from '../lib/legal';

interface LegalModalProps {
  isOpen: boolean;
  initialPage?: LegalPage;
  onClose: () => void;
  onOpenContact?: () => void;
}

const TABS: { id: LegalPage; label: string }[] = [
  { id: 'mentions', label: 'Mentions légales' },
  { id: 'conditions', label: 'Conditions' },
  { id: 'confidentialite', label: 'Confidentialité' },
];

export const LegalModal: React.FC<LegalModalProps> = ({ isOpen, initialPage = 'mentions', onClose, onOpenContact }) => {
  const [page, setPage] = useState<LegalPage>(initialPage);

  useEffect(() => {
    if (isOpen) setPage(initialPage);
  }, [isOpen, initialPage]);

  if (!isOpen) return null;
  const content = LEGAL_PAGES[page];

  return (
    <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal-box legal-modal" role="dialog" aria-modal="true" aria-label={content.title}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-3xl mb-1">⚖️</div>
            <h2 className="modal-title font-black text-xl">{content.title}</h2>
          </div>
          <button type="button" className="hdr-btn ghost" onClick={onClose} aria-label="Fermer">✕</button>
        </div>

        <div className="legal-tabs" role="tablist" aria-label="Informations légales">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={page === tab.id}
              className={page === tab.id ? 'is-active' : ''}
              onClick={() => setPage(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="legal-content">
          <p className="legal-intro">{content.intro}</p>
          {content.sections.map((section) => (
            <section key={section.title}>
              <h3>{section.title}</h3>
              {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            </section>
          ))}
          <p className="legal-contact-line">
            Contact : <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
          </p>
        </div>

        {onOpenContact && (
          <button type="button" className="btn btn-primary w-full py-3 text-sm font-black justify-center" onClick={onOpenContact}>
            ✉️ Nous contacter
          </button>
        )}
      </div>
    </div>
  );
};

interface LegalLinksProps {
  onOpenLegal: (page: LegalPage) => void;
  onOpenContact: () => void;
  className?: string;
  hideContact?: boolean;
}

export const LegalLinks: React.FC<LegalLinksProps> = ({ onOpenLegal, onOpenContact, className = '', hideContact = false }) => (
  <nav className={`legal-links ${className}`} aria-label="Contact et informations légales">
    {!hideContact && <><button type="button" onClick={onOpenContact}>✉️ Nous contacter</button><span aria-hidden="true">·</span></>}
    <button type="button" onClick={() => onOpenLegal('mentions')}>Mentions légales</button>
    <span aria-hidden="true">·</span>
    <button type="button" onClick={() => onOpenLegal('conditions')}>Conditions</button>
    <span aria-hidden="true">·</span>
    <button type="button" onClick={() => onOpenLegal('confidentialite')}>Confidentialité</button>
  </nav>
);
