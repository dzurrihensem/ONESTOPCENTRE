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

// netlify/lib/erph.mts
var ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "dzurri";
var RAHSIA = process.env.PESANAN_SECRET || `s1sten-pesanan::${ADMIN_PASSWORD}`;
var ERPH_CSV = process.env.ERPH_CSV_URL || "https://docs.google.com/spreadsheets/d/1QFdMcxy_vDHTJndCgRepmetFSO5d50j0mjWfonwf3BM/export?format=csv&gid=1195964566";
var HAYAT_TOKEN = 1e3 * 60 * 60 * 24 * 30;
var seragamNama = (n) => n.trim().toUpperCase().replace(/\s+/g, " ");
var MODERATOR = ["MOHD DZURRI BIN BACHOK", ...(process.env.MODERATOR_NAMA || "").split(",")].map(seragamNama).filter(Boolean);
var PENTADBIR_NAMA = (process.env.PENTADBIR_NAMA || "").split(",").map(seragamNama).filter(Boolean);
var enc = new TextEncoder();

// netlify/functions/tutorial.mts
var CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, x-admin-password",
  "access-control-max-age": "86400"
};
var json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...CORS, "content-type": "application/json", "cache-control": "no-store" } });
var KUNCI = "tutorial-video";
var KUNCI_STAT = "tutorial-statistik";
var MAKS = 300;
var MAKS_SUKA = 3e3;
var videoDari = (url) => {
  const u = url.trim();
  let m = u.match(/drive\.google\.com\/(?:file\/d\/|uc\?(?:[^#]*&)?id=|open\?(?:[^#]*&)?id=)([\w-]{10,})/i) || u.match(/docs\.google\.com\/[^?#]*\/d\/([\w-]{10,})/i);
  if (m) return { jenis: "drive", id: m[1] };
  m = u.match(/(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/i);
  if (m) return { jenis: "youtube", id: m[1] };
  return null;
};
var bersih = (a) => {
  const tajuk = String(a?.tajuk || "").trim().slice(0, 120);
  const aplikasi = String(a?.aplikasi || "").trim().slice(0, 80) || "S1STEN";
  let url = String(a?.url || "").trim().slice(0, 2e3);
  const keterangan = String(a?.keterangan || "").trim().slice(0, 500);
  if (!tajuk) return "Tajuk tutorial diperlukan.";
  if (url && !/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`;
  if (!videoDari(url)) return "Pautan video tidak dikenali. Guna pautan Google Drive (\u2026/file/d/\u2026) atau YouTube.";
  return { id: String(a?.id || "").slice(0, 60) || `tut-${Date.now().toString(36)}`, tajuk, aplikasi, url, keterangan, dikemaskini: (/* @__PURE__ */ new Date()).toISOString() };
};
var ubahKunci = async (store, kunci, asal, fn) => {
  for (let c = 0; c < 12; c++) {
    if (c) await new Promise((r) => setTimeout(r, 25 + Math.random() * 60 * Math.min(c, 5)));
    const ada = await store.getWithMetadata(kunci, { type: "json" });
    const semasa = ada?.data ?? asal();
    const hasil = fn(structuredClone(semasa));
    if (hasil instanceof Response) return hasil;
    const tulis = ada?.etag ? await store.setJSON(kunci, hasil, { onlyIfMatch: ada.etag }) : await store.setJSON(kunci, hasil, { onlyIfNew: true });
    if (tulis.modified !== false) return hasil;
  }
  return json({ ralat: "Sistem sibuk, sila cuba lagi." }, 409);
};
var statKosong = () => ({ suka: {}, tonton: {} });
var kiraSuka = (s) => Object.fromEntries(Object.entries(s.suka || {}).map(([k, v]) => [k, v.length]));
var handler = async (req) => {
  const store = getStore({ name: "s1sten", consistency: "strong" });
  if (req.method === "GET") {
    const peranti = new URL(req.url).searchParams.get("peranti") || "";
    const [senarai, stat] = await Promise.all([store.get(KUNCI, { type: "json" }), store.get(KUNCI_STAT, { type: "json" })]);
    const s = { ...statKosong(), ...stat || {} };
    return json({
      tutorial: senarai || [],
      suka: kiraSuka(s),
      tonton: s.tonton || {},
      disukai: peranti ? Object.keys(s.suka).filter((k) => s.suka[k].includes(peranti)) : []
    });
  }
  if (req.method !== "POST") return json({ ralat: "Kaedah tidak dibenarkan" }, 405);
  const body = await req.json().catch(() => ({}));
  if (body.aksi === "suka" || body.aksi === "tonton") {
    const id = String(body.id || "").slice(0, 60);
    const senarai = await store.get(KUNCI, { type: "json" }) || [];
    if (!senarai.some((t) => t.id === id)) return json({ ralat: "Tutorial tidak dijumpai." }, 404);
    if (body.aksi === "tonton") {
      const h3 = await ubahKunci(store, KUNCI_STAT, statKosong, (s) => {
        s.tonton = s.tonton || {};
        s.tonton[id] = (s.tonton[id] || 0) + 1;
        return s;
      });
      if (h3 instanceof Response) return h3;
      return json({ tonton: h3.tonton[id] });
    }
    const peranti = String(body.peranti || "").replace(/[^\w-]/g, "").slice(0, 64);
    if (peranti.length < 8) return json({ ralat: "Peranti tidak sah." }, 400);
    const suka = body.suka !== false;
    const h2 = await ubahKunci(store, KUNCI_STAT, statKosong, (s) => {
      s.suka = s.suka || {};
      const l = new Set(s.suka[id] || []);
      if (suka) {
        if (l.size >= MAKS_SUKA) return s;
        l.add(peranti);
      } else l.delete(peranti);
      s.suka[id] = [...l];
      return s;
    });
    if (h2 instanceof Response) return h2;
    return json({ suka: h2.suka[id]?.length || 0, disukai: !!h2.suka[id]?.includes(peranti) });
  }
  if (req.headers.get("x-admin-password") !== ADMIN_PASSWORD) return json({ ralat: "Kata laluan admin tidak sah" }, 401);
  if (body.aksi === "simpan") {
    const a = bersih(body.tutorial);
    if (typeof a === "string") return json({ ralat: a }, 400);
    const h2 = await ubahKunci(store, KUNCI, () => [], (s) => {
      const i = s.findIndex((x) => x.id === a.id);
      if (i >= 0) s[i] = a;
      else {
        if (s.length >= MAKS) return json({ ralat: `Had ${MAKS} tutorial dicapai.` }, 413);
        s.unshift(a);
      }
      return s;
    });
    return h2 instanceof Response ? h2 : json(h2);
  }
  if (body.aksi === "padam") {
    const id = String(body.id || "");
    const h2 = await ubahKunci(store, KUNCI, () => [], (s) => s.filter((x) => x.id !== id));
    if (h2 instanceof Response) return h2;
    await ubahKunci(store, KUNCI_STAT, statKosong, (s) => {
      delete s.suka?.[id];
      delete s.tonton?.[id];
      return s;
    });
    return json(h2);
  }
  return json({ ralat: "Aksi tidak dikenali." }, 400);
};
var tutorial_default = async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  try {
    return await handler(req);
  } catch (e) {
    return json({ ralat: `Ralat pelayan: ${e?.message || e}` }, 500);
  }
};

// <stdin>
var h = (req) => {
  const params = {};
  return tutorial_default(req, { params });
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
