import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const root = path.join(import.meta.dir, '..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');

function webpSize(file: string): { width: number; height: number } {
  const bytes = readFileSync(file);
  // WebP extended (VP8X), lossy (VP8 ) and lossless (VP8L) dimension fields.
  const kind = bytes.toString('ascii', 12, 16);
  if (kind === 'VP8X') {
    return {
      width: 1 + bytes.readUIntLE(24, 3),
      height: 1 + bytes.readUIntLE(27, 3),
    };
  }
  if (kind === 'VP8 ') {
    return {
      width: bytes.readUInt16LE(26) & 0x3fff,
      height: bytes.readUInt16LE(28) & 0x3fff,
    };
  }
  if (kind === 'VP8L') {
    const bits = bytes.readUInt32LE(21);
    return {
      width: 1 + (bits & 0x3fff),
      height: 1 + ((bits >> 14) & 0x3fff),
    };
  }
  throw new Error(`Format WebP non reconnu: ${file}`);
}

describe('entrée des jeux en carré', () => {
  test('cadre carré centré commun, image entière sans déformation', () => {
    const entry = read('src/components/screens/GameEntryScreen.tsx');
    const css = read('src/index.css');
    expect(entry).toContain('<div className="game-entry-hero">');
    expect(entry).not.toContain('game-entry-hero-original');
    expect(css).toContain('.game-entry-hero {');
    expect(css).toContain('width: min(210px, 56vw);');
    expect(css).toContain('aspect-ratio: 1 / 1;');
    expect(css).toContain('margin-inline: auto;');
    expect(css).toContain('object-fit: contain;');
    expect(css).toContain('object-position: center;');
    expect(css).not.toContain('.game-entry-hero-original');
    expect(css).not.toContain('.game-entry-hero { height: 150px; }');
  });

  test('Blind Test et bingos musicaux carrés en classique et six événements', () => {
    const games = ['blindtest', 'bingo-classique', 'bingo-express', 'bingo-defi'];
    const themes = ['', '-noel', '-saint-valentin', '-paques', '-halloween', '-ete', '-anniversaire'];
    for (const game of games) {
      for (const theme of themes) {
        const file = path.join(root, 'src/assets/images/3d', `game-${game}${theme}.webp`);
        expect(existsSync(file)).toBe(true);
        const { width, height } = webpSize(file);
        expect(width).toBe(height);
      }
    }
  });
});
