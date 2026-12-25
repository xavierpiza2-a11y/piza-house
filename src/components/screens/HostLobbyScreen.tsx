import React, { useState } from 'react';
import { Room, isNumberGameType } from '../../types';
import { GAMES } from '../../lib/constants';
import { AvatarDisplay } from '../AvatarDisplay';
import { Soundboard } from '../Soundboard';
import { InviteQr } from '../InviteQr';
import { GameRulesSheet } from '../GameRules';
import { PlayerTitle } from '../Cosmetics';
import { OriginalSpeedSlider } from '../OriginalSpeedSlider';
import { lotoCardsPerPlayer, originalDrawIntervalSec } from '../../lib/bingo';
import { Icon3D } from '../Icon3D';
import { ECHELLE_THEME_PACKS, normalizeEchelleThemePack } from '../../lib/echelle';
import { GAME_IMAGES, categoryImage, gameImageForEvent } from '../../lib/assets3d';
import type { AppEvent } from '../../lib/events';

interface HostLobbyScreenProps {
  room: Room;
  roomCode: string;
  onStartGame: () => Promise<void>;
  onQuitRoom: () => Promise<void>;
  onRerollPlaylist?: () => Promise<void>;
  onToggleJokers?: (enabled: boolean) => Promise<boolean>;
  onToggleHostPlays?: (enabled: boolean) => Promise<boolean>;
  onSetOriginalSpeed?: (seconds: number) => Promise<void>;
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
  onToggleJokers,
  onToggleHostPlays,
  onSetOriginalSpeed,
  onSetLotoCards,
  onSetEchelleThemePack,
  activeEvent,
}) => {
  const [togglingJokers, setTogglingJokers] = useState(false);
  const [togglingHostPlays, setTogglingHostPlays] = useState(false);
  const [settingLotoCards, setSettingLotoCards] = useState(false);
  const [settingEchellePack, setSettingEchellePack] = useState<string | null>(null);
  const [soundboardOpen, setSoundboardOpen] = useState(false);
  const jokersEnabled = (room as any).jokersEnabled !== false;
  const g = GAMES[room.gameType] || GAMES.blindtest;
  const players = Object.values(room.players || {});
  const n = players.length;

  return (
    <div className="game-screen active host-lobby">
      {/* Topbar */}
      <div className="g-topbar">
        <div className="text-[26px]">{g.emoji}</div>
        <div className="g-label">{room.title || g.name}</div>
        <div className="g-score">
          <span className="g-score-num text-sm">{room.gameType==='echelle_piza' ? n : (room.questions?.length || '—')}</span>
          <span className="g-score-lbl">{isNumberGameType(room.gameType) ? 'numéros' : room.gameType.startsWith('bingo') ? 'titres' : 'manches'}</span>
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
              {onRerollPlaylist && (
                <button type="button" className="btn btn-secondary btn-sm host-category-reroll" onClick={onRerollPlaylist}><Icon3D name="random" size={20} /> Autre playlist</button>
              )}
            </div>
          )}

          <div className="host-settings-grid">
          {room.gameType === 'blindtest' && (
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

          <div className="jokers-setting host-setting-card">
            <div className="jokers-setting-text">
              <div className="jokers-setting-title">🃏 Autoriser les jokers</div>
              <div className="jokers-setting-sub">
                {jokersEnabled
                  ? 'Jusqu’à 3 par joueur, types différents.'
                  : 'Désactivés pour cette partie.'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={jokersEnabled}
              aria-label="Autoriser les jokers"
              disabled={togglingJokers || !onToggleJokers}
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
            <div className="card dark host-echelle-pack-card">
              <div className="jokers-setting-title">🎨 Style des thèmes</div>
              <div className="jokers-setting-sub">Choisis le pack avant de commencer, comme une catégorie de playlist. Par défaut, Famille général : aucun thème d’événement imposé.</div>
              <div className="echelle-pack-grid" role="group" aria-label="Pack de thèmes Échelle Piza">
                {ECHELLE_THEME_PACKS.map((pack) => {
                  const selected = normalizeEchelleThemePack(room.echelleThemePack) === pack.id;
                  const eventUnavailable = pack.id === 'evenement' && !activeEvent;
                  const image = pack.id === 'evenement'
                    ? (gameImageForEvent('echelle_piza', activeEvent) || categoryImage({ name: activeEvent?.theme || '' }) || GAME_IMAGES.echelle_piza)
                    : pack.id === 'soiree' ? GAME_IMAGES.blindtest
                    : pack.id === 'ecole_travail' ? GAME_IMAGES.bingo_defi
                    : pack.id === 'vacances' ? GAME_IMAGES.loto_traditionnel
                    : pack.id === 'maison_cuisine' ? GAME_IMAGES.bingo_original
                    : pack.id === 'jeux_imagination' ? GAME_IMAGES.bingo_classique
                    : GAME_IMAGES.echelle_piza;
                  return (
                    <button
                      key={pack.id}
                      type="button"
                      className={`category-tile echelle-pack-tile ${selected ? 'on' : ''}`}
                      aria-pressed={selected}
                      disabled={!!settingEchellePack || !onSetEchelleThemePack || eventUnavailable}
                      onClick={async () => {
                        if (!onSetEchelleThemePack || settingEchellePack) return;
                        setSettingEchellePack(pack.id);
                        try { await onSetEchelleThemePack(pack.id); } finally { setSettingEchellePack(null); }
                      }}
                    >
                      <img src={image} alt="" aria-hidden="true" draggable={false} className="category-img" />
                      <span className="category-name">{pack.icon} {pack.label}</span>
                      <span className="category-count">{eventUnavailable ? 'Aucun événement actif' : settingEchellePack === pack.id ? 'Choix…' : pack.help}</span>
                      {selected && <span className="echelle-pack-selected">✅ Choisi</span>}
                    </button>
                  );
                })}
              </div>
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

      {/* Actions */}
      <div className="host-lobby-actions shrink-0 max-w-[440px] w-full mx-auto">
        <button
          type="button"
          className="btn btn-primary"
          style={{ opacity: n ? 1 : 0.5 }}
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
