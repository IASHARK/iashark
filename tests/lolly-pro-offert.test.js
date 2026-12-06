"use strict";
// Page Lolly Bet et « Pro offert 1 mois » (11/11/2026, decision de Clement) :
// page /<version>/lolly.html, option sur le cadenas Pro de la page match, table
// pro_offert_demandes (migration 0074, RLS stricte, jamais d'auto-validation),
// liste a valider dans admin.html, clics mesures (data-track -> funnel_events).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const LP = require("../lib/lolly-page.js");
const H = require("../admin-dashboard.js");
const LOCALES = ["fr", "en", "es", "es-mx", "pt", "de", "it"];
const DIRS = ["fr", "en", "es", "gb", "za", "mx", "pt"];
const dict = (l) => JSON.parse(read("i18n/dict/" + l + ".json"));

test("identifiant Lolly : e-mail ou login, 3 a 120 caracteres, sans espace ni balise", () => {
  assert.equal(LP.identifiantValide("joueur@exemple.fr"), true);
  assert.equal(LP.identifiantValide("  Joueur_75  "), true);
  for (const v of ["", "ab", "a b c", "x".repeat(121), "<script>", null, undefined]) assert.equal(LP.identifiantValide(v), false, String(v));
});

test("etat du bloc Pro offert : compte d'abord, puis attente, valide, deja Pro, refus", () => {
  const futur = new Date(Date.now() + 864e5).toISOString(), passe = new Date(Date.now() - 864e5).toISOString();
  const co = { session: { user: { id: "u" } }, isPro: false };
  assert.equal(LP.etatPro(null, null), "sans_compte");
  assert.equal(LP.etatPro({ session: null }, { statut: "en_attente" }), "sans_compte");
  assert.equal(LP.etatPro(co, null), "a_declarer");
  assert.equal(LP.etatPro(co, { statut: "en_attente" }), "en_attente");
  assert.equal(LP.etatPro({ ...co, isPro: true }, { statut: "valide", pro_jusqu_au: futur }), "valide");
  assert.equal(LP.etatPro({ ...co, isPro: true }, null), "deja_pro");
  assert.equal(LP.etatPro(co, { statut: "valide", pro_jusqu_au: passe }), "a_declarer");
  assert.equal(LP.etatPro(co, { statut: "refuse" }), "refuse");
  assert.equal(LP.erreurCle({ message: "pro_offert_deja_demande" }), "deja");
  assert.equal(LP.erreurCle({ message: "pro_offert_trop_de_demandes" }), "trop");
  assert.equal(LP.erreurCle({ message: "autre" }), "envoi");
});

test("page : bouton vers /go/lolly/site, 18+, aucun texte utilisateur en innerHTML", () => {
  const src = read("lolly.html"), js = read("lib/lolly-page.js");
  assert.ok((src.match(/href="\/go\/lolly\/site"/g) || []).length >= 2);
  assert.match(src, /rel="sponsored noopener"/);
  assert.match(src, /18\+/);
  assert.match(src, /id="pro-offert"/);
  assert.doesNotMatch(js, /\.innerHTML\s*=|insertAdjacentHTML/);
  assert.match(js, /lien\("inscription\.html\?next="/);
  assert.match(js, /from\(TABLE\)\.insert\(\{ identifiant: v, partenaire: "lolly" \}\)/);
});

test("migration 0074 : RLS stricte, jamais d'auto-validation, Pro par le plan famille, fin automatique", () => {
  const sql = read("supabase/migrations/0074_pro_offert_lolly.sql");
  assert.match(sql, /alter table public\.pro_offert_demandes enable row level security;/);
  assert.match(sql, /for select to authenticated\s+using \(user_id = auth\.uid\(\)\)/);
  assert.match(sql, /for insert to authenticated\s+with check \(user_id = auth\.uid\(\) and statut = 'en_attente'/);
  assert.doesNotMatch(sql, /create policy[^;]*for (update|delete|all)/i, "aucune modification ni suppression par la personne");
  assert.match(sql, /revoke all on public\.pro_offert_demandes from public, anon, authenticated;/);
  assert.doesNotMatch(sql, /grant [^;]*pro_offert_demandes to [^;]*anon/);
  assert.match(sql, /grant insert \(identifiant, partenaire\) on public\.pro_offert_demandes to authenticated;/);
  // Le declencheur remet la demande en attente, quoi que le navigateur envoie.
  assert.match(sql, /new\.statut := 'en_attente';/);
  assert.match(sql, /new\.pro_jusqu_au := null;/);
  // Seul un admin decide ; le Pro s'ouvre par le plan famille (0032), pour un compte gratuit seulement.
  const decider = sql.slice(sql.indexOf("function public.admin_pro_offert_decider"));
  assert.match(decider, /if not public\.admin_is_admin\(\) then/);
  assert.match(decider, /update public\.users set plan = 'famille' where id = d\.user_id and plan = 'free';/);
  assert.match(decider, /interval '1 month'/);
  assert.match(sql, /function public\.admin_pro_offert_demandes\(\)[\s\S]*?if not public\.admin_is_admin\(\) then/);
  // Fin du mois : seulement les comptes qui etaient gratuits et toujours en famille.
  assert.match(sql, /if r\.plan_avant = 'free' then\s+update public\.users set plan = 'free' where id = r\.user_id and plan = 'famille';/);
  assert.match(sql, /set_config\('iashark\.allow_plan_change', 'on', true\)/);
  assert.match(sql, /cron\.schedule\('pro-offert-fin'/);
  assert.match(sql, /revoke all on function public\.pro_offert_fin\(\) from public, anon, authenticated;/);
});

test("admin : liste a verifier, Valider / Refuser seulement en attente, texte de la personne echappe", () => {
  assert.deepEqual(H.proOffertActions("en_attente").map((a) => a.to), ["valide", "refuse"]);
  assert.deepEqual(H.proOffertActions("valide"), []);
  assert.deepEqual(H.proOffertActions("refuse"), []);
  const l = H.proOffertTri([
    { id: "a", statut: "valide", created_at: "2026-11-11T10:00:00Z" },
    { id: "b", statut: "en_attente", created_at: "2026-11-10T10:00:00Z" },
    { id: "c", statut: "en_attente", created_at: "2026-11-11T09:00:00Z" },
    null
  ]);
  assert.deepEqual(l.map((x) => x.id), ["c", "b", "a"]);
  assert.deepEqual(H.proOffertCompte(l), { en_attente: 2, valide: 1, refuse: 0 });
  const html = read("admin.html"), js = read("admin-dashboard.js");
  assert.match(html, /id="proOffertBloc"[^>]*|data-screen="partenaires" id="proOffertBloc"/);
  assert.match(html, /<div id="proOffert">/);
  assert.match(html, /id="proOffertTodo"/);
  assert.match(js, /rpc\("admin_pro_offert_decider", \{ p_id: id, p_statut: to, p_note: null \}\)/);
  assert.match(js, /esc\(d\.identifiant \|\| "Identifiant vide"\)/);
  assert.match(js, /loadPartners\(\);\n\s+loadProOffert\(\);/);
});

test("migration 0077 : clic note cote serveur, demande refusee sans clic, jamais d'auto-validation", () => {
  const sql = read("supabase/migrations/0077_pro_offert_clic.sql");
  assert.match(sql, /alter table public\.pro_offert_clics enable row level security;/);
  assert.match(sql, /revoke all on public\.pro_offert_clics from public, anon, authenticated;/);
  assert.doesNotMatch(sql, /create policy/i, "aucun acces direct a la table des clics");
  // Seule la fonction de marquage est ouverte a la cle publique ; les deux autres demandent un compte.
  assert.match(sql, /grant execute on function public\.pro_offert_clic_marquer\(uuid\) to anon, authenticated;/);
  assert.match(sql, /revoke all on function public\.pro_offert_clic_preparer\(\) from public, anon;/);
  assert.match(sql, /revoke all on function public\.pro_offert_clic_declarer\(\) from public, anon;/);
  assert.match(sql, /set clique_le = coalesce\(clique_le, now\(\)\) where id = p_jeton;/);
  // Le declencheur refuse sans clic, et recopie « vu » ou « declare » sur la demande.
  const ctl = sql.slice(sql.indexOf("function public.pro_offert_demandes_controle"), sql.indexOf("-- Admin :"));
  assert.match(ctl, /if not found or \(c\.clique_le is null and c\.declare_le is null\) then\s+raise exception 'pro_offert_sans_clic'/);
  assert.match(ctl, /new\.clic := public\.pro_offert_clic_etat_de\(c\);/);
  assert.match(ctl, /new\.statut := 'en_attente';/);
  assert.match(ctl, /pro_offert_deja_demande/);
  assert.doesNotMatch(sql, /set plan = /, "aucune ouverture de Pro ici : la validation reste dans admin_pro_offert_decider");
  assert.match(sql, /d\.fin_appliquee_le, d\.clic, d\.clic_le, u\.email/);
  // Admin : la mention suit le clic.
  assert.equal(H.proOffertClic("vu"), "clic sur notre lien vu");
  assert.match(H.proOffertClic("declare"), /^CLIC NON VU/);
  assert.match(H.proOffertClic(null), /avant le contrôle/);
  assert.match(read("admin-dashboard.js"), /facts\.push\(H\.proOffertClic\(d\.clic\)\);/);
});

test("06/12/2026 : le Pro offert Lolly est retire du site (page, cadenas, inscription, compte) ; la banniere des matchs reste", () => {
  const fs = require("fs"), path = require("path");
  const R = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
  for (const d of ["fr", "en", "es", "pt", "gb", "mx", "za"]) assert.ok(!fs.existsSync(path.join(__dirname, "..", d, "lolly.html")), d + "/lolly.html retiree");
  assert.match(R("_redirects"), /^\/lolly\.html\s+\/fr\/\s+301!/m);
  assert.ok(!/carteProOffert|prooffert/.test(R("match-page.js")), "plus de carte Pro offert sur la page match");
  assert.ok(!/signup_pro_title/.test(R("inscription.html")), "plus de proposition a l'inscription");
  assert.ok(/bk_partner/.test(R("match-page.js")), "la banniere partenaire reste sur la page match");
});
