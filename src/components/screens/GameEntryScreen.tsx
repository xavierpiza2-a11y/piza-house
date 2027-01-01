import React, { useEffect, useState } from 'react';
import { GameType, UserProfile } from '../../types';
import { GAMES } from '../../lib/constants';
import { claimTvPairing } from '../../lib/api';
import { GAME_IMAGES, gameImageForEvent } from '../../lib/assets3d';
import type { AppEvent } from '../../lib/events';
import { gameBlindtestImg } from '../../assets/images';
import { BingoTileArt } from '../BingoTileArt';
import { Icon3D } from '../Icon3D';
import { QrScanner, type QrScanResult } from '../QrScanner';
import { AvatarDisplay } from '../AvatarDisplay';
import { PlayerTitle } from '../Cosmetics';
import { BoulierBall } from '../Boulier';

export type EntryGameType = 'blindtest' | 'blind_survie' | 'bingo_classique' | 'bingo_express' | 'bingo_defi' | 'bingo_original' | 'loto_traditionnel' | 'echelle_piza';

const GameEntryArt: React.FC<{ gameType: EntryGameType; label: string; activeEvent?: AppEvent | null }> = ({ gameType, label, activeEvent }) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const eventSrc = gameImageForEvent(gameType, activeEvent);
  const src = eventSrc && failedSrc !== eventSrc ? eventSrc : GAME_IMAGES[gameType];
  if (!src || failedSrc === src) {
    return gameType === 'blindtest'
      ? <img src={gameBlindtestImg} alt={label} />
      : <BingoTileArt mode={gameType as any} />;
  }
  return <img src={src} alt={label} loading="eager" decoding="async" onError={() => setFailedSrc(src)} />;
};

interface JoinRoomPanelProps {
  profile: UserProfile | null;
  guestName: string;
  invitedCode?: string;
  onJoinRoom: (name: string, code: string) => void;
}

/**
 * Rejoindre une salle : pseudo uniquement pour un invité neutre, puis
 * scanner QR de la salle ou code en 5 caractères donné explicitement
 * par l'hôte. Aucune liste de salles.
 */
export const JoinRoomPanel: React.FC<JoinRoomPanelProps> = ({
  profile,
  guestName,
  invitedCode = '',
  onJoinRoom,
}) => {
  const [joinName, setJoinName] = useState(profile ? profile.name : guestName);
  const [joinErr, setJoinErr] = useState('');
  const [scanStatus, setScanStatus] = useState('');
  const [manualCode, setManualCode] = useState('');

  useEffect(() => {
    // Compte connecté : son prénom. Invité : uniquement le pseudo saisi
    // explicitement en invité, sinon champ vide (jamais un prénom de compte).
    setJoinName(profile?.name || guestName || '');
  }, [profile, guestName]);

  const requireJoinName = (): boolean => {
    if (profile || joinName.trim()) {
      setJoinErr('');
      return true;
    }
    setJoinErr('Entre ton prénom avant de rejoindre la partie ou de scanner le QR code !');
    return false;
  };

  const joinWithCode = (code: string) => {
    setScanStatus('');
    if (!requireJoinName()) return;
    onJoinRoom((profile?.name || joinName).trim(), code.toUpperCase());
  };

  const joinManualCode = () => {
    const code = manualCode.replace(/\s+/g, '').toUpperCase();
    if (!/^[A-Z0-9]{5}$/.test(code)) {
      setJoinErr('Entre le code de la salle en 5 caractères, donné par l’hôte.');
      return;
    }
    joinWithCode(code);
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

  return (
    <div className="game-entry-join">
      <div className="card dark">
        {profile ? (
          <p className="game-entry-connected announce-line">
            <AvatarDisplay player={profile} size={34} />
            <span>
              Tu rejoins avec ton compte <strong>{profile.name}</strong>
              <PlayerTitle player={profile} />
            </span>
          </p>
        ) : (
          <>
            <label className="game-entry-label" htmlFor="join-guest-name">Ton prénom</label>
            <input
              id="join-guest-name"
              className="inp"
              aria-label="Ton prénom"
              placeholder="Ton prénom"
              maxLength={20}
              value={joinName}
              onChange={(e) => setJoinName(e.target.value)}
            />
          </>
        )}
        {invitedCode && (
          <button type="button" className="btn btn-primary" onClick={() => joinWithCode(invitedCode)}>
            <Icon3D name="join" size={24} /> Rejoindre la partie invitée
          </button>
        )}
        {joinErr && <p className="err show">{joinErr}</p>}
        {scanStatus && <p className="text-sm font-bold" role="status">{scanStatus}</p>}
      </div>
      <div className="card dark manual-code-card">
        <div className="manual-code-title">🔑 Entrer le code de la salle</div>
        <p className="manual-code-sub">Le code en 5 caractères donné explicitement par l’hôte.</p>
        <div className="manual-code-row">
          <input
            className="inp manual-code-input"
            aria-label="Code de la salle"
            placeholder="ABC12"
            autoCapitalize="characters"
            autoComplete="off"
            maxLength={9}
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value.toUpperCase())}
            onKeyDown={(e) => { if (e.key === 'Enter') joinManualCode(); }}
          />
          <button type="button" className="btn btn-primary manual-code-btn" onClick={joinManualCode}>
            Rejoindre
          </button>
        </div>
      </div>
      <QrScanner
        title="Scanner le QR de la salle"
        description="Scanne le QR code affiché par l'hôte pour entrer directement dans la partie."
        onBeforeStart={requireJoinName}
        onScan={(result) => void handleScan(result)}
      />
    </div>
  );
};

interface GameEntryScreenProps {
  gameType: GameType;
  profile: UserProfile | null;
  guestName: string;
  onBack: () => void;
  onCreate: () => void;
  onJoinRoom: (name: string, code: string) => void;
  onBoulier?: () => void;
  activeEvent?: AppEvent | null;
}

/**
 * Entrée dans un mode de jeu : deux grosses pastilles, créer une salle
 * ou rejoindre une partie. L'accueil ne porte plus le bloc rejoindre.
 */
export const GameEntryScreen: React.FC<GameEntryScreenProps> = ({
  gameType,
  profile,
  guestName,
  onBack,
  onCreate,
  onJoinRoom,
  onBoulier,
  activeEvent,
}) => {
  const [mode, setMode] = useState<'choice' | 'join'>('choice');
  const entryGame = gameType as EntryGameType;
  const game = GAMES[gameType] || GAMES.blindtest;

  return (
    <div className="wrap game-entry-wrap">
      <div className="setup-head">
        <button
          type="button"
          className="btn-back"
          onClick={mode === 'join' ? () => setMode('choice') : onBack}
          aria-label={mode === 'join' ? 'Retour au choix créer ou rejoindre' : "Retour à l'accueil"}
        >
          <Icon3D name="back" size={34} />
        </button>
        <h2>{game.emoji} {game.name}</h2>
      </div>

      <div className="game-entry-hero">
        <GameEntryArt gameType={entryGame} label={game.name} activeEvent={activeEvent} />
      </div>

      {mode === 'choice' ? (
        <>
          <p className="game-entry-intro">Tu lances la soirée, ou tu rejoins une salle déjà ouverte ?</p>
          <div className="game-entry-pills">
            <button type="button" className="game-entry-pill create" onClick={onCreate}>
              <Icon3D name="create" size={34} />
              <span className="game-entry-pill-title">Créer une salle</span>
              <span className="game-entry-pill-sub">{entryGame === 'echelle_piza' ? 'Choisis le style des thèmes, puis invite la famille avec le QR code.' : entryGame === 'bingo_original' || entryGame === 'loto_traditionnel' ? 'Ouvre la salle et invite la famille avec le QR code.' : 'Choisis la catégorie et invite la famille avec le QR code.'}</span>
            </button>
            <button type="button" className="game-entry-pill join" onClick={() => setMode('join')}>
              <Icon3D name="join" size={34} />
              <span className="game-entry-pill-title">Rejoindre une partie</span>
              <span className="game-entry-pill-sub">Scanne le QR code de la salle ou entre son code pour entrer directement.</span>
            </button>
            {entryGame === 'loto_traditionnel' && onBoulier && (
              <button type="button" className="game-entry-pill boulier" onClick={onBoulier}>
                <BoulierBall number={88} gold className="boulier-ball-entry" />
                <span className="game-entry-pill-title">Boulier seul</span>
                <span className="game-entry-pill-sub">Cartons papier · voix · TV possible, sans joueurs dans l’application.</span>
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="sect-title">Rejoindre une partie</div>
          <JoinRoomPanel profile={profile} guestName={guestName} onJoinRoom={onJoinRoom} />
        </>
      )}
    </div>
  );
};

interface InviteJoinScreenProps {
  profile: UserProfile | null;
  guestName: string;
  invitedCode: string;
  onBack: () => void;
  onJoinRoom: (name: string, code: string) => void;
}

/** Lien d'invitation direct : entrée directe, sans repasser par l'accueil. */
export const InviteJoinScreen: React.FC<InviteJoinScreenProps> = ({
  profile,
  guestName,
  invitedCode,
  onBack,
  onJoinRoom,
}) => (
  <div className="wrap game-entry-wrap">
    <div className="setup-head">
      <button type="button" className="btn-back" onClick={onBack} aria-label="Retour à l'accueil">
        <Icon3D name="back" size={34} />
      </button>
      <h2>🎉 Invitation Piza-House</h2>
    </div>
    <p className="game-entry-intro">Tu as été invité dans une partie. Entre ton prénom si besoin, puis rejoins la salle.</p>
    <JoinRoomPanel
      profile={profile}
      guestName={guestName}
      invitedCode={invitedCode}
      onJoinRoom={onJoinRoom}
    />
  </div>
);
