import React, { useMemo, useState } from "react";
import { Users, GraduationCap, School, Printer, ChevronDown, ChevronRight } from "lucide-react";

export type MuridEnrolmen = {
  nama: string;
  tingkatan: string; // kelas akademik, cth. "2 INANG"
  bidang: string;
  jantina?: string; // LELAKI / PEREMPUAN
  kelasSeni?: string; // cth. "2 GEMALAI"
};

const nomborTingkatan = (k: string) => (k.match(/^\s*(?:t(?:ing(?:katan)?)?\.?\s*)?([1-6])/i) || [])[1] || "";
const susunKelas = (a: string, b: string) => a.localeCompare(b, "ms", { numeric: true });

type Kiraan = { L: number; P: number; J: number };
const kosong = (): Kiraan => ({ L: 0, P: 0, J: 0 });
const tambah = (k: Kiraan, j?: string) => {
  k.J++;
  if (j === "LELAKI") k.L++;
  else if (j === "PEREMPUAN") k.P++;
};

const Sel: React.FC<{ n: number; bold?: boolean }> = ({ n, bold }) => (
  <td className={`p-2.5 text-right tabular-nums ${bold ? "font-black text-slate-900" : "text-slate-700"}`}>{n}</td>
);

export const EnrolmenMurid = ({ students, sumber }: { students: MuridEnrolmen[]; sumber?: string }) => {
  const [buka, setBuka] = useState<Record<string, boolean>>({});
  const [paparan, setPaparan] = useState<"akademik" | "seni">("akademik");

  const e = useMemo(() => {
    const jumlah = kosong();
    const ting: Record<string, { k: Kiraan; kelas: Record<string, Kiraan> }> = {};
    const bidang: Record<string, Record<string, number>> = {} as Record<string, Record<string, number>>;
    const kelasAkademik = new Set<string>();
    const kelasSeni = new Set<string>();
    students.forEach((s) => {
      const kls = (paparan === "akademik" ? s.tingkatan : s.kelasSeni || "").trim().toUpperCase() || "(TIADA KELAS)";
      const t = nomborTingkatan(s.tingkatan) || nomborTingkatan(s.kelasSeni || "") || "?";
      if (s.tingkatan) kelasAkademik.add(s.tingkatan.toUpperCase());
      if (s.kelasSeni) kelasSeni.add(s.kelasSeni.toUpperCase());
      tambah(jumlah, s.jantina);
      ting[t] = ting[t] || { k: kosong(), kelas: {} };
      tambah(ting[t].k, s.jantina);
      ting[t].kelas[kls] = ting[t].kelas[kls] || kosong();
      tambah(ting[t].kelas[kls], s.jantina);
      const b = (s.bidang || "(TIADA)").toUpperCase();
      bidang[b] = bidang[b] || {};
      bidang[b][t] = (bidang[b][t] || 0) + 1;
    });
    const senaraiTing = Object.keys(ting).sort(susunKelas);
    return { jumlah, ting, senaraiTing, bidang, kelasAkademik: kelasAkademik.size, kelasSeni: kelasSeni.size };
  }, [students, paparan]);

  const adaJantina = e.jumlah.L + e.jumlah.P > 0;
  const adaSeni = e.kelasSeni > 0;

  if (!students.length) return null;

  return (
    <div className="neu-glass p-4 sm:p-6 space-y-6" id="enrolmen-murid">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
            <School size={20} className="text-blue-500" /> Enrolmen Murid
          </h3>
          {sumber && <p className="text-[11px] text-slate-500 mt-0.5">Data diambil secara langsung daripada {sumber}</p>}
        </div>
        <div className="flex items-center gap-2 print:hidden">
          {adaSeni && (
            <div className="flex p-1 neu-inset rounded-xl">
              {(["akademik", "seni"] as const).map((p) => (
                <button key={p} onClick={() => setPaparan(p)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${paparan === p ? "bg-blue-600 text-white" : "text-slate-600"}`}>
                  {p === "akademik" ? "Kelas Akademik" : "Kelas Seni"}
                </button>
              ))}
            </div>
          )}
          <button onClick={() => window.print()} className="p-2.5 neu-button text-slate-600" title="Cetak enrolmen">
            <Printer size={16} />
          </button>
        </div>
      </div>

      {/* Ringkasan */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="neu-inset rounded-2xl p-4">
          <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1"><Users size={12} /> Jumlah Murid</p>
          <p className="text-3xl font-black text-slate-900 mt-1">{e.jumlah.J}</p>
        </div>
        {adaJantina && (
          <>
            <div className="neu-inset rounded-2xl p-4">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Lelaki</p>
              <p className="text-3xl font-black text-slate-900 mt-1">{e.jumlah.L}</p>
              <p className="text-[11px] text-slate-500 font-medium">{Math.round((e.jumlah.L / e.jumlah.J) * 100)}%</p>
            </div>
            <div className="neu-inset rounded-2xl p-4">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Perempuan</p>
              <p className="text-3xl font-black text-slate-900 mt-1">{e.jumlah.P}</p>
              <p className="text-[11px] text-slate-500 font-medium">{Math.round((e.jumlah.P / e.jumlah.J) * 100)}%</p>
            </div>
          </>
        )}
        <div className="neu-inset rounded-2xl p-4">
          <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1"><GraduationCap size={12} /> Bilangan Kelas</p>
          <p className="text-3xl font-black text-slate-900 mt-1">{paparan === "akademik" ? e.kelasAkademik : e.kelasSeni}</p>
          <p className="text-[11px] text-slate-500 font-medium">{paparan === "akademik" ? "kelas akademik" : "kelas seni"}</p>
        </div>
      </div>

      {/* Jadual enrolmen ikut tingkatan & kelas */}
      <div className="neu-inset rounded-2xl p-3 sm:p-5 overflow-x-auto">
        <table className="w-full text-sm min-w-[420px]">
          <thead>
            <tr className="text-[10px] text-slate-500 uppercase tracking-wider">
              <th className="text-left p-2.5">Tingkatan / {paparan === "akademik" ? "Kelas Akademik" : "Kelas Seni"}</th>
              {adaJantina && <th className="text-right p-2.5">Lelaki</th>}
              {adaJantina && <th className="text-right p-2.5">Perempuan</th>}
              <th className="text-right p-2.5">Jumlah</th>
            </tr>
          </thead>
          <tbody>
            {e.senaraiTing.map((t) => {
              const d = e.ting[t];
              const terbuka = buka[t] ?? true;
              return (
                <React.Fragment key={t}>
                  <tr className="border-t border-slate-200 bg-blue-50/40 cursor-pointer" onClick={() => setBuka({ ...buka, [t]: !terbuka })}>
                    <td className="p-2.5 font-black text-slate-900">
                      <span className="inline-flex items-center gap-1">
                        {terbuka ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        {t === "?" ? "LAIN-LAIN" : `TINGKATAN ${t}`}
                        <span className="text-[10px] font-bold text-slate-500 ml-1">({Object.keys(d.kelas).length} kelas)</span>
                      </span>
                    </td>
                    {adaJantina && <Sel n={d.k.L} bold />}
                    {adaJantina && <Sel n={d.k.P} bold />}
                    <Sel n={d.k.J} bold />
                  </tr>
                  {terbuka &&
                    Object.keys(d.kelas).sort(susunKelas).map((k) => (
                      <tr key={k} className="border-t border-slate-100">
                        <td className="p-2.5 pl-8 font-semibold text-slate-700">{k}</td>
                        {adaJantina && <Sel n={d.kelas[k].L} />}
                        {adaJantina && <Sel n={d.kelas[k].P} />}
                        <Sel n={d.kelas[k].J} />
                      </tr>
                    ))}
                </React.Fragment>
              );
            })}
            <tr className="border-t-2 border-slate-400">
              <td className="p-2.5 font-black text-slate-900">JUMLAH KESELURUHAN</td>
              {adaJantina && <Sel n={e.jumlah.L} bold />}
              {adaJantina && <Sel n={e.jumlah.P} bold />}
              <Sel n={e.jumlah.J} bold />
            </tr>
          </tbody>
        </table>
      </div>

      {/* Bidang x Tingkatan */}
      <div className="neu-inset rounded-2xl p-3 sm:p-5 overflow-x-auto">
        <h4 className="font-bold text-slate-800 text-sm uppercase tracking-wide mb-2">Enrolmen Ikut Bidang</h4>
        <table className="w-full text-sm min-w-[420px]">
          <thead>
            <tr className="text-[10px] text-slate-500 uppercase tracking-wider">
              <th className="text-left p-2.5">Bidang</th>
              {e.senaraiTing.map((t) => <th key={t} className="text-right p-2.5">{t === "?" ? "Lain" : `T${t}`}</th>)}
              <th className="text-right p-2.5">Jumlah</th>
            </tr>
          </thead>
          <tbody>
            {Object.keys(e.bidang).sort().map((b) => (
              <tr key={b} className="border-t border-slate-100">
                <td className="p-2.5 font-semibold text-slate-800">{b}</td>
                {e.senaraiTing.map((t) => <Sel key={t} n={e.bidang[b][t] || 0} />)}
                <Sel n={Object.values(e.bidang[b]).reduce((a: number, c: number) => a + c, 0)} bold />
              </tr>
            ))}
            <tr className="border-t-2 border-slate-400">
              <td className="p-2.5 font-black text-slate-900">JUMLAH</td>
              {e.senaraiTing.map((t) => <Sel key={t} n={e.ting[t].k.J} bold />)}
              <Sel n={e.jumlah.J} bold />
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
};
