// Bina fungsi Vercel (api/*.mjs) daripada fungsi Netlify (netlify/functions/*.mts).
// Jalankan selepas mengubah kod pelayan:  node scripts/bina-api.mjs
// NOTA: pelan Vercel Hobby hadkan 12 fungsi. pindah.mts (migrasi sekali sahaja) tidak dibina lagi.
import { build } from "esbuild";
import { rmSync, mkdirSync } from "node:fs";
import path from "node:path";

const akar = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
// [fail sumber, laluan Vercel, nama parameter dalam laluan]
const SENARAI = [
  ["ambil", "api/ambil.mjs"],
  ["boleh-bingkai", "api/boleh-bingkai.mjs"],
  ["fail", "api/fail/[kunci].mjs", "kunci"],
  ["ikon", "api/ikon.mjs"],
  ["keberadaan", "api/keberadaan.mjs"],
  ["pautan", "api/user-links/index.mjs"],
  ["pautan", "api/user-links/[id].mjs", "id"],
  ["pesanan", "api/pesanan.mjs"],
  ["sumber-data", "api/sumber-data.mjs"],
  ["takwim", "api/takwim.mjs"],
  ["pdpc", "api/pdpc.mjs"],
  ["tutorial", "api/tutorial.mjs"],
];
rmSync(path.join(akar, "api"), { recursive: true, force: true });
for (const [nama, keluar, param] of SENARAI) {
  const sumber = path.join(akar, "netlify/functions", `${nama}.mts`);
  const kod = `
import fn from ${JSON.stringify(sumber)};
const h = (req) => {
  const params = {};
  ${param ? `params[${JSON.stringify(param)}] = decodeURIComponent(new URL(req.url).pathname.split("/").filter(Boolean).pop() || "");` : ""}
  return fn(req, { params });
};
export const GET = h, POST = h, PUT = h, PATCH = h, DELETE = h, OPTIONS = h;
`;
  mkdirSync(path.dirname(path.join(akar, keluar)), { recursive: true });
  await build({
    stdin: { contents: kod, resolveDir: akar, loader: "js" },
    bundle: true, platform: "node", format: "esm", target: "node20",
    outfile: path.join(akar, keluar),
    external: ["@netlify/blobs", "@netlify/functions"],
    banner: { js: "// DIJANA oleh scripts/bina-api.mjs — jangan ubah terus; ubah netlify/functions/ dan jalankan semula." },
    logLevel: "warning",
  });
  console.log("✓", keluar);
}
