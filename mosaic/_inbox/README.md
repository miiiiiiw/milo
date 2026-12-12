# 乾貨拼圖：收件匣同步

頁面資料夾：`mosaic/`（導覽頁顯示「乾貨拼圖」）。這個 `_inbox` 資料夾以 `_` 開頭，不會出現在導覽頁，但 repo 是公開的。內容由 Grok Bot「萬花筒」產出。

## 流程

```
Grok Bot（萬花筒）──寫入──▶ grokbot-inbox 的 mosaic/<系列>/<文章>/（index.html＋web/ 配圖）
                                  │  每小時第 43 分（.github/workflows/mosaic-inbox.yml）
                                  ▼
  sync.mjs：檢查 → 套上 milo 規範 → 寫入 mosaic/<系列>/<文章>/ → 重算文章互連、系列導覽、系列目錄頁
                                  ▼
                   分支 grokbot/mosaic 開或更新 PR，報告寫在 PR 說明
                                  ▼
                    使用者合併＝發布（manifest workflow 自動更新清單）
```

讀收件匣用 `GROKBOT_INBOX_TOKEN`（唯讀，與原文學習、影片學習共用）。

## 檔案

| 檔案 | 用途 |
|---|---|
| `sync.mjs` | 檢查與轉換。用法：`node mosaic/_inbox/sync.mjs <收件匣的 mosaic 資料夾> <報告.md>`，在 repo 根目錄執行 |
| `link-map.json` | Claude 維護的對照表：`aliases`（wiki 詞的別名 → 目標）、`hrefs`（底稿的本機連結 → 目標，`null` 表示拿掉）、`order`（系列 → 文章順序）、`category`（系列 → 導覽頁分類 key，寫進每篇的 `<meta name="category">`，新文章自動歸類；`"系列/文章"` 可個別指定） |
| `sources.json` | 已同步的文章與其收件匣版本的 sha256（整個資料夾一起算）；沒變就略過 |
| `rejected.json` | 目前未通過的文章與原因 |

交件規格（給 Grok Bot）在收件匣的 `mosaic/README.md`，由 Claude 維護；改 `sync.mjs` 的檢查規則時兩邊要一起改。

## 網址

- 文章：`mosaic/<系列>/<文章>/index.html` → `https://miiiiiiw.github.io/milo/mosaic/<系列>/<文章>/`
- 系列目錄：`mosaic/<系列>/index.html`（同步時自動產生）→ `https://miiiiiiw.github.io/milo/mosaic/<系列>/`
- 導覽頁側欄把文章直接放在系列底下（`index.html` 的 `norm()`，只對 `mosaic/系列/文章/index.html` 生效）。

## 轉換規則

- **圖片轉 WebP**（2026-12-12 與使用者確認）：`web/` 的 JPG、PNG 用 `scripts/inline-images.mjs` 轉成 WebP（最寬 1600px、品質 88），文章裡的 `web/xxx.jpg` 改指向 `web/xxx.webp`；本來就是 WebP 的原樣複製。封面 `00-cover` 的副檔名不限，系列目錄頁的縮圖寬高依實際檔案。第一張圖立即載入，其餘延後載入。收件匣單張上限維持 800 KB。
文章正文與乾貨拼圖版型一字不改，只「加東西」：

- **頁首小標**：原本的 kicker 換成「乾貨拼圖 · 系列名稱」，系列名稱一律取自 `folders.json` 的 `mosaic/<系列>`；新系列第一次同步時，取交件的 kicker 自動補進去，要改名直接改 `folders.json`。交件 kicker 只差空格視為相同；寫法明顯不同時報告會提醒，但不擋上線。
- **meta**：`date` 依序取 meta → 文中「寫於 YYYY-MM-DD」→ 收件日期，更新時保留原日期；`description` 沒有時取 Takeaway 第一句；`keywords` 放系列名稱（加上交件自己的）。
- **進度條**：沿用共用的 `PROGRESS_CSS`／`PROGRESS_JS`。`<article>` 加上 `id="panel-article"`，共用腳本就會以整篇計算、刻度對應每個 H2。**共用的 `scripts/page-enhance.mjs` 不修改。**
- **標籤**：外觀沿用 `TAGS_CSS`；腳本另寫一份（文章在第三層資料夾，回導覽頁要用完整網址）。
- **暗色模式**（2026-12-12 補）：模板新增的 `.card`、`.ph`、`.unverified`、`.hi`/`.ok`、`.lo`/`.bad` 寫死了淺色底色或深色字，另外補暗色配色；交件規格已要求新樣式一律用變數。
- **暗色模式（原則）**：乾貨拼圖模板的顏色幾乎都是 CSS 變數，暗色時改寫變數（配色取自導覽頁暗色），另補 `th` 的寫死底色，圖片降到 0.88 亮度。讀 `localStorage` 的 `cab:theme` 跟著導覽頁 ◐ 切換，沒有設定時跟隨系統。
- **閱讀層級**（2026-11-30）：全文 Takeaway（`aside.callout`）是全頁唯一有底色的重點卡，字放大加粗；小段以「Takeaway：」開頭的段落加 `mz-takeaway`（細黃線、無底色）；以「往下讀：」開頭的段落加 `mz-next`（藍色小字加箭頭，下方留白收尾）。標籤去掉冒號，文字不動。
- **表格**（2026-12-13 改）：所有表格包在 `.table-wrap` 捲動容器。同步依格內字數加 class：≤6 字 `mz-xs`（不換行）、7～12 字 `mz-nw`、≥16 字 `mz-mid`、≥40 字 `mz-long`；4 欄以上的表格加 `mz-wide`。表頭在空格或詞的邊界換行（`word-break:keep-all`，不拆英文單字和中文詞），寬表格格子內距縮小。手機（≤640px）上 `mz-wide` 不硬塞螢幕寬度：短值不換行、長文字固定約 16 字寬，放不下就左右滑；3 欄以下的表格自然換行。第一欄固定在左邊，左右陰影提示還能滑（暗色模式用淺色陰影）。桌機長文字欄給最小寬度。長程式名稱和網址可在任意位置斷行。不做卡片模式（2026-12-13 使用者決定：表格比較好讀，卡片會把頁面拉得很長）。
- **製圖筆記**：`<details class="src-notes">`（原文圖解 Mermaid）上線時拿掉（2026-11-29 與使用者確認）。
- **本機連結**：底稿裡指向本機檔案的連結（例如 `../../refs/*.md`）依 `link-map.json` 的 `hrefs` 改成網站連結，沒有對應就拿掉連結只留文字，報告列出。
- **字型**（2026-12-08 改）：沿用原文學習、影片學習的 milo 字型規範（共用的 `FONT_LINK`／`TYPE_CSS`，只讀不改）：英數 Saira、中文系統黑體、內文 16px 細字重。表格字級 14px（同原文學習 `.tbl`）。系列目錄頁一併套用。
- 改了轉換規則就把 `VERSION` +1，所有已上線的文章會重新套用。

## 文章互連與系列導覽（每次同步都依整個網站重算）

- `<span class="wiki">詞</span>` 依下列方式找對應文章，任一種對上就接成連結（比對時忽略大小寫、空格與連字號）：
  1. 已上線文章的**資料夾名**（「Harness Engineering」＝ `harness-engineering/`）
  2. 已上線文章的標題（`<title>` 或 `<h1>`）
  3. 文章自己宣告的別名 `<meta name="aliases" content="詞1, 詞2">`（中文詞用這個）
  4. `link-map.json` 的 `aliases`（Claude 維護，優先度最高，用來更正或補漏）
- 不靠標題一字不差，所以文章改標題不會讓連結斷掉；資料夾名取得和建議不同時，在 `aliases` 補一行即可，不用改舊文章。
- 目標還沒上線的詞顯示成一般文字（不加虛線）；那篇上線後自動變成連結，舊文章裡指向它的詞會一起亮起來（報告列在「這次接上的文章連結」）。
- 只是術語、不會獨立成篇的詞，照樣可以標成 wiki，不影響閱讀。
- 目標寫法：`系列`（系列目錄）、`系列/文章`、`/reading/xxx`（milo 根目錄的其他頁面）。
- 文末自動加「上一篇／下一篇／系列目錄」，順序依 `order`，沒列的依日期。
- 報告的「還沒對應的 wiki 詞」可以當作還沒寫的文章清單；別名或要指到原文學習的詞補進 `aliases`。

## 檢查（未通過就不上線，網站上的舊版不動）

- 系列、文章資料夾名：小寫英文、數字、`-`。
- 一篇只能有 `index.html`（≤ 1 MB）和 `web/`；圖檔名小寫英文連字號，jpg／png／webp，單張 ≤ 800 KB。
- `<img>` 只能用 `web/檔名`，且檔案存在；CSS `url()` 只能用 data: 或 `#id`。
- 不允許 `<script>`、`<iframe>`、`<object>`、`<embed>`、`<form>`、`<base>`、`<meta http-equiv>`、事件屬性、`javascript:`、外部樣式表、`@import`、內嵌影音、`srcset`。一般超連結可以。
- 必須有 `<!DOCTYPE html>`、`<title>`、`<h1>`、一個 `<article>`、`<style>`。

## 其他

- **星等**（`ratings.json`）要看內容判斷，無法自動：新文章送審時由 Claude 依 README「星等」標準補 `by: "ai"` 的建議，使用者確認的 `by: "me"` 不動。

- 收件匣同一篇更新＝覆蓋網站頁面。下架不自動化：手動刪除網站上的資料夾，並請 Grok Bot 從收件匣移除，否則下次會被放回來。
- 圖片是獨立檔案（不轉 data URI），會永久留在 git 歷史裡。
