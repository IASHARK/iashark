"use strict";
// Pages « Questions frequentes » et « Historique et fiabilite » (chantier GEO/SEO du 06/12/2026).
// Verifie les pages generees (scripts/info-pages.js puis scripts/build-locales.js) :
//   - presentes dans les bonnes versions (Historique : fr, en, es, pt seulement) ;
//   - JSON-LD valide, FAQPage avec une Question par entree, titres de section en question ;
//   - chiffres de l'Historique = preuves/bandeau.json, rien d'ecrit a la main ;
//   - prix de la FAQ = config/markets.json (aucun ancien prix), aucun emoji.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));
const DIRS = ["fr", "en", "gb", "za", "es", "mx", "pt"];
const TRACK = ["fr", "en", "es", "pt"];
const bandeau = JSON.parse(read("preuves/bandeau.json"));
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F000}-\u{1F2FF}]/u;

function ldBlocks(html) {
  return Array.from(html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)).map((m) => JSON.parse(m[1]));
}
function text(html) {
  return html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/[\u202f\u00a0]/g, " ").replace(/\s+/g, " ");
}

test("FAQ : une page par version, Historique seulement dans fr, en, es, pt", () => {
  DIRS.forEach((d) => {
    assert.ok(exists("legal/" + d + "/faq.html"), d + " : source faq.html absente");
    assert.ok(exists(d + "/faq.html"), d + " : faq.html non generee (node scripts/build-locales.js)");
    assert.equal(exists("legal/" + d + "/track-record.html"), TRACK.includes(d), d + " : track-record.html mal place");
    assert.equal(exists(d + "/track-record.html"), TRACK.includes(d), d + " : track-record.html genere au mauvais endroit");
  });
});

test("FAQ : titres de section en question, reponse courte, FAQPage valide", () => {
  DIRS.forEach((d) => {
    const html = read(d + "/faq.html");
    assert.match(html, new RegExp('<link rel="canonical" href="https://iashark\\.com/' + d + '/faq\\.html">'), d);
    const items = Array.from(html.matchAll(/<section class="section" id="[^"]+" data-faq-item>\s*<h2>([\s\S]*?)<\/h2>\s*<div class="highlight" data-faq-short>/g));
    assert.ok(items.length >= 10, d + " : trop peu de questions (" + items.length + ")");
    items.forEach((m) => assert.match(m[1].replace(/<[^>]+>/g, "").trim(), /[?]$/, d + " : titre qui n'est pas une question : " + m[1]));
    const faq = ldBlocks(html).filter((b) => b["@type"] === "FAQPage")[0];
    assert.ok(faq, d + " : FAQPage absente");
    assert.equal(faq.mainEntity.length, items.length, d + " : une Question par entree");
    faq.mainEntity.forEach((q) => {
      assert.equal(q["@type"], "Question");
      assert.ok(q.name.length > 5 && q.acceptedAnswer.text.length > 40, d + " : question ou reponse vide");
      assert.doesNotMatch(q.acceptedAnswer.text, /<|&[a-z]+;|data-market/, d + " : HTML restant dans la reponse");
    });
    assert.ok(ldBlocks(html).some((b) => b["@type"] === "BreadcrumbList"), d + " : fil d'Ariane absent");
    assert.doesNotMatch(html, EMOJI, d + " : emoji");
  });
});

test("FAQ : aucun prix en dur, renvoi vers la page Pro et les conditions de vente", () => {
  // Les prix changent (autre branche) : la FAQ n'en ecrit aucun et renvoie vers la source qui fait foi.
  DIRS.forEach((d) => {
    const html = read(d + "/faq.html");
    const t = text(html);
    assert.doesNotMatch(t, /\d+[,.]\d{2} ?(€|\$|£|EUR)|(€|\$|£|R|MX\$) ?\d+[,.]?\d*|\b7 (premiers jours|first days|primeros d|primeiros d)/, d + " : prix ou essai ecrit en dur dans la FAQ");
    assert.doesNotMatch(html, /data-market-price/, d + " : prix dynamique dans la FAQ");
    assert.ok(html.includes('href="pro.html"'), d + " : lien vers la page Pro absent");
    assert.ok(html.includes('href="cgv.html"'), d + " : lien vers les conditions de vente absent");
  });
});

test("Historique : chiffres = preuves/bandeau.json, 40 derniers paris, lien vers le fichier public", () => {
  const won = bandeau.compte.gagnes, lost = bandeau.compte.perdus;
  TRACK.forEach((d) => {
    const html = read(d + "/track-record.html");
    const body = html.slice(html.indexOf("<!--TRACK_BODY-->"), html.indexOf("<!--/TRACK_BODY-->"));
    const digits = (n) => new Intl.NumberFormat(JSON.parse(read("config/markets.json"))._dirs[d].intlLocale).format(n);
    [won + lost, won, lost].forEach((n) => assert.ok(text(body).replace(/[\u202f\u00a0]/g, " ").includes(digits(n).replace(/[\u202f\u00a0]/g, " ")), d + " : chiffre " + n + " absent"));
    assert.equal((body.match(/<tr><td/g) || []).length, bandeau.simples.items.length, d + " : nombre de lignes != bandeau.json");
    assert.ok(body.includes('href="/preuves/bandeau.json"'), d + " : lien vers le fichier public absent");
    assert.ok(ldBlocks(html).some((b) => b["@graph"] && b["@graph"].some((n) => n["@type"] === "WebPage" && /^\d{4}-\d{2}-\d{2}$/.test(n.dateModified))), d + " : dateModified absente");
    assert.doesNotMatch(html, EMOJI, d + " : emoji");
  });
});

test("Historique : aucune promesse, aucune formule, pas de chiffre de calibration invente", () => {
  const { INTERDITS } = require("./helpers/recette-interdite.js");
  TRACK.forEach((d) => {
    const t = text(read(d + "/track-record.html"));
    assert.doesNotMatch(t, /\bROI\b|bankroll|taux de r[ée]ussite|success rate/i, d + " : vocabulaire de promesse ou de rentabilite");
    // Brier / calibration : expliques en principe, jamais accompagnes d'une valeur.
    assert.doesNotMatch(t, /Brier[^.]{0,40}\d[,.]\d{2,}/i, d + " : score de Brier chiffre");
    INTERDITS.forEach((pair) => {
      if (/calibr|sans marge|margin/i.test(String(pair[1]))) return; // principe de calibration autorise ici (page Historique)
      assert.doesNotMatch(t, pair[0], d + " : " + pair[1]);
    });
  });
});
