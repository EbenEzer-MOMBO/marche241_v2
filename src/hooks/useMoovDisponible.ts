import { useCallback, useEffect, useState } from 'react';
import { moovEstDisponible } from '@/lib/services/paiements';

/** Disponibilité de Moov Money, relue à l'affichage, après un échec de paiement et chaque minute pendant une coupure. */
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

  useEffect(() => {
    if (moovDisponible) return;
    const minuterie = setInterval(() => void actualiserMoov(), 60_000);
    return () => clearInterval(minuterie);
  }, [moovDisponible, actualiserMoov]);

  return { moovDisponible, actualiserMoov };
}
