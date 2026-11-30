// Liens d'affiliation (09/11/2026, demande de Clement) : UN SEUL endroit pour
// toutes les adresses des sites de paris. Le site, X et Telegram pointent vers
// /go/<site>/<source> ; si le site de paris change son domaine (1win le fait,
// FAQ 1win Partners n° 7), on corrige ici et nulle part ailleurs.
//
// Sources : site (boutons des pages match), x, telegram. Une source inconnue
// retombe sur « site ». Un site inconnu renvoie vers l'accueil IASHARK.

// Vavada (10/11/2026, Clement) : partenaire mis en avant a la place de 1win. Un seul
// lien de parrainage pour l'instant (espace vavadapart, Media > Links, RevShare 50 %) ;
// des liens separes par source viendront de la manager.
const VAVADA = "https://standarttrack.com/?promo=e5c4d13e-1395-4bcc-af9b-194be7ff5af2&target=register";

// Lolly Bet (11/11/2026, Clement) : compte partenaire 1258, une campagne par source
// (espace affiliates.lolly-bet888.com > Campaigns), pour savoir d'ou viennent les joueurs.
const LOLLY = "https://www.lolly-bet888.com?faff=1258&sub=";

export const GO_LINKS = {
  lolly: { site: LOLLY + "site", x: LOLLY + "x", telegram: LOLLY + "telegram" },
  vavada: { site: VAVADA, x: VAVADA, telegram: VAVADA },
  // 1win retire le 10/11/2026 (Clement : « enleve 1win de partout ») : les anciens
  // liens /go/1win/... des posts X et Telegram menaient chez Vavada, et chez Lolly Bet
  // depuis le 11/11/2026 (Clement : « on passe sur Lolly Bet partout »).
  "1win": { site: LOLLY + "site", x: LOLLY + "x", telegram: LOLLY + "telegram" },
};

export function resolveGo(pathname) {
  const parts = String(pathname || "").split("/").filter(Boolean);
  // parts[0] === "go"
  const book = (parts[1] || "").toLowerCase();
  const source = (parts[2] || "site").toLowerCase();
  const links = Object.prototype.hasOwnProperty.call(GO_LINKS, book) ? GO_LINKS[book] : null;
  if (!links) return { status: 302, location: "/" };
  const url = Object.prototype.hasOwnProperty.call(links, source) ? links[source] : links.site;
  return { status: 302, location: url };
}

export function goResponse(pathname) {
  const r = resolveGo(pathname);
  return {
    status: r.status,
    headers: {
      Location: r.location,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer-when-downgrade",
    },
  };
}

// « Pro offert 1 mois » (17/11/2026, migration 0077) : jeton de clic porte par /go/lolly/...?c=<uuid>.
// Seuls les liens Lolly Bet le lisent ; tout ce qui n'est pas un uuid est ignore.
// Adresse et cle PUBLIQUE de la base (les memes que app-client.js) : la fonction appelee ne fait que
// noter le premier passage d'un jeton existant.
export const MARQUER_URL = "https://ksvjraqitxouwiabecai.supabase.co/rest/v1/rpc/pro_offert_clic_marquer";
export const CLE_PUBLIQUE = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtzdmpyYXFpdHhvdXdpYWJlY2FpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI3ODcwMjMsImV4cCI6MjA4ODM2MzAyM30.Eh3qk4tATM40hoYxdErAllLEo1y8KNt4BSCET_fAgT8";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function jetonClic(pathname, c) {
  const parts = String(pathname || "").split("/").filter(Boolean);
  if ((parts[1] || "").toLowerCase() !== "lolly") return null;
  const j = String(c == null ? "" : c).trim().toLowerCase();
  return UUID.test(j) ? j : null;
}

// Comptage de chaque clic vers un site de paris (17/11/2026, Clement : « compte tout ») : une ligne
// « click » dans funnel_events par passage sur /go/<site>/<source>, d'ou qu'il vienne (site, X,
// Telegram, e-mail). Aucune donnee personnelle : ni adresse IP, ni compte.
//
// Comptage propre (30/11/2026, audit Lolly : 3 565 clics, 220 visites vues par Lolly, dont 3 260 depuis X,
// surtout des robots et des apercus de lien) : les robots et apercus sont MARQUES bot:true (jamais
// supprimes, pour pouvoir recompter) avec la raison dans bot_raison :
//   ua        : user-agent d'un robot, d'un apercu de lien ou d'un outil (Twitterbot, facebookexternalhit,
//               TelegramBot, Slackbot, Discordbot, WhatsApp, LinkedInBot, Googlebot, Bingbot...) ;
//   ua_vide   : aucun user-agent ;
//   head      : requete HEAD (les apercus verifient le lien sans l'ouvrir) ;
//   accept    : en-tete Accept sans text/html (un vrai navigateur qui ouvre une page l'envoie toujours).
// Le clic est rattache a la visite du site (colonne session_id = identifiant de visite de funnel-track.js,
// passe en ?v=) et a son emplacement precis (metadata.emplacement, passe en ?e=). Rien de cela ne change
// l'adresse envoyee a Lolly (sub = site, x ou telegram) : cf. resolveGo.
// On enregistre aussi, sans filtrer dessus : langue du navigateur (premier code), site d'origine (nom de
// domaine seul), type de demande (Sec-Fetch-Mode/Dest), pour decider d'un filtre plus fin sur un echantillon.
export const SUIVI_URL = "https://ksvjraqitxouwiabecai.supabase.co/rest/v1/funnel_events";
const ROBOT = new RegExp([
  "bot", "crawl", "spider", "slurp", "preview", "facebookexternalhit", "facebot", "whatsapp", "telegrambot", "discordbot", "slackbot", "slack-imgproxy",
  "linkedinbot", "embedly", "skypeuripreview", "vkshare", "bitly", "nuzzel",
  "curl", "wget", "python", "headless", "lighthouse", "pagespeed", "inspectiontool", "feedfetcher", "go-http", "okhttp", "axios",
  "node-fetch", "undici", "java/", "libwww", "scrapy", "postman", "httpclient", "http-client", "guzzle", "metainspector",
  "googlebot", "google-", "googleother", "adsbot", "mediapartners", "apis-google", "storebot", "bingbot", "bingpreview", "msnbot",
  "yandex", "baidu", "duckduck", "ahrefs", "semrush", "mj12", "qwantify", "ia_archiver",
].join("|"), "i");
const SOURCES_SUIVIES = { site: 1, x: 1, telegram: 1, email: 1 };
// Emplacements connus (valeur de ?e=) ; autre valeur => « autre ». Sans ?e= : la source (x, telegram, email) ou « site ».
export const EMPLACEMENTS = {
  match_banniere: 1, match_bouton: 1, match_ticket: 1, match_visiteur: 1, panneau: 1, page_lolly: 1, chat: 1, accueil: 1,
  site: 1, x: 1, telegram: 1, telegram_soir: 1, telegram_prive: 1, email: 1,
};
const VISITE = /^v_[a-z0-9_]{6,40}$/;

// Raison pour laquelle une demande n'est pas un humain, ou null. opts facultatif : { method, accept } ;
// les controles HEAD et Accept ne servent que si l'appelant fournit ces champs (go.ts le fait toujours).
export function raisonRobot(userAgent, opts) {
  const ua = String(userAgent || "");
  if (!ua) return "ua_vide";
  if (ROBOT.test(ua)) return "ua";
  if (opts) {
    if (String(opts.method || "").toUpperCase() === "HEAD") return "head";
    if ("accept" in opts && !/text\/html/i.test(String(opts.accept || ""))) return "accept";
  }
  return null;
}

export function evenementClic(pathname, userAgent, opts) {
  const parts = String(pathname || "").split("/").filter(Boolean);
  const book = (parts[1] || "").toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(GO_LINKS, book)) return null;
  const s = (parts[2] || "site").toLowerCase();
  const source = Object.prototype.hasOwnProperty.call(SOURCES_SUIVIES, s) ? s : "site";
  const o = opts || {};
  const md = { kind: "go_" + book, label: "go_" + book, source };
  const raison = raisonRobot(userAgent, opts);
  if (raison) { md.bot = true; md.bot_raison = raison; }
  const e = String(o.e == null ? "" : o.e).trim().toLowerCase();
  if (e) md.emplacement = Object.prototype.hasOwnProperty.call(EMPLACEMENTS, e) ? e : "autre";
  else if (opts) md.emplacement = source;
  if (o.acceptLanguage) {
    const l = String(o.acceptLanguage).split(",")[0].split(";")[0].trim().toLowerCase().replace(/[^a-z-]/g, "").slice(0, 10);
    if (l) md.lang = l;
  }
  if (o.referer) {
    try { const h = new URL(String(o.referer)).hostname.toLowerCase().slice(0, 60); if (h) md.ref = h; } catch (_e) { /* ignore */ }
  }
  const sm = String(o.secFetchMode || "").toLowerCase().replace(/[^a-z-]/g, "").slice(0, 16);
  const sd = String(o.secFetchDest || "").toLowerCase().replace(/[^a-z-]/g, "").slice(0, 16);
  if (sm || sd) md.sec_fetch = sm + "/" + sd;
  const ev = { event_type: "click", page: "/go/" + book + "/" + source, metadata: md };
  const v = String(o.v == null ? "" : o.v).trim().toLowerCase();
  if (VISITE.test(v)) ev.session_id = v;
  return ev;
}
