// Campus · funzione "video"
// Collega i video dei corsi a Bunny Stream senza mai mostrare le chiavi nel browser.
//  azione "carica"  (amministratore): crea il video su Bunny e firma il caricamento diretto dal browser (TUS)
//  azione "stato"   (amministratore): a che punto è la conversione del video
//  azione "elimina" (amministratore): cancella il video da Bunny
//  azione "guarda"  (studente iscritto al corso, o amministratore): restituisce un link di visione firmato,
//                   valido qualche ora e solo per quel video
// Segreti richiesti (Supabase → Edge Functions → Secrets):
//   BUNNY_LIBRARY_ID  numero della Video Library
//   BUNNY_API_KEY     "API Key" della Video Library (Stream → libreria → API)
//   BUNNY_CDN_HOST    "CDN Hostname", es. vz-12345678-abc.b-cdn.net
//   BUNNY_TOKEN_KEY   chiave della "CDN token authentication" (Stream → libreria → Security)
// "Verify JWT" va disattivato: la funzione controlla da sola chi la chiama.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const LIB = Deno.env.get("BUNNY_LIBRARY_ID") ?? "";
const KEY = Deno.env.get("BUNNY_API_KEY") ?? "";
const HOST = (Deno.env.get("BUNNY_CDN_HOST") ?? "").replace(/^https?:\/\//, "").replace(/\/+$/, "");
const TKEY = Deno.env.get("BUNNY_TOKEN_KEY") ?? "";
const API = `https://video.bunnycdn.com/library/${LIB}/videos`;
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORE_VISIONE = 6; // validità del link di visione

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const b64url = (b: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const sha256hex = async (s: string) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
async function hmac(key: string, msg: string) {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return await crypto.subtle.sign("HMAC", k, enc.encode(msg));
}

// Link firmato con "token di cartella": vale per la playlist e per tutti i pezzi del video
// (algoritmo HS256 di bunny.net, come nella loro implementazione di riferimento)
async function linkFirmato(guid: string) {
  const dir = `/${guid}/`, exp = String(Math.floor(Date.now() / 1000) + ORE_VISIONE * 3600);
  const tok = "HS256-" + b64url(await hmac(TKEY, dir + exp + "token_path=" + dir));
  const base = `https://${HOST}/bcdn_token=${tok}&token_path=${encodeURIComponent(dir)}&expires=${exp}`;
  return { url: `${base}${dir}playlist.m3u8`, poster: `${base}${dir}thumbnail.jpg`, scade: +exp };
}

const bunny = (path: string, init: RequestInit = {}) =>
  fetch(API + path, { ...init, headers: { AccessKey: KEY, accept: "application/json", "content-type": "application/json", ...(init.headers || {}) } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const b = await req.json().catch(() => ({}));
    if (!LIB || !KEY || !HOST || !TKEY) return json({ error: "non_configurato" }, 503);

    let skey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!skey) { try { skey = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default ?? ""; } catch (_) { /* */ } }
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, skey, { auth: { persistSession: false } });

    // Chi sta chiamando?
    const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await sb.auth.getUser(token);
    const uid = u?.user?.id;
    if (!uid) return json({ error: "accesso" }, 401);
    const { data: me } = await sb.from("profiles").select("role").eq("id", uid).maybeSingle();
    const isAdmin = me?.role === "admin";

    if (b.azione === "guarda") {
      const guid = String(b.guid || ""), cid = String(b.course_id || "");
      if (!GUID.test(guid)) return json({ error: "dati" }, 400);
      if (!isAdmin) {
        // Solo chi è iscritto al corso che contiene questo video
        const { data: en } = await sb.from("enrollments").select("id").eq("user_id", uid).eq("course_id", cid).maybeSingle();
        if (!en) return json({ error: "permesso" }, 403);
        const { data: co } = await sb.from("courses").select("data").eq("id", cid).maybeSingle();
        if (!co || !JSON.stringify(co.data || {}).includes(guid)) return json({ error: "permesso" }, 403);
      }
      const r = await bunny("/" + guid);
      const v = r.ok ? await r.json() : null;
      // status 4 = pronto; 3 = in conversione ma già guardabile in parte; 5/6 = errore
      const st = v ? Number(v.status) : -1;
      return json({ ...(await linkFirmato(guid)), pronto: st === 4 || st === 3, stato: st, avanzamento: v?.encodeProgress ?? 0, durata: v?.length ?? 0 });
    }

    if (!isAdmin) return json({ error: "permesso" }, 403);

    if (b.azione === "carica") {
      const titolo = String(b.titolo || "Video").slice(0, 200);
      const r = await bunny("", { method: "POST", body: JSON.stringify({ title: titolo }) });
      if (!r.ok) return json({ error: "bunny", dettaglio: await r.text() }, 502);
      const v = await r.json();
      const scade = Math.floor(Date.now() / 1000) + 24 * 3600;
      const firma = await sha256hex(LIB + KEY + scade + v.guid);
      return json({ guid: v.guid, libraryId: LIB, scade, firma });
    }

    if (b.azione === "stato") {
      const guid = String(b.guid || "");
      if (!GUID.test(guid)) return json({ error: "dati" }, 400);
      const r = await bunny("/" + guid);
      if (!r.ok) return json({ error: "bunny" }, 502);
      const v = await r.json();
      return json({ stato: Number(v.status), avanzamento: v.encodeProgress ?? 0, durata: v.length ?? 0 });
    }

    if (b.azione === "elimina") {
      const guid = String(b.guid || "");
      if (!GUID.test(guid)) return json({ error: "dati" }, 400);
      const r = await bunny("/" + guid, { method: "DELETE" });
      return json({ ok: r.ok || r.status === 404 });
    }

    return json({ error: "azione" }, 400);
  } catch (e) {
    return json({ error: "errore", dettaglio: String((e as Error)?.message || e) }, 500);
  }
});
