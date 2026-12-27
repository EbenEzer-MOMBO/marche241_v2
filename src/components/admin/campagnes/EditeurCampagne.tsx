'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ImagePlus, Loader2, Mail, MessageCircle, Send, Trash2 } from 'lucide-react';
import type { AudienceCampagne, Campagne, ProduitDB } from '@/lib/database-types';
import type { BoostPageContexte } from '@/components/admin/boost/BoostPageShell';
import { erreursDeChamps, formaterNombre, messageErreur } from '@/lib/services/boosts';
import {
  DonneesCampagne,
  enregistrerCampagne,
  LIBELLES_AUDIENCE,
  LIBELLES_CANAL,
  LONGUEUR_MAX_MESSAGE,
  soumettreCampagne,
  supprimerCampagne,
  TableauCampagnes,
  testerCampagne
} from '@/lib/services/campagnes';
import { getProduitsParBoutique } from '@/lib/services/products';
import { uploadImage } from '@/lib/services/upload';
import ApercuCampagne from './ApercuCampagne';

const TYPES_IMAGE = ['image/jpeg', 'image/png', 'image/webp'];
const POIDS_MAX_MO = 5;
const classeInput =
  'mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-normal focus:border-black focus:outline-none focus:ring-1 focus:ring-black';

/** Valeur d'un champ datetime-local (heure de l'appareil) à partir d'une date ISO. */
function versChampDate(date: string | Date | null): string {
  if (!date) return '';
  const d = new Date(date);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function depuisCampagne(c: Campagne | null): DonneesCampagne {
  return {
    canal: c?.canal ?? 'email',
    objet: c?.objet ?? '',
    message: c?.message ?? '',
    image_url: c?.image_url ?? null,
    texte_bouton: c?.texte_bouton ?? '',
    produit_id: c?.produit_id ?? null,
    audience: c?.audience ?? 'tous',
    envoyer_apres: c?.envoyer_apres ? new Date(c.envoyer_apres).toISOString() : null
  };
}

export default function EditeurCampagne({ ctx, tableau, brouillon }: { ctx: BoostPageContexte; tableau: TableauCampagnes; brouillon: Campagne | null }) {
  const { boutique, succes, erreur } = ctx;
  const router = useRouter();
  const [form, setForm] = useState<DonneesCampagne>(() => depuisCampagne(brouillon));
  const [enregistre, setEnregistre] = useState(form);
  const [id, setId] = useState<number | null>(brouillon?.id ?? null);
  const [produits, setProduits] = useState<ProduitDB[]>([]);
  const [accord, setAccord] = useState(false);
  const [action, setAction] = useState<'brouillon' | 'test' | 'soumettre' | 'image' | null>(null);
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const zoneMessage = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    getProduitsParBoutique(boutique.id, { limite: 100 })
      .then((r) => setProduits((r.donnees ?? []).filter((p) => p.statut === 'actif')))
      .catch(() => setProduits([]));
  }, [boutique.id]);

  const maj = (partiel: Partial<DonneesCampagne>) => setForm((f) => ({ ...f, ...partiel }));
  const comptes = tableau.audiences[form.canal];
  const nombre = comptes[form.audience];
  const solde = form.canal === 'email' ? tableau.solde.emails : tableau.solde.whatsapp;
  const longueurMax = LONGUEUR_MAX_MESSAGE[form.canal];
  const page = `/admin/${boutique.slug}/campagnes`;

  const insererPrenom = () => {
    const zone = zoneMessage.current;
    const position = zone?.selectionStart ?? form.message.length;
    maj({ message: `${form.message.slice(0, position)}{prenom}${form.message.slice(zone?.selectionEnd ?? position)}` });
    zone?.focus();
  };

  const choisirImage = async (fichier: File | undefined) => {
    if (!fichier) return;
    if (!TYPES_IMAGE.includes(fichier.type) || fichier.size > POIDS_MAX_MO * 1024 * 1024) {
      erreur(`Image JPG, PNG ou WebP de ${POIDS_MAX_MO} Mo maximum`);
      return;
    }
    setAction('image');
    try {
      maj({ image_url: (await uploadImage(fichier, boutique.slug, 'campagnes')).url });
    } catch (err) {
      erreur(messageErreur(err, "Échec de l'envoi de l'image"));
    } finally {
      setAction(null);
    }
  };

  /** Enregistre puis exécute la suite ; les erreurs de champs de l'API s'affichent sous les champs. */
  const executer = async (nom: 'brouillon' | 'test' | 'soumettre', suite: (campagne: Campagne) => Promise<void> | void) => {
    setAction(nom);
    setErreurs({});
    try {
      const campagne = await enregistrerCampagne(boutique.id, id, form);
      setEnregistre(form);
      if (!id) {
        setId(campagne.id);
        window.history.replaceState(null, '', `${page}/new?draftId=${campagne.id}`);
      }
      await suite(campagne);
    } catch (err) {
      setErreurs(Object.fromEntries(erreursDeChamps(err).map((e) => [e.field, e.message])));
      erreur(messageErreur(err, 'Enregistrement impossible'));
    } finally {
      setAction(null);
    }
  };

  /** Retour à la liste sans perdre le texte : les changements sont gardés en brouillon. */
  const quitter = () => {
    const contenuSaisi = form.message.trim() || form.objet?.trim() || form.image_url;
    if (form === enregistre || (!id && !contenuSaisi)) router.push(page);
    else void executer('brouillon', () => router.push(page));
  };

  const soumettre = () =>
    executer('soumettre', async (campagne) => {
      await soumettreCampagne(campagne.id);
      succes('L’équipe Marché 241 relit votre campagne avant l’envoi', 'Campagne transmise');
      router.push(`${page}/${campagne.id}`);
    });

  const supprimer = async () => {
    if (!id) return;
    try {
      await supprimerCampagne(id);
      router.push(page);
    } catch (err) {
      erreur(messageErreur(err, 'Suppression impossible'));
    }
  };

  return (
    <div className="mx-auto max-w-5xl">
      <button type="button" onClick={quitter} disabled={action !== null} className="mb-4 -ml-2 inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm text-gray-600 hover:bg-gray-100 hover:text-gray-900">
        <ArrowLeft className="h-4 w-4" /> Mes campagnes
      </button>

      {brouillon?.statut === 'refusee' && brouillon.note_revue && (
        <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">À corriger avant un nouvel envoi : {brouillon.note_revue}</p>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-5">
          <section className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
            <h2 className="font-semibold text-gray-900">Canal et destinataires</h2>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {(['email', 'whatsapp'] as const).map((canal) => {
                const ferme = canal === 'whatsapp' && !tableau.acces.whatsapp_actif;
                const Icone = canal === 'email' ? Mail : MessageCircle;
                return (
                  <button
                    key={canal}
                    type="button"
                    disabled={ferme}
                    aria-pressed={form.canal === canal}
                    onClick={() => maj({ canal })}
                    className={`flex items-center gap-2 rounded-lg border p-3 text-left text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${
                      form.canal === canal ? 'border-black ring-1 ring-black' : 'border-gray-200 hover:border-gray-400'
                    }`}
                  >
                    <Icone className="h-5 w-5 flex-shrink-0" />
                    <span>
                      {LIBELLES_CANAL[canal]}
                      {ferme && <span className="block text-xs font-normal text-gray-500">Bientôt disponible</span>}
                    </span>
                  </button>
                );
              })}
            </div>
            <label className="mt-4 block text-sm font-medium text-gray-900">
              Envoyer à
              <select value={form.audience} onChange={(e) => maj({ audience: e.target.value as AudienceCampagne })} className={classeInput}>
                {(['tous', 'acheteurs', 'importes'] as const).map((a) => (
                  <option key={a} value={a}>
                    {LIBELLES_AUDIENCE[a]} ({formaterNombre(comptes[a])})
                  </option>
                ))}
              </select>
            </label>
            <p className={`mt-2 text-sm ${nombre > solde ? 'text-red-700' : 'text-gray-600'}`}>
              {formaterNombre(nombre)} message{nombre > 1 ? 's' : ''} à envoyer, {formaterNombre(solde)} crédit{solde > 1 ? 's' : ''} disponible{solde > 1 ? 's' : ''}.{' '}
              {(nombre > solde || nombre === 0) && (
                <button type="button" onClick={quitter} disabled={action !== null} className="font-medium underline">
                  {nombre === 0 ? 'Importer des contacts' : 'Ajouter des crédits'}
                </button>
              )}
            </p>
          </section>

          <section className="space-y-4 rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
            <h2 className="font-semibold text-gray-900">Message</h2>
            {form.canal === 'email' && (
              <label className="block text-sm font-medium text-gray-900">
                Objet
                <input value={form.objet ?? ''} maxLength={120} onChange={(e) => maj({ objet: e.target.value })} className={classeInput} placeholder="Les places pour la masterclass sont ouvertes" />
                {erreurs.objet && <span className="mt-1 block text-xs font-normal text-red-600">{erreurs.objet}</span>}
              </label>
            )}
            <div>
              <div className="flex items-end justify-between gap-2">
                <label htmlFor="message-campagne" className="text-sm font-medium text-gray-900">
                  Texte
                </label>
                <button type="button" onClick={insererPrenom} className="text-xs font-medium text-gray-600 underline hover:text-black">
                  Insérer le prénom
                </button>
              </div>
              <textarea
                id="message-campagne"
                ref={zoneMessage}
                value={form.message}
                maxLength={longueurMax}
                rows={form.canal === 'email' ? 9 : 5}
                onChange={(e) => maj({ message: e.target.value })}
                className={classeInput}
                placeholder="Bonjour {prenom}, …"
              />
              <p className="text-right text-xs text-gray-400">
                {form.message.length} / {longueurMax}
              </p>
              {erreurs.message && <p className="text-xs text-red-600">{erreurs.message}</p>}
              {form.canal === 'whatsapp' && <p className="text-xs text-gray-500">WhatsApp supprime les retours à la ligne : écrivez un texte court, en un seul paragraphe.</p>}
            </div>

            {form.canal === 'email' && (
              <div>
                <p className="text-sm font-medium text-gray-900">Image (facultatif)</p>
                {form.image_url ? (
                  <button type="button" onClick={() => maj({ image_url: null })} className="mt-1 inline-flex items-center gap-1.5 text-sm text-gray-600 hover:text-red-600">
                    <Trash2 className="h-4 w-4" /> Retirer l’image
                  </button>
                ) : (
                  <label className="mt-1 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-gray-300 p-4 text-sm text-gray-600 hover:bg-gray-50">
                    {action === 'image' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
                    Choisir une image
                    <input type="file" accept={TYPES_IMAGE.join(',')} className="sr-only" onChange={(e) => void choisirImage(e.target.files?.[0])} />
                  </label>
                )}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium text-gray-900">
                Le bouton ouvre
                <select value={form.produit_id ?? ''} onChange={(e) => maj({ produit_id: Number(e.target.value) || null })} className={classeInput}>
                  <option value="">Ma boutique</option>
                  {produits.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nom}
                    </option>
                  ))}
                </select>
              </label>
              {form.canal === 'email' && (
                <label className="block text-sm font-medium text-gray-900">
                  Texte du bouton
                  <input value={form.texte_bouton ?? ''} maxLength={30} onChange={(e) => maj({ texte_bouton: e.target.value })} className={classeInput} placeholder="Découvrir" />
                </label>
              )}
            </div>
          </section>

          <section className="space-y-4 rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
            <h2 className="font-semibold text-gray-900">Envoi</h2>
            <label className="block text-sm font-medium text-gray-900">
              Pas avant le (facultatif)
              <input
                type="datetime-local"
                value={versChampDate(form.envoyer_apres)}
                onChange={(e) => maj({ envoyer_apres: e.target.value ? new Date(e.target.value).toISOString() : null })}
                className={classeInput}
              />
              <span className="mt-1 block text-xs font-normal text-gray-500">
                Les messages partent entre 8 h et 20 h, après validation par l’équipe. Une grande liste peut s’étaler sur plusieurs jours.
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={accord} onChange={(e) => setAccord(e.target.checked)} className="mt-0.5" />
              Je confirme que ces personnes ont accepté de recevoir mes messages.
            </label>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <button
                type="button"
                onClick={() => void soumettre()}
                disabled={!accord || nombre === 0 || nombre > solde || action !== null || tableau.acces.suspendu}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-black px-5 py-2.5 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-40"
              >
                {action === 'soumettre' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Envoyer en validation
              </button>
              {form.canal === 'email' && (
                <button
                  type="button"
                  onClick={() => void executer('test', async (c) => succes(await testerCampagne(c.id)))}
                  disabled={action !== null}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50"
                >
                  {action === 'test' && <Loader2 className="h-4 w-4 animate-spin" />} M’envoyer un test
                </button>
              )}
              <button
                type="button"
                onClick={() => void executer('brouillon', () => succes('Brouillon enregistré'))}
                disabled={action !== null}
                className="rounded-lg px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-50"
              >
                Enregistrer le brouillon
              </button>
              {id && (
                <button type="button" onClick={() => void supprimer()} disabled={action !== null} aria-label="Supprimer la campagne" className="self-center rounded-lg p-2.5 text-gray-400 hover:bg-red-50 hover:text-red-600 sm:ml-auto">
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </section>
        </div>

        <aside className="lg:sticky lg:top-0 lg:self-start">
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">Aperçu</p>
          <ApercuCampagne canal={form.canal} boutiqueNom={boutique.nom} objet={form.objet ?? ''} message={form.message} imageUrl={form.image_url} texteBouton={form.texte_bouton ?? ''} />
        </aside>
      </div>
    </div>
  );
}
