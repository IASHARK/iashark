"use strict";
// CGV des 9 versions (legal/<dir>/cgv.html, recopiees dans /<dir>/cgv.html) :
// prix et valeurs calculees de l'offre Pro identiques a config/markets.json
// (source unique des prix), UNIQUEMENT pour les durees payables en ligne
// (checkoutOpen, decisions du proprietaire du 19/09/2026), ZA sans annuel,
// date de mise a jour = version des CGV envoyee avec le consentement
// (lib/checkout-consent.js), texte en REVIEW (commentaire LEGAL REVIEW, a
// faire relire), franchise en base de TVA (art. 293 B du CGI) dans chaque
// langue, tolerance d'impaye 1 jour hebdo / 4 jours, versions precedentes
// archivees.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const MARKETS = JSON.parse(read("config/markets.json"));
const DIRS = Object.keys(MARKETS._dirs);
// 25/09/2026 : versions retirees (config/markets.json#_retiredDirs) : sources
// legal/<dir>/ conservees mais aucune page /<dir>/cgv.html generee.
const { PUBLIC_DIRS } = require("./helpers/public-dirs.js");
const TERMS_VERSION = (read("lib/checkout-consent.js").match(/var TERMS_VERSION = "(\d{4}-\d{2}-\d{2})";/) || [])[1];
// Version propre a un repertoire (lib/checkout-consent.js#TERMS_VERSIONS), sinon la version commune.
const consentLib = (() => { const w = {}; new Function("window", read("lib/checkout-consent.js"))(w); return w.IasharkCheckoutConsent; })();
const versionFor = (d) => consentLib.termsVersionFor(d);
// Durees payables en ligne (config/markets.json#<marche>.checkoutOpen) ; absent = toutes.
const isOpen = (m, iv) => !Array.isArray(m.checkoutOpen) || m.checkoutOpen.includes(iv);
const visible = (html) => html.replace(/<!--[\s\S]*?-->/g, "").replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
const dateOf = (html) => ((html.match(/<div class="page-date">([^<]*)<\/div>/) || [])[1] || "").replace(/[  ]/g, " ");
const longDate = (iso, intlLocale) => new Intl.DateTimeFormat(intlLocale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(iso + "T12:00:00Z")).replace(/[  ]/g, " ");

// Montants tels qu'ecrits dans les CGV de chaque langue (sans decimales nulles).
function money(amount, dir, currency) {
  const fixed = Number(amount).toFixed(2).replace(/\.00$/, "");
  if (currency === "EUR") return dir === "en" ? "€" + fixed : fixed.replace(".", ",") + " €";
  if (currency === "GBP") return "£" + fixed;
  if (currency === "MXN") return "MX$" + Number(fixed).toLocaleString("en-US", { minimumFractionDigits: fixed.includes(".") ? 2 : 0 });
  if (currency === "ZAR") return "R" + fixed;
  // USD de /en/ apres config/markets.json#_usdSwitch (prix ecrits par data-market-price).
  if (currency === "USD") return "$" + fixed;
  throw new Error(currency);
}

// Franchise en base de TVA (decision du proprietaire du 19/09/2026), dans la
// langue de chaque version ; plus aucune mention « TTC / VAT included ».
const VAT = {
  fr: /TVA non applicable, article 293 B du CGI\./,
  en: /VAT not applicable, Article 293 B of the French General Tax Code \(CGI\)\./,
  gb: /VAT not applicable, Article 293 B of the French General Tax Code \(CGI\)\./,
  za: /VAT not applicable, Article 293 B of the French General Tax Code \(CGI\)\./,
  es: /IVA no aplicable, artículo 293 B del Código General de Impuestos francés \(CGI\)\./,
  mx: /IVA no aplicable, artículo 293 B del Código General de Impuestos francés \(CGI\)\./,
  de: /Umsatzsteuer nicht anwendbar, Artikel 293 B des französischen Steuergesetzbuchs \(Code général des impôts, CGI\)\./,
  it: /IVA non applicabile, articolo 293 B del Codice generale delle imposte francese \(CGI\)\./,
  pt: /IVA não aplicável, artigo 293 B do Código Geral dos Impostos francês \(CGI\)\./,
};
const TAX_INCLUDED = /\bTTC\b|VAT included|including any applicable taxes|IVA incluid[oa]|impuestos aplicables incluidos|inkl\. MwSt|IVA inclusa|IVA incluído/i;

test("CGV : prix des deux formules mensuelles repris de config/markets.json ; plus de semaine ni d'annee", () => {
  assert.match(TERMS_VERSION || "", /^\d{4}-\d{2}-\d{2}$/);
  for (const d of PUBLIC_DIRS) {
    const conf = MARKETS._dirs[d], m = MARKETS[conf.market], pro = m.prices.pro;
    // CGV dont les prix sont ecrits par le build (data-market-price, /en/ depuis
    // l'offre USD du 19/09/2026) : texte de la page generee.
    const src = read("legal/" + d + "/cgv.html");
    const text = visible(/data-market-price=/.test(src) ? read(d + "/cgv.html") : src);
    // 06/12/2026 : deux formules mensuelles, Pronos puis Pronos + Combines, rien d'autre.
    assert.deepEqual(Object.keys(pro), ["pronos", "month"], d + " : deux formules dans la configuration");
    for (const iv of ["pronos", "month"]) {
      assert.ok(isOpen(m, iv), d + " : " + iv + " payable");
      assert.ok(text.includes(money(pro[iv].amount, d, m.currency)), d + " : prix " + iv + " " + money(pro[iv].amount, d, m.currency));
    }
    assert.doesNotMatch(text, /\b1[67] ?%/, d + " : aucune economie annuelle");
    assert.match(read(d + "/cgv.html"), new RegExp(money(pro.month.amount, d, m.currency).replace(/[$.]/g, "\\$&")), d + "/cgv.html : page generee a jour");
    // Aucun ancien prix (semaine, annee, ancien mensuel) dans le texte visible.
    assert.doesNotMatch(text, /19[.,]95|14[.,]99|4[.,]99|\$19\.99|£14\.99|£149|R69\b|MX\$69\b|MX\$1,990/, d + " : ancien prix");
    // TVA : franchise en base, aucune mention « TTC / VAT included ».
    assert.match(text, VAT[d], d + " : mention de franchise en base de TVA");
    assert.doesNotMatch(text, TAX_INCLUDED, d + " : plus de « TTC / VAT included »");
  }
  // /en/ : texte ecrit pour l'offre USD (devise nommee) ; toute bascule inverse
  // de config/markets.json#_dirs.en.market doit passer par une reecriture des CGV.
  assert.equal(MARKETS[MARKETS._dirs.en.market].currency, "USD", "CGV /en/ ecrites pour l'offre USD : les reecrire si /en/ change de marche");
  assert.match(visible(read("en/cgv.html")), /Picks: \$6\.95 per month\. .* Picks \+ Accumulators: \$9\.95 per month\. .* Price in US dollars \(USD\)\./);
});

test("CGV : ni semaine, ni annee, ni essai ; tolerance d'impaye de 4 jours dans chaque version", () => {
  const SANS = { fr: /ni formule à la semaine, ni formule à l'année, ni période d'essai gratuite/, en: /no weekly plan, no annual plan and no free trial/, gb: /no weekly plan, no annual plan and no free trial/, za: /no weekly plan, no annual plan and no free trial/, es: /No existe plan semanal, ni plan anual, ni periodo de prueba gratuito/, mx: /No existe plan semanal, ni plan anual, ni prueba gratuita/, de: /kein Wochenabonnement, kein Jahresabonnement und keine kostenlose Testphase/, it: /né un abbonamento settimanale, né uno annuale, né un periodo di prova gratuito/, pt: /Não existe plano semanal, plano anual nem período de teste gratuito/ };
  const GRACE = { fr: /maintenu pendant 4 jours après la fin de la période payée/, en: /maintained for 4 days after the end of the paid period;/, gb: /continues for 4 days after the end of the paid period;/, za: /continues for 4 days after the end of the paid period;/, es: /durante 4 días después del final del periodo pagado/, mx: /durante 4 días después del final del periodo pagado/, de: /4 Tage nach Ende des bezahlten Zeitraums/, it: /per 4 giorni dopo la fine del periodo pagato/, pt: /durante 4 dias após o fim do período pago/ };
  const EX = /\b1 (jour|day|día|Tag|giorno|dia)\b/;
  for (const d of DIRS) {
    const t = visible(read("legal/" + d + "/cgv.html"));
    assert.match(t, SANS[d], d + " : ni semaine, ni annee, ni essai");
    assert.match(t, GRACE[d], d + " : tolerance d'impaye");
    assert.doesNotMatch(t, EX, d + " : plus de regle hebdomadaire");
    // Abonnes existants : ils gardent leurs conditions (jamais de bascule forcee).
    assert.match(t, /6 (de )?(décembre|December|diciembre|dezembro|dicembre)( de)? 2026|6\. Dezember 2026/, d + " : abonnements souscrits avant le 06/12/2026");
    // Pas de garantie commerciale ni de remboursement, hors droits legaux.
    assert.match(t, /satisfait ou remboursé|satisfied or refunded|satisfecho o reembolsado|satisfeito ou reembolsado|Zufrieden oder Geld zurück|soddisfatti o rimborsati/, d + " : aucune garantie « satisfait ou rembourse »");
  }
  assert.doesNotMatch(visible(read("legal/za/cgv.html")), /R ?1[ ,]?999|Annual \(fixed-term\) plans|12-month term/);
});

test("CGV : date de mise a jour = version du consentement, texte en REVIEW, deux formules par version, aucune offre Edge", () => {
  for (const d of DIRS) {
    const conf = MARKETS._dirs[d];
    const html = read("legal/" + d + "/cgv.html");
    const expected = longDate(versionFor(d), conf.intlLocale);
    assert.ok(dateOf(html).includes(expected), d + " : date " + dateOf(html) + " / " + expected);
    assert.match(html, /<!-- LEGAL REVIEW: [^>]*16\/09\/2026[^>]*REVIEW/, d + " : statut REVIEW (a faire relire)");
    assert.match(html, /<!-- LEGAL REVIEW: 06\/12\/2026 - [^>]*Statut : REVIEW[^>]*-->/, d + " : note de revue du 06/12/2026");
    assert.doesNotMatch(html, /\bEdge\b|annual_edge/, d);
    assert.doesNotMatch(visible(html), /\[TODO|BLOCKED_DECISION/, d + " : aucune note interne visible");
  }
  // 06/12/2026 : une seule version des CGV pour les 9 versions (racine comprise) : deux formules
  // mensuelles, plus de semaine, d'annee ni d'essai. Versions precedentes archivees.
  assert.equal(TERMS_VERSION, "2026-12-06");
  for (const d of DIRS.concat([""])) {
    assert.equal(versionFor(d), "2026-12-06", (d || "racine") + " : version des CGV envoyee avec le consentement");
    if (!d) continue;
    const prev = ["en", "gb", "za", "mx"].includes(d) ? "2026-10-04" : "2026-10-25";
    assert.ok(fs.existsSync(path.join(ROOT, "legal", d, "archives", "cgv-" + prev + ".html")), d + " : version du " + prev + " archivee");
  }
  assert.equal(read("cgv.html"), read("legal/fr/cgv.html"), "CGV racine = CGV francaises");
  // Versions precedentes archivees (regle 4 de CLAUDE.md).
  for (const d of DIRS) assert.ok(require("node:fs").existsSync(require("node:path").join(__dirname, "..", "legal", d, "archives", d === "en" ? "cgv-2026-09-21.html" : "cgv-2026-09-19.html")), d + " : version precedente archivee");

  // FR (et versions EUR) : deux formules mensuelles, changement de formule, plus d'annuel.
  const fr = visible(read("legal/fr/cgv.html"));
  assert.match(fr, /IASHARK propose deux abonnements mensuels/);
  assert.match(fr, /Changement de formule\./);
  assert.match(fr, /Un abonnement en cours ne peut pas être souscrit une seconde fois/);
  assert.match(fr, /la version acceptée, la langue, la date et la période choisie sont enregistrées/);
  assert.doesNotMatch(fr, /reconduit|trois mois et au plus tard un mois|Formule annuelle/);
  // Le droit de retractation legal reste intact (hors garantie commerciale) : article 8 conserve.
  assert.match(fr, /Vous disposez de 14 jours à compter de la souscription pour vous rétracter/);
  assert.match(fr, /modèle de formulaire de rétractation/i);
  // /gb/ /en/ /za/ /mx/ : memes deux formules, aucune clause propre a la semaine ou a l'annee.
  const gb = visible(read("legal/gb/cgv.html"));
  assert.match(gb, /IASHARK Pro is offered as two monthly plans/);
  assert.doesNotMatch(gb, /At least 30 days before your annual subscription renews|Changing billing period|£4\.99|£149|week, month or year/);
  const en = visible(read("legal/en/cgv.html"));
  assert.match(en, /IASHARK offers two monthly subscriptions/);
  assert.doesNotMatch(en, /Annual plan|Changing billing period|week, month or year|L215-1/);
  assert.match(visible(read("legal/mx/cgv.html")), /IASHARK Pro se ofrece en dos planes mensuales/);
});

test("CGV : versions precedentes archivees (non publiees), chacune a la date de son nom", () => {
  const ARCHIVES = { fr: ["2026-09-16", "2026-09-18", "2026-10-04", "2026-10-25"], es: ["2026-09-16", "2026-10-04", "2026-10-25"], de: ["2026-09-16", "2026-10-04", "2026-10-25"], it: ["2026-09-16", "2026-10-04", "2026-10-25"], pt: ["2026-09-16", "2026-10-04", "2026-10-25"], mx: ["2026-09-16", "2026-10-04"], en: ["2026-09-16", "2026-10-04"], gb: ["2026-09-16", "2026-10-04"], za: ["2026-09-16", "2026-10-04"] };
  for (const d of DIRS) {
    for (const date of ARCHIVES[d] || ["2026-09-16"]) {
      const f = "legal/" + d + "/archives/cgv-" + date + ".html";
      assert.ok(fs.existsSync(path.join(ROOT, f)), f + " absente");
      const html = read(f);
      assert.ok(dateOf(html).includes(longDate(date, MARKETS._dirs[d].intlLocale)), f + " : date " + dateOf(html));
      assert.notEqual(html, read("legal/" + d + "/cgv.html"), f + " : identique a la version en vigueur");
    }
  }
  // legal/ n'est jamais publie (scripts/build-public.js), archives comprises.
  assert.match(read("scripts/build-public.js"), /const FORBIDDEN = \/\^\([^)]*\blegal\b[^)]*\)\\\//);
});
