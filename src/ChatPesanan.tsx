// Ruang Pesanan Guru dalam bentuk chat terapung:
//  - <PesananTerkini/>  : satu baris nipis di Utama (pesanan terkini sahaja), klik untuk buka chat
//  - <ChatTerapung/>    : butang bulat di bucu kanan bawah + panel chat (skrin penuh di telefon)
import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { MessagesSquare, Send, LogIn, LogOut, Reply, Trash2, Loader2, X, ChevronRight } from "lucide-react";
import { apiPesanan, bacaSesi, simpanSesi, masaRelatif, Avatar, type Benang, type Mesej, type Sesi } from "./RuangPesanan";

// ---------------- kedai kongsi (satu sumber data untuk bar & panel) ----------------
type Keadaan = { senarai: Benang[]; memuat: boolean; ralat: string; sesi: Sesi | null; buka: boolean; dilihat: number };
const KUNCI_DILIHAT = "s1sten-pesanan-dilihat";
const bacaDilihat = () => { try { return Number(localStorage.getItem(KUNCI_DILIHAT)) || 0; } catch { return 0; } };
let keadaan: Keadaan = { senarai: [], memuat: true, ralat: "", sesi: bacaSesi(), buka: false, dilihat: bacaDilihat() };
const pendengar = new Set<() => void>();
const set = (k: Partial<Keadaan>) => { keadaan = { ...keadaan, ...k }; pendengar.forEach((f) => f()); };
const guna = () => useSyncExternalStore((f) => { pendengar.add(f); return () => pendengar.delete(f); }, () => keadaan);

const muat = async () => {
  try { const d = await apiPesanan(); set({ senarai: Array.isArray(d?.pesanan) ? d.pesanan : [], ralat: "", memuat: false }); }
  catch (e: any) { set({ ralat: e.message, memuat: false }); }
};
let mula = false;
const mulakan = () => {
  if (mula) return;
  mula = true;
  muat();
  setInterval(() => { if (document.visibilityState === "visible") muat(); }, keadaan.buka ? 10000 : 25000);
  const s = keadaan.sesi;
  if (s) apiPesanan({ aksi: "sesi", token: s.token })
    .then((d) => { const baru = { ...s, guru: d.guru }; simpanSesi(baru); set({ sesi: baru }); })
    .catch((e: any) => { if (e.status === 401) { simpanSesi(null); set({ sesi: null }); } });
};
/** Kemas kini sesi log masuk (dikongsi dengan Takwim) */
export const tetapkanSesi = (sesi: Sesi | null) => { simpanSesi(sesi); set({ sesi }); };
export const bukaChat = () => {
  const kini = Date.now();
  try { localStorage.setItem(KUNCI_DILIHAT, String(kini)); } catch { /* */ }
  set({ buka: true, dilihat: kini });
  muat();
};
const tutupChat = () => {
  const kini = Date.now();
  try { localStorage.setItem(KUNCI_DILIHAT, String(kini)); } catch { /* */ }
  set({ buka: false, dilihat: kini });
};

const semuaMesej = (s: Benang[]) => s.flatMap((b) => [b as Mesej, ...b.balasan]);
const aktivitiAkhir = (b: Benang) => b.balasan.length ? b.balasan[b.balasan.length - 1].masa : b.masa;

// ---------------- bar pesanan terkini (Utama) ----------------
export const PesananTerkini = ({ gambarUrl }: { gambarUrl: (u: string) => string }) => {
  useEffect(mulakan, []);
  const k = guna();
  const semua = useMemo(() => semuaMesej(k.senarai).sort((a, b) => b.masa.localeCompare(a.masa)), [k.senarai]);
  const terkini = semua[0];
  const belumBaca = semua.filter((m) => Date.parse(m.masa) > k.dilihat && m.pid !== k.sesi?.guru.pid).length;

  return (
    <button onClick={bukaChat}
      className="w-full flex items-center gap-3 p-2.5 pr-3 bg-white/80 hover:bg-white rounded-2xl border border-violet-100 shadow-sm text-left transition group">
      <span className="relative shrink-0 p-2 rounded-xl bg-violet-600 text-white">
        <MessagesSquare size={18} />
        {belumBaca > 0 && <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-black flex items-center justify-center">{belumBaca > 9 ? "9+" : belumBaca}</span>}
      </span>
      {terkini ? (
        <>
          <Avatar nama={terkini.nama} gambar={terkini.gambar} gambarUrl={gambarUrl} />
          <span className="flex-1 min-w-0">
            <span className="flex items-baseline gap-2 min-w-0">
              <span className="text-xs font-bold text-slate-800 truncate">{terkini.nama}</span>
              <span className="text-[10px] text-slate-400 shrink-0">{masaRelatif(terkini.masa)}</span>
            </span>
            <span className="block text-[13px] text-slate-600 truncate">{terkini.teks.replace(/\s+/g, " ")}</span>
          </span>
        </>
      ) : (
        <span className="flex-1 min-w-0 text-sm font-semibold text-slate-600 truncate">
          {k.memuat ? "Memuatkan Ruang Pesanan Guru..." : "Ruang Pesanan Guru — tulis pesanan pertama"}
        </span>
      )}
      <span className="shrink-0 text-[11px] font-bold text-violet-600 inline-flex items-center gap-0.5 group-hover:gap-1.5 transition-all">
        <span className="hidden sm:inline">{k.senarai.length ? `${semua.length} pesanan` : "Buka"}</span> <ChevronRight size={16} />
      </span>
    </button>
  );
};

// ---------------- gelembung mesej ----------------
type PropGelembung = { m: Mesej; milik: boolean; kecil?: boolean; membalas?: string; onBalas?: () => void; onPadam?: () => void; gambarUrl: (u: string) => string };
const Gelembung: React.FC<PropGelembung> = ({ m, milik, kecil, membalas, onBalas, onPadam, gambarUrl }) => {
  const [penuh, setPenuh] = useState(false);
  const panjang = m.teks.length > 220 || m.teks.split("\n").length > 5;
  return (
    <div className={`flex gap-2 ${milik ? "flex-row-reverse" : ""} ${kecil ? (milik ? "pr-4" : "pl-6") : ""}`}>
      {!milik && <Avatar nama={m.nama} gambar={m.gambar} gambarUrl={gambarUrl} />}
      <div className={`max-w-[85%] min-w-0 ${milik ? "items-end" : "items-start"} flex flex-col`}>
        {membalas && (
          <span className="text-[10px] text-slate-400 px-1 inline-flex items-center gap-1 max-w-full truncate">
            <Reply size={10} className="shrink-0" /> membalas {membalas}
          </span>
        )}
        {!milik && (
          <span className="text-[11px] font-bold text-slate-700 px-1 truncate max-w-full">
            {m.nama} {m.bidang && <span className="text-[9px] font-bold text-violet-500 uppercase">· {m.bidang}</span>}
          </span>
        )}
        <div className={`px-3 py-2 rounded-2xl text-[13px] leading-relaxed whitespace-pre-wrap break-words shadow-sm
          ${milik ? "bg-violet-600 text-white rounded-tr-md" : "bg-white text-slate-700 rounded-tl-md border border-slate-100"}
          ${kecil && !milik ? "bg-slate-50" : ""}`}>
          <div className={!penuh && panjang ? "line-clamp-5" : ""}>
            {m.teks.split(/(https?:\/\/[^\s]+)/g).map((b, i) => /^https?:\/\//.test(b)
              ? <a key={i} href={b} target="_blank" rel="noreferrer" className={`underline break-all ${milik ? "text-white" : "text-indigo-600"}`}>{b}</a> : b)}
          </div>
          {panjang && (
            <button onClick={() => setPenuh(!penuh)} className={`mt-1 text-[11px] font-bold ${milik ? "text-violet-100" : "text-violet-600"}`}>
              {penuh ? "Ringkaskan" : "Baca penuh"}
            </button>
          )}
        </div>
        <div className="flex items-center gap-3 px-1 mt-0.5 text-[10px] text-slate-400">
          <span title={new Date(m.masa).toLocaleString("ms-MY")}>{masaRelatif(m.masa)}</span>
          {onBalas && <button onClick={onBalas} className="font-bold text-violet-600 inline-flex items-center gap-0.5"><Reply size={11} /> Balas</button>}
          {onPadam && <button onClick={onPadam} className="hover:text-red-500" title="Padam"><Trash2 size={11} /></button>}
        </div>
      </div>
    </div>
  );
};

// ---------------- butang terapung + panel chat ----------------
export const ChatTerapung = ({ gambarUrl, sembunyi }: { gambarUrl: (u: string) => string; sembunyi?: boolean }) => {
  useEffect(mulakan, []);
  const k = guna();
  const [teks, setTeks] = useState("");
  const [login, setLogin] = useState("");
  const [balasKe, setBalasKe] = useState<Benang | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [ralat, setRalat] = useState("");
  const [mintaLogin, setMintaLogin] = useState(false); // dialog "Masukkan Login ID"
  const [ralatLogin, setRalatLogin] = useState("");
  const bawah = useRef<HTMLDivElement>(null);
  const kotak = useRef<HTMLTextAreaElement>(null);

  const sesi = k.sesi;
  const benang = useMemo(() => [...k.senarai].sort((a, b) => aktivitiAkhir(a).localeCompare(aktivitiAkhir(b))), [k.senarai]);
  const semua = useMemo(() => semuaMesej(k.senarai), [k.senarai]);
  const belumBaca = semua.filter((m) => Date.parse(m.masa) > k.dilihat && m.pid !== sesi?.guru.pid).length;

  // skrol ke mesej terkini bila dibuka / ada mesej baharu
  useEffect(() => { if (k.buka) setTimeout(() => bawah.current?.scrollIntoView({ block: "end" }), 50); }, [k.buka, semua.length]);
  // Esc untuk tutup; kunci skrol halaman di telefon semasa panel dibuka
  useEffect(() => {
    if (!k.buka) return;
    const kekunci = (e: KeyboardEvent) => { if (e.key === "Escape") tutupChat(); };
    window.addEventListener("keydown", kekunci);
    return () => window.removeEventListener("keydown", kekunci);
  }, [k.buka]);

  const tamat = (e: any) => { if (e.status === 401) { simpanSesi(null); set({ sesi: null }); } setRalat(e.message); };
  const hantarDengan = async (s: Sesi) => {
    const d = await apiPesanan({ aksi: "hantar", token: s.token, teks, balasKepada: balasKe?.id });
    set({ senarai: d.pesanan }); setTeks(""); setBalasKe(null);
  };
  // log masuk dari dialog; jika ada pesanan yang sedang ditaip, terus hantar
  const masuk = async () => {
    if (!login.trim()) return;
    setSibuk(true); setRalatLogin(""); setRalat("");
    try {
      const d = await apiPesanan({ aksi: "log-masuk", login }); simpanSesi(d); set({ sesi: d }); setLogin(""); setMintaLogin(false);
      if (teks.trim()) { try { await hantarDengan(d); } catch (e: any) { tamat(e); } }
    } catch (e: any) { setRalatLogin(e.message); }
    setSibuk(false);
  };
  const hantar = async () => {
    if (!teks.trim()) return;
    if (!sesi) { setRalatLogin(""); setMintaLogin(true); return; }
    setSibuk(true); setRalat("");
    try { await hantarDengan(sesi); } catch (e: any) { tamat(e); if (e.status === 401) setMintaLogin(true); }
    setSibuk(false);
  };
  const padam = async (id: string) => {
    if (!sesi || !window.confirm("Padam pesanan ini?")) return;
    try { set({ senarai: (await apiPesanan({ aksi: "padam", id, token: sesi.token })).pesanan }); }
    catch (e: any) { tamat(e); }
  };
  const bolehPadam = (m: Mesej) => !!sesi && (sesi.guru.moderator || m.pid === sesi.guru.pid);

  if (sembunyi) return null;

  return (
    <>
      {/* butang terapung */}
      {!k.buka && (
        <button onClick={bukaChat} aria-label="Buka Ruang Pesanan Guru"
          className="fixed z-[90] bottom-5 right-5 w-14 h-14 rounded-full bg-violet-600 hover:bg-violet-700 text-white shadow-xl shadow-violet-300 flex items-center justify-center transition hover:scale-105">
          <MessagesSquare size={24} />
          {belumBaca > 0 && <span className="absolute -top-1 -right-1 min-w-[22px] h-[22px] px-1 rounded-full bg-red-500 text-white text-[11px] font-black flex items-center justify-center border-2 border-white">{belumBaca > 9 ? "9+" : belumBaca}</span>}
        </button>
      )}

      {/* panel chat */}
      {k.buka && (
        <div className="fixed z-[95] inset-0 sm:inset-auto sm:bottom-5 sm:right-5 sm:w-[400px] sm:h-[min(640px,calc(100vh-40px))] bg-slate-50 sm:rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
          {/* kepala */}
          <div className="flex items-center gap-3 px-4 py-3 bg-violet-600 text-white shrink-0">
            <MessagesSquare size={20} />
            <div className="flex-1 min-w-0">
              <p className="font-bold text-sm leading-tight">Ruang Pesanan Guru</p>
              <p className="text-[10px] text-violet-100 truncate">
                {sesi ? <>Log masuk: {sesi.guru.nama}{sesi.guru.moderator && " · Moderator"}</> : "Tulis pesanan — Login ID eRPH diminta semasa hantar"}
              </p>
            </div>
            {sesi
              ? <button onClick={() => { simpanSesi(null); set({ sesi: null }); }} className="p-1.5 rounded-lg hover:bg-white/15" title="Log keluar"><LogOut size={16} /></button>
              : <button onClick={() => { setRalatLogin(""); setMintaLogin(true); }} className="px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-bold inline-flex items-center gap-1"><LogIn size={13} /> Log masuk</button>}
            <button onClick={tutupChat} className="p-1.5 rounded-lg hover:bg-white/15" title="Tutup (Esc)"><X size={18} /></button>
          </div>

          {/* mesej */}
          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-3 py-4 space-y-4">
            {k.memuat ? (
              <div className="h-full flex items-center justify-center gap-2 text-sm text-slate-500"><Loader2 size={16} className="animate-spin" /> Memuatkan...</div>
            ) : !benang.length ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-slate-400 text-sm px-6">
                <MessagesSquare size={36} className="mb-3 opacity-30" /> Belum ada pesanan.
              </div>
            ) : benang.map((b) => (
              <div key={b.id} className="space-y-1.5">
                <Gelembung m={b} milik={b.pid === sesi?.guru.pid} gambarUrl={gambarUrl}
                  onBalas={() => { setBalasKe(b); kotak.current?.focus(); }}
                  onPadam={bolehPadam(b) ? () => padam(b.id) : undefined} />
                {b.balasan.map((r) => (
                  <Gelembung key={r.id} m={r} kecil membalas={b.nama.split(" ").slice(0, 2).join(" ")} milik={r.pid === sesi?.guru.pid} gambarUrl={gambarUrl}
                    onPadam={bolehPadam(r) ? () => padam(r.id) : undefined} />
                ))}
              </div>
            ))}
            <div ref={bawah} />
          </div>

          {/* kaki: log masuk / tulis */}
          <div className="shrink-0 border-t border-slate-200 bg-white p-3 space-y-2 pb-[max(12px,env(safe-area-inset-bottom))]">
            {ralat && <p className="text-[11px] font-medium text-red-600">{ralat}</p>}
                {balasKe && (
                  <div className="flex items-center gap-2 text-[11px] bg-violet-50 text-violet-700 rounded-lg px-2.5 py-1.5">
                    <Reply size={12} className="shrink-0" />
                    <span className="truncate flex-1">Membalas <b>{balasKe.nama}</b>: {balasKe.teks.replace(/\s+/g, " ")}</span>
                    <button onClick={() => setBalasKe(null)} className="shrink-0 hover:text-red-500"><X size={13} /></button>
                  </div>
                )}
                <div className="flex gap-2 items-end">
                  <textarea ref={kotak} value={teks} onChange={(e) => setTeks(e.target.value)} maxLength={1000}
                    rows={Math.min(5, Math.max(1, teks.split("\n").length))}
                    onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); hantar(); } }}
                    placeholder={balasKe ? "Tulis balasan..." : "Tulis pesanan / hebahan..."}
                    className="flex-1 min-w-0 px-3 py-2.5 bg-slate-100 rounded-2xl text-sm resize-none outline-none focus:ring-2 focus:ring-violet-300 leading-relaxed" />
                  <button onClick={hantar} disabled={sibuk || !teks.trim()} aria-label="Hantar"
                    className="w-10 h-10 shrink-0 rounded-full bg-violet-600 hover:bg-violet-700 text-white flex items-center justify-center disabled:opacity-40">
                    {sibuk ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                  </button>
                </div>
          </div>

          {/* dialog: Masukkan Login ID (kali pertama / sesi tamat) */}
          {mintaLogin && (
            <div className="absolute inset-0 z-10 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-5" onClick={() => !sibuk && setMintaLogin(false)}>
              <form onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); masuk(); }}
                className="w-full max-w-[320px] bg-white rounded-3xl shadow-2xl p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <span className="p-2 rounded-xl bg-violet-100 text-violet-700"><LogIn size={18} /></span>
                  <p className="font-black text-slate-800 flex-1">Masukkan Login ID</p>
                  <button type="button" onClick={() => setMintaLogin(false)} className="p-1 text-slate-400 hover:text-slate-700"><X size={18} /></button>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">Guna Login ID yang sama seperti untuk masuk sistem <b>eRPH</b>, atau e-mel yang didaftarkan dalam eRPH. Ini hanya perlu sekali pada peranti ini.</p>
                <input autoFocus value={login} onChange={(e) => setLogin(e.target.value)}
                  placeholder="Login ID eRPH" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="email"
                  className="w-full px-3.5 py-3 bg-slate-100 border border-slate-200 rounded-2xl text-base outline-none focus:ring-2 focus:ring-violet-300" />
                {ralatLogin && <p className="text-[11px] font-medium text-red-600">{ralatLogin}</p>}
                <button type="submit" disabled={sibuk || !login.trim()}
                  className="w-full py-3 rounded-2xl bg-violet-600 hover:bg-violet-700 text-white font-bold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-40">
                  {sibuk ? <Loader2 size={16} className="animate-spin" /> : <LogIn size={16} />} {teks.trim() ? "Masuk & hantar" : "Masuk"}
                </button>
              </form>
            </div>
          )}
        </div>
      )}
    </>
  );
};
