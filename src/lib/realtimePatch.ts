// Temps réel léger : le serveur diffuse un instantané complet à la
// connexion, puis des correctifs courts entre deux versions. Les
// correctifs sont calculés uniquement sur la salle déjà assainie pour
// les clients (anti-fuite) : aucun champ interne ne peut y entrer.

export type RealtimePatchPath = Array<string | number>;

export interface RealtimePatchOp {
  p: RealtimePatchPath;
  /** Nouvelle valeur. Absent quand d=true. */
  v?: unknown;
  /** Suppression du champ / élément. */
  d?: true;
}

export interface RoomPatchEvent {
  code: string;
  baseVersion: number;
  version: number;
  ops: RealtimePatchOp[];
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function cloneValue<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  return JSON.parse(JSON.stringify(value)) as T;
}

function diffInto(
  prev: unknown,
  next: unknown,
  path: RealtimePatchPath,
  ops: RealtimePatchOp[]
): void {
  if (Object.is(prev, next)) return;

  if (isPlainObject(prev) && isPlainObject(next)) {
    for (const key of Object.keys(prev)) {
      if (path.length === 0 && key === 'realtimeVersion') continue;
      if (!(key in next)) ops.push({ p: [...path, key], d: true });
    }
    for (const [key, value] of Object.entries(next)) {
      if (path.length === 0 && key === 'realtimeVersion') continue;
      if (!(key in prev)) ops.push({ p: [...path, key], v: cloneValue(value) });
      else diffInto(prev[key], value, [...path, key], ops);
    }
    return;
  }

  if (Array.isArray(prev) && Array.isArray(next)) {
    const shared = Math.min(prev.length, next.length);
    for (let i = 0; i < shared; i++) diffInto(prev[i], next[i], [...path, i], ops);
    for (let i = shared; i < next.length; i++) {
      ops.push({ p: [...path, i], v: cloneValue(next[i]) });
    }
    // Suppressions de queue en ordre décroissant : les indices déjà
    // émis restent valides pendant l'application.
    for (let i = prev.length - 1; i >= shared; i--) {
      ops.push({ p: [...path, i], d: true });
    }
    return;
  }

  // Égalité profonde bon marché pour les petites valeurs feuilles ;
  // les gros objets ont déjà été décomposés ci-dessus.
  if (
    prev && next && typeof prev === 'object' && typeof next === 'object' &&
    JSON.stringify(prev) === JSON.stringify(next)
  ) return;
  ops.push({ p: path, v: cloneValue(next) });
}

export function diffRoomPatch(prev: unknown, next: unknown): RealtimePatchOp[] {
  const ops: RealtimePatchOp[] = [];
  diffInto(prev, next, [], ops);
  return ops;
}

export function applyRoomPatch<T>(prev: T, ops: RealtimePatchOp[]): T {
  if (!prev || typeof prev !== 'object') return prev;
  const root: any = cloneValue(prev);
  for (const op of ops) {
    if (!op || !Array.isArray(op.p) || op.p.length === 0) continue;
    // Un correctif ne doit jamais pouvoir écrire hors de la salle.
    if (op.p.some((part) => part === '__proto__' || part === 'prototype' || part === 'constructor')) {
      continue;
    }
    let target: any = root;
    let valid = true;
    for (let i = 0; i < op.p.length - 1; i++) {
      const part = op.p[i];
      const nextPart = op.p[i + 1];
      if (target[part] === null || typeof target[part] !== 'object') {
        target[part] = typeof nextPart === 'number' ? [] : {};
      }
      target = target[part];
      if (!target || typeof target !== 'object') { valid = false; break; }
    }
    if (!valid) continue;
    const last = op.p[op.p.length - 1];
    if (op.d) {
      if (Array.isArray(target) && typeof last === 'number') target.splice(last, 1);
      else delete target[last];
    } else {
      target[last] = cloneValue(op.v);
    }
  }
  return root as T;
}
