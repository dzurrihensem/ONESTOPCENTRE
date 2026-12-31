import React, { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, CalendarCheck, Sparkles, BarChart3, Pencil, Plus, Trash2, X, Loader2, LogIn, Check, ShieldCheck } from "lucide-react";
import { kategoriAcara, ubahTakwim, KATEGORI_EDIT, type AuthTakwim } from "./takwim";
import { apiPesanan, bacaSesi } from "./RuangPesanan";
import { tetapkanSesi } from "./ChatPesanan";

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

const tambahHari = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const JENIS = ["Program", "Peperiksaan", "Lain-lain", "Cuti"];
type Borang = { id?: string; title: string; date: string; hingga: string; kategori: string; type: string };

export const TakwimBento = ({ events, semua, onBerubah }: { events: Acara[]; semua?: Acara[]; onBerubah?: (e: Acara[]) => void }) => {
  const hariIni = isoTempatan(new Date());
  // ----- mod ubah (admin / pentadbir) -----
  const [auth, setAuth] = useState<AuthTakwim | null>(null);
  const [mintaLogin, setMintaLogin] = useState(false);
  const [caraLogin, setCaraLogin] = useState<"guru" | "admin">("guru");
  const [nilaiLogin, setNilaiLogin] = useState("");
  const [ralatLogin, setRalatLogin] = useState("");
  const [borang, setBorang] = useState<Borang | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [ralat, setRalat] = useState("");
  const tamatSesi = (e: any) => { if (e.status === 401) { setAuth(null); setBorang(null); } setRalat(e.message); };

  const mulaUbah = async () => {
    if (auth) { setAuth(null); setBorang(null); return; } // tekan sekali lagi = selesai
    setRalat(""); setRalatLogin("");
    const s = bacaSesi(); // guna sesi Ruang Pesanan jika sudah log masuk
    if (s?.token) {
      setSibuk(true);
      try { const d = await ubahTakwim({ jenis: "guru", token: s.token, nama: s.guru.nama }, { aksi: "semak" }); setAuth({ jenis: "guru", token: s.token, nama: d.nama }); }
      catch (e: any) { if (e.status === 403) setRalat(e.message); else setMintaLogin(true); }
      setSibuk(false);
      return;
    }
    setMintaLogin(true);
  };
  const logMasuk = async () => {
    if (!nilaiLogin.trim()) return;
    setSibuk(true); setRalatLogin("");
    try {
      if (caraLogin === "admin") {
        const a: AuthTakwim = { jenis: "admin", kataLaluan: nilaiLogin, nama: "Admin" };
        await ubahTakwim(a, { aksi: "semak" });
        setAuth(a);
      } else {
        const sesi = await apiPesanan({ aksi: "log-masuk", login: nilaiLogin });
        tetapkanSesi(sesi);
        const d = await ubahTakwim({ jenis: "guru", token: sesi.token, nama: sesi.guru.nama }, { aksi: "semak" });
        setAuth({ jenis: "guru", token: sesi.token, nama: d.nama });
      }
      setMintaLogin(false); setNilaiLogin("");
    } catch (e: any) { setRalatLogin(e.message); }
    setSibuk(false);
  };
  const simpanBorang = async () => {
    if (!auth || !borang || !borang.title.trim() || !borang.date) return;
    setSibuk(true); setRalat("");
    try {
      const akhir = !borang.id && borang.hingga > borang.date ? borang.hingga : borang.date;
      let d: any = null;
      for (let t = borang.date, i = 0; t <= akhir && i < 62; t = tambahHari(t, 1), i++) {
        d = await ubahTakwim(auth, { aksi: "simpan-acara", acara: {
          id: borang.id, title: borang.title.trim(), date: t, type: borang.type,
          description: borang.kategori === "Umum" ? "" : `Jabatan: ${borang.kategori}`,
        } });
      }
      if (d?.events) onBerubah?.(d.events);
      setBorang(null);
    } catch (e: any) { tamatSesi(e); }
    setSibuk(false);
  };
  const padamAcara = async (e: Acara) => {
    if (!auth || !window.confirm(`Padam "${e.title}" (${fmt(e.date)})?`)) return;
    setSibuk(true); setRalat("");
    try { const d = await ubahTakwim(auth, { aksi: "padam-acara", id: e.id }); onBerubah?.(d.events); }
    catch (er: any) { tamatSesi(er); }
    setSibuk(false);
  };
  const cutiIkutTarikh = useMemo(() => {
    const m: Record<string, string> = {};
    (semua || events).forEach((e) => { if (e.type === "Cuti" && !m[e.date]) m[e.date] = e.title; });
    return m;
  }, [semua, events]);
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
  const kiraKat = ["Pengurusan", "Kurikulum", "HEM", "Kokurikulum", "Kesenian", "Cuti", "Umum"]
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
            {onBerubah && (
              <button onClick={mulaUbah} disabled={sibuk && !auth}
                className={`px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1 rounded-xl ${auth ? "bg-emerald-600 text-white" : "neu-button text-slate-600"}`}
                title={auth ? `Mod ubah: ${auth.nama}. Tekan untuk selesai.` : "Ubah takwim (admin / pentadbir)"}>
                {auth ? <><Check size={12} /> Selesai</> : sibuk ? <Loader2 size={12} className="animate-spin" /> : <><Pencil size={12} /> Ubah</>}
              </button>
            )}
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
            const cuti = cutiIkutTarikh[d];
            return (
              <button key={d} onClick={() => setDipilih(d)} title={[cuti, ...ev.filter((e) => e.title !== cuti).map((e) => e.title)].filter(Boolean).join("\n")}
                className={`min-h-[38px] rounded-lg border text-left px-1.5 py-1 flex flex-col justify-between transition
                  ${aktif ? "border-indigo-500 bg-indigo-50 ring-1 ring-indigo-200" : kini ? "border-amber-300 bg-amber-50/50" : cuti ? "border-red-100 bg-red-50 hover:border-red-300" : "border-slate-100 hover:border-indigo-200 hover:bg-slate-50"}`}>
                <span className={`text-[11px] font-bold leading-none ${kini ? "text-amber-600" : cuti ? "text-red-600" : "text-slate-700"}`}>{Number(d.slice(8))}</span>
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
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-red-50 border border-red-200" /><span className="w-1.5 h-1.5 rounded-full bg-red-500" />Cuti</span>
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
          {auth && (
            <button onClick={() => setBorang({ title: "", date: dipilih, hingga: dipilih, kategori: "Pengurusan", type: "Program" })}
              className="ml-1 px-2 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-bold normal-case tracking-normal inline-flex items-center gap-1 hover:bg-indigo-700">
              <Plus size={12} /> Tambah
            </button>
          )}
        </h4>
        {auth && (
          <p className="mb-2 -mt-1 text-[10px] font-semibold text-emerald-700 inline-flex items-center gap-1 shrink-0">
            <ShieldCheck size={12} /> Mod ubah · {auth.nama}
          </p>
        )}
        {ralat && <p className="mb-2 text-[11px] font-semibold text-red-600 shrink-0">{ralat}</p>}
        {borang && (
          <div className="mb-3 p-3 rounded-xl border border-indigo-200 bg-white space-y-2 shrink-0">
            <textarea autoFocus value={borang.title} onChange={(e) => setBorang({ ...borang, title: e.target.value })} rows={2} maxLength={500}
              placeholder="Tajuk acara / cuti" className="w-full px-2.5 py-2 bg-slate-50 rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-indigo-200 resize-none" />
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[9px] font-bold text-slate-500 uppercase">Tarikh
                <input type="date" value={borang.date} onChange={(e) => setBorang({ ...borang, date: e.target.value, hingga: borang.hingga < e.target.value ? e.target.value : borang.hingga })}
                  className="mt-0.5 w-full px-2 py-1.5 bg-slate-50 rounded-lg text-xs font-semibold normal-case" />
              </label>
              {!borang.id ? (
                <label className="text-[9px] font-bold text-slate-500 uppercase">Hingga
                  <input type="date" value={borang.hingga} min={borang.date} onChange={(e) => setBorang({ ...borang, hingga: e.target.value })}
                    className="mt-0.5 w-full px-2 py-1.5 bg-slate-50 rounded-lg text-xs font-semibold normal-case" />
                </label>
              ) : <span />}
              <label className="text-[9px] font-bold text-slate-500 uppercase">Kategori
                <select value={borang.kategori} onChange={(e) => setBorang({ ...borang, kategori: e.target.value, type: e.target.value === "Cuti" ? "Cuti" : borang.type === "Cuti" ? "Program" : borang.type })}
                  className="mt-0.5 w-full px-2 py-1.5 bg-slate-50 rounded-lg text-xs font-semibold normal-case">
                  {KATEGORI_EDIT.map((k) => <option key={k}>{k}</option>)}
                </select>
              </label>
              <label className="text-[9px] font-bold text-slate-500 uppercase">Jenis
                <select value={borang.type} onChange={(e) => setBorang({ ...borang, type: e.target.value })}
                  className="mt-0.5 w-full px-2 py-1.5 bg-slate-50 rounded-lg text-xs font-semibold normal-case">
                  {JENIS.map((k) => <option key={k}>{k}</option>)}
                </select>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button onClick={() => setBorang(null)} className="px-3 py-1.5 rounded-lg text-[11px] font-bold text-slate-500 hover:bg-slate-100">Batal</button>
              <button onClick={simpanBorang} disabled={sibuk || !borang.title.trim()}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-40">
                {sibuk ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />} Simpan
              </button>
            </div>
          </div>
        )}
        <div className="space-y-2 overflow-y-auto custom-scrollbar pr-1 flex-1 min-h-0">
          {acaraDipilih.length ? acaraDipilih.map((e) => (
            <div key={e.id} className={`p-3 neu-inset rounded-xl border-l-4 ${e.type === "Cuti" ? "border-l-red-500" : "border-l-indigo-500"}`}>
              <div className="flex items-center gap-2 mb-1">
                <span className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full ${lencanaJenis(e.type)}`}>{e.type}</span>
                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider truncate">{kategoriAcara(e)}</span>
                {auth && (
                  <span className="ml-auto flex gap-1 shrink-0">
                    <button onClick={() => setBorang({ id: e.id, title: e.title, date: e.date, hingga: e.date, type: e.type, kategori: kategoriAcara(e) })}
                      className="p-1 rounded-md text-slate-400 hover:text-indigo-600 hover:bg-indigo-50" title="Ubah"><Pencil size={12} /></button>
                    <button onClick={() => padamAcara(e)} className="p-1 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50" title="Padam"><Trash2 size={12} /></button>
                  </span>
                )}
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

      {/* dialog log masuk untuk mengubah takwim */}
      {mintaLogin && (
        <div className="fixed inset-0 z-[120] bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-5" onClick={() => !sibuk && setMintaLogin(false)}>
          <form onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); logMasuk(); }}
            className="w-full max-w-[340px] bg-white rounded-3xl shadow-2xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-xl bg-indigo-100 text-indigo-700"><Pencil size={18} /></span>
              <p className="font-black text-slate-800 flex-1">Log masuk untuk ubah takwim</p>
              <button type="button" onClick={() => setMintaLogin(false)} className="p-1 text-slate-400 hover:text-slate-700"><X size={18} /></button>
            </div>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl text-[11px] font-bold">
              {(["guru", "admin"] as const).map((c) => (
                <button type="button" key={c} onClick={() => { setCaraLogin(c); setNilaiLogin(""); setRalatLogin(""); }}
                  className={`py-1.5 rounded-lg ${caraLogin === c ? "bg-white text-indigo-700 shadow-sm" : "text-slate-500"}`}>
                  {c === "guru" ? "Pentadbir (Login ID eRPH)" : "Admin"}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              {caraLogin === "guru"
                ? "Hanya Pengetua, Penolong Kanan dan moderator boleh mengubah takwim. Guna Login ID eRPH atau e-mel eRPH anda."
                : "Masukkan kata laluan Admin S1STEN."}
            </p>
            <input autoFocus value={nilaiLogin} onChange={(e) => setNilaiLogin(e.target.value)}
              type={caraLogin === "admin" ? "password" : "text"}
              placeholder={caraLogin === "admin" ? "Kata laluan admin" : "Login ID eRPH"}
              autoComplete={caraLogin === "admin" ? "current-password" : "username"} autoCapitalize="none" autoCorrect="off" spellCheck={false}
              className="w-full px-3.5 py-3 bg-slate-100 border border-slate-200 rounded-2xl text-base outline-none focus:ring-2 focus:ring-indigo-300" />
            {ralatLogin && <p className="text-[11px] font-medium text-red-600">{ralatLogin}</p>}
            <button type="submit" disabled={sibuk || !nilaiLogin.trim()}
              className="w-full py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-40">
              {sibuk ? <Loader2 size={16} className="animate-spin" /> : <LogIn size={16} />} Masuk
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
