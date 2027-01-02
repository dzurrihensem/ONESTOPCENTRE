// Tutorial video: cara guna S1STEN & aplikasi dalam S1STEN.
// Admin tampal pautan Google Drive (atau YouTube) -> guru pilih aplikasi -> main terus dalam S1STEN -> Suka.
import React, { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { PlayCircle, Play, Search, ThumbsUp, Eye, X, Loader2, Plus, Check, Pencil, Trash2, ExternalLink, Clapperboard, Info } from "lucide-react";
import { apiUrl, fetchApi } from "./dataSource";

export type Tutorial = { id: string; tajuk: string; aplikasi: string; url: string; keterangan: string; dikemaskini?: string };
type DataTutorial = { tutorial: Tutorial[]; suka: Record<string, number>; tonton: Record<string, number>; disukai: string[] };

// ---------- utiliti video ----------
export const videoDari = (url: string): { jenis: "drive" | "youtube"; id: string } | null => {
  const u = (url || "").trim();
  let m = u.match(/drive\.google\.com\/(?:file\/d\/|uc\?(?:[^#]*&)?id=|open\?(?:[^#]*&)?id=)([\w-]{10,})/i) || u.match(/docs\.google\.com\/[^?#]*\/d\/([\w-]{10,})/i);
  if (m) return { jenis: "drive", id: m[1] };
  m = u.match(/(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/i);
  if (m) return { jenis: "youtube", id: m[1] };
  return null;
};
const urlMain = (url: string) => {
  const v = videoDari(url);
  if (!v) return "";
  return v.jenis === "drive" ? `https://drive.google.com/file/d/${v.id}/preview` : `https://www.youtube-nocookie.com/embed/${v.id}?autoplay=1&rel=0&modestbranding=1`;
};
const urlGambar = (url: string) => {
  const v = videoDari(url);
  if (!v) return "";
  return v.jenis === "drive" ? `https://drive.google.com/thumbnail?id=${v.id}&sz=w640` : `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`;
};

const idPeranti = () => {
  try {
    let p = localStorage.getItem("s1sten-peranti");
    if (!p) { p = `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`; localStorage.setItem("s1sten-peranti", p); }
    return p;
  } catch { return `p${Math.random().toString(36).slice(2, 14)}`; }
};

export const ambilTutorial = async (): Promise<DataTutorial | null> => {
  try {
    const r = await fetch(apiUrl(`/api/tutorial?peranti=${encodeURIComponent(idPeranti())}`), { cache: "no-store" });
    if (!r.ok || !(r.headers.get("content-type") || "").includes("json")) return null;
    const d = await r.json();
    return Array.isArray(d?.tutorial) ? d : null;
  } catch { return null; }
};
const hantar = async (body: object, kataLaluan?: string) => {
  const r = await fetchApi("/api/tutorial", {
    method: "POST",
    headers: { "content-type": "application/json", ...(kataLaluan ? { "x-admin-password": kataLaluan } : {}) },
    body: JSON.stringify(body),
  });
  const d = (r.headers.get("content-type") || "").includes("json") ? await r.json() : null;
  if (!r.ok || !d || d.ralat) throw new Error(d?.ralat || `Gagal (kod ${r.status}).`);
  return d;
};

// ---------- gambar kecil video ----------
const GambarVideo = ({ url, className = "" }: { url: string; className?: string }) => {
  const [gagal, setGagal] = useState(false);
  const src = urlGambar(url);
  return (
    <div className={`relative bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-500 overflow-hidden ${className}`}>
      {src && !gagal && <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setGagal(true)} className="absolute inset-0 w-full h-full object-cover" />}
      {(gagal || !src) && <Clapperboard size={34} className="absolute inset-0 m-auto text-white/60" />}
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-sm flex items-center justify-center text-white shadow-lg group-hover:scale-110 group-hover:bg-indigo-600 transition-all">
          <Play size={20} className="ml-0.5" fill="currentColor" />
        </span>
      </span>
    </div>
  );
};

// ---------- pemain video ----------
const PemainVideo = ({ t, suka, disukai, tonton, onSuka, onTutup }: {
  t: Tutorial; suka: number; disukai: boolean; tonton: number; onSuka: () => void; onTutup: () => void;
}) => {
  const [dimuat, setDimuat] = useState(false);
  const [goyang, setGoyang] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onTutup();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onTutup]);
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="fixed inset-0 z-[120] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-0 sm:p-6" onClick={onTutup}>
      <motion.div initial={{ scale: 0.96, y: 12 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.96, y: 12 }}
        className="w-full max-w-4xl bg-white sm:rounded-3xl overflow-hidden shadow-2xl max-h-full overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-100">
          <PlayCircle size={18} className="text-indigo-600 shrink-0" />
          <p className="font-bold text-slate-800 text-sm truncate flex-1">{t.tajuk}</p>
          <button onClick={onTutup} className="p-2 -mr-2 rounded-full hover:bg-slate-100 text-slate-500" aria-label="Tutup"><X size={18} /></button>
        </div>
        <div className="relative bg-black aspect-video">
          {!dimuat && <Loader2 size={30} className="absolute inset-0 m-auto text-white/70 animate-spin" />}
          <iframe src={urlMain(t.url)} title={t.tajuk} onLoad={() => setDimuat(true)} allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowFullScreen
            className="absolute inset-0 w-full h-full border-0" />
        </div>
        <div className="p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 text-[11px] font-bold">{t.aplikasi}</span>
            <span className="text-[11px] text-slate-400 inline-flex items-center gap-1"><Eye size={12} /> {tonton} tontonan</span>
          </div>
          {t.keterangan && <p className="text-sm text-slate-600 whitespace-pre-line">{t.keterangan}</p>}
          {/* Suka selepas menonton */}
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-slate-50 border border-slate-100 p-3">
            <p className="text-sm font-semibold text-slate-700 flex-1 min-w-[10rem]">{disukai ? "Terima kasih! Anda menyukai tutorial ini." : "Dah tonton? Tekan Suka jika tutorial ini membantu."}</p>
            <motion.button onClick={() => { setGoyang(true); onSuka(); }} onAnimationComplete={() => setGoyang(false)}
              animate={goyang ? { scale: [1, 1.18, 1] } : { scale: 1 }} transition={{ duration: 0.3 }}
              className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-bold transition-colors ${disukai ? "bg-indigo-600 text-white shadow-md shadow-indigo-200" : "bg-white border border-slate-200 text-slate-700 hover:border-indigo-300 hover:text-indigo-600"}`}
              aria-pressed={disukai}>
              <ThumbsUp size={16} fill={disukai ? "currentColor" : "none"} /> {disukai ? "Disukai" : "Suka"} <span className={disukai ? "text-indigo-100" : "text-slate-400"}>{suka}</span>
            </motion.button>
          </div>
          <a href={t.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-indigo-600">
            Video tidak dimainkan? Buka di Google Drive <ExternalLink size={11} />
          </a>
        </div>
      </motion.div>
    </motion.div>
  );
};

// ---------- Tab Tutorial (guru) ----------
export const TutorialTab = () => {
  const [data, setData] = useState<DataTutorial | null>(null);
  const [memuat, setMemuat] = useState(true);
  const [pilihan, setPilihan] = useState("Semua");
  const [cari, setCari] = useState("");
  const [main, setMain] = useState<Tutorial | null>(null);

  useEffect(() => { ambilTutorial().then((d) => { setData(d || { tutorial: [], suka: {}, tonton: {}, disukai: [] }); setMemuat(false); }); }, []);

  const senarai = data?.tutorial || [];
  const aplikasi = useMemo(() => {
    const peta = new Map<string, number>();
    senarai.forEach((t) => peta.set(t.aplikasi, (peta.get(t.aplikasi) || 0) + 1));
    return [...peta.entries()].sort((a, b) => (a[0] === "S1STEN" ? -1 : b[0] === "S1STEN" ? 1 : a[0].localeCompare(b[0])));
  }, [senarai]);
  const dipapar = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return senarai.filter((t) => (pilihan === "Semua" || t.aplikasi === pilihan) && (!q || `${t.tajuk} ${t.aplikasi} ${t.keterangan}`.toLowerCase().includes(q)));
  }, [senarai, pilihan, cari]);

  const buka = (t: Tutorial) => {
    setMain(t);
    setData((d) => d && { ...d, tonton: { ...d.tonton, [t.id]: (d.tonton[t.id] || 0) + 1 } });
    hantar({ aksi: "tonton", id: t.id }).catch(() => {});
  };
  const sukai = async (t: Tutorial) => {
    if (!data) return;
    const sudah = data.disukai.includes(t.id);
    // kemas kini segera, kemudian ikut pelayan
    setData((d) => d && {
      ...d,
      disukai: sudah ? d.disukai.filter((x) => x !== t.id) : [...d.disukai, t.id],
      suka: { ...d.suka, [t.id]: Math.max(0, (d.suka[t.id] || 0) + (sudah ? -1 : 1)) },
    });
    try {
      const r = await hantar({ aksi: "suka", id: t.id, peranti: idPeranti(), suka: !sudah });
      setData((d) => d && {
        ...d,
        disukai: r.disukai ? [...new Set([...d.disukai, t.id])] : d.disukai.filter((x) => x !== t.id),
        suka: { ...d.suka, [t.id]: r.suka },
      });
    } catch {
      setData((d) => d && { ...d, disukai: sudah ? [...d.disukai, t.id] : d.disukai.filter((x) => x !== t.id), suka: { ...d.suka, [t.id]: data.suka[t.id] || 0 } });
    }
  };

  return (
    <div className="space-y-5">
      <div className="neu-glass p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-3">
          <span className="p-2.5 rounded-2xl bg-indigo-50 text-indigo-600"><PlayCircle size={22} /></span>
          <div className="flex-1 min-w-[12rem]">
            <h2 className="text-lg sm:text-xl font-black text-slate-800 leading-tight">Tutorial</h2>
            <p className="text-xs text-slate-500">Video panduan penggunaan S1STEN dan aplikasi di dalamnya. Pilih aplikasi, klik video dan tonton terus di sini.</p>
          </div>
          <label className="relative w-full sm:w-64">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari tutorial…"
              className="w-full pl-9 pr-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-200" />
          </label>
        </div>

        {/* Pilih aplikasi */}
        {aplikasi.length > 0 && (
          <div className="mt-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">Tutorial aplikasi</p>
            <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 sm:flex-wrap sm:overflow-visible">
              {[["Semua", senarai.length] as [string, number], ...aplikasi].map(([nama, n]) => (
                <button key={nama} onClick={() => setPilihan(nama)}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold border transition-colors ${pilihan === nama ? "bg-indigo-600 border-indigo-600 text-white shadow-md shadow-indigo-200" : "bg-white border-slate-200 text-slate-600 hover:border-indigo-300 hover:text-indigo-600"}`}>
                  {nama} <span className={`px-1.5 rounded-full text-[10px] ${pilihan === nama ? "bg-white/20" : "bg-slate-100 text-slate-500"}`}>{n}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {memuat ? (
        <div className="flex items-center justify-center py-16 text-slate-400 gap-2"><Loader2 size={18} className="animate-spin" /> Memuatkan tutorial…</div>
      ) : dipapar.length ? (
        <div className="grid gap-2.5 sm:gap-4 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3">
          {dipapar.map((t) => (
            <button key={t.id} onClick={() => buka(t)} className="group text-left rounded-2xl bg-white border border-slate-100 shadow-sm hover:shadow-lg hover:-translate-y-0.5 transition-all overflow-hidden flex sm:flex-col items-stretch justify-start">
              <GambarVideo url={t.url} className="aspect-video w-36 sm:w-full shrink-0" />
              <div className="p-3 sm:p-3.5 min-w-0 flex-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 truncate">{t.aplikasi}</p>
                <p className="font-bold text-slate-800 text-sm leading-snug line-clamp-2 mt-0.5">{t.tajuk}</p>
                <div className="flex items-center gap-3 mt-2 text-[11px] text-slate-400">
                  <span className="inline-flex items-center gap-1"><Eye size={12} /> {data?.tonton[t.id] || 0}</span>
                  <span className={`inline-flex items-center gap-1 ${data?.disukai.includes(t.id) ? "text-indigo-600 font-bold" : ""}`}>
                    <ThumbsUp size={12} fill={data?.disukai.includes(t.id) ? "currentColor" : "none"} /> {data?.suka[t.id] || 0}
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className="neu-glass p-10 text-center">
          <Clapperboard size={36} className="mx-auto text-slate-300" />
          <p className="mt-3 font-bold text-slate-600">{senarai.length ? "Tiada tutorial sepadan." : "Belum ada video tutorial."}</p>
          <p className="text-xs text-slate-400 mt-1">{senarai.length ? "Cuba carian atau aplikasi lain." : "Admin boleh menambah tutorial melalui tab Admin."}</p>
        </div>
      )}

      <AnimatePresence>
        {main && data && (
          <PemainVideo t={main} suka={data.suka[main.id] || 0} disukai={data.disukai.includes(main.id)} tonton={data.tonton[main.id] || 0}
            onSuka={() => sukai(main)} onTutup={() => setMain(null)} />
        )}
      </AnimatePresence>
    </div>
  );
};

// ---------- Urus tutorial (admin) ----------
type Borang = { id?: string; tajuk: string; aplikasi: string; url: string; keterangan: string };
const KOSONG: Borang = { tajuk: "", aplikasi: "S1STEN", url: "", keterangan: "" };

export const UrusTutorial = ({ kataLaluan, cadanganAplikasi = [] }: { kataLaluan: string; cadanganAplikasi?: string[] }) => {
  const [data, setData] = useState<DataTutorial | null>(null);
  const [borang, setBorang] = useState<Borang>(KOSONG);
  const [sibuk, setSibuk] = useState(false);
  const [ralat, setRalat] = useState("");
  const [berjaya, setBerjaya] = useState("");
  useEffect(() => { ambilTutorial().then((d) => setData(d || { tutorial: [], suka: {}, tonton: {}, disukai: [] })); }, []);

  const senarai = data?.tutorial || [];
  const cadangan = useMemo(() => [...new Set(["S1STEN", ...senarai.map((t) => t.aplikasi), ...cadanganAplikasi].filter(Boolean))], [senarai, cadanganAplikasi]);
  const video = videoDari(borang.url);

  const simpan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!borang.tajuk.trim()) { setRalat("Isi tajuk tutorial."); return; }
    if (!video) { setRalat("Tampal pautan Google Drive video (cth. https://drive.google.com/file/d/…/view)."); return; }
    setSibuk(true); setRalat(""); setBerjaya("");
    try {
      const s: Tutorial[] = await hantar({ aksi: "simpan", tutorial: borang }, kataLaluan);
      setData((d) => ({ ...(d || { suka: {}, tonton: {}, disukai: [] }), tutorial: s }));
      setBerjaya(borang.id ? `“${borang.tajuk.trim()}” dikemas kini.` : `“${borang.tajuk.trim()}” ditambah ke tab Tutorial.`);
      setBorang({ ...KOSONG, aplikasi: borang.aplikasi });
    } catch (er: any) { setRalat(er.message); }
    setSibuk(false);
  };
  const padam = async (t: Tutorial) => {
    if (!window.confirm(`Padam tutorial “${t.tajuk}”?`)) return;
    try {
      const s: Tutorial[] = await hantar({ aksi: "padam", id: t.id }, kataLaluan);
      setData((d) => d && { ...d, tutorial: s });
      if (borang.id === t.id) setBorang(KOSONG);
    } catch (er: any) { setRalat(er.message); }
  };

  const input = "mt-1 w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-200";
  return (
    <div className="neu-glass p-4 sm:p-6 space-y-4 lg:col-span-2 min-w-0">
      <div className="flex items-center gap-2">
        <span className="p-2 rounded-xl bg-indigo-50 text-indigo-600"><PlayCircle size={18} /></span>
        <div className="min-w-0">
          <h3 className="font-bold text-gray-800 leading-tight">Video Tutorial</h3>
          <p className="text-[11px] text-slate-500">Tampal pautan video Google Drive. Selepas Simpan, video terus dipaparkan di tab Tutorial.</p>
        </div>
      </div>

      <form onSubmit={simpan} className="rounded-2xl bg-white border border-slate-100 p-4 grid gap-4 sm:grid-cols-[13rem_1fr]">
        <div className="space-y-2">
          <div className="rounded-xl overflow-hidden border border-slate-100">
            {video ? <GambarVideo url={borang.url} className="aspect-video" /> : (
              <div className="aspect-video bg-slate-50 flex flex-col items-center justify-center text-slate-400 text-[11px] gap-1"><Clapperboard size={22} /> Pratonton video</div>
            )}
          </div>
          <p className="text-[10px] text-slate-500 flex gap-1"><Info size={12} className="shrink-0 mt-px text-indigo-500" />
            <span>Di Google Drive: Kongsi → Akses umum → <b>Sesiapa yang mempunyai pautan</b> (Pemapar), kemudian Salin pautan.</span></p>
        </div>
        <div className="space-y-2.5 min-w-0">
          <label className="block">
            <span className="text-[11px] font-bold text-slate-600">Pautan Google Drive video</span>
            <input value={borang.url} onChange={(e) => setBorang({ ...borang, url: e.target.value })} inputMode="url" autoCapitalize="none" autoCorrect="off"
              placeholder="https://drive.google.com/file/d/…/view?usp=sharing" className={input} />
            {borang.url.trim() && !video && <span className="text-[11px] text-amber-600">Pautan belum dikenali sebagai video Google Drive / YouTube.</span>}
          </label>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <label className="block">
              <span className="text-[11px] font-bold text-slate-600">Tajuk tutorial</span>
              <input value={borang.tajuk} onChange={(e) => setBorang({ ...borang, tajuk: e.target.value })} maxLength={120} placeholder="cth. Cara isi Borang Keberadaan" className={input} />
            </label>
            <label className="block">
              <span className="text-[11px] font-bold text-slate-600">Aplikasi</span>
              <input value={borang.aplikasi} onChange={(e) => setBorang({ ...borang, aplikasi: e.target.value })} list="senarai-aplikasi-tutorial" maxLength={80} placeholder="S1STEN" className={input} />
              <datalist id="senarai-aplikasi-tutorial">{cadangan.map((c) => <option key={c} value={c} />)}</datalist>
            </label>
          </div>
          <label className="block">
            <span className="text-[11px] font-bold text-slate-600">Keterangan (pilihan)</span>
            <textarea value={borang.keterangan} onChange={(e) => setBorang({ ...borang, keterangan: e.target.value })} maxLength={500} rows={2} placeholder="Ringkasan isi video…" className={`${input} resize-y`} />
          </label>
          {ralat && <p className="text-xs font-semibold text-red-600">{ralat}</p>}
          {berjaya && <p className="text-xs font-semibold text-emerald-600">{berjaya}</p>}
          <div className="flex flex-wrap gap-2 pt-1">
            <button type="submit" disabled={sibuk} className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold inline-flex items-center gap-2 disabled:opacity-50">
              {sibuk ? <Loader2 size={15} className="animate-spin" /> : borang.id ? <Check size={15} /> : <Plus size={15} />} {borang.id ? "Simpan perubahan" : "Simpan"}
            </button>
            {borang.id && <button type="button" onClick={() => { setBorang(KOSONG); setRalat(""); }} className="px-4 py-2.5 rounded-xl text-sm font-bold text-slate-500 hover:bg-slate-100 inline-flex items-center gap-1"><X size={14} /> Batal</button>}
          </div>
        </div>
      </form>

      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">Tutorial sedia ada ({senarai.length})</p>
        {!data ? <p className="text-xs text-slate-400 inline-flex items-center gap-1"><Loader2 size={12} className="animate-spin" /> Memuatkan…</p> : senarai.length ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {senarai.map((t) => (
              <div key={t.id} className={`flex items-center gap-3 p-2 rounded-xl bg-white border ${borang.id === t.id ? "border-indigo-300 ring-2 ring-indigo-100" : "border-slate-100"}`}>
                <GambarVideo url={t.url} className="w-24 aspect-video rounded-lg shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-800 truncate">{t.tajuk}</p>
                  <p className="text-[11px] text-slate-400 truncate">{t.aplikasi} · <Eye size={10} className="inline" /> {data.tonton[t.id] || 0} · <ThumbsUp size={10} className="inline" /> {data.suka[t.id] || 0}</p>
                </div>
                <div className="flex items-center text-slate-400 shrink-0">
                  <button onClick={() => { setBorang({ id: t.id, tajuk: t.tajuk, aplikasi: t.aplikasi, url: t.url, keterangan: t.keterangan }); setRalat(""); setBerjaya(""); }} className="p-1.5 rounded-lg hover:bg-indigo-50 hover:text-indigo-600" title="Edit"><Pencil size={13} /></button>
                  <button onClick={() => padam(t)} className="p-1.5 rounded-lg hover:bg-red-50 hover:text-red-600" title="Padam"><Trash2 size={13} /></button>
                </div>
              </div>
            ))}
          </div>
        ) : <p className="text-xs text-slate-400 italic">Belum ada tutorial.</p>}
      </div>
    </div>
  );
};
