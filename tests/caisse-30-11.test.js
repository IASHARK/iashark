"use strict";
// CAISSE du 30/11/2026 (decision du fondateur) :
//  - semaine = PASS en paiement unique (Checkout mode payment), acces Pro 7 jours, aucun renouvellement ;
//  - mois = abonnement ; annuel retire de la vente ; aucun essai avec carte ;
//  - garantie de remboursement de 14 jours annoncee sous le bouton et sur la page Stripe ;
//  - resiliation en un clic (fonction cancel-subscription rapatriee dans le depot) ;
//  - un pass rembourse ou echu coupe l'acces, un rejeu du meme evenement ne double rien.
// Tout est teste SANS appel reseau et sans cle : les modules .ts purs sont importes tels quels, la base est une Map.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("node:url");

const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const imp = (f) => import(pathToFileURL(path.join(ROOT, f)).href);
const LOCALES = ["fr", "en", "es", "es-mx", "de", "it", "pt"];
const FN = "supabase/functions/";

// ------------------------------------------------------------------ session Stripe

test("session Stripe : la semaine part en PAIEMENT UNIQUE, le mois en abonnement, jamais d'essai, garantie sur la page", async () => {
  const { buildSessionParams, garantieMessage, GUARANTEE_DAYS } = await imp(FN + "create-checkout-session/checkout-params.ts");
  assert.equal(GUARANTEE_DAYS, 14);
  const base = { priceId: "price_x", userId: "u1", userEmail: "a@b.fr", customerId: null, returnBase: "https://iashark.com/fr", metadata: { plan: "pro", interval: "week" }, locale: "fr" };
  const week = buildSessionParams({ ...base, kind: "payment" });
  assert.equal(week.mode, "payment");
  assert.deepEqual(week.line_items, [{ price: "price_x", quantity: 1 }]);
  assert.equal(week.client_reference_id, "u1");
  assert.equal(week.customer_creation, "always", "un client Stripe est cree : recu et remboursement retrouvables");
  assert.deepEqual(week.invoice_creation, { enabled: true });
  assert.deepEqual(week.payment_intent_data, { metadata: base.metadata }, "metadata aussi sur le paiement (le remboursement les retrouve)");
  assert.ok(!("subscription_data" in week) && !("allow_promotion_codes" in week), "aucun reglage d'abonnement sur un paiement unique");
  assert.deepEqual(week.payment_method_types, ["card"], "carte (Apple Pay et Google Pay en font partie) : jamais Klarna, Pix, BLIK...");
  assert.match(week.success_url, /\/fr\/checkout-succes\.html\?session_id=\{CHECKOUT_SESSION_ID\}$/);
  assert.equal(week.cancel_url, "https://iashark.com/fr/checkout-annule.html");

  const month = buildSessionParams({ ...base, kind: "subscription", metadata: { plan: "pro", interval: "month" }, allowPromotionCodes: true });
  assert.equal(month.mode, "subscription");
  assert.deepEqual(month.subscription_data, { metadata: { plan: "pro", interval: "month" } });
  assert.equal(month.allow_promotion_codes, true);
  for (const p of [week, month]) {
    const txt = JSON.stringify(p);
    assert.doesNotMatch(txt, /trial/i, "aucun essai gratuit");
    assert.doesNotMatch(txt, /payment_method_collection/, "plus d'essai : aucune collecte de carte sans paiement");
    assert.match(p.custom_text.submit.message, /14 jours/, "garantie annoncee juste au-dessus du bouton Stripe");
  }
  // Client Stripe deja connu : reutilise, jamais un second client ni un e-mail libre.
  const known = buildSessionParams({ ...base, kind: "payment", customerId: "cus_1" });
  assert.equal(known.customer, "cus_1");
  assert.ok(!("customer_email" in known) && !("customer_creation" in known));
  // Garantie : texte dans chaque langue, sans promesse de gain.
  for (const l of LOCALES) {
    const m = garantieMessage(l);
    assert.match(m, /14/, l);
    assert.match(m, /contact@iashark\.com/, l + " : comment demander le remboursement");
    assert.doesNotMatch(m, /gain|win|ganar|Gewinn|vincit|ganh/i, l);
  }
  assert.equal(garantieMessage("xx"), garantieMessage("fr"), "langue inconnue = francais");
});

test("essai supprime : trialDays vaut toujours 0, meme avec le secret TRIAL_DAYS ; plus aucun parametre d'essai dans la fonction", async () => {
  const t = await imp(FN + "create-checkout-session/trial.ts");
  assert.equal(t.trialDays(() => undefined), 0);
  assert.equal(t.trialDays((k) => (k === "TRIAL_DAYS" ? "7" : undefined)), 0, "le secret ne rouvre plus l'essai");
  assert.equal(t.trialDays((k) => (k === "TRIAL_DAYS" ? "30" : undefined)), 0);
  assert.deepEqual(t.TRIAL_INTERVALS, []);
  assert.equal(t.trialAllowedForInterval("month"), false);
  assert.deepEqual({ ...t.trialDecision({ days: 7, interval: "month", priorSubscriptionCount: 0, stripeHasHistory: false }) }, { trial: false, reason: "interval_not_eligible" });
  const idx = read(FN + "create-checkout-session/index.ts");
  assert.doesNotMatch(idx.replace(/\/\/.*$/gm, ""), /trial_period_days|trialSessionParams|trialForAccount|ESSAI_STRIPE|payment_method_collection/);
  assert.match(idx, /trial_days: trialDays\(getEnv\), trial_intervals: TRIAL_INTERVALS/, "la reponse de disponibilite dit 0 jour d'essai (trialDays vaut 0, TRIAL_INTERVALS vide)");
});

test("une duree fermee n'est jamais vendable meme avec un secret ; la semaine exige son Price one_time (secret _WEEK_ONCE)", async () => {
  const pricing = await imp(FN + "create-checkout-session/pricing.ts");
  const env = (o) => (k) => o[k];
  // Ancien piege : un secret pour une duree fermee la rendait vendable.
  assert.equal(pricing.resolvePriceId(env({ STRIPE_PRICE_ID_FR_YEAR: "price_old_year" }), undefined, "year").ok, false);
  assert.equal(pricing.resolvePriceId(env({ STRIPE_PRICE_ID_GB_WEEK_ONCE: "price_gb_week" }), "gb", "week").ok, false, "GB : semaine fermee");
  // L'ancien secret recurrent de la semaine n'ouvre plus rien : seul ..._WEEK_ONCE compte.
  assert.equal(pricing.resolvePriceId(env({ STRIPE_PRICE_ID_FR_WEEK: "price_recurring_week" }), undefined, "week").ok, false);
  const r = pricing.resolvePriceId(env({ STRIPE_PRICE_ID_FR_WEEK_ONCE: "price_once" }), undefined, "week");
  assert.deepEqual([r.ok, r.priceId, r.mode, r.unitAmount, r.currency], [true, "price_once", "payment", 499, "EUR"]);
  assert.equal(pricing.availability(env({ STRIPE_PRICE_ID_FR_WEEK_ONCE: "p" }), undefined).week, true);
  assert.equal(pricing.availability(env({}), undefined).week, false, "tant que le Price n'existe pas, la semaine reste masquee (le mois marche)");
  // Le Price relu chez Stripe : one_time exige pour la semaine, recurrent refuse.
  const exp = { currency: "EUR", unitAmount: 499, interval: "week", mode: "payment" };
  assert.equal(pricing.priceMatches({ active: true, type: "one_time", currency: "eur", unit_amount: 499, tax_behavior: "inclusive", recurring: null }, exp), true);
  assert.equal(pricing.priceMatches({ active: true, type: "recurring", currency: "eur", unit_amount: 499, tax_behavior: "inclusive", recurring: { interval: "week", interval_count: 1 } }, exp), false);
});

// ------------------------------------------------------------------ pass semaine : ouverture, rejeu, remboursement, fin

const NOW = Date.UTC(2026, 11, 1, 10, 0, 0);
const session = (over = {}) => ({ id: "cs_1", mode: "payment", payment_status: "paid", payment_intent: "pi_1", client_reference_id: "u1", metadata: { plan: "pro", interval: "week", market: "fr" }, ...over });

test("pass semaine : une session PAYEE de l'offre Pro semaine donne 7 jours, rien d'autre", async () => {
  const P = await imp(FN + "_shared/pass-semaine.ts");
  const row = P.passRowFromSession(session(), "u1", "price_once", NOW);
  assert.deepEqual({ ...row }, {
    stripe_subscription_id: "pi_1", user_id: "u1", status: "active", price_id: "price_once",
    current_period_end: new Date(NOW + 7 * 86400000).toISOString(), cancel_at_period_end: true,
    billing_interval: "week", billing_interval_count: 1, market: "fr"
  });
  assert.equal(P.PASS_DAYS, 7);
  // Jamais : paiement non regle, mode abonnement, autre duree, autre offre, sans PaymentIntent, sans compte.
  assert.equal(P.passRowFromSession(session({ payment_status: "unpaid" }), "u1", null, NOW), null);
  assert.equal(P.passRowFromSession(session({ mode: "subscription" }), "u1", null, NOW), null);
  assert.equal(P.passRowFromSession(session({ metadata: { plan: "pro", interval: "month" } }), "u1", null, NOW), null);
  assert.equal(P.passRowFromSession(session({ metadata: { plan: "autre", interval: "week" } }), "u1", null, NOW), null);
  assert.equal(P.passRowFromSession(session({ payment_intent: null }), "u1", null, NOW), null);
  assert.equal(P.passRowFromSession(session(), "", null, NOW), null);
  // PaymentIntent developpe (objet) accepte ; marche inconnu = NULL (la colonne a une contrainte).
  assert.equal(P.passRowFromSession(session({ payment_intent: { id: "pi_obj" }, metadata: { plan: "pro", interval: "week", market: "zz" } }), "u1", null, NOW).stripe_subscription_id, "pi_obj");
  assert.equal(P.passRowFromSession(session({ metadata: { plan: "pro", interval: "week", market: "zz" } }), "u1", null, NOW).market, null);
});

test("pass semaine : jamais confondu avec un abonnement, en cours seulement tant que la fin n'est pas passee", async () => {
  const P = await imp(FN + "_shared/pass-semaine.ts");
  assert.equal(P.isPassId("pi_123"), true);
  assert.equal(P.isPassId("sub_123"), false, "un vrai abonnement n'est pas un pass");
  assert.equal(P.isPassId(""), false);
  const run = (over) => P.passIsRunning({ stripe_subscription_id: "pi_1", status: "active", current_period_end: new Date(NOW + 3600000).toISOString(), ...over }, NOW);
  assert.equal(run({}), true);
  assert.equal(run({ current_period_end: new Date(NOW - 1).toISOString() }), false, "fin passee");
  assert.equal(run({ status: "canceled" }), false, "rembourse ou echu");
  assert.equal(run({ stripe_subscription_id: "sub_1" }), false, "un abonnement n'est pas un pass");
  assert.equal(run({ current_period_end: null }), false);
});

// Mini base : la meme logique que le webhook (upsert par PaymentIntent) et que sync-subscription (insert si absent).
function makeDb() {
  const subs = new Map();
  return {
    subs,
    upsert(row) { subs.set(row.stripe_subscription_id, { ...(subs.get(row.stripe_subscription_id) || {}), ...row }); },
    insertIfAbsent(row) { if (!subs.has(row.stripe_subscription_id)) subs.set(row.stripe_subscription_id, { ...row }); }
  };
}

test("pass semaine : le meme paiement recu deux fois (webhook rejoue, puis retour de paiement) ecrit UNE ligne et ne prolonge pas l'acces", async () => {
  const P = await imp(FN + "_shared/pass-semaine.ts");
  const db = makeDb();
  const premier = P.passRowFromSession(session(), "u1", "price_once", NOW);
  db.upsert(premier);
  // Rejeu du webhook 2 h plus tard : meme PaymentIntent, meme ligne (la cle d'idempotence de billing_events fait deja le tri en amont).
  db.upsert({ ...P.passRowFromSession(session(), "u1", "price_once", NOW + 2 * 3600000), current_period_end: premier.current_period_end });
  // sync-subscription (retour de paiement) : insere seulement si la ligne n'existe pas.
  db.insertIfAbsent(P.passRowFromSession(session(), "u1", "price_once", NOW + 5 * 3600000));
  assert.equal(db.subs.size, 1, "une seule ligne pour un seul paiement");
  assert.equal(db.subs.get("pi_1").current_period_end, new Date(NOW + 7 * 86400000).toISOString(), "date de fin posee une fois, jamais prolongee");
  // Deux paiements distincts = deux lignes (jamais confondus).
  db.upsert(P.passRowFromSession(session({ id: "cs_2", payment_intent: "pi_2" }), "u1", "price_once", NOW + 8 * 86400000));
  assert.equal(db.subs.size, 2);
});

test("retour de paiement : pass rembourse ou expire puis page rechargee = le compte reste gratuit", async () => {
  const P = await imp(FN + "_shared/pass-semaine.ts");
  const ligne = (over) => ({ stripe_subscription_id: "pi_1", status: "active", current_period_end: new Date(NOW + 3 * 86400000).toISOString(), ...over });
  assert.equal(P.passDoitDonnerPro(null, NOW), true, "paiement tout juste enregistre : Pro");
  assert.equal(P.passDoitDonnerPro(ligne({}), NOW), true, "pass en cours, page rechargee : Pro garde");
  assert.equal(P.passDoitDonnerPro(ligne({ status: "canceled" }), NOW), false, "rembourse ou conteste puis page rechargee : reste gratuit");
  assert.equal(P.passDoitDonnerPro(ligne({ current_period_end: new Date(NOW - 1000).toISOString() }), NOW), false, "pass expire puis page rechargee : reste gratuit");
  assert.equal(P.passDoitDonnerPro(ligne({ status: "canceled", current_period_end: new Date(NOW - 1000).toISOString() }), NOW), false);
  const sync = read(FN + "sync-subscription/index.ts");
  assert.match(sync, /const donnerPro = passDoitDonnerPro\(deja, Date\.now\(\)\);\s*if \(donnerPro\) \{[\s\S]*?update\(\{ plan: "pro" \}\)/, "le Pro n'est redonne que si le pass court encore");
  assert.match(sync, /select\("stripe_subscription_id,status,current_period_end"\)/, "etat et fin du pass relus");
});

test("2e pass paye en double : refuse (session courte, remboursement par le webhook, migration sans coupure d'un pass vivant)", async () => {
  const P = await imp(FN + "_shared/pass-semaine.ts");
  const run = (id, fin) => ({ stripe_subscription_id: id, status: "active", current_period_end: new Date(fin).toISOString() });
  assert.equal(P.autrePassEnCours([run("pi_1", NOW + 86400000)], "pi_2", NOW), true, "un autre pass court : le nouveau est un doublon");
  assert.equal(P.autrePassEnCours([run("pi_1", NOW + 86400000)], "pi_1", NOW), false, "le meme paiement rejoue n'est pas un doublon");
  assert.equal(P.autrePassEnCours([run("pi_1", NOW - 1)], "pi_2", NOW), false, "ancien pass termine : nouvel achat normal");
  assert.equal(P.autrePassEnCours([run("sub_1", NOW + 86400000)], "pi_2", NOW), false, "un abonnement n'est pas un pass");
  assert.equal(P.autrePassEnCours([], "pi_2", NOW), false);
  const { buildSessionParams, } = await imp(FN + "create-checkout-session/checkout-params.ts");
  const base = { priceId: "price_x", userId: "u1", userEmail: "a@b.fr", customerId: null, returnBase: "https://iashark.com/fr", metadata: { plan: "pro", interval: "week" }, locale: "fr", nowSec: 1000 };
  assert.equal(buildSessionParams({ ...base, kind: "payment" }).expires_at, 1000 + 1800, "page de paiement du pass : 30 minutes");
  assert.ok(!("expires_at" in buildSessionParams({ ...base, kind: "subscription" })), "l'abonnement n'est pas concerne");
  assert.match(read(FN + "create-checkout-session/index.ts"), /nowSec: Math\.floor\(Date\.now\(\) \/ 1000\)/);
  const hook = read(FN + "stripe-webhook/index.ts");
  assert.match(hook, /autrePassEnCours\(existants, row\.stripe_subscription_id, Date\.now\(\)\)[\s\S]*?stripe\.refunds\.create\(\{ payment_intent: row\.stripe_subscription_id[\s\S]*?idempotencyKey: "refund-pass-double-"/);
  const sql = read("supabase/migrations/0079_pass_semaine.sql");
  assert.match(sql, /s3\.current_period_end >= now\(\)/, "jamais repasse en gratuit avec un autre pass en cours");
});

test("webhook : ouvre le pass sur un paiement unique, ferme l'acces au remboursement total, ne coupe jamais un pass en cours", () => {
  const src = read(FN + "stripe-webhook/index.ts");
  assert.match(src, /case "checkout\.session\.completed":\s*case "checkout\.session\.async_payment_succeeded":/);
  assert.match(src, /if \(session\.mode === "payment"\) \{[\s\S]*?await applyPass\(session, userId\);[\s\S]*?break;/);
  // Idempotence : upsert par PaymentIntent ; plan seulement s'il etait « free » (jamais un administrateur ni un proche « famille »).
  assert.match(src, /\.upsert\(row, \{ onConflict: "stripe_subscription_id" \}\)/);
  assert.match(src, /else if \(me\.plan === "free"\)/);
  // Remboursement total : fin du pass ; remboursement partiel : acces garde.
  assert.match(src, /if \(piId && \(isDispute \|\| charge\.refunded === true\)\) await endPassOnRefund\(piId\);/);
  assert.match(src, /\.update\(\{ plan: "free" \}\)\.eq\("id", uid\)\.eq\("plan", "pro"\)\.neq\("role", "admin"\)/);
  // Un ancien abonnement qui s'arrete ne retire pas le Pro d'un pass en cours.
  assert.match(src, /passEnCours \|\| \(!unpaidAfterTrial\(sub, status\) && grantsProAccess\(status, periodEnd, billing\.billing_interval\)\)/);
  // La signature reste verifiee avant tout (rien de ce lot ne la contourne) et le doublon d'evenement reste ecarte.
  assert.match(src, /constructEventAsync\(rawBody, signature, STRIPE_WEBHOOK_SECRET\)/);
  assert.match(src, /dedupeError\.code === "23505"/);
  const sync = read(FN + "sync-subscription/index.ts");
  assert.match(sync, /session\.mode === "payment"/);
  assert.match(sync, /passEnCours \|\| grantsProAccess\(status, periodEnd, billing\.billing_interval\)/);
  assert.match(sync, /if \(!deja\)/, "sync-subscription ne reecrit pas un pass deja ouvert par le webhook");
});

test("migration 0079 : le pass echu est clos par une tache planifiee, sans toucher aux vrais abonnements ni aux Pro accordes a la main", () => {
  const sql = read("supabase/migrations/0079_pass_semaine.sql");
  assert.match(sql, /create or replace function public\.expire_week_passes\(\)/);
  assert.match(sql, /security definer\s+set search_path = public/);
  assert.match(sql, /not like 'sub\\_%' escape '\\'/, "seulement les lignes pi_... (jamais sub_...)");
  assert.match(sql, /billing_interval = 'week'/);
  assert.match(sql, /s\.current_period_end < now\(\)/);
  assert.match(sql, /where u\.id in \(select user_id from fini\)/, "seuls les comptes dont un pass vient de finir peuvent repasser en free");
  assert.match(sql, /u\.role is distinct from 'admin'/);
  assert.match(sql, /s2\.status in \('active', 'trialing', 'past_due'\)/, "jamais coupe avec un abonnement vivant");
  assert.match(sql, /revoke all on function public\.expire_week_passes\(\) from public, anon, authenticated;/);
  assert.match(sql, /cron\.schedule\(\s*'expire-week-passes',\s*'\*\/10 \* \* \* \*'/);
  assert.doesNotMatch(sql, /drop table|delete from|truncate/i, "aucune suppression de donnees");
});

// ------------------------------------------------------------------ resiliation en un clic

test("cancel-subscription rapatrie dans le depot : un seul abonnement vivant, jamais un pass, identite par le jeton, confirmation par e-mail", () => {
  const src = read(FN + "cancel-subscription/index.ts");
  assert.match(src, /import \{ sendCancellation \} from "\.\/confirmation\.ts";/);
  assert.match(src, /const \{ data: userData, error: userError \} = await sb\.auth\.getUser\(\);/, "identite verifiee cote serveur");
  assert.match(src, /\.eq\("user_id", userData\.user\.id\)/, "on ne resilie que SON abonnement");
  assert.match(src, /\.like\("stripe_subscription_id", "sub_%"\)/, "un pass (pi_...) n'est jamais envoye a Stripe comme abonnement");
  assert.match(src, /code: "one_time_pass"/);
  assert.match(src, /cancel_at_period_end: !undo/, "fin a l'echeance, jamais de remboursement ni de coupure immediate");
  assert.match(src, /PAYMENT_PROVIDER !== "stripe"/);
  assert.doesNotMatch(src, /sk_(live|test)_[A-Za-z0-9]+/, "aucune cle dans le code");
  // Le bouton de Mon compte appelle la fonction : un clic + une confirmation, plus de portail.
  const acc = read("account-page.js");
  assert.match(acc, /\/functions\/v1\/cancel-subscription/);
  assert.match(acc, /window\.confirm\(tr\('compte_page\.cancel_confirm'/);
  assert.match(acc, /\$\('resilier'\)\.addEventListener\('click', function \(\) \{ resilier\(\$\('resilier'\)\); \}\)/);
  assert.match(acc, /if \(j\.email_sent\) m \+= /, "l'e-mail n'est annonce que s'il est vraiment parti");
  for (const l of LOCALES) {
    const d = JSON.parse(read("i18n/dict/" + l + ".json")).compte_page;
    for (const k of ["cancel_confirm", "cancel_working", "cancel_done", "cancel_done_nodate", "cancel_mail_sent", "cancel_pass", "cancel_error"]) assert.ok(typeof d[k] === "string" && d[k].trim(), l + " compte_page." + k);
    assert.match(d.cancel_done, /\{date\}/, l);
  }
});

test("cancel-subscription : e-mail de confirmation (L215-1-1) fidele a la version deployee, jamais de date inventee", async () => {
  const C = await imp(FN + "cancel-subscription/confirmation.ts");
  const req = "2026-12-01T10:00:00.000Z", ends = "2026-12-29T10:00:00.000Z";
  assert.equal(C.renderCancellation({ email: "a@b.fr", market: "fr", locale: "fr", requestedAt: req, endsAt: null, trial: false }, "https://iashark.com"), null, "sans date de fin : rien n'est envoye");
  const mail = C.renderCancellation({ email: "a@b.fr", market: "fr", locale: "fr", requestedAt: req, endsAt: ends, trial: false }, "https://iashark.com");
  assert.equal(mail.locale, "fr");
  assert.match(mail.text, /Aucun nouveau prélèvement ne sera fait/);
  assert.match(mail.text, /mardi 29 décembre 2026/);
  assert.match(mail.text, /L215-1-1/, "mention du droit francais pour le marche francais");
  assert.match(mail.link, /^https:\/\/iashark\.com\/fr\/compte\.html#abonnement$/);
  const us = C.renderCancellation({ email: "a@b.com", market: "us", locale: "en", requestedAt: req, endsAt: ends, trial: false }, "https://iashark.com");
  assert.doesNotMatch(us.text, /L215-1-1/, "pas de texte de loi francaise hors marche francais");
  assert.equal(C.localeFor({ locale: "es", market: "mx" }), "es-mx");
  assert.equal(C.idempotencyKey("sub_1", "2026-12-01T10:00:59Z"), C.idempotencyKey("sub_1", "2026-12-01T10:00:01Z"), "un double clic = un seul e-mail");
  // Envoi : Resend absent = pas d'e-mail et la reponse le dit ; envoi reussi = une requete avec cle d'idempotence.
  const log = { info() {}, warn() {}, error() {} };
  const input = { subscriptionId: "sub_1", email: "a@b.fr", market: "fr", locale: "fr", requestedAt: req, endsAt: ends, trial: false };
  const none = await C.sendCancellation({ env: () => undefined, fetch: async () => { throw new Error("pas de reseau"); }, log }, input);
  assert.deepEqual({ ...none }, { sent: false, reason: "email_not_configured" });
  const calls = [];
  const ok = await C.sendCancellation({ env: (k) => ({ RESEND_API_KEY: "re_test", EMAIL_FROM: "IASHARK <x@iashark.com>" }[k]), fetch: async (u, init) => { calls.push([u, init]); return { ok: true }; }, log }, input);
  assert.equal(ok.sent, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][1].headers["Idempotency-Key"], C.idempotencyKey("sub_1", req));
  const ko = await C.sendCancellation({ env: (k) => ({ RESEND_API_KEY: "re_test", EMAIL_FROM: "x" }[k]), fetch: async () => ({ ok: false, status: 500 }), log }, input);
  assert.deepEqual({ ...ko }, { sent: false, reason: "send_failed" });
});

// ------------------------------------------------------------------ page Pro, caisse, Lolly

test("page Pro et caisse : une seule offre, garantie sous le bouton, plus d'essai, annuel absent", () => {
  const pro = read("pro.html");
  assert.doesNotMatch(pro.replace(/<!--[\s\S]*?-->/g, ""), /lolly|po-carte|Pro offert/i, "l'offre Lolly n'est plus sur la page Pro");
  assert.match(read("lolly.html"), /id="pro-offert"/, "...elle vit sur la page Lolly");
  const OP = require("../lib/offre-pro.js");
  assert.equal(OP.OUVERT.essai, false);
  const MC = (() => { const w = {}; new Function("window", read("lib/market-config.js"))(w); return w.IasharkMarketConfig; })();
  for (const dir of ["fr", "mx"]) {
    const m = MC.build(dir);
    const ivs = OP.plans(m, { intervals: { week: true, month: true, year: true } }).map((p) => p.interval);
    assert.deepEqual(ivs, ["week", "month"], dir + " : plus d'annuel meme si le serveur l'annoncait");
  }
  const plans = [{ interval: "week", amount: 4.99, text: "4,99 €", open: true }, { interval: "month", amount: 14.99, text: "14,99 €", open: true }];
  for (const [mode, iv] of [["vitrine", "week"], ["vitrine", "month"], ["paiement", "week"], ["paiement", "month"]]) {
    const h = OP.html({ mode, contexte: "general", plans, choisi: iv, jours: 0, connecte: true, uid: "t" + mode + iv });
    assert.match(h, /data-op-remboursement>Remboursé sur simple demande pendant 14 jours\.<\/p>/, mode + "/" + iv);
    assert.doesNotMatch(h, /d’essai|jours gratuits|Essayer|offerts/, mode + "/" + iv + " : plus d'essai");
  }
  // Le prix de la semaine dit « pour 7 jours », jamais « / semaine » (ce n'est plus un abonnement).
  const w = OP.html({ mode: "vitrine", contexte: "general", plans, choisi: "week", jours: 0, connecte: false, uid: "w" });
  assert.match(w, /<b>4,99 €<\/b><span>pour 7 jours<\/span>/);
  // Apple Pay et Google Pay : la page de paiement est hebergee par Stripe (aucun domaine a declarer) ; carte seulement cote serveur.
  assert.match(read(FN + "create-checkout-session/checkout-params.ts"), /payment_method_types: \["card" as const\]/);
});

test("page Lolly : plus d'appel anonyme a pro_offert_clic_preparer (401 de l'audit), le parcours connecte reste identique", () => {
  const js = read("lib/lolly-page.js");
  const relire = js.slice(js.indexOf("function relireClic()"), js.indexOf("function brancherClic()"));
  assert.match(relire, /if \(!connecte \|\| !app \|\| !app\.supabase \|\| clicFait\(clic\)\) return Promise\.resolve\(\);/, "aucun appel sans compte connecte");
  assert.match(js, /connecte = !!\(ctx && ctx\.session\);/);
  // Les deux autres appels sont deja derriere une session (charger() sort avant si pas de compte ; « J'ai deja clique » n'existe que connecte).
  const charger = js.slice(js.indexOf("function charger()"), js.indexOf("function init()"));
  assert.ok(charger.indexOf("if (!ctx || !ctx.session)") < charger.indexOf('rpc("pro_offert_clic_preparer")'));
});

test("secrets : aucune cle Stripe, aucun secret ecrit dans les fichiers de ce lot", () => {
  const files = [FN + "create-checkout-session/index.ts", FN + "create-checkout-session/checkout-params.ts", FN + "create-checkout-session/pricing.ts", FN + "stripe-webhook/index.ts",
    FN + "sync-subscription/index.ts", FN + "cancel-subscription/index.ts", FN + "cancel-subscription/confirmation.ts", FN + "_shared/pass-semaine.ts",
    "supabase/migrations/0079_pass_semaine.sql", "lib/offre-pro.js", "account-page.js", "config/markets.json"];
  for (const f of files) assert.doesNotMatch(read(f), /\b(sk|rk|pk|whsec)_(live|test)_[A-Za-z0-9]{8,}|re_[A-Za-z0-9]{20,}/, f);
});

// ------------------------------------------------------------------ plus d'essai ni de « par semaine » dans les textes

test("textes : page match et page d'annulation disent « pour 7 jours » (plus d'essai, plus de « par semaine »), dans les 7 langues", () => {
  for (const l of LOCALES) {
    const d = JSON.parse(read("i18n/dict/" + l + ".json"));
    const appel = d.match_v4.appel_pro, from = d.checkout_pages.cancel_from;
    assert.doesNotMatch(appel, /essai|trial|prueba|testen|prova|teste|Test/i, l + " : appel_pro sans essai");
    assert.match(appel, /7/, l);
    assert.match(from, /\{price\}/, l);
    assert.match(from, /7/, l + " : cancel_from en 7 jours");
    assert.doesNotMatch(from, /semaine|week|semana|Woche|settimana/i, l + " : plus de « par semaine »");
  }
  assert.doesNotMatch(read("match-page.js"), /7 jours d’essai/);
  for (const f of ["checkout-annule.html", "fr/checkout-annule.html", "en/checkout-annule.html", "es/checkout-annule.html", "gb/checkout-annule.html", "mx/checkout-annule.html", "pt/checkout-annule.html", "za/checkout-annule.html"]) {
    assert.doesNotMatch(read(f), /À partir de \{price\} par semaine/, f);
  }
});

test("e-mails de cycle de vie : TRIAL_DAYS vaut 0 par defaut (et meme avec un secret) ; les prix annoncent « pour 7 jours » et un mois resiliable", async () => {
  const H = await imp(FN + "send-lifecycle-emails/handler.ts");
  assert.equal(H.TRIAL_DAYS_DEFAULT, 0);
  assert.equal(H.trialDaysFromEnv(() => undefined), 0, "secret absent : aucun essai annonce");
  assert.equal(H.trialDaysFromEnv((k) => (k === "TRIAL_DAYS" ? "7" : undefined)), 0, "un secret laisse en ligne ne rouvre pas l'essai");
  for (const l of LOCALES) {
    const txt = read("emails/lifecycle/copy." + l + ".json");
    const prix = JSON.parse(txt);
    assert.doesNotMatch(txt, /proWeekPrice\}\} (par semaine|per week|a la semana|a settimana|pro Woche|por semana)/, l + " : la semaine n'est plus un abonnement");
    assert.doesNotMatch(txt, /proYearPrice/, l + " : annuel retire de la vente");
    assert.ok(prix && txt.includes("{{proWeekPrice}} "), l);
  }
});

test("CGV (9 versions + copies publiques) : plus d'exemple « du mois a l'annee », ni emoji, ni calculateur de mise ; remboursement d'un mois = resiliation a la main", () => {
  const dirs = ["de", "en", "es", "fr", "gb", "it", "mx", "pt", "za"];
  for (const d of dirs) {
    const h = read("legal/" + d + "/cgv.html");
    assert.doesNotMatch(h, /⚠/, d + " : aucun emoji");
    assert.doesNotMatch(h, /calculateur de mise|stake calculator|calculadora de apuesta|calculadora de aposta|Einsatzrechner|calcolatore di puntata/i, d);
    assert.doesNotMatch(h, /par exemple du mois|par exemple de l'année|zum Beispiel von (monatlich|jährlich)|por ejemplo, de (mensual|anual)|ad esempio da (mensile|annuale)|por exemplo, de (mensal|anual)/i, d + " : exemple annuel retire");
    assert.match(h, /à la main|by hand|a mano|von Hand|à mão/, d + " : procedure manuelle de resiliation en cas de remboursement d'un mois");
  }
  for (const f of ["cgv.html", "fr/cgv.html", "en/cgv.html", "es/cgv.html", "gb/cgv.html", "mx/cgv.html", "pt/cgv.html", "za/cgv.html"]) {
    const h = read(f);
    assert.doesNotMatch(h, /⚠|calculateur de mise|stake calculator/, f);
    assert.match(h, /à la main|by hand|a mano|à mão/, f);
  }
});

test("carte « Pro offert » : le nom Lolly Bet est ecrit en lettres a cote du logo (jamais « Inscris-toi chez » + logo seul)", () => {
  const src = read("match-page.js");
  assert.match(src, /function carteProOffert\(\)\{[\s\S]*?<span class="po-nom">\$\{esc\(BK_NOMS\[bk\]\)\}<\/span>/);
  assert.equal(JSON.stringify({ lolly: "Lolly Bet" }), JSON.stringify({ lolly: (src.match(/const BK_NOMS=\{[^}]*'lolly':'([^']+)'/) || [])[1] }), "le nom lisible existe");
});

test("partenaires et accueil : plus d'« essai gratuit » (regles, conditions), « Compte gratuit » a la place de « Essayer gratuitement »", () => {
  const essai = /essai gratuit|free trial|prueba gratuita|kostenlosen Testphase|prova gratuita|teste gratuito/i;
  for (const l of ["fr", "en", "es", "es-mx", "de", "it", "pt"]) {
    const d = JSON.parse(read("i18n/parts/partenaires." + l + ".json"));
    const aff = d.affiliation;
    assert.doesNotMatch(aff.rule_2, essai, l + " rule_2");
    assert.doesNotMatch(aff.terms.a2_p1, essai, l + " a2_p1");
    const home = JSON.parse(read("i18n/dict/" + l + ".json")).home_app.hero_price_line;
    assert.doesNotMatch(home, /essayer|try it|pru[eé]balo|testen|provalo|experimenta/i, l + " : l'accueil n'invite plus a « essayer »");
    assert.match(home, /\{price\}/, l);
  }
  for (const f of ["partenaires.html", "partenaires-conditions.html", "fr/partenaires.html", "fr/partenaires-conditions.html"]) assert.doesNotMatch(read(f), /essai gratuit/i, f);
  for (const f of ["index.html", "fr/index.html"]) assert.doesNotMatch(read(f), /Essayer gratuitement/, f);
});
