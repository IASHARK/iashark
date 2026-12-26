'use strict';
// Lot 1 conversion (30/11/2026, audit visiteur) : aide e-mail a l'inscription, librairie de connexion
// servie par le site, 404 sans emoji ni double en-tete, libelles des cadenas dans les 7 langues,
// textes Pro honnetes. Le rendu reel est verifie dans un navigateur (captures du lot 1).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const LANGS = ['fr', 'en', 'es', 'es-mx', 'pt', 'de', 'it'];
const dict = (l) => JSON.parse(R('i18n/dict/' + l + '.json'));

function chargerAide(fichier, d) {
  const src = R(fichier);
  const debut = src.indexOf('var DOMAINES_COURANTS');
  const fin = src.indexOf('\n  }\n', src.indexOf('function aideEmail')) + 4;
  const t = (cle, repli) => { const [a, b] = cle.split('.'); return (d && d[a] && d[a][b]) || repli; };
  return new Function('t', src.slice(debut, fin) + '\nreturn aideEmail;')(t);
}

for (const f of ['auth-pages.js', 'lib/inscription-rapide.js']) {
  test('aide e-mail (' + f + ') : dit ce qui manque, avec un exemple, dans la langue', () => {
    for (const l of LANGS) {
      const d = dict(l), aide = chargerAide(f, d);
      assert.equal(aide(''), d.auth.err_email_empty);
      assert.equal(aide('prenom'), d.auth.err_email_no_at);
      assert.equal(aide('prenom@gmailcom'), d.auth.err_email_no_domain);
      assert.equal(aide('prenom@gmail'), d.auth.err_email_suggest.replace('{x}', 'prenom@gmail.com'));
      assert.equal(aide('prenom@gmail.'), d.auth.err_email_suggest.replace('{x}', 'prenom@gmail.com'));
      assert.equal(aide('pre nom@x.fr'), d.auth.err_enter_valid_email);
      assert.match(d.auth.err_email_no_at, /@/);
    }
  });
}

test('inscription : le message d aide remplace le message generique aux 3 endroits de la page et dans la fenetre du match', () => {
  assert.equal((R('auth-pages.js').match(/champ\('email', aideEmail\(email\)\)/g) || []).length, 3);
  assert.match(R('lib/inscription-rapide.js'), /errEmail\.textContent = aideEmail\(v\)/);
});

test('app-client : sans librairie de connexion, un message et un bouton, jamais une page cassee', () => {
  const s = R('app-client.js');
  assert.match(s, /typeof window\.supabase\.createClient!=='function'/);
  assert.match(s, /role','alert'/);
  assert.ok(s.indexOf("typeof window.supabase.createClient!=='function'") < s.indexOf('window.supabase.createClient(URL'));
});

test('build : supabase-js servi par le site quand assets/vendor/supabase-2.116.0.min.js existe, CDN conserve sinon', () => {
  const b = R('scripts/build-public.js');
  assert.match(b, /SUPABASE_LOCAL = "\/assets\/vendor\/supabase-2\.116\.0\.min\.js"/);
  assert.match(b, /SUPABASE_CDN = "https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2\.116\.0\//);
  assert.match(b, /const localSupabase = pub\.has\(/);
  assert.match(b, /headHints\(r, webpLogo\(useLocalSupabase\(appliquerTheme\(html\)\)\)\)/);
  // meme version epinglee que celle des pages
  assert.match(R('site-header.js'), /supabase-js@2\.116\.0\//);
});

test('404 : ni emoji ni second en-tete (le bandeau du site porte deja le logo)', () => {
  for (const f of ['404.html', 'fr/404.html', 'en/404.html', 'es/404.html', 'gb/404.html', 'mx/404.html', 'pt/404.html', 'za/404.html']) {
    const h = R(f);
    assert.doesNotMatch(h, /🦈/, f);
    assert.doesNotMatch(h, /class="logo"/, f);
    assert.match(h, /site-header\.js/, f);
  }
});

test('cadenas des fiches match : libelles clairs dans les 7 langues, plus de « ?,?? » dans l apercu', () => {
  for (const l of LANGS) {
    const d = dict(l).match_v4;
    assert.ok(d.locked_pro && d.locked_account, l);
    assert.notEqual(d.locked_pro, d.locked_account, l);
  }
  const ms = R('lib/match-sections.js');
  const ap = ms.slice(ms.indexOf('function apercuFlou'), ms.indexOf('// --------------------------------------------- contenus Pro de ce match'));
  assert.doesNotMatch(ap, /\?,\?\?|Xxxx/);
});

test('textes honnetes : « le pari retenu » n est plus promis pour chaque match du jour', () => {
  for (const l of LANGS) {
    const d = dict(l);
    assert.doesNotMatch(d.offre_pro.benefit_all_matches, /le pari retenu|the pick, its chance|la apuesta elegida, su probabilidad y|a aposta escolhida/i, l);
  }
  assert.match(dict('fr').offre_pro.benefit_all_matches, /quand le modèle en retient un/);
});

test('bulle Telegram : ronde sur telephone, marge basse pour ne rien cacher', () => {
  const b = R('bottom-navigation.js');
  assert.match(b, /ias-has-tg body\{padding-bottom:calc\(144px/);
  assert.match(b, /@media\(max-width:520px\)\{#ias-tg\{padding:7px/);
  // 30/11 : sur telephone toujours en rond, jamais effacee.
  assert.match(b, /if\(petit\|\|gene\(zone\(false\)\)\)etat='rond';/);
});

test('zones de clic : etoile « Ajouter <match> » de 44 px minimum', () => {
  const c = R('assets/home-list.css');
  assert.match(c, /\.hl-mstar\{[^}]*width:44px;height:44px/);
  assert.match(c, /\.hl-mstar\{left:8px;bottom:0;width:48px;height:44px;\}/);
});

test('lien Telegram du pied de page : un texte de repli francais existe (sinon le lien n a aucun nom)', () => {
  assert.match(R('lib/contact-essai.js'), /email_label: "E-mail",\n\s+tg_line: "Une question \? Écris-moi sur Telegram"/);
});

test('contrastes : gris des pages marches et conditions partenaires eclaircis (rapport >= 4,5 sur fond sombre)', () => {
  const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const m = R('marches.html'), p = R('partenaires-conditions.html');
  const gm = m.match(/--muted:(#[0-9a-f]{6})/)[1], gp = p.match(/--muted:(#[0-9a-f]{6})/)[1];
  assert.ok(ratio(gm, '#0f1a28') >= 4.5, 'marches ' + gm);
  assert.ok(ratio(gp, '#080c12') >= 4.5, 'conditions ' + gp);
  assert.doesNotMatch(m, /rgba\(74,101,128,0\.6\)/);
});

test('bouton Recharger : ne se coupe pas (flex:none, une seule ligne)', () => {
  assert.match(R('app-client.js'), /b\.style\.cssText='flex:none;white-space:nowrap;/);
});

test('e-mails de cycle : la phrase « tous les matchs » ne promet plus un pari partout, dans les 7 langues', () => {
  const vieux = [/Tous les matchs du jour : le pari retenu/, /Every match of the day: the pick/, /Todos los partidos del día: el pronóstico elegido/, /Todos os jogos do dia: o palpite escolhido/, /Alle Spiele des Tages: der gewählte Tipp/, /Tutte le partite del giorno: il pronostico scelto/];
  for (const l of LANGS) {
    const brut = R('emails/lifecycle/copy.' + l + '.json');
    for (const v of vieux) assert.doesNotMatch(brut, v, l);
  }
  assert.match(R('emails/lifecycle/copy.fr.json'), /quand le modèle en retient un/);
  assert.match(R('supabase/functions/_shared/lifecycle-email-bundle.generated.mjs'), /quand le mod(è|\\u00e8)le en retient un/);
});

test('page d annulation : la nouvelle phrase est dans le HTML de chaque version, plus l ancienne', () => {
  const M = { '': 'fr', fr: 'fr', en: 'en', gb: 'en', za: 'en', es: 'es', mx: 'es-mx', pt: 'pt' };
  for (const d of Object.keys(M)) {
    const h = R((d ? d + '/' : '') + 'checkout-annule.html');
    const t = dict(M[d]).checkout_pages.cancel_a2.replace(/&/g, '&amp;');
    assert.ok(h.includes(t), d || 'racine');
    assert.doesNotMatch(h, /le pari retenu, sa chance|the chosen bet, its|la apuesta elegida, su|a aposta escolhida, a sua/, d);
  }
});

test('allemand et italien : plus de texte anglais pour cancel_a2 et tg_line', () => {
  for (const l of ['de', 'it']) {
    const d = dict(l);
    assert.doesNotMatch(d.checkout_pages.cancel_a2, /Every day|the chosen bet/, l);
    assert.doesNotMatch(d.contact.tg_line, /Any questions/, l);
    assert.notEqual(d.contact.tg_line, dict('en').contact.tg_line, l);
  }
});

test('404 : de l air au-dessus du titre dans les 8 copies', () => {
  for (const f of ['404.html', 'fr/404.html', 'en/404.html', 'es/404.html', 'gb/404.html', 'mx/404.html', 'pt/404.html', 'za/404.html']) {
    assert.match(R(f), /h1\{[^}]*margin-top:56px/, f);
  }
});

test('parcours match payant -> inscription : le titre « compte gratuit, sans carte » ne s applique pas quand le retour mene a l abonnement', () => {
  const src = R('auth-pages.js');
  const debut = src.indexOf('function titreVenuDunMatch()');
  const fin = src.indexOf('\n  }\n', debut) + 4;
  const corps = src.slice(debut, fin);
  const essai = (next) => {
    const posees = [];
    const loc = { pathname: '/fr/inscription.html', search: '?next=' + encodeURIComponent(next) };
    const el = { setAttribute() {}, set textContent(v) { posees.push(v); } };
    new Function('location', 'document', 't', 'URLSearchParams', corps + '\ntitreVenuDunMatch();')(loc, { querySelector: () => el }, (k, f) => f, URLSearchParams);
    return posees.length;
  };
  assert.equal(essai('/fr/match.html?id=1570467'), 3, 'match offert : titre du match conserve');
  assert.equal(essai('/fr/abonnement.html?duree=month&next=%2Ffr%2Fmatch.html%3Fid%3D1651632&etape=compte'), 0, 'retour vers l abonnement : aucun titre du match');
  assert.equal(essai('/abonnement.html?duree=year&next=/match.html?id=1'), 0);
  assert.match(src, /function etapePaiement\(\)/);
});
