#!/usr/bin/env node
"use strict";
// Sitemaps complets des pages match (SEO - declaration de TOUTES les pages
// match existantes, sans les regenerer). Le pipeline ne declare qu'un petit
// sous-ensemble (sitemap-fr.xml : pages match FR du jour ; sitemap-matches-i18n.xml :
// ~120 URLs). Les 15 000+ pages match statiques par langue existent pourtant
// sur le site (match/*.html + <lang>/match/*.html). Ce script les declare par
// VAGUES de ~5 000 URLs pour eviter le signalement Google "scaled content
// abuse" : on publie vague apres vague, avec un lastmod = date de modification
// reelle du fichier (fs.statSync().mtime), jamais une date fabriquee.
//
// Utilisation :
//   node scripts/build-sitemaps-full.js --vague=1     # ecrit sitemap-matches-full-1.xml
//   node scripts/build-sitemaps-full.js --vague=all   # ecrit toutes les vagues
//                                                     # + met a jour l'index sitemap.xml
//   VAGUE=1 node scripts/build-sitemaps-full.js       # pareil, via variable d'environnement
//   NB_VAGUES=4 node ... --vague=all                  # decoupe en 4 au lieu de 3
//
// Decoupage : les URLs triees sont reparties en NB_VAGUES parts egales
// (ceil(total / NB_VAGUES) par vague, ~5 000 URLs pour 3 vagues). Le tri est
// deterministe : une meme vague regeneree contient les memes URLs tant que le
// nombre de fichiers ne change pas. Regenerer --vague=all avant chaque
// soumission pour que les vagues restent coherentes entre elles.
//
// L'index sitemap.xml est regenere via scripts/i18n-sitemaps.js#writeSitemapIndex,
// qui reference deja tout fichier sitemap-*.xml non vide : les prochaines
// executions du pipeline (update-data.yml) conserveront donc les vagues.
//
// Module reutilisable : require("./build-sitemaps-full.js") expose
// collectMatchUrls, waveFile et generateWave.
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const SITE_URL = "https://iashark.com";
const NB_VAGUES_DEFAUT = 3;
// Repertoires langue publics (config/markets.json#_dirs, moins les retires et
// le fr, qui est servi a la racine : /match/<id>.html).
const MARKETS = JSON.parse(fs.readFileSync(path.join(ROOT, "config/markets.json"), "utf8"));
const DIRS = Object.keys(MARKETS._dirs || {}).filter(function (d) {
  return d !== "fr" && !Object.prototype.hasOwnProperty.call(MARKETS._retiredDirs || {}, d);
});

function mtimeDate(rel) {
  return fs.statSync(path.join(ROOT, rel)).mtime.toISOString().slice(0, 10);
}

// Toutes les pages match existantes : [{ loc, file, lastmod }] triees par URL.
function collectMatchUrls() {
  var urls = [];
  function scan(dirPrefix) {
    var base = dirPrefix ? path.join(ROOT, dirPrefix) : ROOT;
    var matchDir = path.join(base, "match");
    if (!fs.existsSync(matchDir)) return;
    fs.readdirSync(matchDir).forEach(function (f) {
      if (!/^\d+\.html$/.test(f)) return;
      var file = dirPrefix ? dirPrefix + "/match/" + f : "match/" + f;
      urls.push({ loc: SITE_URL + "/" + (dirPrefix ? dirPrefix + "/" : "") + "match/" + f, file: file, lastmod: mtimeDate(file) });
    });
  }
  scan(""); // FR : racine
  DIRS.forEach(scan);
  urls.sort(function (a, b) { return a.loc < b.loc ? -1 : a.loc > b.loc ? 1 : 0; });
  return urls;
}

function waveFile(n) { return "sitemap-matches-full-" + n + ".xml"; }

// Ecrit sitemap-matches-full-<n>.xml avec la n-ieme part des URLs.
// Retourne { file, urls, lastmod (la plus recente de la vague) }.
function generateWave(urls, n, nbVagues) {
  var taille = Math.ceil(urls.length / nbVagues);
  var part = urls.slice((n - 1) * taille, n * taille);
  if (part.length === 0) throw new Error("Vague " + n + " vide : " + urls.length + " URLs pour " + nbVagues + " vagues.");
  var xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    part.map(function (u) { return "<url><loc>" + u.loc + "</loc><lastmod>" + u.lastmod + "</lastmod></url>"; }).join("\n") +
    "\n</urlset>\n";
  var fname = waveFile(n);
  fs.writeFileSync(path.join(ROOT, fname), xml);
  var lastmod = part.map(function (u) { return u.lastmod; }).sort().pop();
  return { file: fname, urls: part.length, lastmod: lastmod };
}

function vagueFromArgv(argv) {
  var arg = (argv.find(function (a) { return /^--vague=/.test(a); }) || "").replace("--vague=", "");
  return arg || process.env.VAGUE || null;
}

module.exports = { collectMatchUrls: collectMatchUrls, generateWave: generateWave, waveFile: waveFile, DIRS: DIRS };

if (require.main === module) {
  var vague = vagueFromArgv(process.argv.slice(2));
  if (!vague || !/^(all|\d+)$/.test(vague)) {
    console.error("Usage : node scripts/build-sitemaps-full.js --vague=<1..N|all>  (ou VAGUE=<...> en variable d'environnement)");
    process.exit(1);
  }
  var nbVagues = parseInt(process.env.NB_VAGUES || NB_VAGUES_DEFAUT, 10);
  var urls = collectMatchUrls();
  if (urls.length === 0) { console.error("Aucune page match trouvee."); process.exit(1); }

  var vagues = vague === "all"
    ? Array.apply(null, Array(nbVagues)).map(function (_, i) { return i + 1; })
    : [parseInt(vague, 10)];
  var taille = Math.ceil(urls.length / nbVagues);
  var resume = vagues.map(function (n) {
    var r = generateWave(urls, n, nbVagues);
    console.log(r.file + " : " + r.urls + " URLs (lastmod le plus recent : " + r.lastmod + ")");
    return r;
  });

  // Index sitemap.xml : conserve les autres entrees, ajoute/remplace les vagues.
  if (vague === "all") {
    var i18n = require("./i18n-sitemaps.js");
    var indexed = i18n.writeSitemapIndex(ROOT, new Date().toISOString().slice(0, 10));
    console.log("sitemap.xml (index) regenere : " + indexed.length + " sitemap(s) references.");
    console.log("Total pages match declarees : " + urls.length + " en " + nbVagues + " vague(s) de ~" + taille + " URLs.");
  }
}
