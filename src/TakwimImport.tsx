import React, { useState } from "react";
import { Upload, Link as LinkIcon, Loader2, FileText, ExternalLink, RefreshCw, CheckCircle2, AlertTriangle } from "lucide-react";
import { bacaFailGrid, muatGrid, failKeBase64, labelFormat, apiUrl } from "./dataSource";
import { takwimDariGrid, gridTakwimDariPdf, kategoriAcara, type AcaraTakwim, type SumberTakwim } from "./takwim";

const KAT = ["Pengurusan", "Kurikulum", "HEM", "Kokurikulum", "Kesenian", "Cuti", "Umum"];
const HEADER_TAKWIM = /tarikh|^tkh|^date$/i;
const fmt = (d: string) => {
  const [y, m, dd] = d.split("-");
  return `${dd}/${m}/${y}`;
};

type Pratonton = {
  acara: AcaraTakwim[];
  kolum: string[];
  format: string;
  asal: { jenis: "fail"; file: File } | { jenis: "pautan"; url: string };
};

export const TakwimImport = ({
  takwimEvents,
  sumber,
  onSimpan,
}: {
  takwimEvents: AcaraTakwim[];
  sumber?: SumberTakwim;
  onSimpan: (
    events: AcaraTakwim[] | undefined,
    extra?: { sumber?: { jenis: "pautan"; url: string; nama?: string } | null; fail?: { nama: string; jenisMime: string; base64: string } },
  ) => Promise<void>;
}) => {
  const [mod, setMod] = useState<"fail" | "pautan">("fail");
  const [url, setUrl] = useState("");
  const [sibuk, setSibuk] = useState(false);
  const [mesej, setMesej] = useState<{ ok: boolean; t: string } | null>(null);
  const [pra, setPra] = useState<Pratonton | null>(null);
  const [cara, setCara] = useState<"ganti" | "tambah">("ganti");

  const proses = async (asal: Pratonton["asal"]) => {
    setSibuk(true);
    setMesej(null);
    setPra(null);
    try {
      const tahunLalai = Number((asal.jenis === "fail" ? asal.file.name : asal.url).match(/20\d\d/)?.[0]) || new Date().getFullYear();
      const pilihan = { headerRe: HEADER_TAKWIM, pdfKeGrid: (pg: any) => gridTakwimDariPdf(pg, tahunLalai) };
      const { grid, format } =
        asal.jenis === "fail"
          ? await bacaFailGrid(asal.file, pilihan)
          : await muatGrid({ jenis: "pautan", url: asal.url, dikemaskini: "" }, pilihan);
      const h = takwimDariGrid(grid, tahunLalai);
      if (h.ralat) throw new Error(h.ralat);
      setPra({ acara: h.acara, kolum: h.kolum, format, asal });
    } catch (e: any) {
      setMesej({ ok: false, t: e.message || "Fail tidak dapat dibaca." });
    }
    setSibuk(false);
  };

  const simpan = async () => {
    if (!pra) return;
    setSibuk(true);
    try {
      const events = cara === "ganti" ? pra.acara : [...takwimEvents, ...pra.acara];
      let amaran = "";
      if (pra.asal.jenis === "fail") {
        // 1) simpan acara dahulu  2) muat naik bahan asal secara berasingan
        await onSimpan(events);
        const f = pra.asal.file;
        if (f.size > 4 * 1024 * 1024) amaran = " Bahan asal tidak disimpan kerana melebihi 4MB.";
        else {
          try {
            await onSimpan(undefined, { fail: { nama: f.name, jenisMime: f.type || "application/octet-stream", base64: await failKeBase64(f) } });
          } catch (e: any) {
            amaran = ` Namun bahan asal gagal dimuat naik (${e.message}).`;
          }
        }
      } else {
        await onSimpan(events, { sumber: { jenis: "pautan", url: pra.asal.url } });
      }
      setMesej({ ok: !amaran, t: `Berjaya disimpan: ${pra.acara.length} acara ${cara === "ganti" ? "(takwim lama digantikan)" : "ditambah"}.${amaran}` });
      setPra(null);
      setUrl("");
    } catch (e: any) {
      setMesej({ ok: false, t: e.message || "Gagal menyimpan takwim." });
    }
    setSibuk(false);
  };

  const kiraan = pra
    ? KAT.map((k) => ({ k, n: pra.acara.filter((a) => kategoriAcara(a) === k).length })).filter((x) => x.n)
    : [];

  return (
    <div className="p-4 sm:p-6 neu-inset rounded-2xl bg-indigo-50/30 space-y-5">
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
        <div className="flex-1">
          <p className="font-bold text-indigo-900 mb-1">Muat Naik Bahan Takwim</p>
          <p className="text-xs text-indigo-700 leading-relaxed">
            Terima <b>Excel (.xlsx), CSV, Word (.docx), PDF</b>, atau pautan <b>Google Sheet / Google Docs / Google Drive</b>.
            Jadual perlu ada kolum <b>TARIKH</b> dan kolum aktiviti mengikut kategori:{" "}
            <b>PENGURUSAN, KURIKULUM, HEM, KOKURIKULUM, KESENIAN</b> (atau AKTIVITI untuk umum).
            Julat tarikh seperti <i>5-9/1/2026</i> atau <i>5 Jan - 9 Jan 2026</i> dipecahkan kepada setiap hari.
          </p>
        </div>
        <div className="flex p-1 neu-inset rounded-xl shrink-0 self-start">
          {(["fail", "pautan"] as const).map((m) => (
            <button key={m} onClick={() => setMod(m)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${mod === m ? "bg-indigo-600 text-white" : "text-gray-600"}`}>
              {m === "fail" ? "Muat naik fail" : "Pautan Drive / Google"}
            </button>
          ))}
        </div>
      </div>

      {/* Bahan semasa */}
      {sumber && (
        <div className="flex flex-wrap items-center gap-3 text-xs bg-white/70 rounded-xl p-3">
          <FileText size={16} className="text-indigo-500" />
          <span className="font-semibold text-gray-800 truncate max-w-[50%]">Bahan semasa: {sumber.nama || sumber.url}</span>
          <span className="text-gray-500">dikemas kini {new Date(sumber.dikemaskini).toLocaleString("ms-MY")}</span>
          <a href={apiUrl(sumber.url)} target="_blank" rel="noreferrer" className="font-bold text-indigo-600 inline-flex items-center gap-1">
            Buka <ExternalLink size={12} />
          </a>
          {sumber.jenis === "pautan" && (
            <button disabled={sibuk} onClick={() => proses({ jenis: "pautan", url: sumber.url })}
              className="font-bold text-indigo-600 inline-flex items-center gap-1 disabled:opacity-40">
              <RefreshCw size={12} /> Segerak semula dari pautan
            </button>
          )}
        </div>
      )}

      {mod === "fail" ? (
        <label className={`flex items-center justify-center gap-2 py-4 border-2 border-dashed border-indigo-200 rounded-xl text-sm font-bold text-indigo-600 cursor-pointer hover:bg-indigo-50/60 ${sibuk ? "opacity-40 pointer-events-none" : ""}`}>
          {sibuk ? <Loader2 size={18} className="animate-spin" /> : <Upload size={18} />}
          Pilih fail takwim (.xlsx, .csv, .docx, .pdf)
          <input type="file" accept=".xlsx,.xls,.csv,.docx,.pdf" className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) proses({ jenis: "fail", file: f });
            }} />
        </label>
      ) : (
        <div className="flex gap-2">
          <div className="relative flex-1">
            <LinkIcon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 z-10 pointer-events-none" />
            <input value={url} onChange={(e) => setUrl(e.target.value)} style={{ paddingLeft: 32 }}
              placeholder="Tampal pautan Google Sheet / Docs / Drive (Anyone with the link)"
              className="w-full pr-3 py-2.5 neu-input text-sm" />
          </div>
          <button disabled={sibuk || !/^https:\/\//.test(url.trim())} onClick={() => proses({ jenis: "pautan", url: url.trim() })}
            className="px-4 py-2.5 neu-button text-indigo-600 text-sm font-bold disabled:opacity-40 inline-flex items-center gap-2">
            {sibuk && <Loader2 size={14} className="animate-spin" />} Baca
          </button>
        </div>
      )}

      {/* Pratonton */}
      {pra && (
        <div className="bg-white/80 rounded-2xl p-4 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-bold text-gray-800">
              {pra.acara.length} acara dijumpai{" "}
              <span className="text-xs font-medium text-gray-500">
                ({labelFormat[pra.format] || pra.format} · {fmt(pra.acara[0].date)} hingga {fmt(pra.acara[pra.acara.length - 1].date)})
              </span>
            </p>
            <p className="text-[11px] text-gray-500">Kolum dikesan: {pra.kolum.join(", ")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {kiraan.map(({ k, n }) => (
              <span key={k} className="px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-bold border border-indigo-100">
                {k}: {n}
              </span>
            ))}
          </div>
          <div className="max-h-60 overflow-auto custom-scrollbar">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-white">
                <tr className="text-[10px] text-gray-500 uppercase">
                  <th className="p-2 text-left">Tarikh</th><th className="p-2 text-left">Kategori</th><th className="p-2 text-left">Aktiviti</th><th className="p-2 text-left">Jenis</th>
                </tr>
              </thead>
              <tbody>
                {pra.acara.slice(0, 40).map((a) => (
                  <tr key={a.id} className="border-t border-gray-100">
                    <td className="p-2 whitespace-nowrap text-gray-600">{fmt(a.date)}</td>
                    <td className="p-2 font-semibold text-indigo-700">{kategoriAcara(a)}</td>
                    <td className="p-2 text-gray-800">{a.title}</td>
                    <td className="p-2 text-gray-500">{a.type}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {pra.acara.length > 40 && <p className="text-[11px] text-gray-500 p-2">… dan {pra.acara.length - 40} lagi.</p>}
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex gap-4 text-xs font-semibold text-gray-700">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="radio" checked={cara === "ganti"} onChange={() => setCara("ganti")} /> Gantikan takwim sedia ada ({takwimEvents.length})
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="radio" checked={cara === "tambah"} onChange={() => setCara("tambah")} /> Tambah kepada sedia ada
              </label>
            </div>
            <div className="flex gap-2">
              <button onClick={() => setPra(null)} className="px-4 py-2 neu-button text-gray-500 text-sm font-bold">Batal</button>
              <button onClick={simpan} disabled={sibuk}
                className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold inline-flex items-center gap-2 disabled:opacity-50">
                {sibuk && <Loader2 size={14} className="animate-spin" />} Simpan Takwim
              </button>
            </div>
          </div>
        </div>
      )}

      {mesej && (
        <p className={`text-xs font-medium flex items-center gap-1.5 ${mesej.ok ? "text-emerald-700" : "text-red-600"}`}>
          {mesej.ok ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />} {mesej.t}
        </p>
      )}
    </div>
  );
};
