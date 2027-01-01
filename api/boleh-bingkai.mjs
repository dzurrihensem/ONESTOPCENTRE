// DIJANA oleh scripts/bina-api.mjs — jangan ubah terus; ubah netlify/functions/ dan jalankan semula.

// netlify/functions/boleh-bingkai.mts
var CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, OPTIONS" };
var json = (d, maxAge = 3600) => new Response(JSON.stringify(d), {
  headers: { ...CORS, "content-type": "application/json", "cache-control": `public, max-age=${maxAge}` }
});
var DOMAIN_KAMI = [/\.netlify\.app$/, /\.vercel\.app$/];
var HOS_S1STEN = ["onestopcentre.vercel.app", "sistendz.netlify.app"];
var boleh_bingkai_default = async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const asal = new URL(req.url).searchParams.get("url") || "";
  let u;
  try {
    u = new URL(asal);
  } catch {
    return json({ boleh: false, sebab: "Pautan tidak sah" }, 60);
  }
  if (u.protocol !== "https:" || /^(localhost|\d+\.\d+\.\d+\.\d+|\[.*\])$/.test(u.hostname)) {
    return json({ boleh: false, sebab: "Pautan tidak disokong" }, 60);
  }
  const ctl = new AbortController();
  const tamat = setTimeout(() => ctl.abort(), 6e3);
  try {
    const r = await fetch(u.toString(), { redirect: "follow", signal: ctl.signal, headers: { "user-agent": "Mozilla/5.0 S1STEN" } });
    const xfo = (r.headers.get("x-frame-options") || "").toLowerCase();
    const csp = (r.headers.get("content-security-policy") || "").toLowerCase();
    ctl.abort();
    const fa = csp.match(/frame-ancestors([^;]*)/)?.[1]?.trim();
    if (fa !== void 0) {
      if (/(^|\s)\*(\s|$)/.test(fa) || /https:(\s|$)/.test(fa)) return json({ boleh: true });
      const sumber = fa.split(/\s+/).filter(Boolean);
      const padan = sumber.some((s) => {
        const h2 = s.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
        if (h2.startsWith("*.")) return DOMAIN_KAMI.some((re) => re.test(h2.slice(1))) || h2 === "*.netlify.app";
        return HOS_S1STEN.includes(h2);
      });
      return json(padan ? { boleh: true } : { boleh: false, sebab: "Laman ini tidak membenarkan dipaparkan dalam aplikasi lain (CSP).", frameAncestors: fa });
    }
    if (xfo.includes("deny") || xfo.includes("sameorigin")) {
      return json({ boleh: false, sebab: "Laman ini tidak membenarkan dipaparkan dalam aplikasi lain (X-Frame-Options).", xFrameOptions: xfo });
    }
    return json({ boleh: true });
  } catch {
    return json({ boleh: true, sebab: "tidak dapat disemak" }, 300);
  } finally {
    clearTimeout(tamat);
  }
};

// <stdin>
var h = (req) => {
  const params = {};
  return boleh_bingkai_default(req, { params });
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
