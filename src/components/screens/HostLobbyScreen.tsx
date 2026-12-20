import React, { useState } from 'react';
import { Player, Room, UserProfile } from '../../types';
import { GAMES } from '../../lib/constants';
import { AvatarDisplay } from '../AvatarDisplay';
import { Soundboard } from '../Soundboard';
import { InviteQr } from '../InviteQr';
import { GameRules } from '../GameRules';
import { PlayerTitle } from '../Cosmetics';
import { JokerBar, useMyJoker } from '../JokerBar';
import { OriginalSpeedSlider } from '../OriginalSpeedSlider';
import { originalDrawIntervalSec } from '../../lib/bingo';
import { Icon3D } from '../Icon3D';
import { TvConnectPanel } from '../TvConnectPanel';

interface HostLobbyScreenProps {
  room: Room;
  roomCode: string;
  onStartGame: () => Promise<void>;
  onQuitRoom: () => Promise<void>;
  onRerollPlaylist?: () => Promise<void>;
  onToggleJokers?: (enabled: boolean) => Promise<boolean>;
  onToggleHostPlays?: (enabled: boolean) => Promise<boolean>;
  onSetOriginalSpeed?: (seconds: number) => Promise<void>;
  profile?: UserProfile | null;
  player?: Player | null;
  onJokersChange?: (jokers: any) => void;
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
  profile = null,
  player = null,
  onJokersChange,
}) => {
  const [togglingJokers, setTogglingJokers] = useState(false);
  const [togglingHostPlays, setTogglingHostPlays] = useState(false);
  const jokersEnabled = (room as any).jokersEnabled !== false;
  const hostPlayer = player && room.players?.[player.id] ? player : null;
  const joker = useMyJoker({
    room,
    roomCode,
    player: hostPlayer || { id: '__host__', name: '', avatar: '' },
    profile: hostPlayer ? profile : null,
    onJokersChange,
  });
  const g = GAMES[room.gameType] || GAMES.blindtest;
  const players = Object.values(room.players || {});
  const n = players.length;

  return (
    <div className="game-screen active">
      {/* Topbar */}
      <div className="g-topbar">
        <div className="text-[26px]">{g.emoji}</div>
        <div className="g-label">{room.title || g.name}</div>
        <div className="g-score">
          <span className="g-score-num text-sm">{room.questions?.length || '—'}</span>
          <span className="g-score-lbl">{room.gameType === 'bingo_original' ? 'numéros' : room.gameType.startsWith('bingo') ? 'titres' : 'manches'}</span>
        </div>
      </div>

      {/* Stage */}
      <div className="g-stage bingo-stage">
        <div className="w-full max-w-[440px]">
          {/* Code box */}
          <div className="code-box">
            <div className="code-label">Code de la salle</div>
            <div className="code-val">{roomCode}</div>
            <div className="code-hint">Les joueurs scannent le QR code ci-dessous depuis l’application</div>
          {room.bingo?.poolCompletedFromLibrary ? (
            <div className="code-hint">📚 Pool complété de {room.bingo.poolCompletedFromLibrary} titres depuis les playlists de ce jeu</div>
          ) : null}
          </div>

          <TvConnectPanel compact />

          <InviteQr roomCode={roomCode} />

          {/* Players chips */}
          <div className="card dark">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-white/70 mb-3">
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
            <div className="card dark text-center">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-white/70">Catégorie</div>
              <div className="font-black">{room.categoryName}</div>
              {room.playlistTitle && <div className="text-sm font-bold mt-1">🎵 Playlist : {room.playlistTitle}</div>}
              {onRerollPlaylist && (
                <button type="button" className="btn btn-secondary btn-sm mt-3" onClick={onRerollPlaylist}><Icon3D name="random" size={22} /> Autre playlist</button>
              )}
            </div>
          )}

          {room.gameType === 'blindtest' && (
            <div className="jokers-setting">
              <div className="jokers-setting-text">
                <div className="jokers-setting-title">🎤 Je joue aussi</div>
                <div className="jokers-setting-sub">
                  {room.hostPlays
                    ? 'Tu réponds depuis ton écran, avec score et jokers, tout en animant.'
                    : "J'anime seulement : tu pilotes la partie sans répondre."}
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

          <div className="jokers-setting">
            <div className="jokers-setting-text">
              <div className="jokers-setting-title">🃏 Autoriser les jokers</div>
              <div className="jokers-setting-sub">
                {jokersEnabled
                  ? 'Jokers autorisés : 1 par joueur connecté dans la partie.'
                  : 'Jokers désactivés pour cette partie.'}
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

          {room.gameType === 'bingo_original' && onSetOriginalSpeed && (
            <OriginalSpeedSlider seconds={originalDrawIntervalSec(room)} onChange={onSetOriginalSpeed} />
          )}

          {hostPlayer && <JokerBar joker={joker} />}

          <GameRules gameType={room.gameType} />


          {/* Soundboard */}
          <Soundboard roomCode={roomCode} isInline />
        </div>
      </div>

      {/* Actions */}
      <div className="p-4 pb-[calc(24px+env(safe-area-inset-bottom))] shrink-0 max-w-[440px] w-full mx-auto">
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
