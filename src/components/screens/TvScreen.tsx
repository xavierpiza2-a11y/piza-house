import React, { useEffect, useState } from 'react';
import { Room } from '../../types';
import { GAMES, getAnswerTime, ts } from '../../lib/constants';
import { AvatarDisplay } from '../AvatarDisplay';

// Mode TV / spectateur : grand écran en lecture seule, aucun joueur ajouté.
export const TvScreen: React.FC<{ room: Room; roomCode: string }> = ({ room, roomCode }) => {
  const g = GAMES[room.gameType] || GAMES.blindtest;
  const players = Object.values(room.players || {});
  const sorted = [...players].sort((a, b) => (room.scores?.[b.id] || 0) - (room.scores?.[a.id] || 0));
  const currentQ = room.questions[room.currentQ];
  const maxTime = getAnswerTime(room.gameType);
  const [timeLeft, setTimeLeft] = useState(maxTime);

  useEffect(() => {
    if (room.phase !== 'music' || !room.musicStartedAt || room.pausedAt) return;
    const interval = setInterval(() => {
      setTimeLeft(Math.max(0, maxTime - (ts() - (room.musicStartedAt || 0)) / 1000));
    }, 200);
    return () => clearInterval(interval);
  }, [room.phase, room.musicStartedAt, room.pausedAt, maxTime]);

  const answers = room.answers?.[room.currentQ] || {};
  const isReveal = room.phase === 'reveal' || room.phase === 'scores';

  return (
    <div className="game-screen active" style={{ padding: '4vh 5vw' }}>
      <div className="flex items-center justify-between mb-6">
        <div style={{ fontSize: 'clamp(28px,4vw,54px)', fontWeight: 900 }}>
          {g.emoji} {room.title || g.name}
        </div>
        <div style={{ fontSize: 'clamp(20px,3vw,40px)', fontWeight: 900, opacity: 0.85 }}>
          Code : {roomCode}
        </div>
      </div>

      {room.pausedAt && (
        <div className="final-comment" style={{ fontSize: 'clamp(20px,3vw,36px)', textAlign: 'center' }}>
          ⏸️ Pause — l'hôte s'est déconnecté, la partie reprendra à son retour
        </div>
      )}

      {room.phase === 'lobby' && (
        <div style={{ textAlign: 'center', fontSize: 'clamp(24px,4vw,48px)', fontWeight: 800 }}>
          En attente des joueurs… ({players.length})
        </div>
      )}

      {(room.phase === 'music' || room.phase === 'reveal') && currentQ && (
        <>
          <div style={{ textAlign: 'center', fontSize: 'clamp(24px,4.5vw,56px)', fontWeight: 900, marginBottom: 16 }}>
            {room.gameType === 'blindtest' && !isReveal ? '🎵 Écoute bien…' : currentQ.title}
          </div>
          {room.phase === 'music' && !room.pausedAt && (
            <div style={{ textAlign: 'center', fontSize: 'clamp(32px,6vw,80px)', fontWeight: 900 }}>
              {Math.ceil(timeLeft)}
            </div>
          )}
          <div className="choices" style={{ maxWidth: 1100, margin: '24px auto' }}>
            {currentQ.choices.map((c, ci) => (
              <div
                key={ci}
                className={`choice-btn ${isReveal && ci === currentQ.answer ? 'correct' : ''}`}
                style={{ fontSize: 'clamp(18px,2.6vw,34px)', cursor: 'default' }}
              >
                <span>{c}</span>
              </div>
            ))}
          </div>
          <div style={{ textAlign: 'center', opacity: 0.8, fontWeight: 700 }}>
            {Object.keys(answers).length} / {players.length} ont répondu
          </div>
        </>
      )}

      {(room.phase === 'interlude' || room.phase === 'scores') && (
        <div className="final-title" style={{ fontSize: 'clamp(30px,5vw,64px)' }}>
          {room.phase === 'scores' ? '🏆 Classement final' : '⏸️ Interlude'}
        </div>
      )}

      <div className="final-list" style={{ maxWidth: 900, margin: '32px auto 0' }}>
        {sorted.map((p, i) => (
          <div key={p.id} className="final-row" style={{ fontSize: 'clamp(18px,2.6vw,32px)' }}>
            <span className="fr-medal">{i + 1}.</span>
            <span className="fr-avatar inline-flex items-center justify-center">
              <AvatarDisplay player={p} size={36} />
            </span>
            <div className="fr-info">
              <div className="fr-name">{p.name}</div>
            </div>
            <span className="fr-pts">{room.scores?.[p.id] || 0} pts</span>
          </div>
        ))}
      </div>
    </div>
  );
};
