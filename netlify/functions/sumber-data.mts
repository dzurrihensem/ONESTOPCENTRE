// Simpan & baca tetapan "Sumber Data" (senarai guru / murid) yang dikongsi oleh admin.
// GET  /api/sumber-data            -> { guru?: Sumber, murid?: Sumber }
// POST /api/sumber-data            -> body: { jenis: "guru"|"murid", url?, fail?: {nama, jenisMime, base64} , padam?: true }
//                                     header: x-admin-password
import { getStore } from "../lib/stor.mts";
import type { Config } from "@netlify/functions";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, x-admin-password",
  "access-control-expose-headers": "x-nama-fail, content-disposition",
  "access-control-max-age": "86400",
};

type Sumber = {
  jenis: "pautan" | "fail";
  url: string;          // pautan asal ATAU /api/fail/<kunci>
  namaFail?: string;
  format?: string;      // gsheet | xlsx | csv | pdf | docx | auto
  dikemaskini: string;  // ISO
};

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "dzurri";
const MAX_BYTES = 4 * 1024 * 1024; // had Netlify Function ~6MB (base64)

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, "content-type": "application/json", "cache-control": "no-store" },
  });

const teka = (nama: string, url: string): string => {
  const s = (nama || url).toLowerCase();
  if (s.includes("docs.google.com/spreadsheets")) return "gsheet";
  if (s.includes("docs.google.com/document")) return "docx";
  if (/\.(xlsx|xls)(\?|$)/.test(s)) return "xlsx";
  if (/\.csv(\?|$)/.test(s)) return "csv";
  if (/\.pdf(\?|$)/.test(s)) return "pdf";
  if (/\.docx?(\?|$)/.test(s)) return "docx";
  return "auto";
};

const handler = async (req: Request) => {
  const store = getStore({ name: "s1sten", consistency: "strong" });

  if (req.method === "GET") {
    const cfg = (await store.get("sumber-data", { type: "json" })) || {};
    return json(cfg);
  }

  if (req.method !== "POST") return json({ ralat: "Kaedah tidak dibenarkan" }, 405);
  if (req.headers.get("x-admin-password") !== ADMIN_PASSWORD) {
    return json({ ralat: "Kata laluan admin tidak sah" }, 401);
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ ralat: "Data tidak sah" }, 400);
  }
  const jenis = body?.jenis;
  if (jenis !== "guru" && jenis !== "murid") return json({ ralat: "Jenis mesti 'guru' atau 'murid'" }, 400);

  const cfg: Record<string, Sumber> = ((await store.get("sumber-data", { type: "json" })) as any) || {};

  if (body.padam) {
    delete cfg[jenis];
  } else if (body.fail?.base64) {
    const bytes = Uint8Array.from(atob(body.fail.base64), (c) => c.charCodeAt(0));
    if (bytes.byteLength > MAX_BYTES) return json({ ralat: "Fail melebihi 4MB" }, 413);
    const kunci = `fail-${jenis}-${Date.now()}`;
    await store.set(kunci, bytes.buffer as ArrayBuffer, {
      metadata: { nama: body.fail.nama || kunci, mime: body.fail.jenisMime || "application/octet-stream" },
    });
    // buang fail lama untuk jenis ini
    const lama = cfg[jenis];
    if (lama?.jenis === "fail") {
      const k = lama.url.split("/").pop();
      if (k) await store.delete(k).catch(() => {});
    }
    cfg[jenis] = {
      jenis: "fail",
      url: `/api/fail/${kunci}`,
      namaFail: body.fail.nama,
      format: teka(body.fail.nama || "", ""),
      dikemaskini: new Date().toISOString(),
    };
  } else if (typeof body.url === "string" && /^https:\/\//i.test(body.url.trim())) {
    const url = body.url.trim();
    cfg[jenis] = { jenis: "pautan", url, format: teka("", url), dikemaskini: new Date().toISOString() };
  } else {
    return json({ ralat: "Sila beri pautan https:// atau fail" }, 400);
  }

  await store.setJSON("sumber-data", cfg);
  return json(cfg);
};

export default async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  try {
    return await handler(req);
  } catch (e: any) {
    console.error("sumber-data:", e);
    return json({ ralat: `Ralat pelayan: ${e?.message || e}` }, 500);
  }
};

export const config: Config = { path: "/api/sumber-data" };
