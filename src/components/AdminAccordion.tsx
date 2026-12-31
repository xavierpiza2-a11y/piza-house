import React, { useId, useState } from 'react';

interface AdminAccordionProps {
  title: React.ReactNode;
  detail?: React.ReactNode;
  icon?: React.ReactNode;
  defaultOpen?: boolean;
  className?: string;
  children: React.ReactNode;
}

// Sous-bloc admin repliable : le contenu reste monté quand il est
// fermé, donc aucun réglage, formulaire ou état interne n'est perdu.
export const AdminAccordion: React.FC<AdminAccordionProps> = ({
  title,
  detail,
  icon,
  defaultOpen = false,
  className = '',
  children,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();

  return (
    <section className={`admin-accordion ${open ? 'open' : ''} ${className}`.trim()}>
      <button
        type="button"
        className="admin-accordion-toggle"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((value) => !value)}
      >
        {icon && <span className="admin-accordion-icon" aria-hidden="true">{icon}</span>}
        <span className="admin-accordion-text">
          <strong>{title}</strong>
          {detail && <small>{detail}</small>}
        </span>
        <span className={`admin-accordion-chevron ${open ? 'open' : ''}`} aria-hidden="true">▾</span>
      </button>
      <div id={bodyId} className="admin-accordion-body" hidden={!open}>
        {children}
      </div>
    </section>
  );
};
