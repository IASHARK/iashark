"use strict";
// 06/12/2026 : coupures reseau Supabase (status=0 timeout) sur l'archive, les
// snapshots et la relecture des paris masques -> paris jamais regles.
// Garde : ces trois acces passent par des helpers avec reprises.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const source = fs.readFileSync(path.join(__dirname, "..", ".github", "workflows", "update-data.yml"), "utf8");

test("archive et snapshots : ecriture avec reprises", () => {
  assert.match(source, /await upsertAvecReprises\(u\.hostname, '\/rest\/v1\/predictions_archive\?on_conflict=fixture_id'/);
  assert.match(source, /await upsertAvecReprises\(u\.hostname, '\/rest\/v1\/match_snapshots\?/);
});
test("relecture des paris masques : lecture avec reprises", () => {
  assert.match(source, /var rep=await lireJSONAvecReprises\(url,/);
});
test("les helpers rejouent sur status 0, 429 et 5xx seulement", () => {
  assert.match(source, /r\.status === 0 \|\| r\.status === 429 \|\| r\.status >= 500/);
  assert.match(source, /rep && rep\.__ia_network_error/);
});
