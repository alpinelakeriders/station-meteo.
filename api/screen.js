// Image PNG 800x480 4 gris d'une page. Pour l'écran (adresse signée) ou pour l'aperçu (?demo).
import { screen, PAGES } from "../lib/core.js";
import { verify } from "../lib/sign.js";
import { ACCESS_CODE } from "../lib/config.js";

export default async function handler(req, res) {
  const url = new URL(req.url, "http://x");
  const q = url.searchParams;
  const demo = q.has("demo");
  const page = PAGES.includes(q.get("page")) ? q.get("page") : "principale";
  const signed = q.has("k") && verify(url.search.slice(1));
  if (!demo && !signed && ACCESS_CODE && q.get("code") !== ACCESS_CODE) return res.status(403).send("Code d'accès manquant");
  const bat = q.has("bat") ? parseInt(q.get("bat"), 10) : undefined;
  try {
    const png = await screen(page, { demo, battery: bat, veille: q.has("veille") ? "Veille jusqu'à " + (process.env.TRMNL_NUIT_FIN || 5) + "h00" : "" });
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Content-Length", String(png.length));
    res.setHeader("Cache-Control", signed ? "public, max-age=600" : "no-store");
    return res.status(200).send(png);
  } catch (e) {
    console.error(e);
    return res.status(500).send("Erreur de rendu : " + e.message);
  }
}
