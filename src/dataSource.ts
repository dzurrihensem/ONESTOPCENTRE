// Baca senarai guru / murid daripada Google Sheet, XLSX/CSV, DOCX atau PDF
// dan tukar kepada jadual { headers, rows }.

export type Sumber = {
  jenis: "pautan" | "fail";
  url: string;
  namaFail?: string;
  format?: string;
  dikemaskini: string;
};
export type KonfigSumber = { guru?: Sumber; murid?: Sumber };
export type Jadual = { headers: string[]; rows: Record<string, string>[]; format: string };

// ---------- API (Netlify Functions) ----------
// Pelayan data S1STEN kini di Vercel (fungsi /api/*) dengan storan Firebase Firestore.
// Panggilan /api/* dihantar ke pelayan laman itu sendiri. Salinan lama di Netlify juga dihalakan ke Vercel.
export const API_UTAMA = "https://onestopcentre.vercel.app";
/** fetch ke pelayan S1STEN dengan mesej yang jelas bila sambungan gagal (Safari: "Load failed") */
export const fetchApi = async (path: string, init?: RequestInit) => {
  try { return await fetch(apiUrl(path), init); }
  catch {
    throw new Error("Tidak dapat menghubungi pelayan S1STEN. Pastikan internet ada, kemudian tutup dan buka semula S1STEN (onestopcentre.vercel.app) untuk mendapatkan versi terkini.");
  }
};
export const apiUrl = (path: string) => {
  if (!path.startsWith("/api/")) return path;
  const h = typeof location !== "undefined" ? location.hostname : "";
  return h.endsWith(".netlify.app") || h.endsWith(".netlify.live") ? `${API_UTAMA}${path}` : path;
};
export const ambilKonfig = async (): Promise<KonfigSumber> => {
  try {
    const r = await fetch(apiUrl(`/api/sumber-data?t=${Date.now()}`));
    if (!r.ok || !(r.headers.get("content-type") || "").includes("json")) return {};
    return await r.json();
  } catch {
    return {};
  }
};

export const simpanKonfig = async (
  kataLaluan: string,
  body: { jenis: "guru" | "murid"; url?: string; padam?: boolean; fail?: { nama: string; jenisMime: string; base64: string } },
): Promise<KonfigSumber> => {
  const r = await fetch(apiUrl("/api/sumber-data"), {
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

export const failKeBase64 = (f: File): Promise<string> =>
  new Promise((ok, gagal) => {
    const fr = new FileReader();
    fr.onload = () => ok(String(fr.result).split(",")[1] || "");
    fr.onerror = () => gagal(fr.error);
    fr.readAsDataURL(f);
  });

// ---------- Muat turun ----------
const gsheetCsvUrl = (url: string): string | null => {
  const m = url.match(/docs\.google\.com\/spreadsheets\/d\/([^/]+)/);
  if (!m || m[1] === "e") return null;
  const gid = (url.match(/[#&?]gid=(\d+)/) || [])[1] || "0";
  return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv&gid=${gid}`;
};

const muatTurun = async (sumber: Sumber): Promise<{ buf: ArrayBuffer; nama: string; mime: string }> => {
  let url = sumber.url;
  if (sumber.jenis === "pautan") {
    const host = (() => { try { return new URL(url).hostname; } catch { return ""; } })();
    if (host.endsWith("google.com")) url = `/api/ambil?url=${encodeURIComponent(url)}`;
  }
  url = apiUrl(url);
  const r = await fetch(url.includes("?") ? `${url}&t=${Date.now()}` : `${url}?t=${Date.now()}`);
  if (!r.ok) {
    const msg = await r.text().catch(() => "");
    throw new Error(msg && msg.length < 300 ? msg : `Gagal memuat turun fail (Kod ${r.status}).`);
  }
  return {
    buf: await r.arrayBuffer(),
    nama: decodeURIComponent(r.headers.get("x-nama-fail") || sumber.namaFail || ""),
    mime: r.headers.get("content-type") || "",
  };
};

// ---------- Kenal pasti format ----------
const kesanFormat = (buf: ArrayBuffer, nama: string, mime: string): string => {
  const b = new Uint8Array(buf.slice(0, 8));
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return "pdf";
  if (b[0] === 0x50 && b[1] === 0x4b) {
    // ZIP: docx ada "word/", xlsx ada "xl/" dalam direktori pusat
    const ekor = new TextDecoder("latin1").decode(new Uint8Array(buf.slice(Math.max(0, buf.byteLength - 65536))));
    if (ekor.includes("word/")) return "docx";
    return "xlsx";
  }
  if (b[0] === 0xd0 && b[1] === 0xcf) return "xlsx"; // .xls lama
  const n = (nama + " " + mime).toLowerCase();
  if (n.includes("pdf")) return "pdf";
  if (n.includes("word") || n.includes(".doc")) return "docx";
  return "csv";
};

// ---------- Bersihkan grid kepada jadual ----------
const bersih = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();

const gridKeJadual = (grid: string[][], format: string): Jadual => {
  const g = grid.map((r) => r.map(bersih)).filter((r) => r.some((c) => c !== ""));
  if (!g.length) return { headers: [], rows: [], format };

  // baris header = baris (dalam 20 pertama) yang ada "nama", atau paling banyak sel berisi
  let hi = g.slice(0, 20).findIndex((r) => r.some((c) => /^nama\b|nama guru|nama murid|^name$/i.test(c)));
  if (hi < 0) {
    let best = 0;
    g.slice(0, 20).forEach((r, i) => {
      const n = r.filter(Boolean).length;
      if (n > best) { best = n; hi = i; }
    });
  }
  const lebar = Math.max(...g.map((r) => r.length));
  const seen: Record<string, number> = {};
  const headers = Array.from({ length: lebar }, (_, i) => {
    let h = g[hi][i] || `Lajur ${i + 1}`;
    if (seen[h]) h = `${h} (${++seen[h]})`;
    else seen[h] = 1;
    return h;
  });

  const rows: Record<string, string>[] = [];
  for (const r of g.slice(hi + 1)) {
    // langkau header berulang (cth. setiap muka surat PDF)
    if (r.filter(Boolean).length && r.every((c, i) => !c || c === g[hi][i])) continue;
    const o: Record<string, string> = {};
    headers.forEach((h, i) => (o[h] = r[i] || ""));
    rows.push(o);
  }
  // buang lajur yang kosong sepenuhnya, dan lajur sensitif (login / kata laluan) supaya tidak dipaparkan
  const SENSITIF = /^(login|log masuk|username|user ?name|id pengguna|password|kata ?laluan|pass|pin|token)$/i;
  const guna = headers.filter((h) => !SENSITIF.test(h.trim()) && rows.some((r) => r[h]));
  return { headers: guna, rows: rows.map((r) => Object.fromEntries(guna.map((h) => [h, r[h]]))), format };
};

// ---------- Parser ikut format ----------
const bacaXlsx = async (buf: ArrayBuffer, format: string): Promise<string[][]> => {
  const XLSX: any = await import("xlsx");
  const wb = format === "csv"
    ? XLSX.read(new TextDecoder("utf-8").decode(buf), { type: "string", raw: true })
    : XLSX.read(buf, { type: "array", cellDates: true });
  // pilih helaian yang paling banyak baris
  let terbaik: string[][] = [];
  for (const nama of wb.SheetNames) {
    const g = XLSX.utils.sheet_to_json(wb.Sheets[nama], { header: 1, raw: false, defval: "", dateNF: "yyyy-mm-dd" });
    if (g.length > terbaik.length) terbaik = g;
  }
  return terbaik;
};

const bacaDocx = async (buf: ArrayBuffer): Promise<string[][]> => {
  const mammoth: any = await import("mammoth");
  const { value: html } = await (mammoth.default || mammoth).convertToHtml({ arrayBuffer: buf });
  const doc = new DOMParser().parseFromString(html, "text/html");
  const tables = [...doc.querySelectorAll("table")];
  if (!tables.length) throw new Error("Tiada jadual dijumpai dalam fail Word.");
  // gabungkan semua jadual (biasanya satu jadual panjang, atau satu jadual setiap kelas)
  // sel bergabung (colspan / rowspan) dikembangkan supaya lajur kekal sejajar;
  // setiap perenggan dalam sel dipisahkan dengan \u2029 (aktiviti berasingan)
  const grid: string[][] = [];
  tables.forEach((t) => {
    const tunggu: Record<number, { teks: string; baki: number }> = {};
    t.querySelectorAll("tr").forEach((tr) => {
      const r: string[] = [];
      let col = 0;
      const isi = () => { while (tunggu[col]?.baki > 0) { r[col] = ""; tunggu[col].baki--; col++; } };
      tr.querySelectorAll("td,th").forEach((c) => {
        isi();
        const teks = [...c.querySelectorAll("p")].map((p) => p.textContent || "").filter(Boolean).join("\u2029") || c.textContent || "";
        const cs = Math.max(1, Number(c.getAttribute("colspan")) || 1);
        const rs = Math.max(1, Number(c.getAttribute("rowspan")) || 1);
        for (let k = 0; k < cs; k++) {
          r[col] = k === 0 ? teks : "";
          if (rs > 1) tunggu[col] = { teks, baki: rs - 1 };
          col++;
        }
      });
      isi();
      grid.push(r.map((x) => x ?? ""));
    });
  });
  return grid;
};

export type PilihanBaca = { headerRe?: RegExp; pdfKeGrid?: (pages: { x: number; y: number; s: string; w?: number }[][]) => string[][] };

const bacaPdf = async (buf: ArrayBuffer, headerRe: RegExp = /nama/i, pdfKeGrid?: PilihanBaca["pdfKeGrid"]): Promise<string[][]> => {
  const pdfjs: any = await import("pdfjs-dist");
  const worker: any = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;

  type Item = { x: number; y: number; s: string };
  const barisSemua: Item[][] = [];
  const halaman: Item[][] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    const items: Item[] = tc.items
      .filter((i: any) => i.str && i.str.trim())
      .map((i: any) => ({ x: i.transform[4], y: i.transform[5], s: i.str.trim(), w: i.width }));
    halaman.push(items.slice());
    if (pdfKeGrid) continue;
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    let semasa: Item[] = [];
    let yS = Infinity;
    for (const it of items) {
      if (Math.abs(it.y - yS) > 3) {
        if (semasa.length) barisSemua.push(semasa);
        semasa = [];
        yS = it.y;
      }
      semasa.push(it);
    }
    if (semasa.length) barisSemua.push(semasa);
  }
  if (!halaman.some((h) => h.length)) throw new Error("PDF ini tiada teks (mungkin imbasan gambar). Sila guna Excel/Google Sheet.");
  if (pdfKeGrid) return pdfKeGrid(halaman);

  // lajur ditentukan oleh kedudukan x baris header
  const hdr = barisSemua.find((b) => b.some((i) => headerRe.test(i.s))) ||
    barisSemua.reduce((a, b) => (b.length > a.length ? b : a));
  const xs = [...hdr].sort((a, b) => a.x - b.x).map((i) => i.x);
  const grid = barisSemua.map((b) => {
    const r: string[] = Array(xs.length).fill("");
    for (const it of b) {
      let k = 0;
      for (let j = 0; j < xs.length; j++) if (it.x >= xs[j] - 6) k = j;
      r[k] = r[k] ? `${r[k]} ${it.s}` : it.s;
    }
    return r;
  });
  return grid;
};

const bacaBuf = async (buf: ArrayBuffer, format: string, o: PilihanBaca = {}) =>
  format === "pdf" ? bacaPdf(buf, o.headerRe, o.pdfKeGrid) : format === "docx" ? bacaDocx(buf) : bacaXlsx(buf, format);

/** Muat jadual mentah (grid) daripada pautan / fail yang disimpan */
export const muatGrid = async (sumber: Sumber, o: PilihanBaca = {}): Promise<{ grid: string[][]; format: string }> => {
  // Google Sheet: cuba CSV terus dahulu (laju, tak perlu pelayan)
  const csv = sumber.jenis === "pautan" ? gsheetCsvUrl(sumber.url) : null;
  if (csv) {
    try {
      const r = await fetch(`${csv}&t=${Date.now()}`);
      if (r.ok && !(r.headers.get("content-type") || "").includes("html")) {
        return { grid: await bacaXlsx(await r.arrayBuffer(), "csv"), format: "gsheet" };
      }
    } catch { /* cuba melalui proksi */ }
  }
  const { buf, nama, mime } = await muatTurun(sumber);
  const format = kesanFormat(buf, nama, mime);
  return { grid: await bacaBuf(buf, format, o), format };
};

/** Baca grid terus daripada fail yang dipilih pengguna (tanpa pelayan) */
export const bacaFailGrid = async (f: File, o: PilihanBaca = {}): Promise<{ grid: string[][]; format: string }> => {
  const buf = await f.arrayBuffer();
  const format = kesanFormat(buf, f.name, f.type);
  return { grid: await bacaBuf(buf, format, o), format };
};

export const muatJadual = async (sumber: Sumber): Promise<Jadual> => {
  const { grid, format } = await muatGrid(sumber);
  const j = gridKeJadual(grid, format);
  if (!j.rows.length) throw new Error("Tiada data dijumpai dalam fail. Pastikan ada jadual dengan baris tajuk (cth. NAMA).");
  return j;
};

// ---------- Padanan lajur ----------
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
export const cariLajur = (headers: string[], tepat: string[], mengandungi: string[] = []): string | undefined => {
  const n = headers.map(norm);
  for (const t of tepat.map(norm)) {
    const i = n.indexOf(t);
    if (i >= 0) return headers[i];
  }
  for (const t of mengandungi.map(norm)) {
    const i = n.findIndex((h) => h.includes(t));
    if (i >= 0) return headers[i];
  }
  return undefined;
};

export const lajurNama = (headers: string[]) =>
  cariLajur(headers, ["nama guru", "nama murid", "nama pelajar", "nama", "name"], ["nama"]);

/** Jantina daripada No. KP Malaysia (digit terakhir ganjil = Lelaki) */
export const jantinaDariKP = (kp: string): string => {
  const d = kp.replace(/\D/g, "");
  if (d.length !== 12) return "";
  return Number(d[11]) % 2 ? "Lelaki" : "Perempuan";
};

/** "L" / "Lelaki" / "M" -> LELAKI, "P" / "Perempuan" / "F" -> PEREMPUAN */
export const normalJantina = (v: string): string => {
  const x = v.trim().toUpperCase();
  if (!x) return "";
  if (["L", "LELAKI", "M", "MALE", "LAKI-LAKI"].includes(x)) return "LELAKI";
  if (["P", "PEREMPUAN", "F", "FEMALE", "W", "WANITA"].includes(x)) return "PEREMPUAN";
  return x;
};

/** Sorok No. KP untuk paparan: 121025-XX-XXXX */
export const sorokKP = (kp: string): string => {
  const d = kp.replace(/\D/g, "");
  return d.length === 12 ? `${d.slice(0, 6)}-XX-XXXX` : kp ? "XXXX" : "";
};

export const labelFormat: Record<string, string> = {
  gsheet: "Google Sheet", xlsx: "Excel", csv: "CSV", pdf: "PDF", docx: "Word", auto: "Fail",
};

// ---------- Tukar jadual kepada senarai Guru / Murid sistem ----------
export const keGuru = (j: Jadual) => {
  const h = j.headers;
  const c = {
    nama: lajurNama(h),
    bidang: cariLajur(h, ["bidang", "jabatan", "opsyen", "jawatan", "panitia"], ["bidang", "jawatan", "opsyen"]),
    email: cariLajur(h, ["email", "e-mel", "emel"], ["mel"]),
    phone: cariLajur(h, ["no hp", "no. hp", "telefon", "no telefon", "phone"], ["telefon", "nohp"]),
    grade: cariLajur(h, ["gred", "grade"], ["gred"]),
    image: cariLajur(h, ["gambar", "foto", "image"], ["gambar", "foto"]),
    jawatan: cariLajur(h, ["jawatan"], ["jawatan"]),
  };
  return j.rows
    .map((r) => ({
      jawatan: (c.jawatan && r[c.jawatan]) || "",
      name: (c.nama && r[c.nama]) || "",
      bidang: (c.bidang && r[c.bidang]) || "Tiada Maklumat",
      email: (c.email && r[c.email]) || "",
      phone: (c.phone && r[c.phone]) || "",
      grade: (c.grade && r[c.grade]) || "",
      image: (c.image && r[c.image]) || "",
    }))
    .filter((t) => t.name);
};

export const keMurid = (j: Jadual) => {
  const h = j.headers;
  const c = {
    daftar: cariLajur(h, ["daftar murid", "no daftar", "no. daftar", "daftar"], ["daftar"]),
    nama: lajurNama(h),
    tingkatan: cariLajur(h, ["tingkatan", "kelas"], ["tingkatan", "kelas"]),
    kp: cariLajur(h, ["kad pengenalan", "no kp", "no. kp", "kp", "ic", "mykad"], ["kadpengenalan", "mykad"]),
    bidang: cariLajur(h, ["bidang", "aliran", "opsyen"], ["bidang"]),
    jantina: cariLajur(h, ["jantina", "gender", "sex"], ["jantina"]),
    kelasSeni: cariLajur(h, ["kelas seni", "kumpulan", "kumpulan seni"], ["kelasseni", "kumpulan"]),
  };
  return j.rows
    .map((r) => {
      const kp = (c.kp && r[c.kp]) || "";
      return {
        daftarMurid: (c.daftar && r[c.daftar]) || "",
        nama: (c.nama && r[c.nama]) || "",
        tingkatan: (c.tingkatan && r[c.tingkatan]) || "",
        kadPengenalan: kp,
        bidang: (c.bidang && r[c.bidang]) || "",
        jantina: normalJantina((c.jantina && r[c.jantina]) || "") || jantinaDariKP(kp).toUpperCase(),
        kelasSeni: (c.kelasSeni && r[c.kelasSeni]) || "",
      };
    })
    .filter((m) => m.nama);
};
