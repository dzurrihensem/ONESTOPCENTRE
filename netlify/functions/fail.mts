// Hidangkan fail senarai guru/murid yang dimuat naik oleh admin.  GET /api/fail/<kunci>
import { getStore } from "@netlify/blobs";
import type { Config, Context } from "@netlify/functions";

export default async (_req: Request, context: Context) => {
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

export const config: Config = { path: "/api/fail/:kunci" };
