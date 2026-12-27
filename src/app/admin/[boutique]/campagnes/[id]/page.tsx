'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import BoostPageShell, { BoostPageContexte } from '@/components/admin/boost/BoostPageShell';
import ApercuCampagne from '@/components/admin/campagnes/ApercuCampagne';
import StatutCampagneBadge from '@/components/admin/campagnes/StatutCampagneBadge';
import type { Campagne } from '@/lib/database-types';
import { formaterNombre, messageErreur } from '@/lib/services/boosts';
import { annulerCampagne, getCampagne, LIBELLES_AUDIENCE, LIBELLES_CANAL, titreCampagne } from '@/lib/services/campagnes';

const formaterDate = (d: string | Date) => new Date(d).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

function Detail({ ctx }: { ctx: BoostPageContexte }) {
  const { boutique, succes, erreur } = ctx;
  const id = Number(useParams().id);
  const router = useRouter();
  const [campagne, setCampagne] = useState<Campagne | null>(null);
  const [annulation, setAnnulation] = useState(false);
  const page = `/admin/${boutique.slug}/campagnes`;

  const charger = useCallback(async () => {
    try {
      const c = await getCampagne(id);
      if (c.statut === 'brouillon' || c.statut === 'refusee') router.replace(`${page}/new?draftId=${id}`);
      else setCampagne(c);
    } catch (err) {
      erreur(messageErreur(err, 'Campagne introuvable'));
      router.push(page);
    }
  }, [id, page, router, erreur]);
  useEffect(() => {
    void charger();
  }, [charger]);

  if (!campagne) {
    return (
      <div className="flex justify-center py-16">
        <div className="h-10 w-10 animate-spin rounded-full border-b-2 border-black"></div>
      </div>
    );
  }

  const annuler = async () => {
    setAnnulation(true);
    try {
      setCampagne(await annulerCampagne(id));
      succes('Campagne annulée, vos crédits ont été rendus');
    } catch (err) {
      erreur(messageErreur(err, 'Annulation impossible'));
      void charger();
    } finally {
      setAnnulation(false);
    }
  };

  const c = campagne;
  const traites = c.nb_envoyes + c.nb_non_envoyes;
  const progression = c.nb_destinataires ? Math.round((traites / c.nb_destinataires) * 100) : 0;
  const programmee = c.envoyer_apres && new Date(c.envoyer_apres) > new Date();
  const explication =
    c.statut === 'en_validation'
      ? 'L’équipe Marché 241 relit votre message avant l’envoi. Vous serez prévenu dès sa validation.'
      : c.statut === 'en_cours'
        ? programmee
          ? `Validée : l’envoi commencera le ${formaterDate(c.envoyer_apres as string)}.`
          : 'Les messages partent progressivement, entre 8 h et 20 h.'
        : c.statut === 'annulee'
          ? `Campagne annulée${c.note_revue ? ` : ${c.note_revue}` : ''}.`
          : 'Envoi terminé.';

  return (
    <div className="mx-auto max-w-5xl">
      <Link href={page} className="mb-4 -ml-2 inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm text-gray-600 hover:bg-gray-100 hover:text-gray-900">
        <ArrowLeft className="h-4 w-4" /> Mes campagnes
      </Link>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section className="self-start rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="min-w-0 break-words text-lg font-semibold text-gray-900">{titreCampagne(c)}</h2>
            <StatutCampagneBadge statut={c.statut} />
          </div>
          <p className="mt-1 text-sm text-gray-600">{explication}</p>
          {c.statut !== 'en_validation' && (
            <div className="mt-4">
              <div className="h-2 overflow-hidden rounded-full bg-gray-100" role="progressbar" aria-valuenow={progression} aria-valuemin={0} aria-valuemax={100} aria-label="Avancement de l’envoi">
                <div className="h-full rounded-full bg-black" style={{ width: `${progression}%` }} />
              </div>
            </div>
          )}
          <dl className="mt-4 space-y-2 text-sm">
            {(
              [
                ['Canal', LIBELLES_CANAL[c.canal]],
                ['Destinataires', `${formaterNombre(c.nb_destinataires)} (${LIBELLES_AUDIENCE[c.audience].toLowerCase()})`],
                ...(c.statut === 'en_validation' ? [] : [['Envoyés', formaterNombre(c.nb_envoyes)]]),
                ...(c.nb_non_envoyes ? [['Non envoyés, crédits rendus', formaterNombre(c.nb_non_envoyes)]] : []),
                ['Le bouton ouvre', c.produit_nom ?? 'Ma boutique'],
                ...(c.date_soumission ? [['Transmise le', formaterDate(c.date_soumission)]] : [])
              ] as string[][]
            ).map(([libelle, valeur]) => (
              <div key={libelle} className="flex justify-between gap-3">
                <dt className="text-gray-500">{libelle}</dt>
                <dd className="text-right font-medium text-gray-900">{valeur}</dd>
              </div>
            ))}
          </dl>
          {c.statut === 'en_validation' && (
            <button type="button" onClick={() => void annuler()} disabled={annulation} className="mt-5 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50">
              Annuler la campagne
            </button>
          )}
        </section>
        <ApercuCampagne canal={c.canal} boutiqueNom={boutique.nom} objet={c.objet ?? ''} message={c.message} imageUrl={c.image_url} texteBouton={c.texte_bouton ?? ''} />
      </div>
    </div>
  );
}

export default function DetailCampagnePage() {
  const { id } = useParams();
  return (
    <BoostPageShell titre="Ma campagne" sousTitre="Suivi de l’envoi" sousChemin={`/campagnes/${id}`}>
      {(ctx) => <Detail ctx={ctx} />}
    </BoostPageShell>
  );
}
