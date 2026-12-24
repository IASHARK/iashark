/* ASTUCES DE CONVERSION (demande de Clement du 24/12/2026) — trois blocs independants :
   1. BARRE STICKY MOBILE « Cote du jour » : apparaît apres 30 s (et une fois que le visiteur a fait
      defiler la page), fermable, lien Lollybet place. La cote vient de data-home.json (donnee publique
      du run) : le match mis en avant, avec la cote 1N2 la plus basse (favorite). Cette cote est la cote
      indicative du pipeline (data-home.json ne contient pas de cote ANJ : celle-ci est servie par
      match-data, derriere le compte). Le titre de la barre le dit ; aucune promesse de gain.
   2. POPUP GUIDE GRATUIT : desktop = sortie d'intention (souris qui quitte par le haut) ; mobile =
      apres 45 s. Formulaire email -> stockage localStorage + evenement funnel-track existant
      (window.iasharkTrack, funnel-track.js — evenement « click », liste fermee de la base, metadata
      kind=guide_email). Une fois par visiteur (7 jours), jamais si l'email est deja laisse.
   3. COMPTEUR DE PREUVE SOCIALE sur l'accueil : « +N parieurs suivent nos analyses cette semaine ».
      Nombre fixe PARAMETRABLE (COMPTEUR_PARIERS ci-dessous) : les funnel_events ne sont pas lisibles
      publiquement (RLS), un comptage cote client exposerait la cle. A ajuster a la main chaque semaine.

   Regles du site respectees : mention 18+ / jeu responsable sur la barre et la popup (comme partout),
   aucun superlatif, aucune promesse de gain, lien Lollybet = lien tracke /go/... (netlify edge go.ts),
   emplacement declare (data-go-e) comme les autres liens du site. Tous les textes passent par i18n
   (cles conversion.*) avec repli FR en dur. */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  else if (root) root.IasharkConversion = api;
})(typeof window !== "undefined" ? window : null, function (G) {
  "use strict";

  // ------------------------------------------------------------ CONFIGURATION (a remplir)
  // Lien d'affiliation Lollybet : PLACEHOLDER tracke du site (lib/lolly-page.js#LOLLY, edge go.ts).
  // A remplacer par le vrai lien tracke de Clement quand il est pret — un seul endroit, ici.
  var LIEN_LOLLY = "/go/lolly/site";
  var EMPACEMENT_STICKY = "sticky_mobile"; // declare a go.ts via data-go-e (<= 30 caracteres)
  var EMPACEMENT_POPUP = "popup_guide";
  // Compteur de preuve sociale : nombre fixe parametrable, a ajuster manuellement chaque semaine.
  var COMPTEUR_PARIERS = 1247;
  var STICKY_DELAI_MS = 30000;        // 30 s avant la barre sticky
  var STICKY_SCROLL_MIN = 80;         // px de defilement avant que la barre soit eligible
  var POPUP_DELAI_MOBILE_MS = 45000;  // 45 s sur mobile (desktop : sortie d'intention)
  var POPUP_LS_FERMEE = "iashark_guide_popup_fermee"; // horodatage de la derniere fermeture
  var POPUP_LS_EMAIL = "iashark_guide_email";         // email laisse (localStorage)
  var POPUP_REVENIR_MS = 7 * 86400000; // la popup peut revenir apres 7 jours
  var URL_HOME = "/data-home.json";

  // ------------------------------------------------------------ utilitaires
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function t(cle, defaut) {
    try { var I = G && G.I18N; var v = I && typeof I.t === "function" ? I.t("conversion." + cle, defaut) : null; return typeof v === "string" && v ? v : defaut; } catch (e) { return defaut; }
  }
  function tf(cle, defaut, vars) { return t(cle, defaut).replace(/\{(\w+)\}/g, function (_m, n) { return vars[n] == null ? "" : String(vars[n]); }); }
  function localeTag() { try { var I = G && G.I18N; return (I && typeof I.localeTag === "function" && I.localeTag()) || "fr-FR"; } catch (e) { return "fr-FR"; } }
  function ls(k, v) { try { if (v === undefined) return G.localStorage.getItem(k); G.localStorage.setItem(k, v); } catch (e) { return null; } }
  function coteNum(v) { var x = Number(String(v == null ? "" : v).replace(",", ".")); return isFinite(x) && x > 1 && x < 200 ? x : null; }
  function suivi(kind, meta) {
    try { if (typeof G.iasharkTrack === "function") G.iasharkTrack("click", Object.assign({ kind: kind }, meta || {})); } catch (e) {}
  }

  // ------------------------------------------------------------ 1. barre sticky mobile
  // Match a afficher : celui mis en avant (is_free), sinon le premier avec un signal, sinon le premier.
  function choisirMatch(d) {
    var ms = d && Array.isArray(d.matchs) ? d.matchs.filter(function (m) { return m && m.home && m.home.n && m.away && m.away.n; }) : [];
    return ms.find(function (m) { return m.is_free === true; }) || ms.find(function (m) { return m.has_signal === true; }) || ms[0] || null;
  }
  // Cote affichee : la plus basse des cotes 1N2 du match (cote du favori, donnee publique du pipeline).
  function coteFavorite(m) {
    var v = [coteNum(m && m.c1), coteNum(m && m.cn), coteNum(m && m.c2)].filter(function (x) { return x != null; });
    return v.length ? Math.min.apply(null, v) : null;
  }
  var STICKY_CSS = ".cv-sticky{position:fixed;left:0;right:0;bottom:0;z-index:120;box-sizing:border-box;display:flex;align-items:center;gap:8px;padding:9px 12px calc(9px + env(safe-area-inset-bottom));background:#0d1926;border-top:1px solid rgba(32,213,239,.25);box-shadow:0 -8px 24px rgba(0,0,0,.5);font-family:'DM Sans',system-ui,sans-serif;color:#e2e8f0;font-size:12.5px}"
    + ".cv-sticky[hidden]{display:none}"
    + ".cv-sticky-txt{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
    + ".cv-sticky-txt b{color:#20d5ef}"
    + ".cv-sticky-cote{font-variant-numeric:tabular-nums;font-weight:800;color:#fbbf24}"
    + ".cv-sticky-18{flex:none;font-size:9px;font-weight:700;color:#64748b;border:1px solid rgba(141,179,211,.25);border-radius:5px;padding:1px 4px}"
    + ".cv-sticky-cta{flex:none;display:inline-block;background:#20d5ef;color:#04141b;font-weight:800;font-size:12px;letter-spacing:.02em;border-radius:9px;padding:8px 14px;text-decoration:none}"
    + ".cv-sticky-cta:hover{filter:brightness(1.08)}"
    + ".cv-sticky-x{flex:none;width:28px;height:28px;display:inline-flex;align-items:center;justify-content:center;border:none;background:transparent;color:#64748b;cursor:pointer;padding:0}"
    + ".cv-sticky-x:focus-visible{outline:2px solid #20d5ef;outline-offset:2px;border-radius:8px}";

  function monterSticky() {
    var doc = G.document;
    var fermee = Number(ls(POPUP_LS_FERMEE)); // meme cle que la popup : un seul bloc a la fois, jamais les deux
    if (fermee && Date.now() - fermee < 86400000) return; // fermee recemment (journee) : on insiste pas
    var defile = false;
    // Signal « le visiteur a interagi avec la page » : defilement, toucher, molette ou clic.
    // (Un scrollTo programmatique n'emet pas toujours d'evenement scroll : on ecoute plusieurs signaux.)
    var signal = function () { defile = true; };
    G.addEventListener("scroll", function () { if (G.scrollY > STICKY_SCROLL_MIN) signal(); }, { passive: true });
    ["touchstart", "wheel", "pointerdown"].forEach(function (ev) { G.addEventListener(ev, signal, { passive: true }); });
    G.setTimeout(function () {
      if (!defile || !G.matchMedia || !G.matchMedia("(max-width: 767px)").matches) return;
      G.fetch(URL_HOME, { cache: "no-cache" }).then(function (r) { return r && r.ok ? r.json() : null; }).then(function (d) {
        var m = choisirMatch(d);
        if (!m) return;
        var cote = coteFavorite(m);
        var lib = tf("sticky_cote", "Cote du jour", {}) + " : " + esc(m.home.n) + " – " + esc(m.away.n);
        var corps = '<span class="cv-sticky-txt" title="' + esc(t("sticky_titre", "Cote indicative du pipeline, sans bookmaker — 18+")) + '">'
          + lib + (cote ? ' <span class="cv-sticky-cote">@ ' + esc(String(cote).replace(".", ",")) + "</span>" : "") + "</span>"
          + '<span class="cv-sticky-18" aria-hidden="true">18+</span>'
          + '<a class="cv-sticky-cta" href="' + esc(LIEN_LOLLY) + '" data-go-e="' + esc(EMPACEMENT_STICKY) + '" rel="sponsored noopener" target="_blank">'
          + esc(t("sticky_voir", "VOIR")) + "</a>"
          + '<button type="button" class="cv-sticky-x" aria-label="' + esc(t("sticky_fermer", "Fermer la barre")) + '"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button>';
        if (!doc.getElementById("cv-sticky-style")) { var st = doc.createElement("style"); st.id = "cv-sticky-style"; st.textContent = STICKY_CSS; doc.head.appendChild(st); }
        var barre = doc.createElement("div");
        barre.className = "cv-sticky"; barre.hidden = true;
        barre.setAttribute("role", "complementary"); barre.setAttribute("aria-label", t("sticky_aria", "Cote du jour et lien bookmaker"));
        barre.innerHTML = corps;
        doc.body.appendChild(barre);
        var cta = barre.querySelector(".cv-sticky-cta");
        if (cta) cta.addEventListener("click", function () { suivi("lolly_sticky", { emplacement: EMPACEMENT_STICKY }); });
        var x = barre.querySelector(".cv-sticky-x");
        if (x) x.addEventListener("click", function () { barre.hidden = true; ls(POPUP_LS_FERMEE, String(Date.now())); });
        barre.hidden = false; // apparition apres le delai + defilement ; simple apparition, sans animation bloquante
      }).catch(function (e) { if (G.console && G.console.warn) G.console.warn("[conversion] barre sticky : " + (e && e.message || e)); });
    }, STICKY_DELAI_MS);
  }

  // ------------------------------------------------------------ 2. popup guide gratuit
  var POPUP_CSS = ".cv-voile{position:fixed;inset:0;z-index:130;background:rgba(4,8,14,.72);display:flex;align-items:center;justify-content:center;padding:20px;font-family:'DM Sans',system-ui,sans-serif}"
    + ".cv-voile[hidden]{display:none}"
    + ".cv-popup{box-sizing:border-box;width:100%;max-width:420px;background:#0d1926;border:1px solid rgba(32,213,239,.3);border-radius:18px;padding:24px 22px;color:#e2e8f0;box-shadow:0 24px 60px rgba(0,0,0,.6);position:relative}"
    + ".cv-popup-x{position:absolute;top:10px;right:10px;width:32px;height:32px;display:inline-flex;align-items:center;justify-content:center;border:none;background:transparent;color:#64748b;cursor:pointer}"
    + ".cv-popup-x:focus-visible{outline:2px solid #20d5ef;outline-offset:2px;border-radius:8px}"
    + ".cv-popup-t{margin:0 0 8px;font-size:19px;font-weight:800;letter-spacing:-.01em}"
    + ".cv-popup-x-t{margin:0 0 16px;font-size:13.5px;line-height:1.55;color:#b7c3d2}"
    + ".cv-popup-f{display:flex;flex-direction:column;gap:10px}"
    + ".cv-popup-in{box-sizing:border-box;width:100%;height:44px;border-radius:11px;border:1px solid rgba(141,179,211,.25);background:#0a1420;color:#e2e8f0;font-size:14px;padding:0 12px;font-family:inherit}"
    + ".cv-popup-in:focus{outline:none;border-color:#20d5ef}"
    + ".cv-popup-cta{height:44px;border:none;border-radius:11px;background:#20d5ef;color:#04141b;font-weight:800;font-size:14px;cursor:pointer;font-family:inherit}"
    + ".cv-popup-cta:hover{filter:brightness(1.08)}"
    + ".cv-popup-cta:focus-visible{outline:2px solid #fbbf24;outline-offset:2px}"
    + ".cv-popup-err{margin:0;font-size:12px;color:#f87171;min-height:15px}"
    + ".cv-popup-ok{margin:0;font-size:14px;font-weight:700;color:#34d399;line-height:1.5}"
    + ".cv-popup-legal{margin:14px 0 0;font-size:10.5px;line-height:1.5;color:#64748b}";

  function popupDejaVue() {
    if (ls(POPUP_LS_EMAIL)) return true; // email deja laisse : plus jamais
    var f = Number(ls(POPUP_LS_FERMEE));
    return !!(f && Date.now() - f < POPUP_REVENIR_MS);
  }

  function montrerPopup() {
    var doc = G.document;
    if (doc.getElementById("cvPopup") || popupDejaVue()) return;
    // Une seule relance a la fois : si la barre sticky est visible, la popup attendra une autre visite.
    if (doc.querySelector(".cv-sticky:not([hidden])")) return;
    if (!doc.getElementById("cv-popup-style")) { var st = doc.createElement("style"); st.id = "cv-popup-style"; st.textContent = POPUP_CSS; doc.head.appendChild(st); }
    var voile = doc.createElement("div");
    voile.className = "cv-voile"; voile.hidden = true; voile.id = "cvPopup";
    voile.innerHTML = '<div class="cv-popup" role="dialog" aria-modal="true" aria-labelledby="cvPopupTitre">'
      + '<button type="button" class="cv-popup-x" aria-label="' + esc(t("popup_close", "Fermer")) + '"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button>'
      + '<h2 class="cv-popup-t" id="cvPopupTitre">' + esc(t("popup_title", "Le guide gratuit")) + "</h2>"
      + '<p class="cv-popup-x-t">' + esc(t("popup_text", "Recevez par email « Lire un match en probabilités » : la méthode IASHARK, des exemples d'analyses et les pièges des cotes.")) + "</p>"
      + '<form class="cv-popup-f" novalidate>'
      + '<input class="cv-popup-in" type="email" name="email" required autocomplete="email" placeholder="' + esc(t("popup_placeholder", "Ton email")) + '" aria-label="' + esc(t("popup_placeholder", "Ton email")) + '">'
      + '<button class="cv-popup-cta" type="submit">' + esc(t("popup_cta", "Recevoir le guide")) + "</button>"
      + '<p class="cv-popup-err" role="alert"></p>'
      + "</form>"
      + '<p class="cv-popup-legal">' + esc(t("popup_legal", "18+ · Le jeu comporte des risques. Désinscription en un clic.")) + "</p>"
      + "</div>";
    doc.body.appendChild(voile);

    function fermer() { voile.hidden = true; voile.remove(); ls(POPUP_LS_FERMEE, String(Date.now())); }
    voile.addEventListener("click", function (e) { if (e.target === voile) fermer(); });
    var x = voile.querySelector(".cv-popup-x");
    if (x) x.addEventListener("click", fermer);
    doc.addEventListener("keydown", function quitte(e) { if (e.key === "Escape" && doc.getElementById("cvPopup")) { fermer(); doc.removeEventListener("keydown", quitte); } });
    var form = voile.querySelector("form"), err = voile.querySelector(".cv-popup-err");
    if (form) form.addEventListener("submit", function (e) {
      e.preventDefault();
      var inp = form.querySelector("input[name=email]"), v = inp ? String(inp.value || "").trim() : "";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) { if (err) err.textContent = t("popup_err", "Cette adresse email ne semble pas valide."); return; }
      if (err) err.textContent = "";
      try { ls(POPUP_LS_EMAIL, JSON.stringify({ email: v, date: new Date().toISOString(), page: (G.location && G.location.pathname) || "" })); } catch (e2) {}
      suivi("guide_email", { emplacement: EMPACEMENT_POPUP }); // evenement funnel-track existant (« click »)
      form.outerHTML = '<p class="cv-popup-ok">' + esc(t("popup_ok", "C'est noté ! Le guide arrive dans ta boîte mail.")) + "</p>";
      G.setTimeout(fermer, 2600);
    });
    voile.hidden = false;
    var focusable = voile.querySelector("input");
    if (focusable) focusable.focus();
  }

  function monterPopup() {
    var desktop = !G.matchMedia || G.matchMedia("(min-width: 768px)").matches;
    if (desktop) {
      // Sortie d'intention : la souris quitte la fenetre par le haut (clientY <= 0, pas de cible).
      // Une seule ecoute du gesture : l'ecouteur se retire des qu'il a servi.
      var gesture = function (e) {
        if (!e.relatedTarget && (e.clientY == null || e.clientY <= 0)) {
          G.document.removeEventListener("mouseout", gesture);
          montrerPopup();
        }
      };
      G.document.addEventListener("mouseout", gesture);
      // Repli desktop : 45 s egalement, si la sortie d'intention n'a jamais eu lieu.
      G.setTimeout(function () { if (!G.document.getElementById("cvPopup")) montrerPopup(); }, POPUP_DELAI_MOBILE_MS + 15000);
    } else {
      G.setTimeout(montrerPopup, POPUP_DELAI_MOBILE_MS);
    }
  }

  // ------------------------------------------------------------ 3. compteur de preuve sociale
  // el : element de la page (accueil). Nombre fixe parametrable (COMPTEUR_PARIERS) : a ajuster
  // chaque semaine. Funnel_events n'est pas lisible publiquement (RLS) : pas de comptage cote client.
  function monterCompteur(el) {
    if (!el) return;
    var n = Number(COMPTEUR_PARIERS) || 0;
    var texte;
    try { texte = tf("compteur", "+{n} parieurs suivent nos analyses cette semaine", { n: n.toLocaleString(localeTag()) }); }
    catch (e) { texte = "+" + n + " parieurs suivent nos analyses cette semaine"; }
    el.textContent = texte;
    el.hidden = false;
  }

  // ------------------------------------------------------------ montage
  // opts : { sticky: booleen, popup: booleen, compteur: element|null }. Rien ne bloque le chargement.
  function monter(opts) {
    var o = opts || {};
    if (o.sticky && G && G.document && G.matchMedia && G.matchMedia("(max-width: 767px)").matches) monterSticky();
    if (o.popup && G && G.document) monterPopup();
    if (o.compteur) monterCompteur(o.compteur);
  }

  return {
    monter: monter, monterSticky: monterSticky, monterPopup: monterPopup, monterCompteur: monterCompteur,
    choisirMatch: choisirMatch, coteFavorite: coteFavorite,
    LIEN_LOLLY: LIEN_LOLLY, COMPTEUR_PARIERS: COMPTEUR_PARIERS, STICKY_DELAI_MS: STICKY_DELAI_MS, POPUP_DELAI_MOBILE_MS: POPUP_DELAI_MOBILE_MS,
  };
});
