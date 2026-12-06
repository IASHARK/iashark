-- 06/12/2026 : deux formules mensuelles. « Pronos » (6,95) = le pari retenu de chaque match ;
-- « Pronos + Combines » (9,95) = le pari et tous les combines (l'ancien Pro).
-- Migration ADDITIVE : users.plan reste 'free' | 'pro' | 'famille' (rien ne change pour les
-- abonnes existants). pronos_seulement = true seulement pour un abonnement dont le produit Stripe
-- est « Pronos » (ou metadata iashark_plan = pronos) : il voit le pari, pas les combines.
-- Ecrit uniquement par stripe-webhook / sync-subscription (cle de service) ; la colonne n'est pas
-- dans la liste des colonnes modifiables par un compte (grant update de 0001 : email, capital, updated_at).
alter table public.users
  add column if not exists pronos_seulement boolean not null default false;

comment on column public.users.pronos_seulement is
  'true = abonne a la formule Pronos (pari de chaque match, sans combines). Defaut false = acces complet. Ecrit par le webhook Stripe uniquement.';
