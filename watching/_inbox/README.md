# 影片學習：收件匣同步

頁面資料夾：`watching/`（導覽頁顯示「影片學習」）。這個 `_inbox` 資料夾以 `_` 開頭，不會出現在導覽頁，但 repo 是公開的。

做法和「原文學習」（`reading/_inbox/`）相同，只是來源換成影片譯稿。兩邊各自獨立：各有自己的同步程式、排程、PR 分支，互不影響。

## 流程

```
Grok Bot ──寫入──▶ grokbot-inbox 的 milo/watching/<檔名>.html
                          │  每小時第 38 分（.github/workflows/watching-inbox.yml）
                          ▼
     sync.mjs：檢查 → 補 date、keywords 加「影片學習」、加頁首小標、距頂與暗色 CSS → 寫入 watching/
                          ▼
              分支 grokbot/watching 開或更新 PR，報告寫在 PR 說明
                          ▼
                使用者合併＝發布（manifest workflow 自動更新清單）
```

讀收件匣用 `GROKBOT_INBOX_TOKEN`（唯讀，與原文學習、GrokBot 學習導航共用）。

## 檔案

| 檔案 | 用途 |
|---|---|
| `sync.mjs` | 檢查與轉換。用法：`node watching/_inbox/sync.mjs <收件匣資料夾> <報告.md>`，在 repo 根目錄執行 |
| `sources.json` | 已同步的檔案與其收件匣版本的 sha256；內容相同就略過 |
| `category-map.json` | 檔名 → 分類的對照，補舊頁面或更正交件時標的分類 |
| `rejected.json` | 目前未通過的檔案與原因。有變動時才會產生 PR（草稿、標題以 ✗ 開頭） |

交件規格（給 Grok Bot）在收件匣的 `milo/watching/README.md`，由 Claude 維護；改 `sync.mjs` 的檢查規則時兩邊要一起改。

## 和原文學習的差異

`sync.mjs` 由 `reading/_inbox/sync.mjs` 複製改寫，差異只有：

- **原片連結**：`.meta` 裡要有 https 連結。YouTube、Bilibili、X、Facebook 以外的網址也接受，但報告會提醒確認。
- **時間戳**：逐字稿沒有 `.tc` 時間戳連結時提醒（不擋上線）。
- **禁止內嵌影音**：另外擋 `<video>`、`<audio>`、mermaid；原本的 `<iframe>` 禁令也表示不能嵌入播放器，只放原片連結。
- **檔案大小**：超過 1 MB 提醒（影片頁內嵌畫面多，手機載入慢），超過 5 MB 擋下。
- **暗色模式**：多了 `.tc` 時間戳顏色，以及影片模板圖解用到的顏色（`SVG_MAP` 後段）。

兩邊的 `VERSION` 各自計算。原文學習的暗色規則日後有修正，視需要手動同步過來。

## 規則

- **圖片抽成檔案**（2026-12-12 與使用者確認，原文學習與影片學習共用）：`sync.mjs` 用 `scripts/inline-images.mjs` 把內嵌的 base64 圖片抽到 `watching/img/<檔名>/<內容雜湊>.<副檔名>`，HTML 改用相對路徑。WebP 原樣保存不重新壓縮（畫質零損失）；PNG、JPEG 才轉 WebP（最寬 1600px）。第一張圖立即載入，其餘加 `loading="lazy"`；全部加 `decoding="async"` 與寬高。小於 2 KB 的圖留在 HTML 裡。文章更新時，資料夾裡沒用到的舊圖會刪掉。交件規格仍要求單一檔案、圖片內嵌，抽檔完全在網站端處理。
- 檔名＝網址：`watching/<檔名>.html` → `https://miiiiiiw.github.io/milo/watching/<檔名>`。
- 新頁面的 `date`＝該檔在收件匣最後一次 commit 的日期（台北時間）；更新既有頁面時保留原日期。
- 收件匣同名檔案更新＝覆蓋網站頁面。刪除不自動化：要下架請手動刪 `watching/<檔名>.html`，並請 Grok Bot 從收件匣移除該檔，否則下次會被當成新檔再放回來。
- **原片標題是繁體中文**（規格 v1.7）：可以沒有 `.en-title`、`<title>` 不帶括號原標題，檢查不會擋。`h1` 直接接 `.meta` 時由 `CSS` 的 `h1+.meta{margin-top:18px}` 補間距（和 `h1` 的 4px 下邊距摺疊後剛好 18px，與 `.en-title` 到 `.meta` 一致）。
- **中文原標題不重複顯示**（2026-11-19）：原標題是中文（簡體或繁體）時，`transform` 的 `dedupeChineseTitle` 會把 `<title>` 結尾的括號原標題和 `<h1>` 後的 `.en-title` 拿掉，避免首頁卡片出現「推薦一本書（推荐一本书）」這種重複。判斷：有漢字、沒有假名與韓文，且和中文標題長度相近（0.6–1.6 倍）、用字重疊 40% 以上，所以「（三集）」這類正常括號不會被誤刪。外文原標題不動。這是同步程式少數會改動標題內容的地方，收件匣原檔不變。h1 直接接 `.meta` 時由 `h1+.meta{margin-top:18px}` 補間距。reading 與 watching 的程式相同，改一邊要記得改另一邊。
- **暗色模式**：同原文學習，讀 `localStorage` 的 `cab:theme` 跟著導覽頁 ◐ 切換。
- **固定色票**：交件規格 v1.5 起，Grok 只能用規格列出的顏色，色票裡的每個顏色在 `SVG_MAP`／`DARK_RULES` 都已有暗色對照。報告出現「⚠️ 暗色模式可能未涵蓋」＝用了色票以外的顏色：
  - 預設請 Grok 改用色票重推。
  - 顏色確實有需要（Grok 在回報中提出用途）時，補 `SVG_MAP`／`DARK_RULES`、`VERSION` +1，並把該色加進收件匣規格的色票表，兩邊保持一致。
- **淺色模式紙張與方格線**（2026-12-21）：`sync.mjs` 注入 `scripts/page-enhance.mjs` 的 `LIGHT_CSS`，把模板的純白底換成帶一點暖的淺灰紙張：頁面外圍 `#f2f1ee` 加 24px 淡方格線（`rgba(60,58,52,.06)`），內文紙張 `#f9f8f5`（紙內方格更淡 `.03`），小區塊 `#efeeea`、次要文字 `#65635d`、連結 `#1a63a5`，藍底資訊框改成半透明藍 `rgba(29,111,184,.07)`。色碼集中在 `PAPER`，原文學習、影片學習、激盪洞見共用；只在淺色時套用（規則包在 `:where()` 裡、不加權重），暗色模式不受影響。改了之後三邊 `sync.mjs` 的 `VERSION` 都要 +1。
- **字型規範**（2026-11-19 與使用者確認，與原文學習共用）：`sync.mjs` 注入 `scripts/page-enhance.mjs` 的 `FONT_LINK`（Saira）與 `TYPE_CSS`，數值見原文學習收件匣說明。改 `TYPE_CSS` 後兩邊 `VERSION` 都要 +1。
- **閱讀進度條**（2026-11-21 與使用者確認，原文學習與影片學習共用）：`sync.mjs` 注入 `scripts/page-enhance.mjs` 的 `PROGRESS_CSS`、`PROGRESS_JS`。頁面最頂端 5px 的暖色流光漸層，依目前頁籤計算進度；每個 H2 的位置有白色章節刻度；前緣淡出成會波浪擺動的流蘇（流蘇是本體用遮罩裁出來的，顏色與流光一路延續；捲動時加快、變亮）；通過每個章節刻度時刻度點亮成金色、前緣迸出 5 顆小星芒（與過半相距 4% 內時不迸）；讀過一半時「充能」：整條發光、頂端泛起暖光、兩道亮光接連從起點掃到前緣，抵達時整條強烈亮起、點亮的刻度一起閃，並浮出「過半了，繼續加油 ✦」（只在往下讀跨過時出現一次）；最後 4% 流蘇逐漸收回、讀到底剛好填滿；讀到底金色以 0.6 秒淡入並浮出「讀完了，辛苦了 ✦」，同時從頂端分兩波灑下暖色彩帶（手機 40 片、電腦 64 片）。系統開啟「減少動態效果」時不播動畫。改 `page-enhance.mjs` 後兩邊 `VERSION` 都要 +1。
- **文章標籤**（2026-11-22 與使用者確認，原文學習與影片學習共用）：`sync.mjs` 注入 `scripts/page-enhance.mjs` 的 `TAGS_CSS`、`TAGS_JS`，把 `keywords` 顯示成資訊框下方的一排標籤（省略「原文學習」「影片學習」）。點標籤：在導覽頁預覽框裡會直接搜尋；單獨開啟會回到導覽頁並帶 `?q=標籤`。
- **分頁置頂縮小**：`sync.mjs` 另外注入 `scripts/page-enhance.mjs`（原文學習與影片學習共用）的 CSS 與腳本：分頁按鈕滑到置頂後縮成細列、只顯示英文；2026-12-18 起改為 0.3 秒平順縮小（中文淡出）：置頂時按鈕列的版面高度維持不變，只用 clip-path 把可見範圍收成細條，下緣分隔線跟著上收，所以內文完全不被推動、也不需逐格補位；置頂時切換分頁會捲到新分頁開頭。改 `page-enhance.mjs` 後兩邊 `VERSION` 都要 +1。

## 分類

- 分類名單在 repo 根目錄 `categories.json`（`build` 工程、`motion` 影像、`design` 設計、`reach` 經營、`mind` 心智、`body` 健康），書寫順序＝首頁顯示順序。原文學習和影片學習共用。
- 每頁的分類寫在 `<meta name="category">`，`build-manifest.mjs` 讀進 `manifest.json`，首頁側邊欄在資料夾底下多一層**虛擬**分類資料夾；檔案不搬家，網址不變。分類連結：`#/reading/build`、`#/watching/motion`。
- 同步時的分類來源：`category-map.json`（Claude 維護的「檔名 → 分類」）優先，其次是頁面自己標的 meta。對照表的值有變動時，該頁會重新同步。
- 頁面標了名單以外的值 → 不通過。沒有分類 → 照常上線、放在「未分類」，報告提醒；上架時補進 `category-map.json`。
- 要更正某篇的分類：改 `category-map.json` 後觸發同步即可，不用請 Grok 重推。
- **行內樣式顏色**（2026-12-26）：頁面 CSS 蓋不過 `style="background:#…"`，所以 `scripts/page-enhance.mjs` 的 `INLINE_BG`／`INLINE_FG` 以屬性選擇器加 `!important` 覆寫，`inlineGaps()` 讓報告也提醒沒對照的行內顏色。補對照後兩邊 `VERSION` 都要 +1。
