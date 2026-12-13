// Calcul commun : données météo (script d'origine) + Linky, avec mémoire et petit cache.
import { run } from "./meteo.js";
import { meteoFields, TRMNL, TZ } from "./config.js";
import * as store from "./store.js";
import { getLinky, linkyView, demoLinky } from "./linky.js";
import { demoFetch, demoForecast } from "./demo.js";
import * as S from "./screens.js";
import { renderPNG } from "./render.js";

export const PAGES = ["principale", "linky", "records", "graphes", "piscine"];
const STATE = "meteo:state:v1";
let cache = null; // { at, page, r }

export function paris(ms) {
  const o = {};
  for (const p of new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).formatToParts(new Date(ms || Date.now()))) o[p.type] = p.value;
  if (o.hour === "24") o.hour = "00";
  return o;
}

// Météo : relance le script d'origine (Ecowitt temps réel + historique 24 h + records)
export async function meteo({ demo, battery, maxAgeSec = 50 } = {}) {
  if (demo) {
    const now = Math.floor(Date.now() / 1000);
    const r = await run({ fetch: demoFetch, trmnl: { plugin_settings: { custom_fields_values: { lieu: "Le Touvet (démo)", altitude: "250", pool_channel: "temp_and_humidity_ch1" } }, state: { since: now - 86400 * 20, fc: demoForecast(now) }, device: { percent_charged: battery ?? 82 } } });
    return r;
  }
  if (cache && Date.now() - cache.at < maxAgeSec * 1000) {
    if (battery !== undefined && cache.r.w) { cache.r.w.bat = String(battery); cache.r.w.bat_w = battery; }
    return cache.r;
  }
  const prev = (await store.get(STATE)) || {};
  const cf = meteoFields();
  if (!cf.application_key || !cf.api_key || !cf.mac) return { page: "erreur", erreur: "Clés Ecowitt absentes : ajoute ECOWITT_APPLICATION_KEY, ECOWITT_API_KEY et ECOWITT_MAC dans Vercel (Settings > Environment Variables), puis redéploie." };
  const r = await run({ trmnl: { plugin_settings: { custom_fields_values: { ...cf, page_fixe: "principale" } }, state: prev, device: { percent_charged: battery } } });
  if (r.trmnl_state && r.page !== "erreur") await store.set(STATE, r.trmnl_state);
  if (r.page !== "erreur") cache = { at: Date.now(), r };
  return r;
}

export async function linkyData({ demo } = {}) {
  return linkyView(demo ? demoLinky() : await getLinky());
}

// Dessine une page et renvoie le PNG
export async function screen(page, { demo, battery, veille } = {}) {
  const r = await meteo({ demo, battery });
  const w = r.w || { lieu: "Le Touvet", date: "", heure: "" };
  let tree;
  if (page === "linky") tree = S.linky(await linkyData({ demo }), w);
  else if (r.page === "erreur" || !r.w) tree = S.erreur(r.erreur, w);
  else if (page === "records") tree = S.records(w);
  else if (page === "graphes") tree = S.graphes(w);
  else if (page === "piscine") tree = S.piscine(w);
  else {
    let elec = null;
    try { const v = await linkyData({ demo }); if (v && v.ok && v.dernier) elec = { j: v.dernier.txt.split(" ")[0], v: v.dernier.v, e7: v.dernier.ecart7, mois: v.mois_cour && v.mois_cour.v }; } catch (e) { elec = null; }
    tree = S.principale(w, { veille, elec });
  }
  return renderPNG(tree);
}
export { TRMNL };
