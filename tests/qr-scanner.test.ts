import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseQrScan } from '../src/lib/qrScan';

const read = (rel: string) => readFileSync(join(import.meta.dir, '..', rel), 'utf8');

describe('parseQrScan — rejoindre une salle', () => {
  test('lien ?join=CODE complet, code normalisé en majuscules', () => {
    expect(parseQrScan('https://piza-house.duckdns.org/?join=ab12c')).toEqual({
      type: 'join',
      code: 'AB12C',
      raw: 'https://piza-house.duckdns.org/?join=ab12c',
    });
  });

  test('lien relatif ?join=CODE et /?join=CODE', () => {
    expect(parseQrScan('?join=XY789')).toMatchObject({ type: 'join', code: 'XY789' });
    expect(parseQrScan('/?join=XY789')).toMatchObject({ type: 'join', code: 'XY789' });
  });

  test('code brut de 5 caractères, espaces autour tolérés', () => {
    expect(parseQrScan('ab12c')).toMatchObject({ type: 'join', code: 'AB12C' });
    expect(parseQrScan('  AB12C  ')).toMatchObject({ type: 'join', code: 'AB12C' });
  });

  test('paramètre bénin supplémentaire toléré dans le lien', () => {
    expect(parseQrScan('https://exemple.fr/?join=AB12C&utm_source=qr')).toMatchObject({
      type: 'join',
      code: 'AB12C',
    });
  });
});

describe('parseQrScan — appairage TV', () => {
  test('lien ?tvPair=ID&pairCode=CODE, casse préservée', () => {
    expect(parseQrScan('https://piza-house.duckdns.org/?tvPair=tv_abc-123&pairCode=Zz42')).toEqual({
      type: 'tvPair',
      tvPairId: 'tv_abc-123',
      pairCode: 'Zz42',
      raw: 'https://piza-house.duckdns.org/?tvPair=tv_abc-123&pairCode=Zz42',
    });
  });

  test('lien ?tvPair=ID seul, sans pairCode', () => {
    const result = parseQrScan('?tvPair=tv_abc-123');
    expect(result).toMatchObject({ type: 'tvPair', tvPairId: 'tv_abc-123' });
    expect(result && 'pairCode' in result ? result.pairCode : undefined).toBeUndefined();
  });
});

describe('parseQrScan — rejets', () => {
  const rejected: unknown[] = [
    '',
    '   ',
    null,
    undefined,
    12345,
    'bonjour tout le monde',
    'AB12', // trop court
    'AB12CD', // trop long
    'AB-12', // caractère interdit dans un code brut
    'https://exemple.fr/', // lien sans paramètre reconnu
    'https://exemple.fr/?tv=AB12C', // ancien paramètre TV, non géré par le scanner
    'https://exemple.fr/?join=AB12', // code trop court dans le lien
    'https://exemple.fr/?join=AB12CD', // code trop long dans le lien
    'https://exemple.fr/?join=AB-12', // caractère interdit dans le lien
    'https://exemple.fr/?join=', // code vide
    'https://exemple.fr/?pairCode=Zz42', // pairCode sans tvPair
    'https://exemple.fr/?tvPair=', // identifiant TV vide
    'https://exemple.fr/?tvPair=tv_1&pairCode=', // pairCode présent mais vide
    'https://exemple.fr/?tvPair=tv%201', // espace dans l’identifiant TV
    'https://exemple.fr/?join=AB12C&tvPair=tv_1', // ambigu : join + tvPair
    'https://exemple.fr/?join=AB12C&pairCode=Zz42', // ambigu : join + pairCode
    'https://exemple.fr/?join=AB12C&join=XY789', // paramètre dupliqué
    'javascript:alert(1)',
    'WIFI:T:WPA;S:maison;P:secret;;',
  ];

  for (const raw of rejected) {
    test(`rejette ${JSON.stringify(raw)}`, () => {
      expect(parseQrScan(raw)).toBeNull();
    });
  }
});

describe('QrScanner — composant', () => {
  const scanner = () => read('src/components/QrScanner.tsx');

  test('bloc visible avec bouton qui ouvre la caméra arrière', () => {
    const src = scanner();
    expect(src).toContain('Scanner un QR code');
    expect(src).toContain('Ouvrir la caméra');
    expect(src).toContain('getUserMedia');
    expect(src).toContain("facingMode: { ideal: 'environment' }");
  });

  test('BarcodeDetector si disponible, sinon jsQR sur canvas, décodage local', () => {
    const src = scanner();
    expect(src).toContain('BarcodeDetector');
    expect(src).toContain("from 'jsqr'");
    expect(src).toContain('getImageData');
    expect(src).toContain('parseQrScan');
    expect(src).not.toContain('fetch(');
  });

  test('arrêt caméra : pistes stoppées et nettoyage au démontage', () => {
    const src = scanner();
    expect(src).toContain('track.stop()');
    expect(src).toContain('cancelAnimationFrame');
    expect(src).toMatch(/useEffect\(\(\) => \{\s*return \(\) => \{/);
  });

  test('erreurs claires avec réessayer, aucun champ de code manuel', () => {
    const src = scanner();
    expect(src).toContain('Réessayer');
    expect(src).toContain('Fermer');
    expect(src).not.toContain('<input');
  });

  test('callback onScan(result) typé', () => {
    const src = scanner();
    expect(src).toContain('onScan: (result: QrScanResult) => void');
    expect(src).toContain('onScanRef.current(result)');
  });
});
