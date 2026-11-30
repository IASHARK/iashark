import { createClient } from "jsr:@supabase/supabase-js@2";
import Stripe from "npm:stripe@17";
import { passDoitDonnerPro, passIsRunning, passRowFromSession } from "../_shared/pass-semaine.ts";
import type { CheckoutSessionLike } from "../_shared/pass-semaine.ts";

// FILET DE SECURITE DU PASSAGE EN PRO — MASTER V2.1 §3.2.
//
// Pourquoi cette fonction existe : le 02/09/2026, le tout premier vrai
// abonnement du site a ete encaisse par Stripe sans que le compte passe en
// Pro (bug d'ordre des evenements webhook, detaille en tete de
// supabase/functions/stripe-webhook/index.ts). Le webhook a ete corrige,
// mais un webhook reste un point de defaillance unique : endpoint mal
// configure, secret de signature rotationne, indisponibilite Supabase,
// evenement expire apres 3 jours de re-essais... A chaque fois le resultat
// est le meme et il est inacceptable : un client a paye et n'a pas son acces.
//
// Cette fonction est un second chemin, TOTALEMENT INDEPENDANT du webhook :
// le client connecte demande "verifie mon abonnement", et on va lire l'etat
// reel chez Stripe pour le reappliquer en base. Elle est appelee par
// checkout-succes.html (retour de paiement) et par compte.html (a chaque
// ouverture de la page compte). Un client qui a paye finit donc Pro meme si
// aucun webhook n'est jamais arrive.
//
// SECURITE : rien n'est jamais fait sur la foi d'une donnee du navigateur.
// - l'utilisateur est identifie par son JWT verifie server-side ;
// - un session_id fourni n'est utilise que si la session Stripe correspond
//   bien a CE compte (client_reference_id) ET est reellement payee ;
// - a defaut, on ne cherche que le customer Stripe deja associe au compte,
//   ou celui portant l'email verifie du compte ;
// - le plan n'est jamais eleve a "pro" sans un statut d'abonnement reel
//   ("active"/"trialing", ou "past_due" dans la tolerance de 4 jours, 1 jour
//   pour l'hebdomadaire) lu
//   chez Stripe a l'instant meme.
// Un utilisateur ne peut donc pas s'offrir Pro en appelant cette URL.

const SUPA_URL = Deno.env.get("SUPABASE_URL")!;
const SUPA_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const PAYMENT_PROVIDER = Deno.env.get("PAYMENT_PROVIDER") || "disabled";
const STRIPE_SECRET_KEY = Deno.env.get("STRIPE_SECRET_KEY");

// Alignee sur la version d'API que Stripe utilise pour ce compte, comme
// dans stripe-webhook (emplacement de current_period_end identique).
const STRIPE_API_VERSION = "2026-06-24.dahlia";

const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
};

const ACTIVE_LIKE_STATUSES = new Set(["active", "trialing"]);

// Tolerance impaye : meme regle que stripe-webhook (decision produit du
// 02/09/2026 - on garde l'acces 4 jours apres la fin de la periode payee
// pendant que Stripe relance le prelevement, puis on coupe ; 1 jour pour
// l'hebdomadaire depuis le 16/09/2026).
const PAST_DUE_GRACE_DAYS = 4;
// Abonnement hebdomadaire : 1 jour seulement (decision du 16/09/2026 : 4 jours
// representaient plus de la moitie d'une periode de 7 jours). Mensuel, annuel
// et duree inconnue (NULL, abonnements anterieurs a la migration 0026) : 4 jours.
// Meme regle que public.expire_past_due_access() (migration 0026).
// Copie identique dans stripe-webhook et sync-subscription
// (tests/billing-interval-sync.test.js).
const PAST_DUE_GRACE_DAYS_WEEKLY = 1;

function pastDueGraceDays(billingInterval: string | null): number {
  return billingInterval === "week" ? PAST_DUE_GRACE_DAYS_WEEKLY : PAST_DUE_GRACE_DAYS;
}

function grantsProAccess(status: string, periodEnd: string | null, billingInterval: string | null): boolean {
  if (ACTIVE_LIKE_STATUSES.has(status)) return true;
  if (status === "past_due" && periodEnd) {
    return Date.now() < new Date(periodEnd).getTime() + pastDueGraceDays(billingInterval) * 86400000;
  }
  return false;
}

function periodEndIso(sub: Stripe.Subscription): string | null {
  const anySub = sub as unknown as Record<string, unknown>;
  const onSub = anySub.current_period_end as number | undefined;
  const onItem = (sub.items?.data?.[0] as unknown as Record<string, unknown> | undefined)
    ?.current_period_end as number | undefined;
  const ts = onSub ?? onItem;
  return ts ? new Date(ts * 1000).toISOString() : null;
}

// Duree et marche de l'abonnement, lus sur l'objet Stripe reel (jamais sur
// une donnee du navigateur). Offre Pro unique : la duree ne change pas les
// droits (seule la tolerance d'impaye depend d'elle, voir grantsProAccess). Metadata "market" posee par create-checkout-session ; absente
// = flux historique FR (meme regle que resolvePriceId et lib/email-render.js).
// Copie identique dans stripe-webhook et sync-subscription
// (tests/billing-interval-sync.test.js).
const BILLING_INTERVALS = new Set(["week", "month", "year"]);
// Cles de marche de config/markets.json (tests/billing-interval-sync.test.js) ;
// "us" = offre USD de /en/ : la colonne subscriptions.market l'accepte apres
// la migration 0030.
const BILLING_MARKETS = new Set(["fr", "gb", "mx", "za", "us"]);
function billingFields(sub: Stripe.Subscription): { billing_interval: string | null; billing_interval_count: number | null; market: string | null } {
  const recurring = sub.items?.data?.[0]?.price?.recurring;
  const interval = recurring?.interval ?? null;
  const count = typeof recurring?.interval_count === "number" ? recurring.interval_count : null;
  const rawMarket = String((sub.metadata as Record<string, string> | null)?.market || "fr").toLowerCase();
  if (interval && !BILLING_INTERVALS.has(interval)) {
    console.error("[billing] abonnement " + sub.id + " : periodicite Stripe inattendue " + interval + " - billing_interval laisse a NULL.");
  }
  return {
    billing_interval: interval && BILLING_INTERVALS.has(interval) ? interval : null,
    billing_interval_count: count,
    market: BILLING_MARKETS.has(rawMarket) ? rawMarket : null,
  };
}

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: HEADERS });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: HEADERS });

  if (PAYMENT_PROVIDER !== "stripe") {
    return json({ ok: true, processed: false, plan: null, reason: "billing_disabled" });
  }
  if (!STRIPE_SECRET_KEY) {
    console.error("[sync-subscription] PAYMENT_PROVIDER=stripe mais STRIPE_SECRET_KEY manquant.");
    return json({ error: "billing_misconfigured" }, 500);
  }

  // 1. Identite : JWT verifie server-side, jamais un id envoye par le client.
  const authorization = req.headers.get("Authorization");
  if (!authorization) return json({ error: "unauthorized" }, 401);
  const asUser = createClient(SUPA_URL, SUPA_ANON_KEY, { global: { headers: { Authorization: authorization } } });
  const { data: auth, error: authError } = await asUser.auth.getUser();
  if (authError || !auth.user) return json({ error: "unauthorized" }, 401);
  const user = auth.user;

  const admin = createClient(SUPA_URL, SERVICE_KEY);
  const stripe = new Stripe(STRIPE_SECRET_KEY, { apiVersion: STRIPE_API_VERSION as Stripe.LatestApiVersion });

  let sessionId: string | null = null;
  try {
    const body = await req.json();
    if (body && typeof body.session_id === "string") sessionId = body.session_id;
  } catch (_) { /* corps vide accepte : on retombe sur la recherche par compte */ }

  try {
    let customerId: string | null = null;
    let subscription: Stripe.Subscription | null = null;

    // 2a. Chemin "retour de paiement" : on part de la session de checkout,
    // mais seulement apres avoir verifie qu'elle appartient bien a ce compte
    // et qu'elle est reellement payee.
    if (sessionId) {
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      const belongsToUser = session.client_reference_id === user.id;
      const paid = session.payment_status === "paid" || session.payment_status === "no_payment_required";
      if (!belongsToUser) {
        console.error("[sync-subscription] session " + sessionId + " ne correspond pas a l'utilisateur authentifie - ignoree.");
      } else if (paid && session.mode === "payment") {
        // Pass semaine (paiement unique, 30/11/2026) : meme ligne que celle du webhook (cle = PaymentIntent),
        // donc aucun doublon si les deux chemins passent.
        customerId = typeof session.customer === "string" ? session.customer : session.customer?.id ?? null;
        let priceId: string | null = null;
        try { priceId = (await stripe.checkout.sessions.listLineItems(session.id, { limit: 1 })).data[0]?.price?.id || null; } catch (_) { /* price_id laisse vide */ }
        const row = passRowFromSession(session as unknown as CheckoutSessionLike, user.id, priceId, Date.now());
        if (row) {
          // Deja ecrit par le webhook : on garde SA date de fin (jamais prolongee par un second passage).
          // On relit aussi son etat : si le pass est fini, rembourse ou conteste, le Pro n'est PAS redonne
          // (checkout-succes.html relance cette fonction a chaque chargement de la page).
          const { data: deja } = await admin.from("subscriptions").select("stripe_subscription_id,status,current_period_end").eq("stripe_subscription_id", row.stripe_subscription_id).maybeSingle();
          if (!deja) {
            const { error: passError } = await admin.from("subscriptions").insert(row);
            if (passError && passError.code !== "23505") throw new Error("ecriture subscriptions (pass): " + passError.message);
          }
          if (customerId) await admin.from("billing_customers").upsert({ user_id: user.id, stripe_customer_id: customerId }, { onConflict: "user_id" });
          const donnerPro = passDoitDonnerPro(deja, Date.now());
          if (donnerPro) {
            const { data: me } = await admin.from("users").select("plan").eq("id", user.id).maybeSingle();
            if (me && me.plan === "free") await admin.from("users").update({ plan: "pro" }).eq("id", user.id);
            return json({ ok: true, processed: true, plan: "pro", status: "active", billing_interval: "week" });
          }
          return json({ ok: true, processed: true, plan: "free", status: deja?.status ?? "canceled", billing_interval: "week", reason: "pass_termine" });
        }
      } else if (paid) {
        customerId = typeof session.customer === "string" ? session.customer : session.customer?.id ?? null;
        const subId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
        if (subId) subscription = await stripe.subscriptions.retrieve(subId);
      }
    }

    // 2b. Chemin general : le customer deja associe au compte, sinon celui
    // qui porte l'email verifie du compte (cas ou le webhook n'a jamais pu
    // ecrire le mapping).
    if (!customerId) {
      const { data: mapping } = await admin
        .from("billing_customers")
        .select("stripe_customer_id")
        .eq("user_id", user.id)
        .maybeSingle();
      customerId = mapping?.stripe_customer_id ?? null;
    }
    if (!customerId && user.email) {
      const found = await stripe.customers.list({ email: user.email, limit: 10 });
      // En cas de doublons cote Stripe, on garde celui qui a un abonnement
      // exploitable (teste juste apres) - ici on prend le plus recent.
      customerId = found.data[0]?.id ?? null;
    }
    if (!customerId) {
      return json({ ok: true, processed: false, plan: null, reason: "no_stripe_customer" });
    }

    await admin.from("billing_customers").upsert(
      { user_id: user.id, stripe_customer_id: customerId },
      { onConflict: "user_id" },
    );

    // 3. Etat reel de l'abonnement chez Stripe, maintenant.
    if (!subscription) {
      const subs = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 20 });
      subscription = subs.data.find((s) => ACTIVE_LIKE_STATUSES.has(s.status)) ??
        subs.data.find((s) => s.status === "past_due") ?? subs.data[0] ?? null;
    }
    if (!subscription) {
      return json({ ok: true, processed: false, plan: null, reason: "no_subscription" });
    }

    const status = subscription.status;
    const periodEnd = periodEndIso(subscription);
    const billing = billingFields(subscription);
    const { error: subError } = await admin.from("subscriptions").upsert({
      stripe_subscription_id: subscription.id,
      user_id: user.id,
      status,
      price_id: subscription.items.data[0]?.price?.id || null,
      current_period_end: periodEnd,
      cancel_at_period_end: !!subscription.cancel_at_period_end,
      ...billing,
    }, { onConflict: "stripe_subscription_id" });
    if (subError) throw new Error("ecriture subscriptions: " + subError.message);

    // Un pass semaine en cours (paiement unique) garde le Pro, meme si un ancien abonnement est annule.
    const { data: passes } = await admin.from("subscriptions").select("stripe_subscription_id,status,current_period_end").eq("user_id", user.id).eq("status", "active");
    const passEnCours = (passes || []).some((r: { stripe_subscription_id: string; status: string; current_period_end: string | null }) => passIsRunning(r, Date.now()));
    const plan = passEnCours || grantsProAccess(status, periodEnd, billing.billing_interval) ? "pro" : "free";
    const { data: updated, error: planError } = await admin
      .from("users")
      .update({ plan })
      .eq("id", user.id)
      .select("id");
    if (planError) throw new Error("mise a jour users.plan: " + planError.message);
    if (!updated || updated.length === 0) {
      const { error: insertError } = await admin
        .from("users")
        .insert({ id: user.id, email: user.email ?? null, plan });
      if (insertError) throw new Error("creation ligne users manquante: " + insertError.message);
    }

    console.log("[sync-subscription] compte " + user.id + " synchronise : statut " + status + ", plan " + plan + ".");
    return json({ ok: true, processed: true, plan, status, current_period_end: periodEnd, billing_interval: billing.billing_interval });
  } catch (err) {
    console.error("[sync-subscription] echec synchronisation pour " + user.id + ":", (err as Error).message);
    return json({ error: "sync_failed" }, 500);
  }
});
