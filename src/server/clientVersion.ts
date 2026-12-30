import fs from 'fs';
import path from 'path';
import { clientAssetFromUrl } from '../lib/clientVersion';

let cached: { mtimeMs: number; asset: string | null } | null = null;

/**
 * Asset Vite hashé servi par ce serveur, lu dans dist/index.html.
 * PIZA_CLIENT_ASSET ne sert qu'aux tests automatisés. En dev (pas de
 * dist), null : aucun contrôle de version n'est appliqué.
 */
export function currentServerClientAsset(): string | null {
  const forced = (process.env.PIZA_CLIENT_ASSET || '').trim();
  if (forced) return clientAssetFromUrl(forced) || forced;
  // Hors production (dev, tests en processus avec un vieux dist local),
  // aucun contrôle : seul le serveur qui sert le bundle le compare.
  if (process.env.NODE_ENV !== 'production') return null;
  const indexPath = path.resolve(process.cwd(), 'dist', 'index.html');
  try {
    const stat = fs.statSync(indexPath);
    if (cached && cached.mtimeMs === stat.mtimeMs) return cached.asset;
    const html = fs.readFileSync(indexPath, 'utf8');
    const match = html.match(/assets\/(index-[A-Za-z0-9_-]+\.js)/);
    const asset = match ? match[1] : null;
    cached = { mtimeMs: stat.mtimeMs, asset };
    return asset;
  } catch {
    return null;
  }
}
