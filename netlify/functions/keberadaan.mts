// Keberadaan guru dari group WhatsApp (ditampal oleh pentadbir / admin / penyelaras keberadaan).
//  GET  /api/keberadaan                         -> { hari: { [YYYY-MM-DD]: Snapshot }, alias, penyelaras }
//  POST /api/keberadaan { aksi: "semak" }       -> { boleh, nama }
//  POST /api/keberadaan { aksi: "simpan", tarikh, rekod[], alias? }   -> simpan senarai lengkap bagi tarikh itu
//  POST /api/keberadaan { aksi: "padam-hari", tarikh }
//  POST /api/keberadaan { aksi: "penyelaras", senarai[] }   (admin / pentadbir sahaja)
// Kebenaran: x-admin-password, ATAU x-token-guru (pentadbir / moderator / penyelaras keberadaan).
import { getStore } from "../lib/stor.mts";
import type { Config } from "@netlify/functions";
import { ADMIN_PASSWORD, guruDariToken, isPentadbir } from "../lib/erph.mts";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, x-admin-password, x-token-guru",
  "access-control-max-age": "86400",
};
const json = (d: unknown, status = 200) =>
  new Response(JSON.stringify(d), { status, headers: { ...CORS, "content-type": "application/json", "cache-control": "no-store" } });
// GET boleh dicache sebentar di CDN Vercel (kurangkan bacaan storan bila ramai pengguna serentak)
const jsonCache = (d: unknown) =>
  new Response(JSON.stringify(d), { headers: { ...CORS, "content-type": "application/json", "cache-control": "no-store", "vercel-cdn-cache-control": "max-age=20" } });

const KUNCI = "keberadaan-wa";
const SIMPAN_HARI = 800; // simpan senarai ~2 tahun (untuk analisis tahunan)
const seragam = (n: string) => String(n || "").trim().toUpperCase().replace(/\s+/g, " ");
const tarikhSah = (t: unknown) => typeof t === "string" && /^\d{4}-\d{2}-\d{2}$/.test(t);
const JENIS = new Set(["Tiada", "Keluar", "Lewat"]);

type Rekod = { nama: string; namaAsal: string; kategori: string; jenis: string; sebab: string; tarikhMula: string; tarikhTamat: string; masa: string };
type Data = { hari: Record<string, { rekod: Rekod[]; oleh: string; masa: string }>; alias: Record<string, string>; penyelaras: string[] };

const bersih = (r: any, tarikh: string): Rekod | null => {
  const namaAsal = String(r?.namaAsal || r?.nama || "").trim().slice(0, 80);
  if (!namaAsal) return null;
  const mula = tarikhSah(r?.tarikhMula) ? r.tarikhMula : tarikh;
  const tamat = tarikhSah(r?.tarikhTamat) && r.tarikhTamat >= mula ? r.tarikhTamat : mula;
  return {
    nama: String(r?.nama || "").trim().slice(0, 120),
    namaAsal,
    kategori: r?.kategori === "JURULATIH" ? "JURULATIH" : "GURU",
    jenis: JENIS.has(r?.jenis) ? r.jenis : "Tiada",
    sebab: String(r?.sebab || "").trim().slice(0, 300),
    tarikhMula: mula,
    tarikhTamat: tamat,
    masa: String(r?.masa || "").trim().slice(0, 60),
  };
};

const baca = async (store: ReturnType<typeof getStore>) => {
  const ada = await store.getWithMetadata(KUNCI, { type: "json" });
  const d = (ada?.data as Data) || ({} as Data);
  return { etag: ada?.etag, data: { hari: d.hari || {}, alias: d.alias || {}, penyelaras: d.penyelaras || [] } as Data };
};
const ubah = async (store: ReturnType<typeof getStore>, fn: (d: Data) => Data | Response) => {
  for (let c = 0; c < 12; c++) {
    if (c) await new Promise((r) => setTimeout(r, 25 + Math.random() * 60 * Math.min(c, 5))); // tunggu sebentar sebelum cuba semula
    const { etag, data } = await baca(store);
    const hasil = fn(structuredClone(data));
    if (hasil instanceof Response) return hasil;
    const tulis = etag ? await store.setJSON(KUNCI, hasil, { onlyIfMatch: etag }) : await store.setJSON(KUNCI, hasil, { onlyIfNew: true });
    if (tulis.modified !== false) return json(hasil);
  }
  return json({ ralat: "Sistem sibuk, sila cuba lagi." }, 409);
};

const handler = async (req: Request) => {
  const store = getStore({ name: "s1sten", consistency: "strong" });
  if (req.method === "GET") return jsonCache((await baca(store)).data);
  if (req.method !== "POST") return json({ ralat: "Kaedah tidak dibenarkan" }, 405);
  const body: any = await req.json().catch(() => ({}));

  // ----- kebenaran -----
  let oleh = "", pentadbir = false;
  if (req.headers.get("x-admin-password") === ADMIN_PASSWORD) { oleh = "Admin"; pentadbir = true; }
  else if (req.headers.get("x-token-guru")) {
    const g = await guruDariToken(req.headers.get("x-token-guru") || "");
    if (!g) return json({ ralat: "Sesi tamat. Sila log masuk semula." }, 401);
    pentadbir = isPentadbir(g);
    const senarai = (await baca(store)).data.penyelaras.map(seragam);
    const tambahan = (process.env.PENYELARAS_KEBERADAAN || "").split(",").map(seragam).filter(Boolean);
    if (!pentadbir && !senarai.includes(seragam(g.nama)) && !tambahan.includes(seragam(g.nama)))
      return json({ ralat: "Hanya pentadbir, admin dan penyelaras keberadaan boleh mengemas kini keberadaan." }, 403);
    oleh = g.nama;
  }
  if (!oleh) return json({ ralat: req.headers.get("x-admin-password") ? "Kata laluan admin tidak sah" : "Sila log masuk dahulu." }, 401);

  if (body.aksi === "semak") return json({ boleh: true, nama: oleh, pentadbir });

  if (body.aksi === "simpan") {
    if (!tarikhSah(body.tarikh)) return json({ ralat: "Tarikh tidak sah." }, 400);
    if (!Array.isArray(body.rekod) || body.rekod.length > 300) return json({ ralat: "Senarai rekod tidak sah." }, 400);
    const rekod = body.rekod.map((r: any) => bersih(r, body.tarikh)).filter(Boolean) as Rekod[];
    return ubah(store, (d) => {
      d.hari[body.tarikh] = { rekod, oleh, masa: new Date().toISOString() };
      // nama panggilan yang telah disahkan -> diingat untuk tampalan seterusnya
      for (const [k, v] of Object.entries(body.alias || {})) {
        const kk = String(k).trim().toLowerCase().slice(0, 60);
        if (kk && typeof v === "string" && v.trim()) d.alias[kk] = v.trim().slice(0, 120);
      }
      const simpan = Object.keys(d.hari).sort().slice(-SIMPAN_HARI);
      d.hari = Object.fromEntries(simpan.map((k) => [k, d.hari[k]]));
      return d;
    });
  }

  if (body.aksi === "padam-hari") {
    if (!tarikhSah(body.tarikh)) return json({ ralat: "Tarikh tidak sah." }, 400);
    return ubah(store, (d) => { delete d.hari[body.tarikh]; return d; });
  }

  if (body.aksi === "penyelaras") {
    if (!pentadbir) return json({ ralat: "Hanya admin dan pentadbir boleh menetapkan penyelaras keberadaan." }, 403);
    const senarai = (Array.isArray(body.senarai) ? body.senarai : []).map((n: any) => String(n).trim()).filter(Boolean).slice(0, 30);
    return ubah(store, (d) => { d.penyelaras = senarai; return d; });
  }
  return json({ ralat: "Aksi tidak dikenali." }, 400);
};

export default async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  try { return await handler(req); }
  catch (e: any) { return json({ ralat: `Ralat pelayan: ${e?.message || e}` }, 500); }
};

export const config: Config = { path: "/api/keberadaan" };
