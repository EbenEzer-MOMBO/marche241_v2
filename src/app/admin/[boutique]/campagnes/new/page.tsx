'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import BoostPageShell, { BoostPageContexte } from '@/components/admin/boost/BoostPageShell';
import EditeurCampagne from '@/components/admin/campagnes/EditeurCampagne';
import type { Campagne } from '@/lib/database-types';
import { messageErreur } from '@/lib/services/boosts';
import { getCampagne, getTableauCampagnes, TableauCampagnes } from '@/lib/services/campagnes';

function Chargement({ ctx }: { ctx: BoostPageContexte }) {
  const { boutique } = ctx;
  // Lu une seule fois : l'éditeur ajoute draftId à l'URL après le premier enregistrement, sans rechargement
  const [draftId] = useState(Number(useSearchParams().get('draftId')) || null);
  const [donnees, setDonnees] = useState<{ tableau: TableauCampagnes; brouillon: Campagne | null } | null>(null);
  const [echec, setEchec] = useState<string | null>(null);

  useEffect(() => {
    let annule = false;
    Promise.all([getTableauCampagnes(boutique.id), draftId ? getCampagne(draftId) : null])
      .then(([tableau, brouillon]) => {
        if (annule) return;
        if (!tableau.acces.ouvert) setEchec(tableau.acces.raison);
        else if (brouillon && brouillon.statut !== 'brouillon' && brouillon.statut !== 'refusee') setEchec('Cette campagne a déjà été transmise et ne peut plus être modifiée');
        else setDonnees({ tableau, brouillon });
      })
      .catch((err) => !annule && setEchec(messageErreur(err, 'Chargement impossible')));
    return () => {
      annule = true;
    };
  }, [boutique.id, draftId]);

  if (echec) {
    return (
      <div className="py-16 text-center">
        <p className="text-sm text-gray-600">{echec}</p>
        <Link href={`/admin/${boutique.slug}/campagnes`} className="mt-4 inline-flex rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium hover:bg-gray-50">
          Mes campagnes
        </Link>
      </div>
    );
  }
  if (!donnees) {
    return (
      <div className="flex justify-center py-16">
        <div className="h-10 w-10 animate-spin rounded-full border-b-2 border-black"></div>
      </div>
    );
  }
  return <EditeurCampagne ctx={ctx} {...donnees} />;
}

export default function NouvelleCampagnePage() {
  return (
    <BoostPageShell titre="Ma campagne" sousTitre="Message, destinataires et envoi" sousChemin="/campagnes/new">
      {(ctx) => (
        <Suspense fallback={null}>
          <Chargement ctx={ctx} />
        </Suspense>
      )}
    </BoostPageShell>
  );
}
