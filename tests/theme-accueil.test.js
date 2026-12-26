"use strict";
// Accueil range (26/12/2026) : tarifs avant la methode, bas de page replie, aucun lien perdu.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { appliquerTheme } = require("../scripts/theme-html.js");
const lire = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const liens = (h) => new Set([...h.matchAll(/href="([^"]+)"/g)].map((m) => m[1]));

test("accueil : liste, tarifs, puis methode ; liens une seule fois, dans le pied de page", () => {
  for (const d of ["fr", "en", "es", "gb", "mx", "pt", "za"]) {
    const brut = lire(d + "/index.html"), html = appliquerTheme(brut);
    const rang = ['id="decisions"', '<section id="acces"', '<section id="methode"', 'id="avisClients"'].map((x) => html.indexOf(x));
    assert.ok(rang[0] > 0 && rang.every((x, i) => !i || x > rang[i - 1]), d + " : " + rang);
    assert.doesNotMatch(html, /id="seo-intro-title"/, d);
    assert.match(html, /<nav class="seo-foot-nav"/, d);
    const apres = liens(html);
    for (const l of liens(brut)) // Les 4 guides restent accessibles depuis la page Blog et guides.
      if (!/fonts\.(googleapis|gstatic)|\/guides\//.test(l)) assert.ok(apres.has(l), d + " : lien perdu " + l);
  }
});
