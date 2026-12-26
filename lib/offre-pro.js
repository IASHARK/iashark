/* IASHARK — composant de paiement Pro UNIQUE (04/10/2026, demande de Clement :
   « mal forme, deux blocs ; ca devrait etre plus simple : appel a l'action direct
   en haut, quelques phrases sur ce qu'il y a dans le Pro »).

   LE MEME bloc partout : match bloque (juste sous l'en-tete), page abonnement,
   accueil (#acces), compte (onglet Abonnement d'un compte gratuit), deblocage des
   tickets du jour. Dans l'ordre :
     1. une phrase (le titre change selon la page) ;
     2. le choix de duree, tres visible (Semaine / Mois / Annee, vrais boutons
        radio, 44 px minimum), une ligne qui suit la duree choisie ;
     3. UN gros bouton cyan ;
     4. comment se passe le paiement (carte, Stripe, sans engagement, resiliable),
        juste sous le bouton (controle UX du 04/10, tour 2) ;
     5. 3 ou 4 phrases courtes avec icones : ce que donne Pro (pour CE match sur un
        match bloque : seulement ce que Pro y aura vraiment, pro_sections).

   Deux modes :
     - "vitrine" (match bloque, accueil, tickets) : aucun formulaire, le bouton
       est un lien vers la page abonnement avec la duree choisie (?duree=), ou
       directement vers l'inscription pour un visiteur sans compte (retour sur
       l'abonnement, duree gardee) : le chemin le plus court ;
     - "paiement" (abonnement, compte) : cases legales (lib/checkout-consent.js,
       jamais pre-cochees, verifiees aussi par le serveur) puis appel de
       create-checkout-session. Sans compte : bouton « Creer mon compte et
       continuer », jamais grise, aucune case avant l'inscription.

   Prix : lib/market-config.js#proOffer (config/markets.json), jamais ecrits ici.
   Durees payables : configuration (checkoutOpen) PUIS reponse du serveur (mode
   « availability », corps EXACT {"mode":"availability"} pour la France : JAMAIS
   market:'fr', la fonction deployee repond alors « aucune duree »). Une duree
   fermee n'apparait pas ; aucune duree payable : une ligne « paiement pas encore
   ouvert », pas de bouton.

   Mots interdits ici (tests/offre-pro.test.js) : gain, gagner, mise, sur,
   garanti, offre limitee, derniere chance, recommande. Aucune fausse urgence.

   COMPOSANTS (exigence de Clement du 04/10, 5 h 20 : de vrais composants, aucun
   dessin fait main), repris fidelement de leur code source, licences dans
   assets/vendor/LICENCES.txt :
     - choix de duree : HyperUI « Radio Groups » n° 2 (MIT) ;
     - bouton : Magic UI « Shimmer Button » (MIT) ;
     - cadre : Magic UI « Border Beam » (MIT) ;
     - icones : Lucide (ISC), lib/icones.js. */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.IasharkOffrePro = api;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this), function (G) {
  "use strict";

  // INTERRUPTEURS DE VERITE : un texte n'est ecrit que s'il est vrai en ligne.
  //  - essai (demande de Clement du 04/10 : « mois 19,95 EUR avec 7 jours d'essai » ; decision
  //    de 16 h : « on le garde et on l'affiche ») : OUVERT. Les CGV le disent (legal/<dir>/
  //    cgv.html, article 6, version 2026-10-04 : 7 jours sur le mois seulement, premier
  //    abonnement, prelevement automatique a la fin de l'essai sauf resiliation ; TERMS_VERSION
  //    de lib/checkout-consent.js). « 7 jours d'essai » ne s'ecrit QUE si le SERVEUR l'accorde
  //    (reponse availability : trial_days > 0 et "month" dans trial_intervals), et seulement
  //    sur la duree Mois. Fonction en ligne lue le 04/10 (create-checkout-session v23, trial.ts) :
  //    7 jours, mois seulement, une fois par personne, carte demandee.
  //  - tickets : FERME (false) tant que la fonction tickets-du-jour et la migration 0050
  //    ne sont pas deployees (controle de l'avocat du diable du 04/10, point 1) ; passer a
  //    true LE JOUR du deploiement. Le bloc « Aujourd'hui » de l'accueil et du compte suit
  //    le meme interrupteur (lib/aujourdhui.js).
  // 04/10/2026, 18 h : migration 0050 et fonction tickets-du-jour deployees -> ouvert.
  // 06/12/2026 : plus aucun essai gratuit (decision du proprietaire) ; le serveur annonce 0 jour.
  var OUVERT = { essai: false, tickets: true };

  // Deux formules mensuelles (06/12/2026) : « pronos » (le pari de chaque match) et « month » = Pronos + Combines.
  var INTERVALLES = ["pronos", "month"];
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
  function cheminInterne(p) { return typeof p === "string" && p.charAt(0) === "/" && p.charAt(1) !== "/" && !/[\\\u0000-\u001f]/.test(p); }
  // Lien interne qui reste dans le repertoire courant (/gb/, /mx/...), query gardee.
  function lienLocal(p) {
    var i = p.search(/[?#]/), tail = "";
    if (i >= 0) { tail = p.slice(i); p = p.slice(0, i); }
    if (G && G.I18N && typeof G.I18N.href === "function") {
      try { var out = G.I18N.href(p || "index.html"); if (out) return String(out).replace(/\/index\.html$/, "/") + tail; } catch (e) {}
    }
    return "/" + p + tail;
  }
  // ?duree= lu en LISTE BLANCHE (pronos | month), sinon null.
  function dureeValide(v) { return INTERVALLES.indexOf(String(v || "")) !== -1 ? String(v) : null; }

  // Lien vers la page abonnement avec la duree choisie et le retour (?next=).
  function lienAbonnement(duree, next, extra) {
    var q = "duree=" + encodeURIComponent(dureeValide(duree) || "month");
    if (cheminInterne(next)) q += "&next=" + encodeURIComponent(next);
    if (extra) q += "&" + extra;
    return lienLocal("abonnement.html?" + q);
  }
  // Page Tarifs (26/12/2026, Clement : « a chaque fois, envoyer vers la page tarif ») : la formule deja mise en avant
  // (?formule=) et la page d'ou l'on vient (?next=, relu par lib/pro-vente.js).
  function lienTarifs(duree, next) {
    var q = "formule=" + encodeURIComponent(dureeValide(duree) || "month");
    if (cheminInterne(next)) q += "&next=" + encodeURIComponent(next);
    return lienLocal("pro.html?" + q);
  }
  // Sans compte : inscription d'abord, retour sur l'abonnement (duree gardee,
  // message « il reste a confirmer le paiement »). « J'ai deja un compte » sur la
  // page d'inscription garde le meme retour (auth-pages.js#propagerNext).
  function lienInscription(duree, next) {
    var retour = lienAbonnement(duree, next, "etape=compte");
    return lienLocal("inscription.html?next=" + encodeURIComponent(retour));
  }
  // Deja un compte (21/10/2026, passe « impeccable ») : connexion puis retour sur
  // l'abonnement avec la duree choisie. Sans « etape=compte » : ce n'est pas un
  // compte qui vient d'etre cree.
  function lienConnexion(duree, next) {
    return lienLocal("connexion.html?next=" + encodeURIComponent(lienAbonnement(duree, next)));
  }

  // ---- Offre : durees affichees ------------------------------------------
  // market : IASHARK_MARKET ; dispo : reponse availability ({intervals, trial_days,
  // trial_intervals}) ou null (inconnue : on garde la configuration).
  function plans(market, dispo) {
    var offer = null;
    try { offer = market && typeof market.proOffer === "function" ? market.proOffer() : null; } catch (e) { offer = null; }
    if (!offer || !Array.isArray(offer.intervals)) return [];
    var ouverts = dispo && dispo.intervals && typeof dispo.intervals === "object" ? dispo.intervals : null;
    return offer.intervals.filter(function (it) {
      if (!it || it.amount == null || it.open === false) return false;
      return !(ouverts && ouverts[it.interval] === false);
    });
  }
  // Reponse sans disponibilites (fonction create-checkout-session deployee plus
  // ancienne que le site, sans mode « availability » ; paiement desactive ;
  // erreur reseau ; aucune reponse en 8 s) : MEME regle que lib/pro-plan-picker.js
  // (ordre de deploiement, 19/09/2026) : seul le MENSUEL du marche par defaut
  // (sans champ market) reste payable ; un marche pays, rien.
  function dispoHistorique(market) {
    return { intervals: { pronos: false, week: false, month: !(market && market.checkoutMarket), year: false }, trial_days: 0, trial_intervals: [], historique: true };
  }
  function essaiOuvert(dispo) {
    if (!OUVERT.essai || !dispo) return 0;
    var j = Number(dispo.trial_days);
    var liste = Array.isArray(dispo.trial_intervals) ? dispo.trial_intervals : [];
    return Number.isFinite(j) && j > 0 && liste.indexOf("month") !== -1 ? Math.round(j) : 0;
  }
  function defaut(liste, voulu) {
    var ids = liste.map(function (p) { return p.interval; });
    if (dureeValide(voulu) && ids.indexOf(voulu) !== -1) return voulu;
    if (ids.indexOf("month") !== -1) return "month";
    return ids[0] || null;
  }

  // ---- Textes --------------------------------------------------------------
  var TITRES = {
    match: ["offre_pro.title_match", "Passe Pro pour ouvrir ce match"],
    tickets: ["offre_pro.title_tickets", "Passe Pro pour le grand combiné et la Sélection en or"],
    general: ["offre_pro.title_general", "Passe Pro : tous les matchs du jour, ouverts"],
    // Page Pro (12/11/2026) : sous le titre de la page et sous « Pro offert 1 mois », le composant
    // est le deuxieme acces au Pro. Memes avantages que « general ».
    abonnement: ["offre_pro.title_sub", "Pro par abonnement"],
    // Page de paiement et Mon compte (12/11/2026, avis ChatGPT section 4) : la personne a deja
    // choisi de payer, le titre dit l'action.
    paiement: ["offre_pro.pay_title", "Active ton accès Pro"]
  };
  function titre(contexte) { var x = TITRES[contexte] || TITRES.general; return t(x[0], x[1]); }

  var NOMS = { pronos: ["offre_pro.plan_pronos", "Pronos"], month: ["offre_pro.plan_combines", "Pronos + Combinés"] };
  var PAR = { pronos: ["offre_pro.per_month", "/ mois"], month: ["offre_pro.per_month", "/ mois"] };

  function noteCase(p, jours) {
    if (p.interval === "month" && jours) return tf("offre_pro.trial_badge", "{n} jours d’essai", { n: jours });
    return "";
  }
  function ligneFacture(p, jours) {
    if (!p) return "";
    return t("offre_pro.billing_month_plain", "Prélevé chaque mois");
  }
  // « 0 € » dans la devise et le format du marche (lib/market-config.js#formatAmount) : 0 €, $0, 0 £...
  function zeroDu(p) {
    var MC = G && G.IasharkMarketConfig, M = G && G.IASHARK_MARKET;
    var z = null;
    try { if (MC && typeof MC.formatAmount === "function") z = MC.formatAmount(0, (M && M.currency) || "EUR", (M && (M.priceIntlLocale || M.intlLocale)) || "fr-FR"); } catch (e) { z = null; }
    if (z) return z;
    // Repli : le prix affiche du mois, chiffres remplaces par 0 (« 14,99 € » -> « 0 € »).
    var txt = p && p.text ? String(p.text) : "0 €";
    return txt.replace(/\d+(?:[.,\s\u00a0\u202f]\d+)*/, "0");
  }
  // Date du premier prelevement d'un essai : aujourd'hui + n jours (jour du visiteur, format de la
  // langue de la page) ; Stripe preleve a la fin de trial_period_days (create-checkout-session/trial.ts).
  function datePrelevement(jours, nowMs) {
    var d = new Date((typeof nowMs === "number" ? nowMs : Date.now()) + Number(jours) * 86400000);
    var loc = (G && G.I18N && typeof G.I18N.localeTag === "function" && G.I18N.localeTag()) || "fr-FR";
    try { return d.toLocaleDateString(loc, { day: "numeric", month: "long" }); } catch (e) { return d.toISOString().slice(0, 10); }
  }
  // Ligne juste sous le bouton d'essai : montant, date, puis le prix de chaque mois, condition, carte, comment
  // resilier ; meme phrase que la page Mon compte (compte_page.activation.first_charge, PR #222). Prix : celui du
  // mois du marche de la version (mois.text). Date : jour du VISITEUR (fuseau du navigateur) de maintenant + n
  // jours ; Stripe commence l'essai au paiement (trial_period_days, create-checkout-session/trial.ts), donc le
  // vrai prelevement tombe ce jour-la ou plus tard, jamais avant. Aucun rappel par e-mail n'est promis : aucune
  // tache planifiee ne l'envoie (CGV art. 6 : « aucun rappel n'est promis »). « Essai reserve a un premier
  // abonnement » (avocat du diable, 27/10/2026) : un ancien abonne paie tout de suite, sans essai
  // (create-checkout-session/trial.ts, reason « already_had_subscription »).
  function ligneEssai(mois, jours, nowMs) {
    return tf("offre_pro.trial_first_charge", "Premier prélèvement : {price} le {date}, puis {price} chaque mois, seulement si tu ne résilies pas avant. Carte demandée ; résiliation en ligne depuis Mon compte. Essai réservé à un premier abonnement.", { price: mois.text, date: datePrelevement(jours, nowMs) });
  }
  // Sous le bouton : comment partir sans payer, et les deux conditions de l'essai (CGV art. 6). Aucun rappel promis.
  function noteEssai(jours, nowMs) {
    return tf("offre_pro.trial_cancel_note", "Avant le {date}, tu peux résilier en ligne depuis Mon compte : tu ne paies rien.", { date: datePrelevement(jours, nowMs) })
      + " " + t("offre_pro.trial_step_note", "Carte demandée. Essai réservé à un premier abonnement.");
  }
  // Sous le bouton d'essai du premier ecran (page Pro, match bloque) : une seule ligne, l'essentiel des
  // conditions (04/11/2026 : « trop d'ecriture en gris »). Le detail reste plus bas et sur la page abonnement.
  function ligneEssaiCourte(mois, jours, nowMs) {
    return tf("offre_pro.trial_short", "{zero} aujourd’hui, carte demandée. {price}/mois à partir du {date}, sauf si tu annules avant.", { zero: zeroDu(mois), price: mois.text, date: datePrelevement(jours, nowMs) });
  }
  function ligneBouton(p, mode, connecte, jours) {
    if (!p) return "";
    if (mode === "paiement" && !connecte && !(p.interval === "month" && jours)) return t("offre_pro.cta_signup", "Créer mon compte et continuer");
    // Essai (correction C4 du 27/10/2026, « la peur de la carte ») : le montant d'aujourd'hui dans le bouton.
    if (p.interval === "month" && jours && mode !== "paiement") return tf("offre_pro.cta_trial_start", "Démarrer mes {n} jours gratuits", { n: jours });
    if (p.interval === "month" && jours) return tf("offre_pro.cta_trial_zero", "Essayer {n} jours : {zero} aujourd’hui", { n: jours, zero: zeroDu(p) });
    if (mode === "paiement") return tf("offre_pro.cta_pay", "Payer {price}", { price: p.text });
    var nom = NOMS[p.interval];
    if (nom) return tf("offre_pro.cta_continue_plan", "Continuer avec {plan}", { plan: t(nom[0], nom[1]) });
    return t("offre_pro.cta_continue_" + p.interval, { week: "Continuer avec la semaine", month: "Continuer avec le mois", year: "Continuer avec l’année" }[p.interval]);
  }
  // Recapitulatif de la duree choisie : ce qui est preleve aujourd'hui, puis ensuite. Fonction pure (testee).
  // Essai (mois) : rien aujourd'hui, le prix du mois a la date de fin d'essai (CGV art. 6, correction C4 du 27/10).
  // Annee : une seule ligne ; le renouvellement annuel est ecrit une fois, sous le bouton (pointsPaiement).
  function recap(x, jours, nowMs) {
    if (!x) return [];
    var auj = t("offre_pro.trial_row_today", "Aujourd’hui");
    if (x.interval === "month" && jours) {
      return [
        [auj + " · " + t("offre_pro.trial_row_today_text", "Rien n’est prélevé"), zeroDu(x)],
        [tf("offre_pro.trial_step_charge_label", "Le {date}", { date: datePrelevement(jours, nowMs) }) + " · " + t("offre_pro.trial_row_charge", "Puis chaque mois, si tu n’as pas résilié"), x.text]
      ];
    }
    if (x.interval === "year") return [[auj + " · " + t("offre_pro.recap_year_once", "12 mois payés en une fois"), x.text]];
    return [
      [auj, x.text],
      [x.interval === "week" ? t("offre_pro.recap_then_week", "Puis chaque semaine, sauf résiliation") : t("offre_pro.recap_then_month", "Puis chaque mois, sauf résiliation"), x.text]
    ];
  }
  // Note sous le prix. Vitrine : comme avant. Paiement (12/11/2026) : l'essai ou l'economie de l'annee
  // seulement ; plus d'equivalent par semaine ni de phrase qui repete le recapitulatif.
  function notePrix(x, jours, mode) {
    if (x.interval === "month" && jours) return tf("offre_pro.trial_badge", "{n} jours d’essai", { n: jours });
    if (mode !== "paiement") return ligneFacture(x);
    return x.interval === "year" && x.savingsPct ? tf("offre_pro.billing_year_savings", "{pct} % de moins que 12 mois au tarif mensuel", { pct: x.savingsPct }) : "";
  }
  function lignePaiement(p) {
    var debut = t("offre_pro.pay_card", "Carte bancaire") + " · " + t("offre_pro.pay_stripe", "Paiement sécurisé par Stripe");
    // Annuel : jamais « sans engagement » (CGV art. 6 : 12 mois payes d'avance).
    if (p && p.interval === "year") return debut + " · " + t("offre_pro.pay_year", "12 mois payés en une fois, renouvelés chaque année sauf résiliation avant l’échéance, depuis ton compte");
    return debut + " · " + t("offre_pro.pay_no_commitment", "Sans engagement") + " · " + t("offre_pro.pay_cancel", "Résiliable en ligne à tout moment");
  }

  // ---- Preuve de la veille (correction C2 du 27/10/2026) ----------------------
  // « Hier, publies avant les matchs : X gagnes, Y perdus. » pres du bouton de paiement. Lu dans
  // preuves/bilan-hier.json (champ paris_simples), calcule UNE fois chaque matin par le calcul quotidien
  // (lib/bilan-hier.js#bilanParisSimples : predictions_archive, la meme source que la bande des resultats).
  // Montre seulement si le bilan porte sur la veille, a Paris ET pour le visiteur (jamais un vieux bilan,
  // jamais le jour meme d'un visiteur du Mexique), et s'il y a au moins un resultat. Paris pas encore
  // regles : dits (« en attente »), jamais caches. Ni pourcentage, ni lien vers un historique, ni vert ni rouge.
  function jourIso(d) { var p = function (x) { return (x < 10 ? "0" : "") + x; }; return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()); }
  function veilles(nowMs) {
    var n = new Date(typeof nowMs === "number" ? nowMs : Date.now());
    var local = jourIso(new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1, 12));
    var paris = null;
    try {
      var x = {};
      new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(n).forEach(function (q) { x[q.type] = q.value; });
      paris = jourIso(new Date(Number(x.year), Number(x.month) - 1, Number(x.day) - 1, 12));
    } catch (e) { paris = null; }
    return { local: local, paris: paris };
  }
  function entier(v) { var x = Number(v); return Number.isInteger(x) && x >= 0 ? x : null; }
  function pluriel(n) {
    var loc = (G && G.I18N && typeof G.I18N.localeTag === "function" && G.I18N.localeTag()) || "fr-FR";
    try { return new Intl.PluralRules(loc).select(n) === "one" ? "one" : "other"; } catch (e) { return n === 1 ? "one" : "other"; }
  }
  var FB_PREUVE = { won_one: "{n} gagné", won_other: "{n} gagnés", lost_one: "{n} perdu", lost_other: "{n} perdus",
    void_one: "{n} annulé", void_other: "{n} annulés", pending_one: "{n} en attente de résultat", pending_other: "{n} en attente de résultat" };
  function morceau(cle, n) { var k = cle + "_" + pluriel(n); return "<b>" + esc(tf("preuve_simples." + k, FB_PREUVE[k], { n: n })) + "</b>"; }
  // b : contenu de preuves/bilan-hier.json. -> HTML de la ligne (deja echappe) ou "" (rien a montrer).
  function lignePreuve(b, nowMs) {
    var s = b && b.paris_simples;
    if (!s || typeof s !== "object" || !s.jour || s.jour !== b.jour) return "";
    var v = veilles(nowMs);
    if (s.jour !== v.paris || s.jour !== v.local) return "";
    var g = entier(s.gagnes), p = entier(s.perdus), an = entier(s.annules) || 0, a = entier(s.en_attente) || 0;
    if (g === null || p === null || g + p === 0) return "";
    // Gagnes et perdus toujours ; annules (controle historique-public du 27/10/2026) et paris en attente des qu'il y en a.
    var liste = [morceau("won", g), morceau("lost", p)];
    if (an) liste.push(morceau("void", an));
    if (a) liste.push(morceau("pending", a));
    // Gabarit traduit echappe, puis la liste (morceaux deja echappes) inseree.
    return esc(t("preuve_simples.line", "Hier, publiés avant les matchs : {list}.")).replace("{list}", liste.join(", "));
  }

  // ---- Composants (vrais composants de bibliotheques, aucun dessin fait main) --
  // Icones : Lucide (lib/icones.js, ISC). Bouton : Magic UI « Shimmer Button ».
  // Cadre : Magic UI « Border Beam ». Durees : HyperUI « Radio Groups » n° 2.
  // Comportements et CSS : lib/composants.js, assets/composants.css.
  function icone(k, cls) { var I = G && G.IasharkIcones; return I ? I.svg(k, cls || "op-ico") : ""; }
  function C() { return G && G.IasharkComposants; }
  function bouton(o) {
    var K = C();
    if (K) return K.boutonShimmer(o);
    var attrs = o.attrs ? " " + o.attrs : "";
    var cls = "mu-shimmer" + (o.cls ? " " + o.cls : "");
    var lab = '<span data-mu-label>' + esc(o.label) + "</span>";
    return o.href != null ? '<a class="' + cls + '" href="' + esc(o.href) + '"' + attrs + ">" + lab + "</a>" : '<button type="button" class="' + cls + '"' + attrs + ">" + lab + "</button>";
  }

  // Langue du visiteur : le panneau Marches n'existe qu'en francais (libelles du calcul).
  function langueFr() { return !(G && G.I18N && G.I18N.locale) || G.I18N.locale === "fr"; }
  // Ce que donne Pro : 3 ou 4 phrases, chacune vraie aujourd'hui, POUR CE VISITEUR (OUVERT,
  // langue, marche ; controle de l'avocat du diable du 04/10, points 1 et 4) ET, sur un match
  // bloque, POUR CE MATCH (controle UX du 04/10, tour 2 : on ne promet « les scores les plus
  // probables » ou « le film du match » que si Pro les aura vraiment ici). o : { contexte,
  // contenus (pro_sections du match, liste publique), nbMarches }.
  //  - contexte « match » : le pari de ce match, tous les autres matchs, puis jusqu'a deux
  //    contenus que CE match a vraiment (marches, scores, qui ouvre le score, film, buteurs) ;
  //  - ailleurs : ce qui est vrai pour chaque match du jour, et les contenus du moteur v3
  //    annonces avec leur condition (« sur les championnats les mieux mesures »).
  var MAX_AVANTAGES = 4;
  function avantages(o) {
    o = o || {};
    var l;
    if (o.contexte === "match") {
      var c = Array.isArray(o.contenus) ? o.contenus : [];
      var a = function (k) { return c.indexOf(k) !== -1; };
      // Match sans pari retenu (no_signal, o.pari === false) : on ne promet pas « le pari retenu sur
      // ce match » (26/10/2026 : la page disait en meme temps « Pas de pari retenu »).
      l = (o.pari === false ? [] : [["chart-column", t("offre_pro.benefit_pick", "Le pari retenu sur ce match, sa chance et pourquoi.")]])
        .concat([["calendar-days", t("offre_pro.benefit_every_match", "Tous les autres matchs du jour, ouverts aussi.")]]);
      var nb = Number(o.nbMarches);
      var options = [];
      if (a("marches") && langueFr()) options.push(["list-checks", Number.isInteger(nb) && nb > 0 ? tf("offre_pro.benefit_markets_n", "Les {n} marchés de ce match, avec leur chance.", { n: nb }) : t("offre_pro.benefit_markets", "Tous les marchés du match, avec leur chance.")]);
      // Scores et nombre de buts seulement s'ils seront sur la page (« sim_scores », grille du v3) ;
      // sinon « 10 000 fois » donne victoire / nul / victoire (cotes du marche, 04/10/2026, soir).
      if (a("sim_scores")) options.push(["repeat", t("offre_pro.benefit_sim", "Les scores les plus probables et le nombre de buts de ce match.")]);
      else if (a("sim")) options.push(["repeat", t("offre_pro.benefit_sim_issues", "Ce match ramené à 10 000 matchs : combien de fois chaque équipe gagne.")]);
      if (a("et_si")) options.push(["goal", t("offre_pro.benefit_first_whatif", "Qui ouvre le score, et « Et si… ? » : la chance de gagner selon qui marque en premier.")]);
      else if (a("premier")) options.push(["goal", t("offre_pro.benefit_first", "Qui a le plus de chances d’ouvrir le score.")]);
      if (a("film")) options.push(["clapperboard", a("film_modele") ? t("offre_pro.benefit_film_model", "Le film du match, avec la chance d’un but par quart d’heure.") : t("offre_pro.benefit_film_teams", "Le film du match en six quarts d’heure et les deux équipes comparées.")]);
      if (a("joueurs")) options.push(["user-round", t("offre_pro.benefit_scorers", "Les buteurs les plus probables du match.")]);
      return l.concat(options).slice(0, MAX_AVANTAGES);
    }
    l = [["chart-column", t("offre_pro.benefit_all_matches", "Tous les matchs du jour ouverts : l’analyse, et le pari quand le modèle en retient un, avec sa chance et pourquoi.")]];
    if (OUVERT.tickets) l.push(["ticket", t("offre_pro.benefit_tickets", "Le petit et le grand combiné du jour, et la Sélection en or.")]);
    if (langueFr()) l.push(["list-checks", t("offre_pro.benefit_markets", "Tous les marchés du match, avec leur chance.")]);
    l.push(["clapperboard", t("offre_pro.benefit_film_teams", "Le film du match en six quarts d’heure et les deux équipes comparées.")]);
    l.push(["goal", t("offre_pro.benefit_v3", "Sur les championnats les mieux mesurés : les scores les plus probables et qui ouvre le score.")]);
    return l.slice(0, MAX_AVANTAGES);
  }
  // Comment se passe le paiement : une liste courte, chaque point avec son icone.
  function pointsPaiement(p) {
    var l = [["shield-check", t("offre_pro.pay_stripe", "Paiement sécurisé par Stripe")]];
    // Annuel : jamais « sans engagement » (CGV art. 6 : 12 mois payes d'avance).
    if (p && p.interval === "year") l.push(["calendar-days", t("offre_pro.pay_year", "12 mois payés en une fois, renouvelés chaque année sauf résiliation avant l’échéance, depuis ton compte")]);
    else l.push(["circle-check", t("offre_pro.pay_no_commitment", "Sans engagement")]);
    return l;
  }
  function htmlPaiement(p) {
    return pointsPaiement(p).map(function (x) { return "<li>" + esc(x[1]) + "</li>"; }).join("");
  }

  // ---- Tarifs A (26/12/2026, choisi par Clement sur maquette) ------------------
  // Accueil et page Pro : les formules cote a cote, colonne cyan qui glisse sous la formule touchee,
  // et un bouton par formule sous le tableau (un seul bouton laissait croire que « Pronos » seul n'existait pas). Une ligne = [cle, court, long, icone, gratuit, pronos, month].
  var LIGNES = [
    ["r1", "Forme, classement", "La forme et le classement", "calendar-days", 1, 1, 1],
    ["r2", "Analyse offerte", "L’analyse offerte du jour", "file-text", 1, 1, 1],
    ["r7", "Buteurs du jour", "Les buteurs du jour", "goal", 1, 1, 1],
    ["r10", "Chat IASHARK", "Le chat IASHARK", "message-circle", 1, 1, 1],
    ["r3", "Pari de chaque match", "Le pari retenu de chaque match", "target", 0, 1, 1],
    ["r4", "Sa chance, pourquoi", "Sa chance et pourquoi", "percent", 0, 1, 1],
    ["r5", "Combinés du jour", "Petit et grand combiné du jour", "layers", 0, 0, 1],
    ["r8", "Montantes", "Les paris des 3 montantes", "trending-up", 0, 0, 1],
    ["r9", "Nul, penalty, 1N2", "Nul du jour, penalty et grille 1N2", "list-checks", 0, 0, 1]
  ];
  function enTableau(o) { return o.mode !== "paiement" && (!o.contexte || o.contexte === "general" || o.contexte === "abonnement") && !!(o.plans && o.plans.length); }
  function boutonTableau(id, connecte) {
    if (id === "free") return connecte ? t("offre_pro.pro_cta_home", "Voir les matchs du jour") : t("tarifs.cta_free", "Créer un compte gratuit");
    return tf("tarifs.cta_plan", "Choisir {plan}", { plan: t(NOMS[id][0], NOMS[id][1]) });
  }
  // 26/12/2026 (Clement : « il clique sur le prix et ca ouvre Stripe direct ») : la tete de colonne
  // entiere (nom, prix) est un lien d'achat ; data-op-direct ouvre Stripe (voir direct()).
  // Meme jour (Clement : « le bouton payer en dessous du bloc ») : le bouton « Payer » est au pied de chaque colonne.
  function teteTableau(o, c) {
    var h = '<span class="op-tab-nom">' + esc(c.nom) + "</span><b>" + esc(c.prix) + "</b><small>" + esc(c.par) + "</small>";
    if (c.id === "free") return '<span class="op-tab-choix">' + h + "</span>";
    return lienAchat(o, c, "op-tab-choix", h);
  }
  function lienAchat(o, c, classe, contenu) {
    return '<a class="' + classe + ' op-tab-prendre" data-op-direct data-iv="' + c.id + '" href="' + esc((o.liens && o.liens[c.id]) || o.lienCta || "#") + '" aria-label="' + esc(t("tarifs.pick", "Payer") + " · " + c.nom + " · " + c.prix + " " + c.par) + '"'
      + (o.suivi ? ' data-track="' + esc(o.suivi) + '" data-track-kind="' + esc(o.suivi) + '"' : "") + ">" + contenu + "</a>";
  }
  function htmlTableau(o, uid) {
    var cols = [{ id: "free", nom: t("tarifs.free", "Gratuit"), prix: zeroDu(o.plans[0]), par: t("tarifs.free_period", "toujours"), k: 4 }]
      .concat(o.plans.map(function (x) { return { id: x.interval, nom: t(NOMS[x.interval][0], NOMS[x.interval][1]), prix: x.text, par: t("tarifs.plan_period", "par mois"), k: x.interval === "month" ? 6 : 5 }; }));
    var choisi = o.choisi;
    var i = cols.map(function (c) { return c.id; }).indexOf(choisi);
    var long = cols.some(function (c) { return /^[A-Z]/.test(c.prix) || String(c.prix).length > 6; });
    var oui = t("tarifs.yes", "Inclus"), non = t("tarifs.no", "Non inclus");
    var tete = o.contexte === "abonnement"
      ? '<h2 class="op-title op-sr" id="' + uid + '-t">' + esc(titre("abonnement")) + "</h2>"
      : '<h2 class="op-tab-titre" id="' + uid + '-t">' + esc(t("tarifs.title", "Ne regarde plus un match")) + " <span>" + esc(t("tarifs.title_hl", "au hasard")) + "</span></h2>";
    return '<section class="op op--vitrine op--tableau" data-op-ctx="' + esc(o.contexte || "general") + '" aria-labelledby="' + uid + '-t">' + tete
      + '<div class="op-tab-boite" style="--n:' + cols.length + ";--i:" + i + '">'
      + '<div class="op-tab-col" aria-hidden="true"></div>'
      + '<table class="op-tab' + (long ? " op-tab--long" : "") + '"><caption class="op-sr">' + esc(t("tarifs.aria", "Comparer les formules")) + "</caption>"
      + "<colgroup><col>" + cols.map(function () { return '<col class="op-tab-c">'; }).join("") + "</colgroup><thead><tr><td></td>"
      + cols.map(function (c) {
        return '<th scope="col">' + teteTableau(o, c) + "</th>";
      }).join("") + "</tr></thead><tbody>"
      + LIGNES.map(function (l) {
        return '<tr><th scope="row"><span class="op-tab-lib">' + icone(l[3]) + '<span class="op-tab-s">' + esc(t("tarifs." + l[0] + "s", l[1])) + '</span><span class="op-tab-l">' + esc(t("tarifs." + l[0], l[2])) + "</span></span></th>"
          + cols.map(function (c) { var ok = l[c.k]; return '<td data-iv="' + c.id + '"' + (c.id === choisi ? ' class="is-on"' : "") + ">" + icone(ok ? "check" : "minus") + '<span class="op-sr">' + esc(ok ? oui : non) + "</span></td>"; }).join("") + "</tr>";
      }).join("") + "</tbody><tfoot><tr><td></td>"
      + cols.map(function (c) { return "<td>" + (c.id === "free" ? "" : lienAchat(o, c, "op-tab-pied", '<span class="op-tab-btn">' + esc(t("tarifs.pick", "Payer")) + "</span>")) + "</td>"; }).join("")
      + "</tr></tfoot></table></div>"
      + '<p class="op-msg op-tab-msg" role="status" aria-live="polite"></p>'
      + '<p class="op-tab-libre"><a href="' + esc((o.liens && o.liens.free) || "#") + '">' + esc(boutonTableau("free", o.connecte)) + "</a></p>"
      + '<p class="op-tab-note">' + esc(t("tarifs.note", "Résiliable à tout moment. Estimations statistiques, sans promesse de résultat. 18+")) + "</p></section>";
  }

  var seq = 0;
  // Rendu complet (fonction pure, testee). o : { mode, contexte, plans, choisi,
  // jours, connecte, sousTitre (HTML deja echappe), contexteMatch (texte), uid, lienCta,
  // contenus (pro_sections du match bloque), nbMarches }
  function html(o) {
    var uid = o.uid || "op" + (++seq);
    if (enTableau(o)) return htmlTableau(o, uid);
    var liste = o.plans || [];
    var p = liste.filter(function (x) { return x.interval === o.choisi; })[0] || null;
    var mois = liste.filter(function (x) { return x.interval === "month"; })[0] || null;
    var ferme = !liste.length;
    // Page abonnement : le titre du composant est le titre de la page (h1) ; partout
    // ailleurs il reste un h2 sous le titre de la page.
    var hx = o.titreBalise === "h1" ? "h1" : "h2";
    // Page de paiement et Mon compte (mode paiement, contexte general) : le titre dit l'action.
    var payer = o.mode === "paiement" && (!o.contexte || o.contexte === "general");
    var tete = '<div class="op-head">'
      + (o.contexte === "match" || o.contexte === "tickets" ? '<span class="op-lock" aria-hidden="true">' + icone("lock") + "</span>" : "")
      + "<" + hx + ' class="op-title" id="' + uid + '-t">' + esc(titre(payer ? "paiement" : o.contexte)) + "</" + hx + ">"
      + (o.sousTitre ? '<div class="op-sub">' + o.sousTitre + "</div>"
        : (payer ? '<p class="op-sub">' + esc(t("offre_pro.pay_sub", "Toutes les analyses du jour sur ton compte IASHARK.")) + "</p>" : ""))
      + (o.contexteMatch ? '<p class="op-from">' + o.contexteMatch + "</p>" : "")
      + "</div>";
    var choix;
    if (ferme) {
      choix = '<p class="op-closed">' + esc(t("offre_pro.closed", "Le paiement n’est pas encore ouvert pour ce pays. Aucun montant ne sera prélevé.")) + "</p>";
    } else {
      // 12/11/2026 (Clement : « page de passage a l'action beaucoup trop longue ») : structure du composant
      // « Single Plan Pricing Card » de 21st.dev (olewandowski1/pricing-3) : un selecteur de duree en une
      // ligne, puis UNE seule carte pour la duree choisie (prix, 3 avantages). Les .op-plan gardent data-iv
      // et le bouton radio : mount() bascule is-on sur le selecteur ET sur la carte de la duree choisie.
      // 06/12/2026 : deux cartes cote a cote (une pile sur telephone), la formule « Pronos + Combines » mise en avant.
      // Les .op-plan gardent data-iv et le bouton radio : mount() bascule is-on sur la carte choisie.
      choix = '<fieldset class="hu-radios op-plans op-duo"><legend class="op-sr">' + esc(t("offre_pro.legend", "Choisis ta formule")) + "</legend>"
        + liste.map(function (x) {
          var on = x.interval === o.choisi;
          var complet = x.interval === "month";
          var paiement = o.mode === "paiement";
          var lignes = [t("offre_pro.card_pick", "Le pari retenu de chaque match, sa chance et pourquoi.")];
          if (complet) lignes.push(t("offre_pro.benefit_tickets", "Le petit et le grand combiné du jour, et la Sélection en or."));
          lignes.push(t("offre_pro.cancel_anytime", "Résiliable à tout moment."));
          return '<label class="op-plan op-offre' + (complet ? " op-reco" : "") + (on ? " is-on" : "") + '" data-iv="' + x.interval + '">'
            + '<input type="radio" name="' + uid + '-d" value="' + x.interval + '"' + (on ? " checked" : "") + ">"
            + (complet ? '<small class="op-reco-tag">' + esc(t("offre_pro.reco_tag", "Le plus complet")) + "</small>" : "")
            + '<span class="op-offre-nom">' + esc(t(NOMS[x.interval][0], NOMS[x.interval][1])) + "</span>"
            + '<p class="op-prix"><b>' + esc(x.text) + "</b><span>" + esc(t(PAR[x.interval][0], PAR[x.interval][1])) + "</span></p>"
            + '<ul class="op-benefits">' + lignes.map(function (a) { return "<li>" + icone("check") + "<span>" + esc(a) + "</span></li>"; }).join("") + "</ul>"
            + "</label>";
        }).join("") + "</fieldset>";
    }
    var cta = "";
    if (!ferme) {
      var suivi = o.suivi ? 'data-track="' + esc(o.suivi) + '" data-track-kind="' + esc(o.suivi) + '"' : "";
      var lab = ligneBouton(p, o.mode, o.connecte, o.jours);
      cta = o.mode === "paiement"
        ? '<div class="op-consent" id="checkoutConsent"' + (o.connecte ? "" : " hidden") + "></div>"
          // Connecte : bouton verrouille des le rendu, jusqu'aux cases cochees
          // (lib/checkout-consent.js le deverrouille) ; sans compte : jamais grise.
          + bouton({ label: lab, icone: "arrow-right", cls: "op-cta" + (o.connecte ? " iash-consent-locked" : ""), attrs: 'id="subscribeButton"' + (o.connecte ? ' aria-disabled="true"' : "") + (suivi ? " " + suivi : "") })
          + '<p class="op-msg" id="billingMessage" aria-live="polite"></p>'
        : bouton({ href: o.lienCta || "#", label: lab, icone: "arrow-right", cls: "op-cta", attrs: suivi });
    }
    // Essai (mois seulement) : JUSTE SOUS le bouton, le montant et la date du premier prelevement
    // (correction C4 du 27/10/2026 ; CGV art. 6 : prelevement automatique a la fin de l'essai sauf resiliation).
    var essai = !ferme && o.jours && mois ? '<p class="op-trial" data-op-trial' + (p && p.interval === "month" ? "" : " hidden") + ">"
      + esc(noteEssai(o.jours, o.maintenant)) + "</p>" : "";
    // Sortie gratuite (correction C1 du 27/10/2026, match bloque seulement) : le match offert du jour,
    // lu par l'appelant dans la meme source que l'accueil (lib/free-match.js#offertDuJour). Sans match
    // offert ce jour : rien. Suivi : clic « cta » libelle match_gate_free_exit (funnel-track.js).
    var sortie = o.sortie && o.sortie.href && o.sortie.match
      ? '<a class="op-sortie" href="' + esc(o.sortie.href) + '" data-track="match_gate_free_exit">'
        + "<span>" + esc(t("offre_pro.free_exit", "Pas maintenant : le match offert du jour est gratuit avec un compte.")) + "</span> "
        + "<b>" + esc(o.sortie.match) + '</b><span aria-hidden="true"> →</span></a>'
      : "";
    var paiement = ferme ? "" : '<ul class="op-pay" data-op-pay>' + htmlPaiement(p) + "</ul>";
    var K = C();
    // Match bloque avec essai (04/11/2026) : au telephone le bouton etait sous les trois durees, la
    // plupart repartaient avant. Bouton et conditions (montant, date) dans le premier ecran, durees dessous.
    var enHaut = o.contexte === "match" && o.mode !== "paiement" && !ferme && o.jours && mois && p && p.interval === "month";
    if (enHaut) essai = '<p class="op-trial" data-op-trial>' + esc(ligneEssaiCourte(mois, o.jours, o.maintenant)) + "</p>";
    return '<section class="op op--' + esc(o.mode || "vitrine") + '" data-op-ctx="' + esc(o.contexte || "general") + '" aria-labelledby="' + uid + '-t">'
      // Comment on paie JUSTE SOUS le bouton (controle UX du 04/10, tour 2 : sur ordinateur, en
      // paiement direct, la ligne « Carte · Stripe · sans engagement » passait sous la flottaison).
      + tete + (enHaut ? cta + essai + choix : choix + cta + essai) + sortie + paiement + "</section>";
  }

  // ---- Disponibilites du serveur ------------------------------------------
  // Corps EXACT : {"mode":"availability"} ; market seulement s'il existe
  // (gb/mx/za/us). Jamais market:'fr'. Une reponse par page (promesse gardee).
  var dispoPromesse = null;
  function corpsDisponibilite(market) {
    var body = { mode: "availability" };
    if (market && market.checkoutMarket && market.checkoutMarket !== "fr") body.market = market.checkoutMarket;
    return body;
  }
  function lireDisponibilite(market) {
    if (dispoPromesse) return dispoPromesse;
    var App = G && G.IasharkApp;
    if (!App || !App.url || !App.key || typeof G.fetch !== "function") return Promise.resolve(null);
    var requete = G.fetch(App.url + "/functions/v1/create-checkout-session", {
      method: "POST",
      headers: { apikey: App.key, Authorization: "Bearer " + App.key, "Content-Type": "application/json" },
      body: JSON.stringify(corpsDisponibilite(market))
    }).then(function (r) { return r.json(); }).then(function (d) {
      if (!d || d.mode !== "availability" || !d.intervals || typeof d.intervals !== "object") return null;
      return { intervals: d.intervals, trial_days: d.trial_days, trial_intervals: d.trial_intervals };
    }).catch(function () { return null; });
    var minuteur = null;
    var delai = new Promise(function (ok) { minuteur = setTimeout(function () { ok(null); }, 8000); });
    dispoPromesse = Promise.race([requete, delai]).then(function (x) { clearTimeout(minuteur); return x; });
    return dispoPromesse;
  }

  // ---- Paiement (mode « paiement ») ---------------------------------------
  // Meme appel que l'ancienne page abonnement (create-checkout-session), sans
  // la promo expiree du 25/09. dir : repertoire de retour Stripe ; market :
  // jamais pour la France (checkoutMarket null).
  function corpsPaiement(market, interval) {
    var body = { interval: interval || "month" };
    if (market && typeof market.dir === "string" && market.dir) body.dir = market.dir;
    if (market && market.checkoutMarket && market.checkoutMarket !== "fr") body.market = market.checkoutMarket;
    return body;
  }
  var RETOUR_KEY = "iashark.checkout.return";
  function chargerConsentement() {
    return new Promise(function (ok) {
      if (G.IasharkCheckoutConsent) return ok(G.IasharkCheckoutConsent);
      var s = G.document.createElement("script"); s.src = "/lib/checkout-consent.js";
      s.onload = function () { ok(G.IasharkCheckoutConsent || null); };
      s.onerror = function () { ok(null); };
      G.document.head.appendChild(s);
    });
  }
  // Suivi (19/10/2026, admin « Où on perd les clients ») : le paiement n'a pas
  // pu s'ouvrir -> checkout_failed { reason } : motif court seulement, jamais
  // de donnee personnelle (funnel-track.js, migration 0052).
  function signalerEchec(reason) {
    try { if (G.iasharkTrack) G.iasharkTrack("checkout_failed", { reason: String(reason || "inconnu").slice(0, 40) }); } catch (e) {}
  }
  function messageServeur(data) {
    var R = {
      market_not_configured: ["pricing_page.checkout_market_not_configured", "Le paiement n’est pas encore ouvert pour ce pays. Aucun montant n’a été prélevé."],
      interval_not_configured: ["pricing_page.checkout_interval_not_configured", "Cette durée n’est pas encore ouverte au paiement. Choisis une autre durée ou reviens bientôt. Aucun montant n’a été prélevé."],
      already_subscribed: ["pricing_page.checkout_already_subscribed", "Tu as déjà un abonnement Pro. Pour changer de durée, passe par ton compte."],
      price_mismatch: ["pricing_page.checkout_price_mismatch", "Le paiement de cette durée est momentanément indisponible. Aucun montant n’a été prélevé."]
    };
    var x = data && data.processed === false && R[data.reason];
    return x ? t(x[0], x[1]) : t("pricing_page.checkout_unavailable", "Le paiement en ligne sera bientôt disponible.");
  }

  // ---- Montage -------------------------------------------------------------
  // el : conteneur. opts : { mode, contexte, next, duree, connecte, sousTitre,
  //   contexteMatch, suivi, onRetour(chemin), contenus, nbMarches,
  //   sortie ({ href, match } : match offert du jour, match bloque seulement),
  //   sansEssai (vrai : compte qui a deja eu un abonnement, aucun essai annonce : ni « 0 € aujourd'hui », ni
  //   date de premier prelevement ; create-checkout-session/trial.ts ne lui en donne pas) }
  function mount(el, opts) {
    if (!el) return null;
    opts = opts || {};
    var market = opts.market || (G && G.IASHARK_MARKET);
    var mode = opts.mode === "paiement" ? "paiement" : "vitrine";
    var etat = { dispo: null, choisi: null, consent: null, gratuit: false };
    var uid = "op" + (++seq);

    function cible() {
      if (etat.gratuit) return lienDe("free");
      return lienDe(etat.choisi);
    }
    function lienDe(id) {
      if (id === "free") return opts.connecte ? lienLocal("index.html") : lienLocal("inscription.html");
      return opts.connecte ? lienAbonnement(id, opts.next) : lienInscription(id, opts.next);
    }
    function liens() { return INTERVALLES.concat("free").reduce(function (o, id) { o[id] = lienDe(id); return o; }, {}); }
    function rendre() {
      var liste = plans(market, etat.dispo);
      etat.choisi = defaut(liste, etat.choisi || opts.duree);
      var jours = opts.sansEssai ? 0 : essaiOuvert(etat.dispo);
      el.innerHTML = html({ mode: mode, contexte: opts.contexte, plans: liste, choisi: etat.choisi, gratuit: etat.gratuit, jours: jours,
        connecte: !!opts.connecte, sousTitre: opts.sousTitre, contexteMatch: opts.contexteMatch, uid: uid, contenus: opts.contenus, nbMarches: opts.nbMarches, pari: opts.pari, sortie: opts.sortie, 
        lienCta: mode === "vitrine" ? cible() : null, liens: mode === "vitrine" ? liens() : null, lienConnexion: lienConnexion(etat.choisi, opts.next), suivi: opts.suivi, titreBalise: opts.titreBalise });
      brancher(liste, jours);
    }
    function maj(liste, jours) {
      var p = liste.filter(function (x) { return x.interval === etat.choisi; })[0];
      el.querySelectorAll(".op-plan").forEach(function (l) { l.classList.toggle("is-on", l.getAttribute("data-iv") === etat.choisi); });
      
      var lab = el.querySelector(".op-cta [data-mu-label]"); if (lab) lab.textContent = ligneBouton(p, mode, !!opts.connecte, jours);
      var pay = el.querySelector("[data-op-pay]"); if (pay) pay.innerHTML = htmlPaiement(p);
      var tr = el.querySelector("[data-op-trial]"); if (tr) tr.hidden = !(p && p.interval === "month");
      var a = el.querySelector("a.op-cta"); if (a) a.setAttribute("href", cible());
      
    }
    function brancher(liste, jours) {
      el.querySelectorAll('.op-plan input[type="radio"]').forEach(function (r) {
        r.addEventListener("change", function () { if (r.checked) { etat.choisi = r.value; maj(liste, jours); if (opts.onDuree) opts.onDuree(r.value); } });
      });
      // Vitrine : le prix (ou sa colonne) ouvre Stripe ; sinon le lien normal prend le relais.
      if (mode === "vitrine") {
        el.querySelectorAll("[data-op-direct], a.op-cta").forEach(function (a) {
          a.addEventListener("click", function (e) {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
            e.preventDefault(); direct(a, a.getAttribute("data-iv") || etat.choisi);
          });
        });
        el.querySelectorAll(".op-tab td[data-iv]").forEach(function (td) {
          var a = el.querySelector('[data-op-direct][data-iv="' + td.getAttribute("data-iv") + '"]');
          if (a) td.addEventListener("click", function () { a.click(); });
        });
      }
      if (mode !== "paiement") return;
      var bouton = el.querySelector("#subscribeButton") || el.querySelector(".op-cta");
      var box = el.querySelector(".op-consent");
      var sortie = el.querySelector(".op-msg");
      var message = function (txt, erreur) { if (!sortie) return; sortie.textContent = txt || ""; sortie.className = "op-msg" + (erreur ? " is-error" : ""); };
      if (!bouton) return;
      if (opts.connecte && box) {
        chargerConsentement().then(function (lib) {
          etat.consent = lib ? lib.mount(box, { buttons: [bouton] }) : null;
          if (etat.consent) box.addEventListener("change", function () { if (etat.consent.isValid()) message("", false); });
          if (opts.focusConsent && box.querySelector("input")) { try { box.querySelector("input").focus({ preventScroll: false }); } catch (e) {} }
        });
      }
      bouton.addEventListener("click", function () {
        if (!opts.connecte) { G.location.href = lienInscription(etat.choisi, opts.next); return; }
        payer(bouton, message);
      });
    }
    // Un clic -> Stripe, avec ou sans compte (la case des conditions est affichee par Stripe). Au moindre
    // probleme, on suit le lien du bouton : l'ancien chemin (compte puis paiement) marche toujours.
    var enCours = false;
    async function direct(a, duree) {
      if (enCours) return; enCours = true;
      var repli = a.getAttribute("href"), sortie = el.querySelector(".op-msg");
      a.setAttribute("aria-busy", "true");
      if (sortie) sortie.textContent = t("pricing_page.checkout_opening", "Ouverture du paiement sécurisé…");
      var fin = function () { enCours = false; a.removeAttribute("aria-busy"); if (sortie) sortie.textContent = ""; };
      try {
        var App = G.IasharkApp, s = await App.supabase.auth.getSession(), session = s.data && s.data.session;
        // Sans compte : inscription d'abord, puis paiement de la formule choisie (choix du 26/12/2026, tant que
        // l'e-mail « choisir ton mot de passe » envoye apres un paiement direct n'est pas verifie).
        if (!session) { fin(); G.location.href = repli; return; }
        var lib = await chargerConsentement(), parrain = G.iasharkAffiliate && G.iasharkAffiliate();
        var body = corpsPaiement(market, duree);
        body.direct = true;
        if (lib && lib.termsVersionFor) body.terms_version = lib.termsVersionFor(body.dir);
        if (parrain && parrain.last) body.ref = parrain.last;
        var stop = new AbortController(), minuterie = setTimeout(function () { stop.abort(); }, 12000);
        var r = await G.fetch(App.url + "/functions/v1/create-checkout-session", { method: "POST", signal: stop.signal, headers: { apikey: App.key, Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" }, body: JSON.stringify(body) });
        clearTimeout(minuterie);
        var data = await r.json();
        if (data && data.url && /^https:\/\/[a-z.]+\.stripe\.com\//.test(data.url)) {
          try {
            if (opts.next && /\/match\.html(\?|$)/.test(opts.next) && cheminInterne(opts.next)) G.sessionStorage.setItem(RETOUR_KEY, JSON.stringify({ path: opts.next, label: "" }));
            else G.sessionStorage.removeItem(RETOUR_KEY);
          } catch (e) {}
          try { if (G.iasharkTrack) G.iasharkTrack("checkout_started", { interval: String(duree || "").slice(0, 8), contexte: String(opts.contexte || "").slice(0, 20) }); } catch (e) {}
          G.location.href = data.url; return;
        }
        if (data && data.reason === "already_subscribed") { fin(); G.location.href = lienLocal("compte.html#abonnement"); return; }
        signalerEchec((data && (data.reason || data.code || data.error)) || "http_" + r.status);
      } catch (e) { signalerEchec("direct_reseau"); }
      fin();
      G.location.href = repli;
    }
    // Retour arriere depuis Stripe : la page revient de la memoire du navigateur, le bouton doit remarcher.
    if (G.addEventListener) G.addEventListener("pageshow", function (e) { if (e.persisted) { enCours = false; el.querySelectorAll("[aria-busy]").forEach(function (x) { x.removeAttribute("aria-busy"); }); var m = el.querySelector(".op-msg"); if (m) m.textContent = ""; } });
    async function payer(bouton, message) {
      var consent = etat.consent;
      // Jamais de paiement avant de connaitre les durees payables du serveur.
      var connue = etat.dispo || (await lireDisponibilite(market)) || dispoHistorique(market);
      if (!etat.dispo) { etat.dispo = connue; }
      if (!plans(market, etat.dispo).some(function (x) { return x.interval === etat.choisi; })) {
        message(messageServeur({ processed: false, reason: "interval_not_configured" }), true);
        signalerEchec("interval_not_configured");
        return;
      }
      if (!consent) { message(t("checkout_consent.error_load", "Les conditions de paiement n’ont pas pu être chargées. Rechargez la page."), true); signalerEchec("consent_not_loaded"); return; }
      if (!consent.check()) { message("", false); return; }
      var App = G.IasharkApp;
      if (!App) { message(t("pricing_page.checkout_error", "Impossible d’ouvrir le paiement pour le moment."), true); signalerEchec("app_missing"); return; }
      var ctx = await App.context();
      if (!ctx || !ctx.user) { G.location.href = lienInscription(etat.choisi, opts.next); return; }
      bouton.disabled = true;
      message(t("pricing_page.checkout_opening", "Ouverture du paiement sécurisé…"), false);
      try {
        var s = await App.supabase.auth.getSession();
        var jeton = s.data.session && s.data.session.access_token;
        var body = corpsPaiement(market, etat.choisi);
        body.consent = consent.payload();
        var r = await G.fetch(App.url + "/functions/v1/create-checkout-session", { method: "POST", headers: { apikey: App.key, Authorization: "Bearer " + jeton, "Content-Type": "application/json" }, body: JSON.stringify(body) });
        var data = await r.json();
        if (data && data.url) {
          if (opts.onRetour) opts.onRetour();
          // Suivi (21/10/2026, chantier « mesurer chaque etape ») : le client part vers Stripe.
          // Envoi en keepalive (funnel-track.js) : il survit au changement de page.
          try { if (G.iasharkTrack) G.iasharkTrack("checkout_started", { interval: String(etat.choisi || "").slice(0, 8), contexte: String(opts.contexte || "").slice(0, 20) }); } catch (e) {}
          G.location.href = data.url;
          return;
        }
        if (data && data.code === "consent_required") { if (consent.check()) message(data.message || consent.text("error_required"), true); else message("", false); signalerEchec("consent_required"); }
        else { message(messageServeur(data), true); signalerEchec((data && (data.reason || data.code)) || "http_" + r.status); }
      } catch (e) {
        message(t("pricing_page.checkout_error", "Impossible d’ouvrir le paiement pour le moment."), true);
        signalerEchec("reseau_ou_erreur");
      }
      bouton.disabled = false;
    }

    rendre();
    var apres = function () { lireDisponibilite(market).then(function (d) { etat.dispo = d || dispoHistorique(market); rendre(); }); };
    // Dictionnaire charge avant le rendu definitif (aucun flash en francais).
    if (G.I18N && G.I18N.init && !G.I18N.dict) Promise.resolve().then(function () { return G.I18N.init(); }).then(function () { rendre(); apres(); }, apres);
    else apres();
    return {
      el: el,
      interval: function () { return etat.choisi; },
      rerender: rendre
    };
  }

  return {
    OUVERT: OUVERT,
    mount: mount,
    html: html,
    recap: recap,
    plans: plans,
    essaiOuvert: essaiOuvert,
    defaut: defaut,
    dureeValide: dureeValide,
    lienTarifs: lienTarifs,
    lienAbonnement: lienAbonnement,
    lienInscription: lienInscription,
    lienConnexion: lienConnexion,
    corpsDisponibilite: corpsDisponibilite,
    dispoHistorique: dispoHistorique,
    corpsPaiement: corpsPaiement,
    lireDisponibilite: lireDisponibilite,
    ligneFacture: ligneFacture,
    ligneBouton: ligneBouton,
    ligneEssai: ligneEssai,
    ligneEssaiCourte: ligneEssaiCourte,
    lignePreuve: lignePreuve,
    datePrelevement: datePrelevement,
    lignePaiement: lignePaiement,
    pointsPaiement: pointsPaiement,
    bouton: bouton,
    avantages: avantages,
    cheminInterne: cheminInterne,
    RETOUR_KEY: RETOUR_KEY
  };
});
