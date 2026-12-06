"use strict";
// Page Methodologie (legal/<dir>/methodologie.html -> /<dir>/methodologie.html).
//
// REGLE CENTRALE (decision du proprietaire du 16/09/2026) : la page explique le
// PRINCIPE, jamais LA RECETTE. Elle ne doit nommer aucun fournisseur de donnees,
// aucun bookmaker source, aucun modele statistique, aucune formule, aucun poids,
// aucun seuil chiffre, aucune taille de fenetre, ni la version du modele. Ce
// fichier est le garde-fou automatique de cette decision : le test "aucun terme
// de la recette" ci-dessous echoue si l'un de ces elements revient dans la page,
// dans n'importe laquelle des 9 versions.
//
// DECISION DU 19/09/2026 : la page reste, mais COURTE et VAGUE. Ni les sources,
// ni les calculs, ni les outils (fournisseur de donnees, outil d'IA, prestataires)
// ne sont nommes ; plus de detail de niveau « reglage » non plus (marge retiree,
// calibration, fourchette de cotes, selection renforcee, regle du match offert,
// signaux de fiabilite). Elle doit en revanche toujours dire : qui publie, que
// les textes sont rediges avec un outil d'IA (sans le nommer), que les
// probabilites sont des estimations et jamais des garanties, 18+ et une
// ressource d'aide.
//
// Il verifie aussi : exactitude (aucun chiffre de performance ou de track record,
// les faits cites existent vraiment dans le code), decisions bloquees en
// commentaire seulement, JSON-LD AboutPage + Organization sans Person, mention
// 18+, hreflang complet, et les liens depuis a-propos / les pieds de page.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));
const MARKETS = JSON.parse(read("config/markets.json"));
// 9 versions = tous les repertoires de config/markets.json#_dirs. de/it/pt ont
// ete ajoutes le 16/09/2026 : la page existe desormais dans les 7 locales.
const ALL_DIRS = ["fr", "en", "gb", "za", "es", "mx", "de", "it", "pt"];
// 25/09/2026 : de/it/pt retires du site public (config/markets.json#_retiredDirs,
// 301 vers /en/) : sources legal/<dir>/ conservees, pages generees pour les
// seuls repertoires publics.
const { PUBLIC_DIRS, RETIRED_DIRS } = require("./helpers/public-dirs.js");
const DIRS = ALL_DIRS.filter(function (d) { return PUBLIC_DIRS.includes(d); });
const FAMILY = { fr: "fr", en: "en", gb: "en", za: "en", es: "es", mx: "es" };
const TITLES = {
  fr: "Méthodologie IASHARK : données, modèle, limites",
  en: "IASHARK methodology: data, model and limits",
  es: "Metodología de IASHARK: datos, modelo y límites",
};

// Meme expression que scripts/build-public.js (notes internes retirees du HTML servi).
const BUILD_PUBLIC = read("scripts/build-public.js");
const STRIP_RE = /<!--\s*(LEGAL REVIEW|DRAFT|BLOCKED_DECISION|TODO|NOTE INTERNE)[\s\S]*?-->\s*/g;

function visibleText(html) {
  return html.replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, "").replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ");
}
// HTML reellement servi : notes internes retirees. C'est sur CE texte que porte
// l'interdiction, commentaires compris (un terme interdit ne doit pas non plus
// trainer dans un attribut ou dans le JSON-LD).
function served(html) { return html.replace(STRIP_RE, ""); }

test("config : methodologie.html declaree dans _legalFiles, localisee par i18n.js", () => {
  assert.equal(MARKETS._legalFiles.methodology, "methodologie.html");
  assert.match(read("i18n/i18n.js"), /"methodologie\.html"/);
});

test("sources et pages generees : sources des 9 repertoires de _dirs, pages des repertoires publics", () => {
  assert.deepEqual(Object.keys(MARKETS._dirs).sort(), ALL_DIRS.slice().sort(), "_dirs a change : mettre a jour ALL_DIRS");
  ALL_DIRS.forEach(function (d) { assert.ok(exists("legal/" + d + "/methodologie.html"), "source " + d); });
  DIRS.forEach(function (d) { assert.ok(exists(d + "/methodologie.html"), "page generee " + d); });
  Object.keys(RETIRED_DIRS).forEach(function (d) { assert.ok(!exists(d + "/methodologie.html"), "version retiree encore generee " + d); });
});

// ---------------------------------------------------------------------------
// LE GARDE-FOU : aucun element de la recette, dans aucune version.
// Troisieme element VITRINE : la regle vaut AUSSI pour les quatre pages les
// plus vues du site (a-propos, accueil, landing, exemple d'analyse), verifiees
// par le test "pages vitrine" plus bas. Assainir la seule page Methodologie ne
// sert a rien tant que ces pages-la nomment les modeles (constat du 16/09/2026).
// Le troisieme element (VITRINE) etend la regle aux pages les plus vues ; le
// quatrieme (PARTOUT) l'applique aussi a l'interieur de leurs <script>.
// Liste dans tests/helpers/recette-interdite.js (23/10/2026 : partagee avec
// tests/llms-txt.test.js, meme regle pour /llms.txt).
const { INTERDITS } = require("./helpers/recette-interdite.js");

test("aucun terme de la recette : fournisseurs, bookmakers, modeles, formules, parametres", () => {
  DIRS.forEach(function (d) {
    const html = served(read(d + "/methodologie.html"));
    INTERDITS.forEach(function (pair) {
      assert.doesNotMatch(html, pair[0], d + "/methodologie.html : " + pair[1] + " publie (" + pair[0] + ")");
    });
  });
});

test("aucune formule et aucune valeur de seuil publiees", () => {
  DIRS.forEach(function (d) {
    const txt = visibleText(read(d + "/methodologie.html"));
    // Seuils reels du code (lib/decision.js, update-data.yml, safe-pick, match offert).
    assert.doesNotMatch(txt, /1[.,]50|\b97\s?%|\b55\s?%|\b45\s?%|1[.,]75|2[.,]20|\b15 min|0[.,]0845|1[.,]35|≥|≤/, d + " : valeur de seuil publiee");
    // Formules ecrites en clair (valeur estimee, probabilite implicite du marche).
    assert.doesNotMatch(txt, /[×x]\s*(cote|cuota|momio|odds|quota|Quote)\s*[−-]\s*1/i, d + " : formule de valeur publiee");
    assert.doesNotMatch(txt, /1\s*[÷/]\s*(cote|cuota|momio|odds|quota|Quote)/i, d + " : formule de probabilite implicite publiee");
  });
});

test("exactitude : aucun chiffre de performance, aucun track record, aucune promesse", () => {
  DIRS.forEach(function (d) {
    const txt = visibleText(read(d + "/methodologie.html"));
    // Aucune section de bilan public : CALIBRATION_REPORT.md dit qu'aucune mesure
    // du moteur actuel n'existe encore. Publier un chiffre serait l'inventer.
    assert.doesNotMatch(txt, /publierons|publication des résultats|will measure and publish|mediremos y publicaremos|bilan|track record|balance de resultados/i, d);
    // \b obligatoire : sans lui, « Brier » est trouve dans l'allemand
    // « kalibriertes » et « ECE » dans d'autres mots.
    assert.doesNotMatch(txt, /\bBrier\b|\blog ?loss\b|\bECE\b|\bROI\b|\bwinrate\b|taux de r[ée]ussite|success rate|tasa de acierto/i, d + " : metrique de performance publiee");
    assert.doesNotMatch(txt, /\b\d{1,3}\s?% (de r[ée]ussite|of winners|win rate|de acierto)/i, d);
    // Promesse de gain. Vise les tournures affirmatives seulement : la page DOIT
    // pouvoir dire « sans aucune garantie de resultat », qui est l'inverse.
    assert.doesNotMatch(txt, /gains? garantis?|profits? garantis?|r[ée]sultats? garantis?|gain assur|profit assur|guaranteed (win|profit|return|outcome)|ganancias? garantizadas?|garantierter? (Gewinn|Profit)|vincita garantita|lucro garantido/i, d + " : promesse de gain");
    // ... et l'avertissement inverse doit bien etre present. Chaque version le
    // formule a sa maniere (« sans aucune garantie de resultat », « no outcome
    // or winnings are guaranteed », « sin ninguna garantia »...) : on exige donc
    // la racine du mot, pas une tournure figee.
    // Racine courte : « garantie », « garanzia » (it), « garantía » (es),
    // « garantia » (pt), « Garantie » (de), « guarantee » (en).
    assert.match(txt, /garan|guaran/i, d + " : avertissement « aucune garantie » absent");
  });
});

test("mention 18+ et ressource d'aide presentes dans chaque version", () => {
  DIRS.forEach(function (d) {
    const txt = visibleText(read(d + "/methodologie.html"));
    assert.match(txt, /18\s?\+|18 ans|18 years|18 años|18 anos|18 anni|18 Jahren|majeurs/i, d + " : mention 18+ absente");
    assert.match(txt, /gamblingtherapy\.org|joueurs-info-service\.fr|begambleaware|gambleaware|responsiblegambling\.org\.za|911 2000/i, d + " : aucune ressource d'aide");
  });
});

test("title/meta, canonical du repertoire, JSON-LD AboutPage + Organization sans Person", () => {
  DIRS.forEach(function (d) {
    const html = read(d + "/methodologie.html");
    const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1];
    assert.ok(title, d + " : title absent");
    if (FAMILY[d]) assert.equal(title, TITLES[FAMILY[d]], d);
    assert.ok(title.length <= 60, d + " title <= 60 (" + title.length + ")");
    assert.match(title, /IAShark/i, d + " : marque absente du title");
    const desc = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1];
    assert.ok(desc && desc.replace(/&#x27;|&#39;/g, "'").length <= 155, d + " description <= 155");
    assert.match(html, new RegExp('<link rel="canonical" href="https://iashark\\.com/' + d + '/methodologie\\.html">'));
    const blocks = Array.from(html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)).map((m) => JSON.parse(m[1]));
    const nodes = [].concat.apply([], blocks.map((b) => b["@graph"] || [b]));
    const types = nodes.map((n) => n["@type"]);
    assert.ok(types.includes("AboutPage"), d + " AboutPage");
    assert.ok(types.includes("Organization"), d + " Organization");
    assert.ok(!types.includes("Person"), d + " : aucun noeud Person");
    const org = nodes.find((n) => n["@type"] === "Organization");
    assert.equal(org.name, "IASHARK"); // nom de marque unique (23/10/2026)
    // Chantier GEO/SEO du 23/10/2026 : une seule graphie de la marque, aucune emoticone.
    assert.doesNotMatch(served(html), /IAShark|⚠/, d + " : ancienne graphie IAShark ou emoticone");
    assert.ok(!("legalName" in org), "legalName bloque");
    assert.doesNotMatch(JSON.stringify(blocks), /BLOCKED_DECISION/);
    assert.doesNotMatch(title + " " + desc, /prono s[uû]r|gagnant|bonus|garanti|\bsure\b|winner|guarantee|seguro|ganador|garantizado/i);
  });
});

test("hreflang complet : les versions publiques + x-default dans chaque page generee, aucune version retiree", () => {
  const HREFLANGS = { fr: "fr", en: "en", gb: "en-GB", za: "en-ZA", es: "es", mx: "es-MX", de: "de", it: "it", pt: "pt" };
  DIRS.forEach(function (d) {
    const html = read(d + "/methodologie.html");
    DIRS.forEach(function (alt) {
      const tag = '<link rel="alternate" hreflang="' + HREFLANGS[alt] + '" href="https://iashark.com/' + alt + '/methodologie.html">';
      assert.ok(html.includes(tag), d + " : hreflang manquant vers " + alt);
    });
    Object.keys(RETIRED_DIRS).forEach(function (r) { assert.ok(!html.includes('hreflang="' + HREFLANGS[r] + '"'), d + " : hreflang vers la version retiree " + r); });
    assert.match(html, /<link rel="alternate" hreflang="x-default" href="https:\/\/iashark\.com\/[a-z]{2}\/methodologie\.html">/, d + " : x-default manquant");
  });
});

test("decisions bloquees et notes internes : en commentaire seulement, retirees par build-public", () => {
  assert.ok(BUILD_PUBLIC.includes("(LEGAL REVIEW|DRAFT|BLOCKED_DECISION|TODO|NOTE INTERNE)"), "regex de build-public.js modifiee : mettre a jour ce test");
  DIRS.forEach(function (d) {
    const html = read(d + "/methodologie.html");
    ["IDENTITE_LEGALE", "NOM_RESPONSABLE_EDITORIAL"].forEach(function (k) {
      assert.match(html, new RegExp("<!-- BLOCKED_DECISION: " + k), d + " " + k);
    });
    // Le niveau de divulgation n'est plus une decision bloquee : il est tranche.
    // La note interne reste, elle documente la regle pour la prochaine edition.
    assert.match(html, /<!-- NOTE INTERNE: NIVEAU_DE_DIVULGATION/, d + " : note de divulgation absente");
    assert.doesNotMatch(visibleText(html), /BLOCKED_DECISION|NOTE INTERNE|\[À VALIDER|\[SUBJECT TO|\[PENDIENTE/, d);
    assert.doesNotMatch(served(html), /BLOCKED_DECISION|LEGAL REVIEW|NOTE INTERNE/, d + " : note interne restante apres build-public");
    // Editeur affiche + lien de contact existant.
    assert.match(visibleText(html), /IASHARK/);
    assert.match(html, /href="mailto:contact@iashark\.com"/);
    assert.match(html, /href="mentions-legales\.html"/);
  });
});

// Depuis le 19/09/2026, la page ne fait plus que quelques affirmations de
// principe. On ne verifie ici QUE celles-la (plus de cote minimale, de plafond,
// de calibration ni de classement de reference : la page n'en parle plus).
test("ce que la page affirme est vrai dans le code (sans en publier les valeurs)", () => {
  const pipeline = read(".github/workflows/update-data.yml");
  // « Les analyses sont calculees a l'avance, une fois par jour, et ne sont pas
  // refaites juste avant le coup d'envoi. »
  // Plusieurs tentatives planifiees, une seule calcule (etape « Garde », audit I12).
  assert.match(pipeline, /schedule:[\s\S]*?- cron: '\d+ \d+ \* \* \*'/, "le calcul quotidien annonce n'existe plus");
  assert.match(pipeline, /name: Garde - sortie du jour deja publiee \?/, "une tentative en trop recalculerait le jour");
  // « une option choisie par une regle fixe parmi les marches reellement cotes,
  // en privilegiant les issues les plus probables ».
  assert.match(pipeline, /var fairSelection=pickMarketFair\(allMarkets,\{shin:shinProbs\}\)/, "la regle fixe de choix annoncee n'existe plus");
  const decision = read("lib/decision.js");
  const pick = decision.slice(decision.indexOf("function pickMarketFair"), decision.indexOf("module.exports"));
  assert.match(pick, /if \(odds === null \|\|/, "un marche non cote peut etre retenu par la regle fixe");
  assert.match(pick, /sort\(\(a, b\) => \(b\.prob - a\.prob\)/, "la regle ne privilegie plus l'issue la plus probable");
  // « Quand aucune cote n'existe pour un match, l'option la plus probable est
  // publiee sans cote. »
  assert.match(pipeline, /pickDowngrade='NO_ODDS'/, "le repli sans cote annonce n'existe plus");
  // « Aucune option n'est mise en avant pour un match deja commence ou lorsque
  // les donnees sont insuffisantes. »
  assert.ok(exists("lib/kickoff-guard.js"), "garde du coup d'envoi absente");
  assert.match(pipeline, /if\(!pickedMarket&&modelDataAvailable\)/, "l'abstention sur donnees insuffisantes n'existe plus");
  // « Les textes sont traduits automatiquement, par un outil d'IA. »
  assert.match(pipeline, /async function translateNarratives\(jobs\)/, "la traduction automatique annoncee n'existe plus");
  // 23/10/2026 : « Exception : le jour du match, les buteurs proposes peuvent etre revus pour certains
  // matchs : un joueur annonce absent, ou absent de la composition officielle si elle est connue a temps,
  // en est alors retire. » (section Limites). Formulation prudente : la mise a jour depend des absences
  // annoncees et de l'heure de publication de la composition officielle (scripts/buteurs-jour-de-match.js).
  const buteurs = read(".github/workflows/buteurs-jour-de-match.yml");
  assert.match(buteurs, /- cron: '[^']+'/, "la mise a jour des buteurs le jour du match n'est plus planifiee");
  assert.match(buteurs, /run: node scripts\/buteurs-jour-de-match\.js/);
  assert.ok(exists("scripts/buteurs-jour-de-match.js"), "script des buteurs du jour de match absent");
  // « Seul le resultat de la veille y est rappele, gagne ou perdu » (section 4) : la ligne « Hier » de
  // lib/preuve-hier.js, et aucun historique publie (results/ hors de dist/, scripts/build-public.js).
  assert.match(read("lib/preuve-hier.js"), /function hierLocal\(/, "rappel de la veille absent");
  assert.doesNotMatch(BUILD_PUBLIC.match(/const PUBLIC_DIRS = \[[^\]]*\]/)[0], /"results"/, "un historique de resultats est publie");
  DIRS.forEach(function (d) {
    const txt = visibleText(read(d + "/methodologie.html"));
    assert.doesNotMatch(txt, /n'est pas pris en compte|is not taken into account|no se tienen en cuenta/, d + " : imprevus sans l'exception des buteurs");
  });
  // 21/10/2026 (etape 5, des analyses claires) : la note « /10 » n'est plus affichee nulle part (c'etait
  // la chance du pari ecrite une deuxieme fois) ; la page ne l'annonce donc plus, dans aucune version.
  assert.doesNotMatch(read("match-page.js"), /<small>\/10<\/small>/);
  ["en", "es", "fr", "gb", "mx", "za"].map((d) => d + "/methodologie.html").concat(["de", "en", "es", "fr", "gb", "it", "mx", "pt", "za"].map((d) => "legal/" + d + "/methodologie.html"))
    .forEach((f) => assert.doesNotMatch(read(f), /6[,.]4\s?\/\s?10/, f + " annonce encore la note sur 10"));
});

// 23/10/2026 : formulations prudentes, mot pour mot, dans les 9 sources (et donc dans les pages generees).
// Buteurs : « peuvent etre revus pour certains matchs » (jamais « sont revus », qui promettrait une mise a jour
// systematique). Veille : « Le site ne publie aucun historique » (sans le mot interdit par le test exactitude).
const PRUDENT = {
  fr: ["Exception : le jour du match, les buteurs proposés peuvent être revus pour certains matchs : un joueur annoncé absent, ou absent de la composition officielle si elle est connue à temps, en est alors retiré.",
    "Le site ne publie aucun chiffre de rentabilité et ne promet aucun gain. Le décompte des paris simples, publiés avant le coup d'envoi puis réglés, est public : gagnés comme perdus."],
  en: ["Exception: on matchday, the suggested scorers may be reviewed for some matches: a player announced as absent, or absent from the official line-up if it is known in time, is then removed from them.",
    "The site publishes no profitability figures and promises no winnings. The count of single bets, published before kick-off and then settled, is public: won and lost alike."],
  es: ["Excepción: el día del partido, los goleadores propuestos pueden revisarse en algunos partidos: un jugador anunciado como ausente, o ausente de la alineación oficial si esta se conoce a tiempo, se retira entonces de ellos.",
    "El sitio no publica ninguna cifra de rentabilidad y no promete ninguna ganancia. El recuento de las apuestas simples, publicadas antes del inicio y luego resueltas, es público: ganadas y perdidas por igual."],
  de: ["Ausnahme: Am Spieltag können die vorgeschlagenen Torschützen bei einigen Spielen überprüft werden: Ein als fehlend gemeldeter Spieler oder ein Spieler, der in der offiziellen Aufstellung fehlt, sofern diese rechtzeitig bekannt ist, wird dann daraus entfernt.",
    "Die Website veröffentlicht keine Rentabilitätszahlen und verspricht keine Gewinne. Die Zählung der Einzelwetten, die vor Anpfiff veröffentlicht und danach abgerechnet wurden, ist öffentlich: gewonnen wie verloren."],
  it: ["Eccezione: il giorno della partita, i marcatori proposti possono essere rivisti per alcune partite: un giocatore annunciato assente, o assente dalla formazione ufficiale se è nota in tempo, ne viene allora tolto.",
    "Il sito non pubblica alcun dato di redditività e non promette alcuna vincita. Il conteggio delle singole giocate, pubblicate prima del fischio d'inizio e poi chiuse, è pubblico: vinte come perse."],
  pt: ["Exceção: no dia do jogo, os marcadores propostos podem ser revistos em alguns jogos: um jogador anunciado como ausente, ou ausente do onze oficial se este for conhecido a tempo, é então retirado.",
    "O site não publica qualquer número de rentabilidade e não promete qualquer ganho. A contagem das apostas simples, publicadas antes do início e depois resolvidas, é pública: ganhas e perdidas por igual."],
};
const PRUDENT_FAMILY = { fr: "fr", en: "en", gb: "en", za: "en", es: "es", mx: "es", de: "de", it: "it", pt: "pt" };

test("formulations prudentes : buteurs revus si la composition est connue a temps, seul le resultat de la veille", () => {
  ALL_DIRS.forEach(function (d) {
    const src = read("legal/" + d + "/methodologie.html");
    PRUDENT[PRUDENT_FAMILY[d]].forEach(function (phrase) {
      assert.ok(src.includes(phrase), "legal/" + d + " : phrase absente : " + phrase);
    });
    assert.doesNotMatch(src, /buteurs proposés sont revus|suggested scorers are reviewed|goleadores propuestos se revisan|Torschützen überprüft, wenn|marcatori proposti vengono rivisti|marcadores propostos são revistos/, "legal/" + d + " : ancienne formulation des buteurs");
  });
  DIRS.forEach(function (d) {
    const txt = read(d + "/methodologie.html");
    PRUDENT[PRUDENT_FAMILY[d]].forEach(function (phrase) {
      assert.ok(txt.includes(phrase), d + "/methodologie.html : phrase absente (relancer scripts/build-locales.js) : " + phrase);
    });
  });
});

test("page courte et transparente : outil d'IA annonce (sans le nommer), longueur bornee", () => {
  DIRS.forEach(function (d) {
    const html = read(d + "/methodologie.html");
    const main = visibleText(html.slice(html.indexOf("<main"), html.indexOf('<footer class="legal-foot">')));
    // Obligation de transparence : les textes sont rediges par un outil d'IA.
    assert.match(main, /intelligence artificielle|artificial intelligence|inteligencia artificial|künstlichen Intelligenz|intelligenza artificiale|inteligência artificial/i, d + " : usage d'un outil d'IA non annonce");
    // Decision du 19/09/2026 : environ un tiers de l'ancienne page (2 600 a
    // 2 900 mots). Borne large, mais qui echoue si le detail revient.
    const words = main.split(/\s+/).filter(Boolean).length;
    assert.ok(words <= 1100, d + " : page trop longue (" + words + " mots) - la page doit rester courte et vague");
  });
});

test("liens Methodologie : a-propos et pieds de page, dans les versions publiques", () => {
  DIRS.forEach(function (d) {
    assert.match(read(d + "/a-propos.html"), new RegExp('href="/' + d + '/methodologie\\.html"'), d + "/a-propos");
    assert.match(read(d + "/index.html"), new RegExp('href="/' + d + '/methodologie\\.html"'), d + "/index (pied de page)");
  });
  // 21/09/2026 (demande du proprietaire) : la page match ne renvoie plus vers
  // la methodologie. La page existe toujours et reste liee depuis « A propos »
  // et le pied de page des 9 versions, verifies ci-dessus.
  const js = read("match-page.js");
  assert.ok(!js.includes("methodLink()"), "page match : plus de lien Methodologie");
  assert.match(read("scripts/seo-pages.js"), /"methodologie\.html": "footer\.methodology"/);
});

test("a-propos : plus de convergence de modeles, de methode proprietaire ni de 4 modeles croises", () => {
  const src = read("a-propos.html");
  const txt = visibleText(src);
  assert.doesNotMatch(txt, /convergent|propriétaire|plusieurs saisons|compositions probables|MODÈLES CROISÉS|value bet/i);
  ["fr", "en", "es", "es-mx", "de", "it", "pt"].forEach(function (loc) {
    const a = JSON.parse(read("i18n/dict/" + loc + ".json")).about_page;
    const all = JSON.stringify(a);
    assert.doesNotMatch(all, /convergent|converge|propriétaire|proprietary|propietari|proprietär|proprietari|value bet/i, loc);
    assert.ok(a.method_link, loc + " method_link");
  });
  assert.doesNotMatch(read("tools-page.js"), /Modèles croisés/);
  assert.doesNotMatch(read("index.html"), /Modèles croisés/);
});

test("libelle probabilite estimee dans les 7 dictionnaires, et jamais de chiffre conf pour un match non offert", () => {
  const expected = { fr: /Probabilité estimée/, en: /Estimated probability/, es: /Probabilidad estimada/, "es-mx": /Probabilidad estimada/, de: /Geschätzte Wahrscheinlichkeit/, it: /Probabilità stimata/, pt: /Probabilidade estimada/ };
  Object.keys(expected).forEach(function (loc) {
    const dict = JSON.parse(read("i18n/dict/" + loc + ".json"));
    assert.match(dict.match_page.sig_conf_label, expected[loc], loc);
    assert.equal(dict.clubs.conf_label, undefined, loc + " : libelle de probabilite sur les pages club");
    assert.doesNotMatch(JSON.stringify(dict.match_page) + JSON.stringify(dict.clubs), /indice de confiance|confidence index|índice de confianza|indice di fiducia|Vertrauensindex|índice de confiança/i, loc);
  });
  const pipeline = read(".github/workflows/update-data.yml");
  assert.doesNotMatch(pipeline, /\(m\.conf!=null&&!m\.no_signal\)\?\(' — '\+confiance/, "resume SEO accueil : conf d'un match non offert");
  const home = read("index.html");
  const list = read("home-list.js");
  assert.match(list, /if\(!ctx\.isPro&&!free\)return \{state:'locked',band:probBandOf\(m\)\};/);
  assert.doesNotMatch(home, /home_app\.seo_confidence">[^<]*<\/span> [0-9.,]+\/10<\/li>/, "resume SEO statique : conf d'un match non offert");
});

test("prompts IA du pipeline : description conforme au code (pas d'ensemble avec Elo, le LLM ne choisit rien)", () => {
  const pipeline = read(".github/workflows/update-data.yml");
  assert.doesNotMatch(pipeline, /ensemble Poisson\+Dixon-Coles\+Monte-Carlo\+Elo/);
  assert.doesNotMatch(pipeline, /coherence du marche que tu choisis|choisis autre marche/);
  assert.doesNotMatch(pipeline, /pas de cote fiable >= 1\.50 disponible pour ce match/);
  assert.match(pipeline, /matrice de scores Dixon-Coles, calibree sur 1X2 \/ plus de 2\.5 buts \/ BTTS/);
});

// ---------------------------------------------------------------------------
// LE MEME GARDE-FOU SUR LES PAGES VITRINE.
// Decision du proprietaire du 16/09/2026 : le site ne publie jamais la recette
// du moteur. La page Methodologie a ete assainie la premiere, mais la recette
// restait nommee sur les quatre pages les plus vues : a-propos, accueil,
// landing et l'exemple d'analyse. Ces pages decrivent desormais ce que fait le
// systeme et ce qui entre ou non dans le calcul, jamais avec quels outils ni
// selon quelle methode nommee. Le test ci-dessous verrouille cet etat.
//
// Sont verifiees la source FR de la racine ET les neuf versions generees, plus
// les dictionnaires qui les alimentent : une regression peut venir du HTML
// comme d'une cle i18n.
const VITRINE_FILES = ["a-propos.html", "index.html", "landing.html", "exemple-analyse.html"];
const VITRINE_PATHS = [].concat.apply([], VITRINE_FILES.map(function (f) {
  return [f].concat(DIRS.map(function (d) { return d + "/" + f; }));
}));
const INTERDITS_VITRINE = INTERDITS.filter(function (p) { return p[2]; });
const INTERDITS_PARTOUT = INTERDITS.filter(function (p) { return p[3]; });

// Les valeurs de href/src sont exclues : ce sont des adresses, pas de la prose,
// et deux d'entre elles contiennent legitimement un terme interdit —
// /blog/guides/plus-de-2-5-buts-probabilite-methode-poisson.html (nom de
// fichier d'un guide pedagogique publie sur la loi de Poisson ; le renommer
// casserait une URL en ligne) et le CDN qui sert les logos de championnat.
// Les attributs content= (description, og:*) restent verifies.
function sansUrls(html) { return html.replace(/\s(?:href|src|srcset)="[^"]*"/g, " "); }
// Prose publiee : <script> et <style> retires. Le code de ces pages cite des
// fournisseurs (commentaire JS, CDN des logos de championnat) sans que le
// lecteur ne le lise ; c'est un sujet d'infrastructure, pas d'editorial.
function prose(html) { return sansUrls(served(html)).replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " "); }

test("pages vitrine : la prose ne nomme ni fournisseur, ni bookmaker source, ni modele", () => {
  VITRINE_PATHS.forEach(function (rel) {
    if (!exists(rel)) return;
    const html = prose(read(rel));
    INTERDITS_VITRINE.forEach(function (pair) {
      assert.doesNotMatch(html, pair[0], rel + " : " + pair[1] + " publie (" + pair[0] + ")");
    });
  });
});

test("pages vitrine : aucun nom de modele ni de methode, y compris dans les donnees embarquees", () => {
  VITRINE_PATHS.forEach(function (rel) {
    if (!exists(rel)) return;
    const html = sansUrls(served(read(rel)));
    INTERDITS_PARTOUT.forEach(function (pair) {
      assert.doesNotMatch(html, pair[0], rel + " : " + pair[1] + " publie (" + pair[0] + ")");
    });
  });
});

test("pages vitrine : les versions publiques generees existent bien (sinon les tests ci-dessus ne verifient rien)", () => {
  VITRINE_PATHS.forEach(function (rel) { assert.ok(exists(rel), "page absente : " + rel); });
  assert.equal(VITRINE_PATHS.length, VITRINE_FILES.length * (DIRS.length + 1));
});

test("dictionnaires des pages vitrine : aucun nom de modele, dans les 7 locales", () => {
  ["fr", "en", "es", "es-mx", "de", "it", "pt"].forEach(function (loc) {
    const dict = JSON.parse(read("i18n/dict/" + loc + ".json"));
    // Cles ET valeurs : landing_v2.strip_poisson nommait la recette jusque dans
    // son nom de cle (renommee strip_1..strip_6 le 16/09/2026).
    const blob = JSON.stringify({
      about_page: dict.about_page, landing_page: dict.landing_page, landing_v2: dict.landing_v2,
      demo_page: dict.demo_page, demo_data: dict.demo_data,
      geo_meta: dict.geo && dict.geo.meta,
    });
    INTERDITS_VITRINE.forEach(function (pair) {
      assert.doesNotMatch(blob, pair[0], loc + " : " + pair[1] + " dans le dictionnaire (" + pair[0] + ")");
    });
    // Le paragraphe « ce que nous ne detaillons pas » de a-propos existe partout.
    assert.ok(dict.about_page.method_undisclosed, loc + " : about_page.method_undisclosed absent");
  });
});

test("textes SEO par repertoire : aucun nom de modele dans les 9 fichiers i18n/seo", () => {
  ALL_DIRS.forEach(function (d) {
    const seo = JSON.parse(read("i18n/seo/" + d + ".json"));
    // _readme est une note d'edition interne, jamais publiee.
    const blob = JSON.stringify({ meta: seo.meta, home: seo.home });
    INTERDITS_VITRINE.forEach(function (pair) {
      assert.doesNotMatch(blob, pair[0], "i18n/seo/" + d + ".json : " + pair[1] + " (" + pair[0] + ")");
    });
  });
});

test("manifeste i18n : la section « methode » de l'accueil est traduite en entier", () => {
  const PAGES_MANIFEST = require("../scripts/i18n-manifest.js");
  const home = PAGES_MANIFEST.find(function (p) { return p.file === "index.html"; });
  const src = read("index.html");
  // Une regle dont la chaine a disparu de la source est ignoree en silence par
  // build-locales.js : le titre d'une carte non couvert par une regle resterait
  // en francais dans /de/ /it/ /pt/. On verifie ici que les quatre titres et
  // les quatre descriptions de la section « methode » ont bien leur regle.
  // Refonte de l'accueil (03/10/2026) : « La methode » (4 cartes) est remplacee par « Ce que tu recois »
  // en 4 points ; chaque titre et chaque texte de ce bloc a sa regle de traduction.
  ["Le signal", "L’explication", "L’incertitude", "Aucune promesse de gain"].forEach(function (t) {
    assert.ok(src.includes(t), "index.html : point « " + t + " » absent");
    assert.ok(home.replacements.some(function (r) { return r.find.includes(t); }), "aucune regle de traduction pour « " + t + " »");
  });
  home.replacements.forEach(function (r) {
    assert.ok(src.includes(r.find), "regle obsolete sur index.html : " + JSON.stringify(r.find.slice(0, 60)));
  });
});
