// Semak sama ada sesebuah aplikasi membenarkan dipaparkan dalam S1STEN (iframe).
// GET /api/boleh-bingkai?url=https://... -> { boleh: boolean, sebab?: string }
import type { Config } from "@netlify/functions";

const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, OPTIONS" };
const json = (d: unknown, maxAge = 3600) =>
  new Response(JSON.stringify(d), {
    headers: { ...CORS, "content-type": "application/json", "cache-control": `public, max-age=${maxAge}` },
  });

const DOMAIN_KAMI = [/\.netlify\.app$/, /\.vercel\.app$/];
// alamat S1STEN (laman rasmi & salinan lama)
const HOS_S1STEN = ["onestopcentre.vercel.app", "sistendz.netlify.app"];

export default async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const asal = new URL(req.url).searchParams.get("url") || "";
  let u: URL;
  try { u = new URL(asal); } catch { return json({ boleh: false, sebab: "Pautan tidak sah" }, 60); }
  if (u.protocol !== "https:" || /^(localhost|\d+\.\d+\.\d+\.\d+|\[.*\])$/.test(u.hostname)) {
    return json({ boleh: false, sebab: "Pautan tidak disokong" }, 60);
  }
  const ctl = new AbortController();
  const tamat = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(u.toString(), { redirect: "follow", signal: ctl.signal, headers: { "user-agent": "Mozilla/5.0 S1STEN" } });
    const xfo = (r.headers.get("x-frame-options") || "").toLowerCase();
    const csp = (r.headers.get("content-security-policy") || "").toLowerCase();
    ctl.abort(); // tak perlu badan halaman
    const fa = csp.match(/frame-ancestors([^;]*)/)?.[1]?.trim();
    if (fa !== undefined) {
      if (/(^|\s)\*(\s|$)/.test(fa) || /https:(\s|$)/.test(fa)) return json({ boleh: true });
      const sumber = fa.split(/\s+/).filter(Boolean);
      const padan = sumber.some((s) => {
        const h = s.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
        if (h.startsWith("*.")) return DOMAIN_KAMI.some((re) => re.test(h.slice(1))) || h === "*.netlify.app";
        return HOS_S1STEN.includes(h);
      });
      return json(padan ? { boleh: true } : { boleh: false, sebab: "Laman ini tidak membenarkan dipaparkan dalam aplikasi lain (CSP).", frameAncestors: fa });
    }
    if (xfo.includes("deny") || xfo.includes("sameorigin")) {
      return json({ boleh: false, sebab: "Laman ini tidak membenarkan dipaparkan dalam aplikasi lain (X-Frame-Options).", xFrameOptions: xfo });
    }
    return json({ boleh: true });
  } catch {
    // tidak dapat disemak (cth. laman lambat) -> cuba paparkan
    return json({ boleh: true, sebab: "tidak dapat disemak" }, 300);
  } finally {
    clearTimeout(tamat);
  }
};

export const config: Config = { path: "/api/boleh-bingkai" };
