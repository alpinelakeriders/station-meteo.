// Appelé par l'écran TRMNL à chaque réveil (mode « serveur perso » / BYOS).
import { PAGES, paris, TRMNL } from "../lib/core.js";
import * as store from "../lib/store.js";
import { sign } from "../lib/sign.js";

const DEV = "trmnl:device:v1";

function batteryPct(req) {
  const p = parseFloat(req.headers["percent-charged"]);
  if (p > 0 && p <= 100) return Math.round(p);
  const v = parseFloat(req.headers["battery-voltage"]);
  if (!(v > 2)) return undefined;
  return Math.max(0, Math.min(100, Math.round(((v - 3.2) / (4.1 - 3.2)) * 100)));
}

export default async function handler(req, res) {
  const mac = String(req.headers["id"] || "").toUpperCase();
  if (TRMNL.mac && mac && mac !== TRMNL.mac) return res.status(200).json({ status: 202, refresh_rate: 3600 });

  const nowMs = Date.now(), now = Math.floor(nowMs / 1000);
  const p = paris(nowMs), hr = +p.hour, min = +p.minute, sec = +p.second;
  const nuit = TRMNL.nuitDebut > TRMNL.nuitFin ? hr >= TRMNL.nuitDebut || hr < TRMNL.nuitFin : hr >= TRMNL.nuitDebut && hr < TRMNL.nuitFin;

  // Navigation au bouton : appui simple = page suivante, double appui = retour page principale
  const pages = TRMNL.pages.filter((x) => PAGES.includes(x));
  if (!pages.length) pages.push("principale");
  const dev = (await store.get(DEV)) || { page: pages[0], press: 0 };
  const src = String(req.headers["update-source"] || "timer").toLowerCase();
  const special = req.headers["special_function"] || req.headers["special-function"];
  if (special) { dev.page = pages[0]; dev.press = now; }
  else if (src === "button" || src === "ext0" || src === "ext1") {
    const i = pages.indexOf(dev.page);
    dev.page = pages[(i + 1) % pages.length]; dev.press = now;
  } else if (dev.page !== pages[0] && now - (dev.press || 0) > TRMNL.retourMin * 60) {
    dev.page = pages[0];
  }
  if (!pages.includes(dev.page)) dev.page = pages[0];

  // Rafraîchissement : toutes les N secondes le jour, sommeil jusqu'au matin la nuit
  let refresh = TRMNL.refresh, veille = "";
  if (nuit) {
    const secNow = hr * 3600 + min * 60 + sec, wake = TRMNL.nuitFin * 3600;
    let wait = wake - secNow; if (wait <= 0) wait += 86400;
    refresh = Math.max(300, wait + 20);
    veille = `Veille jusqu'à ${TRMNL.nuitFin}h00`;
    if (src === "timer") dev.page = pages[0];
  } else {
    // ne pas dépasser le début de la nuit de plus d'un cycle
    refresh = TRMNL.refresh;
  }
  dev.seen = now; dev.bat = batteryPct(req); dev.src = src; dev.fw = req.headers["fw-version"] || "";
  await store.set(DEV, dev);

  const host = req.headers["x-forwarded-host"] || req.headers.host;
  const q = new URLSearchParams({ page: dev.page, t: String(now) });
  if (dev.bat !== undefined) q.set("bat", String(dev.bat));
  if (veille) q.set("veille", "1");
  q.set("k", sign(q.toString()));
  const code = { principale: "pr", records: "re", graphes: "gr", piscine: "pi", linky: "li" }[dev.page] || "pr";
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({
    status: 0,
    image_url: `https://${host}/api/screen?${q}`,
    filename: `meteo-${code}-${now}`,
    refresh_rate: Math.round(refresh),
    reset_firmware: false,
    update_firmware: false,
    firmware_url: null,
    special_function: "restart_playlist",
  });
}
