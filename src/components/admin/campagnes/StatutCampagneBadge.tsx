import type { StatutCampagne } from '@/lib/database-types';
import { LIBELLES_STATUT_CAMPAGNE } from '@/lib/services/campagnes';

const CLASSES: Record<StatutCampagne, string> = {
  brouillon: 'bg-gray-100 text-gray-700',
  en_validation: 'bg-amber-50 text-amber-800',
  refusee: 'bg-red-50 text-red-700',
  en_cours: 'bg-blue-50 text-blue-700',
  terminee: 'bg-green-50 text-green-700',
  annulee: 'bg-gray-100 text-gray-500'
};

export default function StatutCampagneBadge({ statut }: { statut: StatutCampagne }) {
  return <span className={`flex-shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${CLASSES[statut]}`}>{LIBELLES_STATUT_CAMPAGNE[statut]}</span>;
}
