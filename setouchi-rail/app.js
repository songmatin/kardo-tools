/* 瀨戶內鉄景｜Setouchi Rail Photography Map
 * 原創程式碼。列車位置為「時刻表＋鐵道線形＋加減速模型」推算；有 JR 即時資料時以延誤分鐘修正。
 */
'use strict';
{
const CFG = window.SETO_CFG || {};
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LS = {
  get(k, d) { try { const v = localStorage.getItem('seto:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('seto:' + k, JSON.stringify(v)); } catch {} }
};
const R = 6371008.8, D2R = Math.PI / 180;
const hav = (a, b) => { const dl = (b[0]-a[0])*D2R, dn = (b[1]-a[1])*D2R; const x = Math.sin(dl/2)**2 + Math.cos(a[0]*D2R)*Math.cos(b[0]*D2R)*Math.sin(dn/2)**2; return 2*R*Math.asin(Math.sqrt(x)); };
const bearing = (a, b) => { const y = Math.sin((b[1]-a[1])*D2R)*Math.cos(b[0]*D2R); const x = Math.cos(a[0]*D2R)*Math.sin(b[0]*D2R) - Math.sin(a[0]*D2R)*Math.cos(b[0]*D2R)*Math.cos((b[1]-a[1])*D2R); return (Math.atan2(y, x)/D2R + 360) % 360; };
const destPt = (p, brg, d) => { const la = p[0]*D2R, lo = p[1]*D2R, b = brg*D2R, dr = d/R; const la2 = Math.asin(Math.sin(la)*Math.cos(dr) + Math.cos(la)*Math.sin(dr)*Math.cos(b)); const lo2 = lo + Math.atan2(Math.sin(b)*Math.sin(dr)*Math.cos(la), Math.cos(dr) - Math.sin(la)*Math.sin(la2)); return [la2/D2R, lo2/D2R]; };
const angDiff = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

/* ---------- 時間（一律日本時間 JST） ---------- */
const JST = 9 * 3600e3;
const ymd = ms => { const d = new Date(ms + JST); return d.getUTCFullYear() + String(d.getUTCMonth()+1).padStart(2,'0') + String(d.getUTCDate()).padStart(2,'0'); };
const dayStart = s => Date.UTC(+s.slice(0,4), +s.slice(4,6)-1, +s.slice(6,8)) - JST;
const minOfDay = (ms, s) => (ms - dayStart(s)) / 60000;
const fmt = m => { if (m == null || isNaN(m)) return '--:--'; let t = Math.round(m); const h = Math.floor(t/60), mm = ((t%60)+60)%60; return String(h % 24).padStart(2,'0') + ':' + String(mm).padStart(2,'0'); };
const fmtS = m => { const s = Math.round(m*60); const h = Math.floor(s/3600), mm = Math.floor(s%3600/60), ss = s%60; return String(h%24).padStart(2,'0')+':'+String(mm).padStart(2,'0')+':'+String(ss).padStart(2,'0'); };
const WD = ['日','一','二','三','四','五','六'];
const dateLabel = s => { if (!s) return '—'; const d = new Date(dayStart(s) + JST); return `${+s.slice(4,6)}/${+s.slice(6,8)}（${WD[d.getUTCDay()]}）`; };

/* ---------- 常數 ---------- */
const LINE_INFO = {
  sanyo: { n: 'JR 山陽本線', c: '#2d6fd6', live: ['sanyo1','sanyo2'] },
  shinkansen: { n: 'JR 山陽新幹線', c: '#6b4fbb' },
  kure: { n: 'JR 吳線', c: '#e0701b', live: ['kure'] },
  hakubi: { n: 'JR 伯備線', c: '#c8102e', live: ['hakubi1'] },
  seto: { n: 'JR 瀨戶大橋線', c: '#0097a7', live: ['setoohashi'] },
  kibi: { n: 'JR 吉備線（無時刻）', c: '#d6338a' },
  mizushima: { n: '水島臨海鐵道（無時刻）', c: '#7a8a00' },
  ibara: { n: '井原鐵道（無時刻）', c: '#8b5a2b' },
  hiroden: { n: '廣島電鐵（無時刻）', c: '#2f9e44' }
};
const THEMES = { sea:'海景', mtn:'山景', isl:'島嶼', town:'城鎮', sun:'夕陽', brg:'橋梁', curve:'彎道', high:'高處俯拍', river:'河川', castle:'城郭', night:'夜景', tram:'路面電車' };
const TYPES = ['普通','快速','特急','新幹線','寝台特急'];
const TYPE_C = { '普通':'#4b5563', '快速':'#d97706', '特急':'#c8102e', '新幹線':'#5b3fb0', '寝台特急':'#1e3a8a' };
const MOTION = { '新幹線': [0.72, 0.75, 83], '特急': [0.6, 0.8, 36], '寝台特急': [0.45, 0.7, 33], default: [0.7, 0.8, 33] };

/* ---------- 狀態 ---------- */
const S = {
  lines: null, spots: [], parking: [], tt: null, trains: [], stIdx: {},
  date: null, simMin: null, mode: LS.get('mode', 'live'), speed: 1, lastTick: 0,
  fThemes: new Set(), fLines: new Set(), fTypes: new Set(LS.get('types', TYPES)),
  fav: new Set(LS.get('fav', [])), done: new Set(LS.get('done', [])),
  sel: null, user: null, live: { by: {}, upd: null, ok: false, err: null, info: [] },
  manual: LS.get('manual', {}), reminders: LS.get('rem', []), horizon: {},
  worker: LS.get('worker', '') || CFG.workerUrl || '', ttStatus: 'none', refDate: null
};

/* ---------- 線形工具 ---------- */
const Lx = {};
function prepLines() {
  for (const [id, L] of Object.entries(S.lines)) {
    if (!L.coords) continue;
    Lx[id] = { c: L.coords.map(p => [p[1], p[0]]), km: L.km, st: Object.fromEntries(L.stations.map(s => [s.name, s.km])) };
  }
}
function posAtKm(line, k) {
  const L = Lx[line]; if (!L) return null; const km = L.km;
  if (k <= km[0]) return { p: L.c[0], b: bearing(L.c[0], L.c[1]) };
  let lo = 0, hi = km.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (km[m] <= k) lo = m; else hi = m; }
  const t = (k - km[lo]) / ((km[hi] - km[lo]) || 1);
  const a = L.c[lo], b = L.c[hi];
  return { p: [a[0] + t*(b[0]-a[0]), a[1] + t*(b[1]-a[1])], b: bearing(a, b) };
}

/* ---------- 時刻表解密 ---------- */
async function decryptTT(pw) {
  const r = await fetch('data/timetable.enc.json', { cache: 'no-cache' }).catch(() => null) || await caches.match('data/timetable.enc.json');
  if (!r) throw new Error('無法載入時刻表檔案');
  const E = await r.json();
  const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(E.salt), iterations: E.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(E.iv) }, key, b64(E.data));
  const ds = new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(ds).text());
}
function prepTrains() {
  const T = S.tt; S.trains = [];
  for (const r of T.trains) {
    const [no, line, dir, type, name, dest, orig, mask, tid, seq] = r;
    const L = Lx[line]; if (!L) continue;
    const ev = []; // 有時刻的停靠
    let kmMin = 1e9, kmMax = -1e9;
    for (const [si, a, d, p] of seq) {
      const st = T.stations[si], k = L.st[st];
      if (k == null) continue;
      kmMin = Math.min(kmMin, k); kmMax = Math.max(kmMax, k);
      if (a != null || d != null) ev.push({ st, k, a: a ?? d, d: d ?? a });
    }
    if (ev.length < 2) continue;
    const m = MOTION[type] || MOTION.default;
    S.trains.push({ no, line, dir, type, name: (name || '').normalize('NFKC'), dest: (dest || '').normalize('NFKC'), orig, mask, tid, ev, kmMin, kmMax, m, t0: ev[0].d, t1: ev[ev.length-1].a });
  }
}
// 加減速梯形模型：回傳距離→時間、時間→距離函式
function profile(D, T, m) {
  const [a, b, vmax] = m, k = 1/a + 1/b;
  if (D <= 0 || T <= 0) return { x: () => 0, t: () => 0 };
  const disc = T*T - 2*D*k;
  let v;
  if (disc <= 0) v = 2*D/T; else v = (T - Math.sqrt(disc)) / k;
  v = Math.min(v, Math.max(vmax, D/T));
  const t1 = v/a, t3 = v/b, t2 = Math.max(0, T - t1 - t3);
  const s1 = 0.5*a*t1*t1, s2 = v*t2;
  const lin = disc <= 0 || t2 <= 0;
  if (lin) return { x: tau => D*tau/T, t: x => T*x/D };
  return {
    x: tau => tau < t1 ? 0.5*a*tau*tau : tau < t1+t2 ? s1 + v*(tau-t1) : D - 0.5*b*(T-tau)**2,
    t: x => x < s1 ? Math.sqrt(2*x/a) : x < s1+s2 ? t1 + (x-s1)/v : T - Math.sqrt(Math.max(0, 2*(D-x)/b))
  };
}
const dateBit = s => { const i = S.tt?.meta.dates.indexOf(s); return i >= 0 ? 1 << i : 0; };
function runsOn(tr, s) { return (tr.mask & dateBit(s)) !== 0; }
function delayOf(tr) {
  const man = S.manual[tr.no] ?? S.manual['line:' + tr.line];
  if (man != null) return { d: +man, src: 'man' };
  const l = S.live.by[tr.no];
  if (l && S.live.ok && S.mode === 'live') return { d: l.delayMinutes || 0, src: 'live', pos: l.pos };
  return { d: 0, src: 'est' };
}
// 列車在時間 t（分）的位置
function trainAt(tr, t) {
  const dl = delayOf(tr).d, tt = t - dl, ev = tr.ev;
  if (tt < ev[0].d - 0.01 || tt > ev[ev.length-1].a + 0.01) return null;
  for (let i = 0; i < ev.length; i++) {
    const e = ev[i];
    if (tt >= e.a && tt <= e.d) return { k: e.k, at: e.st, mv: false };
    const n = ev[i+1]; if (!n) break;
    if (tt > e.d && tt < n.a) {
      const D = Math.abs(n.k - e.k)*1000, T = (n.a - e.d)*60, pr = profile(D, T, tr.m);
      const x = pr.x((tt - e.d)*60) / 1000;
      return { k: e.k + Math.sign(n.k - e.k)*x, mv: true, from: e.st, to: n.st, v: 0 };
    }
  }
  return null;
}
// 列車通過里程 K 的時間
function passAt(tr, K) {
  const ev = tr.ev;
  for (let i = 0; i < ev.length; i++) {
    const e = ev[i];
    if (Math.abs(e.k - K) < 0.15) return { t: (e.a + e.d)/2 + 0.25, arr: e.a, dep: e.d, stop: e.st, err: 0.75, seg: 0 };
    const n = ev[i+1]; if (!n) break;
    if ((K - e.k) * (K - n.k) < 0) {
      const D = Math.abs(n.k - e.k)*1000, T = (n.a - e.d)*60, pr = profile(D, T, tr.m);
      const t = e.d + pr.t(Math.abs(K - e.k)*1000) / 60 + 0.25;
      const segMin = n.a - e.d;
      return { t, err: 0.6 + 0.07*segMin, seg: segMin, from: e.st, to: n.st };
    }
  }
  return null;
}
function confOf(p) { return p.seg <= 8 ? '高' : p.seg <= 20 ? '中' : '低'; }

/* ---------- 太陽與光線 ---------- */
SunCalc.addTime(-4, 'blueEnd', 'blueStart');
function sunPos(ms, p) { const s = SunCalc.getPosition(new Date(ms), p[0], p[1]); return { az: (s.azimuth/D2R + 180) % 360, alt: s.altitude/D2R }; }
function lightClass(sun, brg, am) {
  if (sun.alt < -6) return { k: 'night', t: '夜間' };
  if (sun.alt < -4) return { k: 'blue', t: '藍調時刻' };
  const d = angDiff(sun.az, brg);
  const t = d < 30 ? '逆光' : d < 70 ? '側逆光' : d < 110 ? '側光' : d < 150 ? '斜順光' : '順光';
  return { k: sun.alt < 6 ? 'gold' : 'day', t: (sun.alt < 0 ? (am ? '日出前微光・' : '日落後微光・') : sun.alt < 6 ? '黃金時段・' : '') + t, d };
}
function horizonAt(spot, az) { const H = S.horizon[spot.id]; if (!H) return null; const i = Math.round(((az % 360) + 360) % 360 / 3) % H.length; return H[i]; }
function lightAt(spot, ms) {
  const sun = sunPos(ms, spot.ph), lc = lightClass(sun, spot.brg, sun.az < 180), h = horizonAt(spot, sun.az);
  const shade = sun.alt > -1 && h != null && sun.alt < h;
  return { ...lc, sun, shade, h };
}

/* ---------- 地形遮蔽（國土地理院 DEM PNG 圖磚） ---------- */
const demCache = new Map();
function demTile(x, y, z) {
  const k = z+'/'+x+'/'+y; if (demCache.has(k)) return demCache.get(k);
  const pr = new Promise(res => {
    const im = new Image(); im.crossOrigin = 'anonymous';
    im.onload = () => { try { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.drawImage(im, 0, 0); res(g.getImageData(0,0,256,256).data); } catch { res(null); } };
    im.onerror = () => res(null);
    im.src = `https://cyberjapandata.gsi.go.jp/xyz/dem_png/${z}/${x}/${y}.png`;
  });
  demCache.set(k, pr); return pr;
}
async function elevAt(lat, lon, z = 14) {
  const n = 2**z, xf = (lon+180)/360*n, yf = (1 - Math.log(Math.tan(lat*D2R) + 1/Math.cos(lat*D2R))/Math.PI)/2*n;
  const x = Math.floor(xf), y = Math.floor(yf), d = await demTile(x, y, z); if (!d) return null;
  const px = Math.floor((xf-x)*256), py = Math.floor((yf-y)*256), i = (py*256+px)*4;
  const v = d[i]*65536 + d[i+1]*256 + d[i+2]; if (v === 8388608) return 0;
  return (v < 8388608 ? v : v - 16777216) * 0.01;
}
async function computeHorizon(spot) {
  if (S.horizon[spot.id]) return;
  const cached = LS.get('hz:' + spot.id); if (cached) { S.horizon[spot.id] = cached; return; }
  const h0 = (spot.elev ?? await elevAt(spot.ph[0], spot.ph[1]) ?? 0) + 1.6;
  const dists = [60,120,200,300,450,650,900,1200,1600,2100,2800,3600,4600,6000,8000];
  const out = [];
  for (let az = 0; az < 360; az += 3) {
    const pts = dists.map(d => destPt(spot.ph, az, d));
    const hs = await Promise.all(pts.map(p => elevAt(p[0], p[1], 13)));
    let mx = -90;
    hs.forEach((h, i) => { if (h == null) return; const d = dists[i]; const a = Math.atan((h - h0 - d*d/(2*R)*0.87)/d)/D2R; if (a > mx) mx = a; });
    out.push(Math.round(mx*10)/10);
  }
  if (out.every(v => v === -90)) return; // 圖磚無法讀取
  S.horizon[spot.id] = out; LS.set('hz:' + spot.id, out);
}

/* ---------- 地圖 ---------- */
let map, layers = {}, baseLayers = {}, trainLayer, spotLayer, fovLayer, userMk;
function initMap() {
  map = L.map('map', { zoomControl: true, preferCanvas: true }).setView([34.45, 133.3], 9);
  const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap contributors' });
  const gsiStd = L.tileLayer('https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html">國土地理院</a>' });
  const gsiPhoto = L.tileLayer('https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg', { maxZoom: 18, attribution: '國土地理院 航空寫真' });
  const gsiRelief = L.tileLayer('https://cyberjapandata.gsi.go.jp/xyz/hillshademap/{z}/{x}/{y}.png', { maxZoom: 16, opacity: 1, attribution: '國土地理院 陰影起伏圖' });
  const esri = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Esri World Imagery' });
  baseLayers = { 'OSM 一般地圖（免金鑰）': osm, '地理院 標準地圖（免金鑰）': gsiStd, '地理院 航空寫真（免金鑰）': gsiPhoto, '地理院 地形陰影（免金鑰）': gsiRelief, 'Esri 衛星（免金鑰）': esri };
  const start = LS.get('base', 'OSM 一般地圖（免金鑰）');
  (baseLayers[start] || osm).addTo(map);
  map.on('baselayerchange', e => LS.set('base', e.name));
  layers.rail = L.layerGroup().addTo(map); layers.st = L.layerGroup(); layers.park = L.layerGroup();
  spotLayer = L.layerGroup().addTo(map); trainLayer = L.layerGroup().addTo(map); fovLayer = L.layerGroup().addTo(map);
  for (const [id, L0] of Object.entries(S.lines)) {
    const col = LINE_INFO[id]?.c || '#555';
    const segs = L0.coords ? [L0.coords] : L0.multi;
    for (const s of segs) L.polyline(s.map(p => [p[1], p[0]]), { color: col, weight: id === 'shinkansen' ? 4 : 3.5, opacity: .85 }).bindTooltip(LINE_INFO[id]?.n || id, { sticky: true }).addTo(layers.rail);
    (L0.stations || []).forEach(s => L.circleMarker([s.lat, s.lon], { radius: 4, color: '#fff', weight: 1.5, fillColor: col, fillOpacity: 1 }).bindTooltip(s.name).addTo(layers.st));
  }
  map.on('zoomend', () => { if (map.getZoom() >= 12) layers.st.addTo(map); else layers.st.remove(); });
  for (const p of S.parking) L.circleMarker([p.lat, p.lon], { radius: 5, color: '#1d4ed8', weight: 1, fillColor: '#3b82f6', fillOpacity: .9 }).bindPopup(`🅿 ${esc(p.name || '停車場')}${p.fee ? '<br>收費：' + esc(p.fee) : ''}<br><span class="note">OSM 資料，營業時間與收費請現場確認</span>`).addTo(layers.park);
  layers.ctrl = L.control.layers(baseLayers, { '鐵道路線': layers.rail, '車站': layers.st, '攝影機位': spotLayer, '停車場（OSM）': layers.park, '列車動態': trainLayer, '攝影方向扇形': fovLayer }, { collapsed: true }).addTo(map);
  loadGoogle();
}
function loadGoogle() {
  const key = CFG.googleKey; if (!key) return;
  window.gm_authFailure = () => { toast('Google 地圖金鑰無法使用，已改用免金鑰底圖'); for (const n of Object.keys(baseLayers)) if (n.startsWith('Google')) { map.removeLayer(baseLayers[n]); layers.ctrl.removeLayer(baseLayers[n]); } if (!Object.values(baseLayers).some(l => map.hasLayer(l))) baseLayers['OSM 一般地圖（免金鑰）'].addTo(map); };
  window.__gmReady = () => {
    try {
      const add = (n, t) => { const l = L.gridLayer.googleMutant({ type: t, maxZoom: 21 }); baseLayers[n] = l; layers.ctrl.addBaseLayer(l, n); return l; };
      add('Google 地圖', 'roadmap'); add('Google 衛星', 'hybrid'); add('Google 地形', 'terrain');
      const want = LS.get('base', ''); if (baseLayers[want] && want.startsWith('Google')) { Object.values(baseLayers).forEach(l => map.removeLayer(l)); baseLayers[want].addTo(map); }
    } catch (e) { console.warn(e); }
  };
  const s = document.createElement('script');
  s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&callback=__gmReady&loading=async&language=zh-TW&region=JP`;
  s.async = true; s.onerror = () => toast('Google 地圖無法載入，使用免金鑰底圖'); document.head.appendChild(s);
}
function drawSpots() {
  spotLayer.clearLayers();
  for (const sp of visibleSpots()) {
    const cls = `spot-ico ${sp.conf}${S.sel === sp ? ' sel' : ''}${S.done.has(sp.id) ? ' done' : ''}`;
    const m = L.marker(sp.ph, { icon: L.divIcon({ className: '', html: `<div class="${cls}"></div>`, iconSize: [0, 0] }), title: sp.zh, zIndexOffset: S.sel === sp ? 1000 : 0 });
    m.on('click', () => selectSpot(sp)); m.addTo(spotLayer);
  }
}
function drawFov(sp) {
  fovLayer.clearLayers(); if (!sp) return;
  const f = (sp.f.match(/(\d+)\s*[–-]\s*(\d+)/) || [0, 70, 200]).slice(1).map(Number);
  const mid = Math.sqrt(f[0]*f[1]); const hf = 2*Math.atan(36/(2*mid))/D2R;
  const r = Math.max(sp.dist*1.4, 300);
  const pts = [sp.ph]; for (let a = -hf/2; a <= hf/2 + .01; a += hf/12) pts.push(destPt(sp.ph, sp.brg + a, r));
  L.polygon(pts, { color: '#d6336c', weight: 1, fillOpacity: .15 }).addTo(fovLayer);
  L.polyline([sp.ph, sp.tg], { color: '#d6336c', weight: 2, dashArray: '5 5' }).addTo(fovLayer);
  L.circleMarker(sp.tg, { radius: 5, color: '#d6336c', fillColor: '#fff', fillOpacity: 1, weight: 2 }).bindTooltip('列車入鏡位置（與攝影者位置分開）').addTo(fovLayer);
  // 太陽方向
  const sun = sunPos(nowMs(), sp.ph);
  if (sun.alt > -6) L.polyline([sp.ph, destPt(sp.ph, sun.az, r*.8)], { color: '#f2a33a', weight: 3 }).bindTooltip(`太陽 方位 ${sun.az.toFixed(0)}° 高度 ${sun.alt.toFixed(1)}°`).addTo(fovLayer);
}
const trainMarkers = new Map();
function drawTrains() {
  const t = curMin(); const seen = new Set();
  if (!S.tt || !map.hasLayer(trainLayer)) return;
  const b = map.getBounds().pad(0.2);
  for (const tr of S.trains) {
    if (!runsOn(tr, S.refDate) || !S.fTypes.has(tr.type) || (S.fLines.size && !S.fLines.has(tr.line))) continue;
    const ps = trainAt(tr, t); if (!ps) continue;
    const pp = posAtKm(tr.line, ps.k); if (!pp || (!b.contains(pp.p) && S.follow !== tr)) continue;
    const key = tr.no + tr.line; seen.add(key);
    const dl = delayOf(tr), col = TYPE_C[tr.type] || '#444';
    const lab = map.getZoom() >= 12 || S.follow === tr ? `<span class="tlab">${esc(tr.no)}${dl.d ? ' +' + dl.d : ''}</span>` : '';
    const html = `<div class="tdot ${dl.src}${S.follow === tr ? ' fol' : ''}" style="--c:${col}">${lab}</div>`;
    let m = trainMarkers.get(key);
    if (!m) { m = L.marker(pp.p, { icon: L.divIcon({ className: '', html, iconSize: [0,0] }), keyboard: false }); m.on('click', () => showTrain(tr)); m.addTo(trainLayer); trainMarkers.set(key, m); m._h = html; }
    if (S.follow === tr) map.panTo(pp.p, { animate: false });
    if (m._h && m.getLatLng) { m.setLatLng(pp.p); if (m._h !== html) { m.setIcon(L.divIcon({ className: '', html, iconSize: [0,0] })); m._h = html; } }
  }
  for (const [k, m] of trainMarkers) if (!seen.has(k)) { trainLayer.removeLayer(m); trainMarkers.delete(k); }
}
function showTrain(tr) {
  const dl = delayOf(tr);
  const rows = tr.ev.map(e => `<tr><td>${esc(e.st)}</td><td class="t">${e.a !== e.d ? fmt(e.a) + '着 ' : ''}${fmt(e.d)}</td></tr>`).join('');
  modal(`<h3>${esc(tr.no)}　${esc(tr.type)} ${esc(tr.name)}</h3>
   <p class="small">${esc(LINE_INFO[tr.line].n)}・${tr.dir === 'down' ? '下行' : '上行'}${tr.orig ? '・始發 ' + esc(tr.orig) : ''}${tr.dest ? '・終點 ' + esc(tr.dest) : ''}</p>
   <p>${statusBadge(dl)}${dl.pos ? ' JR 位置碼 ' + esc(dl.pos) : ''}</p>
   <label class="small">手動延誤修正（分）<input type="number" id="mdl" value="${S.manual[tr.no] ?? ''}" placeholder="例如 3"></label>
   <div class="btns"><button class="btn pri" id="followBtn">${S.follow === tr ? '停止跟隨' : '跟隨這班列車'}</button><button class="btn" id="mdlSave">套用延誤</button><button class="btn" id="mdlClr">清除</button>${tr.tid ? `<a class="btn" href="https://timetable.jr-odekake.net/train-timetable/${encodeURIComponent(tr.tid)}?date=${S.refDate}" target="_blank" rel="noopener">JR 官方列車時刻</a>` : ''}</div>
   <table><tr><th>車站</th><th>時刻（有時刻的停靠站）</th></tr>${rows}</table>`);
  $('#followBtn').onclick = () => { S.follow = S.follow === tr ? null : tr; closeModal(); if (S.follow) { map.setZoom(Math.max(map.getZoom(), 13)); toast(`跟隨 ${tr.no}（拖曳地圖或再點列車可停止）`); } };
  $('#mdlSave').onclick = () => { const v = $('#mdl').value; if (v === '') delete S.manual[tr.no]; else S.manual[tr.no] = +v; LS.set('manual', S.manual); closeModal(); refresh(); };
  $('#mdlClr').onclick = () => { delete S.manual[tr.no]; LS.set('manual', S.manual); closeModal(); refresh(); };
}
const statusBadge = dl => dl.src === 'live' ? `<span class="badge live">即時修正 ${dl.d >= 0 ? '+' : ''}${dl.d} 分</span>` : dl.src === 'man' ? `<span class="badge man">手動修正 ${dl.d >= 0 ? '+' : ''}${dl.d} 分</span>` : `<span class="badge est">時刻表推算</span>`;

/* ---------- 時間控制 ---------- */
const nowMs = () => S.mode === 'live' ? Date.now() : dayStart(S.date) + S.simMin * 60000;
const curMin = () => minOfDay(nowMs(), S.date);
function chooseRefDate() {
  const dates = S.tt?.meta.dates || [];
  if (!dates.length || dates.includes(S.date)) { S.refDate = S.date; return; }
  // 範圍外：以相同星期的收錄日期作為參考班表
  const wd = new Date(dayStart(S.date) + JST).getUTCDay();
  S.refDate = dates.find(d => new Date(dayStart(d) + JST).getUTCDay() === wd) || dates[0] || null;
}
function setDate(s) {
  S.date = s; chooseRefDate(); LS.set('date', s);
  if (S.mode === 'live' && s !== ymd(Date.now())) setMode('sim');
  refresh(true);
}
function setMode(m) {
  S.mode = m; LS.set('mode', m);
  $('#modeBtn').textContent = m === 'live' ? '即時' : '模擬'; $('#modeBtn').classList.toggle('sim', m !== 'live');
  if (m === 'live') { S.date = ymd(Date.now()); syncDateSel(); chooseRefDate(); pollLive(); }
  else if (S.simMin == null) S.simMin = Math.max(240, Math.min(1500, minOfDay(Date.now(), S.date)));
  refresh(true);
}
function tick(ts) {
  const dt = ts - (S.lastTick || ts); S.lastTick = ts;
  if (S.mode === 'sim') { S.simMin += dt/60000 * S.speed; if (S.simMin > 1500) S.simMin = 240; }
  if (!tick.acc || ts - tick.acc > 1000) { tick.acc = ts; frame(); }
  else if (!tick.tr || ts - tick.tr > 80) { tick.tr = ts; drawTrains(); if (S.mode === 'sim') $('#clock').textContent = fmt(curMin()); }
  requestAnimationFrame(tick);
}
function frame() {
  const m = curMin();
  $('#clock').textContent = S.mode === 'live' ? fmtS(m) : fmt(m);
  if (document.activeElement !== $('#timeSlider')) $('#timeSlider').value = Math.round(m);
  drawTrains(); updateStatus(); checkReminders();
  if (S.sel && $('#v-detail').classList.contains('on')) updateCountdown();
}
function updateStatus() {
  const el = $('#status'); let c = 'none', t = '無時刻資料';
  if (S.tt) {
    const liveOk = S.mode === 'live' && S.live.ok && Date.now() - S.live.upd < 120e3;
    if (S.refDate !== S.date) { c = liveOk ? 'live' : 'off'; t = `參考班表 ${dateLabel(S.refDate)}${liveOk ? '＋JR 即時' : ''}`; }
    else if (S.mode === 'live' && S.live.ok && Date.now() - S.live.upd < 120e3) { c = 'live'; t = 'JR 即時修正'; }
    else if (S.ttStatus === 'cache') { c = 'off'; t = '離線快取・推算'; }
    else { c = 'est'; t = '時刻表推算'; }
  } else if (S.ttStatus === 'locked') t = '時刻表未解鎖';
  el.className = 'status ' + c; el.textContent = t;
}

/* ---------- JR 即時資料（經 Worker 代理） ---------- */
async function pollLive() {
  clearTimeout(pollLive.t);
  if (!S.worker || S.mode !== 'live') return;
  const files = [...new Set(Object.values(LINE_INFO).flatMap(l => l.live || []))];
  try {
    const res = await Promise.all(files.map(f => fetch(S.worker.replace(/\/$/, '') + '/api/v3/' + f + '.json').then(r => r.ok ? r.json() : null).catch(() => null)));
    const by = {}; let any = false;
    res.forEach(r => { if (r?.trains) { any = true; r.trains.forEach(t => by[t.no] = t); } });
    const info = await Promise.all(['okayama','hiroshima'].map(a => fetch(S.worker.replace(/\/$/, '') + `/api/v3/area_${a}_trafficinfo.json`).then(r => r.ok ? r.json() : null).catch(() => null)));
    S.live.info = info.filter(Boolean).flatMap(i => [...Object.entries(i.lines || {}), ...Object.entries(i.express || {})].map(([k, v]) => ({ k, ...v })));
    S.live = { ...S.live, by, ok: any, upd: Date.now(), err: any ? null : '無法取得' };
  } catch (e) { S.live.ok = false; S.live.err = String(e); }
  pollLive.t = setTimeout(pollLive, 30000);
}

/* ---------- 機位列表 ---------- */
function visibleSpots() {
  const q = ($('#q')?.value || '').trim().toLowerCase();
  let r = S.spots.filter(sp =>
    (!S.fThemes.size || sp.th.some(t => S.fThemes.has(t))) &&
    (!S.fLines.size || sp.lines.some(l => S.fLines.has(l))) &&
    (!$('#favOnly')?.checked || S.fav.has(sp.id)) && (!$('#hideDone')?.checked || !S.done.has(sp.id)) &&
    (!q || [sp.zh, sp.ja, sp.note, ...(sp.lines.map(l => LINE_INFO[l]?.n)), ...Object.values(sp.adj || {}).flat()].join(' ').toLowerCase().includes(q)));
  if ($('#sortNear')?.checked && S.user) r = r.sort((a, b) => hav(S.user, a.ph) - hav(S.user, b.ph));
  return r;
}
function passList(sp, from, to) {
  if (!S.tt) return [];
  const out = [];
  for (const [line, K] of Object.entries(sp.kms || {})) {
    for (const tr of S.trains) {
      if (tr.line !== line || !runsOn(tr, S.refDate) || !S.fTypes.has(tr.type)) continue;
      if (K < tr.kmMin - 0.2 || K > tr.kmMax + 0.2) continue;
      const p = passAt(tr, K); if (!p) continue;
      const dl = delayOf(tr), t = p.t + dl.d;
      if (t < from || t > to) continue;
      out.push({ tr, ...p, t, dl, line });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}
function renderList() {
  const m = curMin(); const vs = visibleSpots();
  $('#spotList').innerHTML = vs.map(sp => {
    const nx = passList(sp, m, m + 180)[0];
    const d = S.user ? ` ・距離 ${(hav(S.user, sp.ph)/1000).toFixed(1)}km` : '';
    return `<div class="card spot" data-id="${esc(sp.id)}"><div><h4>${S.fav.has(sp.id) ? '★ ' : ''}${S.done.has(sp.id) ? '✓ ' : ''}${esc(sp.zh)}</h4><div class="ja">${esc(sp.ja)}</div></div>
      <div class="nx">${nx ? fmt(nx.t) + '<br><span class="small">' + esc(nx.tr.type) + '</span>' : (Object.keys(sp.kms||{}).length ? '' : '<span class="small">無時刻</span>')}</div>
      <div class="meta"><span class="badge ${sp.conf}">${sp.conf === 'B' ? '地標座標' : '候選機位'}</span>${sp.lines.map(l => esc(LINE_INFO[l]?.n.replace(/（.*/, ''))).join('・')}・${sp.th.map(t => THEMES[t]).join('／')}${d}</div></div>`;
  }).join('') || '<p class="muted">沒有符合條件的機位。</p>';
  drawSpots();
}

/* ---------- 機位詳情 ---------- */
function selectSpot(sp, pan = true) {
  S.sel = sp; LS.set('sel', sp.id); location.hash = sp.id.replace(/[^a-z0-9-]/g, '');
  drawSpots(); drawFov(sp);
  if (pan) map.setView(sp.ph, Math.max(map.getZoom(), 14));
  showTab('detail'); $('#views').scrollTop = 0; openSheet('mid');
  computeHorizon(sp).then(() => { if (S.sel === sp) renderDetail(); });
}
function sunTimes(sp) {
  const noon = dayStart(S.date) + 12*3600e3, t = SunCalc.getTimes(new Date(noon), sp.ph[0], sp.ph[1]);
  const m = d => minOfDay(+d, S.date);
  return { rise: m(t.sunrise), set: m(t.sunset), gEnd: m(t.goldenHourEnd), gStart: m(t.goldenHour), dawn: m(t.dawn), dusk: m(t.dusk), bS: m(t.blueStart), bE: m(t.blueEnd), noon: m(t.solarNoon) };
}
function effSun(sp) { // 考慮地形的實際照到時間
  if (!S.horizon[sp.id]) return null;
  let first = null, last = null; const d0 = dayStart(S.date);
  for (let mm = 300; mm <= 1140; mm += 2) { const L0 = lightAt(sp, d0 + mm*60000); if (L0.sun.alt > 0 && !L0.shade) { if (first == null) first = mm; last = mm; } }
  return { first, last };
}
function scorePass(sp, p) {
  const L0 = lightAt(sp, dayStart(S.date) + p.t*60000);
  let s = 0;
  if (L0.k === 'gold') s += 3; if (L0.k === 'day') s += 1; if (L0.k === 'blue') s += 1.5; if (L0.k === 'night') s -= 3;
  if (L0.d != null) { if (L0.d >= 30 && L0.d < 110) s += 1.5; if (L0.d < 30 && sp.th.includes('sun')) s += 1.5; if (L0.d >= 110) s += 1; }
  if (L0.shade) s -= 2;
  if (p.tr.type === '特急' || p.tr.type === '寝台特急') s += 1; if (/etSETOra|WEST|千年ものがたり|サンライズ|やくも/.test(p.tr.name)) s += 2;
  s += p.seg <= 8 ? 0.5 : 0;
  return { s, L: L0 };
}
function focalFor(sp) { return sp.dist > 2500 ? '200–400mm（70–200mm＋2× 增距）' : sp.dist > 900 ? '135–400mm' : sp.f; }
function renderDetail() {
  const sp = S.sel; if (!sp) return;
  const st = sunTimes(sp), eff = effSun(sp), m = curMin();
  const list = passList(sp, 240, 1560);
  const pos = S.user ? reach(sp) : null;
  const L0 = lightAt(sp, nowMs());
  const nav = `https://www.google.com/maps/dir/?api=1&destination=${sp.ph[0]},${sp.ph[1]}&travelmode=driving`;
  const sv = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${sp.ph[0]},${sp.ph[1]}&heading=${Math.round(sp.brg)}`;
  const gm = `https://www.google.com/maps/search/?api=1&query=${sp.ph[0]},${sp.ph[1]}`;
  const park = nearestParking(sp);
  const bar = (a, b, c) => a != null && b != null ? `<i style="left:${(a-240)/13.2}%;width:${(b-a)/13.2}%;background:${c}"></i>` : '';
  const hasTT = Object.keys(sp.kms || {}).length > 0;
  const best = hasTT ? list.map(p => ({ p, ...scorePass(sp, p) })).filter(x => x.L.k !== 'night').sort((a, b) => b.s - a.s).slice(0, 4).sort((a, b) => a.p.t - b.p.t) : [];
  const next1h = list.filter(p => p.t >= m && p.t <= m + 60).length;
  $('#v-detail').innerHTML = `
  <h2>${esc(sp.zh)}</h2><div class="muted">${esc(sp.ja)}</div>
  <p><span class="badge ${sp.conf}">${sp.conf === 'B' ? '可信度 B：地標座標' : '可信度 C：候選機位'}</span>${sp.th.map(t => `<span class="badge">${THEMES[t]}</span>`).join('')}</p>
  <div class="btns">
    <a class="btn pri" href="${nav}" target="_blank" rel="noopener">Google 自駕導航</a>
    <a class="btn" href="${sv}" target="_blank" rel="noopener">街景</a>
    <a class="btn" href="${gm}" target="_blank" rel="noopener">在 Google Maps 開啟</a>
    <button class="btn ${S.fav.has(sp.id) ? 'on' : ''}" id="favBtn">${S.fav.has(sp.id) ? '★ 已收藏' : '☆ 收藏'}</button>
    <button class="btn ${S.done.has(sp.id) ? 'on' : ''}" id="doneBtn">${S.done.has(sp.id) ? '✓ 已拍攝' : '標記已拍'}</button>
  </div>
  <div class="card" id="cdBox"></div>
  ${pos ? `<div class="card"><b>從目前位置前往</b><div class="small">直線 ${(pos.d/1000).toFixed(1)}km・估計車程約 ${pos.drive} 分＋步行 ${pos.walk} 分（概算，非導航路線）</div><div id="reachBox"></div></div>` : ''}
  <h3>今日最佳拍攝機會（${dateLabel(S.date)}）</h3>
  ${!hasTT ? '<p class="muted">此路線沒有收錄時刻資料，無法推算通過時間。</p>' : best.length ? best.map(x => oppCard(sp, x)).join('') : '<p class="muted">當日沒有日照時段內的列車。</p>'}
  <h3>光線（${dateLabel(S.date)}）</h3>
  <div class="sunbar">${bar(240, st.dawn, '#0d1724')}${bar(st.bE, st.bS, '#2c4f7c')}${bar(st.rise, st.gEnd, '#f2a33a')}${bar(st.gEnd, st.gStart, '#8fc7ef')}${bar(st.gStart, st.set, '#f2a33a')}${bar(st.set, st.bS ?? st.dusk, '#7b5aa6')}${bar(st.bS, st.dusk, '#2c4f7c')}<b style="left:${(m-240)/13.2}%"></b></div>
  <div class="legend"><span style="--c:#2c4f7c">藍調</span><span style="--c:#f2a33a">黃金時段</span><span style="--c:#8fc7ef">日間</span><span style="--c:#7b5aa6">日落後</span></div>
  <dl class="kv">
    <dt>日出／日落</dt><dd>${fmt(st.rise)}／${fmt(st.set)}（平地理論值）</dd>
    <dt>地形遮蔽後</dt><dd>${eff ? (eff.first != null ? `實際照到 ${fmt(eff.first)}〜${fmt(eff.last)}（DEM 推估）` : '全日被地形遮蔽') : '計算中或無法讀取 DEM'}</dd>
    <dt>黃金時段</dt><dd>${fmt(st.rise)}–${fmt(st.gEnd)}、${fmt(st.gStart)}–${fmt(st.set)}</dd>
    <dt>藍調時刻</dt><dd>${fmt(st.bE - 2)}–${fmt(st.rise - 8)}（概）、${fmt(st.set + 8)}–${fmt(st.bS + 2)}（概）</dd>
    <dt>此刻光線</dt><dd>${esc(L0.t)}${L0.shade ? '・山體遮蔽' : ''}（太陽 ${L0.sun.az.toFixed(0)}°／高度 ${L0.sun.alt.toFixed(1)}°）</dd>
    <dt>光線分段</dt><dd>${lightWindows(sp)}</dd>
  </dl>
  <h3>機位資料</h3>
  <dl class="kv">
    <dt>鐵道路線</dt><dd>${sp.lines.map(l => esc(LINE_INFO[l]?.n)).join('、')}</dd>
    <dt>相鄰車站</dt><dd>${Object.entries(sp.adj || {}).map(([l, a]) => esc(a.filter(Boolean).join('〜'))).join('；') || '—'}</dd>
    <dt>拍攝方向</dt><dd>${sp.brg.toFixed(0)}°（${dirName(sp.brg)}）・距列車 ${sp.dist >= 1000 ? (sp.dist/1000).toFixed(1) + 'km' : sp.dist + 'm'}</dd>
    <dt>建議焦段</dt><dd>${esc(sp.f)}${sp.dist > 900 ? `；依距離建議 ${esc(focalFor(sp))}` : ''}</dd>
    <dt>海拔／高差</dt><dd>${sp.elev != null ? sp.elev.toFixed(0) + 'm' : '—'}${sp.dh != null ? `・比軌道${sp.dh >= 0 ? '高' : '低'} ${Math.abs(sp.dh).toFixed(0)}m` : '・軌道高度未知（橋梁或海上）'}（國土地理院標高）</dd>
    <dt>停車</dt><dd>${esc(sp.park)}${park ? `<br>最近 OSM 停車場：${esc(park.name || '停車場')}，直線 ${Math.round(park.d)}m` : ''}</dd>
    <dt>限制與安全</dt><dd>${esc(sp.rule)}</dd>
    <dt>攝影者座標</dt><dd>${sp.ph[0].toFixed(5)}, ${sp.ph[1].toFixed(5)}</dd>
    <dt>列車座標</dt><dd>${sp.tg[0].toFixed(5)}, ${sp.tg[1].toFixed(5)}</dd>
    <dt>座標可信度</dt><dd>${esc(sp.coordNote)}</dd>
    <dt>查證日期</dt><dd>${esc(sp.checked)}</dd>
  </dl>
  <p>${esc(sp.note)}</p>
  <h3>作品參考與來源</h3>
  <ul>${sp.src.map(s => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a></li>`).join('') || '<li class="muted">尚無已查證的作品來源</li>'}
  ${sp.search.map(s => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a>（搜尋結果，未逐一查證）</li>`).join('')}</ul>
  <p class="note">未取得使用權限的照片不轉載，只提供原始連結。</p>
  ${hasTT ? `<h3>通過時刻（${dateLabel(S.date)}${S.refDate !== S.date ? `，參考 ${dateLabel(S.refDate)} 班表` : ''}）</h3>
  <p class="small">未來一小時 ${next1h} 班・時間為「時刻表推算」，±為推估誤差；貨物列車時刻未公開，不列入。</p>
  <table class="stack"><tr><th>通過</th><th>列車</th><th>光線</th><th></th></tr>${list.map(p => passRow(sp, p, m)).join('')}</table>` : ''}`;
  $('#favBtn').onclick = () => { toggleSet(S.fav, sp.id, 'fav'); renderDetail(); renderList(); };
  $('#doneBtn').onclick = () => { toggleSet(S.done, sp.id, 'done'); renderDetail(); renderList(); };
  $$('#v-detail [data-rem]').forEach(b => b.onclick = () => remDialog(sp, b.dataset.rem));
  $$('#v-detail [data-tr]').forEach(b => b.onclick = () => { const tr = S.trains.find(t => t.no + t.line === b.dataset.tr); if (tr) showTrain(tr); });
  updateCountdown();
}
function oppCard(sp, x) {
  const p = x.p, arrive = p.t - 15 - (sp.conf === 'C' ? 10 : 0);
  return `<div class="card"><div><b class="t">${fmt(p.t - p.err)}–${fmt(p.t + p.err)}</b>｜${esc(LINE_INFO[p.line].n)} ${esc(p.tr.type)} ${esc(p.tr.no)} ${esc(p.tr.name)}</div>
   <div class="small">${p.stop ? `${esc(p.stop)} 站停靠 ${fmt(p.arr)}–${fmt(p.dep)}` : `${esc(p.from)}→${esc(p.to)} 間推算`}・光線：${esc(x.L.t)}${x.L.shade ? '（山體遮蔽）' : ''}・建議焦段：${esc(focalFor(sp))}・建議 ${fmt(arrive)} 前抵達</div></div>`;
}
function passRow(sp, p, m) {
  const L0 = lightAt(sp, dayStart(S.date) + p.t*60000), good = L0.k === 'gold' && !L0.shade;
  return `<tr class="${p.t < m ? 'past' : ''} ${good ? 'good' : ''}"><td class="t">${fmt(p.t)}<div class="small">±${p.err.toFixed(1)}分・${confOf(p)}</div></td>
   <td><button class="btn" style="min-height:30px;padding:0 6px" data-tr="${esc(p.tr.no + p.tr.line)}">${esc(p.tr.no)}</button> ${esc(p.tr.type)} ${esc(p.tr.name)}<div class="small">${p.tr.dir === 'down' ? '下行' : '上行'}${p.tr.dest ? '・往 ' + esc(p.tr.dest.replace(/\s.*/, '')) : ''}・${statusBadge(p.dl)}</div></td>
   <td class="small">${esc(L0.t)}${L0.shade ? '・遮蔽' : ''}</td><td><button class="btn" style="min-height:30px" data-rem="${esc(p.tr.no + '|' + p.line + '|' + p.t.toFixed(2))}" aria-label="提醒">🔔</button></td></tr>`;
}
function lightWindows(sp) {
  const d0 = dayStart(S.date), seg = []; let cur = null;
  for (let mm = 360; mm <= 1110; mm += 5) {
    const L0 = lightAt(sp, d0 + mm*60000), k = L0.sun.alt <= 0 ? null : L0.t.replace(/^.*・/, '');
    if (k !== cur?.k) { if (cur?.k) seg.push(cur); cur = { k, a: mm, b: mm }; } else if (cur) cur.b = mm;
  }
  if (cur?.k) seg.push(cur);
  return seg.map(s => `${fmt(s.a)}–${fmt(s.b)} ${s.k}`).join('；') || '—';
}
const dirName = b => ['北','東北','東','東南','南','西南','西','西北'][Math.round(b/45) % 8];
function updateCountdown() {
  const sp = S.sel, box = $('#cdBox'); if (!sp || !box) return;
  const m = curMin(), nx = passList(sp, m, m + 600)[0];
  if (!Object.keys(sp.kms || {}).length) { box.innerHTML = '<span class="muted">此路線無時刻資料</span>'; return; }
  if (!S.tt) { box.innerHTML = '<span class="muted">時刻表尚未解鎖，請到「設定」輸入密語。</span>'; return; }
  if (!nx) { box.innerHTML = '<span class="muted">今日已無列車</span>'; return; }
  const sec = Math.max(0, (nx.t - m) * 60);
  box.innerHTML = `<div class="small">下一班通過（${esc(nx.tr.type)} ${esc(nx.tr.no)} ${esc(nx.tr.name)}・${nx.tr.dir === 'down' ? '下行' : '上行'}）</div>
   <div class="cd">${sec >= 3600 ? Math.floor(sec/3600) + ' 時 ' : ''}${Math.floor(sec%3600/60)} 分 ${String(Math.floor(sec%60)).padStart(2,'0')} 秒</div>
   <div class="small">預計 ${fmt(nx.t - nx.err)}–${fmt(nx.t + nx.err)}・可信度 ${confOf(nx)}・${statusBadge(nx.dl)}</div>`;
  const rb = $('#reachBox');
  if (rb && S.user) { const r = reach(sp), margin = nx.t - m - r.drive - r.walk; rb.innerHTML = `<b style="color:${margin >= 10 ? 'var(--ok)' : margin >= 0 ? 'var(--warn)' : 'var(--bad)'}">${margin >= 10 ? '來得及' : margin >= 0 ? '勉強來得及' : '來不及下一班'}</b>（餘裕 ${Math.round(margin)} 分）`; }
}
function reach(sp) {
  const d = hav(S.user, sp.ph), pk = nearestParking(sp);
  const walk = Math.round(((pk ? pk.d : 150) * 1.3) / 75) + 2;
  const drive = Math.round(d * 1.4 / 1000 / 38 * 60) + 3;
  return { d, drive, walk };
}
function nearestParking(sp) {
  let best = null;
  for (const p of S.parking) { const d = hav(sp.ph, [p.lat, p.lon]); if (d < 1000 && (!best || d < best.d)) best = { ...p, d }; }
  return best;
}
function toggleSet(set, id, key) { set.has(id) ? set.delete(id) : set.add(id); LS.set(key, [...set]); }

/* ---------- 今日最佳（全部機位） ---------- */
function renderBest() {
  const el = $('#v-best');
  if (!S.tt) { el.innerHTML = '<p class="muted">時刻表尚未解鎖。</p>'; return; }
  const m = S.mode === 'live' ? curMin() : 240;
  const all = [];
  for (const sp of visibleSpots()) {
    if (!Object.keys(sp.kms || {}).length) continue;
    for (const p of passList(sp, m, 1500)) { const x = scorePass(sp, p); if (x.s >= 3.5) all.push({ sp, p, ...x }); }
  }
  all.sort((a, b) => b.s - a.s);
  const top = all.slice(0, 40).sort((a, b) => a.p.t - b.p.t);
  el.innerHTML = `<p class="small">${dateLabel(S.date)}：依光線（黃金時段、側光／逆光、地形遮蔽）與車種評分的前 40 個機會。地形遮蔽只計入已開啟過詳情的機位。</p>` +
    (top.map(x => `<div class="card spot" data-id="${esc(x.sp.id)}"><div><b class="t">${fmt(x.p.t)}</b>｜${esc(x.sp.zh)}</div><div class="nx">${esc(x.p.tr.type)}</div>
      <div class="meta">${esc(x.p.tr.no)} ${esc(x.p.tr.name)}・${esc(x.L.t)}${x.L.shade ? '・遮蔽' : ''}・建議 ${fmt(x.p.t - 20)} 前抵達</div></div>`).join('') || '<p class="muted">沒有符合條件的機會。</p>');
}

/* ---------- 列車一覽 ---------- */
function renderTrains() {
  const el = $('#trainNow'); if (!S.tt) { el.innerHTML = '<p class="muted">時刻表尚未解鎖。</p>'; return; }
  const t = curMin(), rows = [];
  for (const tr of S.trains) {
    if (!runsOn(tr, S.refDate) || !S.fTypes.has(tr.type) || (S.fLines.size && !S.fLines.has(tr.line))) continue;
    const ps = trainAt(tr, t); if (!ps) continue;
    rows.push({ tr, ps });
  }
  const info = S.live.info.filter(i => i.status && i.status !== '平常運転');
  el.innerHTML = (info.length ? `<div class="warn">JR 運行情報：${info.map(i => esc((i.name || i.k) + ' ' + i.status + (i.cause ? '（' + i.cause + '）' : ''))).join('；')}</div>` : (S.live.ok ? '<p class="small">JR 運行情報：目前沒有異常公告。</p>' : '<p class="small">尚未連接 JR 即時資料（設定頁可輸入代理網址），以下為時刻表推算。</p>')) +
    `<p class="small">${fmt(t)} 行駛中 ${rows.length} 班</p><table><tr><th>列車</th><th>位置</th></tr>` +
    rows.sort((a, b) => a.tr.line.localeCompare(b.tr.line)).map(({ tr, ps }) => `<tr><td><button class="btn" style="min-height:30px;padding:0 6px" data-tr="${esc(tr.no + tr.line)}">${esc(tr.no)}</button> ${esc(tr.type)} ${esc(tr.name)}<div class="small">${esc(LINE_INFO[tr.line].n)}・${statusBadge(delayOf(tr))}</div></td><td class="small">${ps.mv ? esc(ps.from) + '→' + esc(ps.to) : esc(ps.at) + ' 停車中'}</td></tr>`).join('') + '</table>';
  $$('#trainNow [data-tr]').forEach(b => b.onclick = () => { const tr = S.trains.find(x => x.no + x.line === b.dataset.tr); if (tr) { showTrain(tr); const ps = trainAt(tr, curMin()); if (ps) map.panTo(posAtKm(tr.line, ps.k).p); } });
}

/* ---------- 提醒 ---------- */
function remDialog(sp, key) {
  const [no, line, t] = key.split('|');
  modal(`<h3>${esc(no)} 通過 ${esc(sp.zh)} 前提醒</h3><p class="small">預計 ${fmt(+t)}。網頁開著時會以畫面、震動與聲音提醒；加到主畫面的 iPhone 網頁 App 才能收到系統通知。</p>
   <div class="btns">${[5,10,15,30].map(n => `<button class="btn" data-n="${n}">${n} 分鐘前</button>`).join('')}</div>`);
  $$('#modalBody [data-n]').forEach(b => b.onclick = () => {
    S.reminders.push({ no, line, spot: sp.id, name: sp.zh, date: S.date, t: +t, before: +b.dataset.n, fired: false });
    LS.set('rem', S.reminders); closeModal(); toast(`已設定 ${b.dataset.n} 分鐘前提醒`);
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
  });
}
function checkReminders() {
  if (!S.reminders.length) return;
  const today = S.date, m = curMin(); let ch = false;
  for (const r of S.reminders) {
    if (r.fired || r.date !== today) continue;
    const tr = S.trains.find(x => x.no === r.no && x.line === r.line); const dl = tr ? delayOf(tr).d : 0;
    if (m >= r.t + dl - r.before) {
      r.fired = true; ch = true;
      const msg = `${r.before} 分鐘後 ${r.no} 通過 ${r.name}（預計 ${fmt(r.t + dl)}）`;
      toast(msg, 8000); try { navigator.vibrate?.([200, 100, 200]); } catch {}
      try { const ac = new (window.AudioContext || window.webkitAudioContext)(); const o = ac.createOscillator(); o.frequency.value = 880; o.connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.3); } catch {}
      try { if (Notification.permission === 'granted') navigator.serviceWorker?.ready.then(r2 => r2.showNotification('瀨戶內鉄景', { body: msg })); } catch {}
    }
  }
  if (ch) LS.set('rem', S.reminders.filter(r => !r.fired || Date.now() - dayStart(r.date) < 86400e3));
}

/* ---------- 設定與匯出 ---------- */
function renderSet() {
  $('#v-set').innerHTML = `
  <h3>JR 時刻表</h3>
  <p class="small">時刻表取自 JR 西日本官方「JRおでかけネット 区間時刻表」（${esc(S.tt?.meta.fetched || '—')} 擷取，收錄 ${S.tt ? S.tt.meta.dates.map(dateLabel).join('、') : '12/22–27'}）。官方聲明禁止未經許可轉載，因此檔案以密語加密，只供私人使用。</p>
  ${S.tt ? `<p>已解鎖：${S.trains.length} 班列車。</p><button class="btn" id="lockBtn">清除本機密語</button>` :
   `<input type="password" id="pw" placeholder="輸入時刻表密語" autocomplete="off"><div class="btns"><button class="btn pri" id="pwBtn">解鎖</button></div>`}
  <h3>JR 即時位置代理</h3>
  <p class="small">JR 西日本列車走行位置不允許瀏覽器直接跨網域讀取，需要透過你的 Cloudflare Worker 代理（原始碼在 worker/jr-proxy.js）。</p>
  <input type="url" id="wk" value="${esc(S.worker)}" placeholder="https://xxxx.workers.dev"><div class="btns"><button class="btn pri" id="wkBtn">儲存</button></div>
  <p class="small">狀態：${S.worker ? (S.live.ok ? '連線正常，' + fmt(minOfDay(S.live.upd, ymd(S.live.upd))) + ' 更新' : '尚未成功取得資料') : '未設定（僅時刻表推算）'}</p>
  <h3>路線延誤手動修正</h3>
  <div class="row">${Object.entries(LINE_INFO).filter(([k]) => Lx[k] && k !== 'kibi' && k !== 'mizushima' && k !== 'ibara').map(([k, v]) => `<label class="small">${esc(v.n)} <input type="number" data-ml="${k}" value="${S.manual['line:' + k] ?? ''}" style="width:5em" placeholder="分"></label>`).join('')}</div>
  <h3>匯出機位（目前篩選結果）</h3>
  <div class="btns"><button class="btn" data-ex="csv">CSV</button><button class="btn" data-ex="kml">KML</button><button class="btn" data-ex="geojson">GeoJSON</button></div>
  <h3>資料來源</h3>
  <ul class="small"><li>鐵道線形、車站、停車場：© OpenStreetMap contributors（ODbL）</li><li>標高、DEM、底圖：國土地理院</li><li>時刻表：JR 西日本（私人使用）</li><li>即時位置：JR 西日本 列車走行位置（非公開 API，可能隨時變動）</li><li>太陽位置：SunCalc（BSD）</li></ul>
  <p class="note">版本 ${esc(CFG.dataVersion || '')}。收藏、已拍、提醒存在本機瀏覽器，不會上傳。</p>`;
  $('#pwBtn')?.addEventListener('click', () => unlock($('#pw').value.trim()));
  $('#lockBtn')?.addEventListener('click', () => { LS.set('pw', null); location.reload(); });
  $('#wkBtn').onclick = () => { S.worker = $('#wk').value.trim(); LS.set('worker', S.worker); pollLive(); toast('已儲存'); };
  $$('[data-ml]').forEach(i => i.onchange = () => { const k = 'line:' + i.dataset.ml; if (i.value === '') delete S.manual[k]; else S.manual[k] = +i.value; LS.set('manual', S.manual); refresh(); });
  $$('[data-ex]').forEach(b => b.onclick = () => exportSpots(b.dataset.ex));
}
function exportSpots(kind) {
  const vs = visibleSpots(); let txt, mime, ext = kind;
  const row = sp => ({ id: sp.id, name_zh: sp.zh, name_ja: sp.ja, lat: sp.ph[0], lon: sp.ph[1], target_lat: sp.tg[0], target_lon: sp.tg[1], bearing: sp.brg, distance_m: sp.dist,
    lines: sp.lines.join(';'), themes: sp.th.map(t => THEMES[t]).join(';'), focal: sp.f, elevation_m: sp.elev, height_diff_m: sp.dh, confidence: sp.conf, coord_note: sp.coordNote,
    parking: sp.park, restrictions: sp.rule, note: sp.note, sources: sp.src.map(s => s.url).join(' '), checked: sp.checked, favorite: S.fav.has(sp.id), done: S.done.has(sp.id) });
  if (kind === 'csv') { const rs = vs.map(row), ks = Object.keys(rs[0] || {}); txt = '\ufeff' + [ks.join(','), ...rs.map(r => ks.map(k => `"${String(r[k] ?? '').replace(/"/g, '""')}"`).join(','))].join('\n'); mime = 'text/csv'; }
  else if (kind === 'geojson') { txt = JSON.stringify({ type: 'FeatureCollection', features: vs.map(sp => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [sp.ph[1], sp.ph[0]] }, properties: row(sp) })) }, null, 1); mime = 'application/geo+json'; }
  else { const x = s => esc(s); txt = `<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>瀨戶內鉄景 機位</name>${vs.map(sp => `<Placemark><name>${x(sp.zh)}</name><description>${x(sp.ja + '\n' + sp.note + '\n方向 ' + sp.brg + '°／' + sp.f + '\n可信度 ' + sp.conf)}</description><Point><coordinates>${sp.ph[1]},${sp.ph[0]},0</coordinates></Point></Placemark>`).join('')}</Document></kml>`; mime = 'application/vnd.google-earth.kml+xml'; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: mime })); a.download = `setouchi-rail-spots.${ext}`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
async function unlock(pw) {
  if (!pw) return;
  try { S.tt = await decryptTT(pw); LS.set('pw', pw); S.ttStatus = navigator.onLine ? 'ok' : 'cache'; prepTrains(); chooseRefDate(); toast(`時刻表已解鎖：${S.trains.length} 班`); refresh(true); }
  catch (e) { console.warn(e); S.ttStatus = 'locked'; toast('密語錯誤或檔案無法讀取'); }
}

/* ---------- UI 共用 ---------- */
function toast(t, ms = 3000) { const el = $('#toast'); el.textContent = t; el.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => el.style.display = 'none', ms); }
function modal(html) { $('#modalBody').innerHTML = html; $('#modal').hidden = false; }
function closeModal() { $('#modal').hidden = true; }
function showTab(t) { $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t)); $$('.view').forEach(v => v.classList.toggle('on', v.id === 'v-' + t)); renderTab(t); }
function renderTab(t) { if (t === 'list') renderList(); else if (t === 'detail') renderDetail(); else if (t === 'best') renderBest(); else if (t === 'trains') renderTrains(); else if (t === 'set') renderSet(); }
function refresh(full) { const t = $('#tabs .on')?.dataset.tab || 'list'; if (full || t !== 'detail') renderTab(t); if (full) { renderList(); if (S.sel) drawFov(S.sel); } frame(); }
function syncDateSel() {
  const dates = new Set([ymd(Date.now()), ...(S.tt?.meta.dates || ['20261222','20261223','20261224','20261225','20261226','20261227'])]);
  $('#dateSel').innerHTML = [...dates].sort().map(d => `<option value="${d}" ${d === S.date ? 'selected' : ''}>${dateLabel(d)}${d === ymd(Date.now()) ? ' 今天' : ''}</option>`).join('');
}
function chipsUI() {
  $('#themeF').innerHTML = Object.entries(THEMES).map(([k, v]) => `<button data-th="${k}">${v}</button>`).join('');
  $('#lineF').innerHTML = Object.entries(LINE_INFO).map(([k, v]) => `<button data-ln="${k}" style="border-left:4px solid ${v.c}">${esc(v.n.replace(/（.*/, ''))}</button>`).join('');
  $('#typeF').innerHTML = TYPES.map(t => `<button data-ty="${t}" class="${S.fTypes.has(t) ? 'on' : ''}">${t}</button>`).join('');
  $('#themeF').onclick = e => { const b = e.target.closest('button'); if (!b) return; toggleSet(S.fThemes, b.dataset.th, 'th'); b.classList.toggle('on'); renderList(); };
  $('#lineF').onclick = e => { const b = e.target.closest('button'); if (!b) return; toggleSet(S.fLines, b.dataset.ln, 'ln'); b.classList.toggle('on'); renderList(); drawTrains(); };
  $('#typeF').onclick = e => { const b = e.target.closest('button'); if (!b) return; toggleSet(S.fTypes, b.dataset.ty, 'types'); b.classList.toggle('on'); renderTrains(); drawTrains(); };
}
function sheetUI() {
  const p = $('#panel'), h = $('#handle'); let y0, h0;
  const snaps = { low: 120, mid: innerHeight*0.45, high: innerHeight*0.85 };
  window.openSheet = k => { if (innerWidth > 900) return; snaps.mid = innerHeight*0.45; snaps.high = innerHeight*0.85; p.style.setProperty('--ph', snaps[k] + 'px'); document.documentElement.style.setProperty('--ph', snaps[k] + 'px'); setTimeout(() => map.invalidateSize(), 250); };
  h.addEventListener('pointerdown', e => { y0 = e.clientY; h0 = p.getBoundingClientRect().height; p.classList.add('drag'); h.setPointerCapture(e.pointerId); });
  h.addEventListener('pointermove', e => { if (y0 == null) return; const v = Math.max(80, Math.min(innerHeight*0.9, h0 + y0 - e.clientY)); p.style.setProperty('--ph', v + 'px'); document.documentElement.style.setProperty('--ph', v + 'px'); });
  h.addEventListener('pointerup', () => { if (y0 == null) return; y0 = null; p.classList.remove('drag'); const v = p.getBoundingClientRect().height; const k = Object.entries(snaps).sort((a, b) => Math.abs(a[1]-v) - Math.abs(b[1]-v))[0][0]; openSheet(k); });
}
function layoutBar() { document.documentElement.style.setProperty('--barh', $('#bar').getBoundingClientRect().height + 'px'); map?.invalidateSize(); }
function bindUI() {
  $('#tabs').onclick = e => { const b = e.target.closest('button'); if (b) { showTab(b.dataset.tab); openSheet('mid'); } };
  $('#spotList').onclick = e => { const c = e.target.closest('[data-id]'); if (c) selectSpot(S.spots.find(s => s.id === c.dataset.id)); };
  map.on('zoomend', drawTrains);
  $('#v-best').onclick = e => { const c = e.target.closest('[data-id]'); if (c) selectSpot(S.spots.find(s => s.id === c.dataset.id)); };
  ['#q', '#favOnly', '#hideDone', '#sortNear'].forEach(s => $(s).addEventListener('input', renderList));
  $('#dateSel').onchange = e => setDate(e.target.value);
  $('#modeBtn').onclick = () => setMode(S.mode === 'live' ? 'sim' : 'live');
  $('#timeSlider').oninput = e => { if (S.mode === 'live') setMode('sim'); S.simMin = +e.target.value; frame(); };
  $('#timeSlider').onchange = () => refresh(true);
  $$('.speed button').forEach(b => b.onclick = () => { S.speed = +b.dataset.sp; $$('.speed button').forEach(x => x.classList.toggle('on', x === b)); if (S.mode === 'live') setMode('sim'); });
  $('#modalClose').onclick = closeModal; $('#modal').onclick = e => { if (e.target.id === 'modal') closeModal(); };
  $('#locBtn').onclick = locate;
  map.on('dragstart', () => { if (S.follow) { S.follow = null; toast('已停止跟隨'); } });
  $('#status').onclick = () => { showTab('set'); openSheet('high'); };
  $('#status').style.cursor = 'pointer';
  addEventListener('resize', layoutBar);
  addEventListener('hashchange', () => { const sp = S.spots.find(s => s.id === location.hash.slice(1)); if (sp && sp !== S.sel) selectSpot(sp); });
  setInterval(() => { const t = $('#tabs .on')?.dataset.tab; if (t === 'trains') renderTrains(); if (t === 'list') renderList(); }, 15000);
}
function locate() {
  if (!navigator.geolocation) return toast('此瀏覽器不支援定位');
  navigator.geolocation.watchPosition(p => {
    const first = !S.user; S.user = [p.coords.latitude, p.coords.longitude];
    if (!userMk) userMk = L.circleMarker(S.user, { radius: 8, color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }).addTo(map); else userMk.setLatLng(S.user);
    if (first) { map.setView(S.user, 12); $('#sortNear').checked = true; renderList(); toast('已取得位置，機位依距離排序'); }
  }, e => toast('無法取得位置：' + e.message), { enableHighAccuracy: true, maximumAge: 15000 });
}

/* ---------- 啟動 ---------- */
async function boot() {
  const j = u => fetch(u).then(r => { if (!r.ok) throw new Error(u); return r.json(); });
  const [lines, spots, park] = await Promise.all([j('data/lines.json'), j('data/spots.json'), j('data/parking.json').catch(() => ({ parking: [] }))]);
  S.lines = lines; S.spots = spots.spots; S.parking = park.parking || []; prepLines();
  S.date = S.mode === 'live' ? ymd(Date.now()) : LS.get('date', '20261222');
  S.fThemes = new Set(LS.get('th', [])); S.fLines = new Set(LS.get('ln', []));
  initMap(); chipsUI(); sheetUI(); bindUI(); syncDateSel(); layoutBar();
  $$('#themeF button').forEach(b => b.classList.toggle('on', S.fThemes.has(b.dataset.th)));
  $$('#lineF button').forEach(b => b.classList.toggle('on', S.fLines.has(b.dataset.ln)));
  setMode(S.mode);
  const pw = LS.get('pw', null);
  if (pw) await unlock(pw); else { S.ttStatus = 'locked'; toast('請到「設定」輸入時刻表密語'); }
  syncDateSel();
  const h = location.hash.slice(1), sel = S.spots.find(s => s.id === h) || S.spots.find(s => s.id === LS.get('sel'));
  if (sel) selectSpot(sel, !!h); else renderList();
  requestAnimationFrame(tick);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {});
}
boot().catch(e => { console.error(e); document.body.insertAdjacentHTML('beforeend', `<div class="warn" style="position:fixed;top:120px;left:10px;right:10px;z-index:5000">載入失敗：${esc(e.message)}</div>`); });
}
