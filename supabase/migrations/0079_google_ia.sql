-- IASHARK - 0079 : écran « Google & IA » de l'admin, visites venues des IA et de Google (06/12/2026).
--
-- Demande du patron : voir d'où viennent exactement les visites qui arrivent de Google et des IA
-- (ChatGPT, Perplexity, Gemini, Copilot, Claude), page par page, et ce qu'elles deviennent
-- (inscriptions, paiements).
--
-- admin_google_ia(p_days) : SECURITY DEFINER, lecture seule, réservée à public.admin_is_admin(),
-- exécutable par authenticated seulement (même modèle que admin_diagnostics, migration 0052).
--   - Source = public.admin_source_group (mêmes règles que le reste de l'admin) : groupe 'ia' et groupe 'google'.
--   - Google = recherche naturelle : les liens de pub payante (utm_medium cpc / ppc / paid...) sont écartés.
--   - Une IA est reconnue par le texte de la source (utm_source ou site d'origine) : chatgpt / openai, perplexity,
--     gemini, copilot, claude. Le reste du groupe 'ia' va dans « autre ».
--   - Mêmes exclusions que partout : robots, tests, appareil du propriétaire, comptes internes.
--   - Une visite = une session (un onglet), comptée à sa première page vue. Jours à l'heure de Paris.
--   - « Ont regardé » = a ouvert un match OU vu au moins 2 pages.
--   - Rien n'est inventé : si aucune visite, les listes sont vides et les totaux valent 0.
-- Aucune table nouvelle. À appliquer dans Supabase par le développeur (rien n'est appliqué par ce fichier tant
-- qu'il n'est pas lancé).

create or replace function public.admin_google_ia(p_days integer default 30)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 90);
begin
  if not public.admin_is_admin() then
    raise exception 'access_denied' using errcode = '42501';
  end if;

  return (
    with win as (
      select b.today as to_d,
        b.today - (v_days - 1) as from_d,
        greatest((b.today - (v_days - 1))::timestamp at time zone 'Europe/Paris', '2026-09-13 19:00:00+00'::timestamptz) as w_start,
        now() as w_end
      from (select (now() at time zone 'Europe/Paris')::date as today) b
    ),
    flagged as (
      select distinct e.session_id
      from public.funnel_events e, win w
      where e.session_id is not null
        and e.created_at >= w.w_start - interval '1 day'
        and e.created_at <= w.w_end
        and (public.admin_internal_reason(e.metadata) is not null or e.session_id ilike 'qa%'
          or e.user_id in (select u.id from public.users u where public.admin_internal_account(u.email, u.role)))
    ),
    raw as (
      select e.session_id, e.event_type, e.page, e.created_at,
        case when jsonb_typeof(e.metadata) = 'object' then e.metadata else '{}'::jsonb end as md
      from public.funnel_events e, win w
      where e.session_id is not null
        and e.created_at >= w.w_start
        and e.created_at <= w.w_end
        and not exists (select 1 from flagged f where f.session_id = e.session_id)
    ),
    first_pv as (
      select distinct on (session_id) session_id, page, created_at, md
      from raw
      where event_type = 'page_view'
      order by session_id, created_at, md->>'pv'
    ),
    sess0 as (
      select f.session_id,
        (f.created_at at time zone 'Europe/Paris')::date as day,
        left(coalesce(f.page, ''), 300) as landing,
        public.admin_source_group(f.md->>'utm_source', f.md->>'ref', f.md->>'browser') as src,
        lower(btrim(coalesce(nullif(btrim(f.md->>'utm_source'), ''), nullif(btrim(f.md->>'ref'), ''), ''))) as s,
        lower(btrim(coalesce(f.md->>'utm_medium', ''))) as medium
      from first_pv f
    ),
    sess as (
      select s.session_id, s.day, s.landing,
        case when s.src = 'ia' then 'ia' else 'google' end as kind,
        case
          when s.src <> 'ia' then null
          when s.s ~ 'chatgpt|openai' then 'chatgpt'
          when s.s ~ 'perplexity' then 'perplexity'
          when s.s ~ 'gemini' then 'gemini'
          when s.s ~ 'copilot' then 'copilot'
          when s.s ~ 'claude' then 'claude'
          else 'autre'
        end as ia_name
      from sess0 s
      where s.src = 'ia'
        or (s.src = 'google' and s.medium not in ('cpc', 'ppc', 'paid', 'paidsearch', 'paid_search', 'paid_social', 'display'))
    ),
    agg as (
      select r.session_id,
        count(*) filter (where r.event_type = 'page_view') as pageviews,
        bool_or(r.event_type = 'page_view' and r.page ~ '/match(/[0-9]{1,12})?(\.html)?$') as saw_match,
        bool_or(r.event_type = 'signup_completed') as signed_up,
        bool_or(r.event_type = 'checkout_started' or (r.event_type = 'click' and r.md->>'kind' = 'checkout')) as pay_click,
        bool_or(r.event_type = 'checkout_success_view') as pay_success
      from raw r
      where r.session_id in (select session_id from sess)
      group by 1
    ),
    fs as (
      select s.session_id, s.day, s.landing, s.kind, s.ia_name,
        (a.saw_match or a.pageviews >= 2) as engaged, a.signed_up, a.pay_click, a.pay_success
      from sess s
      join agg a on a.session_id = s.session_id
    )
    select json_build_object(
      'range', json_build_object('from', w.from_d, 'to', w.to_d, 'days', v_days),
      'totals', json_build_object(
        'ia', (select json_build_object(
            'sessions', count(*),
            'engaged', count(*) filter (where engaged),
            'signups', count(*) filter (where signed_up),
            'pay_clicks', count(*) filter (where pay_click),
            'pay_success', count(*) filter (where pay_success)
          ) from fs where kind = 'ia'),
        'google', (select json_build_object(
            'sessions', count(*),
            'engaged', count(*) filter (where engaged),
            'signups', count(*) filter (where signed_up),
            'pay_clicks', count(*) filter (where pay_click),
            'pay_success', count(*) filter (where pay_success)
          ) from fs where kind = 'google')
      ),
      'by_ia', (select coalesce(json_agg(x order by x.sessions desc, x.name), '[]'::json) from (
          select ia_name as name,
            count(*) as sessions,
            count(*) filter (where engaged) as engaged,
            count(*) filter (where signed_up) as signups,
            count(*) filter (where pay_click) as pay_clicks,
            count(*) filter (where pay_success) as pay_success
          from fs where kind = 'ia' group by ia_name) x),
      'daily', (select coalesce(json_agg(x order by x.day), '[]'::json) from (
          select (w.from_d + g.n) as day,
            count(fs.session_id) filter (where fs.kind = 'ia') as ia,
            count(fs.session_id) filter (where fs.kind = 'google') as google
          from generate_series(0, v_days - 1) as g(n)
          left join fs on fs.day = (w.from_d + g.n)
          group by g.n) x),
      'landing_ia', (select coalesce(json_agg(x order by x.sessions desc, x.page), '[]'::json) from (
          select regexp_replace(regexp_replace(landing, '\?.*$', ''), '/match/[0-9]{1,12}(\.html)?$', '/match/') as page,
            count(*) as sessions,
            count(*) filter (where engaged) as engaged,
            count(*) filter (where signed_up) as signups,
            count(*) filter (where pay_success) as pay_success
          from fs where kind = 'ia' group by 1 order by count(*) desc, 1 limit 10) x),
      'landing_google', (select coalesce(json_agg(x order by x.sessions desc, x.page), '[]'::json) from (
          select regexp_replace(regexp_replace(landing, '\?.*$', ''), '/match/[0-9]{1,12}(\.html)?$', '/match/') as page,
            count(*) as sessions,
            count(*) filter (where engaged) as engaged,
            count(*) filter (where signed_up) as signups,
            count(*) filter (where pay_success) as pay_success
          from fs where kind = 'google' group by 1 order by count(*) desc, 1 limit 10) x)
    )
    from win w
  );
end;
$$;

revoke all on function public.admin_google_ia(integer) from public, anon;
grant execute on function public.admin_google_ia(integer) to authenticated;
