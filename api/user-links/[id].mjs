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

// netlify/functions/pautan.mts
var CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-allow-headers": "content-type",
  "access-control-max-age": "86400"
};
var json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...CORS, "content-type": "application/json", "cache-control": "no-store" } });
var KUNCI = "pautan-pengguna";
var MAKS = 1e3;
var BIDANG = /* @__PURE__ */ new Set(["Pentadbiran", "Kurikulum", "HEM", "Kokurikulum", "Kesenian"]);
var bersih = (l) => {
  const title = String(l?.title || "").trim().slice(0, 200);
  let url = String(l?.url || "").trim().slice(0, 2e3);
  if (!title || !url) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`;
  if (!/^https?:\/\//i.test(url)) return null;
  return {
    id: String(l?.id || "").slice(0, 60) || `${Date.now()}`,
    title,
    url,
    instructions: String(l?.instructions || "").slice(0, 2e3),
    bidang: BIDANG.has(l?.bidang) ? l.bidang : "Pentadbiran",
    date: String(l?.date || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)).slice(0, 10)
  };
};
var ubah = async (store, fn) => {
  for (let cubaan = 0; cubaan < 12; cubaan++) {
    if (cubaan) await new Promise((r) => setTimeout(r, 25 + Math.random() * 60 * Math.min(cubaan, 5)));
    const ada = await store.getWithMetadata(KUNCI, { type: "json" });
    const semasa = Array.isArray(ada?.data) ? ada.data : [];
    const hasil = fn([...semasa]);
    if (hasil instanceof Response) return hasil;
    const tulis = ada?.etag ? await store.setJSON(KUNCI, hasil, { onlyIfMatch: ada.etag }) : await store.setJSON(KUNCI, hasil, { onlyIfNew: true });
    if (tulis.modified !== false) return json(hasil);
  }
  return json({ ralat: "Sistem sibuk, sila cuba lagi." }, 409);
};
var handler = async (req, ctx) => {
  const store = getStore({ name: "s1sten", consistency: "strong" });
  const id = ctx.params?.id || new URL(req.url).pathname.split("/api/user-links/")[1] || "";
  if (req.method === "GET") return json(await store.get(KUNCI, { type: "json" }) || []);
  if (req.method === "POST") {
    const l = bersih(await req.json().catch(() => null));
    if (!l) return json({ ralat: "Tajuk dan pautan (http/https) diperlukan." }, 400);
    return ubah(store, (s) => {
      const i = s.findIndex((x) => x.id === l.id);
      if (i >= 0) s[i] = l;
      else {
        if (s.length >= MAKS) return json({ ralat: `Had ${MAKS} pautan dicapai.` }, 413);
        s.push(l);
      }
      return s;
    });
  }
  if (req.method === "DELETE") {
    if (!id) return json({ ralat: "ID diperlukan." }, 400);
    return ubah(store, (s) => s.filter((x) => x.id !== decodeURIComponent(id)));
  }
  return json({ ralat: "Kaedah tidak dibenarkan" }, 405);
};
var pautan_default = async (req, ctx) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  try {
    return await handler(req, ctx);
  } catch (e) {
    return json({ ralat: `Ralat pelayan: ${e?.message || e}` }, 500);
  }
};

// <stdin>
var h = (req) => {
  const params = {};
  params["id"] = decodeURIComponent(new URL(req.url).pathname.split("/").filter(Boolean).pop() || "");
  return pautan_default(req, { params });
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
