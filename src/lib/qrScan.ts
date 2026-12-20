// Parseur pur du contenu d'un QR code scanné dans Piza-House.
//
// Formes reconnues, et elles seules :
//   - lien d'invitation  : https://…/?join=CODE   (ou relatif : ?join=CODE, /?join=CODE)
//   - code brut de salle : CODE (5 caractères alphanumériques, ex. AB12C)
//   - appairage TV       : https://…/?tvPair=ID&pairCode=CODE
//   - appairage TV seul  : https://…/?tvPair=ID
//
// Tout le reste renvoie null : autre lien, autre paramètre connu (?tv=…),
// code de mauvaise longueur, pairCode sans tvPair, combinaison ambiguë
// (join + tvPair), paramètre reconnu dupliqué, schéma non http(s), texte libre.
//
// Le code de salle est normalisé en majuscules (comme genCode/HomeScreen).
// L'identifiant TV et le pairCode sont rendus tels quels, casse préservée :
// c'est au serveur de les comparer à ce qu'il a émis.

export type QrScanResult =
  | { type: 'join'; code: string; raw: string }
  | { type: 'tvPair'; tvPairId: string; pairCode?: string; raw: string };

// Code de salle : genCode() produit 5 caractères base36 en majuscules.
const ROOM_CODE_RE = /^[A-Za-z0-9]{5}$/;
// Identifiant d'appairage TV et code d'appairage : jetons opaques émis par le
// serveur, on accepte les caractères d'URL non réservés, sans espace ni slash.
const PAIR_TOKEN_RE = /^[A-Za-z0-9._~-]{1,128}$/;

// Paramètres que l'application sait interpréter : leur présence hors des
// combinaisons valides rend le QR ambigu ou non géré, donc rejeté.
const KNOWN_PARAMS = ['join', 'tvPair', 'pairCode', 'tv'] as const;

function parseParams(params: URLSearchParams, raw: string): QrScanResult | null {
  for (const name of KNOWN_PARAMS) {
    if (params.getAll(name).length > 1) return null; // dupliqué : ambigu
  }
  if (params.has('tv')) return null; // mode TV direct : pas du ressort du scanner

  const join = params.get('join');
  const tvPairId = params.get('tvPair');
  const pairCode = params.get('pairCode');

  if (join !== null) {
    if (tvPairId !== null || pairCode !== null) return null; // ambigu
    const code = join.trim();
    if (!ROOM_CODE_RE.test(code)) return null;
    return { type: 'join', code: code.toUpperCase(), raw };
  }

  if (tvPairId !== null) {
    const id = tvPairId.trim();
    if (!PAIR_TOKEN_RE.test(id)) return null;
    if (pairCode === null) return { type: 'tvPair', tvPairId: id, raw };
    const code = pairCode.trim();
    if (!PAIR_TOKEN_RE.test(code)) return null;
    return { type: 'tvPair', tvPairId: id, pairCode: code, raw };
  }

  return null; // pairCode seul, ou aucun paramètre reconnu
}

export function parseQrScan(input: unknown): QrScanResult | null {
  if (typeof input !== 'string') return null;
  const raw = input.trim();
  if (!raw) return null;

  // Code brut de salle, sans lien.
  if (ROOM_CODE_RE.test(raw)) {
    return { type: 'join', code: raw.toUpperCase(), raw };
  }

  // Lien complet http(s) ou lien relatif portant une query (?join=…, /?join=…).
  let url: URL;
  try {
    url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  } catch {
    if (!raw.startsWith('?') && !raw.startsWith('/')) return null;
    try {
      url = new URL(raw, 'https://piza-house.invalid');
    } catch {
      return null;
    }
  }

  if (!url.search) return null;
  return parseParams(url.searchParams, raw);
}
