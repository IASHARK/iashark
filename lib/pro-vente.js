/* IASHARK — page Pro pour un visiteur NON abonne.
   21/10/2026 : la page devient une page de vente (avant, un « Tool Center » de lignes fictives).
   12/11/2026 (Clement : « la raccourcir encore » ; avis ChatGPT, section 3) : au telephone elle
   faisait 6 ecrans et le prix arrivait au 4e.
   30/11/2026 : UNE SEULE offre. « Pro offert 1 mois » contre une inscription chez Lolly Bet (notre
   partenaire) sort de cette page : elle vit sur /lolly.html. La page montre, dans l'ordre :
     1. le titre et une ligne ;
     2. la preuve de la veille (lib/preuve-hier.js), juste au-dessus du bouton ;
     3. le Pro : LE composant de paiement unique (lib/offre-pro.js, mode vitrine : semaine en paiement
        unique, mois en abonnement, garantie de 14 jours sous le bouton), jamais un prix ecrit ici ;
     4. deux liens : un exemple d'analyse, l'analyse gratuite du jour.
   Un abonne Pro voit ses outils (tools-page.js).

   Ce fichier ne fait que brancher la page statique (pro.html) : les icones, les liens de la version
   (langue, pays) et le composant de paiement.

   Mots interdits (tests/pro-vente.test.js) : gain, gagner, mise, unite, capital, esperance,
   sur, garanti, offre limitee, derniere chance ; aucun chiffre de resultat. */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.IasharkProVente = api;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this), function (G) {
  "use strict";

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
    // Apres le paiement : retour sur les matchs du jour (accueil de la version).
    if (boite && OP) OP.mount(boite, { mode: "vitrine", contexte: "abonnement", next: lien(""), connecte: !!opts.connecte, suivi: "pro_vente_offre", market: market });
    return { connecte: !!opts.connecte };
  }

  return { mount: mount };
});
