"use strict";
// Regle du 06/12/2026 (Clement : « tu caches juste le marche qu'on donne, c'est tout ») :
// les chiffres du modele et les analyses sont OUVERTS, le PARI recommande (marche, choix, cote,
// chance, valeur) ne doit etre dans AUCUN fichier public : data-home.json, match/<id>.json,
// pages /<langue>/match/<id>.html (balises, JSON-LD, resume), sitemaps. Test sur un match
// construit complet, passe dans la meme chaine que le pipeline.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const SEO = require("../scripts/seo-pages.js");
const SPLIT = require("../lib/public-data-split.js");
const PREMIUM = require("../lib/premium-fields.js");
const TPL = fs.readFileSync(path.join(ROOT, "match.html"), "utf8");
const NOW = new Date("2026-12-05T10:00:00Z");

// Marqueurs uniques : si l'un d'eux apparait dans un fichier public, le pari fuit.
const PARI = "PARISECRET Plus de 2,5 buts";
const MARCHE = "MARCHESECRET_over25";
const COTE = "1.8734";
const SECRETS = [PARI, MARCHE, COTE, "VERDICTSECRET", "CONSEILSECRET", "OPTIONSECRET", "PANNEAUSECRET", "V3SECRET", "SAFESECRET"];

function ligne(n, r, j) { return { rank: r, name: n, team_id: r, played: j, won: 5, drawn: 3, lost: 2, gd: 4, pts: 30 - r }; }
function construit(id, offert) {
  return {
    id: id, league_key: "premier", league: "Premier League", date: "2026-12-06 21:00", is_free: offert,
    home: { n: "Arsenal", id: 1 }, away: { n: "Chelsea", id: 2 },
    has_signal: true, model_output_available: true, data_quality_score: 80,
    classement: { standings: [ligne("Arsenal", 1, 12), ligne("Chelsea", 2, 12)] },
    form_home: ["W", "W", "D", "L", "W"].map((r, i) => ({ d: "2026-11-0" + (i + 1), opponent: "X" + i, score: "2-1", result: r, home: true })),
    form_away: ["L", "D", "L", "W", "L"].map((r, i) => ({ d: "2026-11-0" + (i + 1), opponent: "Y" + i, score: "0-1", result: r, home: false })),
    events_home: { goals_avg: "1.80", conceded_avg: "0.90", games: 12 },
    events_away: { goals_avg: "1.10", conceded_avg: "1.50", games: 12 },
    tendances: { over25_home: 6, over25_home_n: 10, over25_away: 3, over25_away_n: 10 },
    h2h: [{ d: "2026-03-01", home: "Chelsea", away: "Arsenal", s: "1-2", w: "2" }],
    // OUVERT : chiffres du modele, analyses, buteurs, simulation.
    p1: 48.5, pn: 27.5, p2: 24, po25: 61, btts: 55, lambda_h: 1.7, lambda_a: 1.1, mc_scores: [{ s: "2-1", p: 11 }],
    contexte: "Choc du haut de tableau.", scenario: { phase1: "Debut prudent.", phase2: "Arsenal accelere.", phase3: "Fin ouverte." },
    top_scorers: [{ name: "Ame Player9", goal_threat_score: 0.91 }], reliability: 72,
    sim_resume: { base: 10000, victoire_dom: 4850 }, lecture_match: "Match ouvert.", stats_iashark: { arbitre: { nom: "Z", n: 9 } },
    // RESERVE : le pari et tout ce qui le copie. Les textes qui le justifient le citent (comme l'IA le fait
    // dans update-data.yml : « les stats qui justifient ce marche ») : ils ne doivent sortir nulle part.
    analyse_card: "Les stats justifient " + PARI + " a " + COTE + ".", analyse_card_i18n: { en: "Stats back " + PARI },
    facteur_x: "Le signal qui justifie " + PARI + " : 1,8 but par match.", facteur_x_i18n: { en: "Signal for " + PARI },
    decision_factors: ["Pourquoi " + PARI, "Cote " + COTE],
    pari_rec: PARI, cote_rec: Number(COTE), market_id: MARCHE, marche: MARCHE, model_probability: 61.3, conf: 6.1,
    kelly: 0.031, edge: 4.2, verdict_shark: "VERDICTSECRET", conseil_public: "CONSEILSECRET",
    option_cote: { pari: "OPTIONSECRET", cote: 2.4 }, marches_panneau: { nb: 3, lignes: ["PANNEAUSECRET"] },
    v3_pari: { pari: "V3SECRET" }, v3_marches: [{ cle: "V3SECRET" }], paris_safe: [{ pari: "SAFESECRET" }],
    chance_iashark: 61, cote_bookmaker: Number(COTE), pronostic: { issue: PARI, cote: Number(COTE) },
  };
}

function scanner(dir) {
  const out = [];
  (function walk(d) {
    fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p); else out.push(p);
    });
  })(dir);
  return out;
}

test("le pari recommande ne sort dans aucun fichier public ; chiffres et analyses du modele, eux, sont ouverts", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "iashark-pari-"));
  try {
    fs.copyFileSync(path.join(ROOT, "_redirects"), path.join(root, "_redirects"));
    // Meme chaine que le pipeline : copie assainie de chaque match (match offert compris), puis fichiers decoupes.
    const bruts = [construit(900001, false), construit(900002, true)];
    const publics = bruts.map((m) => PREMIUM.stripPremium(m));
    SPLIT.writePublicSplit(fs, publics, { generated_at: "2026-12-05T05:00:00Z", derbyIndex: null }, root);
    SEO.writeSeoPages(publics, { root, today: "2026-12-05", tpl: TPL, now: NOW, hubDirs: ["fr"] });
    SEO.writeFrMatchSitemap(root, "2026-12-05", NOW);
    SEO.writeSeoSitemaps(root, "2026-12-05", NOW);
    // PRELOADED_MATCH des pages statiques et JSON-LD
    publics.forEach((m) => {
      fs.writeFileSync(path.join(root, "preloaded-" + m.id + ".json"), JSON.stringify(SPLIT.preloadedMatch(m)));
      for (const d of ["fr", "en", "es", "pt", "gb", "za", "mx"]) {
        fs.writeFileSync(path.join(root, "jsonld-" + d + "-" + m.id + ".json"), SEO.matchJsonLd(m, d, { now: NOW }));
      }
    });

    const fichiers = scanner(root).filter((f) => !/_redirects$/.test(f));
    assert.ok(fichiers.some((f) => /data-home\.json$/.test(f)), "data-home.json ecrit");
    assert.ok(fichiers.some((f) => /match[\\/]900001\.json$/.test(f)), "match/<id>.json ecrit");
    assert.ok(fichiers.some((f) => /match[\\/]900001\.html$/.test(f)), "page match ecrite");
    assert.ok(fichiers.some((f) => /sitemap/.test(f)), "sitemap ecrit");
    for (const f of fichiers) {
      const txt = fs.readFileSync(f, "utf8");
      for (const s of SECRETS) assert.ok(!txt.includes(s), "fuite du pari (" + s + ") dans " + path.relative(root, f));
    }

    // Ouvert : un visiteur lit les chiffres du modele dans les fichiers publics, match offert compris.
    const liste = JSON.parse(fs.readFileSync(path.join(root, "data-home.json"), "utf8"));
    const detail = JSON.parse(fs.readFileSync(path.join(root, "match", "900001.json"), "utf8"));
    for (const k of ["p1", "pn", "p2", "po25", "btts", "contexte", "top_scorers", "sim_resume", "lecture_match"]) {
      assert.ok(detail[k] != null, "ouvert dans match/<id>.json : " + k);
    }
    assert.equal(detail.p1, 48.5);
    assert.ok(liste.matchs.length === 2 && liste.matchs.every((m) => m.p1 === 48.5), "probabilites ouvertes dans data-home.json");
    // Le match offert du jour reste offert : son flag est conserve (le pari est servi par match-data aux comptes).
    assert.equal(liste.matchs.find((m) => m.id === 900002).is_free, true);
    assert.deepEqual(PREMIUM.premiumLeaks(detail), []);
    // Reserve : aucun champ du pari, sur aucun match.
    for (const m of liste.matchs.concat([detail])) {
      for (const k of PREMIUM.PREMIUM_FIELDS) assert.equal(m[k], undefined, k + " reserve, absent du fichier public");
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("la liste reservee ne couvre QUE le pari : aucun champ de la liste ouverte n'y figure", () => {
  for (const k of PREMIUM.OPEN_MODEL_FIELDS) assert.ok(!PREMIUM.PREMIUM_FIELDS.includes(k), k + " doit etre ouvert");
  for (const k of ["pari_rec", "cote_rec", "market_id", "marche", "model_probability", "conf", "verdict_shark", "conseil_public",
    "paris_safe", "v3_pari", "v3_marches", "option_cote", "marches_panneau", "chance_iashark", "cote_bookmaker", "pronostic"]) {
    assert.ok(PREMIUM.PREMIUM_FIELDS.includes(k), k + " doit rester reserve");
  }
});
