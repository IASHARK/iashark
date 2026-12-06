// Calcul du revenu mensuel (MRR) a partir des abonnements Stripe. Pur, sans reseau : teste par tests/admin-revenue-mrr.test.js.
// Regles (06/12/2026) :
//  - le MRR ne compte que les abonnements qui PAIENT : actifs ou en retard de paiement ;
//  - les essais (trialing) ne sont PAS du revenu : ils sont additionnes a part (mrr_trial, ce que ca rapporterait) ;
//  - TOUTES les lignes d'un abonnement sont additionnees, chacune multipliee par sa quantite ;
//  - le rythme de facturation est pris en compte : interval (day, week, month, year) ET interval_count
//    (3 mois = montant / 3 ; 1 semaine = montant x 52 / 12) ;
//  - un abonnement resilie en fin de periode (cancel_at_period_end) reste compte jusqu'a la fin de sa periode payee ;
//  - les comptes internes et de test (meme regle que l'ecran Argent : admin_internal_account) sont exclus.
// Limite connue : les remises (coupons) ne sont pas deduites, le montant est le prix catalogue (« avant remises »).
export type Line = { interval: string; interval_count?: number; amount: number; quantity?: number };
export type SubIn = {
  status: string; currency: string; cancel_at_period_end: boolean;
  items: Line[]; current_period_end?: number | null; email?: string | null;
};

export function monthly(amount: number, interval: string, intervalCount = 1): number {
  const n = Number.isFinite(intervalCount) && intervalCount >= 1 ? intervalCount : 1;
  if (interval === "day") return (amount * 365) / 12 / n;
  if (interval === "week") return (amount * 52) / 12 / n;
  if (interval === "year") return amount / (12 * n);
  return amount / n; // month (et valeur inconnue)
}

// Meme regle que public.admin_internal_account (migration 0019) pour les adresses de test ; les comptes admin et
// celui du proprietaire arrivent par la liste `internalEmails` (fonction SQL admin_internal_emails, migration 0085).
const TEST_EMAIL = /(^|[._+-])(e2e|playwright)([._+@-]|$)|@example\.(com|org|net)$/;
export function isInternalEmail(email: string | null | undefined, internalEmails: Set<string>): boolean {
  const e = String(email ?? "").trim().toLowerCase();
  if (!e) return false;
  return internalEmails.has(e) || TEST_EMAIL.test(e);
}

export function computeMrr(subs: SubIn[], opts: { internalEmails?: Set<string>; now?: number } = {}) {
  const internal = opts.internalEmails ?? new Set<string>();
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  const mrr: Record<string, number> = {};
  const mrrTrial: Record<string, number> = {};
  const counts = { active: 0, trialing: 0, past_due: 0, canceled: 0, cancel_at_period_end: 0, internal_excluded: 0 };
  for (const s of subs) {
    if (isInternalEmail(s.email, internal)) { counts.internal_excluded++; continue; }
    if (s.status in counts) (counts as Record<string, number>)[s.status]++;
    const live = s.status === "active" || s.status === "trialing" || s.status === "past_due";
    if (live && s.cancel_at_period_end) counts.cancel_at_period_end++;
    if (!live) continue;
    // Resilie en fin de periode : compte jusqu'a la fin de la periode deja payee, plus apres.
    if (s.cancel_at_period_end && s.current_period_end != null && s.current_period_end <= now) continue;
    let m = 0;
    for (const it of s.items) m += monthly(it.amount, it.interval, it.interval_count ?? 1) * (it.quantity ?? 1);
    const target = s.status === "trialing" ? mrrTrial : mrr;
    target[s.currency] = (target[s.currency] || 0) + m;
  }
  for (const t of [mrr, mrrTrial]) for (const c of Object.keys(t)) t[c] = Math.round(t[c] * 100) / 100;
  return { mrr, mrrTrial, counts };
}
