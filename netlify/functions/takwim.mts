// Takwim sekolah: simpan & baca acara (dikongsi semua pengguna) + bahan takwim asal.
// GET  /api/takwim  -> { events: Acara[], sumber?: { jenis, url, nama, dikemaskini } }
// POST /api/takwim  -> body: { events, sumber?: {jenis:"pautan", url, nama} | null, fail?: {nama, jenisMime, base64} }
//                      header: x-admin-password ATAU x-token-guru (pentadbir: Pengetua / Penolong Kanan / moderator)
// POST /api/takwim { aksi: "semak" }                 -> { boleh: true, nama }   (semak kebenaran mengubah takwim)
// POST /api/takwim { aksi: "simpan-acara", acara }   -> tambah / kemas kini satu acara (ikut id)
// POST /api/takwim { aksi: "padam-acara", id }       -> padam satu acara
import { getStore } from "../lib/stor.mts";
import type { Config } from "@netlify/functions";
import { ADMIN_PASSWORD, guruDariToken, isPentadbir } from "../lib/erph.mts";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, x-admin-password, x-token-guru",
  "access-control-expose-headers": "x-nama-fail, content-disposition",
  "access-control-max-age": "86400",
};

const MAX_FAIL = 4 * 1024 * 1024;
const MAX_ACARA = 5000;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, "content-type": "application/json", "cache-control": "no-store" },
  });

const JENIS = new Set(["Cuti", "Program", "Peperiksaan", "Lain-lain"]);
const bersihAcara = (e: any) => ({
  id: String(e?.id || "").slice(0, 80),
  title: String(e?.title || "").slice(0, 500),
  date: String(e?.date || "").slice(0, 10),
  type: JENIS.has(e?.type) ? e.type : "Program",
  description: String(e?.description || "").slice(0, 200),
});

const handler = async (req: Request) => {
  const store = getStore({ name: "s1sten", consistency: "strong" });

  if (req.method === "GET") {
    const d = (await store.get("takwim", { type: "json" })) || { events: [] };
    return json(d);
  }
  if (req.method !== "POST") return json({ ralat: "Kaedah tidak dibenarkan" }, 405);
  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ ralat: "Data tidak sah" }, 400);
  }

  // kebenaran: admin (kata laluan) atau pentadbir yang log masuk dengan Login ID eRPH
  let oleh = "";
  if (req.headers.get("x-admin-password") === ADMIN_PASSWORD) oleh = "Admin";
  else if (req.headers.get("x-token-guru")) {
    const g = await guruDariToken(req.headers.get("x-token-guru") || "");
    if (!g) return json({ ralat: "Sesi tamat. Sila log masuk semula." }, 401);
    if (!isPentadbir(g)) return json({ ralat: "Hanya admin dan pentadbir (Pengetua / Penolong Kanan) boleh mengubah takwim." }, 403);
    oleh = g.nama;
  }
  if (!oleh) return json({ ralat: req.headers.get("x-admin-password") ? "Kata laluan admin tidak sah" : "Sila log masuk untuk mengubah takwim." }, 401);
  if (body?.aksi === "semak") return json({ boleh: true, nama: oleh });

  // ubah satu acara (selamat walaupun beberapa pentadbir mengubah serentak)
  if (body?.aksi === "simpan-acara" || body?.aksi === "padam-acara") {
    for (let cubaan = 0; cubaan < 12; cubaan++) {
    if (cubaan) await new Promise((r) => setTimeout(r, 25 + Math.random() * 60 * Math.min(cubaan, 5))); // tunggu sebentar sebelum cuba semula
      const ada = await store.getWithMetadata("takwim", { type: "json" });
      const d: any = ada?.data || { events: [] };
      let events: any[] = Array.isArray(d.events) ? d.events : [];
      if (body.aksi === "padam-acara") {
        const id = String(body.id || "");
        if (!events.some((e) => e.id === id)) return json({ ralat: "Acara tidak dijumpai (mungkin telah dipadam)." }, 404);
        events = events.filter((e) => e.id !== id);
      } else {
        const a = bersihAcara({ ...body.acara, id: body.acara?.id || `tk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}` });
        if (!a.title.trim()) return json({ ralat: "Tajuk acara diperlukan." }, 400);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(a.date)) return json({ ralat: "Tarikh tidak sah." }, 400);
        const i = events.findIndex((e) => e.id === a.id);
        if (i >= 0) events[i] = a; else events.push(a);
        if (events.length > MAX_ACARA) return json({ ralat: `Terlalu banyak acara (maks ${MAX_ACARA})` }, 413);
        events.sort((x, y) => String(x.date).localeCompare(String(y.date)));
      }
      const baru = { ...d, events, dikemaskini: new Date().toISOString(), olehTerakhir: oleh };
      const tulis = ada?.etag
        ? await store.setJSON("takwim", baru, { onlyIfMatch: ada.etag })
        : await store.setJSON("takwim", baru, { onlyIfNew: true });
      if (tulis.modified !== false) return json(baru);
    }
    return json({ ralat: "Sistem sibuk, sila cuba lagi." }, 409);
  }
  const lama: any = (await store.get("takwim", { type: "json" })) || {};
  // tanpa "events" (cth. hanya muat naik bahan): kekalkan acara sedia ada
  if (body?.events === undefined) body.events = lama.events || [];
  if (!Array.isArray(body?.events)) return json({ ralat: "Senarai acara diperlukan" }, 400);
  if (body.events.length > MAX_ACARA) return json({ ralat: `Terlalu banyak acara (maks ${MAX_ACARA})` }, 413);
  let sumber = lama.sumber;

  const buangFailLama = async () => {
    if (sumber?.jenis === "fail") {
      const k = String(sumber.url).split("/").pop();
      if (k) await store.delete(k).catch(() => {});
    }
  };

  if (body.fail?.base64) {
    const bytes = Uint8Array.from(atob(body.fail.base64), (c) => c.charCodeAt(0));
    if (bytes.byteLength > MAX_FAIL) return json({ ralat: "Fail melebihi 4MB" }, 413);
    await buangFailLama();
    const kunci = `fail-takwim-${Date.now()}`;
    await store.set(kunci, bytes.buffer as ArrayBuffer, { metadata: { nama: body.fail.nama || kunci, mime: body.fail.jenisMime || "application/octet-stream" } });
    sumber = { jenis: "fail", url: `/api/fail/${kunci}`, nama: body.fail.nama, dikemaskini: new Date().toISOString() };
  } else if (body.sumber === null) {
    await buangFailLama();
    sumber = undefined;
  } else if (body.sumber?.url && /^https:\/\//i.test(body.sumber.url)) {
    await buangFailLama();
    sumber = { jenis: "pautan", url: String(body.sumber.url).trim(), nama: body.sumber.nama, dikemaskini: new Date().toISOString() };
  }

  const data = { events: body.events.map(bersihAcara), sumber, dikemaskini: new Date().toISOString(), olehTerakhir: oleh };
  await store.setJSON("takwim", data);
  return json(data);
};

export default async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  try {
    return await handler(req);
  } catch (e: any) {
    console.error("takwim:", e);
    return json({ ralat: `Ralat pelayan: ${e?.message || e}` }, 500);
  }
};

export const config: Config = { path: "/api/takwim" };
