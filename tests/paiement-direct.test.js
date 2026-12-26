const test = require("node:test"), assert = require("node:assert/strict"), fs = require("fs"), path = require("path");
const R = path.join(__dirname, "..");
const imp = (p) => import(path.join(R, "supabase/functions", p));
const T0 = Date.parse("2026-12-26T12:00:00Z");

test("la case Stripe porte les memes phrases que le site, dans chaque version", async () => {
  const g = require("../scripts/build-checkout-textes.js");
  assert.equal(fs.readFileSync(g.CIBLE, "utf8"), g.contenu(), "relancer node scripts/build-checkout-textes.js");
  const D = await imp("create-checkout-session/direct.ts");
  for (const [m, d] of [["fr", "fr"], ["fr", "es"], ["fr", "pt"], ["fr", "de"], ["fr", "it"], ["fr", "en"], ["gb", "gb"], ["za", "za"], ["mx", "mx"], ["us", "en"]]) {
    const o = D.optionsDirect(m, d, "https://iashark.com"), msg = o.custom_text.terms_of_service_acceptance.message;
    assert.equal(o.consent_collection.terms_of_service, "required");
    assert.ok(msg.length <= 1200, `${m}/${d} : ${msg.length} caracteres (limite Stripe 1200)`);
    assert.doesNotMatch(msg, /undefined|\{\w+\}/);
    for (const u of msg.match(/https:\/\/iashark\.com\/[^)]+/g)) assert.ok(fs.existsSync(path.join(R, u.replace("https://iashark.com/", ""))), u);
  }
  assert.match(D.texteConsentement("fr", "fr", ""), /commence immédiatement, avant la fin du délai de rétractation de 14 jours/);
  assert.equal(D.metaDirect("fr", "fr", "<x>", "t").consent_terms_version, "unknown");
});

test("creation du compte : abonnement paye et recent seulement", async () => {
  const { peutCreerCompte, motDePasseHasard } = await imp("_shared/acces-invite.ts");
  const s = { status: "active", created: T0 / 1000 - 60, metadata: { invite: "1" } };
  assert.equal(peutCreerCompte(s, false, T0), true);
  assert.equal(peutCreerCompte(s, true, T0), false);
  assert.equal(peutCreerCompte({ ...s, status: "incomplete" }, false, T0), false);
  assert.equal(peutCreerCompte({ ...s, metadata: {} }, false, T0), false);
  assert.equal(peutCreerCompte({ ...s, created: T0 / 1000 - 4 * 86400 }, false, T0), false, "compte supprime depuis : jamais recree");
  const a = motDePasseHasard();
  assert.notEqual(a, motDePasseHasard());
  assert.ok(a.length >= 32 && a.length <= 72);
});

test("deja abonne qui paie sans se connecter : doublon, jamais pour un abonnement deja enregistre", async () => {
  const { autreActif, estDoublon } = await imp("_shared/acces-invite.ts");
  const l = (id, status, fin = T0 + 864e5) => ({ stripe_subscription_id: id, status, current_period_end: new Date(fin).toISOString() });
  const s = { id: "sub_2", metadata: { invite: "1" } };
  assert.equal(estDoublon(s, [l("sub_1", "active")], T0), true);
  assert.equal(estDoublon(s, [l("sub_1", "canceled")], T0), false);
  assert.equal(estDoublon(s, [l("sub_1", "past_due")], T0), false, "impaye : le nouveau le remplace");
  assert.equal(estDoublon(s, [l("sub_1", "active", T0 - 5 * 864e5)], T0), false, "ligne perimee");
  assert.equal(estDoublon(s, [l("sub_1", "active"), l("sub_2", "active")], T0), false);
  assert.equal(estDoublon({ id: "sub_2", metadata: {} }, [l("sub_1", "active")], T0), false);
  assert.equal(autreActif([l("sub_2", "active")], "sub_2", T0), false);
});

test("le retour de paiement n'ouvre jamais de session", () => {
  for (const f of ["checkout-succes.html", "supabase/functions/create-checkout-session/index.ts", "supabase/functions/stripe-webhook/index.ts"])
    assert.doesNotMatch(fs.readFileSync(path.join(R, f), "utf8"), /setSession\(|signInWithPassword|access_token:\s*ouverte|"acces"/, f);
});

test("visiteur reconnu par le role du jeton, jamais une session de compte", async () => {
  const { estVisiteur } = await imp("create-checkout-session/direct.ts");
  const jeton = (role) => "Bearer x." + Buffer.from(JSON.stringify({ role, ref: "é?>" })).toString("base64url") + ".y";
  assert.equal(estVisiteur(jeton("anon"), "autre"), true);
  assert.equal(estVisiteur("Bearer sb_publishable_x", "autre"), true);
  assert.equal(estVisiteur(jeton("authenticated"), "autre"), false);
  assert.equal(estVisiteur("Bearer nimporte", "autre"), false);
});
