// Ikon tersuai untuk "Aplikasi Digital SSEMJ" (menggantikan logo dari Google Sheet).
// GET  /api/ikon -> { [kunci]: dataUrl }
// POST /api/ikon -> body: { kunci, dataUrl | null }  header: x-admin-password
import { getStore } from "../lib/stor.mts";
import type { Config } from "@netlify/functions";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, x-admin-password",
  "access-control-max-age": "86400",
};
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "dzurri";
const MAX_IKON = 300 * 1024; // data URL selepas dikecilkan (~256px)

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...CORS, "content-type": "application/json", "cache-control": "no-store" } });

const handler = async (req: Request) => {
  const store = getStore({ name: "s1sten", consistency: "strong" });
  const peta: Record<string, string> = ((await store.get("ikon-aplikasi", { type: "json" })) as any) || {};
  if (req.method === "GET") return json(peta);
  if (req.method !== "POST") return json({ ralat: "Kaedah tidak dibenarkan" }, 405);
  if (req.headers.get("x-admin-password") !== ADMIN_PASSWORD) return json({ ralat: "Kata laluan admin tidak sah" }, 401);

  const body: any = await req.json().catch(() => null);
  const kunci = String(body?.kunci || "").trim().slice(0, 120);
  if (!kunci) return json({ ralat: "Kunci aplikasi diperlukan" }, 400);
  if (body.dataUrl === null) delete peta[kunci];
  else {
    const d = String(body.dataUrl || "");
    if (!/^data:image\/(png|jpeg|webp|svg\+xml);base64,/.test(d) && !/^https:\/\//.test(d)) return json({ ralat: "Format ikon tidak sah" }, 400);
    if (d.length > MAX_IKON) return json({ ralat: "Ikon terlalu besar" }, 413);
    peta[kunci] = d;
  }
  await store.setJSON("ikon-aplikasi", peta);
  return json(peta);
};

export default async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  try {
    return await handler(req);
  } catch (e: any) {
    return json({ ralat: `Ralat pelayan: ${e?.message || e}` }, 500);
  }
};

export const config: Config = { path: "/api/ikon" };
