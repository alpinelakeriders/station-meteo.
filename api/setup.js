// Premier contact de l'écran TRMNL avec le serveur perso.
import { sign } from "../lib/sign.js";
export default function handler(req, res) {
  const mac = String(req.headers["id"] || "").toUpperCase();
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  const q = new URLSearchParams({ page: "principale", t: String(Math.floor(Date.now() / 1000)) });
  q.set("k", sign(q.toString()));
  return res.status(200).json({ status: 200, api_key: sign("device:" + mac), friendly_id: "METEO1", image_url: `https://${host}/api/screen?${q}`, message: "Station météo Le Touvet" });
}
