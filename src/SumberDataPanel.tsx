import React, { useMemo, useState } from "react";
import {
  BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip as RTooltip, LabelList,
} from "recharts";
import {
  Database, Link as LinkIcon, Upload, RefreshCw, Trash2, ExternalLink, Users, GraduationCap,
  Search, Printer, CheckCircle2, AlertTriangle, Loader2, BarChart3,
} from "lucide-react";
import {
  Jadual, KonfigSumber, Sumber, simpanKonfig, apiUrl, failKeBase64, cariLajur, lajurNama, jantinaDariKP, labelFormat, normalJantina,
} from "./dataSource";

type Jenis = "guru" | "murid";

// ---------------------------------------------------------------------------
// Pengiraan statistik automatik ikut lajur jadual
// ---------------------------------------------------------------------------
const ABAI = /(^|\b)(bil|no\.?|nombor|nama|name|ic|kp|kad ?pengenalan|mykad|daftar|e-?mel|email|telefon|tel|hp|phone|alamat|address|gambar|foto|image|catatan|tarikh lahir|dob|id)(\b|$)/i;

type Taburan = { lajur: string; data: { nama: string; nilai: number }[]; unik: number; terbitan?: boolean };

const kiraTaburan = (rows: Record<string, string>[], lajur: string): Taburan["data"] => {
  const m = new Map<string, number>();
  rows.forEach((r) => {
    const v = (r[lajur] || "").trim();
    if (!v) return;
    const k = v.toUpperCase();
    m.set(k, (m.get(k) || 0) + 1);
  });
  return [...m.entries()].map(([nama, nilai]) => ({ nama, nilai })).sort((a, b) => b.nilai - a.nilai);
};

export const janaStatistik = (j: Jadual) => {
  const n = j.rows.length;
  const taburan: Taburan[] = [];
  const kp = cariLajur(j.headers, ["no kp", "no. kp", "kad pengenalan", "no kad pengenalan", "mykad", "ic", "kp"], ["kadpengenalan", "mykad"]);
  let jantina = cariLajur(j.headers, ["jantina", "gender", "sex"], ["jantina"]);
  let rows = j.rows;

  // Jantina diterbitkan daripada No. KP jika tiada lajur jantina
  if (!jantina && kp) {
    rows = rows.map((r) => ({ ...r, "Jantina (dari No. KP)": jantinaDariKP(r[kp] || "") }));
    if (rows.some((r) => r["Jantina (dari No. KP)"])) jantina = "Jantina (dari No. KP)";
  }

  // Tingkatan diterbitkan daripada kelas seperti "5 BUDAYAWAN" / "T4 Bestari"
  let kelas = cariLajur(j.headers, ["tingkatan", "kelas", "ting", "tahun"], ["tingkatan", "kelas"]);
  let tambahan: string[] = jantina && !j.headers.includes(jantina) ? [jantina] : [];
  if (kelas) {
    const corak = /^\s*(?:t(?:ing(?:katan)?)?\.?\s*)?([1-6])\s*[a-z]/i;
    const padan = rows.filter((r) => corak.test(r[kelas!] || "")).length;
    if (padan >= rows.length * 0.6) {
      const k = kelas;
      rows = rows.map((r) => {
        const m = (r[k] || "").match(corak);
        return { ...r, "Tingkatan": m ? `TINGKATAN ${m[1]}` : "" };
      });
      if (!j.headers.includes("Tingkatan")) {
        tambahan.push("Tingkatan");
        kelas = "Tingkatan";
      }
    }
  }
  // Seragamkan jantina (L/P -> LELAKI/PEREMPUAN)
  if (jantina && j.headers.includes(jantina)) {
    const jl = jantina;
    rows = rows.map((r) => ({ ...r, [jl]: normalJantina(r[jl] || "") }));
  }
  const headers = [...tambahan, ...j.headers];
  for (const h of headers) {
    if (!tambahan.includes(h) && ABAI.test(h)) continue;
    const data = kiraTaburan(rows, h);
    const unik = data.length;
    const terisi = data.reduce((a, b) => a + b.nilai, 0);
    if (unik < 2 || unik > 40 || terisi < n * 0.3) continue;
    if (unik > Math.max(6, n * 0.6)) continue; // terlalu unik = bukan kategori
    taburan.push({ lajur: h, data, unik, terbitan: tambahan.includes(h) });
  }

  // Jadual silang: Tingkatan/Kelas x Jantina
  let silang: { baris: string[]; lajur: string[]; sel: Record<string, Record<string, number>>; namaBaris: string; namaLajur: string } | null = null;
  if (kelas && jantina) {
    const sel: Record<string, Record<string, number>> = {};
    const lajurSet = new Set<string>();
    rows.forEach((r) => {
      const b = (r[kelas] || "").trim().toUpperCase() || "(TIADA)";
      const l = (r[jantina!] || "").trim().toUpperCase() || "(TIADA)";
      lajurSet.add(l);
      sel[b] = sel[b] || {};
      sel[b][l] = (sel[b][l] || 0) + 1;
    });
    const baris = Object.keys(sel).sort((a, b) => a.localeCompare(b, "ms", { numeric: true }));
    if (baris.length >= 2 && baris.length <= 60) {
      silang = { baris, lajur: [...lajurSet].sort(), sel, namaBaris: kelas, namaLajur: jantina };
    }
  }
  return { n, taburan, silang, rows };
};

// ---------------------------------------------------------------------------
// Carta taburan (satu siri, satu warna)
// ---------------------------------------------------------------------------
const WARNA = "#6366f1";
const CartaTaburan: React.FC<{ t: Taburan; jumlah: number }> = ({ t, jumlah }) => {
  const MAX = 12;
  const data = t.data.length > MAX
    ? [...t.data.slice(0, MAX - 1), { nama: `LAIN-LAIN (${t.data.length - MAX + 1})`, nilai: t.data.slice(MAX - 1).reduce((a, b) => a + b.nilai, 0) }]
    : t.data;
  const tinggi = Math.max(120, data.length * 34 + 20);
  const sempit = typeof window !== "undefined" && window.innerWidth < 640;
  return (
    <div className="neu-inset rounded-2xl p-4 sm:p-5 break-inside-avoid">
      <div className="flex items-baseline justify-between gap-3 mb-3">
        <h4 className="font-bold text-gray-800 text-sm uppercase tracking-wide">{t.lajur}</h4>
        <span className="text-[11px] text-gray-500 font-medium shrink-0">{t.unik} kategori</span>
      </div>
      <div style={{ height: tinggi }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 0, right: sempit ? 72 : 84, bottom: 0, left: 0 }} barCategoryGap={6}>
            <XAxis type="number" hide allowDecimals={false} />
            <YAxis type="category" dataKey="nama" width={sempit ? 92 : 130} tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
            <RTooltip
              cursor={{ fill: "rgba(99,102,241,0.08)" }}
              formatter={(v: any) => [`${v} (${((Number(v) / jumlah) * 100).toFixed(1)}%)`, "Bilangan"]}
              contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0", fontSize: 12 }}
            />
            <Bar dataKey="nilai" fill={WARNA} radius={[0, 4, 4, 0]} maxBarSize={22}>
              <LabelList
                dataKey="nilai"
                position="right"
                style={{ fontSize: 11, fill: "#334155", fontWeight: 600, whiteSpace: "nowrap" }}
                formatter={(v: any) => `${v} · ${Math.round((Number(v) / jumlah) * 100)}%`}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      {t.terbitan && <p className="text-[10px] text-gray-500 mt-2">* Diterbitkan secara automatik daripada {t.lajur.includes("KP") ? "digit akhir No. KP" : "nama kelas"}</p>}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Paparan statistik penuh untuk satu jadual
// ---------------------------------------------------------------------------
export const StatistikJadual = ({ jadual, tajuk }: { jadual: Jadual; tajuk: string }) => {
  const s = useMemo(() => janaStatistik(jadual), [jadual]);
  const [cari, setCari] = useState("");
  const nama = lajurNama(jadual.headers);
  const ditapis = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return q ? jadual.rows.filter((r) => Object.values(r).some((v) => v.toLowerCase().includes(q))) : jadual.rows;
  }, [cari, jadual]);

  const ringkas = s.taburan.slice(0, 3).map((t) => ({ lajur: t.lajur, teratas: t.data[0] }));

  return (
    <div className="space-y-6">
      {/* Kad ringkasan */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="neu-inset rounded-2xl p-5">
          <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">Jumlah {tajuk}</p>
          <p className="text-3xl font-black text-gray-900 mt-1">{s.n.toLocaleString("ms-MY")}</p>
        </div>
        {ringkas.map((r) => (
          <div key={r.lajur} className="neu-inset rounded-2xl p-5 min-w-0">
            <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider truncate">{r.lajur} terbanyak</p>
            <p className="text-lg font-black text-gray-900 mt-1 truncate" title={r.teratas.nama}>{r.teratas.nama}</p>
            <p className="text-xs text-gray-500 font-medium">{r.teratas.nilai} ({Math.round((r.teratas.nilai / s.n) * 100)}%)</p>
          </div>
        ))}
      </div>

      {/* Jadual silang */}
      {s.silang && (
        <div className="neu-inset rounded-2xl p-5 overflow-x-auto">
          <h4 className="font-bold text-gray-800 text-sm uppercase tracking-wide mb-3">
            {s.silang.namaBaris} × {s.silang.namaLajur}
          </h4>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[10px] text-gray-500 uppercase tracking-wider">
                <th className="text-left p-2">{s.silang.namaBaris}</th>
                {s.silang.lajur.map((l) => <th key={l} className="text-right p-2">{l}</th>)}
                <th className="text-right p-2">Jumlah</th>
              </tr>
            </thead>
            <tbody>
              {s.silang.baris.map((b) => {
                const jum = s.silang!.lajur.reduce((a, l) => a + (s.silang!.sel[b][l] || 0), 0);
                return (
                  <tr key={b} className="border-t border-gray-200/60">
                    <td className="p-2 font-semibold text-gray-800">{b}</td>
                    {s.silang!.lajur.map((l) => <td key={l} className="p-2 text-right tabular-nums text-gray-700">{s.silang!.sel[b][l] || 0}</td>)}
                    <td className="p-2 text-right tabular-nums font-bold text-gray-900">{jum}</td>
                  </tr>
                );
              })}
              <tr className="border-t-2 border-gray-300">
                <td className="p-2 font-black text-gray-900">JUMLAH</td>
                {s.silang.lajur.map((l) => (
                  <td key={l} className="p-2 text-right tabular-nums font-bold text-gray-900">
                    {s.silang!.baris.reduce((a, b) => a + (s.silang!.sel[b][l] || 0), 0)}
                  </td>
                ))}
                <td className="p-2 text-right tabular-nums font-black text-gray-900">{s.n}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {/* Carta taburan setiap lajur */}
      {s.taburan.length > 0 ? (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {s.taburan.map((t) => <CartaTaburan key={t.lajur} t={t} jumlah={s.n} />)}
        </div>
      ) : (
        <p className="text-sm text-gray-500 italic">
          Tiada lajur kategori (cth. Jantina, Tingkatan, Bidang, Gred) dijumpai untuk dijadikan statistik.
        </p>
      )}

      {/* Data mentah */}
      <div className="neu-inset rounded-2xl p-5 print:hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
          <h4 className="font-bold text-gray-800 text-sm uppercase tracking-wide">Senarai {tajuk} ({ditapis.length})</h4>
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 z-10 pointer-events-none" />
            <input
              value={cari}
              onChange={(e) => setCari(e.target.value)}
              placeholder="Cari..."
              style={{ paddingLeft: 32 }} className="pr-3 py-2 neu-input text-sm w-full sm:w-56"
            />
          </div>
        </div>
        <div className="max-h-[420px] overflow-auto custom-scrollbar">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-white">
              <tr>
                <th className="p-2 text-left text-gray-500">#</th>
                {jadual.headers.map((h) => <th key={h} className="p-2 text-left text-gray-500 uppercase whitespace-nowrap">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {ditapis.slice(0, 300).map((r, i) => (
                <tr key={i} className="border-t border-gray-200/60">
                  <td className="p-2 text-gray-400">{i + 1}</td>
                  {jadual.headers.map((h) => (
                    <td key={h} className={`p-2 whitespace-nowrap ${h === nama ? "font-semibold text-gray-800" : "text-gray-600"}`}>{r[h]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {ditapis.length > 300 && <p className="text-[11px] text-gray-500 mt-2">Memaparkan 300 pertama. Guna carian untuk tapis.</p>}
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Kad tetapan sumber (admin)
// ---------------------------------------------------------------------------
const KadSumber = ({
  jenis, sumber, kataLaluan, onDisimpan, status,
}: {
  jenis: Jenis;
  sumber?: Sumber;
  kataLaluan: string;
  onDisimpan: (k: KonfigSumber) => void;
  status: { memuat: boolean; ralat: string; bilangan: number };
}) => {
  const [url, setUrl] = useState("");
  const [sibuk, setSibuk] = useState(false);
  const [mesej, setMesej] = useState("");
  const label = jenis === "guru" ? "Guru" : "Murid";
  const Ikon = jenis === "guru" ? Users : GraduationCap;

  const hantar = async (body: Parameters<typeof simpanKonfig>[1]) => {
    setSibuk(true);
    setMesej("");
    try {
      const k = await simpanKonfig(kataLaluan, body);
      onDisimpan(k);
      setUrl("");
      setMesej(body.padam ? "Sumber dibuang. Sistem kembali guna Google Sheet asal." : "Disimpan. Data terkini telah dimuatkan.");
    } catch (e: any) {
      setMesej(`Ralat: ${e.message}`);
    }
    setSibuk(false);
  };

  return (
    <div className="neu-inset rounded-3xl p-4 sm:p-6 space-y-4">
      <div className="flex items-center gap-3">
        <div className="p-2.5 neu-icon-wrapper rounded-xl text-indigo-500"><Ikon size={18} /></div>
        <div>
          <h4 className="font-bold text-gray-800">Senarai Nama {label}</h4>
          <p className="text-[11px] text-gray-500">Google Sheet, Excel (.xlsx/.csv), Word (.docx) atau PDF</p>
        </div>
      </div>

      {/* Sumber semasa */}
      <div className="rounded-2xl bg-white/60 p-4 text-sm space-y-1.5">
        {sumber ? (
          <>
            <div className="flex items-center gap-2 font-semibold text-gray-800">
              {status.memuat ? <Loader2 size={15} className="animate-spin text-indigo-500" />
                : status.ralat ? <AlertTriangle size={15} className="text-amber-500" />
                : <CheckCircle2 size={15} className="text-emerald-500" />}
              <span className="truncate">
                {sumber.namaFail || sumber.url}
              </span>
            </div>
            <p className="text-[11px] text-gray-500">
              {labelFormat[sumber.format || "auto"] || "Fail"} · dikemas kini {new Date(sumber.dikemaskini).toLocaleString("ms-MY")}
              {!status.memuat && !status.ralat && ` · ${status.bilangan} rekod`}
            </p>
            {status.ralat && <p className="text-[11px] text-amber-700">{status.ralat}</p>}
            <div className="flex gap-3 pt-1">
              <a href={apiUrl(sumber.url)} target="_blank" rel="noreferrer" className="text-xs font-bold text-indigo-600 inline-flex items-center gap-1">
                Buka fail asal <ExternalLink size={12} />
              </a>
              <button onClick={() => hantar({ jenis, padam: true })} disabled={sibuk} className="text-xs font-bold text-red-500 inline-flex items-center gap-1">
                <Trash2 size={12} /> Buang
              </button>
            </div>
          </>
        ) : (
          <p className="text-gray-500 text-xs">Belum ditetapkan. Sistem guna Google Sheet asal.</p>
        )}
      </div>

      {/* Kongsi pautan */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <LinkIcon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 z-10 pointer-events-none" />
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="Tampal pautan Google Sheet / Drive"
            style={{ paddingLeft: 32 }} className="w-full pr-3 py-2.5 neu-input text-sm"
          />
        </div>
        <button
          disabled={sibuk || !url.trim()}
          onClick={() => hantar({ jenis, url: url.trim() })}
          className="px-4 py-2.5 neu-button text-indigo-600 text-sm font-bold disabled:opacity-40"
        >
          Simpan
        </button>
      </div>

      {/* Muat naik fail */}
      <label className={`flex items-center justify-center gap-2 py-2.5 border-2 border-dashed border-indigo-200 rounded-xl text-sm font-bold text-indigo-600 cursor-pointer hover:bg-indigo-50/50 ${sibuk ? "opacity-40 pointer-events-none" : ""}`}>
        {sibuk ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
        Atau muat naik fail (maks 4MB)
        <input
          type="file"
          accept=".xlsx,.xls,.csv,.pdf,.docx"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            if (f.size > 4 * 1024 * 1024) { setMesej("Ralat: Fail melebihi 4MB. Kongsi melalui pautan Google Drive."); return; }
            hantar({ jenis, fail: { nama: f.name, jenisMime: f.type, base64: await failKeBase64(f) } });
          }}
        />
      </label>
      {mesej && <p className={`text-xs font-medium ${mesej.startsWith("Ralat") ? "text-red-600" : "text-emerald-700"}`}>{mesej}</p>}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Panel penuh dalam tab Admin
// ---------------------------------------------------------------------------
export const SumberDataPanel = ({
  kataLaluan, konfig, setKonfig, jadualGuru, jadualMurid, statusGuru, statusMurid, muatSemula,
}: {
  kataLaluan: string;
  konfig: KonfigSumber;
  setKonfig: (k: KonfigSumber) => void;
  jadualGuru: Jadual | null;
  jadualMurid: Jadual | null;
  statusGuru: { memuat: boolean; ralat: string };
  statusMurid: { memuat: boolean; ralat: string };
  muatSemula: () => void;
}) => {
  const [tab, setTab] = useState<Jenis>("murid");
  const jadual = tab === "guru" ? jadualGuru : jadualMurid;
  const st = tab === "guru" ? statusGuru : statusMurid;

  return (
    <div className="neu-glass p-4 sm:p-8 space-y-8 lg:col-span-2" id="statistik-data">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
          <Database size={20} className="text-indigo-500" />
          Sumber Data & Statistik Guru / Murid
        </h3>
        <button onClick={muatSemula} className="flex items-center gap-2 p-2 px-4 neu-button text-indigo-600 text-sm font-bold self-start">
          <RefreshCw size={16} /> Muat Semula Data
        </button>
      </div>

      <div className="p-5 neu-inset rounded-2xl text-sm text-indigo-800 bg-indigo-50/30 leading-relaxed">
        Kongsi senarai terkini di sini. Senarai ini menjadi <b>sumber utama</b> untuk kiraan GURU/MURID di Utama,
        tab Murid dan Borang Keberadaan. Untuk pautan Google, tetapkan perkongsian kepada
        <b> "Anyone with the link – Viewer"</b>. Pastikan fail ada baris tajuk seperti <b>NAMA</b>, <b>TINGKATAN</b>, <b>JANTINA</b>, <b>BIDANG</b>.
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <KadSumber jenis="guru" sumber={konfig.guru} kataLaluan={kataLaluan} onDisimpan={setKonfig}
          status={{ ...statusGuru, bilangan: jadualGuru?.rows.length || 0 }} />
        <KadSumber jenis="murid" sumber={konfig.murid} kataLaluan={kataLaluan} onDisimpan={setKonfig}
          status={{ ...statusMurid, bilangan: jadualMurid?.rows.length || 0 }} />
      </div>

      {/* Statistik */}
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
            <BarChart3 size={20} className="text-indigo-500" /> Statistik Keseluruhan
          </h3>
          <div className="flex items-center gap-2">
            <div className="flex p-1 neu-inset rounded-xl">
              {(["murid", "guru"] as Jenis[]).map((j) => (
                <button key={j} onClick={() => setTab(j)}
                  className={`px-4 py-1.5 rounded-lg text-sm font-bold transition-colors ${tab === j ? "bg-indigo-600 text-white" : "text-gray-600"}`}>
                  {j === "guru" ? "Guru" : "Murid"}
                </button>
              ))}
            </div>
            <button onClick={() => window.print()} className="p-2.5 neu-button text-gray-600" title="Cetak statistik">
              <Printer size={16} />
            </button>
          </div>
        </div>

        {st.memuat ? (
          <div className="flex items-center gap-2 text-sm text-gray-500 py-10 justify-center">
            <Loader2 size={18} className="animate-spin" /> Memuatkan data...
          </div>
        ) : jadual && jadual.rows.length ? (
          <StatistikJadual jadual={jadual} tajuk={tab === "guru" ? "Guru" : "Murid"} />
        ) : (
          <p className="text-sm text-gray-500 italic py-6 text-center">
            {st.ralat || "Tiada data. Kongsi pautan atau muat naik fail senarai di atas."}
          </p>
        )}
      </div>
    </div>
  );
};
