-- IASHARK — 0079 : « Pass semaine » en PAIEMENT UNIQUE (decision du fondateur du 30/11/2026).
-- PREPAREE, PAS APPLIQUEE : a appliquer AVANT le deploiement des fonctions stripe-webhook,
-- sync-subscription et create-checkout-session de ce lot.
--
-- Modele (voir supabase/functions/_shared/pass-semaine.ts) : un pass est une ligne de public.subscriptions
-- dont stripe_subscription_id est un PaymentIntent « pi_... » (jamais « sub_... »), status 'active',
-- billing_interval 'week', current_period_end = paiement + 7 jours, cancel_at_period_end = true.
-- Cette fonction clot les pass echus et retire le Pro :
--   - status 'active' -> 'canceled' quand current_period_end est passee ;
--   - users.plan 'pro' -> 'free' SEULEMENT si le compte n'a plus aucun abonnement actif, en essai ou impaye,
--     n'est pas administrateur ; un abonnement impaye (past_due) reste gere par expire_past_due_access(). Les plans « famille » (Pro offert,
--     proches) ne sont jamais touches : la condition porte sur plan = 'pro'.
-- Idempotente et sans effet sur les abonnements « sub_... » (mois, annee, anciennes semaines).
-- Tourne toutes les 10 minutes : un pass finit au plus 10 minutes apres son heure.

create or replace function public.expire_week_passes()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  touched integer;
begin
  -- Seuls les comptes dont un pass vient de se terminer DANS CET APPEL peuvent repasser en free
  -- (un Pro accorde a la main, sans abonnement, n'est jamais touche). Les deux mises a jour partagent le
  -- meme instantane : le pass qui se termine est encore « active » pour la seconde, d'ou le filtre sur
  -- les vrais abonnements (« sub_... ») dans le controle « plus aucun abonnement vivant ».
  with fini as (
    update public.subscriptions s
       set status = 'canceled'
     where s.stripe_subscription_id not like 'sub\_%' escape '\'
       and s.billing_interval = 'week'
       and s.status = 'active'
       and s.current_period_end is not null
       and s.current_period_end < now()
    returning s.user_id
  ), cut as (
    update public.users u
       set plan = 'free'
     where u.id in (select user_id from fini)
       and u.plan = 'pro'
       and u.role is distinct from 'admin'
       and not exists (
         select 1 from public.subscriptions s2
          where s2.user_id = u.id
            and s2.stripe_subscription_id like 'sub\_%' escape '\'
            and s2.status in ('active', 'trialing', 'past_due')
       )
       -- ... ni avec un AUTRE pass encore en cours (deux pass payes : le plus ancien finit, l'autre court encore).
       and not exists (
         select 1 from public.subscriptions s3
          where s3.user_id = u.id
            and s3.stripe_subscription_id not like 'sub\_%' escape '\'
            and s3.billing_interval = 'week'
            and s3.status = 'active'
            and s3.current_period_end is not null
            and s3.current_period_end >= now()
       )
    returning u.id
  )
  select count(*) into touched from fini;
  return touched;
end;
$$;

revoke all on function public.expire_week_passes() from public, anon, authenticated;

comment on function public.expire_week_passes() is
  'Clot les pass semaine (paiement unique, stripe_subscription_id pi_...) echus et remet en free les comptes pro qui n''ont plus aucun abonnement actif. Executee toutes les 10 minutes par pg_cron (job expire-week-passes).';

create extension if not exists pg_cron;

select cron.unschedule('expire-week-passes')
 where exists (select 1 from cron.job where jobname = 'expire-week-passes');

select cron.schedule(
  'expire-week-passes',
  '*/10 * * * *',
  $$select public.expire_week_passes()$$
);
