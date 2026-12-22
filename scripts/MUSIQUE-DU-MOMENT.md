# Musique du moment — entretien mensuel

Catégorie créée le 22 décembre 2026 à la demande de Xavier, à tenir à
jour chaque mois.

## Règle de la catégorie

- Titres du moment : charts France et international des dernières
  semaines (Deezer chart + playlists éditoriales « Hits du moment »).
- Réponse = artiste. Aucun titre explicite, extrait Deezer présent,
  versions originales (pas de karaoké/live/remix douteux).
- Réservoir : `reservoirs-nouvelles-categories-a.json`, clé
  `musique-du-moment`, environ 100 titres uniques.
- Playlists : « Musique du moment — Mix 1..10 » dans les 4 jeux
  musicaux, ids stables `cat-<jeu>-musique-du-moment-mix-<n>`.

## Procédure mensuelle

1. Régénérer la clé `musique-du-moment` du réservoir depuis les
   charts Deezer du moment, vérifier chaque titre via
   `api.deezer.com/track/<id>` (preview présent, non explicite).
2. Présenter à Xavier les entrées/sorties marquantes avant application
   en production.
3. Appliquer sur une copie des données :
   `node scripts/generate-nouvelles-categories.mjs <saved.json> <out.json> <cats.json> <out-cats.json> --refresh musique-du-moment`
   (revérification Deezer en ligne par défaut ; `--offline` seulement
   si le réservoir vient d'être vérifié).
4. Test d'abord, production et GitHub seulement sur feu vert de Xavier,
   avec sauvegarde et sentinel avant/après.
5. Noter la date de mise à jour ci-dessous.

## Historique

- 22 décembre 2026 : création, charts de décembre 2026, test puis
  production sur validation de Xavier. Revérification Deezer fraîche
  depuis le serveur de production : 701 titres uniques des 7 nouvelles
  catégories avec extrait présent et aucun explicite, après remplacement
  de 21 versions sans extrait par des versions jouables équivalentes
  (dont Malcolm remplacé par Dawson dans Génériques TV).
