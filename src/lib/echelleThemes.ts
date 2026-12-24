// Thèmes originaux du jeu familial « Échelle Piza ».
//
// Chaque joueur hors capitaine reçoit secrètement un numéro de 1 au nombre de joueurs moins un, puis répond au
// thème avec l'intensité correspondante : `low` décrit l'extrémité basse
// (tout doux, tout petit, à peine...) et `high` l'extrémité 10
// (énorme, spectaculaire, complètement démesuré). Les autres joueurs
// doivent ensuite remettre les réponses dans l'ordre.
//
// 200 thèmes : 140 thèmes généraux utilisables toute l'année et
// 10 thèmes pour chacun des six événements Piza-House (Noël,
// Saint-Valentin, Pâques, Halloween, Été, Anniversaire). Tous les
// textes sont écrits pour Piza-House, dans un esprit familial.

import type { EventTheme } from './events';

/** Événements Piza-House pouvant porter des thèmes dédiés. */
export type EchelleEvent = Exclude<EventTheme, 'generique'>;

export interface EchelleTheme {
  id: string;
  text: string;
  /** Extrémité 1 de l'échelle. */
  low: string;
  /** Extrémité 10 de l'échelle. */
  high: string;
  /** Absent pour un thème général, présent pour un thème d'événement. */
  event?: EchelleEvent;
}

export const ECHELLE_THEMES: readonly EchelleTheme[] = [
  // --- Maison et vie de famille (1 à 20) ---
  { id: 'ech-001', text: 'Invente une excuse pour arriver en retard au repas de famille', low: 'À peine crédible', high: 'Impossible à contester' },
  { id: 'ech-002', text: 'Imagine une cachette pour les clés de la maison', low: 'Sous le paillasson', high: 'Introuvable même pour toi' },
  { id: 'ech-003', text: 'Décris un bruit bizarre entendu la nuit dans le couloir', low: 'Un petit grincement', high: 'Un concert de fantômes' },
  { id: 'ech-004', text: 'Raconte comment tu ranges ta chambre juste avant l’arrivée des invités', low: 'Un coup d’œil rapide', high: 'Ménage de printemps express' },
  { id: 'ech-005', text: 'Invente un moyen de retrouver la chaussette restée toute seule', low: 'Regarder sous le lit', high: 'Appeler un détective spécialisé' },
  { id: 'ech-006', text: 'Dis le message que tu laisserais sur la porte du frigo', low: 'Un petit mot discret', high: 'Une affiche géante clignotante' },
  { id: 'ech-007', text: 'Donne un surnom à l’aspirateur de la maison', low: 'Tout mignon', high: 'Digne d’un monstre légendaire' },
  { id: 'ech-008', text: 'Invente une excuse pour le chat monté sur la table', low: 'Il passait par là', high: 'Il inspectait officiellement la table' },
  { id: 'ech-009', text: 'Décore le salon uniquement avec des objets de la cuisine', low: 'Une petite touche', high: 'Un palais de casseroles' },
  { id: 'ech-010', text: 'Imite la sonnette de porte que tu aimerais avoir', low: 'Un ding tout doux', high: 'Une fanfare entière' },
  { id: 'ech-011', text: 'Invente une excuse pour avoir oublié de sortir la poubelle', low: 'Un simple oubli', high: 'Une mission secrète l’en empêchait' },
  { id: 'ech-012', text: 'Imagine une cachette pour la boîte de biscuits', low: 'Derrière les pâtes', high: 'Dans un coffre-fort de cuisine' },
  { id: 'ech-013', text: 'Invente une excuse pour un réveil qui n’a pas sonné', low: 'La pile était fatiguée', high: 'Le réveil a démissionné' },
  { id: 'ech-014', text: 'Invente un système pour arroser les plantes pendant les vacances', low: 'Une bouteille retournée', high: 'Une usine à pluie miniature' },
  { id: 'ech-015', text: 'Fais un compliment au vieux canapé du salon', low: 'Il est plutôt confortable', high: 'C’est le trône de la maison' },
  { id: 'ech-016', text: 'Propose une nouvelle règle de maison pour le dimanche', low: 'Toute simple', high: 'Complètement farfelue' },
  { id: 'ech-017', text: 'Invente une excuse pour une douche qui a duré très longtemps', low: 'L’eau était agréable', high: 'Tu répétais un concert entier' },
  { id: 'ech-018', text: 'Donne un prénom à la plante du salon', low: 'Discret et doux', high: 'Majestueux comme une reine' },
  { id: 'ech-019', text: 'Invente un moyen d’empêcher une porte de grincer', low: 'Un peu d’huile', high: 'Un orchestre de coussins' },
  { id: 'ech-020', text: 'Invente une excuse pour avoir laissé toutes les lumières allumées', low: 'Un petit oubli', high: 'Tu guidais les avions du quartier' },

  // --- Cuisine et repas (21 à 40) ---
  { id: 'ech-021', text: 'Compose un sandwich avec des ingrédients improbables', low: 'Juste un peu original', high: 'Personne n’osera y goûter' },
  { id: 'ech-022', text: 'Donne un nom de grand restaurant à un plat de restes de pâtes', low: 'Simple et appétissant', high: 'Digne d’une carte de palace' },
  { id: 'ech-023', text: 'Invente une excuse pour un toast un peu trop grillé', low: 'Il est juste doré', high: 'C’est une œuvre d’art charbonneuse' },
  { id: 'ech-024', text: 'Imagine une garniture de pizza étonnante mais mangeable', low: 'Une petite surprise', high: 'Un défi pour toute la famille' },
  { id: 'ech-025', text: 'Crée un dessert avec seulement trois ingrédients du frigo', low: 'Tout simple', high: 'Un chef-d’œuvre de pâtisserie' },
  { id: 'ech-026', text: 'Invente une excuse pour avoir mangé la dernière part de gâteau', low: 'Elle allait se perdre', high: 'C’était ton devoir de héros' },
  { id: 'ech-027', text: 'Décris une soupe d’une couleur très surprenante', low: 'Légèrement originale', high: 'On dirait une potion magique' },
  { id: 'ech-028', text: 'Invente un moyen d’éplucher un oignon sans pleurer', low: 'Des lunettes de piscine', high: 'Un casque de cosmonaute complet' },
  { id: 'ech-029', text: 'Trouve le nom du restaurant familial que tu ouvrirais chez toi', low: 'Accueillant et simple', high: 'Grandiloquent et inoubliable' },
  { id: 'ech-030', text: 'Invente une excuse pour avoir oublié le sel dans le plat', low: 'C’est meilleur pour la santé', high: 'Le sel est parti en vacances' },
  { id: 'ech-031', text: 'Invente une boisson pétillante aux fruits du jardin', low: 'Légère et fraîche', high: 'Elle fait des bulles arc-en-ciel' },
  { id: 'ech-032', text: 'Décris un gâteau en forme d’animal', low: 'On reconnaît vaguement la forme', high: 'On croirait l’animal en vrai' },
  { id: 'ech-033', text: 'Invente une excuse pour la vaisselle pas encore faite', low: 'Elle trempe, c’est prévu', high: 'Les assiettes font la grève' },
  { id: 'ech-034', text: 'Compose le petit déjeuner d’un roi ou d’une reine', low: 'Un croissant de plus', high: 'Un banquet sur trois tables' },
  { id: 'ech-035', text: 'Invente un moyen de garder les frites chaudes jusqu’à table', low: 'Un torchon dessus', high: 'Un mini four roulant' },
  { id: 'ech-036', text: 'Compose une salade uniquement avec ce qui pousse au jardin', low: 'Trois feuilles et une tomate', high: 'Un arc-en-ciel de légumes' },
  { id: 'ech-037', text: 'Invente une excuse pour un verre d’eau renversé', low: 'La table a bougé', high: 'Une vague miniature est passée' },
  { id: 'ech-038', text: 'Prépare le menu d’un pique-nique dans le salon', low: 'Un sandwich sur le tapis', high: 'Une nappe, des paniers et des fourmis en peluche' },
  { id: 'ech-039', text: 'Donne un nom mystérieux à la sauce secrète de la famille', low: 'La sauce de mamie', high: 'Le secret le mieux gardé du pays' },
  { id: 'ech-040', text: 'Invente une excuse pour avoir goûté le plat avant le service', low: 'Un contrôle qualité', high: 'Une dégustation officielle en cinq étapes' },

  // --- École, apprentissages et entraide (41 à 60) ---
  { id: 'ech-041', text: 'Invente une excuse pour un cahier oublié à la maison', low: 'Il est resté sur le bureau', high: 'Le chat l’a caché pour réviser' },
  { id: 'ech-042', text: 'Invente un stylo qui aide à réviser sans faire les devoirs à ta place', low: 'Il souligne l’essentiel', high: 'Il chante les leçons en chœur' },
  { id: 'ech-043', text: 'Présente un animal imaginaire devant toute la classe', low: 'Petit et timide', high: 'Spectaculaire et bavard' },
  { id: 'ech-044', text: 'Invente une excuse pour un retard de bus', low: 'Il y avait des travaux', high: 'Le bus a fait un détour par la Lune' },
  { id: 'ech-045', text: 'Propose un sujet d’exposé sur les chaussettes', low: 'Leur histoire en deux minutes', high: 'Une conférence mondiale d’une heure' },
  { id: 'ech-046', text: 'Invente une façon de réviser une leçon en chantant', low: 'Un petit refrain', high: 'Une comédie musicale complète' },
  { id: 'ech-047', text: 'Trouve un surnom pour ton équipe de projet à l’école', low: 'Sympa et discret', high: 'Légendaire comme des super-héros' },
  { id: 'ech-048', text: 'Invente une excuse pour une copie presque illisible', low: 'Le stylo glissait', high: 'C’est un code secret à déchiffrer' },
  { id: 'ech-049', text: 'Invente un nouveau jeu de récréation', low: 'Simple à expliquer', high: 'Avec arbitre, trophée et hymne officiel' },
  { id: 'ech-050', text: 'Invente un cartable qui ne pèse presque rien', low: 'Bien organisé', high: 'Il flotte tout seul à côté de toi' },
  { id: 'ech-051', text: 'Fais un compliment à un camarade un peu timide', low: 'Un mot gentil en passant', high: 'Un discours devant toute la cour' },
  { id: 'ech-052', text: 'Décris une journée en famille sans aucun écran', low: 'Juste une petite pause', high: 'Une aventure comme autrefois' },
  { id: 'ech-053', text: 'Invente un truc pour retenir les tables de multiplication', low: 'Une petite rime', high: 'Un rap entier avec chorégraphie' },
  { id: 'ech-054', text: 'Invente la chaise de classe la plus confortable', low: 'Un coussin moelleux', high: 'Un fauteuil de cinéma massant' },
  { id: 'ech-055', text: 'Trouve le titre d’un livre qui raconterait l’histoire de ta famille', low: 'Simple et tendre', high: 'Une saga épique en dix tomes' },
  { id: 'ech-056', text: 'Invente une excuse pour avoir oublié le prénom du voisin', low: 'Un petit trou de mémoire', high: 'Tu l’as appelé par trois prénoms différents' },
  { id: 'ech-057', text: 'Imagine un cadeau fait main pour un grand-parent', low: 'Un dessin encadré', high: 'Une maquette de toute la maison' },
  { id: 'ech-058', text: 'Invente un moyen de ranger un bureau en une minute', low: 'Tout dans un tiroir', high: 'Un robot trieur ultra rapide' },
  { id: 'ech-059', text: 'Dis la phrase d’encouragement parfaite avant un contrôle', low: 'Un murmure rassurant', high: 'Un cri de guerre de champion' },
  { id: 'ech-060', text: 'Invente une excuse pour arriver essoufflé en haut des escaliers', low: 'Les marches sont hautes', high: 'Tu viens de gravir une montagne' },

  // --- Jeux, sport et musique (61 à 80) ---
  { id: 'ech-061', text: 'Invente une danse à faire dans le salon', low: 'Deux petits pas', high: 'Une chorégraphie de spectacle' },
  { id: 'ech-062', text: 'Trouve un nom pour l’équipe de pétanque de la famille', low: 'Tranquille et sympa', high: 'Redoutée dans tout le village' },
  { id: 'ech-063', text: 'Invente un jeu de ballon où personne n’a besoin de courir', low: 'On se passe le ballon assis', high: 'Avec des règles dignes d’un championnat' },
  { id: 'ech-064', text: 'Chante le début d’une chanson pour ranger les jouets', low: 'Un air tout doux', high: 'Un hymne qui fait ranger en dansant' },
  { id: 'ech-065', text: 'Invente une excuse pour avoir perdu une partie de cartes', low: 'La chance tournera', high: 'Les cartes complotaient contre toi' },
  { id: 'ech-066', text: 'Imite le pas de danse d’un animal', low: 'À peine reconnaissable', high: 'On croirait l’animal en vrai' },
  { id: 'ech-067', text: 'Décris un parcours d’obstacles dans le jardin', low: 'Trois coussins à enjamber', high: 'Un parcours de champion olympique' },
  { id: 'ech-068', text: 'Trouve un nom de super-héros sportif', low: 'Modeste mais courageux', high: 'Connu dans toutes les cours de récré' },
  { id: 'ech-069', text: 'Invente une excuse pour un panier facile complètement raté', low: 'Le ballon a glissé', high: 'Le panier s’est déplacé tout seul' },
  { id: 'ech-070', text: 'Fabrique un instrument de musique avec des objets de la maison', low: 'Deux cuillères', high: 'Une batterie de cuisine complète' },
  { id: 'ech-071', text: 'Imagine une chasse au trésor dans l’appartement', low: 'Trois indices faciles', high: 'Une carte au trésor et dix énigmes' },
  { id: 'ech-072', text: 'Donne un surnom au vélo de la famille', low: 'Tout mignon', high: 'Digne d’un bolide de course' },
  { id: 'ech-073', text: 'Invente une raquette géante pour un nouveau sport', low: 'À peine plus grande', high: 'Il faut deux personnes pour la porter' },
  { id: 'ech-074', text: 'Célèbre ta victoire à un jeu de société', low: 'Un petit sourire', high: 'Un tour d’honneur dans le salon' },
  { id: 'ech-075', text: 'Invente une excuse pour avoir confondu les règles du jeu', low: 'Un petit mélange', high: 'Tu jouais à un jeu inventé de toutes pièces' },
  { id: 'ech-076', text: 'Organise un tournoi de billes dans la cour', low: 'Entre deux copains', high: 'Avec podium et coupe en carton doré' },
  { id: 'ech-077', text: 'Danse avec un balai comme partenaire', low: 'Quelques pas timides', high: 'Un tango digne d’une scène de théâtre' },
  { id: 'ech-078', text: 'Trouve un nom pour le stade imaginaire du jardin', low: 'Le petit terrain', high: 'Le stade mythique aux mille spectateurs' },
  { id: 'ech-079', text: 'Invente une gourde de sport vraiment pratique', low: 'Elle ne fuit pas', high: 'Elle applaudit quand tu bois' },
  { id: 'ech-080', text: 'Commente une course d’escargots comme à la télévision', low: 'Calmement', high: 'Comme une finale de coupe du monde' },

  // --- Voyages, nature et animaux (81 à 100) ---
  { id: 'ech-081', text: 'Choisis un seul objet à emporter sur une île déserte', low: 'Pratique et simple', high: 'Complètement inutile mais génial' },
  { id: 'ech-082', text: 'Invente une excuse pour un train arrivé très en retard', low: 'Un passage à niveau fermé', high: 'Le conducteur a fait une sieste de trois heures' },
  { id: 'ech-083', text: 'Trouve un nom pour une cabane dans les bois', low: 'Douillet et simple', high: 'Un palais secret de la forêt' },
  { id: 'ech-084', text: 'Invente le sac de randonnée parfait', low: 'Léger et bien rangé', high: 'Il contient une maison entière' },
  { id: 'ech-085', text: 'Décris un nuage qui ressemble à un animal', low: 'On devine à peine la forme', high: 'C’est un zoo entier dans le ciel' },
  { id: 'ech-086', text: 'Invente une excuse pour des chaussures pleines de boue', low: 'Le chemin était humide', high: 'Tu as traversé un marécage d’aventurier' },
  { id: 'ech-087', text: 'Imagine un pique-nique au bord d’une rivière', low: 'Un sandwich sur l’herbe', high: 'Un festin avec nappe et parasol' },
  { id: 'ech-088', text: 'Donne un surnom au chien du voisin', low: 'Doux et affectueux', high: 'Majestueux comme un roi' },
  { id: 'ech-089', text: 'Invente un parapluie qui résiste à tous les vents', low: 'Un peu renforcé', high: 'Il tient tête à une tempête' },
  { id: 'ech-090', text: 'Imagine la cachette d’un écureuil pour ses noisettes', low: 'Un trou dans un arbre', high: 'Un coffre-fort sous les racines' },
  { id: 'ech-091', text: 'Propose une photo de vacances vraiment originale', low: 'Un petit saut en l’air', high: 'Une mise en scène de film' },
  { id: 'ech-092', text: 'Invente une excuse pour avoir lu la carte à l’envers', low: 'Un petit détour', high: 'Vous avez visité trois villages en trop' },
  { id: 'ech-093', text: 'Trouve un nom pour un bateau en papier', low: 'Modeste et mignon', high: 'Digne d’un paquebot de légende' },
  { id: 'ech-094', text: 'Monte une tente de camping dans le salon', low: 'Deux chaises et un drap', high: 'Un vrai camp de base avec lampes' },
  { id: 'ech-095', text: 'Décris un coucher de soleil avec des couleurs inventées', low: 'Légèrement rosé', high: 'Un feu d’artifice de couleurs' },
  { id: 'ech-096', text: 'Invente une excuse pour un nez tout rouge après le soleil', low: 'Un petit coup de chaud', high: 'On dirait un clown de cirque' },
  { id: 'ech-097', text: 'Imagine une soirée pour observer les étoiles dans le jardin', low: 'Une couverture et un chocolat chaud', high: 'Un télescope et des cartes du ciel' },
  { id: 'ech-098', text: 'Donne un surnom à une tortue très pressée', low: 'Presque rapide', high: 'Championne de vitesse du quartier' },
  { id: 'ech-099', text: 'Invente un moyen de nourrir les oiseaux en hiver', low: 'Quelques graines sur le rebord', high: 'Un restaurant complet pour mésanges' },
  { id: 'ech-100', text: 'Invente une excuse pour une valise beaucoup trop lourde', low: 'Un pull de trop', high: 'Tu emportes la moitié de la maison' },

  // --- Imagination et inventions (101 à 120) ---
  { id: 'ech-101', text: 'Choisis un super-pouvoir utile à la maison', low: 'Retrouver les objets perdus', high: 'Ranger toute la maison d’un claquement de doigts' },
  { id: 'ech-102', text: 'Invente un robot qui aide à réviser sans tricher', low: 'Il pose des questions', high: 'Il transforme les leçons en jeu vidéo' },
  { id: 'ech-103', text: 'Décris une planète entièrement faite de bonbons', low: 'Quelques collines sucrées', high: 'Des océans de sirop et des montagnes de guimauve' },
  { id: 'ech-104', text: 'Dis ce que tu ferais avec une machine qui remonte le temps de cinq minutes', low: 'Rattraper un verre renversé', high: 'Rejouer le meilleur moment de la journée' },
  { id: 'ech-105', text: 'Invente un animal qui mélange deux animaux connus', low: 'On reconnaît les deux', high: 'Personne n’a jamais vu une telle créature' },
  { id: 'ech-106', text: 'Décris ta maison idéale dans un arbre', low: 'Une cabane douillette', high: 'Un château suspendu avec toboggan' },
  { id: 'ech-107', text: 'Invente des chaussures qui rebondissent', low: 'Un petit ressort', high: 'Tu sautes par-dessus la maison' },
  { id: 'ech-108', text: 'Crée un geste secret pour communiquer en famille', low: 'Un clin d’œil discret', high: 'Une chorégraphie complète des mains' },
  { id: 'ech-109', text: 'Imagine comment on se déplace dans une ville sous la mer', low: 'À dos de tortue', high: 'En sous-marin-bus avec sirènes conductrices' },
  { id: 'ech-110', text: 'Lance un petit sort de baguette magique pour le quotidien', low: 'Faire apparaître un goûter', high: 'Transformer le salon en fête foraine' },
  { id: 'ech-111', text: 'Invente des lunettes qui montrent les bons souvenirs', low: 'Une photo qui réapparaît', high: 'Un film entier de tes meilleurs moments' },
  { id: 'ech-112', text: 'Confie une tâche de la maison à un dragon domestique', low: 'Allumer la cheminée', high: 'Faire griller les tartines pour tout le quartier' },
  { id: 'ech-113', text: 'Décris ce qu’il y a derrière la porte secrète de la bibliothèque', low: 'Un petit coin lecture', high: 'Un monde entier à explorer' },
  { id: 'ech-114', text: 'Invente un parapluie qui annonce la météo en parlant', low: 'Il murmure un conseil', high: 'Il présente le bulletin météo en chantant' },
  { id: 'ech-115', text: 'Invente une matière enseignée dans une école pour pingouins', low: 'Glisser sans tomber', high: 'Danser sur la glace en musique' },
  { id: 'ech-116', text: 'Choisis la destination d’une fusée en carton', low: 'Le jardin d’à côté', high: 'Une planète encore inconnue' },
  { id: 'ech-117', text: 'Invente une montre qui ralentit le dimanche', low: 'Une heure de plus', high: 'Le dimanche dure une semaine' },
  { id: 'ech-118', text: 'Trouve un nom pour une île qui flotte dans le ciel', low: 'Doux et poétique', high: 'Mystérieux et légendaire' },
  { id: 'ech-119', text: 'Invente un super-héros qui protège le goûter', low: 'Il surveille les biscuits', high: 'Il défend la dernière part contre toute la famille' },
  { id: 'ech-120', text: 'Invente une machine qui transforme les corvées en jeu', low: 'Elle compte les points', high: 'Elle distribue des trophées et des confettis' },

  // --- Soirées, amis et émotions (121 à 140) ---
  { id: 'ech-121', text: 'Fais un compliment à la personne qui accueille la soirée', low: 'Un merci tout simple', high: 'Un discours digne d’une remise de prix' },
  { id: 'ech-122', text: 'Imagine ton entrée spectaculaire dans le salon', low: 'Un petit salut', high: 'Musique, projecteurs et applaudissements' },
  { id: 'ech-123', text: 'Invente une excuse pour un fou rire au mauvais moment', low: 'Un petit sourire coincé', high: 'Impossible de s’arrêter pendant cinq minutes' },
  { id: 'ech-124', text: 'Invente une boisson de fête sans alcool aux couleurs étonnantes', low: 'Un jus pétillant', high: 'Un arc-en-ciel dans le verre' },
  { id: 'ech-125', text: 'Propose une pose originale pour la photo de groupe', low: 'Tout le monde sourit', high: 'Une pyramide humaine en déguisements' },
  { id: 'ech-126', text: 'Dis la phrase qui lance un karaoké en famille', low: 'À qui le tour ?', high: 'Que le spectacle commence, la scène est à vous !' },
  { id: 'ech-127', text: 'Invente une excuse pour avoir oublié les paroles d’une chanson', low: 'Un mot sur deux', high: 'Tu as inventé une langue entière' },
  { id: 'ech-128', text: 'Compose un déguisement avec seulement les vêtements du placard', low: 'Un chapeau rigolo', high: 'Un personnage complet méconnaissable' },
  { id: 'ech-129', text: 'Trouve un surnom de DJ pour un membre de la famille', low: 'Sympa et discret', high: 'Star des soirées du quartier' },
  { id: 'ech-130', text: 'Fais un compliment sur une tenue complètement farfelue', low: 'C’est original', high: 'C’est la tenue du siècle' },
  { id: 'ech-131', text: 'Mime un objet de la cuisine sans dire un mot', low: 'Facile à deviner', high: 'Personne ne trouve avant dix minutes' },
  { id: 'ech-132', text: 'Invente une excuse pour être déguisé sur le mauvais thème', low: 'Un petit malentendu', high: 'Tu es le seul pirate à la soirée pyjama' },
  { id: 'ech-133', text: 'Encourage un joueur un peu timide avant son tour', low: 'Un sourire rassurant', high: 'Toute la salle scande son prénom' },
  { id: 'ech-134', text: 'Fabrique un trophée maison pour le vainqueur du jeu', low: 'Une couronne en papier', high: 'Une coupe dorée avec son nom gravé' },
  { id: 'ech-135', text: 'Trouve un nom pour une soirée pyjama entre copains', low: 'Doux et tranquille', high: 'Épique comme une nuit d’aventure' },
  { id: 'ech-136', text: 'Invente une excuse pour avoir confondu les prénoms de deux invités', low: 'Ils se ressemblent un peu', high: 'Tu as créé un prénom mélange des deux' },
  { id: 'ech-137', text: 'Imagine un cadeau rigolo qui ne coûte presque rien', low: 'Un dessin fait main', high: 'Une boîte pleine de surprises en papier' },
  { id: 'ech-138', text: 'Invente la danse finale de la soirée', low: 'On se balance doucement', high: 'Toute la famille en chenille dans le salon' },
  { id: 'ech-139', text: 'Dis la phrase parfaite pour remercier les invités', low: 'Merci d’être venus', high: 'Un discours qui fait pleurer de joie' },
  { id: 'ech-140', text: 'Choisis un souvenir de la soirée à garder précieusement', low: 'Une petite photo', high: 'Un album entier signé par tout le monde' },

  // --- Noël (141 à 150) ---
  { id: 'ech-noel-01', text: 'Invente une excuse pour un lutin en retard dans la livraison des cadeaux', low: 'Il a glissé sur la neige', high: 'Il a fait le tour du monde à l’envers', event: 'noel' },
  { id: 'ech-noel-02', text: 'Décore le sapin uniquement avec des objets de la cuisine', low: 'Quelques cuillères brillantes', high: 'Une étoile en passoire au sommet', event: 'noel' },
  { id: 'ech-noel-03', text: 'Trouve un nom pour le renne remplaçant de cette année', low: 'Doux et mignon', high: 'Champion de vitesse du pôle Nord', event: 'noel' },
  { id: 'ech-noel-04', text: 'Invente un moyen d’emballer un cadeau parfaitement rond', low: 'Beaucoup de papier et de patience', high: 'Un emballage en forme de planète', event: 'noel' },
  { id: 'ech-noel-05', text: 'Trouve le titre d’une chanson de clochettes inventée', low: 'Tendre et discret', high: 'Un tube que tout le village chantera', event: 'noel' },
  { id: 'ech-noel-06', text: 'Invente une excuse pour avoir goûté les biscuits laissés près du sapin', low: 'Un contrôle qualité', high: 'Tu as mangé la part de tout le monde', event: 'noel' },
  { id: 'ech-noel-07', text: 'Imagine la cachette parfaite pour un cadeau dans la maison', low: 'Au fond d’un placard', high: 'Derrière un mur secret', event: 'noel' },
  { id: 'ech-noel-08', text: 'Compose le dessert du réveillon le plus impressionnant', low: 'Une bûche toute simple', high: 'Une montagne de douceurs illuminée', event: 'noel' },
  { id: 'ech-noel-09', text: 'Fais un compliment sur un pull de Noël très chargé', low: 'Il est festif', high: 'C’est une œuvre d’art lumineuse', event: 'noel' },
  { id: 'ech-noel-10', text: 'Invente un traîneau de secours pour quand la neige a fondu', low: 'Des roulettes sous les patins', high: 'Un traîneau volant à pédales', event: 'noel' },

  // --- Saint-Valentin (151 à 160) ---
  { id: 'ech-saint-valentin-01', text: 'Fais un compliment doux à une personne que tu aimes bien', low: 'Un mot gentil en passant', high: 'Un poème entier rien que pour elle', event: 'saint-valentin' },
  { id: 'ech-saint-valentin-02', text: 'Dis le message d’une carte en forme de cœur', low: 'Quelques mots tendres', high: 'Une déclaration qui fait fondre', event: 'saint-valentin' },
  { id: 'ech-saint-valentin-03', text: 'Fabrique un bouquet de fleurs en papier', low: 'Trois petites fleurs', high: 'Un bouquet plus grand que toi', event: 'saint-valentin' },
  { id: 'ech-saint-valentin-04', text: 'Invente une excuse pour avoir rougi après un compliment', low: 'Il fait chaud dans la pièce', high: 'Tes joues ont pris la couleur des cœurs', event: 'saint-valentin' },
  { id: 'ech-saint-valentin-05', text: 'Décris un dessert rose en forme de cœur', low: 'Un petit gâteau mignon', high: 'Une pièce montée de conte de fées', event: 'saint-valentin' },
  { id: 'ech-saint-valentin-06', text: 'Trouve le titre d’une chanson douce inventée', low: 'Tendre et simple', high: 'Le refrain que tout le monde fredonne', event: 'saint-valentin' },
  { id: 'ech-saint-valentin-07', text: 'Imagine un petit cadeau fait main pour quelqu’un de proche', low: 'Un bracelet en perles', high: 'Une boîte remplie de mots doux', event: 'saint-valentin' },
  { id: 'ech-saint-valentin-08', text: 'Trouve un surnom affectueux et rigolo', low: 'Doux et discret', high: 'Tellement mignon qu’il fait sourire toute la pièce', event: 'saint-valentin' },
  { id: 'ech-saint-valentin-09', text: 'Décore une table avec des cœurs faits maison', low: 'Quelques cœurs en papier', high: 'Une pluie de cœurs du plafond au sol', event: 'saint-valentin' },
  { id: 'ech-saint-valentin-10', text: 'Dis merci à quelqu’un de proche de la plus belle façon', low: 'Un merci sincère', high: 'Un discours avec fleurs et musique', event: 'saint-valentin' },

  // --- Pâques (161 à 170) ---
  { id: 'ech-paques-01', text: 'Imagine la cachette d’un œuf en chocolat dans le jardin', low: 'Derrière un pot de fleurs', high: 'Introuvable avant la fin de la journée', event: 'paques' },
  { id: 'ech-paques-02', text: 'Invente une excuse pour un chocolat fondu dans la poche', low: 'Il faisait un peu chaud', high: 'Ta poche est devenue une fondue', event: 'paques' },
  { id: 'ech-paques-03', text: 'Trouve un nom pour le lapin qui livre les œufs', low: 'Doux et rapide', high: 'Champion olympique de la chasse aux œufs', event: 'paques' },
  { id: 'ech-paques-04', text: 'Décore un œuf avec des motifs inventés', low: 'Quelques pois de couleur', high: 'Un tableau miniature digne d’un musée', event: 'paques' },
  { id: 'ech-paques-05', text: 'Invente le panier parfait pour la chasse aux œufs', low: 'Solide et léger', high: 'Il compte les œufs tout seul', event: 'paques' },
  { id: 'ech-paques-06', text: 'Invente une excuse pour avoir trouvé l’œuf caché pour quelqu’un d’autre', low: 'Il était juste devant toi', high: 'Tu as suivi une piste d’indices secrète', event: 'paques' },
  { id: 'ech-paques-07', text: 'Décris un gâteau en forme de poussin', low: 'On devine le bec', high: 'Il a l’air prêt à piailler', event: 'paques' },
  { id: 'ech-paques-08', text: 'Trouve le titre d’une chanson de printemps inventée', low: 'Légère et fleurie', high: 'Un hymne que les oiseaux reprennent en chœur', event: 'paques' },
  { id: 'ech-paques-09', text: 'Organise une chasse aux œufs dans le salon un jour de pluie', low: 'Cinq cachettes faciles', high: 'Un parcours d’énigmes dans toute la maison', event: 'paques' },
  { id: 'ech-paques-10', text: 'Fais un compliment sur des oreilles de lapin en déguisement', low: 'Elles te vont bien', high: 'On croirait un vrai lapin de Pâques', event: 'paques' },

  // --- Halloween (171 à 180) ---
  { id: 'ech-halloween-01', text: 'Compose un déguisement de fantôme tout gentil', low: 'Un drap et un sourire', high: 'Un fantôme lumineux qui distribue des bonbons', event: 'halloween' },
  { id: 'ech-halloween-02', text: 'Trouve un nom pour la citrouille lumineuse de la maison', low: 'Mignon et rond', high: 'Gardienne légendaire de la rue', event: 'halloween' },
  { id: 'ech-halloween-03', text: 'Invente une excuse pour avoir sursauté à un bruit de porte', low: 'Un petit frisson', high: 'Tu as sauté jusqu’au plafond', event: 'halloween' },
  { id: 'ech-halloween-04', text: 'Invente un bonbon au goût complètement imaginaire', low: 'Un peu acidulé', high: 'Il change de goût à chaque bouchée', event: 'halloween' },
  { id: 'ech-halloween-05', text: 'Décore une maison hantée mais toute douce', low: 'Quelques toiles d’araignée en coton', high: 'Des fantômes en papier dans chaque pièce', event: 'halloween' },
  { id: 'ech-halloween-06', text: 'Trouve un surnom pour un chat déguisé en sorcier', low: 'Mystérieux mais mignon', high: 'Maître des potions du quartier', event: 'halloween' },
  { id: 'ech-halloween-07', text: 'Invente une lampe citrouille sans bougie', low: 'Une petite guirlande dedans', high: 'Elle projette des étoiles au plafond', event: 'halloween' },
  { id: 'ech-halloween-08', text: 'Dis la phrase d’un fantôme très poli qui demande des bonbons', low: 'Un petit s’il vous plaît', high: 'Une formule magique en rimes', event: 'halloween' },
  { id: 'ech-halloween-09', text: 'Décris une soupe orange spéciale Halloween', low: 'Une soupe de potiron classique', high: 'Une potion fumante aux légumes rigolos', event: 'halloween' },
  { id: 'ech-halloween-10', text: 'Invente la danse rigolote d’un squelette', low: 'Quelques os qui bougent', high: 'Une chorégraphie qui fait claquer tout le corps', event: 'halloween' },

  // --- Été (181 à 190) ---
  { id: 'ech-ete-01', text: 'Invente un parfum de glace jamais vu', low: 'Une touche originale', high: 'Personne n’ose la première cuillère', event: 'ete' },
  { id: 'ech-ete-02', text: 'Invente une excuse pour du sable plein les chaussures', low: 'La plage était juste à côté', high: 'Tu rapportes la moitié de la plage', event: 'ete' },
  { id: 'ech-ete-03', text: 'Décris un château de sable vraiment équipé', low: 'Une tour et un fossé', high: 'Un palais avec pont-levis et drapeaux', event: 'ete' },
  { id: 'ech-ete-04', text: 'Invente un ventilateur portable pour la plage', low: 'Un éventail en papier', high: 'Une brise fraîche rien que pour ta serviette', event: 'ete' },
  { id: 'ech-ete-05', text: 'Trouve un nom pour une bouée en forme d’animal', low: 'Doux et flottant', high: 'Capitaine des mers de la piscine', event: 'ete' },
  { id: 'ech-ete-06', text: 'Compose une boisson fraîche aux fruits de saison', low: 'Un jus bien frais', high: 'Un cocktail de couleurs avec parasol miniature', event: 'ete' },
  { id: 'ech-ete-07', text: 'Invente une excuse pour un nez rouge comme une tomate', low: 'Un petit oubli de crème', high: 'On te repère de l’autre bout de la plage', event: 'ete' },
  { id: 'ech-ete-08', text: 'Invente un jeu d’eau dans le jardin sans gaspiller l’eau', low: 'Des éponges à lancer', high: 'Un championnat d’éclaboussures mesurées au millimètre', event: 'ete' },
  { id: 'ech-ete-09', text: 'Trouve le titre d’une chanson de route des vacances', low: 'Un air à fredonner en voiture', high: 'Le tube de tout l’été', event: 'ete' },
  { id: 'ech-ete-10', text: 'Construis une cabane d’ombre dans le jardin', low: 'Un drap entre deux chaises', high: 'Un salon d’été complet avec coussins', event: 'ete' },

  // --- Anniversaire (191 à 200) ---
  { id: 'ech-anniversaire-01', text: 'Décris un gâteau d’anniversaire en forme de surprise', low: 'On devine la forme', high: 'Personne ne veut le découper tellement il est beau', event: 'anniversaire' },
  { id: 'ech-anniversaire-02', text: 'Invente une excuse pour des bougies qui se rallument toutes seules', low: 'Un petit courant d’air', high: 'Elles ont décidé de fêter ça aussi', event: 'anniversaire' },
  { id: 'ech-anniversaire-03', text: 'Trouve un nom pour la danse d’anniversaire de la famille', low: 'Simple et joyeux', high: 'Une danse que tout le monde réclamera chaque année', event: 'anniversaire' },
  { id: 'ech-anniversaire-04', text: 'Emballe un cadeau dans plein de couches surprises', low: 'Deux papiers différents', high: 'Dix boîtes les unes dans les autres', event: 'anniversaire' },
  { id: 'ech-anniversaire-05', text: 'Dis le vœu que tu ferais avant de souffler les bougies', low: 'Un petit souhait discret', high: 'Un rêve grand comme la maison', event: 'anniversaire' },
  { id: 'ech-anniversaire-06', text: 'Décore le salon avec des ballons faits maison', low: 'Quelques ballons colorés', high: 'Un plafond entier de ballons', event: 'anniversaire' },
  { id: 'ech-anniversaire-07', text: 'Invente un chapeau de fête vraiment original', low: 'Un cône en papier doré', high: 'Une tour de confettis qui tient toute la soirée', event: 'anniversaire' },
  { id: 'ech-anniversaire-08', text: 'Fais un compliment à la personne dont c’est l’anniversaire', low: 'Un mot gentil', high: 'Un discours qui fait applaudir toute la pièce', event: 'anniversaire' },
  { id: 'ech-anniversaire-09', text: 'Organise une chasse au cadeau cachée dans la maison', low: 'Trois indices faciles', high: 'Une carte au trésor avec énigmes rimées', event: 'anniversaire' },
  { id: 'ech-anniversaire-10', text: 'Propose une photo souvenir d’anniversaire originale', low: 'Tout le monde autour du gâteau', high: 'Une mise en scène avec déguisements et confettis', event: 'anniversaire' },
];

export interface EchellePickOptions {
  /**
   * Événement actif : les thèmes de cet événement rejoignent les thèmes
   * généraux (jamais ceux des autres événements). Sans événement, seuls
   * les thèmes généraux sont proposés.
   */
  event?: EchelleEvent | null;
  /** Ne garder que les thèmes de l'événement (sans les généraux). */
  eventOnly?: boolean;
  /** Identifiants déjà joués, à exclure de la sélection. */
  excludeIds?: Iterable<string>;
  /** Source d'aléa dans [0, 1), injectable pour les tests. */
  random?: () => number;
}

/** Thèmes éligibles pour un événement (ou les généraux sans événement). */
export function echelleThemesForEvent(
  event?: EchelleEvent | null,
  eventOnly = false,
): EchelleTheme[] {
  if (!event) return ECHELLE_THEMES.filter((theme) => !theme.event);
  return ECHELLE_THEMES.filter(
    (theme) => theme.event === event || (!eventOnly && !theme.event),
  );
}

/** Retrouve un thème par son identifiant, ou `null` s'il n'existe pas. */
export function getEchelleThemeById(id: string): EchelleTheme | null {
  return ECHELLE_THEMES.find((theme) => theme.id === id) ?? null;
}

/**
 * Tire `count` thèmes sans doublon (mélange de Fisher-Yates), en
 * excluant les identifiants déjà joués. Si le vivier restant est plus
 * petit que `count`, tous les thèmes restants sont renvoyés.
 */
export function pickEchelleThemes(
  count: number,
  options: EchellePickOptions = {},
): EchelleTheme[] {
  const wanted = Math.max(0, Math.floor(count) || 0);
  if (wanted === 0) return [];
  const excluded = new Set(options.excludeIds ?? []);
  const pool = echelleThemesForEvent(options.event, options.eventOnly).filter(
    (theme) => !excluded.has(theme.id),
  );
  const random = options.random ?? Math.random;
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const roll = random();
    const j = Math.min(i, Math.max(0, Math.floor(roll * (i + 1))));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, wanted);
}

/** Tire un seul thème, ou `null` si le vivier est épuisé. */
export function pickEchelleTheme(
  options: EchellePickOptions = {},
): EchelleTheme | null {
  return pickEchelleThemes(1, options)[0] ?? null;
}
