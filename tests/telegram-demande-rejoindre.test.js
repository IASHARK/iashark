"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const src = fs.readFileSync(path.join(__dirname, "..", "lib", "telegram-demande.js"), "utf8");

test("fenetre Telegram : le bouton principal rejoint la chaine, compte et ne revient plus", () => {
  assert.match(src, /var CHAINE = "https:\/\/t\.me\/\+qCEr2JFPDDBlZTFk"/);
  assert.match(src, /class="tgd-bouton tgd-rejoindre" target="_blank" rel="noopener" href="' \+ CHAINE \+ '" data-track="telegram_demande_rejoindre"/);
  // clic = « fait » (comme un envoi) : la fenetre ne revient plus
  assert.match(src, /rejoindre\.addEventListener\("click", function \(\) \{\s*envoye = true;\s*ecrire\("fait"\)/);
});

test("fenetre Telegram : le @pseudo reste enregistre dans telegram_contacts, a l'identique", () => {
  assert.match(src, /ctx\.sb\.from\("telegram_contacts"\)\.upsert\(\{\s*user_id: ctx\.userId,\s*pseudo: pseudo,\s*sans_telegram: !pseudo,/);
  assert.match(src, /onConflict: "user_id"/);
  assert.match(src, /plan_au_moment: estPro \? "pro" : "free"/);
});

test("fenetre Telegram : 6 langues, tous les textes presents, aucun emoji", () => {
  const sandbox = { window: {}, document: {}, localStorage: {}, location: { pathname: "/" }, navigator: {} };
  vm.createContext(sandbox);
  // extrait l'objet TEXTES du fichier
  const m = src.match(/var TEXTES = (\{[\s\S]*?\n  \});/);
  assert.ok(m, "TEXTES introuvable");
  const T = vm.runInContext("(" + m[1] + ")", sandbox);
  const cles = ["titre", "gratuit", "pro", "champ", "envoi", "erreur", "panne", "ok", "okGratuit", "chaine", "fermer", "sans", "libelle", "mp", "envoyer"];
  assert.deepEqual(Object.keys(T).sort(), ["de", "en", "es", "fr", "it", "pt"]);
  for (const l of Object.keys(T)) {
    for (const c of cles) assert.ok(T[l][c] && T[l][c].length > 1, l + "." + c);
    assert.doesNotMatch(JSON.stringify(T[l]), /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u, l + " emoji");
  }
  assert.match(T.fr.chaine, /^Rejoindre la chaîne Telegram$/);
});

test("fenetre Telegram : pages exclues et frequence gardees", () => {
  assert.match(src, /PAGES_EXCLUES = \/\([^)]*\|lolly\)\/i/);
  assert.match(src, /var RETOUR_MS = 3 \* 86400000/);
  assert.match(src, /if \(etat === "fait"\) return;/);
});
