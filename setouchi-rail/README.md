# 瀨戶內鉄景｜Setouchi Rail Photography Map

網址：https://tools.songmatin.com/setouchi-rail/

岡山〜廣島鐵道攝影工具：攝影機位地圖、列車通過機位時間推算、太陽光線與地形遮蔽分析、列車動態模擬（1×/5×/10×/60×）、提醒、收藏、CSV/KML/GeoJSON 匯出、離線快取。

## 檔案結構

| 檔案 | 內容 |
|---|---|
| `index.html` `style.css` `app.js` | 網站本體（無建置步驟，原生 JavaScript＋Leaflet） |
| `config.js` | Google Maps 金鑰、JR 即時代理網址 |
| `data/lines.json` | 鐵道線形與車站里程（OSM 計算） |
| `data/spots.json` | 攝影機位資料庫（攝影者座標、列車座標、方向、可信度、來源、查證日期） |
| `data/parking.json` | 機位 700m 內的 OSM 停車場 |
| `data/timetable.enc.json` | JR 時刻表（AES-GCM 加密，需密語） |
| `worker/jr-proxy.js` | Cloudflare Worker：JR 西日本列車走行位置代理 |
| `tools/` | 資料更新腳本 |
| `sw.js` | 離線快取（只作用於 /setouchi-rail/） |

## 資料與可信度

- **機位座標可信度**：B＝攝影者位置是 OSM 可查的公開地標或展望台；C＝候選機位，來源只提供區間，座標是沿線推定（已用國土地理院標高排除海面側）。目前沒有任何機位標成「已實地或衛星確認」。
- **攝影者座標與列車座標分開儲存**（`ph` 與 `tg`），列車座標吸附在 OSM 線形上。
- **時刻表**：JR 西日本「JRおでかけネット 区間時刻表」逐日擷取 2026/12/22–27（山陽本線 岡山〜広島〜、呉線、伯備線、瀬戸大橋線、山陽新幹線）。官方頁面聲明禁止未經許可轉載，所以只以加密檔案存放，僅供私人使用。
- **通過時間**：依前後有時刻的停靠站、OSM 線形里程與加減速模型（梯形速度曲線）推算，顯示 ± 誤差與可信度（區間 ≤8 分＝高、≤20 分＝中、其餘＝低）。新幹線通過站沒有公開時刻，所以誤差較大。
- **不收錄**：貨物列車（無公開時刻）、吉備線／水島臨海鐵道／井原鐵道／廣島電鐵時刻（只顯示線形與機位）。
- **即時資料**：設定 Worker 後，每 30 秒讀取 JR 西日本列車走行位置的 `delayMinutes` 修正推算時間。這是官方網站使用的非公開 API，可能隨時變動。

## 更新資料

```bash
# 1. 時刻表（修改 build_tt.py 裡的日期與路線 ID 後）
mkdir -p /tmp/jr/raw && cd /tmp/jr/raw
for d in 20261222 20261223; do for id in 2239 2240 2459 2460 2411 2415 2467 2468 1796 2229; do
  curl -s -A "Mozilla/5.0" "https://timetable.jr-odekake.net/line-timetable/$id?date=$d" -o ${id}_$d.html; sleep 1; done; done
python3 tools/build_tt.py                       # → /tmp/jr/trains.json
python3 tools/pack_tt.py /tmp/jr/trains.json data/timetable.enc.json "密語"
# 2. 線形：以 Overpass 下載 railway=rail 後執行 tools/build_lines.py
# 3. 機位：編輯 tools/spots_src.py，執行 tools/build_spots.py（自動計算方向、距離、里程、國土地理院標高）
```

路線 ID：山陽本線 2239/2240、呉線 2459/2460、伯備線 2411/2415、瀬戸大橋線 2467/2468、新幹線 1796/2229。擴充到其他地區時，新增 `LINE_INFO`、線形與 spots 即可，程式核心不需修改。

## JR 即時代理（Cloudflare Worker）

1. Cloudflare Dashboard → Workers & Pages → Create Worker。
2. 貼上 `worker/jr-proxy.js`，確認 `ALLOW_ORIGIN` 是 `https://tools.songmatin.com`，Deploy。
3. 把 Worker 網址填到網站「設定」頁（或 `config.js` 的 `workerUrl`）。

## 授權與出典

線形、車站、停車場 © OpenStreetMap contributors（ODbL）；標高與底圖：國土地理院；太陽位置：SunCalc（BSD-2）；地圖：Leaflet（BSD-2）、Leaflet.GridLayer.GoogleMutant（Beerware）。程式為原創，參考「軌島」的功能概念，但沒有使用其原始碼。
