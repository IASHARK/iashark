'use strict';
// Test A/B « page ouverte » (25/11/2026) : le groupe B voit les blocs PUBLICS sous le cadenas,
// jamais une donnee du modele ; funnel-track lit le groupe sans jamais le tirer.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const mp = fs.readFileSync(path.join(__dirname, '..', 'match-page.js'), 'utf8');
const ft = fs.readFileSync(path.join(__dirname, '..', 'funnel-track.js'), 'utf8');

// 26/12/2026 (Clement) : le test A/B est fini, la meme page pour tous : le bloc d'acces, puis forme et classement.
test('page sans acces : la meme pour tous, seulement forme et classement en plus du bloc', () => {
  assert.doesNotMatch(mp, /groupeAB|iashark_ab_page/);
  const f = mp.slice(mp.indexOf('function blocsPublics('), mp.indexOf('function renderProWall('));
  assert.match(f, /formeCarte\(vm\)/);
  assert.match(f, /classementCarte\(vm\)/);
  assert.doesNotMatch(f, /signalCard|marchesJoueursCarte|probasCarte|modeleCarte|scenarioCarte|comparatifCarte/);
  for (const nom of ['function renderProWall(', 'function renderAuthWall(']) {
    const debut = mp.indexOf(nom);
    assert.match(mp.slice(debut, mp.indexOf('\n}', debut)), /const vm=viewModel\(publicCopy\(raw\)\)/, nom);
  }
});

test('funnel-track lit le groupe A/B sans jamais le tirer ni l ecrire', () => {
  assert.match(ft, /localStorage\.getItem\("iashark_ab_page"\)/);
  assert.match(ft, /md\.ab_page = ab/);
  assert.doesNotMatch(ft, /setItem\("iashark_ab_page"/);
});
