import { createHmac } from "node:crypto";
const SECRET = process.env.SECRET_SIGNATURE || ("meteo:" + (process.env.ECOWITT_API_KEY || "demo"));
export const sign = (s) => createHmac("sha256", SECRET).update(s).digest("hex").slice(0, 16);
export function verify(params) {
  const q = new URLSearchParams(params); const k = q.get("k"); q.delete("k");
  return k && k === sign(q.toString());
}
