// Calcul du revenu mensuel (MRR) a partir des abonnements Stripe. Pur, sans reseau : teste par tests/admin-revenue-mrr.test.js.
// Regles (06/12/2026) :
//  - le MRR ne compte que les abonnements qui PAIENT : actifs ou en retard de paiement, et qui ne s'arretent pas ;
//  - les essais (trialing) ne sont PAS du revenu : ils sont additionnes a part (mrr_trial, ce que ca rapporterait) ;
//  - un prix par semaine vaut x 52/12 par mois, par an / 12 ; la quantite achetee multiplie le prix.
// Limite connue : les remises (coupons) ne sont pas deduites, le montant est le prix catalogue.
export type SubIn = { status: string; interval: string; currency: string; amount: number; quantity?: number; cancel_at_period_end: boolean };

export function monthly(amount: number, interval: string): number {
  if (interval === "week") return (amount * 52) / 12;
  if (interval === "year") return amount / 12;
  return amount;
}

export function computeMrr(subs: SubIn[]) {
  const mrr: Record<string, number> = {};
  const mrrTrial: Record<string, number> = {};
  const counts = { active: 0, trialing: 0, past_due: 0, canceled: 0, cancel_at_period_end: 0 };
  for (const s of subs) {
    if (s.status in counts) (counts as Record<string, number>)[s.status]++;
    const live = s.status === "active" || s.status === "trialing" || s.status === "past_due";
    if (live && s.cancel_at_period_end) counts.cancel_at_period_end++;
    if (!live || s.cancel_at_period_end) continue;
    const m = monthly(s.amount, s.interval) * (s.quantity ?? 1);
    const target = s.status === "trialing" ? mrrTrial : mrr;
    target[s.currency] = (target[s.currency] || 0) + m;
  }
  for (const t of [mrr, mrrTrial]) for (const c of Object.keys(t)) t[c] = Math.round(t[c] * 100) / 100;
  return { mrr, mrrTrial, counts };
}
