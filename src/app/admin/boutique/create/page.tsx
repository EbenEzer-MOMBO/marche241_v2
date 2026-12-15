'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { BoutiqueStep } from '@/components/onboarding/BoutiqueStep';
import { getMesBoutiques, type BoutiqueData } from '@/lib/services/auth';
import { choisirBoutiqueActive } from '@/lib/utils/boutique-active';

type Etat =
  | { statut: 'chargement' }
  | { statut: 'formulaire' }
  | { statut: 'limite'; limite: number; retour: BoutiqueData | null }
  | { statut: 'erreur'; message: string };

export default function CreateBoutiquePage() {
  const router = useRouter();
  const [etat, setEtat] = useState<Etat>({ statut: 'chargement' });

  useEffect(() => {
    const token = localStorage.getItem('admin_token');
    if (!token) {
      router.replace('/admin/login');
      return;
    }

    let annule = false;
    getMesBoutiques()
      .then((reponse) => {
        if (annule) return;
        const boutiques = reponse.boutiques ?? [];
        if (boutiques.length === 0) {
          // Première boutique : parcours d'inscription
          router.replace('/admin/onboarding/boutique');
          return;
        }
        if (reponse.limite && boutiques.length >= reponse.limite) {
          // Retour vers la dernière boutique utilisée, à défaut la première
          let idMemorise: number | null = null;
          try {
            idMemorise = (JSON.parse(localStorage.getItem('admin_boutique') ?? 'null') as { id?: number } | null)?.id ?? null;
          } catch {
            idMemorise = null;
          }
          setEtat({ statut: 'limite', limite: reponse.limite, retour: choisirBoutiqueActive(boutiques, null, idMemorise) });
          return;
        }
        setEtat({ statut: 'formulaire' });
      })
      .catch((err: unknown) => {
        if (annule) return;
        setEtat({
          statut: 'erreur',
          message: err instanceof Error ? err.message : 'Impossible de charger vos boutiques.',
        });
      });

    return () => {
      annule = true;
    };
  }, [router]);

  return (
    <div className="min-h-screen bg-gray-50">
      <main className="mx-auto max-w-2xl px-4 py-8">
        {etat.statut === 'chargement' && (
          <div className="flex min-h-[40vh] items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-gray-600" aria-label="Chargement" />
          </div>
        )}

        {etat.statut === 'formulaire' && <BoutiqueStep mode="ajout" />}

        {etat.statut === 'limite' && (
          <div className="rounded-xl border border-gray-200 bg-white p-6 text-center shadow-sm">
            <h1 className="text-xl font-bold text-gray-900">Limite de boutiques atteinte</h1>
            <p className="mt-2 text-gray-600">
              Un compte peut gérer jusqu&apos;à {etat.limite} boutiques. Contactez Marché 241 pour en ajouter davantage.
            </p>
            <button
              type="button"
              onClick={() => router.push(etat.retour ? `/admin/${etat.retour.slug}` : '/admin/login')}
              className="mt-5 rounded-lg bg-black px-4 py-3 text-sm font-medium text-white hover:bg-gray-800"
            >
              Retour au tableau de bord
            </button>
          </div>
        )}

        {etat.statut === 'erreur' && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
            <p className="text-sm text-red-700">{etat.message}</p>
            <button
              type="button"
              onClick={() => router.back()}
              className="mt-4 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Retour
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
