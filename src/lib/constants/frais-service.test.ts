import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fraisServiceBillet, fraisServiceBillets, montantNetVendeur } from './frais-service';

test('fraisServiceBillet : 10 % jusqu’à 100 000 FCFA, puis 10 000 FCFA', () => {
  assert.equal(fraisServiceBillet(25_000, 10), 2_500);
  assert.equal(fraisServiceBillet(100_000, 10), 10_000);
  assert.equal(fraisServiceBillet(130_000, 10), 10_000);
});

test('fraisServiceBillet : une marge personnalisée n’est pas plafonnée', () => {
  assert.equal(fraisServiceBillet(130_000, 20), 26_000);
});

test('fraisServiceBillets : mêmes montants que margePlafonneeBillets côté API', () => {
  assert.equal(fraisServiceBillets([{ prix: 130_000, quantite: 2 }, { prix: 50_000, quantite: 1 }], 10), 25_000);
  assert.equal(fraisServiceBillets([{ prix: 25_000, quantite: 3 }], 10), 7_500);
});

test('montantNetVendeur : la marge plafonnée laisse au vendeur son prix entier', () => {
  const commande = { marge_plafonnee: 10_000, total: 130_000 };

  assert.equal(montantNetVendeur(140_000, 10, commande), 130_000);
  assert.equal(montantNetVendeur(70_000, 10, commande) * 2, 130_000);
  assert.equal(montantNetVendeur(27_500, 10, null), 25_000);
});
