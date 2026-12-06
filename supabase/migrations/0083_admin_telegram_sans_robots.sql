-- Admin Telegram : les « vues » de la fenetre ne comptent plus les visites internes, robots ni QA
-- (meme regle que l'ecran Diagnostics : admin_internal_reason + comptes internes + sessions qa%).
-- Le reste de la fonction est identique a 0069.
create or replace function public.admin_telegram()
returns json
language plpgsql
stable
security definer
set search_path = public, auth
as $$
begin
  if not public.admin_is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return (
    select json_build_object(
      'generated_at', now(),
      'inscrits', (select count(*) from public.users u where not public.admin_internal_account(u.email, u.role)),
      'laisses', (select count(*) from public.telegram_contacts c join public.users u on u.id = c.user_id
                  where not c.sans_telegram and not public.admin_internal_account(u.email, u.role)),
      'sans', (select count(*) from public.telegram_contacts c join public.users u on u.id = c.user_id
                  where c.sans_telegram and not public.admin_internal_account(u.email, u.role)),
      'vues', (select count(*) from public.funnel_events e
               where e.event_type = 'gate_view' and e.metadata->>'gate' = 'telegram_demande'
                 and public.admin_internal_reason(e.metadata) is null
                 and coalesce(e.session_id, '') not ilike 'qa%'
                 and (e.user_id is null or e.user_id not in
                      (select u.id from public.users u where public.admin_internal_account(u.email, u.role)))),
      'vues_sessions', (select count(distinct e.session_id) from public.funnel_events e
               where e.event_type = 'gate_view' and e.metadata->>'gate' = 'telegram_demande'
                 and public.admin_internal_reason(e.metadata) is null
                 and coalesce(e.session_id, '') not ilike 'qa%'
                 and (e.user_id is null or e.user_id not in
                      (select u.id from public.users u where public.admin_internal_account(u.email, u.role)))),
      'lignes', coalesce((
        select json_agg(json_build_object(
          'created_at', c.created_at,
          'updated_at', c.updated_at,
          'email', coalesce(u.email, au.email),
          'email_masked', public.admin_mask_email(coalesce(u.email, au.email)),
          'plan', case when u.plan in ('pro', 'famille') then 'pro' else 'free' end,
          'plan_au_moment', c.plan_au_moment,
          'pseudo', c.pseudo,
          'sans_telegram', c.sans_telegram,
          'langue', c.langue,
          'marche', c.marche,
          'langue_navigateur', c.langue_navigateur,
          'is_internal', public.admin_internal_account(u.email, u.role)
        ) order by c.sans_telegram, c.updated_at desc)
        from public.telegram_contacts c
        left join public.users u on u.id = c.user_id
        left join auth.users au on au.id = c.user_id
      ), '[]'::json)
    )
  );
end;
$$;

revoke all on function public.admin_telegram() from public, anon;
grant execute on function public.admin_telegram() to authenticated;
