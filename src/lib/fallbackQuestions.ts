import { GameType, Question } from '../types';
import { ts } from './constants';

// Banque locale de secours : si l'IA ou Deezer sont indisponibles,
// la soirée continue. Questions de culture générale familiale.
const BANK: { question: string; answer: string; choices: string[] }[] = [
  { question: 'Quelle est la capitale de l\'Australie ?', answer: 'Canberra', choices: ['Sydney', 'Melbourne', 'Perth'] },
  { question: 'Combien de côtés a un hexagone ?', answer: '6', choices: ['5', '7', '8'] },
  { question: 'Qui a peint la Joconde ?', answer: 'Léonard de Vinci', choices: ['Picasso', 'Van Gogh', 'Monet'] },
  { question: 'Quel est le plus grand océan du monde ?', answer: 'Pacifique', choices: ['Atlantique', 'Indien', 'Arctique'] },
  { question: 'Combien de minutes dans 2 heures et demie ?', answer: '150', choices: ['120', '140', '180'] },
  { question: 'Quel animal est le symbole de la paix ?', answer: 'La colombe', choices: ['Le lion', 'Le renard', 'L\'aigle'] },
  { question: 'Quelle planète est surnommée la planète rouge ?', answer: 'Mars', choices: ['Vénus', 'Jupiter', 'Mercure'] },
  { question: 'Combien de joueurs dans une équipe de foot sur le terrain ?', answer: '11', choices: ['9', '10', '12'] },
  { question: 'Quel est l\'ingrédient de base du guacamole ?', answer: 'L\'avocat', choices: ['La tomate', 'Le concombre', 'La courgette'] },
  { question: 'En quelle année l\'homme a-t-il marché sur la Lune ?', answer: '1969', choices: ['1959', '1979', '1989'] },
  { question: 'Quelle est la langue la plus parlée au monde ?', answer: 'Le mandarin', choices: ['L\'anglais', 'L\'espagnol', 'L\'hindi'] },
  { question: 'Combien de pattes a une araignée ?', answer: '8', choices: ['6', '10', '12'] },
  { question: 'Quel fleuve traverse Paris ?', answer: 'La Seine', choices: ['La Loire', 'Le Rhône', 'La Garonne'] },
  { question: 'Qui chante « Formidable » ?', answer: 'Stromae', choices: ['Orelsan', 'Angèle', 'Vianney'] },
  { question: 'Combien de couleurs dans un arc-en-ciel ?', answer: '7', choices: ['5', '6', '8'] },
  { question: 'Quel est le métal liquide à température ambiante ?', answer: 'Le mercure', choices: ['Le plomb', 'L\'étain', 'Le zinc'] },
  { question: 'Dans quel pays se trouve la tour de Pise ?', answer: 'Italie', choices: ['Espagne', 'Grèce', 'Portugal'] },
  { question: 'Combien de jours dans une année bissextile ?', answer: '366', choices: ['364', '365', '367'] },
  { question: 'Quel instrument mesure la température ?', answer: 'Le thermomètre', choices: ['Le baromètre', 'L\'altimètre', 'Le sismographe'] },
  { question: 'Qui a écrit « Les Misérables » ?', answer: 'Victor Hugo', choices: ['Émile Zola', 'Gustave Flaubert', 'Alexandre Dumas'] },
  { question: 'Quelle est la monnaie du Japon ?', answer: 'Le yen', choices: ['Le won', 'Le yuan', 'Le ringgit'] },
  { question: 'Combien de continents sur Terre ?', answer: '7', choices: ['5', '6', '8'] },
  { question: 'Quel gaz les plantes absorbent-elles ?', answer: 'Le dioxyde de carbone', choices: ['L\'oxygène', 'L\'azote', 'L\'hydrogène'] },
  { question: 'Quel est le plus petit pays du monde ?', answer: 'Le Vatican', choices: ['Monaco', 'Malte', 'Andorre'] },
  { question: 'Combien de secondes dans une journée ?', answer: '86 400', choices: ['36 000', '60 000', '100 000'] },
  { question: 'Qui joue Jack dans Titanic ?', answer: 'Leonardo DiCaprio', choices: ['Brad Pitt', 'Tom Cruise', 'Matt Damon'] },
  { question: 'Quelle ville est surnommée la Ville lumière ?', answer: 'Paris', choices: ['Lyon', 'Bruxelles', 'Genève'] },
  { question: 'Quel organe pompe le sang ?', answer: 'Le cœur', choices: ['Le foie', 'Le poumon', 'Le rein'] },
  { question: 'Combien de lettres dans l\'alphabet français ?', answer: '26', choices: ['24', '25', '27'] },
  { question: 'Quel dessert italien est à base de café et mascarpone ?', answer: 'Le tiramisu', choices: ['La panna cotta', 'Le cannoli', 'Le panettone'] },
];

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function fallbackQuestions(count: number, excludeTitles: string[] = []): Question[] {
  const excluded = new Set(excludeTitles.map((t) => t.toLowerCase().trim()));
  const pool = shuffle(BANK.filter((q) => !excluded.has(q.question.toLowerCase().trim())));
  const picked = (pool.length >= count ? pool : shuffle(BANK)).slice(0, count);
  return picked.map((q) => {
    const pos = Math.floor(Math.random() * 4);
    const choices = [...q.choices];
    choices.splice(pos, 0, q.answer);
    return { id: ts() + Math.random(), url: '', title: q.question, choices, answer: pos };
  });
}

export function isQuizLike(gameType: GameType): boolean {
  return gameType !== 'blindtest';
}
