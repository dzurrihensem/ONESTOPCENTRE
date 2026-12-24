import React, { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, CalendarCheck, Sparkles, BarChart3 } from "lucide-react";
import { kategoriAcara } from "./takwim";

type Acara = { id: string; title: string; date: string; type: string; description?: string };

const BULAN = ["Januari", "Februari", "Mac", "April", "Mei", "Jun", "Julai", "Ogos", "September", "Oktober", "November", "Disember"];
const BULAN_PENDEK = ["Jan", "Feb", "Mac", "Apr", "Mei", "Jun", "Jul", "Ogo", "Sep", "Okt", "Nov", "Dis"];
const HARI = ["Ahd", "Isn", "Sel", "Rab", "Kha", "Jum", "Sab"];

const isoTempatan = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const fmt = (s: string) => { const [y, m, d] = s.split("-"); return `${d}/${m}/${y}`; };

const warnaJenis = (t: string) =>
  t === "Cuti" ? "bg-red-500" : t === "Peperiksaan" ? "bg-amber-500" : t === "Program" ? "bg-indigo-500" : "bg-slate-400";
const lencanaJenis = (t: string) =>
  t === "Cuti" ? "bg-red-50 text-red-600" : t === "Peperiksaan" ? "bg-amber-50 text-amber-700" : t === "Program" ? "bg-indigo-50 text-indigo-600" : "bg-slate-100 text-slate-600";

const Jubin = ({ className = "", children }: { className?: string; children: React.ReactNode }) => (
  <div className={`neu-glass p-4 sm:p-5 flex flex-col min-h-0 ${className}`}>{children}</div>
);

export const TakwimBento = ({ events }: { events: Acara[] }) => {
  const hariIni = isoTempatan(new Date());
  const [paparan, setPaparan] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [dipilih, setDipilih] = useState(hariIni);

  // Jika takwim belum bermula (cth. takwim tahun depan), terus buka bulan pertama takwim
  const [sudahLompat, setSudahLompat] = useState(false);
  useEffect(() => {
    if (sudahLompat || !events.length) return;
    const pertama = events.map((e) => e.date).sort()[0];
    if (pertama && pertama.slice(0, 7) > hariIni.slice(0, 7)) {
      const [y, m] = pertama.split("-").map(Number);
      setPaparan(new Date(y, m - 1, 1));
      setDipilih(pertama);
    }
    setSudahLompat(true);
  }, [events]);

  const ikutTarikh = useMemo(() => {
    const m: Record<string, Acara[]> = {};
    events.forEach((e) => (m[e.date] ||= []).push(e));
    return m;
  }, [events]);

  const y = paparan.getFullYear();
  const mo = paparan.getMonth();
  const mula = new Date(y, mo, 1).getDay();
  const bilHari = new Date(y, mo + 1, 0).getDate();
  const sel: (string | null)[] = [...Array(mula).fill(null), ...Array.from({ length: bilHari }, (_, i) => `${y}-${String(mo + 1).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`)];

  const acaraDipilih = ikutTarikh[dipilih] || [];
  const akanDatang = useMemo(
    () => events.filter((e) => e.date >= hariIni).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 8),
    [events, hariIni],
  );
  const prefiksBulan = `${y}-${String(mo + 1).padStart(2, "0")}`;
  const bulanIni = events.filter((e) => e.date.startsWith(prefiksBulan));
  const kiraKat = ["Pengurusan", "Kurikulum", "HEM", "Kokurikulum", "Kesenian", "Umum"]
    .map((k) => ({ k, n: bulanIni.filter((e) => kategoriAcara(e) === k).length }))
    .filter((x) => x.n);
  const maksKat = Math.max(1, ...kiraKat.map((x) => x.n));

  const pilih = (d: string) => {
    setDipilih(d);
    const [yy, mm] = d.split("-").map(Number);
    if (yy !== y || mm - 1 !== mo) setPaparan(new Date(yy, mm - 1, 1));
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 lg:grid-rows-[minmax(0,1fr)_minmax(0,1fr)] gap-4 lg:h-[420px]">
      {/* Kalendar padat */}
      <Jubin className="lg:col-span-5 lg:row-span-2">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-base font-bold text-slate-800">{BULAN[mo]} {y}</h3>
          <div className="flex gap-1.5">
            <button onClick={() => { const d = new Date(); setPaparan(new Date(d.getFullYear(), d.getMonth(), 1)); setDipilih(hariIni); }}
              className="px-2.5 py-1.5 neu-button text-indigo-600 text-[10px] font-bold uppercase tracking-wider">Hari Ini</button>
            <button onClick={() => setPaparan(new Date(y, mo - 1, 1))} className="p-1.5 neu-button text-slate-600" aria-label="Bulan sebelum"><ChevronLeft size={16} /></button>
            <button onClick={() => setPaparan(new Date(y, mo + 1, 1))} className="p-1.5 neu-button text-slate-600" aria-label="Bulan seterusnya"><ChevronRight size={16} /></button>
          </div>
        </div>
        <div className="grid grid-cols-7 gap-1 mb-1">
          {HARI.map((h) => <div key={h} className="text-center text-[9px] font-bold text-slate-400 uppercase tracking-widest">{h}</div>)}
        </div>
        <div className="grid grid-cols-7 gap-1 flex-1 auto-rows-fr">
          {sel.map((d, i) => {
            if (!d) return <div key={`k${i}`} />;
            const ev = ikutTarikh[d] || [];
            const aktif = d === dipilih;
            const kini = d === hariIni;
            return (
              <button key={d} onClick={() => setDipilih(d)} title={ev.map((e) => e.title).join("\n")}
                className={`min-h-[38px] rounded-lg border text-left px-1.5 py-1 flex flex-col justify-between transition
                  ${aktif ? "border-indigo-500 bg-indigo-50 ring-1 ring-indigo-200" : kini ? "border-amber-300 bg-amber-50/50" : "border-slate-100 hover:border-indigo-200 hover:bg-slate-50"}`}>
                <span className={`text-[11px] font-bold leading-none ${kini ? "text-amber-600" : "text-slate-700"}`}>{Number(d.slice(8))}</span>
                {ev.length > 0 && (
                  <span className="flex items-center gap-0.5">
                    {ev.slice(0, 3).map((e, j) => <span key={j} className={`w-1.5 h-1.5 rounded-full ${warnaJenis(e.type)}`} />)}
                    {ev.length > 3 && <span className="text-[8px] font-bold text-slate-400 leading-none">+{ev.length - 3}</span>}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 mt-3 text-[9px] font-bold text-slate-500">
          <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-red-500" />Cuti</span>
          <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />Program</span>
          <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-amber-500" />Peperiksaan</span>
          <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-slate-400" />Lain-lain</span>
        </div>
      </Jubin>

      {/* Acara tarikh dipilih */}
      <Jubin className="lg:col-span-4 lg:row-span-2 max-h-[280px] md:max-h-[380px] lg:max-h-none">
        <h4 className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-3 flex items-center gap-2 shrink-0">
          <CalendarCheck size={14} className="text-indigo-500" /> Acara {fmt(dipilih)}
          <span className="ml-auto text-indigo-600">{acaraDipilih.length}</span>
        </h4>
        <div className="space-y-2 overflow-y-auto custom-scrollbar pr-1 flex-1 min-h-0">
          {acaraDipilih.length ? acaraDipilih.map((e) => (
            <div key={e.id} className="p-3 neu-inset rounded-xl border-l-4 border-l-indigo-500">
              <div className="flex items-center gap-2 mb-1">
                <span className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full ${lencanaJenis(e.type)}`}>{e.type}</span>
                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider truncate">{kategoriAcara(e)}</span>
              </div>
              <p className="font-bold text-slate-800 text-[13px] leading-snug">{e.title}</p>
            </div>
          )) : (
            <div className="h-full flex flex-col items-center justify-center text-center text-slate-400 py-8">
              <CalendarCheck size={28} className="mb-2 opacity-40" />
              <p className="text-xs font-medium">Tiada acara pada tarikh ini.</p>
            </div>
          )}
        </div>
      </Jubin>

      {/* Akan datang */}
      <Jubin className="lg:col-span-3 max-h-[230px] md:max-h-[300px] lg:max-h-none">
        <h4 className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-2 flex items-center gap-2 shrink-0">
          <Sparkles size={14} className="text-amber-500" /> Akan Datang
        </h4>
        <div className="space-y-1 overflow-y-auto custom-scrollbar pr-1 flex-1 min-h-0">
          {akanDatang.length ? akanDatang.map((e) => {
            const [, m, d] = e.date.split("-");
            return (
              <button key={e.id} onClick={() => pilih(e.date)} className="w-full flex items-center gap-2.5 p-1.5 rounded-lg hover:bg-indigo-50/60 text-left">
                <span className="shrink-0 w-9 text-center rounded-lg bg-indigo-50 py-0.5">
                  <span className="block text-[12px] font-black text-indigo-700 leading-tight">{Number(d)}</span>
                  <span className="block text-[8px] font-bold text-indigo-500 uppercase leading-tight">{BULAN_PENDEK[Number(m) - 1]}</span>
                </span>
                <span className="min-w-0">
                  <span className="block text-[12px] font-semibold text-slate-800 truncate">{e.title}</span>
                  <span className="block text-[9px] font-bold text-slate-400 uppercase tracking-wider truncate">{kategoriAcara(e)}</span>
                </span>
              </button>
            );
          }) : <p className="text-xs text-slate-400 italic py-4 text-center">Tiada aktiviti akan datang.</p>}
        </div>
      </Jubin>

      {/* Ringkasan bulan */}
      <Jubin className="lg:col-span-3">
        <h4 className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-2 flex items-center gap-2 shrink-0">
          <BarChart3 size={14} className="text-indigo-500" /> {BULAN[mo]}
        </h4>
        <p className="text-2xl font-black text-slate-900 leading-none">{bulanIni.length}<span className="text-xs font-bold text-slate-400 ml-1">acara</span></p>
        <div className="mt-3 space-y-1.5 overflow-y-auto custom-scrollbar flex-1 min-h-0">
          {kiraKat.map(({ k, n }) => (
            <div key={k} className="flex items-center gap-2 text-[10px] font-bold text-slate-600">
              <span className="w-20 truncate">{k}</span>
              <span className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                <span className="block h-full rounded-full bg-indigo-500" style={{ width: `${(n / maksKat) * 100}%` }} />
              </span>
              <span className="w-6 text-right tabular-nums text-slate-800">{n}</span>
            </div>
          ))}
          {!kiraKat.length && <p className="text-xs text-slate-400 italic">Tiada acara bulan ini.</p>}
        </div>
      </Jubin>
    </div>
  );
};
