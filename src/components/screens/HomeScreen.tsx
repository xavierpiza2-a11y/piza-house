import React, { useEffect, useState } from 'react';
import { GameType, Room, SessionData, UserProfile } from '../../types';
import { AvatarDisplay } from '../AvatarDisplay';
import { PlayerTitle } from '../Cosmetics';
import { GAMES, levelFor } from '../../lib/constants';
import { claimTvPairing, dbGet } from '../../lib/api';
import { gameBlindtestImg } from '../../assets/images';
import { BingoTileArt } from '../BingoTileArt';
import { GAME_IMAGES } from '../../lib/assets3d';
import { Icon3D } from '../Icon3D';
import { QrScanner, type QrScanResult } from '../QrScanner';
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
  guestName: string;
  onOpenProfile: () => void;
  onOpenLogin: () => void;
  onOpenHost: (gameType: GameType) => void;
  onJoinRoom: (name: string, code: string) => void;
  session: SessionData | null;
  onReconnect: () => void;
  onDismissReconnect: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  profile,
  guestName,
  onOpenProfile,
  onOpenLogin,
  onOpenHost,
  onJoinRoom,
  session,
  onReconnect,
  onDismissReconnect,
}) => {
  const [activeRooms, setActiveRooms] = useState<{ code: string; room: Room }[]>([]);
  const [joinName, setJoinName] = useState(profile ? profile.name : guestName);
  const [invitedCode] = useState(() => (new URLSearchParams(window.location.search).get('join') || '').toUpperCase());
  const [joinErr, setJoinErr] = useState('');
  const [scanStatus, setScanStatus] = useState('');

  useEffect(() => {
    // Compte connecté : son prénom. Invité : uniquement le pseudo saisi
    // explicitement en invité, sinon champ vide (jamais un prénom de compte).
    setJoinName(profile?.name || guestName || '');
  }, [profile, guestName]);

  // La liste des parties est réservée à l'admin côté serveur :
  // les invités et joueurs rejoignent par le code ou le QR code.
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

  const requireJoinName = (): boolean => {
    if (joinName.trim()) {
      setJoinErr('');
      return true;
    }
    setJoinErr('Entre ton prénom avant de rejoindre la partie ou de scanner le QR code !');
    return false;
  };

  const joinWithCode = (code: string) => {
    setScanStatus('');
    if (!requireJoinName()) return;
    onJoinRoom(joinName.trim(), code.toUpperCase());
  };

  const handleScan = async (result: QrScanResult) => {
    if (result.type === 'join') {
      joinWithCode(result.code);
      return;
    }
    setJoinErr('');
    setScanStatus('Connexion de l\'écran TV…');
    const ok = await claimTvPairing({ pairingId: result.tvPairId, code: result.pairCode });
    setScanStatus(ok
      ? '✅ Écran TV connecté : il suivra automatiquement tes parties.'
      : 'Appairage TV expiré ou déjà utilisé. Relance l\'écran TV et rescanne son QR code.');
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
            {session.role === 'mj' ? '🎤 Partie en cours — Hôte' : `🎮 Partie en cours — ${session.name}`}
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
          onClick={() => onOpenHost('blindtest')}
        >
          <div className="game-btn-img-box">
            <GameTileArt gameType="blindtest" label="Blind Test" />
          </div>
          <div className="game-btn-label">Blind Test</div>
        </button>

        <button
          type="button"
          className="game-btn"
          onClick={() => onOpenHost('bingo_classique')}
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
          onClick={() => onOpenHost('bingo_express')}
        >
          <div className="game-btn-img-box">
            <GameTileArt gameType="bingo_express" label="Bingo Express" />
          </div>
          <div className="game-btn-label">⚡ Bingo Express</div>
        </button>

        <button
          type="button"
          className="game-btn"
          onClick={() => onOpenHost('bingo_defi')}
        >
          <div className="game-btn-img-box">
            <GameTileArt gameType="bingo_defi" label="Bingo Défi" />
          </div>
          <div className="game-btn-label">🎭 Bingo Défi</div>
        </button>

        <button
          type="button"
          className="game-btn game-btn-wide"
          onClick={() => onOpenHost('bingo_original')}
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

      {/* Écran TV persistant + scanner QR : plus de code de salle à taper */}
      <div className="sect-title">📺 Écran TV</div>
      <TvConnectPanel />

      <div className="sect-title">Rejoindre une partie</div>
      <div className="card dark">
        <input
          className="inp"
          aria-label="Ton prénom"
          placeholder="Ton prénom"
          maxLength={20}
          value={joinName}
          onChange={(e) => setJoinName(e.target.value)}
        />
        {invitedCode && (
          <button type="button" className="btn btn-primary" onClick={() => joinWithCode(invitedCode)}>
            <Icon3D name="join" size={24} /> Rejoindre la partie invitée
          </button>
        )}
        {joinErr && <p className="err show">{joinErr}</p>}
        {scanStatus && <p className="text-sm font-bold" role="status">{scanStatus}</p>}
      </div>
      <QrScanner onBeforeStart={requireJoinName} onScan={(result) => void handleScan(result)} />
    </div>
  );
};
