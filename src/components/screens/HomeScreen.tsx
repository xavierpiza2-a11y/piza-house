import React, { useEffect, useState } from 'react';
import { GameType, Room, SessionData, UserProfile } from '../../types';
import { AvatarDisplay } from '../AvatarDisplay';
import { PlayerTitle } from '../Cosmetics';
import { GAMES, levelFor } from '../../lib/constants';
import { dbGet } from '../../lib/api';
import { gameBlindtestImg } from '../../assets/images';
import { BingoTileArt } from '../BingoTileArt';
import { GAME_IMAGES, gameImageForEvent, logoBannerImageForEvent } from '../../lib/assets3d';
import { Icon3D } from '../Icon3D';
import { TvConnectPanel } from '../TvConnectPanel';
import type { AppEvent } from '../../lib/events';
import { nextBadge, profileMetrics } from '../../lib/progression';
import { BadgeMedallion } from '../BadgeMedallion';
import { LegalLinks } from '../LegalModal';
import type { LegalPage } from '../../lib/legal';

type HomeGameType = 'blindtest' | 'blind_survie' | 'bingo_classique' | 'bingo_express' | 'bingo_defi' | 'bingo_original' | 'loto_traditionnel' | 'echelle_piza';
const GameTileArt: React.FC<{ gameType: HomeGameType; label: string; activeEvent?: AppEvent | null }> = ({ gameType, label, activeEvent }) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const eventSrc = gameImageForEvent(gameType, activeEvent);
  const src = eventSrc && failedSrc !== eventSrc ? eventSrc : GAME_IMAGES[gameType];
  if (!src || failedSrc === src) {
    return gameType === 'blindtest'
      ? <img src={gameBlindtestImg} alt={label} />
      : <BingoTileArt mode={gameType as any} />;
  }
  return <img className="game-tile-3d" src={src} alt={label} loading="eager" decoding="async" onError={() => setFailedSrc(src)} />;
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
  activeEvent?: AppEvent | null;
  onOpenContact: () => void;
  onOpenLegal: (page: LegalPage) => void;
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
  activeEvent,
  onOpenContact,
  onOpenLegal,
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
  const lvlInfo = profile ? levelFor(profile.xp, profile.progression?.levelFloor) : null;
  const upcomingBadge = profile ? nextBadge(profileMetrics(profile), profile.badges || []) : null;

  return (
    <div className="wrap">
      <div className={`home-logo-banner${activeEvent?.toggles.theme && (activeEvent.theme === 'noel' || activeEvent.theme === 'saint-valentin' || activeEvent.theme === 'paques' || activeEvent.theme === 'halloween' || activeEvent.theme === 'ete' || activeEvent.theme === 'anniversaire') ? ` is-${activeEvent.theme}` : ''}`}>
        <img src={logoBannerImageForEvent(activeEvent)} alt="Piza-House" loading="eager" decoding="async" />
      </div>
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

      {upcomingBadge && (
        <button type="button" className="next-badge-card" onClick={onOpenProfile}>
          <BadgeMedallion def={upcomingBadge.def} unlocked={false} size={52} />
          <span>
            <strong>Prochain badge : {upcomingBadge.def.name}</strong>
            <small>{upcomingBadge.value} / {upcomingBadge.target} · {upcomingBadge.def.desc}</small>
            <span className="badge-progress"><span style={{ width: `${Math.round(upcomingBadge.ratio * 100)}%` }} /></span>
          </span>
        </button>
      )}
      {/* Nos jeux : une seule grille, les huit jeux une seule fois */}
      <div className="sect-title">Nos jeux</div>
      <div className="game-buttons-grid">
        <button
          type="button"
          className="game-btn"
          onClick={() => onOpenGame('blindtest')}
        >
          <div className="game-btn-img-box">
            <GameTileArt gameType="blindtest" label="Blind Test" activeEvent={activeEvent} />
          </div>
          <div className="game-btn-label">Blind Test</div>
        </button>

        <button
          type="button"
          className="game-btn"
          onClick={() => onOpenGame('blind_survie')}
        >
          <div className="game-btn-img-box">
            <GameTileArt gameType="blind_survie" label="Blind Test Survie" activeEvent={activeEvent} />
          </div>
          <div className="game-btn-label">❤️ Blind Test Survie</div>
        </button>

        <button
          type="button"
          className="game-btn"
          onClick={() => onOpenGame('bingo_classique')}
        >
          <div className="game-btn-img-box">
            <GameTileArt gameType="bingo_classique" label="Bingo musical Classique" activeEvent={activeEvent} />
          </div>
          <div className="game-btn-label">🎱 Bingo musical Classique</div>
        </button>

        <button
          type="button"
          className="game-btn"
          onClick={() => onOpenGame('bingo_express')}
        >
          <div className="game-btn-img-box">
            <GameTileArt gameType="bingo_express" label="Bingo musical Express" activeEvent={activeEvent} />
          </div>
          <div className="game-btn-label">⚡ Bingo musical Express</div>
        </button>

        <button
          type="button"
          className="game-btn"
          onClick={() => onOpenGame('bingo_defi')}
        >
          <div className="game-btn-img-box">
            <GameTileArt gameType="bingo_defi" label="Bingo musical Défi" activeEvent={activeEvent} />
          </div>
          <div className="game-btn-label">🎭 Bingo musical Défi</div>
        </button>

        <button
          type="button"
          className="game-btn"
          onClick={() => onOpenGame('bingo_original')}
        >
          <div className="game-btn-img-box">
            <GameTileArt gameType="bingo_original" label="Bingo Original" activeEvent={activeEvent} />
          </div>
          <div className="game-btn-label">⭐ Bingo Original · numéros</div>
        </button>

        <button
          type="button"
          className="game-btn"
          onClick={() => onOpenGame('loto_traditionnel')}
        >
          <div className="game-btn-img-box">
            <GameTileArt gameType="loto_traditionnel" label="Loto traditionnel" activeEvent={activeEvent} />
          </div>
          <div className="game-btn-label">🎱 Loto traditionnel · 1-90</div>
        </button>
        <button type="button" className="game-btn" onClick={() => onOpenGame('echelle_piza')}>
          <div className="game-btn-img-box"><GameTileArt gameType="echelle_piza" label="Échelle Piza" activeEvent={activeEvent} /></div>
          <div className="game-btn-label">🪜 Échelle Piza · coopératif</div>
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

      <LegalLinks className="home-legal-links" onOpenContact={onOpenContact} onOpenLegal={onOpenLegal} />
    </div>
  );
};
