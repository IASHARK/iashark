"use strict";
// LISTE UNIQUE DES CHAMPS PREMIUM D'UN MATCH (audit fuite de donnees, 14/09/2026).
//
// REGLE DU 06/12/2026 (decision de Clement : « tu caches juste le marche qu'on donne, c'est tout ») :
// SEUL LE PARI RECOMMANDE de chaque match est reserve aux payeurs : son marche, son choix, sa cote, sa
// chance, sa valeur et tout ce qui le copie (liste PREMIUM_FIELDS ci-dessous). Les chiffres du modele
// (probabilites 1X2, buts, BTTS, scores, simulation), les analyses ecrites, les fiabilites, les buteurs
// probables, les 10 000 matchs, le film et la lecture du match sont OUVERTS a tous les visiteurs
// (liste OPEN_MODEL_FIELDS : lisibles dans les fichiers publics). Le match offert du jour reste offert :
// son pari est servi aux comptes connectes par la fonction match-data (appel_sans_compte pour la tranche
// visiteur), comme avant. Avant le 06/12/2026, TOUTE sortie du modele etait reservee (decision du
// 14/09/2026, rappelee dans match-data/index.ts).
// "Pari recommande" = pari_rec, cote_rec, market_id/marche, model_probability et conf (la chance du
// pari), kelly/edge/val/vbet/hot/risque/mise (sa valeur), verdict_shark, conseil_public, paris_safe et
// paris_risque (copies du pari), v3_pari, pronostic, option_cote, marches_panneau et v3_marches (les
// autres marches proposes), chance_iashark, la cote du bookmaker et ses releves.
//
// Restent publics aussi :
//   - PUBLIC_TEASER : has_signal, no_signal, no_signal_label,
//     data_quality_score/label, model_output_available, analysis_tier - de
//     quoi dire "une analyse existe" ;
//   - PUBLIC_FACT : equipes, date, stade, meteo, classement, forme, H2H,
//     blessures, compositions, historique joueurs, statistiques d'equipe,
//     cotes brutes des bookmakers (donnee de marche, pas notre produit).
//
// ATTENTION AUX TEXTES : contexte, scenario et lecture_match sont ouverts (analyse_card, facteur_x et
// decision_factors justifient le pari : reserves depuis le controle du 06/12) ; le pipeline ne
// doit jamais y citer le pari recommande (tests/pari-jamais-public.test.js lit chaque champ ouvert d'un
// match construit et cherche le marche, le choix et la cote du pari).
//
// Utilisee par : le pipeline (.github/workflows/update-data.yml, CHAMPS_PREMIUM et premium_fields),
// lib/public-data-split.js, scripts/split-public-data.js, scripts/seo-pages.js et les tests.
// supabase/functions/match-data/index.ts (Deno) en garde une copie litterale : tests/premium-fields-sync.test.js
// verifie que les deux listes sont identiques.

// Champs qui ont leur propre colonne dans match_premium_data
// (migrations 0002, 0013, 0018). Ceux du pari, et facteur_x : l'IA l'ecrit pour justifier le pari
// retenu (« le signal qui justifie ce marche », update-data.yml) : il le laisse deviner (controle du 06/12).
const PREMIUM_COLUMN_FIELDS = [
  "pari_rec", "cote_rec", "model_probability", "markets_compared", "market_id", "marche",
  "kelly", "edge", "verdict_shark", "facteur_x", "dropping_odds", "player_markets",
];

// Traductions des textes premium : raw_response.narrative_i18n (lib/narrative-i18n.js).
// Le verdict et facteur_x parlent du pari : leurs traductions sont reservees aussi.
const PREMIUM_NARRATIVE_I18N_FIELDS = ["facteur_x_i18n", "verdict_shark_i18n"];

// Champs reserves sans colonne dediee : persistes ensemble dans match_premium_data.premium_fields
// (migration 0020), rendus aux payeurs par la fonction match-data.
const PREMIUM_PAYLOAD_FIELDS = [
  // conf = model_probability / 10 : la chance du PARI recommande.
  "conf",
  // Valeur, risque, mise : ils designent le pari.
  "paris_safe", "paris_risque", "vbet", "val", "hot", "risque", "mise",
  "pick_downgrade", "odds_available", "is_canonical_pick",
  // Conseil public : le pari redige. analyse_card (« les stats qui justifient ce marche ») et
  // decision_factors (raisons du pari, lib/moteur-v3.js) designent le pari : reserves (controle du 06/12).
  "conseil_public", "conseil_public_i18n",
  "analyse_card", "analyse_card_i18n", "decision_factors",
  // Moteur v3 : le pari, tous les marches proposes, leur suivi (cotes).
  "v3_pari", "v3_marches", "v3_suivi",
  // Une seule source de chiffres (lib/chance-iashark.js) et une seule cote (lib/cote-anj.js) : ceux du pari.
  "chance_iashark", "chance_iashark_source",
  "cote_bookmaker", "cote_source", "cote_releve_a", "sans_marge_anj",
  // Un pronostic sur chaque match (lib/pronostic.js) : issue, chance, cote, selection ou non.
  "pronostic",
  "marches_flux",
  // Option « cote plus haute » et correction de la chance affichee : le pari.
  "option_cote", "chance_correction",
  // Panneau « Marches » (lib/marches-panneau.js) : les autres marches proposes.
  "marches_panneau",
];

// CHIFFRES ET ANALYSES DU MODELE OUVERTS A TOUS (06/12/2026). Jamais reserves : lisibles dans data.json,
// data-home.json, match/<id>.json et les pages. Ce sont les anciens champs reserves du 14/09/2026 qui ne
// designent pas le pari. Le test tests/pari-jamais-public.test.js garantit que ni eux ni les textes qu'ils
// portent ne laissent voir le pari recommande.
const OPEN_MODEL_FIELDS = [
  // Probabilites et sorties chiffrees du modele (1X2, buts, BTTS, scores, simulation, xG, ...).
  "p1", "pn", "p2", "po15", "po25", "btts", "lambda_h", "lambda_a",
  "market_aware_p1", "market_aware_pN", "market_aware_p2",
  "market_consensus_p1", "market_consensus_pN", "market_consensus_p2",
  "mc_scores", "scores", "simulation_count",
  // Fiabilite detaillee et notes internes du moteur.
  "reliability", "model_agreement", "crit_home", "crit_away", "elo_signal",
  // Analyse redigee et ses traductions.
  "contexte", "contexte_i18n", "scenario", "scenario_i18n",
  "scenario_15min", "sim_15min", "risk_principal",
  // Buteurs probables et moteur v3 (fiabilite, buteurs).
  "top_scorers", "v3_fiabilite", "v3_buteurs",
  // Stats IASHARK, lecture du match, simulation 10 000 fois, jumeaux, qui ouvre le score.
  "stats_iashark", "lecture_match", "sim_resume", "jumeaux", "premier_but", "v3_premiers_buteurs",
];

// Champs INTERNES au calcul : jamais dans un fichier public (meme le match offert) ni dans
// premium_fields. pinnacle_snapshot porte des cotes Pinnacle, operateur non agree en France
// (garde-fou du 04/10/2026 : jamais bet365 ni Pinnacle affiches en France). Retires par le
// pipeline au moment d'ecrire les fichiers publics (update-data.yml, matchsPublics) ; les
// fonctions de ce module ne changent pas.
// remplacement_gel (04/10/2026) : trace d'une exception au gel (ancien pari publie, lib/pick-freeze.js),
// lue par l'historique seulement (masquee jusqu'au coup d'envoi).
const INTERNAL_FIELDS = ["pinnacle_snapshot", "remplacement_gel"];
// Copie sans les champs internes (le meme objet s'il n'en a pas).
function sansChampsInternes(m) {
  if (!m || typeof m !== "object" || !INTERNAL_FIELDS.some(function (k) { return own(m, k); })) return m;
  const copie = {};
  Object.keys(m).forEach(function (k) { if (INTERNAL_FIELDS.indexOf(k) === -1) copie[k] = m[k]; });
  return copie;
}

const PREMIUM_FIELDS = PREMIUM_COLUMN_FIELDS.concat(PREMIUM_NARRATIVE_I18N_FIELDS, PREMIUM_PAYLOAD_FIELDS);

// Controle recursif : cles premium qui ne doivent apparaitre A AUCUNE
// profondeur d'un match non offert. Les noms trop generiques pour etre
// cherches en profondeur (fatigue.val, par exemple) ne sont verifies qu'au
// premier niveau.
const TOP_LEVEL_ONLY = ["val", "hot", "scores", "risque", "mise", "scenario", "edge", "marche", "btts", "p1", "p2", "pn"];
// conf_bucket : tranche de conf (historique) ; model_probability_pct :
// probabilite de la SAFE_PICK (run_output). Jamais dans un match public.
// Tickets du jour (04/10/2026, regles-tickets.md §6) : jamais dans un fichier public, a
// aucune profondeur (servis seulement par la fonction tickets-du-jour, selon le niveau).
// 06/12/2026 : les buteurs probables et leurs composantes (goal_threat_score...) et analyse_i18n sont ouverts.
const NESTED_MODEL_KEYS = ["conf_bucket", "model_probability_pct",
  "tickets_du_jour", "selection_or", "buteur_du_jour", "jambes"];
const DEEP_PREMIUM_KEYS = PREMIUM_FIELDS.filter(function (k) { return TOP_LEVEL_ONLY.indexOf(k) === -1; }).concat(NESTED_MODEL_KEYS);

function isFree(m) { return !!m && m.is_free === true; }
function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

// Champs reserves aux Pro SANS EXCEPTION, meme sur le match offert. Decision de Clement du
// 04/10/2026 : sur le match offert, un compte gratuit connecte voit TOUT (« si ce match se jouait
// 10 000 fois », le film du match, qui ouvre le score, « Et si », les joueurs, l'arbitre, notre
// lecture...) SAUF le panneau « Marches » et ses sources (marches_panneau, v3_marches, marches_flux).
// Copie : supabase/functions/match-data/index.ts (CHAMPS_PRO_SEULEMENT, tests/premium-fields-sync.test.js).
// Historique : 29/09 simulation 15 min (S2), 30/09 stats_iashark et lecture_match, 04/10 matin
// premier_but, v3_premiers_buteurs, sim_resume et jumeaux : tous rendus au compte gratuit sur le
// match offert par la decision du 04/10/2026 (ils ne sont plus jamais dans un fichier public).
const PRO_ONLY_FIELDS = ["marches_panneau", "v3_marches", "marches_flux"];
// Anciens champs du calcul (mise conseillee, Kelly, « value bet ») : jamais
// publies, meme sur le match offert (decision de Clement du 30/09/2026 : ni
// mise ni valeur nulle part ; audit V3 du 02/10/2026, point I8).
const NEVER_PUBLIC_FIELDS = ["mise", "kelly", "vbet"];
const RETIRES_DU_MATCH_OFFERT = PRO_ONLY_FIELDS.concat(NEVER_PUBLIC_FIELDS);
// Copie d'un match offert sans les champs Pro seulement (le meme objet s'il n'en a pas) : ce que
// la fonction match-data sert a un compte gratuit connecte sur le match offert.
function sansChampsPro(m) {
  if (!m || typeof m !== "object" || !RETIRES_DU_MATCH_OFFERT.some(function (k) { return own(m, k); })) return m;
  const copie = {};
  Object.keys(m).forEach(function (k) { if (RETIRES_DU_MATCH_OFFERT.indexOf(k) === -1) copie[k] = m[k]; });
  return copie;
}
// REPLI SANS TABLE PROTEGEE (cle service role absente, update-data.yml#PEUT_PROTEGER) : les analyses
// restent dans le fichier public, lisible SANS compte (sinon un abonne ne verrait plus rien), mais
// jamais ces champs-la : le detail du match (simulation, film, qui ouvre le score, jumeaux, Stats
// IASHARK, lecture du match), le panneau Marches et les champs jamais publics.
// 06/12/2026 : le detail du match (simulation, film, qui ouvre le score, jumeaux, Stats IASHARK, lecture) est
// ouvert a tous : il n'est plus retire ici.
const RETIRES_SANS_TABLE = RETIRES_DU_MATCH_OFFERT.slice();
function sansChampsReserves(m) {
  if (!m || typeof m !== "object" || !RETIRES_SANS_TABLE.some(function (k) { return own(m, k); })) return m;
  const copie = {};
  Object.keys(m).forEach(function (k) { if (RETIRES_SANS_TABLE.indexOf(k) === -1) copie[k] = m[k]; });
  return copie;
}

// Copie publique d'un match : champs premium retires, match offert COMPRIS (04/10/2026).
// has_signal dit "une analyse existe" sans la nommer (conserve s'il existe deja).
function stripPremium(m) {
  if (!m || typeof m !== "object") return m;
  const copie = {};
  Object.keys(m).forEach(function (k) { if (PREMIUM_FIELDS.indexOf(k) === -1) copie[k] = m[k]; });
  if (!own(copie, "has_signal")) copie.has_signal = !!(m.pari_rec && !m.no_signal);
  return copie;
}

// Champs premium de premier niveau presents sur un match d'un fichier public (match offert compris
// depuis le 04/10/2026).
function premiumLeaks(m) {
  if (!m || typeof m !== "object") return [];
  return PREMIUM_FIELDS.filter(function (k) { return own(m, k); });
}

function isMatchLike(o) { return !!o && typeof o === "object" && !Array.isArray(o) && o.id != null && !!o.home && !!o.away; }

// Parcourt n'importe quelle valeur (fichier public entier, match isole) et
// renvoie les chemins des champs premium trouves dans des matchs (offert compris
// depuis le 04/10/2026), au premier niveau comme en profondeur.
function deepPremiumLeaks(value, basePath) {
  const out = [];
  function scanNested(v, p) {
    if (Array.isArray(v)) { v.forEach(function (x, i) { scanNested(x, p + "[" + i + "]"); }); return; }
    if (!v || typeof v !== "object") return;
    Object.keys(v).forEach(function (k) {
      if (DEEP_PREMIUM_KEYS.indexOf(k) !== -1) out.push(p + "." + k);
      scanNested(v[k], p + "." + k);
    });
  }
  function visit(v, p) {
    if (Array.isArray(v)) { v.forEach(function (x, i) { visit(x, p + "[" + i + "]"); }); return; }
    if (!v || typeof v !== "object") return;
    if (isMatchLike(v)) {
      const mp = p + "#" + v.id;
      premiumLeaks(v).forEach(function (k) { out.push(mp + "." + k); });
      Object.keys(v).forEach(function (k) { if (PREMIUM_FIELDS.indexOf(k) === -1) scanNested(v[k], mp + "." + k); });
      return;
    }
    Object.keys(v).forEach(function (k) { visit(v[k], p ? p + "." + k : k); });
  }
  visit(value, basePath || "");
  return out;
}

// Contenu de match_premium_data.premium_fields pour un match complet.
function premiumPayload(m) {
  const out = {};
  if (!m || typeof m !== "object") return out;
  PREMIUM_PAYLOAD_FIELDS.forEach(function (k) { if (own(m, k) && m[k] !== undefined) out[k] = m[k]; });
  return out;
}

// ---------------------------------------------------------------------------
// historique.json (fichier commite dans le depot) : une prediction encore en
// attente (scheduled/pending) porte le pari d'un match a venir. Le pari, la
// cote et la probabilite sont retires du fichier, match offert COMPRIS depuis le
// 04/10/2026 (son pari n'est plus public avant le match) ; la version complete
// vit dans predictions_archive (service role) et y est relue avant le reglement
// (rehydratePredictions). Meme regle pour le pari d'un match REPORTE (annule,
// marque reporte : true) : le match peut encore se jouer plus tard.
const PENDING_REDACTED_FIELDS = ["prediction", "cote", "model_probability", "conf", "conf_bucket", "market", "reliability"];

function isPending(p) { return !!p && (p.result === "scheduled" || p.result === "pending"); }
function estReporte(p) { return !!p && p.result === "void" && p.reporte === true; }

// freeFixtureIds : ignore depuis le 04/10/2026 (le match offert n'est plus une exception), garde pour
// les anciens appels.
// Trace d'une exception au gel (remplacement : { motif, le, ancien }) : l'ancien pari reste masque
// (ancien: null, ancien_masque: true) tant que le match n'est pas regle ; il est relu dans la ligne
// premium (raw_response.remplacement) avant le reglement (rehydrateRemplacements).
function masquerRemplacement(p) {
  if (!p || !p.remplacement || typeof p.remplacement !== "object" || !p.remplacement.ancien) return p;
  return Object.assign({}, p, { remplacement: Object.assign({}, p.remplacement, { ancien: null, ancien_masque: true }) });
}
function redactPendingPredictions(predictions, freeFixtureIds) { // eslint-disable-line no-unused-vars
  return (Array.isArray(predictions) ? predictions : []).map(function (p) {
    if (!isPending(p) && !estReporte(p)) return p;
    p = masquerRemplacement(p);
    if (p.fixture_id == null) return p; // sans identifiant, impossible a relire depuis l'archive : laisse tel quel
    const copie = {};
    Object.keys(p).forEach(function (k) { if (PENDING_REDACTED_FIELDS.indexOf(k) === -1) copie[k] = p[k]; });
    copie.redacted = true;
    return copie;
  });
}

// Complete EN PLACE les predictions masquees depuis les lignes de
// predictions_archive ({fixture_id, prediction, cote, ...}). Renvoie le
// nombre de predictions completees ; celles sans ligne d'archive restent
// masquees (jamais de pari invente).
function rehydratePredictions(predictions, archiveRows) {
  const parId = {};
  (archiveRows || []).forEach(function (r) { if (r && r.fixture_id != null) parId[String(r.fixture_id)] = r; });
  let n = 0;
  (predictions || []).forEach(function (p) {
    if (!p || !p.redacted) return;
    const r = parId[String(p.fixture_id)];
    if (!r || !r.prediction) return;
    PENDING_REDACTED_FIELDS.forEach(function (k) { if (r[k] !== undefined && r[k] !== null) p[k] = r[k]; });
    delete p.redacted;
    n++;
  });
  return n;
}

// Complete EN PLACE l'ancien pari masque d'une exception au gel depuis les lignes premium
// ({ fixture_id, raw_response: { remplacement: { ancien } } }). Jamais invente. -> nombre complete.
function rehydrateRemplacements(predictions, premiumRows) {
  const parId = {};
  (premiumRows || []).forEach(function (r) {
    const rem = r && r.raw_response && typeof r.raw_response === "object" ? r.raw_response.remplacement : null;
    if (r && r.fixture_id != null && rem && rem.ancien) parId[String(r.fixture_id)] = rem.ancien;
  });
  let n = 0;
  (predictions || []).forEach(function (p) {
    if (!p || !p.remplacement || p.remplacement.ancien_masque !== true) return;
    const a = parId[String(p.fixture_id)];
    if (!a) return;
    p.remplacement = Object.assign({}, p.remplacement, { ancien: a });
    delete p.remplacement.ancien_masque;
    n++;
  });
  return n;
}

module.exports = {
  PREMIUM_FIELDS: PREMIUM_FIELDS,
  PREMIUM_COLUMN_FIELDS: PREMIUM_COLUMN_FIELDS,
  PREMIUM_NARRATIVE_I18N_FIELDS: PREMIUM_NARRATIVE_I18N_FIELDS,
  PREMIUM_PAYLOAD_FIELDS: PREMIUM_PAYLOAD_FIELDS,
  OPEN_MODEL_FIELDS: OPEN_MODEL_FIELDS,
  DEEP_PREMIUM_KEYS: DEEP_PREMIUM_KEYS,
  PENDING_REDACTED_FIELDS: PENDING_REDACTED_FIELDS,
  isFree: isFree,
  PRO_ONLY_FIELDS: PRO_ONLY_FIELDS,
  NEVER_PUBLIC_FIELDS: NEVER_PUBLIC_FIELDS,
  INTERNAL_FIELDS: INTERNAL_FIELDS,
  sansChampsInternes: sansChampsInternes,
  sansChampsPro: sansChampsPro,
  RETIRES_SANS_TABLE: RETIRES_SANS_TABLE,
  sansChampsReserves: sansChampsReserves,
  stripPremium: stripPremium,
  premiumLeaks: premiumLeaks,
  deepPremiumLeaks: deepPremiumLeaks,
  premiumPayload: premiumPayload,
  redactPendingPredictions: redactPendingPredictions,
  rehydratePredictions: rehydratePredictions,
  rehydrateRemplacements: rehydrateRemplacements,
};
