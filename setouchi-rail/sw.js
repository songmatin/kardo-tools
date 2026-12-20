// 瀨戶內鉄景 離線快取（範圍僅限 /setouchi-rail/）
const V = 'seto-v2';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'config.js', 'manifest.webmanifest', 'icon.svg',
  'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/suncalc.js', 'vendor/Leaflet.GoogleMutant.js',
  'data/lines.json', 'data/spots.json', 'data/parking.json', 'data/timetable.enc.json'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('seto-') && k !== V && k !== 'seto-tiles').map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.origin === location.origin) {
    // 網站本身：先網路後快取（資料可更新），離線時用快取
    e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
    return;
  }
  // 地圖圖磚與 DEM：快取優先，最多約 3000 張
  if (/tile\.openstreetmap\.org|cyberjapandata\.gsi\.go\.jp|arcgisonline\.com/.test(u.host)) {
    e.respondWith(caches.open('seto-tiles').then(async c => {
      const hit = await c.match(e.request); if (hit) return hit;
      try { const r = await fetch(e.request); if (r.ok || r.type === 'opaque') { c.put(e.request, r.clone()); trim(c); } return r; } catch { return hit || Response.error(); }
    }));
  }
});
let trimming = false;
async function trim(c) { if (trimming) return; trimming = true; const ks = await c.keys(); for (let i = 0; i < ks.length - 3000; i++) await c.delete(ks[i]); trimming = false; }
