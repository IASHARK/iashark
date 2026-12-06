-- IASHARK - 0081 : mémoire de la fonction admin-search-console (06/12/2026).
--
-- La fonction Edge admin-search-console interroge Google Search Console. Pour ne pas appeler Google à chaque
-- ouverture de l'écran « Google & IA », elle garde la dernière réponse ici et la réutilise pendant 6 heures.
-- Comme admin_alertes_etat (0070) : RLS activée SANS politique, aucun droit pour anon / authenticated ;
-- seule la fonction Edge, avec la clé de service, lit et écrit. Aucune donnée personnelle : des totaux de clics
-- et des requêtes de recherche anonymes.
-- Sans cette table, la fonction marche quand même (elle interroge Google à chaque fois).

create table if not exists public.gsc_cache (
  cle text primary key,
  valeur jsonb not null,
  maj timestamptz not null default now()
);
alter table public.gsc_cache enable row level security;
revoke all on public.gsc_cache from public, anon, authenticated;
