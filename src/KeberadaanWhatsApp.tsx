// Keberadaan dari group WhatsApp: tampal / kongsi / screenshot -> semak -> simpan; dan jana mesej untuk group.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { MessageCircle, ClipboardPaste, Copy, Check, X, Loader2, LogIn, ImageUp, Trash2, AlertTriangle, CheckCircle2, Users, Plus, CalendarDays, ChevronDown } from "lucide-react";
import { apiUrl, fetchApi } from "./dataSource";
import { apiPesanan, bacaSesi } from "./RuangPesanan";
import { tetapkanSesi } from "./ChatPesanan";
import {
  huraiWhatsApp, rekodPadaTarikh, sumberSenarai, janaMesej, namaRingkas, hariIniISO,
  type BarisHurai, type DataKeberadaan, type RekodWA, type JenisKeberadaan, type GuruRingkas,
} from "./keberadaanWA";

type Auth = { jenis: "guru"; token: string; nama: string; pentadbir: boolean } | { jenis: "admin"; kataLaluan: string; nama: string; pentadbir: true };
type TiadaBorang = { name: string; reason: string; duration: string; bidang?: string };

export const ambilKeberadaanWA = async (): Promise<DataKeberadaan | null> => {
  try {
    const r = await fetchApi("/api/keberadaan", { cache: "no-store" });
    if (!r.ok || !(r.headers.get("content-type") || "").includes("json")) return null;
    return await r.json();
  } catch { return null; }
};
const api = async (auth: Auth | { jenis: "guru"; token: string } | { jenis: "admin"; kataLaluan: string }, body: object) => {
  const r = await fetchApi("/api/keberadaan", {
    method: "POST",
    headers: { "content-type": "application/json", ...(auth.jenis === "admin" ? { "x-admin-password": auth.kataLaluan } : { "x-token-guru": auth.token }) },
    body: JSON.stringify(body),
  });
  const d = (r.headers.get("content-type") || "").includes("json") ? await r.json() : {};
  if (!r.ok) { const e: any = new Error(d.ralat || `Ralat ${r.status}`); e.status = r.status; throw e; }
  return d;
};

const fmt = (s: string) => { const [y, m, d] = s.split("-"); return `${d}/${m}/${y}`; };
const LABEL: Record<JenisKeberadaan, string> = { Tiada: "MC / CRK / Program", Keluar: "Mohon keluar", Lewat: "Lewat" };
const WARNA: Record<JenisKeberadaan, string> = { Tiada: "bg-red-50 text-red-700 border-red-100", Keluar: "bg-amber-50 text-amber-700 border-amber-100", Lewat: "bg-sky-50 text-sky-700 border-sky-100" };

/** Tukar rekod WhatsApp kepada format senarai "tidak hadir" papan pemuka */
export const keTiadaHadir = (r: RekodWA, bidang = "") => ({
  name: r.nama || r.namaAsal,
  reason: r.jenis === "Tiada" ? r.sebab : r.jenis === "Keluar" ? `Keluar: ${r.sebab || "urusan"}` : `Lewat${r.sebab ? `: ${r.sebab}` : ""}`,
  duration: r.tarikhMula !== r.tarikhTamat ? `${fmt(r.tarikhMula)} hingga ${fmt(r.tarikhTamat)}${r.masa ? `, ${r.masa}` : ""}` : r.masa || "Hari ini",
  bidang,
  sumber: "WhatsApp",
});

export const KeberadaanWhatsApp = ({ guru, data, onBerubah, tiadaBorang = [], teksKongsi }: {
  guru: GuruRingkas[];
  data: DataKeberadaan | null;
  onBerubah: (d: DataKeberadaan) => void;
  tiadaBorang?: TiadaBorang[];
  teksKongsi?: string; // teks dari menu Kongsi Android
}) => {
  const [tarikh, setTarikh] = useState(hariIniISO());
  const [auth, setAuth] = useState<Auth | null>(null);
  const [mintaLogin, setMintaLogin] = useState(false);
  const lepasLogin = useRef<((a: Auth) => void) | null>(null);
  const [caraLogin, setCaraLogin] = useState<"guru" | "admin">("guru");
  const [nilaiLogin, setNilaiLogin] = useState("");
  const [ralatLogin, setRalatLogin] = useState("");
  const [sibuk, setSibuk] = useState(false);

  const [import_, setImport] = useState<null | { langkah: 1 | 2; teks: string; tarikh: string; tarikhMesej?: string; baris: BarisHurai[] }>(null);
  const [ocr, setOcr] = useState<string>(""); // status OCR
  const [ralat, setRalat] = useState("");
  const [disalin, setDisalin] = useState(false);
  const [urusPenyelaras, setUrusPenyelaras] = useState(false);
  const [bukaSenarai, setBukaSenarai] = useState(false);

  const rekodHari = useMemo(() => rekodPadaTarikh(data, tarikh), [data, tarikh]);
  const dariTarikh = sumberSenarai(data, tarikh);
  const snapshot = data?.hari[tarikh];

  // ---------- kebenaran ----------
  const perluLogin = async (lepas: (a: Auth) => void) => {
    if (auth) return lepas(auth);
    const s = bacaSesi();
    if (s?.token) {
      setSibuk(true);
      try { const d = await api({ jenis: "guru", token: s.token }, { aksi: "semak" }); const a: Auth = { jenis: "guru", token: s.token, nama: d.nama, pentadbir: !!d.pentadbir }; setAuth(a); setSibuk(false); return lepas(a); }
      catch (e: any) { setSibuk(false); if (e.status === 403) { setRalat(e.message); return; } }
    }
    setRalatLogin(""); setNilaiLogin("");
    lepasLogin.current = lepas;
    setMintaLogin(true);
  };
  const logMasuk = async () => {
    setSibuk(true); setRalatLogin("");
    try {
      let a: Auth;
      if (caraLogin === "admin") {
        await api({ jenis: "admin", kataLaluan: nilaiLogin }, { aksi: "semak" });
        a = { jenis: "admin", kataLaluan: nilaiLogin, nama: "Admin", pentadbir: true };
      } else {
        const sesi = await apiPesanan({ aksi: "log-masuk", login: nilaiLogin });
        tetapkanSesi(sesi);
        const d = await api({ jenis: "guru", token: sesi.token }, { aksi: "semak" });
        a = { jenis: "guru", token: sesi.token, nama: d.nama, pentadbir: !!d.pentadbir };
      }
      setAuth(a); setMintaLogin(false);
      lepasLogin.current?.(a); lepasLogin.current = null;
    } catch (e: any) { setRalatLogin(e.message); }
    setSibuk(false);
  };

  // ---------- import ----------
  const bukaImport = (teks = "") => perluLogin(() => { setRalat(""); setImport({ langkah: 1, teks, tarikh: hariIniISO(), baris: [] }); });
  useEffect(() => { if (teksKongsi) bukaImport(teksKongsi); }, [teksKongsi]);

  const baca = () => {
    if (!import_) return;
    const h = huraiWhatsApp(import_.teks, guru, data?.alias || {}, import_.tarikh);
    if (!h.rekod.length) { setRalat("Tiada senarai bernombor dijumpai. Pastikan anda menyalin mesej senarai keberadaan."); return; }
    setRalat("");
    setImport({ ...import_, langkah: 2, tarikh: h.tarikh, tarikhMesej: h.tarikhMesej, baris: h.rekod });
  };
  const ubahBaris = (i: number, p: Partial<BarisHurai>) => setImport((s) => s && ({ ...s, baris: s.baris.map((b, j) => (j === i ? { ...b, ...p } : b)) }));
  const buangBaris = (i: number) => setImport((s) => s && ({ ...s, baris: s.baris.filter((_, j) => j !== i) }));

  const simpan = async () => {
    if (!auth || !import_) return;
    setSibuk(true); setRalat("");
    try {
      const alias: Record<string, string> = {};
      import_.baris.forEach((b) => { if (b.nama && b.status !== "padan") alias[b.namaAsal.trim().toLowerCase()] = b.nama; });
      const rekod: RekodWA[] = import_.baris.map(({ nama, namaAsal, kategori, jenis, sebab, tarikhMula, tarikhTamat, masa }) => ({ nama, namaAsal, kategori, jenis, sebab, tarikhMula, tarikhTamat, masa }));
      const d = await api(auth, { aksi: "simpan", tarikh: import_.tarikh, rekod, alias });
      onBerubah(d);
      setTarikh(import_.tarikh);
      setImport(null);
    } catch (e: any) { if (e.status === 401) setAuth(null); setRalat(e.message); }
    setSibuk(false);
  };

  // ---------- screenshot (OCR dalam pelayar) ----------
  const bacaGambar = async (fail: File) => {
    setOcr("Memuatkan pembaca teks... (kali pertama mungkin ambil masa)");
    try {
      const T: any = await import("tesseract.js");
      const w = await T.createWorker("eng+msa", 1, { logger: (m: any) => m.status === "recognizing text" && setOcr(`Membaca teks... ${Math.round(m.progress * 100)}%`) });
      const { data: hasil } = await w.recognize(fail);
      await w.terminate();
      // betulkan kesilapan biasa OCR pada nombor senarai (cth. "G. Alisa" -> "6. Alisa") & buang simbol di awal baris
      const PETA: Record<string, string> = { G: "6", b: "6", S: "5", s: "5", O: "0", o: "0", I: "1", l: "1", "|": "1", Z: "2", B: "8" };
      const bersih = String(hasil.text).split("\n").map((b: string) => b
        .replace(/^[^A-Za-z0-9(]+/, "")
        .replace(/^([0-9GbSsOoIl|ZB]{1,2})\s*[.,)]\s+/, (_m: string, n: string) => `${n.split("").map((c) => PETA[c] ?? c).join("")}. `)).join("\n");
      setImport((s) => s && ({ ...s, teks: `${s.teks ? `${s.teks}\n` : ""}${bersih}` }));
      setOcr("");
    } catch (e: any) { setOcr(""); setRalat(`Gagal membaca gambar: ${e?.message || e}. Cuba salin teks mesej sahaja.`); }
  };

  // ---------- jana mesej ----------
  const salinMesej = async () => {
    const ada = new Set(rekodHari.map((r) => (r.nama || r.namaAsal).toUpperCase()));
    const dariBorang: RekodWA[] = tarikh === hariIniISO() ? tiadaBorang
      .filter((t) => !ada.has(t.name.toUpperCase()))
      .map((t) => ({
        nama: t.name, namaAsal: namaRingkas(t.name),
        kategori: /jurulatih/i.test(guru.find((g) => g.name === t.name)?.jawatan || "") ? "JURULATIH" : "GURU",
        jenis: /^keluar/i.test(t.reason) ? "Keluar" : /^lewat/i.test(t.reason) ? "Lewat" : "Tiada",
        sebab: t.reason.replace(/^(keluar|lewat):\s*/i, ""), tarikhMula: tarikh, tarikhTamat: tarikh, masa: /\d/.test(t.duration) && !/hingga/.test(t.duration) ? t.duration : "",
      })) : [];
    const teks = janaMesej(tarikh, [...rekodHari, ...dariBorang]);
    try { await navigator.clipboard.writeText(teks); setDisalin(true); setTimeout(() => setDisalin(false), 2500); }
    catch { window.prompt("Salin mesej ini:", teks); }
  };

  const padamHari = () => perluLogin(async (a) => {
    if (!window.confirm(`Padam senarai WhatsApp bagi ${fmt(tarikh)}?`)) return;
    try { onBerubah(await api(a, { aksi: "padam-hari", tarikh })); } catch (e: any) { setRalat(e.message); }
  });
  const simpanPenyelaras = async (senarai: string[]) => {
    if (!auth) return;
    try { onBerubah(await api(auth, { aksi: "penyelaras", senarai })); } catch (e: any) { setRalat(e.message); }
  };

  const kumpulan = (["Tiada", "Keluar", "Lewat"] as JenisKeberadaan[]).map((j) => ({ j, r: rekodHari.filter((x) => x.jenis === j) }));
  const perluSemak = import_?.baris.filter((b) => !b.nama).length || 0;

  return (
    <div className="neu-glass p-4 sm:p-6 space-y-4">
      {/* kepala */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="p-2 rounded-xl bg-green-100 text-green-700"><MessageCircle size={18} /></span>
        <div className="mr-auto min-w-0 basis-[calc(100%-3rem)] sm:basis-auto">
          <h3 className="font-bold text-gray-800 leading-tight">Keberadaan dari WhatsApp</h3>
          <p className="text-[11px] text-slate-500 truncate">
            {snapshot ? `Dikemas kini oleh ${snapshot.oleh}, ${new Date(snapshot.masa).toLocaleTimeString("ms-MY", { hour: "2-digit", minute: "2-digit" })}` : "Tampal senarai dari group Keberadaan Guru"}
          </p>
        </div>
        <label className="inline-flex items-center gap-1 px-2 py-1.5 bg-white rounded-xl border border-slate-200 text-xs font-semibold text-slate-600">
          <CalendarDays size={14} className="shrink-0" />
          <input type="date" value={tarikh} onChange={(e) => e.target.value && setTarikh(e.target.value)} className="bg-transparent outline-none w-[112px]" />
        </label>
        <button onClick={salinMesej} className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 hover:border-green-400" title="Jana mesej dalam format group">
          {disalin ? <><Check size={14} className="text-green-600" /> Disalin</> : <><Copy size={14} /> Salin<span className="hidden sm:inline"> untuk WhatsApp</span></>}
        </button>
        <button onClick={() => bukaImport()} disabled={sibuk} className="inline-flex items-center gap-1.5 px-3 py-2 bg-green-600 hover:bg-green-700 text-white rounded-xl text-xs font-bold shadow-sm disabled:opacity-50">
          {sibuk && !import_ ? <Loader2 size={14} className="animate-spin" /> : <ClipboardPaste size={14} />} Tampal<span className="hidden sm:inline"> dari WhatsApp</span>
        </button>
      </div>
      {ralat && !import_ && <p className="text-xs font-semibold text-red-600">{ralat}</p>}

      {/* ringkasan hari dipilih: satu baris; tekan untuk lihat senarai */}
      {rekodHari.length ? (
        <div className="rounded-2xl bg-white/70 border border-slate-100 overflow-hidden">
          <button onClick={() => setBukaSenarai(!bukaSenarai)} className="w-full flex items-center gap-2 px-3 py-2.5 text-left hover:bg-white">
            <span className="flex flex-wrap gap-1.5 flex-1 min-w-0">
              {kumpulan.map(({ j, r }) => (
                <span key={j} className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${r.length ? WARNA[j] : "bg-slate-50 text-slate-400 border-slate-100"}`}>
                  {LABEL[j]} {r.length}
                </span>
              ))}
            </span>
            <span className="shrink-0 text-[11px] font-bold text-slate-500 inline-flex items-center gap-1">
              {bukaSenarai ? "Tutup" : "Lihat"} <ChevronDown size={14} className={`transition-transform ${bukaSenarai ? "rotate-180" : ""}`} />
            </span>
          </button>
          {bukaSenarai && (
            <div className="border-t border-slate-100 max-h-[320px] overflow-y-auto custom-scrollbar divide-y divide-slate-50">
              {kumpulan.filter(({ r }) => r.length).map(({ j, r }) => (
                <div key={j}>
                  <p className="px-3 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 sticky top-0 bg-white/95">{LABEL[j]}</p>
                  {r.map((x, i) => (
                    <div key={i} className="px-3 py-1.5 flex items-baseline gap-2 text-xs">
                      <span className="font-bold text-slate-800 shrink-0" title={x.nama || "Tiada dalam eRPH"}>{x.namaAsal || namaRingkas(x.nama)}</span>
                      <span className="text-slate-500 truncate">{[x.sebab, x.tarikhMula !== x.tarikhTamat ? `${fmt(x.tarikhMula).slice(0, 5)}–${fmt(x.tarikhTamat).slice(0, 5)}` : "", x.masa].filter(Boolean).join(" · ")}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <p className="text-xs text-slate-400 italic">Tiada rekod WhatsApp untuk {fmt(tarikh)}.</p>
      )}
      {dariTarikh && dariTarikh !== tarikh && (
        <p className="text-[11px] text-amber-700 -mt-2">
          Belum ada senarai untuk {fmt(tarikh)}. Dipaparkan rekod yang masih berkuat kuasa dari senarai <button onClick={() => setTarikh(dariTarikh)} className="underline font-bold">{fmt(dariTarikh)}</button>.
        </p>
      )}
      {(auth || snapshot) && (
        <div className="flex flex-wrap gap-3 text-[11px] font-semibold">
          {snapshot && <button onClick={padamHari} className="text-slate-400 hover:text-red-600 inline-flex items-center gap-1"><Trash2 size={12} /> Padam senarai {fmt(tarikh)}</button>}
          {auth?.pentadbir && <button onClick={() => setUrusPenyelaras(!urusPenyelaras)} className="text-slate-400 hover:text-indigo-600 inline-flex items-center gap-1"><Users size={12} /> Penyelaras keberadaan ({data?.penyelaras.length || 0})</button>}
        </div>
      )}
      {urusPenyelaras && auth?.pentadbir && (
        <div className="rounded-2xl bg-white border border-slate-200 p-3 space-y-2">
          <p className="text-[11px] text-slate-500">Selain pentadbir & admin, guru berikut juga boleh menampal keberadaan:</p>
          <div className="flex flex-wrap gap-1.5">
            {(data?.penyelaras || []).map((n) => (
              <span key={n} className="inline-flex items-center gap-1 pl-2.5 pr-1 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[11px] font-bold">
                {n}<button onClick={() => simpanPenyelaras((data?.penyelaras || []).filter((x) => x !== n))} className="p-0.5 hover:text-red-600"><X size={12} /></button>
              </span>
            ))}
            <select value="" onChange={(e) => e.target.value && simpanPenyelaras([...(data?.penyelaras || []), e.target.value])}
              className="px-2 py-1 rounded-full bg-slate-100 text-[11px] font-bold text-slate-600 outline-none max-w-[200px]">
              <option value="">+ Tambah penyelaras</option>
              {guru.filter((g) => !(data?.penyelaras || []).includes(g.name)).map((g) => <option key={g.name} value={g.name}>{g.name}</option>)}
            </select>
          </div>
        </div>
      )}

      {/* ---------- dialog import ---------- */}
      {import_ && (
        <div className="fixed inset-0 z-[120] bg-slate-900/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4" onClick={() => !sibuk && setImport(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full sm:max-w-4xl max-h-[92vh] bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden">
            <div className="flex items-center gap-2 px-5 py-4 border-b border-slate-100">
              <span className="p-2 rounded-xl bg-green-100 text-green-700"><ClipboardPaste size={18} /></span>
              <div className="flex-1 min-w-0">
                <p className="font-black text-slate-800">Tampal dari WhatsApp</p>
                <p className="text-[11px] text-slate-500">{import_.langkah === 1 ? "Langkah 1: tampal mesej senarai keberadaan" : `Langkah 2: semak ${import_.baris.length} rekod`}</p>
              </div>
              <button onClick={() => setImport(null)} className="p-1 text-slate-400 hover:text-slate-700"><X size={20} /></button>
            </div>

            {import_.langkah === 1 ? (
              <div className="p-5 space-y-3 overflow-y-auto">
                <p className="text-xs text-slate-600 leading-relaxed">Dalam WhatsApp: <b>tekan lama</b> mesej senarai keberadaan terkini → <b>Salin</b>. Kemudian tampal di bawah.</p>
                <textarea autoFocus value={import_.teks} onChange={(e) => setImport({ ...import_, teks: e.target.value })} rows={12}
                  placeholder={"Mohon update keberadaan guru pada hari ini, Selasa, 17 Nov 2026\n\nMC / CRK / PROGRAM\nGURU\n1. Khairina - Bengkel 16-19/11/2026\n..."}
                  className="w-full px-3.5 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-mono outline-none focus:ring-2 focus:ring-green-300" />
                <div className="flex flex-wrap items-center gap-2">
                  <button onClick={async () => { try { const t = await navigator.clipboard.readText(); if (t) setImport({ ...import_, teks: t }); } catch { setRalat("Tekan lama dalam kotak di atas dan pilih Tampal (Paste)."); } }}
                    className="px-3 py-2 rounded-xl bg-slate-100 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5"><ClipboardPaste size={14} /> Tampal</button>
                  <label className="px-3 py-2 rounded-xl bg-slate-100 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer">
                    <ImageUp size={14} /> Dari screenshot
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) bacaGambar(f); e.target.value = ""; }} />
                  </label>
                  {ocr && <span className="text-[11px] text-slate-500 inline-flex items-center gap-1"><Loader2 size={12} className="animate-spin" /> {ocr}</span>}
                  <label className="ml-auto text-[11px] font-semibold text-slate-500 inline-flex items-center gap-1">Tarikh (jika tiada dalam mesej)
                    <input type="date" value={import_.tarikh} onChange={(e) => setImport({ ...import_, tarikh: e.target.value })} className="px-2 py-1 bg-slate-100 rounded-lg" />
                  </label>
                </div>
                {ralat && <p className="text-xs font-semibold text-red-600">{ralat}</p>}
                <button onClick={baca} disabled={!import_.teks.trim() || !!ocr} className="w-full py-3 rounded-2xl bg-green-600 hover:bg-green-700 text-white font-bold text-sm disabled:opacity-40">Baca senarai</button>
              </div>
            ) : (
              <>
                {import_.tarikh !== hariIniISO() && (
                  <div className="px-5 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-900 flex flex-wrap items-center gap-2">
                    <AlertTriangle size={14} className="shrink-0" />
                    <span className="flex-1 min-w-[200px]">
                      {import_.tarikhMesej ? <>Tarikh dalam mesej ialah <b>{fmt(import_.tarikh)}</b>, bukan hari ini.</> : <>Senarai akan disimpan bagi <b>{fmt(import_.tarikh)}</b>, bukan hari ini.</>}
                      {" "}Mohon keluar & lewat tetap dicatat bagi hari ini.
                    </span>
                    <button onClick={() => {
                      const hi = hariIniISO(), lama = import_.tarikh;
                      // rekod sehari yang ikut tarikh mesej dipindahkan ke hari ini; rekod berjulat dikekalkan
                      setImport({ ...import_, tarikh: hi, baris: import_.baris.map((b) => (b.tarikhMula === lama && b.tarikhTamat === lama ? { ...b, tarikhMula: hi, tarikhTamat: hi } : b)) });
                    }} className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold">Guna tarikh hari ini</button>
                  </div>
                )}
                <div className="px-5 py-3 flex flex-wrap items-center gap-3 border-b border-slate-100 bg-slate-50/60 text-xs">
                  <label className="font-bold text-slate-600 inline-flex items-center gap-1.5">Senarai bagi
                    <input type="date" value={import_.tarikh} onChange={(e) => setImport({ ...import_, tarikh: e.target.value })} className="px-2 py-1 bg-white border border-slate-200 rounded-lg" />
                  </label>
                  <span className="inline-flex items-center gap-1 text-green-700 font-bold"><CheckCircle2 size={14} /> {import_.baris.length - perluSemak} dipadankan</span>
                  {perluSemak > 0 && <span className="inline-flex items-center gap-1 text-amber-700 font-bold"><AlertTriangle size={14} /> {perluSemak} perlu dipilih</span>}
                  <span className="text-slate-400">Pilihan nama akan diingat untuk tampalan seterusnya.</span>
                </div>
                <div className="overflow-y-auto flex-1 divide-y divide-slate-100">
                  {import_.baris.map((b, i) => (
                    <div key={i} className={`px-4 sm:px-5 py-2.5 grid grid-cols-12 gap-2 items-center ${!b.nama ? "bg-amber-50/60" : ""}`}>
                      <div className="col-span-12 sm:col-span-4 min-w-0">
                        <p className="text-[10px] text-slate-400 truncate" title={b.asal}>{b.kategori} · “{b.namaAsal}”</p>
                        <select value={b.nama} onChange={(e) => ubahBaris(i, { nama: e.target.value })}
                          className={`w-full mt-0.5 px-2 py-1.5 rounded-lg text-xs font-bold outline-none border ${b.nama ? "bg-white border-slate-200 text-slate-800" : "bg-amber-100 border-amber-300 text-amber-900"}`}>
                          <option value="">{b.calon.length ? "— Pilih nama —" : `— Tiada dalam eRPH (guna “${b.namaAsal}”) —`}</option>
                          {b.calon.length > 0 && <optgroup label="Cadangan">{b.calon.map((c) => <option key={c} value={c}>{c}</option>)}</optgroup>}
                          <optgroup label="Semua guru">{guru.filter((g) => !b.calon.includes(g.name)).map((g) => <option key={g.name} value={g.name}>{g.name}</option>)}</optgroup>
                        </select>
                      </div>
                      <select value={b.jenis} onChange={(e) => ubahBaris(i, { jenis: e.target.value as JenisKeberadaan })}
                        className={`col-span-4 sm:col-span-2 px-2 py-1.5 rounded-lg text-[11px] font-bold border ${WARNA[b.jenis]}`}>
                        <option value="Tiada">Tiada</option><option value="Keluar">Keluar</option><option value="Lewat">Lewat</option>
                      </select>
                      <input value={b.sebab} onChange={(e) => ubahBaris(i, { sebab: e.target.value })} placeholder="Sebab"
                        className="col-span-8 sm:col-span-3 px-2 py-1.5 bg-slate-50 rounded-lg text-xs outline-none focus:ring-2 focus:ring-green-200" />
                      <div className="col-span-10 sm:col-span-2 flex flex-col gap-1 text-[11px]">
                        <span className="inline-flex items-center gap-1">
                          <input type="date" value={b.tarikhMula} onChange={(e) => ubahBaris(i, { tarikhMula: e.target.value, tarikhTamat: b.tarikhTamat < e.target.value ? e.target.value : b.tarikhTamat })} className="w-full px-1 py-1 bg-slate-50 rounded-md" />
                        </span>
                        {(b.tarikhTamat !== b.tarikhMula) && <input type="date" value={b.tarikhTamat} min={b.tarikhMula} onChange={(e) => ubahBaris(i, { tarikhTamat: e.target.value })} className="w-full px-1 py-1 bg-slate-50 rounded-md" />}
                        <input value={b.masa} onChange={(e) => ubahBaris(i, { masa: e.target.value })} placeholder="Masa" className="w-full px-1.5 py-1 bg-slate-50 rounded-md" />
                      </div>
                      <button onClick={() => buangBaris(i)} className="col-span-2 sm:col-span-1 justify-self-end p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50" title="Buang"><Trash2 size={14} /></button>
                    </div>
                  ))}
                </div>
                <div className="px-5 py-3 border-t border-slate-100 flex flex-wrap items-center gap-2 pb-[max(12px,env(safe-area-inset-bottom))]">
                  {ralat && <p className="w-full text-xs font-semibold text-red-600">{ralat}</p>}
                  <button onClick={() => setImport({ ...import_, langkah: 1 })} className="px-3 py-2 rounded-xl text-xs font-bold text-slate-500 hover:bg-slate-100">← Kembali</button>
                  <button onClick={() => setImport({ ...import_, baris: [...import_.baris, { asal: "", namaAsal: "", nama: "", calon: [], status: "tiada", kategori: "GURU", jenis: "Tiada", sebab: "", tarikhMula: import_.tarikh, tarikhTamat: import_.tarikh, masa: "" }] })}
                    className="px-3 py-2 rounded-xl text-xs font-bold text-slate-500 hover:bg-slate-100 inline-flex items-center gap-1"><Plus size={13} /> Tambah baris</button>
                  <button onClick={simpan} disabled={sibuk || !import_.baris.length}
                    className="ml-auto px-5 py-2.5 rounded-xl bg-green-600 hover:bg-green-700 text-white font-bold text-sm inline-flex items-center gap-2 disabled:opacity-40">
                    {sibuk ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Simpan {import_.baris.length} rekod
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ---------- dialog log masuk ---------- */}
      {mintaLogin && (
        <div className="fixed inset-0 z-[130] bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-5" onClick={() => !sibuk && setMintaLogin(false)}>
          <form onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); logMasuk(); }} className="w-full max-w-[340px] bg-white rounded-3xl shadow-2xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-xl bg-green-100 text-green-700"><LogIn size={18} /></span>
              <p className="font-black text-slate-800 flex-1">Log masuk</p>
              <button type="button" onClick={() => setMintaLogin(false)} className="p-1 text-slate-400 hover:text-slate-700"><X size={18} /></button>
            </div>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl text-[11px] font-bold">
              {(["guru", "admin"] as const).map((c) => (
                <button type="button" key={c} onClick={() => { setCaraLogin(c); setNilaiLogin(""); setRalatLogin(""); }}
                  className={`py-1.5 rounded-lg ${caraLogin === c ? "bg-white text-green-700 shadow-sm" : "text-slate-500"}`}>{c === "guru" ? "Login ID eRPH" : "Admin"}</button>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">{caraLogin === "guru" ? "Untuk pentadbir dan penyelaras keberadaan. Guna Login ID atau e-mel eRPH." : "Masukkan kata laluan Admin S1STEN."}</p>
            <input autoFocus value={nilaiLogin} onChange={(e) => setNilaiLogin(e.target.value)} type={caraLogin === "admin" ? "password" : "text"}
              placeholder={caraLogin === "admin" ? "Kata laluan admin" : "Login ID eRPH"} autoComplete={caraLogin === "admin" ? "current-password" : "username"}
              autoCapitalize="none" autoCorrect="off" spellCheck={false}
              className="w-full px-3.5 py-3 bg-slate-100 border border-slate-200 rounded-2xl text-base outline-none focus:ring-2 focus:ring-green-300" />
            {ralatLogin && <p className="text-[11px] font-medium text-red-600">{ralatLogin}</p>}
            <button type="submit" disabled={sibuk || !nilaiLogin.trim()} className="w-full py-3 rounded-2xl bg-green-600 hover:bg-green-700 text-white font-bold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-40">
              {sibuk ? <Loader2 size={16} className="animate-spin" /> : <LogIn size={16} />} Masuk
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
