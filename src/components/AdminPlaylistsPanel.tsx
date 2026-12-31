import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { PLAYLIST_GAME_TYPES as ALL_PLAYLIST_GAME_TYPES, PlaylistGameType } from '../types';
// Survie : playlists longues embarquées et vérifiées, hors génération admin.
const PLAYLIST_GAME_TYPES = ALL_PLAYLIST_GAME_TYPES.filter((g) => g !== 'blind_survie');
import { GAMES, ts } from '../lib/constants';
import {
  categoryMoveImbalanceWarning,
  isCategoryVisible,
  isSeasonalCategory,
  nextMixTitle,
  PLAYLIST_SIZES,
  sortCategoriesForAdmin,
} from '../lib/categories';
import {
  filterAndSortPlaylists,
  normalizeAdminSearch,
  PLAYLIST_SORTS,
  PlaylistSort,
} from '../lib/admin';
import {
  AdminPlaylistSummary,
  createPlaylistCategory,
  deletePackAdmin,
  deletePlaylistCategory,
  duplicatePack,
  listAdminPlaylists,
  listPlaylistCategories,
  PlaylistCategoryWithCount,
  renamePlaylistCategory,
  savePackAdmin,
  setPlaylistCategoryVisibility,
  updatePackAdmin,
  CONFIG_REF,
  dbGet,
} from '../lib/api';
import { generatePack } from '../lib/packGeneration';
import { normalizeStudioConfig } from '../lib/aiStudio';
import { AdminPlaylistDetailModal } from './AdminPlaylistDetailModal';
import { AdminQualityPanel } from './AdminQualityPanel';
import { AdminAccordion } from './AdminAccordion';

// Bibliothèque admin : visibilité des catégories, génération IA,
// recherche/filtres/tris sur toutes les playlists.
export const AdminPlaylistsPanel: React.FC = () => {
  // Jeu de génération + gestion des catégories
  const [gameType, setGameType] = useState<PlaylistGameType>('blindtest');
  const [categoriesByGame, setCategoriesByGame] = useState<
    Partial<Record<PlaylistGameType, PlaylistCategoryWithCount[]>>
  >({});
  const [packs, setPacks] = useState<AdminPlaylistSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [theme, setTheme] = useState('');
  const [genCategoryId, setGenCategoryId] = useState('');
  const [categoryQuery, setCategoryQuery] = useState('');

  // Recherche playlists
  const [query, setQuery] = useState('');
  const [filterGame, setFilterGame] = useState<PlaylistGameType | 'all'>('all');
  const [filterCategoryId, setFilterCategoryId] = useState('all');
  const [sort, setSort] = useState<PlaylistSort>('title');
  const [detailPlaylistId, setDetailPlaylistId] = useState<string | null>(null);

  const categories = categoriesByGame[gameType] || [];
  const adminCategories = useMemo(() => sortCategoriesForAdmin(categories), [categories]);
  const visibleAdminCategories = useMemo(() => {
    const q = normalizeAdminSearch(categoryQuery);
    if (!q) return adminCategories;
    return adminCategories.filter((cat) =>
      normalizeAdminSearch(`${cat.name} ${GAMES[gameType].name}`).includes(q)
    );
  }, [adminCategories, categoryQuery, gameType]);

  const load = useCallback(async () => {
    setLoading(true);
    const [lists, summaries] = await Promise.all([
      Promise.all(
        PLAYLIST_GAME_TYPES.map((g) => listPlaylistCategories(g, { includeHidden: true }))
      ),
      listAdminPlaylists(),
    ]);
    const byGame: Partial<Record<PlaylistGameType, PlaylistCategoryWithCount[]>> = {};
    PLAYLIST_GAME_TYPES.forEach((g, i) => { byGame[g] = lists[i]; });
    setCategoriesByGame(byGame);
    setPacks(summaries);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    setGenCategoryId((prev) =>
      categories.some((c) => c.id === prev) ? prev : adminCategories[0]?.id || ''
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameType, categoriesByGame]);

  const act = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label);
    try { await fn(); await load(); } catch (e: any) { alert(e?.message || 'Action impossible'); }
    setBusy('');
  };

  const filterCategoryOptions = useMemo(() => {
    const games = filterGame === 'all' ? PLAYLIST_GAME_TYPES : [filterGame];
    return games.flatMap((g) =>
      sortCategoriesForAdmin(categoriesByGame[g] || []).map((c) => ({ ...c, gameLabel: GAMES[g].name }))
    );
  }, [categoriesByGame, filterGame]);

  const visiblePacks = useMemo(
    () => filterAndSortPlaylists(packs, {
      query,
      gameType: filterGame,
      categoryId: filterCategoryId,
      sort,
    }),
    [packs, query, filterGame, filterCategoryId, sort]
  );

  const handleCreateCategory = () => {
    const name = prompt('Nom de la nouvelle catégorie :');
    if (!name?.trim()) return;
    act('cat', () => createPlaylistCategory(gameType, name.trim()));
  };

  const handleGenerate = async () => {
    const cat = categories.find((c) => c.id === genCategoryId);
    if (!cat) return;
    const genTheme = theme.trim() || cat.name;
    const noel = isSeasonalCategory(cat);
    // Hors Noël, aucun thème étranger dans le nom ni dans le thème
    // enregistré : la playlist s'appellera « Catégorie — Mix N ».
    if (!noel && genTheme !== cat.name) {
      const okTheme = confirm(
        `Thème « ${genTheme} » différent de la catégorie « ${cat.name} ».\n` +
        `La playlist générée s'appellera « ${nextMixTitle(packs.filter((p) => p.categoryId === cat.id).map((p) => p.title), cat.name)} » ` +
        `et son thème enregistré sera « ${cat.name} ». Continuer ?`
      );
      if (!okTheme) return;
    }
    setBusy('gen');
    try {
      const raw = await dbGet<any>(`${CONFIG_REF}/prompts/${gameType}`);
      const studio = normalizeStudioConfig(gameType, raw);
      const pack = await generatePack(gameType, genTheme, PLAYLIST_SIZES[gameType], studio.settings.generation.difficulty, setBusy, studio);
      if (pack.questions.length !== PLAYLIST_SIZES[gameType]) {
        throw new Error(
          `Génération incomplète : ${pack.questions.length} titre(s) au lieu de ${PLAYLIST_SIZES[gameType]}. Rien n'a été enregistré.`
        );
      }
      const siblings = packs.filter((p) => p.categoryId === cat.id);
      const title = noel
        ? `${cat.name} — ${siblings.length + 1}`
        : nextMixTitle(siblings.map((p) => p.title), cat.name);
      const ok = await savePackAdmin({
        id: 's' + ts() + Math.random().toString(36).slice(2, 7),
        title, gameType, categoryId: cat.id, count: pack.questions.length,
        savedAt: ts(), questions: pack.questions, theme: noel ? genTheme : cat.name,
        difficulty: studio.settings.generation.difficulty, source: 'generated', verified: pack.verified,
      });
      if (!ok) throw new Error('Enregistrement refusé par le serveur.');
      setTheme('');
      await load();
    } catch (e: any) { alert(e?.message || 'Génération impossible'); }
    setBusy('');
  };

  const handleMovePlaylist = (pack: AdminPlaylistSummary, destCategoryId: string) => {
    if (!destCategoryId || destCategoryId === pack.categoryId) return;
    const dest = (categoriesByGame[pack.gameType] || []).find((c) => c.id === destCategoryId);
    const source = (categoriesByGame[pack.gameType] || []).find((c) => c.id === pack.categoryId);
    if (!dest) return;
    const sourceCount = packs.filter((p) => p.categoryId === pack.categoryId).length;
    const destSiblings = packs.filter((p) => p.categoryId === dest.id);
    const warning = categoryMoveImbalanceWarning(
      source?.name || 'À classer',
      sourceCount,
      dest.name,
      destSiblings.length
    );
    const renameNote = isSeasonalCategory(dest)
      ? ''
      : `\nElle sera renommée « ${nextMixTitle(destSiblings.map((p) => p.title), dest.name)} ».`;
    if (warning && !confirm(`${warning}${renameNote}\n\nDéplacer quand même ?`)) return;
    act('pack', async () => {
      const result = await updatePackAdmin(pack.id, { categoryId: dest.id });
      if (result.warning) alert(result.warning);
    });
  };

  const promptExact = (action: string, expected: string, extra = ''): string | null => {
    const typed = prompt(`${action} « ${expected} » ?${extra}\n\nTape exactement ce nom pour confirmer :`);
    if (typed === null) return null;
    if (typed !== expected) {
      alert(`Confirmation refusée : « ${typed} » ≠ « ${expected} ». Rien n'a été supprimé.`);
      return null;
    }
    return typed;
  };

  return (
    <div>
      <div className="pill-row mb-3">
        {PLAYLIST_GAME_TYPES.map((g) => (
          <button key={g} type="button" className={`pill ${gameType === g ? 'active' : ''}`} onClick={() => setGameType(g)}>
            {GAMES[g].emoji} {GAMES[g].name}
          </button>
        ))}
      </div>

      <div className="admin-accordions">
        <AdminAccordion icon="👁️" title="Visibilité des catégories" detail={`${GAMES[gameType].name} · ${categories.length} catégories`}>
      <div className="admin-section admin-visibility-section">
        <div className="admin-visibility-head">
          <div>
            <div className="admin-section-title admin-visibility-title">👁️ Visibilité des catégories</div>
            <div className="admin-visibility-sub">{GAMES[gameType].emoji} {GAMES[gameType].name} · {categories.length} catégories</div>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" disabled={!!busy} onClick={handleCreateCategory}>➕ Nouvelle</button>
        </div>
        <input
          className="inp admin-category-search"
          type="search"
          placeholder="Rechercher une catégorie…"
          value={categoryQuery}
          onChange={(e) => setCategoryQuery(e.target.value)}
          aria-label="Rechercher une catégorie"
        />
        <p className="admin-visibility-note">Une catégorie masquée n’est pas proposée aux joueurs. Ses playlists sont conservées.</p>
        {loading ? <div className="text-center py-4"><span className="spin-icon">⏳</span></div> : visibleAdminCategories.length === 0 ? (
          <div className="text-white/70 text-center py-4">Aucune catégorie ne correspond à cette recherche.</div>
        ) : visibleAdminCategories.map((cat) => {
          const visible = isCategoryVisible(cat);
          return (
            <div key={cat.id} className="a-item admin-category-item">
              <div className="admin-category-emoji" aria-hidden="true">{cat.emoji || '🎵'}</div>
              <div className="a-item-info">
                <div className="a-item-name">
                  {cat.name}{' '}
                  <span className="text-[10px] bg-[var(--dark)] py-0.5 px-1.5 rounded-md">
                    {visible ? '👁️ VISIBLE' : '🙈 MASQUÉE'}
                  </span>
                </div>
                <div className="a-item-meta">
                  {cat.playlistCount} playlist{cat.playlistCount > 1 ? 's' : ''} · {visible ? 'proposée aux joueurs' : 'non proposée aux joueurs'}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={visible}
                aria-label={`Catégorie ${cat.name} visible aux joueurs`}
                title={visible ? `Masquer ${cat.name} aux joueurs` : `Réafficher ${cat.name} aux joueurs`}
                disabled={!!busy}
                className={`cfg-toggle ${visible ? 'on' : ''}`}
                onClick={() => act('cat', async () => {
                  const r = await setPlaylistCategoryVisibility(cat.id, !visible);
                  if (!r.ok) alert(r.error || 'Modification impossible');
                })}
              />
              <button type="button" className="btn-sm btn-secondary admin-category-action" onClick={() => {
                const name = prompt('Renommer la catégorie (ses playlists « — Mix N » suivront) :', cat.name);
                if (name?.trim()) act('cat', () => renamePlaylistCategory(cat.id, name.trim()));
              }}>Renommer</button>
              <button type="button" className="btn-icon" title={`Supprimer la catégorie ${cat.name}`} onClick={() => {
                const typed = promptExact('Supprimer la catégorie', cat.name);
                if (!typed) return;
                act('cat', async () => {
                  const r = await deletePlaylistCategory(cat.id, typed);
                  if (!r.ok) alert(r.error || 'Suppression impossible');
                });
              }}>🗑</button>
            </div>
          );
        })}
      </div>
        </AdminAccordion>
        <AdminAccordion icon="🔎" title="Contrôle qualité des playlists" detail="Extraits, doublons, noms et tailles, sans modification automatique">
          <AdminQualityPanel onOpenPlaylist={setDetailPlaylistId} />
        </AdminAccordion>
        <AdminAccordion icon="✨" title={`Générer une playlist (${PLAYLIST_SIZES[gameType]} titres)`} detail="Catégorie et thème de génération">
      <div className="admin-section">
        <div className="admin-section-title">✨ Générer une playlist ({PLAYLIST_SIZES[gameType]} titres)</div>
        <div className="flex flex-col gap-2">
          <select className="inp mb-0" value={genCategoryId} onChange={(e) => setGenCategoryId(e.target.value)} aria-label="Catégorie de génération">
            {adminCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.emoji} {c.name}{isCategoryVisible(c) ? '' : ' 🙈 masquée'} ({c.playlistCount})
              </option>
            ))}
          </select>
          <input className="inp mb-0" placeholder="Thème (vide = nom de la catégorie)" value={theme} onChange={(e) => setTheme(e.target.value)} />
          <button type="button" className="btn btn-primary mb-0" disabled={!!busy || !genCategoryId} onClick={handleGenerate}>
            {busy && busy !== 'cat' ? `⏳ ${busy}` : '✨ Générer et ranger dans la catégorie'}
          </button>
        </div>
      </div>
        </AdminAccordion>
      </div>

      {/* Recherche / filtres / tri sur toute la bibliothèque */}
      <div className="admin-section">
        <div className="admin-section-title">
          🔎 Playlists ({visiblePacks.length}{visiblePacks.length !== packs.length ? ` / ${packs.length}` : ''})
        </div>
        <div className="admin-search-row">
          <input
            className="inp mb-0"
            type="search"
            placeholder="Rechercher un titre, un thème, une catégorie…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Rechercher une playlist"
          />
          <select
            className="inp mb-0"
            value={sort}
            onChange={(e) => setSort(e.target.value as PlaylistSort)}
            aria-label="Trier les playlists"
          >
            {PLAYLIST_SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </div>
        <div className="admin-search-row">
          <select
            className="inp mb-0"
            value={filterGame}
            onChange={(e) => {
              setFilterGame(e.target.value as PlaylistGameType | 'all');
              setFilterCategoryId('all');
            }}
            aria-label="Filtrer par jeu"
          >
            <option value="all">Tous les jeux</option>
            {PLAYLIST_GAME_TYPES.map((g) => (
              <option key={g} value={g}>{GAMES[g].emoji} {GAMES[g].name}</option>
            ))}
          </select>
          <select
            className="inp mb-0"
            value={filterCategoryId}
            onChange={(e) => setFilterCategoryId(e.target.value)}
            aria-label="Filtrer par catégorie"
          >
            <option value="all">Toutes les catégories</option>
            {filterCategoryOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.emoji} {c.name}{filterGame === 'all' ? ` (${c.gameLabel})` : ''}
                {isCategoryVisible(c) ? '' : ' 🙈 masquée'} ({c.playlistCount})
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="text-center py-6"><span className="spin-icon">⏳</span></div>
        ) : visiblePacks.length === 0 ? (
          <div className="text-white/70 text-center py-5">Aucune playlist ne correspond à ces critères.</div>
        ) : (
          <>
          {visiblePacks.length > 100 && (
            <p className="text-xs text-white/70 mb-3">
              100 premières playlists affichées sur {visiblePacks.length} : précise la recherche ou les filtres pour voir les autres.
            </p>
          )}
          {visiblePacks.slice(0, 100).map((p) => {
            const sameGameCats = sortCategoriesForAdmin(categoriesByGame[p.gameType] || []);
            return (
              <div key={p.id} className="a-item">
                <div className="a-item-info">
                  <div className="a-item-name">{p.title}</div>
                  <div className="a-item-meta">
                    {GAMES[p.gameType].emoji} {GAMES[p.gameType].name}
                    {p.categoryName ? ` · ${p.categoryName}` : ' · ⚠️ À classer'}
                    {p.categoryVisible === false ? ' 🙈 masquée' : ''} · {p.count} titres
                    {p.plays ? ` · ▶️ ${p.plays}` : ''}{p.bestScore ? ` · 🏆 ${p.bestScore}` : ''}
                  </div>
                  <div className="pack-actions">
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => setDetailPlaylistId(p.id)}>
                      Aperçu
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => {
                      const title = prompt(
                        p.categoryName && !isSeasonalCategory({ id: p.categoryId || '', name: p.categoryName })
                          ? `Renommer la playlist (format imposé hors Noël : « ${p.categoryName} — Mix N ») :`
                          : 'Renommer la playlist :',
                        p.title
                      );
                      if (title?.trim()) act('pack', () => updatePackAdmin(p.id, { title: title.trim() }));
                    }}>Renommer</button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => act('pack', () => duplicatePack(p.id))}>Dupliquer</button>
                    <select
                      className="inp mb-0"
                      style={{ width: 'auto', padding: '6px 10px' }}
                      value={p.categoryId || ''}
                      onChange={(e) => handleMovePlaylist(p, e.target.value)}
                      title="Déplacer vers une catégorie"
                      aria-label={`Déplacer ${p.title} vers une catégorie`}
                    >
                      {!p.categoryId && <option value="" disabled>⚠️ À classer</option>}
                      {sameGameCats.map((c) => (
                        <option key={c.id} value={c.id}>→ {c.name}{isCategoryVisible(c) ? '' : ' 🙈'}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-icon"
                  title={`Supprimer ${p.title} (corbeille 30 jours)`}
                  onClick={() => {
                    const typed = promptExact(
                      'Supprimer la playlist',
                      p.title,
                      '\nElle partira dans la corbeille 30 jours, restaurable depuis l’onglet Corbeille.'
                    );
                    if (!typed) return;
                    act('pack', async () => {
                      const r = await deletePackAdmin(p.id, typed);
                      if (!r.ok) alert(r.error || 'Suppression impossible');
                    });
                  }}
                >🗑</button>
              </div>
            );
          })}
          </>
        )}
      </div>
      <AdminPlaylistDetailModal
        playlistId={detailPlaylistId}
        onClose={() => setDetailPlaylistId(null)}
        onChanged={() => void load()}
      />
    </div>
  );
};
