"use strict";
// Page « Questions frequentes » (faq.html) : generateur (chantier GEO/SEO du 06/12/2026).
//
//   node scripts/info-pages.js          ecrit legal/<dir>/faq.html
//                                       (gabarit : legal/<dir>/methodologie.html)
//
// Puis scripts/build-locales.js recopie cette page dans <dir>/ comme les autres
// pages legales (config/markets.json#_legalFiles). Textes : scripts/info-pages-content.js.
//
// Aucune formule, aucun parametre, aucun nom de source : seulement le principe
// (voir tests/helpers/recette-interdite.js).

const fs = require("fs");
const path = require("path");
const CONTENT = require("./info-pages-content.js");

const ROOT = path.join(__dirname, "..");
const SITE_URL = "https://iashark.com";
const FAQ_DATE = "2026-12-06"; // date de redaction de la FAQ (ISO)
const MARKETS = JSON.parse(fs.readFileSync(path.join(ROOT, "config/markets.json"), "utf8"));
const RETIRED = MARKETS._retiredDirs || {};
const DIRS = {};
Object.keys(MARKETS._dirs).forEach(function (d) { if (!Object.prototype.hasOwnProperty.call(RETIRED, d)) DIRS[d] = MARKETS._dirs[d]; });

// Langue du contenu par repertoire (gb et za : en ; mx : es).
const CONTENT_LANG = { fr: "fr", en: "en", gb: "en", za: "en", es: "es", mx: "es", pt: "pt" };
const TZ = { fr: "Europe/Paris", en: "Europe/Paris", es: "Europe/Paris", pt: "Europe/Paris", gb: "Europe/London", za: "Africa/Johannesburg", mx: "America/Mexico_City" };

function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
function readJson(rel) { return JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8")); }
function intl(dir) { return (DIRS[dir] && DIRS[dir].intlLocale) || "fr-FR"; }
function seoNav(dir) { return readJson("i18n/seo/" + dir + ".json").nav || {}; }

function fmtDate(iso, dir, opts) {
  return new Intl.DateTimeFormat(intl(dir), Object.assign({ timeZone: TZ[dir] || "Europe/Paris" }, opts || { day: "numeric", month: "long", year: "numeric" })).format(new Date(iso));
}

// ---------------------------------------------------------------------------
// Corps de la FAQ.
function faqBody(dir, leaguesHtml) {
  const c = CONTENT.FAQ[CONTENT_LANG[dir]];
  const sec = function (inner, id) { return '  <section class="section"' + (id ? ' id="' + esc(id) + '" data-faq-item' : "") + ">\n    " + inner + "\n  </section>\n"; };
  const items = c.items;
  const body = items.map(function (it) {
    const more = String(it.more).replace("@LEAGUES@", leaguesHtml || "");
    return sec("<h2>" + esc(it.q) + '</h2>\n    <div class="highlight" data-faq-short><p>' + it.short + "</p></div>\n    <div data-faq-more>" + more + "</div>", it.id);
  }).join("");
  return '<div class="page-date">' + esc(c.date) + ' : <time datetime="' + FAQ_DATE + '">' + esc(fmtDate(FAQ_DATE + "T12:00:00Z", dir)) + "</time></div>\n\n" +
    sec("<p>" + c.intro + "</p>") + body;
}

// ---------------------------------------------------------------------------
// Assemblage a partir du gabarit methodologie.html de la version.
function replaceOnce(html, re, fn) {
  if (!re.test(html)) throw new Error("gabarit : motif introuvable " + re);
  return html.replace(re, fn);
}

function render(dir, file) {
  const tplPath = path.join(ROOT, "legal", dir, "methodologie.html");
  let html = fs.readFileSync(tplPath, "utf8");
  const c = CONTENT.FAQ[CONTENT_LANG[dir]];
  const url = SITE_URL + "/" + dir + "/" + file;
  const nav = seoNav(dir);

  html = replaceOnce(html, /<title>[\s\S]*?<\/title>/, function () { return "<title>" + esc(c.title) + "</title>"; });
  html = replaceOnce(html, /<meta name="description" content="[^"]*">/, function () { return '<meta name="description" content="' + esc(c.description) + '">'; });
  html = replaceOnce(html, /<meta property="og:title" content="[^"]*">/, function () { return '<meta property="og:title" content="' + esc(c.title) + '">'; });
  html = replaceOnce(html, /<meta property="og:description" content="[^"]*">/, function () { return '<meta property="og:description" content="' + esc(c.description) + '">'; });
  html = replaceOnce(html, /<link rel="canonical" href="[^"]*">/, function () { return '<link rel="canonical" href="' + url + '">'; });
  html = replaceOnce(html, /<meta property="og:url" content="[^"]*">/, function () { return '<meta property="og:url" content="' + url + '">'; });

  // JSON-LD : Organization (meme @id que le reste du site) + page. La FAQPage est
  // ajoutee au build (build-locales.js#injectFaqLd) a partir du HTML final.
  const old = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  const org = old["@graph"].filter(function (n) { return n["@type"] === "Organization"; })[0];
  const modified = FAQ_DATE;
  const page = { "@type": "WebPage", "@id": url + "#page", url: url, name: c.title, description: c.description, inLanguage: DIRS[dir].htmlLang,
    isPartOf: { "@type": "WebSite", "@id": SITE_URL + "/#website", name: "IASHARK", url: SITE_URL + "/" },
    about: { "@id": SITE_URL + "/#organization" }, publisher: { "@id": SITE_URL + "/#organization" }, author: { "@id": SITE_URL + "/#organization" }, dateModified: modified };
  const ld = { "@context": "https://schema.org", "@graph": [org, page] };
  html = replaceOnce(html, /<script type="application\/ld\+json">[\s\S]*?<\/script>/, function () { return '<script type="application/ld+json">' + JSON.stringify(ld) + "</script>"; });

  // En-tete.
  html = replaceOnce(html, /(<button class="hdr-back"[^>]*>)[\s\S]*?(<\/button>)/, function (m, a, z) { return a + c.back + z; });
  html = replaceOnce(html, /<div class="hdr-title">[\s\S]*?<\/div>/, function () { return '<div class="hdr-title">' + esc(c.hdr) + "</div>"; });

  // Menu des pages : ajoute la FAQ, marque la page courante.
  html = replaceOnce(html, /<nav class="legal-nav"([^>]*)>([\s\S]*?)<\/nav>/, function (m, attrs, inner) {
    const links = inner.match(/<a\b[^>]*>[\s\S]*?<\/a>/g).map(function (a) { return a.replace(/\s+aria-current="page"/, ""); });
    const add = [{ f: "faq.html", label: nav.faq }];
    add.forEach(function (x) {
      if (!links.some(function (l) { return l.indexOf('href="' + x.f + '"') !== -1; })) links.push('<a href="' + x.f + '">' + esc(x.label) + "</a>");
    });
    const out = links.map(function (a) { return a.indexOf('href="' + file + '"') !== -1 ? a.replace(/<a /, '<a aria-current="page" ').replace(/\s+>/, ">") : a; });
    return '<nav class="legal-nav"' + attrs + ">\n    " + out.join("\n    ") + "\n  </nav>";
  });

  // Corps : du h1 jusqu'au pied de page legal.
  const inner = faqBody(dir, leaguesList(dir));
  html = replaceOnce(html, /<h1 class="page-title">[\s\S]*?(?=\s*<footer class="legal-foot">)/, function () {
    return '<h1 class="page-title">' + esc(c.h1) + "</h1>\n  " + inner;
  });

  // Pied de page legal : lien vers la FAQ.
  html = replaceOnce(html, /(<footer class="legal-foot">\s*<div>)([\s\S]*?)(<\/div>)/, function (m, a, links, z) {
    let add = "";
    if (links.indexOf('href="faq.html"') === -1) add += ' <a href="faq.html">' + esc(nav.faq) + "</a>";
    return a + links + add + z;
  });
  return html;
}

// Championnats du perimetre de la version, avec lien vers leur page quand elle existe.
function leaguesList(dir) {
  try {
    const SEO = require("./seo-common.js");
    const nav = SEO.versionNav(dir);
    if (!nav.leagues.length) return "";
    return "<p>" + nav.leagues.map(function (l) { return '<a href="' + l.href + '">' + esc(l.label) + "</a>"; }).join(" · ") + "</p>";
  } catch (e) { return ""; }
}

// ---------------------------------------------------------------------------
// Utilises par scripts/build-public.js et scripts/build-locales.js.

function textOf(h) {
  return h.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, " ").trim();
}

// FAQPage : une Question par section [data-faq-item], texte lu dans le HTML FINAL
// (prix deja remplis pour le marche de la version).
function injectFaqLd(html, dir) {
  const qa = [];
  const re = /<section class="section" id="([^"]+)" data-faq-item>\s*<h2>([\s\S]*?)<\/h2>\s*<div class="highlight" data-faq-short>([\s\S]*?)<\/div>\s*<div data-faq-more>([\s\S]*?)<\/div>\s*<\/section>/g;
  let m;
  while ((m = re.exec(html))) {
    qa.push({ "@type": "Question", name: textOf(m[2]), acceptedAnswer: { "@type": "Answer", text: textOf(m[3] + " " + m[4]) } });
  }
  if (!qa.length) return html;
  const ld = { "@context": "https://schema.org", "@type": "FAQPage", "@id": SITE_URL + "/" + dir + "/faq.html#faq", inLanguage: DIRS[dir].htmlLang, mainEntity: qa };
  return html.replace(/<\/head>/i, function () { return '<script type="application/ld+json">' + JSON.stringify(ld) + "</script>\n</head>"; });
}

function main() {
  let n = 0;
  Object.keys(DIRS).forEach(function (dir) {
    const dirPath = path.join(ROOT, "legal", dir);
    if (!fs.existsSync(path.join(dirPath, "methodologie.html"))) return;
    const html = render(dir, "faq.html");
    const p = path.join(dirPath, "faq.html");
    if (!fs.existsSync(p) || fs.readFileSync(p, "utf8") !== html) fs.writeFileSync(p, html);
    n++;
  });
  console.log("info-pages : " + n + " page(s) ecrites dans legal/<dir>/.");
}

module.exports = { render: render, injectFaqLd: injectFaqLd };
if (require.main === module) main();
