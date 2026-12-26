/* Textes de la case a cocher affichee par Stripe (paiement direct depuis les tarifs).
   Memes phrases que lib/checkout-consent.js : cle checkout_consent de i18n/dict/*.json.
   Lancer apres une modification : node scripts/build-checkout-textes.js */
const fs = require("fs"), path = require("path");
const R = path.join(__dirname, "..");
const LOCALES = ["fr", "en", "es", "es-mx", "de", "it", "pt"];
function contenu() {
  const o = {};
  for (const l of LOCALES) {
    const c = JSON.parse(fs.readFileSync(path.join(R, "i18n/dict", l + ".json"), "utf8")).checkout_consent;
    o[l] = { terms: c.terms_label, recurring: c.terms_label_recurring, terms_link: c.terms_link, privacy_link: c.privacy_link, eu: c.waiver_eu, uk: c.waiver_uk, za: c.waiver_za };
  }
  return "// GENERE par scripts/build-checkout-textes.js. Ne pas modifier a la main.\nexport const TEXTES: Record<string, Record<string, string>> = " + JSON.stringify(o, null, 2) + ";\n";
}
const CIBLE = path.join(R, "supabase/functions/create-checkout-session/textes.generated.ts");
module.exports = { contenu, CIBLE };
if (require.main === module) { fs.writeFileSync(CIBLE, contenu()); console.log("ecrit : " + CIBLE); }
