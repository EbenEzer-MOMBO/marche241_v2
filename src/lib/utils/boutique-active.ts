/**
 * Boutique active de l'espace vendeur (sélecteur multi-boutiques).
 *
 * L'URL (`/admin/<slug>/…`) est la source de vérité ; le stockage local ne
 * mémorise que la dernière boutique utilisée, pour savoir où revenir.
 */

/** Segments de `/admin/<segment>` qui ne sont pas un slug de boutique. */
const SEGMENTS_ADMIN_RESERVES = ['login', 'register', 'verify', 'onboarding', 'boutique'];

/** Extrait le slug de boutique d'un chemin `/admin/<slug>/…` (null si absent ou réservé). */
export function slugDepuisChemin(chemin: string): string | null {
  const [, racine, segment] = chemin.split('?')[0].split('/');
  if (racine !== 'admin' || !segment || SEGMENTS_ADMIN_RESERVES.includes(segment)) {
    return null;
  }
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/**
 * Section de premier niveau d'un chemin d'une boutique (`/products`, `/orders`…),
 * vide pour le tableau de bord. Les sous-pages (`/evenements/12`) sont écartées :
 * leur identifiant n'existe que dans la boutique d'origine.
 */
export function sectionDepuisChemin(chemin: string, slug: string): string {
  const prefixe = `/admin/${slug}`;
  const chemin_ = chemin.split('?')[0];
  if (!chemin_.startsWith(`${prefixe}/`)) {
    return '';
  }
  const section = chemin_.slice(prefixe.length + 1).split('/')[0];
  return section ? `/${section}` : '';
}

/**
 * Choisit la boutique à afficher : celle de l'URL si elle appartient au vendeur,
 * sinon la dernière utilisée, sinon la première (la plus ancienne).
 */
export function choisirBoutiqueActive<T extends { id: number; slug: string }>(
  boutiques: readonly T[],
  slugSouhaite: string | null,
  idMemorise: number | null
): T | null {
  if (boutiques.length === 0) {
    return null;
  }
  return (
    boutiques.find((b) => slugSouhaite !== null && b.slug === slugSouhaite) ??
    boutiques.find((b) => idMemorise !== null && b.id === idMemorise) ??
    boutiques[0]
  );
}
