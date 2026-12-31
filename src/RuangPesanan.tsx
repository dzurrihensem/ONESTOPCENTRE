import React, { useEffect, useMemo, useRef, useState } from "react";
import { MessagesSquare, Send, LogIn, LogOut, Reply, Trash2, Loader2, RefreshCw, User, X, ChevronLeft, ChevronRight } from "lucide-react";
import { apiUrl } from "./dataSource";

export type Mesej = { id: string; pid: string; nama: string; gambar: string; bidang: string; teks: string; masa: string };
export type Benang = Mesej & { balasan: Mesej[] };
export type Sesi = { token: string; guru: { nama: string; gambar: string; bidang: string; pid: string; moderator?: boolean; pentadbir?: boolean } };

const KUNCI_SESI = "s1sten-sesi-pesanan";
export const bacaSesi = (): Sesi | null => {
  try { return JSON.parse(localStorage.getItem(KUNCI_SESI) || "null"); } catch { return null; }
};
export const simpanSesi = (s: Sesi | null) => {
  try { s ? localStorage.setItem(KUNCI_SESI, JSON.stringify(s)) : localStorage.removeItem(KUNCI_SESI); } catch { /* */ }
};

export const apiPesanan = async (body?: object, kataLaluanAdmin?: string) => {
  const r = await fetch(apiUrl(body ? "/api/pesanan" : `/api/pesanan?t=${Date.now()}`), body ? {
    method: "POST",
    headers: { "content-type": "application/json", ...(kataLaluanAdmin ? { "x-admin-password": kataLaluanAdmin } : {}) },
    body: JSON.stringify(body),
  } : undefined);
  const ct = r.headers.get("content-type") || "";
  if (!ct.includes("json")) throw new Error(`Pelayan tidak tersedia (kod ${r.status}).`);
  const d = await r.json();
  if (!r.ok) throw Object.assign(new Error(d.ralat || `Ralat ${r.status}`), { status: r.status });
  return d;
};

export const masaRelatif = (iso: string) => {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "baru sahaja";
  if (s < 3600) return `${Math.floor(s / 60)} minit lalu`;
  if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} hari lalu`;
  return new Date(iso).toLocaleDateString("ms-MY", { day: "numeric", month: "short", year: "numeric" });
};

export const Avatar = ({ nama, gambar, besar, gambarUrl }: { nama: string; gambar: string; besar?: boolean; gambarUrl: (u: string) => string }) => {
  const [rosak, setRosak] = useState(false);
  const saiz = besar ? "w-10 h-10" : "w-8 h-8";
  const awalan = nama.split(/\s+/).filter((w) => !/^(bin|binti|bt|b|a\/l|a\/p)$/i.test(w)).slice(0, 2).map((w) => w[0]).join("");
  return gambar && !rosak ? (
    <img src={gambarUrl(gambar)} alt={nama} onError={() => setRosak(true)} className={`${saiz} rounded-full object-cover shrink-0 bg-violet-50 border border-white shadow-sm`} />
  ) : (
    <div className={`${saiz} rounded-full shrink-0 bg-gradient-to-br from-violet-500 to-indigo-500 text-white flex items-center justify-center text-[11px] font-black`}>
      {awalan || <User size={14} />}
    </div>
  );
};

// pautan dalam teks boleh diklik
export const TeksPesanan = ({ teks }: { teks: string }) => (
  <p className="text-sm text-slate-700 whitespace-pre-wrap break-words leading-relaxed">
    {teks.split(/(https?:\/\/[^\s]+)/g).map((b, i) =>
      /^https?:\/\//.test(b) ? <a key={i} href={b} target="_blank" rel="noreferrer" className="text-indigo-600 underline break-all">{b}</a> : b)}
  </p>
);

export const RuangPesanan = ({ gambarUrl, kataLaluanAdmin, padat, ringkas }: {
  gambarUrl: (u: string) => string;
  kataLaluanAdmin?: string;
  padat?: boolean;
  /** Paparan ringkas di bahagian atas Utama: 3 pesanan terkini + butang lihat semua */
  ringkas?: boolean;
}) => {

  const [sesi, setSesi] = useState<Sesi | null>(() => bacaSesi());
  const [senarai, setSenarai] = useState<Benang[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [login, setLogin] = useState("");
  const [teks, setTeks] = useState("");
  const [balas, setBalas] = useState<{ id: string; teks: string } | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [ralat, setRalat] = useState("");
  const kotak = useRef<HTMLTextAreaElement>(null);

  const muat = async () => {
    try { setSenarai((await apiPesanan()).pesanan); setRalat(""); }
    catch (e: any) { setRalat(e.message); }
    setMemuat(false);
  };
  // semak & kemas kini sesi tersimpan (status moderator, nama/gambar terkini)
  useEffect(() => {
    if (!sesi || kataLaluanAdmin) return;
    apiPesanan({ aksi: "sesi", token: sesi.token })
      .then((d) => { const baru = { ...sesi, guru: d.guru }; simpanSesi(baru); setSesi(baru); })
      .catch((e: any) => { if (e.status === 401) { simpanSesi(null); setSesi(null); } });
  }, []);

  useEffect(() => {
    muat();
    const t = setInterval(() => { if (document.visibilityState === "visible") muat(); }, 20000);
    return () => clearInterval(t);
  }, []);

  const tamatSesi = (e: any) => {
    if (e.status === 401 && !kataLaluanAdmin) { simpanSesi(null); setSesi(null); }
    setRalat(e.message);
  };

  const masuk = async () => {
    setSibuk(true); setRalat("");
    try {
      const d = await apiPesanan({ aksi: "log-masuk", login });
      simpanSesi(d); setSesi(d); setLogin("");
    } catch (e: any) { setRalat(e.message); }
    setSibuk(false);
  };

  const hantar = async (isi: string, balasKepada?: string) => {
    if (!sesi || !isi.trim()) return;
    setSibuk(true); setRalat("");
    try {
      const d = await apiPesanan({ aksi: "hantar", token: sesi.token, teks: isi, balasKepada });
      setSenarai(d.pesanan);
      if (balasKepada) setBalas(null); else setTeks("");
    } catch (e: any) { tamatSesi(e); }
    setSibuk(false);
  };

  const padam = async (id: string) => {
    if (!window.confirm("Padam pesanan ini?")) return;
    setSibuk(true);
    try { setSenarai((await apiPesanan({ aksi: "padam", id, token: sesi?.token }, kataLaluanAdmin)).pesanan); }
    catch (e: any) { tamatSesi(e); }
    setSibuk(false);
  };

  const bolehPadam = (m: Mesej) => !!kataLaluanAdmin || !!sesi?.guru.moderator || (sesi && m.pid === sesi.guru.pid);
  const jumlah = useMemo(() => senarai.reduce((a, b) => a + 1 + b.balasan.length, 0), [senarai]);

  const baris = (m: Mesej, kecil?: boolean) => (
    <div key={m.id} className="flex gap-3">
      <Avatar nama={m.nama} gambar={m.gambar} besar={!kecil} gambarUrl={gambarUrl} />
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-bold text-slate-800 text-sm">{m.nama}</span>
          {m.bidang && <span className="text-[10px] font-bold text-violet-500 uppercase tracking-wide">{m.bidang}</span>}
          <span className="text-[10px] text-slate-400" title={new Date(m.masa).toLocaleString("ms-MY")}>· {masaRelatif(m.masa)}</span>
          {bolehPadam(m) && (
            <button onClick={() => padam(m.id)} className="ml-auto text-slate-300 hover:text-red-500" title="Padam"><Trash2 size={13} /></button>
          )}
        </div>
        <TeksPesanan teks={m.teks} />
      </div>
    </div>
  );

  // ---------- kad satu benang (digunakan oleh senarai & karusel) ----------
  const kotakBalas = (b: Benang) =>
    sesi && !kataLaluanAdmin ? (
      <div className={ringkas ? "pt-2 border-t border-slate-100" : "ml-5 sm:ml-12"}>
        {balas?.id === b.id ? (
          <div className="flex gap-2 items-end">
            <textarea autoFocus value={balas.teks} onChange={(e) => setBalas({ id: b.id, teks: e.target.value })} maxLength={1000}
              rows={Math.min(4, Math.max(1, balas.teks.split("\n").length))}
              onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) hantar(balas.teks, b.id); if (e.key === "Escape") setBalas(null); }}
              placeholder={`Balas kepada ${b.nama.split(" ")[0]}...`} className="flex-1 min-w-0 px-3 py-2 neu-input text-sm resize-none" />
            <button onClick={() => hantar(balas.teks, b.id)} disabled={sibuk || !balas.teks.trim()}
              className="p-2.5 bg-violet-600 text-white rounded-xl disabled:opacity-40" title="Hantar balasan">
              {sibuk ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
            </button>
            <button onClick={() => setBalas(null)} className="p-2.5 neu-button text-slate-400" title="Batal"><X size={15} /></button>
          </div>
        ) : (
          <button onClick={() => setBalas({ id: b.id, teks: "" })} className="text-xs font-bold text-violet-600 hover:text-violet-800 inline-flex items-center gap-1">
            <Reply size={13} /> Balas{b.balasan.length ? ` (${b.balasan.length})` : ""}
          </button>
        )}
      </div>
    ) : ringkas && b.balasan.length ? (
      <p className="pt-2 border-t border-slate-100 text-[11px] font-bold text-slate-400">{b.balasan.length} balasan</p>
    ) : null;

  const senaraiBalasan = (b: Benang) =>
    b.balasan.length > 0 && (
      <div className={`${ringkas ? "ml-4 pl-3" : "ml-5 sm:ml-12 pl-4"} border-l-2 border-violet-100 space-y-3`}>
        {b.balasan.map((r) => baris(r, true))}
      </div>
    );

  // ---------- karusel ----------
  const trek = useRef<HTMLDivElement>(null);
  const [boleh, setBoleh] = useState({ kiri: false, kanan: false });
  const kemasTrek = () => {
    const t = trek.current;
    if (t) setBoleh({ kiri: t.scrollLeft > 4, kanan: t.scrollLeft + t.clientWidth < t.scrollWidth - 4 });
  };
  useEffect(() => { kemasTrek(); }, [senarai, memuat]);
  useEffect(() => {
    window.addEventListener("resize", kemasTrek);
    return () => window.removeEventListener("resize", kemasTrek);
  }, []);
  const skrol = (arah: number) => trek.current?.scrollBy({ left: arah * trek.current.clientWidth * 0.9, behavior: "smooth" });

  const logMasukRingkas = !kataLaluanAdmin && !sesi && (
    <div className="flex gap-2">
      <input value={login} onChange={(e) => setLogin(e.target.value)} onKeyDown={(e) => e.key === "Enter" && masuk()}
        placeholder="Login ID eRPH" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="email" className="px-3 py-2 neu-input text-sm w-36 sm:w-40" />
      <button onClick={masuk} disabled={sibuk || !login.trim()}
        className="px-3 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl font-bold text-xs inline-flex items-center gap-1.5 disabled:opacity-40" title="Log masuk untuk menulis & membalas">
        {sibuk ? <Loader2 size={14} className="animate-spin" /> : <LogIn size={14} />} Masuk
      </button>
    </div>
  );

  if (ringkas) {
    return (
      <div className="space-y-3 min-w-0 w-full" style={{ contain: "inline-size" }}>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-xl font-bold text-gray-800 flex items-center gap-3 mr-auto">
            <div className="p-2 neu-icon-wrapper rounded-xl text-violet-500"><MessagesSquare size={20} /></div>
            Ruang Pesanan Guru
            <span className="text-xs font-bold text-violet-600 bg-violet-50 border border-violet-100 rounded-full px-2.5 py-0.5">{jumlah}</span>
          </h2>
          {logMasukRingkas}
          {sesi && (
            <div className="flex items-center gap-2 min-w-0">
              <Avatar nama={sesi.guru.nama} gambar={sesi.guru.gambar} gambarUrl={gambarUrl} />
              <span className="text-xs font-bold text-slate-700 truncate max-w-[140px] hidden sm:inline">{sesi.guru.nama}</span>
              {sesi.guru.moderator && <span className="text-[9px] font-black uppercase tracking-wider text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5" title="Boleh memadam semua pesanan">Moderator</span>}
              <button onClick={() => { simpanSesi(null); setSesi(null); }} className="text-slate-400 hover:text-red-500" title="Log keluar"><LogOut size={15} /></button>
            </div>
          )}
          <div className="flex items-center gap-1.5">
            <button onClick={() => skrol(-1)} disabled={!boleh.kiri} aria-label="Pesanan sebelumnya"
              className="p-2 bg-white rounded-xl border border-slate-200 shadow-sm text-slate-600 hover:text-violet-600 disabled:opacity-30"><ChevronLeft size={16} /></button>
            <button onClick={() => skrol(1)} disabled={!boleh.kanan} aria-label="Pesanan seterusnya"
              className="p-2 bg-white rounded-xl border border-slate-200 shadow-sm text-slate-600 hover:text-violet-600 disabled:opacity-30"><ChevronRight size={16} /></button>
            <button onClick={muat} className="p-2 bg-white rounded-xl border border-slate-200 shadow-sm text-slate-500 hover:text-violet-600" title="Muat semula"><RefreshCw size={15} /></button>
          </div>
        </div>

        {sesi && (
          <div className="flex gap-2 items-end">
            <textarea value={teks} onChange={(e) => setTeks(e.target.value)} maxLength={1000}
              rows={Math.min(6, Math.max(1, teks.split("\n").length))}
              onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); hantar(teks); } }}
              placeholder="Tulis pesanan / hebahan kepada warga guru SSEMJ... (Enter = baris baharu, tekan Hantar untuk pos)"
              className="flex-1 min-w-0 px-4 py-2.5 neu-input text-sm resize-none leading-relaxed" />
            <button onClick={() => hantar(teks)} disabled={sibuk || !teks.trim()}
              className="px-4 py-2.5 bg-violet-600 hover:bg-violet-700 text-white rounded-xl font-bold text-sm inline-flex items-center gap-2 disabled:opacity-40">
              {sibuk ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} <span className="hidden sm:inline">Hantar</span>
            </button>
          </div>
        )}
        {ralat && <p className="text-xs font-medium text-red-600">{ralat}</p>}

        {memuat ? (
          <div className="flex items-center justify-center gap-2 py-6 text-sm text-slate-500"><Loader2 size={16} className="animate-spin" /> Memuatkan pesanan...</div>
        ) : senarai.length === 0 ? (
          <div className="neu-glass p-6 text-center text-slate-400 text-sm">
            Belum ada pesanan.{!sesi && " Log masuk dengan Login ID eRPH untuk menulis pesanan pertama."}
          </div>
        ) : (
          <div className="relative">
            <div ref={trek} onScroll={kemasTrek}
              className="flex gap-3 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {senarai.map((b) => (
                <div key={b.id} className="snap-start shrink-0 w-[85%] sm:w-[340px] h-[230px] neu-glass p-4 flex flex-col gap-2">
                  <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pr-1 space-y-3">
                    {baris(b)}
                    {senaraiBalasan(b)}
                  </div>
                  {kotakBalas(b)}
                </div>
              ))}
            </div>
            {boleh.kanan && <div className="pointer-events-none absolute right-0 top-0 bottom-2 w-8 bg-gradient-to-l from-pink-50/90 to-transparent" />}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={ringkas ? "space-y-3" : "space-y-5"}>
      {!padat && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className={`${ringkas ? "text-xl" : "text-2xl"} font-bold text-gray-800 flex items-center gap-3`}>
            <div className="p-2 neu-icon-wrapper rounded-xl text-violet-500"><MessagesSquare size={22} /></div>
            Ruang Pesanan Guru
            <span className="text-xs font-bold text-violet-600 bg-violet-50 border border-violet-100 rounded-full px-2.5 py-0.5">{jumlah}</span>
          </h2>
          <button onClick={muat} className="p-2 neu-button text-slate-500 hover:text-violet-600" title="Muat semula"><RefreshCw size={16} /></button>
        </div>
      )}

      {/* Log masuk / penulis */}
      {!kataLaluanAdmin && (
        <div className="neu-glass p-4 sm:p-5">
          {sesi ? (
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <Avatar nama={sesi.guru.nama} gambar={sesi.guru.gambar} besar gambarUrl={gambarUrl} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-800 truncate">{sesi.guru.nama}</p>
                  <p className="text-[10px] font-bold text-violet-500 uppercase tracking-wide truncate">{sesi.guru.bidang}</p>
                </div>
                <button onClick={() => { simpanSesi(null); setSesi(null); }} className="text-xs font-bold text-slate-500 hover:text-red-500 inline-flex items-center gap-1">
                  <LogOut size={14} /> Log keluar
                </button>
              </div>
              <div className="flex gap-2 items-end">
                <textarea ref={kotak} value={teks} onChange={(e) => setTeks(e.target.value)} maxLength={1000} rows={2}
                  onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) hantar(teks); }}
                  placeholder="Tulis pesanan kepada warga guru SSEMJ..."
                  className="flex-1 px-4 py-3 neu-input text-sm resize-y min-h-[52px]" />
                <button onClick={() => hantar(teks)} disabled={sibuk || !teks.trim()}
                  className="h-[52px] px-4 bg-violet-600 hover:bg-violet-700 text-white rounded-xl font-bold text-sm inline-flex items-center gap-2 disabled:opacity-40">
                  {sibuk ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} <span className="hidden sm:inline">Hantar</span>
                </button>
              </div>
              <p className="text-[10px] text-slate-400 text-right">{teks.length}/1000 · Ctrl/⌘ + Enter untuk hantar</p>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="flex-1">
                <p className="text-sm font-bold text-slate-800">Log masuk untuk menulis & membalas pesanan</p>
                <p className="text-[11px] text-slate-500">Khas untuk guru berdaftar. Guna Login ID sistem eRPH anda.</p>
              </div>
              <div className="flex gap-2">
                <input value={login} onChange={(e) => setLogin(e.target.value)} onKeyDown={(e) => e.key === "Enter" && masuk()}
                  placeholder="Login ID eRPH" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="email" className="px-4 py-2.5 neu-input text-sm w-44" />
                <button onClick={masuk} disabled={sibuk || !login.trim()}
                  className="px-4 py-2.5 bg-violet-600 hover:bg-violet-700 text-white rounded-xl font-bold text-sm inline-flex items-center gap-2 disabled:opacity-40">
                  {sibuk ? <Loader2 size={16} className="animate-spin" /> : <LogIn size={16} />} Masuk
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {ralat && <p className="text-xs font-medium text-red-600">{ralat}</p>}

      {/* Senarai pesanan */}
      {memuat ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500"><Loader2 size={18} className="animate-spin" /> Memuatkan pesanan...</div>
      ) : senarai.length === 0 ? (
        <div className="neu-glass p-10 text-center text-slate-400">
          <MessagesSquare size={36} className="mx-auto mb-3 opacity-30" />
          <p className="text-sm">Belum ada pesanan. {sesi ? "Jadilah yang pertama!" : ""}</p>
        </div>
      ) : (
        <div className={`space-y-3 ${padat ? "max-h-[520px] overflow-y-auto custom-scrollbar pr-1" : ""}`}>
          {senarai.map((b) => (
            <div key={b.id} className="neu-glass p-4 sm:p-5 space-y-3">
              {baris(b)}
              {senaraiBalasan(b)}
              {kotakBalas(b)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
