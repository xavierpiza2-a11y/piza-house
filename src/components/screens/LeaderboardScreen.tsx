import React, { useEffect, useState } from 'react';
import { SurvieDifficulty } from '../../types';
import { getGameLeaderboard, LeaderboardEntry } from '../../lib/api';
import { levelFor, MEDALS } from '../../lib/constants';
import { AvatarDisplay } from '../AvatarDisplay';
import { PlayerTitle } from '../Cosmetics';
import { Icon3D } from '../Icon3D';
import { BADGE_BY_ID } from '../../lib/progression';
import { BadgeMedallion } from '../BadgeMedallion';
import { SURVIE_DIFFICULTIES } from '../../lib/survie';

interface LeaderboardScreenProps {
  currentUid?: string;
  onOpenLogin: () => void;
}

// Classement général Piza-House + classement spécifique à chaque jeu.
// Blind Test Survie : sous-classement par difficulté. Points des
// parties terminées, victoires et podiums à partir de 3 joueurs,
// parties arrêtées exclues. Les classements démarrent à la mise en
// place : aucun passé inventé.
const BOARDS: { id: string; name: string; emoji: string }[] = [
  { id: 'general', name: 'Général', emoji: '🏆' },
  { id: 'blindtest', name: 'Blind Test', emoji: '🎤' },
  { id: 'blind_survie', name: 'Blind Test Survie', emoji: '❤️' },
  { id: 'bingo_classique', name: 'Bingo musical Classique', emoji: '🎵' },
  { id: 'bingo_express', name: 'Bingo musical Express', emoji: '⚡' },
  { id: 'bingo_defi', name: 'Bingo musical Défi', emoji: '🎯' },
  { id: 'bingo_original', name: 'Bingo Original', emoji: '🔢' },
  { id: 'loto_traditionnel', name: 'Loto traditionnel', emoji: '🎱' },
  { id: 'echelle_piza', name: 'Échelle Piza', emoji: '🪜' },
];

export const LeaderboardScreen: React.FC<LeaderboardScreenProps> = ({ currentUid, onOpenLogin }) => {
  const [board, setBoard] = useState('general');
  const [difficulty, setDifficulty] = useState<SurvieDifficulty | ''>('');
  const [list, setList] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [isRestricted, setIsRestricted] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const fetchLeaderboard = async () => {
      setLoading(true);
      try {
        const entries = await getGameLeaderboard(
          board,
          board === 'blind_survie' && difficulty ? difficulty : undefined,
        );
        if (!cancelled) setList(entries);
      } catch (e) {
        if (!cancelled && !currentUid) setIsRestricted(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void fetchLeaderboard();
    return () => { cancelled = true; };
  }, [currentUid, board, difficulty]);

  const boardName = BOARDS.find((b) => b.id === board)?.name || 'Général';

  return (
    <div className="wrap">
      <div className="app-header">
        <div className="hdr-info">
          <div className="hdr-name hdr-name-icon"><Icon3D name="leaderboard" size={30} /> Classements</div>
          <div className="hdr-hi">{boardName} · points des parties terminées, victoires et podiums</div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mb-3" role="tablist" aria-label="Choisir un classement">
        {BOARDS.map((b) => (
          <button
            key={b.id}
            type="button"
            role="tab"
            aria-selected={board === b.id}
            className={`btn btn-sm ${board === b.id ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => { setBoard(b.id); if (b.id !== 'blind_survie') setDifficulty(''); }}
          >
            {b.emoji} {b.name}
          </button>
        ))}
      </div>

      {board === 'blind_survie' && (
        <div className="flex flex-wrap gap-2 mb-3" role="tablist" aria-label="Difficulté survie">
          <button
            type="button"
            role="tab"
            aria-selected={difficulty === ''}
            className={`btn btn-sm ${difficulty === '' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setDifficulty('')}
          >
            ❤️ Toutes difficultés
          </button>
          {SURVIE_DIFFICULTIES.map((d) => (
            <button
              key={d.id}
              type="button"
              role="tab"
              aria-selected={difficulty === d.id}
              className={`btn btn-sm ${difficulty === d.id ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setDifficulty(d.id)}
            >
              {d.emoji} {d.name}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="spin-load">
          <span className="spin-icon">⏳</span>
        </div>
      ) : isRestricted ? (
        <div className="placeholder">
          <div className="ph-icon">🔒</div>
          <h3>Classement réservé aux membres</h3>
          <p>Connecte-toi pour découvrir le top des joueurs et y figurer !</p>
          <button
            type="button"
            className="btn btn-primary max-w-[280px] mt-4"
            onClick={onOpenLogin}
          >
            Se connecter ou s’inscrire
          </button>
        </div>
      ) : list.length === 0 ? (
        <div className="placeholder">
          <div className="ph-icon"><Icon3D name="trophy" size={72} /></div>
          <h3>Classement vide pour le moment</h3>
          <p>Les points comptent dès les parties terminées : sois le premier à y figurer !</p>
        </div>
      ) : (
        <div>
          {list.map((u, i) => {
            const lv = levelFor(u.xp || 0, u.progression?.levelFloor);
            const isMe = u.uid === currentUid;
            return (
              <div key={u.uid} className={`rank-row ${isMe ? 'me' : ''}`}>
                <div className="rank-pos">{MEDALS[i] || i + 1}</div>
                <div className="rank-avatar">
                  <AvatarDisplay player={u} size={40} />
                </div>
                <div className="rank-info">
                  <div className="rank-name">{u.name}</div>
                  <PlayerTitle player={u} />
                  <div className="rank-lvl">
                    {lv.icon} {lv.name} · Niv. {lv.level} · {u.games} partie{u.games > 1 ? 's' : ''}
                    {u.wins > 0 ? ` · 🏆 ${u.wins} victoire${u.wins > 1 ? 's' : ''}` : ''}
                    {u.podiums > 0 ? ` · 🥉 ${u.podiums} podium${u.podiums > 1 ? 's' : ''}` : ''}
                    {board === 'blind_survie' && u.roundsSurvived
                      ? ` · ❤️ ${u.roundsSurvived} manches survécues · 🔥 série ${u.bestStreak || 0}`
                      : ''}
                  </div>
                  {(u.progression?.favoriteBadges || []).length > 0 && (
                    <div className="rank-favorite-badges" aria-label="Badges favoris">
                      {(u.progression?.favoriteBadges || []).map((id) => BADGE_BY_ID[id] ? (
                        <BadgeMedallion key={id} def={BADGE_BY_ID[id]} unlocked size={30} />
                      ) : null)}
                    </div>
                  )}
                </div>
                <div className="rank-xp">{u.points} pts</div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
