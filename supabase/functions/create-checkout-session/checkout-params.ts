// Parametres de la session Stripe Checkout — module PUR (aucun import Deno/npm) : teste par
// node --test (tests/caisse-30-11.test.js), importe par index.ts.
//
// Deux formes (decision du 30/11/2026) :
//  - "payment" : la SEMAINE. Paiement unique, acces Pro 7 jours, aucun renouvellement (pas de carte
//    gardee pour un prelevement futur). Le webhook ouvre l'acces (stripe-webhook, pass-semaine.ts).
//  - "subscription" : le MOIS (et l'annee pour qui l'a deja). Plus aucun essai : le premier
//    prelevement est immediat.
// Dans les deux cas : garantie de remboursement de 14 jours annoncee sur la page Stripe, juste au-dessus
// du bouton (custom_text.submit), et moyens de paiement = carte (Apple Pay et Google Pay sont des
// portefeuilles de la carte : aucun reglage de plus pour la page Checkout hebergee par Stripe).
import { PASS_SESSION_TTL_S } from "../_shared/pass-semaine.ts";


export type CheckoutKind = "payment" | "subscription";

export const GUARANTEE_DAYS = 14;

export const GARANTIE_STRIPE: Record<string, string> = {
  fr: "Remboursé sur simple demande pendant 14 jours. Écris-nous depuis ton compte ou à contact@iashark.com.",
  en: "Refunded on simple request for 14 days. Write to us from your account or at contact@iashark.com.",
  es: "Reembolso a simple petición durante 14 días. Escríbenos desde tu cuenta o a contact@iashark.com.",
  de: "Innerhalb von 14 Tagen auf einfache Anfrage erstattet. Schreib uns aus deinem Konto oder an contact@iashark.com.",
  it: "Rimborso su semplice richiesta entro 14 giorni. Scrivici dal tuo account o a contact@iashark.com.",
  pt: "Reembolso a pedido simples durante 14 dias. Escreve-nos a partir da tua conta ou para contact@iashark.com.",
};

// Ligne de la page Stripe pour une langue donnee (locale deja normalisee : fr, en, es, es-mx, de, it, pt).
export function garantieMessage(locale: string): string {
  const l = String(locale || "fr").toLowerCase();
  return GARANTIE_STRIPE[l] || GARANTIE_STRIPE[l.split("-")[0]] || GARANTIE_STRIPE.fr;
}

export type ParamsInput = {
  kind: CheckoutKind;
  priceId: string;
  userId: string;
  userEmail?: string | null;
  customerId?: string | null;
  returnBase: string;
  metadata: Record<string, string>;
  locale: string;
  // Code promo applique d'office (abonnement mensuel seulement) ou champ code sur la page Stripe.
  allowPromotionCodes?: boolean;
  // Heure actuelle en secondes : si donnee, la session d'un pass expire vite (PASS_SESSION_TTL_S) pour
  // qu'on ne puisse pas laisser plusieurs pages de paiement ouvertes et les payer toutes.
  nowSec?: number;
};

export function buildSessionParams(i: ParamsInput) {
  const customerPart = i.customerId
    ? { customer: i.customerId }
    : { customer_email: i.userEmail || undefined };
  const common = {
    line_items: [{ price: i.priceId, quantity: 1 }],
    client_reference_id: i.userId,
    // Carte seulement : Apple Pay et Google Pay restent proposes (portefeuilles de la carte). Pas de
    // « Link » (29/10/2026 : code SMS envoye a un numero qui n'etait pas celui du client).
    payment_method_types: ["card" as const],
    ...customerPart,
    success_url: i.returnBase + "/checkout-succes.html?session_id={CHECKOUT_SESSION_ID}",
    cancel_url: i.returnBase + "/checkout-annule.html",
    custom_text: { submit: { message: garantieMessage(i.locale) } },
  };
  if (i.kind === "payment") {
    return {
      ...common,
      mode: "payment" as const,
      // Mode paiement : un client Stripe n'est cree que sur demande (sans lui, aucun suivi ni remboursement
      // retrouvable par adresse e-mail). Si le compte a deja un client Stripe, il est reutilise.
      ...(i.customerId ? {} : { customer_creation: "always" as const }),
      // Recu Stripe (facture) pour chaque paiement unique.
      invoice_creation: { enabled: true },
      ...(typeof i.nowSec === "number" ? { expires_at: i.nowSec + PASS_SESSION_TTL_S } : {}),
      metadata: i.metadata,
      payment_intent_data: { metadata: i.metadata },
    };
  }
  return {
    ...common,
    mode: "subscription" as const,
    metadata: i.metadata,
    subscription_data: { metadata: i.metadata },
    ...(i.allowPromotionCodes ? { allow_promotion_codes: true } : {}),
  };
}
