// Génération de A à Z d'une playlist du jeu en cours :
// génération IA -> vérification -> déduplication -> prêt à enregistrer/rejouer.
import { GameType, Question } from '../types';
import { isStudioGameType } from './aiStudio';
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
  onProgress?: (msg: string) => void,
  studioConfig?: any
): Promise<GeneratedPack> {
  // Chaque jeu musical génère avec ses propres réglages Studio IA
  // (plus de réutilisation aveugle du prompt blind test pour les bingos).
  // L'Original est un bingo à numéros : aucune playlist à générer.
  if (!isStudioGameType(gameType) || (gameType === 'bingo_original' || gameType === 'loto_traditionnel')) {
    throw new Error('La génération de packs concerne le Blind Test et les bingos musicaux.');
  }
  onProgress?.('✨ Génération des titres…');
  let questions = dedupe(await generateQuestions(gameType, theme, count, difficulty, studioConfig));
  let verifiedCount = questions.length;
  let rejected = 0;

  onProgress?.('🎧 Vérification des extraits Deezer…');
  let res = await verifyBlindQuestions(questions);
  verifiedCount = res.verified.length;
  rejected = res.rejected;
  questions = res.verified;
  // Deuxième passe si des manches ont été rejetées : compléter
  if (questions.length < count) {
    onProgress?.('🔁 Complément des manches rejetées…');
    const extra = dedupe(await generateQuestions(gameType, theme, count - questions.length + 3, difficulty, studioConfig))
      .filter((q) => !questions.some((v) => norm(v.title) === norm(q.title)));
    const res2 = await verifyBlindQuestions(extra);
    rejected += res2.rejected;
    questions = dedupe([...questions, ...res2.verified]).slice(0, count);
    verifiedCount = questions.length;
  }

  if (!questions.length) {
    throw new Error("Aucun extrait Deezer jouable trouvé pour ce thème. Essaie un thème plus connu.");
  }
  onProgress?.('💾 Enregistrement dans les playlists de ce jeu…');
  return { questions, verified: verifiedCount, rejected };
}
