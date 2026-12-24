import React, { useState } from "react";
import { ImagePlus, RotateCcw, Loader2, ExternalLink } from "lucide-react";
import { kunciAplikasi, simpanIkon, kecilkanGambar, type PetaIkon } from "./ikonAplikasi";

type Aplikasi = { id: string; title: string; url: string; iconUrl?: string };

export const UrusIkonAplikasi = ({
  links, ikon, setIkon, kataLaluan, gambar,
}: {
  links: Aplikasi[];
  ikon: PetaIkon;
  setIkon: (p: PetaIkon) => void;
  kataLaluan: string;
  gambar: (url: string) => string;
}) => {
  const [sibuk, setSibuk] = useState<string | null>(null);
  const [mesej, setMesej] = useState<{ ok: boolean; t: string } | null>(null);

  const tukar = async (l: Aplikasi, dataUrl: string | null) => {
    const k = kunciAplikasi(l.title);
    setSibuk(k);
    setMesej(null);
    try {
      setIkon(await simpanIkon(kataLaluan, k, dataUrl));
      setMesej({ ok: true, t: dataUrl ? `Ikon "${l.title}" dikemas kini.` : `Ikon "${l.title}" dikembalikan kepada logo asal.` });
    } catch (e: any) {
      setMesej({ ok: false, t: e.message });
    }
    setSibuk(null);
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-gray-500">
        Klik <b>Tukar ikon</b> dan pilih gambar (PNG, JPG, WEBP atau SVG). Gambar dikecilkan secara automatik dan terus dipaparkan kepada semua pengguna.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {links.map((l) => {
          const k = kunciAplikasi(l.title);
          const tersuai = ikon[k];
          const src = tersuai || (l.iconUrl ? gambar(l.iconUrl) : "");
          return (
            <div key={l.id} className="flex items-center gap-3 neu-inset p-3 rounded-2xl">
              <div className="w-14 h-14 rounded-xl bg-violet-50 flex items-center justify-center overflow-hidden shrink-0">
                {src ? <img key={src} src={src} alt="" className="w-full h-full object-contain p-1.5" /> : <ExternalLink size={20} className="text-violet-400" />}
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-bold text-sm text-gray-800 truncate">{l.title}</p>
                <p className="text-[10px] text-gray-500">{tersuai ? "Ikon tersuai" : l.iconUrl ? "Logo dari Google Sheet" : "Tiada ikon"}</p>
                <div className="flex gap-3 mt-1">
                  <label className={`text-xs font-bold text-indigo-600 inline-flex items-center gap-1 cursor-pointer ${sibuk ? "opacity-40 pointer-events-none" : ""}`}>
                    {sibuk === k ? <Loader2 size={12} className="animate-spin" /> : <ImagePlus size={12} />} Tukar ikon
                    <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (!f) return;
                        try { await tukar(l, await kecilkanGambar(f)); }
                        catch (er: any) { setMesej({ ok: false, t: er.message }); }
                      }} />
                  </label>
                  {tersuai && (
                    <button disabled={!!sibuk} onClick={() => tukar(l, null)} className="text-xs font-bold text-gray-500 hover:text-red-500 inline-flex items-center gap-1 disabled:opacity-40">
                      <RotateCcw size={12} /> Asal
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {mesej && <p className={`text-xs font-medium ${mesej.ok ? "text-emerald-700" : "text-red-600"}`}>{mesej.t}</p>}
    </div>
  );
};
