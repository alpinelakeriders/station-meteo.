// Consommation Linky via Conso API (conso.boris.sh), données Enedis de la veille.
// Une seule mise à jour par jour (après 8h30), historique gardé dans la mémoire du site.
import { LINKY, TZ } from "./config.js";
import * as store from "./store.js";

const API = "https://conso.boris.sh/api/consommation_quotidienne";
const KEY = "linky:v1";
const UA = "station-meteo-perso (usage prive, 1 requete/jour)";

const pad = (x) => String(x).padStart(2, "0");
function parisParts(ms) {
  const o = {};
  for (const p of new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(ms))) o[p.type] = p.value;
  if (o.hour === "24") o.hour = "00";
  return o;
}
export function dayStr(ms) { const p = parisParts(ms); return `${p.year}-${p.month}-${p.day}`; }
function addDays(ds, n) { const d = new Date(ds + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

function prmOf(token) {
  if (LINKY.prm) return LINKY.prm;
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    const sub = payload.sub;
    return Array.isArray(sub) ? String(sub[0]) : String(sub || "");
  } catch (e) { return ""; }
}

// Accepte le nouveau format (grandeur[].points[{v,d}]) et l'ancien (interval_reading[{value,date}])
export function parseDaily(j) {
  const out = {};
  if (!j) return out;
  if (Array.isArray(j.grandeur)) {
    for (const g of j.grandeur) {
      const k = /kwh/i.test(g.unite || "") ? 1000 : 1;
      for (const p of g.points || []) if (p && p.v !== null && p.v !== undefined && p.d) out[String(p.d).slice(0, 10)] = parseFloat(p.v) * k;
    }
  } else if (Array.isArray(j.interval_reading)) {
    const k = /kwh/i.test((j.reading_type && j.reading_type.unit) || "") ? 1000 : 1;
    for (const p of j.interval_reading) if (p && p.value !== null) out[String(p.date).slice(0, 10)] = parseFloat(p.value) * k;
  }
  return out;
}

async function fetchRange(token, prm, d1, d2) {
  const u = `${API}?pointId=${encodeURIComponent(prm)}&dateDebut=${d1}&dateFin=${d2}`;
  const r = await fetch(u, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "User-Agent": UA } });
  const txt = await r.text();
  let j = null; try { j = JSON.parse(txt); } catch (e) { /* */ }
  if (!r.ok) {
    const msg = r.status === 401 ? "jeton Linky refusé (à refaire sur conso.boris.sh)" : r.status === 400 ? "demande refusée par Enedis" : "Conso API indisponible (" + r.status + ")";
    const e = new Error(msg); e.status = r.status; e.body = txt.slice(0, 200); throw e;
  }
  return parseDaily(j);
}

// Met à jour l'historique si besoin et renvoie { days, maj, err }
export async function getLinky(force) {
  if (!LINKY.token) return { ok: false, err: "Pas de jeton Linky (variable LINKY_TOKEN)." };
  const prm = prmOf(LINKY.token);
  if (!prm) return { ok: false, err: "Jeton Linky illisible." };
  const now = Date.now();
  let st = (await store.get(KEY)) || { days: {}, t: 0, try: 0 };
  const today = dayStr(now), yest = addDays(today, -1), hour = parseInt(parisParts(now).hour, 10);
  const have = Object.keys(st.days).sort();
  let need = null;
  if (!have.length) need = "init";
  else if (!st.days[yest] && hour >= 8 && now - (st.try || 0) > 3 * 3600e3) need = "maj"; // au plus toutes les 3 h
  if (force && now - (st.try || 0) > 60e3) need = need || "maj";
  if (need) {
    st.try = now;
    try {
      if (need === "init") {
        // 3 ans d'historique, par tranches de 365 jours (limite Enedis)
        let end = today;
        for (let i = 0; i < 3; i++) {
          const start = addDays(end, -365);
          try { Object.assign(st.days, await fetchRange(LINKY.token, prm, start, end)); }
          catch (e) { if (i === 0) throw e; break; } // avant le début du contrat : on s'arrête
          end = start;
        }
      } else {
        const last = have.length ? have[have.length - 1] : addDays(today, -30);
        Object.assign(st.days, await fetchRange(LINKY.token, prm, addDays(last, -3), today));
      }
      st.t = now; st.err = "";
    } catch (e) {
      st.err = e.message || String(e);
    }
    // on garde 4 ans maximum
    const keys = Object.keys(st.days).sort();
    for (const k of keys.slice(0, Math.max(0, keys.length - 1500))) delete st.days[k];
    await store.set(KEY, st);
  }
  return { ok: Object.keys(st.days).length > 0, days: st.days, maj: st.t, err: st.err || "" };
}

const MOIS = ["janv", "févr", "mars", "avr", "mai", "juin", "juil", "août", "sept", "oct", "nov", "déc"];
const JOURS = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"];
const kwh = (wh) => (wh === null || wh === undefined ? null : wh / 1000);
export function fmt(v, d) {
  if (v === null || v === undefined || isNaN(v)) return "–";
  return Number(v).toFixed(d === undefined ? (v >= 100 ? 0 : 1) : d).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

// Prépare tout ce qu'affichent l'écran TRMNL et l'iPad
export function linkyView(L, nowMs) {
  const now = nowMs || Date.now();
  if (!L || !L.ok) return { ok: false, err: (L && L.err) || "Pas de données Linky." };
  const D = L.days, today = dayStr(now);
  const sumRange = (d1, d2) => { let s = 0, n = 0; for (let d = d1; d < d2; d = addDays(d, 1)) if (D[d] !== undefined) { s += D[d]; n++; } return n ? s : null; };
  const lastDay = Object.keys(D).sort().pop();
  const y = today.slice(0, 4), m = today.slice(5, 7);
  // jours : 31 derniers jours connus
  const jours = [];
  for (let i = 30; i >= 0; i--) {
    const d = addDays(lastDay, -i), wd = new Date(d + "T12:00:00Z").getUTCDay();
    jours.push({ d, l: d.slice(8, 10), wd: JOURS[wd], we: wd === 0 || wd === 6, kwh: kwh(D[d] ?? null) });
  }
  // historique jour par jour (400 derniers jours) pour la fenêtre plein écran de l'iPad
  const histo = [];
  for (let i = 399; i >= 0; i--) { const d = addDays(lastDay, -i); if (D[d] !== undefined) histo.push([d, kwh(D[d])]); }
  // mois : 13 derniers mois
  const mois = [];
  { let yy = +y, mm = +m;
    for (let i = 0; i < 13; i++) {
      const k = `${yy}-${pad(mm)}`, d1 = `${k}-01`, d2 = mm === 12 ? `${yy + 1}-01-01` : `${yy}-${pad(mm + 1)}-01`;
      mois.unshift({ k, l: MOIS[mm - 1], y: yy, kwh: kwh(sumRange(d1, d2)), encours: i === 0 });
      mm--; if (mm === 0) { mm = 12; yy--; }
    } }
  // années
  const firstYear = +Object.keys(D).sort()[0].slice(0, 4);
  const annees = [];
  for (let yy = firstYear; yy <= +y; yy++) annees.push({ y: yy, kwh: kwh(sumRange(`${yy}-01-01`, `${yy + 1}-01-01`)), encours: yy === +y });
  // comparaisons à date (jusqu'au dernier jour connu)
  const endK = addDays(lastDay, 1);
  const moisCour = kwh(sumRange(`${y}-${m}-01`, endK));
  const moisPrecAn = kwh(sumRange(`${+y - 1}-${m}-01`, `${+y - 1}${endK.slice(4)}`));
  const anCour = kwh(sumRange(`${y}-01-01`, endK));
  const anPrec = kwh(sumRange(`${+y - 1}-01-01`, `${+y - 1}${endK.slice(4)}`));
  const moy7 = (() => { const v = []; for (let i = 1; i <= 7; i++) { const x = D[addDays(lastDay, -i)]; if (x !== undefined) v.push(x); } return v.length ? kwh(v.reduce((a, b) => a + b, 0) / v.length) : null; })();
  const pct = (a, b) => (a === null || b === null || !b ? null : Math.round((a / b - 1) * 100));
  const last = kwh(D[lastDay]);
  const lwd = new Date(lastDay + "T12:00:00Z").getUTCDay();
  const prix = LINKY.prixKwh;
  const eur = (v) => (prix > 0 && v !== null ? fmt(v * prix, 0) + " €" : "");
  return {
    ok: true, err: L.err || "",
    dernier: { d: lastDay, txt: `${["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"][lwd]} ${parseInt(lastDay.slice(8), 10)} ${MOIS[+lastDay.slice(5, 7) - 1]}`, kwh: last, v: fmt(last, 1), moy7: fmt(moy7, 1), ecart7: pct(last, moy7), eur: eur(last) },
    mois_cour: { nom: MOIS[+m - 1], v: fmt(moisCour, 0), kwh: moisCour, vs: pct(moisCour, moisPrecAn), prec: fmt(moisPrecAn, 0), eur: eur(moisCour) },
    an_cour: { nom: y, v: fmt(anCour, 0), kwh: anCour, vs: pct(anCour, anPrec), prec: fmt(anPrec, 0), eur: eur(anCour) },
    jours, mois, annees, histo, prix: prix > 0 ? prix : 0,
    maj: L.maj ? parisParts(L.maj).day + "/" + parisParts(L.maj).month + " " + parisParts(L.maj).hour + "h" + parisParts(L.maj).minute : "",
    retard: lastDay < addDays(today, -2),
  };
}

// Données de démonstration (format Enedis), pour les aperçus
export function demoLinky(nowMs) {
  const days = {}, today = dayStr(nowMs || Date.now());
  for (let i = 1; i <= 800; i++) {
    const d = addDays(today, -i), dt = new Date(d + "T12:00:00Z");
    const doy = (dt - Date.UTC(dt.getUTCFullYear(), 0, 1)) / 864e5;
    const hiver = Math.cos((doy - 15) / 365 * 2 * Math.PI); // 1 en janvier, -1 en juillet
    const we = [0, 6].includes(dt.getUTCDay()) ? 1.15 : 1;
    days[d] = Math.round((13 + 9 * hiver) * we * (0.85 + 0.3 * Math.abs(Math.sin(i * 1.7))) * 1000);
  }
  return { ok: true, days, maj: Date.now() - 3600e3, err: "" };
}
