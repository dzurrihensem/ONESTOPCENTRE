// Hidangkan fail senarai guru/murid yang dimuat naik oleh admin.  GET /api/fail/<kunci>
import { getStore } from "../lib/stor.mts";
import type { Config, Context } from "@netlify/functions";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, x-admin-password",
  "access-control-expose-headers": "x-nama-fail, content-disposition",
  "access-control-max-age": "86400",
};

const asal = async (_req: Request, context: Context) => {
  const kunci = context.params.kunci;
  if (!kunci || !/^fail-(guru|murid|takwim)-\d+$/.test(kunci)) return new Response("Tidak dijumpai", { status: 404 });

  const store = getStore({ name: "s1sten", consistency: "strong" });
  const hasil = await store.getWithMetadata(kunci, { type: "arrayBuffer" });
  if (!hasil) return new Response("Tidak dijumpai", { status: 404 });

  const meta = (hasil.metadata || {}) as { nama?: string; mime?: string };
  return new Response(hasil.data, {
    headers: {
      "content-type": meta.mime || "application/octet-stream",
      "content-disposition": `inline; filename="${encodeURIComponent(meta.nama || kunci)}"`,
      "x-nama-fail": encodeURIComponent(meta.nama || kunci),
      "cache-control": "no-store",
    },
  });
};

export default async (req: Request, context: any) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const r = await (asal as any)(req, context);
  const h = new Headers(r.headers);
  Object.entries(CORS).forEach(([k, v]) => h.set(k, v));
  return new Response(r.body, { status: r.status, headers: h });
};

export const config: Config = { path: "/api/fail/:kunci" };
