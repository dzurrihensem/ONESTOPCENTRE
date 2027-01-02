// Tutorial video penggunaan S1STEN & aplikasi dalam S1STEN (video dari Google Drive / YouTube).
//  GET  /api/tutorial?peranti=xxx   -> { tutorial: Tutorial[], suka: {id:n}, tonton: {id:n}, disukai: id[] }
//  POST /api/tutorial { aksi: "simpan", tutorial: {id?, tajuk, aplikasi, url, keterangan} }  (x-admin-password)
//  POST /api/tutorial { aksi: "padam", id }                                                  (x-admin-password)
//  POST /api/tutorial { aksi: "suka", id, peranti, suka: boolean }                           (awam)
//  POST /api/tutorial { aksi: "tonton", id }                                                 (awam)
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

const KUNCI = "tutorial-video";
const KUNCI_STAT = "tutorial-statistik";
const MAKS = 300;
const MAKS_SUKA = 3000;
type Tutorial = { id: string; tajuk: string; aplikasi: string; url: string; keterangan: string; dikemaskini: string };
type Stat = { suka: Record<string, string[]>; tonton: Record<string, number> };

// Kenal pasti video: Google Drive (file id) atau YouTube
export const videoDari = (url: string): { jenis: "drive" | "youtube"; id: string } | null => {
  const u = url.trim();
  let m = u.match(/drive\.google\.com\/(?:file\/d\/|uc\?(?:[^#]*&)?id=|open\?(?:[^#]*&)?id=)([\w-]{10,})/i) || u.match(/docs\.google\.com\/[^?#]*\/d\/([\w-]{10,})/i);
  if (m) return { jenis: "drive", id: m[1] };
  m = u.match(/(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/i);
  if (m) return { jenis: "youtube", id: m[1] };
  return null;
};

const bersih = (a: any): Tutorial | string => {
  const tajuk = String(a?.tajuk || "").trim().slice(0, 120);
  const aplikasi = String(a?.aplikasi || "").trim().slice(0, 80) || "S1STEN";
  let url = String(a?.url || "").trim().slice(0, 2000);
  const keterangan = String(a?.keterangan || "").trim().slice(0, 500);
  if (!tajuk) return "Tajuk tutorial diperlukan.";
  if (url && !/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`;
  if (!videoDari(url)) return "Pautan video tidak dikenali. Guna pautan Google Drive (…/file/d/…) atau YouTube.";
  return { id: String(a?.id || "").slice(0, 60) || `tut-${Date.now().toString(36)}`, tajuk, aplikasi, url, keterangan, dikemaskini: new Date().toISOString() };
};

const ubahKunci = async <T,>(store: ReturnType<typeof getStore>, kunci: string, asal: () => T, fn: (s: T) => T | Response): Promise<T | Response> => {
  for (let c = 0; c < 12; c++) {
    if (c) await new Promise((r) => setTimeout(r, 25 + Math.random() * 60 * Math.min(c, 5)));
    const ada = await store.getWithMetadata(kunci, { type: "json" });
    const semasa = (ada?.data as T) ?? asal();
    const hasil = fn(structuredClone(semasa));
    if (hasil instanceof Response) return hasil;
    const tulis = ada?.etag ? await store.setJSON(kunci, hasil, { onlyIfMatch: ada.etag }) : await store.setJSON(kunci, hasil, { onlyIfNew: true });
    if (tulis.modified !== false) return hasil;
  }
  return json({ ralat: "Sistem sibuk, sila cuba lagi." }, 409);
};

const statKosong = (): Stat => ({ suka: {}, tonton: {} });
const kiraSuka = (s: Stat) => Object.fromEntries(Object.entries(s.suka || {}).map(([k, v]) => [k, v.length]));

const handler = async (req: Request) => {
  const store = getStore({ name: "s1sten", consistency: "strong" });
  if (req.method === "GET") {
    const peranti = new URL(req.url).searchParams.get("peranti") || "";
    const [senarai, stat] = await Promise.all([store.get(KUNCI, { type: "json" }), store.get(KUNCI_STAT, { type: "json" })]);
    const s: Stat = { ...statKosong(), ...((stat as Stat) || {}) };
    return json({
      tutorial: (senarai as Tutorial[]) || [],
      suka: kiraSuka(s),
      tonton: s.tonton || {},
      disukai: peranti ? Object.keys(s.suka).filter((k) => s.suka[k].includes(peranti)) : [],
    });
  }
  if (req.method !== "POST") return json({ ralat: "Kaedah tidak dibenarkan" }, 405);
  const body: any = await req.json().catch(() => ({}));

  // ---- tindakan awam ----
  if (body.aksi === "suka" || body.aksi === "tonton") {
    const id = String(body.id || "").slice(0, 60);
    const senarai = ((await store.get(KUNCI, { type: "json" })) as Tutorial[]) || [];
    if (!senarai.some((t) => t.id === id)) return json({ ralat: "Tutorial tidak dijumpai." }, 404);
    if (body.aksi === "tonton") {
      const h = await ubahKunci<Stat>(store, KUNCI_STAT, statKosong, (s) => { s.tonton = s.tonton || {}; s.tonton[id] = (s.tonton[id] || 0) + 1; return s; });
      if (h instanceof Response) return h;
      return json({ tonton: h.tonton[id] });
    }
    const peranti = String(body.peranti || "").replace(/[^\w-]/g, "").slice(0, 64);
    if (peranti.length < 8) return json({ ralat: "Peranti tidak sah." }, 400);
    const suka = body.suka !== false;
    const h = await ubahKunci<Stat>(store, KUNCI_STAT, statKosong, (s) => {
      s.suka = s.suka || {};
      const l = new Set(s.suka[id] || []);
      if (suka) { if (l.size >= MAKS_SUKA) return s; l.add(peranti); } else l.delete(peranti);
      s.suka[id] = [...l];
      return s;
    });
    if (h instanceof Response) return h;
    return json({ suka: h.suka[id]?.length || 0, disukai: !!h.suka[id]?.includes(peranti) });
  }

  // ---- tindakan admin ----
  if (req.headers.get("x-admin-password") !== ADMIN_PASSWORD) return json({ ralat: "Kata laluan admin tidak sah" }, 401);
  if (body.aksi === "simpan") {
    const a = bersih(body.tutorial);
    if (typeof a === "string") return json({ ralat: a }, 400);
    const h = await ubahKunci<Tutorial[]>(store, KUNCI, () => [], (s) => {
      const i = s.findIndex((x) => x.id === a.id);
      if (i >= 0) s[i] = a;
      else {
        if (s.length >= MAKS) return json({ ralat: `Had ${MAKS} tutorial dicapai.` }, 413);
        s.unshift(a);
      }
      return s;
    });
    return h instanceof Response ? h : json(h);
  }
  if (body.aksi === "padam") {
    const id = String(body.id || "");
    const h = await ubahKunci<Tutorial[]>(store, KUNCI, () => [], (s) => s.filter((x) => x.id !== id));
    if (h instanceof Response) return h;
    await ubahKunci<Stat>(store, KUNCI_STAT, statKosong, (s) => { delete s.suka?.[id]; delete s.tonton?.[id]; return s; });
    return json(h);
  }
  return json({ ralat: "Aksi tidak dikenali." }, 400);
};

export default async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  try { return await handler(req); }
  catch (e: any) { return json({ ralat: `Ralat pelayan: ${e?.message || e}` }, 500); }
};

export const config: Config = { path: "/api/tutorial" };
