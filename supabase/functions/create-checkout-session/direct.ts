// Paiement direct depuis les tarifs (26/12/2026, demande de Clement : « il clique
// sur le prix et ca ouvre Stripe direct »). Module pur, teste par node --test.
//
// La case obligatoire (CGV + demarrage immediat) est affichee PAR STRIPE
// (consent_collection.terms_of_service = required) : Stripe refuse le paiement tant
// qu'elle n'est pas cochee et garde la preuve sur la session (consent.terms_of_service).
import { regimeForMarket } from "./consent.ts";
import { TEXTES } from "./textes.generated.ts";

const LOCALE_DE_DIR: Record<string, string> = { fr: "fr", en: "en", gb: "en", za: "en", es: "es", mx: "es-mx", de: "de", it: "it", pt: "pt" };
const LOCALE_STRIPE: Record<string, string> = { fr: "fr", en: "en", gb: "en-GB", za: "en", es: "es", mx: "es-419", de: "de", it: "it", pt: "pt" };
const REGIME_TEXTE: Record<string, string> = { eu: "eu", uk: "uk", za: "za" };

function dirSur(dir: unknown): string {
  const d = typeof dir === "string" ? dir.toLowerCase() : "";
  return Object.prototype.hasOwnProperty.call(LOCALE_DE_DIR, d) ? d : "fr";
}

export function texteConsentement(market: unknown, dir: unknown, siteUrl: string): string {
  const d = dirSur(dir), t = TEXTES[LOCALE_DE_DIR[d]], regime = regimeForMarket(market);
  const lien = (nom: string, page: string) => "[" + nom + "](" + siteUrl + "/legal/" + d + "/" + page + ")";
  const base = (regime.id === "mx" ? t.recurring : t.terms)
    .replace("{terms}", () => lien(t.terms_link, "cgv.html"))
    .replace("{privacy}", () => lien(t.privacy_link, "confidentialite.html"));
  const suite = REGIME_TEXTE[regime.id] ? " " + t[REGIME_TEXTE[regime.id]] : "";
  return base + suite;
}

export function optionsDirect(market: unknown, dir: unknown, siteUrl: string) {
  return {
    locale: LOCALE_STRIPE[dirSur(dir)],
    consent_collection: { terms_of_service: "required" as const },
    custom_text: { terms_of_service_acceptance: { message: texteConsentement(market, dir, siteUrl) } },
  };
}

// Trace posee sur la session ET l'abonnement : la preuve elle-meme est chez Stripe.
export function metaDirect(market: unknown, dir: unknown, version: unknown, serverTs: string): Record<string, string> {
  const regime = regimeForMarket(market);
  const v = typeof version === "string" && /^\d{4}-\d{2}-\d{2}$/.test(version) ? version : "unknown";
  return {
    consent_terms: "stripe_checkout",
    consent_waiver: regime.waiverRequired ? "stripe_checkout" : "null",
    consent_waiver_type: regime.waiverType || "none",
    consent_regime: regime.id,
    consent_terms_version: v,
    consent_locale: LOCALE_DE_DIR[dirSur(dir)],
    consent_dir: dirSur(dir),
    consent_server_ts: serverTs,
  };
}

// Visiteur sans compte = cle publique du site. Elle peut etre ecrite autrement que celle du serveur
// (constate en ligne le 26/12/2026) : on lit donc le role du jeton. Le falsifier n'apporte rien, un
// visiteur n'a aucun droit ; une session de compte, meme expiree, porte le role « authenticated ».
export function estVisiteur(authHeader: string, cleServeur: string): boolean {
  const jeton = authHeader.replace(/^Bearer\s+/i, "");
  if (jeton === cleServeur || jeton.startsWith("sb_publishable_")) return true;
  try {
    const corps = jeton.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(corps)).role === "anon";
  } catch (_e) {
    return false;
  }
}
