"use strict";
// Analyse publique de 3 lignes des pages match (30/11/2026) : faits publics et
// un mot (lecture_publique), jamais un chiffre du moteur, jamais un champ payant.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const SEO = require("../scripts/seo-pages.js");
const SPLIT = require("../lib/public-data-split.js");
const PREMIUM = require("../lib/premium-fields.js");
const TPL = fs.readFileSync(path.join(ROOT, "match.html"), "utf8");

const NOW = new Date("2026-11-30T10:00:00Z");
function ligne(n, r, j) { return { rank: r, name: n, team_id: r, played: j, won: 5, drawn: 3, lost: 2, gd: 4, pts: 30 - r }; }
const MATCH = {
  id: 424243, league_key: "premier", league: "Premier League", date: "2026-12-05 21:00",
  home: { n: "Arsenal", id: 1 }, away: { n: "Chelsea", id: 2 },
  model_output_available: true, data_quality_score: 80, lecture_publique: "home_slight",
  classement: { standings: [ligne("Arsenal", 1, 12), ligne("Chelsea", 2, 12)] },
  form_home: ["W", "W", "D", "L", "W"].map((r, i) => ({ d: "2026-11-0" + (i + 1), opponent: "X" + i, score: "2-1", result: r, home: true })),
  form_away: ["L", "D", "L", "W", "L"].map((r, i) => ({ d: "2026-11-0" + (i + 1), opponent: "Y" + i, score: "0-1", result: r, home: false })),
  events_home: { goals_avg: "1.80", conceded_avg: "0.90", games: 12 },
  events_away: { goals_avg: "1.10", conceded_avg: "1.50", games: 12 },
  tendances: { over25_home: 6, over25_home_n: 10, over25_away: 3, over25_away_n: 10 },
  h2h: [{ d: "2026-03-01", home: "Chelsea", away: "Arsenal", s: "1-2", w: "2" }]
};

test("lecture_publique : 5 mots, seuils 0,30 et 0,10, pourcentages ou fractions", () => {
  const l = (p1, p2, pn) => SPLIT.lecturePublique({ id: 1, p1, p2, pn });
  assert.equal(l(60, 20, 20), "home_clear");
  assert.equal(l(50, 30, 20), "home_slight");
  assert.equal(l(36, 32, 32), "balanced");
  assert.equal(l(30, 45, 25), "away_slight");
  assert.equal(l(10, 60, 30), "away_clear");
  assert.equal(l(0.6, 0.2, 0.2), "home_clear", "fractions");
  assert.equal(SPLIT.lecturePublique({ id: 1 }), null, "sans moteur : rien");
  assert.equal(SPLIT.lecturePublique({ id: 1, lecture_publique: "balanced" }), "balanced", "copie assainie : garde son mot");
  assert.equal(SPLIT.lecturePublique({ id: 1, lecture_publique: "78" }), null, "valeur hors liste ignoree");
  assert.equal(SPLIT.lecturePublique({ id: 1, model_output_available: false, p1: 70, p2: 10, pn: 20 }), null, "sans analyse fiable");
  const pub = PREMIUM.stripPremium(SPLIT.withProbBand({ id: 5, home: { n: "A" }, away: { n: "B" }, pari_rec: "Over 2.5", model_probability: 71, p1: 50, pn: 20, p2: 30 }));
  assert.equal(pub.lecture_publique, "home_slight");
  assert.equal(pub.p1, 50, "p1 est ouvert depuis le 06/12/2026 (seul le pari est reserve)");
  assert.equal(pub.pari_rec, undefined, "le pari reste retire");
  assert.ok(!PREMIUM.PREMIUM_FIELDS.includes("lecture_publique"));
});

test("analyse : 3 lignes dans la langue de la page, sans cote ni pourcentage ni pari", () => {
  for (const d of ["fr", "en", "es", "pt", "gb", "za", "mx"]) {
    const lines = SEO.matchAnalysisLines(MATCH, d);
    assert.equal(lines.length, 3, d);
    const txt = lines.join(" ");
    assert.match(txt, /Arsenal/, d);
    assert.doesNotMatch(txt, /%|\d[.,]\d{2}\b|\bcote|\bodds|\bcuota|over [0-9]\.[0-9]|\bBTTS\b|\bvalue bet|\bmise\b|\bstake/i, d + " : mot ou chiffre interdit : " + txt);
    assert.doesNotMatch(txt, /[\u{1F300}-\u{1FAFF}☀-➿]/u, d + " : emoji");
    assert.doesNotMatch(txt, /—/, d + " : tiret long");
  }
  assert.match(SEO.matchAnalysisLines(MATCH, "fr")[2], /L'avis IASHARK : léger avantage pour Arsenal\. Dernière confrontation : Chelsea 1-2 Arsenal/);
  assert.match(SEO.matchAnalysisLines(MATCH, "en")[0], /1st/);
});

test("analyse : libelle L'avis IASHARK (jamais « Notre lecture », nom d'un contenu Pro), pluriels et orthographe", () => {
  for (const d of ["fr", "en", "es", "pt", "gb", "za", "mx"]) {
    assert.doesNotMatch(SEO.matchAnalysisLines(MATCH, d).join(" "), /Notre lecture|Our read|Nuestra lectura|nossa leitura/i, d);
  }
  assert.match(SEO.matchAnalysisLines(MATCH, "en")[2], /IASHARK's view: a slight edge for Arsenal/);
  assert.match(SEO.matchAnalysisLines(MATCH, "es")[2], /La opinión de IASHARK/);
  assert.match(SEO.matchAnalysisLines(MATCH, "pt")[2], /A opinião do IASHARK/);
  // Anglais américain pour /en/, britannique pour gb et za.
  const away = Object.assign({}, MATCH, { lecture_publique: "away_clear" });
  assert.match(SEO.matchAnalysisLines(away, "en")[2], /favorites/);
  assert.match(SEO.matchAnalysisLines(away, "gb")[2], /favourites/);
  // Francais : « 0,9 but » (singulier sous 2), « 1,8 but » aussi, « 2,1 buts » au pluriel.
  const buts = Object.assign({}, MATCH, { events_home: { goals_avg: "0.90", conceded_avg: "1.50" }, events_away: { goals_avg: "2.10", conceded_avg: "1.00" } });
  assert.match(SEO.matchAnalysisLines(buts, "fr")[1] + SEO.matchAnalysisLines(Object.assign({}, buts, { id: 424244 }), "fr")[1], /Arsenal marque 0,9 but et en encaisse 1,5 par match ; Chelsea marque 2,1 buts/);
  // 0 match a 3 buts ou plus : pluriel partout sauf en francais.
  const zero = Object.assign({}, MATCH, { id: 424244, tendances: { over25_home: 0, over25_home_n: 10, over25_away: 0, over25_away_n: 10 } });
  assert.match(SEO.matchAnalysisLines(zero, "en")[1], /have played 0 games/);
  assert.match(SEO.matchAnalysisLines(zero, "es")[1], /0 partidos/);
  assert.match(SEO.matchAnalysisLines(zero, "pt")[1], /0 jogos/);
  assert.match(SEO.matchAnalysisLines(zero, "mx")[1], /0 partidos/);
  assert.match(SEO.matchAnalysisLines(zero, "fr")[1], /0 match à 3 buts/);
});

test("analyse : une donnee abimee ne fait jamais planter la page (bloc absent, ancienne phrase)", () => {
  const casse = { id: 1, home: { n: "A" }, away: { n: "B" }, date: "2026-12-05 21:00", classement: { standings: 5 }, form_home: 7, h2h: "x", events_home: null, tendances: 3 };
  assert.deepEqual(SEO.matchAnalysisLines(casse, "fr"), []);
  const piege = { id: 1, home: { n: "A" }, away: { n: "B" }, get classement() { throw new Error("boum"); } };
  assert.doesNotThrow(() => SEO.matchAnalysisHtml(piege, "fr"));
  assert.equal(SEO.matchAnalysisHtml(piege, "fr"), "");
});

test("analyse : ligne sans donnees omise, moins de 2 lignes = pas de bloc", () => {
  const sansLecture = Object.assign({}, MATCH, { lecture_publique: undefined, h2h: [] });
  assert.equal(SEO.matchAnalysisLines(sansLecture, "fr").length, 2);
  const nu = { id: 1, home: { n: "A" }, away: { n: "B" }, date: "2026-12-05 21:00" };
  assert.equal(SEO.matchAnalysisHtml(nu, "fr"), "");
  const html = SEO.renderMatchPage(TPL, nu, "fr", { now: NOW });
  assert.match(html, /match_page\.(seo_analysis_available|model_unavailable_reason)/, "ancienne phrase en repli");
});

test("page match : analyse dans le HTML, date dans la langue de la page, aucun champ payant", () => {
  const leaky = Object.assign({}, MATCH, { pari_rec: "Over 2.5", kelly: 0.02, p1: 51, pn: 25, p2: 24, conf: 7, c1: "2.05", cn: "3.10", c2: "3.79" });
  const attendu = { fr: /5 décembre 2026/, en: /5 December 2026/, es: /5 de diciembre de 2026/, pt: /5 de dezembro de 2026/ };
  for (const d of ["fr", "en", "es", "pt"]) {
    const html = SEO.renderMatchPage(TPL, leaky, d, { now: NOW });
    assert.match(html, /<section class="analyse-publique"/, d);
    const h1 = html.indexOf("<h1"), ap = html.indexOf('class="analyse-publique"');
    assert.ok(h1 !== -1 && ap > h1, d + " : analyse sous le h1");
    const bloc = html.slice(html.indexOf('<section class="analyse-publique"'), html.indexOf("</section>", ap));
    assert.match(html.match(/<time data-seo-date[^>]*>[^<]*<\/time>/)[0], attendu[d], d + " : date");
    assert.doesNotMatch(bloc, /Over 2\.5|kelly|2\.05|3\.10|3\.79|51|%/, d + " : donnee privee dans l'analyse");
    const visible = html.replace(/<script>var PRELOADED_MATCH=[\s\S]*?<\/script>/, "");
    for (const f of PREMIUM.PREMIUM_FIELDS) assert.ok(!new RegExp('"' + f + '"\\s*:').test(visible), d + " : champ payant " + f + " dans le HTML");
    assert.doesNotMatch(visible, /Over 2\.5/, d);
  }
});

test("schema.org : SportsEvent conserve, WebPage autour, pas de FAQPage", () => {
  const html = SEO.renderMatchPage(TPL, Object.assign({}, MATCH, { stade: { nom: "Emirates Stadium" } }), "en", { now: NOW });
  const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  const ev = ld.find((b) => b["@type"] === "SportsEvent");
  const wp = ld.find((b) => b["@type"] === "WebPage");
  assert.ok(ev && wp && ld.some((b) => b["@type"] === "BreadcrumbList"));
  assert.equal(wp.mainEntity["@id"], ev["@id"]);
  assert.equal(wp.url, "https://iashark.com/en/match/424243.html");
  assert.equal(wp.inLanguage, "en");
  assert.ok(!ld.some((b) => b["@type"] === "FAQPage" || b["@type"] === "AggregateRating"));
});
