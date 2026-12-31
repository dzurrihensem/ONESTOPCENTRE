// Senarai Pautan (tab "Senarai Pautan") – disimpan dalam Netlify Blobs supaya dikongsi semua pengguna.
//  GET    /api/user-links          -> UserLink[]
//  POST   /api/user-links          -> body: UserLink (tambah / kemas kini ikut id)  -> UserLink[]
//  DELETE /api/user-links/:id      -> UserLink[]
import { getStore } from "../lib/stor.mts";
import type { Config, Context } from "@netlify/functions";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-allow-headers": "content-type",
  "access-control-max-age": "86400",
};
const json = (d: unknown, status = 200) =>
  new Response(JSON.stringify(d), { status, headers: { ...CORS, "content-type": "application/json", "cache-control": "no-store" } });

const KUNCI = "pautan-pengguna";
const MAKS = 1000;
const BIDANG = new Set(["Pentadbiran", "Kurikulum", "HEM", "Kokurikulum", "Kesenian"]);
type Pautan = { id: string; title: string; url: string; instructions: string; bidang: string; date: string };

const bersih = (l: any): Pautan | null => {
  const title = String(l?.title || "").trim().slice(0, 200);
  let url = String(l?.url || "").trim().slice(0, 2000);
  if (!title || !url) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`; // "www.contoh.com" -> https://
  if (!/^https?:\/\//i.test(url)) return null; // tolak javascript:, data: dsb.
  return {
    id: String(l?.id || "").slice(0, 60) || `${Date.now()}`,
    title,
    url,
    instructions: String(l?.instructions || "").slice(0, 2000),
    bidang: BIDANG.has(l?.bidang) ? l.bidang : "Pentadbiran",
    date: String(l?.date || new Date().toISOString().slice(0, 10)).slice(0, 10),
  };
};

const ubah = async (store: ReturnType<typeof getStore>, fn: (s: Pautan[]) => Pautan[] | Response) => {
  for (let cubaan = 0; cubaan < 12; cubaan++) {
    if (cubaan) await new Promise((r) => setTimeout(r, 25 + Math.random() * 60 * Math.min(cubaan, 5))); // tunggu sebentar sebelum cuba semula
    const ada = await store.getWithMetadata(KUNCI, { type: "json" });
    const semasa: Pautan[] = Array.isArray(ada?.data) ? (ada!.data as Pautan[]) : [];
    const hasil = fn([...semasa]);
    if (hasil instanceof Response) return hasil;
    const tulis = ada?.etag
      ? await store.setJSON(KUNCI, hasil, { onlyIfMatch: ada.etag })
      : await store.setJSON(KUNCI, hasil, { onlyIfNew: true });
    if (tulis.modified !== false) return json(hasil);
  }
  return json({ ralat: "Sistem sibuk, sila cuba lagi." }, 409);
};

const handler = async (req: Request, ctx: Context) => {
  const store = getStore({ name: "s1sten", consistency: "strong" });
  const id = ctx.params?.id || new URL(req.url).pathname.split("/api/user-links/")[1] || "";

  if (req.method === "GET") return json(((await store.get(KUNCI, { type: "json" })) as Pautan[]) || []);

  if (req.method === "POST") {
    const l = bersih(await req.json().catch(() => null));
    if (!l) return json({ ralat: "Tajuk dan pautan (http/https) diperlukan." }, 400);
    return ubah(store, (s) => {
      const i = s.findIndex((x) => x.id === l.id);
      if (i >= 0) s[i] = l;
      else {
        if (s.length >= MAKS) return json({ ralat: `Had ${MAKS} pautan dicapai.` }, 413);
        s.push(l);
      }
      return s;
    });
  }

  if (req.method === "DELETE") {
    if (!id) return json({ ralat: "ID diperlukan." }, 400);
    return ubah(store, (s) => s.filter((x) => x.id !== decodeURIComponent(id)));
  }
  return json({ ralat: "Kaedah tidak dibenarkan" }, 405);
};

export default async (req: Request, ctx: Context) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  try {
    return await handler(req, ctx);
  } catch (e: any) {
    return json({ ralat: `Ralat pelayan: ${e?.message || e}` }, 500);
  }
};

export const config: Config = { path: ["/api/user-links", "/api/user-links/:id"] };
