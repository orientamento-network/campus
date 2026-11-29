// Campus · funzione "contatto"
// Riceve il modulo "Scrivici", verifica il controllo anti-bot di Cloudflare Turnstile
// e salva la richiesta nella tabella public.richieste.
// Segreto richiesto: TURNSTILE_SECRET (Edge Functions → Secrets).
// "Verify JWT" va disattivato per questa funzione (la chiamano anche i visitatori non registrati).
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const s = (x: unknown, n: number) => (typeof x === "string" && x.trim() ? x.trim().slice(0, n) : null);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  try {
    const b = await req.json();
    // 1. Verifica anti-bot
    const f = new FormData();
    f.append("secret", Deno.env.get("TURNSTILE_SECRET") ?? "");
    f.append("response", typeof b.token === "string" ? b.token : "");
    const ip = (req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "").split(",")[0].trim();
    if (ip) f.append("remoteip", ip);
    const v = await (await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: f })).json();
    if (!v.success) return json({ error: "captcha" }, 400);
    // 2. Salvataggio
    const row = {
      nome: s(b.nome, 120), azienda: s(b.azienda, 160), email: s(b.email, 160)?.toLowerCase() ?? null,
      telefono: s(b.telefono, 40), corso: s(b.corso, 200), partecipanti: s(b.partecipanti, 20),
      modalita: s(b.modalita, 60), sede: s(b.sede, 80), messaggio: s(b.messaggio, 4000), pagina: s(b.pagina, 300),
    };
    let key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!key) { try { key = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default ?? ""; } catch (_) { /* nessuna chiave */ } }
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, key);
    const { error } = await sb.from("richieste").insert(row);
    if (error) return json({ error: error.message }, 400);
    return json({ ok: true });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
