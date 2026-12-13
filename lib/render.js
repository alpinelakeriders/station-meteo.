// Dessin des écrans : arbre d'éléments -> SVG (satori) -> pixels (resvg) -> PNG 4 gris (2 bits)
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import { readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const font = (w) => readFileSync(new URL(`./fonts/inter-latin-${w}-normal.woff`, import.meta.url));
let FONTS = null;
function fonts() {
  if (!FONTS) FONTS = [400, 600, 700, 800].map((w) => ({ name: "Inter", data: font(w), weight: w, style: "normal" }));
  return FONTS;
}

// Mini « hyperscript » : h("div", {style}, enfants...)
export function h(type, props, ...children) {
  const kids = children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== "");
  return { type, props: { ...(props || {}), children: kids.length === 0 ? undefined : kids.length === 1 ? kids[0] : kids } };
}
// SVG brut -> image
export function svgImg(svg, w, hgt, style) {
  const s = svg.startsWith("<svg") ? svg : `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${hgt}" viewBox="0 0 ${w} ${hgt}">${svg}</svg>`;
  const withNs = s.includes("xmlns=") ? s : s.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  return h("img", { src: "data:image/svg+xml;base64," + Buffer.from(withNs).toString("base64"), width: w, height: hgt, style: { width: w, height: hgt, ...(style || {}) } });
}

const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC_T[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
// PNG niveaux de gris, profondeur 2 bits (4 gris : 0, 85, 170, 255)
export function png2bit(gray, W, H) {
  const rowBytes = Math.ceil(W / 4), raw = Buffer.alloc((rowBytes + 1) * H);
  for (let y = 0; y < H; y++) {
    const o = y * (rowBytes + 1); raw[o] = 0;
    for (let x = 0; x < W; x++) {
      const lvl = gray[y * W + x]; // 0..3
      raw[o + 1 + (x >> 2)] |= lvl << (6 - 2 * (x & 3));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 2; ihdr[9] = 0; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

export async function renderPNG(tree, W = 800, H = 480) {
  const svg = await satori(tree, { width: W, height: H, fonts: fonts() });
  const img = new Resvg(svg, { fitTo: { mode: "original" }, background: "#ffffff", font: { loadSystemFonts: false } }).render();
  const px = img.pixels, n = W * H, g = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const a = px[4 * i + 3] / 255;
    const l = (0.299 * px[4 * i] + 0.587 * px[4 * i + 1] + 0.114 * px[4 * i + 2]) * a + 255 * (1 - a);
    // seuils : noir < 50, gris foncé < 128, gris clair < 215, blanc
    g[i] = l < 50 ? 0 : l < 128 ? 1 : l < 215 ? 2 : 3;
  }
  return png2bit(g, W, H);
}
