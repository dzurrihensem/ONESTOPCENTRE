// Ringkasan keberadaan guru untuk pentadbir (tab Admin):
// bilangan HARI bagi setiap guru — Tiada di sekolah (kursus/program), CRK, MC, keluar pejabat, lewat — dalam satu tempoh.
import React, { useMemo, useState } from "react";
import { ClipboardList, Download, Search, ChevronDown, Table2, BarChart3 } from "lucide-react";
import { AnalisisKeberadaan } from "./AnalisisKeberadaan";
import { rekodPadaTarikh, hariIniISO, type DataKeberadaan, type RekodWA } from "./keberadaanWA";

type Kat = "Kursus" | "CRK" | "MC" | "Keluar" | "Lewat";
const LAJUR: { k: Kat; label: string; w: string }[] = [
  { k: "Kursus", label: "Tiada di sekolah (kursus / program)", w: "text-violet-700" },
  { k: "CRK", label: "CRK", w: "text-emerald-700" },
  { k: "MC", label: "MC", w: "text-red-600" },
  { k: "Keluar", label: "Keluar pejabat", w: "text-amber-700" },
  { k: "Lewat", label: "Lewat", w: "text-sky-700" },
];
export const kategoriRekod = (r: RekodWA): Kat => {
  if (r.jenis === "Keluar") return "Keluar";
  if (r.jenis === "Lewat") return "Lewat";
  const s = r.sebab.toLowerCase();
  if (/\bmc\b|cuti sakit|\bsakit\b|hospital|wad\b/.test(s)) return "MC";
  if (/\bcrk\b|\bcr\b|cuti rehat|\bcuti\b|ehsan|bersalin|kuarantin/.test(s)) return "CRK";
  return "Kursus";
};

const tambah = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const hujungMinggu = (iso: string) => [0, 6].includes(new Date(`${iso}T00:00:00Z`).getUTCDay()); // Johor: Sabtu & Ahad
const fmt = (s: string) => { const [y, m, d] = s.split("-"); return `${d}/${m}/${y}`; };

type Baris = { nama: string; papar: string; kira: Record<Kat, number>; butiran: { t: string; k: Kat; sebab: string; masa: string }[] };

export const RingkasanKeberadaan = ({ data, jumlahGuru = 0, hariCuti = [] }: { data: DataKeberadaan | null; jumlahGuru?: number; hariCuti?: string[] }) => {
  const hi = hariIniISO();
  const [mod, setMod] = useState<"jadual" | "analisis">("jadual");
  const [tempoh, setTempoh] = useState<"bulan" | "lepas" | "tahun" | "julat">("bulan");
  const [dari, setDari] = useState(`${hi.slice(0, 7)}-01`);
  const [hingga, setHingga] = useState(hi);
  const [cari, setCari] = useState("");
  const [buka, setBuka] = useState<string | null>(null);

  const [mula, tamat] = useMemo(() => {
    if (tempoh === "bulan") return [`${hi.slice(0, 7)}-01`, hi];
    if (tempoh === "lepas") {
      const awal = tambah(`${hi.slice(0, 7)}-01`, -1);
      return [`${awal.slice(0, 7)}-01`, awal];
    }
    if (tempoh === "tahun") return [`${hi.slice(0, 4)}-01-01`, hi];
    return dari <= hingga ? [dari, hingga] : [hingga, dari];
  }, [tempoh, dari, hingga, hi]);

  const { baris, hariSekolah } = useMemo(() => {
    const peta = new Map<string, Baris>();
    let hariSekolah = 0;
    const cuti = new Set(hariCuti);
    for (let t = mula, i = 0; t <= tamat && i < 400; t = tambah(t, 1), i++) {
      if (hujungMinggu(t) || cuti.has(t)) continue; // hujung minggu & cuti dalam takwim
      hariSekolah++;
      const dikira = new Set<string>();
      for (const r of rekodPadaTarikh(data, t)) {
        const nama = (r.nama || r.namaAsal).trim();
        if (!nama) continue;
        const k = kategoriRekod(r);
        const kunci = `${nama}|${k}`;
        if (dikira.has(kunci)) continue; // sekali sehari bagi setiap kategori
        dikira.add(kunci);
        const b = peta.get(nama) || { nama, papar: r.nama ? r.nama : r.namaAsal, kira: { Kursus: 0, CRK: 0, MC: 0, Keluar: 0, Lewat: 0 }, butiran: [] };
        b.kira[k]++;
        b.butiran.push({ t, k, sebab: r.sebab, masa: r.masa });
        peta.set(nama, b);
      }
    }
    const jumlah = (b: Baris) => b.kira.Kursus + b.kira.CRK + b.kira.MC;
    return { baris: [...peta.values()].sort((a, b) => jumlah(b) - jumlah(a) || b.kira.Keluar + b.kira.Lewat - (a.kira.Keluar + a.kira.Lewat) || a.papar.localeCompare(b.papar)), hariSekolah };
  }, [data, mula, tamat, hariCuti]);

  const q = cari.trim().toLowerCase();
  const dipapar = baris.filter((b) => !q || b.papar.toLowerCase().includes(q));
  const total = LAJUR.map(({ k }) => dipapar.reduce((n, b) => n + b.kira[k], 0));

  const muatTurun = () => {
    const kepala = ["Nama Guru", ...LAJUR.map((l) => l.label), "Jumlah hari tiada di sekolah"];
    const rows = dipapar.map((b) => [b.papar, ...LAJUR.map((l) => b.kira[l.k]), b.kira.Kursus + b.kira.CRK + b.kira.MC]);
    const csv = [kepala, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
    a.download = `ringkasan-keberadaan-${mula}-hingga-${tamat}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  return (
    <div className="neu-glass p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="p-2 rounded-xl bg-indigo-50 text-indigo-600"><ClipboardList size={18} /></span>
        <div className="mr-auto min-w-0">
          <h3 className="font-bold text-gray-800 leading-tight">{mod === "jadual" ? "Ringkasan Keberadaan Guru" : "Analisis Keberadaan Guru"}</h3>
          <p className="text-[11px] text-slate-500">{mod === "jadual" ? `Bilangan hari bagi setiap guru · ${fmt(mula)} – ${fmt(tamat)} · ${hariSekolah} hari persekolahan` : "Analisis setahun untuk rujukan pentadbir"}</p>
        </div>
        <div className="flex p-0.5 bg-slate-100 rounded-xl text-[11px] font-bold">
          {([["jadual", "Jadual", Table2], ["analisis", "Analisis tahunan", BarChart3]] as const).map(([k, l, Ikon]) => (
            <button key={k} onClick={() => setMod(k)} className={`px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 ${mod === k ? "bg-white text-indigo-700 shadow-sm" : "text-slate-500"}`}><Ikon size={13} /> {l}</button>
          ))}
        </div>
        {mod === "jadual" && <button onClick={muatTurun} disabled={!dipapar.length} className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 hover:border-indigo-300 disabled:opacity-40">
          <Download size={14} /> CSV / Excel
        </button>}
      </div>
      {mod === "analisis" ? <AnalisisKeberadaan data={data} jumlahGuru={jumlahGuru} hariCuti={hariCuti} /> : <>

      <div className="flex flex-wrap items-center gap-1.5">
        {([["bulan", "Bulan ini"], ["lepas", "Bulan lepas"], ["tahun", "Tahun ini"], ["julat", "Pilih tarikh"]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTempoh(k)}
            className={`px-3 py-1.5 rounded-full text-[11px] font-bold ${tempoh === k ? "bg-indigo-600 text-white" : "bg-white text-slate-600 border border-slate-200"}`}>{l}</button>
        ))}
        {tempoh === "julat" && (
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
            <input type="date" value={dari} onChange={(e) => setDari(e.target.value)} className="px-2 py-1 bg-white border border-slate-200 rounded-lg" />
            –
            <input type="date" value={hingga} onChange={(e) => setHingga(e.target.value)} className="px-2 py-1 bg-white border border-slate-200 rounded-lg" />
          </span>
        )}
        <div className="relative ml-auto w-full sm:w-52">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari nama guru..." className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-indigo-200" />
        </div>
      </div>

      <div className="rounded-2xl bg-white border border-slate-100 overflow-hidden">
        <div className="overflow-x-auto max-h-[60vh] overflow-y-auto custom-scrollbar">
          <table className="w-full text-xs border-collapse min-w-[560px]">
            <thead className="sticky top-0 z-10 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="text-left px-3 py-2 font-bold sticky left-0 bg-slate-50">Nama guru</th>
                {LAJUR.map((l) => <th key={l.k} className="px-2 py-2 font-bold text-center leading-tight">{l.k === "Kursus" ? <>Tiada di sekolah<br /><span className="normal-case font-semibold">(kursus/program)</span></> : l.label}</th>)}
                <th className="px-2 py-2 font-bold text-center">Jumlah<br /><span className="normal-case font-semibold">hari tiada</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {dipapar.map((b) => {
                const j = b.kira.Kursus + b.kira.CRK + b.kira.MC;
                const terbuka = buka === b.nama;
                return (
                  <React.Fragment key={b.nama}>
                    <tr onClick={() => setBuka(terbuka ? null : b.nama)} className="hover:bg-slate-50 cursor-pointer">
                      <td className="px-3 py-2 sticky left-0 bg-white">
                        <span className="flex items-center gap-1.5 font-bold text-slate-800">
                          <ChevronDown size={12} className={`shrink-0 text-slate-400 transition-transform ${terbuka ? "rotate-180" : ""}`} />
                          <span className="truncate max-w-[220px]" title={b.papar}>{b.papar}</span>
                        </span>
                      </td>
                      {LAJUR.map((l) => <td key={l.k} className={`px-2 py-2 text-center font-bold tabular-nums ${b.kira[l.k] ? l.w : "text-slate-200"}`}>{b.kira[l.k] || "–"}</td>)}
                      <td className="px-2 py-2 text-center font-black tabular-nums text-slate-800">{j || "–"}</td>
                    </tr>
                    {terbuka && (
                      <tr className="bg-slate-50/70">
                        <td colSpan={7} className="px-4 py-2">
                          <div className="flex flex-wrap gap-1.5">
                            {b.butiran.map((x, i) => (
                              <span key={i} className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[10px] text-slate-600">
                                <b>{fmt(x.t).slice(0, 5)}</b> · {x.k === "Kursus" ? "Tiada" : x.k}{x.sebab && x.sebab.toLowerCase() !== x.k.toLowerCase() ? ` · ${x.sebab}` : ""}{x.masa ? ` · ${x.masa}` : ""}
                              </span>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
              {!dipapar.length && (
                <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-400">Tiada rekod keberadaan dalam tempoh ini.</td></tr>
              )}
            </tbody>
            {dipapar.length > 0 && (
              <tfoot className="sticky bottom-0 bg-slate-50 text-[11px] font-black text-slate-700">
                <tr>
                  <td className="px-3 py-2 sticky left-0 bg-slate-50">Jumlah ({dipapar.length} guru)</td>
                  {total.map((n, i) => <td key={i} className="px-2 py-2 text-center tabular-nums">{n}</td>)}
                  <td className="px-2 py-2 text-center tabular-nums">{total[0] + total[1] + total[2]}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
      </>}
      <p className="text-[10px] text-slate-400">Dikira daripada senarai keberadaan WhatsApp yang ditampal (hari bekerja Isnin–Jumaat, tidak termasuk cuti dalam takwim). Tekan nama guru untuk melihat tarikh dan sebab. Kategori ditentukan daripada sebab: MC, CRK/cuti, selain itu dikira kursus/program.</p>
    </div>
  );
};

export default RingkasanKeberadaan;
