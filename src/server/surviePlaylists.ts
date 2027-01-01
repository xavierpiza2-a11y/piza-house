// Playlists Blind Test Survie embarquées : 12 thèmes permanents,
// 5 playlists par thème, 150 titres sans doublon interne (doublons
// autorisés d'une playlist à l'autre). Le fichier JSON est généré et
// vérifié hors ligne (Deezer : extrait présent, non explicite) puis
// livré avec le code serveur ; il ne pollue ni la bibliothèque admin
// ni les données des joueurs.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Question } from '../types';
import { SURVIE_THEME_DEFS } from '../lib/categories';

export interface SurviePlaylist {
  title: string;
  questions: Question[];
}
export interface SurvieTheme {
  slug: string;
  name: string;
  emoji: string;
  reservoirCount: number;
  newCount: number;
  playlists: SurviePlaylist[];
}

interface SurvieData {
  version: number;
  generatedAt?: string;
  themes: SurvieTheme[];
}

let cached: SurvieTheme[] | null = null;

function dataPath(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.join(here, 'survie-playlists.json');
}

function cleanQuestion(raw: any): Question | null {
  if (!raw || typeof raw.url !== 'string' || !/^https:\/\/www\.deezer\.com\/track\/\d+$/.test(raw.url)) return null;
  if (typeof raw.title !== 'string' || !raw.title.trim()) return null;
  if (!Array.isArray(raw.choices) || raw.choices.length !== 4) return null;
  if (!raw.choices.every((c: any) => typeof c === 'string' && c.trim())) return null;
  if (!Number.isInteger(raw.answer) || raw.answer < 0 || raw.answer > 3) return null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : raw.url,
    url: raw.url,
    title: raw.title.trim().slice(0, 160),
    choices: raw.choices.map((c: string) => c.trim().slice(0, 120)),
    answer: raw.answer,
  };
}

export function survieThemes(): SurvieTheme[] {
  if (cached) return cached;
  let parsed: SurvieData | null = null;
  try {
    parsed = JSON.parse(fs.readFileSync(dataPath(), 'utf8')) as SurvieData;
  } catch (err) {
    console.error('[SURVIE] Playlists embarquées illisibles :', err);
    cached = [];
    return cached;
  }
  const bySlug = new Map((parsed?.themes || []).map((t) => [t.slug, t]));
  const themes: SurvieTheme[] = [];
  for (const def of SURVIE_THEME_DEFS) {
    const raw = bySlug.get(def.slug);
    if (!raw) continue;
    const playlists: SurviePlaylist[] = [];
    for (const rawPlaylist of raw.playlists || []) {
      const questions = (rawPlaylist.questions || [])
        .map(cleanQuestion)
        .filter((q): q is Question => !!q);
      // Zéro doublon interne, par URL Deezer.
      const seen = new Set<string>();
      const deduped = questions.filter((q) => {
        if (seen.has(q.url)) return false;
        seen.add(q.url);
        return true;
      });
      if (deduped.length >= 150) {
        playlists.push({
          title: String(rawPlaylist.title || `${def.name} — Survie`).slice(0, 80),
          questions: deduped.slice(0, 150),
        });
      }
    }
    if (playlists.length) {
      themes.push({
        slug: def.slug,
        name: def.name,
        emoji: def.emoji,
        reservoirCount: Number(raw.reservoirCount) || 0,
        newCount: Number(raw.newCount) || 0,
        playlists: playlists.slice(0, 5),
      });
    }
  }
  cached = themes;
  return cached;
}

export function survieCategoryId(slug: string): string {
  return `blind_survie:${slug}`;
}

export function survieThemeByCategoryId(categoryId: string): SurvieTheme | null {
  const slug = categoryId.startsWith('blind_survie:') ? categoryId.slice('blind_survie:'.length) : '';
  return survieThemes().find((t) => t.slug === slug) || null;
}

export function survieCategoriesPayload() {
  return survieThemes().map((theme, i) => ({
    id: survieCategoryId(theme.slug),
    gameType: 'blind_survie' as const,
    name: theme.name,
    emoji: theme.emoji,
    visible: true,
    sortOrder: i,
    createdAt: 0,
    updatedAt: 0,
    playlistCount: theme.playlists.length,
  }));
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Tire une playlist survie du thème (jamais deux fois la même de
 * suite si un autre choix existe) et mélange l'ordre des titres et
 * des choix côté serveur : aucune répétition dans la partie.
 */
export function pickSurviePlaylist(
  categoryId: string,
  excludeTitles: (string | undefined)[] = [],
): { theme: SurvieTheme; title: string; questions: Question[] } | null {
  const theme = survieThemeByCategoryId(categoryId);
  if (!theme || !theme.playlists.length) return null;
  const excluded = new Set(excludeTitles.filter(Boolean));
  const candidates = theme.playlists.filter((p) => !excluded.has(p.title));
  const pool = candidates.length ? candidates : theme.playlists;
  const playlist = pool[Math.floor(Math.random() * pool.length)];
  const questions = shuffle(playlist.questions).map((q) => {
    const order = shuffle(q.choices.map((_, i) => i));
    return {
      ...q,
      choices: order.map((i) => q.choices[i]),
      answer: order.indexOf(q.answer),
    };
  });
  return { theme, title: playlist.title, questions };
}
