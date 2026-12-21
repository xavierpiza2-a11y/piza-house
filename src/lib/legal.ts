export const LEGAL_VERSION = '2026-12-21';
export const LEGAL_DATE_LABEL = '21 décembre 2026';
export const CONTACT_EMAIL = 'nevo.pizahouse@gmail.com';

export type LegalPage = 'mentions' | 'conditions' | 'confidentialite';

export interface LegalSection {
  title: string;
  paragraphs: string[];
}

export const LEGAL_PAGES: Record<LegalPage, { title: string; intro: string; sections: LegalSection[] }> = {
  mentions: {
    title: 'Mentions légales',
    intro: `Version du ${LEGAL_DATE_LABEL}. Piza-House est un jeu de soirée familial, gratuit, sans publicité et sans vente.`,
    sections: [
      {
        title: 'Éditeur et contact',
        paragraphs: [
          'Éditeur : Xavier Piza.',
          `Contact : ${CONTACT_EMAIL}, ou le module « Nous contacter » dans l’application.`,
          'Aucune adresse personnelle n’est publiée ici : le contact se fait uniquement par cette adresse dédiée.',
        ],
      },
      {
        title: 'Hébergement',
        paragraphs: [
          'Piza-House est auto-hébergée par l’éditeur sur son serveur personnel. L’application est pensée d’abord pour le cercle familial, même si elle est accessible depuis l’extérieur.',
        ],
      },
      {
        title: 'Contenus et marques',
        paragraphs: [
          'Les textes, visuels et éléments propres à Piza-House appartiennent à l’éditeur, sauf mention contraire.',
          'Les extraits musicaux sont fournis par Deezer. Les titres, artistes, films, séries et marques cités appartiennent à leurs ayants droit et sont mentionnés à titre d’information pour le jeu.',
        ],
      },
      {
        title: 'Responsabilité',
        paragraphs: [
          'L’éditeur fait de son mieux pour garder le jeu disponible et correct, sans garantie d’absence d’interruption ou d’erreur. Les scores et parties peuvent être affectés par une maintenance ou un incident technique.',
        ],
      },
    ],
  },
  conditions: {
    title: 'Conditions d’utilisation',
    intro: `Version du ${LEGAL_DATE_LABEL}. En créant un compte, tu acceptes ces conditions simples. Les invités peuvent jouer sans compte.`,
    sections: [
      {
        title: 'Compte et invités',
        paragraphs: [
          'Un compte sert à garder ton profil, tes étoiles, tes badges et ta progression. Il est personnel : protège ton mot de passe et ne le partage pas.',
          'Les nouveaux comptes doivent vérifier leur adresse e-mail avant la première session. Les comptes déjà créés avant cette règle restent validés automatiquement.',
          'Le jeu en invité reste possible sans compte, sans sauvegarde de progression.',
        ],
      },
      {
        title: 'Comportement dans le jeu',
        paragraphs: [
          'Choisis un prénom ou un pseudo correct. Pas d’usurpation d’identité, pas de propos insultants ou discriminatoires, pas de triche technique, pas de tentative d’accès aux comptes ou aux données des autres.',
          'L’administrateur peut corriger un pseudo, suspendre ou supprimer un compte en cas d’abus, de triche ou de risque pour le service.',
        ],
      },
      {
        title: 'Étoiles, badges et boutique',
        paragraphs: [
          'Les étoiles, niveaux, badges, jokers et objets cosmétiques sont uniquement des éléments de jeu. Ils n’ont aucune valeur monétaire, ne sont ni vendus, ni remboursables, ni échangeables contre de l’argent ou des biens.',
        ],
      },
      {
        title: 'Disponibilité',
        paragraphs: [
          'Piza-House est fourni gratuitement, en l’état. Le service peut être interrompu pour maintenance, mise à jour ou incident. Une partie ou des scores peuvent exceptionnellement être perdus ou réinitialisés.',
        ],
      },
      {
        title: 'Enfants',
        paragraphs: [
          'Les enfants jouent sous la responsabilité de leurs parents ou représentants légaux, qui veillent au compte, au pseudo et aux échanges éventuels.',
        ],
      },
      {
        title: 'Évolution des conditions',
        paragraphs: [
          'Ces conditions peuvent évoluer avec l’application. La version datée affichée dans Piza-House fait foi pour l’usage du service.',
        ],
      },
    ],
  },
  confidentialite: {
    title: 'Confidentialité',
    intro: `Version du ${LEGAL_DATE_LABEL}. Piza-House ne vend pas de données, n’affiche pas de publicité et ne fait pas de suivi publicitaire.`,
    sections: [
      {
        title: 'Données utilisées',
        paragraphs: [
          'Pour un compte : prénom ou pseudo, adresse e-mail, mot de passe uniquement sous forme hachée et jamais lisible, scores, étoiles, badges, inventaire, réglages et progression.',
          'Pour le fonctionnement et la sécurité : journaux techniques limités, dates de connexion ou d’envoi d’e-mails de compte, et informations nécessaires aux parties en cours.',
          'Pour le contact : prénom, adresse e-mail de réponse et message envoyé depuis le module « Nous contacter ».',
        ],
      },
      {
        title: 'Pourquoi ces données',
        paragraphs: [
          'Elles servent à faire fonctionner le jeu, garder la progression, vérifier une adresse e-mail, réinitialiser un mot de passe, répondre à une demande de contact et protéger le service contre les abus.',
        ],
      },
      {
        title: 'Services tiers',
        paragraphs: [
          'Deezer fournit les extraits musicaux. Gmail transporte les e-mails de vérification, de mot de passe oublié et de contact depuis l’adresse dédiée de Piza-House.',
          'Des fournisseurs d’intelligence artificielle peuvent générer des commentaires de partie uniquement lorsque l’administrateur active cette fonction. Aucune donnée n’est vendue à des annonceurs.',
        ],
      },
      {
        title: 'Stockage sur l’appareil',
        paragraphs: [
          'L’application conserve localement sur ton appareil la session, certaines préférences, le pseudo invité et, si besoin, la reprise d’une partie. Ce stockage sert au fonctionnement du jeu, pas à la publicité.',
        ],
      },
      {
        title: 'Conservation et tes droits',
        paragraphs: [
          'Les données du compte sont conservées tant que le compte existe. Tu peux demander l’accès, la correction ou la suppression de ton compte et de tes données via le module « Nous contacter » ou à l’adresse dédiée.',
          'La demande est traitée dans un délai raisonnable. Certaines informations techniques peuvent être conservées brièvement si elles sont nécessaires à la sécurité ou au bon fonctionnement.',
        ],
      },
      {
        title: 'Sécurité',
        paragraphs: [
          'Les mots de passe sont hachés, les liens de vérification et de réinitialisation sont temporaires et à usage unique, et les actions sensibles sont protégées côté serveur. Aucun système n’est parfait : choisis un mot de passe que tu n’utilises pas ailleurs.',
        ],
      },
    ],
  },
};
