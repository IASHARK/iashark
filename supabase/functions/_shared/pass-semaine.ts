// IASHARK — « Pass semaine » : PAIEMENT UNIQUE de 7 jours (decision du 30/11/2026). Module PUR :
// aucun import Deno/npm, aucune lecture d'environnement, l'horloge est injectee. Importe par
// stripe-webhook et sync-subscription ; teste par node --test (tests/caisse-30-11.test.js).
//
// Modele : un pass est une ligne de public.subscriptions comme les autres, ce qui garde tout le reste du
// site (compte, tickets, match-data, admin) inchange :
//   - stripe_subscription_id = id du PaymentIntent (« pi_... ») : jamais « sub_... », donc aucun appel
//     d'annulation d'abonnement ne peut le viser (cancel-subscription ne lit que « sub_% ») ;
//   - status = 'active' tant que le pass court, puis 'canceled' (tache planifiee expire_week_passes,
//     migration 0079, et remboursement) ;
//   - current_period_end = paiement + 7 jours ; cancel_at_period_end = true (rien ne se renouvelle ;
//     exclut aussi la ligne des rappels de renouvellement) ;
//   - billing_interval = 'week', billing_interval_count = 1.
// Idempotence : la cle est le PaymentIntent. Le meme evenement recu deux fois, ou l'evenement du
// webhook puis l'appel de sync-subscription au retour de paiement, ecrivent la MEME ligne (upsert).

export const PASS_DAYS = 7;
export const PASS_MS = PASS_DAYS * 86400000;
// Prefixe d'un vrai abonnement Stripe : tout ce qui n'a pas ce prefixe n'est pas un abonnement.
export const SUBSCRIPTION_ID_PREFIX = "sub_";

export type CheckoutSessionLike = {
  id?: string;
  mode?: string | null;
  payment_status?: string | null;
  payment_intent?: string | { id?: string } | null;
  client_reference_id?: string | null;
  created?: number | null;
  metadata?: Record<string, string> | null;
  amount_total?: number | null;
  currency?: string | null;
};

export type PassRow = {
  stripe_subscription_id: string;
  user_id: string;
  status: "active";
  price_id: string | null;
  current_period_end: string;
  cancel_at_period_end: true;
  billing_interval: "week";
  billing_interval_count: 1;
  market: string | null;
};

const MARKETS = new Set(["fr", "gb", "mx", "za", "us"]);

export function isPassId(id: unknown): boolean {
  return typeof id === "string" && id.length > 0 && !id.startsWith(SUBSCRIPTION_ID_PREFIX);
}

function paymentIntentId(s: CheckoutSessionLike): string | null {
  const pi = s.payment_intent;
  if (typeof pi === "string" && pi) return pi;
  if (pi && typeof pi === "object" && typeof pi.id === "string") return pi.id;
  return null;
}

// Une session de paiement unique PAYEE de l'offre Pro semaine : renvoie la ligne a ecrire, sinon null.
// La date de fin part du MOMENT DU PAIEMENT (nowMs, horloge du serveur au traitement) et jamais d'une
// donnee du navigateur. nowMs injecte pour les tests.
export function passRowFromSession(s: CheckoutSessionLike, userId: string, priceId: string | null, nowMs: number): PassRow | null {
  if (!s || s.mode !== "payment") return null;
  if (s.payment_status !== "paid") return null;
  const md = s.metadata || {};
  if (md.plan !== "pro" || md.interval !== "week") return null;
  const pi = paymentIntentId(s);
  if (!pi || !userId) return null;
  const market = String(md.market || "fr").toLowerCase();
  return {
    stripe_subscription_id: pi,
    user_id: userId,
    status: "active",
    price_id: priceId || null,
    current_period_end: new Date(nowMs + PASS_MS).toISOString(),
    cancel_at_period_end: true,
    billing_interval: "week",
    billing_interval_count: 1,
    market: MARKETS.has(market) ? market : null,
  };
}

// Le pass est-il encore valide a cet instant ? (ligne active, fin dans le futur, id de pass).
export function passIsRunning(row: { stripe_subscription_id?: string | null; status?: string | null; current_period_end?: string | null }, nowMs: number): boolean {
  if (!row || !isPassId(row.stripe_subscription_id)) return false;
  if (row.status !== "active" || !row.current_period_end) return false;
  return new Date(row.current_period_end).getTime() > nowMs;
}

type PassLigne = { stripe_subscription_id?: string | null; status?: string | null; current_period_end?: string | null };

// Retour de paiement (sync-subscription) : faut-il remettre le compte en Pro ? Decision pure, testee.
// Ligne absente = le paiement vient d'etre enregistre ici (donc en cours). Ligne deja la (ecrite par le
// webhook, puis peut-etre terminee, remboursee ou contestee) = on ne redonne le Pro que si le pass court
// encore. Sans ce controle, recharger checkout-succes.html redonnait le Pro apres un remboursement.
export function passDoitDonnerPro(existante: PassLigne | null | undefined, nowMs: number): boolean {
  if (!existante) return true;
  return passIsRunning(existante, nowMs);
}

// Un AUTRE pass (autre PaymentIntent) est-il deja en cours pour ce compte ? Sert a refuser un 2e pass paye
// en double (deux onglets Checkout ouverts, payes tous les deux) : le second est rembourse par le webhook.
export function autrePassEnCours(lignes: PassLigne[] | null | undefined, paymentIntentId: string, nowMs: number): boolean {
  return (lignes || []).some((r) => r && r.stripe_subscription_id !== paymentIntentId && passIsRunning(r, nowMs));
}

// Une session Checkout de pass expire vite (minimum Stripe : 30 minutes) : on ne peut pas en laisser ouvertes
// plusieurs pendant des heures.
export const PASS_SESSION_TTL_S = 1800;
