// DIJANA oleh scripts/bina-api.mjs — jangan ubah terus; ubah netlify/functions/ dan jalankan semula.

// netlify/lib/stor.mts
var URL_REDIS = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
var TOKEN_REDIS = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
var gunaRedis = () => !!(URL_REDIS && TOKEN_REDIS);
var redis = async (cmd) => {
  const r = await fetch(URL_REDIS, { method: "POST", headers: { authorization: `Bearer ${TOKEN_REDIS}`, "content-type": "application/json" }, body: JSON.stringify(cmd) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(`Redis: ${d.error || r.status}`);
  return d.result;
};
var SAIZ_KETUL = 6e5;
var b64 = (b) => Buffer.from(new Uint8Array(b)).toString("base64");
var dariB64 = (s) => {
  const u = Buffer.from(s, "base64");
  return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);
};
var LUA_TULIS = `
local v = redis.call('GET', KEYS[2])
if ARGV[2] == 'match' and v ~= ARGV[3] then return false end
if ARGV[2] == 'new' and redis.call('EXISTS', KEYS[1]) == 1 then return false end
redis.call('SET', KEYS[1], ARGV[1])
return redis.call('INCR', KEYS[2])`;
var storRedis = (nama) => {
  const K = (k) => `${nama}:d:${k}`, V = (k) => `${nama}:v:${k}`, M = (k) => `${nama}:m:${k}`, B = (k, i) => `${nama}:b:${k}:${i}`;
  const bacaFail = async (k) => {
    const m = await redis(["GET", M(k)]);
    if (!m) return null;
    const meta = JSON.parse(m);
    const ketul = meta.n ? await redis(["MGET", ...Array.from({ length: meta.n }, (_, i) => B(k, i))]) : [];
    if (ketul.some((x) => x == null)) return null;
    return { data: dariB64(ketul.join("")), metadata: meta.metadata || {} };
  };
  const s = {
    async get(k, o) {
      return (await s.getWithMetadata(k, o))?.data ?? null;
    },
    async getWithMetadata(k, o) {
      if (o?.type === "arrayBuffer") return bacaFail(k);
      const [d, v] = await redis(["MGET", K(k), V(k)]);
      if (d == null) return null;
      return { data: o?.type === "json" ? JSON.parse(d) : d, etag: v == null ? void 0 : String(v) };
    },
    async setJSON(k, nilai, o) {
      const mod = o?.onlyIfMatch ? "match" : o?.onlyIfNew ? "new" : "any";
      const r = await redis(["EVAL", LUA_TULIS, 2, K(k), V(k), JSON.stringify(nilai), mod, o?.onlyIfMatch || ""]);
      return r == null ? { modified: false } : { modified: true, etag: String(r) };
    },
    async set(k, nilai, o) {
      if (typeof nilai === "string") return s.setJSON(k, nilai);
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
    }
  };
  return s;
};
var AKAUN = (() => {
  const v = (process.env.FIREBASE_SERVICE_ACCOUNT || "").trim();
  if (!v) return null;
  try {
    return JSON.parse(v.startsWith("{") ? v : Buffer.from(v, "base64").toString("utf8"));
  } catch {
    return null;
  }
})();
var EMULATOR = process.env.FIRESTORE_EMULATOR_HOST || "";
var PROJEK = process.env.FIREBASE_PROJECT_ID || AKAUN?.project_id || "";
var gunaFirestore = () => !!(PROJEK && (AKAUN || EMULATOR));
var jenisStor = () => gunaFirestore() ? "firestore" : gunaRedis() ? "redis" : "netlify";
var tokenCache = null;
var tokenGoogle = async () => {
  if (EMULATOR) return "owner";
  if (tokenCache && tokenCache.tamat > Date.now() + 6e4) return tokenCache.t;
  const b64u = (x) => Buffer.from(x).toString("base64url");
  const kini = Math.floor(Date.now() / 1e3);
  const tanpa = `${b64u(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64u(JSON.stringify({
    iss: AKAUN.client_email,
    scope: "https://www.googleapis.com/auth/datastore",
    aud: "https://oauth2.googleapis.com/token",
    iat: kini,
    exp: kini + 3600
  }))}`;
  const der = Buffer.from(String(AKAUN.private_key).replace(/-----[^-]+-----|\s/g, ""), "base64");
  const kunci = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const ttd = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", kunci, new TextEncoder().encode(tanpa)));
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: `grant_type=${encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer")}&assertion=${tanpa}.${b64u(ttd)}`
  });
  const d = await r.json();
  if (!r.ok) throw new Error(`Firebase: gagal log masuk akaun servis (${d.error_description || d.error || r.status})`);
  tokenCache = { t: d.access_token, tamat: Date.now() + (d.expires_in || 3600) * 1e3 };
  return tokenCache.t;
};
var KETUL_TEKS = 5e5;
var KETUL_BAIT = 5e5;
var storFirestore = (koleksi) => {
  const akar = `projects/${PROJEK}/databases/(default)/documents`;
  const asas = `${EMULATOR ? `http://${EMULATOR}` : "https://firestore.googleapis.com"}/v1/${akar}`;
  const nama = (id) => `${akar}/${koleksi}/${encodeURIComponent(id)}`;
  const bahagian = (k, i) => i === 0 ? k : `${k}~${i}`;
  const minta = async (url, init) => {
    const r = await fetch(url, { ...init, headers: { authorization: `Bearer ${await tokenGoogle()}`, "content-type": "application/json" } });
    const d = await r.json().catch(() => ({}));
    return { r, d };
  };
  const bacaDok = async (id) => {
    const { r, d } = await minta(`${asas}/${koleksi}/${encodeURIComponent(id)}`);
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`Firestore: ${d.error?.message || r.status}`);
    return d;
  };
  const bacaBanyak = async (ids) => {
    if (!ids.length) return [];
    const { r, d } = await minta(`${asas}:batchGet`, { method: "POST", body: JSON.stringify({ documents: ids.map(nama) }) });
    if (!r.ok) throw new Error(`Firestore: ${d.error?.message || r.status}`);
    const peta = /* @__PURE__ */ new Map();
    d.forEach((x) => x.found && peta.set(x.found.name, x.found));
    return ids.map((id) => peta.get(nama(id)) || null);
  };
  const baca = async (k, medan) => {
    const utama = await bacaDok(k);
    if (!utama) return null;
    const f = utama.fields || {};
    const n = Number(f.n?.integerValue || 1);
    const lain = await bacaBanyak(Array.from({ length: n - 1 }, (_, i) => bahagian(k, i + 1)));
    if (lain.some((x) => !x)) return null;
    const ketul = [f, ...lain.map((x) => x.fields || {})].map((x) => medan === "t" ? x.t?.stringValue ?? "" : x.b?.bytesValue ?? "");
    return { ketul, meta: f.m?.stringValue ? JSON.parse(f.m.stringValue) : {}, etag: utama.updateTime, n };
  };
  const tulis = async (k, ketul, meta, o) => {
    const lama = await bacaDok(k);
    if (o?.onlyIfNew && lama) return { modified: false };
    if (o?.onlyIfMatch && lama?.updateTime !== o.onlyIfMatch) return { modified: false };
    const nLama = Number(lama?.fields?.n?.integerValue || (lama ? 1 : 0));
    const writes = ketul.map((c, i) => ({
      update: { name: nama(bahagian(k, i)), fields: {
        ...c.t !== void 0 ? { t: { stringValue: c.t } } : { b: { bytesValue: c.b } },
        ...i === 0 ? { n: { integerValue: String(ketul.length) }, m: { stringValue: JSON.stringify(meta ?? {}) } } : {}
      } },
      ...i === 0 ? { currentDocument: lama ? { updateTime: lama.updateTime } : { exists: false } } : {}
    }));
    for (let i = ketul.length; i < nLama; i++) writes.push({ delete: nama(bahagian(k, i)) });
    const { r, d } = await minta(`${asas}:commit`, { method: "POST", body: JSON.stringify({ writes }) });
    if (!r.ok) {
      if ([400, 409, 412].includes(r.status) && /FAILED_PRECONDITION|ALREADY_EXISTS|ABORTED|NOT_FOUND/.test(d.error?.status || "")) return { modified: false };
      throw new Error(`Firestore: ${d.error?.message || r.status}`);
    }
    return { modified: true, etag: d.writeResults?.[0]?.updateTime };
  };
  const pecah = (t, saiz) => Array.from({ length: Math.max(1, Math.ceil(t.length / saiz)) }, (_, i) => t.slice(i * saiz, (i + 1) * saiz));
  const s = {
    async get(k, o) {
      return (await s.getWithMetadata(k, o))?.data ?? null;
    },
    async getWithMetadata(k, o) {
      if (o?.type === "arrayBuffer") {
        const h3 = await baca(k, "b");
        if (!h3) return null;
        const u = Buffer.concat(h3.ketul.map((x) => Buffer.from(x, "base64")));
        return { data: u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength), metadata: h3.meta, etag: h3.etag };
      }
      const h2 = await baca(k, "t");
      if (!h2) return null;
      const t = h2.ketul.join("");
      return { data: o?.type === "json" ? JSON.parse(t) : t, etag: h2.etag };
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
    }
  };
  return s;
};
var storNetlify = (opts) => {
  let asal;
  const dapat = async () => asal ||= (await import("@netlify/blobs")).getStore(opts);
  return {
    get: async (k, o) => (await dapat()).get(k, o),
    getWithMetadata: async (k, o) => (await dapat()).getWithMetadata(k, o),
    setJSON: async (k, v, o) => (await dapat()).setJSON(k, v, o),
    set: async (k, v, o) => (await dapat()).set(k, v, o),
    delete: async (k) => (await dapat()).delete(k)
  };
};
var getStore = (opts) => gunaFirestore() ? storFirestore(opts.name) : gunaRedis() ? storRedis(opts.name) : storNetlify(opts);

// netlify/lib/erph.mts
var ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "dzurri";
var RAHSIA = process.env.PESANAN_SECRET || `s1sten-pesanan::${ADMIN_PASSWORD}`;
var ERPH_CSV = process.env.ERPH_CSV_URL || "https://docs.google.com/spreadsheets/d/1QFdMcxy_vDHTJndCgRepmetFSO5d50j0mjWfonwf3BM/export?format=csv&gid=1195964566";
var HAYAT_TOKEN = 1e3 * 60 * 60 * 24 * 30;
var seragamNama = (n) => n.trim().toUpperCase().replace(/\s+/g, " ");
var MODERATOR = ["MOHD DZURRI BIN BACHOK", ...(process.env.MODERATOR_NAMA || "").split(",")].map(seragamNama).filter(Boolean);
var PENTADBIR_NAMA = (process.env.PENTADBIR_NAMA || "").split(",").map(seragamNama).filter(Boolean);
var enc = new TextEncoder();

// netlify/functions/pindah.mts
var ASAL = process.env.PELAYAN_LAMA || "https://sistendz.netlify.app";
var CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "content-type, x-admin-password" };
var json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...CORS, "content-type": "application/json", "cache-control": "no-store" } });
var pindah_default = async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const store = getStore({ name: "s1sten", consistency: "strong" });
  if (req.method === "GET") {
    const ada = async (k) => !!await store.get(k, { type: "json" }).catch(() => null);
    const luar = jenisStor() !== "netlify";
    return json({ stor: jenisStor(), data: luar ? { pesanan: await ada("pesanan"), takwim: await ada("takwim"), ikon: await ada("ikon-aplikasi"), pautan: await ada("pautan-pengguna"), sumber: await ada("sumber-data") } : null });
  }
  if (jenisStor() === "netlify") return json({ ralat: "Storan (Firebase) belum disambungkan pada projek ini." }, 400);
  const body = await req.json().catch(() => ({}));
  if (body.paksa && req.headers.get("x-admin-password") !== ADMIN_PASSWORD) return json({ ralat: "Kata laluan admin diperlukan untuk menulis ganti data." }, 401);
  const laporan = {};
  const ambil = async (p) => {
    const r = await fetch(`${ASAL}${p}`);
    if (!r.ok) throw new Error(`${p}: ${r.status}`);
    return r.json();
  };
  const salinFail = async (url) => {
    const k = String(url).split("/").pop() || "";
    if (!/^fail-(guru|murid|takwim)-\d+$/.test(k)) return;
    const r = await fetch(`${ASAL}/api/fail/${k}`);
    if (!r.ok) {
      laporan[k] = `gagal (${r.status})`;
      return;
    }
    const nama = decodeURIComponent(r.headers.get("x-nama-fail") || k);
    await store.set(k, await r.arrayBuffer(), { metadata: { nama, mime: r.headers.get("content-type") || "application/octet-stream" } });
    laporan[k] = "disalin";
  };
  const salin = async (label, kunci, p, ubah = (d) => d) => {
    try {
      if (!body.paksa && await store.get(kunci, { type: "json" })) {
        laporan[label] = "sudah ada (dilangkau)";
        return null;
      }
      const d = await ambil(p);
      await store.setJSON(kunci, ubah(d));
      laporan[label] = "disalin";
      return d;
    } catch (e) {
      laporan[label] = `gagal: ${e.message}`;
      return null;
    }
  };
  await salin("pesanan", "pesanan", "/api/pesanan", (d) => ({ pesanan: d.pesanan || [] }));
  const tk = await salin("takwim", "takwim", "/api/takwim");
  if (tk?.sumber?.jenis === "fail") await salinFail(tk.sumber.url);
  await salin("ikon", "ikon-aplikasi", "/api/ikon");
  await salin("pautan", "pautan-pengguna", "/api/user-links");
  const sd = await salin("sumber data", "sumber-data", "/api/sumber-data");
  if (sd) {
    for (const v of Object.values(sd)) if (v?.jenis === "fail") await salinFail(v.url);
  }
  try {
    const kb = await fetch(`${ASAL}/api/keberadaan`);
    if (kb.ok && (body.paksa || !await store.get("keberadaan-wa", { type: "json" }))) {
      await store.setJSON("keberadaan-wa", await kb.json());
      laporan.keberadaan = "disalin";
    }
  } catch {
  }
  return json({ ok: true, laporan });
};

// <stdin>
var h = (req) => {
  const params = {};
  return pindah_default(req, { params });
};
var GET = h;
var POST = h;
var PUT = h;
var PATCH = h;
var DELETE = h;
var OPTIONS = h;
export {
  DELETE,
  GET,
  OPTIONS,
  PATCH,
  POST,
  PUT
};
