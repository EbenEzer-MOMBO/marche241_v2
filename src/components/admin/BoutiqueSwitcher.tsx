'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { BadgeCheck, Check, ChevronsUpDown, Loader2, Plus, Store } from 'lucide-react';
import { getMesBoutiques, type BoutiqueData } from '@/lib/services/auth';
import { sectionDepuisChemin } from '@/lib/utils/boutique-active';
import { ecrireStockageLocal } from '@/lib/utils/stockage-local';

interface BoutiqueSwitcherProps {
  /** Boutique actuellement affichée dans le tableau de bord */
  boutique: BoutiqueData;
  /** Sidebar repliée : le panneau s'ouvre à droite de la barre */
  isCollapsed?: boolean;
}

const LogoBoutique = ({ boutique }: { boutique: BoutiqueData }) =>
  boutique.logo ? (
    <div className="relative h-8 w-8 flex-shrink-0 overflow-hidden rounded-lg bg-gray-100">
      <Image src={boutique.logo} alt="" fill sizes="32px" className="object-cover" />
    </div>
  ) : (
    <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-gray-100">
      <Store className="h-4 w-4 text-gray-600" />
    </div>
  );

/**
 * Sélecteur de boutique du tableau de bord : liste les boutiques du vendeur, permet de
 * basculer en gardant la section courante (produits, commandes…) et d'en ajouter une.
 */
export default function BoutiqueSwitcher({ boutique, isCollapsed = false }: BoutiqueSwitcherProps) {
  const router = useRouter();
  const pathname = usePathname();
  const conteneur = useRef<HTMLDivElement>(null);
  const declencheur = useRef<HTMLButtonElement>(null);
  const boutiqueActive = useRef<HTMLButtonElement>(null);
  const [ouvert, setOuvert] = useState(false);
  const [boutiques, setBoutiques] = useState<BoutiqueData[] | null>(null);
  const [limite, setLimite] = useState<number | null>(null);
  const [erreur, setErreur] = useState(false);

  const charger = useCallback(() => {
    setErreur(false);
    getMesBoutiques()
      .then((reponse) => {
        setBoutiques(reponse.boutiques ?? []);
        setLimite(reponse.limite ?? null);
      })
      .catch(() => setErreur(true));
  }, []);

  useEffect(() => {
    if (!ouvert) return;
    const fermerSiExterieur = (e: MouseEvent) => {
      if (conteneur.current && !conteneur.current.contains(e.target as Node)) {
        setOuvert(false);
      }
    };
    const fermerEchap = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOuvert(false);
        declencheur.current?.focus();
      }
    };
    document.addEventListener('mousedown', fermerSiExterieur);
    document.addEventListener('keydown', fermerEchap);
    return () => {
      document.removeEventListener('mousedown', fermerSiExterieur);
      document.removeEventListener('keydown', fermerEchap);
    };
  }, [ouvert]);

  // Focus sur la boutique active (ou le premier élément) quand la liste est affichée
  useEffect(() => {
    if (ouvert && boutiques) {
      boutiqueActive.current?.focus();
    }
  }, [ouvert, boutiques]);

  const choisir = (cible: BoutiqueData) => {
    setOuvert(false);
    if (cible.id === boutique.id) return;
    // Mémorise la boutique choisie : c'est celle que retrouvera la prochaine connexion
    ecrireStockageLocal('admin_boutique', JSON.stringify(cible));
    router.push(`/admin/${cible.slug}${sectionDepuisChemin(pathname, boutique.slug)}`);
  };

  const limiteAtteinte = limite !== null && boutiques !== null && boutiques.length >= limite;

  return (
    // Pas de `relative` : le panneau se positionne par rapport au bloc parent (ligne du sélecteur dans la sidebar)
    <div ref={conteneur}>
      <button
        ref={declencheur}
        type="button"
        onClick={() => {
          // Liste rechargée à chaque ouverture : une boutique a pu être créée ou renommée entre-temps
          if (!ouvert) charger();
          setOuvert(!ouvert);
        }}
        aria-haspopup="dialog"
        aria-expanded={ouvert}
        aria-label="Changer de boutique"
        title="Changer de boutique"
        className={`flex w-full items-center rounded-lg px-3 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-100 hover:text-gray-900 ${
          isCollapsed ? 'justify-center' : ''
        }`}
      >
        <ChevronsUpDown className={`h-5 w-5 flex-shrink-0 ${isCollapsed ? '' : 'mr-3'}`} />
        {!isCollapsed && <span className="truncate">Changer de boutique</span>}
      </button>

      {ouvert && (
        <div
          role="dialog"
          aria-label="Mes boutiques"
          className={`absolute z-50 rounded-xl border border-gray-200 bg-white p-2 shadow-lg ${
            isCollapsed ? 'left-2 top-full mt-1 w-64 lg:left-full lg:top-2 lg:ml-2 lg:mt-0' : 'left-2 right-2 top-full mt-1'
          }`}
        >
          <p className="px-2 pb-1 pt-1 text-xs font-semibold uppercase tracking-wider text-gray-500">
            Mes boutiques{boutiques && limite ? ` (${boutiques.length}/${limite})` : ''}
          </p>

          {boutiques === null && !erreur && (
            <div className="flex items-center justify-center py-4">
              <Loader2 className="h-5 w-5 animate-spin text-gray-500" aria-label="Chargement" />
            </div>
          )}

          {erreur && (
            <div className="px-2 py-3 text-sm text-red-600">
              Impossible de charger vos boutiques.{' '}
              <button type="button" onClick={charger} className="font-medium underline">
                Réessayer
              </button>
            </div>
          )}

          {boutiques && (
            <ul aria-label="Boutiques" className="max-h-72 space-y-0.5 overflow-y-auto">
              {boutiques.map((b) => {
                const active = b.id === boutique.id;
                return (
                  <li key={b.id}>
                    <button
                      ref={active ? boutiqueActive : undefined}
                      type="button"
                      aria-current={active ? 'true' : undefined}
                      onClick={() => choisir(b)}
                      className={`flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors ${
                        active ? 'bg-gray-100' : 'hover:bg-gray-50'
                      }`}
                    >
                      <LogoBoutique boutique={b} />
                      <span className="flex min-w-0 flex-1 items-center gap-1.5">
                        <span className="truncate text-sm font-medium text-gray-900">{b.nom}</span>
                        {b.est_verifiee && (
                          <BadgeCheck
                            className="h-4 w-4 shrink-0 fill-[#3B82F6] text-white"
                            aria-label="Boutique vérifiée"
                          />
                        )}
                      </span>
                      {active && <Check className="h-4 w-4 flex-shrink-0 text-gray-900" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="mt-1 border-t border-gray-100 pt-1">
            <button
              type="button"
              disabled={limiteAtteinte}
              onClick={() => {
                setOuvert(false);
                router.push('/admin/boutique/create');
              }}
              className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:text-gray-400 disabled:hover:bg-transparent"
            >
              <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border border-dashed border-gray-300">
                <Plus className="h-4 w-4" />
              </span>
              <span className="flex-1">
                Ajouter une boutique
                {limiteAtteinte && <span className="block text-xs font-normal">Limite de {limite} atteinte</span>}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
