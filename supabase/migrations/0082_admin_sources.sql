-- IASHARK - 0082 : nouveaux groupes de sources de l'admin (06/12/2026).
--   email   : liens des e-mails (utm_source email / e-mail / brevo / sendinblue / newsletter, ou webmail mail.*) ;
--   lolly   : liens et visites venant de Lolly Bet ;
--   moteurs : « Autres moteurs » de recherche : DuckDuckGo, Yahoo, Ecosia, Yandex ;
--   tg      : abreviation de Telegram (utm_source=tg) rangee avec Telegram.
-- Avant : tout cela tombait dans « Autres sites ». Les regles sont IDENTIQUES a SOURCE_RULES (admin-dashboard.js),
-- dans le meme ordre (test de parite tests/admin-dashboard.test.js). Aucune donnee n'est reecrite : le classement est
-- calcule a la lecture, donc les visites deja enregistrees sont reclassees d'un coup.
-- Les listes de sources acceptees par les filtres des autres fonctions admin sont elargies (remplacement de texte,
-- idempotent : une seconde execution ne trouve plus le texte a remplacer).

create or replace function public.admin_source_group(p_utm text, p_ref text, p_browser text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when x.s is null then case
      when coalesce(p_browser, '') ilike 'TikTok%' then 'tiktok'
      when coalesce(p_browser, '') ilike 'Instagram%' then 'instagram'
      when coalesce(p_browser, '') ilike 'Facebook%' then 'facebook'
      when coalesce(p_browser, '') ilike 'Snapchat%' then 'snapchat'
      else 'direct' end
    when x.s ~ 'lolly' then 'lolly'
    when x.s ~ '^e-?mail$|brevo|sendinblue|newsletter|^mail\.' then 'email'
    when x.s ~ 'whatsapp|^wa\.me$' then 'whatsapp'
    when x.s ~ 'tiktok|musical\.ly|bytedance|^tt$' then 'tiktok'
    when x.s ~ 'instagram|^ig$' then 'instagram'
    when x.s ~ 'facebook|^fb$|(^|\.)fb\.com$|^m\.me$|messenger' then 'facebook'
    when x.s ~ '^t\.co$|twitter|^x$|(^|\.)x\.com$' then 'x'
    when x.s ~ 'youtube|youtu\.be|^yt$' then 'youtube'
    when x.s ~ 'snapchat|^snap$' then 'snapchat'
    when x.s ~ 'chatgpt|openai|perplexity|gemini\.google|copilot|claude\.ai|^ia$' then 'ia'
    when x.s ~ '(^|\.)google(\.|$)|googlequicksearchbox' then 'google'
    when x.s ~ '(^|\.)bing(\.|$)' then 'bing'
    when x.s ~ '(^|\.)(duckduckgo|yahoo|ecosia|yandex)(\.|$)' then 'moteurs'
    when x.s ~ 'reddit' then 'reddit'
    when x.s ~ 'telegram|^t\.me$|^tg$' then 'telegram'
    else 'other'
  end
  from (select nullif(lower(btrim(coalesce(nullif(btrim(p_utm), ''), nullif(btrim(p_ref), ''), ''))), '') as s) x
$$;
revoke all on function public.admin_source_group(text, text, text) from public, anon, authenticated;

do $$
declare
  r record;
  d text;
  n text;
begin
  for r in
    select p.oid from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname = 'public'
      and p.proname in ('admin_analytics', 'admin_recent_sessions', 'admin_live_view', 'admin_conversion_funnel',
                        'admin_members', 'admin_business', 'admin_recent_signups')
  loop
    d := pg_get_functiondef(r.oid);
    n := replace(d, $q$'reddit', 'telegram', 'direct', 'other')$q$,
                 $q$'reddit', 'telegram', 'email', 'lolly', 'moteurs', 'direct', 'other')$q$);
    if n <> d then
      execute n;
    elsif position($q$'moteurs'$q$ in d) = 0 then
      -- Ni remplace, ni deja a jour : le texte attendu n'a pas ete trouve. On le dit, jamais en silence.
      raise warning 'admin_sources 0082 : liste de sources introuvable dans la fonction oid % : a corriger a la main', r.oid;
    end if;
  end loop;
end
$$;
