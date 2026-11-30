"use strict";
// Suivi interne anonyme (visites + tunnel de conversion). AUCUN vendor tiers,
// AUCUN cookie, AUCUN pixel externe. Ecrit dans la table Supabase
// funnel_events (supabase/migrations/0008_funnel_events.sql + 0010 + 0011),
// lue uniquement par les fonctions admin (admin.html).
//
// Visiteur NON connecte : mesure d'audience (lignes directrices CNIL) :
// - identifiant de visite aleatoire en sessionStorage (efface a la fermeture
//   de l'onglet, jamais persistant, jamais un identifiant publicitaire) ;
// - page_view / page_leave / click ne portent aucun user_id ;
// Inscrit CONNECTE (session Supabase deja presente dans ce navigateur, lue
// dans le stockage du client supabase-js de la page, sans dependance
// ajoutee) : page_view / page_leave / click portent son user_id et partent
// avec SON jeton (politique RLS funnel_events_insert_own), pour que le
// proprietaire suive l'usage de ses inscrits (admin.html, « Mes inscrits »,
// migration 0025_admin_members.sql). Aucune donnee du compte (email...)
// n'est jamais ajoutee a metadata. Jeton expire : attente breve du
// renouvellement par window.IasharkApp.supabase (app-client.js), sinon
// l'evenement part anonyme. Refus respecte (« Ne pas lier mes visites a mon
// compte », compte.html) : localStorage iashark_tracking_opt_out="1" sur cet
// appareil OU user_metadata.tracking_opt_out=true sur le compte => aucun
// user_id. Base legale proposee : interet legitime avec opposition (a
// faire relire).
// - aucune adresse IP, aucun email, aucune empreinte : seulement des champs
//   grossiers (type d'appareil, navigateur, OS, largeur d'ecran, langue,
//   fuseau horaire et un pays ESTIME depuis ce fuseau, `country_guess`) ;
// - localisation APPROXIMATIVE deduite du reseau par Netlify (/api/geo,
//   netlify/edge-functions/geo.ts) : `geo_country`, `geo_region`,
//   `geo_city` sur la page_view. L'adresse IP n'est ni recue par ce script,
//   ni envoyee, ni stockee ;
// - uniquement sur le domaine de production (les tests locaux ne polluent
//   pas les statistiques), jamais sur admin.html, jamais pour les robots
//   d'indexation (Googlebot...).
// Trafic interne et tests : JAMAIS bloques, seulement MARQUES dans metadata
// pour etre exclus par defaut du tableau de bord (migration 0019) :
// - internal:true : navigateur du proprietaire (localStorage
//   iashark_internal="1", pose par admin.html apres controle admin, ou par
//   ?internal=1 sur n'importe quelle page ; ?internal=0 l'efface) ;
// - qa:true : visite arrivee avec un utm_source commencant par "qa"
//   (memorise pour tout l'onglet en sessionStorage) ;
// - bot:true : navigateur pilote (navigator.webdriver, HeadlessChrome,
//   Playwright/Puppeteer/PhantomJS) ou ordinateur annoncant un ecran de
//   telephone (emulation de viewport des tests mobiles) ; depuis le
//   19/09/2026 aussi : telephone sans ecran tactile (user-agent de telephone
//   emprunte par un ordinateur), et navigateur regle sur le temps universel
//   (fuseau UTC / Etc/...) qui annonce un telephone ou un ecran d'ordinateur
//   de 800 px (fenetre par defaut de Chrome sans interface). Ces visites sans
//   pays faisaient les « pays inconnu » du tableau de bord (meme regle en SQL :
//   raison 'headless', migration 0031_admin_conversion_funnel.sql).
// Tunnel « Ou les visiteurs decrochent » (admin.html, 0031) :
// - gate_view : un panneau « Debloquer » (mur Pro ou compte gratuit de la
//   page match, panneau des buteurs du jour) reellement affiche a l'ecran
//   (moitie visible pendant 1 s), une fois par panneau et par page vue.
//   Impression seulement, jamais liee a un compte : { gate, pv, match_id } ;
// - click kind checkout_consent : case des conditions (CGV) cochee
//   (lib/checkout-consent.js), une fois par page ;
// - click kind checkout : + ready (bouton de paiement actif, case cochee) et
//   signed_in (une session est ouverte dans ce navigateur, jamais laquelle).
// Exception documentee : signup_completed peut porter le user_id du compte
// qui vient d'etre cree, UNIQUEMENT avec le jeton de ce compte (la politique
// RLS funnel_events_insert_own refuse tout autre user_id). Sans jeton,
// l'evenement part sans user_id plutot que d'etre rejete par la base.
// Google Analytics, lui, reste charge uniquement apres acceptation
// explicite (site-prefs.js).
(function () {
  if (window.__iasharkTrackLoaded) return;
  // Page quittee aussitot par la redirection de langue de la page d'arrivee
  // (i18n/i18n.js) : la visite est comptee sur la page de destination.
  if (window.__iasharkLangRedirecting) return;
  window.__iasharkTrackLoaded = true;

  var SUPA_URL = "https://ksvjraqitxouwiabecai.supabase.co";
  var SUPA_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtzdmpyYXFpdHhvdXdpYWJlY2FpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI3ODcwMjMsImV4cCI6MjA4ODM2MzAyM30.Eh3qk4tATM40hoYxdErAllLEo1y8KNt4BSCET_fAgT8";
  var PROD_HOSTS = { "iashark.com": true, "www.iashark.com": true };
  var loc = window.location;
  var nav = window.navigator || {};
  var UA = String(nav.userAgent || "");

  var params;
  try { params = new URLSearchParams(loc.search); } catch (e) { params = { get: function () { return null; } }; }
  function param(name) {
    try { return params.get(name); } catch (e) { return null; }
  }

  // Robots d'indexation et apercus de liens : aucun envoi.
  var isCrawler = /bot|crawl|spider|slurp|lighthouse|pagespeed|preview|facebookexternalhit|inspectiontool|googleother|google-read-aloud|mediapartners|apis-google|feedfetcher|ia_archiver|qwantify/i.test(UA);
  var enabled = !!PROD_HOSTS[loc.hostname] && !isCrawler;

  // ---------- Marquage du trafic interne / de test (jamais bloquant) ----------
  var internalParam = param("internal");
  try {
    if (internalParam === "1") localStorage.setItem("iashark_internal", "1");
    else if (internalParam === "0") localStorage.removeItem("iashark_internal");
  } catch (e) {}

  function readInternal() {
    try { return localStorage.getItem("iashark_internal") === "1"; } catch (e) { return internalParam === "1"; }
  }

  function readQa() {
    var fromUrl = /^qa/i.test(String(param("utm_source") || ""));
    try {
      if (fromUrl) sessionStorage.setItem("iashark_visit_qa", "1");
      return sessionStorage.getItem("iashark_visit_qa") === "1";
    } catch (e) {
      return fromUrl;
    }
  }

  // Fuseaux du temps universel (UTC, Etc/GMT...) : jamais celui d'un pays.
  var SERVER_TZ = /^(Etc\/[A-Za-z0-9+-]{1,16}|UTC|UCT|GMT0?|Universal|Zulu|Greenwich)$/;

  function looksAutomated() {
    try {
      if (nav.webdriver === true) return true;
      if (/HeadlessChrome|PhantomJS|Puppeteer|Playwright/i.test(UA)) return true;
      if (window.__playwright__binding__ || window.__pwInitScripts || window._phantom || window.callPhantom ||
          window.__nightmare || window.domAutomation || window.domAutomationController) return true;
      // Un ordinateur (Windows/Mac sans ecran tactile) n'a jamais un ecran de
      // moins de 600 px : signature d'un test mobile emule.
      var w = window.screen && window.screen.width;
      if (w && w < 600 && /Windows NT|Macintosh/.test(UA) && !(nav.maxTouchPoints > 1)) return true;
      // Telephone annonce, mais aucun ecran tactile : user-agent emprunte.
      if (/iPhone|iPod|Android.+Mobile/i.test(UA) && nav.maxTouchPoints === 0) return true;
      // Fuseau du temps universel (serveurs, robots) : un vrai telephone ou
      // une vraie tablette a toujours le fuseau de son pays, un vrai
      // ordinateur n'a pas un ecran de 800 px (fenetre par defaut de Chrome
      // sans interface). Meme regle que la raison 'headless' (SQL, 0031).
      if (SERVER_TZ.test(String(timeZone()))) {
        if (/iPhone|iPod|iPad|Android/i.test(UA)) return true;
        if (w === 800 && /Windows NT|Macintosh|Linux|CrOS/.test(UA)) return true;
      }
    } catch (e) {}
    return false;
  }

  var FLAGS = { internal: readInternal(), qa: readQa(), bot: looksAutomated() };

  function withFlags(metadata) {
    var md = {};
    if (metadata && typeof metadata === "object") {
      for (var key in metadata) {
        if (Object.prototype.hasOwnProperty.call(metadata, key)) md[key] = metadata[key];
      }
    }
    if (FLAGS.internal) md.internal = true;
    if (FLAGS.qa) md.qa = true;
    if (FLAGS.bot) md.bot = true;
    // Test A/B « page ouverte » (match-page.js#groupeAB, 25/11/2026) : le groupe A ou B de ce
    // navigateur, lu seulement (jamais tire ici), pour comparer inscriptions et paiements.
    try {
      var ab = localStorage.getItem("iashark_ab_page");
      if (ab === "A" || ab === "B") md.ab_page = ab;
    } catch (e) {}
    return md;
  }
  // Pages internes jamais mesurees (on ne compte pas le proprietaire).
  var autoTrack = enabled && !/^\/admin(\.html)?$/.test(loc.pathname);

  // Nettoyage de l'ancien identifiant persistant (localStorage), remplace par
  // un identifiant de visite non persistant.
  try { localStorage.removeItem("iashark_funnel_sid"); } catch (e) {}

  // ---------- Premiere source d'acquisition (« first touch ») ----------
  // D'ou vient ce navigateur la TOUTE PREMIERE fois : source/medium/campagne
  // UTM, site referent, page d'arrivee, date (jour). Memorisee en
  // localStorage (20/09/2026) pour etre rattachee a l'inscription meme si
  // elle a lieu lors d'une visite ulterieure en acces direct (les
  // navigateurs integres TikTok/Instagram ne transmettent aucun referent au
  // retour). Ce n'est PAS un identifiant : aucune valeur aleatoire, aucune
  // empreinte, seulement le canal d'arrivee - les visites restent comptees
  // sans aucun identifiant persistant, comme avant. Jamais ecrasee ; jointe
  // uniquement a signup_completed et au clic checkout (prefixe ft_).
  var FIRST_TOUCH_KEY = "iashark_first_touch";
  function readFirstTouch() {
    try {
      var raw = localStorage.getItem(FIRST_TOUCH_KEY);
      if (!raw) return null;
      var ft = JSON.parse(raw);
      return ft && typeof ft === "object" ? ft : null;
    } catch (e) { return null; }
  }
  function clipStr(value, max) {
    if (value === null || value === undefined) return null;
    var s = String(value).trim();
    return s ? s.slice(0, max) : null;
  }
  function captureFirstTouch() {
    try {
      if (readFirstTouch()) return;
      var refHostFt = "";
      try { refHostFt = document.referrer ? new URL(document.referrer).hostname : ""; } catch (e) {}
      var extRef = refHostFt && !PROD_HOSTS[refHostFt] ? refHostFt : null;
      var ft = { src: clipStr(param("utm_source"), 80) || clipStr(extRef, 80) || "direct" };
      var med = clipStr(param("utm_medium"), 80) || (extRef ? "referral" : null);
      if (med) ft.med = med;
      var cmp = clipStr(param("utm_campaign"), 80);
      if (cmp) ft.cmp = cmp;
      if (extRef) ft.ref = clipStr(extRef, 80);
      var lp = clipStr(loc.pathname, 300);
      if (lp) ft.lp = lp;
      ft.d = new Date().toISOString().slice(0, 10);
      localStorage.setItem(FIRST_TOUCH_KEY, JSON.stringify(ft));
    } catch (e) {}
  }
  // ---------- Parrainage / affiliation (?ref=CODE, 21/09/2026) ----------
  // Un affilie amene un visiteur avec iashark.com/?ref=SONCODE. Le code
  // identifie l'AFFILIE, jamais le visiteur : c'est la meme nature qu'un
  // utm_campaign, aucun identifiant personnel n'est cree ici.
  //
  // On memorise DEUX valeurs, et c'est volontaire : le PREMIER code vu
  // (celui qui a fait decouvrir le site) et le DERNIER (celui du clic le plus
  // recent). La regle d'attribution definitive - premier ou dernier clic -
  // est une decision metier encore ouverte ; garder les deux permet de la
  // trancher plus tard sans avoir perdu l'information.
  //
  // Capture INDEPENDANTE de la premiere source : quelqu'un venu de Google la
  // semaine derniere qui clique aujourd'hui le lien d'un affilie doit etre
  // attribue a cet affilie, alors que sa premiere source reste "google".
  var AFFILIATE_KEY = "iashark_affiliate";
  // Codes acceptes : lettres, chiffres, tiret et souligne, 2 a 32 caracteres.
  // Tout le reste est ignore (jamais stocke, jamais envoye).
  var AFFILIATE_CODE_RE = /^[A-Za-z0-9_-]{2,32}$/;
  // Le code est valide ou refuse, JAMAIS tronque : couper un code trop long
  // en fabriquerait un autre, potentiellement celui d'un vrai affilie.
  function normalizeAffiliateCode(value) {
    if (value === null || value === undefined) return null;
    var s = String(value).trim();
    return AFFILIATE_CODE_RE.test(s) ? s.toUpperCase() : null;
  }
  function readAffiliate() {
    try {
      var raw = localStorage.getItem(AFFILIATE_KEY);
      if (!raw) return null;
      var a = JSON.parse(raw);
      return a && typeof a === "object" ? a : null;
    } catch (e) { return null; }
  }
  function captureAffiliate() {
    try {
      var code = normalizeAffiliateCode(param("ref"));
      if (!code) return;
      var day = new Date().toISOString().slice(0, 10);
      var cur = readAffiliate() || {};
      var next = {
        first: cur.first || code,
        first_d: cur.first_d || day,
        last: code,
        last_d: day,
      };
      localStorage.setItem(AFFILIATE_KEY, JSON.stringify(next));
    } catch (e) {}
  }

  // Evenements auxquels la premiere source est jointe : l'inscription (pour
  // savoir quel canal amene les comptes) et le clic vers le paiement (pour
  // savoir quel canal amene les abonnes). Jamais sur la navigation courante.
  // Le parrainage (aff_*) suit exactement les memes evenements : c'est a
  // l'inscription et au paiement qu'une commission peut naitre.
  function withFirstTouch(eventType, md) {
    var wants = eventType === "signup_completed" || (eventType === "click" && md && md.kind === "checkout");
    if (!wants) return md;
    var ft = readFirstTouch();
    var aff = readAffiliate();
    if (!ft && !aff) return md;
    var out = md && typeof md === "object" ? md : {};
    if (ft) {
      if (ft.src) out.ft_src = clipStr(ft.src, 80);
      if (ft.med) out.ft_med = clipStr(ft.med, 80);
      if (ft.cmp) out.ft_cmp = clipStr(ft.cmp, 80);
      if (ft.ref) out.ft_ref = clipStr(ft.ref, 80);
      if (ft.lp) out.ft_lp = clipStr(ft.lp, 300);
      if (ft.d) out.ft_d = clipStr(ft.d, 10);
    }
    if (aff) {
      if (aff.first) out.aff_first = normalizeAffiliateCode(aff.first);
      if (aff.first_d) out.aff_first_d = clipStr(aff.first_d, 10);
      if (aff.last) out.aff_last = normalizeAffiliateCode(aff.last);
      if (aff.last_d) out.aff_last_d = clipStr(aff.last_d, 10);
    }
    return out;
  }
  // Code de parrainage retenu pour CE navigateur, lisible par les pages
  // (inscription, paiement) : window.iasharkAffiliate() -> { first, last } ou
  // null. Aucune ecriture, aucun effet de bord.
  window.iasharkAffiliate = function () {
    var a = readAffiliate();
    if (!a) return null;
    return {
      first: normalizeAffiliateCode(a.first),
      first_d: clipStr(a.first_d, 10),
      last: normalizeAffiliateCode(a.last),
      last_d: clipStr(a.last_d, 10),
    };
  };

  function randomId(prefix) {
    return prefix + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 10);
  }

  function getSessionId() {
    try {
      var id = sessionStorage.getItem("iashark_visit_id");
      if (!id) {
        id = randomId("v_");
        sessionStorage.setItem("iashark_visit_id", id);
      }
      return id;
    } catch (e) {
      return null;
    }
  }

  function currentSite() {
    var m = loc.pathname.match(/^\/(fr|en|es|de|it|pt|gb|za|mx)(\/|$)/);
    return m ? m[1] : "fr";
  }

  function send(body, authToken) {
    if (!enabled) return;
    try {
      var headers = { "Content-Type": "application/json", apikey: SUPA_KEY, Prefer: "return=minimal" };
      if (authToken) headers.Authorization = "Bearer " + authToken;
      fetch(SUPA_URL + "/rest/v1/funnel_events", {
        method: "POST",
        headers: headers,
        body: JSON.stringify(body),
        keepalive: true,
      }).catch(function () {});
    } catch (e) {
      // Le suivi ne doit jamais casser une page : echec toujours silencieux.
    }
  }

  // ---------- Inscrit connecte ----------
  // Cle de stockage par defaut de supabase-js v2 pour ce projet
  // (sb-<ref>-auth-token), partagee par app-client.js et auth-header.js.
  var AUTH_STORAGE_KEY = "sb-ksvjraqitxouwiabecai-auth-token";
  var OPT_OUT_KEY = "iashark_tracking_opt_out";
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var TOKEN_MARGIN_MS = 60000;
  var liveSession = null;

  function readStoredSession() {
    try {
      var raw = localStorage.getItem(AUTH_STORAGE_KEY);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (s && s.currentSession) s = s.currentSession;
      return s && typeof s === "object" ? s : null;
    } catch (e) {
      return null;
    }
  }
  function sessionUser(s) {
    var u = s && s.user;
    return u && typeof u.id === "string" && UUID_RE.test(u.id) ? u : null;
  }
  function freshToken(s) {
    var exp = Number(s && s.expires_at);
    return s && typeof s.access_token === "string" && s.access_token.length > 20 && exp * 1000 > Date.now() + TOKEN_MARGIN_MS
      ? s.access_token : null;
  }
  function optedOut(user) {
    try { if (localStorage.getItem(OPT_OUT_KEY) === "1") return true; } catch (e) {}
    var meta = user && user.user_metadata;
    return !!meta && (meta.tracking_opt_out === true || meta.tracking_opt_out === "true");
  }
  // { id, token } ou null (evenement anonyme). La session stockee fait foi :
  // deconnecte => anonyme, meme si une session a ete lue plus tot.
  function memberIdentity() {
    var stored = readStoredSession();
    var user = sessionUser(stored);
    if (!user) return null;
    var token = freshToken(stored);
    var live = sessionUser(liveSession);
    if (!token && live && live.id === user.id) {
      token = freshToken(liveSession);
      user = live;
    }
    if (!token || optedOut(user)) return null;
    return { id: user.id, token: token };
  }
  function sessionState() {
    var stored = readStoredSession();
    if (!sessionUser(stored)) return "none";
    return freshToken(stored) ? "fresh" : "stale";
  }
  // Jeton expire : le client deja charge par la page le renouvelle
  // (getSession). 6 essais x 200 ms au plus pour le trouver, jamais bloquant.
  function refreshIdentity(done) {
    var tries = 0, finished = false;
    var finish = function () { if (!finished) { finished = true; done(); } };
    var attempt = function () {
      try {
        var app = window.IasharkApp;
        var auth = app && app.supabase && app.supabase.auth;
        if (auth && typeof auth.getSession === "function") {
          Promise.resolve(auth.getSession()).then(function (r) {
            var s = r && r.data && r.data.session;
            if (s) liveSession = s;
            finish();
          }, finish);
          return;
        }
      } catch (e) {
        finish();
        return;
      }
      if (++tries >= 6) { finish(); return; }
      setTimeout(attempt, 200);
    };
    attempt();
  }

  // Evenements de navigation : user_id uniquement celui de la session
  // connectee de ce navigateur (jamais celui passe par l'appelant).
  var NAVIGATION_EVENTS = { page_view: true, page_leave: true, click: true };

  // eventType : liste fermee (check constraint funnel_events_event_type_check).
  // userId n'est transmis qu'accompagne du jeton de CE compte (authToken).
  window.iasharkTrack = function (eventType, metadata, userId, authToken) {
    var uid = null, token = null;
    if (NAVIGATION_EVENTS[eventType]) {
      var member = enabled ? memberIdentity() : null;
      if (member) { uid = member.id; token = member.token; }
    } else if (authToken && userId) {
      uid = userId;
      token = authToken;
    }
    send({
      event_type: eventType,
      page: loc.pathname.slice(0, 300),
      locale: currentSite(),
      session_id: getSessionId(),
      user_id: uid,
      metadata: withFlags(withFirstTouch(eventType, metadata)),
    }, token);
  };

  // ---------- Liens /go/<site>/... : emplacement et visite (30/11/2026) ----------
  // Chaque lien vers un site de paris passe par /go/<site>/<source> (netlify/edge-functions/go.ts), qui compte
  // le clic dans funnel_events. Ici, AU MOMENT DU CLIC, on ajoute a l'adresse :
  //   e = l'emplacement precis du lien (match_banniere, match_bouton, match_ticket, match_visiteur, panneau,
  //       page_lolly, chat) ; sans lui, le serveur retient la source (x, telegram, email, site) ;
  //   v = l'identifiant de visite (celui des page_view, sessionStorage, effacé a la fermeture de l'onglet),
  //       seulement sur le site de production : le clic se rattache alors a sa visite (et, via elle, au
  //       compte quand la personne est connectee). Aucune donnee personnelle.
  // L'adresse envoyee a Lolly ne change pas : le serveur ignore e et v (resolveGo). Jamais bloquant.
  var GO_EMPLACEMENT_PAR_KIND = {
    bookmaker_lolly_banniere: "match_banniere", bookmaker_lolly: "match_bouton", bookmaker_lolly_direct: "match_bouton",
    bookmaker_lolly_ticket: "match_ticket", bookmaker_lolly_mur: "match_visiteur", bookmaker_lolly_visiteur: "match_visiteur",
    assistant_lolly: "chat",
  };
  function goEmplacement(link) {
    try {
      var explicite = link.getAttribute("data-go-e");
      if (explicite) return String(explicite).slice(0, 30);
      if (link.getAttribute("data-lp-clic")) return "panneau";
      var kind = link.getAttribute("data-track-kind") || link.getAttribute("data-track") || "";
      if (GO_EMPLACEMENT_PAR_KIND[kind]) return GO_EMPLACEMENT_PAR_KIND[kind];
      if (/^lolly_(page|pro)_/.test(kind)) return "page_lolly";
      if (/\/lolly(\.html)?\/?$/.test(loc.pathname)) return "page_lolly";
    } catch (e) {}
    return "";
  }
  // href : "/go/lolly/site" ou "/go/lolly/site?c=<jeton>" ; renvoie l'adresse complete, ou href tel quel.
  function goLienSuivi(href, link) {
    try {
      var h = String(href || "");
      if (h.indexOf("/go/") !== 0) return h;
      var qi = h.indexOf("?"), path = qi === -1 ? h : h.slice(0, qi);
      var q;
      try { q = new URLSearchParams(qi === -1 ? "" : h.slice(qi + 1)); } catch (e) { return h; }
      var e = q.get("e") || (link ? goEmplacement(link) : "");
      if (e) q.set("e", e);
      var v = enabled ? q.get("v") || getSessionId() : null;
      if (v) q.set("v", v);
      var qs = q.toString();
      return path + (qs ? "?" + qs : "");
    } catch (err) {
      return href;
    }
  }
  try {
    window.IasharkGoSuivi = { lien: goLienSuivi, emplacement: goEmplacement };
    var goMarquer = function (ev) {
      try {
        var t = ev && ev.target;
        var a = t && typeof t.closest === "function" ? t.closest("a[href]") : null;
        if (!a) return;
        var h = a.getAttribute("href") || "";
        if (h.indexOf("/go/") !== 0) return;
        var n = goLienSuivi(h, a);
        if (n !== h) a.setAttribute("href", n);
      } catch (e) {}
    };
    var types = ["pointerdown", "touchstart", "mousedown", "click", "auxclick", "contextmenu", "keydown"];
    for (var gi = 0; gi < types.length; gi++) document.addEventListener(types[gi], goMarquer, true);
  } catch (e) {}

  if (!autoTrack) return;

  captureFirstTouch();
  captureAffiliate();

  function clip(value, max) {
    if (value === null || value === undefined) return null;
    var s = String(value).trim();
    return s ? s.slice(0, max) : null;
  }

  // ---------- Contexte grossier du visiteur ----------
  function deviceType() {
    var touchMac = /Macintosh/.test(UA) && nav.maxTouchPoints > 1; // iPadOS se presente comme un Mac
    if (/iPad|Tablet|PlayBook|Silk|Kindle/i.test(UA) || touchMac || (/Android/i.test(UA) && !/Mobile/i.test(UA))) return "tablet";
    if (/Mobi|iPhone|iPod|Android|IEMobile|Opera Mini/i.test(UA)) return "mobile";
    return "desktop";
  }

  function browserName() {
    if (/FBAN|FBAV/.test(UA)) return "Facebook (app)";
    if (/Instagram/.test(UA)) return "Instagram (app)";
    if (/musical_ly|BytedanceWebview|TikTok/i.test(UA)) return "TikTok (app)";
    if (/Snapchat/i.test(UA)) return "Snapchat (app)";
    if (/EdgA?\/|EdgiOS\/|Edg\//.test(UA)) return "Edge";
    if (/OPR\/|Opera/.test(UA)) return "Opera";
    if (/SamsungBrowser/.test(UA)) return "Samsung Internet";
    if (/FxiOS|Firefox\//.test(UA)) return "Firefox";
    if (/CriOS|Chrome\//.test(UA)) return "Chrome";
    if (/Safari\//.test(UA)) return "Safari";
    return "Other";
  }

  function osName() {
    if (/iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && nav.maxTouchPoints > 1)) return "iOS";
    if (/Android/.test(UA)) return "Android";
    if (/CrOS/.test(UA)) return "ChromeOS";
    if (/Windows/.test(UA)) return "Windows";
    if (/Mac OS X|Macintosh/.test(UA)) return "macOS";
    if (/Linux/.test(UA)) return "Linux";
    return "Other";
  }

  // Pays ESTIME depuis le fuseau horaire du navigateur (jamais l'IP). Une
  // estimation : un fuseau couvre parfois plusieurs pays, un VPN ou un
  // voyageur fausse la valeur. Table complete (19/09/2026) : tous les fuseaux
  // de la base IANA (zone.tab, tzdata 2026c) et leurs anciens noms encore
  // renvoyes par les navigateurs (Asia/Calcutta, Europe/Kiev...), 489 fuseaux.
  // Avant, une centaine seulement : Africa/Harare, Africa/Accra, Asia/Tehran...
  // donnaient « pays inconnu ». Fuseau absent (UTC, Etc/...) => null.
  // Format compact « Region:Ville PAYS,Ville PAYS,... », lu une seule fois.
  var TZ_TABLE = [
    "Africa:Abidjan CI,Accra GH,Addis_Ababa ET,Algiers DZ,Asmara ER,Asmera ER,Bamako ML,Bangui CF,Banjul GM," +
    "Bissau GW,Blantyre MW,Brazzaville CG,Bujumbura BI,Cairo EG,Casablanca MA,Ceuta ES,Conakry GN,Dakar SN," +
    "Dar_es_Salaam TZ,Djibouti DJ,Douala CM,El_Aaiun EH,Freetown SL,Gaborone BW,Harare ZW,Johannesburg ZA," +
    "Juba SS,Kampala UG,Khartoum SD,Kigali RW,Kinshasa CD,Lagos NG,Libreville GA,Lome TG,Luanda AO," +
    "Lubumbashi CD,Lusaka ZM,Malabo GQ,Maputo MZ,Maseru LS,Mbabane SZ,Mogadishu SO,Monrovia LR,Nairobi KE," +
    "Ndjamena TD,Niamey NE,Nouakchott MR,Ouagadougou BF,Porto-Novo BJ,Sao_Tome ST,Timbuktu ML,Tripoli LY," +
    "Tunis TN,Windhoek NA",
    "America:Adak US,Anchorage US,Anguilla AI,Antigua AG,Araguaina BR,Argentina/Buenos_Aires AR," +
    "Argentina/Catamarca AR,Argentina/ComodRivadavia AR,Argentina/Cordoba AR,Argentina/Jujuy AR," +
    "Argentina/La_Rioja AR,Argentina/Mendoza AR,Argentina/Rio_Gallegos AR,Argentina/Salta AR," +
    "Argentina/San_Juan AR,Argentina/San_Luis AR,Argentina/Tucuman AR,Argentina/Ushuaia AR,Aruba AW," +
    "Asuncion PY,Atikokan CA,Atka US,Bahia BR,Bahia_Banderas MX,Barbados BB,Belem BR,Belize BZ," +
    "Blanc-Sablon CA,Boa_Vista BR,Bogota CO,Boise US,Buenos_Aires AR,Cambridge_Bay CA,Campo_Grande BR," +
    "Cancun MX,Caracas VE,Catamarca AR,Cayenne GF,Cayman KY,Chicago US,Chihuahua MX,Ciudad_Juarez MX," +
    "Coral_Harbour CA,Cordoba AR,Costa_Rica CR,Coyhaique CL,Creston CA,Cuiaba BR,Curacao CW,Danmarkshavn GL," +
    "Dawson CA,Dawson_Creek CA,Denver US,Detroit US,Dominica DM,Edmonton CA,Eirunepe BR,El_Salvador SV," +
    "Ensenada MX,Fort_Nelson CA,Fort_Wayne US,Fortaleza BR,Glace_Bay CA,Godthab GL,Goose_Bay CA,Grand_Turk TC," +
    "Grenada GD,Guadeloupe GP,Guatemala GT,Guayaquil EC,Guyana GY,Halifax CA,Havana CU,Hermosillo MX," +
    "Indiana/Indianapolis US,Indiana/Knox US,Indiana/Marengo US,Indiana/Petersburg US,Indiana/Tell_City US," +
    "Indiana/Vevay US,Indiana/Vincennes US,Indiana/Winamac US,Indianapolis US,Inuvik CA,Iqaluit CA,Jamaica JM," +
    "Jujuy AR,Juneau US,Kentucky/Louisville US,Kentucky/Monticello US,Knox_IN US,Kralendijk BQ,La_Paz BO," +
    "Lima PE,Los_Angeles US,Louisville US,Lower_Princes SX,Maceio BR,Managua NI,Manaus BR,Marigot MF," +
    "Martinique MQ,Matamoros MX,Mazatlan MX,Mendoza AR,Menominee US,Merida MX,Metlakatla US,Mexico_City MX," +
    "Miquelon PM,Moncton CA,Monterrey MX,Montevideo UY,Montreal CA,Montserrat MS,Nassau BS,New_York US," +
    "Nipigon CA,Nome US,Noronha BR,North_Dakota/Beulah US,North_Dakota/Center US,North_Dakota/New_Salem US," +
    "Nuuk GL,Ojinaga MX,Panama PA,Pangnirtung CA,Paramaribo SR,Phoenix US,Port-au-Prince HT,Port_of_Spain TT," +
    "Porto_Acre BR,Porto_Velho BR,Puerto_Rico PR,Punta_Arenas CL,Rainy_River CA,Rankin_Inlet CA,Recife BR," +
    "Regina CA,Resolute CA,Rio_Branco BR,Rosario AR,Santa_Isabel MX,Santarem BR,Santiago CL,Santo_Domingo DO," +
    "Sao_Paulo BR,Scoresbysund GL,Shiprock US,Sitka US,St_Barthelemy BL,St_Johns CA,St_Kitts KN,St_Lucia LC," +
    "St_Thomas VI,St_Vincent VC,Swift_Current CA,Tegucigalpa HN,Thule GL,Thunder_Bay CA,Tijuana MX,Toronto CA," +
    "Tortola VG,Vancouver CA,Virgin VI,Whitehorse CA,Winnipeg CA,Yakutat US,Yellowknife CA",
    "Antarctica:Casey AQ,Davis AQ,DumontDUrville AQ,Macquarie AU,Mawson AQ,McMurdo AQ,Palmer AQ,Rothera AQ," +
    "South_Pole AQ,Syowa AQ,Troll AQ,Vostok AQ",
    "Arctic:Longyearbyen SJ",
    "Asia:Aden YE,Almaty KZ,Amman JO,Anadyr RU,Aqtau KZ,Aqtobe KZ,Ashgabat TM,Ashkhabad TM,Atyrau KZ," +
    "Baghdad IQ,Bahrain BH,Baku AZ,Bangkok TH,Barnaul RU,Beirut LB,Bishkek KG,Brunei BN,Calcutta IN,Chita RU," +
    "Choibalsan MN,Chongqing CN,Chungking CN,Colombo LK,Dacca BD,Damascus SY,Dhaka BD,Dili TL,Dubai AE," +
    "Dushanbe TJ,Famagusta CY,Gaza PS,Harbin CN,Hebron PS,Ho_Chi_Minh VN,Hong_Kong HK,Hovd MN,Irkutsk RU," +
    "Istanbul TR,Jakarta ID,Jayapura ID,Jerusalem IL,Kabul AF,Kamchatka RU,Karachi PK,Kashgar CN,Kathmandu NP," +
    "Katmandu NP,Khandyga RU,Kolkata IN,Krasnoyarsk RU,Kuala_Lumpur MY,Kuching MY,Kuwait KW,Macao MO,Macau MO," +
    "Magadan RU,Makassar ID,Manila PH,Muscat OM,Nicosia CY,Novokuznetsk RU,Novosibirsk RU,Omsk RU,Oral KZ," +
    "Phnom_Penh KH,Pontianak ID,Pyongyang KP,Qatar QA,Qostanay KZ,Qyzylorda KZ,Rangoon MM,Riyadh SA,Saigon VN," +
    "Sakhalin RU,Samarkand UZ,Seoul KR,Shanghai CN,Singapore SG,Srednekolymsk RU,Taipei TW,Tashkent UZ," +
    "Tbilisi GE,Tehran IR,Tel_Aviv IL,Thimbu BT,Thimphu BT,Tokyo JP,Tomsk RU,Ujung_Pandang ID,Ulaanbaatar MN," +
    "Ulan_Bator MN,Urumqi CN,Ust-Nera RU,Vientiane LA,Vladivostok RU,Yakutsk RU,Yangon MM,Yekaterinburg RU," +
    "Yerevan AM",
    "Atlantic:Azores PT,Bermuda BM,Canary ES,Cape_Verde CV,Faeroe FO,Faroe FO,Jan_Mayen SJ,Madeira PT," +
    "Reykjavik IS,South_Georgia GS,St_Helena SH,Stanley FK",
    "Australia:ACT AU,Adelaide AU,Brisbane AU,Broken_Hill AU,Canberra AU,Currie AU,Darwin AU,Eucla AU," +
    "Hobart AU,LHI AU,Lindeman AU,Lord_Howe AU,Melbourne AU,NSW AU,North AU,Perth AU,Queensland AU,South AU," +
    "Sydney AU,Tasmania AU,Victoria AU,West AU,Yancowinna AU",
    "Europe:Amsterdam NL,Andorra AD,Astrakhan RU,Athens GR,Belfast GB,Belgrade RS,Berlin DE,Bratislava SK," +
    "Brussels BE,Bucharest RO,Budapest HU,Busingen DE,Chisinau MD,Copenhagen DK,Dublin IE,Gibraltar GI," +
    "Guernsey GG,Helsinki FI,Isle_of_Man IM,Istanbul TR,Jersey JE,Kaliningrad RU,Kiev UA,Kirov RU,Kyiv UA," +
    "Lisbon PT,Ljubljana SI,London GB,Luxembourg LU,Madrid ES,Malta MT,Mariehamn AX,Minsk BY,Monaco MC," +
    "Moscow RU,Nicosia CY,Oslo NO,Paris FR,Podgorica ME,Prague CZ,Riga LV,Rome IT,Samara RU,San_Marino SM," +
    "Sarajevo BA,Saratov RU,Simferopol UA,Skopje MK,Sofia BG,Stockholm SE,Tallinn EE,Tirane AL,Tiraspol MD," +
    "Ulyanovsk RU,Uzhgorod UA,Vaduz LI,Vatican VA,Vienna AT,Vilnius LT,Volgograd RU,Warsaw PL,Zagreb HR," +
    "Zaporozhye UA,Zurich CH",
    "Indian:Antananarivo MG,Chagos IO,Christmas CX,Cocos CC,Comoro KM,Kerguelen TF,Mahe SC,Maldives MV," +
    "Mauritius MU,Mayotte YT,Reunion RE",
    "Pacific:Apia WS,Auckland NZ,Bougainville PG,Chatham NZ,Chuuk FM,Easter CL,Efate VU,Enderbury KI," +
    "Fakaofo TK,Fiji FJ,Funafuti TV,Galapagos EC,Gambier PF,Guadalcanal SB,Guam GU,Honolulu US,Johnston UM," +
    "Kanton KI,Kiritimati KI,Kosrae FM,Kwajalein MH,Majuro MH,Marquesas PF,Midway UM,Nauru NR,Niue NU," +
    "Norfolk NF,Noumea NC,Pago_Pago AS,Palau PW,Pitcairn PN,Pohnpei FM,Ponape FM,Port_Moresby PG,Rarotonga CK," +
    "Saipan MP,Samoa AS,Tahiti PF,Tarawa KI,Tongatapu TO,Truk FM,Wake UM,Wallis WF,Yap FM"
  ];
  var tzCountryMap = null;
  function tzCountry(tz) {
    if (typeof tz !== "string" || !tz) return null;
    if (!tzCountryMap) {
      tzCountryMap = {};
      for (var i = 0; i < TZ_TABLE.length; i++) {
        var block = TZ_TABLE[i], colon = block.indexOf(":"), region = block.slice(0, colon);
        var pairs = block.slice(colon + 1).split(",");
        for (var j = 0; j < pairs.length; j++) {
          var sp = pairs[j].lastIndexOf(" ");
          tzCountryMap[region + "/" + pairs[j].slice(0, sp)] = pairs[j].slice(sp + 1);
        }
      }
    }
    return Object.prototype.hasOwnProperty.call(tzCountryMap, tz) ? tzCountryMap[tz] : null;
  }

  function timeZone() {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch (e) { return null; }
  }

  function matchIdFromPath(pathname, search) {
    var m = pathname.match(/\/match\/(\d{1,12})(\.html)?$/);
    if (m) return m[1];
    if (/\/match(\.html)?$/.test(pathname)) {
      var id = search && search.get("id");
      if (id && /^\d{1,12}$/.test(id)) return id;
    }
    return null;
  }

  var PAGE_VIEW_ID = randomId("p_");

  // ---------- Localisation approximative (pays / region / ville) ----------
  // /api/geo (Netlify Edge Function, netlify/edge-functions/geo.ts) renvoie
  // la localisation APPROXIMATIVE deduite du reseau, jamais l'adresse IP.
  // Appel UNE fois par onglet (resultat en sessionStorage, echec compris),
  // en tache de fond. La page_view attend au plus GEO_WAIT_MS, puis part
  // sans ville ; un depart de la page l'envoie immediatement. Tout echec est
  // silencieux : la page et le suivi continuent normalement.
  // 19/09/2026 : attente portee de 1,2 s a 4 s. Mesure en base : sur 87
  // visites, 18 premieres pages (surtout sur mobile, visiteurs restes 10 s a
  // plus d'une minute) partaient avant la reponse ; le pays n'arrivait
  // qu'avec la page suivante, et le tableau de bord (qui lit la PREMIERE page
  // vue) affichait « pays inconnu ». Reponse encore plus tardive : le pays
  // part avec le page_leave de cette page (une seule fois).
  var GEO_KEY = "iashark_geo_v1";
  var GEO_WAIT_MS = 4000;

  function cleanGeo(o) {
    if (!o || typeof o !== "object") return null;
    var text = function (v) {
      if (typeof v !== "string") return null;
      var s = v.replace(/[\u0000-\u001f\u007f<>"`]/g, "").replace(/\s+/g, " ").trim();
      return s ? s.slice(0, 60) : null;
    };
    var country = typeof o.country === "string" && /^[A-Z]{2}$/.test(o.country) ? o.country : null;
    var g = { country: country, region: text(o.region), city: text(o.city) };
    return g.country || g.region || g.city ? g : null;
  }

  // undefined = jamais demande dans cet onglet ; null = inconnu ou echec.
  function readGeoCache() {
    try {
      var raw = sessionStorage.getItem(GEO_KEY);
      if (raw === null) return undefined;
      return raw === "none" ? null : cleanGeo(JSON.parse(raw));
    } catch (e) {
      return undefined;
    }
  }

  function fetchGeo(done) {
    var finished = false;
    var finish = function (g) {
      if (finished) return;
      finished = true;
      try { sessionStorage.setItem(GEO_KEY, g ? JSON.stringify(g) : "none"); } catch (e) {}
      done(g);
    };
    try {
      if (typeof fetch !== "function") { finish(null); return; }
      fetch("/api/geo", { method: "GET", credentials: "omit", cache: "no-store" })
        .then(function (r) { return r && r.ok ? r.json() : null; })
        .then(function (d) {
          finish(d ? cleanGeo({ country: d.country, region: d.subdivision, city: d.city }) : null);
        }, function () { finish(null); });
    } catch (e) {
      finish(null);
    }
  }

  var pageViewMeta = null;
  var pageViewSent = false;
  var geoValue = null;
  var pageViewHadCountry = false;
  var lateGeo = null;

  function sendPageView(geo) {
    if (pageViewSent || !pageViewMeta) return;
    pageViewSent = true;
    try {
      if (geo) {
        if (geo.country) { pageViewMeta.geo_country = geo.country; pageViewHadCountry = true; }
        if (geo.region) pageViewMeta.geo_region = geo.region;
        if (geo.city) pageViewMeta.geo_city = geo.city;
      }
      window.iasharkTrack("page_view", pageViewMeta);
      // La page d'inscription vue = inscription commencee (toutes versions).
      if (/\/inscription(\.html)?$/.test(loc.pathname)) window.iasharkTrack("signup_started", {});
    } catch (e) {}
  }

  // ---------- page_view ----------
  try {
    var refHost = "";
    try { refHost = document.referrer ? new URL(document.referrer).hostname : ""; } catch (e) {}
    var externalRef = refHost && !PROD_HOSTS[refHost] ? refHost : null;
    // Redirection automatique de langue (i18n/i18n.js) : le referent visible
    // est la page d'origine du site ; on garde le vrai referent externe.
    var langAuto = null;
    try { langAuto = JSON.parse(sessionStorage.getItem("iashark_lang_auto") || "null"); } catch (e) { langAuto = null; }
    var firstView = false;
    try { firstView = !sessionStorage.getItem("iashark_visit_pages"); } catch (e) {}
    if (!firstView) langAuto = null;
    if (langAuto && !externalRef && typeof langAuto.ref === "string" && langAuto.ref && !PROD_HOSTS[langAuto.ref]) externalRef = langAuto.ref;

    var seq = null;
    try {
      seq = (parseInt(sessionStorage.getItem("iashark_visit_pages"), 10) || 0) + 1;
      sessionStorage.setItem("iashark_visit_pages", String(seq));
    } catch (e) { seq = null; }
    var landing = seq !== null ? seq === 1 : !refHost || !!externalRef;

    var tz = timeZone();
    var screenW = window.screen && window.screen.width ? Math.round(window.screen.width) : null;

    pageViewMeta = {
      pv: PAGE_VIEW_ID,
      seq: seq,
      landing: landing,
      ref: clip(externalRef, 80),
      utm_source: clip(params.get("utm_source"), 80),
      utm_medium: clip(params.get("utm_medium"), 80),
      utm_campaign: clip(params.get("utm_campaign"), 80),
      // Publication precise (19/10/2026) : ?utm_content=tt_20261019_01 sur le
      // lien d'une video, d'une bio... (admin « Chaque reseau, chaque publication »).
      utm_content: clip(params.get("utm_content"), 80),
      device: deviceType(),
      browser: browserName(),
      os: osName(),
      screen_w: screenW,
      lang: clip(nav.language, 16),
      lang_auto_from: langAuto && langAuto.from ? clip(langAuto.from, 4) : null,
      tz: clip(tz, 48),
      country_guess: tzCountry(tz),
      match_id: matchIdFromPath(loc.pathname, params),
    };

    // La page_view attend (au plus GEO_WAIT_MS) la localisation et, pour un
    // inscrit dont le jeton a expire, son renouvellement par le client.
    var cachedGeo = readGeoCache();
    var geoReady = cachedGeo !== undefined;
    geoValue = geoReady ? cachedGeo : null;
    var idReady = sessionState() !== "stale";
    var sendWhenReady = function () { if (geoReady && idReady) sendPageView(geoValue); };
    if (!geoReady || !idReady) setTimeout(function () { sendPageView(geoValue); }, GEO_WAIT_MS);
    if (!geoReady) fetchGeo(function (g) {
      geoReady = true;
      geoValue = g;
      // page_view deja partie sans pays : il suivra avec le page_leave.
      if (pageViewSent && !pageViewHadCountry && g && g.country) lateGeo = g;
      sendWhenReady();
    });
    if (!idReady) refreshIdentity(function () { idReady = true; sendWhenReady(); });
    sendWhenReady();
  } catch (e) {
    sendPageView(null);
  }

  // ---------- Vitesse (Web Vitals) et contenu reellement affiche (19/10/2026) ----------
  // Joints au page_leave (admin « Le site marche-t-il ? », migration 0052),
  // sans bibliotheque ni service tiers : API PerformanceObserver du navigateur.
  // lcp / fcp / ttfb / inp en millisecondes, cls sans unite. Navigateur trop
  // ancien : champs absents (jamais 0 invente).
  // content_ms : delai (ms depuis l'ouverture) avant que la liste des matchs
  // (#homeList, accueil) ou l'analyse (#matchRoot, page match) remplace son
  // squelette de chargement ; -1 = toujours pas affiche au depart du
  // visiteur ; absent sur les autres pages (pas de detecteur).
  // pari_ms (vitesse, 21/10/2026) : delai avant la carte « Le pari offert du jour » (#matchRoot [data-sec="appel"]),
  // le seul chiffre qui compte pour un visiteur venu de X ; absent si la carte n'est pas apparue.
  var vitals = { lcp: null, fcp: null, ttfb: null, cls: null, inp: null };
  var contentMs = null, pariMs = null;
  try {
    if (typeof window.PerformanceObserver === "function") {
      var supported = window.PerformanceObserver.supportedEntryTypes || [];
      var observe = function (type, cb, extra) {
        if (supported.indexOf(type) === -1) return false;
        try {
          var opts = { type: type, buffered: true };
          if (extra) for (var k in extra) opts[k] = extra[k];
          new window.PerformanceObserver(function (list) { try { cb(list.getEntries()); } catch (e) {} }).observe(opts);
          return true;
        } catch (e) { return false; }
      };
      observe("largest-contentful-paint", function (es) {
        var e = es[es.length - 1];
        if (e) vitals.lcp = Math.round(e.renderTime || e.loadTime || e.startTime);
      });
      observe("paint", function (es) {
        for (var i = 0; i < es.length; i++) if (es[i].name === "first-contentful-paint") vitals.fcp = Math.round(es[i].startTime);
      });
      // CLS : plus grande « fenetre » de decalages (regle officielle : ecarts
      // < 1 s, fenetre de 5 s au plus), hors decalages provoques par un clic.
      var clsMax = 0, clsWin = 0, clsFirst = 0, clsLast = 0;
      if (observe("layout-shift", function (es) {
        for (var i = 0; i < es.length; i++) {
          var e = es[i];
          if (e.hadRecentInput) continue;
          if (clsWin && e.startTime - clsLast < 1000 && e.startTime - clsFirst < 5000) clsWin += e.value;
          else { clsWin = e.value; clsFirst = e.startTime; }
          clsLast = e.startTime;
          if (clsWin > clsMax) clsMax = clsWin;
        }
        vitals.cls = Math.round(clsMax * 1000) / 1000;
      })) vitals.cls = 0;
      // INP approche : interaction la plus lente de la page (peu
      // d'interactions par page : le 98e centile officiel revient au maximum).
      observe("event", function (es) {
        for (var i = 0; i < es.length; i++) {
          var e = es[i];
          if (!e.interactionId) continue;
          var d = Math.round(e.duration);
          if (vitals.inp === null || d > vitals.inp) vitals.inp = d;
        }
      }, { durationThreshold: 40 });
    }
    var navEntry = window.performance && typeof performance.getEntriesByType === "function" ? performance.getEntriesByType("navigation")[0] : null;
    if (navEntry && navEntry.responseStart > 0) vitals.ttfb = Math.round(navEntry.responseStart);
  } catch (e) {}
  try {
    var contentTries = 0;
    var contentReady = function () {
      var home = document.getElementById("homeList"), match = document.getElementById("matchRoot");
      if (!home && !match) return document.readyState !== "loading"; // page sans detecteur : on arrete
      if (contentMs === null) contentMs = -1;
      var ok = (home && home.childElementCount > 0 && !home.querySelector(".hl-skel"))
        || (match && match.childElementCount > 0 && !match.querySelector(".loading-card"));
      if (ok && contentMs === -1) contentMs = Math.round(window.performance && performance.now ? performance.now() : 0); // une seule fois
      if (match && pariMs === null && match.querySelector('[data-sec="appel"]')) pariMs = Math.round(window.performance && performance.now ? performance.now() : 0);
      return ok && (!match || pariMs !== null || contentTries > 120);
    };
    var pollContent = function () {
      if (contentReady() || ++contentTries > 240) return;
      setTimeout(pollContent, 250);
    };
    pollContent();
  } catch (e) {}

  // ---------- js_error : pannes JavaScript de la page (19/10/2026) ----------
  // Message coupe a 160 caracteres (adresses e-mail retirees, liens sans leurs
  // parametres), nom du fichier et ligne. 5 erreurs par page au plus, chacune
  // une seule fois. Ignorees : « Script error. » (script d'un autre site, sans
  // detail) et les extensions du navigateur (chrome-extension://...).
  try {
    var errorsSent = 0, errorsSeen = {};
    var reportError = function (msg, src, line) {
      try {
        if (errorsSent >= 5) return;
        var m = String(msg || "").replace(/\S+@\S+/g, "").replace(/https?:\/\/[^\s?#]+[?#]\S*/g, function (u) { return u.split(/[?#]/)[0]; })
          .replace(/\s+/g, " ").trim().slice(0, 160);
        if (!m || /^Script error\.?$/i.test(m)) return;
        var file = null;
        if (src) {
          var su = new URL(String(src), loc.href);
          if (!/^https?:$/.test(su.protocol)) return;
          file = (su.origin === loc.origin ? "" : su.hostname + "/") + (su.pathname.split("/").pop() || su.pathname);
          file = file.slice(0, 80);
        }
        var key = m + "|" + file + "|" + line;
        if (errorsSeen[key]) return;
        errorsSeen[key] = true;
        errorsSent++;
        window.iasharkTrack("js_error", { msg: m, src: file, line: typeof line === "number" ? line : null, pv: PAGE_VIEW_ID });
      } catch (e) {}
    };
    window.addEventListener("error", function (ev) {
      if (!ev) return;
      reportError(ev.message || (ev.error && ev.error.message), ev.filename, ev.lineno);
    });
    // Echec reseau d'un envoi fait AU DEPART de la page (page deja masquee) :
    // ignore. Constat du 26/10/2026 : 34 des 38 « Failed to fetch » du mois
    // arrivaient a la seconde du page_leave, sur toutes les pages (blog
    // compris) - la mesure de vitesse injectee par Netlify
    // (/.netlify/scripts/rum) envoie ses donnees au masquage de la page avec
    // un fetch sans .catch. Rien n'etait casse pour le visiteur ; ces lignes
    // noyaient les vraies pannes dans l'admin. Un echec reseau page VISIBLE
    // reste compte.
    var NETWORK_FAIL = /^(TypeError: )?(Failed to fetch|Load failed|NetworkError when attempting to fetch resource\.?|The network connection was lost\.?)$/i;
    window.addEventListener("unhandledrejection", function (ev) {
      var r = ev && ev.reason;
      var m = r && r.message ? r.message : String(r);
      if (NETWORK_FAIL.test(String(m).trim()) && document.visibilityState === "hidden") return;
      reportError("Promesse rejetee : " + m, null, null);
    });
  } catch (e) {}

  // ---------- page_leave : temps actif sur la page + profondeur de scroll ----------
  try {
    var visibleSince = document.visibilityState === "hidden" ? null : Date.now();
    var engagedMs = 0;
    var lastSentMs = -1;
    var leaveCount = 0;
    var maxScroll = 0;

    var measureScroll = function () {
      try {
        var de = document.documentElement;
        var height = Math.max(de.scrollHeight || 0, document.body ? document.body.scrollHeight || 0 : 0);
        var viewport = window.innerHeight || de.clientHeight || 0;
        var y = window.pageYOffset || de.scrollTop || 0;
        var pct = !height || height <= viewport ? 100 : Math.round(Math.min(1, (y + viewport) / height) * 100);
        if (pct > maxScroll) maxScroll = pct;
      } catch (e) {}
    };

    var scrollQueued = false;
    window.addEventListener("scroll", function () {
      if (scrollQueued) return;
      scrollQueued = true;
      setTimeout(function () { scrollQueued = false; measureScroll(); }, 250);
    }, { passive: true });
    window.addEventListener("load", function () { setTimeout(measureScroll, 1500); });

    var flushLeave = function () {
      // Depart avant la reponse de /api/geo : la page_view part d'abord (avec
      // la localisation si elle est deja connue).
      sendPageView(geoValue);
      if (visibleSince !== null) { engagedMs += Date.now() - visibleSince; visibleSince = null; }
      // pagehide suit souvent visibilitychange : pas de doublon si rien n'a change.
      if (engagedMs === lastSentMs || leaveCount >= 20) return;
      leaveCount++;
      lastSentMs = engagedMs;
      measureScroll();
      var leave = {
        pv: PAGE_VIEW_ID,
        sec: Math.min(14400, Math.round(engagedMs / 1000)),
        scroll: maxScroll,
      };
      if (contentMs !== null) leave.content_ms = contentMs;
      if (pariMs !== null) leave.pari_ms = pariMs;
      for (var vk in vitals) if (vitals[vk] !== null) leave[vk] = vitals[vk];
      if (lateGeo) {
        leave.geo_country = lateGeo.country;
        if (lateGeo.region) leave.geo_region = lateGeo.region;
        if (lateGeo.city) leave.geo_city = lateGeo.city;
        lateGeo = null;
      }
      window.iasharkTrack("page_leave", leave);
    };

    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") flushLeave();
      else if (visibleSince === null) visibleSince = Date.now();
    });
    window.addEventListener("pagehide", flushLeave);
  } catch (e) {}

  // ---------- click : actions significatives uniquement ----------
  try {
    var TARGET_PAGES = /\/(inscription|connexion|abonnement|pro|compte|landing)(\.html)?$/;
    var clickCount = 0;
    var lastClickKey = "";
    var lastClickAt = 0;

    // Libelle court : data-track d'abord, sinon texte visible nettoye. Jamais
    // d'adresse email (l'en-tete affiche une partie de l'email du compte).
    var labelOf = function (el, fallback) {
      var raw = el.getAttribute("data-track") || el.getAttribute("aria-label") || el.textContent || "";
      var text = String(raw).replace(/\S+@\S*/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
      return text || fallback || null;
    };

    var TRACK_KINDS = { home_banner_ready: true, home_row_lock: true, home_list_upsell: true, home_fav_add: true,
      // Page match (match-page.js, visiteur) : boutons « Debloquer » du panneau
      // d'analyse (mur Pro, 19/09/2026), de l'avis, du rappel apres les stats,
      // de l'analyse fermee, des reponses FAQ fermees et de la barre mobile
      // (tableau de bord : admin_unlock_clicks, 0025 puis 0029).
      match_gate_unlock: true, match_avis_unlock: true, match_appel_pro: true,
      // Bouton du site de paris sous l'Avis (match-page.js#boutonParieur, 09/11/2026).
      bookmaker_1win: true, bookmaker_1win_mur: true, bookmaker_1win_direct: true, bookmaker_vavada: true, bookmaker_vavada_mur: true, bookmaker_vavada_direct: true, bookmaker_lolly: true, bookmaker_lolly_mur: true, bookmaker_lolly_direct: true, bookmaker_lolly_banniere: true, bookmaker_lolly_ticket: true, accueil_pari_offert: true,
      // Lolly Bet et « Pro offert 1 mois » (lib/lolly-page.js, match-page.js#carteProOffert, 11/11/2026).
      lolly_page_inscription: true, lolly_page_commencer: true, lolly_pro_deja_clique: true, lolly_pro_telegram: true, lolly_page_inscription_bas: true, lolly_page_banniere: true, lolly_page_offre: true, lolly_pro_offert_match: true, lolly_pro_offert_avis: true, pays_bande_changer: true, pays_bande_fermer: true, pays_bande_autre: true, lolly_pro_offert_tickets: true, lolly_pro_offert_compte: true, lolly_pro_copier: true, lolly_pro_compte: true, lolly_pro_lien: true, lolly_pro_declarer: true, lolly_pro_outils: true, match_recall_unlock: true, match_analysis_unlock: true, match_faq_unlock: true, match_bar_unlock: true,
      // Buteurs du jour de l'accueil (home-scorers.js) : bouton « Debloquer »
      // du panneau, ligne floutee, carte d'un buteur (avant le 19/09/2026 :
      // kind cta, label = meme valeur).
      home_scorers_unlock: true, home_scorers_locked_row: true, home_scorers_card: true };
    var classify = function (target) {
      if (!target || typeof target.closest !== "function") return null;
      var tracked = target.closest("[data-track]");
      if (tracked) {
        // kind dedie (liste fermee) : accueil (home-list.js) - banniere "analyses
        // pretes", cadenas d'une ligne verrouillee, rappel de la liste, favori
        // ajoute. Jamais de donnee personnelle : libelle fixe ou cle de competition.
        var kindAttr = tracked.getAttribute("data-track-kind");
        var info = { kind: TRACK_KINDS[kindAttr] ? kindAttr : "cta", label: labelOf(tracked) };
        var trackedHref = tracked.getAttribute("href");
        if (trackedHref && trackedHref.charAt(0) !== "#") {
          try {
            var tu = new URL(tracked.href, loc.href);
            if (tu.origin === loc.origin) {
              info.target = tu.pathname.slice(0, 120);
              var tid = matchIdFromPath(tu.pathname, tu.searchParams);
              if (tid) info.match_id = tid;
            }
          } catch (e) {}
        }
        return info;
      }

      var lang = target.closest(".lang-switch-item");
      if (lang) return { kind: "lang_switch", label: clip(lang.getAttribute("data-dir"), 8) };

      var button = target.closest("button");
      if (button) {
        var id = button.id || "";
        var cls = typeof button.className === "string" ? button.className : "";
        if (/^subscribe|checkout|^souscrire$/i.test(id) || /\b(pricing-cta|plan-btn)\b/.test(cls)) {
          // ready : bouton actif (case des conditions cochee, page chargee) ;
          // signed_in : une session est ouverte dans ce navigateur (sinon le
          // clic mene a l'inscription, pas au paiement). Jamais laquelle.
          return {
            kind: "checkout", label: labelOf(button), target: clip(id, 40),
            ready: !(button.disabled === true || button.getAttribute("aria-disabled") === "true"),
            signed_in: !!sessionUser(readStoredSession()),
          };
        }
        return null;
      }

      var link = target.closest("a[href]");
      if (!link) return null;
      var href = link.getAttribute("href") || "";
      if (!href || href.charAt(0) === "#" || /^(mailto|tel|javascript):/i.test(href)) return null;
      var url;
      try { url = new URL(link.href, loc.href); } catch (e) { return null; }
      if (url.origin !== loc.origin) return null;
      var matchId = matchIdFromPath(url.pathname, url.searchParams);
      if (matchId || /\/match(\.html)?$/.test(url.pathname)) {
        return { kind: "match", label: labelOf(link), target: url.pathname.slice(0, 120), match_id: matchId };
      }
      var page = url.pathname.match(TARGET_PAGES);
      if (!page) return null;
      // Le lien "compte" de l'en-tete porte l'identite : libelle fixe.
      var label = page[1] === "compte" ? "compte" : labelOf(link, page[1]);
      return { kind: page[1], label: label, target: url.pathname.slice(0, 120) };
    };

    document.addEventListener("click", function (event) {
      try {
        var info = classify(event.target);
        if (!info) return;
        var now = Date.now();
        var key = info.kind + "|" + info.label;
        if (clickCount >= 40 || (key === lastClickKey && now - lastClickAt < 1000)) return;
        clickCount++;
        lastClickKey = key;
        lastClickAt = now;
        info.pv = PAGE_VIEW_ID;
        window.iasharkTrack("click", info);
      } catch (e) {}
    }, true);

    // Case des conditions (CGV) cochee (lib/checkout-consent.js :
    // .iash-consent input[data-consent]) : une fois par page, jamais decochee.
    var consentSent = false;
    document.addEventListener("change", function (event) {
      try {
        var el = event.target;
        if (consentSent || !el || el.checked !== true || typeof el.closest !== "function") return;
        if (!el.getAttribute("data-consent") || !el.closest(".iash-consent")) return;
        consentSent = true;
        window.iasharkTrack("click", { kind: "checkout_consent", label: clip(el.getAttribute("data-consent"), 20), pv: PAGE_VIEW_ID });
      } catch (e) {}
    }, true);

    // Copie et partage (07/11/2026, demande de Clement : « savoir qui partage »). Jamais le texte copie :
    // seulement le fait (copie d'un lien ou d'un texte, sa longueur arrondie) et la page. Au plus 5 par page.
    // Une capture d'ecran ne se detecte pas depuis un site : rien n'est tente.
    var copies = 0;
    document.addEventListener("copy", function () {
      try {
        if (copies >= 5) return;
        copies++;
        var sel = String((window.getSelection && window.getSelection()) || "");
        var lien = /https?:\/\/|iashark\.com/i.test(sel);
        window.iasharkTrack("click", { kind: "copie", label: lien ? "lien" : "texte", target: String(Math.min(2000, Math.round(sel.length / 10) * 10)), pv: PAGE_VIEW_ID });
      } catch (e) {}
    }, true);
    if (navigator.share && !navigator.__iasharkShare) {
      var shareOrig = navigator.share.bind(navigator);
      navigator.__iasharkShare = true;
      navigator.share = function (data) {
        try { window.iasharkTrack("click", { kind: "partage", label: data && data.url ? "lien" : "texte", pv: PAGE_VIEW_ID }); } catch (e) {}
        return shareOrig(data);
      };
    }
  } catch (e) {}

  // ---------- gate_view : panneau « Debloquer » reellement vu ----------
  // Impression seulement (aucun clic, aucune donnee personnelle, jamais liee
  // a un compte) : le panneau (.gate de match-page.js, .hs-gate-card de
  // home-scorers.js) qui porte un bouton « Debloquer » suivi est visible au
  // moins a moitie (ou couvre la moitie de l'ecran) pendant 1 s. Une fois
  // par panneau et par page vue. Sans IntersectionObserver : rien.
  try {
    var GATE_OF_KIND = { match_gate_unlock: "match_pro", match_avis_unlock: "match_account", home_scorers_unlock: "home_scorers" };
    var GATE_DWELL_MS = 1000;
    var gatesSent = {};
    var gatesWatched = [];
    var sendGate = function (gate) {
      if (gatesSent[gate]) return;
      gatesSent[gate] = true;
      var md = { gate: gate, pv: PAGE_VIEW_ID };
      if (pageViewMeta && pageViewMeta.match_id && gate !== "home_scorers") md.match_id = pageViewMeta.match_id;
      window.iasharkTrack("gate_view", md);
    };
    var watchedOf = function (el) {
      for (var i = 0; i < gatesWatched.length; i++) if (gatesWatched[i].el === el) return gatesWatched[i];
      return null;
    };
    var gateObserver = typeof window.IntersectionObserver === "function" ? new window.IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        var en = entries[i], w = watchedOf(en.target);
        if (!w || gatesSent[w.gate]) continue;
        var vh = window.innerHeight || 0;
        var rectH = en.intersectionRect ? en.intersectionRect.height : 0;
        w.shown = !!en.isIntersecting && (en.intersectionRatio >= 0.5 || (vh > 0 && rectH >= vh * 0.5));
        if (w.shown && !w.timer) {
          w.timer = setTimeout((function (x) { return function () { x.timer = null; if (x.shown) sendGate(x.gate); }; })(w), GATE_DWELL_MS);
        } else if (!w.shown && w.timer) {
          clearTimeout(w.timer);
          w.timer = null;
        }
      }
    }, { threshold: [0, 0.25, 0.5, 0.75, 1] }) : null;
    var scanGates = function () {
      if (!gateObserver || typeof document.querySelectorAll !== "function") return;
      var nodes = document.querySelectorAll("[data-track-kind]");
      for (var i = 0; i < nodes.length && gatesWatched.length < 20; i++) {
        var gate = GATE_OF_KIND[nodes[i].getAttribute("data-track-kind")];
        if (!gate || gatesSent[gate]) continue;
        var box = (typeof nodes[i].closest === "function" && nodes[i].closest(".gate, .hs-gate-card")) || nodes[i];
        if (watchedOf(box)) continue;
        gatesWatched.push({ el: box, gate: gate, timer: null, shown: false });
        gateObserver.observe(box);
      }
    };
    if (gateObserver) {
      // Panneaux dessines apres le chargement des donnees (match-page.js,
      // home-scorers.js) : nouvelle recherche au plus toutes les 400 ms,
      // pendant la premiere minute de la page.
      var scanQueued = false;
      var queueScan = function () {
        if (scanQueued) return;
        scanQueued = true;
        setTimeout(function () { scanQueued = false; scanGates(); }, 400);
      };
      if (typeof window.MutationObserver === "function" && document.documentElement) {
        var gateMutations = new window.MutationObserver(queueScan);
        gateMutations.observe(document.documentElement, { childList: true, subtree: true });
        setTimeout(function () { try { gateMutations.disconnect(); } catch (e) {} }, 60000);
      }
      queueScan();
      window.addEventListener("load", queueScan);
    }
  } catch (e) {}
})();
