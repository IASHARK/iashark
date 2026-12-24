/* SECTION « CE QUE DISENT LES UTILISATEURS » (module de preuve sociale, demande de Clement du 24/12/2026).

   Source unique : data/avis-clients.json (avis de visiteurs, FR et EN melanges, du plus ancien au plus recent).
   La section affiche :
   - la note moyenne CALCULEE depuis le JSON (aucun chiffre en dur dans les pages) ;
   - un carrousel de 3 avis visibles (grille sur grand ecran, pile sur mobile), navigation precedent/suivant
     + points, accessible au clavier, sans defilement automatique (prefers-reduced-motion respecte d'office) ;
   - sur chaque avis : pseudo, etoiles, date, badge « Utilisateur verifie » et le texte, echappe (esc) ;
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

  var AVIS_PAR_PAGE = 3;      // avis visibles a la fois (une « page » de carrousel)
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
  // Etoiles : 5 etoiles grises + 5 etoiles dorees en calque, largeur = note/5 (demi-etoile lisible).
  function etoiles(note) {
    var n = noteValide(note) || 0;
    var pct = Math.max(0, Math.min(100, (n / 5) * 100));
    return '<span class="av-et" role="img" aria-label="' + esc(String(n).replace(".", ",")) + '/5">'
      + '<span class="av-et-fond" aria-hidden="true">★★★★★</span>'
      + '<span class="av-et-plein" aria-hidden="true" style="width:' + pct + '%">★★★★★</span></span>';
  }

  function carte(a) {
    return '<figure class="av-carte">'
      + '<figcaption class="av-tete"><span class="av-pseudo">' + esc(a && a.pseudo) + '</span>'
      + '<span class="av-verifie"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>' + esc(t("verified", "Utilisateur vérifié")) + "</span></figcaption>"
      + '<div class="av-note">' + etoiles(a && a.note) + '<span class="av-date">' + esc(dateLisible(a && a.date)) + "</span></div>"
      + '<blockquote class="av-texte">' + esc(a && a.texte) + "</blockquote>"
      + "</figure>";
  }

  // d : donnees du JSON. Retourne le HTML complet de la section, ou null (rien a afficher).
  function html(d) {
    var avis = d && Array.isArray(d.avis) ? d.avis.filter(function (a) { return a && typeof a.texte === "string" && a.texte.trim() && a.pseudo; }) : [];
    if (!avis.length) return null;
    var moy = noteMoyenne(avis);
    var nPages = Math.ceil(avis.length / AVIS_PAR_PAGE);
    var pages = [];
    for (var p = 0; p < nPages; p++) pages.push(avis.slice(p * AVIS_PAR_PAGE, (p + 1) * AVIS_PAR_PAGE).map(carte).join(""));

    var points = "";
    for (var i = 0; i < nPages; i++) {
      points += '<button type="button" class="av-point" data-page="' + i + '" aria-label="' + esc(tf("page_n", "Page {n} sur {total}", { n: i + 1, total: nPages })) + '"' + (i === 0 ? ' aria-current="true"' : "") + "></button>";
    }
    var moyenne = moy
      ? '<div class="av-moyenne"><b>' + esc(String(moy.moyenne).replace(".", ",")) + "</b>" + etoiles(moy.moyenne)
        + '<span class="av-compte">' + esc(tf("reviews_n", "{n} avis", { n: moy.n })) + "</span></div>"
      : "";

    return {
      pages: pages, nPages: nPages,
      h: '<div class="av-in">'
        + '<div class="av-entete"><h2 class="av-titre">' + esc(t("title", "Ce que disent les utilisateurs")) + "</h2>" + moyenne + "</div>"
        + '<div class="av-carrousel"><div class="av-fenetre" tabindex="0" role="group" aria-label="' + esc(t("region", "Avis des utilisateurs")) + '"><div class="av-page av-page--active" data-page="0">' + pages[0] + "</div></div>"
        + (nPages > 1
          ? '<div class="av-nav">'
            + '<button type="button" class="av-fleche av-prev" aria-label="' + esc(t("prev", "Avis précédents")) + '"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button>'
            + '<div class="av-points">' + points + "</div>"
            + '<button type="button" class="av-fleche av-next" aria-label="' + esc(t("next", "Avis suivants")) + '"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button>'
            + "</div>"
          : "")
        + "</div>"
        + '<div class="av-pied"><a class="av-avis-lien" href="' + esc(LIEN_AVIS) + '">' + esc(t("leave_review", "Laisser un avis")) + '<span aria-hidden="true">→</span></a>'
        + '<p class="av-18">' + esc(t("responsible", "18+ · Le jeu comporte des risques : endettement, dépendance. Pour être aidé : joueurs-info-service.fr")) + "</p></div>"
        + "</div>"
    };
  }

  // Styles de la section (injectes une fois, prefixes av- : aucune collision avec les classes du site).
  var CSS = ".av{box-sizing:border-box;padding:28px 20px;border-top:1px solid rgba(141,179,211,.12);background:rgba(13,21,32,.5);font-family:'DM Sans',system-ui,sans-serif;color:#e2e8f0}"
    + ".av[hidden]{display:none}"
    + ".av-in{max-width:1100px;margin:0 auto}"
    + ".av-entete{display:flex;flex-wrap:wrap;align-items:baseline;gap:8px 22px;margin-bottom:18px}"
    + ".av-titre{margin:0;font-size:clamp(19px,2.4vw,24px);font-weight:800;letter-spacing:-.01em}"
    + ".av-moyenne{display:flex;align-items:center;gap:8px;font-size:13px;color:#94a3b8}"
    + ".av-moyenne b{font-size:20px;color:#fbbf24;font-variant-numeric:tabular-nums}"
    + ".av-compte{color:#64748b}"
    + ".av-et{position:relative;display:inline-block;font-size:14px;line-height:1;letter-spacing:2px}"
    + ".av-et-fond{color:#3a4a5c}"
    + ".av-et-plein{position:absolute;left:0;top:0;overflow:hidden;white-space:nowrap;color:#fbbf24}"
    + ".av-fenetre{overflow:hidden;border-radius:14px}"
    + ".av-page{display:none;grid-template-columns:repeat(3,1fr);gap:14px}"
    + ".av-page--active{display:grid;animation:av-apparait .25s ease}"
    + "@keyframes av-apparait{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}"
    + "@media (prefers-reduced-motion:reduce){.av-page--active{animation:none}}"
    + ".av-carte{box-sizing:border-box;margin:0;display:flex;flex-direction:column;gap:8px;background:#0d1926;border:1px solid rgba(141,179,211,.14);border-radius:14px;padding:16px 16px 14px}"
    + ".av-tete{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}"
    + ".av-pseudo{font-weight:700;font-size:14px}"
    + ".av-verifie{display:inline-flex;align-items:center;gap:4px;font-size:10.5px;font-weight:700;color:#34d399;background:rgba(52,211,153,.1);border:1px solid rgba(52,211,153,.25);border-radius:20px;padding:2px 8px;white-space:nowrap}"
    + ".av-note{display:flex;align-items:center;gap:8px}"
    + ".av-date{font-size:11.5px;color:#64748b}"
    + ".av-texte{margin:0;font-size:13px;line-height:1.6;color:#b7c3d2}"
    + ".av-nav{display:flex;align-items:center;justify-content:center;gap:14px;margin-top:14px}"
    + ".av-fleche{display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:10px;border:1px solid rgba(141,179,211,.2);background:#0d1926;color:#cbd5e1;cursor:pointer;transition:border-color .15s,color .15s}"
    + ".av-fleche:hover{border-color:#20d5ef;color:#20d5ef}"
    + ".av-fleche:focus-visible{outline:2px solid #20d5ef;outline-offset:2px}"
    + ".av-points{display:flex;gap:7px}"
    + ".av-point{width:8px;height:8px;border-radius:50%;border:none;padding:0;background:#3a4a5c;cursor:pointer;transition:background .15s,transform .15s}"
    + ".av-point[aria-current=\"true\"]{background:#20d5ef;transform:scale(1.25)}"
    + ".av-point:focus-visible{outline:2px solid #20d5ef;outline-offset:2px}"
    + ".av-pied{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 20px;margin-top:18px}"
    + ".av-avis-lien{display:inline-flex;align-items:center;gap:6px;font-size:13.5px;font-weight:700;color:#20d5ef;text-decoration:none}"
    + ".av-avis-lien:hover{text-decoration:underline}"
    + ".av-18{margin:0;font-size:10.5px;color:#64748b;line-height:1.5}"
    + "@media (max-width:767px){.av{padding:22px 16px}.av-page{grid-template-columns:1fr}.av-pied{flex-direction:column;align-items:flex-start}}";

  // ------------------------------------------------------------------ montage (navigateur)
  // el : conteneur (#avisClients). Lecture differee, jamais bloquante ; sans fichier lisible, la section
  // reste masquee. L'etat (page courante) vit dans la closure, un seul montage par element.
  function monter(el, opts) {
    if (!el || el.getAttribute("data-av-monte") === "1" || !G || typeof G.fetch !== "function") return;
    el.setAttribute("data-av-monte", "1");
    var o = opts || {};
    var lancer = function () {
      G.fetch(o.url || URL_JSON, { cache: "no-cache" }).then(function (r) { return r && r.ok ? r.json() : null; }).then(function (d) {
        var h = d ? html(d) : null;
        if (!h) { el.hidden = true; return; }
        if (!G.document.getElementById("av-style")) { var st = G.document.createElement("style"); st.id = "av-style"; st.textContent = CSS; G.document.head.appendChild(st); }
        el.innerHTML = h.h;
        el.hidden = false;
        var page = 0, fenetre = el.querySelector(".av-fenetre");
        function montrerPage(p) {
          page = (p + h.nPages) % h.nPages;
          var ancienne = el.querySelector(".av-page--active");
          if (ancienne) ancienne.classList.remove("av-page--active");
          var div = el.querySelector('.av-page[data-page="' + page + '"]') || creerPage(page);
          div.classList.add("av-page--active");
          el.querySelectorAll(".av-point").forEach(function (b, i) {
            if (i === page) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
          });
        }
        function creerPage(p) {
          var div = G.document.createElement("div");
          div.className = "av-page"; div.setAttribute("data-page", String(p));
          div.innerHTML = h.pages[p] || "";
          fenetre.appendChild(div);
          return div;
        }
        // Les pages 2..n sont creees a la volee : on pre-cree la page 1 pour le premier clic.
        if (h.nPages > 1) creerPage(1);
        el.querySelectorAll(".av-point").forEach(function (b, i) { b.addEventListener("click", function () { montrerPage(i); }); });
        var prev = el.querySelector(".av-prev"), next = el.querySelector(".av-next");
        if (prev) prev.addEventListener("click", function () { montrerPage(page - 1); });
        if (next) next.addEventListener("click", function () { montrerPage(page + 1); });
        if (fenetre) fenetre.addEventListener("keydown", function (e) {
          if (e.key === "ArrowLeft") { e.preventDefault(); montrerPage(page - 1); }
          if (e.key === "ArrowRight") { e.preventDefault(); montrerPage(page + 1); }
        });
      }).catch(function () { el.hidden = true; });
    };
    var I = G.I18N;
    var pret = I && typeof I.init === "function" && !I.dict ? Promise.resolve().then(function () { return I.init(); }).catch(function () {}) : Promise.resolve();
    pret.then(function () {
      if (typeof G.requestIdleCallback === "function") G.requestIdleCallback(lancer, { timeout: 1500 });
      else G.setTimeout(lancer, 300);
    });
  }

  return { monter: monter, html: html, noteMoyenne: noteMoyenne, etoiles: etoiles, AVIS_PAR_PAGE: AVIS_PAR_PAGE, LIEN_AVIS: LIEN_AVIS, URL_JSON: URL_JSON };
});
