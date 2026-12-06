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
const line = (o) => Object.assign({ interval: "month", interval_count: 1, amount: 14.99, quantity: 1 }, o);
const sub = (o) => Object.assign({ status: "active", currency: "EUR", cancel_at_period_end: false, items: [line({})] }, o);
const NOW = 1800000000;

test("MRR : les essais sont comptés à part, jamais dans le revenu", async () => {
  const { computeMrr } = await load();
  const r = computeMrr([sub({}), sub({ status: "trialing" }), sub({ status: "trialing", items: [line({ amount: 4.99 })] }), sub({ status: "past_due", items: [line({ amount: 4.99 })] })], { now: NOW });
  assert.deepEqual(r.mrr, { EUR: 19.98 });
  assert.deepEqual(r.mrrTrial, { EUR: 19.98 });
  assert.equal(r.counts.trialing, 2);
});

test("MRR : rythme (jour, semaine, mois x N, année), quantité, partis exclus", async () => {
  const { computeMrr, monthly } = await load();
  assert.equal(Math.round(monthly(6, "week", 1) * 100) / 100, 26);          // 6 x 52 / 12
  assert.equal(monthly(30, "month", 3), 10);                                 // 3 mois = montant / 3
  assert.equal(monthly(120, "year", 1), 10);
  assert.equal(monthly(240, "year", 2), 10);                                 // 2 ans
  assert.equal(Math.round(monthly(1, "day", 1) * 100) / 100, 30.42);         // 365 / 12
  assert.equal(monthly(20, "week", 0), (20 * 52) / 12, "interval_count absent ou invalide = 1");
  const r = computeMrr([sub({ items: [line({ amount: 10, quantity: 3 })] }), sub({ status: "canceled" }), sub({ currency: "USD", items: [line({ amount: 5 })] })], { now: NOW });
  assert.deepEqual(r.mrr, { EUR: 30, USD: 5 });
  assert.equal(r.counts.canceled, 1);
  assert.deepEqual(computeMrr([]).mrr, {}, "rien : aucun chiffre inventé");
});

test("MRR : toutes les lignes d'un abonnement sont additionnées", async () => {
  const { computeMrr } = await load();
  const r = computeMrr([sub({ items: [line({ amount: 10 }), line({ amount: 5, quantity: 2 }), line({ amount: 60, interval: "year" })] })], { now: NOW });
  assert.deepEqual(r.mrr, { EUR: 25 }); // 10 + 10 + 5
});

test("MRR : résilié en fin de période = compté jusqu'à la fin de la période payée, plus après", async () => {
  const { computeMrr } = await load();
  const r1 = computeMrr([sub({ cancel_at_period_end: true, current_period_end: NOW + 86400 })], { now: NOW });
  assert.deepEqual(r1.mrr, { EUR: 14.99 });
  assert.equal(r1.counts.cancel_at_period_end, 1);
  const r2 = computeMrr([sub({ cancel_at_period_end: true, current_period_end: NOW - 1 })], { now: NOW });
  assert.deepEqual(r2.mrr, {});
});

test("MRR : comptes internes et de test retirés (même règle que l'écran Argent)", async () => {
  const { computeMrr, isInternalEmail } = await load();
  const set = new Set(["patron@exemple.fr"]);
  assert.equal(isInternalEmail("Patron@Exemple.fr", set), true);
  assert.equal(isInternalEmail("a@example.com", set), true);
  assert.equal(isInternalEmail("qa.e2e@site.fr", set), true);
  assert.equal(isInternalEmail("client@gmail.com", set), false);
  assert.equal(isInternalEmail(null, set), false);
  const r = computeMrr([sub({ email: "patron@exemple.fr" }), sub({ email: "x@example.com" }), sub({ email: "client@gmail.com" }), sub({})], { internalEmails: set, now: NOW });
  assert.deepEqual(r.mrr, { EUR: 29.98 });
  assert.equal(r.counts.internal_excluded, 2);
});

test("admin-revenue : pagination, lignes multiples, liste interne, aucune adresse en clair dans la réponse", () => {
  const src = fs.readFileSync(path.join(root, "supabase/functions/admin-revenue/index.ts"), "utf8");
  assert.equal((src.match(/autoPagingToArray\(\{ limit: 10000 \}\)/g) || []).length, 2);
  assert.match(src, /import \{ computeMrr \} from "\.\/mrr\.ts"/);
  assert.match(src, /mrr_trial: mrrTrial/);
  assert.match(src, /s\.items\?\.data \?\? \[\]\)\.map/);
  assert.match(src, /data\.customer/);
  assert.match(src, /rpc\("admin_internal_emails"\)/);
  assert.match(src, /email: _email, \.\.\.rest/);
  assert.doesNotMatch(src, /subsRes\.data|invoicesRes\.data/);
});

test("migration 0085 : liste des adresses internes, admin seulement, lecture seule", () => {
  const sql = fs.readFileSync(path.join(root, "supabase/migrations/0085_admin_internal_emails.sql"), "utf8");
  assert.match(sql, /security definer/);
  assert.match(sql, /admin_is_admin\(\)/);
  assert.match(sql, /revoke all on function public\.admin_internal_emails\(\) from public, anon/);
  assert.match(sql, /grant execute on function public\.admin_internal_emails\(\) to authenticated/);
  assert.match(sql, /admin_internal_account\(u\.email, u\.role\)/);
  assert.doesNotMatch(sql, /\b(insert into|update public|delete from|drop table)\b/i);
});

test("carte « Chaque mois » : « avant remises » affiché à côté du MRR", () => {
  const js = fs.readFileSync(path.join(root, "admin-dashboard.js"), "utf8");
  assert.match(js, /delta-cap">' \+ "avant remises · abonnements en cours, Stripe"/);
});
