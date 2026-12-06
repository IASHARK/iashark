// IASHARK - Revenus reels pour le tableau de bord admin (admin-v2).
// Source de verite : Stripe, jamais reconstruit depuis les pages vues.
// Renvoie MRR par devise, etats des abonnements, encaisse / echoue sur les
// 30 derniers jours (nouveaux vs renouvellements) et les derniers mouvements.
// Acces : compte connecte dont public.users.role = 'admin' (verifie sous RLS
// avec le jeton de l'appelant), sinon 403. Aucune donnee client n'est
// renvoyee en clair : les emails sont tronques comme dans admin.html.
import { createClient } from "jsr:@supabase/supabase-js@2";
import Stripe from "npm:stripe@22.3.0";
import { computeMrr } from "./mrr.ts";

const SUPA_URL = Deno.env.get("SUPABASE_URL")!;
const SUPA_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const STRIPE_SECRET_KEY = Deno.env.get("STRIPE_SECRET_KEY");
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
};

function maskEmail(email: string | null | undefined): string {
  const s = String(email || "");
  const at = s.indexOf("@");
  if (at < 1) return s ? "**" : "";
  return s.slice(0, Math.min(2, at)) + "***" + s.slice(at);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (!STRIPE_SECRET_KEY) return new Response(JSON.stringify({ error: "billing_misconfigured" }), { status: 500, headers });
  const authorization = req.headers.get("Authorization");
  if (!authorization) return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401, headers });
  const supabase = createClient(SUPA_URL, SUPA_ANON_KEY, { global: { headers: { Authorization: authorization } } });
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401, headers });
  const { data: me } = await supabase.from("users").select("role").eq("id", auth.user.id).maybeSingle();
  if (!me || me.role !== "admin") return new Response(JSON.stringify({ error: "forbidden" }), { status: 403, headers });

  try {
    const stripe = new Stripe(STRIPE_SECRET_KEY, { apiVersion: "2026-07-29.dahlia" });
    const since30d = Math.floor(Date.now() / 1000) - 30 * 86400;

    // Pagination automatique (Stripe rend 100 elements par page au plus) : avant, tout ce qui depassait la
    // premiere page etait ignore. autoPagingToArray exige une limite : 10 000 elements au plus.
    const [allSubs, allInvoices] = await Promise.all([
      stripe.subscriptions.list({ status: "all", limit: 100, expand: ["data.items.data.price", "data.customer"] }).autoPagingToArray({ limit: 10000 }),
      stripe.invoices.list({ created: { gte: since30d }, limit: 100 }).autoPagingToArray({ limit: 10000 }),
    ]);

    // Abonnements : etat, duree, devise, montant mensuel equivalent (voir mrr.ts : essais exclus du MRR).
    const subs = allSubs.map((s) => {
      // Toutes les lignes de l'abonnement (avant : seulement la premiere).
      const lines = (s.items?.data ?? []).map((item) => {
        const price = item.price as Stripe.Price | undefined;
        return {
          interval: price?.recurring?.interval ?? "month",
          interval_count: price?.recurring?.interval_count ?? 1,
          amount: (price?.unit_amount ?? 0) / 100,
          quantity: item.quantity ?? 1,
        };
      });
      const first = s.items?.data?.[0];
      const price0 = first?.price as Stripe.Price | undefined;
      const cust = typeof s.customer === "object" && s.customer && !("deleted" in s.customer && s.customer.deleted)
        ? (s.customer as Stripe.Customer) : null;
      return {
        status: s.status,
        items: lines,
        currency: (price0?.currency ?? "eur").toUpperCase(),
        cancel_at_period_end: !!s.cancel_at_period_end,
        created: s.created,
        current_period_end: first?.current_period_end ?? null,
        email: cust?.email ?? null,
      };
    });
    // Comptes internes et de test : meme liste que l'ecran Argent (fonction SQL admin_internal_emails, migration 0085).
    // Si la fonction n'est pas encore appliquee, la liste est vide (seules les adresses de test e2e/example sont ecartees).
    const { data: internalList } = await supabase.rpc("admin_internal_emails");
    const internalEmails = new Set<string>(Array.isArray(internalList) ? internalList.map((e: string) => String(e).toLowerCase()) : []);
    const { mrr: mrrByCurrency, mrrTrial, counts } = computeMrr(subs, { internalEmails });

    // Factures des 30 derniers jours : encaisse (nouveaux vs renouvellements)
    // et paiements en echec (facture ouverte deja tentee, ou irrecuperable).
    const inv30 = { paid: 0, paid_new: 0, paid_renewal: 0, failed: 0 };
    const paidByCurrency: Record<string, number> = {};
    const recent: Array<Record<string, unknown>> = [];
    for (const inv of allInvoices) {
      const amount = (inv.amount_paid ?? 0) / 100;
      const currency = (inv.currency ?? "eur").toUpperCase();
      const isNew = inv.billing_reason === "subscription_create";
      if (inv.status === "paid") {
        inv30.paid++;
        if (isNew) inv30.paid_new++; else inv30.paid_renewal++;
        paidByCurrency[currency] = (paidByCurrency[currency] || 0) + amount;
      } else if ((inv.status === "open" && (inv.attempt_count ?? 0) > 0) || inv.status === "uncollectible") {
        inv30.failed++;
      }
      if (recent.length < 20) {
        recent.push({
          created: inv.created,
          status: inv.status,
          billing_reason: inv.billing_reason,
          amount: ((inv.status === "paid" ? inv.amount_paid : inv.amount_due) ?? 0) / 100,
          currency,
          email: maskEmail(inv.customer_email),
        });
      }
    }
    for (const c of Object.keys(paidByCurrency)) paidByCurrency[c] = Math.round(paidByCurrency[c] * 100) / 100;

    return new Response(JSON.stringify({
      ok: true,
      generated_at: new Date().toISOString(),
      mrr: mrrByCurrency,
      mrr_trial: mrrTrial,
      counts,
      last30d: { ...inv30, paid_amount: paidByCurrency },
      recent,
      subs: subs.map(({ email: _email, ...rest }) => rest), // jamais d'adresse en clair dans la reponse
    }), { headers });
  } catch (error) {
    console.error("[admin-revenue]", (error as Error).message);
    return new Response(JSON.stringify({ error: "revenue_fetch_failed" }), { status: 500, headers });
  }
});
