import React, { useEffect, useRef, useState } from 'react';
import {
  AdminDeezerTrack,
  AdminPlaylistDetail,
  correctAdminAnswer,
  fetchTrackPreview,
  getAdminPlaylistDetail,
  replaceAdminTrack,
  searchAdminDeezer,
} from '../lib/api';
import { GAMES } from '../lib/constants';

interface Props {
  playlistId: string | null;
  onClose: () => void;
  onChanged?: () => void;
}

type Pending =
  | { kind: 'answer'; index: number; answer: string }
  | { kind: 'replace'; index: number; track: AdminDeezerTrack; answer: string };

export const AdminPlaylistDetailModal: React.FC<Props> = ({ playlistId, onClose, onChanged }) => {
  const [detail, setDetail] = useState<AdminPlaylistDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const [previewCache, setPreviewCache] = useState<Record<string, string | null>>({});
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [answerDraft, setAnswerDraft] = useState('');
  const [replacingIndex, setReplacingIndex] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<AdminDeezerTrack[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedTrack, setSelectedTrack] = useState<AdminDeezerTrack | null>(null);
  const [replacementAnswer, setReplacementAnswer] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  const [confirmName, setConfirmName] = useState('');
  const [saving, setSaving] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!playlistId) return;
    setLoading(true);
    setError('');
    setMessage('');
    setDetail(null);
    setEditingIndex(null);
    setReplacingIndex(null);
    setPending(null);
    getAdminPlaylistDetail(playlistId)
      .then((loaded) => {
        if (!loaded) setError('Playlist introuvable.');
        else setDetail(loaded);
      })
      .catch(() => setError('Aperçu impossible pour le moment.'))
      .finally(() => setLoading(false));
    return () => {
      audioRef.current?.pause();
      setPlayingKey(null);
    };
  }, [playlistId]);

  if (!playlistId) return null;

  const playPreview = async (key: string, trackId: string | null, directPreview?: string | null) => {
    if (playingKey === key) {
      audioRef.current?.pause();
      setPlayingKey(null);
      return;
    }
    let preview = directPreview || (trackId ? previewCache[trackId] : null);
    if (!preview && trackId && !(trackId in previewCache)) {
      preview = await fetchTrackPreview(trackId);
      setPreviewCache((prev) => ({ ...prev, [trackId]: preview }));
    }
    if (!preview) {
      setError('Aucun extrait Deezer jouable pour ce titre.');
      return;
    }
    if (!audioRef.current) audioRef.current = new Audio();
    audioRef.current.pause();
    audioRef.current.src = preview;
    audioRef.current.onended = () => setPlayingKey(null);
    try {
      await audioRef.current.play();
      setPlayingKey(key);
      setError('');
    } catch {
      setError('Lecture de l’extrait bloquée par le navigateur.');
    }
  };

  const runSearch = async () => {
    if (search.trim().length < 2) return;
    setSearching(true);
    setError('');
    const result = await searchAdminDeezer(search.trim());
    setSearching(false);
    if (!result.ok) {
      setError(result.error || 'Recherche Deezer impossible.');
      return;
    }
    setResults(result.results);
  };

  const chooseTrack = (track: AdminDeezerTrack) => {
    setSelectedTrack(track);
    const isFilmCategory = detail?.categoryName?.toLowerCase().includes('film');
    setReplacementAnswer(isFilmCategory ? '' : track.artist);
  };

  const applyPending = async () => {
    if (!detail || !pending || confirmName.trim() !== detail.title) return;
    setSaving(true);
    setError('');
    const result = pending.kind === 'answer'
      ? await correctAdminAnswer(detail.id, pending.index, pending.answer, confirmName.trim())
      : await replaceAdminTrack(
          detail.id,
          pending.index,
          pending.track.id,
          pending.answer,
          confirmName.trim()
        );
    setSaving(false);
    if (!result.ok) {
      setError(result.error || 'Modification refusée.');
      return;
    }
    if (result.data?.playlist) setDetail(result.data.playlist);
    setPending(null);
    setConfirmName('');
    setEditingIndex(null);
    setReplacingIndex(null);
    setSelectedTrack(null);
    setResults([]);
    setMessage(
      pending.kind === 'answer'
        ? 'Réponse corrigée. La taille de la playlist est inchangée.'
        : 'Titre remplacé après vérification de l’extrait, du caractère explicite et des doublons.'
    );
    onChanged?.();
  };

  const isFilmCategory = detail?.categoryName?.toLowerCase().includes('film');

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-box admin-detail-modal">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="modal-title text-left mb-1">Aperçu de la playlist</div>
            {detail && (
              <div className="text-sm text-white/80">
                <strong className="text-white">{detail.title}</strong>
                <div>
                  {GAMES[detail.gameType as keyof typeof GAMES]?.name || detail.gameType}
                  {detail.categoryName ? ` · ${detail.categoryName}` : ''}
                  {` · ${detail.count} titres`}
                </div>
              </div>
            )}
          </div>
          <button type="button" className="btn-sm btn-ghost shrink-0" onClick={onClose}>Fermer</button>
        </div>

        {loading && <div className="admin-empty">Chargement de l’aperçu…</div>}
        {error && <div className="admin-alert admin-alert-error">{error}</div>}
        {message && <div className="admin-alert admin-alert-ok">{message}</div>}

        {detail && (
          <div className="admin-track-list">
            {detail.questions.map((question) => (
              <div key={`${question.index}-${question.id}`} className="admin-track-card">
                <div className="flex items-start gap-2.5">
                  <div className="admin-track-number">{question.index + 1}</div>
                  <div className="min-w-0 flex-1">
                    <div className="font-extrabold text-white break-words">{question.title}</div>
                    <div className="text-sm text-[#ffd700] break-words">Réponse : {question.answerText}</div>
                    <div className="text-[11px] text-white/60">
                      Autres propositions : {question.choices.filter((_, i) => i !== question.answer).join(' · ') || 'aucune'}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 mt-2.5">
                  <button
                    type="button"
                    className="btn-sm btn-secondary"
                    disabled={!question.trackId}
                    onClick={() => void playPreview(`track-${question.index}`, question.trackId)}
                  >
                    {playingKey === `track-${question.index}` ? '⏸ Arrêter' : '▶ Écouter'}
                  </button>
                  <button
                    type="button"
                    className="btn-sm btn-ghost"
                    onClick={() => {
                      setEditingIndex(editingIndex === question.index ? null : question.index);
                      setAnswerDraft(question.answerText);
                      setReplacingIndex(null);
                    }}
                  >
                    Corriger la réponse
                  </button>
                  <button
                    type="button"
                    className="btn-sm btn-ghost"
                    onClick={() => {
                      setReplacingIndex(replacingIndex === question.index ? null : question.index);
                      setEditingIndex(null);
                      setSearch(question.title);
                      setResults([]);
                      setSelectedTrack(null);
                    }}
                  >
                    Remplacer le titre
                  </button>
                </div>

                {editingIndex === question.index && (
                  <div className="admin-inline-editor">
                    <label className="admin-label" htmlFor={`answer-${question.index}`}>Nouvelle réponse</label>
                    <input
                      id={`answer-${question.index}`}
                      className="inp"
                      value={answerDraft}
                      onChange={(e) => setAnswerDraft(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn btn-primary w-full mt-2"
                      disabled={!answerDraft.trim() || answerDraft.trim() === question.answerText}
                      onClick={() => {
                        setPending({ kind: 'answer', index: question.index, answer: answerDraft.trim() });
                        setConfirmName('');
                      }}
                    >
                      Vérifier avant d’enregistrer
                    </button>
                  </div>
                )}

                {replacingIndex === question.index && (
                  <div className="admin-inline-editor">
                    <label className="admin-label" htmlFor={`search-${question.index}`}>Rechercher sur Deezer</label>
                    <div className="flex gap-2">
                      <input
                        id={`search-${question.index}`}
                        className="inp flex-1"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && void runSearch()}
                        placeholder="Titre ou artiste"
                      />
                      <button type="button" className="btn btn-secondary shrink-0" disabled={searching} onClick={() => void runSearch()}>
                        {searching ? 'Recherche…' : 'Chercher'}
                      </button>
                    </div>
                    {results.length > 0 && (
                      <div className="admin-search-results">
                        {results.map((track) => {
                          const duplicate = detail.questions.some(
                            (q) => q.index !== question.index && q.trackId === track.id
                          );
                          const blocked = !track.preview || track.explicit || duplicate;
                          return (
                            <div key={track.id} className={`admin-search-result ${selectedTrack?.id === track.id ? 'is-selected' : ''}`}>
                              <div className="min-w-0 flex-1">
                                <div className="font-bold text-white break-words">{track.title}</div>
                                <div className="text-xs text-white/75 break-words">
                                  {track.artist}
                                  {track.releaseDate ? ` · ${track.releaseDate.slice(0, 4)}` : ''}
                                  {track.album ? ` · ${track.album}` : ''}
                                </div>
                                <div className="flex flex-wrap gap-1 mt-1">
                                  <span className={`admin-badge ${track.preview ? 'is-ok' : 'is-error'}`}>
                                    {track.preview ? 'Extrait présent' : 'Sans extrait'}
                                  </span>
                                  {track.explicit && <span className="admin-badge is-error">Explicite</span>}
                                  {duplicate && <span className="admin-badge is-error">Déjà dans la playlist</span>}
                                </div>
                              </div>
                              <div className="flex flex-col gap-1 shrink-0">
                                <button
                                  type="button"
                                  className="btn-sm btn-secondary"
                                  disabled={!track.preview}
                                  onClick={() => void playPreview(`search-${track.id}`, track.id, track.preview)}
                                >
                                  {playingKey === `search-${track.id}` ? '⏸' : '▶'}
                                </button>
                                <button
                                  type="button"
                                  className="btn-sm btn-primary"
                                  disabled={blocked}
                                  onClick={() => chooseTrack(track)}
                                >
                                  Choisir
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                    {selectedTrack && (
                      <div className="mt-3">
                        <div className="text-sm text-white/85 mb-2">
                          Remplacement choisi : <strong className="text-white">{selectedTrack.title}</strong> — {selectedTrack.artist}
                        </div>
                        <label className="admin-label" htmlFor={`replacement-answer-${question.index}`}>
                          {isFilmCategory ? 'Réponse attendue : titre du film ou de la série' : 'Réponse attendue'}
                        </label>
                        <input
                          id={`replacement-answer-${question.index}`}
                          className="inp"
                          value={replacementAnswer}
                          onChange={(e) => setReplacementAnswer(e.target.value)}
                          placeholder={isFilmCategory ? 'Ex. Le Roi Lion' : selectedTrack.artist}
                        />
                        <button
                          type="button"
                          className="btn btn-primary w-full mt-2"
                          disabled={!replacementAnswer.trim()}
                          onClick={() => {
                            setPending({
                              kind: 'replace',
                              index: question.index,
                              track: selectedTrack,
                              answer: replacementAnswer.trim(),
                            });
                            setConfirmName('');
                          }}
                        >
                          Vérifier avant de remplacer
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {detail && pending && (
          <div className="admin-confirm-box">
            <div className="font-black text-white">Confirmation</div>
            <p className="text-sm text-white/80">
              {pending.kind === 'answer'
                ? `La réponse du titre ${pending.index + 1} deviendra « ${pending.answer} ».`
                : `Le titre ${pending.index + 1} sera remplacé par « ${pending.track.title} » de ${pending.track.artist}, avec la réponse « ${pending.answer} ». La playlist gardera ${detail.count} titres.`}
            </p>
            <label className="admin-label" htmlFor="confirm-playlist-name">
              Tape exactement le nom de la playlist : {detail.title}
            </label>
            <input
              id="confirm-playlist-name"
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
                className="btn btn-primary flex-1"
                disabled={saving || confirmName.trim() !== detail.title}
                onClick={() => void applyPending()}
              >
                {saving ? 'Enregistrement…' : 'Confirmer'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
