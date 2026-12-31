// DIJANA oleh scripts/bina-api.mjs — jangan ubah terus; ubah netlify/functions/ dan jalankan semula.

// netlify/functions/ambil.mts
var CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, x-admin-password",
  "access-control-expose-headers": "x-nama-fail, content-disposition",
  "access-control-max-age": "86400"
};
var HOS_DIBENARKAN = [
  "docs.google.com",
  "drive.google.com",
  "drive.usercontent.google.com"
];
var MAX_BYTES = 15 * 1024 * 1024;
var keMuatTurun = (u) => {
  const p = u.pathname;
  let m = p.match(/\/spreadsheets\/d\/([^/]+)/);
  if (m) {
    const gid = u.searchParams.get("gid") || (u.hash.match(/gid=(\d+)/) || [])[1];
    return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=xlsx${gid ? `&gid=${gid}` : ""}`;
  }
  m = p.match(/\/document\/d\/([^/]+)/);
  if (m) return `https://docs.google.com/document/d/${m[1]}/export?format=docx`;
  m = p.match(/\/file\/d\/([^/]+)/);
  const id = m?.[1] || u.searchParams.get("id");
  if (id && u.hostname.includes("drive")) {
    return `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`;
  }
  return u.toString();
};
var asal = async (req) => {
  const asal2 = new URL(req.url).searchParams.get("url") || "";
  let u;
  try {
    u = new URL(asal2);
  } catch {
    return new Response("Pautan tidak sah", { status: 400 });
  }
  if (u.protocol !== "https:" || !HOS_DIBENARKAN.includes(u.hostname)) {
    return new Response("Hanya pautan Google Drive / Docs / Sheets dibenarkan", { status: 400 });
  }
  const sasaran = keMuatTurun(u);
  const res = await fetch(sasaran, { redirect: "follow" });
  const jenis = res.headers.get("content-type") || "";
  if (!res.ok || jenis.includes("text/html")) {
    return new Response(
      "Fail tidak dapat dibaca. Pastikan perkongsian ditetapkan kepada 'Anyone with the link' (Sesiapa yang ada pautan).",
      { status: 403 }
    );
  }
  const buf = await res.arrayBuffer();
  if (buf.byteLength > MAX_BYTES) return new Response("Fail terlalu besar (melebihi 15MB)", { status: 413 });
  const cd = res.headers.get("content-disposition") || "";
  const nama = decodeURIComponent((cd.match(/filename\*=UTF-8''([^;]+)/i) || cd.match(/filename="?([^";]+)/i) || [])[1] || "");
  return new Response(buf, {
    headers: {
      "content-type": jenis || "application/octet-stream",
      "x-nama-fail": encodeURIComponent(nama),
      "cache-control": "no-store"
    }
  });
};
var ambil_default = async (req, context) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const r = await asal(req, context);
  const h2 = new Headers(r.headers);
  Object.entries(CORS).forEach(([k, v]) => h2.set(k, v));
  return new Response(r.body, { status: r.status, headers: h2 });
};

// <stdin>
var h = (req) => {
  const params = {};
  return ambil_default(req, { params });
};
var GET = h;
var POST = h;
var PUT = h;
var PATCH = h;
var DELETE = h;
var OPTIONS = h;
export {
  DELETE,
  GET,
  OPTIONS,
  PATCH,
  POST,
  PUT
};
