"use strict";
// Deux formules mensuelles (Pronos, Pronos + Combines) - decision du proprietaire du 06/12/2026 (ancienne offre
// en 3 durees du 16/09/2026 abandonnee) : prix valides par marche, annuel NON ouvert en
// Afrique du Sud au lancement, duree par defaut Mois, equivalent mensuel et
// economie calcules, aucun repli vers un autre prix / une autre devise, aucune
// reference a l'ancienne offre Edge. Source unique des prix : config/markets.json.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("node:url");

const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const MARKETS = JSON.parse(read("config/markets.json"));
const MARKET_KEYS = Object.keys(MARKETS).filter((k) => k.charAt(0) !== "_");
// 06/12/2026 : deux formules mensuelles, memes montants partout (pronos = le pari de chaque match ; month = Pronos + Combines).
const INTERVALS = ["pronos", "month"];
const LOCALES = ["fr", "en", "es", "es-mx", "de", "it", "pt"];
// Prix TTC valides par le proprietaire (null = duree non vendue dans ce marche).
const EXPECTED = {
  fr: { currency: "EUR", pronos: 6.95, month: 9.95 },
  gb: { currency: "GBP", pronos: 6.95, month: 9.95 },
  mx: { currency: "MXN", pronos: 139, month: 199 },
  za: { currency: "ZAR", pronos: 139, month: 199 },
  us: { currency: "USD", pronos: 6.95, month: 9.95 }
};
const USD_SWITCHED = MARKETS._dirs.en.market === "us";
const norm = (s) => String(s).replace(/[  ]/g, " ");

function loadMarketLib() {
  const sandbox = {};
  new Function("window", read("lib/market-config.js"))(sandbox);
  return sandbox.IasharkMarketConfig;
}
const lib = loadMarketLib();

test("config : une seule offre payante (pro), prix valides par marche et par duree, ZA sans annuel", () => {
  assert.deepEqual(MARKETS._planKeys, ["free", "pro"]);
  assert.deepEqual(MARKETS._proIntervals, INTERVALS);
  assert.equal(MARKETS._proDefaultInterval, "month");
  assert.deepEqual(MARKET_KEYS.slice().sort(), ["fr", "gb", "mx", "us", "za"]);
  for (const k of MARKET_KEYS) {
    const m = MARKETS[k];
    assert.equal(m.currency, EXPECTED[k].currency, k);
    assert.deepEqual(Object.keys(m.prices).sort(), ["free", "pro"], k + " : cles de prix");
    const sold = INTERVALS.filter((iv) => EXPECTED[k][iv] != null);
    for (const iv of INTERVALS) {
      if (EXPECTED[k][iv] == null) assert.ok(m.prices.pro[iv] == null, k + "." + iv + " : non vendu");
      else assert.equal(m.prices.pro[iv].amount, EXPECTED[k][iv], k + "." + iv);
    }
    // Un secret Stripe par duree VENDUE, jamais pour une duree non vendue.
    assert.deepEqual(Object.keys(m.stripeEnvKeys).sort(), sold.slice().sort(), k + " : secrets Stripe");
    for (const iv of sold) assert.equal(m.stripeEnvKeys[iv], "STRIPE_PRICE_ID_" + k.toUpperCase() + "_" + (iv === "pronos" ? "PRONOS" : "COMBINES"));
    assert.ok(!("stripeEnvKey" in m), k + " : ancien secret unique retire");
    // Ids de Price Stripe de la configuration (facultatifs, dernier recours de
    // create-checkout-session) : jamais pour une duree non vendue.
    for (const iv of Object.keys(m.stripePriceIds || {})) {
      assert.ok(sold.includes(iv), k + "." + iv + " : id de Price pour une duree non vendue");
      assert.match(m.stripePriceIds[iv], /^price_[A-Za-z0-9]+$/, k + "." + iv);
    }
  }
  // Ni semaine ni annee en vente ; l'ancien secret STRIPE_PRICE_ID (ancien prix 14,99) n'est plus lu.
  for (const k of MARKET_KEYS) { assert.equal(MARKETS[k].stripeEnvKeyLegacyMonth, null, k); assert.ok(!MARKETS[k].prices.pro.week && !MARKETS[k].prices.pro.year, k + " : ni semaine ni annee"); }
  assert.deepEqual(MARKETS.fr.stripePriceIds, { pronos: "price_1UjgrhCz0CerLuxw7qmh4Dc6", month: "price_1UjgseCz0CerLuxwNVmNSdRy" });
  assert.doesNotMatch(read("config/markets.json"), /\bedge\b|annual_edge/i, "aucune reference a l'offre Edge");
});

test("table des prix de create-checkout-session synchronisee avec config/markets.json (durees vendues seulement)", () => {
  const builder = require(path.join(ROOT, "scripts/build-locales.js"));
  const table = builder.checkoutPriceTable();
  for (const k of MARKET_KEYS) {
    assert.equal(table[k].currency, MARKETS[k].currency);
    for (const iv of INTERVALS) {
      if (EXPECTED[k][iv] == null) { assert.ok(!(iv in table[k].intervals), k + "." + iv + " absent de la table"); continue; }
      assert.equal(table[k].intervals[iv].unitAmount, Math.round(EXPECTED[k][iv] * 100), k + "." + iv);
      assert.equal(table[k].intervals[iv].envKey, MARKETS[k].stripeEnvKeys[iv]);
    }
  }
  const generated = read("supabase/functions/create-checkout-session/prices.generated.ts");
  assert.ok(generated.includes(JSON.stringify(table, null, 2)), "prices.generated.ts perime : relancer node scripts/build-locales.js");
});

test("market-config : alias pro = Pronos + Combines, cles pro.pronos / pro.month, plus de semaine ni d'annee", () => {
  for (const k of MARKET_KEYS) {
    const prices = MARKETS[k].prices;
    assert.equal(lib.proAmount(prices, "month"), EXPECTED[k].month, k);
    assert.equal(lib.proAmount(prices, "pronos"), EXPECTED[k].pronos, k);
    assert.equal(lib.priceFor(prices, "pro"), EXPECTED[k].month, k + " : alias pro = Pronos + Combines");
    assert.equal(lib.priceFor(prices, "pro.pronos"), EXPECTED[k].pronos, k);
    assert.equal(lib.priceFor(prices, "pro_month"), EXPECTED[k].month, k);
    assert.equal(lib.priceFor(prices, "pro.week"), null, k + " : semaine retiree");
    assert.equal(lib.priceFor(prices, "pro.year"), null, k + " : annee retiree");
    const offer = lib.proOffer(prices, MARKETS[k].currency, MARKETS[k].intlLocale, MARKETS[k].checkoutOpen);
    assert.deepEqual(offer.intervals.map((i) => i.interval), ["pronos", "month"], k);
    assert.ok(offer.intervals.every((i) => i.open === true), k + " : les deux formules sont payables");
  }
});

test("create-checkout-session (pricing.ts) : formule validee, secrets en priorite, ids de la configuration en dernier recours, jamais de repli", async () => {
  const pricing = await import(pathToFileURL(path.join(ROOT, "supabase/functions/create-checkout-session/pricing.ts")).href);
  const env = (o) => (k) => o[k];
  // Defaut = Pronos + Combines FR, id de la configuration (aucun secret).
  const d = pricing.resolvePriceId(env({}), undefined, undefined);
  assert.deepEqual({ ...d }, { ok: true, priceId: "price_1UjgseCz0CerLuxwNVmNSdRy", usedMarket: "fr", interval: "month", currency: "EUR", unitAmount: 995 });
  const p = pricing.resolvePriceId(env({}), undefined, "pronos");
  assert.equal(p.priceId, "price_1UjgrhCz0CerLuxw7qmh4Dc6"); assert.equal(p.unitAmount, 695);
  assert.equal(pricing.resolvePriceId(env({}), "mx", "pronos").unitAmount, 13900);
  assert.equal(pricing.resolvePriceId(env({}), "za", "month").unitAmount, 19900);
  assert.equal(pricing.resolvePriceId(env({}), "us", "month").currency, "USD");
  assert.equal(pricing.resolvePriceId(env({}), "gb", "pronos").currency, "GBP");
  // Un secret l'emporte sur la configuration.
  assert.equal(pricing.resolvePriceId(env({ STRIPE_PRICE_ID_GB_PRONOS: "price_secret" }), "gb", "pronos").priceId, "price_secret");
  // Les anciens secrets (anciens prix) ne sont plus lus.
  assert.equal(pricing.resolvePriceId(env({ STRIPE_PRICE_ID: "price_ancien", STRIPE_PRICE_ID_FR_MONTH: "price_ancien2" }), undefined, "month").priceId, "price_1UjgseCz0CerLuxwNVmNSdRy");
  // Semaine, annee ou valeur inconnue : refus, jamais un autre prix.
  for (const iv of ["week", "year", "quarter", 12]) assert.equal(pricing.resolvePriceId(env({}), "fr", iv).reason ?? pricing.resolvePriceId(env({}), undefined, iv).reason, "invalid_interval", String(iv));
  assert.equal(pricing.resolvePriceId(env({}), "ca", "month").reason, "market_not_configured");
  // Disponibilites : les deux formules ouvertes.
  assert.deepEqual({ ...pricing.availability(env({}), "mx") }, { pronos: true, month: true });
  // Le Price relu chez Stripe : mensuel pour les deux formules, montant et devise exacts.
  const ok = { active: true, type: "recurring", currency: "eur", unit_amount: 695, tax_behavior: "inclusive", recurring: { interval: "month", interval_count: 1 } };
  assert.equal(pricing.priceMatches(ok, { currency: "EUR", unitAmount: 695, interval: "pronos" }), true);
  assert.equal(pricing.priceMatches({ ...ok, unit_amount: 995 }, { currency: "EUR", unitAmount: 995, interval: "month" }), true);
  assert.equal(pricing.priceMatches({ ...ok, unit_amount: 1499 }, { currency: "EUR", unitAmount: 995, interval: "month" }), false, "ancien prix refuse");
  assert.equal(pricing.priceMatches({ ...ok, recurring: { interval: "week", interval_count: 1 } }, { currency: "EUR", unitAmount: 695, interval: "pronos" }), false);
});

test("create-checkout-session (source) : aucun essai, formule dans les metadata, controles avant la session Stripe", () => {
  const src = read("supabase/functions/create-checkout-session/index.ts");
  assert.ok(!/trial_period_days|trialForAccount|trialSessionParams/.test(src), "plus d'essai gratuit");
  assert.match(src, /iashark_plan: usedInterval === "pronos" \? "pronos" : "combines"/);
  assert.match(src, /trial_days: 0/);
  const trial = read("supabase/functions/create-checkout-session/trial.ts");
  assert.match(trial, /export function trialDays\(_getEnv: GetEnv\): number \{\s*return 0;/);
  const at = (x) => src.indexOf(x);
  assert.ok(at("auth.getUser()") < at("stripe.checkout.sessions.create"), "authentification avant la session");
  assert.ok(at("priceMatches(") < at("stripe.checkout.sessions.create"), "Price relu avant la session");
});

test("offre-pro : tableau sur l'accueil, deux cartes au cadenas (Pronos, Pronos + Combines), Pronos + Combines mise en avant, resiliable a tout moment, aucun essai", () => {
  const w = { I18N: { t: (k, fb) => fb } };
  const sandbox = { window: w };
  new Function("window", read("lib/offre-pro.js"))(w);
  const OP = w.IasharkOffrePro;
  assert.ok(OP, "module charge");
  for (const k of MARKET_KEYS) {
    const offer = lib.proOffer(MARKETS[k].prices, MARKETS[k].currency, MARKETS[k].intlLocale, MARKETS[k].checkoutOpen);
    const tab = OP.html({ mode: "vitrine", contexte: "general", plans: offer.intervals, choisi: "month", jours: 0, connecte: false, uid: "t" });
    assert.equal((tab.match(/class="op-tab-choix[" ]/g) || []).length, 3, k + " : gratuit et deux formules");
    assert.ok(offer.intervals.every((x) => tab.includes(x.text)), k + " : les deux prix dans le tableau");
    assert.doesNotMatch(tab, /essai|jours gratuits|semaine|\/ an|Garantie|rembours/i, k);
    const html = OP.html({ mode: "vitrine", contexte: "match", plans: offer.intervals, choisi: "month", jours: 0, connecte: false, uid: "t" });
    const cartes = html.match(/class="op-plan op-offre[^"]*"/g) || [];
    assert.equal(cartes.length, 2, k + " : deux cartes");
    assert.equal((html.match(/op-reco"|op-reco /g) || []).length >= 1, true, k);
    assert.match(html, /Pronos \+ Combinés/); assert.match(html, />Pronos</);
    assert.match(html, /Résiliable à tout moment/);
    assert.ok(html.includes(offer.intervals[0].text) && html.includes(offer.intervals[1].text), k + " : les deux prix");
    assert.doesNotMatch(html, /essai|jours gratuits|semaine|\/ an|Garantie|rembours/i, k);
  }
});

test("compte : duree, prochaine echeance, changement de duree par le portail, selecteur pour le compte gratuit", () => {
  const js = read("account-page.js");
  assert.match(js, /function libelleDuree\(\)/);
  assert.match(js, /compte_page\.sub_interval_label/);
  assert.match(js, /compte_page\.next_renewal_label/);
  assert.match(js, /boutonSecondaire\('changerDuree'/);
  assert.match(js, /facturation\('create-portal-session', \$\('changerDuree'\), \{ flow: 'change_interval' \}\)/);
  // 18/09/2026 : « Changer de duree » seulement si plusieurs durees sont payables ;
  // resiliation en ligne nommee comme telle (L215-1-1) ; duree inconnue = ligne masquee.
  assert.match(js, /function plusieursDureesOuvertes\(\)/);
  assert.match(js, /!abo.cancel_at_period_end && plusieursDureesOuvertes\(\) \? boutonSecondaire\('changerDuree'/);
  assert.match(js, /boutonSecondaire\('resilier', tr\('compte_page.cancel_subscription_cta'/);
  assert.match(js, /\$\('resilier'\).addEventListener\('click', function \(\) \{ facturation\('create-portal-session', \$\('resilier'\)\); \}\)/);
  assert.doesNotMatch(js, /compte_page.interval_unknown/, "plus d'etat « en cours de synchronisation » permanent");
  for (const l of LOCALES) assert.equal(typeof JSON.parse(read("i18n/dict/" + l + ".json")).compte_page.cancel_subscription_cta, "string", l);
  assert.match(js, /if \(options && options\.flow === 'change_interval'\) corps\.flow = 'change_interval';/);
  assert.match(js, /corps\.interval = selecteur \? selecteur\.interval\(\) : 'month';/);
  assert.match(js, /select\('status,billing_interval,current_period_end,cancel_at_period_end,created_at'\)/);
  assert.match(js, /if \(resultats\[1\]\.error\) \{/, "repli si la migration 0026 n'est pas encore appliquee");
});

test("i18n : textes de l'offre Pro complets dans les 7 langues, sans promesse de gain", () => {
  const dicts = Object.fromEntries(LOCALES.map((l) => [l, JSON.parse(read("i18n/dict/" + l + ".json"))]));
  const PLAN_KEYS = ["legend", "pronos_label", "month_label", "per_pronos", "per_month", "billed_pronos", "billed_month", "closed"];
  const COMPTE = ["sub_interval_label", "interval_week", "interval_month", "interval_year", "interval_unknown", "next_renewal_label", "change_interval_cta", "change_interval_note", "pro_durations_note"];
  const PRICING = ["commitment", "checkout_interval_not_configured", "checkout_already_subscribed", "checkout_price_mismatch"];
  assert.deepEqual(Object.keys(dicts.fr.pro_plans).sort(), PLAN_KEYS.slice().sort());
  for (const l of LOCALES) {
    const d = dicts[l];
    assert.deepEqual(Object.keys(d.pro_plans).sort(), PLAN_KEYS.slice().sort(), l);
    for (const k of PLAN_KEYS) assert.ok(typeof d.pro_plans[k] === "string" && d.pro_plans[k].trim(), l + " pro_plans." + k);
    for (const k of COMPTE) assert.ok(d.compte_page[k], l + " compte_page." + k);
    for (const k of PRICING) assert.ok(d.pricing_page[k], l + " pricing_page." + k);
    assert.ok(!("pro_other_durations" in d.home_app) && !("pro_other_durations_week" in d.home_app), l + " : plus d'annonce semaine / annee sur l'accueil");
    const app = JSON.parse(read("i18n/parts/app." + l + ".json")).home_app;
    assert.ok(!("pro_other_durations" in app) && !("pro_other_durations_week" in app), l + " : part app." + l + ".json");
    const texts = JSON.stringify([d.pro_plans, PRICING.map((k) => d.pricing_page[k]), COMPTE.map((k) => d.compte_page[k])]);
    assert.doesNotMatch(texts, /\b(sûrs?|gagnants?|garanti(e|s|es)?|bonus|guaranteed|garantizad[oa]s?|garantiert|garantit[oa])\b/i, l + " : vocabulaire interdit");
    assert.doesNotMatch(texts, /\bEdge\b/, l);
  }
});

test("aucune reference a l'ancienne offre Edge (config, code, pages, textes, CGV, documentation)", () => {
  const OFFER = /Annual Edge|Edge Anual|annual_edge|edge_price|Pro (and|y|et) Edge|\bEdge\b/;
  // "Edge Function(s)" / "fonction(s) Edge" = infrastructure Supabase ; edge-functions = hebergement Netlify.
  const infra = (s) => s.replace(/(Supabase )?Edge Functions?|fonctions? Edge|Edge function|edge[-_]functions?/gi, "");
  const files = ["config/markets.json", "lib/market-config.js", "scripts/build-locales.js", "lib/pro-plan-picker.js", "abonnement.html", "abonnement-page.js", "account-page.js",
    "gb/landing.html", "mx/landing.html", "za/landing.html", "gb/gb-page.js", "mx/mx-page.js", "za/za-page.js", "LATAM_OPENING_STATUS.md", "legal/README.md",
    "supabase/functions/create-checkout-session/index.ts", "supabase/functions/create-checkout-session/pricing.ts", "supabase/functions/create-checkout-session/prices.generated.ts",
    "supabase/migrations/0026_subscription_interval.sql"]
    .concat(["fr", "en", "es", "de", "it", "pt", "gb", "mx", "za"].map((d) => "legal/" + d + "/cgv.html"))
    .concat(LOCALES.map((l) => "emails/lifecycle/copy." + l + ".json"));
  for (const f of files) assert.doesNotMatch(infra(read(f)), OFFER, f);
  // Accueil : "edge" y designe aussi l'ecart modele / marche ; seule l'offre est interdite.
  for (const d of ["", "fr/", "gb/", "za/", "mx/"]) assert.doesNotMatch(read(d + "index.html"), /Annual Edge|Edge Anual|annual_edge|Pro (and|y|et) Edge|offre Edge/, d + "index.html");
});

test("create-checkout-session : un impaye seul est envoye vers sa facture, jamais un second abonnement (17/11)", async () => {
  const src = read("supabase/functions/create-checkout-session/index.ts");
  const trial = read("supabase/functions/create-checkout-session/trial.ts");
  const at = (x) => src.indexOf(x);
  assert.match(trial, /export function needsPaymentFix\(statuses: string\[\] \| null\): boolean/);
  assert.ok(at("if (needsPaymentFix(statuses))") > at("auth.getUser()"), "apres l'authentification");
  assert.ok(at("if (needsPaymentFix(statuses))") < at("statuses.some(isLiveStatus)"), "avant le refus already_subscribed");
  assert.ok(at("if (needsPaymentFix(statuses))") < at("stripe.checkout.sessions.create"), "jamais de nouvelle session de paiement");
  assert.match(src, /reason: "past_due_payment_fix", url: urlRegularisation/);
  assert.match(src, /facture\.status === "open" && facture\.hosted_invoice_url/);
  assert.match(src, /flow_data: \{ type: "payment_method_update" \}/);
  assert.match(src, /\.eq\("status", "past_due"\)/);
  // Logique pure (copie de trial.ts sans les types) : impaye seul oui ; actif ou essai a cote non.
  const body = trial.slice(trial.indexOf("export function needsPaymentFix"));
  const fnSrc = body.slice(0, body.indexOf("\n}\n") + 2).replace("export ", "").replace(/: string\[\] \| null\): boolean/, ")");
  const needsPaymentFix = new Function(fnSrc + "; return needsPaymentFix;")();
  assert.strictEqual(needsPaymentFix(["past_due"]), true);
  assert.strictEqual(needsPaymentFix(["canceled", "past_due"]), true);
  assert.strictEqual(needsPaymentFix(["past_due", "active"]), false);
  assert.strictEqual(needsPaymentFix(["trialing", "past_due"]), false);
  assert.strictEqual(needsPaymentFix(["canceled"]), false);
  assert.strictEqual(needsPaymentFix([]), false);
  assert.strictEqual(needsPaymentFix(null), false);
});
