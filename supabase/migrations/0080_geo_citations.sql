-- IASHARK - 0080 : « Citations par les IA » (écran Google & IA de l'admin, 06/12/2026).
--
-- Une ligne = une question posée à une IA (ou à un moteur de recherche) un jour donné, et ce qu'elle a répondu :
-- est-ce qu'IASHARK est cité, à quelle place, et quels concurrents sont cités à la place.
-- Les lignes sont saisies à la main par le développeur (ou un script) après chaque mesure : jamais par le site.
--
-- Sécurité : RLS activée, AUCUNE politique, aucun droit direct pour anon / authenticated. La seule lecture
-- possible est admin_geo_citations(), réservée à public.admin_is_admin(). L'écriture se fait en SQL
-- (éditeur Supabase / clé de service), jamais depuis le navigateur.
--
-- Le point de départ mesuré le 05/12/2026 est dans supabase/seeds/geo_citations_2026-12-05.sql
-- (à lancer après cette migration ; relançable sans doublon).

create table if not exists public.geo_citations (
  id bigint generated always as identity primary key,
  date date not null,
  ia text not null,
  question text not null,
  langue text,
  cite boolean not null,
  position text,
  concurrents text,
  note text,
  created_at timestamptz not null default now(),
  constraint geo_citations_langue_check check (langue is null or langue ~ '^[a-z]{2}$'),
  constraint geo_citations_unique unique (date, ia, question)
);
create index if not exists geo_citations_date on public.geo_citations (date desc, id);

alter table public.geo_citations enable row level security;
revoke all on public.geo_citations from public, anon, authenticated;

create or replace function public.admin_geo_citations(p_limit integer default 200)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.admin_is_admin() then
    raise exception 'access_denied' using errcode = '42501';
  end if;
  return (
    select coalesce(json_agg(x order by x.date desc, x.id), '[]'::json)
    from (
      select g.id, g.date, g.ia, g.question, g.langue, g.cite, g.position, g.concurrents, g.note
      from public.geo_citations g
      order by g.date desc, g.id
      limit least(greatest(coalesce(p_limit, 200), 1), 500)
    ) x
  );
end;
$$;

revoke all on function public.admin_geo_citations(integer) from public, anon;
grant execute on function public.admin_geo_citations(integer) to authenticated;
