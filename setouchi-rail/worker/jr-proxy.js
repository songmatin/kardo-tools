// Cloudflare Worker：JR 西日本「列車走行位置」代理（加上 CORS 與 20 秒快取）
// 部署：Cloudflare Dashboard → Workers & Pages → Create → 貼上本檔 → Deploy
// 把 ALLOW_ORIGIN 改成你的網站網域。
const ALLOW_ORIGIN = 'https://tools.songmatin.com';
const OK = /^(sanyo1|sanyo2|sanyo3|kure|hakubi1|setoohashi|fukuen1|unominato|(kure|sanyo1|sanyo2|hakubi1|setoohashi)_st|area_(okayama|hiroshima)_(trafficinfo|maintenance|master))\.json$/;
export default {
  async fetch(req, env, ctx) {
    const u = new URL(req.url);
    const cors = { 'Access-Control-Allow-Origin': ALLOW_ORIGIN, 'Access-Control-Allow-Methods': 'GET', 'Vary': 'Origin' };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    const m = u.pathname.match(/^\/api\/v3\/([^/]+)$/);
    if (!m || !OK.test(m[1])) return new Response('not found', { status: 404, headers: cors });
    const cache = caches.default, key = new Request('https://cache.local/' + m[1]);
    let r = await cache.match(key);
    if (!r) {
      const up = await fetch('https://www.train-guide.westjr.co.jp/api/v3/' + m[1], { headers: { 'User-Agent': 'Mozilla/5.0 (personal photo planner)' } });
      if (!up.ok) return new Response('upstream ' + up.status, { status: 502, headers: cors });
      r = new Response(await up.text(), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'max-age=20' } });
      ctx.waitUntil(cache.put(key, r.clone()));
    }
    const h = new Headers(r.headers); Object.entries(cors).forEach(([k, v]) => h.set(k, v));
    return new Response(r.body, { status: 200, headers: h });
  }
};
