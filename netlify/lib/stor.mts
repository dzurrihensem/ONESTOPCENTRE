// Penyimpanan data pelayan S1STEN. Dipilih ikut pemboleh ubah persekitaran (env):
//  1. FIREBASE_SERVICE_ACCOUNT (JSON akaun servis)          -> Firebase Firestore (REST)
//  2. KV_REST_API_URL / UPSTASH_REDIS_REST_URL + token      -> Upstash Redis (REST)
//  3. selain itu (di Netlify)                               -> Netlify Blobs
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

// ---------- Firebase Firestore (REST + akaun servis) ----------
const AKAUN = (() => {
  const v = (process.env.FIREBASE_SERVICE_ACCOUNT || "").trim();
  if (!v) return null;
  try { return JSON.parse(v.startsWith("{") ? v : Buffer.from(v, "base64").toString("utf8")); } catch { return null; }
})();
const EMULATOR = process.env.FIRESTORE_EMULATOR_HOST || "";
const PROJEK = process.env.FIREBASE_PROJECT_ID || AKAUN?.project_id || "";
export const gunaFirestore = () => !!(PROJEK && (AKAUN || EMULATOR));
export const jenisStor = () => (gunaFirestore() ? "firestore" : gunaRedis() ? "redis" : "netlify");

let tokenCache: { t: string; tamat: number } | null = null;
const tokenGoogle = async () => {
  if (EMULATOR) return "owner";
  if (tokenCache && tokenCache.tamat > Date.now() + 60_000) return tokenCache.t;
  const b64u = (x: string | Uint8Array) => Buffer.from(x).toString("base64url");
  const kini = Math.floor(Date.now() / 1000);
  const tanpa = `${b64u(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64u(JSON.stringify({
    iss: AKAUN.client_email, scope: "https://www.googleapis.com/auth/datastore", aud: "https://oauth2.googleapis.com/token", iat: kini, exp: kini + 3600,
  }))}`;
  const der = Buffer.from(String(AKAUN.private_key).replace(/-----[^-]+-----|\s/g, ""), "base64");
  const kunci = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const ttd = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", kunci, new TextEncoder().encode(tanpa)));
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: `grant_type=${encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer")}&assertion=${tanpa}.${b64u(ttd)}`,
  });
  const d: any = await r.json();
  if (!r.ok) throw new Error(`Firebase: gagal log masuk akaun servis (${d.error_description || d.error || r.status})`);
  tokenCache = { t: d.access_token, tamat: Date.now() + (d.expires_in || 3600) * 1000 };
  return tokenCache.t;
};

const KETUL_TEKS = 500_000; // aksara setiap dokumen (had dokumen Firestore 1 MiB)
const KETUL_BAIT = 500_000; // bait fail setiap dokumen
const storFirestore = (koleksi: string): Stor => {
  const akar = `projects/${PROJEK}/databases/(default)/documents`;
  const asas = `${EMULATOR ? `http://${EMULATOR}` : "https://firestore.googleapis.com"}/v1/${akar}`;
  const nama = (id: string) => `${akar}/${koleksi}/${encodeURIComponent(id)}`;
  const bahagian = (k: string, i: number) => (i === 0 ? k : `${k}~${i}`);
  const minta = async (url: string, init?: RequestInit) => {
    const r = await fetch(url, { ...init, headers: { authorization: `Bearer ${await tokenGoogle()}`, "content-type": "application/json" } });
    const d: any = await r.json().catch(() => ({}));
    return { r, d };
  };
  const bacaDok = async (id: string) => {
    const { r, d } = await minta(`${asas}/${koleksi}/${encodeURIComponent(id)}`);
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`Firestore: ${d.error?.message || r.status}`);
    return d;
  };
  const bacaBanyak = async (ids: string[]) => {
    if (!ids.length) return [];
    const { r, d } = await minta(`${asas}:batchGet`, { method: "POST", body: JSON.stringify({ documents: ids.map(nama) }) });
    if (!r.ok) throw new Error(`Firestore: ${d.error?.message || r.status}`);
    const peta = new Map<string, any>();
    (d as any[]).forEach((x) => x.found && peta.set(x.found.name, x.found));
    return ids.map((id) => peta.get(nama(id)) || null);
  };
  // baca dokumen utama + bahagian; pulangkan { nilai, meta, etag, n }
  const baca = async (k: string, medan: "t" | "b") => {
    const utama = await bacaDok(k);
    if (!utama) return null;
    const f = utama.fields || {};
    const n = Number(f.n?.integerValue || 1);
    const lain = await bacaBanyak(Array.from({ length: n - 1 }, (_, i) => bahagian(k, i + 1)));
    if (lain.some((x) => !x)) return null;
    const ketul = [f, ...lain.map((x) => x.fields || {})].map((x) => (medan === "t" ? x.t?.stringValue ?? "" : x.b?.bytesValue ?? ""));
    return { ketul, meta: f.m?.stringValue ? JSON.parse(f.m.stringValue) : {}, etag: utama.updateTime as string, n };
  };
  // tulis atomik (satu commit) dengan prasyarat pada dokumen utama
  const tulis = async (k: string, ketul: { t?: string; b?: string }[], meta: unknown, o?: Tulis) => {
    const lama = await bacaDok(k);
    if (o?.onlyIfNew && lama) return { modified: false };
    if (o?.onlyIfMatch && lama?.updateTime !== o.onlyIfMatch) return { modified: false };
    const nLama = Number(lama?.fields?.n?.integerValue || (lama ? 1 : 0));
    const writes: any[] = ketul.map((c, i) => ({
      update: { name: nama(bahagian(k, i)), fields: {
        ...(c.t !== undefined ? { t: { stringValue: c.t } } : { b: { bytesValue: c.b } }),
        ...(i === 0 ? { n: { integerValue: String(ketul.length) }, m: { stringValue: JSON.stringify(meta ?? {}) } } : {}),
      } },
      ...(i === 0 ? { currentDocument: lama ? { updateTime: lama.updateTime } : { exists: false } } : {}),
    }));
    for (let i = ketul.length; i < nLama; i++) writes.push({ delete: nama(bahagian(k, i)) });
    const { r, d } = await minta(`${asas}:commit`, { method: "POST", body: JSON.stringify({ writes }) });
    if (!r.ok) {
      if ([400, 409, 412].includes(r.status) && /FAILED_PRECONDITION|ALREADY_EXISTS|ABORTED|NOT_FOUND/.test(d.error?.status || "")) return { modified: false };
      throw new Error(`Firestore: ${d.error?.message || r.status}`);
    }
    return { modified: true, etag: d.writeResults?.[0]?.updateTime as string };
  };
  const pecah = (t: string, saiz: number) => Array.from({ length: Math.max(1, Math.ceil(t.length / saiz)) }, (_, i) => t.slice(i * saiz, (i + 1) * saiz));

  const s: Stor = {
    async get(k, o) { return (await s.getWithMetadata(k, o))?.data ?? null; },
    async getWithMetadata(k, o) {
      if (o?.type === "arrayBuffer") {
        const h = await baca(k, "b");
        if (!h) return null;
        const u = Buffer.concat(h.ketul.map((x) => Buffer.from(x, "base64")));
        return { data: u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength), metadata: h.meta, etag: h.etag };
      }
      const h = await baca(k, "t");
      if (!h) return null;
      const t = h.ketul.join("");
      return { data: o?.type === "json" ? JSON.parse(t) : t, etag: h.etag };
    },
    setJSON: (k, v, o) => tulis(k, pecah(JSON.stringify(v), KETUL_TEKS).map((t) => ({ t })), {}, o),
    async set(k, v, o) {
      if (typeof v === "string") return tulis(k, pecah(v, KETUL_TEKS).map((t) => ({ t })), o?.metadata, o);
      const u = Buffer.from(new Uint8Array(v));
      const ketul = Array.from({ length: Math.max(1, Math.ceil(u.length / KETUL_BAIT)) }, (_, i) => ({ b: u.subarray(i * KETUL_BAIT, (i + 1) * KETUL_BAIT).toString("base64") }));
      return tulis(k, ketul, o?.metadata, o);
    },
    async delete(k) {
      const lama = await bacaDok(k);
      if (!lama) return;
      const n = Number(lama.fields?.n?.integerValue || 1);
      await minta(`${asas}:commit`, { method: "POST", body: JSON.stringify({ writes: Array.from({ length: n }, (_, i) => ({ delete: nama(bahagian(k, i)) })) }) });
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
  gunaFirestore() ? storFirestore(opts.name) : gunaRedis() ? storRedis(opts.name) : storNetlify(opts);
