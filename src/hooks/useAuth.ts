import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { demanderCodeVerification, verifierCode, inscrireVendeur, getMesBoutiques, loginWithPasskey, DemanderCodeData, VerifierCodeData, InscriptionData, BoutiqueData, VerifierCodeResponse } from '@/lib/services/auth';
import { clearAuthTokenCookie, persistAuthTokenCookie } from '@/lib/auth-cookie';
import { clearPendingOnboardingEmail, isOnboardingActive, markOnboardingActive } from '@/lib/onboarding/storage';
import { useToast } from './useToast';
import { ecrireStockageLocal } from '@/lib/utils/stockage-local';
import { purgerBrouillonsProduitBase64 } from '@/lib/utils/product-draft';
import { choisirBoutiqueActive, slugDepuisChemin } from '@/lib/utils/boutique-active';

interface AuthUser {
  id: string;
  email: string;
  nom: string;
  telephone?: string;
  ville?: string;
  numero_paiement?: string;
}

interface UseAuthReturn {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  demanderCode: (data: DemanderCodeData) => Promise<boolean>;
  verifier: (data: VerifierCodeData) => Promise<boolean>;
  connecterPasskey: (email?: string, options?: { autofill?: boolean }) => Promise<boolean | null>;
  inscrire: (data: InscriptionData, captchaToken?: string) => Promise<{ success: boolean; email?: string }>;
  /** Boutique active : celle du slug demandé (par défaut celui de l'URL), sinon la dernière utilisée, sinon la première. */
  verifierBoutique: (slugSouhaite?: string) => Promise<BoutiqueData | null>;
  updateUser: (userData: Partial<AuthUser>) => void;
  logout: () => void;
  toasts: any[];
  removeToast: (id: string) => void;
}

export function useAuth(): UseAuthReturn {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const { success, error: showError, toasts, removeToast } = useToast();

  // Vérifier si l'utilisateur est connecté au chargement
  useEffect(() => {
    purgerBrouillonsProduitBase64();
    const token = localStorage.getItem('admin_token');
    const userData = localStorage.getItem('admin_user');
    
    if (token && userData) {
      persistAuthTokenCookie(token);
      try {
        const parsedUser = JSON.parse(userData);
        setUser({
          id: parsedUser.id.toString(),
          email: parsedUser.email,
          nom: parsedUser.nom,
          telephone: parsedUser.telephone,
          ville: parsedUser.ville,
          numero_paiement: parsedUser.numero_paiement ?? undefined
        });
      } catch (error) {
        console.error('Erreur lors du parsing des données utilisateur:', error);
        localStorage.removeItem('admin_token');
        localStorage.removeItem('admin_user');
        clearAuthTokenCookie();
      }
    }
  }, []);

  const demanderCode = async (data: DemanderCodeData): Promise<boolean> => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await demanderCodeVerification(data);
      
      if (response.success) {
        success('Code envoyé avec succès', 'Vérifiez votre boîte email');
        // En mode développement, afficher le code dans la console
        if (response.code) {
          console.log(`Code de vérification: ${response.code}`);
        }
        return true;
      } else {
        setError(response.message);
        showError(response.message, 'Erreur d\'envoi');
        return false;
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Erreur lors de l\'envoi du code';
      setError(errorMessage);
      
      // Messages d'erreur spécifiques selon le type
      if (errorMessage.includes('email n\'est pas valide')) {
        showError(errorMessage, 'Email invalide');
      } else if (errorMessage.includes('Aucun compte vendeur')) {
        showError(errorMessage, 'Compte introuvable');
      } else if (errorMessage.includes('Erreur serveur')) {
        showError(errorMessage, 'Erreur serveur');
      } else {
        showError(errorMessage, 'Erreur d\'envoi');
      }
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  const applyVendeurSession = (response: VerifierCodeResponse): boolean => {
    if (!response.success || !response.vendeur || !response.token) {
      return false;
    }

    // Jeton et profil sont tous deux nécessaires (appels API + restauration de session au
    // rechargement) : si l'un des deux ne peut pas être stocké, on refuse la connexion.
    if (
      !ecrireStockageLocal('admin_token', response.token) ||
      !ecrireStockageLocal('admin_user', JSON.stringify(response.vendeur))
    ) {
      localStorage.removeItem('admin_token');
      throw new Error('Le stockage du navigateur est plein ou bloqué. Libérez de l’espace (ou quittez la navigation privée), puis réessayez.');
    }
    persistAuthTokenCookie(response.token);

    setUser({
      id: response.vendeur.id.toString(),
      email: response.vendeur.email,
      nom: response.vendeur.nom,
      telephone: response.vendeur.telephone,
      ville: response.vendeur.ville,
      numero_paiement: response.vendeur.numero_paiement ?? undefined
    });
    success('Connexion réussie', `Bienvenue ${response.vendeur.nom}`);

    const vendeurId = String(response.vendeur.id);
    clearPendingOnboardingEmail();

    if (response.hasBoutique && response.boutique) {
      ecrireStockageLocal('admin_boutique', JSON.stringify(response.boutique));
      if (isOnboardingActive(vendeurId)) {
        router.push('/admin/onboarding');
      } else {
        router.push(`/admin/${response.boutique.slug}`);
      }
    } else {
      localStorage.removeItem('admin_boutique');
      markOnboardingActive(vendeurId);
      router.push('/admin/onboarding');
    }

    return true;
  };

  const verifier = async (data: VerifierCodeData): Promise<boolean> => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await verifierCode(data);
      
      if (applyVendeurSession(response)) {
        return true;
      } else {
        setError(response.message);
        showError(response.message, 'Code incorrect');
        return false;
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Erreur lors de la vérification';
      setError(errorMessage);
      
      // Messages d'erreur spécifiques selon le type
      if (errorMessage.includes('invalide ou expiré')) {
        showError(errorMessage, 'Code invalide');
      } else if (errorMessage.includes('Vendeur non trouvé')) {
        showError(errorMessage, 'Vendeur introuvable');
      } else if (errorMessage.includes('Erreur serveur')) {
        showError(errorMessage, 'Erreur serveur');
      } else {
        showError(errorMessage, 'Erreur de vérification');
      }
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Renvoie true si connecté, false si un échec a été affiché, null si l'échec est resté
   * silencieux (cérémonie annulée, proposition automatique indisponible avant tout choix).
   */
  const connecterPasskey = async (email?: string, { autofill = false }: { autofill?: boolean } = {}): Promise<boolean | null> => {
    // Autoremplissage : la cérémonie attend en arrière-plan, pas d'indicateur de chargement
    if (!autofill) {
      setIsLoading(true);
      setError(null);
    }

    try {
      const response = await loginWithPasskey(email, { autofill });
      if (applyVendeurSession(response)) {
        return true;
      }
      setError(response.message);
      showError(response.message, 'Clé d\'accès');
      return false;
    } catch (error) {
      // Cérémonie annulée (autre connexion lancée, départ de la page), ou proposition automatique
      // indisponible avant tout choix de l'utilisateur : rien à signaler. Un refus après le choix
      // d'une clé (vérification) s'affiche normalement.
      if (error instanceof Error && (error.name === 'AbortError' || error.name === 'AutofillIndisponible')) {
        return null;
      }
      const errorMessage =
        error instanceof Error && error.name === 'NotAllowedError'
          ? 'Connexion par clé d\'accès annulée ou expirée.'
          : error instanceof Error
            ? error.message
            : 'Connexion par clé d\'accès impossible';
      setError(errorMessage);
      showError(errorMessage, 'Clé d\'accès');
      return false;
    } finally {
      // La proposition automatique n'a pas activé le chargement : ne pas couper une autre demande en cours
      if (!autofill) setIsLoading(false);
    }
  };

  const inscrire = async (data: InscriptionData, captchaToken?: string): Promise<{ success: boolean; email?: string }> => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await inscrireVendeur(data, captchaToken);
      
      if (response.success) {
        success('Compte créé avec succès', 'Un code de vérification a été envoyé par email');
        // En mode développement, afficher le code dans la console
        if (response.code) {
          console.log(`Code de vérification: ${response.code}`);
        }
        return { success: true, email: data.email };
      } else {
        setError(response.message);
        showError(response.message, 'Erreur d\'inscription');
        return { success: false };
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Erreur lors de l\'inscription';
      setError(errorMessage);
      
      // Messages d'erreur spécifiques selon le type
      if (errorMessage.includes('Données invalides')) {
        showError(errorMessage, 'Données invalides');
      } else if (errorMessage.includes('email existe déjà')) {
        showError(errorMessage, 'Email déjà utilisé');
      } else if (errorMessage.includes('téléphone existe déjà')) {
        showError(errorMessage, 'Téléphone déjà utilisé');
      } else if (errorMessage.includes('Erreur serveur')) {
        showError(errorMessage, 'Erreur serveur');
      } else {
        showError(errorMessage, 'Erreur d\'inscription');
      }
      return { success: false };
    } finally {
      setIsLoading(false);
    }
  };

  const verifierBoutique = useCallback(async (slugSouhaite?: string): Promise<BoutiqueData | null> => {
    if (!user?.id) {
      console.log('❌ Utilisateur non authentifié pour vérification boutique');
      throw new Error('Utilisateur non authentifié');
    }

    try {
      const response = await getMesBoutiques();

      if (response.boutiques && response.boutiques.length > 0) {
        const slugUrl = slugSouhaite ?? (typeof window !== 'undefined' ? slugDepuisChemin(window.location.pathname) : null);
        let idMemorise: number | null = null;
        try {
          idMemorise = (JSON.parse(localStorage.getItem('admin_boutique') ?? 'null') as { id?: number } | null)?.id ?? null;
        } catch {
          idMemorise = null;
        }

        const boutique = choisirBoutiqueActive(response.boutiques, slugUrl, idMemorise);
        if (boutique) {
          // Mémorise la dernière boutique utilisée (redirections à la connexion)
          ecrireStockageLocal('admin_boutique', JSON.stringify(boutique));
        }
        return boutique;
      }

      // Pas de boutique trouvée - supprimer les données si elles existent
      localStorage.removeItem('admin_boutique');
      return null;
    } catch (error: any) {
      console.error('🚨 Erreur lors de la vérification de la boutique:', error);
      console.error('📊 Détails de l\'erreur:', {
        message: error.message,
        status: error.status,
        response: error.response
      });
      // Erreur réseau/API (timeout, 5xx transitoire...) : à ne pas confondre avec
      // "le vendeur n'a pas de boutique". On la propage pour que l'appelant affiche
      // un message d'erreur/retry au lieu de rediriger vers la création de boutique.
      throw error;
    }
  }, [user?.id]);

  const updateUser = (userData: Partial<AuthUser>) => {
    if (user) {
      const updatedUser = { ...user, ...userData };
      setUser(updatedUser);
    }
  };

  const logout = () => {
    localStorage.removeItem('admin_token');
    localStorage.removeItem('admin_user');
    localStorage.removeItem('admin_boutique');
    clearAuthTokenCookie();
    setUser(null);
    success('Déconnexion réussie', 'À bientôt !');
    router.push('/admin/login');
  };

  return {
    user,
    isAuthenticated: !!user,
    isLoading,
    error,
    demanderCode,
    verifier,
    connecterPasskey,
    inscrire,
    verifierBoutique,
    updateUser,
    logout,
    toasts,
    removeToast
  };
}
