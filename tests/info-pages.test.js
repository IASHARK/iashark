"use strict";
// Page « Questions frequentes » (chantier GEO/SEO du 06/12/2026).
// Verifie les pages generees (scripts/info-pages.js puis scripts/build-locales.js) :
//   - presente dans chaque version ;
//   - JSON-LD valide, FAQPage avec une Question par entree, titres de section en question ;
//   - aucun prix ecrit en dur, aucun emoji, aucune mention « les paris comportent des risques » ;
//   - la page Historique (track-record.html) n'est PAS publiee (decision du 06/12/2026) :
//     aucune page, aucune redirection, aucun lien, aucun test ne doit y renvoyer.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));
const DIRS = ["fr", "en", "gb", "za", "es", "mx", "pt"];
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F000}-\u{1F2FF}]/u;

function ldBlocks(html) {
  return Array.from(html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)).map((m) => JSON.parse(m[1]));
}
function text(html) {
  return html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/[\u202f\u00a0]/g, " ").replace(/\s+/g, " ");
}

test("FAQ : une page par version, aucune page Historique (track-record.html)", () => {
  DIRS.forEach((d) => {
    assert.ok(exists("legal/" + d + "/faq.html"), d + " : source faq.html absente");
    assert.ok(exists(d + "/faq.html"), d + " : faq.html non generee (node scripts/build-locales.js)");
    assert.ok(!exists("legal/" + d + "/track-record.html"), d + " : source track-record.html presente");
    assert.ok(!exists(d + "/track-record.html"), d + " : track-record.html genere");
  });
});

test("rien ne pointe vers track-record.html (pages, redirections, llms.txt, configuration)", () => {
  const hits = [];
  DIRS.forEach((d) => {
    fs.readdirSync(path.join(ROOT, d)).filter((f) => f.endsWith(".html")).forEach((f) => {
      if (/track-record/.test(read(d + "/" + f))) hits.push(d + "/" + f);
    });
    fs.readdirSync(path.join(ROOT, "legal", d)).filter((f) => f.endsWith(".html")).forEach((f) => {
      if (/track-record/.test(read("legal/" + d + "/" + f))) hits.push("legal/" + d + "/" + f);
    });
  });
  ["llms.txt", "_redirects", "config/markets.json", "lib/market-config.js", "i18n/i18n.js"].forEach((f) => {
    if (/track-record|track_record/.test(read(f))) hits.push(f);
  });
  DIRS.forEach((d) => { if (/track_record/.test(read("i18n/seo/" + d + ".json"))) hits.push("i18n/seo/" + d + ".json"); });
  assert.deepEqual(hits, [], "renvois vers la page Historique retiree : " + hits.join(", "));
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
    // Mention interdite par le proprietaire (06/12/2026) : « les paris comportent des risques... ».
    assert.doesNotMatch(text(html), /comportent des risques|carries risks|conllevan riesgos|envolvem riscos|ne misez jamais|never bet money|no apuestes nunca|nunca aposte/i, d + " : mention « les paris comportent des risques »");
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
