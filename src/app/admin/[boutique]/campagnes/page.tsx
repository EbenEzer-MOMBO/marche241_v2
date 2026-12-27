'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, Mail, MessageCircle, Plus, Send } from 'lucide-react';
import BoostPageShell, { BoostPageContexte } from '@/components/admin/boost/BoostPageShell';
import AchatPack from '@/components/admin/campagnes/AchatPack';
import ListeContacts from '@/components/admin/campagnes/ListeContacts';
import StatutCampagneBadge from '@/components/admin/campagnes/StatutCampagneBadge';
import type { Campagne } from '@/lib/database-types';
import { formaterNombre, messageErreur } from '@/lib/services/boosts';
import { getTableauCampagnes, TableauCampagnes, titreCampagne } from '@/lib/services/campagnes';

function resume(c: Campagne): string {
  if (c.statut === 'brouillon') return 'À terminer';
  if (c.statut === 'refusee') return c.note_revue ? `Motif : ${c.note_revue}` : 'À corriger';
  if (c.statut === 'en_validation') return `${formaterNombre(c.nb_destinataires)} destinataires, relecture par l’équipe Marché 241`;
  return `${formaterNombre(c.nb_envoyes)} envoyés sur ${formaterNombre(c.nb_destinataires)}`;
}

function Contenu({ ctx }: { ctx: BoostPageContexte }) {
  const { boutique, erreur } = ctx;
  const [tableau, setTableau] = useState<TableauCampagnes | null>(null);
  const [echec, setEchec] = useState(false);

  const charger = useCallback(() => {
    getTableauCampagnes(boutique.id)
      .then((t) => {
        setTableau(t);
        setEchec(false);
      })
      .catch((err) => {
        setEchec(true);
        erreur(messageErreur(err, 'Impossible de charger vos campagnes'));
      });
  }, [boutique.id, erreur]);
  useEffect(charger, [charger]);

  if (!tableau) {
    return echec ? (
      <div className="py-16 text-center">
        <p className="text-sm text-gray-600">Vos campagnes n’ont pas pu être chargées.</p>
        <button type="button" onClick={charger} className="mt-3 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium hover:bg-gray-50">
          Réessayer
        </button>
      </div>
    ) : (
      <div className="flex justify-center py-16">
        <div className="h-10 w-10 animate-spin rounded-full border-b-2 border-black"></div>
      </div>
    );
  }

  const { acces, solde, packs, audiences, campagnes } = tableau;
  if (!acces.ouvert) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center">
        <Send className="mx-auto mb-3 h-10 w-10 text-gray-300" />
        <p className="font-medium text-gray-900">Écrivez à vos clients par e-mail et WhatsApp</p>
        <p className="mt-1 text-sm text-gray-500">{acces.raison}. Pour en profiter dès maintenant, contactez l’équipe Marché 241.</p>
        <a href="mailto:contact@marche241.ga" className="mt-5 inline-flex rounded-lg bg-black px-4 py-2 text-sm font-medium text-white hover:bg-gray-800">
          Contacter l’équipe
        </a>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {acces.suspendu && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Les envois sont momentanément suspendus. Vos brouillons et vos crédits sont conservés.</p>}

      {!acces.whatsapp_actif && <p className="rounded-lg bg-gray-100 px-3 py-2 text-sm text-gray-700">L’envoi par WhatsApp ouvre bientôt. Vos crédits WhatsApp restent disponibles jusque-là.</p>}

      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        {([['Crédits e-mail', solde.emails, Mail], ['Crédits WhatsApp', solde.whatsapp, MessageCircle]] as const).map(([libelle, valeur, Icone]) => (
          <div key={libelle} className="rounded-xl border border-gray-200 bg-white p-3 sm:p-4">
            <p className="flex items-center gap-1.5 text-xs text-gray-500">
              <Icone className="h-4 w-4" /> {libelle}
            </p>
            <p className="mt-1 text-xl font-bold text-gray-900">{formaterNombre(valeur)}</p>
          </div>
        ))}
      </div>

      <section>
        <h2 className="mb-2 font-semibold text-gray-900">Mes campagnes</h2>
        {campagnes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center">
            <p className="font-medium text-gray-900">Aucune campagne pour le moment</p>
            <p className="mt-1 text-sm text-gray-500">Annoncez un événement, une nouveauté ou une promotion à vos contacts.</p>
            <Link href={`/admin/${boutique.slug}/campagnes/new`} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-black px-4 py-2 text-sm font-medium text-white hover:bg-gray-800">
              <Plus className="h-4 w-4" /> Créer ma première campagne
            </Link>
          </div>
        ) : (
          <ul className="space-y-2">
            {campagnes.map((c) => {
              const Icone = c.canal === 'email' ? Mail : MessageCircle;
              const modifiable = c.statut === 'brouillon' || c.statut === 'refusee';
              return (
                <li key={c.id}>
                  <Link
                    href={`/admin/${boutique.slug}/campagnes/${modifiable ? `new?draftId=${c.id}` : c.id}`}
                    className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white p-3 hover:border-gray-400 sm:p-4"
                  >
                    <Icone className="h-5 w-5 flex-shrink-0 text-gray-400" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate font-medium text-gray-900">{titreCampagne(c)}</p>
                        <StatutCampagneBadge statut={c.statut} />
                      </div>
                      <p className="truncate text-xs text-gray-500">{resume(c)}</p>
                    </div>
                    <ChevronRight className="h-5 w-5 flex-shrink-0 text-gray-400" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <ListeContacts ctx={ctx} nbClients={audiences.email.acheteurs} onChange={charger} />
      <AchatPack ctx={ctx} packs={packs} onCredite={charger} />
    </div>
  );
}

export default function CampagnesPage() {
  return (
    <BoostPageShell
      titre="Campagnes"
      sousTitre="Écrivez à vos clients par e-mail et WhatsApp"
      sousChemin="/campagnes"
      actions={({ boutique }) => (
        <Link href={`/admin/${boutique.slug}/campagnes/new`} aria-label="Nouvelle campagne" className="inline-flex items-center gap-2 rounded-lg bg-black px-3 py-2 text-sm font-medium text-white hover:bg-gray-800 lg:px-4">
          <Plus className="h-4 w-4" />
          <span className="hidden sm:inline">Nouvelle campagne</span>
        </Link>
      )}
    >
      {(ctx) => (
        <Suspense fallback={null}>
          <Contenu ctx={ctx} />
        </Suspense>
      )}
    </BoostPageShell>
  );
}
