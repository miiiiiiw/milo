#!/usr/bin/env node
// 激盪洞見收件匣同步：把收件匣 insights/<slug>/ 的 index.html 與 web/ 配圖檢查、套上 milo 規範後，
// 攤平成手工頁的格式放進 milo 現有資料夾：<資料夾>/<slug>.html，圖放 <資料夾>/img/<slug>-<圖檔名>。
// 放哪個資料夾由 Claude 判斷，寫在 _insights/dest-map.json；沒寫的先放 tech（技術筆記）。
// 由 mosaic/_inbox/sync.mjs 改寫：沒有系列層、沒有文章互連，多了「攤平」「分資料夾」「拿掉工作欄位」。
// 用法：node _insights/sync.mjs <收件匣的 insights 資料夾> <報告輸出.md>
//   收件匣資料夾須在 git 工作區內（用 git log 取收件日期）。
// 結束碼：0＝全部通過（或沒有變更）；1＝有洞見未通過；2＝參數或執行錯誤。
// 只在 milo repo 根目錄執行。只會寫入 dest-map 允許的資料夾（同步上架過的頁面與其圖片）與 _insights/。
// 共用的 scripts/page-enhance.mjs 只讀不改。

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import sharp from "sharp";
import { FONT_LINK, TYPE_CSS, PROGRESS_CSS, PROGRESS_JS, TAGS_CSS, PAPER, gridBg, lightOnly, lightVars } from "../scripts/page-enhance.mjs";

const [inboxDir, reportPath] = process.argv.slice(2);
if (!inboxDir || !reportPath) { console.error("用法：node _insights/sync.mjs <收件匣的 insights 資料夾> <報告.md>"); process.exit(2); }

const BOX = "_insights";
const SOURCES = `${BOX}/sources.json`;
const REJECTED = `${BOX}/rejected.json`;
const DESTMAP = `${BOX}/dest-map.json`;
const NAME = "激盪洞見";
const ALLOWED = ["tech", "product", "family"];   // 可以放洞見的資料夾（reading／watching／mosaic 有自己的同步，不放）
const DEFAULT_DEST = "tech";                      // 對照表沒寫時先放技術筆記（2026-12-01 與使用者確認）
const PRIVATE_META = ["status", "claude_action", "source"]; // Mike、Grok、Claude 之間的工作欄位，不上公開網站
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+){0,7}$/;
const IMG_RE = /^[a-z0-9]+(-[a-z0-9]+)*\.(jpe?g|png|webp)$/;
const MAX_IMG = 800 * 1024;
const MAX_HTML = 1024 * 1024;
const SITE = "https://miiiiiiw.github.io/milo/";

// 轉換版本：改了 transform 就 +1，所有已上線的洞見下次執行會重新套用
const VERSION = 7;

const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const sources = readJSON(SOURCES, {});
const destMap = readJSON(DESTMAP, {});
const folders = readJSON("folders.json", {});

const taipeiDay = (d) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" }).format(d);
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const strip = (s) => s.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
const norm = (s) => strip(s).toLowerCase().replace(/[\s\-_]+/g, "");
const metaOf = (html, name) => {
  const m = html.match(new RegExp(`<meta\\s+name=["']${name}["']\\s+content=["']([^"']*)["'][^>]*>`, "i"));
  return m ? m[1].trim() : null;
};
const dropMeta = (html, name) => html.replace(new RegExp(`[ \\t]*<meta\\s+name=["']${name}["'][^>]*>[ \\t]*\\n?`, "gi"), "");
const setMeta = (html, name, value) => dropMeta(html, name).replace(/<\/title>/i, `</title>\n<meta name="${name}" content="${esc(value)}">`);
const inboxDate = (dir) => {
  try {
    const iso = execFileSync("git", ["-C", dir, "log", "-1", "--format=%cI", "--", "."], { encoding: "utf8" }).trim();
    if (iso) return taipeiDay(new Date(iso));
  } catch {}
  return taipeiDay(new Date());
};
const ls = (d) => (fs.existsSync(d) ? fs.readdirSync(d).filter((n) => !n.startsWith(".")).sort() : []);
const isDir = (p) => fs.existsSync(p) && fs.statSync(p).isDirectory();
const KICKER_RE = /<(p|div)\s+class=["'][^"']*\bkicker\b[^"']*["'][^>]*>([\s\S]*?)<\/\1>/i;

// ── 樣式：頁首小標、距頂（桌機 56px／手機 32px）、暗色模式 ──
const CSS =
  "\n/* ── milo：激盪洞見收件匣同步自動加入，請勿手改 ── */\n" +
  // 距頂：最外層容器（main 或 article）負責 56／32px，裡面的 header 不再多留
  "body>main,body>article{padding-top:56px!important}main>article{padding-top:0!important;margin-top:0!important}\n" +
  "header:has(>.page-kicker){padding-top:0!important;margin-top:0!important}\n" +
  "@media (max-width:560px){body>main,body>article{padding-top:32px!important}}\n" +
  // milo 規範：頁面不能橫向捲動。長網址、長的行內程式碼在手機上自動斷行
  ":where(p,li,td,th,figcaption,footer) code,:where(p,li) a{overflow-wrap:anywhere}\n" +
  // 中文用 text-wrap:pretty／balance 時，iOS Safari 會刻意把行長拉平均，行尾空一大截。一律用一般換行
  "p,li,td,th,figcaption,dd,blockquote,h2,h3,h4,.tldr,.card,.note{text-wrap-style:auto!important}\n" +
  // 手機上的表格：每一列變成一張卡片，第一格當標題，其餘格前面加上欄名（欄名由同步時寫進 data-label）
  "@media (max-width:560px){" +
  "table.ins-stack,table.ins-stack tbody{display:block;width:100%;min-width:0!important;background:none!important;border-radius:0!important;overflow:visible!important}" +
  "table.ins-stack tr.ins-head{display:none}" +
  "table.ins-stack tr{display:block;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px 14px;margin:0 0 12px}" +
  "table.ins-stack td,table.ins-stack th{display:block;border:0!important;padding:3px 0!important;text-align:left!important;white-space:normal!important;background:none!important}" +
  "table.ins-stack tr>:first-child{font-weight:700;padding-bottom:6px!important;margin-bottom:4px;border-bottom:1px solid var(--line)!important}" +
  "table.ins-stack tr>:only-child{border-bottom:0!important;margin:0;padding-bottom:3px!important}" +
  "table.ins-stack [data-label]{display:grid;grid-template-columns:7.5em 1fr;gap:10px}" +
  "table.ins-stack [data-label]::before{content:attr(data-label);color:var(--mute);font-weight:400}" +
  ".tblwrap:has(>table.ins-stack){overflow:visible}" +
  "}\n" +
  "/* milo 頁首小標規範（見 README「頁首小標」），請勿個別調整 */\n" +
  // 系列：標題下方的「系列：名稱（2/3）」與文末的系列目錄
  ".ins-series{font-size:14px;line-height:24px;color:var(--mute,#7A7066);margin:12px 0 0}.ins-series b{color:var(--acc,#B5532E);font-weight:600}\n" +
  ".ins-series-nav{margin:48px 0 8px;padding:16px 20px;border:1px solid var(--line,#E2D9CA);border-radius:12px;background:var(--card,#fff)}" +
  ".ins-series-nav>p{margin:0;font-size:14px;line-height:24px;color:var(--mute,#7A7066)}.ins-series-nav>p b{color:var(--ink,#2A2522)}" +
  ".ins-series-nav ol{margin:8px 0 0;padding-left:1.4em}.ins-series-nav li{margin:4px 0;line-height:28px}" +
  ".ins-series-nav a{color:var(--acc,#B5532E)}.ins-series-nav li[aria-current]{font-weight:700;color:var(--ink,#2A2522)}\n" +
  ".page-kicker{font-family:ui-monospace, monospace;font-size:12px;line-height:1.4;font-weight:500;letter-spacing:.14em;text-transform:uppercase;margin:0 0 12px;color:var(--mute,#7A7066)}\n";

// 字型與字級：直接沿用原文學習／影片學習的 TYPE_CSS（2026-12-19 與使用者確認），
// 再補洞見範本特有的地方：標題與引文原本用襯線字、表格與參考文獻用 em 縮放，一律改回規範的字型與字級
const INS_TYPE_CSS =
  "/* ── 激盪洞見：補齊 milo 字型規範（收件匣同步自動加入，請勿手改） ── */\n" +
  "h1,h2,h3,h4,blockquote,blockquote p,.meta,.sub,.tldr,figcaption{font-family:inherit}\n" +
  ".sub{font-size:16px;line-height:28px;font-weight:400}\n" +
  "table{font-size:14px;line-height:22px}\n" +
  "ol.refs,.refs{font-size:14px;line-height:24px}\n" +
  "blockquote p:last-child{font-size:14px;line-height:24px}\n";

// 淺色紙張與方格線（2026-12-21）：與原文學習、影片學習共用 scripts/page-enhance.mjs 的 PAPER 色碼。
// 頁面外圍是方格紙，正文 article 是一張淺灰紙；只在淺色時套用，暗色模式不受影響。
const LIGHT_CSS =
  "\n/* ── milo 淺色模式紙張與方格線（激盪洞見收件匣同步自動加入，請勿手改） ── */\n" +
  lightVars(`--bg:${PAPER.desk};--card:${PAPER.page};--tint:#f2f1ed;--th:#efeee9;--line:#e2e0da`) +
  lightOnly(`
body{${gridBg(PAPER.grid)}}
article{background-color:var(--card);${gridBg(PAPER.gridIn)}}
figure img{background:var(--card)}
`);
// 暗色配色：取自 milo 導覽頁的暗色變數，對應洞見範本（insights/_template）的 CSS 變數。
// 範本以外寫死的顏色，報告會列出「⚠️ 暗色模式可能未涵蓋」，在 DARK_EXTRA 補（選擇器 → 暗色樣式）。
const DARK_VARS = "--bg:#16150f;--card:#1f1d17;--ink:#ece6d8;--mute:#b3aa9a;--line:#3a362b;--acc:#d9b443;--acc2:#b8963a;--good:#9cbf86;--warn:#e39274;--tint:#2a2617;--th:#2c2921;--code-bg:#1e1c16;--code-ink:#ece6d8";
const DARK_EXTRA = [
  ["th", "background:var(--th)"],
  [".tldr", "background:var(--tint)"],
  ["pre", "background:var(--code-bg);color:var(--code-ink)"],
  ["figure img,.thumb img,article img", "filter:brightness(.88)"],
];
// 已由 DARK_EXTRA 處理、或在暗色下本來就看得清楚的寫死顏色（白字、深色底、燈箱遮罩）
const DARK_OK = new Set(["#fff", "#ffffff", "#eee", "#eeeeee", "#2f2b26", "#f3eadb", "#f5ecd8", "#f2e9d7"]);
const lum = (hex) => {
  let h = hex.slice(1); if (h.length <= 4) h = [...h.slice(0, 3)].map((c) => c + c).join("");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const darkBlock =(sel) => `${sel}{${DARK_VARS}}` + DARK_EXTRA.map(([s, r]) => s.split(",").map((x) => `${sel} ${x.trim()}`).join(",") + `{${r}}`).join("");
const DARK_CSS =
  "\n/* ── milo 暗色模式（激盪洞見收件匣同步自動加入，請勿手改） ── */\n:root{color-scheme:light}\n" +
  `@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){color-scheme:dark}${darkBlock(':root:not([data-theme="light"])')}}\n` +
  `:root[data-theme="dark"]{color-scheme:dark}${darkBlock(':root[data-theme="dark"]')}\n`;
const THEME_JS =
  '<script>/* milo 暗色模式：跟隨導覽頁的明暗切換 */(function(){var r=document.documentElement;function a(){try{var t=JSON.parse(localStorage.getItem("cab:theme"));if(t==="dark"||t==="light")r.dataset.theme=t;else delete r.dataset.theme}catch(e){}}a();addEventListener("storage",function(e){if(e.key==="cab:theme")a()})})();</script>';
// 標籤：外觀沿用共用的 TAGS_CSS；放在頁首（h1 所在的 header）最後面，副標題之後
const TAGS_JS =
  '<script>/* milo 文章標籤（激盪洞見版） */(function(){function go(){' +
  'var m=document.querySelector(\'meta[name="keywords"]\');if(!m||document.querySelector(".milo-tags"))return;' +
  'var tags=m.content.split(/[,，]/).map(function(s){return s.trim()}).filter(Boolean);if(!tags.length)return;' +
  'var nav=document.createElement("nav");nav.className="milo-tags";nav.setAttribute("aria-label","標籤");' +
  'function host(){try{var p=window.parent;if(p!==window&&p.location.origin===location.origin&&p.document.getElementById("q"))return p}catch(e){}return null}' +
  'tags.forEach(function(t){var a=document.createElement("a");a.href="' + SITE + '?q="+encodeURIComponent(t);a.textContent=t;' +
  'a.addEventListener("click",function(e){var p=host();if(p){e.preventDefault();p.postMessage({milo:"tag",q:t},location.origin)}});nav.appendChild(a)});' +
  'var h=document.querySelector("h1");if(!h)return;var hd=h.closest("header");if(hd)hd.appendChild(nav);else h.parentNode.insertBefore(nav,h.nextSibling)}' +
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
  const arts = (t.match(/<article[\s>]/gi) || []).length;
  if (arts > 1) errors.push("只能有一個 `<article>`");
  if (!arts && !/<main[\s>]/i.test(t)) errors.push("正文要用一個 `<article>`（或 `<main>`）包住");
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
  for (const [, href] of t.matchAll(/<a[^>]*\shref=["'](web\/[^"']+)["']/gi)) {
    if (!fs.existsSync(path.join(dir, href))) errors.push(`連結 \`${href}\` 指到不存在的檔案`);
    used.add(href.slice(4));
  }
  if (/\s(?:poster|background)=["']/i.test(t)) errors.push("不允許 `poster`／`background` 屬性");
  if (/url\(\s*["']?(?!data:|#)[^)"']+/i.test(t)) errors.push("CSS 的 `url()` 只能用 data: URI 或 `#id`");
  const kicker = strip((t.match(KICKER_RE) || [])[2] || "");
  if (!kicker) warnings.push("找不到主題小標（`<p class=\"kicker\">`），頁首小標只會顯示資料夾名稱");
  // 暗色涵蓋：:root 以外寫死的顏色
  const style = (t.match(/<style[^>]*>([\s\S]*?)<\/style>/i) || [])[1] || "";
  const hard = new Set();
  // 只抓暗色下會出問題的：淺色底（背景變亮一塊）與深色字（字看不見）。深色底白字這類本來就看得清楚，不提醒。
  for (const rule of style.replace(/:root\s*\{[^}]*\}/g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const decl of rule[2].split(";")) {
      const [prop, ...v] = decl.split(":"); if (!v.length) continue;
      const p = prop.trim().toLowerCase();
      for (const [hex] of v.join(":").matchAll(/#[0-9a-f]{3,8}\b/gi)) {
        if (DARK_OK.has(hex.toLowerCase())) continue;
        const l = lum(hex);
        if ((p.startsWith("background") && l > 0.6) || ((p === "color" || p.startsWith("border")) && l < 0.3)) hard.add(`\`${hex}\`（${rule[1].trim().slice(0, 40)}）`);
      }
    }
  }
  if (hard.size) warnings.push(`⚠️ 暗色模式可能未涵蓋：寫死的顏色 ${[...hard].slice(0, 6).join("、")}${hard.size > 6 ? " 等" : ""}`);
  return { errors, warnings, title, h1, kicker, used };
}

function checkFiles(dir) {
  const errors = [];
  for (const n of ls(dir)) {
    if (n === "index.html") continue;
    if (n === "web" && isDir(path.join(dir, n))) continue;
    errors.push(`多了不該有的檔案 \`${n}\`（一則洞見只能有 \`index.html\` 和 \`web/\`）`);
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
  return errors;
}

// 內容指紋：拿掉工作欄位（status 從 inbox 改成 done 不算內容更新）
const publicHtml = (html) => PRIVATE_META.reduce((s, m) => dropMeta(s, m), html);
function folderSha(dir) {
  const h = crypto.createHash("sha256");
  const f = path.join(dir, "index.html");
  if (fs.existsSync(f)) { h.update("index.html\0"); h.update(publicHtml(fs.readFileSync(f, "utf8"))); h.update("\0"); }
  for (const n of ls(path.join(dir, "web"))) { const p = path.join(dir, "web", n); if (!isDir(p)) { h.update(`web/${n}\0`); h.update(fs.readFileSync(p)); h.update("\0"); } }
  return h.digest("hex");
}

// ── 轉換 ──
function transform(html, { slug, folderName, topic, date, description, keywords, destOf, series, imgs }) {
  let s = publicHtml(html);
  // 圖片捲到才載入：燈箱裡的大圖平常是藏起來的，沒有 lazy 會在一打開頁面就全部下載，和眼前的圖搶頻寬
  s = s.replace(/<img\b(?![^>]*\sloading=)/gi, '<img loading="lazy" decoding="async"');
  // 第一張圖（通常是封面）立刻載入並優先下載
  s = s.replace(/<img loading="lazy" decoding="async"/i, '<img loading="eager" fetchpriority="high" decoding="async"');
  // 洞見互連：收件匣的 ../<slug>/ 或 ../<slug>/index.html → milo 的 ../<資料夾>/<slug>.html（頁面都在第一層資料夾）
  s = s.replace(/(\shref=["'])\.\.\/([a-z0-9-]+)\/(?:index\.html)?(#[^"']*)?(["'])/gi, (m, a, t, h = "", b) => `${a}../${destOf(t)}/${t}.html${h}${b}`);
  s = setMeta(s, "date", date);
  if (description) s = setMeta(s, "description", description);
  s = setMeta(s, "keywords", keywords);
  s = setMeta(s, "origin", "grokbot-insights"); // 標記：這頁由收件匣同步上架，不要手改
  // 頁首小標：「資料夾中文名 · 主題」
  const kick = `<p class="eyebrow page-kicker">${esc(folderName)}${topic ? ` · ${esc(topic)}` : ""}</p>`;
  if (KICKER_RE.test(s)) s = s.replace(KICKER_RE, kick);
  else s = s.replace(/<h1[\s>]/i, (m) => `${kick}\n${m}`);
  // 攤平：web/xx.jpg → img/<slug>-xx.jpg
  // 檔名依轉檔結果（多半變成 .webp）；<img> 補上寬高，下載過程中版面不跳動
  s = s.replace(/(\s(?:src|href)=["'])web\/([^"']+)(["'])/gi, (m, a, n, b) => `${a}img/${imgs[n]?.file || `${slug}-${n}`}${b}`);
  s = s.replace(/<img\b[^>]*>/gi, (tag) => {
    const src = (tag.match(/\ssrc=["']img\/([^"']+)["']/i) || [])[1];
    const im = src && Object.values(imgs).find((x) => x.file === src);
    return im && !/\swidth=/i.test(tag) ? tag.replace(/^<img\b/i, `<img width="${im.w}" height="${im.h}"`) : tag;
  });
  // 表格：寫入欄名，讓手機版能排成卡片（只加屬性，內容不動）
  s = s.replace(/<table(\s[^>]*)?>([\s\S]*?)<\/table>/gi, (m, a = "", body) => {
    const trs = [...body.matchAll(/<tr[^>]*>[\s\S]*?<\/tr>/gi)].map((x) => x[0]);
    const head = trs.find((tr) => /<th[\s>]/i.test(tr) && !/<td[\s>]/i.test(tr));
    if (!head) return m;
    const labels = [];
    for (const [, attrs, inner] of head.matchAll(/<th([^>]*)>([\s\S]*?)<\/th>/gi)) {
      const span = +((attrs.match(/colspan=["']?(\d+)/i) || [])[1] || 1);
      for (let k = 0; k < span; k++) labels.push(strip(inner));
    }
    const body2 = body.replace(/<tr([^>]*)>([\s\S]*?)<\/tr>/gi, (row, ra, cells) => {
      if (row === head) return `<tr class="ins-head"${ra}>${cells}</tr>`;
      let col = 0;
      const out = cells.replace(/<(td|th)([^>]*)>/gi, (c, tag, ca) => {
        const span = +((ca.match(/colspan=["']?(\d+)/i) || [])[1] || 1);
        const lab = col > 0 && span === 1 ? labels[col] : "";
        col += span;
        return lab && !/data-label=/i.test(ca) ? `<${tag}${ca} data-label="${esc(lab)}">` : c;
      });
      return `<tr${ra}>${out}</tr>`;
    });
    const cls = /class=["']/i.test(a) ? a.replace(/class=(["'])/i, 'class=$1ins-stack ') : `${a} class="ins-stack"`;
    return `<table${cls}>${body2}</table>`;
  });
  // 系列：標題所在的 header 尾端加「系列：名稱（n/N）」，正文最後加系列目錄
  if (series) {
    const { name, members } = series;
    const i = members.findIndex((m) => m.slug === slug);
    const line = `<p class="ins-series">系列：<b>${esc(name)}</b>（${i + 1}/${members.length}）</p>`;
    const h1 = s.search(/<h1[\s>]/i);
    const hEnd = s.slice(h1).search(/<\/header>/i);
    if (h1 >= 0 && hEnd >= 0) s = s.slice(0, h1 + hEnd) + line + "\n" + s.slice(h1 + hEnd);
    else s = s.replace(/<\/h1>/i, (m) => `${m}\n${line}`);
    const items = members.map((m) => m.slug === slug
      ? `<li aria-current="page">${esc(m.title)}</li>`
      : `<li><a href="../${m.dest}/${m.slug}.html">${esc(m.title)}</a></li>`).join("");
    const nav = `<nav class="ins-series-nav" aria-label="系列目錄"><p>這篇是 <b>${esc(name)}</b> 系列的第 ${i + 1} 篇，共 ${members.length} 篇</p><ol>${items}</ol></nav>\n`;
    const end = s.lastIndexOf("</article>") >= 0 ? s.lastIndexOf("</article>") : s.lastIndexOf("</main>");
    if (end >= 0) s = s.slice(0, end) + nav + s.slice(end);
  }
  // 進度條以整篇正文計算（共用腳本會找 id 以 panel- 開頭的元素）
  s = s.replace(/<article(\s[^>]*)?>/i, (m, a = "") => (/\sid=/.test(a) ? m : `<article id="panel-article"${a}>`));
  const i = s.search(/<\/style>/i);
  s = s.slice(0, i) + CSS + TYPE_CSS + INS_TYPE_CSS + LIGHT_CSS + DARK_CSS + PROGRESS_CSS + TAGS_CSS + s.slice(i);
  s = s.replace(/<\/head>/i, FONT_LINK + THEME_JS + PROGRESS_JS + TAGS_JS + "\n</head>");
  return s;
}

// 每則洞見會放在哪個資料夾（已上線的鎖在原位置）
const destOf = (t) => { const d = sources[t]?.dest || destMap[t] || DEFAULT_DEST; return ALLOWED.includes(d) ? d : DEFAULT_DEST; };

// ── 系列：Grok 交件寫 <meta name="series"> 與 <meta name="series-order">，同名的洞見組成一個系列 ──
// 只收已上線、或這次會通過檢查的洞見，避免目錄連到不存在的頁面
const seriesOf = {};
for (const t of ls(inboxDir)) {
  const d = path.join(inboxDir, t), f = path.join(d, "index.html");
  if (!isDir(d) || t.startsWith("_") || !fs.existsSync(f)) continue;
  const h = fs.readFileSync(f, "utf8");
  const name = (metaOf(h, "series") || "").trim();
  if (!name) continue;
  if (!sources[t] && (check(h, d).errors.length || checkFiles(d).length || !SLUG_RE.test(t))) continue;
  const order = parseFloat(metaOf(h, "series-order"));
  const title = strip((h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || t);
  (seriesOf[name] ||= []).push({ slug: t, title, order: isNaN(order) ? 999 : order, dest: destOf(t) });
}
const seriesFor = {};
for (const [name, members] of Object.entries(seriesOf)) {
  members.sort((a, b) => a.order - b.order || a.slug.localeCompare(b.slug));
  for (const m of members) seriesFor[m.slug] = { name, members };
}
// 系列內容（名稱、順序、各篇標題）變了，同系列的每一篇都要重新產生目錄
const seriesSig = (t) => { const x = seriesFor[t]; return x ? crypto.createHash("sha256").update(x.name + "\0" + x.members.map((m) => `${m.slug}:${m.dest}:${m.title}`).join("\0")).digest("hex").slice(0, 16) : ""; };

// ── 主流程 ──
const rows = [], problems = [], notes = [], actions = [], rejected = {}, urls = [];
let changed = 0, failed = 0;
let mapChanged = false;

for (const slug of ls(inboxDir)) {
  const dir = path.join(inboxDir, slug);
  if (!isDir(dir) || slug.startsWith("_")) continue; // _template 不是洞見
  const sha = folderSha(dir);
  const prev = sources[slug];

  // 放哪個資料夾：已上線的鎖在原位置（換資料夾會讓分享出去的網址失效）
  let dest = prev?.dest || destMap[slug] || DEFAULT_DEST;
  const unmapped = !prev && !destMap[slug];
  if (!ALLOWED.includes(dest)) { notes.push(`- \`${slug}\`：⚠️ 對照表寫的資料夾 \`${dest}\` 不在允許清單（${ALLOWED.join("、")}），先放 \`${DEFAULT_DEST}\``); dest = DEFAULT_DEST; }
  if (prev && destMap[slug] && destMap[slug] !== prev.dest) notes.push(`- \`${slug}\`：⚠️ 對照表改成 \`${destMap[slug]}\`，但已上線在 \`${prev.dest}\`，不自動搬移（網址會失效）。真的要搬請手動處理。`);
  const page = path.join(dest, `${slug}.html`);
  const exists = fs.existsSync(page);
  const sig = seriesSig(slug);
  if (prev?.sha256 === sha && prev?.v === VERSION && (prev?.series || "") === sig && exists) continue;

  const errs = [];
  if (!SLUG_RE.test(slug)) errs.push("資料夾名只能用小寫英文、數字和 `-`");
  errs.push(...checkFiles(dir));
  // 不覆蓋手工頁：目標位置已有檔案、但不是這個同步上架的
  if (exists && !prev) errs.push(`\`${page}\` 已經有一個手工頁面，不覆蓋。請 Grok Bot 換一個 slug，或由 Claude 在 \`dest-map.json\` 改放別的資料夾`);
  const html = fs.existsSync(path.join(dir, "index.html")) ? fs.readFileSync(path.join(dir, "index.html"), "utf8") : "";
  const c = html ? check(html, dir) : { errors: [], warnings: [], title: "", used: new Set() };
  errs.push(...c.errors);
  if (errs.length) {
    failed++;
    rejected[slug] = { sha256: sha, errors: errs };
    problems.push(`### ✗ \`${slug}\`\n\n${errs.map((e) => `- ${e}`).join("\n")}${exists && prev ? "\n\n網站上的舊版維持不動。" : ""}`);
    rows.push(`| ✗ | \`${slug}\` | ${esc(c.title || "（無標題）")} | — | 未通過 |`);
    continue;
  }

  if (unmapped) {
    destMap[slug] = dest; mapChanged = true;
    notes.push(`- \`${slug}\`：⚠️ 尚未分類，先放 \`${dest}\`（已寫入 \`_insights/dest-map.json\`）。要改放其他資料夾，請在合併前改對照表。`);
  }
  const folderName = folders[dest] || dest;
  // 主題：交件的 kicker，去掉尾巴的日期
  const topic = (c.kicker || "").replace(/\s*[·・|｜\-—]\s*\d{4}-\d{2}-\d{2}\s*$/, "").replace(/^\s*\d{4}-\d{2}-\d{2}\s*[·・|｜\-—]\s*/, "").trim();
  // 日期：meta date →「寫於 YYYY-MM-DD」→ 收件日期；更新既有頁面時保留原日期
  const old = exists ? fs.readFileSync(page, "utf8") : "";
  const written = metaOf(html, "date") || (html.match(/寫於\s*(\d{4}-\d{2}-\d{2})/) || [])[1];
  const date = (old && metaOf(old, "date")) || written || inboxDate(dir);
  const tldr = (html.match(/<div\s+class=["'][^"']*\btldr\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i) || [])[1];
  const description = metaOf(html, "description") || (tldr ? strip(tldr).slice(0, 120) : "");
  const kw = [...(metaOf(html, "keywords") || "").split(/[,，]/), seriesFor[slug]?.name || ""].map((x) => x.trim())
    .filter((x, i, a) => x && a.findIndex((y) => norm(y) === norm(x)) === i);
  // 圖片：jpg／png 轉成 WebP（最寬 1600px，和原文學習同一套做法）；轉完反而變大就保留原檔。頁面沒用到的圖不上傳
  const srcImgs = ls(path.join(dir, "web"));
  const keep = srcImgs.filter((n) => c.used.has(n));
  const imgs = {};
  let before = 0, after = 0;
  for (const n of keep) {
    const src = path.join(dir, "web", n);
    const orig = fs.readFileSync(src);
    const base = n.replace(/\.[a-z]+$/i, "");
    let buf = orig, file = `${slug}-${n}`;
    if (/\.(jpe?g|png)$/i.test(n)) {
      const webp = await sharp(orig).rotate().resize({ width: 1600, withoutEnlargement: true }).webp({ quality: /\.png$/i.test(n) ? 90 : 80 }).toBuffer();
      if (webp.length < orig.length) { buf = webp; file = `${slug}-${base}.webp`; }
    }
    const meta = await sharp(buf).metadata();
    imgs[n] = { file, buf, w: meta.width, h: meta.height };
    before += orig.length; after += buf.length;
  }
  const out = transform(html, { slug, folderName, topic, date, description, keywords: kw.join(", "), destOf, series: seriesFor[slug], imgs });
  for (const [, t] of html.matchAll(/\shref=["']\.\.\/([a-z0-9-]+)\//gi)) if (!isDir(path.join(inboxDir, t))) notes.push(`- \`${slug}\`：⚠️ 連到 \`../${t}/\`，但收件匣沒有這則洞見，連結會失效`);

  // 寫入：<資料夾>/<slug>.html 與 <資料夾>/img/<slug>-*（移除收件匣已不存在的舊圖）
  const imgDir = path.join(dest, "img");
  fs.mkdirSync(imgDir, { recursive: true });
  const files = Object.values(imgs).map((x) => x.file);
  // 移除上一版留下、這次不再使用的圖（舊紀錄 images 是收件匣檔名，files 是網站檔名）
  const prevFiles = prev?.files || (prev?.images || []).map((n) => `${slug}-${n}`);
  for (const f of prevFiles) if (!files.includes(f)) { const p = path.join(imgDir, f); if (fs.existsSync(p)) fs.rmSync(p); }
  for (const x of Object.values(imgs)) fs.writeFileSync(path.join(imgDir, x.file), x.buf);
  if (after < before) notes.push(`- \`${slug}\`：圖片 ${(before / 1024).toFixed(0)} KB → ${(after / 1024).toFixed(0)} KB`);
  fs.writeFileSync(page, out);
  for (const n of srcImgs) if (!c.used.has(n)) notes.push(`- \`${slug}\`：\`web/${n}\` 沒有被頁面使用，不上傳`);

  const formatOnly = prev?.sha256 === sha;
  sources[slug] = { dest, sha256: sha, v: VERSION, ...(sig ? { series: sig } : {}), files, synced: taipeiDay(new Date()) };
  changed++;
  const kind = !exists ? "新增" : !formatOnly ? "內容更新" : prev?.v === VERSION ? "系列目錄更新" : "格式重新套用";
  rows.push(`| ✓ | \`${slug}\` | ${esc(c.title)} | ${esc(folderName)}（\`${dest}/\`） | ${kind}（${date}） |`);
  urls.push(`- ${SITE}${dest}/${slug}`);
  for (const w of c.warnings) notes.push(`- \`${slug}\`：${w}`);
  const act = metaOf(html, "claude_action");
  if (act && kind !== "格式重新套用" && kind !== "系列目錄更新") actions.push(`- \`${slug}\`：${act}`);
}

if (mapChanged) {
  const sorted = Object.fromEntries(Object.entries(destMap).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(DESTMAP, JSON.stringify(sorted, null, 2) + "\n");
}
fs.writeFileSync(SOURCES, JSON.stringify(sources, null, 2) + "\n");
fs.writeFileSync(REJECTED, JSON.stringify(rejected, null, 2) + "\n");

const report = [`## ${NAME}收件匣報告`, ""];
if (!rows.length && !problems.length) report.push("收件匣沒有新的或變動的洞見。");
else {
  report.push(`通過 ${changed} 則，未通過 ${failed} 則。`, "", "| | 洞見 | 標題 | 放在 | 結果 |", "|---|---|---|---|---|", ...rows);
  if (urls.length) report.push("", "**合併後的網址**", "", ...urls);
  if (actions.length) report.push("", "**交件附帶的 claude_action**（不會出現在網頁上；合併只代表上線，要不要做請另外告訴 Claude）", "", ...actions);
  if (notes.length) report.push("", "**提醒**", "", ...notes);
  if (problems.length) report.push("", "## 未通過的洞見", "", "請 Grok Bot 依收件匣 `insights/README.md` 修正後重新推送；通過的洞見不受影響。", "", problems.join("\n\n"));
}
fs.writeFileSync(reportPath, report.join("\n") + "\n");
console.log(report.join("\n"));
process.exit(failed ? 1 : 0);
