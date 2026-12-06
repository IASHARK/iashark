-- IASHARK - 0085 : liste des adresses internes pour le MRR Stripe (06/12/2026).
-- La fonction Edge admin-revenue doit retirer du MRR les comptes internes et de test, avec la MEME regle que
-- l'ecran Argent (public.admin_internal_account : role admin, compte du proprietaire, e2e / playwright / example.*).
-- admin_internal_account est fermee aux utilisateurs connectes : cette fonction admin la leur rend lisible,
-- en lecture seule, pour l'administrateur seulement. Elle ne renvoie que des adresses de comptes internes.
create or replace function public.admin_internal_emails()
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
  return coalesce((
    select json_agg(distinct lower(btrim(u.email)))
    from public.users u
    where u.email is not null and public.admin_internal_account(u.email, u.role)
  ), '[]'::json);
end;
$$;

revoke all on function public.admin_internal_emails() from public, anon;
grant execute on function public.admin_internal_emails() to authenticated;
