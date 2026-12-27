/**
 * Campagnes e-mail et WhatsApp de la boutique.
 * Routes API : /campagnes (cf. marche241-api/src/routes/campagne.routes.ts, docs/CAMPAGNES_VENDEURS.md).
 */

import api, { ApiError } from '@/lib/api';
import type { AudienceCampagne, Campagne, CampagneContact, CanalCampagne, PackCampagne, SoldeCampagnes, StatutCampagne } from '@/lib/database-types';
import type { ContactSaisi } from '@/lib/utils/contacts-csv';

type Reponse<T> = { success: boolean; message?: string } & T;

function verifier<T extends { success: boolean; message?: string }>(r: T, defaut: string): T {
  if (!r.success) throw new Error(r.message || defaut);
  return r;
}

export interface TableauCampagnes {
  acces: { ouvert: boolean; raison: string | null; suspendu: boolean; whatsapp_actif: boolean };
  solde: SoldeCampagnes;
  packs: PackCampagne[];
  audiences: Record<CanalCampagne, Record<AudienceCampagne, number>>;
  campagnes: Campagne[];
}

export interface DonneesCampagne {
  canal: CanalCampagne;
  objet: string | null;
  message: string;
  image_url: string | null;
  texte_bouton: string | null;
  produit_id: number | null;
  audience: AudienceCampagne;
  envoyer_apres: string | null;
}

export async function getTableauCampagnes(boutiqueId: number): Promise<TableauCampagnes> {
  return verifier(await api.get<Reponse<TableauCampagnes>>(`/campagnes/boutique/${boutiqueId}`), 'Campagnes indisponibles');
}

export async function getCampagne(id: number): Promise<Campagne> {
  return verifier(await api.get<Reponse<{ campagne: Campagne }>>(`/campagnes/${id}`), 'Campagne introuvable').campagne;
}

/** Crée le brouillon, ou le met à jour si `id` est connu. */
export async function enregistrerCampagne(boutiqueId: number, id: number | null, donnees: DonneesCampagne): Promise<Campagne> {
  const r = id
    ? await api.put<Reponse<{ campagne: Campagne }>>(`/campagnes/${id}`, donnees)
    : await api.post<Reponse<{ campagne: Campagne }>>('/campagnes', { boutique_id: boutiqueId, ...donnees });
  return verifier(r, "Impossible d'enregistrer la campagne").campagne;
}

export async function supprimerCampagne(id: number): Promise<void> {
  verifier(await api.delete<Reponse<object>>(`/campagnes/${id}`), 'Impossible de supprimer la campagne');
}

export async function soumettreCampagne(id: number): Promise<Campagne> {
  const r = await api.post<Reponse<{ campagne: Campagne }>>(`/campagnes/${id}/soumettre`, { consentement: true });
  return verifier(r, 'Envoi en validation impossible').campagne;
}

export async function annulerCampagne(id: number): Promise<Campagne> {
  return verifier(await api.post<Reponse<{ campagne: Campagne }>>(`/campagnes/${id}/annuler`, {}), 'Annulation impossible').campagne;
}

export async function testerCampagne(id: number): Promise<string> {
  return verifier(await api.post<Reponse<object>>(`/campagnes/${id}/test`, {}), 'Envoi du test impossible').message ?? 'E-mail de test envoyé';
}

export async function getContacts(boutiqueId: number): Promise<CampagneContact[]> {
  return verifier(await api.get<Reponse<{ contacts: CampagneContact[] }>>(`/campagnes/boutique/${boutiqueId}/contacts`), 'Contacts indisponibles').contacts;
}

/** Contacts par requête : le corps JSON accepté par l'API est limité à 100 Ko. */
const TAILLE_LOT = 400;

export async function importerContacts(boutiqueId: number, contacts: ContactSaisi[]): Promise<{ ajoutes: number; ignores: number }> {
  let ajoutes = 0;
  for (let i = 0; i < contacts.length; i += TAILLE_LOT) {
    try {
      const r = await api.post<Reponse<{ ajoutes: number }>>(`/campagnes/boutique/${boutiqueId}/contacts`, {
        consentement: true,
        contacts: contacts.slice(i, i + TAILLE_LOT)
      });
      ajoutes += verifier(r, 'Import impossible').ajoutes;
    } catch (err) {
      // Lot sans aucune coordonnée valide : les suivants peuvent en contenir
      if (err instanceof ApiError && err.response?.code === 'CONTACTS_INVALIDES') continue;
      if (!ajoutes) throw err;
      throw new Error(`Import interrompu après ${ajoutes} contacts ajoutés. Relancez-le : les doublons seront ignorés.`);
    }
  }
  return { ajoutes, ignores: contacts.length - ajoutes };
}

export async function supprimerContact(boutiqueId: number, contactId: number): Promise<void> {
  verifier(await api.delete<Reponse<object>>(`/campagnes/boutique/${boutiqueId}/contacts/${contactId}`), 'Suppression impossible');
}

export async function acheterPack(
  boutiqueId: number,
  pack: string,
  demande: { mode: 'mobile' | 'carte'; operateur?: 'airtelmoney' | 'moovmoney'; msisdn?: string; return_url?: string }
): Promise<{ bill_id: string; url?: string }> {
  const r = await api.post<Reponse<{ bill_id: string; url?: string }>>('/campagnes/achats', { boutique_id: boutiqueId, pack, ...demande });
  return verifier(r, "Impossible d'initier le paiement");
}

// ---------------------------------------------------------------- Désinscription (public, lien signé)

export async function getDesinscriptionCampagnes(jeton: string): Promise<{ boutique: string; desinscrit: boolean }> {
  const r = await api.get<Reponse<{ boutique: string; desinscrit: boolean }>>(`/campagnes/desinscription?jeton=${encodeURIComponent(jeton)}`);
  return verifier(r, 'Lien de désinscription invalide');
}

export async function majDesinscriptionCampagnes(jeton: string, desinscrit: boolean): Promise<boolean> {
  const r = await api.post<Reponse<{ desinscrit: boolean }>>('/campagnes/desinscription', { jeton, desinscrit });
  return verifier(r, 'Impossible de mettre à jour la désinscription').desinscrit;
}

// ---------------------------------------------------------------- Affichage

export const LIBELLES_CANAL: Record<CanalCampagne, string> = { email: 'E-mail', whatsapp: 'WhatsApp' };

export const LIBELLES_AUDIENCE: Record<AudienceCampagne, string> = {
  tous: 'Tous mes contacts',
  acheteurs: 'Mes clients',
  importes: 'Ma liste importée'
};

export const LIBELLES_STATUT_CAMPAGNE: Record<StatutCampagne, string> = {
  brouillon: 'Brouillon',
  en_validation: 'En validation',
  refusee: 'À corriger',
  en_cours: 'Envoi en cours',
  terminee: 'Terminée',
  annulee: 'Annulée'
};

export const LONGUEUR_MAX_MESSAGE: Record<CanalCampagne, number> = { email: 5000, whatsapp: 500 };

export function titreCampagne(c: Campagne): string {
  return c.objet || c.message.replace(/\s+/g, ' ').trim().slice(0, 60) || 'Campagne sans titre';
}

/** Aperçu local : même règle que l'API pour {prenom}. */
export function personnaliserApercu(texte: string, prenom: string): string {
  return texte.replace(/\{prenom\}/gi, () => prenom);
}
