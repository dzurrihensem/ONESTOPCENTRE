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
  { label: "Umum", keywords: ["aktiviti", "perkara", "acara", "tajuk", "program", "keterangan", "peristiwa", "catatan"], type: "Program" as JenisAcara },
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
  if (/peperiksaan|ujian|assessment|pentaksiran|exam|pbd|spm|pt3/.test(l)) return "Peperiksaan";
  if (/mesyuarat|taklimat|ladap|bengkel/.test(l)) return "Lain-lain";
  return lalai;
};

const KOSONG = new Set(["", "-", "--", "tiada", "n/a", "na", "nil", "x"]);

/** Tukar grid jadual kepada senarai acara takwim */
export const takwimDariGrid = (gridMentah: string[][], tahunLalai = new Date().getFullYear()) => {
  const grid = gridMentah
    .map((r) => r.map((c) => String(c ?? "").replace(/\s+/g, " ").trim()))
    .filter((r) => r.some(Boolean));
  if (!grid.length) return { acara: [] as AcaraTakwim[], kolum: [] as string[], ralat: "Fail kosong." };

  // baris tajuk = baris pertama yang ada "tarikh"/"date"
  let hi = grid.slice(0, 50).findIndex((r) => r.some((c) => /tarikh|^tkh|^date$/i.test(c)));
  if (hi < 0) hi = 0;
  const headers = grid[hi].map(norm);
  const iTarikh = headers.findIndex((h) => h.includes("tarikh") || h === "date" || h.startsWith("tkh"));
  if (iTarikh < 0) {
    return { acara: [], kolum: [], ralat: "Kolum 'TARIKH' tidak dijumpai. Pastikan jadual ada kolum TARIKH." };
  }

  // padankan kolum kepada kategori (satu kolum hanya untuk satu kategori)
  const kolumKategori: { idx: number; kat: (typeof KATEGORI_TAKWIM)[number] }[] = [];
  const diguna = new Set<number>([iTarikh]);
  for (const kat of KATEGORI_TAKWIM) {
    headers.forEach((h, idx) => {
      if (diguna.has(idx)) return;
      if (kat.keywords.some((k) => h.includes(norm(k)))) {
        // "kokurikulum" mengandungi "kurikulum" -> jangan masukkan ke Kurikulum
        if (kat.label === "Kurikulum" && h.includes("kokurikulum")) return;
        if (kat.label === "Kesenian" && h.includes("kokurikulum")) return;
        kolumKategori.push({ idx, kat });
        diguna.add(idx);
      }
    });
  }
  if (!kolumKategori.length) {
    return { acara: [], kolum: [], ralat: "Tiada kolum aktiviti dijumpai (Pengurusan, Kurikulum, HEM, Kokurikulum, Kesenian atau Aktiviti)." };
  }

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
      const isi = (r[idx] || "").trim();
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
  });
  acara.sort((a, b) => a.date.localeCompare(b.date));
  return { acara, kolum: kolumKategori.map((k) => k.kat.label), ralat: acara.length ? "" : "Tiada acara dengan tarikh yang sah dijumpai." };
};

// ---------- API ----------
export const ambilTakwim = async (): Promise<{ events: AcaraTakwim[]; sumber?: SumberTakwim } | null> => {
  try {
    const r = await fetch(`/api/takwim?t=${Date.now()}`);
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
  body: { events: AcaraTakwim[]; sumber?: { jenis: "pautan"; url: string; nama?: string } | null; fail?: { nama: string; jenisMime: string; base64: string } },
): Promise<{ events: AcaraTakwim[]; sumber?: SumberTakwim }> => {
  const r = await fetch("/api/takwim", {
    method: "POST",
    headers: { "content-type": "application/json", "x-admin-password": kataLaluan },
    body: JSON.stringify(body),
  });
  const ct = r.headers.get("content-type") || "";
  if (!ct.includes("json")) throw new Error("Pelayan tidak tersedia. Simpanan takwim hanya berfungsi selepas deploy ke Netlify.");
  const d = await r.json();
  if (!r.ok) throw new Error(d.ralat || `Ralat ${r.status}`);
  return d;
};
