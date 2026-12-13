// Données de démo (format Ecowitt v3) pour les aperçus, sans clé.
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("./demo-src.js", import.meta.url), "utf8");
const DEMO = new Function(src + "; return DEMO_DATA;")();
export function demoFetch(url) {
  const now = Math.floor(Date.now() / 1000);
  let body;
  if (url.includes("/real_time")) body = { code: 0, msg: "success", data: DEMO.rt() };
  else if (url.includes("/history")) body = { code: 0, msg: "success", data: DEMO.hist(now) };
  else return Promise.reject(new Error("demo"));
  return Promise.resolve({ ok: true, json: async () => body, text: async () => JSON.stringify(body) });
}
export const demoForecast = (now) => DEMO.fc(now);
