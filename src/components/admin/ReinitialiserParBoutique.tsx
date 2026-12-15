'use client';

import { useParams } from 'next/navigation';

/**
 * Remonte tout l'espace vendeur à chaque changement de boutique : sans cela, Next réutilise
 * l'instance de la page quand seul le slug change et les données de la boutique précédente
 * (produits, commandes, filtres, formulaires) resteraient affichées.
 */
export default function ReinitialiserParBoutique({ children }: { children: React.ReactNode }) {
  const params = useParams<{ boutique?: string }>();
  return <div key={params.boutique ?? 'aucune'} className="contents">{children}</div>;
}
