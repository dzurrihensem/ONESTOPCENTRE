// Takwim sekolah: simpan & baca acara (dikongsi semua pengguna) + bahan takwim asal.
// GET  /api/takwim  -> { events: Acara[], sumber?: { jenis, url, nama, dikemaskini } }
// POST /api/takwim  -> body: { events, sumber?: {jenis:"pautan", url, nama} | null, fail?: {nama, jenisMime, base64} }
//                      header: x-admin-password
import { getStore } from "@netlify/blobs";
import type { Config } from "@netlify/functions";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, x-admin-password",
  "access-control-expose-headers": "x-nama-fail, content-disposition",
  "access-control-max-age": "86400",
};

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "dzurri";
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
  if (req.headers.get("x-admin-password") !== ADMIN_PASSWORD) return json({ ralat: "Kata laluan admin tidak sah" }, 401);

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ ralat: "Data tidak sah" }, 400);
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

  const data = { events: body.events.map(bersihAcara), sumber, dikemaskini: new Date().toISOString() };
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
