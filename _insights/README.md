# 激盪洞見：收件匣同步

Mike 與 Grok Bot 激盪後留下的洞見（收件匣 `insights/`）。**不另開資料夾**：每則洞見由 Claude 判斷放進 milo 現有的資料夾，攤平成和手工頁一樣的格式。這個 `_insights` 資料夾以 `_` 開頭，不會出現在導覽頁，但 repo 是公開的。

## 流程

```
Grok Bot ──寫入──▶ grokbot-inbox 的 insights/<slug>/（index.html＋web/ 配圖）
                         │  每小時第 53 分（.github/workflows/insights-inbox.yml），也可手動觸發
                         ▼
  sync.mjs：檢查 → 拿掉工作欄位 → 套上 milo 規範 → 攤平寫入 <資料夾>/<slug>.html 與 <資料夾>/img/<slug>-*
                         ▼
             分支 grokbot/insights 開或更新 PR，報告寫在 PR 說明
                         ▼
          使用者合併＝發布（manifest workflow 自動更新清單）
```

讀收件匣用 `GROKBOT_INBOX_TOKEN`（唯讀，與其他收件匣同步共用）。

## 檔案

| 檔案 | 用途 |
|---|---|
| `sync.mjs` | 檢查與轉換。用法：`node _insights/sync.mjs <收件匣的 insights 資料夾> <報告.md>`，在 repo 根目錄執行 |
| `dest-map.json` | Claude 維護的對照表：`"slug": "資料夾"`，依 slug 排序 |
| `sources.json` | 已上架的洞見：放在哪個資料夾、收件匣版本的 sha256、網站上的圖檔（`files`）；沒變就略過 |
| `rejected.json` | 目前未通過的洞見與原因 |

交件規格（給 Grok Bot）在收件匣的 `insights/README.md`；改 `sync.mjs` 的檢查規則時兩邊要一起改。

## 放哪個資料夾（Claude 判斷）

依「讀完能學到什麼」判斷，不看出現什麼工具：

| 資料夾 | 放什麼 |
|---|---|
| `tech` 技術筆記 | 工具、模型、工程實測、技術決策（**拿不準時預設放這裡**，2026-12-01 與使用者確認） |
| `product` 產品應用 | 做產品、知識地圖、Grok Bot 與工作流程怎麼用 |
| `family` 家庭生活 | 生活、家庭相關的決策與整理 |

- 對照表沒寫的新洞見先放 `tech`，同步會自動寫進 `dest-map.json`，報告標「⚠️ 尚未分類」。要改就在合併前改對照表、推到 main、重新觸發同步。
- `reading`／`watching`／`mosaic` 有自己的同步流程，不放洞見。**成系列、有前後脈絡的內容改交到乾貨拼圖（收件匣 `mosaic/`）**（2026-12-12 與使用者確認）。例如原本的「生圖模型選型」三篇已搬到 `mosaic/image-gen-lab/`，技術筆記裡的舊頁已刪除。
- **已上線的位置鎖住**：之後改對照表不會自動搬移（分享出去的網址會失效），報告會提醒。真的要搬：手動移動頁面與圖片，並把 `sources.json` 的 `dest` 一起改。

## 網址

`<資料夾>/<slug>.html` → `https://miiiiiiw.github.io/milo/<資料夾>/<slug>`，例如 `tech/<slug>`。

## 轉換規則

正文與 Grok 的版型一字不改，只做下面這些：

- **拿掉工作欄位**：`status`、`claude_action`、`source` 不上公開網站。`claude_action` 改寫進 PR 報告；合併只代表上線，要不要執行由使用者另外決定。計算 sha 時也排除這三個欄位，Grok 把 `status` 改成 `done` 不會被當成內容更新。
- **攤平**：`web/xx.jpg` → `img/<slug>-xx.jpg`（和 `tech/` 手工頁的慣例相同）。頁面沒用到的圖不上傳（例如沒放進頁面的 `00-cover.jpg`），報告會列出。
- **標記**：加 `<meta name="origin" content="grokbot-insights">`，看得出這頁是同步上架的，**不要手改**，要改請 Grok 改完重推。
- **頁首小標**：交件的 kicker（`<p>` 或 `<div class="kicker">`）換成「資料夾中文名 · 主題」，主題取交件 kicker 並去掉尾巴的日期，資料夾中文名取自 `folders.json`。
- **距頂**：最外層的 `main`／`article` 設 56px（手機 32px），header 不再多留。
- **meta**：`date` 依序取 meta →「寫於 YYYY-MM-DD」→ 收件日期，更新時保留原日期；`description` 沒有時取 `.tldr` 第一段。
- **不橫向捲動**：段落、表格裡的行內程式碼與連結在手機上自動斷行。
- **進度條、標籤**：沿用共用的 `PROGRESS_CSS`／`PROGRESS_JS`／`TAGS_CSS`，標籤放在頁首最後面。**共用的 `scripts/page-enhance.mjs` 不修改。**
- **淺色模式紙張與方格線**（2026-12-21）：淺色時把 `--bg` 換成方格紙外圍 `#f5f4f1`（24px 淡方格線），正文 `article` 放在一張 `#fbfaf8` 淺灰紙上（`--card`），`--tint`、`--th`、`--line` 一起調深一點。色碼取自 `scripts/page-enhance.mjs` 的 `PAPER`，與原文學習、影片學習共用；暗色模式不受影響。
- **暗色模式**：改寫範本的 CSS 變數（`--bg`、`--card`、`--ink`、`--mute`、`--line`、`--acc`、`--acc2`、`--good`、`--warn`，另有 `--tint`、`--th`、`--code-bg`、`--code-ink`），配色取自導覽頁暗色；圖片降到 0.88 亮度。跟著導覽頁 ◐ 切換（`localStorage` 的 `cab:theme`），沒設定時跟隨系統。報告出現「⚠️ 暗色模式可能未涵蓋」時，在 `DARK_EXTRA` 補規則或把顏色加進 `DARK_OK`，用 Playwright（colorScheme: dark）截圖確認。
- **圖片轉 WebP**：jpg／png 用 sharp 轉成 WebP（最寬 1600px，jpg 品質 80、png 90），和原文學習同一套做法；轉完反而變大就保留原檔。網站檔名是 `<slug>-<原檔名>.webp`，`<img>` 補上寬高。收件匣的原檔不動，Grok 照常交 jpg／png（2026-12-19，圖片太大造成手機載入很慢、甚至失敗）。
- **第一張圖優先**：第一張（通常是封面）`loading="eager" fetchpriority="high"`，其餘捲到才載入。
- **圖片捲到才載入**：每個 `<img>` 都加 `loading="lazy"`（燈箱裡的大圖也是），打開頁面只先下載眼前那幾張。
- **洞見互連**：收件匣的 `../<slug>/`（或 `../<slug>/index.html`）改成 `../<資料夾>/<slug>.html`。連到收件匣沒有的洞見時報告會提醒。
- **系列**：交件寫 `<meta name="series" content="系列名稱">` 與 `<meta name="series-order" content="1">`，同名的洞見組成一個系列（依 order，再依 slug 排序；只收已上線或這次會通過的洞見）。同步時在標題下方加「系列：名稱（n/N）」、正文最後加系列目錄，系列名稱也自動加進標籤。系列的名稱、順序或任一篇標題變了，同系列的每一篇都會重新產生目錄，報告標「系列目錄更新」。系列可以跨資料夾。
- **字型與字級**：比照原文學習／影片學習，套用共用的 `FONT_LINK`、`TYPE_CSS`（英數 Saira、中文系統黑體；內文 16／28 細體 300、H1 28／36、H2 22／32、H3 18／28、次要文字 14／24、圖說 12／18），再用 `INS_TYPE_CSS` 把範本的襯線標題、引文和用 em 縮放的表格與參考文獻改回規範（2026-12-19 與使用者確認）。改 `TYPE_CSS` 時，這裡的 `VERSION` 也要 +1。
- 改了轉換規則就把 `VERSION` +1，所有已上線的洞見會重新套用。

## 檢查（未通過就不上線，網站上的舊版不動）

- slug：小寫英文、數字、`-`。
- 一則只能有 `index.html`（≤ 1 MB）和 `web/`；圖檔名小寫英文連字號，jpg／png／webp，單張 ≤ 800 KB。
- `<img>` 只能用 `web/檔名`，且檔案存在；連到 `web/` 的 `<a>` 也要存在；CSS `url()` 只能用 data: 或 `#id`。
- 不允許 `<script>`、`<iframe>`、`<object>`、`<embed>`、`<form>`、`<base>`、`<meta http-equiv>`、事件屬性、`javascript:`、外部樣式表、`@import`、內嵌影音、`srcset`。一般超連結可以。
- 必須有 `<!DOCTYPE html>`、`<title>`、`<h1>`、一個 `<article>`（或 `<main>`）、`<style>`。
- **不覆蓋手工頁**：目標資料夾已有同名、但不是同步上架的頁面時擋下。

## 其他

- 收件匣同一則更新＝覆蓋網站頁面。下架不自動化：手動刪除頁面與圖片、移除 `sources.json` 那一筆，並請 Grok Bot 從收件匣移除，否則下次會被放回來。
- 圖片會永久留在 git 歷史裡。
