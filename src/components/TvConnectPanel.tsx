import React, { useCallback, useEffect, useState } from 'react';
import { claimTvPairing, getTvHostStatus, revokeTvScreens, type TvHostStatus } from '../lib/api';
import { QrScanner, type QrScanResult } from './QrScanner';

// Écran TV persistant : on l'ouvre une seule fois sur le deuxième écran,
// on l'appaire à l'hôte, puis il suit automatiquement toutes les parties.
// Sur l'accueil (`collapsible`), le bloc est réduit à une ligne dépliante :
// l'état d'appairage reste visible, le détail ne s'ouvre que si besoin.
export const TvConnectPanel: React.FC<{ compact?: boolean; collapsible?: boolean }> = ({
  compact = false,
  collapsible = false,
}) => {
  const [code, setCode] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(!collapsible);
  const [hostStatus, setHostStatus] = useState<TvHostStatus | null>(null);

  const refreshHostStatus = useCallback(async () => {
    const next = await getTvHostStatus();
    if (next) setHostStatus(next);
  }, []);

  useEffect(() => {
    void refreshHostStatus();
  }, [refreshHostStatus]);

  const pairedLabel = !hostStatus
    ? 'État inconnu'
    : hostStatus.pairedScreens > 0
      ? hostStatus.pairedScreens > 1
        ? `${hostStatus.pairedScreens} écrans connectés`
        : 'Connecté'
      : hostStatus.pendingPairings > 0
        ? 'Appairage en cours'
        : 'Non connecté';
  const pairedClass = hostStatus && hostStatus.pairedScreens > 0
    ? 'is-paired'
    : hostStatus && hostStatus.pendingPairings > 0
      ? 'is-pending'
      : '';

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
      void refreshHostStatus();
    } else {
      setStatus('Code TV introuvable ou expiré. Vérifie le code affiché sur la TV.');
    }
  };

  const handleScan = async (result: QrScanResult) => {
    if (result.type === 'join') {
      setStatus('Ce QR code est celui d\'une salle : choisis un jeu, puis « Rejoindre une partie » pour le scanner.');
      return;
    }
    if (busy) return;
    setBusy(true);
    setStatus('Connexion de l\'écran TV…');
    const ok = await claimTvPairing({ pairingId: result.tvPairId, code: result.pairCode });
    setBusy(false);
    setStatus(ok
      ? '✅ Écran TV connecté : il suivra automatiquement tes parties.'
      : 'Appairage TV expiré ou déjà utilisé. Relance l\'écran TV et rescanne son QR code.');
    if (ok) void refreshHostStatus();
  };

  const revoke = async () => {
    if (busy || !confirm('Déconnecter tous les écrans TV appairés à cet appareil ?')) return;
    setBusy(true);
    const ok = await revokeTvScreens();
    setBusy(false);
    setStatus(ok ? 'Écrans TV déconnectés.' : 'Impossible de déconnecter les écrans TV pour le moment.');
    if (ok) void refreshHostStatus();
  };

  return (
    <div className={`card dark tv-connect-panel${collapsible ? ' is-collapsible' : ''}${expanded ? ' is-expanded' : ''}`}>
      {collapsible && (
        <button
          type="button"
          className="tv-connect-toggle"
          aria-expanded={expanded}
          aria-label={expanded ? 'Replier le bloc écran TV' : 'Déplier le bloc écran TV'}
          onClick={() => setExpanded((value) => !value)}
        >
          <span className="tv-connect-toggle-title">📺 Écran TV</span>
          <span className={`tv-connect-state ${pairedClass}`}>{pairedLabel}</span>
          <span className="tv-connect-toggle-action">{expanded ? 'Replier ▴' : 'Déplier ▾'}</span>
        </button>
      )}
      {expanded && (
        <div className="tv-connect-body">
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
              Scanne son QR avec le scanner d'appairage ci-dessous, ou tape son code ici.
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
          {!compact && (
            <QrScanner
              className="tv-pair-scanner"
              title="Scanner le QR de la TV"
              description="Scanne le QR code affiché sur la télé pour l'appairer à cet appareil."
              buttonLabel="📷 Scanner le QR TV"
              disabled={busy}
              onScan={(result) => void handleScan(result)}
            />
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm mt-2"
            disabled={busy}
            onClick={() => void revoke()}
          >
            Déconnecter les écrans TV
          </button>
        </div>
      )}
    </div>
  );
};
