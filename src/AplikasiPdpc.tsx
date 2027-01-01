// Aplikasi PdPC secara digital — aplikasi pembelajaran yang dibina guru untuk murid SSeMJ.
// Admin: muat naik ikon, nama aplikasi & pautan web -> Simpan -> terus dipaparkan di Utama.
import React, { useRef, useState } from "react";
import { GraduationCap, ImagePlus, Loader2, Pencil, Plus, Trash2, X, Check, ArrowUp, ArrowDown, ExternalLink } from "lucide-react";
import { apiUrl, fetchApi } from "./dataSource";
import { kecilkanGambar } from "./ikonAplikasi";

export type AplikasiPdpc = { id: string; nama: string; url: string; ikon: string; dikemaskini?: string };

export const ambilAplikasiPdpc = async (): Promise<AplikasiPdpc[] | null> => {
  try {
    const r = await fetch(apiUrl("/api/pdpc"), { cache: "no-store" });
    if (!r.ok || !(r.headers.get("content-type") || "").includes("json")) return null;
    const d = await r.json();
    return Array.isArray(d) ? d : null;
  } catch { return null; }
};
const hantar = async (kataLaluan: string, body: object): Promise<AplikasiPdpc[]> => {
  const r = await fetchApi("/api/pdpc", { method: "POST", headers: { "content-type": "application/json", "x-admin-password": kataLaluan }, body: JSON.stringify(body) });
  const d = (r.headers.get("content-type") || "").includes("json") ? await r.json() : null;
  if (!r.ok || !Array.isArray(d)) throw new Error(d?.ralat || `Gagal menyimpan (kod ${r.status}).`);
  return d;
};

type Borang = { id?: string; nama: string; url: string; ikon: string };
const KOSONG: Borang = { nama: "", url: "", ikon: "" };

export const UrusAplikasiPdpc = ({ kataLaluan, senarai, onBerubah }: { kataLaluan: string; senarai: AplikasiPdpc[]; onBerubah: (s: AplikasiPdpc[]) => void }) => {
  const [borang, setBorang] = useState<Borang>(KOSONG);
  const [sibuk, setSibuk] = useState(false);
  const [ralat, setRalat] = useState("");
  const [berjaya, setBerjaya] = useState("");
  const failRef = useRef<HTMLInputElement>(null);

  const pilihIkon = async (f?: File) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) { setRalat("Sila pilih fail gambar (PNG, JPG, WEBP atau SVG)."); return; }
    setRalat("");
    try { setBorang((b) => ({ ...b, ikon: "" })); const d = await kecilkanGambar(f, 256); setBorang((b) => ({ ...b, ikon: d })); }
    catch { setRalat("Gambar tidak dapat dibaca. Cuba fail lain."); }
  };
  const simpan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!borang.nama.trim() || !borang.url.trim()) { setRalat("Isi nama aplikasi dan pautan web."); return; }
    setSibuk(true); setRalat(""); setBerjaya("");
    try {
      const s = await hantar(kataLaluan, { aksi: "simpan", aplikasi: borang });
      onBerubah(s);
      setBerjaya(borang.id ? `“${borang.nama.trim()}” dikemas kini.` : `“${borang.nama.trim()}” ditambah dan kini dipaparkan di halaman Utama.`);
      setBorang(KOSONG);
      if (failRef.current) failRef.current.value = "";
    } catch (er: any) { setRalat(er.message); }
    setSibuk(false);
  };
  const padam = async (a: AplikasiPdpc) => {
    if (!window.confirm(`Padam aplikasi “${a.nama}”?`)) return;
    try { onBerubah(await hantar(kataLaluan, { aksi: "padam", id: a.id })); if (borang.id === a.id) setBorang(KOSONG); }
    catch (er: any) { setRalat(er.message); }
  };
  const alih = async (i: number, arah: -1 | 1) => {
    const j = i + arah;
    if (j < 0 || j >= senarai.length) return;
    const ids = senarai.map((x) => x.id);
    [ids[i], ids[j]] = [ids[j], ids[i]];
    try { onBerubah(await hantar(kataLaluan, { aksi: "susun", ids })); } catch (er: any) { setRalat(er.message); }
  };

  return (
    <div className="neu-glass p-4 sm:p-6 space-y-4 lg:col-span-2 min-w-0">
      <div className="flex items-center gap-2">
        <span className="p-2 rounded-xl bg-fuchsia-50 text-fuchsia-600"><GraduationCap size={18} /></span>
        <div className="min-w-0">
          <h3 className="font-bold text-gray-800 leading-tight">Aplikasi PdPC secara digital</h3>
          <p className="text-[11px] text-slate-500">Tambah aplikasi pembelajaran untuk murid. Selepas Simpan, aplikasi terus dipaparkan di halaman Utama.</p>
        </div>
      </div>

      <form onSubmit={simpan} className="rounded-2xl bg-white border border-slate-100 p-4 grid gap-3 sm:grid-cols-[auto_1fr]">
        {/* ikon */}
        <div className="flex sm:flex-col items-center gap-3">
          <button type="button" onClick={() => failRef.current?.click()}
            className="w-20 h-20 rounded-2xl border-2 border-dashed border-slate-300 hover:border-fuchsia-400 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0" title="Muat naik ikon">
            {borang.ikon ? <img src={borang.ikon} alt="" className="w-full h-full object-contain p-1.5" /> : <ImagePlus size={24} className="text-slate-400" />}
          </button>
          <div className="text-[11px] text-slate-500 sm:text-center">
            <button type="button" onClick={() => failRef.current?.click()} className="font-bold text-fuchsia-600">{borang.ikon ? "Tukar ikon" : "Muat naik ikon"}</button>
            {borang.ikon && <> · <button type="button" onClick={() => setBorang({ ...borang, ikon: "" })} className="text-slate-400 hover:text-red-600">Buang</button></>}
            <p className="text-[10px] text-slate-400">PNG/JPG, segi empat</p>
          </div>
          <input ref={failRef} type="file" accept="image/*" className="hidden" onChange={(e) => pilihIkon(e.target.files?.[0])} />
        </div>
        {/* nama & pautan */}
        <div className="space-y-2.5 min-w-0">
          <label className="block">
            <span className="text-[11px] font-bold text-slate-600">Nama aplikasi</span>
            <input value={borang.nama} onChange={(e) => setBorang({ ...borang, nama: e.target.value })} maxLength={80} placeholder="cth. Kuiz Teori Muzik T1"
              className="mt-1 w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-fuchsia-200" />
          </label>
          <label className="block">
            <span className="text-[11px] font-bold text-slate-600">Pautan web</span>
            <input value={borang.url} onChange={(e) => setBorang({ ...borang, url: e.target.value })} inputMode="url" autoCapitalize="none" autoCorrect="off" placeholder="https://..."
              className="mt-1 w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-fuchsia-200" />
          </label>
          {ralat && <p className="text-xs font-semibold text-red-600">{ralat}</p>}
          {berjaya && <p className="text-xs font-semibold text-emerald-600">{berjaya}</p>}
          <div className="flex flex-wrap gap-2 pt-1">
            <button type="submit" disabled={sibuk} className="px-5 py-2.5 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-700 text-white text-sm font-bold inline-flex items-center gap-2 disabled:opacity-50">
              {sibuk ? <Loader2 size={15} className="animate-spin" /> : borang.id ? <Check size={15} /> : <Plus size={15} />} {borang.id ? "Simpan perubahan" : "Simpan"}
            </button>
            {borang.id && <button type="button" onClick={() => { setBorang(KOSONG); setRalat(""); }} className="px-4 py-2.5 rounded-xl text-sm font-bold text-slate-500 hover:bg-slate-100 inline-flex items-center gap-1"><X size={14} /> Batal</button>}
          </div>
        </div>
      </form>

      {/* senarai sedia ada */}
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">Dipaparkan di Utama ({senarai.length})</p>
        {senarai.length ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {senarai.map((a, i) => (
              <div key={a.id} className={`flex items-center gap-3 p-2.5 rounded-xl bg-white border ${borang.id === a.id ? "border-fuchsia-300 ring-2 ring-fuchsia-100" : "border-slate-100"}`}>
                <span className="w-11 h-11 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center overflow-hidden shrink-0">
                  {a.ikon ? <img src={a.ikon} alt="" className="w-full h-full object-contain p-1" /> : <GraduationCap size={18} className="text-fuchsia-400" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-800 truncate">{a.nama}</p>
                  <a href={a.url} target="_blank" rel="noreferrer" className="text-[11px] text-slate-400 hover:text-fuchsia-600 truncate inline-flex items-center gap-1 max-w-full">
                    <span className="truncate">{a.url.replace(/^https?:\/\//, "")}</span><ExternalLink size={10} className="shrink-0" />
                  </a>
                </div>
                <div className="flex items-center text-slate-400 shrink-0">
                  <button onClick={() => alih(i, -1)} disabled={i === 0} className="p-1.5 rounded-lg hover:bg-slate-100 disabled:opacity-30" title="Naik"><ArrowUp size={13} /></button>
                  <button onClick={() => alih(i, 1)} disabled={i === senarai.length - 1} className="p-1.5 rounded-lg hover:bg-slate-100 disabled:opacity-30" title="Turun"><ArrowDown size={13} /></button>
                  <button onClick={() => { setBorang({ id: a.id, nama: a.nama, url: a.url, ikon: a.ikon }); setRalat(""); setBerjaya(""); }} className="p-1.5 rounded-lg hover:bg-fuchsia-50 hover:text-fuchsia-600" title="Edit"><Pencil size={13} /></button>
                  <button onClick={() => padam(a)} className="p-1.5 rounded-lg hover:bg-red-50 hover:text-red-600" title="Padam"><Trash2 size={13} /></button>
                </div>
              </div>
            ))}
          </div>
        ) : <p className="text-xs text-slate-400 italic">Belum ada aplikasi PdPC.</p>}
      </div>
    </div>
  );
};
