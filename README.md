# Piza-House

Piza-House est une application web de jeux musicaux et de bingo pensée pour les soirées en famille et entre amis. Un hôte crée une partie depuis son téléphone, les joueurs rejoignent avec un QR code, et un écran TV optionnel peut afficher la partie en grand format.

Le projet est auto-hébergeable : le serveur, les comptes, les parties et les playlists vivent dans une seule application, avec un stockage local en fichiers JSON. Aucune base de données externe n'est nécessaire.

## Jeux disponibles

### Blind Test

- Extraits musicaux avec quatre propositions de réponse.
- L'hôte peut choisir **« Je joue aussi »** pour participer depuis son propre écran, ou **« J'anime seulement »** pour piloter la partie sans jouer.
- La bonne réponse, les choix des joueurs et les points de la manche restent masqués jusqu'à la révélation.
- Délai de réponse par défaut : 15 secondes.

### Bingo musical Classique

- Bingo musical en grille 4 × 4.
- Réservoir de 40 titres par partie.
- Une tentative par manche : tamponner une case ou indiquer que le titre n'est pas sur sa grille.
- Points pour les cases, quines, doubles lignes et cartons pleins.

### Bingo musical Express

- Bingo musical en grille 3 × 3.
- Réservoir de 25 titres par partie.
- Format plus rapide, adapté aux parties courtes.

### Bingo musical Défi

- Bingo musical en grille 4 × 4 avec un réservoir de 40 titres.
- Certaines cases correspondent à des catégories vérifiables, par exemple un duo, un chiffre dans le titre ou un titre en un mot.
- Des défis flash peuvent être validés par l'hôte pendant la partie.

### Bingo Original

- Bingo classique **non musical**, uniquement avec des numéros.
- Grille 5 × 5 B-I-N-G-O, numéros de 1 à 75 et case centrale libre.
- Tirage automatique côté serveur, en trois étapes : quine, double quine, puis carton plein.
- Les joueurs peuvent tamponner le numéro en cours ou rattraper un numéro déjà sorti.
- Cadence réglable par l'hôte de 5 à 20 secondes, avec 10 secondes par défaut.
- Annonces vocales des numéros et des événements sur l'appareil de l'hôte, et sur l'écran TV si son écoute est activée.

### Loto traditionnel

- Cartons français 3 × 9, numéros de 1 à 90, 1 à 4 cartons par joueur choisis par l'hôte, 2 cartons par vue sur téléphone.
- Quine, double quine et carton plein, voix des numéros et écran TV dédié.

### Échelle Piza

- Jeu oral de 3 à 10 joueurs, invités sans compte, salon QR et écran TV.
- Autant de manches que de joueurs (nombre recalculé dans le salon, verrouillé au départ) : chacun est capitaine exactement une fois. Le capitaine reçoit le thème seul, le lit à voix haute et choisit le mode (phrase, mime, bruitage, chant fredonné, geste sans parler). Quand le capitaine appuie sur le type de réponse, chaque autre joueur reçoit un numéro secret unique de 1 au nombre de joueurs moins le capitaine (6 joueurs : 1 à 5 ; 9 joueurs : 1 à 8) et répond à l'oral dans la vraie vie, sans validation un par un ni ordre imposé, rien à écrire. La seule étape dans l'application est l'attribution du capitaine : il attribue les numéros pendant les réponses, peut les changer librement, puis valide pour révéler les résultats à tout le monde en même temps.
- 200 thèmes originaux, dont 10 par événement Noël, Saint-Valentin, Pâques, Halloween, Été et Anniversaire ; tuiles et fonds suivent l'événement actif. Dans le salon, l'hôte choisit le pack de thèmes en tuiles catégories : Famille général par défaut (140 thèmes généraux équilibrés, aucun événement imposé), Soirée, École et travail, Vacances et nature, Maison et cuisine, Jeux et imagination, ou Événement saisonnier (uniquement les thèmes de l'événement actif, seulement si ce pack est choisi).
- Classement individuel cumulé : chaque attribution rapporte au capitaine 100 points si exacte, 50 à un numéro près, 25 à deux près, +250 si tout est exact ; le joueur deviné marque la moitié des points de son attribution (50, 25 ou 13). Révélation détaillée par joueur, podium final, badge Capitaine parfait, jokers du capitaine Indice, Échange et Seconde chance.

Dans le salon d'attente, le QR code, le partage et la copie du lien sont en avant, avec le code de la salle en discret sous le QR. Un bouton **« Règles du jeu »**, visible au premier écran chez l'hôte comme chez les joueurs, ouvre les règles en feuille plein écran ; chez l'hôte, un bouton **« Sons »** ouvre la soundboard en modale. Sur l'écran TV, les règles restent affichées en grand format dans le salon.

## Catégories et playlists

Les jeux musicaux utilisent des catégories de playlists. Les treize catégories permanentes sont :

- Tubes ultra connus
- Années 80
- Années 90
- Années 2000 à aujourd'hui
- Chanson française
- Films, Disney et génériques
- Musique du moment
- Années 60-70
- Rap et R&B français
- Disney 100 %
- Rock de légende
- Génériques TV et dessins animés
- Duos célèbres

Musique du moment est entretenue chaque mois depuis les charts récents : la procédure, les critères Deezer (extrait présent, aucun titre explicite) et l'historique sont documentés dans `scripts/MUSIQUE-DU-MOMENT.md`, avec régénération par `scripts/generate-nouvelles-categories.mjs --refresh musique-du-moment` après validation des entrées et sorties. Années 60-70 est strictement limitée aux années d'origine 1960 à 1979, Rap et R&B français aux titres chantés en français et non explicites, Disney 100 % répond par le titre du film, Génériques TV et dessins animés par le titre de la série ou du dessin animé, et Duos célèbres par les deux artistes.

Le joueur choisit un jeu puis une catégorie. Le serveur tire ensuite une playlist de cette catégorie au hasard ; l'hôte peut demander une autre playlist avant le démarrage. Les réglages « Je joue aussi » et « Autoriser les jokers » se font dans le salon, pas sur la page de choix de catégorie.

Hors événement saisonnier, les playlists suivent la règle de nom « Catégorie — Mix N », sans suffixe de taille ni thème étranger à la catégorie ; l'interface affiche la taille réelle. Les collections saisonnières Noël, Saint-Valentin, Pâques, Halloween, Été et Anniversaire conservent leurs sous-thèmes assumés ; Saint-Valentin couvre les classiques romantiques français, les tubes internationaux d'amour, les films romantiques (réponse : titre du film), les duos d'amour et les soirées en amoureux ; Pâques couvre le printemps et le soleil, les chansons de famille, Disney et les films d'animation (réponse : titre du film), les tubes bonne humeur et la chasse aux œufs en famille ; Halloween couvre les films et séries fantastiques (réponse : titre), Disney méchants et monstres (réponse : titre du film), les tubes sombres et rock, les chansons de monstres en famille et la soirée déguisée ; Été couvre les tubes de l'été français, les tubes internationaux soleil, les vacances en famille, Disney et les films d'été (réponse : titre du film) les soirées barbecue et camping ; Anniversaire couvre les tubes de fête français, les tubes internationaux de soirée, les chansons d'anniversaire et de famille, Disney et les films de fête (réponse : titre du film) et les années de naissance en musique.

La création, la modification et la suppression des catégories et des playlists sont réservées à l'administrateur. Un même titre peut apparaître dans plusieurs playlists, mais pas deux fois dans la même playlist.

Pour les chansons de films, Disney, dessins animés et génériques, la réponse attendue est le titre du film, de la série ou du dessin animé, pas le nom de l'artiste. Les musiques de dessins animés sont recherchées en version française.

> Les playlists, comptes et réglages d'une installation vivent dans le dossier `data/`, qui n'est pas versionné. Un nouveau déploiement démarre donc avec ses propres données, à créer ou à importer séparément.

## Rejoindre une partie

- L'hôte crée un salon et partage son QR code.
- Les joueurs peuvent scanner le QR code directement depuis l'application, sans saisir manuellement le code de la salle.
- Les liens d'invitation directs restent utilisables.
- Les invités peuvent jouer sans compte.
- Un compte permet de conserver son profil, ses étoiles, ses badges, son inventaire et sa progression.
- Après une déconnexion, l'appareil peut proposer de reprendre la dernière partie rejointe ou créée.

L'accès à la caméra du scanner nécessite un contexte sécurisé, en pratique HTTPS ou `localhost`. Le décodage du QR code est effectué localement dans le navigateur ; les images de la caméra ne sont ni conservées ni envoyées au serveur.

## Écran TV persistant

L'écran TV est une page séparée, pensée pour rester ouverte sur une télévision ou un deuxième écran d'ordinateur.

1. Ouvrir la page TV depuis le bouton **« Mettre l'écran TV »**.
2. L'appairer une seule fois avec le QR code ou le code affiché.
3. Lancer les jeux depuis l'appareil hôte.

La TV suit ensuite automatiquement l'hôte : changement de jeu, nouvelle partie, revanche ou retour à l'accueil, sans rouvrir la page ni rescanner un code. Elle affiche notamment le salon, le QR code d'invitation, les règles, la manche en cours, le classement en direct et le podium final.

L'écran TV est en lecture seule : il ne peut ni jouer ni piloter la partie, et il ne révèle aucune réponse avant le moment prévu. La musique et la voix restent sur l'appareil hôte par défaut ; une pastille discrète permet d'activer l'écoute TV lorsque l'écran dispose d'une sortie audio et que le navigateur demande un geste de l'utilisateur. Son fond plein écran reprend les fonds du jeu en cours et bascule sur la variante de l'événement saisonnier actif, par exemple Noël, sans nuire à la lisibilité du QR code et des scores.

## Comptes et connexion

L'entrée est unique : **« Se connecter ou s'inscrire »**.

1. L'utilisateur saisit son adresse e-mail.
2. Si le compte existe, l'application demande le mot de passe.
3. Si l'adresse est nouvelle, elle propose la création du compte avec prénom et mot de passe, acceptation datée des conditions d'utilisation et de la confidentialité, puis vérification de l'adresse e-mail avant la première session.
4. Un ancien compte sans mot de passe peut être protégé sans perdre sa progression ; les comptes déjà présents sont validés automatiquement, sans e-mail de vérification.

Les mots de passe sont stockés hachés. Les invités n'ont pas besoin de compte pour jouer. Après une inscription, un renvoi de vérification ou une demande de mot de passe oublié, l'application rappelle de vérifier les courriers indésirables et de marquer le message comme non-spam si besoin.

Le module **« Nous contacter »**, accessible depuis l'accueil, le profil et les écrans de connexion/vérification, envoie prénom, adresse de réponse et message uniquement vers l'adresse dédiée `nevo.pizahouse@gmail.com`, avec réponse directe vers l'expéditeur. Destinataire fixe côté serveur, limites par IP et par adresse, aucun lien ni pièce jointe. Les mentions légales, conditions d'utilisation et informations de confidentialité sont accessibles depuis les mêmes écrans.

## Niveaux, badges et succès

La progression d'un compte comprend 30 niveaux, du niveau 1 « Recrue » au niveau 30 « Légende de la maison ». Les grands jalons donnent une récompense unique côté serveur : étoiles au niveau 5, cadre et titre exclusifs au niveau 10, joker au niveau 15, effet de victoire exclusif au niveau 20, puis titre et cadre doré au niveau 30. Une migration ne fait jamais perdre un niveau, un badge ou une récompense déjà acquis.

Une partie compte dans les statistiques et badges de parties seulement si elle va jusqu'à sa vraie fin : toutes les manches pour le Blind Test et les bingos musicaux, carton plein pour le Bingo Original. Si l'hôte arrête avant, les réponses, séries, rapidité, quines et autres actions réellement réussies comptent, mais pas la partie, la victoire, le podium, l'hébergement, la TV, la revanche ni l'événement, et le joker Étoiles doublées n'est pas consommé. Victoires, podiums et bonus de classement comptent seulement à partir de 3 joueurs ; une partie complète à 1 ou 2 joueurs reste comptabilisée sans victoire ni podium. L'historique admin indique la raison de fin et l'avancement réel.

Les succès sont organisés en huit familles — Parcours, Oreille musicale, Rapidité, Victoires, Bingo, Soirée et famille, Collection et Événements — avec paliers, raretés, progression chiffrée et médaillons 3D. Jusqu'à trois badges favoris peuvent être épinglés sur le profil et le classement. Les anciens succès restent conservés, et les statistiques par jeu alimentent les badges propres au Blind Test, aux quatre bingos, à l'écran TV et aux événements saisonniers. Les badges d'événement sont génériques, sans année : « Noël », « Saint-Valentin », « Pâques », « Halloween », « Été » et « Anniversaire », chacun après 3 parties complètes pendant l'événement correspondant.

## Boutique, cosmétiques et jokers

Les étoiles gagnées en partie peuvent être dépensées dans la boutique :

- avatars ;
- cadres d'avatar ;
- titres affichés sous le pseudo ;
- tampons de bingo pleine case ;
- effets de victoire ;
- jokers consommables.

Les jokers disponibles sont notamment **Indice** (Blind Test), **+5 secondes**, **Seconde chance**, **Seconde grille** (nouvel essai après une tentative, sans bonus rapidité), **Rattrapage** (case oubliée tamponnée à la révélation ou à la manche suivante, sans bonus rapidité), **Tampon souvenir** (case marquée qui se tamponne seule si le titre sort plus tard), **Échange** (case non tamponnée contre un titre du réservoir, avant la moitié de la partie), **Bouclier de série** et **Étoiles doublées**. Les quatre nouveaux jokers de rattrapage sont réservés aux bingos musicaux ; seuls les jokers utilisables dans le mode sont affichés en partie. Un joueur peut utiliser jusqu'à 3 jokers par partie, de types différents, et l'hôte peut désactiver les jokers avant le démarrage. Les pastilles jokers ne s'affichent que pendant la partie, pas dans le salon d'attente.

Les prix, soldes, inventaires, équipements et effets des jokers sont vérifiés côté serveur.

## Événements saisonniers

L'onglet admin **Événements** programme des thèmes réutilisables (Noël, Saint-Valentin, Pâques, Halloween, Été et Anniversaire avec kit complet) avec dates de début/fin en Europe/Paris, activation manuelle prioritaire, priorité en cas de chevauchement et interrupteurs thème, animation, boutique et catégories de playlists. Chaque événement dure presque un mois et quelques jours après la fête, pour laisser le temps de gagner des étoiles et acheter dans la boutique saisonnière : Noël du 1er décembre au 6 janvier inclus, Saint-Valentin du 18 janvier au 17 février inclus, Pâques du 1er au 31 mars inclus et Halloween du 3 octobre au 3 novembre inclus et Été du 1er juillet au 2 août inclus, en mode dates. Anniversaire est en activation manuelle uniquement, désactivé par défaut et en priorité haute : il s'active depuis l'administration le jour d'un anniversaire de famille, puis se désactive après la soirée.

À l'ouverture de l'application déjà installée, le client récupère l'événement actif : fond, couleurs, logo dans l'application, icônes décorées, animation légère (respect de `prefers-reduced-motion`), favicon et manifest dynamique changent sans réinstallation. Limite plateforme : l'icône déjà installée sur l'écran d'accueil Android/iOS n'est pas garantie de changer sans réinstallation.

Le logo permanent est un grand P rouge arrondi portant un casque audio, avec une petite part de pizza discrète ; sur les bandeaux classique, Noël, Saint-Valentin, Pâques, Halloween, Été et Anniversaire, ce grand P sert de première lettre et « IZA-HOUSE » suit en lettres plus petites, sans doublon de P. Pendant Noël, Saint-Valentin, Pâques, Halloween, Été ou Anniversaire, le logo, le bandeau, les pastilles des cinq jeux, les quatre fonds d'écran, la tuile de catégorie, les icônes et le manifest basculent dans la version de l'événement, puis reviennent à la version normale dès la désactivation. Saint-Valentin utilise un thème rouge/rose/or avec cœurs et pétales en animation légère ; Pâques utilise un thème vert printemps, jaune poussin, rose pastel et or doux avec œufs et pétales en animation légère ; Halloween utilise un thème violet, orange citrouille et vert fantôme, familial sans gore, avec chauves-souris et feuilles d'automne en animation légère ; Été utilise un thème turquoise, sable et corail avec bulles, soleils et vagues en animation légère ; Anniversaire utilise un thème violet, rose et or avec confettis et ballons en animation légère. L'accueil présente les cinq jeux dans une seule grille « Nos jeux », sans catégories ni doublon.

Par défaut, chaque collection boutique suit l'événement actif : elle est visible et achetable pendant ses dates ou son activation manuelle si son interrupteur boutique est activé. Dans l'onglet admin **Boutique**, chaque interrupteur force l'activation d'une collection : activée là, elle apparaît automatiquement dans la boutique joueur et devient achetable immédiatement, même hors événement ou pendant un autre événement ; désactivée là, le forçage est retiré et tout se remet normalement en automatique, donc elle n'apparaît que si son événement est actif. Il n'existe pas de masquage forcé. L'aperçu admin d'un thème ne change pas la boutique joueur. Les avatars, cadres, tampons, titres et effets déjà achetés restent conservés, équipables et visibles après la fin de l'événement ou le masquage de la collection. Une partie déjà créée continue sans changement de règles pendant une bascule.

## Studio IA et commentaires

Le Studio IA permet à l'administrateur de régler, par jeu :

- la génération de playlists pour les jeux musicaux ;
- les commentaires entre les manches ;
- les commentaires de scores finaux ;
- le style, l'intensité et la longueur des réponses ;
- le fournisseur IA utilisé pour chaque usage, avec secours automatique vers l'autre fournisseur configuré lorsque c'est possible.

Fournisseurs pris en charge : Claude et Gemini, selon les clés configurées sur le serveur.

Règle importante : **seul l'administrateur peut déclencher une génération par IA**. Lorsqu'une partie est hébergée par un autre joueur, les commentaires proviennent de la banque de commentaires stockée dans l'application. Lorsque l'administrateur héberge, il peut choisir entre commentaires IA et commentaires préenregistrés.

Les clés IA restent côté serveur et ne sont jamais envoyées au navigateur.

## Fonctionnement technique

- **Frontend** : React 18, TypeScript, Vite et Tailwind CSS.
- **Serveur** : Express 5, exécuté avec Bun en production ou `tsx` en développement.
- **Temps réel** : Server-Sent Events (SSE), avec reconnexion et resynchronisation des salons.
- **Stockage** : fichiers JSON dans `data/`, écritures atomiques par fichier temporaire puis renommage.
- **Musique** : extraits Deezer vérifiés, lecteur masqué pendant les manches pour éviter les indices visuels, préchargement de la manche suivante et compteur synchronisé avec le début audible.
- **QR codes** : génération côté application et décodage local avec `BarcodeDetector` lorsque disponible, sinon `jsqr`.
- **Images** : visuels 3D optimisés en WebP, avec replis emoji ou CSS lorsque nécessaire.
- **Conteneurisation** : Docker et Docker Compose.

Le serveur fait autorité pour les grilles, tirages, réponses, points, récompenses, achats, jokers et droits d'administration. Les réponses et l'ordre futur des tirages ne sont pas exposés aux clients avant leur révélation.

## Structure du projet

```text
.
├── public/                 # Audio des numéros et événements, icônes publiques
├── scripts/                # Génération et maintenance des playlists, optimisation d'images
├── src/
│   ├── assets/             # Images et visuels 3D
│   ├── components/         # Écrans et composants React
│   ├── lib/                # Règles de jeu, catégories, audio, QR, boutique, IA côté client
│   └── server/             # Authentification, données, parties, routes, SSE, appairage TV
├── tests/                  # Tests automatisés
├── server.ts               # Point d'entrée du serveur
├── Dockerfile
├── docker-compose.yml
├── install.sh
└── update.sh
```

Les dossiers `data/` et `backups/` sont créés localement et ne font pas partie du dépôt.

## Développement local

Prérequis : Node.js ou Bun, selon la commande utilisée.

Installer les dépendances :

```bash
bun install
```

Lancer l'application en développement :

```bash
bun run dev
```

Par défaut, le serveur de développement écoute sur le port `3000`.

Autres commandes :

```bash
bun run lint
bun run build
bun test --isolate
```

Le script `test` de `package.json` lance aussi la suite avec Bun :

```bash
bun run test
```

Pour essayer un build de production sans écraser des données existantes, utiliser un dossier de données temporaire :

```bash
bun run build
PORT=5655 DATA_DIR=/tmp/piza-house-data NODE_ENV=production bun server.ts
```

## Déploiement Docker

Copier le fichier d'exemple, puis renseigner les valeurs dans le fichier local `.env` :

```bash
cp .env.example .env
docker compose up -d --build
```

Le fichier Compose fourni publie l'application sur `127.0.0.1:5640`. Elle est donc accessible localement à l'adresse `http://localhost:5640`, ce qui convient à un déploiement derrière un reverse proxy HTTPS. Pour un accès direct depuis le réseau local, adapter volontairement la publication du port dans une configuration locale.

Vérifier l'état du service :

```bash
docker compose ps
curl http://localhost:5640/api/health
```

Le volume `./data:/app/data` conserve les comptes, parties, playlists et réglages entre les reconstructions du conteneur.

Les scripts `install.sh` et `update.sh` sont fournis pour les installations Ubuntu/Debian. Lors d'une première installation, `install.sh` demande l'adresse e-mail de l'administrateur ; elle peut aussi être fournie avec `ADMIN_EMAIL=admin@exemple.com ./install.sh`, ou laissée vide puis renseignée dans `.env` avant la première connexion administrateur. Avant de les utiliser sur une installation existante, lire leur contenu : `update.sh` sauvegarde `data/`, puis synchronise les fichiers suivis avec la branche Git distante, ce qui peut écraser des modifications locales du code.

## Variables d'environnement

Les valeurs réelles doivent rester dans le fichier `.env` local, jamais dans Git. Seuls les noms sont documentés ici.

| Variable | Rôle |
|---|---|
| `PORT` | Port d'écoute du serveur |
| `NODE_ENV` | Mode d'exécution, par exemple `production` |
| `DATA_DIR` | Dossier des données persistantes |
| `ADMIN_EMAIL` | Adresse e-mail du compte administrateur |
| `ADMIN_PASSWORD` | Mot de passe initial de l'administrateur, utilisé lors de la première connexion |
| `SESSION_SECRET` | Secret de signature des sessions ; sinon un secret local est généré dans `data/` |
| `ALLOWED_ORIGINS` | Origines supplémentaires autorisées à appeler l'API, séparées par des virgules |
| `ANTHROPIC_API_KEY` | Clé Claude |
| `CLAUDE_API_KEY` | Nom alternatif accepté pour la clé Claude |
| `CLAUDE_MODEL` | Modèle Claude effectif, défaut claude-sonnet-5-5 |
| `GEMINI_API_KEY` | Clé Gemini |
| `GOOGLE_AI_API_KEY` | Nom alternatif accepté pour la clé Gemini |
| `GEMINI_MODEL` | Modèle Gemini effectif, défaut gemini-3.8-flash |
| `PUBLIC_BASE_URL` | Adresse publique de l'application utilisée dans les liens e-mail, sans slash final |
| `SMTP_HOST` | Serveur SMTP d'envoi, par exemple `smtp.gmail.com` |
| `SMTP_PORT` | Port SMTP, par exemple `465` |
| `SMTP_USER` | Adresse expéditrice dédiée, par exemple `nevo.pizahouse@gmail.com` |
| `SMTP_PASS` | Mot de passe d'application Gmail dédié à Piza-House, jamais le mot de passe du compte |
| `MAIL_FROM_NAME` | Nom affiché comme expéditeur, par exemple `Piza-House` |

Les nouveaux comptes vérifient leur adresse e-mail avant la première session ; les comptes déjà présents lors de la migration sont validés automatiquement. Le mot de passe oublié et le module contact utilisent la même configuration SMTP, le contact partant toujours vers l'adresse dédiée fixe. Pour Gmail, activer la validation en deux étapes sur l'adresse dédiée, créer un mot de passe d'application propre à Piza-House, puis le déposer uniquement dans le fichier `.env` du serveur concerné (test d'abord, production ensuite) et recréer le conteneur. Ne jamais mettre ce mot de passe dans Git ou dans une discussion.

Toutes les variables IA sont optionnelles si les fonctions IA ne sont pas utilisées. Sans clé disponible, les jeux restent utilisables avec les playlists et commentaires déjà stockés.

## Données et sécurité

Le dossier `data/` contient notamment :

- `users.json` : comptes, profils, progression, étoiles, badges et inventaires ;
- `rooms.json` : salons et parties ;
- `saved.json` : playlists et parties enregistrées ;
- `playlist-categories.json` : catégories de playlists ;
- `config.json` : réglages et Studio IA ;
- `comments-bank.json` : commentaires préenregistrés ;
- `tv-sessions.json` : appairages des écrans TV.

Ces données, les sauvegardes et les fichiers `.env*` sont exclus du dépôt par `.gitignore`. Il faut les sauvegarder séparément et protéger leurs permissions sur le serveur.

Mesures en place :

- mots de passe hachés ;
- sessions signées ;
- droits administrateur vérifiés côté serveur ;
- génération IA et gestion des playlists réservées à l'administrateur ;
- profil modifiable limité à une liste blanche de champs ;
- récompenses, achats et jokers calculés côté serveur ;
- réponses masquées avant révélation ;
- jetons TV en lecture seule, révocables, avec secrets stockés hachés ;
- limitation de débit sur les vérifications sensibles ;
- conteneur Docker en lecture seule, sans capacités Linux supplémentaires et avec `no-new-privileges`.

Pour un accès depuis Internet, placer l'application derrière HTTPS. HTTPS est également nécessaire pour utiliser la caméra du scanner QR sur la plupart des téléphones.

## Tests

La suite automatisée couvre notamment :

- les règles des bingos musicaux et du Bingo Original ;
- les délais, la voix des numéros et la synchronisation audio ;
- les catégories et playlists ;
- l'authentification et la protection des profils ;
- la sécurité des salons ;
- la boutique et les jokers ;
- l'hôte joueur au Blind Test ;
- le scanner QR ;
- l'écran TV persistant et son appairage ;
- le Studio IA et les fournisseurs IA.

Lancer les tests et le contrôle TypeScript avant un déploiement :

```bash
bun test --isolate
bun run lint
bun run build
```
