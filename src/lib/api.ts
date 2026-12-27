/**
 * Service API centralisé pour toutes les requêtes
 */

import config from './config';
import { clearAuthTokenCookie } from './auth-cookie';

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public response?: any
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/**
 * Configuration par défaut pour les requêtes fetch
 */
const defaultRequestConfig: RequestInit = {
  headers: {
    'Content-Type': 'application/json',
  },
};

/**
 * Récupère le token d'authentification : localStorage côté navigateur,
 * cookie `admin_token` côté serveur (posé à la connexion) pour que le SSR
 * reconnaisse le vendeur/admin et n'enregistre pas ses propres visites.
 */
export async function getAuthToken(): Promise<string | null> {
  if (typeof window !== 'undefined') {
    return localStorage.getItem('admin_token');
  }
  try {
    const { cookies } = await import('next/headers');
    const store = await cookies();
    return store.get('admin_token')?.value ?? null;
  } catch {
    return null;
  }
}

/**
 * Déconnecte l'utilisateur et redirige vers la page de connexion
 */
function handleUnauthorized(): void {
  if (typeof window !== 'undefined') {
    // Nettoyer le localStorage
    localStorage.removeItem('admin_token');
    localStorage.removeItem('admin_user');
    localStorage.removeItem('admin_boutique');
    clearAuthTokenCookie();
    
    // Vérifier si on n'est pas déjà sur la page de login pour éviter une boucle
    if (!window.location.pathname.includes('/admin/login')) {
      // Sauvegarder l'URL actuelle pour rediriger après reconnexion
      const currentPath = window.location.pathname;
      localStorage.setItem('redirect_after_login', currentPath);
      
      // Rediriger vers la page de login
      window.location.href = '/admin/login?session=expired';
    }
  }
}

const PREVIEW_COOKIE = 'boutique_preview';
const PREVIEW_HEADER = 'x-boutique-preview';
const SKIP_TRACKING_HEADER = 'x-skip-view-tracking';

/**
 * Détecte si la requête en cours est une prévisualisation vendeur (?preview=1).
 * Côté navigateur : l'URL de la page (premier chargement) ou, à défaut, le
 * cookie de session posé par le middleware — les liens internes de la
 * boutique (header, produits, panier...) ne portent pas ?preview=1, donc
 * sans ce cookie la prévisualisation ne survivrait pas à la navigation.
 * Côté serveur, les layouts n'ont pas accès à searchParams, donc on relit le
 * header posé par le middleware (lui-même dérivé de l'URL ou du cookie).
 * Import dynamique de next/headers pour ne jamais le faire atterrir dans le
 * bundle client (server-only).
 */
export async function isPreviewRequest(): Promise<boolean> {
  if (typeof window !== 'undefined') {
    if (new URLSearchParams(window.location.search).get('preview') === '1') {
      return true;
    }
    return document.cookie
      .split('; ')
      .some((cookie) => cookie === `${PREVIEW_COOKIE}=1`);
  }
  try {
    const { headers } = await import('next/headers');
    const h = await headers();
    return h.get('x-boutique-preview') === '1';
  } catch {
    return false;
  }
}

/**
 * Wrapper pour les requêtes API avec gestion d'erreurs
 */
async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {},
  isPreview: boolean = false
): Promise<T> {
  const url = isPreview
    ? `${config.apiBaseUrl}${endpoint}${endpoint.includes('?') ? '&' : '?'}preview=1`
    : `${config.apiBaseUrl}${endpoint}`;

  const token = await getAuthToken();
  const authHeaders = token ? { Authorization: `Bearer ${token}` } : {};
  const previewHeaders = isPreview ? { [PREVIEW_HEADER]: '1' } : {};
  
  const requestConfig: RequestInit = {
    ...defaultRequestConfig,
    ...options,
    headers: {
      ...defaultRequestConfig.headers,
      ...authHeaders,
      ...previewHeaders,
      ...options.headers,
    } as HeadersInit,
  };

  try {
    const response = await fetch(url, requestConfig);
    
    if (!response.ok) {
      const errorData = await response.json().catch(() => null);
      
      // Gérer spécifiquement les erreurs 401 (token expiré ou invalide)
      if (response.status === 401) {
        console.error('🔒 Token expiré ou invalide, déconnexion...');
        handleUnauthorized();
        throw new ApiError(
          'Token invalide ou expiré',
          response.status,
          errorData
        );
      }
      
      throw new ApiError(
        errorData?.message || `Erreur HTTP ${response.status}`,
        response.status,
        errorData
      );
    }

    // Vérifier si la réponse contient du JSON
    const contentType = response.headers.get('content-type');
    if (contentType && contentType.includes('application/json')) {
      return await response.json();
    }
    
    // Retourner la réponse text pour les autres types de contenu
    return await response.text() as T;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    
    // Erreur de réseau ou autre
    throw new ApiError(
      error instanceof Error ? error.message : 'Erreur de connexion',
      0
    );
  }
}

/**
 * Coalesce les GET concurrentes + cache court (2s) pour Strict Mode / parent+enfant.
 */
const inflightGetRequests = new Map<string, Promise<unknown>>();
const recentGetResults = new Map<string, { expiresAt: number; value: unknown }>();
const GET_CACHE_TTL_MS = 2000;
/** Incrémentée à chaque écriture : une GET lancée avant une écriture ne doit pas être réutilisée. */
let generationCacheGet = 0;

/**
 * Invalide le cache des GET après une écriture (POST/PUT/PATCH/DELETE) : sinon une lecture
 * faite juste avant (ex. panier vide avant l'ajout) serait resservie pendant 2 s. À appeler aussi après
 * une vérification de paiement, une GET qui modifie des données côté serveur.
 */
export function invaliderCacheGet(): void {
  generationCacheGet += 1;
  recentGetResults.clear();
  inflightGetRequests.clear();
}

function coalesceGet<T>(cacheKey: string, factory: () => Promise<T>): Promise<T> {
  const cached = recentGetResults.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return Promise.resolve(cached.value as T);
  }

  const existing = inflightGetRequests.get(cacheKey);
  if (existing) {
    return existing as Promise<T>;
  }

  const generation = generationCacheGet;
  const promise = factory()
    .then((value) => {
      if (generation === generationCacheGet) {
        recentGetResults.set(cacheKey, {
          value,
          expiresAt: Date.now() + GET_CACHE_TTL_MS,
        });
      }
      return value;
    })
    .finally(() => {
      if (inflightGetRequests.get(cacheKey) === promise) {
        inflightGetRequests.delete(cacheKey);
      }
    });
  inflightGetRequests.set(cacheKey, promise);
  return promise;
}

/** Requête d'écriture : invalide le cache des GET une fois terminée (succès ou échec). */
async function requeteEcriture<T>(endpoint: string, options: RequestInit, isPreview: boolean): Promise<T> {
  try {
    return await apiRequest<T>(endpoint, options, isPreview);
  } finally {
    invaliderCacheGet();
  }
}

/**
 * Méthodes HTTP spécialisées
 */
function headerValue(headers: HeadersInit | undefined, name: string): string | null {
  if (!headers) {
    return null;
  }
  if (headers instanceof Headers) {
    return headers.get(name);
  }
  if (Array.isArray(headers)) {
    const match = headers.find(([key]) => key.toLowerCase() === name.toLowerCase());
    return match ? match[1] : null;
  }
  const record = headers as Record<string, string>;
  const key = Object.keys(record).find((candidate) => candidate.toLowerCase() === name.toLowerCase());
  return key ? record[key] : null;
}

export const api = {
  get: async <T>(endpoint: string, options?: RequestInit): Promise<T> => {
    const isPreview = await isPreviewRequest();
    const skipTracking = headerValue(options?.headers, SKIP_TRACKING_HEADER) === '1';
    const cacheKey = `${endpoint}::preview=${isPreview}::skip=${skipTracking}`;
    return coalesceGet(cacheKey, () => apiRequest<T>(endpoint, { ...options, method: 'GET' }, isPreview));
  },

  post: async <T>(endpoint: string, data?: any, options?: RequestInit): Promise<T> => {
    const isPreview = await isPreviewRequest();
    return requeteEcriture<T>(endpoint, {
      ...options,
      method: 'POST',
      body: data ? JSON.stringify(data) : undefined,
    }, isPreview);
  },

  put: async <T>(endpoint: string, data?: any, options?: RequestInit): Promise<T> => {
    const isPreview = await isPreviewRequest();
    return requeteEcriture<T>(endpoint, {
      ...options,
      method: 'PUT',
      body: data ? JSON.stringify(data) : undefined,
    }, isPreview);
  },

  patch: async <T>(endpoint: string, data?: any, options?: RequestInit): Promise<T> => {
    const isPreview = await isPreviewRequest();
    return requeteEcriture<T>(endpoint, {
      ...options,
      method: 'PATCH',
      body: data ? JSON.stringify(data) : undefined,
    }, isPreview);
  },

  delete: async <T>(endpoint: string, options?: RequestInit): Promise<T> => {
    const isPreview = await isPreviewRequest();
    return requeteEcriture<T>(endpoint, { ...options, method: 'DELETE' }, isPreview);
  },
};

export default api;
