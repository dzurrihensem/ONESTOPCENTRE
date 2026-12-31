// Pindahkan data dari pelayan Netlify lama ke storan semasa (Firebase / Redis di Vercel). Hanya mengisi data yang belum ada; tulis ganti perlukan admin.
//  GET  /api/pindah                      -> status storan
//  POST /api/pindah  { paksa?: boolean (perlu x-admin-password) }  -> salin pesanan, takwim, ikon, pautan, sumber data & fail
import type { Config } from "@netlify/functions";
import { getStore, jenisStor } from "../lib/stor.mts";
import { ADMIN_PASSWORD } from "../lib/erph.mts";

const ASAL = process.env.PELAYAN_LAMA || "https://sistendz.netlify.app";
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "content-type, x-admin-password" };
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...CORS, "content-type": "application/json", "cache-control": "no-store" } });

export default async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const store = getStore({ name: "s1sten", consistency: "strong" });
  if (req.method === "GET") {
    const ada = async (k: string) => !!(await store.get(k, { type: "json" }).catch(() => null));
    const luar = jenisStor() !== "netlify";
    return json({ stor: jenisStor(), data: luar ? { pesanan: await ada("pesanan"), takwim: await ada("takwim"), ikon: await ada("ikon-aplikasi"), pautan: await ada("pautan-pengguna"), sumber: await ada("sumber-data") } : null });
  }
  if (jenisStor() === "netlify") return json({ ralat: "Storan (Firebase) belum disambungkan pada projek ini." }, 400);
  const body: any = await req.json().catch(() => ({}));
  // tanpa kata laluan: hanya mengisi data yang BELUM ada (tidak menulis ganti). Tulis ganti (paksa) perlukan admin.
  if (body.paksa && req.headers.get("x-admin-password") !== ADMIN_PASSWORD) return json({ ralat: "Kata laluan admin diperlukan untuk menulis ganti data." }, 401);
  const laporan: Record<string, string> = {};

  const ambil = async (p: string) => { const r = await fetch(`${ASAL}${p}`); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); };
  const salinFail = async (url: string) => {
    const k = String(url).split("/").pop() || "";
    if (!/^fail-(guru|murid|takwim)-\d+$/.test(k)) return;
    const r = await fetch(`${ASAL}/api/fail/${k}`);
    if (!r.ok) { laporan[k] = `gagal (${r.status})`; return; }
    const nama = decodeURIComponent(r.headers.get("x-nama-fail") || k);
    await store.set(k, await r.arrayBuffer(), { metadata: { nama, mime: r.headers.get("content-type") || "application/octet-stream" } });
    laporan[k] = "disalin";
  };
  const salin = async (label: string, kunci: string, p: string, ubah = (d: any) => d) => {
    try {
      if (!body.paksa && (await store.get(kunci, { type: "json" }))) { laporan[label] = "sudah ada (dilangkau)"; return null; }
      const d = await ambil(p);
      await store.setJSON(kunci, ubah(d));
      laporan[label] = "disalin";
      return d;
    } catch (e: any) { laporan[label] = `gagal: ${e.message}`; return null; }
  };

  await salin("pesanan", "pesanan", "/api/pesanan", (d) => ({ pesanan: d.pesanan || [] }));
  const tk = await salin("takwim", "takwim", "/api/takwim");
  if (tk?.sumber?.jenis === "fail") await salinFail(tk.sumber.url);
  await salin("ikon", "ikon-aplikasi", "/api/ikon");
  await salin("pautan", "pautan-pengguna", "/api/user-links");
  const sd = await salin("sumber data", "sumber-data", "/api/sumber-data");
  if (sd) for (const v of Object.values(sd) as any[]) if (v?.jenis === "fail") await salinFail(v.url);
  try {
    const kb = await fetch(`${ASAL}/api/keberadaan`);
    if (kb.ok && (body.paksa || !(await store.get("keberadaan-wa", { type: "json" })))) { await store.setJSON("keberadaan-wa", await kb.json()); laporan.keberadaan = "disalin"; }
  } catch { /* belum wujud di pelayan lama */ }
  return json({ ok: true, laporan });
};

export const config: Config = { path: "/api/pindah" };
