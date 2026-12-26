#!/usr/bin/env node
// 原文學習收件匣同步：把收件匣 milo/reading/ 的 HTML 檢查、套上 milo 規範後放進 reading/。
// 用法：node reading/_inbox/sync.mjs <收件匣資料夾> <報告輸出.md>
//   收件匣資料夾須在 git 工作區內（用 git log 取每個檔案的收件日期）。
// 結束碼：0＝全部通過（或沒有變更）；1＝有檔案未通過；2＝參數或執行錯誤。
// 只在 milo repo 根目錄執行。會寫入 reading/*.html 與 reading/_inbox/sources.json。

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { extractInlineImages, pruneDir } from "../../scripts/inline-images.mjs";
import { TABS_CSS, TABS_JS, FONT_LINK, TYPE_CSS, PROGRESS_CSS, PROGRESS_JS, TAGS_CSS, TAGS_JS, LIGHT_CSS, inlineDarkRules, inlineGaps, autoSvgRules } from "../../scripts/page-enhance.mjs";

const [inboxDir, reportPath] = process.argv.slice(2);
if (!inboxDir || !reportPath) { console.error("用法：node reading/_inbox/sync.mjs <收件匣資料夾> <報告.md>"); process.exit(2); }

const DST = "reading";
const SOURCES = "reading/_inbox/sources.json";
const REJECTED = "reading/_inbox/rejected.json"; // 目前未通過的檔案；內容有變才會產生差異、觸發 PR
const MAX_BYTES = 5 * 1024 * 1024;
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+){0,4}$/;
const CATEGORY = "原文學習";

const CSS =
  "\nmain{padding-top:56px}@media (max-width:560px){main{padding-top:32px}}.eyebrow{color:#555}" +
  "\n/* ── milo 頁首小標規範（見 README「頁首小標」），請勿個別調整 ── */\n" +
  ".page-kicker{font-family:ui-monospace, monospace;font-size:12px;line-height:1.4;font-weight:500;letter-spacing:.14em;text-transform:uppercase;margin:0 0 12px}\n" +
  // 原標題是中文時移除 .en-title：h1 直接接 .meta，間距比照 .en-title 到 .meta 的 18px（和 h1 的 4px 摺疊後取大者）
  "h1+.meta{margin-top:18px}\n";

// 轉換版本：改了 transform（例如配色）就 +1，已同步的頁面下次執行會全部重新套用
const VERSION = 43;

// ── 暗色模式：配色取自 milo 導覽頁（index.html :root 的暗色變數），對應 Grok 翻譯頁模板寫死的顏色 ──
// 規則同導覽頁：預設跟系統；導覽頁 ◐ 切換後寫入 localStorage「cab:theme」，頁面讀取並即時同步。
const D = { paper: "#16150f", card: "#1e1c16", surf: "#26231c", cell: "#2c2921", ink: "#ece6d8", ink2: "#a9a291", ink3: "#8a8373", rule: "#2f2c23", stage: "#0f0e0a", link: "#7db4e6", blue: "#6fb1ec", red: "#ff7a63" };
const DARK_RULES = `
body{background:${D.paper};color:${D.ink}}
main{background:${D.card}}
.en-title,.zh-title,.eg,.eyebrow,figcaption,h2 .en,h3 .en,h4 .en,blockquote .src,.tabs a,.tabs label,.meta,.prompt-lbl,blockquote.q .src,.tweet .tr-lbl{color:${D.ink2}}
.note,footer,.tweet .when,.pair .lbl{color:${D.ink3}}
.code-lab{color:${D.ink2}}
h2,footer,hr{border-color:${D.rule}}
.tabs{background:${D.card};border-color:${D.rule}}
.tabs a,.tabs label{background:${D.surf}}
#r-tl:checked~.tabs .tl,#r-tk:checked~.tabs .tk,.tabs a[aria-selected="true"]{background:#1d9bf0;color:#fff}
.meta,.cta{background:rgba(29,155,240,.10)}
figcaption,.lbl{background:${D.surf}}
.tweet{background:${D.surf};border-color:${D.rule}}
.tweet .tr{border-color:${D.rule}}
code,p code,li code{background:${D.cell}}
pre code{background:none}
.tn{background:${D.surf};border-left-color:#5a5446;color:${D.ink2}}
.fit{color:${D.ink2}}
.orig{color:${D.ink3}}
.qa-sub{color:${D.ink2}}
.tweet .emb-note,.emb-note{color:${D.ink3}}
pre{background:${D.stage};color:#e6edf3;border:1px solid ${D.rule}}
a{color:${D.link}}
.dg{border-color:rgba(236,230,216,.12)}
img{filter:brightness(.88)}
blockquote{background:rgba(29,155,240,.10);color:${D.ink}}
blockquote.q{background:${D.surf}}
th,td{border-color:${D.rule}}
.tbl th,.tbl td{border-color:${D.rule}}
.tbl th{background:rgba(29,155,240,.10)}
.tbl tr:nth-child(even) td{background:${D.surf}}
.flow,.zh-note{background:rgba(29,155,240,.10)}
.flow,.zh-note summary{color:#cfe0f2}
th{background:rgba(29,155,240,.10)}
.xpost{background:${D.surf};border-color:${D.rule}}
.xpost .who{color:${D.ink2}}
.callout,.callout.pin{background:rgba(29,155,240,.10)}
.callout.warn{background:rgba(201,122,44,.14);border-left-color:#e0a060}
.callout.ok{background:rgba(47,125,74,.18);border-left-color:#5fbf80}
`;
// SVG 圖解的 fill／stroke 屬性（CSS 可覆蓋呈現屬性）
const SVG_MAP = [
  ["#ffffff", D.surf], ["#fff", D.surf], ["#f5f5f5", "#1a1813"], ["#ececec", D.cell],
  ["#2d3142", D.ink], ["#4f5d75", D.ink2], ["#5a6580", D.ink2], ["#1d6fb8", D.blue],
  ["#c43c2c", D.red], ["#b42318", "#ff8a75"],
  ["rgba(45,49,66,0.45)", "rgba(236,230,216,.35)"], ["rgba(45,49,66,0.35)", "rgba(236,230,216,.28)"], ["rgba(45,49,66,0.16)", "rgba(236,230,216,.14)"], ["#c0392b", D.red],
  ["rgba(29,111,184,0.09)", "rgba(111,177,236,.14)"], ["rgba(29,111,184,0.07)", "rgba(111,177,236,.12)"], ["rgba(29,111,184,0.1)", "rgba(111,177,236,.14)"], ["rgba(29,111,184,0.24)", "rgba(111,177,236,.28)"], ["rgba(29,111,184,0.16)", "rgba(111,177,236,.2)"], ["#f5f8fb", "#1a1813"], ["rgba(29,111,184,0.2)", "rgba(111,177,236,.24)"], ["#e8f0f8", "rgba(111,177,236,.16)"], ["#e4e7ec", "#2c2921"], ["#9aa8bd", "#5f6878"], ["#b9b2a6", "#5a5446"], ["#d5d9e0", "#3a362d"], ["#8d99ae", "#7a7466"], ["#f3f5f8", "#1a1813"], ["#e6ebf1", "#2c2921"], ["#e6e9ee", "#2c2921"], ["#f4f7fa", "#1a1813"], ["#eef4fb", "rgba(111,177,236,.14)"], ["#eef0f4", "#26231c"], ["#e9ebef", "#2c2921"], ["#e6e9ef", "#2c2921"], ["#dcdee5", "#3a362d"], ["#8a94a8", "#6f7686"], ["#e6ebf2", "#2c2921"], ["#e3e6ea", "#3a362d"], ["#eaf3fb", "rgba(111,177,236,.16)"], ["#d6e6f5", "rgba(111,177,236,.22)"], ["#9fbfe0", "rgba(111,177,236,.45)"], ["#9aa6b8", "#6f7686"], ["#8a97ab", "#6f7686"], ["#e8f1f9", "rgba(111,177,236,.16)"], ["#eceff3", "#2c2921"], ["#d5dbe3", "#3a362d"], ["#b9c3d3", "#4a4d55"], ["#9fb0c8", "#5f6878"], ["#8a93a6", "#6f7686"], ["#8a97ad", "#6f7686"], ["#6b7790", "#9a9384"], ["rgba(45,49,66,0.25)", "rgba(236,230,216,.22)"], ["rgba(29,111,184,0.18)", "rgba(111,177,236,.24)"], ["#aab4c3", "rgba(236,230,216,.30)"], ["#cfd6df", "rgba(236,230,216,.22)"],
  // 2026-12-08：adrian-x-traffic-recovery 長條、dankoe-write-essays 線條、tuanle-build-taste 面積與填色
  // 2026-12-18：anthropic-multi-agent-research 的圖解（淺底深字、藍框淺字，暗色下整組反轉）
  ["#fafbfc", "#1a1813"], ["#1a1a1a", D.ink], ["#f0f2f5", D.cell], ["#f3f8fc", "#1c242b"], ["#e8f2fc", "#1f2a33"], ["#1d3a5c", "#b9d4ee"], ["#7da9d6", D.link],
  ["#9fb0c3", "#5d6b7a"], ["#e3e8ef", "rgba(236,230,216,.10)"], ["rgba(45,49,66,0.15)", "rgba(236,230,216,.14)"], ["rgba(29,111,184,0.25)", "rgba(111,177,236,.30)"],
  // 2026-11-22：leo-ai-comic-drama、ryan-x-brand、tongfeifan-multi-agent、trq212-*、xiaomo-harness 的圖解填色
  ["#5b88a9", "#8db4d4"], ["#ffb86b", "#d9a066"], ["#777", D.ink3], ["#9ec3e6", "#3d5a75"], ["#d5dae1", "rgba(236,230,216,.18)"],
  ["rgba(255,255,255,0.6)", "rgba(30,28,24,.6)"], ["rgba(29,111,184,0.05)", "rgba(111,177,236,.08)"], ["rgba(29,111,184,0.12)", "rgba(111,177,236,.18)"],
  ["rgba(29,111,184,0.22)", "rgba(111,177,236,.28)"], ["rgba(29,111,184,0.42)", "rgba(111,177,236,.45)"],
  ["rgba(45,49,66,0.3)", "rgba(236,230,216,.25)"], ["rgba(45,49,66,0.08)", "rgba(236,230,216,.06)"],
  ["#161615", "rgba(236,230,216,.4)"], ["#c9d3de", "#5a5446"], ["#e8f1fa", "rgba(111,177,236,.16)"], ["#2e7d4f", "#5fbf80"], ["#b23b3b", "#ff7a63"],
];
// 圖解裡刻意示範的顏色（例如配色色票），屬於內容，暗色模式維持原色，也不列入「未涵蓋」提醒
const SVG_KEEP = ["#c8c6d8", "#7d8b63", "#e8cbc8", "#c96f4f", "#6e97bf"];
const inlineRules = inlineDarkRules(D);
const svgRules = SVG_MAP.map(([from, to]) => `svg [fill="${from}" i]{fill:${to}}svg [stroke="${from}" i]{stroke:${to}}`).join("");
// 選擇器依「最外層」逗號切開：rgba(…)、[fill="…"]、:is(…) 裡的逗號不能切（2026-11-22 修正：之前 rgba 的暗色對照因此全部失效）
const splitSel = (s) => { const out = []; let depth = 0, q = "", cur = "";
  for (const ch of s) {
    if (q) { if (ch === q) q = ""; }
    else if (ch === '"' || ch === "'") q = ch;
    else if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth--;
    else if (ch === "," && depth === 0) { out.push(cur); cur = ""; continue; }
    cur += ch;
  }
  out.push(cur); return out; };
const scope = (sel, rules) => rules.replace(/(^|\})\s*([^{}]+)\{/g, (_, b, s) => `${b}${splitSel(s).map((x) => `${sel} ${x.trim()}`).join(",")}{`);
const DARK_CSS =
  "\n/* ── milo 暗色模式（原文學習收件匣同步自動加入，請勿手改） ── */\n:root{color-scheme:light}\n" +
  `@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){color-scheme:dark}${scope(':root:not([data-theme="light"])', DARK_RULES + svgRules + inlineRules)}}\n` +
  `:root[data-theme="dark"]{color-scheme:dark}${scope(':root[data-theme="dark"]', DARK_RULES + svgRules + inlineRules)}\n`;
// ── 暗色覆蓋檢查：找出 Grok 頁面裡、暗色規則沒處理到的上色樣式與 SVG 顏色（只提醒，不擋上線）──
// 這些顏色在暗色背景上也看得清楚，不必另外處理
const DARK_SAFE = new Set(["#1d9bf0", "#0f1720", "#e6edf3", "#c97a2c", "#2f7d4a"]);
const COVERED_SEL = new Set([
  ...[...DARK_RULES.matchAll(/(?:^|\})\s*([^{}]+)\{/g)].flatMap((m) => splitSel(m[1]).map((x) => x.trim())),
  ".pt", ".tabs a .s", ".tabs label .s", "h1", "h2", "h3",
]);
const SVG_KNOWN = new Set(SVG_MAP.map(([c]) => c.toLowerCase()).concat(["none", "currentcolor", "transparent"], SVG_KEEP));
function darkGaps(html) {
  const t = html.replace(/data:[a-z0-9.+\/-]+;base64,[A-Za-z0-9+\/=\s]+/gi, "data:");
  let css = [...t.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
  css = css.replace(/@media\s+print\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/gi, "");
  const sels = new Set();
  for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const colors = (body.match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi) || []).filter((c) => !DARK_SAFE.has(c.toLowerCase()));
    if (!colors.length) continue;
    for (const x of splitSel(sel).map((x) => x.trim().replace(/\s+/g, " "))) if (x && !x.startsWith("@") && !COVERED_SEL.has(x)) sels.add(x);
  }
  const svg = new Set();
  for (const [, c] of t.matchAll(/\s(?:fill|stroke)=["']([^"']+)["']/gi)) if (!SVG_KNOWN.has(c.toLowerCase()) && !c.startsWith("url(")) svg.add(c);
  const out = [];
  if (sels.size) out.push(`暗色模式可能未涵蓋的樣式：${[...sels].slice(0, 8).map((x) => "`" + x + "`").join("、")}${sels.size > 8 ? ` 等 ${sels.size} 項` : ""}`);
  out.push(...inlineGaps(t));
  // 圖解顏色不再提醒：對照表沒有的會自動換算（autoSvgRules）
  return out;
}

const THEME_JS =
  '<script>/* milo 暗色模式：跟隨導覽頁的明暗切換 */(function(){var r=document.documentElement;function a(){try{var t=JSON.parse(localStorage.getItem("cab:theme"));if(t==="dark"||t==="light")r.dataset.theme=t;else delete r.dataset.theme}catch(e){}}a();addEventListener("storage",function(e){if(e.key==="cab:theme")a()})})();</script>';

const sources = fs.existsSync(SOURCES) ? JSON.parse(fs.readFileSync(SOURCES, "utf8")) : {};
// 分類：合法的 key 在 repo 根目錄 categories.json；_inbox/category-map.json 是 Claude 維護的「檔名 → 分類」對照，
// 用來補上舊頁面的分類，或更正交件時標的分類（對照表優先於頁面裡的 meta）。
const CATEGORIES = fs.existsSync("categories.json") ? JSON.parse(fs.readFileSync("categories.json", "utf8")) : {};
const CAT_MAP_FILE = `${DST}/_inbox/category-map.json`;
const CAT_MAP = fs.existsSync(CAT_MAP_FILE) ? JSON.parse(fs.readFileSync(CAT_MAP_FILE, "utf8")) : {};
const validCat = (k) => Object.prototype.hasOwnProperty.call(CATEGORIES, k);
const taipeiDay = (d) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" }).format(d);
const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const metaOf = (html, name) => {
  const m = html.match(new RegExp(`<meta\\s+name=["']${name}["']\\s+content=["']([^"']*)["'][^>]*>`, "i"));
  return m ? m[1].trim() : null;
};
const inboxDate = (file) => {
  try {
    const iso = execFileSync("git", ["-C", path.dirname(file), "log", "-1", "--format=%cI", "--", path.basename(file)], { encoding: "utf8" }).trim();
    if (iso) return taipeiDay(new Date(iso));
  } catch {}
  return taipeiDay(new Date());
};

function check(html) {
  const errors = [], warnings = [];
  // 去掉 data: URI 再檢查，避免 base64 內容誤判，也加快速度
  const t = html.replace(/data:[a-z0-9.+\/-]+;base64,[A-Za-z0-9+\/=\s]+/gi, "data:");
  if (!/^\s*<!doctype html>/i.test(t)) errors.push("開頭不是 `<!DOCTYPE html>`");
  if (!/<html[^>]*lang=["']zh-Hant/i.test(t)) warnings.push("`<html>` 沒有 `lang=\"zh-Hant-TW\"`");
  const title = (t.match(/<title>([^<]*)<\/title>/i) || [])[1]?.trim();
  if (!title) errors.push("缺少 `<title>`");
  for (const n of ["description", "keywords", "kicker"]) if (!metaOf(t, n)) errors.push(`缺少 \`<meta name="${n}">\``);
  if (!/<body[^>]*>\s*<main[^>]*>\s*<h1[\s>]/i.test(t)) errors.push("`<body>` 後必須緊接 `<main>`，`<main>` 後必須緊接 `<h1>`");
  if (/page-kicker|class=["'][^"']*eyebrow/i.test(t)) errors.push("不要自己加頁首小標（eyebrow／page-kicker），由 milo 自動加");
  // 原文連結：X 貼文最常見，但也接受其他網站的文章（例如官方部落格）；必須寫在 .meta 資訊區
  const metaBlock = (t.match(/<div class=["']meta["'][\s\S]*?<\/div>/i) || [""])[0];
  if (!/href=["']https:\/\/[^"']+["']/i.test(metaBlock)) errors.push("`.meta` 資訊區找不到原文連結（https:// 開頭，X 貼文或原文網頁皆可）");
  if ((t.match(/<\/style>/gi) || []).length < 1) errors.push("缺少 `<style>`");
  const banned = [
    [/<script[\s>]/i, "`<script>`"], [/<iframe[\s>]/i, "`<iframe>`"], [/<object[\s>]/i, "`<object>`"],
    [/<embed[\s>]/i, "`<embed>`"], [/<form[\s>]/i, "`<form>`"], [/<base[\s>]/i, "`<base>`"],
    [/<meta[^>]+http-equiv/i, "`<meta http-equiv>`"], [/\son[a-z]+\s*=/i, "`on…=` 事件屬性"],
    [/javascript:/i, "`javascript:` 連結"], [/<link[^>]+rel=["']?stylesheet/i, "外部樣式表 `<link rel=stylesheet>`"],
    [/@import/i, "CSS `@import`"],
  ];
  for (const [re, label] of banned) if (re.test(t)) errors.push(`不允許 ${label}`);
  const ext = [...t.matchAll(/\s(?:src|poster|srcset)=["']([^"']+)["']/gi)].map((m) => m[1]).filter((u) => !u.startsWith("data:"));
  if (ext.length) errors.push(`圖片等資源必須內嵌成 data: URI，不可引用外部或相對路徑（例如 ${ext[0].slice(0, 60)}）`);
  if (/url\(\s*["']?(?!data:|#)[^)"']+/i.test(t)) errors.push("CSS／SVG 的 `url()` 只能用 data: URI 或 `#id`");
  return { errors, warnings, title };
}

// ── 原標題是中文（簡體或繁體）時不重複顯示 ──
// 中文標題和中文原標題幾乎一樣，網站卡片會出現「推薦一本書（推荐一本书）」這種重複。
// 判斷：括號原標題／.en-title 有漢字、沒有日文假名與韓文，且和中文標題長度相近、用字大多重疊（避免誤刪「（三集）」這類正常括號）。
// 外文（英、日、韓等）原標題維持「中文標題（原文）」與 .en-title。
const HAN = /[㐀-鿿]/, KANA_HANGUL = /[぀-ヿㇰ-ㇿ가-힯ᄀ-ᇿ]/;
function sameChineseTitle(zh, orig) {
  orig = orig.replace(/^\s*原(?:文|片)?標題[：:]\s*/, "").trim();
  zh = zh.trim();
  if (!orig || !zh || !HAN.test(orig) || KANA_HANGUL.test(orig)) return false;
  const a = [...zh.replace(/\s/g, "")], b = [...orig.replace(/\s/g, "")];
  const ratio = b.length / a.length;
  if (ratio < 0.6 || ratio > 1.6) return false;
  const set = new Set(a);
  return b.filter((c) => set.has(c)).length / b.length >= 0.4;
}
function splitTitle(t) { // 「中文標題（原標題）」→ [中文標題, 原標題]；結尾不是括號就回傳 null
  t = t.trim();
  if (!t.endsWith("）")) return null;
  let depth = 0;
  for (let i = t.length - 1; i >= 0; i--) {
    if (t[i] === "）") depth++;
    else if (t[i] === "（" && --depth === 0) return [t.slice(0, i).trim(), t.slice(i + 1, -1)];
  }
  return null;
}
function dedupeChineseTitle(s) {
  const h1 = ((s.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || "").replace(/<[^>]+>/g, "").trim();
  s = s.replace(/<title>([^<]*)<\/title>/i, (m, t) => {
    const p = splitTitle(t);
    return p && p[0] && sameChineseTitle(p[0], p[1]) ? `<title>${p[0]}</title>` : m;
  });
  s = s.replace(/(<\/h1>)\s*<p\s+class=["']en-title["'][^>]*>([\s\S]*?)<\/p>/i, (m, end, inner) =>
    h1 && sameChineseTitle(h1, inner.replace(/<[^>]+>/g, "")) ? end : m);
  return s;
}

function transform(html, { kicker, date, category }) {
  let s = html;
  s = dedupeChineseTitle(s);
  if (category) {
    s = s.replace(/<meta\s+name=["']category["'][^>]*>\s*/i, "");
    s = s.replace(/<\/title>/i, `</title><meta name="category" content="${category}">`);
  }
  if (!metaOf(s, "date")) s = s.replace(/<\/title>/i, `</title><meta name="date" content="${date}">`);
  const kw = metaOf(s, "keywords");
  if (kw && !kw.split(/[,，]/).map((x) => x.trim()).includes(CATEGORY)) {
    s = s.replace(/(<meta\s+name=["']keywords["']\s+content=["'])([^"']*)/i, `$1${CATEGORY}, $2`);
  }
  const i = s.search(/<\/style>/i);
  // 對照表沒有的圖解顏色：依明度自動換算暗色版（scripts/page-enhance.mjs 的 autoSvgRules）
  const auto = autoSvgRules(s, SVG_KNOWN).rules;
  const AUTO_CSS = auto ? `\n/* ── milo 暗色模式：本頁圖解顏色自動換算 ── */\n@media (prefers-color-scheme:dark){${scope(':root:not([data-theme="light"])', auto)}}\n${scope(':root[data-theme="dark"]', auto)}\n` : "";
  s = s.slice(0, i) + CSS + TYPE_CSS + LIGHT_CSS + DARK_CSS + AUTO_CSS + TABS_CSS + PROGRESS_CSS + TAGS_CSS + s.slice(i);
  s = s.replace(/<\/head>/i, FONT_LINK + THEME_JS + TABS_JS + PROGRESS_JS + TAGS_JS + "</head>");
  s = s.replace(/(<main[^>]*>)\s*(<h1[\s>])/i, `$1\n<p class="eyebrow page-kicker">${CATEGORY} · ${esc(kicker)}</p>$2`);
  return s;
}

const files = fs.existsSync(inboxDir) ? fs.readdirSync(inboxDir).filter((f) => f.endsWith(".html")).sort() : [];
const rows = [], problems = [], notes = [], rejected = {};
let changed = 0, failed = 0;

for (const f of files) {
  const slug = f.replace(/\.html$/, "");
  const src = path.join(inboxDir, f);
  const buf = fs.readFileSync(src);
  const sha = crypto.createHash("sha256").update(buf).digest("hex");
  if (sources[slug]?.sha256 === sha && sources[slug]?.v === VERSION && (sources[slug]?.cat ?? "") === (CAT_MAP[slug] ?? "")) continue; // 已同步過，沒有變動

  const dst = path.join(DST, f);
  const exists = fs.existsSync(dst);
  const tracked = Boolean(sources[slug]);
  const formatOnly = tracked && sources[slug].sha256 === sha; // 內容沒變，只是 transform 版本更新
  const errs = [];
  if (!SLUG_RE.test(slug)) errs.push("檔名只能用小寫英文、數字和 `-`（最多 5 個字），例如 `addy-agents-manager.html`");
  if (buf.length > MAX_BYTES) errs.push(`檔案 ${(buf.length / 1048576).toFixed(1)} MB，超過 5 MB 上限，請壓縮圖片`);
  const html = buf.toString("utf8");
  const { errors, warnings, title } = check(html);
  errs.push(...errors);
  const metaCat = metaOf(html, "category");
  if (metaCat && !validCat(metaCat))
    errs.push(`\`category\` 寫成「${metaCat}」，只能是 ${Object.keys(CATEGORIES).map((k) => `\`${k}\`（${CATEGORIES[k]}）`).join("、")} 其中之一`);
  const category = (validCat(CAT_MAP[slug]) && CAT_MAP[slug]) || metaCat || null;

  if (errs.length) {
    failed++;
    rejected[slug] = { sha256: sha, errors: errs };
    problems.push(`### ✗ \`${f}\`\n\n${errs.map((e) => `- ${e}`).join("\n")}`);
    rows.push(`| ✗ | \`${f}\` | ${title || "（無標題）"} | 未通過 |`);
    continue;
  }
  // 更新既有頁面時保留原本的日期，網址與排序不變
  const keepDate = exists ? metaOf(fs.readFileSync(dst, "utf8"), "date") : null;
  const date = keepDate || inboxDate(src);
  // 內嵌的 base64 圖片抽成 reading/img/<檔名>/ 底下的檔案，加上延後載入（WebP 原樣保存，不重新壓縮）
  const imgDir = path.join(DST, "img", slug);
  const img = await extractInlineImages(transform(html, { kicker: metaOf(html, "kicker"), date, category }), { dir: imgDir, urlBase: `img/${slug}/` });
  pruneDir(imgDir, new Set(img.files.map((x) => x.name)));
  fs.writeFileSync(dst, img.html);
  sources[slug] = { sha256: sha, v: VERSION, synced: taipeiDay(new Date()), ...(CAT_MAP[slug] ? { cat: CAT_MAP[slug] } : {}) };
  changed++;
  const kind = !exists ? "新增" : formatOnly ? "格式重新套用" : "內容更新";
  rows.push(`| ✓ | \`${f}\` | ${title} | ${kind}（${date}）${img.files.length ? `・圖片 ${img.files.length} 張抽成檔案` : ""} |`);
  for (const g of darkGaps(html)) notes.push(`- \`${f}\`：⚠️ ${g}。請 Claude 補暗色對照表（不影響上線，但暗色模式下可能看不清楚）`);
  if (!category) notes.push(`- \`${f}\`：⚠️ 沒有標分類（\`<meta name="category">\`），網站上會放在「未分類」。請 Claude 補進 \`${CAT_MAP_FILE}\`，或請 Grok 補標後重推。`);
  else if (metaCat && category !== metaCat) notes.push(`- \`${f}\`：分類依對照表改為 \`${category}\`（頁面標的是 \`${metaCat}\`）。`);
  if (exists && !tracked)
    notes.push(`- \`${f}\`：會覆蓋原本手動上架的同名頁面。`);
  for (const w of warnings) notes.push(`- \`${f}\`：${w}`);
}

fs.writeFileSync(SOURCES, JSON.stringify(sources, null, 2) + "\n");
fs.writeFileSync(REJECTED, JSON.stringify(rejected, null, 2) + "\n");

const out = [];
out.push(`## 原文學習收件匣報告`, "");
if (!rows.length) out.push("收件匣沒有新的或變動的檔案。");
else {
  out.push(`通過 ${changed} 篇，未通過 ${failed} 篇。`, "", "| | 檔案 | 標題 | 結果 |", "|---|---|---|---|", ...rows);
  if (notes.length) out.push("", "**提醒**", "", ...notes);
  if (problems.length) out.push("", "## 未通過的檔案", "", "請 Grok Bot 依收件匣 `milo/reading/README.md` 修正後重新推送；通過的檔案不受影響。", "", problems.join("\n\n"));
}
fs.writeFileSync(reportPath, out.join("\n") + "\n");
console.log(out.join("\n"));
process.exit(failed ? 1 : 0);
