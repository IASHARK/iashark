"use strict";
// Écran « Google & IA » de l'admin (06/12/2026) : helpers purs, garde-fous des migrations 0079 à 0081 et du
// fichier de départ des citations, signature du jeton Google et appels Search Console (faux réseau), garde-fous
// de la fonction Edge, rendu dans un faux navigateur (vide / rempli / non branché / migration absente).
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const H = require("../admin-dashboard.js");
const html = read("admin.html");
const js = read("admin-dashboard.js");
const sql79 = read("supabase/migrations/0079_google_ia.sql");
const sql80 = read("supabase/migrations/0080_geo_citations.sql");
const sql81 = read("supabase/migrations/0081_gsc_cache.sql");
const seed = read("supabase/seeds/geo_citations_2026-12-05.sql");
const edge = read("supabase/functions/admin-search-console/index.ts");
const loadGsc = () => import(pathToFileURL(path.join(root, "supabase/functions/admin-search-console/gsc.ts")).href);

// Les 7 lignes du point de départ du 05/12/2026, telles que la base les renverra.
const SEED_ROWS = [
  { date: "2026-12-05", ia: "ChatGPT", cite: true }, { date: "2026-12-05", ia: "ChatGPT", cite: false },
  { date: "2026-12-05", ia: "ChatGPT", cite: false }, { date: "2026-12-05", ia: "ChatGPT", cite: false },
  { date: "2026-12-05", ia: "ChatGPT", cite: false },
  { date: "2026-12-05", ia: "Google", cite: true }, { date: "2026-12-05", ia: "Bing", cite: true }
];

// ---------------------------------------------------------------------------
test("citations : « Cité 1 fois sur 5 questions » pour la dernière date, moteurs à part", () => {
  const s = H.geoSummary(SEED_ROWS, "ia");
  assert.equal(s.text, "Cité 1 fois sur 5 questions");
  assert.equal(s.date, "2026-12-05");
  assert.equal(H.geoSummary(SEED_ROWS, "moteur").text, "IASHARK trouvé 2 fois sur 2 recherches");
  // Seule la date la plus récente compte.
  const later = SEED_ROWS.concat([{ date: "2026-12-12", ia: "ChatGPT", cite: true }, { date: "2026-12-12", ia: "Perplexity", cite: true }]);
  assert.equal(H.geoSummary(later, "ia").text, "Cité 2 fois sur 2 questions");
  assert.equal(H.geoSummary([{ date: "2026-12-12", ia: "ChatGPT", cite: true }]).text, "Cité 1 fois sur 1 question");
  assert.equal(H.geoSummary([{ date: "2026-12-12", ia: "ChatGPT", cite: false }]).text, "Cité 0 fois sur 1 question");
  // Rien : jamais de chiffre inventé.
  assert.equal(H.geoSummary([], "ia").text, "Pas encore de données.");
  assert.equal(H.geoSummary(null, "ia").total, 0);
  assert.equal(H.geoSummary([{ date: "pas une date", ia: "ChatGPT", cite: true }], "ia").date, null);
});

test("helpers : noms d'IA, taux de clic, position, chemin de page, messages Search Console", () => {
  assert.equal(H.iaLabel("chatgpt"), "ChatGPT");
  assert.equal(H.iaLabel("perplexity"), "Perplexity");
  assert.equal(H.iaLabel("zzz"), "Autres IA");
  assert.equal(H.isEngine("Google"), true);
  assert.equal(H.isEngine("ChatGPT"), false);
  assert.equal(H.gscCtr(0.0345), "3,5 %");
  assert.equal(H.gscCtr(null), "—");
  assert.equal(H.fmtDec(12.34, 1), "12,3");
  assert.equal(H.fmtDec(undefined, 1), "—");
  assert.equal(H.gscPath("https://iashark.com/fr/match/42", "https://iashark.com/"), "/fr/match/42");
  assert.equal(H.gscPath("https://iashark.com/", "https://iashark.com/"), "/");
  assert.equal(H.gscPath("https://autre.com/x?y=1", "https://iashark.com/"), "/x?y=1");
  assert.match(H.gscMissing("secret_missing").title, /à brancher/);
  assert.match(H.gscMissing(undefined).title, /à brancher/);
  assert.match(H.gscMissing("no_access").text, /compte de service/);
  for (const r of ["secret_missing", "secret_invalid", "no_access", "token_refused", "google_error"]) {
    const m = H.gscMissing(r);
    assert.ok(m.title && m.text, r);
    assert.doesNotMatch(m.title + m.text, /GSC_|JWT|OAuth|RS256|json/i, "pas de jargon : " + r);
  }
});

test("écran Google & IA : lien, blocs et identifiants présents dans admin.html", () => {
  assert.ok(H.SCREENS.some((s) => s.key === "google" && s.label === "Google & IA"));
  assert.match(html, /href="#ecran-google" data-screen-link="google"/);
  for (const id of ["gscBlock", "iaVisits", "geoBlock"]) assert.match(html, new RegExp('id="' + id + '"'), id);
  assert.equal((html.match(/data-screen="google"/g) || []).length, 3);
  assert.doesNotMatch(read("assets/admin.css").slice(-1500), /[\u{1F300}-\u{1FAFF}]/u, "aucun emoji");
});

// ---------------------------------------------------------------------------
test("migration 0079 : fonction réservée aux admins, lecture seule, mêmes règles de source", () => {
  assert.match(sql79, /create or replace function public\.admin_google_ia\(p_days integer default 30\)/);
  assert.match(sql79, /security definer/);
  assert.match(sql79, /if not public\.admin_is_admin\(\) then\s+raise exception 'access_denied'/);
  assert.match(sql79, /revoke all on function public\.admin_google_ia\(integer\) from public, anon;/);
  assert.match(sql79, /grant execute on function public\.admin_google_ia\(integer\) to authenticated;/);
  assert.match(sql79, /public\.admin_source_group\(/);
  assert.match(sql79, /public\.admin_internal_reason\(/, "robots et tests exclus");
  assert.match(sql79, /least\(greatest\(coalesce\(p_days, 30\), 1\), 90\)/, "durée bornée");
  assert.doesNotMatch(sql79.replace(/--.*$/gm, ""), /\b(insert|update|delete|drop|alter|truncate)\b/i, "lecture seule");
  for (const ia of ["chatgpt", "perplexity", "gemini", "copilot", "claude"]) assert.match(sql79, new RegExp("'" + ia + "'"), ia);
});

test("migration 0080 : table citations sans accès direct, lecture par la fonction admin seulement", () => {
  assert.match(sql80, /create table if not exists public\.geo_citations/);
  for (const col of ["date date not null", "ia text not null", "question text not null", "langue text", "cite boolean not null", "position text", "concurrents text", "note text"]) {
    assert.ok(sql80.includes(col), col);
  }
  assert.match(sql80, /alter table public\.geo_citations enable row level security;/);
  assert.match(sql80, /revoke all on public\.geo_citations from public, anon, authenticated;/);
  assert.doesNotMatch(sql80, /create policy/i, "aucune politique : pas de lecture directe");
  assert.match(sql80, /if not public\.admin_is_admin\(\) then\s+raise exception 'access_denied'/);
  assert.match(sql80, /grant execute on function public\.admin_geo_citations\(integer\) to authenticated;/);
  assert.match(sql80, /unique \(date, ia, question\)/);
});

test("migration 0081 : mémoire de la fonction Search Console fermée au public", () => {
  assert.match(sql81, /create table if not exists public\.gsc_cache/);
  assert.match(sql81, /enable row level security/);
  assert.match(sql81, /revoke all on public\.gsc_cache from public, anon, authenticated;/);
  assert.doesNotMatch(sql81, /create policy/i);
});

test("point de départ du 05/12/2026 : 7 lignes, aucune donnée ajoutée, relançable", () => {
  const body = seed.replace(/--.*$/gm, "");
  assert.equal((body.match(/\('2026-12-05'/g) || []).length, 7);
  assert.match(body, /on conflict \(date, ia, question\) do nothing;/);
  assert.equal((body.match(/'ChatGPT'/g) || []).length, 5);
  assert.match(body, /'Google', 'site pronostics foot probabilités modèle statistique', 'fr', true, '1er'/);
  assert.match(body, /'Bing', 'IASHARK pronostics foot', 'fr', true, '1er et 2e'/);
  assert.match(body, /'C''est quoi IASHARK, fiable \?', 'fr', true/);
  assert.match(body, /6,99 €\/sem, 19,95 €\/mois, 199 €\/an, essai 7 j/);
  assert.match(body, /fiabilité non démontrée/);
  assert.match(body, /Forebet, Betimate, Footlab AI, StatsAI/);
  assert.match(body, /Pronos365, Forebet/);
  assert.match(body, /Forebet, Oddsbook, Betimate/);
  // 5 questions ChatGPT dont 1 citée, comme le résumé attendu.
  const chat = (body.match(/'ChatGPT', '[^']*(?:''[^']*)*', '(?:fr|en)', (true|false)/g) || []).map((x) => x.endsWith("true"));
  assert.deepEqual(chat, [true, false, false, false, false]);
});

// ---------------------------------------------------------------------------
test("jeton Google : JWT RS256 bien formé et signature vérifiable avec la clé publique", async () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" });
  const { signedJwt, SCOPE, TOKEN_URL } = await loadGsc();
  const jwt = await signedJwt({ client_email: "lecteur@exemple.iam.gserviceaccount.com", private_key: pem }, 1800000000);
  const [h, c, sig] = jwt.split(".");
  const dec = (x) => JSON.parse(Buffer.from(x, "base64url").toString("utf8"));
  assert.deepEqual(dec(h), { alg: "RS256", typ: "JWT" });
  assert.deepEqual(dec(c), { iss: "lecteur@exemple.iam.gserviceaccount.com", scope: "https://www.googleapis.com/auth/webmasters.readonly", aud: "https://oauth2.googleapis.com/token", iat: 1800000000, exp: 1800003600 });
  assert.equal(SCOPE, "https://www.googleapis.com/auth/webmasters.readonly");
  assert.equal(TOKEN_URL, "https://oauth2.googleapis.com/token");
  const ok = crypto.createVerify("RSA-SHA256").update(h + "." + c).verify(publicKey, Buffer.from(sig, "base64url"));
  assert.equal(ok, true, "signature RS256 valide");
});

function fakeGoogle({ status = 200, rows } = {}) {
  const calls = [];
  const fetchFn = async (url, init) => {
    calls.push({ url, init });
    if (url === "https://oauth2.googleapis.com/token") {
      return { ok: true, status: 200, json: async () => ({ access_token: "jeton-test", expires_in: 3600 }) };
    }
    const body = JSON.parse(init.body);
    const dim = (body.dimensions || [])[0];
    const data = rows ? rows(dim, body) : dim === "date"
      ? [{ keys: ["2026-12-02"], clicks: 3, impressions: 90 }, { keys: ["2026-12-01"], clicks: 1, impressions: 40 }]
      : dim === "query" ? [{ keys: ["pronostic foot"], clicks: 2, impressions: 80, ctr: 0.025, position: 7.4 }]
      : dim === "page" ? [{ keys: ["https://iashark.com/fr/"], clicks: 3, impressions: 90, ctr: 0.033, position: 5 }]
      : [{ clicks: 12, impressions: 600, ctr: 0.02, position: 9.1 }];
    return { ok: status === 200, status, json: async () => ({ rows: data }) };
  };
  return { calls, fetchFn };
}

test("Search Console : 5 requêtes (7 j, 28 j, jour par jour, 15 mots, 15 pages) avec le bon jeton", async () => {
  const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const sa = { client_email: "lecteur@exemple.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }) };
  const { fetchSearchConsole } = await loadGsc();
  const g = fakeGoogle();
  const r = await fetchSearchConsole(sa, "https://iashark.com/", new Date("2026-12-06T10:00:00Z"), g.fetchFn);
  assert.equal(g.calls.length, 6, "1 jeton + 5 requêtes");
  assert.match(String(g.calls[0].init.body), /grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=/);
  const qs = g.calls.slice(1);
  for (const c of qs) {
    assert.equal(c.url, "https://www.googleapis.com/webmasters/v3/sites/https%3A%2F%2Fiashark.com%2F/searchAnalytics/query");
    assert.equal(c.init.method, "POST");
    assert.equal(c.init.headers.Authorization, "Bearer jeton-test");
  }
  const bodies = qs.map((c) => JSON.parse(c.init.body));
  assert.ok(bodies.every((b) => b.type === "web" && b.endDate === "2026-12-04"), "fenêtre arrêtée il y a 2 jours");
  assert.ok(bodies.some((b) => b.startDate === "2026-11-28" && !b.dimensions), "7 jours");
  assert.ok(bodies.some((b) => b.startDate === "2026-11-07" && !b.dimensions), "28 jours");
  assert.ok(bodies.some((b) => b.dimensions && b.dimensions[0] === "query" && b.rowLimit === 15));
  assert.ok(bodies.some((b) => b.dimensions && b.dimensions[0] === "page" && b.rowLimit === 15));
  assert.ok(bodies.some((b) => b.dimensions && b.dimensions[0] === "date"));
  assert.equal(r.connected, true);
  assert.deepEqual(r.d7, { clicks: 12, impressions: 600, ctr: 0.02, position: 9.1 });
  assert.deepEqual(r.daily.map((d) => d.date), ["2026-12-01", "2026-12-02"], "jours triés");
  assert.equal(r.queries[0].key, "pronostic foot");
  assert.deepEqual(r.range, { from: "2026-11-07", to: "2026-12-04" });
});

test("Search Console : pas de données = null (rien d'inventé) ; accès refusé = erreur reconnue", async () => {
  const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const sa = { client_email: "x@y.z", private_key: privateKey.export({ type: "pkcs8", format: "pem" }) };
  const { fetchSearchConsole } = await loadGsc();
  const empty = await fetchSearchConsole(sa, "https://iashark.com/", new Date("2026-12-06T10:00:00Z"), fakeGoogle({ rows: () => [] }).fetchFn);
  assert.equal(empty.d7, null);
  assert.equal(empty.d28, null);
  assert.deepEqual(empty.queries, []);
  await assert.rejects(fetchSearchConsole(sa, "https://iashark.com/", new Date(), fakeGoogle({ status: 403 }).fetchFn), /no_access/);
  const refused = async () => ({ ok: false, status: 400, json: async () => ({ error: "invalid_grant" }) });
  await assert.rejects(fetchSearchConsole(sa, "https://iashark.com/", new Date(), refused), /token_refused/);
});

test("fonction Edge : admin vérifié, secret absent = connected:false (code 200), aucun secret dans le code", () => {
  assert.match(edge, /role !== "admin"\) return json\(\{ error: "forbidden" \}, 403\)/);
  assert.match(edge, /GSC_SERVICE_ACCOUNT_JSON/);
  assert.match(edge, /GSC_SITE_URL"\) \|\| "https:\/\/iashark\.com\/"/);
  assert.match(edge, /if \(!raw\) return json\(\{ connected: false, reason: "secret_missing" \}\)/);
  assert.match(edge, /gsc_cache/);
  assert.doesNotMatch(edge, /BEGIN (RSA )?PRIVATE KEY|"private_key"\s*:\s*"/, "aucune clé dans le code");
  assert.doesNotMatch(read("supabase/functions/admin-search-console/gsc.ts"), /BEGIN (RSA )?PRIVATE KEY-----\n/);
});

// ---------------------------------------------------------------------------
// Rendu dans un faux navigateur
// ---------------------------------------------------------------------------
function makeEl(id) {
  return {
    id, innerHTML: "", textContent: "", hidden: false, value: "", max: "", className: "", disabled: false, open: false,
    classList: { toggle() {}, add() {}, remove() {} },
    setAttribute() {}, getAttribute() { return null; }, addEventListener() {}, focus() {},
  };
}

async function boot({ visits, geo, gsc, noFunctions, lolly, removed }) {
  const els = {};
  const document = { hidden: false, getElementById: (id) => (els[id] = els[id] || makeEl(id)), querySelectorAll: () => [], addEventListener() {} };
  const ls = (() => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; })();
  const calls = [];
  const miss = { error: { code: "PGRST202", message: "Could not find the function" } };
  const client = {
    auth: { getSession: () => Promise.resolve({ data: { session: { user: { id: "u1" } } } }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: { role: "admin" } }) }) }) }),
    rpc: (name, args) => {
      calls.push([name, args]);
      if (name === "admin_google_ia") return Promise.resolve(visits);
      if (name === "admin_geo_citations") return Promise.resolve(geo);
      if (name === "admin_lolly_clics" && lolly) return Promise.resolve(typeof lolly === "function" ? lolly(args) : lolly);
      if (name === "admin_visites_retirees" && removed) return Promise.resolve(removed);
      if (name === "admin_recent_signups") return Promise.resolve({ data: [] });
      return Promise.resolve(miss);
    },
  };
  if (!noFunctions) client.functions = { invoke: (name, opts) => { calls.push([name, opts]); return Promise.resolve(gsc); } };
  const ctx = { document, localStorage: ls, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, URL,
    fetch: () => Promise.resolve({ ok: false, json: () => Promise.resolve(null) }), supabase: { createClient: () => client } };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(js, ctx);
  for (let i = 0; i < 14; i++) await new Promise((r) => setTimeout(r, 5));
  return { els, calls };
}

const VISITS_FULL = { data: {
  range: { from: "2026-11-07", to: "2026-12-06", days: 30 },
  totals: { ia: { sessions: 12, engaged: 7, signups: 2, pay_clicks: 1, pay_success: 1 }, google: { sessions: 40, engaged: 20, signups: 3, pay_clicks: 1, pay_success: 0 } },
  by_ia: [{ name: "chatgpt", sessions: 9, engaged: 5, signups: 2, pay_clicks: 1, pay_success: 1 }, { name: "perplexity", sessions: 3, engaged: 2, signups: 0, pay_clicks: 0, pay_success: 0 }],
  daily: [{ day: "2026-12-05", ia: 2, google: 6 }, { day: "2026-12-06", ia: 1, google: 4 }],
  landing_ia: [{ page: "/fr/match/", sessions: 5, engaged: 4, signups: 1, pay_success: 0 }, { page: "/<img src=x onerror=alert(1)>", sessions: 1, engaged: 0, signups: 0, pay_success: 0 }],
  landing_google: [{ page: "/", sessions: 30, engaged: 15, signups: 2, pay_success: 0 }]
} };
const GEO_FULL = { data: [
  { id: 1, date: "2026-12-05", ia: "ChatGPT", question: "C'est quoi IASHARK, fiable ?", langue: "fr", cite: true, position: null, concurrents: null, note: "Prix périmés" },
  { id: 2, date: "2026-12-05", ia: "ChatGPT", question: "Pronostic Lens Le Havre", langue: "fr", cite: false, position: null, concurrents: "Pronos365, Forebet", note: "<b>x</b>" },
  { id: 3, date: "2026-12-05", ia: "Google", question: "site pronostics foot", langue: "fr", cite: true, position: "1er", concurrents: null, note: null }
] };
const GSC_FULL = { connected: true, site: "https://iashark.com/", fetched_at: "2026-12-06T09:00:00Z", cached: true, range: { from: "2026-11-07", to: "2026-12-04" }, range7: { from: "2026-11-28", to: "2026-12-04" },
  d7: { clicks: 12, impressions: 600, ctr: 0.02, position: 9.1 }, d28: { clicks: 40, impressions: 2400, ctr: 0.0167, position: 11.2 },
  daily: [{ date: "2026-12-01", clicks: 1, impressions: 40 }, { date: "2026-12-02", clicks: 3, impressions: 90 }, { date: "2026-12-03", clicks: 2, impressions: 70 }],
  queries: [{ key: "pronostic <b>foot</b>", clicks: 2, impressions: 80, ctr: 0.025, position: 7.4 }], pages: [{ key: "https://iashark.com/fr/", clicks: 3, impressions: 90, ctr: 0.033, position: 5 }] };

test("rendu rempli : Search Console, IA contre Google, pages, citations « Cité 1 fois sur 2 questions »", async () => {
  const d = await boot({ visits: VISITS_FULL, geo: GEO_FULL, gsc: { data: GSC_FULL } });
  const gsc = d.els.gscBlock.innerHTML, iv = d.els.iaVisits.innerHTML, geo = d.els.geoBlock.innerHTML;
  assert.match(gsc, /28 derniers jours/);
  assert.match(gsc, /<svg class="gsc-line imp"/);
  assert.match(gsc, /3,3 %|2,5 %/);
  assert.match(gsc, /\/fr\//, "page lisible");
  assert.ok(!gsc.includes("<b>foot</b>"), "mot tapé échappé");
  assert.match(gsc, /pronostic &lt;b&gt;foot&lt;\/b&gt;/);
  assert.match(iv, /Visites venues des IA/);
  assert.match(iv, /ChatGPT/);
  assert.match(iv, /Perplexity/);
  assert.match(iv, /Google \(recherche naturelle\)/);
  assert.ok(!iv.includes("<img src=x"), "page d'arrivée échappée");
  assert.match(iv, />12</);
  assert.match(geo, /Cité 1 fois sur 2 questions/);
  assert.match(geo, /IASHARK trouvé 1 fois sur 1 recherche/);
  assert.ok(!geo.includes("<b>x</b>"), "note échappée");
  assert.match(geo, /Pronos365, Forebet/);
  assert.ok(d.calls.some((c) => c[0] === "admin_google_ia" && c[1].p_days === 30));
  assert.ok(d.calls.some((c) => c[0] === "admin-search-console"));
});

test("rendu vide : « pas encore de données », jamais de zéro inventé ni d'erreur", async () => {
  const empty = { data: { range: { from: "2026-11-07", to: "2026-12-06", days: 30 }, totals: { ia: { sessions: 0, engaged: 0, signups: 0, pay_clicks: 0, pay_success: 0 }, google: { sessions: 0, engaged: 0, signups: 0, pay_clicks: 0, pay_success: 0 } },
    by_ia: [], daily: [], landing_ia: [], landing_google: [] } };
  const d = await boot({ visits: empty, geo: { data: [] }, gsc: { data: { connected: true, site: "https://iashark.com/", fetched_at: "2026-12-06T09:00:00Z", range: { from: "2026-11-07", to: "2026-12-04" }, d7: null, d28: null, daily: [], queries: [], pages: [] } } });
  assert.match(d.els.gscBlock.innerHTML, /Pas encore de données/);
  assert.match(d.els.iaVisits.innerHTML, /Aucune visite venue d&#39;une IA|Aucune visite venue d'une IA/);
  assert.match(d.els.iaVisits.innerHTML, /Pas encore de données/);
  assert.match(d.els.geoBlock.innerHTML, /Pas encore de données/);
  assert.doesNotMatch(d.els.iaVisits.innerHTML + d.els.geoBlock.innerHTML, /block-error/);
});

test("Search Console non branchée : carte claire sans jargon, jamais une erreur", async () => {
  const d = await boot({ visits: VISITS_FULL, geo: GEO_FULL, gsc: { data: { connected: false, reason: "secret_missing" } } });
  const g = d.els.gscBlock.innerHTML;
  assert.match(g, /Search Console à brancher/);
  assert.doesNotMatch(g, /block-error|GSC_|JWT|OAuth/);
  // Fonction pas encore en ligne (erreur réseau de l'appel) : même carte.
  const d2 = await boot({ visits: VISITS_FULL, geo: GEO_FULL, gsc: { error: { message: "Function not found" } } });
  assert.match(d2.els.gscBlock.innerHTML, /Search Console à brancher/);
  const d3 = await boot({ visits: VISITS_FULL, geo: GEO_FULL, noFunctions: true });
  assert.match(d3.els.gscBlock.innerHTML, /Search Console à brancher/);
  const d4 = await boot({ visits: VISITS_FULL, geo: GEO_FULL, gsc: { data: { connected: false, reason: "no_access" } } });
  assert.match(d4.els.gscBlock.innerHTML, /Google refuse l&#39;accès|Google refuse l'accès/);
});

test("migrations pas encore appliquées : message « mise à jour de la base à appliquer », le reste vit", async () => {
  const miss = { error: { code: "PGRST202", message: "Could not find the function" }, kind: "missing" };
  const d = await boot({ visits: miss, geo: miss, gsc: { data: { connected: false, reason: "secret_missing" } } });
  assert.match(d.els.iaVisits.innerHTML, /0079_google_ia\.sql/);
  assert.match(d.els.geoBlock.innerHTML, /0080_geo_citations\.sql/);
  assert.match(d.els.gscBlock.innerHTML, /Search Console à brancher/);
});

test("0083 : admin_telegram filtre les vues avec admin_internal_reason, comptes internes et qa", () => {
  const sql = read("supabase/migrations/0083_admin_telegram_sans_robots.sql");
  assert.match(sql, /security definer/i);
  assert.match(sql, /admin_is_admin\(\)/);
  assert.match(sql, /revoke all on function public\.admin_telegram\(\) from public, anon/);
  assert.match(sql, /grant execute on function public\.admin_telegram\(\) to authenticated/);
  const vues = sql.slice(sql.indexOf("'vues'"), sql.indexOf("'lignes'"));
  assert.equal((vues.match(/admin_internal_reason\(e\.metadata\) is null/g) || []).length, 2);
  assert.equal((vues.match(/not ilike 'qa%'/g) || []).length, 2);
  assert.equal((vues.match(/admin_internal_account\(u\.email, u\.role\)/g) || []).length, 2);
  assert.doesNotMatch(sql, /\bdrop table\b/i);
});

// ---------------------------------------------------------------------------
// Point 1 et 5 : clics vers Lolly, visites retirees (migration 0084)
// ---------------------------------------------------------------------------
test("migration 0084 : deux fonctions admin, lecture seule, pas d'acces anon, aucun prix", () => {
  const sql = read("supabase/migrations/0084_admin_lolly_retirees.sql");
  for (const fn of ["admin_lolly_clics", "admin_visites_retirees"]) {
    assert.match(sql, new RegExp("function public\\." + fn + "\\(p_days integer default 7\\)"));
    assert.match(sql, new RegExp("revoke all on function public\\." + fn + "\\(integer\\) from public, anon"));
    assert.match(sql, new RegExp("grant execute on function public\\." + fn + "\\(integer\\) to authenticated"));
  }
  assert.equal((sql.match(/security definer/g) || []).length, 2);
  assert.equal((sql.match(/admin_is_admin\(\)/g) || []).length, 2);
  assert.match(sql, /e\.metadata->>'kind' = 'go_lolly'/);
  assert.match(sql, /admin_internal_reason\(e\.metadata\) is null/);
  assert.match(sql, /signup_completed/);
  assert.match(sql, /checkout_success_view/);
  assert.doesNotMatch(sql, /\b(insert into|update public|delete from|drop table|create table)\b/i);
  assert.doesNotMatch(sql, /\d+[.,]\d{2}\s*(€|eur)/i);
  assert.match(sql, /'account'/, "meme nom de raison que l'ecran Fiabilite (REASONS.account)");
});

test("admin.html : blocs lollyClics (Réseaux) et removedVisits (Fiabilité)", () => {
  assert.match(html, /data-screen="provenance"[^>]*aria-labelledby="lollyTitle"/);
  assert.match(html, /id="lollyClics"/);
  assert.match(html, /data-screen="fiabilite"[^>]*aria-labelledby="removedTitle"/);
  assert.match(html, /id="removedVisits"/);
});

const LOLLY7 = { data: { range: { from: "2026-11-30", to: "2026-12-06", days: 7 }, humains: 5, robots: 3,
  by_source: [{ source: "x", clics: 3 }, { source: "telegram", clics: 2 }],
  by_emplacement: [{ emplacement: "match_banniere", clics: 4 }, { emplacement: "<img src=x onerror=alert(1)>", clics: 1 }] } };
const LOLLY30 = { data: { range: { from: "2026-11-07", to: "2026-12-06", days: 30 }, humains: 20, robots: 9,
  by_source: [{ source: "site", clics: 12 }, { source: "x", clics: 8 }], by_emplacement: [{ emplacement: "inconnu", clics: 20 }] } };
const REMOVED = { data: { range: { from: "2026-11-30", to: "2026-12-06", days: 7 }, total: 14, signed_up: 1, paid: 0,
  by_reason: [{ reason: "bot", sessions: 9, signed_up: 0, paid: 0 }, { reason: "headless", sessions: 4, signed_up: 1, paid: 0 }, { reason: "qa", sessions: 1, signed_up: 0, paid: 0 }] } };

test("clics Lolly : 7 et 30 jours, source et emplacement, robots à part, rien d'injecté", async () => {
  const d = await boot({ visits: VISITS_FULL, geo: GEO_FULL, gsc: { data: { connected: false } }, lolly: (a) => (a.p_days === 7 ? LOLLY7 : LOLLY30), removed: REMOVED });
  const h = d.els.lollyClics.innerHTML;
  assert.match(h, /7 derniers jours/);
  assert.match(h, /30 derniers jours/);
  assert.match(h, />5</);
  assert.match(h, /clics de vraies personnes/);
  assert.match(h, /3 robots ou aperçus de lien mis de côté/);
  assert.match(h, /Bannière d&#39;un match|Bannière d'un match/);
  assert.match(h, /Telegram/);
  assert.match(h, /Emplacement non précisé/);
  assert.ok(!h.includes("<img src=x"), "emplacement inconnu nettoyé");
  assert.ok(d.calls.some((c) => c[0] === "admin_lolly_clics" && c[1].p_days === 7));
  assert.ok(d.calls.some((c) => c[0] === "admin_lolly_clics" && c[1].p_days === 30));
});

test("clics Lolly : aucun clic = phrase claire, migration absente = message d'application", async () => {
  const zero = { data: { range: { from: "a", to: "b", days: 7 }, humains: 0, robots: 0, by_source: [], by_emplacement: [] } };
  const d = await boot({ visits: VISITS_FULL, geo: GEO_FULL, gsc: { data: { connected: false } }, lolly: zero, removed: { data: { total: 0, signed_up: 0, paid: 0, by_reason: [] } } });
  assert.match(d.els.lollyClics.innerHTML, /Aucun clic de vraie personne/);
  assert.match(d.els.removedVisits.innerHTML, /Aucune visite retirée/);
  const miss = { error: { code: "PGRST202", message: "Could not find the function" }, kind: "missing" };
  const d2 = await boot({ visits: VISITS_FULL, geo: GEO_FULL, gsc: { data: { connected: false } }, lolly: miss, removed: miss });
  assert.match(d2.els.lollyClics.innerHTML, /0084_admin_lolly_retirees\.sql/);
  assert.match(d2.els.removedVisits.innerHTML, /0084_admin_lolly_retirees\.sql/);
});

test("visites retirées : par raison, combien inscrites ou payantes, alerte si filtre trop large", async () => {
  const d = await boot({ visits: VISITS_FULL, geo: GEO_FULL, gsc: { data: { connected: false } }, lolly: LOLLY7, removed: REMOVED });
  const h = d.els.removedVisits.innerHTML;
  assert.match(h, />14</);
  assert.match(h, /visites retirées sur 7 jours/);
  assert.match(h, /1 s&#39;est quand même inscrite|1 s'est quand même inscrite/);
  assert.match(h, /0 a payé|0 ont payé|0 ont payé/);
  assert.match(h, /Robot ou navigateur automatique/);
  assert.match(h, /Robot déguisé en navigateur/);
  assert.match(h, /filtre trop large/);
  const clean = await boot({ visits: VISITS_FULL, geo: GEO_FULL, gsc: { data: { connected: false } }, lolly: LOLLY7,
    removed: { data: { total: 3, signed_up: 0, paid: 0, by_reason: [{ reason: "bot", sessions: 3, signed_up: 0, paid: 0 }] } } });
  assert.match(clean.els.removedVisits.innerHTML, /ne retirent que des robots et des tests/);
});

test("0082 : un remplacement de liste de sources introuvable est signalé (RAISE WARNING), jamais en silence", () => {
  const sql = read("supabase/migrations/0082_admin_sources.sql");
  assert.match(sql, /raise warning 'admin_sources 0082/);
  assert.match(sql, /position\(\$q\$'moteurs'\$q\$ in d\) = 0/);
});

test("session expirée : « reconnecte-toi » et le chargement se débloque ; période absente sans plantage", async () => {
  const exp = { error: { code: "PGRST301", message: "JWT expired" } };
  const d = await boot({ visits: exp, geo: exp, gsc: { data: { connected: false } } });
  assert.equal(d.els.stateErrorMsg.textContent, "Ta session a expiré : reconnecte-toi, puis touche Réessayer.");
  assert.equal(d.els.stateError.hidden, false);
  // Réponse sans « range » : pas de plantage.
  const d2 = await boot({ visits: { data: { totals: { ia: {}, google: {} }, by_ia: [], daily: [], landing_ia: [], landing_google: [] } }, geo: { data: [] }, gsc: { data: { connected: false } } });
  assert.match(d2.els.iaVisits.innerHTML, /Période récente/);
});
