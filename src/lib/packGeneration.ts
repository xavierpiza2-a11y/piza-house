// Génération de A à Z d'un pack blind test / quiz :
// génération IA -> vérification -> déduplication -> prêt à enregistrer/rejouer.
import { GameType, Question } from '../types';
import { generateQuestions } from './claude';
import { searchDeezer } from './deezer';

const norm = (s: string) =>
  (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

function dedupe(questions: Question[]): Question[] {
  const seen = new Set<string>();
  return questions.filter((q) => {
    const key = norm(`${q.title}|${q.choices[q.answer] || ''}`);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Blind test : chaque manche doit avoir un extrait Deezer jouable.
// On cherche "artiste titre", on exige une correspondance plausible et un preview.
export async function verifyBlindQuestions(questions: Question[]): Promise<{ verified: Question[]; rejected: number }> {
  const verified: Question[] = [];
  let rejected = 0;
  for (const q of questions) {
    const artist = q.choices[q.answer] || '';
    try {
      const results: any[] = await searchDeezer(`${artist} ${q.title}`);
      const match = results.find((t) => {
        const okArtist = norm(t.artist?.name || '').includes(norm(artist)) || norm(artist).includes(norm(t.artist?.name || ''));
        const okTitle = norm(t.title || '').includes(norm(q.title)) || norm(q.title).includes(norm(t.title_short || t.title || ''));
        return t.id && t.preview && okArtist && okTitle;
      }) || results.find((t) => t.id && t.preview && norm(t.artist?.name || '').includes(norm(artist)));
      if (match) {
        verified.push({ ...q, url: `https://www.deezer.com/track/${match.id}`, title: q.title || match.title });
      } else {
        rejected++;
      }
    } catch {
      rejected++;
    }
  }
  return { verified, rejected };
}

export interface GeneratedPack {
  questions: Question[];
  verified: number;
  rejected: number;
}

export async function generatePack(
  gameType: GameType,
  theme: string,
  count: number,
  difficulty: string,
  onProgress?: (msg: string) => void
): Promise<GeneratedPack> {
  if (gameType !== 'blindtest' && gameType !== 'quiz') {
    throw new Error('La génération de packs concerne le blind test et le quiz.');
  }
  onProgress?.('✨ Génération des questions…');
  let questions = dedupe(await generateQuestions(gameType, theme, count, difficulty));
  let verifiedCount = questions.length;
  let rejected = 0;

  if (gameType === 'blindtest') {
    onProgress?.('🎧 Vérification des extraits Deezer…');
    let res = await verifyBlindQuestions(questions);
    verifiedCount = res.verified.length;
    rejected = res.rejected;
    questions = res.verified;
    // Deuxième passe si des manches ont été rejetées : compléter
    if (questions.length < count) {
      onProgress?.('🔁 Complément des manches rejetées…');
      const extra = dedupe(await generateQuestions(gameType, theme, count - questions.length + 3, difficulty))
        .filter((q) => !questions.some((v) => norm(v.title) === norm(q.title)));
      const res2 = await verifyBlindQuestions(extra);
      rejected += res2.rejected;
      questions = dedupe([...questions, ...res2.verified]).slice(0, count);
      verifiedCount = questions.length;
    }
  } else {
    // Quiz : questions complètes et sans doublon, compléter si besoin
    questions = questions.filter((q) => q.title.trim() && q.choices.every((c) => c.trim()));
    if (questions.length < count) {
      const extra = dedupe(await generateQuestions(gameType, theme, count - questions.length, difficulty));
      questions = dedupe([...questions, ...extra]).slice(0, count);
    }
    verifiedCount = questions.length;
  }

  if (!questions.length) {
    throw new Error(
      gameType === 'blindtest'
        ? "Aucun extrait Deezer jouable trouvé pour ce thème. Essaie un thème plus connu."
        : 'Génération vide, réessaie.'
    );
  }
  onProgress?.('💾 Enregistrement dans ta bibliothèque…');
  return { questions, verified: verifiedCount, rejected };
}
