import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decoderFichier, lireContacts } from './contacts-csv';

const contact = (nom: string | null, email: string | null, telephone: string | null = null) => ({ nom, email, telephone });

test('CSV avec en-tête : prénom en tête, guillemets, BOM et colonnes en trop', () => {
  const csv = '\uFEFFCivilité;Nom;Prénom;Email;Téléphone;Ville\r\nMme;"Mba";Léa;lea@test.ga;077 12 34 56;3\r\n;;;marc@test.ga;;';
  assert.deepEqual(lireContacts(csv), { contacts: [contact('Léa Mba', 'lea@test.ga', '077 12 34 56'), contact(null, 'marc@test.ga')], lignesIgnorees: 0 });
});

test('cellule entre guillemets contenant le séparateur', () => {
  assert.deepEqual(lireContacts('Nom,Email\n"Mba, Léa",lea@test.ga').contacts, [contact('Mba, Léa', 'lea@test.ga')]);
});

test('liste collée : une coordonnée par ligne, lignes non comprises comptées', () => {
  assert.deepEqual(lireContacts('awa@test.ga\n\nBonjour\n+241 66 00 00 12\nIda, 066000013'), {
    contacts: [contact(null, 'awa@test.ga'), contact(null, null, '+241 66 00 00 12'), contact('Ida', null, '066000013')],
    lignesIgnorees: 1
  });
});

test('une date n’est jamais prise pour un numéro', () => {
  assert.deepEqual(lireContacts('Léa;07-05-1990;066123456\nMarc;2024-05-12;marc@test.ga').contacts, [
    contact('Léa', null, '066123456'),
    contact('Marc', 'marc@test.ga')
  ]);
});

test('adresses copiées depuis une messagerie', () => {
  assert.deepEqual(lireContacts('Léa Mba <lea@test.ga>\na@test.ga; b@test.ga; c@test.ga').contacts, [
    contact('Léa Mba', 'lea@test.ga'),
    contact(null, 'a@test.ga'),
    contact(null, 'b@test.ga'),
    contact(null, 'c@test.ga')
  ]);
});

test('fichier Excel en Windows-1252 ou en UTF-8', () => {
  assert.equal(decoderFichier(new Uint8Array([0x4c, 0xe9, 0x61]).buffer), 'Léa');
  assert.equal(decoderFichier(new TextEncoder().encode('Léa').buffer as ArrayBuffer), 'Léa');
});
