// Ruang Pesanan Guru S1STEN.
//  GET  /api/pesanan                                  -> { pesanan: Benang[] }   (semua boleh baca)
//  POST /api/pesanan { aksi: "log-masuk", login }     -> { token, guru }          (Login ID eRPH)
//  POST /api/pesanan { aksi: "hantar", token, teks, balasKepada? }  -> { pesanan }
//  POST /api/pesanan { aksi: "padam", token?, id }    -> { pesanan }  (penulis sendiri, atau admin melalui x-admin-password)
// Nama penuh & gambar penulis SENTIASA diambil daripada pangkalan data eRPH di pelayan (bukan daripada pelayar).
import { getStore } from "../lib/stor.mts";
import type { Config } from "@netlify/functions";
import { ADMIN_PASSWORD, isModerator, isPentadbir, pidDari, buatToken, semakToken, cariGuru, awam } from "../lib/erph.mts";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, x-admin-password",
  "access-control-max-age": "86400",
};
const MAKS_TEKS = 1000;
const MAKS_BENANG = 300;

type Penulis = { pid: string; nama: string; gambar: string; bidang: string };
type Mesej = Penulis & { id: string; teks: string; masa: string };
type Benang = Mesej & { balasan: Mesej[] };

const json = (d: unknown, status = 200) =>
  new Response(JSON.stringify(d), { status, headers: { ...CORS, "content-type": "application/json", "cache-control": "no-store" } });
// GET boleh dicache sebentar di CDN Vercel (kurangkan bacaan storan bila ramai pengguna serentak)
const jsonCache = (d: unknown) =>
  new Response(JSON.stringify(d), { headers: { ...CORS, "content-type": "application/json", "cache-control": "no-store", "vercel-cdn-cache-control": "max-age=5" } });


// ---------- simpanan ----------
const KUNCI = "pesanan";
const ubah = async (store: ReturnType<typeof getStore>, fn: (s: Benang[]) => Benang[] | Response) => {
  for (let cubaan = 0; cubaan < 12; cubaan++) {
    if (cubaan) await new Promise((r) => setTimeout(r, 25 + Math.random() * 60 * Math.min(cubaan, 5))); // tunggu sebentar sebelum cuba semula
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
    return jsonCache({ pesanan: d?.pesanan || [] });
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
    return json({ token: await buatToken(login, pid), guru: { ...awam(guru), pid, moderator: isModerator(guru.nama), pentadbir: isPentadbir(guru) } });
  }

  // semak sesi sedia ada & kemas kini maklumat guru (nama, gambar, status moderator)
  if (body.aksi === "sesi") {
    const t = await semakToken(body.token);
    if (!t) return json({ ralat: "Sesi tamat. Sila log masuk semula." }, 401);
    const guru = await cariGuru(t.l);
    if (!guru) return json({ ralat: "Akaun anda tiada lagi dalam sistem eRPH." }, 401);
    return json({ guru: { ...awam(guru), pid: t.p, moderator: isModerator(guru.nama), pentadbir: isPentadbir(guru) } });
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
