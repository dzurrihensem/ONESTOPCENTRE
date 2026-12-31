// Analisis tahunan keberadaan guru (tab Admin, untuk rujukan pentadbir).
// Sumber: senarai keberadaan WhatsApp yang ditampal (satu senarai bagi setiap hari persekolahan).
import React, { useEffect, useMemo, useRef, useState } from "react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import { rekodPadaTarikh, hariIniISO, type DataKeberadaan } from "./keberadaanWA";
import { kategoriRekod } from "./RingkasanKeberadaan";

type Kat = "Kursus" | "CRK" | "MC" | "Keluar" | "Lewat";
// Warna kategori: susunan tetap palet kategori yang telah disahkan (biru, oren, aqua, kuning, magenta)
export const KATEGORI: { k: Kat; label: string; pendek: string; warna: string }[] = [
  { k: "Kursus", label: "Tiada di sekolah (kursus / lain-lain)", pendek: "Kursus/Lain-lain", warna: "#257de0" },
  { k: "CRK", label: "CRK", pendek: "CRK", warna: "#f47230" },
  { k: "MC", label: "MC", pendek: "MC", warna: "#00b894" },
  { k: "Keluar", label: "Mohon keluar pejabat", pendek: "Keluar", warna: "#f2a600" },
  { k: "Lewat", label: "Lewat", pendek: "Lewat", warna: "#ee7fac" },
];
const TIADA: Kat[] = ["Kursus", "CRK", "MC"];
const BULAN = ["Jan", "Feb", "Mac", "Apr", "Mei", "Jun", "Jul", "Ogo", "Sep", "Okt", "Nov", "Dis"];
const HARI = ["Isnin", "Selasa", "Rabu", "Khamis", "Jumaat"];
const tambah = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const hariMinggu = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0 Ahad .. 6 Sabtu
const fmt = (s: string) => { const [y, m, d] = s.split("-"); return `${d}/${m}/${y}`; };
const kosong = (): Record<Kat, number> => ({ Kursus: 0, CRK: 0, MC: 0, Keluar: 0, Lewat: 0 });

const Kotak: React.FC<{ tajuk: string; children: React.ReactNode; className?: string }> = ({ tajuk, children, className = "" }) => (
  <div className={`rounded-2xl bg-white border border-slate-100 p-4 min-w-0 ${className}`}>
    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-3">{tajuk}</p>
    {children}
  </div>
);

const TooltipBulan = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  const jum = payload.reduce((n: number, p: any) => n + (TIADA.includes(p.dataKey) ? p.value : 0), 0);
  return (
    <div className="rounded-xl bg-white border border-slate-200 shadow-lg px-3 py-2 text-xs">
      <p className="font-bold text-slate-800 mb-1">{label}</p>
      {[...payload].reverse().map((p: any) => (
        <p key={p.dataKey} className="flex items-center gap-2 text-slate-600">
          <span className="w-2.5 h-2.5 rounded-sm" style={{ background: p.fill }} />
          <span className="flex-1">{KATEGORI.find((k) => k.k === p.dataKey)?.pendek}</span>
          <b className="text-slate-800 tabular-nums">{p.value}</b>
        </p>
      ))}
      <p className="mt-1 pt-1 border-t border-slate-100 text-slate-500">Jumlah hari tiada: <b className="text-slate-800">{jum}</b></p>
    </div>
  );
};

// lebar bekas carta (diukur sendiri supaya carta sentiasa memenuhi kotak)
const useLebar = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ukur = () => setW(Math.floor(el.getBoundingClientRect().width));
    ukur();
    const ro = new ResizeObserver(ukur);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
};

export const AnalisisKeberadaan = ({ data, jumlahGuru = 0, hariCuti = [] }: { data: DataKeberadaan | null; jumlahGuru?: number; hariCuti?: string[] }) => {
  const hi = hariIniISO();
  const [refCarta, lebarCarta] = useLebar();
  const tahunAda = useMemo(() => {
    const s = new Set(Object.keys(data?.hari || {}).map((k) => k.slice(0, 4)));
    s.add(hi.slice(0, 4));
    return [...s].sort().reverse();
  }, [data, hi]);
  const [tahun, setTahun] = useState(hi.slice(0, 4));

  const a = useMemo(() => {
    const cuti = new Set(hariCuti);
    const mula = `${tahun}-01-01`;
    const tamat = `${tahun}-12-31` < hi ? `${tahun}-12-31` : hi;
    const bulan = BULAN.map((b) => ({ bulan: b, ...kosong() }));
    const ikutHari = HARI.map((h) => ({ hari: h, ...kosong() }));
    const jumlah = kosong();
    const guru = new Map<string, Record<Kat, number>>();
    let hariSekolah = 0, hariBersenarai = 0, tiadaPadaHariBersenarai = 0;
    let pertama = "";
    for (let t = mula; t <= tamat; t = tambah(t, 1)) {
      const dow = hariMinggu(t);
      if (dow === 0 || dow === 6 || cuti.has(t)) continue; // hujung minggu (Johor: Sabtu & Ahad) & cuti takwim
      hariSekolah++;
      const adaSenarai = !!data?.hari[t];
      if (adaSenarai) { hariBersenarai++; if (!pertama) pertama = t; }
      const dikira = new Set<string>();
      for (const r of rekodPadaTarikh(data, t)) {
        const nama = (r.nama || r.namaAsal).trim();
        if (!nama) continue;
        const k = kategoriRekod(r);
        if (dikira.has(`${nama}|${k}`)) continue;
        dikira.add(`${nama}|${k}`);
        const m = Number(t.slice(5, 7)) - 1;
        bulan[m][k]++; ikutHari[dow - 1][k]++; jumlah[k]++;
        const g = guru.get(nama) || kosong(); g[k]++; guru.set(nama, g);
        if (adaSenarai && TIADA.includes(k)) tiadaPadaHariBersenarai++;
      }
    }
    const hariTiada = TIADA.reduce((n, k) => n + jumlah[k], 0);
    const kadar = hariBersenarai && jumlahGuru ? 1 - tiadaPadaHariBersenarai / (jumlahGuru * hariBersenarai) : null;
    const senaraiGuru = [...guru.entries()].map(([nama, k]) => ({ nama, k, tiada: k.Kursus + k.CRK + k.MC }));
    const bulanPuncak = bulan.reduce((best, b, i) => (TIADA.reduce((n, k) => n + b[k], 0) > TIADA.reduce((n, k) => n + bulan[best][k], 0) ? i : best), 0);
    return {
      bulan, ikutHari, jumlah, hariTiada, kadar, hariSekolah, hariBersenarai, pertama, bulanPuncak,
      bilGuru: senaraiGuru.filter((g) => g.tiada).length,
      teratas: senaraiGuru.filter((g) => g.tiada).sort((x, y) => y.tiada - x.tiada || x.nama.localeCompare(y.nama)).slice(0, 10),
      lewat: senaraiGuru.filter((g) => g.k.Lewat).sort((x, y) => y.k.Lewat - x.k.Lewat).slice(0, 5),
      keluar: senaraiGuru.filter((g) => g.k.Keluar).sort((x, y) => y.k.Keluar - x.k.Keluar).slice(0, 5),
    };
  }, [data, tahun, hi, hariCuti, jumlahGuru]);

  const jumKat = KATEGORI.reduce((n, c) => n + a.jumlah[c.k], 0);
  const maksTeratas = Math.max(1, ...a.teratas.map((g) => g.tiada));
  const maksHari = Math.max(1, ...a.ikutHari.map((h) => TIADA.reduce((n, k) => n + h[k], 0)));
  const adaData = jumKat > 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-bold text-slate-500">Tahun</span>
        {tahunAda.map((t) => (
          <button key={t} onClick={() => setTahun(t)} className={`px-3 py-1.5 rounded-full text-[11px] font-bold ${tahun === t ? "bg-indigo-600 text-white" : "bg-white text-slate-600 border border-slate-200"}`}>{t}</button>
        ))}
        <span className="ml-auto text-[10px] text-slate-400">
          {a.hariBersenarai ? `${a.hariBersenarai} hari bersenarai sejak ${fmt(a.pertama)} · ${a.hariSekolah} hari persekolahan` : "Belum ada senarai keberadaan untuk tahun ini"}
        </span>
      </div>

      {/* angka utama */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
        {[
          { l: "Jumlah hari tiada", v: String(a.hariTiada), s: "Kursus/lain-lain + CRK + MC" },
          { l: "Kadar kehadiran", v: a.kadar == null ? "–" : `${(a.kadar * 100).toFixed(1)}%`, s: "pada hari bersenarai" },
          { l: "Guru pernah tiada", v: jumlahGuru ? `${a.bilGuru}/${jumlahGuru}` : String(a.bilGuru), s: "sekurang-kurangnya sehari" },
          { l: "Bulan tertinggi", v: adaData ? BULAN[a.bulanPuncak] : "–", s: adaData ? `${TIADA.reduce((n, k) => n + a.bulan[a.bulanPuncak][k], 0)} hari tiada` : "" },
        ].map((x) => (
          <div key={x.l} className="rounded-2xl bg-white border border-slate-100 px-4 py-3 min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 truncate">{x.l}</p>
            <p className="text-2xl font-black text-slate-900 leading-tight tabular-nums">{x.v}</p>
            <p className="text-[10px] text-slate-400 truncate">{x.s}</p>
          </div>
        ))}
      </div>

      {!adaData ? (
        <p className="rounded-2xl bg-white border border-slate-100 p-8 text-center text-sm text-slate-400">Tiada rekod keberadaan bagi tahun {tahun}. Analisis akan terbina apabila senarai harian ditampal.</p>
      ) : (
        <>
          {/* trend bulanan */}
          <Kotak tajuk={`Trend bulanan ${tahun} (bilangan hari)`}>
            <div className="flex flex-wrap gap-x-4 gap-y-1 mb-2">
              {KATEGORI.map((c) => (
                <span key={c.k} className="inline-flex items-center gap-1.5 text-[11px] text-slate-600">
                  <span className="w-2.5 h-2.5 rounded-sm" style={{ background: c.warna }} />{c.pendek}
                </span>
              ))}
            </div>
            <div ref={refCarta} className="h-[260px] w-full">
              {lebarCarta > 0 && (
                <BarChart width={lebarCarta} height={260} data={a.bulan} margin={{ top: 8, right: 4, bottom: 0, left: -6 }} barCategoryGap="22%">
                  <CartesianGrid vertical={false} stroke="#eef0f3" />
                  <XAxis dataKey="bulan" tickLine={false} axisLine={{ stroke: "#e2e8f0" }} tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#94a3b8" }} width={36} />
                  <Tooltip content={<TooltipBulan />} cursor={{ fill: "rgba(100,116,139,0.08)" }} />
                  {KATEGORI.map((c, i) => (
                    <Bar key={c.k} dataKey={c.k} stackId="a" fill={c.warna} stroke="#ffffff" strokeWidth={2}
                      radius={i === KATEGORI.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]} isAnimationActive={false} />
                  ))}
                </BarChart>
              )}
            </div>
          </Kotak>

          <div className="grid lg:grid-cols-2 gap-3">
            {/* pecahan kategori */}
            <Kotak tajuk="Pecahan mengikut kategori">
              <div className="space-y-2.5">
                {KATEGORI.map((c) => {
                  const n = a.jumlah[c.k];
                  return (
                    <div key={c.k} className="text-xs">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: c.warna }} />
                        <span className="flex-1 text-slate-700 font-semibold truncate">{c.label}</span>
                        <b className="tabular-nums text-slate-900">{n}</b>
                        <span className="w-10 text-right tabular-nums text-slate-400">{jumKat ? Math.round((n / jumKat) * 100) : 0}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${jumKat ? (n / jumKat) * 100 : 0}%`, background: c.warna }} />
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="mt-3 text-[10px] text-slate-400">Jumlah {jumKat} rekod-hari. Keluar & lewat tidak dikira sebagai tidak hadir.</p>
            </Kotak>

            {/* hari dalam minggu */}
            <Kotak tajuk="Hari tiada mengikut hari dalam minggu">
              <div className="space-y-2">
                {a.ikutHari.map((h) => {
                  const n = TIADA.reduce((s, k) => s + h[k], 0);
                  return (
                    <div key={h.hari} className="flex items-center gap-2 text-xs" title={`${h.hari}: Kursus/lain-lain ${h.Kursus}, CRK ${h.CRK}, MC ${h.MC}`}>
                      <span className="w-14 text-slate-600 font-semibold">{h.hari}</span>
                      <div className="flex-1 h-5 flex gap-[2px] rounded-md overflow-hidden bg-slate-50">
                        {TIADA.map((k) => h[k] > 0 && (
                          <div key={k} style={{ width: `${(h[k] / maksHari) * 100}%`, background: KATEGORI.find((c) => c.k === k)!.warna }} />
                        ))}
                      </div>
                      <b className="w-8 text-right tabular-nums text-slate-900">{n}</b>
                    </div>
                  );
                })}
              </div>
              <p className="mt-3 text-[10px] text-slate-400">Warna: Kursus/lain-lain, CRK, MC (seperti petunjuk di atas). Berguna untuk melihat corak, cth. MC kerap pada hari tertentu.</p>
            </Kotak>
          </div>

          <div className="grid lg:grid-cols-3 gap-3">
            {/* guru paling kerap tiada */}
            <Kotak tajuk="10 guru paling banyak hari tiada" className="lg:col-span-2">
              <div className="space-y-2">
                {a.teratas.map((g, i) => (
                  <div key={g.nama} className="flex items-center gap-2 text-xs" title={`Kursus/lain-lain ${g.k.Kursus} · CRK ${g.k.CRK} · MC ${g.k.MC}`}>
                    <span className="w-5 text-right text-slate-400 tabular-nums">{i + 1}</span>
                    <span className="w-[38%] sm:w-[34%] truncate font-semibold text-slate-800">{g.nama}</span>
                    <div className="flex-1 h-4 flex gap-[2px]">
                      {TIADA.map((k) => g.k[k] > 0 && (
                        <div key={k} className="h-full first:rounded-l last:rounded-r" style={{ width: `${(g.k[k] / maksTeratas) * 100}%`, background: KATEGORI.find((c) => c.k === k)!.warna }} />
                      ))}
                    </div>
                    <b className="w-8 text-right tabular-nums text-slate-900">{g.tiada}</b>
                  </div>
                ))}
              </div>
            </Kotak>

            {/* lewat & keluar */}
            <div className="space-y-3 min-w-0">
              {([["Paling kerap lewat", a.lewat, "Lewat"], ["Paling kerap mohon keluar", a.keluar, "Keluar"]] as const).map(([t, s, k]) => (
                <Kotak key={t} tajuk={t}>
                  {s.length ? (
                    <div className="space-y-1.5">
                      {s.map((g) => (
                        <div key={g.nama} className="flex items-center gap-2 text-xs">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ background: KATEGORI.find((c) => c.k === k)!.warna }} />
                          <span className="flex-1 truncate text-slate-700">{g.nama}</span>
                          <b className="tabular-nums text-slate-900">{g.k[k]}×</b>
                        </div>
                      ))}
                    </div>
                  ) : <p className="text-xs text-slate-400">Tiada rekod.</p>}
                </Kotak>
              ))}
            </div>
          </div>

          {/* jadual bulanan (paparan jadual bagi carta) */}
          <Kotak tajuk="Jadual bulanan">
            <div className="overflow-x-auto">
              <table className="w-full text-xs min-w-[560px]">
                <thead className="text-[10px] uppercase text-slate-500">
                  <tr><th className="text-left py-1.5 pr-2">Kategori</th>{BULAN.map((b) => <th key={b} className="px-1 text-center">{b}</th>)}<th className="pl-2 text-center">Jumlah</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {KATEGORI.map((c) => (
                    <tr key={c.k}>
                      <td className="py-1.5 pr-2 font-semibold text-slate-700 whitespace-nowrap"><span className="inline-block w-2 h-2 rounded-sm mr-1.5" style={{ background: c.warna }} />{c.pendek}</td>
                      {a.bulan.map((b) => <td key={b.bulan} className={`px-1 text-center tabular-nums ${b[c.k] ? "text-slate-800" : "text-slate-200"}`}>{b[c.k] || "–"}</td>)}
                      <td className="pl-2 text-center font-black tabular-nums text-slate-900">{a.jumlah[c.k]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Kotak>
        </>
      )}
    </div>
  );
};

export default AnalisisKeberadaan;
