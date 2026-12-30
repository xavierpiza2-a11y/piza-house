import React, { useEffect, useRef, useState } from 'react';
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

// Général : niveau puis XP. Autres jeux sauf Survie : meilleur
// score d'une partie terminée. Survie : meilleure série puis points
// de cette série, par difficulté. Aucun passé inventé.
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
  const [legacyUnallocated, setLegacyUnallocated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isRestricted, setIsRestricted] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [survieOpen, setSurvieOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  const currentButtonRef = useRef<HTMLButtonElement>(null);
  const menuItemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    let cancelled = false;
    const fetchLeaderboard = async () => {
      setLoading(true);
      try {
        const result = await getGameLeaderboard(
          board,
          board === 'blind_survie' && difficulty ? difficulty : undefined,
        );
        if (!cancelled) {
          setList(result.entries);
          setLegacyUnallocated(!!result.legacyUnallocated);
        }
      } catch (e) {
        if (!cancelled && !currentUid) setIsRestricted(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void fetchLeaderboard();
    return () => { cancelled = true; };
  }, [currentUid, board, difficulty]);

  const currentBoard = BOARDS.find((b) => b.id === board) || BOARDS[0];
  const boardName = currentBoard.name;
  const difficultyName = difficulty
    ? SURVIE_DIFFICULTIES.find((d) => d.id === difficulty)?.name
    : 'Toutes difficultés';
  const currentLabel = board === 'blind_survie'
    ? `${boardName} · ${difficultyName}`
    : boardName;

  const closeMenu = (restoreFocus = false) => {
    setMenuOpen(false);
    setSurvieOpen(false);
    if (restoreFocus) currentButtonRef.current?.focus();
  };

  const chooseBoard = (id: string) => {
    if (id === 'blind_survie') {
      setBoard(id);
      setSurvieOpen((open) => board !== 'blind_survie' || !open);
      return;
    }
    setBoard(id);
    setDifficulty('');
    closeMenu(true);
  };

  const chooseDifficulty = (id: SurvieDifficulty | '') => {
    setBoard('blind_survie');
    setDifficulty(id);
    closeMenu(true);
  };

  // Menu déroulant : fermeture au tap extérieur et à Échap, sans
  // perdre le classement affiché ni la liste des joueurs.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      if (!pickerRef.current?.contains(event.target as Node)) closeMenu();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenu(true);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const onMenuKeyDown = (event: React.KeyboardEvent) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const items = menuItemRefs.current.filter(Boolean) as HTMLButtonElement[];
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
    <div className="wrap">
      <div className="app-header">
        <div className="hdr-info">
          <div className="hdr-name hdr-name-icon"><Icon3D name="leaderboard" size={30} /> Classements</div>
          <div className="hdr-hi">{board === 'blind_survie'
            ? `${boardName} · meilleure série d'abord, puis points de cette série`
            : board === 'general'
              ? 'Général · niveau d’abord, puis XP'
              : `${boardName} · meilleur score d’une partie terminée`}</div>
        </div>
      </div>

      <div className="leaderboard-picker" ref={pickerRef}>
        <button
          ref={currentButtonRef}
          type="button"
          className="leaderboard-current"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-controls="leaderboard-menu"
          aria-label={`Classement actuel : ${currentLabel}. Changer de classement`}
          onClick={() => {
            setMenuOpen((open) => !open);
            if (menuOpen) setSurvieOpen(false);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' && !menuOpen) {
              event.preventDefault();
              setMenuOpen(true);
              window.setTimeout(() => menuItemRefs.current[0]?.focus(), 0);
            }
          }}
        >
          <span className="leaderboard-current-text">
            <span className="leaderboard-current-kicker">Classement actuel</span>
            <span className="leaderboard-current-name">
              <span className="leaderboard-choice-icon" aria-hidden="true">{currentBoard.emoji}</span>
              {currentLabel}
            </span>
          </span>
          <span className="leaderboard-current-action">
            Changer <span className={`leaderboard-chevron ${menuOpen ? 'open' : ''}`} aria-hidden="true">▾</span>
          </span>
        </button>

        {menuOpen && (
          <div
            id="leaderboard-menu"
            className="leaderboard-menu"
            role="menu"
            aria-label="Choisir un classement"
            onKeyDown={onMenuKeyDown}
          >
            <div className="leaderboard-menu-title">🏆 Choisis ton classement</div>
            <div className="leaderboard-choice-grid">
              {BOARDS.map((b, index) => (
                <React.Fragment key={b.id}>
                  <button
                    ref={(el) => {
                      // Ordre clavier = ordre à l'écran : les difficultés
                      // s'insèrent juste après la case Blind Test Survie.
                      const refIndex = index <= 2 ? index : index + (survieOpen ? 4 : 0);
                      menuItemRefs.current[refIndex] = el;
                    }}
                    type="button"
                    role="menuitemradio"
                    aria-checked={board === b.id}
                    aria-expanded={b.id === 'blind_survie' ? survieOpen : undefined}
                    className={`leaderboard-choice ${board === b.id ? 'selected' : ''}`}
                    onClick={() => chooseBoard(b.id)}
                  >
                    <span className="leaderboard-choice-icon" aria-hidden="true">{b.emoji}</span>
                    <span className="leaderboard-choice-name">{b.name}</span>
                    {b.id === 'blind_survie' && (
                      <span className={`leaderboard-choice-chevron ${survieOpen ? 'open' : ''}`} aria-hidden="true">▾</span>
                    )}
                  </button>

                  {b.id === 'blind_survie' && survieOpen && (
                    <div className="leaderboard-difficulties" role="group" aria-label="Difficulté du Blind Test Survie">
                      <div className="leaderboard-menu-subtitle">❤️ Difficulté Survie</div>
                      <div className="leaderboard-choice-grid">
                        <button
                          ref={(el) => { menuItemRefs.current[3] = el; }}
                          type="button"
                          role="menuitemradio"
                          aria-checked={difficulty === ''}
                          className={`leaderboard-choice ${difficulty === '' ? 'selected' : ''}`}
                          onClick={() => chooseDifficulty('')}
                        >
                          <span className="leaderboard-choice-icon" aria-hidden="true">❤️</span>
                          <span className="leaderboard-choice-name">Toutes difficultés</span>
                        </button>
                        {SURVIE_DIFFICULTIES.map((d, difficultyIndex) => (
                          <button
                            key={d.id}
                            ref={(el) => { menuItemRefs.current[4 + difficultyIndex] = el; }}
                            type="button"
                            role="menuitemradio"
                            aria-checked={difficulty === d.id}
                            className={`leaderboard-choice ${difficulty === d.id ? 'selected' : ''}`}
                            onClick={() => chooseDifficulty(d.id)}
                          >
                            <span className="leaderboard-choice-icon" aria-hidden="true">{d.emoji}</span>
                            <span className="leaderboard-choice-name">{d.name}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>
        )}
      </div>

      {board === 'blind_survie' && difficulty && legacyUnallocated && !loading && (
        <p className="leaderboard-legacy-note">
          Certains anciens totaux restent dans « Toutes difficultés » : leur difficulté n’était pas enregistrée.
        </p>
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
          <p>Le classement se remplit dès les premières parties terminées : sois le premier à y figurer !</p>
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
                    {board === 'blind_survie'
                      ? ` · 🔥 série ${u.bestStreak || 0}${u.bestStreakPoints != null
                        ? ` · ${u.bestStreakPoints} pts sur la série`
                        : (u.bestStreak || 0) > 0 ? ' · points de série non enregistrés' : ''} · ❤️ ${u.roundsSurvived || 0} manches survécues`
                      : board === 'general'
                        ? ` · ${u.xp || 0} XP`
                        : u.bestScore != null
                          ? ` · meilleur score ${u.bestScore} pts · ${u.points} pts au total`
                          : ' · meilleur score non enregistré'}
                  </div>
                  {(u.progression?.favoriteBadges || []).length > 0 && (
                    <div className="rank-favorite-badges" aria-label="Badges favoris">
                      {(u.progression?.favoriteBadges || []).map((id) => BADGE_BY_ID[id] ? (
                        <BadgeMedallion key={id} def={BADGE_BY_ID[id]} unlocked size={30} />
                      ) : null)}
                    </div>
                  )}
                </div>
                <div className="rank-xp">{board === 'blind_survie'
                  ? `🔥 ${u.bestStreak || 0}`
                  : board === 'general'
                    ? `Niv. ${u.level ?? lv.level}`
                    : u.bestScore != null ? `${u.bestScore} pts` : '—'}</div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
