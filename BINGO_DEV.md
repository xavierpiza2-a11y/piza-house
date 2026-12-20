# Bingo Piza-House — développement local uniquement

Copie de travail isolée (`~/workspace/piza-house-bingo-dev`). Rien n'a été
déployé : ni production, ni serveur nevo, ni GitHub. L'original
`~/workspace/piza-house` n'a pas été modifié.

## Lancer en local

```bash
cd ~/workspace/piza-house-bingo-dev
npm run dev        # http://localhost:3000 (Vite + API)
# ou, build local :
npm run build && PORT=5655 DATA_DIR=/tmp/piza-bingo-data NODE_ENV=production npx tsx server.ts
```

Tests : `bun test` · Lint : `npm run lint`

## Les 4 modes (remplacements validés le 13 décembre 2026)

| Mode | Remplace | Format |
|---|---|---|
| Bingo Classique | Quiz Culture G. | Musical 4×4, pool 40 titres |
| Bingo Express | Pizza Catch | Musical 3×3, pool 25 titres |
| Bingo Défi | Mémoire du Chef | Musical 4×4, pool 40, cases catégories + défis flash |
| Bingo Original | Réflexe Éclair | **Non musical** : numéros 1–75, grille 5×5 B-I-N-G-O, centre libre |

**Frénésie Pizza est elle aussi supprimée** (décision du 13 décembre 2026) :
l'Original n'apparaît qu'une seule fois. Quiz/Pizza Catch/Frénésie Pizza/
Mémoire du Chef/Réflexe Éclair sont retirés de l'accueil et de la création
(le serveur refuse d'en créer, packs anciens non rejouables) mais leurs
définitions restent lisibles pour les anciennes salles/packs.

## Accueil final (5 modes)

- **Principaux jeux** : Blind Test · Bingo Classique
- **Bingo** (3 modes) : Bingo Express · Bingo Défi · Bingo Original
  (tuile large sur les deux colonnes, numéros uniquement)

Visuels des tuiles bingo en SVG intégré (`src/components/BingoTileArt.tsx`),
dans la palette de l'app (bleu nuit/indigo, néons cyan-violet-rose, doré,
Nunito) et le même cadre que les tuiles 3D existantes : grille + notes pour
les bingos musicaux, boules numérotées B-I-N-G-O pour l'Original.

## Règles communes

- Grille unique par joueur, générée côté serveur (y compris en retard).
- Une seule tentative par manche (case tapée, ou « Pas sur ma grille »).
- Validation 100 % serveur : tampon et points appliqués à la révélation,
  rien ne fuit avant (ni justesse, ni correspondance case→titre/numéro,
  ni ordre de tirage futur).
- Points : case 10, quine (ligne/diagonale) 100, double ligne 200,
  carton plein 300, défi flash 50.
- Suspense hôte/TV : « Plus qu'une case pour X ! » ; annonces
  quine/double/carton sur l'écran joueur, l'hôte et la TV.
- L'hôte joue aussi (il a sa grille) et pilote révélation/suite/fin.
  Invités sans compte, QR/salon, mode TV, étoiles/badges : existant réutilisé.

## Bingo musical (Classique / Express / Défi)

- Thème généré comme un blind test (extraits Deezer vérifiés), de la taille
  du pool du preset, enregistré dans le dossier du jeu ; ou playlist du même
  jeu chargée depuis son dossier dans le setup.
- **Pack trop petit** : le serveur complète sans doublon uniquement depuis
  les autres playlists du même dossier (mention dans le lobby).
  Si le dossier ne suffit pas, création refusée avec message clair.
- Cases : titre de la chanson + réponse affichée (`choices[answer]`).
  Règle Xavier respectée : Disney/films/génériques → titre du film/série.
- **Défi — limite honnête** : les packs n'ont ni décennie, ni genre, ni
  métadonnée film/duo. Les cases catégories sont donc uniquement des
  prédicats vérifiables depuis titre/réponse (duo &/feat., chiffre dans le
  titre, titre en un mot, initiale A–M / N–Z, « love/amour »…). Une catégorie
  n'est placée que si 3 à 20 titres du pool la satisfont ; sinon la case
  redevient une case titre. Aucune fausse validation.
- Défis flash toutes les 5 manches à la révélation (chanter/danser/mimer…),
  +50 pts validés par l'hôte, une fois par défi.

## Bingo Original (numéros)

- Aucun thème, aucun pack au setup : ouvrir la salle, inviter, démarrer.
- Grille 5×5 : B 1–15, I 16–30, N 31–45, G 46–60, O 61–75, centre libre (★),
  uniquement des numéros dans les cases.
- Tirage aléatoire côté serveur, sans doublon, ordre futur secret ;
  l'hôte/TV affiche la boule tirée et l'historique des numéros.
- Format isolé dans `BINGO_ORIGINAL_FORMAT` (`src/lib/bingo.ts`) pour
  basculer facilement (ex. 1–90) si Xavier le demande.

## Limites connues

- Pas de capture mobile réalisée (aucun navigateur headless dans l'environnement) ;
  rendu vérifié par build + smoke test API, à valider visuellement par Xavier.
- Génération d'un pool de 60+ titres : non concernée (Original = numéros) ;
  40 titres vérifiés Deezer peuvent prendre un moment (recherches séquentielles).
- Lecteur Deezer du bingo musical masqué pendant la manche (retour Xavier
  14 décembre 2026) : audio chez l'hôte via iframe 1x1 transparente non
  cliquable, aucun titre/pochette/contrôle visible avant la révélation ;
  grand compteur du temps restant pour répondre (25 s sur tous les
  bingo, retour Xavier 14 décembre 2026 ; compteur compact responsive
  mobile, aligné en haut, aucun débordement horizontal), urgent sur les 3 dernières secondes, « Temps écoulé » à 0.
  Autoplay de l'iframe masquée à confirmer en partie réelle sur téléphone.
- Anciens packs (quiz, arcade, Frénésie) : aucun dossier, non proposés ni rejouables.

## Dossiers de playlists par jeu (14 décembre 2026)

Chaque jeu musical a son propre dossier de playlists, accessible uniquement
depuis le jeu correspondant : Blind Test, Bingo Classique, Bingo Express,
Bingo Défi. Bingo Original (numéros) n'a pas de dossier. Le bouton 📂 du
setup ouvre « Playlists <jeu> » filtré sur ce jeu ; génération et
enregistrement manuel rangent dans le dossier du jeu en cours ; duplication
dans le même dossier ; le serveur refuse tout usage cross-dossier (liste,
création de salle avec packId, complétion de pool uniquement même dossier).
Les doublons de titres entre packs/dossiers sont autorisés (Xavier), jamais
à l'intérieur d'un même pool de partie (déduplication serveur).

Rangement sur l'instance de test nevo (port 5641) : 20 packs Blind Test
(270 manches), « Bingo Classique test — 40 titres » en Bingo Classique,
packs de départ « Bingo Express test — 25 titres » et
« Bingo Défi test — 40 titres » (titres déjà vérifiés Deezer réutilisés,
Défi favorisant duos/chiffres/titres en un mot/love). Total test :
23 packs / 375 manches. Production inchangée (20 packs / 270 manches) ;
migration production seulement lors de la mise à jour de l'original validée.

## Studio IA par jeu (14 décembre 2026, option B validée par Xavier)

Menu Admin → Config refait : **Studio IA — prompts par jeu** pour les 5 jeux
actuels (Blind Test, Bingo Classique, Express, Défi, Original). Par jeu,
blocs accordéon Génération de playlist (absent pour l'Original, numéros),
Commentaires de manche, Scores finaux ; badges Par défaut / Personnalisé par
bloc et par jeu, sauvegarde, réinitialisation par bloc et par jeu, copie des
réglages depuis un autre jeu (génération jamais copiée vers/depuis
l'Original : réglages musique du jeu cible conservés).

- **Mode simple** : style de réponse commun aux commentaires (Drôle par
  défaut, Vulgaire, Méchant, Humour noir, Taquin, Jeux de mots, Absurde,
  Commentateur sportif, Présentateur télé, Mélange surprise tiré au sort à
  chaque commentaire), intensité Doux/Normal/À fond, longueur Très
  court/Court/Normal ; génération : difficulté par défaut, décennies
  (toutes/70→2020 multi), part français/international, public
  famille/tout public/connaisseurs. Le prompt se construit automatiquement
  (`src/lib/aiStudio.ts`, module pur testé).
- **Mode avancé replié** par bloc : texte d'instruction éditable, variables
  insérables en un tap, avertissement variables inconnues, aperçu du prompt
  final sur données d'exemple, règles verrouillées en lecture seule ajoutées
  au runtime (format JSON exact, nombre exact de titres, règle Disney
  films/génériques → titre du film/série, pas de doublon dans le pack,
  extraits vérifiés Deezer ; commentaires : on taquine prénoms/scores/ratés
  uniquement, jamais apparence/santé/origine/vie privée).
- **Bouton Tester** (commentaires) : fausses données étiquetées, appel réel
  IA admin, résultat ou erreur affichés ; génération : aperçu seulement.
- **Défauts génération réellement utilisés** (`generateQuestions` /
  `packGeneration` reçoivent le jeu et sa config, plus de prompt blind test
  réutilisé pour les bingos) : Blind Test artiste en réponse + 3 mauvaises
  réponses ; Classique 40 hits famille/soirée grille 4×4 ; Express 25
  ultra-connus ; Défi 40 favorisant catégories vérifiables (duos/featuring,
  chiffres, titre un mot, love/amour, titres longs). Format packs inchangé :
  titre + réponse `choices[answer]` affichés sur les cases.
- **Commentaires** : vocabulaire de chaque jeu (quine/double ligne/carton
  plein ; numéros pour l'Original), plus jamais « Blind test terminé » hors
  Blind Test. (Interlude bingo activé ensuite, voir section suivante.)
- **Compatibilité** : stockage `prompts/{game}` étendu
  `{version:2, settings, templates}` + miroirs `interlude`/`finalScores` ;
  ancienne forme relue sans perte (prompts personnalisés repris en template
  avancé, anciens défauts reconnus comme non personnalisés) ; anciennes
  données Quiz stockées non supprimées mais plus affichées ni utilisées.
  Serveur : `saveAppConfig` fusionne par jeu sans restreindre les clés,
  aucune validation à changer.
- **Setup** : charge les réglages du jeu en cours, difficulté par défaut
  pré-sélectionnée (modifiable pour la partie), décennies/langue/public
  appliqués et résumés dans le panneau IA. Dossiers playlists et règles de
  jeu inchangés.

### Inventaire Studio IA

- **Gardé** : toggles interlude/scores finaux et fréquence ; génération IA +
  vérification Deezer + déduplication + compléments ; format des packs ;
  dossiers playlists par jeu ; bingo 25 s, lecteur masqué, compteur mobile ;
  anciennes données prompts (dont Quiz) en base.
- **Changé** : menu prompts admin (Studio IA par jeu) ; prompts génération
  et commentaires construits par jeu avec style/intensité/longueur ;
  `App.tsx` passe la config complète du jeu aux commentaires ; setup
  pré-sélectionne la difficulté du Studio IA.
- **Retiré** : onglets Blind Test/Quiz et textareas brutes de l'ancien menu ;
  prompt de génération figé blind test réutilisé pour les bingos ; défaut
  « Blind test terminé » pour les bingos.

## Commentaires IA pendant les manches bingo (14 décembre 2026, soir)

Demandé par Xavier après le Studio IA : activer aussi les commentaires
entre les manches bingo, instance de test uniquement.

- **Rythme** : même réglage admin existant que le Blind Test (toggle
  « Commentaires interlude » + « Fréquence interlude », défaut toutes les
  3 manches, **1 = chaque manche** désormais réglable, max 5). Les 4
  bingos sont éligibles, anciens arcade toujours exclus, jamais
  d'interlude après la dernière manche (scores directs).
  Décision pure et testée : `src/lib/interlude.ts` (`shouldShowInterlude`).
- **Contexte commenté** (`buildInterludeContext`, manche terminée
  uniquement, aucun indice sur la suivante) : bingo musical = titre +
  réponse, joueurs ayant tamponné juste, annonces de la manche
  (quine/double ligne/carton plein/défi flash), suspense « plus qu'une
  case » ; Bingo Original = numéro tiré, mêmes annonces/suspense,
  vocabulaire numéros sans musique. Variables Studio IA ajoutées :
  `{announcements}`, `{suspense}`, `{context}` ; contexte injecté même si
  le template avancé personnalisé ne les utilise pas. Style, intensité et
  longueur du jeu appliqués comme pour les scores finaux.
- **Écrans** : interlude mobile aligné en haut, scroll propre, jeu +
  manche/tirage, commentaire, annonces et suspense de la manche, scores,
  bouton continuer hôte seul, joueurs en attente, bandeau pause si
  l'hôte est déconnecté. Mode TV : commentaire Xav en grand + annonces.
- **Garde-fous** : verrou de génération serveur
  (`POST /rooms/:code/interlude-comment`, claim/publish atomiques dans
  `src/server/game.ts`) : un seul onglet hôte génère, premier commentaire
  publié gagne, verrou reprenable après 30 s si l'onglet a fermé. Échec
  IA -> commentaire de secours adapté au jeu (annonce, numéro ou titre),
  la partie n'est jamais bloquée. Transition reveal -> interlude ->
  music testée : aucun nouveau tirage Original pendant l'interlude,
  exactement un numéro à la manche suivante, tampons/points appliqués
  une seule fois (idempotence `applyBingoReveal`).
- **Tests** : `tests/interlude.test.ts` (10 tests) ; suite complète
  82 tests verts, lint et build OK au moment de l'écriture.

## Gemini, choix du fournisseur IA par usage (14 décembre 2026, soir)

Demandé par Xavier : ajouter Gemini partout, choix par usage, instance de
test uniquement. Aucune clé Gemini sur nevo à ce stade.

- **Serveur** : `src/server/ai.ts`, endpoint unifié `POST /api/ai`
  {provider, model, system, prompt, maxTokens, temperature, usage} ->
  {text, provider, model}, auth requise, rate limit 30/h/utilisateur et
  par fournisseur, timeout 45 s, validation bornée, modèles en liste
  blanche, aucun secret dans réponses/logs. `GET /api/ai/status` :
  booléens configuré/non + modèles par défaut. `POST /api/claude`
  conservé, adossé à la même logique.
- **Gemini** : API officielle generativelanguage.googleapis.com
  (`v1beta/models/{model}:generateContent`, en-tête `x-goog-api-key`,
  systemInstruction, responseMimeType JSON, thinkingLevel LOW en
  commentaires / MEDIUM en génération, marge de tokens de sortie pour la
  réflexion). Clé `GEMINI_API_KEY` (alias `GOOGLE_AI_API_KEY`),
  `GEMINI_MODEL` optionnel. Modèles proposés, identifiants vérifiés doc
  Google AI : `gemini-3.8-flash` (défaut commentaires),
  `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`. Claude :
  `claude-sonnet-4-6`.
- **Choix par usage et par jeu** dans le Studio IA
  (`settings.providers.{generation,interlude,finalScores}`) : défauts
  génération Claude Sonnet, commentaires de manche et scores finaux
  Gemini Flash 3.8. Anciens réglages sans fournisseur -> défauts ;
  copie entre jeux et reset par bloc/jeu transportent fournisseur/modèle
  (génération jamais copiée vers/depuis l'Original).
- **Secours automatique** client (`callAi`) : clé absente, erreur,
  refus/filtre ou JSON invalide/forme inattendue -> autre fournisseur,
  puis commentaire de secours existant en dernier recours. Tester
  commentaires : comparaison Claude vs Gemini côte à côte sur fausses
  données, sans secours masqué, modèle et temps de réponse affichés ;
  génération : aperçu prompt + fournisseur/modèle, pas de génération
  complète admin. Statut des fournisseurs en tête du Studio IA, avec
  marche à suivre si clé manquante.
- **Tests** : `tests/ai-providers.test.ts` (11 tests, fetch mocké, aucun
  appel réel ni clé) ; suite complète 93 tests verts, lint et build OK.
- **Reste à Xavier** : ajouter `GEMINI_API_KEY=...` dans
  `/home/muse/piza-house-bingo-test.env` sur nevo, puis redémarrer le
  conteneur test. Sans clé, statut « Gemini non configuré » et secours
  Claude automatique.

## Bingo Original en 3 étapes + règles du salon d'attente (16 décembre 2026)

- **Original en 3 étapes avec arrêts** (demande Xavier) : étape 1 quine,
  étape 2 double quine, étape 3 carton plein. État serveur autoritaire
  (`bingo.originalStage`, `bingo.stageStop`) décidé dans
  `applyBingoReveal` : dès que l'étape en cours ou une étape supérieure
  est franchie à la révélation, arrêt sur la manche, gagnants de chaque
  étape franchie annoncés (simultanés inclus, bonus pour chacun, un seul
  arrêt), aucun nouveau tirage ni interlude tant que l'hôte n'a pas
  relancé (`resumeOriginalStage`, garde dans la route de mise à jour de
  salle ; après carton plein, direction scores). Saut d'étape possible
  (quine+double ou carton direct), points inchangés et cumulables,
  milestones une fois par joueur. Étape affichée hôte/joueurs/TV
  (« Étape 1/3 : Quine »), bandeau d'arrêt à la révélation, bouton hôte
  « Continuer vers la double quine / le carton plein ». Autres bingos et
  Blind Test inchangés, aucun arrêt d'étape.
- **Règles dans le salon d'attente** : source unique
  `src/lib/gameRules.ts`, composant `GameRules` repliable dans le lobby
  hôte et le lobby joueur, grand format dans le lobby TV. Textes par jeu
  (principe, temps, tentative unique, points réels, fin de partie,
  Original en 3 étapes), sans masquer code, QR, joueurs ni démarrage.
- **Tests** : `tests/original-stages.test.ts` (8 tests) ; suite complète
  101 tests verts, lint et build OK.

## Bingo Original plein écran téléphone, 10 s, 4 derniers numéros (16 décembre 2026)

- **Tout tient dans l'écran** (demande Xavier) : écran Original en colonne
  pleine hauteur sans scroll (`.original-fit` / `.original-inner`),
  dimensionné pour 360×640 et 390×844 safe areas incluses. Topbar
  compacte, bandeau d'étape compact, compteur horizontal compact,
  grille 5×5 flexible (`flex: 1`, lignes `1fr`) qui prend la hauteur
  restante, scores en bandeau horizontal défilant, bouton « Pas sur ma
  grille » et compteur de joueurs sur une ligne, contrôles hôte collés
  en bas. Phases tirage, révélation et arrêt d'étape couvertes
  (annonce en double masquée pendant un arrêt d'étape). Autres bingos
  inchangés.
- **10 secondes** pour tamponner en Original (client, preset, serveur,
  règles du lobby alignés) ; autres bingos 25 s, Blind Test 20 s.
  Urgent sur les 3 dernières secondes.
- **4 derniers numéros en haut en permanence** (`recentDrawnNumbers`) :
  rangée chronologique, plus récent à droite en évidence, précédents
  estompés progressivement, le plus ancien disparaît à chaque tirage.
  Remplace l'ancienne liste « déjà tirés » sur l'écran de partie ;
  même rangée en grand sur la TV.
- **Tests** : durées par mode, rangée 0 à 4 tirages et disparition du
  plus ancien, classes plein écran ; suite complète 106 tests verts,
  lint et build OK.

## Bingo Original : défilement automatique des numéros (16 décembre 2026)

Demandé par Xavier : les numéros défilent tout seuls, l'hôte ne clique
plus à chaque tirage. Instance de test uniquement.

- **Cadence** : numéro tiré, 10 s pour tamponner, révélation
  automatique à la fin du compteur, environ 3 s pour voir le résultat,
  numéro suivant automatique. Planificateur serveur unique
  (`advanceOriginalAuto` dans `src/server/game.ts`, tick 250 ms dans
  `src/server/routes.ts`, transition sous verrou de salle `updateRoom`) :
  aucun double tirage même avec plusieurs onglets hôte.
- **Arrêts d'étape prioritaires** : quine et double quine stoppent le
  défilement, l'hôte relance manuellement vers l'étape suivante, puis
  l'automatique reprend sur les mêmes grilles/scores. Carton plein :
  après la pause de révélation, scores finaux. Épuisement des
  75 numéros : scores finaux.
- **Interlude IA** : si un commentaire entre manches est dû, le
  défilement passe en interlude et attend la relance hôte existante,
  puis reprend.
- **Contrôles hôte** dans l'écran plein téléphone : bouton
  Pause/Reprendre le défilement bien visible, valider/tirer manuellement
  tout de suite, terminer la partie. La pause manuelle fige le compteur
  (tamponnage bloqué) ; à la reprise les horloges sont décalées, aucun
  numéro sauté. État auto/pause affiché dans le bandeau d'étape
  (joueurs et TV, discret).
- **Déconnexion hôte** : ping toutes les 4 s ; au-delà de 8 s sans
  nouvelle, l'hôte est absent, pause serveur (manche, révélation ou
  interlude) et aucun tirage en son absence. Au retour, le compteur de
  la manche est décalé et la pause de révélation repart pour ~3 s :
  reprise propre, sans saut ni double tirage.
- Règles du salon d'attente mises à jour (numéros automatiques, 10 s,
  arrêts d'étape). Autres bingos et Blind Test inchangés, pilotage
  manuel comme avant.
- **Tests** : `tests/original-auto.test.ts` (9 tests : cadence,
  arrêt d'étape, carton, pause manuelle, absence hôte, interlude,
  dernier numéro, autres modes non automatiques, règles/contrôles).

## Bingo Original sans révélation, clics libres (16 décembre 2026)

Précision de Xavier, qui remplace la mécanique précédente de l'Original :
pas de phase de révélation, les numéros défilent tout seuls en continu.

- **Cadence** : un nouveau numéro toutes les 10 s (compteur = temps avant
  le prochain numéro), bandeau des 4 derniers numéros inchangé.
  Planificateur serveur unique, aucun double tirage.
- **Tamponnage immédiat et illimité** : cliquer une case dont le numéro
  est déjà sorti (en cours ou passé) la valide tout de suite, +10 pts,
  rattrapage libre dans n'importe quel ordre, y compris pendant la pause
  manuelle. Numéro pas encore sorti ou case déjà tamponnée : rien, sans
  pénalité (secousse discrète côté écran). Validation 100 % serveur
  (`stampOriginalCell`), points une seule fois par case.
- **Arrêts au premier clic** : le premier joueur qui clique la case
  complétant la quine stoppe le jeu, clics gelés, relance hôte ; idem
  double quine ; carton plein = fin de partie, scores finaux immédiats.
  Bonus inchangés +100/+200/+300, cumulables en cas de saut d'étape.
  Un joueur qui avait la ligne sans cliquer ne prend pas l'étape.
- **Contrôles hôte** : Pause/Reprendre le défilement (compte à rebours
  figé, rattrapage possible), Tirer maintenant, Terminer. Hôte
  déconnecté : aucun nouveau numéro, reprise sans saut.
- **Plus d'interlude IA** pendant le défilement Original ; commentaires
  de scores finaux conservés (Studio IA Original : bloc scores finaux
  uniquement). Bouton « Numéros sortis » : panneau des 75 numéros,
  sortis en évidence, pour aider le rattrapage, plein écran conservé.
- Autres bingos et Blind Test strictement inchangés (révélation, une
  tentative par manche, 25 s / 20 s).

## Délai audio bingos musicaux (17 décembre 2026, test uniquement)

Bug signalé par Xavier : la musique ne sortait du téléphone de l'hôte
que 4 à 6 s après le lancement d'une manche de bingo musical.

Cause racine : l'iframe widget Deezer était créée au début de chaque
manche (et démontée à la révélation) ; chargement du widget (HTML
~80 Ko + une dizaine de chunks JS) puis de l'extrait, pendant que le
compteur serveur tournait déjà depuis la transition de manche.

Correctif (base = code de production du 17 décembre, sécurité incluse) :
- Lecteur hôte persistant `HostAudioPlayer` monté dans App : extrait
  30 s de l'API Deezer joué en `<audio>` natif totalement masqué,
  préchargé dès le salon d'attente (première manche) et pendant la
  révélation / l'interlude pour la manche suivante (endpoint hôte
  `POST /rooms/:code/preload-next`, URL d'extrait seule, sans titre).
- Compteur synchronisé sur l'audio audible : l'hôte signale
  l'événement « playing » (`POST /rooms/:code/audio-started`, jeton
  d'hôte), le serveur décale le départ du compteur à cet instant ;
  réponses fermées et compteur gelé « La musique démarre… » avant le
  signal, délai de grâce borné de 8 s en repli. Logique partagée
  `src/lib/audioSync.ts`, appliquée aux bingos musicaux (25 s) et au
  Blind Test (20 s), Original inchangé.
- Repli widget Deezer masqué si l'extrait est indisponible (signal
  après chargement + 3 s), bouton « Lancer la musique » si le
  navigateur bloque la lecture automatique, preconnect Deezer.
- Tests `tests/audio-sync.test.ts` ; suite complète verte.
- Déployé sur l'instance de test uniquement, production intacte,
  en attente de validation de Xavier sur son téléphone.

## Délais 15 s / 30 s / 10 s (17 décembre 2026, test uniquement)

Validés par Xavier : Blind Test 15 s (au lieu de 20, barème vitesse
jusqu'à 1 000 pts et série doublée inchangés), bingos musicaux
Classique/Express/Défi 30 s (au lieu de 25), Bingo Original inchangé
(nouveau numéro toutes les 10 s). Client (`GAMES`, `ANSWER_TIME`),
presets bingo, serveur (`GAME_TIMERS`) et règles du salon d'attente
alignés. Extrait Deezer de 30 s : fondu propre sur les 1,5 dernières
secondes (`previewFadeVolume`), compteur toujours démarrant au
premier son audible. Voix des numéros Original : Xavier veut d'abord
choisir parmi 3 exemples générés (numéros 7, 16, 42, 61, 71, 75),
banque des 75 et intégration en attente de son choix.

## Voix des numéros Bingo Original (17 décembre 2026, test)
- Voix 1 choisie par Xavier (masculine chaleureuse et grave, variante française).
- Banque pré-générée `public/audio/original-numbers/1.mp3` à `90.mp3` (90 fichiers, ~1,18 Mo, MP3 mono 64 kbit/s, volume égalisé, silences rognés). Le jeu reste en 1 à 75 ; 76 à 90 conservés pour un futur projet de Xavier, non utilisés ni préchargés.
- Règle finale validée par Xavier le 17 décembre 2026 au soir : chaque numéro dit UNE SEULE FOIS à sa sortie, précédé de « le » (« Le 42 »), répétition à la 5e seconde supprimée. Expressions de loto dites avant le numéro dans la même annonce (`ORIGINAL_NUMBER_EXPRESSIONS` dans `src/lib/originalVoice.ts`) : 1 Le petit, 4 La chaise, 6 La queue en l'air, 7 Le chanceux, 8 La cacahuète, 9 La queue en bas, 11 Les gambettes, 13 Le porte-bonheur, 18 Les pompiers, 31 La Haute-Garonne, 32 Les dents de la mer, 33 L'âge du Christ, 36 Les congés payés, 51 Le pastis, 65 Un miracle, 69 L'endroit vaut l'envers, 75 Les Parigots ; réserve 80 Dans le coin-coin, 88 Les deux cacahuètes, 89 La Mamie, 90 Le Papi. 44/59/66 explicitement retirés par Xavier.
- Hôte et TV uniquement, préchargement 1 à 75 dès le lobby, bouton hôte 🔊/🔇 Voix mémorisé pour la partie (`bingo.voiceEnabled`, défaut actif), bouton d'activation si autoplay bloqué. Pause/arrêt d'étape/déconnexion : silence, reprise sans doublon.
- Délais inchangés : Blind Test 15 s, bingos musicaux 30 s, Original 10 s. Déployé en test uniquement, production intacte.

## Correctif superposition vocale « Tirer maintenant » (17 décembre 2026, test)

Bug signalé par Xavier : au clic « Tirer maintenant », l'annonce du
numéro précédent était dite en plus, en même temps que le nouveau.
Cause : mise à jour optimiste de l'écran (currentQ + 1, horloge
relancée) alors que `bingo.currentNumber` contenait encore l'ancien
numéro ; le planificateur vocal l'annonçait sous une nouvelle clé,
puis le serveur renvoyait le vrai nouveau numéro, annoncé par-dessus,
chaque annonce créant son propre élément Audio sans interrompre la
précédente. Correctif : garde de cohérence dans
`planOriginalVoiceEvents` (n'annonce que si le numéro courant est le
dernier tiré et que le nombre de tirages correspond à la manche) et
lecteur à lecture unique `OriginalVoicePlayer` (toute nouvelle annonce,
pause, arrêt, relance, fin ou coupure interrompt proprement la lecture
en cours ; une lecture remplacée ne signale pas de blocage autoplay).
Tests de reproduction dans `tests/original-voice.test.ts`. Déployé en
test uniquement, production intacte, validation téléphone en attente.

## Annonces vocales d'événements Bingo Original (17 décembre 2026, test)

28 phrases validées par Xavier, 7 par catégorie (suspense plus qu'un
numéro, quine, double quine, carton plein, dont 3 humoristiques par
catégorie), générées dans la voix 1 et rangées dans
`public/audio/original-events/<catégorie>-1.mp3` à `-7.mp3` (~756 Ko,
MP3 mono 64 kbit/s, volume égalisé, silences rognés, préchargées dès
le lobby). Tirage aléatoire sans répétition consécutive dans une
catégorie (`ORIGINAL_EVENT_PHRASES` / `pickOriginalEventPhraseIndex`
dans `src/lib/originalVoice.ts`). Suspense : phrase unique quand un ou
plusieurs joueurs passent à un numéro non encore sorti de l'étape en
cours, une fois par joueur et par étape, enchaînée après l'annonce du
numéro dans la file séquentielle du composant `OriginalNumberVoice`.
Annonces d'étape prioritaires à l'arrêt (étape la plus haute franchie
en cas de saut), interrompant proprement la lecture en cours. Hôte et
TV uniquement, bouton 🔊/🔇 Voix, silence pause/déconnexion, aucun
événement périmé rejoué (état initial marqué vu). Numéros et délais
inchangés. Déployé en test uniquement, production intacte.

## Mise en production délais + voix — 18 décembre 2026
Validée par Xavier (« Test ok, mets tout en production »). Déployé en production https://piza-house.duckdns.org : délais Blind Test 15 s / bingos musicaux 30 s / Original 10 s, voix des numéros (annonce unique, « le », expressions de loto, banque 1 à 90), 28 phrases d'événements, correctif superposition « Tirer maintenant ». Sauvegarde données `/home/xavier/apps/piza-house-backups/data-avant-delais-voix-20261218-001109`, image de retour arrière `piza-house:avant-delais-voix-20261218`. Sentinel après : 26 packs / 480 titres, 8 comptes, healthy, audio 118/118 en HTTP 200. Retour arrière : restaurer le dossier data sauvegardé, retaguer l'image avant-delais-voix en `piza-house-piza-house:latest`, `docker compose up -d` en utilisateur xavier. Instance de test laissée en marche. GitHub non poussé.

## Catégories et playlists admin uniquement (18 décembre 2026, test)
- 6 catégories par jeu musical (Tubes ultra connus, Années 80, Années 90, Années 2000 à aujourd'hui, Chanson française, Films/Disney/génériques), 10 playlists chacune, 240 au total. Bingo Original non concerné.
- Joueur : tuiles catégories, tirage serveur, nom de playlist visible dans le salon hôte, bouton « Autre playlist », anti-répétition immédiate par catégorie.
- Admin : onglet Playlists, CRUD catégories/playlists, génération IA rangée dans la catégorie choisie. Bibliothèque `/api/saved` et écritures réservées admin.
- Générateur : `scripts/generate-category-playlists.mjs` + réservoirs `scripts/reservoirs-*.json` (titres vérifiés Deezer). Cible-aware : remplit jusqu'à 10 par catégorie sans dépasser, playlists existantes rangées et comptées, Blind Test normalisé à 20 manches.
- Données test sauvegardées avant migration : `/home/muse/piza-house-bingo-test-data.avant-categories-20261218.tar.gz` sur nevo.
- Production intacte (26 packs / 480 titres) jusqu'à validation de Xavier.
- Ajustements 18 décembre 2026 (test) : tuiles catégories joueur sans nombre de playlists ; musiques de dessins animés en français dans toutes les catégories (179 occurrences remplacées, 53 playlists, versions françaises Deezer vérifiées ou autres titres animés français, réservoir films nettoyé par `scripts/french-animated-replacements.mjs`). Production intacte.

## Boutique cosmétique + jokers doux (18 décembre 2026, test)
- Boutique en onglets Avatars / Style / Jokers, compte requis. Style : 5 cadres d'avatar (150–600 ⭐), 5 titres joueur (200–800 ⭐), 5 tampons bingo (100–400 ⭐), 3 effets de victoire (300–700 ⭐). Achat = équipement immédiat, déséquipement possible, choix sauvegardé compte et instantané joueur.
- Visibilité : cadres salon/scores/classement/profil/TV ; titres sous pseudo salon/scores/classement/profil/amis/TV ; tampons sur cases tamponnées bingos musicaux + Original ; effet du vainqueur sur scores finaux, sans masquer les scores, animations réduites respectées.
- Jokers consommables : Indice 40, Temps bonus 40, Seconde chance 50, Bouclier de série 60, Double étoiles 80. Maximum 1 par joueur/partie, réglage hôte « Autoriser les jokers » défaut activé, modifiable création/salon avant départ, état visible joueurs/TV.
- Effets serveur : indice privé Blind Test ; +5 s personnel Blind/bingos musicaux avec révélation différée bornée ; changement unique de tentative bingo musical ; bouclier préserve une série une fois sans transformer la manche en bonne réponse ; double armé sans consommation, étoiles finales doublées et consommé seulement à l'attribution. Original : double seul. Invités : aucun joker.
- Sécurité : catalogue/prix/solde/inventaire/équipement/consommation serveur, mutations atomiques, profil en liste blanche, liaison compte par jeton auth, indice jamais diffusé aux autres.
- Tests : 218 verts dont 32 boutique/jokers, lint et build OK. Déployé en test uniquement, production intacte jusqu'à validation de Xavier.

## Vitesse des numéros Bingo Original (18 décembre 2026, test)
- Curseur hôte « Vitesse des numéros » dans le salon d'attente et pendant la partie (pause et arrêt d'étape inclus) : 5 à 20 secondes par pas de 1, défaut 10. Borne basse 5 s pour laisser finir l'annonce vocale avec expression.
- Cadence stockée dans la salle (`originalDrawIntervalSec`), vérifiée par le serveur avec le jeton d'hôte, visible par joueurs et TV sans pouvoir la modifier. Compteur recalculé immédiatement depuis le début du numéro courant : accélérer sous le temps écoulé fait sortir le prochain numéro au tick serveur suivant, une seule fois ; ralentir allonge le compteur. Aucun numéro courant ni annonce vocale relancés.
- Conservée entre étapes, après reconnexion et en revanche ; nouvelle salle repart à 10 s. Tests `tests/original-speed.test.ts`, suite 226 verts, lint et build OK. Déployé en test uniquement, production intacte jusqu'à validation de Xavier.

## Images 3D, pastilles jokers et gros tampons (18 décembre 2026, test)
- Style validé par Xavier sur 4 exemples, série complète générée : 8 tampons pleine case (pizza, étoile, micro, chat, couronne, boule de loto sans chiffre, trèfle, éclair), 5 pastilles jokers (ampoule, sablier, flèche retour, bouclier, double étoile), 5 cadres avatar transparents (néon, or, pizza, flammes, arc-en-ciel), 6 avatars série soirée (licorne DJ 900, mascotte pizza 750, ours disco 600, hibou animateur 500, pingouin du loto 400, grenouille chanteuse 350), 6 tuiles catégories (disco, cassette, CD, smartphone, guitare, clap). 30 images 512×512 WebP optimisées, 1 096 606 octets au total, dans `src/assets/images/3d`, mapping `src/lib/assets3d.ts`, replis emoji/CSS si image absente.
- Nouveaux tampons boutique : boule de loto 250, trèfle 300, éclair 350 étoiles ; prix existants inchangés, achat/équipement serveur, migration inventaires sans perte.
- Pastilles jokers compactes 44 px, image 3D + badge ×n, activation en un seul tap sans confirmation ; états disponible halo, stock 0 grisé, non utilisable grisé, hôte désactivé rangée grisée, utilisé coché, Étoiles doublées pulse. Emplacements : au-dessus des réponses Blind Test, sous la grille bingo musical, contrôles du bas Original sans défilement.
- Gros tampon 3D bord à bord avec rotation et animation d'impact, numéro/titre lisible par-dessus en gras avec ombre, juste/faux conservés à la révélation, tampon par défaut étoile plein case, aperçu boutique en situation.
- Cadres 3D transparents appliqués autour des avatars salon/scores/classement/profil/amis/TV sans déformer ; tuiles catégories image 3D + nom lisible, sans nombre de playlists.
- Tests : 234 verts dont 7 images 3D et achat nouveau tampon/avatar, lint et build OK. Déployé en test uniquement, 30/30 images servies HTTP 200, catégories intactes 240 playlists / 7 500 titres / 24 catégories, sauvegarde données et image avant-images3d conservées sur nevo. Production intacte 26 packs / 480 titres jusqu'à validation de Xavier.

## Ajustements cadre arc-en-ciel, tampons dessus, confettis 3D (18 décembre 2026, test)
- Cadre arc-en-ciel recentré : cause = ancien CSS anneau arc-en-ciel (`padding:3px` + enfants directs forcés à 100% !important) qui faisait déborder l'avatar intérieur (`inset:11%`) en bas à droite. Avec image 3D : padding 0, avatar intérieur en taille automatique, anneau 116% centré ; avatar et cadre partagent le même centre à toutes les tailles, 4 autres cadres vérifiés centrés visuellement (composite licorne 56/96/160 px).
- Tampons AU-DESSUS des écritures : `.bingo-stamp` z-index 3 devant numéro/titre (z-index 1), opacité image 0,72 pour deviner l'écriture dessous, animation d'impact et couleurs juste/faux conservées, aperçu boutique même ordre. Bingo musical et Original.
- Confettis de victoire en images 3D générées dans le style validé : mini pizza fondante, étoile dorée souriante, feu d'artifice néon violet/rose/cyan/or, détourés en transparence, 320×320 WebP (19,5 + 18,7 + 69,6 Ko). Animation scores finaux en images 3D (26 pièces pizza/étoiles, 14 feux d'artifice), surcouche non bloquante, repli emoji, prefers-reduced-motion respecté, aperçu boutique en images 3D. Total série 3D : 33 images, 1 204 434 octets.
- Tests : 235 verts dont alignement cadre, ordre tampon et confettis 3D ; lint et build OK. Déployé en test uniquement, healthy HTTP 200 local/Tailscale, images victoire servies HTTP 200, catégories intactes 240 playlists / 7 500 titres / 24 catégories, sauvegarde données et image avant-cadre-tampon-confettis-20261218-195940 conservées sur nevo. Production intacte 26 packs / 480 titres jusqu'à validation de Xavier.

## Tuiles de jeux 3D accueil (18 décembre 2026, test)
- 5 images générées dans le style validé : Blind Test casque/micro/notes, Bingo Classique grille musicale boules/notes, Bingo Express grille éclair/sablier, Bingo Défi grille trophée/étoiles, Bingo Original boulier et boules de loto sans chiffres lisibles. Aucun texte ni lettre ni chiffre lisible, vérification visuelle des 5.
- 512×512 WebP optimisées dans `src/assets/images/3d/game-*.webp`, 257 874 octets au total, mapping `GAME_IMAGES` dans `src/lib/assets3d.ts`. Série 3D totale : 38 images, 1 462 308 octets.
- Accueil : visuels remplacés, noms sous les tuiles inchangés, mise en page inchangée, tuile large Original en object-fit cover sans déformation, repli ancien visuel Blind Test / SVG bingo si image absente ou en erreur.
- Tests : 236 verts, lint et build OK. Déployé en test uniquement, production intacte jusqu'à validation de Xavier.

## Icônes d'interface 3D (18 décembre 2026, test)
- 20 icônes générées dans le style validé : navigation Accueil/Classement/Amis/Boutique/Profil, réglages, partager, voix activée/coupée, pause, lecture/reprise, tirer, terminer, retour, créer, rejoindre, étoile, trophée, badge, aléatoire. Aucun texte ni lettre ni chiffre lisible, vérification visuelle.
- 256×256 WebP optimisées dans `src/assets/images/3d/icon-*.webp`, 172 524 octets au total ; série 3D complète 58 images, 1 634 832 octets. Mapping `ICON_IMAGES`, composant `Icon3D` avec repli emoji si image absente/en erreur.
- Intégration : navigation du bas avec libellés et états actif/inactif renforcés, en-têtes Classement/Amis/Boutique/Profil, profil/boutique/admin, accueil rejoindre/reprendre, création/retour, partage QR, autre playlist/démarrer/fermer, contrôles Bingo Original voix/pause/tirer/terminer/scores, scores finaux trophée/revanche/accueil. Emoji inline dans les phrases conservés.
- Tests : 237 verts, lint et build OK. Déployé en test uniquement, production intacte jusqu'à validation de Xavier.

## Bingo plein écran, compteur compact et grandes cases (18 décembre 2026, test)
- Demande de Xavier : temps qui défile en haut plus petit pour que les cases du bingo soient plus grandes.
- Compteur musical et Original horizontal compact : libellé à gauche, secondes à droite (32 px, 27 px sur petit écran), barre fine 5 px, état urgent conservé, phrase d'aide visuelle retirée (info dans le libellé et l'aria-label).
- Original : derniers numéros et compteur côte à côte sur une seule rangée (boule courante 44 px, 40 px petit écran), étape/cadence/pause intégrées à la barre du haut, bandeau d'étape séparé supprimé, curseur de vitesse hôte sur une ligne.
- Musical : scores en bandeau horizontal compact avec avatar et titre (au lieu de la liste verticale), « Pas sur ma grille » et joueurs ayant joué sur une rangée, annonces/suspense/révélation compacts.
- Grille flexible pleine hauteur dans les deux cas, sans défilement : les cases prennent toute la place restante, titres/numéros plus grands. Modèle arithmétique hôte hors safe areas : musical 4×4 cases ~64 px de haut avant, ~85 px sur 360×640 et ~136 px sur 390×844 après ; Original 5×5 ~37 px avant sur 360×640, ~64 px après, ~105 px sur 390×844.
- Tests : 243 verts dont budget vertical et mise en page, lint et build OK. Déployé en test uniquement, production intacte jusqu'à validation de Xavier.

## Premier numéro Bingo Original au lancement (18 décembre 2026, test)
- Bug signalé par Xavier : au lancement de la partie, le premier numéro soit n'apparaissait pas, soit n'était pas dit oralement.
- Cause : `handleStartGame` réappliquait l'état de salon (`updated`, currentNumber null, drawnNumbers vide) après la requête de démarrage, écrasant chez l'hôte le premier numéro tiré par le serveur et reçu par SSE ; la voix ne voyait jamais le tirage passer. Même famille que le correctif « Tirer maintenant ».
- Correction : l'hôte applique la salle renvoyée par le serveur (`saved`), à défaut la diffusion SSE fait foi. Fenêtre d'annonce du tout premier numéro élargie à 4 s (contre 1,5 s ensuite) pour absorber le passage salon -> partie sur téléphone, sans rejouer un numéro ancien.
- Tests de régression `tests/original-first-number.test.ts` (échouaient avant, passent après), suite 245 verts, lint et build OK. Déployé en test uniquement, production intacte jusqu'à validation de Xavier.

## Mise en production catégories + boutique + 3D — 18 décembre 2026
Validée par Xavier (« Test ok, mets tout en production »). Déployé en production https://piza-house.duckdns.org : catégories de playlists admin/joueur (24 catégories, 240 playlists, 7 500 titres), boutique cosmétique + jokers doux, pastilles jokers un tap, gros tampons 3D pleine case par-dessus les écritures, 58 images 3D, tuiles jeux et icônes 3D, curseur vitesse Bingo Original 5-20 s, écran compteur compact cases agrandies, correctifs Tirer maintenant et premier numéro. Migration : playlists de test transférées, les 3 packs production « Tubes ultra connus » intégrés à la place des Mix 10 générés des bingos pour garder 240/7 500, comptes/étoiles/réglages préservés (9 comptes constatés avant, 620 étoiles), inventaires boutique vides par défaut. Sauvegarde données `/home/xavier/apps/piza-house-backups/data-avant-categories-boutique-3d-20261218-213521`, image retour arrière `piza-house:avant-categories-boutique-3d-20261218`. Retour arrière : arrêter le conteneur, restaurer le dossier data sauvegardé à la place de `/home/xavier/apps/piza-house/data`, retaguer l'image avant-categories-boutique-3d en `piza-house-piza-house:latest`, `docker compose up -d` en utilisateur xavier. Instance de test laissée en marche. GitHub non poussé.

## Écran TV séparé, bouton écoute et QR codes (18 décembre 2026, test)
- Bug signalé par Xavier après mise en production : écran TV séparé et bouton pour écouter dessus introuvables, QR codes manquants aussi.
- Causes : accès TV enterré en bas du salon hôte après joueurs/catégorie/jokers/vitesse/règles/QR ; QR du salon hôte au même endroit bas ; aucun QR sur l'écran TV ; lecteur musique monté uniquement chez l'hôte (`isMJ && !tvMode`), donc TV sans musique Blind Test/bingos musicaux et sans bouton d'écoute ; voix Original sur TV seulement avec bouton après un premier blocage autoplay.
- Correction : bouton « Ouvrir l'écran TV séparé » en haut du salon hôte juste sous le code de salle, QR du salon juste après, avant joueurs et réglages ; pastille code de partie pendant la partie avec QR, partage et accès TV ; QR grand format 260 px dans le salon de l'écran TV ; `HostAudioPlayer` monté aussi en mode TV avec bouton « Activer l'écoute sur la TV » dès le salon, lecture calée sur le temps écoulé de la manche, aucun signal audio-started ni préchargement manche suivante depuis la TV (réservés à l'hôte, aucun indice titre/artiste) ; voix Original avec même bouton d'écoute TV dès le salon.
- Tests de régression `tests/tv-screen.test.ts`, suite 251 verts, lint et build OK. Déployé en test uniquement, production intacte jusqu'à validation de Xavier.

Correctif TV et QR mis en production le 18 décembre 2026 au soir sur validation de Xavier : bouton « Ouvrir l'écran TV séparé » en haut du salon hôte et dans la pastille code, QR salon/pastille/TV grand format, bouton « Activer l'écoute sur la TV » musique et voix Original. Sentinel avant/après identique 24 catégories, 240 playlists, 7 500 titres, 9 comptes, 620 étoiles, 492 XP. Sauvegarde données `/home/xavier/apps/piza-house-backups/data-avant-tv-qr-20261218-220846`, image taguée `piza-house:avant-tv-qr-20261218`. Retour arrière : arrêter le conteneur, restaurer le dossier data sauvegardé à la place de `/home/xavier/apps/piza-house/data`, retaguer `piza-house:avant-tv-qr-20261218` en `piza-house-piza-house:latest`, `docker compose up -d` en utilisateur xavier. Instance test 5641 laissée en marche, GitHub non poussé.

## Hôte Blind Test, scanner QR, TV persistante (19 décembre 2026, test)
- Plan validé par Xavier : hôte joueur au Blind Test, scanner QR remplaçant la saisie manuelle du code de salle, écran TV persistant suivant automatiquement l'hôte.
- Blind Test : réglage « Je joue aussi » activé par défaut à la création et dans le salon, ou « J'anime seulement ». Route serveur `/rooms/:code/host-plays` réservée à l'hôte et au salon ; activation ajoute l'hôte aux joueurs, désactivation le retire. Écran joueur complet (4 réponses, score, jokers) avec boutons hôte séparés ; reconnexion selon `room.hostPlays`.
- Anti-fuite renforcée : avant révélation, `sanitizeRoomForClient` masque choix et points des réponses, exclut les points de la manche en cours du score public et masque la case des tentatives bingo musicales. Le choix/case du joueur reste affiché localement sur son appareil. La réponse API d'une réponse Blind ne renvoie plus les points avant révélation.
- Scanner QR : bloc caméra visible sur l'accueil, champ code de salle manuel supprimé. Décodage 100 % local (`BarcodeDetector` si disponible, sinon `jsqr`), aucune image envoyée ni conservée, arrêt caméra après scan/fermeture/erreur, messages français et réessai. Reconnaît les liens `?join=CODE` et les QR d'appairage TV `?tvPair=...&pairCode=...` ; liens d'invitation directs conservés avec bouton « Rejoindre la partie invitée ».
- TV persistante : page `?tv=1` à ouvrir une fois sur télé/deuxième écran. Appairage par QR ou code `XXXX-XXXX` validé depuis l'appareil hôte, ou auto-appairage si ouverte dans le navigateur de l'hôte ; token TV lecture seule 30 jours, révocable depuis « Mettre l'écran TV », secrets/codes/tokens hashés côté serveur, présence hôte hashée avant stockage dans `tv-sessions.json`. La TV suit salle courante, changements de jeu/partie, retour accueil (état d'attente), nouvelle partie et revanche sans rouvrir ni rescanner. Ancien lien `?tv=CODE` conservé en compatibilité.
- Mise en page TV 16:9 sans défilement : haut jeu/code/manche/compteur, centre scène, droite classement en direct avec avatars/cadres/titres/scores/qui a joué, bas infos et écoute. Salon QR géant et règles, Blind réponses/révélation, bingo suspense/annonces, Original numéro énorme/derniers numéros/étape/vitesse, interlude et classement final.
- Écoute TV : bouton unique « Activer l'écoute sur la TV » sur la page persistante ; état conservé entre jeux/parties, musique et voix Original suivent la salle courante.
- Tests : suite complète 314 verts, lint OK, build OK. Déployé en test uniquement le 19 décembre 2026 : conteneur `piza-house-bingo-test` healthy, HTTP 200 accueil et `?tv=1`, catégories intactes 24 / 240 playlists / 7 500 titres. Sauvegarde données test `/home/muse/piza-house-bingo-test-data.avant-host-qr-tv-20261219-173111.tar.gz`, image retour arrière `piza-house-bingo-test:avant-host-qr-tv-20261219-173111`. Production intacte et revérifiée healthy, même image, 24 catégories / 240 playlists / 7 500 titres. GitHub non poussé.

## Pastille son TV discrète (19 décembre 2026, test)
- Cast TV mis de côté par Xavier, non implémenté.
- Gros bouton « Activer l'écoute sur la TV » supprimé de l'écran TV persistant et des lecteurs TV hérités : musique et voix des numéros restent sur le téléphone hôte par défaut.
- Pastille ronde discrète 44 px dans un coin, uniquement si une sortie audio est détectée et que le navigateur bloque encore la lecture sans geste, ou si l'écoute TV est déjà activée (état visible, coupure au tap). Écran sans sortie audio énumérée : rien d'encombrant.
- Tests : suite 316 verts dont 2 nouveaux pastille son TV, lint et build OK. Déployé en test uniquement, production intacte jusqu'à validation de Xavier. Caméra scanner QR à vérifier en HTTPS.

## Inscription/connexion clarifiée (19 décembre 2026, test)
- Point de départ : un seul endpoint `/auth/login` créait ou connectait selon l'existence du compte, mais l'interface imposait un basculeur manuel « Créer un compte / Se connecter », affichait prénom/avatar même en connexion, et les entrées variaient (« S'inscrire », « Se connecter », faux « Continuer avec Google » dans le profil).
- Nouveau parcours unique « Se connecter ou s'inscrire » partout : étape 1 adresse e-mail, étape 2 adaptée par le serveur — compte existant = mot de passe + « Se connecter », adresse nouvelle = prénom + avatar + mot de passe + « Créer mon compte », ancien compte sans mot de passe = « Protéger mon compte » sans perdre progression/étoiles/badges. Retour « Changer d'adresse », aucun basculeur manuel.
- Serveur : `POST /auth/check-email` réponse minimale `{exists, needsPasswordSetup}`, limitée en débit par IP (20/15 min) et adresse hachée (10/15 min), aucune information de compte. Intention `login|register|setup` vérifiée dans `/auth/login` : compte créé entre-temps, adresse inconnue, mot de passe incorrect, adresse invalide, mot de passe trop court et prénom requis donnent des messages français clairs avec codes, l'interface bascule sur le bon écran si l'état a changé. Une connexion ne réécrit plus prénom/avatar depuis le client.
- Invités sans compte inchangés, sessions/comptes/étoiles/avatars/badges préservés, première protection famille par mot de passe simple conservée.
- Tests : suite 327 verts dont 11 nouveaux auth deux étapes (interface, client, serveur sur base isolée), lint et build OK. Déployé en test uniquement, production intacte jusqu'à validation de Xavier.

## Doublon bouton connexion accueil corrigé (19 décembre 2026, test)
- Xavier a signalé deux boutons « Se connecter ou s'inscrire » en haut de l'accueil invité : petit bouton dans l'en-tête et gros pavé dans le bandeau invité juste dessous.
- Correction : suppression du petit bouton d'en-tête en mode invité, conservation du seul gros bouton clair du bandeau. Connecté : avatar, nom, titre et bouton Profil dans l'en-tête, déconnexion dans le profil, aucun bouton connexion inutile.
- Profil, boutique et classement vérifiés : un seul bouton connexion par écran invité. Test de régression dans `tests/auth-flow.test.ts` comptant exactement une occurrence par écran.
- Déployé en test uniquement, production intacte jusqu'à validation de Xavier.

## Mise en production hôte Blind + scanner QR + TV persistante + auth — 19 décembre 2026
Validée par Xavier (« Test ok, mets tout en production »). Déployé en production https://piza-house.duckdns.org : hôte joueur Blind Test « Je joue aussi » par défaut / « J'anime seulement », scanner QR intégré remplaçant la saisie manuelle du code, écran TV persistant appairé suivant l'hôte tous jeux/parties, pastille son TV discrète sans gros bouton, connexion/inscription unifiée en deux étapes avec un seul bouton sans doublon accueil. Cast TV mis de côté, non implémenté. Tests relancés avant déploiement : 327 pass, 0 fail, lint et build OK. Sentinel avant/après identique : 24 catégories, 240 playlists, 7 500 titres, 7 comptes constatés, 926 étoiles, 9 223 XP. Sauvegarde données `/home/xavier/apps/piza-house-backups/data-avant-host-qr-tv-auth-20261219-191904`, image retour arrière `piza-house:avant-host-qr-tv-auth-20261219`. Retour arrière : arrêter le conteneur, restaurer le dossier data sauvegardé à la place de `/home/xavier/apps/piza-house/data`, retaguer l'image avant-host-qr-tv-auth en `piza-house-piza-house:latest`, `docker compose up -d` en utilisateur xavier. Instance de test laissée en marche. GitHub non poussé. Caméra QR réelle à vérifier par Xavier en HTTPS production.
