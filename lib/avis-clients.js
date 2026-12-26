/* SECTION « CE QUE DISENT LES UTILISATEURS » (module de preuve sociale, demande de Clement du 24/12/2026).

   Source unique : data/avis-clients.json (avis de visiteurs, FR et EN melanges, du plus ancien au plus recent).
   La section affiche :
   - la note moyenne CALCULEE depuis le JSON (aucun chiffre en dur dans les pages) ;
   - une rangee de cartes qui defile au doigt (une carte + le bord de la suivante sur telephone, trois sur
     grand ecran), fleches precedent/suivant, clavier, sans defilement automatique (26/12/2026) ;
   - sur chaque avis : initiale, pseudo, date, etoiles et texte, echappe (esc). Carte reprise de la
     « Review Card » de Magic UI (MIT), aux couleurs du site ;
   - le badge « Utilisateur verifie » SEULEMENT si l'avis porte "verifie": true dans le JSON, c'est-a-dire
     s'il est rattache a un vrai compte : on n'affiche pas une verification qui n'a pas eu lieu ;
   - un lien « Laisser un avis » (LIEN_AVIS, constante a remplacer) et la mention 18+ / jeu responsable,
     presente comme dans le reste du site.

   Regles de fond (meme esprit que lib/bandeau-preuves.js) : aucune promesse de gain, aucun superlatif
   invente — les textes sont ceux du JSON, rien n'est reecrit ni trie par note.

   Module double : noteMoyenne() / html() (purs, testables node) ; monter(el) (navigateur) lit le JSON
   apres le chargement de la page, sans rien bloquer ; sans fichier, la section reste masquee. */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  else if (root) root.IasharkAvisClients = api;
})(typeof window !== "undefined" ? window : null, function (G) {
  "use strict";

  // Lien « Laisser un avis » : constante de configuration, a remplacer par la page ou le
  // formulaire d'avis definitif (actuellement la page contact, comme le reste du site).
  var LIEN_AVIS = "/contact.html";
  var URL_JSON = "/data/avis-clients.json";

  // ------------------------------------------------------------------ utilitaires
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function t(cle, defaut) {
    try { var I = G && G.I18N; var v = I && typeof I.t === "function" ? I.t("avis_clients." + cle, defaut) : null; return typeof v === "string" && v ? v : defaut; } catch (e) { return defaut; }
  }
  function tf(cle, defaut, vars) { return t(cle, defaut).replace(/\{(\w+)\}/g, function (_m, n) { return vars[n] == null ? "" : String(vars[n]); }); }
  function localeTag() { try { var I = G && G.I18N; return (I && typeof I.localeTag === "function" && I.localeTag()) || "fr-FR"; } catch (e) { return "fr-FR"; } }
  function ms(v) { var t0 = Date.parse(v); return isFinite(t0) ? t0 : null; }
  // « 02/10/2026 » (format de la langue de la page) ; date illisible : texte brut.
  function dateLisible(v) {
    var t0 = ms(v);
    if (t0 == null) return String(v || "");
    try { return new Date(t0).toLocaleDateString(localeTag(), { day: "2-digit", month: "2-digit", year: "numeric" }); }
    catch (e) { return String(v).slice(0, 10); }
  }
  function noteValide(n) { var x = Number(n); return isFinite(x) && x >= 1 && x <= 5 ? x : null; }

  // Note moyenne (et nombre) calculees depuis la liste du JSON. Liste vide : null.
  function noteMoyenne(avis) {
    var notes = (Array.isArray(avis) ? avis : []).map(function (a) { return a && noteValide(a.note); }).filter(function (x) { return x != null; });
    if (!notes.length) return null;
    var s = notes.reduce(function (a, b) { return a + b; }, 0);
    return { moyenne: Math.round((s / notes.length) * 10) / 10, n: notes.length };
  }

  // ------------------------------------------------------------------ rendu
  // Etoiles : 5 etoiles grises + 5 etoiles cyan en calque, largeur = note/5 (demi-etoile lisible).
  function etoiles(note) {
    var n = noteValide(note) || 0;
    var pct = Math.max(0, Math.min(100, (n / 5) * 100));
    return '<span class="av-et" role="img" aria-label="' + esc(String(n).replace(".", ",")) + '/5">'
      + '<span class="av-et-fond" aria-hidden="true">★★★★★</span>'
      + '<span class="av-et-plein" aria-hidden="true" style="width:' + pct + '%">★★★★★</span></span>';
  }

  function carte(a) {
    var pseudo = String(a.pseudo);
    return '<li class="av-item"><figure class="av-carte">'
      + '<figcaption class="av-tete"><span class="av-avatar" aria-hidden="true">' + esc(pseudo.charAt(0).toUpperCase()) + "</span>"
      + '<span class="av-qui"><span class="av-pseudo">' + esc(pseudo) + '</span><span class="av-date">' + esc(dateLisible(a.date)) + "</span></span>"
      + etoiles(a.note) + "</figcaption>"
      + '<blockquote class="av-texte"' + (a.lang ? ' lang="' + esc(a.lang) + '"' : "") + ">" + esc(a.texte) + "</blockquote>"
      + (a.verifie === true ? '<span class="av-verifie"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>' + esc(t("verified", "Utilisateur vérifié")) + "</span>" : "")
      + "</figure></li>";
  }

  // d : donnees du JSON. Retourne le HTML complet de la section, ou null (rien a afficher).
  function html(d) {
    var avis = d && Array.isArray(d.avis) ? d.avis.filter(function (a) { return a && typeof a.texte === "string" && a.texte.trim() && a.pseudo; }) : [];
    if (!avis.length) return null;
    var moy = noteMoyenne(avis);
    var moyenne = moy
      ? '<div class="av-moyenne"><b>' + esc(String(moy.moyenne).replace(".", ",")) + "</b>" + etoiles(moy.moyenne)
        + '<span class="av-compte">' + esc(tf("reviews_n", "{n} avis", { n: moy.n })) + "</span></div>"
      : "";

    function fleche(cls, nom, d) {
      return '<button type="button" class="av-fleche ' + cls + '" aria-label="' + esc(nom) + '"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg></button>';
    }
    return '<div class="av-in">'
      + '<div class="av-entete"><div><h2 class="av-titre">' + esc(t("title", "Ce que disent les utilisateurs")) + "</h2>" + moyenne + "</div>"
      + '<div class="av-nav">' + fleche("av-prev", t("prev", "Avis précédents"), "m15 18-6-6 6-6") + fleche("av-next", t("next", "Avis suivants"), "m9 18 6-6-6-6") + "</div></div>"
      + '<ul class="av-piste" tabindex="0" aria-label="' + esc(t("region", "Avis des utilisateurs")) + '">' + avis.map(carte).join("") + "</ul>"
      + '<div class="av-pied"><a class="av-avis-lien" href="' + esc(LIEN_AVIS) + '">' + esc(t("leave_review", "Laisser un avis")) + '<span aria-hidden="true">→</span></a>'
      + '<p class="av-18">' + esc(t("responsible", "18+ · Le jeu comporte des risques : endettement, dépendance. Pour être aidé : joueurs-info-service.fr")) + "</p></div>"
      + "</div>";
  }

  // Styles de la section (injectes une fois, prefixes av- : aucune collision avec les classes du site).
  // Couleurs, police et rythme : ceux des autres sections de l'accueil (fond #060b12, cartes #0d1926, cyan #20d5ef).
  var CSS = ".av{box-sizing:border-box;padding:48px 0;border-top:1px solid rgba(141,179,211,.14);font-family:Inter,'DM Sans',system-ui,sans-serif;color:#f4f7fb}"
    + ".av[hidden]{display:none}"
    + ".av *{box-sizing:border-box}"
    + ".av-in{max-width:1200px;margin:0 auto;padding:0 16px}"
    + ".av-entete{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;margin-bottom:20px}"
    + ".av-titre{margin:0;font-size:clamp(24px,3.2vw,38px);font-weight:800;line-height:1.12;letter-spacing:-.035em;color:#f4f7fb;text-wrap:balance}"
    + ".av-moyenne{display:flex;align-items:center;gap:8px;margin-top:10px;font-size:14px;color:#91a0b3}"
    + ".av-moyenne b{font-size:18px;color:#f4f7fb;font-variant-numeric:tabular-nums}"
    + ".av-et{position:relative;display:inline-block;flex:none;font-size:14px;line-height:1;letter-spacing:1px;white-space:nowrap}"
    + ".av-et-fond{color:#2b3a4b}"
    + ".av-et-plein{position:absolute;left:0;top:0;overflow:hidden;color:#20d5ef}"
    + ".av-piste{display:flex;gap:12px;margin:0 -16px;padding:2px 16px;list-style:none;overflow-x:auto;overscroll-behavior-x:contain;scroll-snap-type:x mandatory;scroll-padding:0 16px;scrollbar-width:none}"
    + ".av-piste::-webkit-scrollbar{display:none}"
    + ".av-piste:focus-visible{outline:2px solid #20d5ef;outline-offset:2px}"
    + ".av-item{flex:0 0 86%;max-width:360px;display:flex;scroll-snap-align:start}"
    + ".av-carte{width:100%;margin:0;display:flex;flex-direction:column;gap:14px;background:#0d1926;border:1px solid rgba(141,179,211,.14);border-radius:14px;padding:16px}"
    + ".av-tete{display:flex;align-items:center;gap:10px}"
    + ".av-avatar{flex:none;width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:rgba(32,213,239,.12);color:#20d5ef;font-size:15px;font-weight:700}"
    + ".av-qui{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}"
    + ".av-pseudo{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700;font-size:14px;line-height:1.25}"
    + ".av-date{font-size:12px;line-height:1.25;color:#91a0b3}"
    + ".av-texte{margin:0;padding:0;border:0;font-size:14.5px;font-style:normal;line-height:1.55;color:#c3ccd8}"
    + ".av-verifie{display:inline-flex;align-items:center;gap:5px;margin-top:auto;font-size:12px;font-weight:600;color:#20d5ef}"
    + ".av-nav{flex:none;display:flex;gap:8px}"
    + ".av-fleche{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:12px;border:1px solid rgba(141,179,211,.2);background:transparent;color:#f4f7fb;cursor:pointer;transition:border-color .15s,color .15s,opacity .15s}"
    + ".av-fleche:hover:not(:disabled){border-color:#20d5ef;color:#20d5ef}"
    + ".av-fleche:disabled{opacity:.35;cursor:default}"
    + ".av-fleche:focus-visible,.av-avis-lien:focus-visible{outline:2px solid #20d5ef;outline-offset:2px}"
    + ".av-pied{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 24px;margin-top:14px}"
    + ".av-avis-lien{display:inline-flex;align-items:center;gap:6px;min-height:44px;font-size:14px;font-weight:700;color:#20d5ef;text-decoration:none}"
    + ".av-avis-lien:hover{text-decoration:underline}"
    + ".av-18{margin:0;font-size:12px;color:#91a0b3;line-height:1.5}"
    + "@media (max-width:767px){.av-nav{display:none}}"
    + "@media (min-width:768px){.av{padding:80px 0}.av-in{padding:0 32px}.av-piste{gap:16px;margin:0;padding:2px 0;scroll-padding:0}.av-item{flex-basis:calc((100% - 32px)/3);max-width:none}.av-carte{padding:20px}}";

  // ------------------------------------------------------------------ montage (navigateur)
  // el : conteneur (#avisClients). Lecture differee, jamais bloquante ; sans fichier lisible, la section
  // reste masquee. Un seul montage par element.
  function monter(el, opts) {
    if (!el || el.getAttribute("data-av-monte") === "1" || !G || typeof G.fetch !== "function") return;
    el.setAttribute("data-av-monte", "1");
    var o = opts || {};
    var lancer = function () {
      G.fetch(o.url || URL_JSON, { cache: "no-cache" }).then(function (r) { return r && r.ok ? r.json() : null; }).then(function (d) {
        var h = d ? html(d) : null;
        if (!h) { el.hidden = true; return; }
        if (!G.document.getElementById("av-style")) { var st = G.document.createElement("style"); st.id = "av-style"; st.textContent = CSS; G.document.head.appendChild(st); }
        el.classList.add("av");
        el.innerHTML = h;
        el.hidden = false;
        var piste = el.querySelector(".av-piste"), prev = el.querySelector(".av-prev"), next = el.querySelector(".av-next");
        var doux = !(G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)").matches);
        function aller(sens) { piste.scrollBy({ left: sens * piste.clientWidth, behavior: doux ? "smooth" : "auto" }); }
        function bornes() {
          prev.disabled = piste.scrollLeft < 8;
          next.disabled = piste.scrollLeft + piste.clientWidth > piste.scrollWidth - 8;
        }
        prev.addEventListener("click", function () { aller(-1); });
        next.addEventListener("click", function () { aller(1); });
        piste.addEventListener("scroll", bornes, { passive: true });
        G.addEventListener("resize", bornes);
        bornes();
      }).catch(function () { el.hidden = true; });
    };
    var I = G.I18N;
    var pret = I && typeof I.init === "function" && !I.dict ? Promise.resolve().then(function () { return I.init(); }).catch(function () {}) : Promise.resolve();
    pret.then(function () {
      if (typeof G.requestIdleCallback === "function") G.requestIdleCallback(lancer, { timeout: 1500 });
      else G.setTimeout(lancer, 300);
    });
  }

  return { monter: monter, html: html, noteMoyenne: noteMoyenne, etoiles: etoiles, LIEN_AVIS: LIEN_AVIS, URL_JSON: URL_JSON };
});
