// Logique pure de admin-search-console : signature du jeton Google (JWT RS256), appels Search Console,
// mise en forme. Aucune dépendance Deno : testable avec Node (tests/admin-google-ia.test.js).
export const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
export const TOKEN_URL = "https://oauth2.googleapis.com/token";

export type Fetch = (url: string, init?: Record<string, unknown>) => Promise<{ ok: boolean; status: number; json: () => Promise<any> }>;
type Row = { keys?: string[]; clicks?: number; impressions?: number; ctr?: number; position?: number };
export type ServiceAccount = { client_email: string; private_key: string };

export function b64url(input: Uint8Array | string): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// Clé privée PEM (PKCS#8) -> clé de signature RS256.
async function importKey(pem: string): Promise<CryptoKey> {
  const body = pem.replace(/-----BEGIN PRIVATE KEY-----/, "").replace(/-----END PRIVATE KEY-----/, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  return await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
}

// JWT signé : en-tête {alg RS256, typ JWT}, revendications iss / scope / aud / iat / exp (1 h au plus).
export async function signedJwt(sa: ServiceAccount, nowSec: number): Promise<string> {
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({ iss: sa.client_email, scope: SCOPE, aud: TOKEN_URL, iat: nowSec, exp: nowSec + 3600 }));
  const key = await importKey(sa.private_key);
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(header + "." + claims)));
  return header + "." + claims + "." + b64url(sig);
}

export async function accessToken(sa: ServiceAccount, nowSec: number, doFetch: Fetch): Promise<string> {
  const assertion = await signedJwt(sa, nowSec);
  const res = await doFetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }).toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error("token_refused");
  return String(data.access_token);
}

export const ymd = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86400000);

export async function query(site: string, token: string, body: Record<string, unknown>, doFetch: Fetch): Promise<Row[]> {
  const url = "https://www.googleapis.com/webmasters/v3/sites/" + encodeURIComponent(site) + "/searchAnalytics/query";
  const res = await doFetch(url, {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ type: "web", ...body }),
  });
  if (res.status === 401 || res.status === 403 || res.status === 404) throw new Error("no_access");
  if (!res.ok) throw new Error("google_error_" + res.status);
  const data = await res.json();
  return Array.isArray(data.rows) ? data.rows : [];
}

// Sans dimension, Google renvoie une seule ligne : le total de la période. Aucune ligne = pas de données.
export const total = (rows: Row[]) =>
  rows.length ? { clicks: rows[0].clicks ?? 0, impressions: rows[0].impressions ?? 0, ctr: rows[0].ctr ?? 0, position: rows[0].position ?? null } : null;
export const list = (rows: Row[]) =>
  rows.map((r) => ({ key: String((r.keys || [""])[0]), clicks: r.clicks ?? 0, impressions: r.impressions ?? 0, ctr: r.ctr ?? 0, position: r.position ?? null }));

export async function fetchSearchConsole(sa: ServiceAccount, site: string, now: Date, doFetch: Fetch) {
  const token = await accessToken(sa, Math.floor(now.getTime() / 1000), doFetch);
  // Search Console publie ses chiffres avec environ 2 jours de retard : la fenêtre se termine il y a 2 jours.
  const end = addDays(now, -2);
  const range = (days: number) => ({ startDate: ymd(addDays(end, -(days - 1))), endDate: ymd(end) });
  const [t7, t28, daily, queries, pages] = await Promise.all([
    query(site, token, range(7), doFetch),
    query(site, token, range(28), doFetch),
    query(site, token, { ...range(28), dimensions: ["date"], rowLimit: 28 }, doFetch),
    query(site, token, { ...range(28), dimensions: ["query"], rowLimit: 15 }, doFetch),
    query(site, token, { ...range(28), dimensions: ["page"], rowLimit: 15 }, doFetch),
  ]);
  return {
    connected: true,
    site,
    fetched_at: now.toISOString(),
    range: { from: range(28).startDate, to: range(28).endDate },
    range7: { from: range(7).startDate, to: range(7).endDate },
    d7: total(t7),
    d28: total(t28),
    daily: list(daily).map((r) => ({ date: r.key, clicks: r.clicks, impressions: r.impressions })).sort((a, b) => a.date.localeCompare(b.date)),
    queries: list(queries),
    pages: list(pages),
    cached: false,
  };
}
