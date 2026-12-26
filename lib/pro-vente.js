/* IASHARK — page Pro pour un visiteur NON abonne.
   21/10/2026 : la page devient une page de vente (avant, un « Tool Center » de lignes fictives).
   12/11/2026 (Clement : « la raccourcir encore » ; avis ChatGPT, section 3) : au telephone elle
   faisait 6 ecrans et le prix arrivait au 4e. Elle montre maintenant, dans l'ordre :
     1. le titre et une ligne ;
     2. (06/12/2026, Clement : la carte « Pro offert 1 mois » contre une inscription chez Lolly Bet est retiree) ;
     3. le Pro par abonnement : LE composant de paiement unique (lib/offre-pro.js, mode vitrine),
        jamais un prix ecrit ici ;
     4. deux liens : un exemple d'analyse, l'analyse gratuite du jour.
   Retires : le comparatif gratuit / Pro, le catalogue « ce que tu recois », « Comment ca marche »,
   le bouton intermediaire « Voir l'offre Pro » et les questions.
   Un abonne Pro voit ses outils (tools-page.js).

   Ce fichier ne fait que brancher la page statique (pro.html) : les icones, le logo du partenaire
   dans la carte, les liens de la version (langue, pays) et le composant de paiement.

   Mots interdits (tests/pro-vente.test.js) : gain, gagner, mise, unite, capital, esperance,
   sur, garanti, offre limitee, derniere chance ; aucun chiffre de resultat. */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.IasharkProVente = api;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this), function (G) {
  "use strict";

  var hasOwn = Object.prototype.hasOwnProperty;
  function t(key, fb) { return (G && G.I18N && G.I18N.t) ? G.I18N.t(key, fb) : fb; }
  function tf(key, fb, vars) {
    var s = String(t(key, fb));
    return vars ? s.replace(/\{(\w+)\}/g, function (m, k) { return hasOwn.call(vars, k) && vars[k] != null ? vars[k] : m; }) : s;
  }
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function lien(p) { return (G && G.I18N && G.I18N.href) ? G.I18N.href(p) : "/" + p; }

  function icones(racine) {
    var I = G && G.IasharkIcones;
    if (!I) return;
    racine.querySelectorAll("[data-pv-ico]").forEach(function (el) {
      if (el.firstChild) return;
      el.innerHTML = I.svg(el.getAttribute("data-pv-ico"), "pv-ico-svg");
    });
  }

  // racine : #proVente. opts : { connecte }
  function mount(racine, opts) {
    if (!racine) return null;
    opts = opts || {};
    var market = opts.market || (G && G.IASHARK_MARKET);
    icones(racine);

    // Lien gratuit : l'inscription ; deja connecte (compte gratuit) : les matchs du jour, ou le
    // match offert est ouvert.
    var gratuit = racine.querySelector("#pvGratuit");
    if (gratuit) gratuit.setAttribute("href", opts.connecte ? lien("") : lien("inscription.html"));

    var boite = racine.querySelector("#offrePro");
    var OP = G && G.IasharkOffrePro;
    // ?formule= : la formule du bouton « Voir les tarifs » touche ; ?next= : retour apres le paiement sur la page d'ou
    // l'on vient (chemin du site seulement, verifie par OP), sinon les matchs du jour.
    var q = null;
    try { q = new URLSearchParams(G.location.search); } catch (e) {}
    var voulue = OP && q ? OP.dureeValide(q.get("formule")) : null, retour = (q && q.get("next")) || lien("");
    if (boite && OP) OP.mount(boite, { mode: "vitrine", contexte: "abonnement", duree: voulue || undefined, next: retour, connecte: !!opts.connecte, suivi: "pro_vente_offre", market: market });
    return { connecte: !!opts.connecte };
  }

  return { mount: mount };
});
