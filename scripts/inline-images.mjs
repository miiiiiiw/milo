// 把 HTML 裡內嵌的 base64 圖片（<img src="data:image/...">）抽成獨立檔案，並加上延後載入。
//
// 為什麼：Grok Bot 交件時圖片內嵌在 HTML 裡，一篇原文學習動輒 700 KB～1.6 MB，
// 瀏覽器要整份下載完才開始顯示，圖片也無法延後載入或單獨快取。
//
// 規則：
// - 已經是 WebP、GIF、SVG 的圖片「原樣寫出」，不重新壓縮，畫質零損失。
// - PNG、JPEG 轉成 WebP（最寬 1600px）。PNG 多半是截圖或資訊圖，用較高品質。
//   轉完反而比原檔大時，保留原格式。
// - 檔名＝內容的 sha256 前 12 碼，同一張圖重複出現只存一份，重跑也不會產生新檔。
// - 第一張圖（通常是封面）維持立即載入，其餘加 loading="lazy"；全部加 decoding="async" 與寬高。
// - 小於 minBytes 的圖（圖示之類）留在 HTML 裡，省掉一次請求。
//
// 用法：
//   import { extractInlineImages } from "../../scripts/inline-images.mjs";
//   const r = await extractInlineImages(html, { dir: "reading/img/<檔名>", urlBase: "img/<檔名>/" });
//   r.html 是改寫後的 HTML；r.files 是寫出的檔案；r.before / r.after 是圖片位元組數。

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const MAX_WIDTH = 1600;
const EXT = { webp: "webp", png: "png", jpeg: "jpg", jpg: "jpg", gif: "gif", "svg+xml": "svg", avif: "avif" };

const attr = (tag, name) => tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i"));
function setAttr(tag, name, value) {
  if (attr(tag, name)) return tag.replace(new RegExp(`\\s${name}\\s*=\\s*("[^"]*"|'[^']*')`, "i"), ` ${name}="${value}"`);
  return tag.replace(/^<img\b/i, `<img ${name}="${value}"`);
}

async function encode(mime, raw) {
  const kind = mime.toLowerCase();
  if (kind === "png" || kind === "jpeg" || kind === "jpg") {
    const out = await sharp(raw)
      .rotate()
      .resize({ width: MAX_WIDTH, withoutEnlargement: true })
      .webp({ quality: kind === "png" ? 90 : 82, effort: 5 })
      .toBuffer();
    if (out.length < raw.length) return { buf: out, ext: "webp" };
  }
  return { buf: raw, ext: EXT[kind] || "bin" };
}

async function size(buf, ext) {
  if (ext === "svg" || ext === "bin") return null;
  try { const m = await sharp(buf).metadata(); return m.width && m.height ? { w: m.width, h: m.height } : null; }
  catch { return null; }
}

export async function extractInlineImages(html, { dir, urlBase, minBytes = 2048, write = true }) {
  const files = [];
  let before = 0, after = 0, index = 0, out = "", last = 0;
  const re = /<img\b[^>]*>/gi;
  let m;
  while ((m = re.exec(html))) {
    let tag = m[0];
    const isFirst = index++ === 0;
    const src = attr(tag, "src");
    const data = src && (src[2] ?? src[3]).match(/^data:image\/([a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i);
    if (data) {
      const raw = Buffer.from(data[2].replace(/\s+/g, ""), "base64");
      if (raw.length >= minBytes) {
        const { buf, ext } = await encode(data[1], raw);
        const name = createHash("sha256").update(buf).digest("hex").slice(0, 12) + "." + ext;
        if (write) {
          mkdirSync(dir, { recursive: true });
          const path = join(dir, name);
          if (!existsSync(path)) writeFileSync(path, buf);
        }
        files.push({ name, bytes: buf.length, from: raw.length, kept: ext === EXT[data[1].toLowerCase()] });
        before += raw.length; after += buf.length;
        tag = setAttr(tag, "src", urlBase + name);
        const dim = await size(buf, ext);
        if (dim && !attr(tag, "width") && !attr(tag, "height")) {
          tag = setAttr(setAttr(tag, "height", String(dim.h)), "width", String(dim.w));
        }
      }
    }
    if (!attr(tag, "decoding")) tag = setAttr(tag, "decoding", "async");
    if (!isFirst && !attr(tag, "loading")) tag = setAttr(tag, "loading", "lazy");
    out += html.slice(last, m.index) + tag;
    last = m.index + m[0].length;
  }
  out += html.slice(last);
  return { html: out, files, before, after };
}

// 乾貨拼圖這類「圖片是獨立檔案」的內容：JPG／PNG 轉成 WebP（最寬 1600px、品質 88，2026-12-12 與使用者比對畫質後確定）。
// 已經是 WebP 的檔案原樣複製，不重新壓縮。回傳寫出的檔名。
export const WEBP_QUALITY_FILE = 88;
export const toWebpName = (n) => n.replace(/\.(jpe?g|png)$/i, ".webp");
export async function convertImageFile(src, dstDir, name) {
  const out = toWebpName(name);
  const dst = join(dstDir, out);
  if (out === name) { writeFileSync(dst, readFileSync(src)); return out; }
  await sharp(src).rotate().resize({ width: MAX_WIDTH, withoutEnlargement: true })
    .webp({ quality: WEBP_QUALITY_FILE, effort: 5 }).toFile(dst);
  return out;
}
export async function imageSize(path) {
  try { const m = await sharp(path).metadata(); return m.width && m.height ? { w: m.width, h: m.height } : null; }
  catch { return null; }
}

// 移除資料夾裡沒有被這次結果用到的舊圖（文章更新後，舊版的圖不留在網站上）
export function pruneDir(dir, keep) {
  if (!existsSync(dir)) return [];
  const removed = [];
  for (const n of readdirSync(dir)) if (!keep.has(n)) { rmSync(join(dir, n)); removed.push(n); }
  return removed;
}
