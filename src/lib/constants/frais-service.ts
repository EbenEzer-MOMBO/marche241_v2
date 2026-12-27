/**
 * Frais de service Marché 241 ajoutés au paiement de l'acheteur.
 *
 * Le taux est la marge personnalisée du vendeur, en % entier (10 à 50, 10 par défaut),
 * renvoyée par l'API dans `boutique.taux_marge` et figée sur chaque commande
 * (`commande.taux_marge`). Doit rester aligné sur `src/lib/marge/marge.ts` de l'API,
 * utilisé par verifierMontantTransaction (paiement.controller.ts).
 */
export const TAUX_MARGE_DEFAUT = 10;
const TAUX_MARGE_MIN = 10;
const TAUX_MARGE_MAX = 50;

/** Taux exploitable : entier dans les bornes, sinon le taux par défaut (valeur absente ou invalide). */
export const normaliserTauxMarge = (taux: unknown): number => {
  const valeur = typeof taux === 'string' ? Number(taux) : taux;
  if (typeof valeur !== 'number' || !Number.isInteger(valeur)) return TAUX_MARGE_DEFAUT;
  if (valeur < TAUX_MARGE_MIN || valeur > TAUX_MARGE_MAX) return TAUX_MARGE_DEFAUT;
  return valeur;
};

/** Frais de service sur un montant vendeur (arrondi comme côté serveur). */
export const fraisService = (montant: number, taux: number): number =>
  Math.round((montant * taux) / 100);

/** Marge maximale par billet d'événement au taux standard (atteinte à partir de 100 000 FCFA). */
export const PLAFOND_MARGE_BILLET = 10_000;

/** Frais de service d'un billet : plafonnés au taux standard, jamais pour une marge personnalisée. */
export const fraisServiceBillet = (prix: number, taux: number): number =>
  taux === TAUX_MARGE_DEFAUT
    ? Math.min(fraisService(prix, taux), PLAFOND_MARGE_BILLET)
    : fraisService(prix, taux);

/**
 * Frais de service d'un panier de billets. Sans billet plafonné, le calcul porte sur le total,
 * comme pour les autres commandes (cf. margePlafonneeBillets côté API).
 */
export const fraisServiceBillets = (
  billets: Array<{ prix: number; quantite: number }>,
  taux: number
): number =>
  billets.some(({ prix }) => fraisServiceBillet(prix, taux) < fraisService(prix, taux))
    ? billets.reduce((total, { prix, quantite }) => total + fraisServiceBillet(prix, taux) * quantite, 0)
    : fraisService(billets.reduce((total, { prix, quantite }) => total + prix * quantite, 0), taux);

/** Montant payé par l'acheteur pour un prix vendeur donné. */
export const prixAvecFraisService = (montant: number, taux: number): number =>
  montant + fraisService(montant, taux);

/**
 * Montant revenant au vendeur à partir d'un montant encaissé (frais de service inclus).
 * Quand un billet atteint le plafond, la marge en FCFA figée sur la commande est répartie au prorata
 * de l'encaissement, pour ne compter qu'une fois si la commande est payée en plusieurs transactions.
 */
export const montantNetVendeur = (
  montantBrut: number,
  taux: number,
  commande?: { marge_plafonnee?: number | null; total?: number } | null
): number => {
  const marge = Number(commande?.marge_plafonnee) || 0;
  const total = Number(commande?.total) || 0;

  return marge > 0 && total > 0
    ? Math.round((montantBrut * total) / (total + marge))
    : Math.round((montantBrut * 100) / (100 + taux));
};
