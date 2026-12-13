// Journaux envoyés par l'écran en cas de souci (visibles dans /api/etat).
import * as store from "../lib/store.js";
export default async function handler(req, res) {
  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = { brut: body.slice(0, 500) }; } }
  const logs = (await store.get("trmnl:logs")) || [];
  logs.unshift({ t: new Date().toISOString(), logs: body && body.logs ? body.logs.slice(0, 5) : body });
  await store.set("trmnl:logs", logs.slice(0, 15));
  return res.status(204).end();
}
