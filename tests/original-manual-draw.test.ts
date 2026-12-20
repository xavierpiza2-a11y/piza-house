import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';

describe('Bingo Original — « Tirer maintenant » affiche immédiatement le nouveau numéro', () => {
  test('l’hôte applique la salle renvoyée par le serveur, pas son état optimiste périmé', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    const originalBranch = app.slice(
      app.indexOf("if (room.gameType === 'bingo_original') {", app.indexOf('const handleNextRound')),
      app.indexOf('const cfg =', app.indexOf('const handleNextRound'))
    );

    // Le serveur tire le numéro et renvoie bingo.currentNumber/drawnNumbers.
    // Réappliquer `updated` après l'appel écrasait cet état reçu par SSE :
    // currentQ avançait, mais l'ancien numéro restait affiché 10 s.
    expect(originalBranch).toContain('const saved = await dbSet');
    expect(originalBranch).toContain('if (saved) setRoom(saved)');
    expect(originalBranch).not.toContain('setRoom(updated)');
  });

  test('dbSet renvoie la salle serveur après le PUT de la racine', () => {
    const api = readFileSync('src/lib/api.ts', 'utf8');
    const rootUpdate = api.slice(
      api.indexOf('// Exact room root update: rooms/CODE'),
      api.indexOf('// SFX trigger: rooms/CODE/sfxTrigger')
    );
    expect(rootUpdate).toContain('const res = await apiFetch');
    expect(rootUpdate).toContain('return res.ok ? await res.json().catch(() => null) : null');
  });
});
