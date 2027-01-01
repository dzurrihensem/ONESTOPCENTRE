import React, { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { ChevronLeft, ChevronRight, ExternalLink, LayoutGrid } from "lucide-react";
import { kunciAplikasi, type PetaIkon } from "./ikonAplikasi";

type Aplikasi = { id: string; title: string; url: string; iconUrl?: string };

export const AplikasiCarousel = ({
  links, ikon, onOpenApp, gambar, tajuk = "Aplikasi Digital SSEMJ", IkonTajuk = LayoutGrid, warnaIkon = "text-violet-500",
}: {
  links: Aplikasi[];
  ikon: PetaIkon;
  onOpenApp: (l: Aplikasi) => void;
  gambar: (url: string) => string;
  tajuk?: string;
  IkonTajuk?: React.ComponentType<{ size?: number }>;
  warnaIkon?: string;
}) => {
  const trek = useRef<HTMLDivElement>(null);
  const [boleh, setBoleh] = useState({ kiri: false, kanan: false });
  const [halaman, setHalaman] = useState({ semasa: 0, jumlah: 1 });
  const [gagal, setGagal] = useState<Record<string, boolean>>({});

  const kemas = () => {
    const t = trek.current;
    if (!t) return;
    setBoleh({ kiri: t.scrollLeft > 4, kanan: t.scrollLeft + t.clientWidth < t.scrollWidth - 4 });
    const jumlah = Math.max(1, Math.ceil(t.scrollWidth / t.clientWidth - 0.05));
    setHalaman({ semasa: Math.min(jumlah - 1, Math.round(t.scrollLeft / t.clientWidth)), jumlah });
  };
  useEffect(() => {
    kemas();
    window.addEventListener("resize", kemas);
    return () => window.removeEventListener("resize", kemas);
  }, [links]);

  const skrol = (arah: number) => trek.current?.scrollBy({ left: arah * (trek.current.clientWidth * 0.9), behavior: "smooth" });

  return (
    <div className="space-y-4 min-w-0 w-full" style={{ contain: "inline-size" }}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl sm:text-2xl font-bold text-slate-800 flex items-center gap-3">
          <div className={`p-2 neu-icon-wrapper rounded-xl ${warnaIkon}`}>
            <IkonTajuk size={20} />
          </div>
          {tajuk}
          <span className="text-xs font-bold text-violet-600 bg-violet-50 border border-violet-100 rounded-full px-2.5 py-0.5">{links.length}</span>
        </h2>
        <div className="flex items-center gap-2">
          <button onClick={() => skrol(-1)} disabled={!boleh.kiri} aria-label="Sebelumnya"
            className="p-2 bg-white rounded-xl border border-slate-200 shadow-sm text-slate-600 hover:text-violet-600 disabled:opacity-30 transition">
            <ChevronLeft size={18} />
          </button>
          <button onClick={() => skrol(1)} disabled={!boleh.kanan} aria-label="Seterusnya"
            className="p-2 bg-white rounded-xl border border-slate-200 shadow-sm text-slate-600 hover:text-violet-600 disabled:opacity-30 transition">
            <ChevronRight size={18} />
          </button>
        </div>
      </div>

      <div className="relative">
        <div
          ref={trek}
          onScroll={kemas}
          className="flex gap-4 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-3 -mx-1 px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {links.map((link) => {
            const src = ikon[kunciAplikasi(link.title)] || (link.iconUrl ? gambar(link.iconUrl) : "");
            return (
              <motion.div
                key={link.id}
                onClick={() => onOpenApp(link)}
                whileHover={{ y: -4 }}
                className="snap-start shrink-0 w-[calc(50%-8px)] sm:w-44 md:w-48 min-h-[170px] bg-white rounded-2xl shadow-sm hover:shadow-md transition-shadow flex flex-col items-center justify-center p-5 text-center group cursor-pointer relative border border-slate-100"
              >
                <a
                  href={link.url}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  title="Buka di tab baharu (disyorkan untuk cetakan & muat turun fail PDF)"
                  className="absolute top-2.5 right-2.5 p-1.5 rounded-xl bg-slate-50 hover:bg-violet-100 text-slate-400 hover:text-violet-600 transition-colors opacity-70 group-hover:opacity-100"
                >
                  <ExternalLink size={14} />
                </a>
                <div className="w-16 h-16 mb-4 rounded-2xl flex items-center justify-center text-violet-600 bg-violet-50 shadow-inner transition-transform duration-300 group-hover:scale-110 overflow-hidden">
                  {src && !gagal[src] ? (
                    // key={src}: elemen baharu setiap kali ikon bertukar (cth. ikon tersuai tiba selepas logo asal gagal)
                    <img key={src} src={src} alt={link.title} className="w-full h-full object-contain p-2"
                      onError={() => setGagal((g) => ({ ...g, [src]: true }))} />
                  ) : (
                    <ExternalLink size={24} />
                  )}
                </div>
                <span className="font-bold text-slate-800 text-sm leading-snug line-clamp-2 group-hover:text-violet-600 transition-colors">
                  {link.title}
                </span>
              </motion.div>
            );
          })}
        </div>
        {/* bayang tepi sebagai isyarat boleh diskrol */}
        {boleh.kiri && <div className="pointer-events-none absolute left-0 top-0 bottom-3 w-10 bg-gradient-to-r from-[var(--bg,#f8f7fc)] to-transparent" />}
        {boleh.kanan && <div className="pointer-events-none absolute right-0 top-0 bottom-3 w-10 bg-gradient-to-l from-[var(--bg,#f8f7fc)] to-transparent" />}
      </div>

      {halaman.jumlah > 1 && (
        <div className="flex justify-center gap-1.5">
          {Array.from({ length: halaman.jumlah }).map((_, i) => (
            <button key={i} aria-label={`Halaman ${i + 1}`}
              onClick={() => trek.current?.scrollTo({ left: i * trek.current.clientWidth, behavior: "smooth" })}
              className={`h-1.5 rounded-full transition-all ${i === halaman.semasa ? "w-6 bg-violet-600" : "w-1.5 bg-slate-300"}`} />
          ))}
        </div>
      )}
    </div>
  );
};
