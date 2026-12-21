import React, { useMemo, useState } from 'react';
import { AdminQualityReport, runAdminQualityCheck } from '../lib/api';
import { normalizeAdminSearch } from '../lib/admin';
import { GAMES } from '../lib/constants';

const KIND_LABELS: Record<string, string> = {
  'missing-preview': 'Extraits absents',
  explicit: 'Titres explicites',
  duplicate: 'Doublons internes',
  'outside-category': 'Hors catégorie',
  'category-check': 'Catégorie à vérifier',
  'invalid-track': 'Titres invalides',
  'invalid-answer': 'Réponses invalides',
  'title-mismatch': 'Titre différent sur Deezer',
  'artist-mismatch': 'Réponse à vérifier',
  'wrong-size': 'Tailles inhabituelles',
  'title-format': 'Noms non conformes (Mix)',
  'title-size-mismatch': 'Tailles annoncées incohérentes',
  'theme-mismatch': 'Thèmes étrangers à la catégorie',
  'duplicate-title': 'Numéros Mix en double',
  'category-imbalance': 'Catégories déséquilibrées',
  'missing-category': 'Catégories manquantes',
  'metadata-unavailable': 'Métadonnées Deezer absentes',
};

interface Props {
  onOpenPlaylist: (playlistId: string) => void;
}

export const AdminQualityPanel: React.FC<Props> = ({ onOpenPlaylist }) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState<AdminQualityReport | null>(null);
  const [severity, setSeverity] = useState<'all' | 'error' | 'warning'>('all');
  const [kind, setKind] = useState('all');
  const [search, setSearch] = useState('');
  const [visibleCount, setVisibleCount] = useState(100);

  const run = async () => {
    setOpen(true);
    setLoading(true);
    setError('');
    const result = await runAdminQualityCheck();
    setLoading(false);
    if (!result.ok || !result.report) {
      setError(result.error || 'Contrôle qualité impossible.');
      return;
    }
    setReport(result.report);
    setVisibleCount(100);
  };

  const filtered = useMemo(() => {
    if (!report) return [];
    const needle = normalizeAdminSearch(search);
    return report.issues.filter((issue) => {
      if (severity !== 'all' && issue.severity !== severity) return false;
      if (kind !== 'all' && issue.kind !== kind) return false;
      if (!needle) return true;
      return normalizeAdminSearch(
        `${issue.playlistTitle} ${issue.categoryName || ''} ${issue.trackTitle || ''} ${issue.answer || ''} ${issue.message}`
      ).includes(needle);
    });
  }, [report, severity, kind, search]);

  return (
    <section className="admin-section admin-quality-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="admin-section-title mb-0">Contrôle qualité des playlists</div>
          <div className="text-xs text-white/70 mt-1">
            Extraits, titres explicites, doublons, noms « Catégorie — Mix N », tailles annoncées, thèmes et équilibre des catégories (10 par catégorie). Aucune modification automatique.
          </div>
        </div>
        <div className="flex gap-1.5">
          {report && (
            <button type="button" className="btn-sm btn-ghost" onClick={() => setOpen((value) => !value)}>
              {open ? 'Masquer' : 'Afficher le rapport'}
            </button>
          )}
          <button type="button" className="btn btn-primary" disabled={loading} onClick={() => void run()}>
            {loading ? 'Contrôle en cours…' : 'Lancer le contrôle'}
          </button>
        </div>
      </div>

      {loading && (
        <div className="admin-empty mt-3">
          Vérification des titres sur Deezer… Cela peut prendre un moment pour toutes les playlists.
        </div>
      )}
      {error && <div className="admin-alert admin-alert-error">{error}</div>}

      {open && report && !loading && (
        <div className="mt-3">
          <div className="admin-quality-summary">
            <div><strong>{report.playlists}</strong><span>playlists</span></div>
            <div><strong>{report.tracks}</strong><span>titres</span></div>
            <div className="is-error"><strong>{report.errors}</strong><span>erreurs</span></div>
            <div className="is-warning"><strong>{report.warnings}</strong><span>à vérifier</span></div>
          </div>
          <div className="text-xs text-white/65 mt-2">
            Contrôle du {new Date(report.checkedAt).toLocaleString('fr-FR')} · {report.uniqueTracks} titres Deezer uniques vérifiés.
            {report.truncated ? ' Rapport limité aux 1 000 premiers constats.' : ''}
          </div>

          {report.issues.length === 0 ? (
            <div className="admin-alert admin-alert-ok">Aucun problème détecté.</div>
          ) : (
            <>
              <div className="flex flex-wrap gap-1.5 mt-3">
                {Object.entries(report.byKind)
                  .sort((a, b) => b[1] - a[1])
                  .map(([issueKind, count]) => (
                    <button
                      key={issueKind}
                      type="button"
                      className={`admin-filter-chip ${kind === issueKind ? 'is-active' : ''}`}
                      onClick={() => {
                        setKind(kind === issueKind ? 'all' : issueKind);
                        setVisibleCount(100);
                      }}
                    >
                      {KIND_LABELS[issueKind] || issueKind} · {count}
                    </button>
                  ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-3">
                <input
                  className="inp sm:col-span-2"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setVisibleCount(100);
                  }}
                  placeholder="Rechercher une playlist, un titre, une réponse…"
                />
                <select
                  className="inp"
                  value={severity}
                  onChange={(e) => {
                    setSeverity(e.target.value as typeof severity);
                    setVisibleCount(100);
                  }}
                >
                  <option value="all">Erreurs et vérifications</option>
                  <option value="error">Erreurs seulement</option>
                  <option value="warning">À vérifier seulement</option>
                </select>
              </div>
              <div className="text-xs text-white/70 mt-2">
                {filtered.length} constat(s) affiché(s) avec ces filtres.
              </div>
              <div className="admin-quality-list">
                {filtered.slice(0, visibleCount).map((issue) => (
                  <div key={issue.id} className={`admin-quality-issue is-${issue.severity}`}>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`admin-badge ${issue.severity === 'error' ? 'is-error' : 'is-warning'}`}>
                          {issue.severity === 'error' ? 'Erreur' : 'À vérifier'}
                        </span>
                        <span className="text-xs font-extrabold text-white/85">
                          {KIND_LABELS[issue.kind] || issue.kind}
                        </span>
                      </div>
                      <div className="font-bold text-white mt-1 break-words">
                        {issue.playlistTitle}
                        {issue.trackIndex !== undefined ? ` · titre ${issue.trackIndex + 1}` : ''}
                      </div>
                      <div className="text-xs text-white/70">
                        {GAMES[issue.gameType as keyof typeof GAMES]?.name || issue.gameType}
                        {issue.categoryName ? ` · ${issue.categoryName}` : ''}
                      </div>
                      {issue.trackTitle && (
                        <div className="text-sm text-white/90 mt-1 break-words">
                          {issue.trackTitle}
                          {issue.answer ? <span className="text-[#ffd700]"> — réponse : {issue.answer}</span> : null}
                        </div>
                      )}
                      <div className="text-sm text-white/80 mt-1">{issue.message}</div>
                    </div>
                    <button
                      type="button"
                      className="btn-sm btn-secondary shrink-0"
                      onClick={() => onOpenPlaylist(issue.playlistId)}
                    >
                      Ouvrir
                    </button>
                  </div>
                ))}
              </div>
              {visibleCount < filtered.length && (
                <button
                  type="button"
                  className="btn btn-secondary w-full mt-3"
                  onClick={() => setVisibleCount((count) => count + 100)}
                >
                  Afficher 100 constats de plus
                </button>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
};
