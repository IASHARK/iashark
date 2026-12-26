/* En-tete de site partage — logo, navigation haute, et surtout ETAT DE CONNEXION.
 *
 * Pourquoi ce fichier existe : les pages du blog (/blog/index.html,
 * /blog/guides/*.html) etaient un ilot separe du reste du site. Elles ne
 * chargeaient ni supabase-js ni auth-header.js, donc un visiteur connecte y
 * apparaissait toujours comme deconnecte - alors que toutes les autres pages
 * affichent bien son compte. C'est le bug rapporte : "quand une personne se
 * connecte elle doit voir qu'elle est connectee sur toutes les pages, mais
 * sur le blog ca ne le fait jamais".
 *
 * Ce script est la reponse durable : UNE ligne a inclure sur n'importe quelle
 * page du site, et l'en-tete devient identique partout, avec la session.
 * Meme principe que bottom-navigation.js (qui remplace deja les barres de
 * navigation historiques par la barre partagee) : on remplace l'en-tete
 * existant de la page (.hdr ou .topbar) plutot que d'en ajouter un second.
 *
 * Il charge lui-meme supabase-js puis auth-header.js si la page ne les a pas
 * deja - une page n'a donc rien d'autre a faire que d'inclure ce script.
 * Style : assets/bottom-navigation.css (partage, charge ici si la page ne l'a pas).
 */
(function(){
  'use strict';
  if (window.__iasharkSiteHeader) return;
  window.__iasharkSiteHeader = true;

  var SUPABASE_UMD = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.116.0/dist/umd/supabase.min.js';

  var localeMatch = location.pathname.match(/^\/(fr|en|es|de|it|pt|gb|mx|za)(?:\/|$)/);
  var prefix = localeMatch ? '/' + localeMatch[1] : '';

  // Lien interne (I18N.href garde le visiteur dans /gb/, /mx/...) et libelle
  // traduit ; replis historiques tant que i18n/i18n.js n'est pas charge.
  function lienSite(p, repli) { return (window.I18N && window.I18N.href) ? window.I18N.href(p) : repli; }
  function tSite(key, fallback) { return (window.I18N && window.I18N.t) ? window.I18N.t(key, fallback) : fallback; }

  // Haut de page partage (26/12/2026, « haut 2 » choisi par Clement) : le meme que l'accueil. Style :
  // assets/bottom-navigation.css ; repere et page en cours : bottom-navigation.js#IasharkHaut.
  function liens(){
    // resultats.html : UNIQUE a la racine et bilingue, jamais prefixee (404 constate le 25/12/2026).
    return [
      { href: lienSite('', prefix + '/'), label: 'Matchs', key: 'haut.matches' },
      { href: lienSite('combines.html', prefix + '/combines.html'), label: 'Combinés', key: 'haut.combos' },
      { href: '/resultats.html', label: 'Résultats', key: 'haut.results' },
      { href: '#assistant', label: 'Chat', key: 'haut.chat' },
      { href: lienSite('pro.html', prefix + '/pro.html'), label: 'Tarifs', key: 'haut.pricing' }
    ];
  }

  function buildHeader(){
    var header = document.createElement('header');
    header.className = 'haut';
    header.innerHTML = '<div class="haut__in">'
      + '<a class="haut__logo" href="' + prefix + '/" aria-label="IASHARK, accueil" data-sh-aria="site_header.aria_home">'
      +   '<img src="/assets/iashark-logo.png" alt="IASHARK"></a>'
      + '<nav class="haut__nav" aria-label="Navigation du site" data-sh-aria="site_header.aria_nav">'
      +   liens().map(function(l){ return '<a href="' + l.href + '" data-i18n="' + l.key + '" data-sh-text="' + l.key + '">' + l.label + '</a>'; }).join('')
      + '</nav>'
      + '<div class="haut__actions">'
      +   '<span id="langSwitchSlot"></span>'
      +   '<span id="authHeaderSlot"><a class="btn-login" href="' + lienSite('connexion.html', prefix + '/connexion.html') + '" data-sh-text="haut.login">Connexion</a></span>'
      +   '<a class="haut__start" href="' + lienSite('inscription.html', prefix + '/inscription.html') + '" data-sh-text="haut.start">Commencer</a>'
      + '</div></div>';
    return header;
  }

  function loadStyle(href){
    return new Promise(function(resolve){
      if (document.querySelector('link[href="' + href + '"]')) return resolve();
      var l = document.createElement('link');
      l.rel = 'stylesheet';
      l.href = href;
      l.onload = l.onerror = function(){ resolve(); };  // une feuille absente ne bloque rien
      document.head.appendChild(l);
    });
  }

  function loadScript(src){
    return new Promise(function(resolve, reject){
      var existing = document.querySelector('script[src="' + src + '"]');
      if (existing){
        if (existing.dataset.loaded === '1') return resolve();
        existing.addEventListener('load', function(){ resolve(); });
        existing.addEventListener('error', reject);
        return;
      }
      var s = document.createElement('script');
      s.src = src;
      s.onload = function(){ s.dataset.loaded = '1'; resolve(); };
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  // Libelles dans la langue active, une fois le dictionnaire charge.
  // i18n/i18n.js est charge a la demande sur les pages qui ne l'incluent pas
  // (blog) ; en cas d'echec, les libelles francais restent en place.
  function traduire(header){
    var appliquer = function(){
      header.querySelectorAll('[data-sh-text]').forEach(function(el){ el.textContent = tSite(el.getAttribute('data-sh-text'), el.textContent); });
      header.querySelectorAll('[data-sh-aria]').forEach(function(el){ el.setAttribute('aria-label', tSite(el.getAttribute('data-sh-aria'), el.getAttribute('aria-label'))); });
    };
    Promise.resolve()
      .then(function(){ return window.I18N ? null : loadScript('/i18n/i18n.js'); })
      .then(function(){ return (window.I18N && window.I18N.init) ? window.I18N.init() : null; })
      .then(appliquer)
      .catch(function(){});
  }

  function mountHeader(){
    loadStyle('/assets/bottom-navigation.css');
    var header = buildHeader();
    // Remplace l'en-tete historique de la page plutot que d'en empiler deux
    // (meme strategie que bottom-navigation.js avec .nav-bottom/.bottom-nav).
    var legacy = document.querySelector('header.hdr, header.topbar, .topbar, header.site-header, header.site-hdr, header.haut');
    if (legacy) legacy.replaceWith(header);
    else document.body.insertBefore(header, document.body.firstChild);
    traduire(header);
    if (window.IasharkHaut) window.IasharkHaut();

    // Langue : le selecteur renvoie vers LA MEME page dans le repertoire cible
    // (/de/a-propos.html depuis /fr/a-propos.html), et applyRememberedChoiceOnce
    // honore un choix deja fait quand on arrive sur une page racine sans prefixe.
    Promise.resolve()
      .then(function(){ return window.IasharkLangSwitcher ? null : loadStyle('/assets/lang-switcher.css').then(function(){ return loadScript('/lang-switcher.js'); }); })
      .then(function(){
        if (!window.IasharkLangSwitcher) return;
        window.IasharkLangSwitcher.mount('#langSwitchSlot');
        window.IasharkLangSwitcher.applyRememberedChoiceOnce();
      })
      .catch(function(err){
        if (window.console) console.warn('[site-header] selecteur de langue indisponible:', err && err.message);
      });

    // Etat de connexion : on n'echoue jamais bruyamment. Si supabase ou
    // auth-header.js ne se chargent pas, le bouton CONNEXION deja affiche
    // reste utilisable - une panne de session ne doit pas casser un article.
    Promise.resolve()
      .then(function(){ return window.supabase ? null : loadScript(SUPABASE_UMD); })
      .then(function(){ return window.IasharkAuthHeader ? null : loadScript('/auth-header.js'); })
      .then(function(){
        if (window.IasharkAuthHeader) window.IasharkAuthHeader.mount('#authHeaderSlot');
      })
      .catch(function(err){
        if (window.console) console.warn('[site-header] etat de connexion indisponible:', err && err.message);
      });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountHeader);
  else mountHeader();
})();
