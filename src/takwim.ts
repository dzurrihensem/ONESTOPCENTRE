// Tukar jadual takwim (CSV / Excel / Word / PDF / Google Sheet) kepada senarai acara
// mengikut kategori: Pengurusan, Kurikulum, HEM, Kokurikulum, Kesenian (+ Umum).

export type JenisAcara = "Cuti" | "Program" | "Peperiksaan" | "Lain-lain";
export type AcaraTakwim = {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  type: JenisAcara;
  description?: string; // "Jabatan: <kategori>"
};
export type SumberTakwim = { jenis: "pautan" | "fail"; url: string; nama?: string; dikemaskini: string };

export const KATEGORI_TAKWIM = [
  { label: "Pengurusan", keywords: ["pengurusan", "pentadbiran", "admin"], type: "Lain-lain" as JenisAcara },
  { label: "Kurikulum", keywords: ["kurikulum", "akademik", "akdmk"], type: "Program" as JenisAcara },
  { label: "HEM", keywords: ["hem", "hal ehwal murid", "halehwalmurid"], type: "Program" as JenisAcara },
  { label: "Kokurikulum", keywords: ["kokurikulum", "koko", "sukan", "ko-ku"], type: "Program" as JenisAcara },
  { label: "Kesenian", keywords: ["kesenian", "seni"], type: "Program" as JenisAcara },
  // Umum hanya digunakan jika tiada kolum kategori di atas
  { label: "Umum", keywords: ["aktiviti", "perkara", "acara", "tajuk", "program", "keterangan", "peristiwa"], type: "Program" as JenisAcara },
];

export const kategoriAcara = (e: { description?: string }) =>
  (e.description || "").replace(/^Jabatan:\s*/i, "").trim() || "Umum";

const norm = (s: string) => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");

// ---------- Tarikh ----------
const BULAN: Record<string, number> = {
  jan: 1, januari: 1, january: 1, feb: 2, februari: 2, february: 2, mac: 3, mar: 3, march: 3,
  apr: 4, april: 4, mei: 5, may: 5, jun: 6, june: 6, jul: 7, julai: 7, july: 7,
  ogo: 8, ogos: 8, aug: 8, august: 8, sep: 9, sept: 9, september: 9, okt: 10, oct: 10, oktober: 10, october: 10,
  nov: 11, november: 11, dis: 12, dec: 12, disember: 12, december: 12,
};
const iso = (y: number, m: number, d: number) => {
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return "";
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCMonth() !== m - 1) return "";
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
};
const tahun = (y: string | undefined, lalai: number) => {
  if (!y) return lalai;
  const n = Number(y);
  return n < 100 ? 2000 + n : n;
};
const tambahHari = (s: string, n: number) => {
  const t = new Date(s + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

/** Satu tarikh atau julat tarikh -> senarai tarikh ISO (julat maksimum 31 hari) */
export const huraiTarikh = (mentah: string, tahunLalai: number): string[] => {
  let s = String(mentah || "").toLowerCase()
    .replace(/\b(ahad|isnin|selasa|rabu|khamis|jumaat|sabtu|sun|mon|tue|wed|thu|fri|sat)[a-z]*\b[,.]?/g, " ")
    .replace(/[–—]/g, "-").replace(/\s+/g, " ").trim();
  if (!s || s === "-") return [];

  // nombor siri Excel
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const t = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400000);
    return [t.toISOString().slice(0, 10)];
  }
  // YYYY-MM-DD (boleh julat)
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:\s*(?:-|hingga|to|sehingga)\s*(\d{4})-(\d{1,2})-(\d{1,2}))?/);
  if (m) {
    const a = iso(+m[1], +m[2], +m[3]);
    const b = m[4] ? iso(+m[4], +m[5], +m[6]) : "";
    return julat(a, b);
  }
  // d/m/yyyy - d/m/yyyy   atau   d - d/m/yyyy   atau d/m - d/m/yyyy
  m = s.match(/^(\d{1,2})(?:[\/.](\d{1,2}))?(?:[\/.](\d{2,4}))?\s*(?:-|hingga|to|sehingga)\s*(\d{1,2})[\/.](\d{1,2})(?:[\/.](\d{2,4}))?$/);
  if (m) {
    const y2 = tahun(m[6], tahunLalai);
    const b = iso(y2, +m[5], +m[4]);
    const a = iso(tahun(m[3], y2), +(m[2] || m[5]), +m[1]);
    return julat(a, b);
  }
  m = s.match(/^(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?$/);
  if (m) return julat(iso(tahun(m[3], tahunLalai), +m[2], +m[1]), "");
  // 5 Jan 2026, 5-9 Januari 2026, 30 Jan - 2 Feb 2026
  m = s.match(/^(\d{1,2})\s*([a-z]+)?\s*(\d{4})?\s*(?:-|hingga|to|sehingga)\s*(\d{1,2})\s+([a-z]+)\s*(\d{4})?$/);
  if (m && BULAN[m[5]]) {
    const y2 = tahun(m[6], tahunLalai);
    const b = iso(y2, BULAN[m[5]], +m[4]);
    const a = iso(tahun(m[3], y2), BULAN[m[2] || m[5]] || BULAN[m[5]], +m[1]);
    return julat(a, b);
  }
  m = s.match(/^(\d{1,2})\s+([a-z]+)\s*(\d{4})?$/);
  if (m && BULAN[m[2]]) return julat(iso(tahun(m[3], tahunLalai), BULAN[m[2]], +m[1]), "");
  return [];
};
const julat = (a: string, b: string): string[] => {
  if (!a) return [];
  if (!b || b <= a) return [a];
  const out: string[] = [];
  for (let d = a, i = 0; d <= b && i < 31; d = tambahHari(d, 1), i++) out.push(d);
  return out;
};

// ---------- Jenis acara ----------
const jenisDariKandungan = (teks: string, lalai: JenisAcara): JenisAcara => {
  const l = teks.toLowerCase();
  if (/cuti|perayaan|holiday/.test(l)) return "Cuti";
  if (/peperiksaan|ujian|assessment|exam|percubaan spm|simulasi spm|\bspm\b.*(bertulis|amali|lisan)/.test(l)) return "Peperiksaan";
  if (/mesyuarat|taklimat|ladap|bengkel/.test(l)) return "Lain-lain";
  return lalai;
};

const KOSONG = new Set(["", "-", "--", "tiada", "n/a", "na", "nil", "x"]);

/** Tahun yang paling kerap disebut dalam jadual (cth. "Bil.1/2027", "JANUARI 2027") */
export const tahunDominan = (grid: string[][]): number | null => {
  const kira: Record<string, number> = {};
  grid.forEach((r) => r.forEach((c) => (String(c).match(/\b20[2-4]\d\b/g) || []).forEach((y) => (kira[y] = (kira[y] || 0) + 1))));
  const terbaik = Object.entries(kira).sort((a, b) => b[1] - a[1])[0];
  return terbaik ? Number(terbaik[0]) : null;
};

const PEMISAH = "\u2029"; // pemisah antara aktiviti berbeza dalam satu sel

/** Tukar grid jadual kepada senarai acara takwim */
export const takwimDariGrid = (gridMentah: string[][], tahunLalai = new Date().getFullYear()) => {
  const grid = gridMentah
    .map((r) => r.map((c) => String(c ?? "").replace(/[^\S\u2029]+/g, " ").replace(/\s*\u2029\s*/g, PEMISAH).trim()))
    .filter((r) => r.some(Boolean));
  // tahun ikut kandungan takwim itu sendiri (bukan tahun semasa)
  tahunLalai = tahunDominan(grid) || tahunLalai;
  if (!grid.length) return { acara: [] as AcaraTakwim[], kolum: [] as string[], tahun: tahunLalai, ralat: "Fail kosong." };

  // baris tajuk = baris pertama yang ada "tarikh"/"date"
  let hi = grid.slice(0, 50).findIndex((r) => r.some((c) => /tarikh|^tkh|^date$/i.test(c)));
  if (hi < 0) hi = 0;
  // tajuk dua tingkat (cth. "AKTIVITI" di atas, "PENGURUSAN | KURIKULUM | ..." di bawah): gabungkan
  const lebar = Math.max(...grid.map((r) => r.length));
  const headers = Array.from({ length: lebar }, (_, i) => norm(grid[hi][i] || ""));
  const adaKategori = (r: string[]) => r.some((c) => KATEGORI_TAKWIM.slice(0, 5).some((k) => k.keywords.some((kw) => norm(c) === norm(kw) || norm(c).startsWith(norm(kw)))));
  while (grid[hi + 1] && adaKategori(grid[hi + 1]) && !huraiTarikh(grid[hi + 1][headers.findIndex((h) => h.includes("tarikh"))] || "", tahunLalai).length) {
    hi++;
    grid[hi].forEach((c, i) => { if (c) headers[i] = `${headers[i]}${norm(c)}`; });
  }
  const iTarikh = headers.findIndex((h) => h.includes("tarikh") || h === "date" || h.startsWith("tkh"));
  if (iTarikh < 0) {
    return { acara: [], kolum: [], tahun: tahunLalai, ralat: "Kolum 'TARIKH' tidak dijumpai. Pastikan jadual ada kolum TARIKH." };
  }

  // padankan kolum kepada kategori (satu kolum hanya untuk satu kategori)
  const kolumKategori: { idx: number; kat: (typeof KATEGORI_TAKWIM)[number] }[] = [];
  const diguna = new Set<number>([iTarikh]);
  for (const kat of KATEGORI_TAKWIM) {
    if (kat.label === "Umum" && kolumKategori.length) break;
    headers.forEach((h, idx) => {
      if (diguna.has(idx)) return;
      if (kat.keywords.some((k) => h.includes(norm(k)))) {
        // "kokurikulum" mengandungi "kurikulum" -> jangan masukkan ke Kurikulum
        if (kat.label === "Kurikulum" && h.includes("kokurikulum")) return;
        if (kat.label === "Kesenian" && h.includes("kokurikulum")) return;
        if (h.includes("catatan") && !kat.keywords.some((k) => h.endsWith(norm(k)))) return;
        kolumKategori.push({ idx, kat });
        diguna.add(idx);
      }
    });
  }
  if (!kolumKategori.length) {
    return { acara: [], kolum: [], tahun: tahunLalai, ralat: "Tiada kolum aktiviti dijumpai (Pengurusan, Kurikulum, HEM, Kokurikulum, Kesenian atau Aktiviti)." };
  }
  // kolum CATATAN: hanya cuti (cuti umum, cuti tambahan KPM, cuti penggal/pertengahan) dimasukkan sebagai acara "Cuti"
  const iCatatan = headers.findIndex((h, idx) => !diguna.has(idx) && h.includes("catatan"));

  const acara: AcaraTakwim[] = [];
  const kunci = new Set<string>();
  let tarikhSebelum: string[] = [];
  let n = 0;
  grid.slice(hi + 1).forEach((r) => {
    if (r.every((c, i) => !c || norm(c) === headers[i])) return; // tajuk berulang
    let tarikh = huraiTarikh(r[iTarikh] || "", tahunLalai);
    // sel tarikh kosong (sel bergabung) -> guna tarikh baris sebelumnya
    if (!tarikh.length && !(r[iTarikh] || "").trim()) tarikh = tarikhSebelum;
    if (!tarikh.length) return;
    tarikhSebelum = tarikh;
    for (const { idx, kat } of kolumKategori) {
     for (const isi of (r[idx] || "").split(PEMISAH).map((x) => x.trim())) {
      if (KOSONG.has(isi.toLowerCase())) continue;
      for (const d of tarikh) {
        const k = `${d}|${kat.label}|${isi.toLowerCase()}`;
        if (kunci.has(k)) continue;
        kunci.add(k);
        acara.push({
          id: `tk-${Date.now().toString(36)}-${(n++).toString(36)}`,
          title: isi,
          date: d,
          type: jenisDariKandungan(isi, kat.type),
          description: `Jabatan: ${kat.label}`,
        });
      }
     }
    }
    // cuti: dari kolum catatan, atau mana-mana sel yang bermula dengan "CUTI ..."
    const calonCuti = [
      ...(iCatatan >= 0 ? (r[iCatatan] || "").split(PEMISAH) : []),
      ...kolumKategori.flatMap(({ idx }) => (r[idx] || "").split(PEMISAH)),
    ].map((x) => x.trim()).filter((x) => /^cuti\b/i.test(x));
    for (const mentah of calonCuti) {
      const isi = mentah.replace(/\s*[–—-]\s*/g, " – ").replace(/\s+/g, " ").trim();
      for (const d of tarikh) {
        const k = `${d}|Cuti|${isi.toLowerCase()}`;
        if (kunci.has(k)) continue;
        kunci.add(k);
        acara.push({ id: `tk-${Date.now().toString(36)}-${(n++).toString(36)}`, title: isi, date: d, type: "Cuti", description: "Jabatan: Cuti" });
      }
    }
  });
  // buang salinan cuti yang sama dalam kolum kategori (sudah dimasukkan sebagai "Cuti")
  const tarikhCuti = new Set(acara.filter((e) => e.description === "Jabatan: Cuti").map((e) => `${e.date}|${e.title.toLowerCase()}`));
  for (let i = acara.length - 1; i >= 0; i--) {
    const e = acara[i];
    if (e.description !== "Jabatan: Cuti" && /^cuti\b/i.test(e.title) && tarikhCuti.has(`${e.date}|${e.title.replace(/\s*[–—-]\s*/g, " – ").replace(/\s+/g, " ").trim().toLowerCase()}`)) acara.splice(i, 1);
  }
  acara.sort((a, b) => a.date.localeCompare(b.date));
  return { acara, kolum: kolumKategori.map((k) => k.kat.label), tahun: tahunLalai, ralat: acara.length ? "" : "Tiada acara dengan tarikh yang sah dijumpai." };
};

// ---------- API ----------
import { apiUrl } from "./dataSource";
export const ambilTakwim = async (): Promise<{ events: AcaraTakwim[]; sumber?: SumberTakwim } | null> => {
  try {
    const r = await fetch(apiUrl(`/api/takwim?t=${Date.now()}`));
    if (!r.ok || !(r.headers.get("content-type") || "").includes("json")) return null;
    const d = await r.json();
    if (Array.isArray(d)) return { events: d }; // pelayan lama (server.ts)
    return { events: d.events || [], sumber: d.sumber };
  } catch {
    return null;
  }
};

export const simpanTakwimPelayan = async (
  kataLaluan: string,
  body: { events?: AcaraTakwim[]; sumber?: { jenis: "pautan"; url: string; nama?: string } | null; fail?: { nama: string; jenisMime: string; base64: string } },
): Promise<{ events: AcaraTakwim[]; sumber?: SumberTakwim }> => {
  const r = await fetch(apiUrl("/api/takwim"), {
    method: "POST",
    headers: { "content-type": "application/json", "x-admin-password": kataLaluan },
    body: JSON.stringify(body),
  });
  const ct = r.headers.get("content-type") || "";
  if (!ct.includes("json")) {
    const t = (await r.text().catch(() => "")).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    throw new Error(`Pelayan memberi respons tidak dijangka (kod ${r.status})${t ? `: ${t.slice(0, 160)}` : ""}`);
  }
  const d = await r.json();
  if (!r.ok) throw new Error(d.ralat || `Ralat ${r.status}`);
  return d;
};

// ---------- Ubah takwim terus dari kalendar (admin / pentadbir) ----------
export type AuthTakwim = { jenis: "guru"; token: string; nama: string } | { jenis: "admin"; kataLaluan: string; nama: string };
export const KATEGORI_EDIT = ["Pengurusan", "Kurikulum", "HEM", "Kokurikulum", "Kesenian", "Cuti", "Umum"];
export const ubahTakwim = async (auth: AuthTakwim, body: object): Promise<any> => {
  const r = await fetch(apiUrl("/api/takwim"), {
    method: "POST",
    headers: { "content-type": "application/json", ...(auth.jenis === "admin" ? { "x-admin-password": auth.kataLaluan } : { "x-token-guru": auth.token }) },
    body: JSON.stringify(body),
  });
  const d = (r.headers.get("content-type") || "").includes("json") ? await r.json() : {};
  if (!r.ok) { const e: any = new Error(d.ralat || `Ralat ${r.status}`); e.status = r.status; throw e; }
  return d;
};

// ---------- PDF jadual takwim (cth. dicetak dari Google Docs / Word) ----------
export type ItemPdf = { x: number; y: number; s: string; w?: number };

/**
 * Bina semula jadual daripada kedudukan teks PDF:
 *  - lajur dikenal pasti daripada kedudukan kiri teks yang berulang, dipadankan dengan tajuk;
 *  - setiap baris berpaksikan sel TARIKH; teks dalam sel (yang terletak di tengah secara menegak)
 *    dikumpul menjadi blok dan diberikan kepada tarikh yang paling hampir.
 */
export const gridTakwimDariPdf = (pages: ItemPdf[][], tahunLalai = new Date().getFullYear()): string[][] => {
  const tahun = tahunDominan([pages.flat().map((i) => i.s)]) || tahunLalai;
  const lebarItem = (i: ItemPdf) => i.w ?? i.s.length * 3.6;
  const isKategori = (t: string) => KATEGORI_TAKWIM.slice(0, 5).some((k) => k.keywords.some((kw) => norm(t) === norm(kw)));

  const labelTertib: string[] = [];
  const barisKeluar: Record<string, string>[] = [];
  let pusatSebelum: { label: string; c: number }[] = [];

  // jarak baris biasa dalam sel -> had pemisahan blok (dikira sekali untuk semua halaman)
  const jarak: number[] = [];
  pages.forEach((pg) => {
    const ikutX = new Map<number, number[]>();
    pg.forEach((i) => { const k = Math.round(i.x); (ikutX.get(k) || ikutX.set(k, []).get(k)!).push(i.y); });
    ikutX.forEach((ys) => {
      ys.sort((a, b) => b - a);
      for (let k = 1; k < ys.length; k++) { const d = ys[k - 1] - ys[k]; if (d > 2 && d < 20) jarak.push(d); }
    });
  });
  jarak.sort((a, b) => a - b);
  const hadRapat = (jarak[Math.floor(jarak.length * 0.3)] || 9) * 1.15;

  pages.forEach((pg) => {
    // 1) tajuk lajur halaman ini
    const t = pg.find((i) => /^tarikh$|^tkh/i.test(i.s.trim()));
    let badan = pg;
    let pusat = pusatSebelum;
    if (t) {
      const kat = pg.filter((i) => Math.abs(i.y - t.y) < 22 && isKategori(i.s));
      const bawah = Math.min(t.y, ...kat.map((i) => i.y));
      const TAJUK_LAIN = /^(minggu|tarikh|tkh|hari|catatan|tindakan|pelaksana|penyelaras|bil|aktiviti umum|aktiviti|program|keterangan)$/i;
      const tajuk = pg.filter((i) => i.y >= bawah - 2 && i.y <= t.y + 3 && (isKategori(i.s) || TAJUK_LAIN.test(i.s.trim())) && !/[&,.()\/-]/.test(i.s) && !/^aktiviti$/i.test(i.s.trim()));
      pusat = tajuk.map((i) => ({ label: i.s.trim().toUpperCase(), c: i.x + lebarItem(i) / 2 })).sort((a, b) => a.c - b.c);
      pusatSebelum = pusat;
      badan = pg.filter((i) => i.y < bawah - 2);
    }
    if (!pusat.length) return;
    pusat.forEach((p) => { if (!labelTertib.includes(p.label)) labelTertib.push(p.label); });

    // 2) lajur: kluster kedudukan kiri teks, dipadankan dengan tajuk di sebelah kanannya
    const kira = new Map<number, number>();
    badan.forEach((i) => { const k = Math.round(i.x / 3) * 3; kira.set(k, (kira.get(k) || 0) + 1); });
    const mula: number[] = [];
    [...kira.entries()].filter(([, n]) => n >= 2).map(([x]) => x).sort((a, b) => a - b)
      .forEach((x) => { if (!mula.length || x - mula[mula.length - 1] > 8) mula.push(x); });
    const lajur: { x: number; label: string }[] = [];
    mula.forEach((x) => {
      const h = pusat.find((p) => p.c > x - 4) || pusat[pusat.length - 1];
      if (lajur.length && lajur[lajur.length - 1].label === h.label) return; // sub-kluster lajur yang sama
      lajur.push({ x, label: h.label });
    });
    const lajurBagi = (it: ItemPdf) => {
      let k = 0;
      for (let j = 0; j < lajur.length; j++) if (it.x >= lajur[j].x - 5) k = j;
      return lajur[k]?.label;
    };
    const labelTarikh = pusat.find((p) => /tarikh|tkh/i.test(p.label))?.label;
    if (!labelTarikh) return;

    // 3) baris: berpaksikan sel tarikh
    const paksi = badan.filter((i) => lajurBagi(i) === labelTarikh && huraiTarikh(i.s, tahun).length).sort((a, b) => b.y - a.y);
    if (!paksi.length) return;
    const baris: Record<string, string[]>[] = paksi.map(() => ({}));
    new Set(lajur.map((l) => l.label)).forEach((label) => {
      if (label === labelTarikh) return;
      const it = badan.filter((i) => lajurBagi(i) === label).sort((a, b) => b.y - a.y || a.x - b.x);
      const blok: ItemPdf[][] = [];
      it.forEach((i) => {
        const akhir = blok[blok.length - 1];
        // baris yang bermula dengan "CUTI" ialah sel baharu (sel cuti berturut-turut sering rapat)
        if (akhir && akhir[akhir.length - 1].y - i.y <= hadRapat && !/^CUTI\b/.test(i.s.trim())) akhir.push(i);
        else blok.push([i]);
      });
      blok.forEach((b) => {
        const tengah = (b[0].y + b[b.length - 1].y) / 2;
        let terbaik = 0;
        paksi.forEach((p, pi) => { if (Math.abs(p.y - tengah) < Math.abs(paksi[terbaik].y - tengah)) terbaik = pi; });
        if (Math.abs(paksi[terbaik].y - tengah) > 60) return; // nota kaki / tajuk
        const teks = b.map((i) => i.s.trim()).join(" ").replace(/\s+/g, " ");
        (baris[terbaik][label] ||= []).push(teks);
      });
    });
    paksi.forEach((p, pi) => {
      const r: Record<string, string> = { [labelTarikh]: p.s.trim() };
      Object.entries(baris[pi]).forEach(([k, v]) => (r[k] = v.join(PEMISAH)));
      barisKeluar.push(r);
    });
  });

  if (!barisKeluar.length) return pages.map((pg) => pg.map((i) => i.s));
  return [labelTertib, ...barisKeluar.map((r) => labelTertib.map((l) => r[l] || ""))];
};
