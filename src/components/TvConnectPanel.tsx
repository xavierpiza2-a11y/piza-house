import React, { useState } from 'react';
import { claimTvPairing, revokeTvScreens } from '../lib/api';

// Écran TV persistant : on l'ouvre une seule fois sur le deuxième écran,
// on l'appaire à l'hôte, puis il suit automatiquement toutes les parties.
export const TvConnectPanel: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const [code, setCode] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  const claim = async () => {
    const clean = code.trim().toUpperCase();
    if (clean.length < 4 || busy) return;
    setBusy(true);
    setStatus('');
    const ok = await claimTvPairing({ code: clean });
    setBusy(false);
    if (ok) {
      setCode('');
      setStatus('✅ Écran TV connecté : il suivra automatiquement tes parties.');
    } else {
      setStatus('Code TV introuvable ou expiré. Vérifie le code affiché sur la TV.');
    }
  };

  const revoke = async () => {
    if (busy || !confirm('Déconnecter tous les écrans TV appairés à cet appareil ?')) return;
    setBusy(true);
    const ok = await revokeTvScreens();
    setBusy(false);
    setStatus(ok ? 'Écrans TV déconnectés.' : 'Impossible de déconnecter les écrans TV pour le moment.');
  };

  return (
    <div className="card dark tv-connect-panel">
      <a
        className="tv-open-btn"
        href={`${window.location.pathname}?tv=1`}
        target="_blank"
        rel="noreferrer"
      >
        <span className="tv-open-btn-title">📺 Mettre l'écran TV</span>
        <span className="tv-open-btn-sub">
          À ouvrir une seule fois sur la télé ou le deuxième écran : il suivra automatiquement
          chaque jeu et chaque partie que tu lances.
        </span>
      </a>
      {!compact && (
        <p className="text-xs font-bold text-white/75 mt-3">
          Sur un autre appareil, la TV affiche un QR code et un code d'appairage.
          Scanne son QR avec le scanner ci-dessous, ou tape son code ici.
        </p>
      )}
      <div className="flex gap-2 mt-3">
        <input
          className="inp mb-0"
          aria-label="Code d'appairage affiché sur la TV"
          placeholder="Code affiché sur la TV"
          maxLength={12}
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void claim();
          }}
        />
        <button
          type="button"
          className="btn btn-secondary btn-sm shrink-0"
          disabled={busy || code.trim().length < 4}
          onClick={() => void claim()}
        >
          Connecter
        </button>
      </div>
      {status && <p className="text-xs font-bold mt-2" role="status">{status}</p>}
      <button
        type="button"
        className="btn btn-ghost btn-sm mt-2"
        disabled={busy}
        onClick={() => void revoke()}
      >
        Déconnecter les écrans TV
      </button>
    </div>
  );
};
