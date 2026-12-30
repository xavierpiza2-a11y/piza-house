// Identité du bundle réellement chargé dans l'onglet / la PWA.
//
// Incident Survie du 30 décembre 2026 : un téléphone gardait en
// mémoire le bundle d'avant le correctif audio. Le serveur et les
// playlists étaient à jour, Blind Test fonctionnait, mais l'ancien
// code ne montait pas le lecteur pour blind_survie : partie lancée,
// aucun élément audio, silence. Un service worker à jour ne remplace
// pas le JavaScript déjà chargé tant que la page n'est pas rechargée.
//
// Le nom hashé de l'asset Vite est donc l'identité de version : le
// client l'envoie à l'API, le serveur compare à l'asset de son
// index.html, et un client périmé est rechargé avant Démarrer plutôt
// que de lancer une partie silencieuse.
export const CLIENT_ASSET_HEADER = 'x-piza-client-asset';
export const CLIENT_OUTDATED_CODE = 'client_outdated';

export function clientAssetFromUrl(url: string): string | null {
  const match = url.match(/(?:^|\/)(index-[A-Za-z0-9_-]+\.js)(?:[?#].*)?$/);
  return match ? match[1] : null;
}

export const CURRENT_CLIENT_ASSET: string | null = (() => {
  try {
    return clientAssetFromUrl(import.meta.url);
  } catch {
    return null;
  }
})();

export function isClientOutdated(
  currentAsset: string | null | undefined,
  serverAsset: string | null | undefined,
): boolean {
  return !!currentAsset && !!serverAsset && currentAsset !== serverAsset;
}
