// Baca mesej keberadaan dari group WhatsApp & jana mesej dalam format yang sama.
// Format yang difahami (contoh):
//   Mohon update keberadaan guru pada hari ini, *Selasa, 17 Nov 2026*
//   MC / CRK / PROGRAM
//   GURU
//   1. Khairina - Bengkel 16-19/11/2026
//   2. Firdaus - bengkel GKMP SK
//      (10pg-4ptg)
//   JURULATIH
//   1. Bad mc
//   MOHON KEBENARAN KELUAR
//   1. Nurul Inzah - 12.30 (urusan anak)
//   LEWAT*
//   1. Hidayah - Appointment anak di HPG

export type JenisKeberadaan = "Tiada" | "Keluar" | "Lewat";
export type RekodWA = {
  nama: string; // nama penuh eRPH ("" jika belum dipadankan)
  namaAsal: string; // nama seperti ditulis dalam WhatsApp
  kategori: "GURU" | "JURULATIH";
  jenis: JenisKeberadaan;
  sebab: string;
  tarikhMula: string; // YYYY-MM-DD
  tarikhTamat: string;
  masa: string; // cth. "10:00–16:00", "12:30"
};
export type BarisHurai = RekodWA & { calon: string[]; status: "padan" | "pilih" | "tiada"; asal: string };
export type GuruRingkas = { name: string; jawatan?: string; bidang?: string };

const BULAN: Record<string, number> = {
  jan: 1, januari: 1, feb: 2, februari: 2, mac: 3, mar: 3, apr: 4, april: 4, mei: 5, may: 5, jun: 6, jul: 7, julai: 7,
  ogo: 8, ogos: 8, aug: 8, sep: 9, sept: 9, september: 9, okt: 10, oct: 10, oktober: 10, nov: 11, november: 11, dis: 12, dec: 12, disember: 12,
};
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : "";
};
export const hariIniISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

// ---------- tarikh mesej ----------
const cariTarikhMesej = (teks: string): string => {
  const m = teks.match(/\b(\d{1,2})\s+(jan\w*|feb\w*|mac|mar\w*|apr\w*|mei|may|jun\w*|jul\w*|ogo\w*|aug\w*|sep\w*|okt\w*|oct\w*|nov\w*|dis\w*|dec\w*)\s+(20\d{2})\b/i);
  if (m) {
    const b = BULAN[m[2].toLowerCase()] ?? BULAN[m[2].toLowerCase().slice(0, 3)];
    if (b) return iso(+m[3], b, +m[1]);
  }
  const n = teks.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](20\d{2})\b/);
  if (n) return iso(+n[3], +n[2], +n[1]);
  return "";
};

// ---------- julat tarikh dalam satu baris ----------
// "16-19/11/2026", "17-19/11", "(19-20/11)", "20/11- 17/12", "1/12-2/12", "17/11"
const RE_JULAT_HARI = /(\d{1,2})\s*[-–]\s*(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{2,4}))?/;
const RE_JULAT_PENUH = /(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{2,4}))?\s*[-–]\s*(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{2,4}))?/;
const RE_TARIKH_TUNGGAL = /\b(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{2,4}))?\b/;
const tahun = (y: string | undefined, lalai: number) => (!y ? lalai : y.length === 2 ? 2000 + +y : +y);

const ambilTarikh = (s: string, rujuk: string) => {
  const yR = +rujuk.slice(0, 4);
  let m = s.match(RE_JULAT_PENUH);
  if (m) {
    const y2 = tahun(m[6] || m[3], yR);
    let y1 = tahun(m[3], y2);
    if (!m[3] && +m[2] > +m[5]) y1 = y2 - 1; // cth. 28/12-3/1
    const a = iso(y1, +m[2], +m[1]), b = iso(y2, +m[5], +m[4]);
    if (a && b) return { mula: a, tamat: b >= a ? b : a, sisa: s.replace(m[0], " ") };
  }
  m = s.match(RE_JULAT_HARI);
  if (m) {
    const y = tahun(m[4], yR);
    const a = iso(y, +m[3], +m[1]), b = iso(y, +m[3], +m[2]);
    if (a && b) return { mula: a, tamat: b >= a ? b : a, sisa: s.replace(m[0], " ") };
  }
  m = s.match(RE_TARIKH_TUNGGAL);
  if (m && +m[2] <= 12) {
    const a = iso(tahun(m[3], yR), +m[2], +m[1]);
    if (a) return { mula: a, tamat: a, sisa: s.replace(m[0], " ") };
  }
  return { mula: "", tamat: "", sisa: s };
};

// ---------- masa ----------
const AKHIRAN = "tengah\\s*hari|tengahari|tghari|petang|malam|pagi|tgri|tgr|tgh|ptg|mlm|pg|a\\.m\\.?|p\\.m\\.?|am|pm";
const RE_MASA = new RegExp(`(?:jam|jm|pukul|pkl)?\\s*(\\d{1,2})(?:[.:](\\d{2}))?\\s*(${AKHIRAN})?`, "i");
const jam24 = (h: number, mnt: number, akh: string | undefined, rujukPM = false) => {
  const a = (akh || "").toLowerCase().replace(/[.\s]/g, "");
  if (/^(pm|ptg|petang|mlm|malam)$/.test(a)) { if (h < 12) h += 12; }
  else if (/^(tgh|tghari|tengahari|tgr|tgri)$/.test(a)) { if (h < 7) h += 12; }
  else if (/^(am|pg|pagi)$/.test(a)) { if (h === 12) h = 0; }
  else if (rujukPM || (h >= 1 && h <= 6)) { if (h < 12) h += 12; } // tanpa akhiran: 1–6 = petang (waktu sekolah)
  return h <= 23 && mnt <= 59 ? `${pad(h)}:${pad(mnt)}` : "";
};
const ambilMasa = (s: string) => {
  // julat masa: "10am-4pm", "10pg-4ptg", "9.00-2.00pm", "7.30-8.30"
  const sat = `(?:jam|jm|pukul|pkl)?\\s*(\\d{1,2})(?:[.:](\\d{2}))?\\s*(${AKHIRAN})?`;
  const julat = s.match(new RegExp(`${sat}\\s*(?:-|–|hingga|sehingga|sampai)\\s*${sat}`, "i"));
  const ada = (m: RegExpMatchArray, i: number) => m[i + 1] !== undefined || m[i + 2] !== undefined; // ada minit atau akhiran
  if (julat && (ada(julat, 0) || ada(julat, 3))) {
    const akhirPM = /^(pm|ptg|petang)$/i.test((julat[6] || "").replace(/[.\s]/g, ""));
    const t2 = jam24(+julat[4], +(julat[5] || 0), julat[6]);
    let t1 = jam24(+julat[1], +(julat[2] || 0), julat[3] || (akhirPM && +julat[1] < +julat[4] ? julat[6] : undefined));
    if (t1 && t2 && t1 > t2 && !julat[3]) t1 = jam24(+julat[1], +(julat[2] || 0), "am");
    if (t1 && t2) return { masa: `${t1}–${t2}`, sisa: s.replace(julat[0], " ") };
  }
  // masa tunggal: mesti ada minit, akhiran atau "jam"
  const re = new RegExp(`(?:\\b(?:jam|jm|pukul|pkl)\\s*\\d{1,2}(?:[.:]\\d{2})?\\s*(?:${AKHIRAN})?)|(?:\\b\\d{1,2}[.:]\\d{2}\\s*(?:${AKHIRAN})?)|(?:\\b\\d{1,2}\\s*(?:${AKHIRAN})\\b)`, "i");
  const t = s.match(re);
  if (t) {
    const m = t[0].match(RE_MASA)!;
    const j = jam24(+m[1], +(m[2] || 0), m[3]);
    if (j) return { masa: j, sisa: s.replace(t[0], " ") };
  }
  return { masa: "", sisa: s };
};

// ---------- padanan nama ----------
const BUANG = new Set(["BIN", "BINTI", "BT", "BTE", "B", "A/L", "A/P", "AL", "AP", "@", "HJ", "HAJI", "HAJAH", "HJH", "DR", "TS", "CIKGU", "CG", "PN", "EN", "CIK", "PUAN", "ENCIK"]);
const token = (n: string) => n.toUpperCase().replace(/[^A-Z0-9@/ ]/g, " ").split(/\s+/).filter((t) => t && !BUANG.has(t));
export const padanNama = (asal: string, guru: GuruRingkas[], alias: Record<string, string>) => {
  const k = asal.trim().toLowerCase().replace(/\s+/g, " ");
  if (alias[k] && guru.some((g) => g.name === alias[k])) return [alias[k]];
  const tk = token(asal);
  if (!tk.length) return [];
  // sama / awalan (cth. "Rozi" -> ROZIDALINA) / sebahagian nama bercantum (cth. "Jannah" -> NURJANNAH)
  const sama = (a: string, b: string) => a === b || (a.length >= 3 && b.startsWith(a)) || (a.length === 1 && b.startsWith(a)) || (a.length >= 5 && b.endsWith(a));
  const skor = guru.map((g) => {
    const tg = token(g.name);
    if (!tk.every((t) => tg.some((x) => sama(t, x)))) return { g, s: 0 };
    // keutamaan: padanan tepat, dan perkataan pertama nama
    let s = 1;
    tk.forEach((t) => { if (tg.includes(t)) s += 2; if (tg[0] === t || tg[0].startsWith(t)) s += 1; });
    return { g, s };
  }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
  if (!skor.length) return [];
  // jika satu calon jelas lebih tinggi skornya, pilih itu sahaja
  if (skor.length > 1 && skor[0].s > skor[1].s && tk.some((t) => token(skor[0].g.name).includes(t))) {
    const tepat = skor.filter((x) => tk.every((t) => token(x.g.name).includes(t)));
    if (tepat.length === 1) return [tepat[0].g.name];
  }
  return skor.map((x) => x.g.name);
};

// ---------- hurai ----------
const bahagianDari = (baris: string): { jenis?: JenisKeberadaan; kategori?: "GURU" | "JURULATIH" } | null => {
  const t = baris.replace(/[*_~:]/g, "").trim();
  if (!t || /^\d+[.)]/.test(t) || t.length > 45) return null;
  const U = t.toUpperCase();
  if (t !== U && !/^(guru|jurulatih|lewat|mc)/i.test(t)) return null; // tajuk biasanya huruf besar
  if (/^GURU(\s+AKADEMIK)?$/.test(U)) return { kategori: "GURU" };
  if (/^JURULATIH/.test(U)) return { kategori: "JURULATIH" };
  if (/LEWAT/.test(U)) return { jenis: "Lewat" };
  if (/KELUAR/.test(U)) return { jenis: "Keluar" };
  if (/\bMC\b|CRK|PROGRAM|CUTI|TIDAK HADIR|KURSUS|BENGKEL/.test(U)) return { jenis: "Tiada" };
  return null;
};

export const huraiWhatsApp = (teksMentah: string, guru: GuruRingkas[], alias: Record<string, string> = {}, tarikhLalai = hariIniISO(), hariIni = hariIniISO()) => {
  // buang aksara tersembunyi yang disisipkan WhatsApp (cth. U+2060 di depan nama dalam senarai)
  let teks = teksMentah.replace(/\r/g, "").replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g, "");
  // Salinan beberapa mesej: "[7:13 AM, 17/11/2026] Nama: ..." -> ambil mesej TERAKHIR yang ada senarai bernombor
  const kepala = /^\[?\d{1,2}[:.]\d{2}(?:\s?[AP]M)?,\s*\d{1,2}\/\d{1,2}\/\d{2,4}\]?\s*(?:-\s*)?[^:\n]{1,60}:\s?/gim;
  if (kepala.test(teks)) {
    const ketul = teks.split(kepala).filter((k) => /^\s*\d+[.)]/m.test(k));
    if (ketul.length) teks = ketul[ketul.length - 1];
  }
  const tarikhMesej = cariTarikhMesej(teks);
  const tarikh = tarikhMesej || tarikhLalai;

  const baris = teks.split("\n");
  let jenis: JenisKeberadaan = "Tiada";
  let kategori: "GURU" | "JURULATIH" = "GURU";
  const entri: { t: string; jenis: JenisKeberadaan; kategori: "GURU" | "JURULATIH" }[] = [];
  let mulaSenarai = false;
  for (const b of baris) {
    const s = b.replace(/[*_~]/g, "").trim();
    if (!s) continue;
    const bh = bahagianDari(s);
    if (bh) {
      if (bh.jenis) { jenis = bh.jenis; kategori = "GURU"; }
      if (bh.kategori) kategori = bh.kategori;
      mulaSenarai = true;
      continue;
    }
    const n = s.match(/^\d+\s*[.)]\s*(.*)$/);
    if (n) { if (n[1].trim()) entri.push({ t: n[1].trim(), jenis, kategori }); mulaSenarai = true; continue; }
    // baris sambungan (teks yang dibalut ke baris baharu)
    if (mulaSenarai && entri.length && /^[(\d]|^[a-z]/.test(s) && s.length < 60) entri[entri.length - 1].t += ` ${s}`;
  }

  const hasil: BarisHurai[] = entri.map(({ t, jenis, kategori }) => {
    // pisahkan nama & keterangan
    let nama = "", ket = "";
    const p = t.match(/^(.+?)\s*[-–—:]\s*(.*)$/);
    if (p && !/^\d/.test(p[1])) { nama = p[1]; ket = p[2]; }
    else {
      // tiada sempang (cth. "Bad mc"): cuba 3, 2, 1 perkataan pertama sebagai nama
      const w = t.split(/\s+/);
      for (let i = Math.min(3, w.length - 1); i >= 1; i--) {
        if (padanNama(w.slice(0, i).join(" "), guru, alias).length) { nama = w.slice(0, i).join(" "); ket = w.slice(i).join(" "); break; }
      }
      if (!nama) { nama = w[0]; ket = w.slice(1).join(" "); }
    }
    nama = nama.replace(/[()]/g, "").trim();
    const tk = ambilTarikh(ket, tarikh);
    const ms = ambilMasa(tk.sisa);
    let sebab = ms.sisa.replace(/\(\s*\)/g, " ").replace(/\b(jam|jm|pukul|pkl)\b/gi, " ").replace(/\s+/g, " ").replace(/^[\s,.;:()\-–]+|[\s,.;:(\-–]+$/g, "").trim();
    sebab = sebab.replace(/^\((.*)\)$/, "$1").trim();
    if ((sebab.match(/\(/g) || []).length !== (sebab.match(/\)/g) || []).length) sebab = sebab.replace(/[()]/g, " ").replace(/\s+/g, " ").trim();
    if (/^[a-z]{2,4}$/i.test(sebab)) sebab = sebab.toUpperCase(); // mc -> MC, crk -> CRK
    if (!sebab && jenis === "Tiada") sebab = "Tidak hadir";
    const calon = padanNama(nama, guru, alias);
    return {
      asal: t,
      namaAsal: nama,
      nama: calon.length === 1 ? calon[0] : "",
      calon,
      status: calon.length === 1 ? "padan" : calon.length ? "pilih" : "tiada",
      kategori,
      jenis,
      sebab: sebab.charAt(0).toUpperCase() + sebab.slice(1),
      // Mohon keluar & lewat sentiasa bagi HARI INI (kecuali tarikh ditulis pada baris itu)
      tarikhMula: tk.mula || (jenis === "Tiada" ? tarikh : hariIni),
      tarikhTamat: tk.tamat || tk.mula || (jenis === "Tiada" ? tarikh : hariIni),
      masa: ms.masa,
    };
  });
  return { tarikh, tarikhMesej, rekod: hasil };
};

// ---------- rekod yang berkuat kuasa pada satu tarikh ----------
export type DataKeberadaan = { hari: Record<string, { rekod: RekodWA[]; oleh: string; masa: string }>; alias: Record<string, string>; penyelaras: string[] };
/** Tarikh senarai yang digunakan untuk paparan sesuatu hari (senarai hari itu, atau senarai terkini sebelumnya) */
export const sumberSenarai = (d: DataKeberadaan | null, tarikh: string): string | null =>
  !d ? null : d.hari[tarikh] ? tarikh : Object.keys(d.hari).filter((k) => k < tarikh).sort().pop() || null;
export const rekodPadaTarikh = (d: DataKeberadaan | null, tarikh: string): RekodWA[] => {
  if (!d) return [];
  if (d.hari[tarikh]) return d.hari[tarikh].rekod.filter((r) => r.tarikhMula <= tarikh && r.tarikhTamat >= tarikh);
  // tiada senarai untuk hari ini: guna senarai terkini sebelum ini, rekod yang tarikh/julatnya merangkumi hari ini
  const lepas = Object.keys(d.hari).filter((k) => k < tarikh).sort().pop();
  if (!lepas) return [];
  return d.hari[lepas].rekod.filter((r) => r.tarikhMula <= tarikh && r.tarikhTamat >= tarikh);
};

// ---------- jana mesej WhatsApp (format group) ----------
const HARI = ["Ahad", "Isnin", "Selasa", "Rabu", "Khamis", "Jumaat", "Sabtu"];
const BLN = ["Jan", "Feb", "Mac", "Apr", "Mei", "Jun", "Jul", "Ogo", "Sep", "Okt", "Nov", "Dis"];
const fmtJulat = (r: RekodWA) => {
  if (r.tarikhMula === r.tarikhTamat) return "";
  const [y1, m1, d1] = r.tarikhMula.split("-").map(Number), [, m2, d2] = r.tarikhTamat.split("-").map(Number);
  return m1 === m2 ? `${d1}-${d2}/${m2}/${y1}` : `${d1}/${m1}-${d2}/${m2}`;
};
const masaPapar = (m: string) => m.replace(/(\d{2}):(\d{2})/g, (_, h, mm) => {
  const H = +h; const a = H < 12 ? "pg" : H < 14 ? "tgh" : "ptg"; const h12 = H % 12 || 12;
  return `${h12}${mm !== "00" ? `.${mm}` : ""}${a}`;
});
export const janaMesej = (tarikh: string, rekod: RekodWA[]) => {
  const [y, m, d] = tarikh.split("-").map(Number);
  const hari = HARI[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  const baris = (r: RekodWA, i: number) => {
    const tambahan = [fmtJulat(r), masaPapar(r.masa)].filter(Boolean).join(", ");
    if (!r.sebab) return `${i + 1}. ${r.namaAsal} - ${tambahan}`;
    return `${i + 1}. ${r.namaAsal} - ${r.sebab}${tambahan ? ` (${tambahan})` : ""}`;
  };
  const kumpulan = (jenis: JenisKeberadaan, ikutKategori: boolean) => {
    const r = rekod.filter((x) => x.jenis === jenis);
    if (!ikutKategori) return r.map(baris).join("\n");
    const g = r.filter((x) => x.kategori !== "JURULATIH"), j = r.filter((x) => x.kategori === "JURULATIH");
    return `*GURU*\n${g.map(baris).join("\n")}\n\n*JURULATIH*\n${j.map(baris).join("\n")}`;
  };
  return [
    "Assalamualaikum dan salam sejahtera..",
    "",
    `Mohon update keberadaan guru pada hari ini, *${hari}, ${d} ${BLN[m - 1]} ${y}*`,
    "",
    "*MC / CRK / PROGRAM*",
    "",
    kumpulan("Tiada", true),
    "",
    "*MOHON KEBENARAN KELUAR*",
    kumpulan("Keluar", false),
    "",
    "*LEWAT*",
    kumpulan("Lewat", false),
  ].join("\n").replace(/\n{3,}/g, "\n\n").trim();
};

/** Nama ringkas untuk mesej (cth. "MOHD DZURRI BIN BACHOK" -> "Dzurri") */
export const namaRingkas = (n: string) => {
  const t = n.split(/\s+/).filter((x) => !/^(MOHD|MUHAMMAD|MUHAMAD|MOHAMAD|MOHAMMAD|MOHAMED|MD|NUR|NURUL|NOR|SITI|AHMAD|ABDUL|AB|WAN|NIK|TENGKU|SYED|SHARIFAH|PUTERI)$/i.test(x));
  const w = (t[0] || n.split(/\s+/)[0] || "").toLowerCase();
  return w.charAt(0).toUpperCase() + w.slice(1);
};
