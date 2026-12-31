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
var getStore = (opts) => gunaRedis() ? storRedis(opts.name) : storNetlify(opts);

// netlify/functions/sumber-data.mts
var CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, x-admin-password",
  "access-control-expose-headers": "x-nama-fail, content-disposition",
  "access-control-max-age": "86400"
};
var ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "dzurri";
var MAX_BYTES = 4 * 1024 * 1024;
var json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { ...CORS, "content-type": "application/json", "cache-control": "no-store" }
});
var teka = (nama, url) => {
  const s = (nama || url).toLowerCase();
  if (s.includes("docs.google.com/spreadsheets")) return "gsheet";
  if (s.includes("docs.google.com/document")) return "docx";
  if (/\.(xlsx|xls)(\?|$)/.test(s)) return "xlsx";
  if (/\.csv(\?|$)/.test(s)) return "csv";
  if (/\.pdf(\?|$)/.test(s)) return "pdf";
  if (/\.docx?(\?|$)/.test(s)) return "docx";
  return "auto";
};
var handler = async (req) => {
  const store = getStore({ name: "s1sten", consistency: "strong" });
  if (req.method === "GET") {
    const cfg2 = await store.get("sumber-data", { type: "json" }) || {};
    return json(cfg2);
  }
  if (req.method !== "POST") return json({ ralat: "Kaedah tidak dibenarkan" }, 405);
  if (req.headers.get("x-admin-password") !== ADMIN_PASSWORD) {
    return json({ ralat: "Kata laluan admin tidak sah" }, 401);
  }
  let body;
  try {
    body = await req.json();
  } catch {
    return json({ ralat: "Data tidak sah" }, 400);
  }
  const jenis = body?.jenis;
  if (jenis !== "guru" && jenis !== "murid") return json({ ralat: "Jenis mesti 'guru' atau 'murid'" }, 400);
  const cfg = await store.get("sumber-data", { type: "json" }) || {};
  if (body.padam) {
    delete cfg[jenis];
  } else if (body.fail?.base64) {
    const bytes = Uint8Array.from(atob(body.fail.base64), (c) => c.charCodeAt(0));
    if (bytes.byteLength > MAX_BYTES) return json({ ralat: "Fail melebihi 4MB" }, 413);
    const kunci = `fail-${jenis}-${Date.now()}`;
    await store.set(kunci, bytes.buffer, {
      metadata: { nama: body.fail.nama || kunci, mime: body.fail.jenisMime || "application/octet-stream" }
    });
    const lama = cfg[jenis];
    if (lama?.jenis === "fail") {
      const k = lama.url.split("/").pop();
      if (k) await store.delete(k).catch(() => {
      });
    }
    cfg[jenis] = {
      jenis: "fail",
      url: `/api/fail/${kunci}`,
      namaFail: body.fail.nama,
      format: teka(body.fail.nama || "", ""),
      dikemaskini: (/* @__PURE__ */ new Date()).toISOString()
    };
  } else if (typeof body.url === "string" && /^https:\/\//i.test(body.url.trim())) {
    const url = body.url.trim();
    cfg[jenis] = { jenis: "pautan", url, format: teka("", url), dikemaskini: (/* @__PURE__ */ new Date()).toISOString() };
  } else {
    return json({ ralat: "Sila beri pautan https:// atau fail" }, 400);
  }
  await store.setJSON("sumber-data", cfg);
  return json(cfg);
};
var sumber_data_default = async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  try {
    return await handler(req);
  } catch (e) {
    console.error("sumber-data:", e);
    return json({ ralat: `Ralat pelayan: ${e?.message || e}` }, 500);
  }
};

// <stdin>
var h = (req) => {
  const params = {};
  return sumber_data_default(req, { params });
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
