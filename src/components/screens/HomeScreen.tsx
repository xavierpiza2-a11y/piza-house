import React, { useEffect, useState } from 'react';
import { GameType, Room, SessionData, UserProfile } from '../../types';
import { AvatarDisplay } from '../AvatarDisplay';
import { PlayerTitle } from '../Cosmetics';
import { GAMES, levelFor } from '../../lib/constants';
import { dbGet } from '../../lib/api';
import { gameBlindtestImg } from '../../assets/images';
import { BingoTileArt } from '../BingoTileArt';
import { GAME_IMAGES } from '../../lib/assets3d';
import { Icon3D } from '../Icon3D';
import { TvConnectPanel } from '../TvConnectPanel';

type HomeGameType = 'blindtest' | 'bingo_classique' | 'bingo_express' | 'bingo_defi' | 'bingo_original';
const GameTileArt: React.FC<{ gameType: HomeGameType; label: string }> = ({ gameType, label }) => {
  const [failed, setFailed] = useState(false);
  const src = GAME_IMAGES[gameType];
  if (!src || failed) {
    return gameType === 'blindtest'
      ? <img src={gameBlindtestImg} alt={label} />
      : <BingoTileArt mode={gameType} />;
  }
  return <img className="game-tile-3d" src={src} alt={label} loading="eager" decoding="async" onError={() => setFailed(true)} />;
};

interface HomeScreenProps {
  profile: UserProfile | null;
  onOpenProfile: () => void;
  onOpenLogin: () => void;
  onOpenGame: (gameType: GameType) => void;
  onJoinRoom: (name: string, code: string) => void;
  session: SessionData | null;
  onReconnect: () => void;
  onDismissReconnect: () => void;
  /** Raccourci administration : fourni seulement pour l'admin connecté. */
  onOpenAdmin?: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  profile,
  onOpenProfile,
  onOpenLogin,
  onOpenGame,
  onJoinRoom,
  session,
  onReconnect,
  onDismissReconnect,
  onOpenAdmin,
}) => {
  const [activeRooms, setActiveRooms] = useState<{ code: string; room: Room }[]>([]);

  // La liste des parties est réservée à l'admin côté serveur :
  // les joueurs rejoignent par QR depuis l'écran du jeu.
  useEffect(() => {
    if (!profile?.isAdmin) {
      setActiveRooms([]);
      return;
    }
    const fetchRooms = async () => {
      const data = await dbGet<Record<string, Room>>('rooms');
      if (data) {
        const list = Object.entries(data)
          .filter(([, r]) => r.phase !== 'scores')
          .sort((a, b) => (b[1].createdAt || 0) - (a[1].createdAt || 0))
          .map(([code, room]) => ({ code, room }));
        setActiveRooms(list);
      } else {
        setActiveRooms([]);
      }
    };
    fetchRooms();
    const interval = setInterval(fetchRooms, 4000);
    return () => clearInterval(interval);
  }, [profile?.isAdmin]);

  // Liste admin uniquement : l'admin connecté rejoint directement,
  // sans pseudo à saisir. Le parcours rejoindre des joueurs vit dans
  // l'écran d'entrée de chaque jeu.
  const joinWithCode = (code: string) => {
    if (!profile) return;
    onJoinRoom(profile.name, code.toUpperCase());
  };

  const isConnected = !!profile;
  const lvlInfo = profile ? levelFor(profile.xp) : null;

  return (
    <div className="wrap">
      {/* Header */}
      <div className="app-header">
        <button type="button" className="hdr-avatar" onClick={onOpenProfile} aria-label="Ouvrir le profil">
          {profile ? (
            <AvatarDisplay player={profile} size={46} />
          ) : (
            <span id="hdrAvatarEmoji" aria-hidden="true">👤</span>
          )}
        </button>
        <div className="hdr-info">
          <div className="hdr-hi">
            {isConnected && lvlInfo ? `${lvlInfo.icon} ${lvlInfo.name}` : 'Mode invité 🎭'}
          </div>
          <div className="hdr-name">{isConnected ? profile.name : 'Bienvenue'}</div>
          {isConnected && <PlayerTitle player={profile} />}
        </div>
        {profile?.isAdmin && onOpenAdmin && (
          <button type="button" className="hdr-btn ghost" onClick={onOpenAdmin} aria-label="Ouvrir l’administration">
            <Icon3D name="settings" size={22} /> Admin
          </button>
        )}
        {isConnected && (
          <button type="button" className="hdr-btn ghost" onClick={onOpenProfile}>
            <Icon3D name="profile" size={22} /> Profil
          </button>
        )}
      </div>

      {/* Guest Banner */}
      {!isConnected && (
        <div className="guest-banner">
          <h3>🎮 Crée ton compte gratuit</h3>
          <p>
            Gagne de l'XP, monte en niveau et grimpe au classement. Ta progression est sauvegardée sur
            tous tes appareils !
          </p>
          <button type="button" className="btn-signup" onClick={onOpenLogin}>
            ✨ Se connecter ou s’inscrire
          </button>
        </div>
      )}

      {/* Reconnect Banner */}
      {session && (
        <div className="card dark mt-3">
          <div className="font-black text-sm mb-1">
            {session.role === 'mj' ? '🎤 Partie en cours — Hôte' : `🎮 Partie en cours — ${profile?.name || session.name}`}
          </div>
          <div className="text-xs text-white/70 mb-3">
            Salle {session.code} · {session.title || 'Partie'}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn btn-primary btn-sm flex-1"
              onClick={onReconnect}
            >
              <Icon3D name="play" size={22} /> Reprendre la partie {session.code}
            </button>
            <button
              type="button"
              className="btn btn-danger btn-sm flex-1"
              onClick={onDismissReconnect}
            >
              ✕ Ignorer
            </button>
          </div>
        </div>
      )}

      {/* Principaux jeux */}
      <div className="sect-title">Principaux jeux</div>
      <div className="game-buttons-grid">
        <button
          type="button"
          className="game-btn"
          onClick={() => onOpenGame('blindtest')}
        >
          <div className="game-btn-img-box">
            <GameTileArt gameType="blindtest" label="Blind Test" />
          </div>
          <div className="game-btn-label">Blind Test</div>
        </button>

        <button
          type="button"
          className="game-btn"
          onClick={() => onOpenGame('bingo_classique')}
        >
          <div className="game-btn-img-box">
            <GameTileArt gameType="bingo_classique" label="Bingo Classique" />
          </div>
          <div className="game-btn-label">🎱 Bingo Classique</div>
        </button>
      </div>

      {/* Bingo */}
      <div className="sect-title flex items-center justify-between">
        <span>🎱 Bingo</span>
        <span className="text-[10px] text-[#ffd700] font-black bg-[rgba(255,215,0,0.15)] py-0.5 px-2 rounded-md">
          3 MODES
        </span>
      </div>
      <div className="game-buttons-grid">
        <button
          type="button"
          className="game-btn"
          onClick={() => onOpenGame('bingo_express')}
        >
          <div className="game-btn-img-box">
            <GameTileArt gameType="bingo_express" label="Bingo Express" />
          </div>
          <div className="game-btn-label">⚡ Bingo Express</div>
        </button>

        <button
          type="button"
          className="game-btn"
          onClick={() => onOpenGame('bingo_defi')}
        >
          <div className="game-btn-img-box">
            <GameTileArt gameType="bingo_defi" label="Bingo Défi" />
          </div>
          <div className="game-btn-label">🎭 Bingo Défi</div>
        </button>

        <button
          type="button"
          className="game-btn game-btn-wide"
          onClick={() => onOpenGame('bingo_original')}
        >
          <div className="game-btn-img-box">
            <GameTileArt gameType="bingo_original" label="Bingo Original" />
          </div>
          <div className="game-btn-label">⭐ Bingo Original · numéros</div>
        </button>
      </div>

      {/* Multijoueur : liste des salles réservée à l'admin */}
      {profile?.isAdmin && (
        <>
      <div className="sect-title">Multijoueur</div>
      <div className="rooms-scroll">
        {activeRooms.length === 0 ? (
          <div className="rooms-empty">Aucune salle active pour l'instant…</div>
        ) : (
          activeRooms.map(({ code, room }) => {
            const def = GAMES[room.gameType] || GAMES.blindtest;
            const count = Object.keys(room.players || {}).length;
            return (
              <button
                type="button"
                key={code}
                className="room-card"
                aria-label={`Rejoindre la salle ${code}`}
                onClick={() => joinWithCode(code)}
              >
                <div className="rc-top">
                  <span className="rc-emoji">{def.emoji}</span>
                  <span className="rc-code">{code}</span>
                </div>
                <div className="rc-title">{room.title || def.name}</div>
                <div className="rc-meta">
                  {def.name} · {count} joueur{count > 1 ? 's' : ''}
                </div>
              </button>
            );
          })
        )}
      </div>
        </>
      )}

      {/* Écran TV persistant : ligne réduite, dépliante si besoin */}
      <TvConnectPanel collapsible />

    </div>
  );
};
