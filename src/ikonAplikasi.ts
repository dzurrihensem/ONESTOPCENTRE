import { apiUrl } from "./dataSource";

export type PetaIkon = Record<string, string>;
/** Kunci stabil bagi aplikasi = tajuknya (huruf kecil, tanpa simbol) */
export const kunciAplikasi = (tajuk: string) => tajuk.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const SIMPANAN = "s1sten-ikon-aplikasi";
/** Ikon terakhir yang diketahui (disimpan dalam pelayar) untuk paparan segera */
export const ikonSimpanan = (): PetaIkon => {
  try { return JSON.parse(localStorage.getItem(SIMPANAN) || "{}"); } catch { return {}; }
};
const simpanTempatan = (p: PetaIkon) => { try { localStorage.setItem(SIMPANAN, JSON.stringify(p)); } catch { /* penuh / disekat */ } };

export const ambilIkon = async (): Promise<PetaIkon | null> => {
  try {
    const r = await fetch(apiUrl(`/api/ikon?t=${Date.now()}`));
    if (!r.ok || !(r.headers.get("content-type") || "").includes("json")) return null;
    const p = await r.json();
    simpanTempatan(p);
    return p;
  } catch {
    return null; // gagal: kekalkan ikon simpanan
  }
};

export const simpanIkon = async (kataLaluan: string, kunci: string, dataUrl: string | null): Promise<PetaIkon> => {
  const r = await fetch(apiUrl("/api/ikon"), {
    method: "POST",
    headers: { "content-type": "application/json", "x-admin-password": kataLaluan },
    body: JSON.stringify({ kunci, dataUrl }),
  });
  const ct = r.headers.get("content-type") || "";
  if (!ct.includes("json")) throw new Error(`Pelayan memberi respons tidak dijangka (kod ${r.status})`);
  const d = await r.json();
  if (!r.ok) throw new Error(d.ralat || `Ralat ${r.status}`);
  simpanTempatan(d);
  return d;
};

/** Kecilkan gambar kepada maksimum 256px (PNG lutsinar dikekalkan) */
export const kecilkanGambar = (f: File, maks = 256): Promise<string> =>
  new Promise((ok, gagal) => {
    if (f.type === "image/svg+xml") {
      const fr = new FileReader();
      fr.onload = () => ok(String(fr.result));
      fr.onerror = () => gagal(fr.error);
      return fr.readAsDataURL(f);
    }
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, maks / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * s);
      c.height = Math.round(img.height * s);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      const png = c.toDataURL("image/png");
      ok(png.length > 250 * 1024 ? c.toDataURL("image/webp", 0.85) : png);
    };
    img.onerror = () => gagal(new Error("Fail bukan gambar yang sah."));
    img.src = URL.createObjectURL(f);
  });
