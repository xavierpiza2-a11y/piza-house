import React, { useCallback, useEffect, useState } from 'react';
import {
  AdminTvScreens,
  getAdminTvScreens,
  revokeAdminTvScreen,
  revokeAllAdminTvScreens,
} from '../lib/api';

type Pending =
  | { kind: 'one'; id: string; shortId: string; label: string }
  | { kind: 'all' };

function formatDate(value?: number): string {
  return value ? new Date(value).toLocaleString('fr-FR') : 'inconnue';
}

export const AdminTvPanel: React.FC = () => {
  const [data, setData] = useState<AdminTvScreens>({ screens: [], pairings: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  const [confirmName, setConfirmName] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setData(await getAdminTvScreens());
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const expected = pending?.kind === 'all' ? 'TOUS LES ÉCRANS' : pending?.shortId || '';

  const apply = async () => {
    if (!pending || confirmName.trim() !== expected) return;
    setSaving(true);
    setError('');
    const result = pending.kind === 'all'
      ? await revokeAllAdminTvScreens(confirmName.trim())
      : await revokeAdminTvScreen(pending.id, confirmName.trim());
    setSaving(false);
    if (!result.ok) {
      setError(result.error || 'Déconnexion impossible.');
      return;
    }
    setMessage(
      pending.kind === 'all'
        ? 'Tous les écrans TV et appairages en attente ont été déconnectés.'
        : 'Écran TV déconnecté.'
    );
    setPending(null);
    setConfirmName('');
    await load();
  };

  return (
    <section className="admin-section">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="admin-section-title mb-0">Écrans TV appairés</div>
          <div className="text-xs text-white/70 mt-1">
            {data.screens.filter((screen) => screen.state === 'active').length} écran(s) actif(s)
            {data.pairings.length ? ` · ${data.pairings.length} appairage(s) en attente ou expiré(s)` : ''}
          </div>
        </div>
        <div className="flex gap-1.5">
          <button type="button" className="btn-sm btn-ghost" onClick={() => void load()}>Actualiser</button>
          {(data.screens.length > 0 || data.pairings.length > 0) && (
            <button
              type="button"
              className="btn-sm btn-danger"
              onClick={() => {
                setPending({ kind: 'all' });
                setConfirmName('');
              }}
            >
              Tout déconnecter
            </button>
          )}
        </div>
      </div>

      {error && <div className="admin-alert admin-alert-error">{error}</div>}
      {message && <div className="admin-alert admin-alert-ok">{message}</div>}
      {loading ? (
        <div className="admin-empty mt-3">Chargement des écrans TV…</div>
      ) : data.screens.length === 0 && data.pairings.length === 0 ? (
        <div className="admin-empty mt-3">Aucun écran TV appairé pour le moment.</div>
      ) : (
        <div className="admin-tv-list">
          {data.screens.map((screen) => (
            <div key={screen.id} className="admin-tv-card">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <strong className="text-white">Écran {screen.shortId}</strong>
                  <span className={`admin-badge ${screen.state === 'active' ? 'is-ok' : 'is-error'}`}>
                    {screen.state === 'active' ? 'Actif' : 'Expiré'}
                  </span>
                  {screen.roomCode && <span className="admin-badge">Salle {screen.roomCode}</span>}
                </div>
                <div className="text-xs text-white/75 mt-1.5 leading-relaxed">
                  Appairé le {formatDate(screen.createdAt)}<br />
                  Dernière activité : {formatDate(screen.lastSeenAt)}<br />
                  Expire le {formatDate(screen.expiresAt)}
                  {screen.hostUpdatedAt ? <><br />Hôte vu le {formatDate(screen.hostUpdatedAt)}</> : null}
                </div>
              </div>
              <button
                type="button"
                className="btn-sm btn-danger shrink-0"
                onClick={() => {
                  setPending({
                    kind: 'one',
                    id: screen.id,
                    shortId: screen.shortId,
                    label: `l’écran ${screen.shortId}`,
                  });
                  setConfirmName('');
                }}
              >
                Déconnecter
              </button>
            </div>
          ))}
          {data.pairings.map((pairing) => (
            <div key={pairing.id} className="admin-tv-card is-pairing">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <strong className="text-white">Appairage {pairing.shortId}</strong>
                  <span className={`admin-badge ${pairing.state === 'waiting' ? 'is-warning' : 'is-error'}`}>
                    {pairing.state === 'waiting' ? 'En attente' : pairing.state === 'claimed' ? 'Réclamé' : 'Expiré'}
                  </span>
                </div>
                <div className="text-xs text-white/75 mt-1.5">
                  Créé le {formatDate(pairing.createdAt)} · expire le {formatDate(pairing.expiresAt)}
                </div>
              </div>
              <button
                type="button"
                className="btn-sm btn-danger shrink-0"
                onClick={() => {
                  setPending({
                    kind: 'one',
                    id: pairing.id,
                    shortId: pairing.shortId,
                    label: `l’appairage ${pairing.shortId}`,
                  });
                  setConfirmName('');
                }}
              >
                Annuler
              </button>
            </div>
          ))}
        </div>
      )}

      {pending && (
        <div className="admin-confirm-box">
          <div className="font-black text-white">Confirmation</div>
          <p className="text-sm text-white/80">
            {pending.kind === 'all'
              ? 'Tous les écrans TV devront être appairés à nouveau.'
              : `Déconnecter ${pending.label} ? Il devra être appairé à nouveau.`}
          </p>
          <label className="admin-label" htmlFor="confirm-tv">
            Tape exactement : {expected}
          </label>
          <input
            id="confirm-tv"
            className="inp"
            value={confirmName}
            onChange={(e) => setConfirmName(e.target.value)}
            autoComplete="off"
          />
          <div className="flex gap-2 mt-3">
            <button type="button" className="btn btn-secondary flex-1" onClick={() => setPending(null)}>
              Annuler
            </button>
            <button
              type="button"
              className="btn btn-danger flex-1"
              disabled={saving || confirmName.trim() !== expected}
              onClick={() => void apply()}
            >
              {saving ? 'Déconnexion…' : 'Confirmer'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
