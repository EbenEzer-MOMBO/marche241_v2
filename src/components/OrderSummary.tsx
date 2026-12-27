'use client';

import { useState, useRef, useEffect, useMemo } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Script from 'next/script';
import Image from 'next/image';
import { formatPrice } from '@/lib/utils';
import { getPrixUnitairePanier, getSousTotalLignePanier } from '@/lib/utils/panier-pricing';
import { BoutiqueConfig } from '@/lib/boutiques';
import { usePanier } from '@/hooks/usePanier';
import { useMoovDisponible } from '@/hooks/useMoovDisponible';
import { useToast } from '@/hooks/useToast';
import { creerCommande, CreerCommandeData } from '@/lib/services/commandes';
import { getBoutiqueById } from '@/lib/services/boutiques';
import { getCommunesActives } from '@/lib/services/communes';
import { formatDureeLivraison } from '@/lib/utils/delai-livraison';
import { isEvenementProduct, MESSAGE_MIX_PANIER } from '@/lib/utils/product-sales-kind';
import {
  erreursFichesParticipants,
  infosParticipantsDepuisProduit,
  ParticipantBilletSaisie,
  participantsDepuisVariants,
} from '@/lib/utils/infos-participants';
import { FicheParticipantASaisir, ParticipantInfosModal } from '@/components/tickets/ParticipantInfosModal';
import { initierPaiementMobile, initierPaiementVisa, verifierPaiementEnBoucle, type PaiementMobileData } from '@/lib/services/paiements';
import { creerTransaction, type CreerTransactionData } from '@/lib/services/transactions';
import { checkWhatsAppNumber } from '@/lib/services/whatsapp';
import PhoneNumberInput, { estNumeroTelephoneValide } from '@/components/ui/PhoneNumberInput';
import PaymentProgressBar from '@/components/ui/PaymentProgressBar';
import PaymentCountdown from '@/components/ui/PaymentCountdown';
import { ToastContainer } from '@/components/ui/Toast';
import { normalizeMsisdnInput, validateMsisdn, msisdnPlaceholder, type MobileMoneyOperator } from '@/lib/utils/mobileMoneyMsisdn';
import type { PersonnalisationSelectionPanier } from '@/lib/types/personnalisations';
import { fraisService, fraisServiceBillets, normaliserTauxMarge } from '@/lib/constants/frais-service';
import { Trash, Check, Minus, Plus, CheckCircle } from '@phosphor-icons/react';

const fieldClass =
  'h-11 w-full rounded-[9px] border border-[#e0ded9] px-3 text-sm focus:outline-none focus:border-[var(--color-shop-primary)] focus:ring-1 focus:ring-[var(--color-shop-primary)]';

interface OrderSummaryProps {
  boutiqueConfig: BoutiqueConfig;
  boutiqueId: number;
  boutiqueTelephone?: string;
  boutiqueData: any; // Données complètes de la boutique
}

type PaymentMethod = 'moov' | 'airtel' | 'visa' | null;

const PAYMENT_METHOD_OPTIONS: Array<{
  id: Exclude<PaymentMethod, null>;
  label: string;
  subtitle?: string;
  src: string;
  alt: string;
}> = [
  { id: 'moov', label: 'Moov Money', src: '/moov_money.png', alt: 'Moov Money' },
  { id: 'airtel', label: 'Airtel Money', src: '/airtel_money.png', alt: 'Airtel Money' },
  { id: 'visa', label: 'Carte bancaire', subtitle: 'Visa, Mastercard', src: '/visa.png', alt: 'Visa Mastercard' },
];

interface DeliveryAddress {
  fullName: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  district: string;
  additionalInfo: string;
}

interface Commune {
  id: number;
  boutique_id: number;
  nom_commune: string;
  delimitation?: string | null;
  tarif_livraison: number;
  delai_livraison_min: number;
  delai_livraison_max: number;
  est_active: boolean;
  date_creation: string;
  date_modification: string;
}

// Fonction utilitaire pour formater les variants en string lisible
const formatVariantsString = (variants_selectionnes: any): string | undefined => {
  if (!variants_selectionnes) return undefined;
  
  // Si on a un objet variant avec un nom, l'utiliser directement
  if (variants_selectionnes.variant?.nom) {
    return variants_selectionnes.variant.nom;
  }
  
  // Sinon, construire à partir des autres propriétés (exclure 'variant')
  const entries = Object.entries(variants_selectionnes)
    .filter(([key]) => key !== 'variant')
    .map(([key, value]) => {
      // Ne pas afficher les objets complexes
      if (typeof value === 'object' && value !== null) {
        return null;
      }
      return `${key}: ${value}`;
    })
    .filter(Boolean);
  
  return entries.length > 0 ? entries.join(', ') : undefined;
};

// Les fiches voyagent dans `participants` ; la copie gardée dans le panier n'est pas renvoyée
function variantsSansParticipants<T>(variants: T): T {
  if (!variants || typeof variants !== 'object' || !('participants' in variants)) return variants;
  const reste: Record<string, unknown> = { ...(variants as Record<string, unknown>) };
  delete reste.participants;
  return reste as T;
}

function fichesDepuisPanier(panier: Array<{
  id: number;
  produit_id: number;
  quantite: number;
  variants_selectionnes: { variant?: { nom?: string } } | null;
  produit: { nom?: string; variants?: unknown };
}>): FicheParticipantASaisir[] {
  const fiches: FicheParticipantASaisir[] = [];
  for (const item of panier) {
    const config = infosParticipantsDepuisProduit(item.produit);
    if (!config.actif) continue;
    const typeBillet = item.variants_selectionnes?.variant?.nom || 'Billet';
    for (let i = 0; i < item.quantite; i += 1) {
      fiches.push({
        cle: `${item.id}-${i}`,
        produitId: item.produit_id,
        titre: `Billet ${fiches.length + 1} — ${typeBillet}`,
        champs: config.champs,
      });
    }
  }
  return fiches;
}


export function OrderSummary({ boutiqueConfig, boutiqueId, boutiqueTelephone, boutiqueData }: OrderSummaryProps) {
  const params = useParams();
  const searchParams = useSearchParams();
  const boutiqueSlug = params.boutique as string;
  const isAchatDirect = searchParams.get('direct') === '1';

  const [selectedPayment, setSelectedPayment] = useState<PaymentMethod>(null);
  const [paymentPhone, setPaymentPhone] = useState('');
  const [paymentPhoneError, setPaymentPhoneError] = useState('');

  // États pour Cloudflare Turnstile
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const turnstileContainerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);

  // Récupération de la restriction des modes de paiement :
  // - complet_uniquement : paiement complet obligatoire en ligne.
  // - livraison_uniquement : paiement des frais de livraison uniquement en ligne.
  // - les_deux : l'utilisateur peut choisir entre les deux.
  // - acompte_50 : acompte de 50% obligatoire en ligne, solde en espèces à la livraison.
  const paymentRestrictionMode = boutiqueData?.payment_restriction_mode || 'les_deux';
  // Marge du vendeur (jamais affichée à l'acheteur : seule la mention « Frais de service » l'est).
  // En état : relue avant la création de la commande, car l'admin peut la modifier à tout moment.
  const [tauxMarge, setTauxMarge] = useState(() => normaliserTauxMarge(boutiqueData?.taux_marge));
  useEffect(() => {
    setTauxMarge(normaliserTauxMarge(boutiqueData?.taux_marge));
  }, [boutiqueData?.taux_marge]);
  const boutiqueAcompte50 = paymentRestrictionMode === 'acompte_50';
  const [payOnDelivery, setPayOnDelivery] = useState(() => {
    if (paymentRestrictionMode === 'livraison_uniquement') return true;
    return false;
  });

  const [communes, setCommunes] = useState<Commune[]>([]);
  const [communesLoading, setCommunesLoading] = useState(true);
  const [deliveryAddress, setDeliveryAddress] = useState<DeliveryAddress>({
    fullName: '',
    phone: '',
    email: '',
    address: '',
    city: '',
    district: '',
    additionalInfo: ''
  });

  // États pour la vérification WhatsApp
  const [isPhoneValid, setIsPhoneValid] = useState(false);
  const [isCheckingWhatsApp, setIsCheckingWhatsApp] = useState(false);
  const [whatsAppError, setWhatsAppError] = useState<string | null>(null);
  const [whatsAppExists, setWhatsAppExists] = useState<boolean | null>(null);

  // Utilisation du hook panier pour récupérer les vraies données avec isolation par boutique
  const { panier, totalItems, totalPrix, loading, supprimerItem, viderLePanier, mettreAJourQuantite } = usePanier(boutiqueId);
  const isEventOnlyCart =
    panier.length > 0 && panier.every((item) => isEvenementProduct(item.produit));
  const isMixedCart =
    panier.some((item) => isEvenementProduct(item.produit)) &&
    panier.some((item) => !isEvenementProduct(item.produit));
  const isAcompte50 = boutiqueAcompte50 && !isEventOnlyCart;

  const buildConfirmationQuery = (numeroCommande: string, type: string) => {
    const query = new URLSearchParams({ commande: numeroCommande, type });
    if (isEventOnlyCart) {
      query.set('evenement', '1');
    }
    return query.toString();
  };
  const [itemsToDelete, setItemsToDelete] = useState<Set<number>>(new Set());
  const [showDeliveryNotes, setShowDeliveryNotes] = useState(false);
  const [showParticipantsModal, setShowParticipantsModal] = useState(false);
  const [fichesParticipants, setFichesParticipants] = useState<Record<string, ParticipantBilletSaisie>>({});
  const [erreursParticipants, setErreursParticipants] = useState<Record<string, string>>({});
  const listeFichesParticipants = useMemo(() => fichesDepuisPanier(panier), [panier]);
  // Fiches saisies sur la page produit (stockées dans le panier), complétées par les modifications au checkout
  const valeursFichesParticipants = useMemo(() => {
    const depuisPanier: Record<string, ParticipantBilletSaisie> = {};
    for (const item of panier) {
      participantsDepuisVariants(item.variants_selectionnes).forEach((fiche, i) => {
        depuisPanier[`${item.id}-${i}`] = fiche;
      });
    }
    return { ...depuisPanier, ...fichesParticipants };
  }, [panier, fichesParticipants]);

  const handleDeleteClick = (itemId: number) => {
    if (itemsToDelete.has(itemId)) {
      supprimerItem(itemId);
      setItemsToDelete(prev => {
        const next = new Set(prev);
        next.delete(itemId);
        return next;
      });
    } else {
      setItemsToDelete(prev => new Set(prev).add(itemId));
      setTimeout(() => {
        setItemsToDelete(prev => {
          const next = new Set(prev);
          next.delete(itemId);
          return next;
        });
      }, 3000);
    }
  };
  const { success, error, toasts, removeToast } = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showProgressBar, setShowProgressBar] = useState(false);
  const [showCountdown, setShowCountdown] = useState(false);
  const [currentBillId, setCurrentBillId] = useState<string>('');
  const [cancelSignal] = useState<{ cancelled: boolean }>({ cancelled: false });

  // Charger les communes au montage du composant
  useEffect(() => {
    const loadCommunes = async () => {
      try {
        setCommunesLoading(true);
        const communesData = await getCommunesActives(boutiqueId);
        setCommunes(communesData);
      } catch (error) {
        console.error('Erreur lors du chargement des communes:', error);
      } finally {
        setCommunesLoading(false);
      }
    };

    if (isEventOnlyCart) {
      setCommunesLoading(false);
      return;
    }

    loadCommunes();
  }, [boutiqueId, isEventOnlyCart]);

  // Initialiser le widget Cloudflare Turnstile de façon robuste
  useEffect(() => {
    const interval = setInterval(() => {
      if (
        typeof window !== 'undefined' &&
        (window as any).turnstile &&
        turnstileContainerRef.current &&
        !widgetIdRef.current
      ) {
        clearInterval(interval);
        try {
          const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
          if (siteKey) {
            widgetIdRef.current = (window as any).turnstile.render(turnstileContainerRef.current, {
              sitekey: siteKey,
              callback: (token: string) => {
                console.log('[Turnstile] Jeton généré avec succès');
                setTurnstileToken(token);
              },
              'expired-callback': () => {
                console.log('[Turnstile] Jeton expiré');
                setTurnstileToken(null);
              },
              'error-callback': () => {
                console.error('[Turnstile] Erreur de validation');
                setTurnstileToken(null);
              }
            });
          }
        } catch (e) {
          console.error('Erreur lors du rendu de Turnstile:', e);
        }
      }
    }, 500);

    return () => {
      clearInterval(interval);
      if (widgetIdRef.current && typeof window !== 'undefined' && (window as any).turnstile) {
        try {
          (window as any).turnstile.remove(widgetIdRef.current);
          widgetIdRef.current = null;
        } catch (e) {}
      }
    };
  }, []);

  // Vérifier le numéro WhatsApp quand il est valide (information seulement, ne bloque pas la commande)
  useEffect(() => {
    // Numéro modifié entre-temps : la réponse en cours ne le concerne plus
    let perime = false;

    const verifyWhatsApp = async () => {
      if (isPhoneValid && deliveryAddress.phone) {
        setIsCheckingWhatsApp(true);
        setWhatsAppError(null);
        setWhatsAppExists(null);

        try {
          const result = await checkWhatsAppNumber(deliveryAddress.phone);
          if (!perime) setWhatsAppExists(result.existsWhatsapp);
        } catch (error) {
          // Vérification indisponible : on ne conclut rien sur le numéro
          if (!perime) setWhatsAppError('Vérification WhatsApp indisponible. Vous pouvez continuer.');
        } finally {
          if (!perime) setIsCheckingWhatsApp(false);
        }
      } else {
        setWhatsAppExists(null);
        setWhatsAppError(null);
      }
    };

    // Debounce pour éviter trop de requêtes
    const timer = setTimeout(() => {
      verifyWhatsApp();
    }, 500);

    return () => {
      perime = true;
      clearTimeout(timer);
    };
  }, [deliveryAddress.phone, isPhoneValid]);

  const subtotal = Number(totalPrix) || 0;

  // Calcul des frais de livraison basé sur la commune sélectionnée
  const getDeliveryFee = () => {
    if (!deliveryAddress.city) return 0;

    // Trouver la commune sélectionnée dans la liste
    const selectedCommune = communes.find(commune => commune.nom_commune === deliveryAddress.city);
    return selectedCommune ? Number(selectedCommune.tarif_livraison) || 0 : 0;
  };

  const deliveryFee = isEventOnlyCart ? 0 : getDeliveryFee();

  // Synchronisation de payOnDelivery en fonction des restrictions et des frais de livraison
  useEffect(() => {
    if (isEventOnlyCart) {
      setPayOnDelivery(false);
      return;
    }
    if (paymentRestrictionMode === 'livraison_uniquement') {
      // Tant qu'aucune commune n'est choisie, on reste en « livraison uniquement » (0 FCFA
      // maintenant) pour que le client comprenne d'emblée ce qu'il paiera.
      // Livraison gratuite sur la commune choisie : pas de frais à payer en ligne → paiement complet.
      setPayOnDelivery(!deliveryAddress.city || deliveryFee > 0);
    } else if (paymentRestrictionMode === 'complet_uniquement' || isAcompte50) {
      setPayOnDelivery(false);
    } else if (deliveryFee === 0) {
      setPayOnDelivery(false);
    }
  }, [isEventOnlyCart, paymentRestrictionMode, isAcompte50, deliveryFee, deliveryAddress.city]);

  // Calcul de l'acompte (mode acompte_50) : 50% du total (sous-total + livraison), + frais de
  // service (marge du vendeur) sur cette moitié. Formule identique à verifierMontantTransaction côté serveur
  // (paiement.controller.ts) — ne pas modifier l'une sans l'autre.
  const ACOMPTE_POURCENTAGE = 0.50;
  const getAcompteMontant = () => Math.round((subtotal + deliveryFee) * ACOMPTE_POURCENTAGE);
  const getAcompteTransactionFee = () => fraisService(getAcompteMontant(), tauxMarge);
  const getAcompteTotalToPay = () => getAcompteMontant() + getAcompteTransactionFee();
  const getAcompteRestant = () => Math.max(0, subtotal + deliveryFee - getAcompteMontant());

  // L'API reconnaît un billet à `variants.type` seul : ne plafonner que dans ce cas, pour que le
  // montant payé corresponde toujours à celui qu'elle attend
  const isTicketOnlyCart =
    panier.length > 0 && panier.every((item) => item.produit.variants?.type === 'evenement');

  // Frais de service sur la totalité de la commande (marge plafonnée par billet pour un événement)
  const getFullTransactionFee = () =>
    isTicketOnlyCart
      ? fraisServiceBillets(
          panier.map((item) => ({ prix: getPrixUnitairePanier(item), quantite: item.quantite })),
          tauxMarge
        )
      : fraisService(subtotal + deliveryFee, tauxMarge);

  // Calcul des frais de service (taux de marge du vendeur)
  const getTransactionFee = () => {
    if (isAcompte50) {
      return getAcompteTransactionFee();
    }

    if (payOnDelivery) {
      // Pour paiement à la livraison : frais de service seulement sur les frais de livraison
      return fraisService(deliveryFee, tauxMarge);
    } else {
      // Pour paiement normal : frais de service sur le total (sous-total + livraison)
      return getFullTransactionFee();
    }
  };

  // Les frais de transaction sont calculés dynamiquement

  // Calcul du total selon le mode de paiement
  const getTotalToPay = () => {
    if (isAcompte50) {
      return getAcompteTotalToPay();
    }
    const total = payOnDelivery
      ? deliveryFee + getTransactionFee()
      : subtotal + deliveryFee + getTransactionFee();
    return Math.round(total);
  };

  const totalToPay = getTotalToPay();
  const remainingAmount = isAcompte50 ? getAcompteRestant() : (payOnDelivery ? subtotal : 0);

  // Vérification si toutes les conditions sont remplies pour activer le bouton
  const isFormValid = () => {
    if (isMixedCart) {
      return false;
    }

    const isContactComplete = deliveryAddress.fullName.trim() !== '' &&
      deliveryAddress.phone.trim() !== '';
    const isAddressComplete = isEventOnlyCart
      ? isContactComplete
      : isContactComplete &&
        deliveryAddress.address.trim() !== '' &&
        deliveryAddress.city.trim() !== '';

    const isContactPhoneValid = estNumeroTelephoneValide(deliveryAddress.phone);
    const isPaymentSelected = selectedPayment !== null;
    const isPaymentPhoneValid = selectedPayment === 'visa' || (
      paymentPhone.length === 9 &&
      paymentPhoneError === '' &&
      selectedPayment !== null
    );
    const isCommuneSelected = isEventOnlyCart || deliveryAddress.city.trim() !== '';
    const isTurnstileValid = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
      ? turnstileToken !== null
      : true;

    return isAddressComplete && isContactPhoneValid && isPaymentSelected && isPaymentPhoneValid && isCommuneSelected && isTurnstileValid;
  };

  // Génère le message approprié pour le bouton selon l'état de validation
  const getButtonMessage = () => {
    if (isMixedCart) {
      return 'Retirez les articles incompatibles';
    }
    if (!deliveryAddress.fullName || !deliveryAddress.phone) {
      return isEventOnlyCart ? 'Renseignez votre nom et WhatsApp' : 'Complétez votre adresse de livraison';
    }
    if (!isEventOnlyCart && !deliveryAddress.address) {
      return 'Complétez votre adresse de livraison';
    }
    if (!estNumeroTelephoneValide(deliveryAddress.phone)) {
      return 'Numéro WhatsApp incomplet';
    }
    if (!isEventOnlyCart && !deliveryAddress.city) {
      return 'Sélectionnez une commune pour continuer';
    }
    if (!selectedPayment) {
      return 'Sélectionnez un mode de paiement';
    }
    if (selectedPayment !== 'visa' && (!paymentPhone || paymentPhoneError)) {
      return 'Saisissez un numéro de paiement valide';
    }
    if (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && !turnstileToken) {
      return 'Validation de sécurité requise';
    }

    if (isAcompte50) {
      return `Payer l'acompte (${formatPrice(totalToPay)})`;
    }
    if (payOnDelivery) {
      return `Payer les frais (${formatPrice(totalToPay)})`;
    }
    return `Confirmer et payer ${formatPrice(totalToPay)}`;
  };

  const handleAddressChange = (field: keyof DeliveryAddress, value: string) => {
    setDeliveryAddress(prev => ({ ...prev, [field]: value }));

    // Si on change de commune, vérifier si les frais sont gratuits
    if (field === 'city') {
      const selectedCommune = communes.find(commune => commune.nom_commune === value);
      if (selectedCommune) {
        if (selectedCommune.tarif_livraison === 0) {
          // Désactiver le paiement à la livraison si la livraison est gratuite
          setPayOnDelivery(false);
        } else if (paymentRestrictionMode === 'livraison_uniquement') {
          // Si mode livraison uniquement, forcer le paiement à la livraison
          setPayOnDelivery(true);
        } else if (paymentRestrictionMode === 'complet_uniquement' || isAcompte50) {
          // Si mode complet uniquement ou acompte 50%, désactiver le paiement à la livraison
          setPayOnDelivery(false);
        }
      }
    }
  };

  const { moovDisponible, actualiserMoov } = useMoovDisponible();
  const messageMoovCoupe = 'Moov Money est momentanément indisponible. Choisissez Airtel Money ou la carte bancaire.';

  // Moov coupé alors qu'il était sélectionné : on retire la sélection
  useEffect(() => {
    if (!moovDisponible && selectedPayment === 'moov') {
      setSelectedPayment(null);
      setPaymentPhone('');
      setPaymentPhoneError('');
    }
  }, [moovDisponible, selectedPayment]);

  const handlePaymentChange = (payment: PaymentMethod) => {
    setSelectedPayment(payment);
    // Réinitialiser le numéro de téléphone et l'erreur quand on change de mode de paiement
    setPaymentPhone('');
    setPaymentPhoneError('');
  };

  const getPhonePlaceholder = () => {
    if (selectedPayment === 'moov' || selectedPayment === 'airtel') {
      return msisdnPlaceholder(selectedPayment as MobileMoneyOperator);
    }
    return '';
  };

  const handlePaymentPhoneChange = (value: string) => {
    const cleanValue = normalizeMsisdnInput(value);
    setPaymentPhone(cleanValue);

    if (selectedPayment === 'moov' || selectedPayment === 'airtel') {
      setPaymentPhoneError(validateMsisdn(cleanValue, selectedPayment));
    }
  };

  const handleConfirmParticipants = () => {
    const erreurs = erreursFichesParticipants(listeFichesParticipants, valeursFichesParticipants);
    setErreursParticipants(erreurs);
    if (Object.keys(erreurs).length > 0) {
      return;
    }
    setShowParticipantsModal(false);
    void handleSubmitOrder(true);
  };

  const handleSubmitOrder = async (participantsOk = false) => {
    // Double vérification de sécurité (normalement le bouton est déjà désactivé)
    if (!isFormValid()) {
      error('Veuillez compléter toutes les informations requises');
      return;
    }

    if (panier.length === 0) {
      error('Votre panier est vide');
      return;
    }

    if (isMixedCart) {
      error(MESSAGE_MIX_PANIER);
      return;
    }

    // Vérifier qu'un mode de paiement est sélectionné
    if (!selectedPayment) {
      error('Veuillez sélectionner un mode de paiement');
      return;
    }

    const fichesIncompletes =
      Object.keys(erreursFichesParticipants(listeFichesParticipants, valeursFichesParticipants)).length > 0;
    if (listeFichesParticipants.length > 0 && !participantsOk && fichesIncompletes) {
      setFichesParticipants((prev) => {
        const next = { ...prev };
        const premiere = listeFichesParticipants[0];
        if (premiere && !valeursFichesParticipants[premiere.cle]) {
          next[premiere.cle] = {
            nom_complet: deliveryAddress.fullName,
            telephone: deliveryAddress.phone,
            email: deliveryAddress.email,
          };
        }
        return next;
      });
      setShowParticipantsModal(true);
      return;
    }

    setIsSubmitting(true);

    // Réinitialiser le signal d'annulation
    cancelSignal.cancelled = false;

    try {
      // Étape 1: Créer la commande
      const commandeData: CreerCommandeData = {
        boutique_id: panier[0].boutique_id,
        client_nom: deliveryAddress.fullName,
        client_telephone: deliveryAddress.phone,
        client_email: isEventOnlyCart ? deliveryAddress.email.trim() || undefined : undefined,
        client_adresse: isEventOnlyCart ? '' : deliveryAddress.address,
        client_ville: isEventOnlyCart ? '' : deliveryAddress.city,
        client_commune: isEventOnlyCart ? '' : deliveryAddress.city,
        client_instructions: isEventOnlyCart ? '' : deliveryAddress.additionalInfo,
        frais_livraison: isEventOnlyCart ? 0 : deliveryFee,
        taxes: getTransactionFee(),
        remise: 0,
        articles: panier.map(item => {
          const config = infosParticipantsDepuisProduit(item.produit);
          const participants = config.actif
            ? Array.from({ length: item.quantite }, (_, i) => valeursFichesParticipants[`${item.id}-${i}`] || {})
            : undefined;
          return {
          produit_id: item.produit_id,
          quantite: item.quantite,
          prix_unitaire: getPrixUnitairePanier(item),
          nom_produit: item.produit.nom,
          description: item.produit.description_courte || item.produit.nom,
          variants_selectionnes: variantsSansParticipants(item.variants_selectionnes),
          participants,
          };
        })
      };



      // Le serveur fige la marge du vendeur sur la commande et vérifie le paiement avec ce taux.
      // La relire avant de créer la commande évite une commande orpheline si elle a changé
      // depuis le chargement de la page : le montant affiché est alors mis à jour et l'achat suspendu.
      // En cas d'échec de la lecture, on poursuit : le contrôle après création reste en place.
      const boutiqueActuelle = await getBoutiqueById(boutiqueId).catch(() => null);
      if (boutiqueActuelle) {
        const tauxActuel = normaliserTauxMarge(boutiqueActuelle.taux_marge);
        if (tauxActuel !== tauxMarge) {
          setTauxMarge(tauxActuel);
          error('Les frais de service ont été mis à jour. Vérifiez le nouveau montant, puis validez de nouveau.');
          setIsSubmitting(false);
          return;
        }
      }

      // Relire avant de créer la commande : évite une commande orpheline si Moov vient d'être coupé
      if (selectedPayment === 'moov' && !(await actualiserMoov())) {
        error(messageMoovCoupe);
        setIsSubmitting(false);
        return;
      }

      const commande = await creerCommande(commandeData, turnstileToken || undefined).finally(() => {
        // Le jeton captcha ne sert qu'une fois : en redemander un, sinon tout nouvel essai est refusé
        if (widgetIdRef.current) {
          (window as any).turnstile?.reset(widgetIdRef.current);
          setTurnstileToken(null);
        }
      });

      console.log('Données de la commande:', commandeData);

      console.log('Réponse complète de la commande:', commande);

      // Course résiduelle : le taux a changé entre la relecture et la création
      if (
        commande.commande.taux_marge !== undefined &&
        normaliserTauxMarge(commande.commande.taux_marge) !== tauxMarge
      ) {
        setTauxMarge(normaliserTauxMarge(commande.commande.taux_marge));
        error('Les frais de service ont été mis à jour. Vérifiez le nouveau montant, puis validez de nouveau.');
        setIsSubmitting(false);
        return;
      }

      success('Commande créée avec succès !', 'Succès', 3000);

      const typePaiementTransaction = isEventOnlyCart
        ? 'paiement_complet'
        : isAcompte50
          ? 'acompte'
          : (payOnDelivery ? 'frais_livraison' : 'paiement_complet');
      const confirmationType = (!isEventOnlyCart && (payOnDelivery || isAcompte50)) ? 'partiel' : 'complet';

      if (selectedPayment === 'visa') {
        setShowProgressBar(true);

        const digits = deliveryAddress.phone.replace(/\D/g, '');
        const visaMsisdn = digits.length >= 8 && digits.length <= 15
          ? (digits.startsWith('241') ? `+${digits}` : digits)
          : undefined;

        const transactionVisaData: CreerTransactionData = {
          reference_transaction: commande.commande.numero_commande,
          commande_id: commande.commande.id,
          montant: totalToPay,
          methode_paiement: 'carte_bancaire',
          type_paiement: typePaiementTransaction,
          numero_telephone: visaMsisdn,
          note: `${isAcompte50 ? 'Acompte 50%' : (payOnDelivery ? 'Paiement des frais de livraison' : 'Paiement complet')} - Commande ${commande.commande.numero_commande}`
        };

        try {
          const transactionVisa = await creerTransaction(transactionVisaData);
          if (!transactionVisa.transaction?.id) {
            setShowProgressBar(false);
            error('Erreur lors de la création de la transaction.');
            setIsSubmitting(false);
            return;
          }

          const returnUrl = `${window.location.origin}/${boutiqueSlug}/confirmation?${buildConfirmationQuery(commande.commande.numero_commande, confirmationType)}`;

          const paiementVisa = await initierPaiementVisa({
            transaction_id: transactionVisa.transaction.id,
            return_url: returnUrl,
            msisdn: visaMsisdn,
            lastname: deliveryAddress.fullName,
            firstname: deliveryAddress.fullName
          });

          if (paiementVisa.success && paiementVisa.url) {
            window.location.href = paiementVisa.url;
            return;
          }

          setShowProgressBar(false);
          error(paiementVisa.message || 'Erreur lors de l\'initiation du paiement par carte');
          setIsSubmitting(false);
          return;
        } catch (visaError) {
          console.error('Erreur paiement Visa:', visaError);
          setShowProgressBar(false);
          error('Impossible d\'initier le paiement par carte. Veuillez réessayer.');
          setIsSubmitting(false);
          return;
        }
      }

      // Étape 2: Gestion du paiement selon le mode choisi
      if (payOnDelivery && !isEventOnlyCart) {
        // ============================================
        // MODE: Paiement à la livraison (Frais uniquement)
        // ============================================

        // Payer uniquement les frais de livraison + frais de transaction
        const nameParts = deliveryAddress.fullName;
        const paymentSystem = selectedPayment === 'moov' ? 'moovmoney' : 'airtelmoney';

        const paiementData: PaiementMobileData = {
          email: 'ebenezermombo@gmail.com',
          msisdn: paymentPhone,
          amount: totalToPay, // Frais de livraison + frais de transaction
          reference: commande.commande.numero_commande,
          payment_system: paymentSystem,
          description: `Paiement frais de livraison - Commande ${commande.commande.numero_commande}`,
          lastname: nameParts,
          firstname: nameParts
        };

        setShowProgressBar(true);

        const paiement = await initierPaiementMobile(paiementData);

        if (paiement.success) {
          console.log('Paiement frais de livraison initié:', paiement);

          setShowProgressBar(false);
          if (paiement.bill_id) {
            setCurrentBillId(paiement.bill_id);
            setShowCountdown(true);

            // Créer immédiatement la transaction en attente
            const transactionFraisData: CreerTransactionData = {
              reference_transaction: commande.commande.numero_commande,
              commande_id: commande.commande.id,
              montant: totalToPay,
              methode_paiement: selectedPayment === 'moov' ? 'moov_money' : 'airtel_money',
              type_paiement: 'frais_livraison',
              numero_telephone: paymentPhone,
              reference_operateur: paiement.bill_id || '',
              note: 'Paiement des frais de livraison - Commande ' + commande.commande.numero_commande
            };

            try {
              const transactionFrais = await creerTransaction(transactionFraisData);
              console.log('Transaction frais créée:', transactionFrais);
            } catch (err) {
              console.error('Erreur transaction frais:', err);
              error('Erreur lors de la création de la transaction.');
            }

            // Vérifier le paiement des frais
            verifierPaiementEnBoucle(paiement.bill_id, 60000, 5000, cancelSignal)
              .then(async (verificationResult) => {
                console.log('📊 Résultat final de la vérification (frais):', verificationResult);

                if (verificationResult.status === 'paye' || verificationResult.status === 'paid' || verificationResult.status === 'processed') {
                  // Fermer immédiatement le countdown
                  setShowCountdown(false);
                  setIsSubmitting(false);

                  // Afficher un message de succès
                  success(
                    'Paiement confirmé ! Redirection vers la page de confirmation...',
                    'Paiement réussi',
                    2000
                  );

                  await handleSuccessfulPayment('partiel', commande.commande.numero_commande);
                } else if (verificationResult.status === 'echec' || verificationResult.status === 'failed') {
                  error(verificationResult.message || 'Le paiement des frais de livraison a échoué. Veuillez réessayer.');
                  setShowCountdown(false);
                  setIsSubmitting(false);
                } else if (verificationResult.status === 'rembourse' || verificationResult.status === 'refunded') {
                  error('Le paiement a été annulé.');
                  setShowCountdown(false);
                  setIsSubmitting(false);
                } else {
                  // Statut en attente ou timeout
                  error('Le paiement est toujours en attente. Vérifiez votre téléphone ou contactez le support.');
                  setShowCountdown(false);
                  setIsSubmitting(false);
                }
              })
              .catch(verificationError => {
                console.error('Erreur vérification paiement frais:', verificationError);
                // Ne pas afficher d'erreur si l'utilisateur a annulé
                if (!cancelSignal.cancelled) {
                  error('Erreur lors de la vérification du paiement.');
                }
                setShowCountdown(false);
                setIsSubmitting(false);
              });
          }
        } else {
          setShowProgressBar(false);
          error(paiement.message || 'Erreur lors de l\'initiation du paiement des frais');
        }

      } else if (selectedPayment) {
        // ============================================
        // MODE: Paiement complet immédiat (ou acompte 50%)
        // ============================================

        const nameParts = deliveryAddress.fullName;
        const paymentSystem = selectedPayment === 'moov' ? 'moovmoney' : 'airtelmoney';
        const modeLabel = isAcompte50 ? 'Acompte 50%' : 'Paiement complet';

        const paiementData: PaiementMobileData = {
          email: 'ebenezermombo@gmail.com',
          msisdn: paymentPhone,
          amount: totalToPay,
          reference: commande.commande.numero_commande,
          payment_system: paymentSystem,
          description: `${modeLabel} - Commande ${commande.commande.numero_commande}`,
          lastname: nameParts,
          firstname: nameParts
        };

        setShowProgressBar(true);

        const paiement = await initierPaiementMobile(paiementData);

        if (paiement.success) {
          console.log('Paiement complet initié:', paiement);

          setShowProgressBar(false);
          if (paiement.bill_id) {
            setCurrentBillId(paiement.bill_id);
            setShowCountdown(true);

            // Créer immédiatement la transaction en attente
            const transactionCompletData: CreerTransactionData = {
              reference_transaction: commande.commande.numero_commande,
              commande_id: commande.commande.id,
              montant: totalToPay,
              methode_paiement: selectedPayment === 'moov' ? 'moov_money' : 'airtel_money',
              type_paiement: typePaiementTransaction,
              numero_telephone: paymentPhone,
              reference_operateur: paiement.bill_id || '',
              note: `${modeLabel} de la commande - Commande ${commande.commande.numero_commande}`
            };

            try {
              const transactionComplete = await creerTransaction(transactionCompletData);
              console.log('Transaction complète créée:', transactionComplete);
            } catch (err) {
              console.error('Erreur transaction complète:', err);
              error('Erreur lors de la création de la transaction.');
            }

            // Vérifier le paiement complet
            verifierPaiementEnBoucle(paiement.bill_id, 60000, 5000, cancelSignal)
              .then(async (verificationResult) => {
                console.log('📊 Résultat final de la vérification (complet):', verificationResult);

                if (verificationResult.status === 'paye' || verificationResult.status === 'paid' || verificationResult.status === 'processed') {
                  // Fermer immédiatement le countdown
                  setShowCountdown(false);
                  setIsSubmitting(false);

                  // Afficher un message de succès
                  success(
                    'Paiement confirmé ! Redirection vers la page de confirmation...',
                    'Paiement réussi',
                    2000
                  );

                  await handleSuccessfulPayment(confirmationType, commande.commande.numero_commande);
                } else if (verificationResult.status === 'echec' || verificationResult.status === 'failed') {
                  error(verificationResult.message || 'Le paiement a échoué. Veuillez réessayer.');
                  setShowCountdown(false);
                  setIsSubmitting(false);
                } else if (verificationResult.status === 'rembourse' || verificationResult.status === 'refunded') {
                  error('Le paiement a été annulé.');
                  setShowCountdown(false);
                  setIsSubmitting(false);
                } else {
                  // Statut en attente ou timeout
                  error('Le paiement est toujours en attente. Vérifiez votre téléphone ou contactez le support.');
                  setShowCountdown(false);
                  setIsSubmitting(false);
                }
              })
              .catch(verificationError => {
                console.error('Erreur vérification paiement complet:', verificationError);
                // Ne pas afficher d'erreur si l'utilisateur a annulé
                if (!cancelSignal.cancelled) {
                  error('Erreur lors de la vérification du paiement.');
                }
                setShowCountdown(false);
                setIsSubmitting(false);
              });
          }
        } else {
          setShowProgressBar(false);
          error(paiement.message || 'Erreur lors de l\'initiation du paiement');
        }
      }

      console.log('Commande créée:', commande);

    } catch (err) {
      console.error('Erreur lors de la création de la commande:', err);
      // Le push qui échoue est aussi celui qui coupe Moov : le dire au client plutôt qu'un message générique
      const moovCoupe = selectedPayment === 'moov' && !(await actualiserMoov());
      error(moovCoupe ? messageMoovCoupe : 'Erreur lors du processus de commande. Veuillez réessayer.');
      // Ajouter un délai de 3 secondes avant de réinitialiser les états
      setTimeout(() => {
        setIsSubmitting(false);
        setShowProgressBar(false);
        setShowCountdown(false);
      }, 3000);
    }
  };

  // Fonctions de gestion des composants visuels
  const handleProgressComplete = () => {
    // La barre de progression se termine, le paiement devrait être initié
    console.log('Barre de progression terminée');
  };

  const handleCountdownComplete = () => {
    // Le décompte est terminé mais la vérification continue en arrière-plan
    console.log('Décompte terminé - la vérification continue...');
    // Ne pas fermer le décompte ici car la vérification se fait en parallèle
  };

  const handleCancelPayment = () => {
    console.log('🛑 Annulation du paiement demandée');
    // Activer le signal d'annulation pour arrêter la vérification en boucle
    cancelSignal.cancelled = true;

    // Fermer les composants visuels
    setShowCountdown(false);
    setShowProgressBar(false);
    setIsSubmitting(false);

    // Afficher un message d'annulation
    error('Paiement annulé par l\'utilisateur.');
  };

  const handleSuccessfulPayment = async (typePaiement: 'partiel' | 'complet', numeroCommande: string) => {
    const panierVide = await viderLePanier();

    if (!panierVide) {
      console.warn('Le paiement est validé mais le panier n\'a pas pu être vidé.');
    }

    setTimeout(() => {
      window.location.href = `/${boutiqueSlug}/confirmation?${buildConfirmationQuery(numeroCommande, typePaiement)}`;
    }, 2000);
  };

  // --- Valeurs dérivées purement pour l'affichage (aucun impact sur la logique de paiement) ---
  const selectedCommune = communes.find((commune) => commune.nom_commune === deliveryAddress.city);
  const fullTransactionFee = getFullTransactionFee();
  const fullTotal = subtotal + deliveryFee + fullTransactionFee;
  const deliveryOnlyFee = fraisService(deliveryFee, tauxMarge);
  const deliveryOnlyTotal = deliveryFee + deliveryOnlyFee;

  return (
    <div className="w-full">
      {/* Script de Cloudflare Turnstile */}
      {process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && (
        <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer />
      )}

      {/* Container des toasts */}
      <ToastContainer toasts={toasts} onClose={removeToast} />

      {/* Barre de progression pour l'initialisation */}
      {showProgressBar && (
        <PaymentProgressBar
          duration={20}
          onComplete={handleProgressComplete}
          title="Initialisation du paiement"
          description="Connexion avec votre opérateur mobile en cours..."
        />
      )}

      {/* Décompte pour la vérification */}
      {showCountdown && (
        <PaymentCountdown
          duration={60}
          onComplete={handleCountdownComplete}
          onCancel={handleCancelPayment}
          paymentMethod={selectedPayment || 'mobile'}
          phoneNumber={paymentPhone}
        />
      )}

      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 pb-28 lg:grid-cols-[1fr_380px] lg:pb-8">
        {/* Colonne gauche */}
        <div className="space-y-5">
          {/* Carte 1 — Votre commande */}
          <div className="rounded-[12px] border border-[#ececea] bg-white p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-[#17181a]">
                  Votre commande
                  {totalItems > 0 && (
                    <span className="ml-1 font-normal text-[#8b8f95]">
                      ({totalItems} article{totalItems > 1 ? 's' : ''})
                    </span>
                  )}
                </h2>
                {isAchatDirect && (
                  <span
                    className="rounded-full px-2 py-0.5 font-mono text-[11px] uppercase tracking-[.05em]"
                    style={{ background: 'var(--shop-primary-tint)', color: 'var(--shop-primary-dark)' }}
                  >
                    Achat direct
                  </span>
                )}
              </div>
              <Link
                href={`/${boutiqueSlug}`}
                className="text-[13px] font-medium hover:underline"
                style={{ color: 'var(--color-shop-primary)' }}
              >
                + Ajouter d&apos;autres articles
              </Link>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-8">
                <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-[#17181a]"></div>
                <span className="ml-2 text-sm text-[#6b6f76]">Chargement du panier...</span>
              </div>
            ) : panier.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-sm text-[#8b8f95]">Votre panier est vide</p>
              </div>
            ) : (
              <div className="divide-y divide-[#ececea]">
                {panier.map((item) => {
                  // Utiliser l'image du variant si disponible, sinon l'image du produit
                  const imageUrl = item.variants_selectionnes?.variant?.image
                    || item.produit.image_principale
                    || '/article1.webp';

                  return (
                    <div key={item.id} className="flex gap-3 py-4 first:pt-0 last:pb-0">
                      <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-[9px] bg-[#f6f5f3]">
                        <Image
                          src={imageUrl}
                          alt={item.produit.nom}
                          fill
                          className="object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="min-w-0 truncate text-sm font-medium text-[#17181a]">{item.produit.nom}</h4>
                          <button
                            onClick={() => handleDeleteClick(item.id)}
                            className={`shrink-0 transition-all duration-300 ${itemsToDelete.has(item.id) ? 'text-green-500 hover:text-green-600' : 'text-[#9a9892] hover:text-red-500'}`}
                            aria-label={itemsToDelete.has(item.id) ? "Confirmer la suppression" : "Supprimer l'article"}
                          >
                            {itemsToDelete.has(item.id) ? <Check size={18} className="animate-pulse" /> : <Trash size={18} />}
                          </button>
                        </div>

                        {/* Variant + options + lien modifier */}
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[12.5px] text-[#6b6f76]">
                          {item.variants_selectionnes?.variant && (
                            <span>{item.variants_selectionnes.variant.nom}</span>
                          )}
                          {item.variants_selectionnes?.options && Object.keys(item.variants_selectionnes.options).length > 0 && (
                            <span>
                              {Object.entries(item.variants_selectionnes.options).map(([key, value]) => `${key}: ${value}`).join(', ')}
                            </span>
                          )}
                          <Link
                            href={`/${boutiqueSlug}/produit/${item.produit_id}`}
                            className="font-medium hover:underline"
                            style={{ color: 'var(--color-shop-primary)' }}
                          >
                            Modifier
                          </Link>
                        </div>

                        {/* Personnalisations */}
                        {Array.isArray(item.variants_selectionnes?.personnalisations) &&
                          item.variants_selectionnes.personnalisations.length > 0 && (
                            <div className="mt-1 space-y-0.5 text-[12.5px] text-[#6b6f76]">
                              {item.variants_selectionnes.personnalisations.map((ligne: PersonnalisationSelectionPanier) => (
                                <div key={ligne.id}>
                                  <span className="font-medium">{ligne.libelle}:</span> {ligne.valeur}
                                  {ligne.prix_supplementaire > 0 ? (
                                    <span className="text-[#9a9892]">
                                      {' '}
                                      (+{formatPrice(ligne.prix_supplementaire)})
                                    </span>
                                  ) : null}
                                </div>
                              ))}
                            </div>
                          )}

                        <div className="mt-2 flex items-center justify-between">
                          <div className="flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => mettreAJourQuantite(item.id, item.quantite - 1)}
                              disabled={item.quantite <= 1}
                              className="flex h-7 w-7 items-center justify-center rounded-full border border-[#e0ded9] text-[#3c4045] transition-colors hover:bg-[#f6f5f3] disabled:cursor-not-allowed disabled:opacity-30"
                              aria-label="Diminuer la quantité"
                            >
                              <Minus size={12} />
                            </button>
                            <span className="w-5 text-center text-sm font-medium text-[#17181a]">{item.quantite}</span>
                            <button
                              type="button"
                              onClick={() => mettreAJourQuantite(item.id, item.quantite + 1)}
                              disabled={item.quantite >= item.produit.quantite_stock}
                              className="flex h-7 w-7 items-center justify-center rounded-full border border-[#e0ded9] text-[#3c4045] transition-colors hover:bg-[#f6f5f3] disabled:cursor-not-allowed disabled:opacity-30"
                              aria-label="Augmenter la quantité"
                            >
                              <Plus size={12} />
                            </button>
                          </div>
                          <span className="font-mono text-sm font-semibold text-[#17181a]">
                            {formatPrice(getSousTotalLignePanier(item))}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {isMixedCart && (
            <div className="rounded-[12px] border border-[#f5c2c7] bg-[#fdecee] p-4 text-sm text-[#991b1b]" role="alert">
              {MESSAGE_MIX_PANIER}
            </div>
          )}

          {/* Carte 2 — Livraison / coordonnées */}
          <div className="rounded-[12px] border border-[#ececea] bg-white p-5">
            <h2 className="mb-4 text-base font-semibold text-[#17181a]">
              {isEventOnlyCart ? 'Vos informations' : 'Livraison'}
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-[13px] font-medium text-[#3c4045]">Nom complet *</label>
                <input
                  type="text"
                  className={fieldClass}
                  value={deliveryAddress.fullName}
                  onChange={(e) => handleAddressChange('fullName', e.target.value)}
                  placeholder="Votre nom complet"
                  required
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[13px] font-medium text-[#3c4045]">WhatsApp *</label>
                <PhoneNumberInput
                  value={deliveryAddress.phone}
                  onChange={(value) => handleAddressChange('phone', value)}
                  onValidationChange={setIsPhoneValid}
                  placeholder="6XXXXXXX"
                  required
                  className="w-full"
                />

                {/* Statut de vérification WhatsApp */}
                {isPhoneValid && (
                  <div className="mt-2">
                    {isCheckingWhatsApp && (
                      <div className="flex items-center text-[12.5px] text-[#6b6f76]">
                        <div className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-[#c7c5bf] border-t-transparent"></div>
                        Vérification du numéro WhatsApp...
                      </div>
                    )}

                    {!isCheckingWhatsApp && whatsAppExists === true && (
                      <div className="flex items-center text-[12.5px] text-green-600">
                        <svg className="mr-1.5 h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        Numéro WhatsApp vérifié
                      </div>
                    )}

                    {!isCheckingWhatsApp && (whatsAppExists === false || whatsAppError) && (
                      <div className="flex items-start text-[12.5px] text-amber-600">
                        <svg className="mr-1.5 mt-0.5 h-4 w-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                        </svg>
                        {whatsAppError || (isEventOnlyCart
                          ? 'Ce numéro ne semble pas être sur WhatsApp. Vérifiez-le ou ajoutez un e-mail pour recevoir vos billets.'
                          : 'Ce numéro ne semble pas être sur WhatsApp. Vérifiez-le : le suivi de commande y est envoyé.')}
                      </div>
                    )}
                  </div>
                )}
              </div>
              {/* L'email ne sert qu'à recevoir les billets : uniquement pour un panier événement. */}
              {isEventOnlyCart && (
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-[13px] font-medium text-[#3c4045]">Email (pour les billets)</label>
                  <input
                    type="email"
                    className={fieldClass}
                    value={deliveryAddress.email}
                    onChange={(e) => handleAddressChange('email', e.target.value)}
                    placeholder="vous@email.com"
                    aria-label="Email pour recevoir les billets"
                  />
                </div>
              )}
              {!isEventOnlyCart && (
                <>
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-[13px] font-medium text-[#3c4045]">Adresse complète *</label>
                <input
                  type="text"
                  className={fieldClass}
                  value={deliveryAddress.address}
                  onChange={(e) => handleAddressChange('address', e.target.value)}
                  placeholder="Numéro, rue, quartier"
                  required
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-[13px] font-medium text-[#3c4045]">Commune *</label>
                <select
                  className={fieldClass}
                  style={deliveryAddress.city ? { borderColor: 'var(--color-shop-primary)' } : undefined}
                  value={deliveryAddress.city}
                  onChange={(e) => handleAddressChange('city', e.target.value)}
                  required
                  disabled={communesLoading}
                >
                  <option value="">
                    {communesLoading ? 'Chargement des communes...' : 'Sélectionner une commune'}
                  </option>
                  {communes.map((commune) => (
                    <option key={commune.id} value={commune.nom_commune}>
                      {commune.nom_commune} ({formatPrice(commune.tarif_livraison)})
                    </option>
                  ))}
                </select>
                {selectedCommune && (
                  <p className="mt-1.5 text-[12.5px] font-medium text-green-600">
                    {selectedCommune.tarif_livraison === 0 ? 'Livraison gratuite' : `Livraison ${formatPrice(selectedCommune.tarif_livraison)}`}
                    {' · '}
                    {formatDureeLivraison(selectedCommune.delai_livraison_min, selectedCommune.delai_livraison_max)}
                  </p>
                )}
              </div>
                </>
              )}
              {!isEventOnlyCart && (
              <div className="sm:col-span-2">
                {!showDeliveryNotes ? (
                  <button
                    type="button"
                    onClick={() => setShowDeliveryNotes(true)}
                    className="text-[13px] font-medium hover:underline"
                    style={{ color: 'var(--color-shop-primary)' }}
                  >
                    + Ajouter des instructions de livraison
                  </button>
                ) : (
                  <div>
                    <label className="mb-1.5 block text-[13px] font-medium text-[#3c4045]">Informations supplémentaires</label>
                    <textarea
                      className={`${fieldClass} h-auto py-2`}
                      rows={3}
                      value={deliveryAddress.additionalInfo}
                      onChange={(e) => handleAddressChange('additionalInfo', e.target.value)}
                      placeholder="Instructions de livraison, points de repère..."
                    />
                  </div>
                )}
              </div>
              )}
            </div>
          </div>

          {/* Carte 3 — Moyen de paiement */}
          <div className="rounded-[12px] border border-[#ececea] bg-white p-5">
            <h2 className="mb-4 text-base font-semibold text-[#17181a]">Moyen de paiement</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {PAYMENT_METHOD_OPTIONS.map((method) => {
                const isSelected = selectedPayment === method.id;
                const indisponible = method.id === 'moov' && !moovDisponible;
                return (
                  <button
                    key={method.id}
                    type="button"
                    onClick={() => handlePaymentChange(method.id)}
                    disabled={indisponible}
                    className="relative flex flex-col items-center gap-2 rounded-[9px] border-[1.5px] p-4 text-center transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                    style={{
                      borderColor: isSelected ? 'var(--color-shop-primary)' : '#e0ded9',
                      backgroundColor: isSelected ? 'var(--shop-primary-tint)' : '#fff',
                    }}
                    aria-pressed={isSelected}
                    aria-label={indisponible ? `${method.alt} (indisponible)` : method.alt}
                  >
                    {isSelected && (
                      <CheckCircle
                        size={18}
                        weight="fill"
                        className="absolute right-2 top-2"
                        style={{ color: 'var(--color-shop-primary)' }}
                      />
                    )}
                    <Image
                      src={method.src}
                      alt={method.alt}
                      width={40}
                      height={40}
                      className="rounded object-contain"
                    />
                    <span className="text-sm font-semibold text-[#17181a]">
                      {method.label}
                    </span>
                    {method.subtitle || indisponible ? (
                      <span className="text-[11px] text-[#8b8f95]">{indisponible ? 'Momentanément indisponible' : method.subtitle}</span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            {selectedPayment === 'visa' && (
              <p className="mt-3 text-[12.5px] text-[#8b8f95]">
                Vous serez redirigé vers une page sécurisée Orabank pour payer par Visa ou Mastercard.
              </p>
            )}

            {selectedPayment && selectedPayment !== 'visa' && (
              <div className="mt-4">
                <label className="mb-1.5 block text-[13px] font-medium text-[#3c4045]">
                  Numéro {selectedPayment === 'moov' ? 'Moov Money' : 'Airtel Money'} *
                </label>
                <input
                  type="tel"
                  className={`${fieldClass} ${paymentPhoneError
                    ? 'border-red-500 focus:border-red-500 focus:ring-red-500'
                    : paymentPhone.length === 9 && !paymentPhoneError
                      ? 'border-green-500 focus:border-green-500 focus:ring-green-500'
                      : ''
                    }`}
                  value={paymentPhone}
                  onChange={(e) => handlePaymentPhoneChange(e.target.value)}
                  placeholder={getPhonePlaceholder()}
                  maxLength={9}
                  required
                />
                {paymentPhoneError ? (
                  <p className="mt-1.5 text-[12.5px] text-red-600">{paymentPhoneError}</p>
                ) : paymentPhone.length === 9 && !paymentPhoneError ? (
                  <p className="mt-1.5 text-[12.5px] text-green-600">Numéro valide</p>
                ) : (
                  <p className="mt-1.5 text-[12.5px] text-[#8b8f95]">
                    Vous recevrez une demande de confirmation sur ce numéro. Aucun code à saisir ici.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Carte 4 — Montant à régler maintenant */}
          {!isEventOnlyCart && paymentRestrictionMode === 'les_deux' && deliveryFee > 0 && (
            <div className="rounded-[12px] border border-[#ececea] bg-white p-5">
              <h2 className="mb-4 text-base font-semibold text-[#17181a]">Montant à régler maintenant</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setPayOnDelivery(false)}
                  className="rounded-[9px] border-[1.5px] p-4 text-left transition-colors"
                  style={{
                    borderColor: !payOnDelivery ? 'var(--color-shop-primary)' : '#e0ded9',
                    backgroundColor: !payOnDelivery ? 'var(--shop-primary-tint)' : '#fff',
                  }}
                >
                  <span className="block text-sm font-semibold text-[#17181a]">Tout payer maintenant</span>
                  <span className="mt-1 block font-mono text-base font-bold" style={{ color: 'var(--color-shop-primary)' }}>
                    {formatPrice(fullTotal)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setPayOnDelivery(true)}
                  className="rounded-[9px] border-[1.5px] p-4 text-left transition-colors"
                  style={{
                    borderColor: payOnDelivery ? 'var(--color-shop-primary)' : '#e0ded9',
                    backgroundColor: payOnDelivery ? 'var(--shop-primary-tint)' : '#fff',
                  }}
                >
                  <span className="block text-sm font-semibold text-[#17181a]">Payer la livraison seulement</span>
                  <span className="mt-1 block text-[12.5px] text-[#6b6f76]">
                    <span className="font-mono font-semibold text-[#17181a]">{formatPrice(deliveryOnlyTotal)}</span> maintenant · {formatPrice(subtotal)} à la réception
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Colonne droite — Récapitulatif */}
        <div className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-[12px] border border-[#ececea] bg-white p-5">
            <h2 className="mb-4 text-base font-semibold text-[#17181a]">Récapitulatif</h2>

            <div className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-[#6b6f76]">Sous-total ({totalItems} article{totalItems > 1 ? 's' : ''})</span>
                <span className="font-mono font-medium text-[#17181a]">{formatPrice(subtotal)}</span>
              </div>
              {!isEventOnlyCart && (
              <div className="flex items-center justify-between">
                <span className="text-[#6b6f76]">Livraison</span>
                <span className="font-mono font-medium text-[#17181a]">
                  {deliveryAddress.city ? formatPrice(deliveryFee) : (communesLoading ? '—' : 'Sélectionnez une commune')}
                </span>
              </div>
              )}
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-[#6b6f76]">Frais de service</span>
                  <span className="font-mono font-medium text-[#17181a]">
                    {getTransactionFee() > 0 ? formatPrice(getTransactionFee()) : '—'}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-[#9a9892]">
                  Protection de la commande et frais de transaction Marché241, non remboursables.
                </p>
              </div>
            </div>

            {payOnDelivery && remainingAmount > 0 && (
              <div
                className="mt-3 rounded-[9px] p-3 text-[12.5px]"
                style={{ backgroundColor: 'var(--shop-primary-tint)', color: 'var(--shop-primary-dark)' }}
              >
                Vous payez la livraison + frais maintenant
                {deliveryAddress.city ? '' : ' (montant selon votre commune)'}. {formatPrice(remainingAmount)} restant à
                régler à la réception.
              </div>
            )}

            {isAcompte50 && remainingAmount > 0 && (
              <div
                className="mt-3 rounded-[9px] p-3 text-[12.5px]"
                style={{ backgroundColor: 'var(--shop-primary-tint)', color: 'var(--shop-primary-dark)' }}
              >
                Vous payez 50% maintenant ({formatPrice(totalToPay)}). {formatPrice(remainingAmount)} restant à régler en espèces à la livraison.
              </div>
            )}

            <div className="mt-4 flex items-baseline justify-between border-t border-[#ececea] pt-4">
              <span className="text-sm font-semibold text-[#17181a]">
                {(payOnDelivery || isAcompte50) ? 'À payer maintenant' : 'Total à payer'}
              </span>
              <span className="font-mono text-xl font-bold" style={{ color: 'var(--color-shop-primary)' }}>
                {formatPrice(totalToPay)}
              </span>
            </div>

            {/* Widget Cloudflare Turnstile */}
            {process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && (
              <div className="mt-3 flex origin-top scale-90 justify-center">
                <div ref={turnstileContainerRef} />
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleSubmitOrder()}
              disabled={!isFormValid() || isSubmitting}
              className="mt-4 hidden h-12 w-full items-center justify-center rounded-[9px] text-sm font-semibold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 lg:flex"
              style={{ backgroundColor: 'var(--color-shop-primary)', color: 'var(--shop-cta-fg, #fff)' }}
            >
              {isSubmitting ? (
                <span className="flex items-center justify-center">
                  <svg className="mr-2 h-5 w-5 animate-spin" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  {(payOnDelivery || isAcompte50) ? 'Création en cours...' : 'Traitement en cours...'}
                </span>
              ) : (
                getButtonMessage()
              )}
            </button>

            <p className="mt-3 text-center text-[11px] text-[#9a9892]">
              Paiement sécurisé · vérification anti-robot automatique
            </p>

            <div className="mt-4 space-y-1.5 text-[12.5px] text-[#6b6f76]">
              {isEventOnlyCart && (
                <p>Billets envoyés par e-mail et WhatsApp après paiement</p>
              )}
              {!isEventOnlyCart && selectedCommune && (
                <p>
                  {selectedCommune.delai_livraison_min === 0 && selectedCommune.delai_livraison_max === 0
                    ? `Livraison immédiate à ${selectedCommune.nom_commune}`
                    : `Livraison à ${selectedCommune.nom_commune} en ${formatDureeLivraison(selectedCommune.delai_livraison_min, selectedCommune.delai_livraison_max)}`}
                </p>
              )}
              <p>Suivi de votre commande par WhatsApp</p>
              <p>Réponse du vendeur sous peu</p>
            </div>
          </div>
        </div>
      </div>

      {/* Barre sticky mobile */}
      <div className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#ececea] bg-white p-3 shadow-[0_-4px_16px_rgba(0,0,0,0.06)] lg:hidden">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
          <div>
            <p className="text-[11px] text-[#8b8f95]">{(payOnDelivery || isAcompte50) ? 'À payer maintenant' : 'Total'}</p>
            <p className="font-mono text-base font-bold" style={{ color: 'var(--color-shop-primary)' }}>
              {formatPrice(totalToPay)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleSubmitOrder()}
            disabled={!isFormValid() || isSubmitting}
            className="h-12 max-w-[200px] flex-1 rounded-[9px] text-sm font-semibold transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
            style={{ backgroundColor: 'var(--color-shop-primary)', color: 'var(--shop-cta-fg, #fff)' }}
          >
            {isSubmitting ? 'Traitement...' : 'Payer maintenant'}
          </button>
        </div>
      </div>
      {showParticipantsModal && (
        <ParticipantInfosModal
          fiches={listeFichesParticipants}
          valeurs={valeursFichesParticipants}
          erreurs={erreursParticipants}
          onChange={(cle, champ, valeur) => {
            setFichesParticipants((prev) => ({
              ...prev,
              [cle]: { ...valeursFichesParticipants[cle], [champ]: valeur },
            }));
          }}
          onConfirm={handleConfirmParticipants}
          onClose={() => setShowParticipantsModal(false)}
        />
      )}
    </div>
  );
}