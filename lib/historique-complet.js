"use strict";
/* HISTORIQUE COMPLET (demande de Clement du 24/12/2026) — archive de TOUS les
   marches publies avant coup d'envoi, pour viser 4 000-5 000 paris archives
   (~90/jour : 1N2 + Over 2,5 + BTTS + tous les marches modélises de chaque
   match analyse), en plus des seuls paris retenus de historique.json.

   Principe (memes regles que le reste du site) :
   - chaque marche est archive au moment ou il est PUBLIE (run du matin,
     avant le coup d'envoi) : cote reelle + probabilite du modele, jamais
     inventees. Un match sans marche modélise et cote n'archive rien ;
   - resultat win/loss/void pose APRES coup par le score officiel
     (lib/resolvers.js, meme resolver que historique.json) ; match reporte /
     annule (PST/CANC/ABD) = void, jamais efface ;
   - IDEMPOTENT : cle unique fixture_id + market. Rejouer un jour ne duplique
     rien et ne modifie jamais un pari deja regle (premiere publication gardee) ;
   - fichier : preuves/historique-complet.json, structure
       { meta:{depuis, methode, genere_le},
         jours:[{jour, paris:[{fixture_id, home, away, league, league_key,
                market, market_id, cote, proba, result, score, resolved_date,
                published_at, kickoff_at}]}] }

   Usage dans le pipeline (update-data.yml) :
   1. APRES la boucle d'analyse (matchsData complet, tous les all_markets) :
        HISTORIQUE_COMPLET.archiverJour(TODAY, matchsData, {
          maintenantMs: Date.now(), parisLocalToMs: parisLocalToMs });
   2. Dans updateHistorique, apres la lecture des resultats (fixtures) :
        HISTORIQUE_COMPLET.resoudreAvecFixtures(yResults, { aujourdhui: TODAY });
      Les jours en attente plus vieux que 4 jours sont fournis par
        HISTORIQUE_COMPLET.joursEnAttente(dateHier, datesDejaFaites)
      et s'ajoutent aux resolveDates du run.

   Regeneration des stats (mise a jour mensuelle ou a la demande) — rien a
   faire de special : l'archive est ecrite chaque jour par le workflow. Pour
   relire les stats a partir du fichier :
        node -e "console.log(JSON.stringify(require('./lib/historique-complet.js').statistiques('preuves/historique-complet.json'),null,2))"
   (total, regles, winrate, par marche ; la page resultats.html recalcule
   elle-meme ces chiffres au chargement quand le fichier depasse 500 paris.)

   Module pur, sans dependance : testable en node, aucune lecture reseau. */
var fs = require("fs");
var path = require("path");
var RESOLVERS = require("./resolvers.js");

var FICHIER_DEFAUT = path.join("preuves", "historique-complet.json");
var METHODE = "Archive complete du pipeline IASHARK : tous les marches publies avant coup d'envoi de chaque match analyse (cote reelle + probabilite du modele, resultats officiels apres coup, void pour match reporte/annule). Cle idempotente fixture_id+market ; premiere publication conservee. Complement de historique.json (paris retenus) — jamais un remplacement.";

// Label passe au resolver (lib/resolvers.js) pour chaque id de marche statique
// du pipeline (allMarketCandidates). Les libelles FR « Plus de 2,5 buts » ne
// sont pas reconnus par resolveMarketWin (regex over/under anglaises) : chaque
// marche archive porte donc son label de resolution exact, teste unitairement.
var LABEL_RESOLVEUR = {
  "home-win": "Victoire domicile",
  "draw": "Match nul",
  "away-win": "Victoire exterieur",
  "dc-1x": "DC 1X",
  "dc-x2": "DC X2",
  "dc-12": "DC 12",
  "over-25": "Over 2.5",
  "under-25": "Under 2.5",
  "over-35": "Over 3.5",
  "under-35": "Under 3.5",
  "btts-yes": "BTTS Oui",
  "btts-no": "BTTS Non",
  "home-team-over-15": "Domicile plus de 1.5 but",
  "home-team-under-15": "Domicile moins de 1.5 but",
  "away-team-over-15": "Exterieur plus de 1.5 but",
  "away-team-under-15": "Exterieur moins de 1.5 but",
  "home-win-to-nil": "Domicile gagne sans encaisser",
  "away-win-to-nil": "Exterieur gagne sans encaisser",
  "home-clean-sheet": "Domicile clean sheet",
  "away-clean-sheet": "Exterieur clean sheet",
  "home-win-over-15": "Domicile gagne + plus de 1.5 but",
  "home-win-over-25": "Domicile gagne + plus de 2.5 buts",
  "home-win-over-35": "Domicile gagne + plus de 3.5 buts",
  "home-win-under-25": "Domicile gagne + moins de 2.5 buts",
  "home-win-under-35": "Domicile gagne + moins de 3.5 buts",
  "away-win-over-15": "Exterieur gagne + plus de 1.5 but",
  "away-win-over-25": "Exterieur gagne + plus de 2.5 buts",
  "away-win-over-35": "Exterieur gagne + plus de 3.5 buts",
  "away-win-under-25": "Exterieur gagne + moins de 2.5 buts",
  "away-win-under-35": "Exterieur gagne + moins de 3.5 buts",
  "fh-over-05": "Premiere mi-temps plus de 0.5 but",
  "fh-under-05": "Premiere mi-temps moins de 0.5 but",
  "fh-over-15": "Premiere mi-temps plus de 1.5 but",
  "fh-under-15": "Premiere mi-temps moins de 1.5 but",
  "home-win-both-halves": "Domicile gagne les deux mi-temps",
  "away-win-both-halves": "Exterieur gagne les deux mi-temps"
};

// ------------------------------------------------------------------ utilitaires
function coteValide(v) {
  var x = parseFloat(v);
  return isFinite(x) && x > 1 && x < 200 ? x : null;
}
function probaValide(v) {
  var x = Number(v);
  return isFinite(x) && x > 0 && x <= 100 ? Math.round(x * 10) / 10 : null;
}
function jourDe(iso) {
  return String(iso || "").substring(0, 10);
}
// Cle d'idempotence : numero de match + identifiant de marche du pipeline.
function cleDe(p) {
  return String(p.fixture_id) + "::" + String(p.market_id || p.market || "");
}
function lireFichier(fichier) {
  try {
    var d = JSON.parse(fs.readFileSync(fichier, "utf8"));
    if (d && Array.isArray(d.jours)) return d;
  } catch (e) { /* fichier absent ou illisible : archive neuve */ }
  return { meta: { depuis: null, methode: METHODE, genere_le: null }, jours: [] };
}
function ecrireFichier(fichier, data) {
  fs.mkdirSync(path.dirname(fichier), { recursive: true });
  data.meta.genere_le = new Date().toISOString();
  if (!data.meta.depuis) {
    var premier = data.jours.map(function (j) { return j.jour; }).sort();
    if (premier.length) data.meta.depuis = premier[0];
  }
  data.jours.sort(function (a, b) { return String(a.jour).localeCompare(String(b.jour)); });
  fs.writeFileSync(fichier, JSON.stringify(data, null, 2));
}
function jourOuCreer(data, jour) {
  for (var i = 0; i < data.jours.length; i++) {
    if (data.jours[i].jour === jour) return data.jours[i];
  }
  var j = { jour: jour, paris: [] };
  data.jours.push(j);
  return j;
}

// ------------------------------------------------------------------ 1. ARCHIVER
// matchs : matchsData du run (m.id, m.home.n, m.away.n, m.league, m.league_key,
//          m.date, m.all_markets:[{id, market, cote, prob}, ...]).
// opts   : { fichier, maintenantMs, parisLocalToMs(fonction) }.
// Idempotent : un marche deja archive (fixture_id+market, tous jours confondus)
// n'est jamais duplique ni modifie — la premiere publication fait foi.
function archiverJour(jour, matchs, opts) {
  opts = opts || {};
  var fichier = opts.fichier || FICHIER_DEFAUT;
  var data = lireFichier(fichier);
  var deja = {};
  data.jours.forEach(function (j) {
    (j.paris || []).forEach(function (p) { deja[cleDe(p)] = true; });
  });
  var cible = jourOuCreer(data, jour);
  var ajoutes = 0, ignores = 0, matchsArchives = 0, matchsSansMarche = 0;
  (Array.isArray(matchs) ? matchs : []).forEach(function (m) {
    if (!m || m.id == null || !Array.isArray(m.all_markets) || !m.all_markets.length) { matchsSansMarche++; return; }
    var home = m.home && m.home.n, away = m.away && m.away.n;
    if (!home || !away) return;
    // Publie AVANT coup d'envoi : un match deja commence au moment du run
    // n'entre pas dans l'archive (aucune publication apres coup d'envoi).
    var koMs = null;
    if (m.date) {
      koMs = opts.parisLocalToMs ? opts.parisLocalToMs(m.date) : (isFinite(Date.parse(m.date)) ? Date.parse(m.date) : null);
    }
    if (koMs != null && opts.maintenantMs != null && koMs <= opts.maintenantMs) return;
    var marcheArchivePourMatch = false;
    m.all_markets.forEach(function (mk) {
      if (!mk || mk.id == null) return;
      var cote = coteValide(mk.cote);
      var proba = probaValide(mk.prob);
      if (cote == null || proba == null) return; // jamais de cote ou de probabilite inventee
      var libelle = String(mk.market || mk.id);
      var marketId = String(mk.id);
      var labelResolveur = LABEL_RESOLVEUR[marketId] ||
        (/^tirs( cadres)? du match (over|under)/i.test(libelle) ? libelle : null);
      if (labelResolveur == null) return; // marche sans regle de resolution connue : pas archive
      var pari = {
        fixture_id: m.id,
        home: home, away: away,
        league: m.league || null, league_key: m.league_key || null,
        market: libelle,
        market_id: marketId,
        cote: cote,
        proba: proba,
        result: "pending",
        score: null,
        resolved_date: null,
        published_at: new Date(opts.maintenantMs != null ? opts.maintenantMs : Date.now()).toISOString(),
        kickoff_at: koMs != null ? new Date(koMs).toISOString() : (m.date || null)
      };
      var cle = cleDe(pari);
      if (deja[cle]) { ignores++; return; }
      deja[cle] = true;
      cible.paris.push(pari);
      ajoutes++;
      marcheArchivePourMatch = true;
    });
    if (marcheArchivePourMatch) matchsArchives++;
  });
  ecrireFichier(fichier, data);
  return { ajoutes: ajoutes, ignores: ignores, matchs: matchsArchives, matchsSansMarche: matchsSansMarche, total: compter(data) };
}
function compter(data) {
  return data.jours.reduce(function (s, j) { return s + (j.paris || []).length; }, 0);
}

// ------------------------------------------------------------------ 2. RESOUDRE
// fixtures : reponses API-Football deja lues par le run (resultats officiels).
// Seuls les paris encore en attente sont touches ; un pari deja regle n'est
// jamais reecrit (premiere decision conservee). Match PST/CANC/ABD : void.
function resoudreAvecFixtures(fixtures, opts) {
  opts = opts || {};
  var fichier = opts.fichier || FICHIER_DEFAUT;
  var data = lireFichier(fichier);
  var parFixture = {};
  (Array.isArray(fixtures) ? fixtures : []).forEach(function (f) {
    if (f && f.fixture && f.fixture.id != null) parFixture[String(f.fixture.id)] = f;
  });
  var regles = 0, voids = 0, restants = 0;
  data.jours.forEach(function (j) {
    (j.paris || []).forEach(function (p) {
      if (p.result !== "pending" && p.result !== "scheduled") return;
      var f = parFixture[String(p.fixture_id)];
      if (!f) { restants++; return; }
      var status = (f.fixture && f.fixture.status && f.fixture.status.short) || "";
      if (status === "PST" || status === "CANC" || status === "ABD") {
        p.result = "void"; p.resolved_date = opts.aujourdhui || jourDe(new Date().toISOString()); voids++;
        return;
      }
      var score = RESOLVERS.extractRegulationScore(f);
      if (score.gh == null || score.ga == null) { restants++; return; }
      if (status !== "FT" && status !== "AET" && status !== "PEN") { restants++; return; }
      var r = RESOLVERS.resolveMarketWin(LABEL_RESOLVEUR[p.market_id] || p.market, score.gh, score.ga, {});
      if (r == null) { restants++; return; }
      p.result = r === "void" ? "void" : (r ? "win" : "loss");
      p.score = score.gh + "-" + score.ga;
      p.resolved_date = opts.aujourdhui || jourDe(new Date().toISOString());
      if (p.result === "void") voids++; else regles++;
    });
  });
  ecrireFichier(fichier, data);
  return { regles: regles, voids: voids, restants: restants, total: compter(data) };
}

// Jours (YYYY-MM-DD) qui ont des paris en attente, anterieurs a dateLimite
// (hier) et absents de datesDejaFaites : a ajouter aux resolveDates du run
// pour le rattrapage, meme regle que historique.json.
function joursEnAttente(dateLimite, datesDejaFaites, opts) {
  var fichier = opts && opts.fichier ? opts.fichier : FICHIER_DEFAUT;
  var data = lireFichier(fichier);
  var deja = Array.isArray(datesDejaFaites) ? datesDejaFaites : [];
  var out = [];
  data.jours.forEach(function (j) {
    if (!j || !j.jour || j.jour >= dateLimite) return;
    if (deja.indexOf(j.jour) !== -1) return;
    var enAttente = (j.paris || []).some(function (p) { return p && (p.result === "pending" || p.result === "scheduled"); });
    if (enAttente && out.indexOf(j.jour) === -1) out.push(j.jour);
  });
  return out;
}

// ------------------------------------------------------------------ 3. STATS
// Regeneration des stats depuis le fichier (CLI : voir en-tete de fichier).
function statistiques(fichier) {
  var data = lireFichier(fichier || FICHIER_DEFAUT);
  var total = 0, win = 0, loss = 0, vides = 0, attente = 0, parMarche = {};
  data.jours.forEach(function (j) {
    (j.paris || []).forEach(function (p) {
      if (!p) return;
      total++;
      var k = String(p.market_id || p.market);
      if (!parMarche[k]) parMarche[k] = { total: 0, win: 0, loss: 0, void: 0, en_attente: 0 };
      parMarche[k].total++;
      if (p.result === "win") { win++; parMarche[k].win++; }
      else if (p.result === "loss") { loss++; parMarche[k].loss++; }
      else if (p.result === "void") { vides++; parMarche[k]["void"]++; }
      else { attente++; parMarche[k].en_attente++; }
    });
  });
  var regles = win + loss;
  return {
    meta: data.meta,
    total: total, regles: regles, en_attente: attente,
    win: win, loss: loss, "void": vides,
    winrate: regles ? Math.round(1000 * win / regles) / 10 : null,
    jours: data.jours.length,
    par_marche: Object.keys(parMarche).sort(function (a, b) { return parMarche[b].total - parMarche[a].total; })
      .map(function (k) {
        var m = parMarche[k], r = m.win + m.loss;
        return Object.assign({ market_id: k }, m, { winrate: r ? Math.round(1000 * m.win / r) / 10 : null });
      })
  };
}

module.exports = {
  archiverJour: archiverJour,
  resoudreAvecFixtures: resoudreAvecFixtures,
  joursEnAttente: joursEnAttente,
  statistiques: statistiques,
  LABEL_RESOLVEUR: LABEL_RESOLVEUR,
  METHODE: METHODE
};

if (require.main === module) {
  var arg = process.argv[2] || "stats";
  var fic = process.argv[3] || FICHIER_DEFAUT;
  if (arg === "stats") console.log(JSON.stringify(statistiques(fic), null, 2));
  else console.log("Usage : node lib/historique-complet.js [stats] [fichier]");
}
