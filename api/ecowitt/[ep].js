// Relais Ecowitt pour l'écran iPad. Transmet la demande à api.ecowitt.net et ajoute l'en-tête
// qui autorise Safari à lire la réponse. Si l'iPad n'envoie pas de clés, on utilise celles
// enregistrées dans Vercel (ECOWITT_*), ainsi rien à saisir sur l'iPad.
import { ACCESS_CODE } from "../../lib/config.js";
const ALLOWED = ["real_time", "history"];

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");
  const ep = String((req.query && req.query.ep) || "");
  if (!ALLOWED.includes(ep)) return res.status(404).json({ code: -1, msg: "point d'accès inconnu" });
  const u = new URL(req.url, "http://x"), q = u.searchParams;
  q.delete("ep");
  if (!q.get("application_key") || !q.get("api_key")) {
    if (ACCESS_CODE && q.get("code") !== ACCESS_CODE) return res.status(403).json({ code: -1, msg: "code d'accès manquant" });
    q.set("application_key", process.env.ECOWITT_APPLICATION_KEY || "");
    q.set("api_key", process.env.ECOWITT_API_KEY || "");
    if (!q.get("mac")) q.set("mac", (process.env.ECOWITT_MAC || "").toUpperCase());
  }
  q.delete("code");
  try {
    const r = await fetch("https://api.ecowitt.net/api/v3/device/" + ep + "?" + q.toString(), { headers: { "User-Agent": "ecran-meteo-ipad" } });
    const body = await r.text();
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.status(r.status).send(body);
  } catch (e) {
    return res.status(502).json({ code: -1, msg: "Ecowitt injoignable depuis le relais" });
  }
}
