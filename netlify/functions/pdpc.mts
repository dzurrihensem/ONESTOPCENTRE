// Aplikasi PdPC secara digital: aplikasi pembelajaran yang dibina guru untuk murid SSeMJ.
//  GET  /api/pdpc                                            -> Aplikasi[]
//  POST /api/pdpc { aksi: "simpan", aplikasi: {id?, nama, url, ikon} }   (x-admin-password)
//  POST /api/pdpc { aksi: "padam", id }                                   (x-admin-password)
//  POST /api/pdpc { aksi: "susun", ids: string[] }                        (x-admin-password)
import { getStore } from "../lib/stor.mts";
import type { Config } from "@netlify/functions";
import { ADMIN_PASSWORD } from "../lib/erph.mts";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, x-admin-password",
  "access-control-max-age": "86400",
};
const json = (d: unknown, status = 200) =>
  new Response(JSON.stringify(d), { status, headers: { ...CORS, "content-type": "application/json", "cache-control": "no-store" } });

const KUNCI = "aplikasi-pdpc";
const MAKS = 200;
const MAKS_IKON = 300 * 1024;
type Aplikasi = { id: string; nama: string; url: string; ikon: string; dikemaskini: string };

const bersih = (a: any): Aplikasi | string => {
  const nama = String(a?.nama || "").trim().slice(0, 80);
  let url = String(a?.url || "").trim().slice(0, 2000);
  const ikon = String(a?.ikon || "");
  if (!nama) return "Nama aplikasi diperlukan.";
  if (url && !/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`;
  if (!/^https?:\/\/[^\s]+\.[^\s]+/i.test(url)) return "Pautan web tidak sah.";
  if (ikon && !/^data:image\/(png|jpeg|webp|svg\+xml);base64,/.test(ikon) && !/^https:\/\//.test(ikon)) return "Format ikon tidak sah.";
  if (ikon.length > MAKS_IKON) return "Ikon terlalu besar.";
  return { id: String(a?.id || "").slice(0, 60) || `pdpc-${Date.now().toString(36)}`, nama, url, ikon, dikemaskini: new Date().toISOString() };
};

const ubah = async (store: ReturnType<typeof getStore>, fn: (s: Aplikasi[]) => Aplikasi[] | Response) => {
  for (let c = 0; c < 12; c++) {
    if (c) await new Promise((r) => setTimeout(r, 25 + Math.random() * 60 * Math.min(c, 5)));
    const ada = await store.getWithMetadata(KUNCI, { type: "json" });
    const semasa: Aplikasi[] = Array.isArray(ada?.data) ? (ada!.data as Aplikasi[]) : [];
    const hasil = fn([...semasa]);
    if (hasil instanceof Response) return hasil;
    const tulis = ada?.etag ? await store.setJSON(KUNCI, hasil, { onlyIfMatch: ada.etag }) : await store.setJSON(KUNCI, hasil, { onlyIfNew: true });
    if (tulis.modified !== false) return json(hasil);
  }
  return json({ ralat: "Sistem sibuk, sila cuba lagi." }, 409);
};

const handler = async (req: Request) => {
  const store = getStore({ name: "s1sten", consistency: "strong" });
  if (req.method === "GET") return json(((await store.get(KUNCI, { type: "json" })) as Aplikasi[]) || []);
  if (req.method !== "POST") return json({ ralat: "Kaedah tidak dibenarkan" }, 405);
  if (req.headers.get("x-admin-password") !== ADMIN_PASSWORD) return json({ ralat: "Kata laluan admin tidak sah" }, 401);
  const body: any = await req.json().catch(() => ({}));

  if (body.aksi === "simpan") {
    const a = bersih(body.aplikasi);
    if (typeof a === "string") return json({ ralat: a }, 400);
    return ubah(store, (s) => {
      const i = s.findIndex((x) => x.id === a.id);
      if (i >= 0) s[i] = a;
      else {
        if (s.length >= MAKS) return json({ ralat: `Had ${MAKS} aplikasi dicapai.` }, 413);
        s.push(a);
      }
      return s;
    });
  }
  if (body.aksi === "padam") return ubah(store, (s) => s.filter((x) => x.id !== String(body.id || "")));
  if (body.aksi === "susun" && Array.isArray(body.ids)) {
    const ids: string[] = body.ids.map(String);
    return ubah(store, (s) => [...s].sort((x, y) => (ids.indexOf(x.id) + 1 || 1e9) - (ids.indexOf(y.id) + 1 || 1e9)));
  }
  return json({ ralat: "Aksi tidak dikenali." }, 400);
};

export default async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  try { return await handler(req); }
  catch (e: any) { return json({ ralat: `Ralat pelayan: ${e?.message || e}` }, 500); }
};

export const config: Config = { path: "/api/pdpc" };
