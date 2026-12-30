// Ruang Pesanan Guru S1STEN.
//  GET  /api/pesanan                                  -> { pesanan: Benang[] }   (semua boleh baca)
//  POST /api/pesanan { aksi: "log-masuk", login }     -> { token, guru }          (Login ID eRPH)
//  POST /api/pesanan { aksi: "hantar", token, teks, balasKepada? }  -> { pesanan }
//  POST /api/pesanan { aksi: "padam", token?, id }    -> { pesanan }  (penulis sendiri, atau admin melalui x-admin-password)
// Nama penuh & gambar penulis SENTIASA diambil daripada pangkalan data eRPH di pelayan (bukan daripada pelayar).
import { getStore } from "@netlify/blobs";
import type { Config } from "@netlify/functions";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, x-admin-password",
  "access-control-max-age": "86400",
};
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "dzurri";
const RAHSIA = process.env.PESANAN_SECRET || `s1sten-pesanan::${ADMIN_PASSWORD}`;
const ERPH_CSV = process.env.ERPH_CSV_URL || "https://docs.google.com/spreadsheets/d/1QFdMcxy_vDHTJndCgRepmetFSO5d50j0mjWfonwf3BM/export?format=csv&gid=1195964566";
const MAKS_TEKS = 1000;
// Guru yang boleh memadam SEMUA pesanan (selain admin S1STEN). Dipadankan ikut nama penuh dalam eRPH.
// Boleh ditambah melalui pemboleh ubah persekitaran MODERATOR_NAMA (dipisahkan dengan koma).
const MODERATOR = ["MOHD DZURRI BIN BACHOK", ...(process.env.MODERATOR_NAMA || "").split(",")]
  .map((n) => n.trim().toUpperCase().replace(/\s+/g, " ")).filter(Boolean);
const isModerator = (nama: string) => MODERATOR.includes(nama.trim().toUpperCase().replace(/\s+/g, " "));
const MAKS_BENANG = 300;
const HAYAT_TOKEN = 1000 * 60 * 60 * 24 * 30; // 30 hari

type Penulis = { pid: string; nama: string; gambar: string; bidang: string };
type Mesej = Penulis & { id: string; teks: string; masa: string };
type Benang = Mesej & { balasan: Mesej[] };

const json = (d: unknown, status = 200) =>
  new Response(JSON.stringify(d), { status, headers: { ...CORS, "content-type": "application/json", "cache-control": "no-store" } });

// ---------- kripto ----------
const enc = new TextEncoder();
const b64url = (b: ArrayBuffer | Uint8Array) =>
  Buffer.from(b instanceof Uint8Array ? b : new Uint8Array(b)).toString("base64url");
const kunciHmac = () => crypto.subtle.importKey("raw", enc.encode(RAHSIA), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
const tandatangan = async (s: string) => b64url(await crypto.subtle.sign("HMAC", await kunciHmac(), enc.encode(s)));
const pidDari = async (login: string) => (await tandatangan(`pid:${login.toLowerCase()}`)).slice(0, 16);

const buatToken = async (login: string, pid: string) => {
  const muatan = b64url(enc.encode(JSON.stringify({ l: login, p: pid, e: Date.now() + HAYAT_TOKEN })));
  return `${muatan}.${await tandatangan(muatan)}`;
};
const semakToken = async (token: string): Promise<{ l: string; p: string } | null> => {
  const [muatan, ttd] = String(token || "").split(".");
  if (!muatan || !ttd || (await tandatangan(muatan)) !== ttd) return null;
  try {
    const d = JSON.parse(Buffer.from(muatan, "base64url").toString("utf8"));
    return d.e > Date.now() ? d : null;
  } catch {
    return null;
  }
};

// ---------- pangkalan data eRPH ----------
const huraiCsv = (t: string): string[][] => {
  const baris: string[][] = [];
  let r: string[] = [], c = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"' && t[i + 1] === '"') { c += '"'; i++; }
      else if (ch === '"') q = false;
      else c += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { r.push(c); c = ""; }
    else if (ch === "\n") { r.push(c); baris.push(r); r = []; c = ""; }
    else if (ch !== "\r") c += ch;
  }
  if (c || r.length) { r.push(c); baris.push(r); }
  return baris;
};

const cariGuru = async (login: string) => {
  const r = await fetch(`${ERPH_CSV}&t=${Date.now()}`);
  if (!r.ok) throw new Error("Pangkalan data eRPH tidak dapat dibaca.");
  const g = huraiCsv(await r.text());
  const hi = g.findIndex((row) => row.some((c) => /^login$/i.test(c.trim())));
  if (hi < 0) throw new Error("Lajur LOGIN tidak dijumpai dalam pangkalan data eRPH.");
  const h = g[hi].map((c) => c.trim().toLowerCase());
  const iL = h.indexOf("login");
  const iN = h.findIndex((x) => x === "nama guru" || x === "nama");
  const iG = h.findIndex((x) => /gambar|foto/.test(x));
  const iB = h.findIndex((x) => /bidang|jawatan/.test(x));
  // Seragamkan input (telefon kadang-kadang menambah ruang, huruf besar, aksara tersembunyi atau
  // menukar aksara biasa kepada aksara "pintar"): buang semua ruang & aksara tak nampak, huruf kecil.
  const seragam = (v: string) => (v || "").normalize("NFKC").replace(/[\s\u200B-\u200D\u2060\uFEFF]/g, "")
    .replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').toLowerCase();
  const iE = h.findIndex((x) => /^e-?mel$|^email$/.test(x));
  const sasar = seragam(login);
  const ada = (row: string[]) => !!(row[iN] || "").trim();
  const baris = g.slice(hi + 1);
  // 1) padan Login ID; 2) jika tiada, padan e-mel (cth. g-xxxx@moe-dl.edu.my)
  const row = baris.find((r) => ada(r) && seragam(r[iL]) === sasar)
    || (sasar.includes("@") && iE >= 0 ? baris.find((r) => ada(r) && seragam(r[iE]) === sasar) : undefined);
  if (!row) return null;
  return { login: (row[iL] || "").trim(), nama: row[iN].trim(), gambar: iG >= 0 ? (row[iG] || "").trim() : "", bidang: iB >= 0 ? (row[iB] || "").trim() : "" };
};

// maklumat guru yang boleh dipaparkan (Login ID TIDAK disertakan)
const awam = (g: { nama: string; gambar: string; bidang: string }) => ({ nama: g.nama, gambar: g.gambar, bidang: g.bidang });

// ---------- simpanan ----------
const KUNCI = "pesanan";
const ubah = async (store: ReturnType<typeof getStore>, fn: (s: Benang[]) => Benang[] | Response) => {
  for (let cubaan = 0; cubaan < 5; cubaan++) {
    const ada = await store.getWithMetadata(KUNCI, { type: "json" });
    const semasa: Benang[] = ((ada?.data as any)?.pesanan as Benang[]) || [];
    const hasil = fn(structuredClone(semasa));
    if (hasil instanceof Response) return hasil;
    const tulis = ada?.etag
      ? await store.setJSON(KUNCI, { pesanan: hasil }, { onlyIfMatch: ada.etag })
      : await store.setJSON(KUNCI, { pesanan: hasil }, { onlyIfNew: true });
    if (tulis.modified !== false) return json({ pesanan: hasil });
  }
  return json({ ralat: "Sistem sibuk, sila cuba lagi." }, 409);
};

const handler = async (req: Request) => {
  const store = getStore({ name: "s1sten", consistency: "strong" });
  if (req.method === "GET") {
    const d: any = await store.get(KUNCI, { type: "json" });
    return json({ pesanan: d?.pesanan || [] });
  }
  if (req.method !== "POST") return json({ ralat: "Kaedah tidak dibenarkan" }, 405);
  const body: any = await req.json().catch(() => ({}));

  if (body.aksi === "log-masuk") {
    let login = String(body.login || "").trim();
    if (!login || login.length > 60) return json({ ralat: "Sila masukkan Login ID eRPH." }, 400);
    const guru = await cariGuru(login);
    if (!guru) return json({ ralat: "Login ID tidak dijumpai dalam sistem eRPH. Pastikan ia sama seperti Login ID yang digunakan untuk masuk eRPH (cth. seni02), atau cuba guna e-mel yang didaftarkan dalam eRPH." }, 401);
    const pid = await pidDari(guru.login);
    login = guru.login;
    return json({ token: await buatToken(login, pid), guru: { ...awam(guru), pid, moderator: isModerator(guru.nama) } });
  }

  // semak sesi sedia ada & kemas kini maklumat guru (nama, gambar, status moderator)
  if (body.aksi === "sesi") {
    const t = await semakToken(body.token);
    if (!t) return json({ ralat: "Sesi tamat. Sila log masuk semula." }, 401);
    const guru = await cariGuru(t.l);
    if (!guru) return json({ ralat: "Akaun anda tiada lagi dalam sistem eRPH." }, 401);
    return json({ guru: { ...awam(guru), pid: t.p, moderator: isModerator(guru.nama) } });
  }

  if (body.aksi === "hantar") {
    const t = await semakToken(body.token);
    if (!t) return json({ ralat: "Sesi tamat. Sila log masuk semula." }, 401);
    const teks = String(body.teks || "").replace(/\r/g, "").trim();
    if (!teks) return json({ ralat: "Pesanan kosong." }, 400);
    if (teks.length > MAKS_TEKS) return json({ ralat: `Pesanan terlalu panjang (maks ${MAKS_TEKS} aksara).` }, 400);
    // pastikan guru masih berdaftar dalam eRPH & ambil nama/gambar terkini
    const guru = await cariGuru(t.l);
    if (!guru) return json({ ralat: "Akaun anda tiada lagi dalam sistem eRPH." }, 403);
    const m: Mesej = { id: crypto.randomUUID(), pid: t.p, ...awam(guru), teks, masa: new Date().toISOString() };
    return ubah(store, (s) => {
      // had kadar: maks 6 mesej seminit bagi setiap guru
      const seminit = Date.now() - 60000;
      const baru = [...s, ...s.flatMap((b) => b.balasan)].filter((x) => x.pid === t.p && Date.parse(x.masa) > seminit).length;
      if (baru >= 6) return json({ ralat: "Terlalu banyak pesanan dalam masa singkat. Cuba sebentar lagi." }, 429);
      if (body.balasKepada) {
        const b = s.find((x) => x.id === body.balasKepada);
        if (!b) return json({ ralat: "Pesanan asal telah dipadam." }, 404);
        b.balasan.push(m);
        // naikkan benang yang ada balasan baharu ke atas
        return [b, ...s.filter((x) => x.id !== b.id)];
      }
      return [{ ...m, balasan: [] }, ...s].slice(0, MAKS_BENANG);
    });
  }

  if (body.aksi === "padam") {
    let admin = req.headers.get("x-admin-password") === ADMIN_PASSWORD;
    const t = admin ? null : await semakToken(body.token);
    if (!admin && !t) return json({ ralat: "Tiada kebenaran." }, 401);
    // moderator (cth. Cikgu Mohd Dzurri) boleh memadam semua pesanan
    if (!admin && t) {
      const g = await cariGuru(t.l);
      if (g && isModerator(g.nama)) admin = true;
    }
    const id = String(body.id || "");
    return ubah(store, (s) => {
      const boleh = (m: Mesej) => admin || m.pid === t!.p;
      const b = s.find((x) => x.id === id);
      if (b) {
        if (!boleh(b)) return json({ ralat: "Anda hanya boleh memadam pesanan sendiri." }, 403);
        return s.filter((x) => x.id !== id);
      }
      for (const x of s) {
        const r = x.balasan.find((y) => y.id === id);
        if (r) {
          if (!boleh(r)) return json({ ralat: "Anda hanya boleh memadam pesanan sendiri." }, 403);
          x.balasan = x.balasan.filter((y) => y.id !== id);
          return s;
        }
      }
      return json({ ralat: "Pesanan tidak dijumpai." }, 404);
    });
  }
  return json({ ralat: "Aksi tidak dikenali." }, 400);
};

export default async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  try {
    return await handler(req);
  } catch (e: any) {
    return json({ ralat: `Ralat pelayan: ${e?.message || e}` }, 500);
  }
};

export const config: Config = { path: "/api/pesanan" };
