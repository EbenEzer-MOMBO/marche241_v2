import type { CanalCampagne } from '@/lib/database-types';
import { personnaliserApercu } from '@/lib/services/campagnes';

const PRENOM_EXEMPLE = 'Awa';

/** Aperçu approché du message reçu ; le rendu exact de l'e-mail se vérifie avec l'envoi de test. */
export default function ApercuCampagne({
  canal,
  boutiqueNom,
  objet,
  message,
  imageUrl,
  texteBouton
}: {
  canal: CanalCampagne;
  boutiqueNom: string;
  objet: string;
  message: string;
  imageUrl: string | null;
  texteBouton: string;
}) {
  const texte = personnaliserApercu(message, PRENOM_EXEMPLE) || 'Votre message apparaîtra ici.';
  if (canal === 'whatsapp') {
    return (
      <div className="rounded-xl bg-[#efe7dd] p-4">
        <div className="max-w-sm overflow-hidden rounded-lg bg-white text-sm text-gray-900 shadow-sm">
          <div className="space-y-2 break-words p-3">
            <p>Bonjour, un message de {boutiqueNom}, boutique présente sur Marché 241 :</p>
            <p>{texte.replace(/\s+/g, ' ')}</p>
            <p>Pour ne plus recevoir ces messages, répondez STOP.</p>
          </div>
          <p className="border-t border-gray-100 py-2 text-center font-medium text-sky-600">Voir</p>
        </div>
      </div>
    );
  }
  return (
    <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
      <div className="border-b border-gray-100 bg-gray-50 px-4 py-2.5 text-xs text-gray-500">
        <p className="truncate">De : {boutiqueNom} via Marché 241</p>
        <p className="truncate font-medium text-gray-900">{personnaliserApercu(objet, PRENOM_EXEMPLE) || 'Objet de l’e-mail'}</p>
      </div>
      <div className="space-y-4 p-4">
        <p className="break-words text-lg font-bold text-gray-900">{personnaliserApercu(objet, PRENOM_EXEMPLE) || 'Objet de l’e-mail'}</p>
        {imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageUrl} alt="" className="w-full rounded-lg" />
        )}
        <p className="whitespace-pre-line break-words text-sm leading-6 text-gray-600">{texte}</p>
        <p className="rounded-lg bg-[#508e27] py-2.5 text-center text-sm font-bold text-white">{texteBouton || 'Découvrir'}</p>
        <p className="text-xs text-gray-400">
          Vous recevez cet e-mail car vous êtes client ou contact de {boutiqueNom}. <span className="underline">Ne plus recevoir ces e-mails</span>
        </p>
      </div>
    </div>
  );
}
