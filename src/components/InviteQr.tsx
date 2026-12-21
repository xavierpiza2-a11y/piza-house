import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Icon3D } from './Icon3D';

// QR code + lien d'invitation : les invités scannent, choisissent un pseudo, jouent.
// Aucun compte requis.
// showRoomCode : code de la salle en discret sous le QR (salon hôte).
// Sans cette option (TV, pastille de partie), l'affichage est inchangé.
export const InviteQr: React.FC<{ roomCode: string; size?: number; showRoomCode?: boolean }> = ({ roomCode, size = 180, showRoomCode = false }) => {
  const [dataUrl, setDataUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const link = `${window.location.origin}${window.location.pathname}?join=${roomCode}`;

  useEffect(() => {
    QRCode.toDataURL(link, { width: Math.max(220, size * 2), margin: 1 })
      .then(setDataUrl)
      .catch(() => setDataUrl(''));
  }, [link, size]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      prompt('Copie ce lien d\'invitation :', link);
    }
  };

  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Piza-House', text: `Rejoins la partie ${roomCode} !`, url: link });
        return;
      } catch {
        /* partage annulé */
      }
    }
    copy();
  };

  return (
    <div className="card dark invite-qr-card" style={{ textAlign: 'center' }}>
      <div className="invite-qr-title text-[11px] font-extrabold uppercase tracking-wider text-white/70 mb-2">
        📱 Scanne pour rejoindre, sans compte
      </div>
      {dataUrl && (
        <img
          src={dataUrl}
          alt={`QR code pour rejoindre la salle ${roomCode}`}
          width={size}
          height={size}
          className="invite-qr-img"
          style={{ borderRadius: 16, background: '#fff', padding: 8, margin: '0 auto' }}
        />
      )}
      {!dataUrl && (
        <div className="invite-qr-fallback text-xs font-bold text-white/80 break-all">{link}</div>
      )}
      {showRoomCode && (
        <div className="invite-qr-code">
          Code de la salle&nbsp;: <strong>{roomCode}</strong>
        </div>
      )}
      <div className="invite-qr-actions flex gap-2 mt-3">
        <button type="button" className="btn btn-secondary btn-sm flex-1" onClick={copy}>
          {copied ? '✅ Lien copié' : '🔗 Copier le lien'}
        </button>
        <button type="button" className="btn btn-secondary btn-sm flex-1" onClick={share}>
          <Icon3D name="share" size={22} /> Partager
        </button>
      </div>
    </div>
  );
};
