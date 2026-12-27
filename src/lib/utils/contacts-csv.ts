/** Lecture d'une liste de contacts collée ou importée en CSV, sans colonnes imposées. */

export interface ContactSaisi {
  nom: string | null;
  email: string | null;
  telephone: string | null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TELEPHONE = /^\+?[\d\s().-]{8,20}$/;

/**
 * Chaque ligne donne un contact : la cellule avec « @ » est l'e-mail, celle composée de chiffres le numéro,
 * les autres cellules (hors nombres isolés) forment le nom. Les lignes sans coordonnée, comme l'en-tête, sont ignorées.
 */
export function lireContacts(texte: string): ContactSaisi[] {
  const contacts: ContactSaisi[] = [];
  for (const ligne of texte.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const contact: ContactSaisi = { nom: null, email: null, telephone: null };
    const nom: string[] = [];
    for (const brut of ligne.split(/[;,\t]/)) {
      const cellule = brut.trim().replace(/^"(.*)"$/, '$1').trim();
      if (!cellule) continue;
      if (EMAIL.test(cellule)) contact.email ??= cellule;
      else if (TELEPHONE.test(cellule) && cellule.replace(/\D/g, '').length >= 8) contact.telephone ??= cellule;
      else if (/\p{L}/u.test(cellule)) nom.push(cellule);
    }
    if (!contact.email && !contact.telephone) continue;
    contact.nom = nom.slice(0, 2).join(' ').slice(0, 120) || null;
    contacts.push(contact);
  }
  return contacts;
}
