import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lireContacts } from './contacts-csv';

test('CSV avec en-tête, point-virgule, guillemets et BOM', () => {
  const csv = '\uFEFFNom;Prénom;Email;Téléphone;Ville\r\n"Mba";Léa;lea@test.ga;077 12 34 56;3\r\n;;marc@test.ga;;';
  assert.deepEqual(lireContacts(csv), [
    { nom: 'Mba Léa', email: 'lea@test.ga', telephone: '077 12 34 56' },
    { nom: null, email: 'marc@test.ga', telephone: null }
  ]);
});

test('liste collée : une coordonnée par ligne, lignes inutiles ignorées', () => {
  assert.deepEqual(lireContacts('awa@test.ga\n\nBonjour\n+241 66 00 00 12\nIda, 066000013'), [
    { nom: null, email: 'awa@test.ga', telephone: null },
    { nom: null, email: null, telephone: '+241 66 00 00 12' },
    { nom: 'Ida', email: null, telephone: '066000013' }
  ]);
});
