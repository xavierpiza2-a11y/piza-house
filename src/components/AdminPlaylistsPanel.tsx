import React, { useCallback, useEffect, useState } from 'react';
import { PLAYLIST_GAME_TYPES, PlaylistGameType, SavedGame } from '../types';
import { GAMES, ts } from '../lib/constants';
import { PLAYLIST_SIZES } from '../lib/categories';
import {
  createPlaylistCategory, deletePackAdmin, deletePlaylistCategory, duplicatePack,
  listPlaylistCategories, listSavedGames, PlaylistCategoryWithCount,
  renamePlaylistCategory, savePackAdmin, updatePackAdmin, CONFIG_REF, dbGet,
} from '../lib/api';
import { generatePack } from '../lib/packGeneration';
import { normalizeStudioConfig } from '../lib/aiStudio';

// Bibliothèque admin : catégories par jeu, playlists par catégorie.
// Seul endroit où l'on crée des playlists (génération IA incluse).
export const AdminPlaylistsPanel: React.FC = () => {
  const [gameType, setGameType] = useState<PlaylistGameType>('blindtest');
  const [categories, setCategories] = useState<PlaylistCategoryWithCount[]>([]);
  const [packs, setPacks] = useState<SavedGame[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [theme, setTheme] = useState('');
  const [genCategoryId, setGenCategoryId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const [cats, list] = await Promise.all([listPlaylistCategories(gameType), listSavedGames(gameType)]);
    setCategories(cats);
    setPacks(list.sort((a, b) => a.title.localeCompare(b.title)));
    setGenCategoryId((prev) => (cats.some((c) => c.id === prev) ? prev : cats[0]?.id || ''));
    setLoading(false);
  }, [gameType]);

  useEffect(() => { load(); }, [load]);

  const act = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label);
    try { await fn(); await load(); } catch (e: any) { alert(e?.message || 'Action impossible'); }
    setBusy('');
  };

  const handleCreateCategory = () => {
    const name = prompt('Nom de la nouvelle catégorie :');
    if (!name?.trim()) return;
    act('cat', () => createPlaylistCategory(gameType, name.trim()));
  };

  const handleGenerate = async () => {
    const cat = categories.find((c) => c.id === genCategoryId);
    if (!cat) return;
    const genTheme = theme.trim() || cat.name;
    setBusy('gen');
    try {
      const raw = await dbGet<any>(`${CONFIG_REF}/prompts/${gameType}`);
      const studio = normalizeStudioConfig(gameType, raw);
      const pack = await generatePack(gameType, genTheme, PLAYLIST_SIZES[gameType], studio.settings.generation.difficulty, setBusy, studio);
      const title = `${cat.name} — ${packs.filter((p) => p.categoryId === cat.id).length + 1}`;
      const ok = await savePackAdmin({
        id: 's' + ts() + Math.random().toString(36).slice(2, 7),
        title, gameType, categoryId: cat.id, count: pack.questions.length,
        savedAt: ts(), questions: pack.questions, theme: genTheme,
        difficulty: studio.settings.generation.difficulty, source: 'generated', verified: pack.verified,
      });
      if (!ok) throw new Error('Enregistrement refusé par le serveur.');
      setTheme('');
      await load();
    } catch (e: any) { alert(e?.message || 'Génération impossible'); }
    setBusy('');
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

      <div className="admin-section">
        <div className="admin-section-title">✨ Générer une playlist ({PLAYLIST_SIZES[gameType]} titres)</div>
        <div className="flex flex-col gap-2">
          <select className="inp mb-0" value={genCategoryId} onChange={(e) => setGenCategoryId(e.target.value)}>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.emoji} {c.name} ({c.playlistCount})</option>)}
          </select>
          <input className="inp mb-0" placeholder="Thème (vide = nom de la catégorie)" value={theme} onChange={(e) => setTheme(e.target.value)} />
          <button type="button" className="btn btn-primary mb-0" disabled={!!busy || !genCategoryId} onClick={handleGenerate}>
            {busy && busy !== 'cat' ? `⏳ ${busy}` : '✨ Générer et ranger dans la catégorie'}
          </button>
        </div>
      </div>

      <div className="admin-section">
        <div className="admin-section-title">📂 Catégories {GAMES[gameType].name} ({categories.length})</div>
        <button type="button" className="btn btn-secondary btn-sm mb-3" disabled={!!busy} onClick={handleCreateCategory}>➕ Nouvelle catégorie</button>
        {loading ? <div className="text-center py-6"><span className="spin-icon">⏳</span></div> : categories.map((cat) => (
          <div key={cat.id} className="mb-4">
            <div className="a-item">
              <div className="text-2xl">{cat.emoji || '🎵'}</div>
              <div className="a-item-info">
                <div className="a-item-name">{cat.name}</div>
                <div className="a-item-meta">{cat.playlistCount} playlist{cat.playlistCount > 1 ? 's' : ''}</div>
              </div>
              <button type="button" className="btn-sm btn-secondary py-1.5 px-3 text-xs" onClick={() => {
                const name = prompt('Renommer la catégorie :', cat.name);
                if (name?.trim()) act('cat', () => renamePlaylistCategory(cat.id, name.trim()));
              }}>Renommer</button>
              <button type="button" className="btn-icon" title="Supprimer la catégorie" onClick={() => {
                if (confirm(`Supprimer la catégorie « ${cat.name} » ?`)) act('cat', async () => {
                  const r = await deletePlaylistCategory(cat.id);
                  if (!r.ok) alert(r.error || 'Suppression impossible');
                });
              }}>🗑</button>
            </div>
            {packs.filter((p) => p.categoryId === cat.id).map((p) => (
              <div key={p.id} className="a-item" style={{ marginLeft: 18 }}>
                <div className="a-item-info">
                  <div className="a-item-name">{p.title}</div>
                  <div className="a-item-meta">{p.count} titres{p.plays ? ` · ▶️ ${p.plays}` : ''}{p.bestScore ? ` · 🏆 ${p.bestScore}` : ''}</div>
                  <div className="pack-actions">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => {
                      const title = prompt('Renommer la playlist :', p.title);
                      if (title?.trim()) act('pack', () => updatePackAdmin(p.id, { title: title.trim() }));
                    }}>Renommer</button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => act('pack', () => duplicatePack(p.id))}>Dupliquer</button>
                    <select className="inp mb-0" style={{ width: 'auto', padding: '6px 10px' }} value={p.categoryId} onChange={(e) => act('pack', () => updatePackAdmin(p.id, { categoryId: e.target.value }))} title="Déplacer vers une catégorie">
                      {categories.map((c) => <option key={c.id} value={c.id}>→ {c.name}</option>)}
                    </select>
                  </div>
                </div>
                <button type="button" className="btn-icon" title="Supprimer la playlist" onClick={() => {
                  if (confirm(`Supprimer « ${p.title} » ?`)) act('pack', () => deletePackAdmin(p.id));
                }}>🗑</button>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
};
