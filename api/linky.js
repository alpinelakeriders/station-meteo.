// Consommation Linky en JSON (pour la page iPad). ?demo pour des données fictives.
import { linkyData } from "../lib/core.js";
import { ACCESS_CODE } from "../lib/config.js";
export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");
  const q = new URL(req.url, "http://x").searchParams;
  const demo = q.has("demo");
  if (!demo && ACCESS_CODE && q.get("code") !== ACCESS_CODE) return res.status(403).json({ ok: false, err: "Code d'accès manquant" });
  try { return res.status(200).json(await linkyData({ demo })); }
  catch (e) { return res.status(200).json({ ok: false, err: e.message }); }
}
