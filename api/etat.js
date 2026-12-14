// Petit tableau de bord technique : l'écran a-t-il appelé ? batterie ? Linky ? mémoire ?
import * as store from "../lib/store.js";
import { TRMNL, LINKY, meteoFields } from "../lib/config.js";
export default async function handler(req, res) {
  const cf = meteoFields();
  const dev = await store.get("trmnl:device:v1");
  const lk = await store.get("linky:v1");
  const logs = await store.get("trmnl:logs");
  const ms = await store.get("meteo:state:v1");
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({
    memoire_permanente: store.persistent ? "oui (Upstash Redis)" : "NON : ajoute Upstash Redis dans Vercel > Storage pour garder les records",
    ecowitt: cf.application_key && cf.api_key && cf.mac ? "clés présentes" : "clés manquantes",
    linky: LINKY.token ? (lk ? { jours: Object.keys(lk.days || {}).length, derniere_maj: lk.t ? new Date(lk.t).toISOString() : null, erreur: lk.err || "" } : "jeton présent, pas encore interrogé") : "pas de jeton LINKY_TOKEN",
    trmnl: dev ? { dernier_appel: new Date(dev.seen * 1000).toISOString(), page: dev.page, batterie: dev.bat, reveil: dev.src, firmware: dev.fw } : "l'écran n'a pas encore appelé",
    reglages: { rafraichissement_s: TRMNL.refresh, nuit: `${TRMNL.nuitDebut}h-${TRMNL.nuitFin}h`, pages: TRMNL.pages, retour_principale_min: TRMNL.retourMin },
    records: ms ? { depuis: ms.since ? new Date(ms.since * 1000).toISOString() : null, rattrapage: ms.bf ? "fait" : "pas encore", detail: ms.bfe || "", temp_mini: ms.r && ms.r.a && ms.r.a.tn, temp_maxi: ms.r && ms.r.a && ms.r.a.tx } : "aucun",
    journaux_ecran: logs || [],
  });
}
