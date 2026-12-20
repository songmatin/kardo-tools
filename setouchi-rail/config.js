// 網站設定。修改後重新部署即可生效。
window.SETO_CFG = {
  // Google Maps JavaScript API 金鑰（需在 Google Cloud 啟用 Maps JavaScript API，並把 HTTP 參照網址限制為 tools.songmatin.com/*）。
  // 留空或金鑰失效時，自動改用 OpenStreetMap／國土地理院底圖。
  googleKey: 'AIzaSyC6FIbAT7mT9sUY3W8H4VwMtQfGXURzu00',
  // JR 西日本列車走行位置代理（Cloudflare Worker，見 worker/jr-proxy.js）。留空時只顯示時刻表推算。
  // 也可在網站「設定」頁輸入，存在本機瀏覽器。
  workerUrl: 'https://jr-proxy.songmatin-2e5.workers.dev',
  dataVersion: '2026-12-21a'
};
