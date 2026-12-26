"use strict";
// 26/12/2026 (Clement : « enleve tous les messages push du site, ca encombre ») : rien ne s'affiche
// tout seul par-dessus la page. Le chat s'ouvre par son bouton, Telegram par le pied de page.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const R = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

test("aucune bulle ni fenetre automatique : Telegram, chat, essai, guide, barre de cote", () => {
  assert.doesNotMatch(R("bottom-navigation.js"), /ias-tg|chatBulle|ias-chat-bulle/);
  assert.doesNotMatch(R("auth-header.js"), /telegram-demande|TelegramDemande/);
  assert.doesNotMatch(R("lib/contact-essai.js"), /setTimeout\(peutEtreEssai/);
  assert.doesNotMatch(R("landing.html"), /conversion-boosts|IasharkConversion/);
});

test("le chat et le contact Telegram restent accessibles", () => {
  assert.match(R("bottom-navigation.js"), /function ouvrirAssistant/);
  assert.match(R("lib/contact-essai.js"), /poserContact\(\);/);
});
