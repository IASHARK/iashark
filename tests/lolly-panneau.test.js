// Panneau Lolly Bet RETIRE le 06/12/2026 (decision de Clement) : plus rien ne le charge ni ne l'affiche.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const src = fs.readFileSync(path.join(ROOT, "lib/lolly-panneau.js"), "utf8");
const prefs = fs.readFileSync(path.join(ROOT, "site-prefs.js"), "utf8");

test("site-prefs.js ne charge plus le panneau Lolly Bet", () => {
  assert.doesNotMatch(prefs, /createElement[^\n]*\n[^\n]*lolly-panneau/);
  assert.doesNotMatch(prefs, /s\.src\s*=\s*['"]\/lib\/lolly-panneau\.js/);
});

test("le fichier du panneau est inerte : aucune fenetre, aucune mesure, aucune promesse", () => {
  assert.doesNotMatch(src, /createElement|appendChild|insertAdjacentHTML|localStorage|funnel|fetch|supabase/);
  assert.doesNotMatch(src, /1 mois d.IASHARK Pro offert|Obtenir mon mois Pro/);
});

test("execute dans un faux navigateur : n'ajoute rien a la page", () => {
  const ajouts = [];
  const doc = { createElement: () => { ajouts.push("el"); return {}; }, body: { appendChild: () => ajouts.push("body") }, head: { appendChild: () => ajouts.push("head") } };
  const win = { document: doc, location: { search: "?lolly=1", pathname: "/fr/" } };
  new Function("window", "document", "location", src)(win, doc, win.location);
  assert.deepEqual(ajouts, []);
});
