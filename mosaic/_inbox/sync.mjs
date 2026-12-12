#!/usr/bin/env node
// 乾貨拼圖收件匣同步：把收件匣 mosaic/<系列>/<文章>/ 的 index.html 與 web/ 配圖檢查、套上 milo 規範後放進 mosaic/。
// 由 reading/_inbox/sync.mjs 改寫。差別：一篇是一個資料夾（HTML＋獨立圖檔）、保留乾貨拼圖自己的版型、
// 文章之間的 wiki 詞自動接成連結、自動產生系列目錄頁與文末的上一篇／下一篇。
// 用法：node mosaic/_inbox/sync.mjs <收件匣的 mosaic 資料夾> <報告輸出.md>
//   收件匣資料夾須在 git 工作區內（用 git log 取收件日期）。
// 結束碼：0＝全部通過（或沒有變更）；1＝有文章未通過；2＝參數或執行錯誤。
// 只在 milo repo 根目錄執行。只會寫入 mosaic/ 與 folders.json（新系列時補一行）。
// 共用的 scripts/page-enhance.mjs 只讀不改（原文學習、影片學習也在用）。

import fs from "node:fs";
import { convertImageFile, extractInlineImages, imageSize, toWebpName } from "../../scripts/inline-images.mjs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { FONT_LINK, TYPE_CSS, PROGRESS_CSS, PROGRESS_JS, TAGS_CSS } from "../../scripts/page-enhance.mjs";

const [inboxDir, reportPath] = process.argv.slice(2);
if (!inboxDir || !reportPath) { console.error("用法：node mosaic/_inbox/sync.mjs <收件匣的 mosaic 資料夾> <報告.md>"); process.exit(2); }

const DST = "mosaic";
const BOX = "mosaic/_inbox";
const SOURCES = `${BOX}/sources.json`;
const REJECTED = `${BOX}/rejected.json`;
const LINKMAP = `${BOX}/link-map.json`;
const NAME = "乾貨拼圖";
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+){0,7}$/;
const IMG_RE = /^[a-z0-9]+(-[a-z0-9]+)*\.(jpe?g|png|webp)$/;
const MAX_IMG = 800 * 1024;
const MAX_HTML = 1024 * 1024;
const SITE = "https://miiiiiiw.github.io/milo/";

// 轉換版本：改了 transform 就 +1，所有已上線的文章下次執行會重新套用
const VERSION = 8;

const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const sources = readJSON(SOURCES, {});
const linkmap = readJSON(LINKMAP, {});
const ALIASES = linkmap.aliases || {};   // wiki 詞 → 目標（"系列" | "系列/文章" | "/reading/xxx" 這種 milo 根目錄路徑）
const HREFS = linkmap.hrefs || {};       // 底稿裡的本機相對連結 → 目標（同上），值為 null 表示拿掉連結只留文字
const ORDER = linkmap.order || {};       // 系列 → 文章順序
const CATEGORY = linkmap.category || {}; // 導覽頁分類：系列 → 分類 key（categories.json），也可寫 "系列/文章" 個別指定
const folders = readJSON("folders.json", {});

const taipeiDay = (d) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" }).format(d);
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const strip = (s) => s.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
const norm = (s) => strip(s).toLowerCase().replace(/[\s\-_]+/g, ""); // 忽略大小寫、空格與連字號：「Harness Engineering」＝ harness-engineering
const metaOf = (html, name) => {
  const m = html.match(new RegExp(`<meta\\s+name=["']${name}["']\\s+content=["']([^"']*)["'][^>]*>`, "i"));
  return m ? m[1].trim() : null;
};
const setMeta = (html, name, value) => {
  html = html.replace(new RegExp(`<meta\\s+name=["']${name}["'][^>]*>\\s*`, "i"), "");
  return html.replace(/<\/title>/i, `</title>\n<meta name="${name}" content="${esc(value)}">`);
};
const inboxDate = (dir) => {
  try {
    const iso = execFileSync("git", ["-C", dir, "log", "-1", "--format=%cI", "--", "."], { encoding: "utf8" }).trim();
    if (iso) return taipeiDay(new Date(iso));
  } catch {}
  return taipeiDay(new Date());
};
const ls = (d) => (fs.existsSync(d) ? fs.readdirSync(d).filter((n) => !n.startsWith(".")).sort() : []);
const isDir = (p) => fs.existsSync(p) && fs.statSync(p).isDirectory();

// ── 樣式：頁首小標、距頂、系列導覽、標籤顏色、暗色模式 ──
const CSS =
  "\n/* ── milo：乾貨拼圖收件匣同步自動加入，請勿手改 ── */\n" +
  "article{padding-top:56px}@media (max-width:560px){article{padding-top:32px}}\n" +
  // 字型沿用原文學習、影片學習的 milo 字型規範（TYPE_CSS，2026-12-08 與使用者確認）；表格字級同原文學習的 .tbl
  "article table{font-size:14px;line-height:22px}\n" +
  // 表格（2026-12-12）：不再硬塞進螢幕寬度。短字（標題、分數）不換行、長文字欄固定閱讀寬度，
  // 表格比螢幕寬時左右滑；第一欄固定在左邊，右側陰影提示還能往右滑。mz-nw／mz-long 由同步依格內字數加上。
  ".table-wrap,.tblwrap{overflow-x:auto;-webkit-overflow-scrolling:touch;background:linear-gradient(90deg,var(--paper) 30%,transparent) left/24px 100% no-repeat local,linear-gradient(270deg,var(--paper) 30%,transparent) right/24px 100% no-repeat local,radial-gradient(farthest-side at 0 50%,rgba(0,0,0,.16),transparent) left/10px 100% no-repeat scroll,radial-gradient(farthest-side at 100% 50%,rgba(0,0,0,.16),transparent) right/10px 100% no-repeat scroll}\n" +
  ".table-wrap table,.tblwrap table{min-width:100%;width:100%}\n" +
  "article td,article th{overflow-wrap:anywhere}article td code{word-break:break-all}\n" +
  "article td.mz-xs{white-space:nowrap}\n" +
  "@media (min-width:641px){article td.mz-long{min-width:12em}article td.mz-mid{min-width:6em}}\n" +
  ".table-wrap tr>:first-child,.tblwrap tr>:first-child{position:sticky;left:0;z-index:1;background:var(--paper);box-shadow:1px 0 0 var(--grid)}\n" +
  ".table-wrap tr>th:first-child,.tblwrap tr>th:first-child{background:var(--sand)}\n" +
  // 手機（≤640px）：4 欄以上的表格改成一列一張卡片；第一格當卡片標題，短值排成標籤，長文字整段放下面
  "@media (max-width:640px){" +
  ".table-wrap:has(.mz-cards),.tblwrap:has(.mz-cards){background:none;overflow:visible}" +
  "table.mz-cards,table.mz-cards tbody,table.mz-cards thead,table.mz-cards tr,table.mz-cards td,table.mz-cards th{display:block;width:auto!important;min-width:0!important;max-width:100%}" +
  "table.mz-cards{border:0}" +
  "table.mz-cards tr.mz-head{display:none}" +
  "table.mz-cards tr{border:1px solid var(--grid);border-radius:6px;margin:0 0 .75rem;padding:.65rem .85rem .7rem;background:var(--sand)}" +
  "table.mz-cards td,table.mz-cards th{border:0;padding:.12rem 0;position:static!important;box-shadow:none!important;background:none!important;white-space:normal}" +
  "table.mz-cards tr>:first-child{font-weight:600;color:var(--ink);font-size:15px;line-height:1.5;padding-bottom:.4rem;margin-bottom:.35rem;border-bottom:1px solid var(--grid)}" +
  "table.mz-cards tr>.mz-nw:not(:first-child){display:inline-block;margin:0 1rem .25rem 0;white-space:nowrap}" +
  "table.mz-cards tr>.mz-nw:not(:first-child)::before{content:attr(data-label);color:var(--olive);font-size:12px;font-weight:400;margin-right:.4rem}" +
  "table.mz-cards tr>:not(.mz-nw):not(:first-child){margin-top:.35rem}" +
  "table.mz-cards tr>:not(.mz-nw):not(:first-child)::before{content:attr(data-label);display:block;color:var(--olive);font-size:12px;font-weight:400;margin-bottom:.1rem}" +
  "}\n" +
  "/* milo 頁首小標規範（見 README「頁首小標」），請勿個別調整 */\n" +
  ".page-kicker{font-family:ui-monospace, monospace;font-size:12px;line-height:1.4;font-weight:500;letter-spacing:.14em;text-transform:uppercase;margin:0 0 12px}\n" +
  ".eyebrow{color:var(--olive)}\n" +
  "a.wiki{color:var(--ink);border-bottom:1px solid var(--dust);text-decoration:none}a.wiki:hover{color:var(--dust)}\n" +
  // 還沒有對應文章的 wiki 詞：顯示成一般文字（不加虛線），以免讀者以為可以點
  "span.wiki{color:inherit;border-bottom:0}\n" +
  // 三個閱讀層級：全文 Takeaway（唯一有底色的重點卡）＞ 小段 Takeaway（細線、無底色）＞ 往下讀（藍色出口）
  "aside.callout{padding:1rem 1.15rem 1.1rem;border-left-width:5px;margin:1.4rem 0 1.8rem}\n" +
  "aside.callout .label{font-size:.78rem;letter-spacing:.14em;text-transform:uppercase;color:var(--olive);margin-bottom:.35rem}\n" +
  "aside.callout p{font-size:1.1rem;line-height:1.7;font-weight:700;color:var(--ink)}\n" +
  "p.mz-takeaway{margin:1.4rem 0 .5rem;padding:.1rem 0 .1rem .9rem;border-left:2px solid var(--mustard);color:var(--ink);font-weight:500;line-height:1.7}\n" +
  "p.mz-takeaway>strong:first-child{display:block;margin-bottom:.1rem;font-size:.72rem;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--olive)}\n" +
  "p.mz-next{margin:.4rem 0 2.4rem;padding:0 0 0 .9rem;font-size:.9rem;line-height:1.65;color:var(--ink-soft)}\n" +
  "p.mz-next>strong:first-child{font-size:.72rem;font-weight:700;letter-spacing:.14em;color:var(--dust);margin-right:.35rem;white-space:nowrap}\n" +
  "p.mz-next>strong:first-child::after{content:\" →\"}\n" +
  "p.mz-next a.wiki{color:var(--dust);font-weight:600;border-bottom:1px solid currentColor}\n" +
  ".mz-nav{margin:3rem 0 0;padding-top:1.1rem;border-top:1px solid var(--grid);display:grid;grid-template-columns:1fr 1fr;gap:.75rem;font-size:.92rem}\n" +
  ".mz-nav a{display:block;padding:.7rem .85rem;border:1px solid var(--grid);border-radius:4px;color:var(--ink);text-decoration:none;background:var(--sand)}\n" +
  ".mz-nav a:hover{border-color:var(--dust)}\n" +
  ".mz-nav small{display:block;color:var(--olive);font-size:.78rem;letter-spacing:.06em;margin-bottom:.15rem}\n" +
  ".mz-nav .next{text-align:right;grid-column:2}.mz-nav .home{grid-column:1/-1;text-align:center;background:none}\n" +
  "@media (max-width:560px){.mz-nav{grid-template-columns:1fr}.mz-nav .next{grid-column:1;text-align:left}}\n";

// 暗色配色：取自 milo 導覽頁的暗色變數，對應乾貨拼圖模板的 CSS 變數（模板的顏色幾乎都走變數，少數寫死的另外補）
const DARK_VARS = "--paper:#16150f;--ink:#ece6d8;--ink-soft:#d4cdbd;--grid:#3a362b;--rule:#4a4536;--mustard:#d9b443;--dust:#8fb3d3;--olive:#b5b48f;--sand:#26231c;--tip-bg:#2a2617;--q-bg:#20242a";
const DARK_RULES = `{${DARK_VARS}}
th{background:#2c2921}
.src-notes pre{background:#1e1c16}
figure.hero img,figure.article-fig img{filter:brightness(.88)}
.mz-card img{filter:brightness(.88)}
.card{background:#211f19}
.ph{background:#2a2720}
.unverified{color:#e0a55a}
.hi,.ok{color:#a3c98f}
.lo,.bad{color:#e3907a}`;
const darkBlock = (sel) => {
  const [vars, ...rest] = DARK_RULES.split("\n");
  return `${sel}${vars}` + rest.map((r) => r.replace(/^([^{]+)\{/, (_, s) => s.split(",").map((x) => `${sel} ${x.trim()}`).join(",") + "{")).join("");
};
const DARK_CSS =
  "\n/* ── milo 暗色模式（乾貨拼圖收件匣同步自動加入，請勿手改） ── */\n:root{color-scheme:light}\n" +
  `@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){color-scheme:dark}${darkBlock(':root:not([data-theme="light"])')}}\n` +
  `:root[data-theme="dark"]{color-scheme:dark}${darkBlock(':root[data-theme="dark"]')}\n`;
const THEME_JS =
  '<script>/* milo 暗色模式：跟隨導覽頁的明暗切換 */(function(){var r=document.documentElement;function a(){try{var t=JSON.parse(localStorage.getItem("cab:theme"));if(t==="dark"||t==="light")r.dataset.theme=t;else delete r.dataset.theme}catch(e){}}a();addEventListener("storage",function(e){if(e.key==="cab:theme")a()})})();</script>';
// 標籤：沿用共用的 TAGS_CSS 外觀；腳本另寫一份，因為文章在第三層資料夾，回導覽頁的路徑不同
const TAGS_JS =
  '<script>/* milo 文章標籤（乾貨拼圖版） */(function(){function go(){' +
  'var m=document.querySelector(\'meta[name="keywords"]\');if(!m||document.querySelector(".milo-tags"))return;' +
  'var tags=m.content.split(/[,，]/).map(function(s){return s.trim()}).filter(Boolean);if(!tags.length)return;' +
  'var nav=document.createElement("nav");nav.className="milo-tags";nav.setAttribute("aria-label","標籤");' +
  'function host(){try{var p=window.parent;if(p!==window&&p.location.origin===location.origin&&p.document.getElementById("q"))return p}catch(e){}return null}' +
  'tags.forEach(function(t){var a=document.createElement("a");a.href="' + SITE + '?q="+encodeURIComponent(t);a.textContent=t;' +
  'a.addEventListener("click",function(e){var p=host();if(p){e.preventDefault();p.postMessage({milo:"tag",q:t},location.origin)}});nav.appendChild(a)});' +
  'var at=document.querySelector("header .meta")||document.querySelector("h1");if(at)at.parentNode.insertBefore(nav,at.nextSibling)}' +
  'if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",go);else go()})();</script>';

// ── 檢查 ──
function check(html, dir) {
  const errors = [], warnings = [];
  const t = html;
  if (!/^\s*<!doctype html>/i.test(t)) errors.push("開頭不是 `<!DOCTYPE html>`");
  const title = strip((t.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || "");
  if (!title) errors.push("缺少 `<title>`");
  const h1 = strip((t.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || "");
  if (!h1) errors.push("缺少 `<h1>`");
  if ((t.match(/<article[\s>]/gi) || []).length !== 1) errors.push("必須有一個 `<article>` 包住正文");
  if (!/<\/style>/i.test(t)) errors.push("缺少 `<style>`");
  const banned = [
    [/<script[\s>]/i, "`<script>`"], [/<iframe[\s>]/i, "`<iframe>`"], [/<object[\s>]/i, "`<object>`"],
    [/<embed[\s>]/i, "`<embed>`"], [/<form[\s>]/i, "`<form>`"], [/<base[\s>]/i, "`<base>`"],
    [/<meta[^>]+http-equiv/i, "`<meta http-equiv>`"], [/\son[a-z]+\s*=/i, "`on…=` 事件屬性"],
    [/javascript:/i, "`javascript:` 連結"], [/<link[^>]+rel=["']?stylesheet/i, "外部樣式表 `<link rel=stylesheet>`"],
    [/@import/i, "CSS `@import`"], [/<video[\s>]|<audio[\s>]|<source[\s>]/i, "內嵌影音"], [/\ssrcset=/i, "`srcset`"],
  ];
  for (const [re, label] of banned) if (re.test(t)) errors.push(`不允許 ${label}`);
  const used = new Set();
  for (const [, src] of t.matchAll(/<img[^>]*\ssrc=["']([^"']+)["']/gi)) {
    const m = src.match(/^web\/([^/]+)$/);
    if (!m) { errors.push(`圖片必須用 \`web/檔名\` 的相對路徑（找到 \`${src.slice(0, 60)}\`）`); continue; }
    if (!fs.existsSync(path.join(dir, "web", m[1]))) errors.push(`圖片 \`${src}\` 不存在`);
    used.add(m[1]);
  }
  if (/\s(?:poster|background)=["']/i.test(t)) errors.push("不允許 `poster`／`background` 屬性");
  if (/url\(\s*["']?(?!data:|#)[^)"']+/i.test(t)) errors.push("CSS 的 `url()` 只能用 data: URI 或 `#id`");
  const kicker = strip((t.match(/<p\s+class=["'][^"']*\bkicker\b[^"']*["'][^>]*>([\s\S]*?)<\/p>/i) || [])[1] || "");
  if (!kicker) warnings.push("找不到系列名稱（`<p class=\"kicker\">`）");
  return { errors, warnings, title, h1, kicker, used };
}

function checkFiles(dir) {
  const errors = [], warnings = [];
  for (const n of ls(dir)) {
    if (n === "index.html") continue;
    if (n === "web" && isDir(path.join(dir, n))) continue;
    errors.push(`多了不該有的檔案 \`${n}\`（一篇只能有 \`index.html\` 和 \`web/\`）`);
  }
  if (!fs.existsSync(path.join(dir, "index.html"))) errors.push("缺少 `index.html`");
  else if (fs.statSync(path.join(dir, "index.html")).size > MAX_HTML) errors.push("`index.html` 超過 1 MB");
  for (const n of ls(path.join(dir, "web"))) {
    const p = path.join(dir, "web", n);
    if (isDir(p)) { errors.push(`\`web/${n}\` 不能是資料夾`); continue; }
    if (!IMG_RE.test(n)) errors.push(`圖檔名 \`web/${n}\` 只能用小寫英文、數字、\`-\`，副檔名 jpg／png／webp`);
    const sz = fs.statSync(p).size;
    if (sz > MAX_IMG) errors.push(`\`web/${n}\` ${(sz / 1024).toFixed(0)} KB，超過 800 KB，請壓縮`);
  }
  return { errors, warnings };
}

function folderSha(dir) {
  const h = crypto.createHash("sha256");
  const files = ["index.html", ...ls(path.join(dir, "web")).map((n) => `web/${n}`)];
  for (const f of files) { const p = path.join(dir, f); if (fs.existsSync(p) && !isDir(p)) { h.update(f + "\0"); h.update(fs.readFileSync(p)); h.update("\0"); } }
  return h.digest("hex");
}

// ── 轉換（不含連結與系列導覽，那兩樣每次都依整個網站重算） ──
function transform(html, { series, seriesName, date, description, keywords, notes, category }) {
  let s = html;
  // 製圖筆記（原文圖解 Mermaid）不上線：配圖已取代它
  s = s.replace(/\s*<details\s+class=["'][^"']*\bsrc-notes\b[^"']*["'][\s\S]*?<\/details>/gi, "");
  // 小段的「Takeaway：」「往下讀：」段落加上層級樣式（標籤去掉冒號，文字不動）
  s = s.replace(/<p>\s*<strong>\s*Takeaway\s*[：:]\s*<\/strong>\s*/gi, '<p class="mz-takeaway"><strong>Takeaway</strong>');
  s = s.replace(/<p>\s*<strong>\s*往下讀\s*[：:]\s*<\/strong>\s*/g, '<p class="mz-next"><strong>往下讀</strong>');
  // 沒包捲動容器的表格補包一層，所有表格都用同一套手機排版
  s = s.replace(/(<div class="(?:table-wrap|tblwrap)">\s*)?(<table[\s>][\s\S]*?<\/table>)/gi, (m, wrap, t) => (wrap ? m : `<div class="table-wrap">${t}</div>`));
  // 表格格子依字數加 class：短字不換行、長文字給閱讀寬度（見 CSS）
  s = s.replace(/<(td|th)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi, (m, tag, attrs = "", inner) => {
    if (/<(table|br|ul|ol|p)\b/i.test(inner)) return m;
    const n = strip(inner).length;
    const cls = n <= 6 ? "mz-nw mz-xs" : n <= (tag.toLowerCase() === "th" ? 16 : 12) ? "mz-nw" : n >= 40 ? "mz-long" : n >= 16 ? "mz-mid" : "";
    if (!cls) return m;
    const a = /\sclass=["']/i.test(attrs) ? attrs.replace(/\sclass=(["'])/i, ` class=$1${cls} `) : `${attrs} class="${cls}"`;
    return `<${tag}${a}>${inner}</${tag}>`;
  });
  // 手機卡片：4 欄以上、沒有合併儲存格的表格，加上 mz-cards 與每格的 data-label（取自標題列），手機上一列一張卡片
  s = s.replace(/<table([^>]*)>([\s\S]*?)<\/table>/gi, (m, tattrs, body) => {
    if (/\b(colspan|rowspan)=/i.test(body)) return m;
    const rows = [...body.matchAll(/<tr([^>]*)>([\s\S]*?)<\/tr>/gi)];
    if (!rows.length) return m;
    const cellsOf = (r) => [...r.matchAll(/<(td|th)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi)];
    const head = cellsOf(rows[0][2]);
    if (head.length < 4 || head.some((c) => c[1].toLowerCase() !== "th")) return m;
    const labels = head.map((c) => esc(strip(c[3])));
    let first = true;
    body = body.replace(/<tr([^>]*)>([\s\S]*?)<\/tr>/gi, (rm, ra, rb) => {
      if (first) { first = false; return `<tr class="mz-head"${ra}>${rb}</tr>`; }
      let i = 0;
      rb = rb.replace(/<(td|th)(\s[^>]*)?>/gi, (cm, ct, ca = "") => `<${ct}${ca} data-label="${labels[i++] || ""}">`);
      return `<tr${ra}>${rb}</tr>`;
    });
    const ta = /\sclass=["']/i.test(tattrs) ? tattrs.replace(/\sclass=(["'])/i, " class=$1mz-cards ") : `${tattrs} class="mz-cards"`;
    return `<table${ta}>${body}</table>`;
  });
  // meta
  s = setMeta(s, "date", date);
  if (description) s = setMeta(s, "description", description);
  s = setMeta(s, "keywords", keywords);
  // 導覽頁分類：整個系列一起歸類，新文章不會漏掉（取代逐篇寫在 category-map.json）
  if (category) s = setMeta(s, "category", category);
  // 頁首小標：系列名稱一律取自 folders.json
  s = s.replace(/<p\s+class=["'][^"']*\bkicker\b[^"']*["'][^>]*>[\s\S]*?<\/p>/i, `<p class="eyebrow page-kicker">${NAME} · ${esc(seriesName)}</p>`);
  // 進度條以整篇 <article> 計算（共用腳本會找 id 以 panel- 開頭的元素）
  s = s.replace(/<article(\s[^>]*)?>/i, (m, a = "") => (/\sid=/.test(a) ? m : `<article id="panel-article"${a}>`));
  // 底稿的本機相對連結：依對照表改成網站連結，否則拿掉連結只留文字
  s = s.replace(/<a\s+([^>]*?)href=["']([^"']+)["']([^>]*)>([\s\S]*?)<\/a>/gi, (m, pre, href, post, inner) => {
    if (/^(https?:|mailto:|#)/i.test(href)) return m;
    if (Object.prototype.hasOwnProperty.call(HREFS, href) && HREFS[href]) return `<a ${pre}data-mz-target="${esc(HREFS[href])}" href="#"${post}>${inner}</a>`;
    notes.push(`拿掉本機連結 \`${href}\`（保留文字「${strip(inner)}」）`);
    return inner;
  });
  const i = s.search(/<\/style>/i);
  s = s.slice(0, i) + TYPE_CSS + CSS + DARK_CSS + PROGRESS_CSS + TAGS_CSS + s.slice(i);
  s = s.replace(/<\/head>/i, FONT_LINK + THEME_JS + PROGRESS_JS + TAGS_JS + "\n</head>");
  return s;
}

// ── 主流程 ──
const rows = [], problems = [], notes = [], rejected = {};
let changed = 0, failed = 0;
const touched = new Set();      // 這次寫入的文章 "系列/文章"
const prevHtml = {};            // 寫入前網站上的版本，用來判斷哪些連結是這次新接上的
let foldersChanged = false;

for (const series of ls(inboxDir)) {
  const sdir = path.join(inboxDir, series);
  if (!isDir(sdir)) continue;
  if (!SLUG_RE.test(series)) { failed++; problems.push(`### ✗ 系列 \`${series}\`\n\n- 資料夾名只能用小寫英文、數字和 \`-\``); continue; }
  for (const article of ls(sdir)) {
    const adir = path.join(sdir, article);
    if (!isDir(adir)) continue;
    const key = `${series}/${article}`;
    const sha = folderSha(adir);
    const dstDir = path.join(DST, series, article);
    const exists = fs.existsSync(path.join(dstDir, "index.html"));
    if (sources[key]?.sha256 === sha && sources[key]?.v === VERSION && exists) continue;

    const errs = [];
    if (!SLUG_RE.test(article)) errs.push("資料夾名只能用小寫英文、數字和 `-`");
    const fc = checkFiles(adir);
    errs.push(...fc.errors);
    const html = fs.existsSync(path.join(adir, "index.html")) ? fs.readFileSync(path.join(adir, "index.html"), "utf8") : "";
    const c = html ? check(html, adir) : { errors: [], warnings: [], title: "", used: new Set() };
    errs.push(...c.errors);
    if (errs.length) {
      failed++;
      rejected[key] = { sha256: sha, errors: errs };
      problems.push(`### ✗ \`${key}\`\n\n${errs.map((e) => `- ${e}`).join("\n")}${exists ? "\n\n網站上的舊版維持不動。" : ""}`);
      rows.push(`| ✗ | \`${key}\` | ${esc(c.title || "（無標題）")} | 未通過 |`);
      continue;
    }

    // 系列名稱：folders.json 為準；新系列取交件的 kicker 補進去
    const fkey = `${DST}/${series}`;
    if (!folders[fkey]) {
      folders[fkey] = c.kicker || series;
      foldersChanged = true;
      notes.push(`- 新系列 \`${series}\`：顯示名稱設為「${folders[fkey]}」（寫入 \`folders.json\`，要改名改那裡）`);
    }
    const seriesName = folders[fkey];
    if (c.kicker && c.kicker.replace(/\s/g, "") !== seriesName.replace(/\s/g, "")) notes.push(`- \`${key}\`：⚠️ 系列名稱寫成「${c.kicker}」，網站統一顯示「${seriesName}」。`);

    // 日期：meta date → 「寫於 YYYY-MM-DD」→ 收件日期；更新既有頁面時保留原日期
    const old = exists ? fs.readFileSync(path.join(dstDir, "index.html"), "utf8") : "";
    const written = metaOf(html, "date") || (html.match(/寫於\s*(\d{4}-\d{2}-\d{2})/) || [])[1];
    const date = (old && metaOf(old, "date")) || written || inboxDate(adir);
    const callout = (html.match(/<aside\s+class=["'][^"']*\bcallout\b[^"']*["'][^>]*>[\s\S]*?<p>([\s\S]*?)<\/p>/i) || [])[1];
    const description = metaOf(html, "description") || (callout ? strip(callout).slice(0, 120) : "");
    // 標籤去重時忽略大小寫、空格與連字號（交件寫「AI工程知識地圖」不會和系列名「AI 工程知識地圖」重複出現）
    const kw = [seriesName, ...(metaOf(html, "keywords") || "").split(/[,，]/).map((x) => x.trim())]
      .filter((x, i, a) => x && norm(x) !== norm(NAME) && a.findIndex((y) => norm(y) === norm(x)) === i);
    const anotes = [];
    let out = transform(html, { series, seriesName, date, description, keywords: kw.join(", "), notes: anotes, category: CATEGORY[key] || CATEGORY[series] });

    // 寫入：index.html 與 web/（移除收件匣已不存在的舊圖）
    // JPG／PNG 轉成 WebP（最寬 1600px、品質 88），WebP 原樣複製；文章裡的 web/xxx.jpg 改指向 web/xxx.webp
    fs.mkdirSync(path.join(dstDir, "web"), { recursive: true });
    const srcImgs = ls(path.join(adir, "web"));
    const outImgs = srcImgs.map(toWebpName);
    for (const n of ls(path.join(dstDir, "web"))) if (!outImgs.includes(n)) fs.rmSync(path.join(dstDir, "web", n));
    for (const n of srcImgs) {
      const o = await convertImageFile(path.join(adir, "web", n), path.join(dstDir, "web"), n);
      if (o !== n) out = out.split(`web/${n}`).join(`web/${o}`);
    }
    // 第一張圖（封面）立即載入，其餘延後載入；不抽任何圖（minBytes 設成無限大）
    out = (await extractInlineImages(out, { dir: "", urlBase: "", minBytes: Infinity, write: false })).html;
    for (const [i, o] of outImgs.entries()) if (outImgs.indexOf(o) !== i) anotes.push(`⚠️ \`web/${srcImgs[i]}\` 轉檔後和另一張圖同名（\`${o}\`），請改檔名`);
    prevHtml[key] = old;
    fs.writeFileSync(path.join(dstDir, "index.html"), out);
    touched.add(key);
    for (const n of srcImgs) if (!c.used.has(n)) anotes.push(`\`web/${n}\` 沒有被文章使用`);

    const formatOnly = sources[key]?.sha256 === sha;
    sources[key] = { sha256: sha, v: VERSION, synced: taipeiDay(new Date()) };
    changed++;
    const kind = !exists ? "新增" : formatOnly ? "格式重新套用" : "內容更新";
    rows.push(`| ✓ | \`${key}\` | ${esc(c.title)} | ${kind}（${date}） |`);
    for (const n of anotes) notes.push(`- \`${key}\`：${n}`);
    for (const w of c.warnings) notes.push(`- \`${key}\`：${w}`);
  }
}

// ── 重算整個網站的互連、系列導覽與系列目錄（新文章上線時，舊文章裡指向它的詞也會亮起來） ──
const published = [];   // { series, article, key, title, h1, date, description, order }
for (const series of ls(DST)) {
  if (series.startsWith("_") || !isDir(path.join(DST, series))) continue;
  for (const article of ls(path.join(DST, series))) {
    const f = path.join(DST, series, article, "index.html");
    if (!fs.existsSync(f)) continue;
    const h = fs.readFileSync(f, "utf8");
    published.push({
      series, article, key: `${series}/${article}`,
      title: strip((h.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || article),
      h1: strip((h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || ""),
      date: metaOf(h, "date") || "", description: metaOf(h, "description") || "",
      aliases: (metaOf(h, "aliases") || "").split(/[,，]/).map((x) => x.trim()).filter(Boolean),
      cover: ["00-cover.webp", "00-cover.jpg", "00-cover.png"].find((n) => fs.existsSync(path.join(DST, series, article, "web", n))) || null,
    });
  }
}
for (const p of published) if (p.cover) p.coverSize = await imageSize(path.join(DST, p.series, p.article, "web", p.cover));
const bySeries = {};
for (const p of published) (bySeries[p.series] ||= []).push(p);
for (const [s, list] of Object.entries(bySeries)) {
  const ord = ORDER[s] || [];
  const rank = (a) => (ord.includes(a.article) ? ord.indexOf(a.article) : 1e6);
  list.sort((a, b) => rank(a) - rank(b) || a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}
// wiki 詞 → 目標，任一種對上就接成連結（後面的優先）：
//   文章資料夾名（harness-engineering）→ 標題（title 與 h1）→ 文章自己的 <meta name="aliases"> → 對照表 aliases（Claude 維護）
// 不靠標題一字不差，所以文章改標題不會讓連結斷掉。
const termTarget = new Map();
for (const p of published) termTarget.set(norm(p.article), p.key);
for (const p of published) for (const t of [p.title, p.h1]) if (t) termTarget.set(norm(t), p.key);
for (const p of published) for (const t of p.aliases) termTarget.set(norm(t), p.key);
for (const [term, target] of Object.entries(ALIASES)) termTarget.set(norm(term), target);
// 目標 → 從某篇文章出發的相對網址；目標不存在（還沒上線）就回傳 null
function hrefFrom(fromKey, target) {
  if (!target) return null;
  const depth = fromKey ? 3 : 2; // 文章在 mosaic/系列/文章/，系列目錄在 mosaic/系列/
  const up = "../".repeat(depth);
  if (target.startsWith("/")) {
    const p = target.slice(1).replace(/\.html?$/i, "");
    return fs.existsSync(p + ".html") || fs.existsSync(path.join(p, "index.html")) ? up + p + (fs.existsSync(p + ".html") ? ".html" : "/") : null;
  }
  const [s, a] = target.split("/");
  const here = fromKey ? fromKey.split("/")[0] : null;
  if (a) return bySeries[s]?.some((x) => x.article === a) ? (s === here ? `../${a}/` : `${up}${DST}/${s}/${a}/`) : null;
  return bySeries[s] ? (s === here ? "../" : `${up}${DST}/${s}/`) : null;
}
const linkReport = { lit: new Set(), pending: new Map() };
for (const p of published) {
  const f = path.join(DST, p.series, p.article, "index.html");
  const before = fs.readFileSync(f, "utf8");
  // 先還原成未連結的狀態，再依目前網站重接（可重複執行，結果一致）
  let s = before.replace(/<a class="wiki" href="[^"]*">([\s\S]*?)<\/a>/g, '<span class="wiki">$1</span>');
  s = s.replace(/<span class="wiki">([\s\S]*?)<\/span>/g, (m, inner) => {
    const target = termTarget.get(norm(inner));
    if (target === p.key) return m;
    const href = hrefFrom(p.key, target);
    if (!href) { const k = strip(inner); linkReport.pending.set(k, (linkReport.pending.get(k) || 0) + 1); return m; }
    if (!(prevHtml[p.key] ?? before).includes(`href="${href}">${inner}</a>`)) linkReport.lit.add(`\`${p.key}\`：「${strip(inner)}」→ \`${href}\``);
    return `<a class="wiki" href="${href}">${inner}</a>`;
  });
  s = s.replace(/data-mz-target="([^"]*)" href="[^"]*"/g, (m, t) => `data-mz-target="${t}" href="${esc(hrefFrom(p.key, t.replace(/&amp;/g, "&")) || "#")}"`);
  // 系列導覽：上一篇／下一篇／系列目錄
  const list = bySeries[p.series], i = list.indexOf(p);
  const prev = list[i - 1], next = list[i + 1];
  const nav = `<nav class="mz-nav" aria-label="系列導覽">` +
    (prev ? `<a class="prev" href="../${prev.article}/"><small>← 上一篇</small>${esc(prev.title)}</a>` : "") +
    (next ? `<a class="next" href="../${next.article}/"><small>下一篇 →</small>${esc(next.title)}</a>` : "") +
    `<a class="home" href="../"><small>系列目錄</small>${esc(folders[`${DST}/${p.series}`] || p.series)}・共 ${list.length} 篇</a></nav>`;
  s = s.replace(/\s*<nav class="mz-nav"[\s\S]*?<\/nav>/, "");
  s = s.replace(/<\/article>/i, `${nav}\n</article>`);
  if (s !== before) { fs.writeFileSync(f, s); if (!touched.has(p.key)) rows.push(`| ✓ | \`${p.key}\` | ${esc(p.title)} | 連結或系列導覽更新 |`), changed++; }
}

// 系列目錄頁：mosaic/<系列>/index.html
for (const [s, list] of Object.entries(bySeries)) {
  const name = folders[`${DST}/${s}`] || s;
  // 日期用系列裡最新一篇的日期：目錄頁在側欄排在系列最上面，系列有新文章時也會浮到「最近的筆記」
  const latest = list.map((x) => x.date).filter(Boolean).sort().at(-1) || taipeiDay(new Date());
  const cards = list.map((p, i) => `<li class="mz-card"><a href="${p.article}/">` +
    (p.cover ? `<img src="${p.article}/web/${p.cover}" alt="" loading="lazy" decoding="async" width="${p.coverSize?.w || 1600}" height="${p.coverSize?.h || 893}">` : "") +
    `<span class="no">${String(i + 1).padStart(2, "0")}</span><b>${esc(p.title)}</b>` +
    (p.description ? `<span class="d">${esc(p.description)}</span>` : "") +
    (p.date ? `<span class="dt">寫於 ${p.date}</span>` : "") + `</a></li>`).join("\n");
  const page = `<!DOCTYPE html>
<html lang="zh-Hant-TW">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(name)}・系列目錄</title>
<meta name="description" content="${esc(name)}系列目錄，已上線 ${list.length} 篇">
<meta name="keywords" content="${esc(name)}">
<meta name="date" content="${latest}">${CATEGORY[s] ? `\n<meta name="category" content="${esc(CATEGORY[s])}">` : ""}
<style>
:root{--paper:#F3EFE4;--ink:#3D342C;--ink-soft:#4A3F35;--grid:#D8CDBA;--rule:#C4B8A4;--mustard:#C9A227;--dust:#5B7C99;--olive:#6B6B4E;--sand:#E4D9C5;--tip-bg:#EFE6D2;--q-bg:#E7E4D8}
*{box-sizing:border-box}html,body{margin:0;background:var(--paper);color:var(--ink)}
body{font-family:"Source Han Sans TC","Noto Sans TC","PingFang TC","Hiragino Sans CNS","Microsoft JhengHei","Heiti TC",sans-serif;font-size:17px;line-height:1.75;-webkit-font-smoothing:antialiased}
article{max-width:42rem;margin:0 auto;padding:1.75rem 1.2rem 4.5rem}
h1{margin:0 0 .4rem;font-size:clamp(1.55rem,4.6vw,2.05rem);line-height:1.35}
.meta{margin:0 0 1.6rem;color:var(--ink-soft);font-size:.82rem}
ol{list-style:none;margin:0;padding:0;display:grid;gap:1.1rem}
.mz-card a{display:block;color:inherit;text-decoration:none;border:1px solid var(--grid);border-radius:4px;background:var(--sand);overflow:hidden}
.mz-card a:hover{border-color:var(--dust)}
.mz-card img{display:block;width:100%;height:auto;border-bottom:1px solid var(--grid)}
.mz-card .no{display:block;padding:.8rem 1rem 0;color:var(--olive);font-size:.78rem;letter-spacing:.12em}
.mz-card b{display:block;padding:0 1rem;font-size:1.15rem;line-height:1.45}
.mz-card .d{display:block;padding:.35rem 1rem 0;color:var(--ink-soft);font-size:.92rem;line-height:1.6}
.mz-card .dt{display:block;padding:.35rem 1rem .85rem;color:var(--olive);font-size:.78rem}
@media (max-width:640px){body{font-size:16px}article{padding:1.2rem .9rem 3.5rem}}
${TYPE_CSS}${CSS}${DARK_CSS}</style>
${FONT_LINK}${THEME_JS}
</head>
<body>
<article>
<header>
<p class="eyebrow page-kicker">${NAME} · ${esc(name)}</p>
<h1>${esc(name)}</h1>
<p class="meta">系列目錄・已上線 ${list.length} 篇</p>
</header>
<ol>
${cards}
</ol>
</article>
</body>
</html>
`;
  const f = path.join(DST, s, "index.html");
  const before = fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "";
  if (page !== before) { fs.writeFileSync(f, page); rows.push(`| ✓ | \`${s}/\` | ${esc(name)}・系列目錄 | ${before ? "更新" : "新增"} |`); changed++; }
}

if (foldersChanged) fs.writeFileSync("folders.json", JSON.stringify(folders, null, 2) + "\n");
fs.writeFileSync(SOURCES, JSON.stringify(sources, null, 2) + "\n");
fs.writeFileSync(REJECTED, JSON.stringify(rejected, null, 2) + "\n");

const out = [`## ${NAME}收件匣報告`, ""];
if (!rows.length && !problems.length) out.push("收件匣沒有新的或變動的文章。");
else {
  out.push(`通過 ${touched.size} 篇，未通過 ${failed} 篇。`, "", "| | 文章 | 標題 | 結果 |", "|---|---|---|---|", ...rows);
  const urls = [...touched].map((k) => `- ${SITE}${DST}/${k}/`);
  if (urls.length) out.push("", "**合併後的網址**", "", ...urls);
  if (linkReport.lit.size) out.push("", "**這次接上的文章連結**", "", ...[...linkReport.lit].map((x) => `- ${x}`));
  if (linkReport.pending.size) out.push("", "**還沒對應的 wiki 詞**（對應的文章上線後會自動接上；別名請補進 `mosaic/_inbox/link-map.json`）", "", [...linkReport.pending.keys()].map((k) => `「${k}」`).join("、"));
  if (notes.length) out.push("", "**提醒**", "", ...notes);
  if (problems.length) out.push("", "## 未通過的文章", "", "請 Grok Bot 依收件匣 `mosaic/README.md` 修正後重新推送；通過的文章不受影響。", "", problems.join("\n\n"));
}
fs.writeFileSync(reportPath, out.join("\n") + "\n");
console.log(out.join("\n"));
process.exit(failed ? 1 : 0);
