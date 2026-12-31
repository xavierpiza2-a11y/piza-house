import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AdminHistoryEntryClient,
  downloadAdminExport,
  getAdminHistory,
} from '../lib/api';
import { normalizeAdminSearch } from '../lib/admin';
import { GAMES } from '../lib/constants';
import { AdminAccordion } from './AdminAccordion';

export const AdminHistoryPanel: React.FC = () => {
  const [history, setHistory] = useState<AdminHistoryEntryClient[]>([]);
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');
  const [game, setGame] = useState('all');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const result = await getAdminHistory();
    setHistory(result.history);
    setNote(result.note || '');
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const needle = normalizeAdminSearch(search);
    return history.filter((entry) => {
      if (game !== 'all' && entry.gameType !== game) return false;
      if (!needle) return true;
      return normalizeAdminSearch(
        `${entry.code} ${entry.title} ${entry.categoryName || ''} ${entry.playlistTitle || ''} ${entry.players.map((p) => p.name).join(' ')}`
      ).includes(needle);
    });
  }, [history, search, game]);

  const exportFile = async (kind: 'playlists' | 'users') => {
    setExporting(kind);
    setError('');
    setMessage('');
    const result = await downloadAdminExport(kind);
    setExporting(null);
    if (!result.ok) setError(result.error || 'Export impossible.');
    else setMessage(kind === 'playlists' ? 'Export des playlists téléchargé.' : 'Export des comptes téléchargé, sans mot de passe ni secret.');
  };

  return (
    <div>
      <div className="admin-accordions">
        <AdminAccordion icon="⬇️" title="Exports téléchargeables" detail="Playlists et comptes, sans mot de passe ni secret">
      <section className="admin-section">
        <div className="admin-section-title">Exports téléchargeables</div>
        <p className="text-sm text-white/75">
          Fichiers JSON. L’export des comptes ne contient ni mot de passe, ni empreinte de mot de passe, ni secret.
        </p>
        <div className="flex flex-wrap gap-2 mt-3">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!!exporting}
            onClick={() => void exportFile('playlists')}
          >
            {exporting === 'playlists' ? 'Préparation…' : 'Exporter les playlists'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!!exporting}
            onClick={() => void exportFile('users')}
          >
            {exporting === 'users' ? 'Préparation…' : 'Exporter les comptes'}
          </button>
        </div>
        {error && <div className="admin-alert admin-alert-error">{error}</div>}
        {message && <div className="admin-alert admin-alert-ok">{message}</div>}
      </section>
        </AdminAccordion>
      </div>

      <section className="admin-section">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="admin-section-title mb-0">Historique des parties terminées</div>
            <div className="text-xs text-white/70 mt-1">{history.length} partie(s) conservée(s), scores compris.</div>
          </div>
          <button type="button" className="btn-sm btn-ghost" onClick={() => void load()}>Actualiser</button>
        </div>
        {note && <div className="admin-alert admin-alert-warning">{note}</div>}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-3">
          <input
            className="inp sm:col-span-2"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un code, un joueur, une playlist…"
          />
          <select className="inp" value={game} onChange={(e) => setGame(e.target.value)}>
            <option value="all">Tous les jeux</option>
            {Object.entries(GAMES).map(([id, game]) => (
              <option key={id} value={id}>{game.name}</option>
            ))}
          </select>
        </div>
        {loading ? (
          <div className="admin-empty mt-3">Chargement de l’historique…</div>
        ) : filtered.length === 0 ? (
          <div className="admin-empty mt-3">Aucune partie terminée dans l’historique avec ces filtres.</div>
        ) : (
          <div className="admin-history-list">
            {filtered.map((entry) => (
              <div key={entry.id} className="admin-history-card">
                <button
                  type="button"
                  className="admin-history-head"
                  onClick={() => setExpanded(expanded === entry.id ? null : entry.id)}
                >
                  <span className="min-w-0 text-left">
                    <span className="block font-extrabold text-white break-words">
                      {GAMES[entry.gameType as keyof typeof GAMES]?.name || entry.gameType} · salle {entry.code}
                    </span>
                    <span className="block text-xs text-white/70 break-words">
                      {new Date(entry.finishedAt).toLocaleString('fr-FR')}
                      {entry.categoryName ? ` · ${entry.categoryName}` : ''}
                      {entry.playlistTitle ? ` · ${entry.playlistTitle}` : ''}
                      {` · ${entry.players.length} joueur(s)`}
                    </span>
                    <span className="block text-xs text-white/70 mt-0.5">
                      {entry.completed
                        ? 'Partie terminée et comptabilisée'
                        : entry.finishReason === 'host_stopped'
                          ? `Arrêtée par l’hôte à ${entry.progress ?? 0}/${entry.total ?? entry.rounds} ${entry.unit === 'numbers' ? 'numéro(s)' : 'manche(s)'} · non comptabilisée`
                          : `Terminée sans fin complète à ${entry.progress ?? 0}/${entry.total ?? entry.rounds} ${entry.unit === 'numbers' ? 'numéro(s)' : 'manche(s)'} · non comptabilisée`}
                    </span>
                    {entry.winner && (
                      <span className="block text-sm text-[#ffd700] mt-0.5">
                        Vainqueur : {entry.winner}
                        {entry.players[0] ? ` (${entry.players[0].score} pts)` : ''}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-white/70">{expanded === entry.id ? '▲' : '▼'}</span>
                </button>
                {expanded === entry.id && (
                  <div className="admin-history-scores">
                    {entry.players.map((player, index) => (
                      <div key={`${player.id}-${index}`} className="admin-history-score">
                        <span>{index + 1}. {player.name}{player.guest ? ' (invité)' : ''}</span>
                        <strong>{player.score} pts</strong>
                      </div>
                    ))}
                    <div className="text-xs text-white/60 mt-2">
                      {entry.progress ?? entry.rounds}/{entry.total ?? entry.rounds} {entry.unit === 'numbers' ? 'numéro(s) tiré(s)' : 'manche(s) jouée(s)'} · commencée le {new Date(entry.createdAt).toLocaleString('fr-FR')}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
