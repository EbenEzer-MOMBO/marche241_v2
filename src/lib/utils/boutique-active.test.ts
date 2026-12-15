import { test } from 'node:test';
import assert from 'node:assert/strict';
import { choisirBoutiqueActive, sectionDepuisChemin, slugDepuisChemin } from './boutique-active';

const boutiques = [
  { id: 1, slug: 'marche_241' },
  { id: 2, slug: 'test-mode' },
  { id: 3, slug: 'test-tech' },
];

test('slugDepuisChemin lit le slug de la boutique', () => {
  assert.equal(slugDepuisChemin('/admin/test-mode'), 'test-mode');
  assert.equal(slugDepuisChemin('/admin/test-mode/products?page=2'), 'test-mode');
  assert.equal(slugDepuisChemin('/admin/marche%5F241/orders'), 'marche_241');
});

test('slugDepuisChemin ignore les pages hors boutique', () => {
  assert.equal(slugDepuisChemin('/admin/login'), null);
  assert.equal(slugDepuisChemin('/admin/onboarding/paiement'), null);
  assert.equal(slugDepuisChemin('/admin/boutique/create'), null);
  assert.equal(slugDepuisChemin('/admin'), null);
  assert.equal(slugDepuisChemin('/marche_241'), null);
});

test('sectionDepuisChemin garde la section de premier niveau', () => {
  assert.equal(sectionDepuisChemin('/admin/test-mode', 'test-mode'), '');
  assert.equal(sectionDepuisChemin('/admin/test-mode/products', 'test-mode'), '/products');
  assert.equal(sectionDepuisChemin('/admin/test-mode/evenements/12', 'test-mode'), '/evenements');
  assert.equal(sectionDepuisChemin('/admin/test-mode/boost/plateforme/4?x=1', 'test-mode'), '/boost');
  assert.equal(sectionDepuisChemin('/admin/autre/products', 'test-mode'), '');
});

test("choisirBoutiqueActive préfère l'URL, puis la dernière utilisée, puis la première", () => {
  assert.equal(choisirBoutiqueActive(boutiques, 'test-tech', 2)?.id, 3);
  assert.equal(choisirBoutiqueActive(boutiques, null, 2)?.id, 2);
  assert.equal(choisirBoutiqueActive(boutiques, 'inconnue', 3)?.id, 3);
  assert.equal(choisirBoutiqueActive(boutiques, 'inconnue', 99)?.id, 1);
  assert.equal(choisirBoutiqueActive(boutiques, null, null)?.id, 1);
});

test("choisirBoutiqueActive renvoie null sans boutique", () => {
  assert.equal(choisirBoutiqueActive([], 'test-mode', 2), null);
});
