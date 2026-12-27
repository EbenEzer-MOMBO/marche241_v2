'use client';

import { useEffect, useMemo, useState } from 'react';
import { FileUp, Loader2, Trash2 } from 'lucide-react';
import type { CampagneContact } from '@/lib/database-types';
import type { BoostPageContexte } from '@/components/admin/boost/BoostPageShell';
import { messageErreur } from '@/lib/services/boosts';
import { getContacts, importerContacts, supprimerContact } from '@/lib/services/campagnes';
import { decoderFichier, lireContacts } from '@/lib/utils/contacts-csv';

const AFFICHES = 50;

/** Liste de contacts de la boutique : import par copier-coller ou CSV, recherche et suppression. */
export default function ListeContacts({ ctx, nbClients, onChange }: { ctx: BoostPageContexte; nbClients: number; onChange: () => void }) {
  const { boutique, succes, erreur } = ctx;
  const [contacts, setContacts] = useState<CampagneContact[] | null>(null);
  const [ouvert, setOuvert] = useState(false);
  const [texte, setTexte] = useState('');
  const [accord, setAccord] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [recherche, setRecherche] = useState('');
  const [version, setVersion] = useState(0);

  useEffect(() => {
    getContacts(boutique.id)
      .then(setContacts)
      .catch((err) => {
        erreur(messageErreur(err, 'Impossible de charger vos contacts'));
        setContacts([]);
      });
  }, [boutique.id, erreur, version]);

  const { contacts: lus, lignesIgnorees } = useMemo(() => lireContacts(texte), [texte]);
  const trouves = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    return (contacts ?? []).filter((c) => !q || [c.nom, c.email, c.telephone].some((v) => v?.toLowerCase().includes(q)));
  }, [contacts, recherche]);

  const importer = async () => {
    setEnvoi(true);
    try {
      const r = await importerContacts(boutique.id, lus);
      succes(
        `${r.ajoutes} contact${r.ajoutes > 1 ? 's' : ''} ajouté${r.ajoutes > 1 ? 's' : ''}${r.ignores ? `, ${r.ignores} ignoré${r.ignores > 1 ? 's' : ''} (doublon ou coordonnée invalide)` : ''}`
      );
      setTexte('');
      setAccord(false);
      setOuvert(false);
    } catch (err) {
      erreur(messageErreur(err, 'Import impossible'));
    } finally {
      setEnvoi(false);
      setVersion((v) => v + 1);
      onChange();
    }
  };

  const supprimer = async (contact: CampagneContact) => {
    try {
      await supprimerContact(boutique.id, contact.id);
      setContacts((liste) => (liste ?? []).filter((c) => c.id !== contact.id));
      onChange();
    } catch (err) {
      erreur(messageErreur(err, 'Suppression impossible'));
    }
  };

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-gray-900">Mes contacts</h2>
          <p className="mt-0.5 text-sm text-gray-500">
            {nbClients} client{nbClients > 1 ? 's' : ''} avec un e-mail (ajoutés automatiquement après un achat) et {contacts?.length ?? 0} contact
            {(contacts?.length ?? 0) > 1 ? 's' : ''} importé{(contacts?.length ?? 0) > 1 ? 's' : ''}.
          </p>
        </div>
        <button type="button" onClick={() => setOuvert(!ouvert)} className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50">
          <FileUp className="h-4 w-4" /> Importer une liste
        </button>
      </div>

      {ouvert && (
        <div className="mt-4 space-y-3 rounded-lg bg-gray-50 p-3 sm:p-4">
          <label className="block text-sm font-medium text-gray-900">
            Collez vos contacts, un par ligne
            <textarea
              value={texte}
              onChange={(e) => setTexte(e.target.value)}
              rows={6}
              placeholder={'Léa Mba, lea@exemple.com, 077123456\nmarc@exemple.com'}
              className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-normal focus:border-black focus:outline-none focus:ring-1 focus:ring-black"
            />
          </label>
          <label className="block text-sm text-gray-600">
            ou choisissez un fichier CSV (depuis Excel : Enregistrer sous, CSV)
            <input
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              onChange={(e) => {
                const fichier = e.target.files?.[0];
                if (fichier) void fichier.arrayBuffer().then((octets) => setTexte(decoderFichier(octets)));
                e.target.value = '';
              }}
              className="mt-1 block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-gray-200 file:px-3 file:py-1.5 file:text-sm"
            />
          </label>
          {lignesIgnorees > 0 && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
              {lignesIgnorees} ligne{lignesIgnorees > 1 ? 's' : ''} sans e-mail ni numéro reconnu {lignesIgnorees > 1 ? 'seront ignorées' : 'sera ignorée'}.
            </p>
          )}
          <label className="flex items-start gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={accord} onChange={(e) => setAccord(e.target.checked)} className="mt-0.5" />
            Je confirme que ces personnes ont accepté de recevoir mes messages.
          </label>
          <button
            type="button"
            onClick={() => void importer()}
            disabled={!lus.length || !accord || envoi}
            className="inline-flex items-center gap-2 rounded-lg bg-black px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-40"
          >
            {envoi && <Loader2 className="h-4 w-4 animate-spin" />}
            {lus.length ? `Importer ${lus.length} contact${lus.length > 1 ? 's' : ''}` : 'Importer'}
          </button>
        </div>
      )}

      {!!contacts?.length && (
        <div className="mt-4">
          {contacts.length > 10 && (
            <input
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
              placeholder="Rechercher un contact"
              aria-label="Rechercher un contact"
              className="mb-2 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-black focus:outline-none focus:ring-1 focus:ring-black"
            />
          )}
          <ul className="max-h-72 divide-y divide-gray-100 overflow-y-auto">
            {trouves.slice(0, AFFICHES).map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-gray-900">{c.nom ?? c.email ?? `+${c.telephone}`}</p>
                  <p className="truncate text-xs text-gray-500">{[c.email, c.telephone && `+${c.telephone}`].filter(Boolean).join(' · ')}</p>
                </div>
                <button type="button" onClick={() => void supprimer(c)} aria-label={`Supprimer ${c.nom ?? c.email ?? c.telephone}`} className="rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600">
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
          {trouves.length > AFFICHES && <p className="mt-2 text-xs text-gray-500">{AFFICHES} contacts affichés sur {trouves.length} : utilisez la recherche.</p>}
        </div>
      )}
    </section>
  );
}
