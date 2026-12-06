-- IASHARK - 0084 : cartes « Clics vers Lolly » et « Visites retirées » de l'admin (06/12/2026).
--
-- admin_lolly_clics(p_days) : clics HUMAINS sur nos liens /go/lolly/<source> (lignes « click » de
--   funnel_events, metadata.kind = 'go_lolly'), par source (site, x, telegram, email) et par emplacement
--   (metadata.emplacement). Robots, apercus de lien, tests, appareil du proprietaire et comptes internes sont
--   ecartes de ces totaux ; le nombre de clics de robots est donne a part pour pouvoir verifier.
-- admin_visites_retirees(p_days) : visites ecartees des chiffres (memes regles que admin_diagnostics, 0052),
--   comptees par raison, avec combien de ces visites se sont quand meme inscrites ou ont paye.
-- Les deux : SECURITY DEFINER, lecture seule, admin seulement, jamais executables par anon. Jours a l'heure de Paris.
-- Aucune table nouvelle. Aucun prix dans ce fichier. A appliquer par le developpeur.

create or replace function public.admin_lolly_clics(p_days integer default 7)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_days integer := least(greatest(coalesce(p_days, 7), 1), 90);
begin
  if not public.admin_is_admin() then
    raise exception 'access_denied' using errcode = '42501';
  end if;

  return (
    with win as (
      select (b.today - (v_days - 1))::timestamp at time zone 'Europe/Paris' as w_start,
        b.today as to_d, b.today - (v_days - 1) as from_d
      from (select (now() at time zone 'Europe/Paris')::date as today) b
    ),
    ck as (
      select
        coalesce(nullif(lower(btrim(e.metadata->>'source')), ''), 'site') as source,
        coalesce(nullif(lower(btrim(e.metadata->>'emplacement')), ''), 'inconnu') as emplacement,
        (public.admin_internal_reason(e.metadata) is null
          and coalesce(e.session_id, '') not ilike 'qa%'
          and (e.user_id is null or e.user_id not in
               (select u.id from public.users u where public.admin_internal_account(u.email, u.role)))) as human,
        (e.metadata->>'bot' = 'true') as is_bot
      from public.funnel_events e, win w
      where e.event_type = 'click'
        and e.metadata->>'kind' = 'go_lolly'
        and e.created_at >= w.w_start
    )
    select json_build_object(
      'range', (select json_build_object('from', from_d, 'to', to_d, 'days', v_days) from win),
      'humains', (select count(*) from ck where human),
      'robots', (select count(*) from ck where is_bot),
      'by_source', coalesce((select json_agg(x order by x.clics desc, x.source)
        from (select source, count(*) as clics from ck where human group by 1) x), '[]'::json),
      'by_emplacement', coalesce((select json_agg(x order by x.clics desc, x.emplacement)
        from (select emplacement, count(*) as clics from ck where human group by 1) x), '[]'::json)
    )
  );
end;
$$;

revoke all on function public.admin_lolly_clics(integer) from public, anon;
grant execute on function public.admin_lolly_clics(integer) to authenticated;

create or replace function public.admin_visites_retirees(p_days integer default 7)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_days integer := least(greatest(coalesce(p_days, 7), 1), 90);
begin
  if not public.admin_is_admin() then
    raise exception 'access_denied' using errcode = '42501';
  end if;

  return (
    with win as (
      select (b.today - (v_days - 1))::timestamp at time zone 'Europe/Paris' as w_start,
        b.today as to_d, b.today - (v_days - 1) as from_d
      from (select (now() at time zone 'Europe/Paris')::date as today) b
    ),
    ev as (
      select e.session_id, e.event_type, e.created_at,
        case when jsonb_typeof(e.metadata) = 'object' then e.metadata else '{}'::jsonb end as md,
        public.admin_internal_reason(e.metadata) as reason,
        (e.user_id is not null and e.user_id in
          (select u.id from public.users u where public.admin_internal_account(u.email, u.role))) as internal_user
      from public.funnel_events e, win w
      where e.session_id is not null and e.created_at >= w.w_start
    ),
    sess as (
      select s.session_id,
        coalesce(
          (array_agg(s.reason order by s.created_at) filter (where s.reason is not null))[1],
          case when s.session_id ilike 'qa%' then 'qa' end,
          case when bool_or(s.internal_user) then 'account' end
        ) as reason,
        bool_or(s.event_type = 'signup_completed') as signed_up,
        bool_or(s.event_type = 'checkout_success_view') as paid
      from ev s
      group by s.session_id
    ),
    removed as (select * from sess where reason is not null)
    select json_build_object(
      'range', (select json_build_object('from', from_d, 'to', to_d, 'days', v_days) from win),
      'total', (select count(*) from removed),
      'signed_up', (select count(*) from removed where signed_up),
      'paid', (select count(*) from removed where paid),
      'by_reason', coalesce((select json_agg(x order by x.sessions desc, x.reason)
        from (select reason, count(*) as sessions,
                count(*) filter (where signed_up) as signed_up,
                count(*) filter (where paid) as paid
              from removed group by 1) x), '[]'::json)
    )
  );
end;
$$;

revoke all on function public.admin_visites_retirees(integer) from public, anon;
grant execute on function public.admin_visites_retirees(integer) to authenticated;
