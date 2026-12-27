/** Lecture d'une liste de contacts collée ou importée en CSV, sans colonnes imposées. */

export interface ContactSaisi {
  nom: string | null;
  email: string | null;
  telephone: string | null;
}

export interface ListeLue {
  contacts: ContactSaisi[];
  /** Lignes non vides où aucune coordonnée n'a été reconnue (l'en-tête n'est pas compté). */
  lignesIgnorees: number;
}

const EMAILS = /[^\s@<>()[\],;:"]+@[^\s@<>()[\],;:"]+\.[^\s@<>()[\],;:"]+/g;
const TELEPHONE = /^\+?[\d\s().-]{8,20}$/;
const DATE = /^(\d{1,2}[-. ]\d{1,2}[-. ](19|20)\d{2}|(19|20)\d{2}[-. ]\d{1,2}[-. ]\d{1,2})$/;
const CIVILITE = /^(m|mr|mme|mlle|dr|me|monsieur|madame|mademoiselle)\.?$/i;

const sansAccent = (v: string) => v.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** Le texte d'un fichier : UTF-8, ou Windows-1252 pour le format « CSV » simple d'Excel. */
export function decoderFichier(octets: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(octets);
  } catch {
    return new TextDecoder('windows-1252').decode(octets);
  }
}

/** Découpe une ligne en respectant les guillemets ("Mba, Léa" est une seule cellule). */
function decouper(ligne: string, separateurs: string): string[] {
  const cellules: string[] = [];
  let cellule = '';
  let entreGuillemets = false;
  for (let i = 0; i < ligne.length; i++) {
    const c = ligne[i];
    if (c === '"' && entreGuillemets && ligne[i + 1] === '"') {
      cellule += '"';
      i++;
    } else if (c === '"' && (entreGuillemets || !cellule.trim())) {
      entreGuillemets = !entreGuillemets;
    } else if (!entreGuillemets && separateurs.includes(c)) {
      cellules.push(cellule.trim());
      cellule = '';
    } else {
      cellule += c;
    }
  }
  cellules.push(cellule.trim());
  return cellules;
}

const emailsDe = (texte: string): string[] => texte.match(EMAILS) ?? [];
const estTelephone = (v: string) => TELEPHONE.test(v) && !DATE.test(v) && v.replace(/\D/g, '').length >= 8;

/** Longueur d'un numéro gabonais (avec ou sans indicatif), à préférer si une ligne contient plusieurs nombres. */
const estNumeroGabonais = (v: string) => /^((00)?241)?0?[67]\d{7}$/.test(v.replace(/\D/g, ''));

/**
 * Chaque ligne donne un contact : la cellule avec « @ » est l'e-mail, celle qui ressemble à un numéro le
 * téléphone. Le prénom est placé en tête du nom, car {prenom} reprend le premier mot. Une ligne contenant
 * plusieurs adresses donne un contact par adresse.
 */
export function lireContacts(texte: string): ListeLue {
  const lignes = texte.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  const contacts: ContactSaisi[] = [];
  let lignesIgnorees = 0;

  // Un fichier exporté utilise un seul séparateur ; une liste collée peut les mélanger.
  const premiere = lignes[0] ?? '';
  const colonnes = ['\t', ';', ','].map((s) => decouper(premiere, s).map(sansAccent)).find((c) => c.length > 1) ?? [];
  const aEnTete = !emailsDe(premiere).length && colonnes.some((c) => /^(e-?mail|courriel|nom|prenom|telephone|tel|numero|whatsapp)\b/.test(c));
  const separateur = aEnTete ? (['\t', ';', ','].find((s) => decouper(premiere, s).length > 1) as string) : ';,\t';
  const colPrenom = aEnTete ? colonnes.findIndex((c) => /^prenoms?\b/.test(c)) : -1;
  const colNom = aEnTete ? colonnes.findIndex((c) => /^nom\b/.test(c)) : -1;

  for (const ligne of aEnTete ? lignes.slice(1) : lignes) {
    const cellules = decouper(ligne, separateur);
    const emails = [...new Set(cellules.flatMap(emailsDe))];
    const telephones = cellules.filter(estTelephone);
    const telephone = telephones.find(estNumeroGabonais) ?? telephones[0] ?? null;
    if (!emails.length && !telephone) {
      lignesIgnorees++;
      continue;
    }
    const noms =
      colPrenom >= 0 || colNom >= 0
        ? [cellules[colPrenom], cellules[colNom]]
        : cellules.map((c) => c.replace(EMAILS, '').replace(/[<>"]/g, '')).slice(0, 3);
    const nom =
      noms
        .map((n) => (n ?? '').trim())
        .filter((n) => /\p{L}/u.test(n) && !CIVILITE.test(n))
        .slice(0, 2)
        .join(' ')
        .slice(0, 120) || null;
    if (emails.length <= 1) contacts.push({ nom, email: emails[0] ?? null, telephone });
    else contacts.push(...emails.map((email) => ({ nom: null, email, telephone: null })));
  }
  return { contacts, lignesIgnorees };
}
