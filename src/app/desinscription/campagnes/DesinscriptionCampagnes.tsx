'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ApiError } from '@/lib/api';
import { getDesinscriptionCampagnes, majDesinscriptionCampagnes } from '@/lib/services/campagnes';

const TITRE = 'text-[20px] font-semibold text-[#17181a]';
const TEXTE = 'mx-auto mt-2 max-w-sm text-[14px] leading-[1.6] text-[#5f6369]';

export function DesinscriptionCampagnes() {
  const jeton = useSearchParams().get('jeton') ?? '';
  const [etat, setEtat] = useState<{ boutique: string; desinscrit: boolean } | null>(null);
  const [echec, setEchec] = useState<'invalide' | 'connexion' | null>(jeton ? null : 'invalide');
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    if (!jeton) return;
    getDesinscriptionCampagnes(jeton)
      .then(setEtat)
      .catch((err) => setEchec(err instanceof ApiError && err.status === 400 ? 'invalide' : 'connexion'));
  }, [jeton]);

  const changer = async (desinscrit: boolean) => {
    if (!etat) return;
    setEnvoi(true);
    try {
      setEtat({ ...etat, desinscrit: await majDesinscriptionCampagnes(jeton, desinscrit) });
    } catch {
      setEchec('connexion');
    } finally {
      setEnvoi(false);
    }
  };

  if (echec) {
    return (
      <>
        <h1 className={TITRE}>{echec === 'invalide' ? 'Lien invalide' : 'Impossible de continuer'}</h1>
        <p className={TEXTE}>{echec === 'invalide' ? 'Ouvrez le lien depuis le dernier e-mail reçu.' : 'La connexion a échoué. Rechargez la page dans un instant.'}</p>
      </>
    );
  }
  if (!etat) return <p className="text-sm text-[#5f6369]">Vérification du lien…</p>;

  return (
    <div aria-live="polite">
      <h1 className={TITRE}>{etat.desinscrit ? 'Vous êtes désinscrit' : 'Ne plus recevoir ces e-mails ?'}</h1>
      <p className={TEXTE}>
        {etat.desinscrit
          ? `${etat.boutique} ne vous enverra plus d’annonces par e-mail. Vous recevrez toujours les messages liés à vos commandes.`
          : `Vous ne recevrez plus les annonces de ${etat.boutique}. Les messages liés à vos commandes ne changent pas.`}
      </p>
      <button
        type="button"
        disabled={envoi}
        onClick={() => void changer(!etat.desinscrit)}
        className={`mt-6 rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-60 ${etat.desinscrit ? 'border border-[#d9d7d2] text-[#17181a]' : 'bg-[#17181a] text-white'}`}
      >
        {envoi ? 'Enregistrement…' : etat.desinscrit ? 'Me réinscrire' : 'Me désinscrire'}
      </button>
    </div>
  );
}
