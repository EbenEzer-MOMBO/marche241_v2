'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import type { PackCampagne } from '@/lib/database-types';
import type { BoostPageContexte } from '@/components/admin/boost/BoostPageShell';
import PaymentCountdown from '@/components/ui/PaymentCountdown';
import { useMoovDisponible } from '@/hooks/useMoovDisponible';
import { invaliderCacheGet } from '@/lib/api';
import { formaterFcfa, formaterNombre, messageErreur } from '@/lib/services/boosts';
import { acheterPack } from '@/lib/services/campagnes';
import { verifierPaiementEnBoucle } from '@/lib/services/paiements';
import { MobileMoneyOperator, msisdnPlaceholder, normalizeMsisdnInput, validateMsisdn } from '@/lib/utils/mobileMoneyMsisdn';

const MOYENS = [
  ['airtel', 'Airtel Money'],
  ['moov', 'Moov Money'],
  ['carte', 'Carte bancaire']
] as const;

const estPaye = (statut?: string) => statut === 'paye' || statut === 'paid' || statut === 'processed';

/** Achat d'un pack de crédits d'envoi par mobile money ou carte. */
export default function AchatPack({ ctx, packs, onCredite }: { ctx: BoostPageContexte; packs: PackCampagne[]; onCredite: () => void }) {
  const { boutique, succes, erreur } = ctx;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pack, setPack] = useState<PackCampagne | null>(null);
  const [moyen, setMoyen] = useState<MobileMoneyOperator | 'carte'>('airtel');
  const [msisdn, setMsisdn] = useState('');
  const [enCours, setEnCours] = useState(false);
  const [decompte, setDecompte] = useState(false);
  const retourCarte = searchParams.get('paiement') === 'carte' && !!searchParams.get('bill_id');
  const annulation = useRef({ cancelled: false });
  const retourTraite = useRef(false);
  const { moovDisponible, actualiserMoov } = useMoovDisponible();
  if (!moovDisponible && moyen === 'moov') setMoyen('airtel');

  // Retour de la page de paiement carte : ?paiement=carte&bill_id=…
  useEffect(() => {
    const billId = searchParams.get('bill_id');
    if (searchParams.get('paiement') !== 'carte' || !billId || retourTraite.current) return;
    retourTraite.current = true;
    verifierPaiementEnBoucle(billId, 60000, 5000)
      .then((r) => {
        if (!estPaye(r.status)) return erreur(r.message || 'Paiement par carte non confirmé');
        succes('Vos crédits ont été ajoutés', 'Paiement confirmé');
        invaliderCacheGet();
        onCredite();
      })
      .catch(() => erreur('Vérification du paiement impossible'))
      .finally(() => router.replace(pathname));
  }, [searchParams, router, pathname, succes, erreur, onCredite]);

  const erreurNumero = moyen === 'carte' ? '' : validateMsisdn(msisdn, moyen);
  const peutPayer = moyen === 'carte' || (msisdn.length === 9 && !erreurNumero);

  const payer = async () => {
    if (!pack || !peutPayer) return;
    setEnCours(true);
    const signal = { cancelled: false };
    annulation.current = signal;
    try {
      if (moyen === 'carte') {
        const r = await acheterPack(boutique.id, pack.code, { mode: 'carte', return_url: `${window.location.origin}${pathname}?paiement=carte` });
        if (r.url) window.location.href = r.url;
        return;
      }
      const r = await acheterPack(boutique.id, pack.code, { mode: 'mobile', operateur: moyen === 'moov' ? 'moovmoney' : 'airtelmoney', msisdn });
      setDecompte(true);
      const verification = await verifierPaiementEnBoucle(r.bill_id, 120000, 5000, signal);
      if (estPaye(verification.status)) {
        succes('Vos crédits ont été ajoutés', 'Paiement confirmé');
        setPack(null);
        invaliderCacheGet();
        onCredite();
      } else if (!signal.cancelled) {
        erreur(verification.message || 'Paiement non confirmé. Vous pouvez réessayer.', 'Paiement');
      }
    } catch (err) {
      if (!signal.cancelled) erreur(messageErreur(err, 'Paiement impossible'));
      if (moyen === 'moov') void actualiserMoov();
    } finally {
      // Un paiement annulé puis relancé ne doit pas fermer le décompte du nouveau
      if (annulation.current === signal) {
        setDecompte(false);
        setEnCours(false);
      }
    }
  };

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
      {decompte && (
        <PaymentCountdown
          duration={120}
          onComplete={() => setDecompte(false)}
          onCancel={() => {
            annulation.current.cancelled = true;
            setDecompte(false);
            setEnCours(false);
          }}
          paymentMethod={moyen === 'moov' ? 'Moov Money' : 'Airtel Money'}
          phoneNumber={msisdn}
        />
      )}
      <h2 className="font-semibold text-gray-900">Ajouter des crédits</h2>
      <p className="mt-0.5 text-sm text-gray-500">Un crédit vaut un message. Sans abonnement, sans date limite.</p>

      {retourCarte && (
        <p className="mt-3 flex items-center gap-2 rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-800" role="status">
          <Loader2 className="h-4 w-4 flex-shrink-0 animate-spin" /> Vérification de votre paiement par carte…
        </p>
      )}

      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {packs.map((p) => (
          <button
            key={p.code}
            type="button"
            aria-pressed={pack?.code === p.code}
            onClick={() => setPack(pack?.code === p.code ? null : p)}
            className={`rounded-lg border p-3 text-left ${pack?.code === p.code ? 'border-black ring-1 ring-black' : 'border-gray-200 hover:border-gray-400'}`}
          >
            <span className="block text-sm text-gray-600">{p.nom}</span>
            <span className="block text-lg font-bold text-gray-900">{formaterFcfa(p.prix_fcfa)}</span>
            <span className="mt-1 block text-xs text-gray-600">{formaterNombre(p.emails)} e-mails</span>
            <span className="block text-xs text-gray-600">{formaterNombre(p.whatsapp)} messages WhatsApp</span>
          </button>
        ))}
      </div>

      {pack && (
        <div className="mt-4 space-y-3 border-t border-gray-100 pt-4">
          <div className="grid grid-cols-3 gap-2">
            {MOYENS.map(([code, libelle]) => {
              const coupe = code === 'moov' && !moovDisponible;
              return (
                <button
                  key={code}
                  type="button"
                  disabled={coupe}
                  onClick={() => setMoyen(code)}
                  className={`rounded-lg border px-2 py-2.5 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm ${
                    moyen === code ? 'border-black bg-black text-white' : 'border-gray-300 bg-white text-gray-700'
                  }`}
                >
                  {coupe ? 'Moov indisponible' : libelle}
                </button>
              );
            })}
          </div>
          {moyen !== 'carte' && (
            <label className="block text-sm font-medium text-gray-900">
              Numéro {moyen === 'moov' ? 'Moov' : 'Airtel'} Money
              <input
                value={msisdn}
                onChange={(e) => setMsisdn(normalizeMsisdnInput(e.target.value))}
                placeholder={msisdnPlaceholder(moyen)}
                inputMode="numeric"
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-normal focus:border-black focus:outline-none focus:ring-1 focus:ring-black"
              />
              {msisdn && erreurNumero && <span className="mt-1 block text-xs font-normal text-red-600">{erreurNumero}</span>}
            </label>
          )}
          <button
            type="button"
            onClick={() => void payer()}
            disabled={!peutPayer || enCours || retourCarte}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-black px-5 py-2.5 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-40 sm:w-auto"
          >
            {enCours && <Loader2 className="h-4 w-4 animate-spin" />} Payer {formaterFcfa(pack.prix_fcfa)}
          </button>
        </div>
      )}
    </section>
  );
}
