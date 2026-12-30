// Interludes IA entre les manches : éligibilité, rythme et contexte de
// commentaire. Partagé client (App) et tests ; aucune donnée de la manche
// suivante n'entre dans le contexte (aucun indice).
import { GameType, isBingoType, isNumberGameType, Room } from '../types';
import { isArcadeType } from './arcade';
import { missingOneCards, playerBingoCards } from './bingo';

// Blind Test, ancien Quiz hérité et les bingos musicaux ont des
// commentaires entre manches. Bingo Original : numéros en défilement
// continu sans révélation, aucun interlude pendant la partie (les
// commentaires de scores finaux restent). Anciens arcade exclus.
export function isInterludeEligible(gameType?: string): boolean {
  if (!gameType || isArcadeType(gameType)) return false;
  if (isNumberGameType(gameType)) return false;
  // Survie = vrai défi : révélation éclair puis musique suivante,
  // jamais d'interlude ni de commentaire qui ralentit l'enchaînement.
  return gameType === 'blindtest' || gameType === 'quiz' || isBingoType(gameType);
}

export interface InterludeDecisionInput {
  gameType: GameType;
  currentQ: number; // manche qui vient de se terminer (0-indexée)
  totalRounds: number;
  enabled?: boolean;
  freq?: number;
}

// Rythme : réglage admin existant (toggle + fréquence, défaut toutes les
// 3 manches ; fréquence 1 = chaque manche). Jamais après la dernière
// manche : on va directement aux scores.
export function shouldShowInterlude(input: InterludeDecisionInput): boolean {
  const nextQ = input.currentQ + 1;
  if (nextQ >= input.totalRounds) return false;
  if (input.enabled === false) return false;
  if (!isInterludeEligible(input.gameType)) return false;
  const freq = Math.max(1, Math.floor(input.freq || 3));
  return nextQ % freq === 0;
}

const ANNOUNCE_LABEL: Record<string, string> = {
  quine: '🎱 QUINE',
  double: '🎱🎱 DOUBLE LIGNE',
  carton: '🏆 CARTON PLEIN',
  challenge: '🎭 Défi flash validé',
};

export interface InterludeContext {
  answerLabel: string;
  answeredCorrectly: string[];
  announcements: string;
  suspense: string;
  context: string;
  fallbackComment: string;
  fallbackEmoji: string;
}

// Contexte de la manche terminée, adapté au jeu :
// - bingo musical : titre + réponse, joueurs ayant tamponné juste,
//   annonces (quine/double/carton/défi flash), suspense à une case ;
// - Bingo Original : numéro tiré, mêmes annonces/suspense, aucune musique ;
// - autres jeux : bonne réponse et joueurs ayant trouvé, comme avant.
export function buildInterludeContext(room: Room, roundIdx: number): InterludeContext {
  const players = Object.values(room.players || {});
  const nameOf = (id: string) => room.players?.[id]?.name || id;
  const q = room.questions[roundIdx];
  const isBingo = isBingoType(room.gameType);
  const isOriginal = isNumberGameType(room.gameType);

  let answerLabel = q?.choices[q.answer] || '';
  if (isOriginal) {
    const drawn = room.bingo?.drawnNumbers || [];
    const num = drawn[roundIdx] ?? room.bingo?.currentNumber;
    answerLabel = num != null ? `le ${num}` : 'le numéro tiré';
  } else if (isBingo && q) {
    const answer = q.choices[q.answer] || '';
    answerLabel = q.title && answer && q.title !== answer
      ? `${q.title} — ${answer}`
      : q.title || answer;
  }

  let answeredCorrectly: string[] = [];
  if (isBingo) {
    const attempts = room.bingo?.attempts[String(roundIdx)] || {};
    answeredCorrectly = players
      .filter((p) => attempts[p.id]?.correct === true)
      .map((p) => p.name);
    if (!answeredCorrectly.length && !Object.keys(attempts).length) {
      const answers = room.answers?.[roundIdx] || {};
      answeredCorrectly = players
        .filter((p) => q && answers[p.id]?.choice === q.answer)
        .map((p) => p.name);
    }
  } else {
    const answers = room.answers?.[roundIdx] || {};
    answeredCorrectly = players
      .filter((p) => q && answers[p.id]?.choice === q.answer)
      .map((p) => p.name);
  }

  const roundAnnouncements = isBingo
    ? (room.bingo?.announcements || []).filter((a) => a.round === roundIdx)
    : [];
  const announcements = roundAnnouncements.length
    ? roundAnnouncements
        .map((a) => `${ANNOUNCE_LABEL[a.kind] || a.kind} pour ${nameOf(a.playerId)} (+${a.points} pts)`)
        .join(' · ')
    : 'aucune annonce cette manche';

  const suspenseList = isBingo && room.bingo
    ? players
        .map((p) => {
          const near = missingOneCards(playerBingoCards(room.bingo, p.id), room.bingo!.size, room.gameType);
          return near ? `${p.name} (plus qu'une case pour ${near === 'carton' ? 'le CARTON PLEIN' : near === 'double' ? 'la DOUBLE QUINE' : 'une ligne'})` : null;
        })
        .filter(Boolean) as string[]
    : [];
  const suspense = suspenseList.length ? suspenseList.join(' · ') : 'personne à une case près';

  const survieContext = room.gameType === 'blind_survie' && room.survie
    ? [
        room.survie.lastEliminated.length
          ? `Éliminés spectateurs : ${room.survie.lastEliminated.map(nameOf).join(', ')}.`
          : 'Aucun éliminé cette manche.',
        room.survie.lastLifeLost.length
          ? `Vies perdues : ${room.survie.lastLifeLost.map(nameOf).join(', ')}.`
          : '',
        `Survivants : ${Object.entries(room.survie.players).filter(([, ps]) => ps.alive).map(([id]) => nameOf(id)).join(', ') || 'aucun'}.`,
        'C’est un Blind Test Survie : parle de vies, de cœurs, d’éliminés spectateurs et du dernier survivant.',
      ].filter(Boolean).join('\n')
    : '';
  const context = survieContext || (isBingo
    ? [
        `Événements de la manche : ${announcements}.`,
        `Suspense : ${suspense}.`,
        isOriginal
          ? 'C’est un bingo à numéros : parle de boules, de numéros et de grilles, jamais de musique.'
          : 'Les joueurs tamponnent leur grille : parle de cases, de tampons, de quine et de carton plein.',
      ].join('\n')
    : '');

  // Commentaire de secours si l'IA échoue : adapté bingo, la partie continue.
  const topAnnouncement = roundAnnouncements[roundAnnouncements.length - 1];
  let fallbackComment: string;
  let fallbackEmoji = '🎱';
  if (topAnnouncement) {
    fallbackComment = `${ANNOUNCE_LABEL[topAnnouncement.kind] || 'Bingo'} pour ${nameOf(topAnnouncement.playerId)} ! La table tremble, on continue !`;
    fallbackEmoji = topAnnouncement.kind === 'carton' ? '🏆' : '🎱';
  } else if (isOriginal) {
    fallbackComment = answeredCorrectly.length
      ? `${answerLabel} est tombé, et ${answeredCorrectly.join(', ')} ${answeredCorrectly.length > 1 ? 'ont' : 'a'} tamponné ! La boule suivante arrive…`
      : `${answerLabel} est tombé et personne n’a tamponné. Les grilles font semblant de ne pas être vexées.`;
  } else if (isBingo) {
    fallbackComment = answeredCorrectly.length
      ? `${answerLabel} : ${answeredCorrectly.join(', ')} ${answeredCorrectly.length > 1 ? 'ont' : 'a'} tamponné juste ! Les grilles se remplissent…`
      : `${answerLabel}… et aucune grille n’a bougé. Les tampons sont en grève ?`;
    fallbackEmoji = '🎵';
  } else {
    fallbackComment = answeredCorrectly.length
      ? `${answerLabel} ! Bien vu à ${answeredCorrectly.join(', ')} !`
      : `${answerLabel}… et personne n’a trouvé. La honte va durer.`;
    fallbackEmoji = '🎤';
  }

  return { answerLabel, answeredCorrectly, announcements, suspense, context, fallbackComment, fallbackEmoji };
}
