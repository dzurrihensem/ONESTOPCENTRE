// Penyimpanan data pelayan S1STEN.
//  - Di Vercel (atau mana-mana pelayan yang ada KV_REST_API_URL / UPSTASH_REDIS_REST_URL): Upstash Redis (REST)
//  - Di Netlify: Netlify Blobs
// Antara muka sama seperti getStore() Netlify Blobs (bahagian yang digunakan sahaja):
//   get, getWithMetadata, setJSON (onlyIfMatch / onlyIfNew), set (fail + metadata), delete

type Pilihan = { type?: "json" | "arrayBuffer" | "text" };
type Tulis = { onlyIfMatch?: string; onlyIfNew?: boolean; metadata?: Record<string, unknown> };
export type Stor = {
  get: (k: string, o?: Pilihan) => Promise<any>;
  getWithMetadata: (k: string, o?: Pilihan) => Promise<{ data: any; etag?: string; metadata?: Record<string, unknown> } | null>;
  setJSON: (k: string, v: unknown, o?: Tulis) => Promise<{ modified: boolean; etag?: string }>;
  set: (k: string, v: ArrayBuffer | string, o?: Tulis) => Promise<{ modified: boolean }>;
  delete: (k: string) => Promise<void>;
};

const URL_REDIS = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
const TOKEN_REDIS = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
export const gunaRedis = () => !!(URL_REDIS && TOKEN_REDIS);

// ---------- Upstash Redis (REST) ----------
const redis = async (cmd: (string | number)[]) => {
  const r = await fetch(URL_REDIS, { method: "POST", headers: { authorization: `Bearer ${TOKEN_REDIS}`, "content-type": "application/json" }, body: JSON.stringify(cmd) });
  const d: any = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(`Redis: ${d.error || r.status}`);
  return d.result;
};
const SAIZ_KETUL = 600_000; // aksara base64 setiap ketul (di bawah had saiz permintaan)
const b64 = (b: ArrayBuffer) => Buffer.from(new Uint8Array(b)).toString("base64");
const dariB64 = (s: string) => { const u = Buffer.from(s, "base64"); return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength); };

// tulis bersyarat secara atomik (Lua): KEYS = [data, versi], ARGV = [nilai, mod, etag]
const LUA_TULIS = `
local v = redis.call('GET', KEYS[2])
if ARGV[2] == 'match' and v ~= ARGV[3] then return false end
if ARGV[2] == 'new' and redis.call('EXISTS', KEYS[1]) == 1 then return false end
redis.call('SET', KEYS[1], ARGV[1])
return redis.call('INCR', KEYS[2])`;

const storRedis = (nama: string): Stor => {
  const K = (k: string) => `${nama}:d:${k}`, V = (k: string) => `${nama}:v:${k}`, M = (k: string) => `${nama}:m:${k}`, B = (k: string, i: number) => `${nama}:b:${k}:${i}`;
  const bacaFail = async (k: string) => {
    const m = await redis(["GET", M(k)]);
    if (!m) return null;
    const meta = JSON.parse(m);
    const ketul: (string | null)[] = meta.n ? await redis(["MGET", ...Array.from({ length: meta.n }, (_, i) => B(k, i))]) : [];
    if (ketul.some((x) => x == null)) return null;
    return { data: dariB64(ketul.join("")), metadata: meta.metadata || {} };
  };
  const s: Stor = {
    async get(k, o) { return (await s.getWithMetadata(k, o))?.data ?? null; },
    async getWithMetadata(k, o) {
      if (o?.type === "arrayBuffer") return bacaFail(k);
      const [d, v] = await redis(["MGET", K(k), V(k)]);
      if (d == null) return null;
      return { data: o?.type === "json" ? JSON.parse(d) : d, etag: v == null ? undefined : String(v) };
    },
    async setJSON(k, nilai, o) {
      const mod = o?.onlyIfMatch ? "match" : o?.onlyIfNew ? "new" : "any";
      const r = await redis(["EVAL", LUA_TULIS, 2, K(k), V(k), JSON.stringify(nilai), mod, o?.onlyIfMatch || ""]);
      return r == null ? { modified: false } : { modified: true, etag: String(r) };
    },
    async set(k, nilai, o) {
      if (typeof nilai === "string") return s.setJSON(k, nilai as any);
      await s.delete(k);
      const t = b64(nilai);
      const n = Math.max(1, Math.ceil(t.length / SAIZ_KETUL));
      for (let i = 0; i < n; i++) await redis(["SET", B(k, i), t.slice(i * SAIZ_KETUL, (i + 1) * SAIZ_KETUL)]);
      await redis(["SET", M(k), JSON.stringify({ n, metadata: o?.metadata || {} })]);
      return { modified: true };
    },
    async delete(k) {
      const m = await redis(["GET", M(k)]).catch(() => null);
      const n = m ? JSON.parse(m).n || 0 : 0;
      await redis(["DEL", K(k), V(k), M(k), ...Array.from({ length: n }, (_, i) => B(k, i))]);
    },
  };
  return s;
};

// ---------- Netlify Blobs ----------
const storNetlify = (opts: { name: string; consistency?: "strong" | "eventual" }): Stor => {
  let asal: any;
  const dapat = async () => (asal ||= (await import("@netlify/blobs")).getStore(opts));
  return {
    get: async (k, o) => (await dapat()).get(k, o),
    getWithMetadata: async (k, o) => (await dapat()).getWithMetadata(k, o),
    setJSON: async (k, v, o) => (await dapat()).setJSON(k, v, o),
    set: async (k, v, o) => (await dapat()).set(k, v, o),
    delete: async (k) => (await dapat()).delete(k),
  };
};

export const getStore = (opts: { name: string; consistency?: "strong" | "eventual" }): Stor =>
  gunaRedis() ? storRedis(opts.name) : storNetlify(opts);
