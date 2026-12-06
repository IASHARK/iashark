// IASHARK - Google Search Console pour l'écran « Google & IA » de l'admin (06/12/2026).
// Appelle l'API Search Console (searchAnalytics.query) avec un COMPTE DE SERVICE Google :
//   1) on signe un jeton JWT (RS256, portée webmasters.readonly) avec la clé du compte de service ;
//   2) on l'échange contre un jeton d'accès (https://oauth2.googleapis.com/token) ;
//   3) on interroge https://www.googleapis.com/webmasters/v3/sites/{site}/searchAnalytics/query.
// Secrets (jamais dans le code) :
//   GSC_SERVICE_ACCOUNT_JSON : le contenu du fichier JSON du compte de service (créé par le patron) ;
//   GSC_SITE_URL             : la propriété Search Console, par défaut https://iashark.com/ .
// Tant que le secret manque, ou que le compte de service n'a pas accès à la propriété, la fonction répond
// { connected: false, reason } avec le code 200 : l'écran affiche « Search Console à brancher », jamais une erreur.
// Acces : compte connecté dont public.users.role = 'admin' (vérifié sous RLS avec le jeton de l'appelant), sinon 403.
// Mémoire : la dernière réponse est gardée 6 h dans gsc_cache (migration 0081) pour ne pas appeler Google à
// chaque ouverture ; { refresh: true } force un nouvel appel. Sans la table, la fonction marche quand même.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { fetchSearchConsole } from "./gsc.ts";

const SUPA_URL = Deno.env.get("SUPABASE_URL")!;
const SUPA_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const CACHE_HOURS = 6;
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  const authorization = req.headers.get("Authorization");
  if (!authorization) return json({ error: "unauthorized" }, 401);
  const supabase = createClient(SUPA_URL, SUPA_ANON_KEY, { global: { headers: { Authorization: authorization } } });
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return json({ error: "unauthorized" }, 401);
  const { data: me } = await supabase.from("users").select("role").eq("id", auth.user.id).maybeSingle();
  if (!me || me.role !== "admin") return json({ error: "forbidden" }, 403);

  let refresh = false;
  try {
    const body = await req.json();
    refresh = !!(body && body.refresh);
  } catch { /* corps vide : normal */ }

  // Secret absent ou illisible : pas branché (pas une erreur).
  const raw = Deno.env.get("GSC_SERVICE_ACCOUNT_JSON");
  if (!raw) return json({ connected: false, reason: "secret_missing" });
  let sa: { client_email: string; private_key: string };
  try {
    const p = JSON.parse(raw);
    if (!p.client_email || !p.private_key) throw new Error("incomplete");
    sa = { client_email: String(p.client_email), private_key: String(p.private_key) };
  } catch {
    return json({ connected: false, reason: "secret_invalid" });
  }
  const site = Deno.env.get("GSC_SITE_URL") || "https://iashark.com/";

  // Mémoire (clé de service, table gsc_cache) : tout échec est ignoré.
  const db = SERVICE_KEY ? createClient(SUPA_URL, SERVICE_KEY, { auth: { persistSession: false } }) : null;
  const cacheKey = "search-console:" + site;
  if (db && !refresh) {
    try {
      const { data: c } = await db.from("gsc_cache").select("valeur, maj").eq("cle", cacheKey).maybeSingle();
      if (c && Date.now() - new Date(c.maj).getTime() < CACHE_HOURS * 3600000) return json({ ...(c.valeur as object), cached: true });
    } catch { /* pas de mémoire : on interroge Google */ }
  }

  try {
    const result = await fetchSearchConsole(sa, site, new Date(), fetch as never);
    if (db) {
      try { await db.from("gsc_cache").upsert({ cle: cacheKey, valeur: result, maj: new Date().toISOString() }, { onConflict: "cle" }); } catch { /* sans importance */ }
    }
    return json(result);
  } catch (e) {
    const code = e instanceof Error ? e.message : "error";
    if (code === "no_access") return json({ connected: false, reason: "no_access" });
    if (code === "token_refused") return json({ connected: false, reason: "token_refused" });
    return json({ connected: false, reason: "google_error" });
  }
});
