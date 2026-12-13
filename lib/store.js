// Petite mémoire persistante : Upstash Redis (ajouté depuis Vercel > Storage) si présent,
// sinon mémoire de la fonction (perdue au redémarrage, suffisant pour tester).
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
const TOK = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
const mem = new Map();

export const persistent = !!(URL_ && TOK);

async function cmd(args) {
  const r = await fetch(URL_, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOK}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}

export async function get(key) {
  if (!persistent) return mem.has(key) ? mem.get(key) : null;
  try {
    const v = await cmd(["GET", key]);
    return v ? JSON.parse(v) : null;
  } catch (e) {
    return mem.has(key) ? mem.get(key) : null;
  }
}

export async function set(key, val, ttlSec) {
  mem.set(key, val);
  if (!persistent) return;
  const a = ["SET", key, JSON.stringify(val)];
  if (ttlSec) a.push("EX", String(ttlSec));
  try { await cmd(a); } catch (e) { /* on garde la copie en mémoire */ }
}
