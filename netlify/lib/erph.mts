// Fungsi dikongsi antara fungsi Netlify: token sesi guru (HMAC) & carian pangkalan data eRPH.
// Token yang sama digunakan oleh Ruang Pesanan, Takwim & Senarai Pautan.
export const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "dzurri";
const RAHSIA = process.env.PESANAN_SECRET || `s1sten-pesanan::${ADMIN_PASSWORD}`;
const ERPH_CSV = process.env.ERPH_CSV_URL || "https://docs.google.com/spreadsheets/d/1QFdMcxy_vDHTJndCgRepmetFSO5d50j0mjWfonwf3BM/export?format=csv&gid=1195964566";
const HAYAT_TOKEN = 1000 * 60 * 60 * 24 * 30; // 30 hari

const seragamNama = (n: string) => n.trim().toUpperCase().replace(/\s+/g, " ");
// Guru yang boleh memadam SEMUA pesanan & mengurus takwim (selain admin). Tambah melalui env MODERATOR_NAMA (koma).
const MODERATOR = ["MOHD DZURRI BIN BACHOK", ...(process.env.MODERATOR_NAMA || "").split(",")].map(seragamNama).filter(Boolean);
export const isModerator = (nama: string) => MODERATOR.includes(seragamNama(nama));
// Pentadbir = Pengetua / Penolong Kanan (lajur JAWATAN eRPH), moderator, atau nama dalam env PENTADBIR_NAMA (koma).
const PENTADBIR_NAMA = (process.env.PENTADBIR_NAMA || "").split(",").map(seragamNama).filter(Boolean);
export const isPentadbir = (g: { nama: string; jawatan?: string }) =>
  isModerator(g.nama) || PENTADBIR_NAMA.includes(seragamNama(g.nama)) ||
  /^(PENGETUA|PENOLONG KANAN|PK\b|GPK\b|TIMBALAN PENGETUA)/i.test((g.jawatan || "").trim());

// ---------- kripto ----------
const enc = new TextEncoder();
const b64url = (b: ArrayBuffer | Uint8Array) =>
  Buffer.from(b instanceof Uint8Array ? b : new Uint8Array(b)).toString("base64url");
const kunciHmac = () => crypto.subtle.importKey("raw", enc.encode(RAHSIA), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
export const tandatangan = async (s: string) => b64url(await crypto.subtle.sign("HMAC", await kunciHmac(), enc.encode(s)));
export const pidDari = async (login: string) => (await tandatangan(`pid:${login.toLowerCase()}`)).slice(0, 16);

export const buatToken = async (login: string, pid: string) => {
  const muatan = b64url(enc.encode(JSON.stringify({ l: login, p: pid, e: Date.now() + HAYAT_TOKEN })));
  return `${muatan}.${await tandatangan(muatan)}`;
};
export const semakToken = async (token: string): Promise<{ l: string; p: string } | null> => {
  const [muatan, ttd] = String(token || "").split(".");
  if (!muatan || !ttd || (await tandatangan(muatan)) !== ttd) return null;
  try {
    const d = JSON.parse(Buffer.from(muatan, "base64url").toString("utf8"));
    return d.e > Date.now() ? d : null;
  } catch {
    return null;
  }
};

// ---------- pangkalan data eRPH ----------
const huraiCsv = (t: string): string[][] => {
  const baris: string[][] = [];
  let r: string[] = [], c = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"' && t[i + 1] === '"') { c += '"'; i++; }
      else if (ch === '"') q = false;
      else c += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { r.push(c); c = ""; }
    else if (ch === "\n") { r.push(c); baris.push(r); r = []; c = ""; }
    else if (ch !== "\r") c += ch;
  }
  if (c || r.length) { r.push(c); baris.push(r); }
  return baris;
};

export const cariGuru = async (login: string) => {
  const r = await fetch(`${ERPH_CSV}&t=${Date.now()}`);
  if (!r.ok) throw new Error("Pangkalan data eRPH tidak dapat dibaca.");
  const g = huraiCsv(await r.text());
  const hi = g.findIndex((row) => row.some((c) => /^login$/i.test(c.trim())));
  if (hi < 0) throw new Error("Lajur LOGIN tidak dijumpai dalam pangkalan data eRPH.");
  const h = g[hi].map((c) => c.trim().toLowerCase());
  const iL = h.indexOf("login");
  const iN = h.findIndex((x) => x === "nama guru" || x === "nama");
  const iG = h.findIndex((x) => /gambar|foto/.test(x));
  const iB = h.findIndex((x) => /bidang/.test(x)) >= 0 ? h.findIndex((x) => /bidang/.test(x)) : h.findIndex((x) => /jawatan/.test(x));
  const iJ = h.findIndex((x) => /jawatan/.test(x));
  // Seragamkan input (telefon kadang-kadang menambah ruang, huruf besar, aksara tersembunyi atau
  // menukar aksara biasa kepada aksara "pintar"): buang semua ruang & aksara tak nampak, huruf kecil.
  const seragam = (v: string) => (v || "").normalize("NFKC").replace(/[\s\u200B-\u200D\u2060\uFEFF]/g, "")
    .replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').toLowerCase();
  const iE = h.findIndex((x) => /^e-?mel$|^email$/.test(x));
  const sasar = seragam(login);
  const ada = (row: string[]) => !!(row[iN] || "").trim();
  const baris = g.slice(hi + 1);
  // 1) padan Login ID; 2) jika tiada, padan e-mel (cth. g-xxxx@moe-dl.edu.my)
  const row = baris.find((r) => ada(r) && seragam(r[iL]) === sasar)
    || (sasar.includes("@") && iE >= 0 ? baris.find((r) => ada(r) && seragam(r[iE]) === sasar) : undefined);
  if (!row) return null;
  return { login: (row[iL] || "").trim(), nama: row[iN].trim(), gambar: iG >= 0 ? (row[iG] || "").trim() : "", bidang: iB >= 0 ? (row[iB] || "").trim() : "", jawatan: iJ >= 0 ? (row[iJ] || "").trim() : "" };
};

// maklumat guru yang boleh dipaparkan (Login ID TIDAK disertakan)
export const awam = (g: { nama: string; gambar: string; bidang: string }) => ({ nama: g.nama, gambar: g.gambar, bidang: g.bidang });

/** Sahkan token & pastikan guru masih dalam eRPH */
export const guruDariToken = async (token: string) => {
  const t = await semakToken(token);
  if (!t) return null;
  const g = await cariGuru(t.l);
  return g ? { ...g, pid: t.p } : null;
};
