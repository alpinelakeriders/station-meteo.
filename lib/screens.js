// Les écrans TRMNL (800 x 480, 4 gris), reprise fidèle des gabarits Liquid d'origine.
import { h, svgImg } from "./render.js";

const W = 800, HH = 480, HEAD = 38;
const MUT = "#555";

// ---------- briques ----------
const row = (style, ...c) => h("div", { style: { display: "flex", flexDirection: "row", ...style } }, ...c);
const col = (style, ...c) => h("div", { style: { display: "flex", flexDirection: "column", ...style } }, ...c);
const t = (txt, style) => h("span", { style: { whiteSpace: "nowrap", ...(style || {}) } }, String(txt === undefined || txt === null ? "" : txt));
const lbl = (txt, style) => t(String(txt).toUpperCase(), { fontSize: 15, fontWeight: 700, letterSpacing: 1.5, ...(style || {}) });
const sub = (txt, style) => t(txt, { fontSize: 17, fontWeight: 600, ...(style || {}) });
const vr = (w = 3) => h("div", { style: { width: w, background: "#000", flexShrink: 0, alignSelf: "stretch" } });
const hr = (hh = 3) => h("div", { style: { height: hh, background: "#000", flexShrink: 0, width: "100%" } });

// Triangle ▲ / ▼ dessiné (la police n'a pas ces caractères)
function tri(up, s = 14, color = "#000", style) {
  const p = up ? `M0 ${s} L${s / 2} 0 L${s} ${s} Z` : `M0 0 L${s} 0 L${s / 2} ${s} Z`;
  return svgImg(`<path d="${p}" fill="${color}"/>`, s, s, style);
}
// Flèche de tendance (→ ↗ ↘ ⇈ ⇊)
function trend(fl, s = 26) {
  const ang = { "→": 0, "↗": -45, "↘": 45, "⇈": -90, "⇊": 90 }[fl];
  if (ang === undefined) return null;
  const dbl = fl === "⇈" || fl === "⇊";
  const one = (dy) => `<g transform="translate(${s / 2} ${s / 2 + dy}) rotate(${ang})"><line x1="${-s * 0.38}" y1="0" x2="${s * 0.3}" y2="0" stroke="#000" stroke-width="${s * 0.13}" stroke-linecap="round"/><path d="M${s * 0.42} 0 L${s * 0.12} ${-s * 0.24} L${s * 0.12} ${s * 0.24} Z" fill="#000"/></g>`;
  return svgImg(dbl ? one(0).replace(`translate(${s / 2}`, `translate(${s * 0.32}`) + one(0).replace(`translate(${s / 2}`, `translate(${s * 0.68}`) : one(0), s, s, { marginLeft: 6 });
}
// Valeur + unité en exposant (comme « 4,8 °C »)
function big(v, unit, size, style, unitStyle) {
  return row({ alignItems: "flex-start", ...(style || {}) },
    t(v, { fontSize: size, fontWeight: 800, lineHeight: 0.95, letterSpacing: -size * 0.04 }),
    unit ? t(unit, { fontSize: Math.round(size * 0.45), fontWeight: 700, marginTop: size * 0.1, marginLeft: 2, ...(unitStyle || {}) }) : null);
}

// Courbe : points "x,y" dans une boîte 0..1000 x 0..100 -> pixels
function px(points, w, hh) {
  return String(points || "").trim().split(/\s+/).filter(Boolean).map((p) => {
    const [x, y] = p.split(",").map(parseFloat);
    return (x / 1000 * w).toFixed(1) + "," + (y / 100 * hh).toFixed(1);
  }).join(" ");
}
function chartSvg(w, hh, layers) {
  return svgImg(layers.join(""), w, hh, { position: "absolute", left: 0, top: 0 });
}
const line = (pts, w, hh, sw = 4) => pts ? `<polyline points="${px(pts, w, hh)}" fill="none" stroke="#000" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"/>` : "";
const zero = (y, w, hh) => (y !== "" && y !== undefined ? `<line x1="0" x2="${w}" y1="${(parseFloat(y) / 100 * hh).toFixed(1)}" y2="${(parseFloat(y) / 100 * hh).toFixed(1)}" stroke="#000" stroke-width="1.5" stroke-dasharray="6 5"/>` : "");
const ticksSvg = (ticks, w, hh) => (ticks || []).map((k) => { const x = (parseFloat(k.x) / 100 * w).toFixed(1); return `<line x1="${x}" x2="${x}" y1="0" y2="${hh}" stroke="#aaa" stroke-width="1" stroke-dasharray="3 3"/>`; }).join("");

// Bloc graphique avec axes : boîte de w x hh, étiquettes à gauche
function chart({ w, hh, title, hi, lo, layers, ticks, tickLabels, axW = 52, style }) {
  return col({ position: "relative", width: w + axW, height: hh + (title ? 22 : 0) + (tickLabels ? 18 : 0), ...(style || {}) },
    title ? t(String(title).toUpperCase(), { fontSize: 15, fontWeight: 800, letterSpacing: 0.9, height: 22 }) : null,
    row({ position: "relative", width: w + axW, height: hh },
      col({ width: axW - 6, height: hh, justifyContent: "space-between", alignItems: "flex-end", marginRight: 6, marginTop: -8, marginBottom: -8 },
        t(hi, { fontSize: 14, fontWeight: 700 }), t(lo, { fontSize: 14, fontWeight: 700 })),
      h("div", { style: { display: "flex", position: "relative", width: w, height: hh, borderBottom: "2px solid #000" } },
        chartSvg(w, hh, [ticksSvg(ticks, w, hh), ...layers]))),
    tickLabels ? h("div", { style: { display: "flex", position: "relative", width: w, height: 18, marginLeft: axW } },
      ...(ticks || []).map((k) => t(k.l, { position: "absolute", left: parseFloat(k.x) / 100 * w - 14, top: 1, fontSize: 13, fontWeight: 700 }))) : null);
}

// ---------- bandeau du haut ----------
function header(w, titre, extra) {
  const right = [];
  if (extra) right.push(extra);
  if (w.retard) right.push(t(w.retard, { background: "#fff", color: "#000", padding: "1px 8px", fontSize: 15, marginRight: 10 }));
  if (w.bat !== undefined && w.bat !== "") {
    const bw = Math.max(0, Math.min(100, w.bat_w || 0));
    right.push(row({ alignItems: "center", marginRight: 10, fontSize: 16 },
      h("div", { style: { display: "flex", position: "relative", width: 30, height: 15, border: "2px solid #fff", borderRadius: 2, marginRight: 8 } },
        h("div", { style: { position: "absolute", left: 1, top: 1, bottom: 1, width: Math.max(0, bw * 0.24), background: "#fff" } })),
      t(w.bat + " %"), t(" ·", { opacity: 0.6, marginLeft: 6 })));
  }
  right.push(t(`${w.date || ""} · ${w.heure || ""}`));
  return row({ height: HEAD, background: "#000", color: "#fff", alignItems: "center", justifyContent: "space-between", padding: "0 14px", fontSize: 20, fontWeight: 700, flexShrink: 0 },
    t(titre), row({ alignItems: "center" }, ...right));
}
const page = (...c) => col({ width: W, height: HH, background: "#fff", color: "#000", fontFamily: "Inter" }, ...c);

// ================= PAGE PRINCIPALE =================
function icoImg(svg, s = 46, style) { return svg ? svgImg(svg.replace('width="46" height="46"', `width="${s}" height="${s}"`), s, s, style) : null; }

export function principale(w, opts = {}) {
  const fc = w.fc && w.fc.ok ? w.fc : null;
  const topH = HH - HEAD - 3 - (fc ? 74 + 3 : 0) - (fc ? 90 : 104);
  const nuit = opts.veille ? t(opts.veille, { background: "#fff", color: "#000", padding: "1px 8px", fontSize: 15, marginRight: 10 }) : null;

  // --- Extérieur ---
  const sun = w.sun && w.sun.ok ? col({ position: "absolute", right: 14, top: 10, alignItems: "flex-end", fontSize: 19, fontWeight: 800 },
    svgImg(`<path d="M6 20 A14 14 0 0 1 34 20" fill="none" stroke="#000" stroke-width="2.5" stroke-dasharray="3 3"/><circle cx="20" cy="9" r="5" fill="#000"/><line x1="1" y1="20.5" x2="39" y2="20.5" stroke="#000" stroke-width="2.5"/>`, 40, 22, { marginBottom: 3 }),
    row({ alignItems: "center", marginBottom: 4 }, tri(true, 11, "#000", { marginRight: 6 }), t(w.sun.lever)),
    row({ alignItems: "center", marginBottom: 4 }, tri(false, 11, "#000", { marginRight: 6 }), t(w.sun.coucher)),
    t(w.sun.duree, { fontSize: 15, color: MUT, marginBottom: 3 }),
    t(w.sun.delta + "/j", { fontSize: 15, color: MUT })) : null;

  const pool = w.pool_ok ? row({ marginTop: "auto", borderTop: "3px solid #000", paddingTop: 3, alignItems: "baseline" },
    lbl("Piscine", { marginRight: 12 }),
    row({ alignItems: "baseline", marginRight: 12 }, t(w.pool, { fontSize: 40, fontWeight: 800, lineHeight: 1 }), t("°C", { fontSize: 18, fontWeight: 700 })),
    sub(`${w.pool_min}° / ${w.pool_max}° 24 h`, { color: MUT }),
    w.pool_bat ? t(w.pool_bat, { marginLeft: "auto", fontSize: 13, fontWeight: 700, color: MUT }) : null) : null;

  const ext = col({ flex: 1.12, padding: "8px 14px", position: "relative" },
    lbl("Extérieur"),
    sun,
    big(w.t, "°C", fc ? 104 : 150, { marginLeft: -4, marginBottom: fc ? 0 : 10, marginTop: fc ? -2 : 2, height: fc ? 100 : 150, overflow: "hidden" }),
    row({ alignItems: "center", fontSize: 24, fontWeight: 800 },
      tri(false, 18, "#000", { marginRight: 6 }), t(w.t_min + "°"), t(w.t_min_h, { fontSize: 16, color: MUT, marginLeft: 6, marginRight: 18 }),
      tri(true, 18, "#000", { marginRight: 6 }), t(w.t_max + "°"), t(w.t_max_h, { fontSize: 16, color: MUT, marginLeft: 6, marginRight: 18 }),
      t("24 h", { fontSize: 15, color: MUT })),
    row({ alignItems: "baseline", marginTop: fc ? 4 : 10, fontSize: 17, fontWeight: 600 },
      t("Records :", { marginRight: 5 }), tri(false, 12, "#000", { marginRight: 4 }), t(w.rec_tn.v, { fontWeight: 800 }), t(w.rec_tn.d, { fontSize: 14, color: MUT, marginLeft: 4 }),
      t(" · ", { marginLeft: 4, marginRight: 4 }), tri(true, 12, "#000", { marginRight: 4 }), t(w.rec_tx.v, { fontWeight: 800 }), t(w.rec_tx.d, { fontSize: 14, color: MUT, marginLeft: 4 })),
    sub(`Ressenti ${w.ressenti}° · Humidité ${w.hum} %`, { color: MUT, marginTop: 2 }),
    pool);

  // --- Vent + intérieur ---
  const compass = col({ alignItems: "center", flexShrink: 0, marginRight: 12 },
    svgImg(`<svg width="58" height="58" viewBox="-50 -50 100 100"><circle r="46" fill="none" stroke="#000" stroke-width="5"/><path d="M-6,-24 L-6,-38 L6,-24 L6,-38" fill="none" stroke="#000" stroke-width="4" stroke-linejoin="round"/><g transform="rotate(${w.dir_rot || 0})"><path d="M0,30 L-13,-14 L0,-5 L13,-14 Z" fill="#000"/></g></svg>`, 58, 58),
    row({ alignItems: "baseline" }, t(w.dir_txt, { fontSize: 17, fontWeight: 800 }), t(w.dir + "°", { fontSize: 13, color: MUT, marginLeft: 4, fontWeight: 700 })));
  const air = w.air_ok ? row({ marginTop: "auto", borderTop: "3px solid #000", paddingTop: 6, alignItems: "center" },
    lbl("Air", { marginRight: 10 }),
    t(w.aqi_txt, { background: "#000", color: "#fff", fontSize: 26, fontWeight: 800, padding: "0 8px", marginRight: 10, lineHeight: 1.1 }),
    t(w.aqi, { fontSize: 26, fontWeight: 800, marginRight: 10 }),
    sub(`PM2.5 ${w.pm} µg/m³`, { color: MUT })) : null;

  const vent = col({ flex: 1, padding: "8px 14px" },
    row({},
      col({ flexShrink: 0 },
        lbl("Vent"),
        row({ alignItems: "baseline", marginTop: 2 }, t(w.v, { fontSize: 76, fontWeight: 800, lineHeight: 0.95, letterSpacing: -2 }), t(" km/h", { fontSize: 22, fontWeight: 700, marginLeft: 4 })),
        row({ alignItems: "baseline" }, t(w.v_kt, { fontSize: 30, fontWeight: 800 }), t(" nœuds", { fontSize: 18, fontWeight: 800, marginLeft: 6 }))),
      col({ marginLeft: "auto", paddingLeft: 12, borderLeft: "2px solid #000" },
        lbl("Intérieur"),
        row({ alignItems: "baseline", marginTop: 2 }, t(w.ti, { fontSize: 76, fontWeight: 800, lineHeight: 0.95, letterSpacing: -3 }), t("°C", { fontSize: 22, fontWeight: 700 })),
        row({ alignItems: "center", fontSize: 20, fontWeight: 800, marginTop: 4 },
          tri(false, 11, "#000", { marginRight: 4 }), t(w.ti_min + "°", { marginRight: 8 }), tri(true, 11, "#000", { marginRight: 4 }), t(w.ti_max + "°", { marginRight: 6 }), t("24 h", { fontSize: 13, color: MUT })))),
    row({ alignItems: "center", marginTop: 6, paddingTop: 5, borderTop: "2px solid #000" },
      compass,
      col({},
        row({ alignItems: "baseline", fontSize: 24, fontWeight: 800 }, t("Rafale " + w.g), t(" km/h", { fontSize: 16, marginLeft: 4 }), t(" · " + w.g_kt, { marginLeft: 6 }), t(" nds", { fontSize: 16, marginLeft: 4 })),
        t(`Maxi 24 h : ${w.g_max} km/h (${w.g_max_kt} nds) ${w.g_max_h}`, { fontSize: 14, fontWeight: 600, color: MUT, marginTop: 1 }),
        t(`Vent moyen maxi : ${w.v_max} km/h`, { fontSize: 14, fontWeight: 600, color: MUT }),
        w.rec_g ? row({ alignItems: "baseline", fontSize: 14 }, t("Record :", { fontWeight: 600, marginRight: 4 }), t(`${w.rec_g.v} km/h (${w.rec_g.kt} nds)`, { fontWeight: 800 }), t(` ${w.rec_g.d} ${w.rec_g.h}`, { fontWeight: 600, color: MUT, marginLeft: 4 })) : null)),
    air);

  // --- Prévision ---
  const fcBand = fc ? row({ height: 74, flexShrink: 0 },
    col({ width: 100, flexShrink: 0, background: "#000", color: "#fff", justifyContent: "center", padding: "0 6px" },
      t(String(fc.jour).toUpperCase(), { fontSize: 13, fontWeight: 800 }),
      t(fc.src, { fontSize: 12, fontWeight: 600, marginTop: 2 }), t(fc.maj, { fontSize: 12, fontWeight: 600 })),
    ...fc.per.map((x, i) => row({ flex: 1, alignItems: "center", padding: "0 8px", borderRight: i < fc.per.length - 1 ? "3px solid #000" : "none", color: x.passe ? "#888" : "#000", opacity: x.passe ? 0.55 : 1 },
      x.ok ? [icoImg(x.ico, 46, { marginRight: 6, flexShrink: 0 }),
        col({ flex: 1 },
          row({ justifyContent: "space-between", alignItems: "baseline" }, lbl(x.nom, { fontSize: 13 }), t(x.t, { fontSize: 24, fontWeight: 800, lineHeight: 1 })),
          t(`${x.p} mm${x.pp ? " · " + x.pp : ""}`, { fontSize: 15, fontWeight: 700, marginTop: 1 }),
          t(`${x.dir} ${x.v}${x.g ? "–" + x.g : ""} km/h`, { fontSize: 15, fontWeight: 700 }))]
        : lbl(x.nom + " –", { color: MUT })))) : null;

  // --- Bandeau du bas ---
  const tile = (last, ...c) => col({ flex: 1, minWidth: 0, overflow: "hidden", padding: opts.elec ? "6px 9px" : "6px 12px", borderRight: last ? "none" : "3px solid #000", justifyContent: "center" }, ...c);
  const E = opts.elec;
  const vs = E ? 32 : 40;
  const val = (v, u, extra) => row({ alignItems: "baseline" }, t(v, { fontSize: vs, fontWeight: 800, lineHeight: 1, letterSpacing: -0.8 }), t(u, { fontSize: E ? 16 : 18, fontWeight: 700, marginLeft: 4 }), extra || null);
  const L = w.lune || {};
  const bottom = row({ height: fc ? 90 : 104, flexShrink: 0 },
    row(E ? { width: 150, flexShrink: 0, padding: "4px 8px", borderRight: "3px solid #000", alignItems: "center" } : { flex: 1, padding: "4px 10px", borderRight: "3px solid #000", alignItems: "center" },
      col({ alignItems: "center", marginRight: E ? 6 : 10 },
        svgImg(`<svg width="${E ? 40 : 50}" height="${E ? 40 : 50}" viewBox="-22 -22 44 44"><circle r="20" fill="#000"/><path d="${L.path || ""}" fill="#fff"/><circle r="20.6" fill="none" stroke="#000" stroke-width="1.5"/></svg>`, E ? 40 : 50, E ? 40 : 50),
        t((L.pct ?? "") + " %", { fontSize: 13, fontWeight: 800, marginTop: 2 })),
      col({ flex: 1 },
        t(String(L.nom || "").toUpperCase(), { fontSize: E ? 10 : 12, fontWeight: 800, letterSpacing: E ? 0 : 0.4 }),
        row({ alignItems: "baseline", marginTop: 3 }, t(w.sol, { fontSize: 24, fontWeight: 800 }), t(" W/m²", { fontSize: 14, fontWeight: 800, marginLeft: 3 })),
        row({ alignItems: "baseline", marginTop: 3 }, t("UV ", { fontSize: 14, fontWeight: 800, marginRight: 4 }), t(w.uv, { fontSize: 24, fontWeight: 800 })))),
    tile(false, lbl("Pluie 1 h"), val(w.r1h, "mm"), sub(w.pleut ? (E ? `Pluie ${w.rint} mm/h` : `Il pleut · ${w.rint} mm/h`) : `${E ? "Jour" : "Aujourd'hui"} ${w.rj} mm`, { color: MUT })),
    tile(false, lbl("Pluie 24 h"), val(w.r24, "mm"), sub(`Mois ${w.rmois} mm`, { color: MUT })),
    tile(!E, lbl("Pression"), val(w.p, "hPa", trend(w.p_fl, E ? 24 : 28)), sub(w.p_d || w.p_txt, { color: MUT })),
    E ? tile(true, lbl("Élec. " + E.j.slice(0, 3) + "."), val(E.v, "kWh"), sub(E.e7 === null || E.e7 === undefined ? `Mois ${E.mois} kWh` : `${E.e7 > 0 ? "+" : E.e7 < 0 ? "−" : "±"}${Math.abs(E.e7)} % vs 7 j`, { color: MUT })) : null);

  return page(header(w, w.lieu, nuit),
    row({ height: topH }, ext, vr(), vent),
    hr(), fcBand, fc ? hr() : null, bottom);
}

// ================= RECORDS =================
export function records(w) {
  const R = w.rec;
  const cell = (r, wide) => row({ width: 128, justifyContent: "flex-end", alignItems: "baseline" },
    t(r.v, { fontSize: 19, fontWeight: 700 }), r.d ? t(r.d, { fontSize: 12, color: MUT, marginLeft: 4 }) : null);
  const pair = (a, b) => row({ width: 128, justifyContent: "flex-end", alignItems: "baseline" }, t(a.v, { fontSize: 19, fontWeight: 700 }), t(" / " + b.v, { fontSize: 17, marginLeft: 3 }));
  const tr = (name, cells) => row({ alignItems: "center", height: 27, borderBottom: "1px solid #aaa", padding: "0 6px" },
    t(name, { flex: 1, fontSize: 17, fontWeight: 700 }), ...cells);
  const grp = (name) => row({ background: "#000", color: "#fff", fontSize: 12, fontWeight: 700, letterSpacing: 1.2, padding: "2px 6px", marginTop: 2 }, t(name.toUpperCase()));
  const r3 = (k) => [cell(R[k].m), cell(R[k].y), cell(R[k].a)];
  const p3 = (a, b) => [pair(R[a].m, R[b].m), pair(R[a].y, R[b].y), pair(R[a].a, R[b].a)];

  const mois = w.mois || [];
  const barMax = 240;
  return page(header(w, `${w.lieu} · Records`),
    row({ flex: 1 },
      col({ width: 528, padding: "6px 10px 4px 12px" },
        row({ padding: "3px 6px", borderBottom: "3px solid #000", fontSize: 13, fontWeight: 700, letterSpacing: 1 },
          t("", { flex: 1 }), ...[w.mois_nom, w.annee, "Absolu"].map((x) => t(String(x).toUpperCase(), { width: 128, textAlign: "right", justifyContent: "flex-end", display: "flex" }))),
        grp("Température °C"), tr("Maxi", r3("tx")), tr("Mini", r3("tn")),
        grp("Vent km/h"), tr("Rafale", r3("g")), tr("Vent moyen", r3("w")),
        grp("Pluie mm"), tr("Sur 1 jour", r3("rd")), tr("Sur 1 heure", r3("rh")),
        grp("Pression hPa · Piscine °C"), tr("Pression max/min", p3("px", "pn")), tr("Piscine max/min", p3("bx", "bn")),
        t(`Records enregistrés depuis le ${w.depuis}.`, { fontSize: 12, color: MUT, marginTop: 4 })),
      vr(),
      col({ flex: 1, padding: "8px 10px 6px" },
        lbl("Cumul pluie"),
        row({ justifyContent: "space-between", margin: "4px 0 8px" },
          col({}, sub(w.mois_nom, { color: MUT }), row({ alignItems: "baseline" }, t(w.rmois, { fontSize: 30, fontWeight: 800 }), t(" mm", { fontSize: 14, marginLeft: 3 }))),
          col({ alignItems: "flex-end" }, sub(w.annee, { color: MUT }), row({ alignItems: "baseline" }, t(w.ran, { fontSize: 30, fontWeight: 800 }), t(" mm", { fontSize: 14, marginLeft: 3 })))),
        row({ alignItems: "baseline" }, lbl("Par mois", { fontSize: 12 }), t("mm", { fontSize: 12, fontWeight: 700, marginLeft: 5 })),
        row({ flex: 1, alignItems: "flex-end", marginTop: 4 },
          ...mois.map((m) => col({ flex: 1, alignItems: "center", justifyContent: "flex-end", height: "100%", margin: "0 1px" },
            t(m.txt, { fontSize: 10, fontWeight: 700, letterSpacing: -0.4 }),
            h("div", { style: { width: "100%", height: Math.round((m.h || 0) * barMax / 100), background: "#000" } }),
            t(String(m.l || "").slice(0, 1).toUpperCase(), { fontSize: 12, fontWeight: 700, borderTop: "2px solid #000", width: "100%", justifyContent: "center", display: "flex" })))))));
}

// ================= COURBES 24 h =================
export function graphes(w) {
  const G = w.gr, cw = 720, ch = 98;
  return page(header(w, `${w.lieu} · Dernières 24 h`),
    col({ flex: 1, padding: "8px 16px 0 8px" },
      chart({ w: cw, hh: ch, title: `Température °C · mini ${w.t_min}° · maxi ${w.t_max}°`, hi: G.t_hi, lo: G.t_lo, ticks: G.ticks, layers: [zero(G.t_zero, cw, ch), line(G.t, cw, ch)], style: { marginBottom: 14 } }),
      chart({ w: cw, hh: ch, title: `Vent km/h · moyen (trait) · rafales (gris) · maxi ${w.g_max} km/h ${w.g_max_h}`, hi: G.w_hi, lo: "0", ticks: G.ticks,
        layers: [G.gust_area ? `<polygon points="${px(G.gust_area, cw, ch)}" fill="#aaa"/>` : "", line(G.v, cw, ch)], style: { marginBottom: 14 } }),
      chart({ w: cw, hh: ch, title: `Pression hPa · ${w.p} · ${w.p_txt} ${w.p_d}`, hi: G.p_hi, lo: G.p_lo, ticks: G.ticks, tickLabels: true, layers: [line(G.p, cw, ch)] })));
}

// ================= TEMPÉRATURES & PISCINE =================
export function piscine(w) {
  const G = w.gr;
  const leftW = 440, rightW = W - leftW - 3;
  const extCh = { w: leftW - 28 - 40, hh: 150 };
  return page(header(w, `${w.lieu} · Températures & air`),
    row({ flex: 1 },
      col({ width: leftW },
        col({ flex: 1, padding: "8px 14px" },
          lbl("Extérieur"),
          row({ alignItems: "flex-end" },
            big(w.t, "°C", 100, { marginRight: 16 }),
            col({ paddingBottom: 10, fontSize: 22, fontWeight: 800 },
              row({ alignItems: "center" }, tri(false, 15, "#000", { marginRight: 5 }), t(w.t_min + "°"), t(w.t_min_h, { fontSize: 15, color: MUT, marginLeft: 6 })),
              row({ alignItems: "center", marginTop: 4 }, tri(true, 15, "#000", { marginRight: 5 }), t(w.t_max + "°"), t(w.t_max_h, { fontSize: 15, color: MUT, marginLeft: 6 })))),
          chart({ w: extCh.w, hh: extCh.hh, hi: G.t_hi, lo: G.t_lo, ticks: G.ticks, tickLabels: true, axW: 40, layers: [zero(G.t_zero, extCh.w, extCh.hh), line(G.t, extCh.w, extCh.hh)], style: { marginTop: 14 } })),
        hr(),
        row({ height: 78, flexShrink: 0, alignItems: "center", padding: "0 14px" },
          lbl("Intérieur", { marginRight: 16 }),
          row({ alignItems: "baseline", marginRight: 16 }, t(w.ti, { fontSize: 48, fontWeight: 800 }), t("°C", { fontSize: 20, fontWeight: 700 })),
          row({ alignItems: "center", fontSize: 17, fontWeight: 600, color: MUT },
            t(`${w.hi} % · `), tri(false, 10, MUT, { margin: "0 3px" }), t(`${w.ti_min}° `), tri(true, 10, MUT, { margin: "0 3px" }), t(`${w.ti_max}°`)))),
      vr(),
      col({ width: rightW },
        col({ padding: "8px 14px", flexShrink: 0 },
          lbl("Air extérieur · PM2.5"),
          w.air_ok ? [
            row({ alignItems: "baseline", marginTop: 2 },
              t(w.pm, { fontSize: 52, fontWeight: 800, lineHeight: 1 }), sub("µg/m³", { marginLeft: 8 }),
              t(`${w.aqi_txt} · ${w.aqi}`, { background: "#000", color: "#fff", fontSize: 22, fontWeight: 800, padding: "1px 8px", marginLeft: "auto" })),
            h("div", { style: { display: "flex", height: 12, border: "2px solid #000", marginTop: 6 } }, h("div", { style: { width: `${w.aqi_pct}%`, background: "#555" } })),
            sub(`Moyenne 24 h : IQA ${w.aqi24} (${w.aqi24_txt})`, { color: MUT, marginTop: 3 })]
            : sub("Capteur WH41 non reçu.", { marginTop: 12 })),
        hr(),
        col({ flex: 1, padding: "8px 14px" },
          row({ justifyContent: "space-between", alignItems: "center" }, lbl("Eau de la piscine"), w.pool_bat ? t(w.pool_bat, { fontSize: 14, color: MUT, fontWeight: 700 }) : null),
          w.pool_ok ? [
            row({ alignItems: "baseline" },
              big(w.pool, "°C", 64, { marginRight: 12 }),
              row({ alignItems: "center", fontSize: 17, fontWeight: 600 }, tri(false, 12, "#000", { marginRight: 4 }), t(`${w.pool_min}° · `), tri(true, 12, "#000", { margin: "0 4px" }), t(`${w.pool_max}°`))),
            chart({ w: rightW - 28 - 40, hh: 92, hi: G.pool_hi, lo: G.pool_lo, ticks: G.ticks, axW: 40, layers: [line(G.pool, rightW - 68, 92)], style: { marginTop: 10 } }),
            sub("24 h", { fontSize: 14, color: MUT, marginTop: 2 })]
            : sub("Capteur piscine non reçu.", { marginTop: 12 })))));
}

// ================= LINKY =================
export function linky(L, w) {
  const hw = { lieu: (w && w.lieu) || "Maison", date: w && w.date, heure: w && w.heure, bat: w && w.bat, bat_w: w && w.bat_w };
  if (!L || !L.ok) {
    return page(header(hw, `${hw.lieu} · Électricité`),
      col({ flex: 1, alignItems: "center", justifyContent: "center", padding: 40 },
        t("Pas de données Linky", { fontSize: 34, fontWeight: 800, marginBottom: 14 }),
        sub((L && L.err) || "", { whiteSpace: "normal", textAlign: "center" })));
  }
  const vs = (p) => (p === null || p === undefined ? "" : (p > 0 ? "+" : p < 0 ? "−" : "±") + Math.abs(p) + " %");
  const kpi = (titre, v, unit, l2, l3, last) => col({ flex: 1, padding: "8px 14px", borderRight: last ? "none" : "3px solid #000" },
    lbl(titre),
    row({ alignItems: "baseline", marginTop: 2 }, t(v, { fontSize: 48, fontWeight: 800, lineHeight: 1, letterSpacing: -1.5 }), t(unit, { fontSize: 18, fontWeight: 700, marginLeft: 5 })),
    l2 ? sub(l2, { fontSize: 15, marginTop: 3 }) : null,
    l3 ? sub(l3, { fontSize: 15, color: MUT }) : null);

  const d = L.dernier, m = L.mois_cour, a = L.an_cour;
  const top = row({ height: 100, flexShrink: 0 },
    kpi(`Dernier jour · ${d.txt}`, d.v, "kWh", d.ecart7 === null ? "" : `${vs(d.ecart7)} vs moyenne 7 j (${d.moy7})`, d.eur),
    kpi(`${m.nom} (à date)`, m.v, "kWh", m.vs === null ? "" : `${vs(m.vs)} vs ${m.nom} dernier (${m.prec})`, m.eur),
    kpi(`Année ${a.nom}`, a.v, "kWh", a.vs === null ? "" : `${vs(a.vs)} vs ${+a.nom - 1} à date (${a.prec})`, a.eur, true));

  // barres des 31 derniers jours
  const J = L.jours, jMax = Math.max(1, ...J.map((x) => x.kwh || 0));
  const bh = 92;
  const jours = col({ padding: "6px 14px 0", flexShrink: 0 },
    row({ justifyContent: "space-between", alignItems: "baseline" }, row({ alignItems: "baseline" }, lbl("Jour par jour"), t("kWh", { fontSize: 13, fontWeight: 700, marginLeft: 6 })), t(`maxi ${J.reduce((b, x) => (x.kwh || 0) > (b.kwh || 0) ? x : b, J[0]).l}/${J[J.length - 1].d.slice(5, 7)} : ${(jMax).toFixed(0)} kWh`, { fontSize: 13, color: MUT, fontWeight: 700 })),
    row({ height: bh + 34, alignItems: "flex-end", marginTop: 2 },
      ...J.map((x, i) => col({ flex: 1, alignItems: "center", justifyContent: "flex-end", margin: "0 1px", height: "100%" },
        i === J.length - 1 && x.kwh !== null ? t(x.kwh.toFixed(0), { fontSize: 11, fontWeight: 800 }) : null,
        h("div", { style: { width: "100%", height: x.kwh === null ? 0 : Math.max(2, Math.round(x.kwh / jMax * bh)), background: x.we ? "#555" : "#000" } }),
        t(x.l, { fontSize: 10, fontWeight: x.l === "01" ? 800 : 600, borderTop: "2px solid #000", width: "100%", display: "flex", justifyContent: "center", paddingTop: 1 }),
        t(x.wd.slice(0, 1).toUpperCase(), { fontSize: 9, color: MUT, fontWeight: 700 })))));

  // mois + années
  const M = L.mois, mMax = Math.max(1, ...M.map((x) => x.kwh || 0)), mh = 104;
  const Y = L.annees.slice(-3), yMax = Math.max(1, ...Y.map((x) => x.kwh || 0));
  const bas = row({ flex: 1, borderTop: "3px solid #000" },
    col({ flex: 1, padding: "6px 14px 6px" },
      row({ alignItems: "baseline" }, lbl("Mois par mois"), t("kWh", { fontSize: 13, fontWeight: 700, marginLeft: 6 })),
      row({ flex: 1, alignItems: "flex-end", marginTop: 2 },
        ...M.map((x) => col({ flex: 1, alignItems: "center", justifyContent: "flex-end", margin: "0 2px", height: "100%" },
          t(x.kwh === null ? "" : x.kwh.toFixed(0), { fontSize: 10, fontWeight: 700, letterSpacing: -0.3 }),
          h("div", { style: { width: "100%", height: x.kwh === null ? 0 : Math.max(2, Math.round(x.kwh / mMax * mh)), background: x.encours ? "#aaa" : "#000", border: x.encours ? "2px solid #000" : "none" } }),
          t(x.l, { fontSize: 11, fontWeight: 700, borderTop: "2px solid #000", width: "100%", display: "flex", justifyContent: "center" }))))),
    vr(),
    col({ width: 210, padding: "6px 14px" },
      row({ alignItems: "baseline" }, lbl("Par an"), t("kWh", { fontSize: 13, fontWeight: 700, marginLeft: 6 })),
      col({ marginTop: 6 },
        ...Y.map((x) => col({ marginBottom: 7 },
          row({ justifyContent: "space-between", alignItems: "baseline" }, t(String(x.y) + (x.encours ? " (en cours)" : ""), { fontSize: 14, fontWeight: 700 }), t(x.kwh === null ? "–" : Math.round(x.kwh).toLocaleString("fr-FR").replace(/ | /g, " "), { fontSize: 17, fontWeight: 800 })),
          h("div", { style: { display: "flex", height: 9, border: "2px solid #000", marginTop: 2 } }, h("div", { style: { width: `${Math.round((x.kwh || 0) / yMax * 100)}%`, background: x.encours ? "#aaa" : "#000" } })))))));

  return page(header(hw, `${hw.lieu} · Électricité Linky`, L.retard ? t("Données Enedis en retard", { background: "#fff", color: "#000", padding: "1px 8px", fontSize: 15, marginRight: 10 }) : null),
    top, hr(), jours, bas);
}

// ================= ERREUR =================
export function erreur(msg, w) {
  return page(header({ lieu: "Station météo", date: (w && w.date) || "", heure: (w && w.heure) || "" }, "Station météo · Erreur"),
    col({ flex: 1, alignItems: "center", justifyContent: "center", padding: 40 },
      t("Pas de données Ecowitt", { fontSize: 34, fontWeight: 800, marginBottom: 14 }),
      t(msg || "", { fontSize: 17, fontWeight: 600, whiteSpace: "normal", textAlign: "center", maxWidth: 700 })));
}
