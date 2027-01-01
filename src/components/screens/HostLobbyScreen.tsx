import React, { useEffect, useRef, useState } from 'react';
import { Room, isNumberGameType, isPlaylistGameType } from '../../types';
import { GAMES } from '../../lib/constants';
import { AvatarDisplay } from '../AvatarDisplay';
import { Soundboard } from '../Soundboard';
import { InviteQr } from '../InviteQr';
import { GameRulesSheet } from '../GameRules';
import { PlayerTitle } from '../Cosmetics';
import { OriginalSpeedSlider } from '../OriginalSpeedSlider';
import { lotoCardsPerPlayer, originalDrawIntervalSec } from '../../lib/bingo';
import { Icon3D } from '../Icon3D';
import { echelleThemePackLabel } from '../../lib/echelle';
import { survieDifficultyLabel, survieMinPlayers } from '../../lib/survie';
import { EchellePackTiles } from '../EchellePackTiles';
import type { AppEvent } from '../../lib/events';
import { LotoVoicePicker } from '../LotoVoicePicker';
import type { LotoVoiceId } from '../../lib/lotoVoices';
import { listPlaylistCategories, type PlaylistCategoryWithCount } from '../../lib/api';

interface HostLobbyScreenProps {
  room: Room;
  roomCode: string;
  onStartGame: () => Promise<void>;
  onQuitRoom: () => Promise<void>;
  onRerollPlaylist?: () => Promise<void>;
  onChangeCategory?: (categoryId: string) => Promise<boolean>;
  onToggleJokers?: (enabled: boolean) => Promise<boolean>;
  onToggleHostPlays?: (enabled: boolean) => Promise<boolean>;
  onSetOriginalSpeed?: (seconds: number) => Promise<void>;
  onSetLotoVoice?: (voice: LotoVoiceId) => Promise<boolean>;
  onSetLotoCards?: (count: number) => Promise<void>;
  onSetEchelleThemePack?: (pack: string) => Promise<void>;
  activeEvent?: AppEvent | null;
}

export const HostLobbyScreen: React.FC<HostLobbyScreenProps> = ({
  room,
  roomCode,
  onStartGame,
  onQuitRoom,
  onRerollPlaylist,
  onChangeCategory,
  onToggleJokers,
  onToggleHostPlays,
  onSetOriginalSpeed,
  onSetLotoVoice,
  onSetLotoCards,
  onSetEchelleThemePack,
  activeEvent,
}) => {
  const [togglingJokers, setTogglingJokers] = useState(false);
  const [togglingHostPlays, setTogglingHostPlays] = useState(false);
  const [settingLotoCards, setSettingLotoCards] = useState(false);
  const [settingEchellePack, setSettingEchellePack] = useState<string | null>(null);
  const [busyLotoVoice, setBusyLotoVoice] = useState<LotoVoiceId | null>(null);
  const [soundboardOpen, setSoundboardOpen] = useState(false);
  const [echellePackOpen, setEchellePackOpen] = useState(false);
  const jokersEnabled = (room as any).jokersEnabled !== false;
  const g = GAMES[room.gameType] || GAMES.blindtest;
  const players = Object.values(room.players || {});
  const n = players.length;
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const [categories, setCategories] = useState<PlaylistCategoryWithCount[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const [busyCategory, setBusyCategory] = useState<string | null>(null);
  const [rerollingPlaylist, setRerollingPlaylist] = useState(false);
  const categoryPickerRef = useRef<HTMLDivElement>(null);
  const categoryButtonRef = useRef<HTMLButtonElement>(null);
  const categoryItemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const canChangeCategory = !!onChangeCategory && isPlaylistGameType(room.gameType) && !!room.categoryId;
  const visibleCategories = room.categoryId && room.categoryName && !categories.some((cat) => cat.id === room.categoryId)
    ? [{
        id: room.categoryId,
        gameType: room.gameType as PlaylistCategoryWithCount['gameType'],
        name: room.categoryName,
        emoji: '🎵',
        visible: true,
        sortOrder: -1,
        createdAt: 0,
        updatedAt: 0,
        playlistCount: 1,
      }, ...categories]
    : categories;

  const loadCategories = async () => {
    if (!isPlaylistGameType(room.gameType) || categoriesLoading) return;
    setCategoriesLoading(true);
    try {
      setCategories(await listPlaylistCategories(room.gameType));
    } finally {
      setCategoriesLoading(false);
    }
  };

  useEffect(() => {
    if (!categoryMenuOpen) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      if (!categoryPickerRef.current?.contains(event.target as Node)) setCategoryMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setCategoryMenuOpen(false);
        categoryButtonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [categoryMenuOpen]);

  const onCategoryMenuKeyDown = (event: React.KeyboardEvent) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const items = categoryItemRefs.current.filter((item): item is HTMLButtonElement => !!item && !item.disabled);
    if (!items.length) return;
    event.preventDefault();
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? items.length - 1
        : event.key === 'ArrowDown' ? (current + 1) % items.length
          : (current - 1 + items.length) % items.length;
    items[next]?.focus();
  };

  return (
    <div className={`game-screen active host-lobby ${room.gameType === 'echelle_piza' ? 'host-lobby-echelle' : ''}`}>
      {/* Topbar */}
      <div className="g-topbar">
        <div className="text-[26px]">{g.emoji}</div>
        <div className="g-label">{room.title || g.name}</div>
        <div className="g-score">
          <span className="g-score-num text-sm">{room.gameType==='echelle_piza' ? n : (room.questions?.length || '—')}</span>
          <span className="g-score-lbl">{isNumberGameType(room.gameType) ? 'numéros' : room.gameType.startsWith('bingo') || room.gameType === 'blind_survie' ? 'titres' : 'manches'}</span>
        </div>
      </div>

      {/* Stage */}
      <div className="g-stage bingo-stage host-lobby-stage">
        <div className="w-full max-w-[440px] host-lobby-content">
          {/* QR, partage et copie en avant ; code discret sous le QR */}
          <InviteQr roomCode={roomCode} size={220} showRoomCode />
          {!room.categoryName && room.bingo?.poolCompletedFromLibrary ? (
            <div className="host-pool-hint">📚 Pool complété de {room.bingo.poolCompletedFromLibrary} titres depuis les playlists de ce jeu</div>
          ) : null}

          {/* Players chips */}
          <div className="card dark host-players-card">
            <div className="host-players-title text-[11px] font-extrabold uppercase tracking-wider text-white/70">
              {n ? `👥 ${n} joueur${n > 1 ? 's' : ''} connecté${n > 1 ? 's' : ''}` : '👥 En attente des joueurs…'}
            </div>
            <div className="chips">
              {players.map((p) => (
                <div key={p.id} className="chip">
                  <span className="inline-flex items-center justify-center w-5 h-5">
                    <AvatarDisplay player={p} size={20} />
                  </span>
                  <span className="chip-name">
                    <span>{p.name}</span>
                    <PlayerTitle player={p} />
                  </span>
                  {p.lvl && <span>{p.lvl}</span>}
                  {p.guest && <span className="badge-guest">Invité</span>}
                </div>
              ))}
            </div>

            {n === 0 && (
              <div className="waiting-dots">
                <div className="waiting-dot" />
                <div className="waiting-dot" />
                <div className="waiting-dot" />
              </div>
            )}
          </div>

          {room.categoryName && (
            <div className="host-category-picker" ref={categoryPickerRef}>
              <div className="card dark host-category-card">
                <div className="host-category-text">
                  <div className="host-category-label">Catégorie</div>
                  <div className="host-category-name">{room.categoryName}</div>
                  {room.playlistTitle && (
                    <div className="host-category-playlist">
                      🎵 Playlist : {room.playlistTitle}
                      {room.bingo?.poolCompletedFromLibrary
                        ? ` · 📚 pool complété de ${room.bingo.poolCompletedFromLibrary} titres`
                        : ''}
                    </div>
                  )}
                </div>
                <div className="host-category-actions">
                  {canChangeCategory && (
                    <button
                      ref={categoryButtonRef}
                      type="button"
                      className="btn btn-secondary btn-sm host-category-change"
                      aria-haspopup="menu"
                      aria-expanded={categoryMenuOpen}
                      aria-controls="host-category-menu"
                      aria-label={`Catégorie actuelle : ${room.categoryName}. Changer de catégorie`}
                      disabled={!!busyCategory || rerollingPlaylist}
                      onClick={() => {
                        const nextOpen = !categoryMenuOpen;
                        setCategoryMenuOpen(nextOpen);
                        if (nextOpen) void loadCategories();
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'ArrowDown' && !categoryMenuOpen) {
                          event.preventDefault();
                          setCategoryMenuOpen(true);
                          void loadCategories();
                          window.setTimeout(() => categoryItemRefs.current.find((item) => item && !item.disabled)?.focus(), 0);
                        }
                      }}
                    >
                      Changer de catégorie <span className={`host-category-chevron ${categoryMenuOpen ? 'open' : ''}`} aria-hidden="true">▾</span>
                    </button>
                  )}
                  {onRerollPlaylist && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm host-category-reroll"
                      disabled={!!busyCategory || rerollingPlaylist}
                      onClick={async () => {
                        if (rerollingPlaylist) return;
                        setRerollingPlaylist(true);
                        try { await onRerollPlaylist(); } finally { setRerollingPlaylist(false); }
                      }}
                    >
                      <Icon3D name="random" size={20} /> {rerollingPlaylist ? 'Tirage…' : 'Autre playlist'}
                    </button>
                  )}
                </div>
              </div>

              {canChangeCategory && categoryMenuOpen && (
                <div
                  id="host-category-menu"
                  className="host-category-menu"
                  role="menu"
                  aria-label="Choisir une catégorie"
                  onKeyDown={onCategoryMenuKeyDown}
                >
                  <div className="host-category-menu-title">🎵 Choisis ta catégorie</div>
                  <p className="host-category-menu-sub">Même salle, mêmes joueurs : une nouvelle playlist sera tirée.</p>
                  {categoriesLoading && visibleCategories.length <= 1 ? (
                    <div className="host-category-menu-empty">Chargement des catégories…</div>
                  ) : visibleCategories.length === 0 ? (
                    <div className="host-category-menu-empty">Aucune autre catégorie disponible pour le moment.</div>
                  ) : (
                    <div className="host-category-choice-grid">
                      {visibleCategories.map((cat, index) => {
                        const selected = cat.id === room.categoryId;
                        const disabled = !!busyCategory || (!selected && cat.playlistCount === 0);
                        return (
                          <button
                            key={cat.id}
                            ref={(el) => { categoryItemRefs.current[index] = el; }}
                            type="button"
                            role="menuitemradio"
                            aria-checked={selected}
                            disabled={disabled}
                            className={`host-category-choice ${selected ? 'selected' : ''}`}
                            onClick={async () => {
                              if (selected) {
                                setCategoryMenuOpen(false);
                                categoryButtonRef.current?.focus();
                                return;
                              }
                              if (!onChangeCategory || busyCategory) return;
                              setBusyCategory(cat.id);
                              try {
                                if (await onChangeCategory(cat.id)) {
                                  setCategoryMenuOpen(false);
                                  categoryButtonRef.current?.focus();
                                }
                              } finally {
                                setBusyCategory(null);
                              }
                            }}
                          >
                            <span className="host-category-choice-icon" aria-hidden="true">{cat.emoji || '🎵'}</span>
                            <span className="host-category-choice-name">
                              {busyCategory === cat.id ? 'Tirage…' : cat.name}
                            </span>
                            {selected && <span aria-hidden="true">✓</span>}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="host-settings-grid">
          {(room.gameType === 'blindtest' || room.gameType === 'blind_survie') && (
            <div className="jokers-setting host-setting-card">
              <div className="jokers-setting-text">
                <div className="jokers-setting-title">🎤 Je joue aussi</div>
                <div className="jokers-setting-sub">
                  {room.hostPlays
                    ? 'Tu réponds et tu animes, score et jokers inclus.'
                    : "Tu pilotes sans répondre."}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={!!room.hostPlays}
                aria-label="Je joue aussi"
                disabled={togglingHostPlays || !onToggleHostPlays}
                className={`cfg-toggle ${room.hostPlays ? 'on' : ''}`}
                onClick={async () => {
                  if (!onToggleHostPlays || togglingHostPlays) return;
                  setTogglingHostPlays(true);
                  try { await onToggleHostPlays(!room.hostPlays); } finally { setTogglingHostPlays(false); }
                }}
              />
            </div>
          )}

          {room.gameType === 'blind_survie' && (
            <div className="jokers-setting host-setting-card"><div className="jokers-setting-text">
              <div className="jokers-setting-title">❤️ Difficulté : {survieDifficultyLabel(room.survieDifficulty)}</div>
              <div className="jokers-setting-sub">
                {room.survieDifficulty === 'legende'
                  ? 'Une erreur = éliminé, aucun joker. Jouable tout seul.'
                  : room.survieDifficulty === 'debutant'
                    ? 'Survie par points, élimination progressive. Minimum 3 joueurs.'
                    : '3 vies en cœurs par joueur. Minimum 3 joueurs.'}
                {room.gameType === 'blind_survie' && n < survieMinPlayers(room.survieDifficulty)
                  ? ` Encore ${survieMinPlayers(room.survieDifficulty) - n} joueur${survieMinPlayers(room.survieDifficulty) - n > 1 ? 's' : ''} pour démarrer.` : ''}
              </div>
            </div></div>
          )}

          <div className="jokers-setting host-setting-card">
            <div className="jokers-setting-text">
              <div className="jokers-setting-title">🃏 Autoriser les jokers</div>
              <div className="jokers-setting-sub">
                {room.gameType === 'blind_survie' && room.survieDifficulty === 'legende'
                  ? 'Aucun joker en Légende, sans exception.'
                  : jokersEnabled
                    ? 'Jusqu’à 3 par joueur, types différents.'
                    : 'Désactivés pour cette partie.'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={jokersEnabled}
              aria-label="Autoriser les jokers"
              disabled={togglingJokers || !onToggleJokers || (room.gameType === 'blind_survie' && room.survieDifficulty === 'legende')}
              className={`cfg-toggle ${jokersEnabled ? 'on' : ''}`}
              onClick={async () => {
                if (!onToggleJokers || togglingJokers) return;
                setTogglingJokers(true);
                try { await onToggleJokers(!jokersEnabled); } finally { setTogglingJokers(false); }
              }}
            />
          </div>

          {isNumberGameType(room.gameType) && onSetOriginalSpeed && (
            <OriginalSpeedSlider seconds={originalDrawIntervalSec(room)} onChange={onSetOriginalSpeed} />
          )}

          {isNumberGameType(room.gameType) && onSetLotoVoice && (
            <div className="jokers-setting host-setting-card loto-voice-setting-card">
              <LotoVoicePicker
                value={room.lotoVoiceStyle ?? room.bingo?.voiceStyle}
                busyVoice={busyLotoVoice}
                onChoose={async (voice) => {
                  setBusyLotoVoice(voice);
                  try { await onSetLotoVoice(voice); } finally { setBusyLotoVoice(null); }
                }}
              />
            </div>
          )}

          {room.gameType === 'loto_traditionnel' && (
            <div className="jokers-setting host-setting-card loto-cards-setting">
              <div className="jokers-setting-text">
                <div className="jokers-setting-title">🎱 Cartons par joueur</div>
                <div className="jokers-setting-sub">Choisi avant le départ, 2 cartons par vue sur téléphone.</div>
                <div className="loto-cards-choice" role="group" aria-label="Nombre de cartons par joueur">
                  {[1, 2, 3, 4].map((count) => (
                    <button
                      key={count}
                      type="button"
                      className={`loto-cards-btn ${lotoCardsPerPlayer(room) === count ? 'on' : ''}`}
                      aria-pressed={lotoCardsPerPlayer(room) === count}
                      disabled={settingLotoCards || !onSetLotoCards}
                      onClick={async () => {
                        if (!onSetLotoCards || settingLotoCards) return;
                        setSettingLotoCards(true);
                        try { await onSetLotoCards(count); } finally { setSettingLotoCards(false); }
                      }}
                    >
                      {count} carton{count > 1 ? 's' : ''}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
          {room.gameType==='echelle_piza' && (
            <div className="jokers-setting host-setting-card"><div className="jokers-setting-text">
              <div className="jokers-setting-title">🪜 {n} manche{n>1?'s':''} · {n} joueur{n>1?'s':''}</div>
              <div className="jokers-setting-sub">Autant de manches que de joueurs : chacun sera capitaine exactement une fois. Le nombre se met à jour dans le salon et se verrouille au départ (3 à 10 joueurs).</div>
            </div></div>
          )}
          {room.gameType==='echelle_piza' && (
            <div className="jokers-setting host-setting-card host-echelle-pack-reminder">
              <div className="jokers-setting-text">
                <div className="jokers-setting-title">🎨 Style des thèmes</div>
                <div className="jokers-setting-sub">{echelleThemePackLabel(room.echelleThemePack)} · choisi avant le salon, modifiable ici.</div>
              </div>
              <button type="button" className="btn btn-secondary btn-sm host-echelle-pack-change" onClick={() => setEchellePackOpen(true)}>Changer</button>
            </div>
          )}
          </div>

          {/* Règles et sons : boutons visibles, panneaux par-dessus le salon.
              Les pastilles jokers ne vivent que pendant la partie. */}
          <div className="lobby-tools">
            <GameRulesSheet gameType={room.gameType} />
            <button
              type="button"
              className="btn btn-secondary lobby-tool-btn lobby-sounds-btn"
              aria-haspopup="dialog"
              aria-expanded={soundboardOpen}
              onClick={() => setSoundboardOpen(true)}
            >
              🔊 Sons
            </button>
          </div>
          <Soundboard
            roomCode={roomCode}
            isOpen={soundboardOpen}
            onClose={() => setSoundboardOpen(false)}
          />
        </div>
      </div>

      {echellePackOpen && room.gameType === 'echelle_piza' && (
        <div className="echelle-pack-sheet-backdrop" role="dialog" aria-modal="true" aria-label="Changer le style des thèmes">
          <div className="echelle-pack-sheet">
            <div className="echelle-pack-sheet-head">
              <strong>🎨 Style des thèmes</strong>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEchellePackOpen(false)}>Retour au salon</button>
            </div>
            <p className="jokers-setting-sub">Touche un style pour l’appliquer à cette salle.</p>
            <EchellePackTiles
              selected={room.echelleThemePack}
              activeEvent={activeEvent}
              busyPack={settingEchellePack}
              onChoose={async (pack) => {
                if (!onSetEchelleThemePack || settingEchellePack) return;
                setSettingEchellePack(pack);
                try { await onSetEchelleThemePack(pack); setEchellePackOpen(false); }
                finally { setSettingEchellePack(null); }
              }}
            />
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="host-lobby-actions shrink-0 max-w-[440px] w-full mx-auto">
        <button
          type="button"
          className="btn btn-primary"
          style={{ opacity: busyCategory || rerollingPlaylist ? 0.5 : room.gameType === 'blind_survie' ? (n >= survieMinPlayers(room.survieDifficulty) ? 1 : 0.5) : n ? 1 : 0.5 }}
          disabled={!!busyCategory || rerollingPlaylist}
          onClick={onStartGame}
        >
          <Icon3D name="play" size={24} /> Démarrer !
        </button>
        <button
          type="button"
          className="btn btn-danger btn-sm w-full"
          onClick={onQuitRoom}
        >
          <Icon3D name="end" size={22} /> Fermer la salle
        </button>
      </div>
    </div>
  );
};
