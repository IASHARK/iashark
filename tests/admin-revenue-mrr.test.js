"use strict";
// MRR du tableau de bord (06/12/2026) : essais exclus, quantite prise en compte, resiliations exclues,
// pagination automatique de Stripe (garde-fou sur le code de la fonction Edge).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const root = path.resolve(__dirname, "..");
const load = () => import(pathToFileURL(path.join(root, "supabase/functions/admin-revenue/mrr.ts")).href);
const sub = (o) => Object.assign({ status: "active", interval: "month", currency: "EUR", amount: 14.99, cancel_at_period_end: false }, o);

test("MRR : les essais sont comptés à part, jamais dans le revenu", async () => {
  const { computeMrr } = await load();
  const r = computeMrr([sub({}), sub({ status: "trialing" }), sub({ status: "trialing", amount: 4.99 }), sub({ status: "past_due", amount: 4.99 })]);
  assert.deepEqual(r.mrr, { EUR: 19.98 });
  assert.deepEqual(r.mrrTrial, { EUR: 19.98 });
  assert.equal(r.counts.trialing, 2);
});

test("MRR : semaine x 52/12, année / 12, quantité, résiliations et partis exclus", async () => {
  const { computeMrr, monthly } = await load();
  assert.equal(Math.round(monthly(6.99, "week") * 100) / 100, 30.29);
  assert.equal(monthly(120, "year"), 10);
  const r = computeMrr([sub({ amount: 10, quantity: 3 }), sub({ cancel_at_period_end: true }), sub({ status: "canceled" }), sub({ currency: "USD", amount: 5 })]);
  assert.deepEqual(r.mrr, { EUR: 30, USD: 5 });
  assert.equal(r.counts.cancel_at_period_end, 1);
  assert.equal(r.counts.canceled, 1);
  assert.deepEqual(computeMrr([]).mrr, {}, "rien : aucun chiffre inventé");
});

test("admin-revenue : pagination automatique des abonnements et des factures, plus de limite à 100", () => {
  const src = fs.readFileSync(path.join(root, "supabase/functions/admin-revenue/index.ts"), "utf8");
  assert.equal((src.match(/autoPagingToArray\(\{ limit: 10000 \}\)/g) || []).length, 2);
  assert.match(src, /import \{ computeMrr \} from "\.\/mrr\.ts"/);
  assert.match(src, /mrr_trial: mrrTrial/);
  assert.doesNotMatch(src, /subsRes\.data|invoicesRes\.data/);
});
