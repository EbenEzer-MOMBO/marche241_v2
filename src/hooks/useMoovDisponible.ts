import { useCallback, useEffect, useState } from 'react';
import { moovEstDisponible } from '@/lib/services/paiements';

/** Disponibilité de Moov Money, relue à l'affichage puis à la demande (après un échec de paiement). */
export function useMoovDisponible() {
  const [moovDisponible, setMoovDisponible] = useState(true);

  const actualiserMoov = useCallback(async () => {
    const disponible = await moovEstDisponible();
    setMoovDisponible(disponible);
    return disponible;
  }, []);

  useEffect(() => {
    void moovEstDisponible().then(setMoovDisponible);
  }, []);

  return { moovDisponible, actualiserMoov };
}
