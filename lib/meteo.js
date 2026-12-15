// =====================================================================
//  Station météo Le Touvet  ->  écran TRMNL
//  À coller dans : Private Plugin > Edit Markup > onglet "Serverless"
//  Langage : Node (JavaScript)
//
//  Ce script :
//   - reçoit les données "temps réel" Ecowitt récupérées par l'URL de polling
//   - va chercher l'historique 24 h (pas de 5 min) sur l'API Ecowitt v3
//   - calcule mini/maxi 24 h, pluie 24 h glissantes, tendance de pression
//   - prépare les courbes 24 h (température, vent/rafales, pression, piscine)
//   - tient à jour les records (mois, année, depuis l'installation) et les
//     cumuls de pluie par mois et par an dans la mémoire TRMNL (trmnl_state)
//   - choisit la page à afficher (rotation)
//  Aucune clé n'est écrite ici : elles viennent des champs du formulaire.
// =====================================================================

const API = "https://api.ecowitt.net/api/v3/device";
const TZ = "Europe/Paris";
const UNITS = "&temp_unitid=1&pressure_unitid=3&wind_speed_unitid=7&rainfall_unitid=12";
const KNOTS = 0.539957;
const PAGES = ["principale", "records", "graphes", "piscine"];

// ---------- petits utilitaires ----------
function num(o) {
  if (!o || o.value === undefined || o.value === null || o.value === "") return null;
  const n = parseFloat(o.value);
  return isNaN(n) ? null : n;
}
function series(o) {
  if (!o || !o.list) return [];
  return Object.keys(o.list)
    .map((k) => [parseInt(k, 10), parseFloat(o.list[k])])
    .filter((p) => !isNaN(p[0]) && !isNaN(p[1]))
    .sort((a, b) => a[0] - b[0]);
}
function fr(v, d) {
  if (v === null || v === undefined || isNaN(v)) return "–";
  return Number(v).toFixed(d === undefined ? 1 : d).replace(".", ",").replace(/^-0(,0+)?$/, "0$1");
}
const fmtParts = new Intl.DateTimeFormat("fr-FR", {
  timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
});
function P(ts) {
  const o = {};
  for (const p of fmtParts.formatToParts(new Date(ts * 1000))) o[p.type] = p.value;
  if (o.hour === "24") o.hour = "00";
  return o;
}
function hhmm(ts) { if (!ts) return ""; const p = P(ts); return p.hour + "h" + p.minute; }
function ddmm(ts) { if (!ts) return ""; const p = P(ts); return p.day + "/" + p.month; }
function ddmmyy(ts) { if (!ts) return ""; const p = P(ts); return p.day + "/" + p.month + "/" + p.year.slice(2); }
function ecoDate(ts) { const p = P(ts); return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`; }
function monthKey(ts) { const p = P(ts); return p.year + "-" + p.month; }
function yearKey(ts) { return P(ts).year; }
const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const JOURS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
const DIRS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSO", "SO", "OSO", "O", "ONO", "NO", "NNO"];
function cardinal(deg) { return deg === null ? "–" : DIRS[Math.round(deg / 22.5) % 16]; }

function extremes(pts) {
  let mn = null, mx = null;
  for (const p of pts) {
    if (mn === null || p[1] < mn[1]) mn = p;
    if (mx === null || p[1] > mx[1]) mx = p;
  }
  return { mn, mx };
}

let FETCH = (...a) => fetch(...a);
async function getJSON(url, ms) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms || 3500);
  try {
    const r = await FETCH(url, { signal: ctl.signal });
    return await r.json();
  } finally { clearTimeout(t); }
}

// Courbe normalisée dans une boîte 0..1000 x 0..100 (le gabarit l'étire)
function bucket(pts, from, to, n, mode) {
  const step = (to - from) / n, out = new Array(n).fill(null), cnt = new Array(n).fill(0);
  for (const [t, v] of pts) {
    const i = Math.floor((t - from) / step);
    if (i < 0 || i >= n) continue;
    if (mode === "max") out[i] = out[i] === null ? v : Math.max(out[i], v);
    else { out[i] = (out[i] || 0) + v; cnt[i]++; }
  }
  if (mode !== "max") for (let i = 0; i < n; i++) if (cnt[i]) out[i] /= cnt[i];
  return out;
}
function scale(vals, lo, hi) {
  const pts = [];
  vals.forEach((v, i) => {
    if (v === null) return;
    const x = (i + 0.5) * 1000 / vals.length;
    const y = 100 - ((v - lo) / (hi - lo || 1)) * 100;
    pts.push(x.toFixed(0) + "," + Math.max(0, Math.min(100, y)).toFixed(1));
  });
  return pts.join(" ");
}
function niceRange(vals, minSpan, floorZero) {
  const v = vals.filter((x) => x !== null);
  if (!v.length) return [0, 1];
  let lo = Math.min(...v), hi = Math.max(...v);
  if (floorZero) lo = 0;
  if (hi - lo < minSpan) { const c = (hi + lo) / 2; lo = floorZero ? 0 : c - minSpan / 2; hi = floorZero ? minSpan : c + minSpan / 2; }
  const pad = (hi - lo) * 0.08;
  return [floorZero ? 0 : lo - pad, hi + pad];
}

// ---------- records (mémoire TRMNL) ----------
// Chaque période : { k: clé, tx:[v,ts], tn, g, w, rd, rh, px, pn, ix, in, bx, bn }
function rec(o, key, v, ts, isMin) {
  if (v === null || v === undefined || isNaN(v)) return;
  const cur = o[key];
  if (!cur || (isMin ? v < cur[0] : v > cur[0])) o[key] = [Math.round(v * 10) / 10, ts];
}
function feed(st, key, pts, isMin) {
  for (const [ts, v] of pts) {
    if (ts < st.since) continue; // rien d'avant la mise en service du plugin (installation des capteurs)
    rec(st.r.a, key, v, ts, isMin);
    if (yearKey(ts) === st.r.y.k) rec(st.r.y, key, v, ts, isMin);
    if (monthKey(ts) === st.r.m.k) rec(st.r.m, key, v, ts, isMin);
  }
}
function showRec(o, key, d, unit) {
  const r = o && o[key];
  return r ? { v: fr(r[0], d) + unit, d: ddmmyy(r[1]), h: hhmm(r[1]) } : { v: "–", d: "", h: "" };
}

// =====================================================================
// ---------- prévision (Meteoblue, sinon Open-Meteo) ----------
// Périodes affichées : matin 6-12 h, midi 12-14 h, après-midi 14-19 h (heure locale)
const PERIODES = [["Matin", 6, 12], ["Midi", 12, 14], ["Après-midi", 14, 19]];
// Pictogrammes horaires Meteoblue (1-35) -> [catégorie, gravité]
function mbCat(c) {
  if (c <= 3) return ["sun", 0]; if (c <= 6) return ["few", 1]; if (c <= 9) return ["part", 2];
  if (c <= 12) return ["part", 3]; if (c <= 15) return ["fog", 2]; if (c <= 18) return ["fog", 3];
  if (c <= 21) return ["cloud", 3]; if (c === 22) return ["cloud", 4];
  if (c === 23 || c === 33) return ["rain", 6]; if (c === 25) return ["rain", 8];
  if (c === 24 || c === 34) return ["snow", 7]; if (c === 26 || c === 29) return ["snow", 8];
  if (c === 27 || c === 28 || c === 30) return ["storm", 9]; if (c === 31) return ["shower", 5];
  if (c === 32) return ["snow", 6]; if (c === 35) return ["sleet", 7];
  return ["cloud", 3];
}
// Codes WMO d'Open-Meteo -> [catégorie, gravité]
function wmoCat(c) {
  if (c === 0) return ["sun", 0]; if (c === 1) return ["few", 1]; if (c === 2) return ["part", 2]; if (c === 3) return ["cloud", 4];
  if (c === 45 || c === 48) return ["fog", 3]; if (c >= 51 && c <= 55) return ["rain", 5]; if (c === 56 || c === 57 || c === 66 || c === 67) return ["sleet", 7];
  if (c >= 61 && c <= 65) return ["rain", c === 65 ? 8 : 6]; if (c >= 71 && c <= 77) return ["snow", 7];
  if (c >= 80 && c <= 82) return ["shower", 5]; if (c === 85 || c === 86) return ["snow", 6]; if (c >= 95) return ["storm", 9];
  return ["cloud", 3];
}
const CAT_TXT = { sun: "Soleil", few: "Peu nuageux", part: "Éclaircies", cloud: "Nuageux", fog: "Brouillard", rain: "Pluie", shower: "Averses", snow: "Neige", sleet: "Pluie/neige", storm: "Orages" };

// Lignes horaires communes : {d:"AAAA-MM-JJ", h:0-23, t, p, pp, v, dir, cat:[c,g]}
function mbRows(j) {
  const d = j && j.data_1h; if (!d || !d.time) return null;
  const ms = String((j.units && j.units.windspeed) || "ms-1").toLowerCase().indexOf("ms") === 0 ? 3.6 : 1;
  return d.time.map((s, i) => ({
    d: s.slice(0, 10), h: parseInt(s.slice(11, 13), 10), t: d.temperature[i], p: d.precipitation[i],
    pp: d.precipitation_probability ? d.precipitation_probability[i] : null,
    v: d.windspeed[i] === null ? null : d.windspeed[i] * ms, dir: d.winddirection[i], cat: mbCat(d.pictocode[i]),
  }));
}
// AROME/ARPEGE (Météo-France) en priorité ; « best_match » ne sert qu'aux trous (dont la probabilité de pluie, absente chez Météo-France)
function omMerge(j) {
  var h = j && j.hourly; if (!h || !h.time) return j;
  var out = { time: h.time }, A = "_meteofrance_seamless", B = "_best_match";
  Object.keys(h).forEach(function (k) {
    var base = k.slice(-A.length) === A ? k.slice(0, -A.length) : k.slice(-B.length) === B ? k.slice(0, -B.length) : k;
    if (base === "time" || out[base]) return;
    var a = h[base + A], b = h[base + B], p = h[base];
    out[base] = h.time.map(function (_, i) { var x = a ? a[i] : null; if (x === null || x === undefined) x = b ? b[i] : null; if ((x === null || x === undefined) && p) x = p[i]; return x === undefined ? null : x; });
  });
  return { hourly: out };
}
function omRows(j) {
  j = omMerge(j);
  const d = j && j.hourly; if (!d || !d.time) return null;
  return d.time.map((s, i) => ({
    d: s.slice(0, 10), h: parseInt(s.slice(11, 13), 10), t: d.temperature_2m[i], p: d.precipitation[i],
    pp: d.precipitation_probability ? d.precipitation_probability[i] : null,
    v: d.wind_speed_10m[i], g: d.wind_gusts_10m ? d.wind_gusts_10m[i] : null, dir: d.wind_direction_10m[i], cat: wmoCat(d.weather_code[i]),
  }));
}
// Résumé d'une journée en 3 périodes (gardé en mémoire, quelques centaines d'octets)
function summarize(rows, day) {
  return PERIODES.map(([, h1, h2]) => {
    const r = rows.filter((x) => x.d === day && x.h >= h1 && x.h < h2 && x.t !== null && x.t !== undefined);
    if (!r.length) return null;
    const ts = r.map((x) => x.t), p = r.reduce((s, x) => s + (x.p || 0), 0);
    const pps = r.map((x) => x.pp).filter((x) => x !== null && x !== undefined);
    let u = 0, w = 0;
    for (const x of r) if (x.v !== null && x.dir !== null) { u += x.v * Math.sin(x.dir * Math.PI / 180); w += x.v * Math.cos(x.dir * Math.PI / 180); }
    const gs = r.map((x) => x.g).filter((x) => x !== null && x !== undefined);
    // Pictogramme : s'il pleut (>= 0,3 mm) on prend le plus marquant, sinon le ciel le plus fréquent
    let cat;
    const wet = r.filter((x) => x.cat[1] >= 5);
    if (p >= 0.3 && wet.length) cat = wet.reduce((a, b) => (b.cat[1] > a.cat[1] ? b : a)).cat[0];
    else {
      const n = {}; for (const x of r) { const k = x.cat[1] >= 5 ? "cloud" : x.cat[0]; n[k] = (n[k] || 0) + 1; }
      cat = Object.keys(n).sort((a, b) => n[b] - n[a])[0];
    }
    return {
      c: cat, a: Math.round(Math.min(...ts)), b: Math.round(Math.max(...ts)), p: Math.round(p * 10) / 10,
      pp: pps.length ? Math.max(...pps) : null, v: Math.round(Math.max(...r.map((x) => x.v || 0))),
      g: gs.length ? Math.round(Math.max(...gs)) : null,
      dir: u === 0 && w === 0 ? null : Math.round((Math.atan2(u, w) * 180 / Math.PI + 360) % 360),
    };
  });
}
async function getForecast(cf, prev, now) {
  const old = prev.fc && prev.fc.d ? prev.fc : null;
  const key = (cf.meteoblue_key || "").trim();
  const hrs = Math.max(1, parseFloat(cf.meteoblue_heures) || 6);
  const lat = parseFloat(cf.latitude) || 45.357, lon = parseFloat(cf.longitude) || 5.951;
  const asl = parseFloat(cf.altitude) > 0 ? Math.round(parseFloat(cf.altitude)) : null;
  const age = old && !(old.s === "om" && !old.m) ? now - old.t : 1e12; // ancienne prévision sans AROME : refaite tout de suite
  const want = key ? "mb" : "om";
  // Meteoblue : toutes les N heures (crédits gratuits limités) ; Open-Meteo : toutes les heures
  if (old && old.s === want && age < (want === "mb" ? hrs : 1) * 3600) return old;
  if (old && old.s === "om" && want === "mb" && old.e && now - old.e < 3600) return old; // Meteoblue en échec récemment
  const today = P(now), dTo = `${today.year}-${today.month}-${today.day}`;
  const tm = P(now + 86400), dTm = `${tm.year}-${tm.month}-${tm.day}`;
  let rows = null, src = want, err = null;
  if (want === "mb") {
    try {
      const j = await getJSON(`https://my.meteoblue.com/packages/basic-1h?apikey=${encodeURIComponent(key)}&lat=${lat}&lon=${lon}${asl ? "&asl=" + asl : ""}&tz=${encodeURIComponent(TZ)}&format=json&forecast_days=2`, 2000);
      rows = mbRows(j);
      if (!rows) err = (j && (j.error_message || j.message)) || "réponse vide";
    } catch (e) { err = e.name; }
    if (!rows) src = "om";
  }
  if (!rows) {
    try {
      const j = await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}${asl ? "&elevation=" + asl : ""}&models=meteofrance_seamless,best_match&hourly=temperature_2m,precipitation,precipitation_probability,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m&wind_speed_unit=kmh&timezone=${encodeURIComponent(TZ)}&forecast_days=2`, 2000);
      rows = omRows(j);
    } catch (e) { /* garde l'ancienne prévision */ }
  }
  if (!rows) return old;
  return { t: now, s: src, m: "arome", e: src !== want ? now : undefined, err: err ? String(err).slice(0, 60) : undefined, d: [[dTo, summarize(rows, dTo)], [dTm, summarize(rows, dTm)]] };
}
// Petits pictogrammes noir et blanc (SVG 48x48)
function icon(c) {
  const sun = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#000"/>` + [0, 45, 90, 135, 180, 225, 270, 315].map((a) => { const s = Math.sin(a * Math.PI / 180), k = Math.cos(a * Math.PI / 180); return `<line x1="${(x + s * (r + 3)).toFixed(1)}" y1="${(y - k * (r + 3)).toFixed(1)}" x2="${(x + s * (r + 7)).toFixed(1)}" y2="${(y - k * (r + 7)).toFixed(1)}" stroke="#000" stroke-width="3" stroke-linecap="round"/>`; }).join("");
  const cloud = (dx, dy, fill) => `<path transform="translate(${dx},${dy})" d="M12 40 h24 a8 8 0 0 0 0-16 a11 11 0 0 0-21-3 a8 8 0 0 0-3 19 z" fill="${fill}" stroke="#000" stroke-width="3" stroke-linejoin="round"/>`;
  const drops = (n) => [12, 22, 32].slice(0, n).map((x) => `<line x1="${x + 2}" y1="40" x2="${x - 2}" y2="47" stroke="#000" stroke-width="3" stroke-linecap="round"/>`).join("");
  const flakes = [14, 24, 34].map((x) => `<circle cx="${x}" cy="44" r="2.6" fill="#000"/>`).join("");
  let s;
  switch (c) {
    case "sun": s = sun(24, 24, 9); break;
    case "few": s = sun(17, 16, 7) + cloud(10, 4, "#fff"); break;
    case "part": s = sun(16, 15, 7) + cloud(4, 2, "#fff"); break;
    case "fog": s = [14, 22, 30, 38].map((y, i) => `<line x1="${6 + (i % 2) * 4}" y1="${y}" x2="${42 - (i % 2) * 4}" y2="${y}" stroke="#000" stroke-width="3.5" stroke-linecap="round"/>`).join(""); break;
    case "rain": s = cloud(0, -6, "#000") + drops(3); break;
    case "shower": s = sun(34, 10, 6) + cloud(-2, -4, "#fff") + drops(2); break;
    case "snow": s = cloud(0, -6, "#fff") + flakes; break;
    case "sleet": s = cloud(0, -6, "#fff") + drops(1) + `<circle cx="24" cy="44" r="2.6" fill="#000"/><circle cx="34" cy="44" r="2.6" fill="#000"/>`; break;
    case "storm": s = cloud(0, -8, "#000") + `<path d="M26 30 l-7 10 h6 l-4 8 l11-12 h-6 l4-6 z" fill="#000" stroke="#fff" stroke-width="1.5"/>`; break;
    default: s = cloud(0, -2, "#fff");
  }
  return `<svg width="46" height="46" viewBox="0 0 48 48">${s}</svg>`;
}
function forecastView(fc, now) {
  if (!fc || !fc.d) return { ok: false };
  const n = P(now), hr = parseInt(n.hour, 10), dTo = `${n.year}-${n.month}-${n.day}`;
  const tomorrow = hr >= 17;
  const pick = fc.d.find((x) => x[0] === dTo);
  const idx = tomorrow ? fc.d.findIndex((x) => x[0] > dTo) : fc.d.indexOf(pick);
  const day = fc.d[idx];
  if (!day) return { ok: false };
  const per = PERIODES.map(([nom, , h2], i) => {
    const x = day[1][i];
    if (!x) return { nom, ok: false };
    return {
      nom, ok: true, passe: !tomorrow && hr >= h2, ico: icon(x.c), txt: CAT_TXT[x.c] || "",
      t: x.a === x.b ? `${x.b}°` : `${x.a}/${x.b}°`, p: fr(x.p, x.p >= 10 ? 0 : 1), pp: x.pp === null ? "" : x.pp + " %",
      v: String(x.v), g: x.g === null ? "" : String(x.g), dir: cardinal(x.dir),
    };
  });
  return { ok: true, jour: tomorrow ? "Demain" : "Aujourd'hui", src: fc.s === "mb" ? "meteoblue" : "AROME", maj: hhmm(fc.t), per, err: fc.err || "" };
}

// Pile du capteur piscine (groupe "battery" d'Ecowitt) : tension en V, ou 0 = OK / 1 = faible, ou niveau 0-5
function poolBat(rt, poolKey) {
  const b = rt && rt.battery; if (!b || !poolKey) return "";
  const ch = (poolKey.match(/ch(\d+)/) || [])[1]; if (!ch) return "";
  const re = new RegExp("ch" + ch + "$");
  const key = Object.keys(b).find((k) => re.test(k) && !/pm25|pm10|leak|soil|co2|lightning|leaf/i.test(k));
  if (!key) return "";
  const v = num(b[key]), u = String(b[key].unit || "");
  if (v === null) return "";
  if (/v/i.test(u) || (v > 1 && v < 4 && String(b[key].value).indexOf(".") >= 0)) return "Pile " + fr(v, 2) + " V" + (v < 1.2 ? " faible" : "");
  if (v === 0) return "Pile OK";
  if (v === 1 && !/%/.test(u)) return "Pile faible";
  if (/%/.test(u)) return "Pile " + fr(v, 0) + " %";
  return "Pile " + fr(v, 0) + "/5";
}

// ===== Lune (âge depuis une nouvelle lune de référence, précision ≈ quelques heures)
function moonView(now) {
  const P_SYN = 29.530588853, jd = now / 86400 + 2440587.5;
  const age = (((jd - 2451550.26) % P_SYN) + P_SYN) % P_SYN, f = age / P_SYN;
  const illum = (1 - Math.cos(2 * Math.PI * f)) / 2;
  const noms = ["Nouvelle lune", "Premier croissant", "Premier quartier", "Gibbeuse croissante", "Pleine lune", "Gibbeuse décroissante", "Dernier quartier", "Dernier croissant"];
  const lim = [0.034, 0.216, 0.284, 0.466, 0.534, 0.716, 0.784, 0.966];
  let k = lim.findIndex((x) => f < x); if (k < 0) k = 0;
  const nom = noms[k];
  // Partie éclairée (hémisphère nord : croissante à droite). Disque r=20 centré (0,0).
  const r = 20, rx = Math.abs(Math.cos(2 * Math.PI * f)) * r, wax = f < 0.5;
  const outer = wax ? `M0,-${r} A${r},${r} 0 0 1 0,${r}` : `M0,-${r} A${r},${r} 0 0 0 0,${r}`;
  const sweep = (wax ? (f < 0.25 ? 0 : 1) : (f > 0.75 ? 1 : 0));
  const path = `${outer} A${rx.toFixed(2)},${r} 0 0 ${sweep} 0,-${r} Z`;
  return { nom, pct: Math.round(illum * 100), age: Math.floor(age), path };
}

// ===== Soleil (algorithme NOAA, sans API) : lever/coucher en timestamps Unix pour le jour local de ts
function sunTimes(ts, lat, lon) {
  const rad = Math.PI / 180, p = P(ts);
  const d0 = Date.UTC(+p.year, +p.month - 1, +p.day, 12) / 1000; // midi UTC du jour local
  const jd = d0 / 86400 + 2440587.5, T = (jd - 2451545) / 36525;
  const L0 = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360;
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C = Math.sin(M * rad) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(2 * M * rad) * (0.019993 - 0.000101 * T) + Math.sin(3 * M * rad) * 0.000289;
  const om = 125.04 - 1934.136 * T, lam = L0 + C - 0.00569 - 0.00478 * Math.sin(om * rad);
  const eps = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60 + 0.00256 * Math.cos(om * rad);
  const dec = Math.asin(Math.sin(eps * rad) * Math.sin(lam * rad));
  const y = Math.tan(eps * rad / 2) ** 2;
  const eqt = 4 / rad * (y * Math.sin(2 * L0 * rad) - 2 * e * Math.sin(M * rad) + 4 * e * y * Math.sin(M * rad) * Math.cos(2 * L0 * rad) - 0.5 * y * y * Math.sin(4 * L0 * rad) - 1.25 * e * e * Math.sin(2 * M * rad));
  const cosH = (Math.cos(90.833 * rad) - Math.sin(lat * rad) * Math.sin(dec)) / (Math.cos(lat * rad) * Math.cos(dec));
  if (cosH > 1 || cosH < -1) return null;
  const H = Math.acos(cosH) / rad, noon = 720 - 4 * lon - eqt; // minutes UTC
  const base = d0 - 43200;
  return { lever: Math.round(base + (noon - 4 * H) * 60), coucher: Math.round(base + (noon + 4 * H) * 60), duree: 8 * H * 60 };
}
function sunView(now, lat, lon) {
  const a = sunTimes(now, lat, lon), b = sunTimes(now - 86400, lat, lon);
  if (!a) return { ok: false };
  const dl = Math.round(a.duree - (b ? b.duree : a.duree)), ad = Math.abs(dl);
  const m = Math.floor(ad / 60), sec = ad % 60;
  const dur = Math.round(a.duree / 60);
  return {
    ok: true, lever: hhmm(a.lever), coucher: hhmm(a.coucher),
    duree: Math.floor(dur / 60) + "h" + String(dur % 60).padStart(2, "0"),
    delta: (dl < 0 ? "−" : "+") + (m ? m + " min " + String(sec).padStart(2, "0") : sec + " s"),
    perd: dl < 0,
  };
}

async function run(input) {
  input = input || {};
  FETCH = input.fetch || ((...a) => fetch(...a));
  const trmnl = input.trmnl || {};
  const cf = (trmnl.plugin_settings && trmnl.plugin_settings.custom_fields_values) || {};
  const prev = trmnl.state && typeof trmnl.state === "object" ? trmnl.state : {};
  const auth = `application_key=${encodeURIComponent(cf.application_key || "")}&api_key=${encodeURIComponent(cf.api_key || "")}&mac=${encodeURIComponent((cf.mac || "").trim().toUpperCase())}`;

  // 1) Temps réel : vient de l'URL de polling ; sinon on le demande nous-mêmes
  let rt = input.data && input.code === 0 ? input.data : (input.IDX_0 && input.IDX_0.data) || null;
  if (!rt) {
    try {
      const j = await getJSON(`${API}/real_time?${auth}&call_back=all${UNITS}`, 5000);
      if (j && j.code === 0) rt = j.data;
      else return { page: "erreur", erreur: "Ecowitt répond : " + ((j && j.msg) || "pas de réponse") + ". Vérifie les clés et la MAC.", trmnl_state: prev };
    } catch (e) {
      return { page: "erreur", erreur: "Impossible de joindre Ecowitt (" + e.name + ").", trmnl_state: prev };
    }
  }

  const now = Math.floor(Date.now() / 1000);
  const fcP = getForecast(cf, prev, now).catch(() => (prev.fc || null)); // en parallèle de l'historique
  const tsOf = (o) => (o && o.time ? parseInt(o.time, 10) : now);

  // Pluie : WH40H (rainfall) en priorité, sinon WS90 (rainfall_piezo)
  const rainKey = cf.rain_source === "piezo" ? "rainfall_piezo" : (rt.rainfall ? "rainfall" : "rainfall_piezo");
  const rain = rt[rainKey] || {};
  // Piscine : canal choisi, sinon premier capteur temp_chN trouvé (WN36)
  let poolKey = cf.pool_channel && cf.pool_channel !== "auto" ? cf.pool_channel : null;
  if (!poolKey) poolKey = Object.keys(rt).filter((k) => /^temp_ch\d+$/.test(k)).sort()[0] || null;
  // sinon : tout autre capteur qui a une température (hors extérieur, intérieur et capteurs d'air temp_and_humidity)
  if (!poolKey) poolKey = Object.keys(rt).filter((k) => !/^(outdoor|indoor|temp_and_humidity_ch\d+)$/.test(k) && rt[k] && rt[k].temperature).sort()[0] || null;
  const airKey = Object.keys(rt).filter((k) => /^pm25_ch\d+$/.test(k)).sort()[0] || null;

  const out = rt.outdoor || {}, ind = rt.indoor || {}, wind = rt.wind || {}, pres = rt.pressure || {};
  const c = {
    t: num(out.temperature), ressenti: num(out.feels_like), hum: num(out.humidity), rosee: num(out.dew_point),
    ti: num(ind.temperature), hi: num(ind.humidity),
    v: num(wind.wind_speed), g: num(wind.wind_gust), dir: num(wind.wind_direction),
    p: num(pres.relative),
    r1h: num(rain.hourly), rj: num(rain.daily), rsem: num(rain.weekly), rmois: num(rain.monthly), ran: num(rain.yearly), rint: num(rain.rain_rate),
    sol: rt.solar_and_uvi ? num(rt.solar_and_uvi.solar) : null, uv: rt.solar_and_uvi ? num(rt.solar_and_uvi.uvi) : null,
    pool: poolKey && rt[poolKey] ? num(rt[poolKey].temperature) : null,
    pm: airKey ? num(rt[airKey].pm25) : null, aqi: airKey ? num(rt[airKey].real_time_aqi) : null, aqi24: airKey ? num(rt[airKey]["24_hours_aqi"]) : null,
  };
  const tObs = tsOf(out.temperature);
  // Pression ramenée au niveau de la mer, calculée depuis la pression absolue et l'altitude du formulaire
  const alt = parseFloat(cf.altitude);
  const useAlt = alt > 0 && num(pres.absolute) !== null;
  const slp = (pa) => pa * Math.pow(1 - (0.0065 * alt) / ((c.t === null ? 10 : c.t) + 0.0065 * alt + 273.15), -5.257);
  if (useAlt) c.p = slp(num(pres.absolute));

  // 2) Historique 24 h (pas de 5 min ; une requête ne doit pas dépasser 1 jour)
  const cb = ["outdoor.temperature", "indoor.temperature", "wind.wind_speed", "wind.wind_gust", useAlt ? "pressure.absolute" : "pressure.relative", rainKey + ".daily"];
  if (poolKey) cb.push(poolKey + ".temperature");
  const from = now - 86400 + 60;
  let h = {}, histOK = false;
  try {
    const url = `${API}/history?${auth}&start_date=${encodeURIComponent(ecoDate(from))}&end_date=${encodeURIComponent(ecoDate(now))}&cycle_type=5min&call_back=${cb.join(",")}${UNITS}`;
    const j = await getJSON(url, 6000);
    if (j && j.code === 0 && j.data) { h = j.data; histOK = true; }
  } catch (e) { /* on affiche quand même le temps réel */ }

  const g = (grp, f) => series(h[grp] && h[grp][f]);
  const add = (arr, v, ts) => (v === null ? arr : arr.concat([[ts, v]]));
  const H = {
    t: add(g("outdoor", "temperature"), c.t, tObs),
    ti: add(g("indoor", "temperature"), c.ti, tObs),
    v: add(g("wind", "wind_speed"), c.v, tObs),
    g: add(g("wind", "wind_gust"), c.g, tObs),
    p: add(useAlt ? g("pressure", "absolute").map(([t, v]) => [t, slp(v)]) : g("pressure", "relative"), c.p, tObs),
    rj: add(g(rainKey, "daily"), c.rj, tObs),
    pool: poolKey ? add(g(poolKey, "temperature"), c.pool, tObs) : [],
  };
  for (const k in H) H[k] = H[k].filter((p) => p[0] >= now - 86400);

  const eT = extremes(H.t), eTi = extremes(H.ti), eG = extremes(H.g), eV = extremes(H.v), eP = extremes(H.p), ePool = extremes(H.pool);

  // Pluie 24 h glissantes : somme des hausses du cumul journalier (remise à zéro à minuit gérée)
  let r24 = null;
  if (H.rj.length) {
    r24 = 0;
    for (let i = 1; i < H.rj.length; i++) {
      const d = H.rj[i][1] - H.rj[i - 1][1];
      r24 += d >= 0 ? d : H.rj[i][1];
    }
  }

  // Tendance pression sur 3 h
  let tend = { fl: "→", txt: "stable", d: null };
  if (H.p.length && c.p !== null) {
    const old = H.p.find((p) => p[0] >= now - 3 * 3600);
    if (old) {
      const d = c.p - old[1];
      tend = d > 1 ? { fl: "↗", txt: "en hausse", d } : d < -1 ? { fl: "↘", txt: "en baisse", d } : { fl: "→", txt: "stable", d };
      if (d > 3) tend = { fl: "⇈", txt: "forte hausse", d };
      if (d < -3) tend = { fl: "⇊", txt: "forte baisse", d };
    }
  }

  // 3) Mémoire : records + cumuls de pluie
  const st = {
    v: 1,
    since: prev.since || now,
    i: prev.i || 0,
    r: prev.r || { a: {}, y: {}, m: {} },
    pm: prev.pm || {},
    py: prev.py || {},
  };
  const fc = await fcP;
  if (fc) st.fc = fc;
  const mk = monthKey(now), yk = yearKey(now);
  if (!st.r.m || st.r.m.k !== mk) st.r.m = { k: mk };
  if (!st.r.y || st.r.y.k !== yk) st.r.y = { k: yk };
  if (!st.r.a) st.r.a = {};
  // Rattrapage unique : les records couvrent tout l'historique Ecowitt depuis la pose des capteurs
  // dehors (12/12/2026 vers 8h40), pas seulement depuis la 1re connexion de ce serveur.
  const POSE = Date.UTC(2026, 11, 12, 7, 40) / 1000; // 12/12/2026 08h40 heure de Paris
  if (!prev.bf && histOK) {
    const cbR = ["outdoor.temperature", "indoor.temperature", "wind.wind_speed", "wind.wind_gust", useAlt ? "pressure.absolute" : "pressure.relative", rainKey + ".daily"];
    if (poolKey) cbR.push(poolKey + ".temperature");
    const spans = [];
    for (let a = POSE; a < from; a += 86400 - 60) spans.push([a, Math.min(a + 86400 - 60, from)]);
    const res = [];
    for (const [a, b] of spans) { // l'une après l'autre (Ecowitt limite les appels rapprochés)
      await new Promise((ok) => setTimeout(ok, 1100));
      res.push(await getJSON(`${API}/history?${auth}&start_date=${encodeURIComponent(ecoDate(a))}&end_date=${encodeURIComponent(ecoDate(b))}&cycle_type=5min&call_back=${cbR.join(",")}${UNITS}`, 8000).catch((e) => ({ code: -1, msg: String(e && e.name) })));
    }
    st.bfe = res.map((j) => (j && j.code === 0 ? "ok" : (j && (j.code + " " + j.msg)) || "vide")).join(" | ");
    if (res.every((j) => j && j.code === 0)) {
      const st0 = { since: POSE, r: st.r };
      for (const j of res) {
        const d = j.data || {}, gg = (grp, f) => series(d[grp] && d[grp][f]);
        const pr = useAlt ? gg("pressure", "absolute").map(([t, v]) => [t, slp(v)]) : gg("pressure", "relative");
        feed(st0, "tx", gg("outdoor", "temperature"), false); feed(st0, "tn", gg("outdoor", "temperature"), true);
        feed(st0, "g", gg("wind", "wind_gust"), false); feed(st0, "w", gg("wind", "wind_speed"), false);
        feed(st0, "rd", gg(rainKey, "daily"), false);
        feed(st0, "px", pr, false); feed(st0, "pn", pr, true);
        feed(st0, "ix", gg("indoor", "temperature"), false); feed(st0, "in", gg("indoor", "temperature"), true);
        if (poolKey) { feed(st0, "bx", gg(poolKey, "temperature"), false); feed(st0, "bn", gg(poolKey, "temperature"), true); }
      }
      st.since = Math.min(st.since, POSE);
      st.bf = 1;
    }
  } else if (prev.bf) st.bf = 1;
  if (histOK || c.t !== null) {
    feed(st, "tx", H.t, false); feed(st, "tn", H.t, true);
    feed(st, "g", H.g, false); feed(st, "w", H.v, false);
    feed(st, "rd", H.rj, false);
    feed(st, "px", H.p, false); feed(st, "pn", H.p, true);
    feed(st, "ix", H.ti, false); feed(st, "in", H.ti, true);
    feed(st, "bx", H.pool, false); feed(st, "bn", H.pool, true);
    if (c.r1h !== null) feed(st, "rh", [[tObs, c.r1h]], false);
    if (c.rmois !== null) st.pm[mk] = Math.round(c.rmois * 10) / 10;
    if (c.ran !== null) st.py[yk] = Math.round(c.ran * 10) / 10;
  }
  // on garde 24 mois et 10 ans de cumuls (la mémoire TRMNL est limitée à 8 Ko)
  Object.keys(st.pm).sort().slice(0, -24).forEach((k) => delete st.pm[k]);
  Object.keys(st.py).sort().slice(0, -10).forEach((k) => delete st.py[k]);

  // 4) Page à afficher
  const seq = String(cf.sequence || "principale,records,principale,graphes,principale,piscine")
    .split(",").map((s) => s.trim().toLowerCase()).filter((s) => PAGES.includes(s));
  let page = cf.page_fixe && PAGES.includes(cf.page_fixe) ? cf.page_fixe : null;
  if (!page) { st.i = (st.i + 1) % (seq.length || 1); page = seq[st.i] || "principale"; }

  // 5) Courbes 24 h (144 points de 10 min)
  const N = 144, t0 = now - 86400;
  const bT = bucket(H.t, t0, now, N), bV = bucket(H.v, t0, now, N), bG = bucket(H.g, t0, now, N, "max"),
    bP = bucket(H.p, t0, now, N), bPool = bucket(H.pool, t0, now, N);
  const rT = niceRange(bT, 4), rW = niceRange(bG.concat(bV), 20, true), rP = niceRange(bP, 6), rPool = niceRange(bPool, 2);
  const gustPoly = scale(bG, rW[0], rW[1]);
  const ticks = [];
  for (let t = Math.ceil(t0 / 3600) * 3600; t < now; t += 3600) {
    const hr = parseInt(P(t).hour, 10);
    if (hr % 6 === 0) ticks.push({ x: ((t - t0) / 86400 * 100).toFixed(1), l: (hr < 10 ? "0" : "") + hr + "h" });
  }

  // Cumuls mensuels (12 derniers mois) pour l'histogramme
  const months = [];
  {
    const p = P(now); let y = parseInt(p.year, 10), m = parseInt(p.month, 10);
    for (let i = 0; i < 12; i++) {
      const k = y + "-" + String(m).padStart(2, "0");
      months.unshift({ k, l: MOIS[m - 1].replace(".", ""), v: st.pm[k] });
      m--; if (m === 0) { m = 12; y--; }
    }
    const mx = Math.max(10, ...months.map((x) => x.v || 0));
    months.forEach((x) => { x.h = x.v === undefined ? 0 : Math.round((x.v / mx) * 100); x.txt = x.v === undefined ? "" : fr(x.v, x.v >= 100 ? 0 : 1); });
  }

  const aqiTxt = (a) => a === null ? "–" : a <= 50 ? "Bon" : a <= 100 ? "Moyen" : a <= 150 ? "Médiocre" : a <= 200 ? "Mauvais" : a <= 300 ? "Très mauvais" : "Dangereux";
  const nowP = P(now), obsAge = now - tObs;
  const d = new Date(now * 1000);
  const wd = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"][new Date(Date.UTC(+nowP.year, +nowP.month - 1, +nowP.day)).getUTCDay()];

  const R = st.r;
  const recRow = (key, dd, unit) => ({ m: showRec(R.m, key, dd, unit), y: showRec(R.y, key, dd, unit), a: showRec(R.a, key, dd, unit) });

  const w = {
    lieu: cf.lieu || "Le Touvet",
    date: `${wd} ${parseInt(nowP.day, 10)} ${MOIS[parseInt(nowP.month, 10) - 1]}`,
    heure: `${nowP.hour}h${nowP.minute}`,
    obs: hhmm(tObs),
    retard: obsAge > 1800 ? "Données de " + hhmm(tObs) : "",
    hist_ok: histOK,
    // extérieur
    t: fr(c.t), ressenti: fr(c.ressenti), hum: fr(c.hum, 0), rosee: fr(c.rosee),
    lune: moonView(now),
    sun: sunView(now, parseFloat(cf.latitude) || 45.357, parseFloat(cf.longitude) || 5.951),
    t_min: eT.mn ? fr(eT.mn[1]) : "–", t_min_h: eT.mn ? hhmm(eT.mn[0]) : "",
    t_max: eT.mx ? fr(eT.mx[1]) : "–", t_max_h: eT.mx ? hhmm(eT.mx[0]) : "",
    rec_tx: showRec(R.a, "tx", 1, "°"), rec_g: R.a.g ? { v: fr(R.a.g[0], 0), kt: fr(R.a.g[0] * KNOTS, 0), d: ddmmyy(R.a.g[1]), h: hhmm(R.a.g[1]) } : null, rec_tn: showRec(R.a, "tn", 1, "°"),
    // intérieur
    ti: fr(c.ti), hi: fr(c.hi, 0),
    ti_min: eTi.mn ? fr(eTi.mn[1]) : "–", ti_max: eTi.mx ? fr(eTi.mx[1]) : "–",
    // vent
    v: fr(c.v, 0), v_kt: fr(c.v === null ? null : c.v * KNOTS, 0),
    g: fr(c.g, 0), g_kt: fr(c.g === null ? null : c.g * KNOTS, 0),
    dir: c.dir === null ? "–" : String(Math.round(c.dir)), dir_txt: cardinal(c.dir),
    dir_rot: c.dir === null ? 0 : Math.round(c.dir + 180) % 360,
    g_max: eG.mx ? fr(eG.mx[1], 0) : "–", g_max_kt: eG.mx ? fr(eG.mx[1] * KNOTS, 0) : "–", g_max_h: eG.mx ? hhmm(eG.mx[0]) : "",
    v_max: eV.mx ? fr(eV.mx[1], 0) : "–", v_max_kt: eV.mx ? fr(eV.mx[1] * KNOTS, 0) : "–",
    // pluie
    r1h: fr(c.r1h), r24: fr(r24), rj: fr(c.rj), rsem: fr(c.rsem), rmois: fr(c.rmois), ran: fr(c.ran, c.ran >= 100 ? 0 : 1), rint: fr(c.rint),
    pleut: c.rint !== null && c.rint > 0,
    // pression
    p: fr(c.p, 0), p_fl: tend.fl, p_txt: tend.txt, p_d: tend.d === null ? "" : (tend.d > 0 ? "+" : "") + fr(tend.d) + " hPa en 3 h",
    p_min: eP.mn ? fr(eP.mn[1], 0) : "–", p_max: eP.mx ? fr(eP.mx[1], 0) : "–",
    // soleil
    uv: fr(c.uv, 0), sol: fr(c.sol, 0),
    // piscine & air
    pool_ok: c.pool !== null, pool: fr(c.pool), pool_canal: poolKey || "",
    capteurs: Object.keys(rt).join(", ") + (rt.battery ? " | piles : " + Object.keys(rt.battery).join(", ") : ""),
    pool_bat: poolBat(rt, poolKey),
    // prévision
    fc: forecastView(st.fc, now),
    // batterie et wifi de l'écran TRMNL
    bat: trmnl.device && trmnl.device.percent_charged !== undefined && trmnl.device.percent_charged !== null ? String(Math.round(parseFloat(trmnl.device.percent_charged))) : "",
    bat_w: trmnl.device && trmnl.device.percent_charged != null ? Math.max(0, Math.min(100, Math.round(parseFloat(trmnl.device.percent_charged)))) : 0,
    pool_min: ePool.mn ? fr(ePool.mn[1]) : "–", pool_max: ePool.mx ? fr(ePool.mx[1]) : "–",
    pool_min_h: ePool.mn ? hhmm(ePool.mn[0]) : "", pool_max_h: ePool.mx ? hhmm(ePool.mx[0]) : "",
    air_ok: c.pm !== null, pm: fr(c.pm, 0), aqi: fr(c.aqi, 0), aqi_txt: aqiTxt(c.aqi), aqi24: fr(c.aqi24, 0), aqi24_txt: aqiTxt(c.aqi24),
    aqi_pct: c.aqi === null ? 0 : Math.min(100, Math.round(c.aqi / 3)),
    // records
    depuis: ddmmyy(st.since),
    mois_nom: MOIS[parseInt(nowP.month, 10) - 1].replace(".", "") , annee: nowP.year,
    rec: {
      tx: recRow("tx", 1, "°"), tn: recRow("tn", 1, "°"),
      g: recRow("g", 0, ""), w: recRow("w", 0, ""),
      rd: recRow("rd", 1, ""), rh: recRow("rh", 1, ""),
      px: recRow("px", 0, ""), pn: recRow("pn", 0, ""),
      bx: recRow("bx", 1, "°"), bn: recRow("bn", 1, "°"),
    },
    mois: months,
    // courbes
    gr: {
      t: scale(bT, rT[0], rT[1]), t_lo: fr(rT[0], 0), t_hi: fr(rT[1], 0),
      t_zero: rT[0] < 0 && rT[1] > 0 ? (100 - (-rT[0]) / (rT[1] - rT[0]) * 100).toFixed(1) : "",
      v: scale(bV, rW[0], rW[1]), gust: gustPoly, gust_area: gustPoly ? "0,100 " + gustPoly + " 1000,100" : "", w_hi: fr(rW[1], 0),
      p: scale(bP, rP[0], rP[1]), p_lo: fr(rP[0], 0), p_hi: fr(rP[1], 0),
      pool: scale(bPool, rPool[0], rPool[1]), pool_lo: fr(rPool[0], 0), pool_hi: fr(rPool[1], 0),
      ticks,
    },
  };

  return { page, w, trmnl_state: st };
}

// (pour les tests hors TRMNL)
export { run, P, hhmm, fr, MOIS };
