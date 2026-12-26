// 原文學習（reading/）與影片學習（watching/）共用的頁面增強，由兩邊的 _inbox/sync.mjs 在轉換時注入。
// 改這裡之後，兩邊 sync.mjs 的 VERSION 都要 +1，所有頁面才會重新套用。

// ── 分頁按鈕置頂縮小（2026-12-18 改版）──
// 原位：維持 Grok 模板的大按鈕（中文＋英文小字）。
// 往下捲過按鈕後加上 .stuck：同一組按鈕在 0.3 秒內平順縮成細條（只顯示英文 Translation／Takeaways）。
// 關鍵：置頂時按鈕列在版面上的高度維持不變（--h0），只用 clip-path 把可見範圍收成細條，
// 所以縮小的過程完全不推動下方內文，也不需要逐格補位；按鈕列下緣的線（::after）跟著一起往上收。
// 置頂狀態下切換分頁，會捲到新分頁開頭。
export const TABS_CSS =
  "\n/* ── milo 分頁置頂縮小（收件匣同步自動加入，請勿手改） ── */\n" +
  ".tabs{box-sizing:border-box;align-items:flex-start;padding-bottom:11px;border-bottom-style:none;clip-path:inset(0 0 0 0);transition:padding .3s ease,clip-path .3s ease}\n" +
  ".tabs::after{content:\"\";position:absolute;left:0;right:0;top:calc(100% - 1px);height:0;border-bottom:1px solid;border-color:inherit;transition:top .3s ease;pointer-events:none}\n" +
  ".tabs label,.tabs a{transition:font-size .3s ease,line-height .3s ease,padding .3s ease,min-height .3s ease,border-radius .3s ease,-webkit-text-fill-color .15s ease,background-color .2s,color .2s}\n" +
  ".tabs label .s,.tabs a .s{transition:font-size .3s ease,line-height .3s ease,letter-spacing .3s ease,opacity .3s ease}\n" +
  ".tabs.stuck{height:var(--h0);padding:6px 0;clip-path:inset(0 0 calc(100% - var(--hc)) 0)}\n" +
  ".tabs.stuck::after{top:calc(var(--hc) - 1px)}\n" +
  ".tabs.stuck label,.tabs.stuck a{font-size:0;padding:8px;min-height:0;border-radius:8px;-webkit-text-fill-color:transparent}\n" +
  ".tabs.stuck label .s,.tabs.stuck a .s{font-size:13.5px;font-weight:600;opacity:1;letter-spacing:.02em;line-height:1.3;-webkit-text-fill-color:currentColor}\n" +
  ".tabs.milo-probe,.tabs.milo-probe *{transition:none!important}\n" +
  "@media (prefers-reduced-motion:reduce){.tabs,.tabs::after,.tabs label,.tabs a,.tabs .s{transition:none!important}}\n";

export const TABS_JS =
  '<script>/* milo 分頁置頂縮小 */(function(){function init(){var t=document.querySelector(".tabs");' +
  'if(!t||!("IntersectionObserver" in window))return;' +
  'var s=document.createElement("div");s.setAttribute("aria-hidden","true");s.style.cssText="height:1px;margin-top:-1px";' +
  't.parentNode.insertBefore(s,t);var base=parseFloat(getComputedStyle(t).marginBottom)||0;' +
  // 量原本高度（--h0）與縮小後的可見高度（--hc）；縮小後的高度用一個隱藏的複本量
  'function measure(){var was=t.classList.contains("stuck");t.classList.add("milo-probe");t.classList.remove("stuck");t.style.removeProperty("--h0");var h0=t.offsetHeight;' +
  'var c=t.cloneNode(true);c.classList.add("stuck","milo-probe");c.style.cssText="position:absolute;visibility:hidden;left:0;right:0;top:0;height:auto;clip-path:none";t.parentNode.appendChild(c);var hc=c.offsetHeight+1;c.remove();' +
  't.style.setProperty("--h0",h0+"px");t.style.setProperty("--hc",hc+"px");if(was)t.classList.add("stuck");void t.offsetHeight;t.classList.remove("milo-probe");return hc}' +
  'var hc=measure();addEventListener("load",function(){hc=measure()});addEventListener("resize",function(){hc=measure()});' +
  'new IntersectionObserver(function(e){var r=e[0];t.classList.toggle("stuck",!r.isIntersecting&&r.boundingClientRect.top<0)}).observe(s);' +
  'function nx(){var p=t.nextElementSibling;while(p&&!p.offsetHeight)p=p.nextElementSibling;return p}' +
  'document.querySelectorAll("input.tab-r").forEach(function(r){r.addEventListener("change",function(){' +
  'if(!t.classList.contains("stuck"))return;var p=nx();' +
  'if(p)window.scrollTo(0,p.getBoundingClientRect().top+window.pageYOffset-hc-base)})})}' +
  'if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init()})();</script>';

// ── 淺色模式紙張與方格線（2026-12-21）：純白底看久刺眼，改成帶一點暖的淺灰紙張＋很淡的方格線 ──
// 原文學習、影片學習、激盪洞見共用這組色碼；改了之後 reading／watching／_insights 三邊 sync.mjs 的 VERSION 都要 +1。
// 只在淺色時套用（系統淺色且沒切成暗色，或導覽頁切成淺色），規則與暗色規則互不重疊，暗色模式完全不受影響。
export const PAPER = {
  desk: "#f2f1ee",   // 頁面外圍（方格紙，帶一點暖的淺灰）
  page: "#f9f8f5",   // 內文紙張，取代純白 #fff（2026-12-21 依使用者意見：米色 #f3efe6 → 偏灰 #f4f3ef → #f8f7f4 → #fbfaf8 → 再深一點點）
  panel: "#efeeea",  // 中性小區塊：圖說、分頁按鈕、行內程式碼
  soft: "#f3f2ee",   // 推文框等次一層的底
  rule: "#e3e1dc",   // 分隔線
  mute: "#65635d",   // 次要文字（取代 #777／#888，在紙張與小區塊上都達 WCAG AA 4.5:1）
  link: "#1a63a5",   // 連結（原 #1d6fb8 在藍底資訊框上只有 4.2:1，略加深到 4.9:1 以上）
  grid: "rgba(60,58,52,.06)",    // 外圍方格線
  gridIn: "rgba(60,58,52,.03)",  // 紙張內方格線（更淡，不干擾閱讀）
};
export const GRID_SIZE = 24;
export const gridBg = (line, size = GRID_SIZE) =>
  `background-image:linear-gradient(${line} 1px,transparent 1px),linear-gradient(90deg,${line} 1px,transparent 1px);background-size:${size}px ${size}px;background-position:-1px -1px`;
// 把規則包成「只在淺色時」：選擇器只能用逗號分隔，不要在選擇器裡放含逗號的 :is()、rgba() 等。
// 前綴包在 :where() 裡不加權重，所以只會蓋過模板裡同樣寫法的規則，模板裡更具體的規則照舊有效。
const prefix = (sel, rules) => rules.replace(/(^|\})\s*([^{}]+)\{/g, (_, b, s) => `${b}${s.split(",").map((x) => `:where(${sel}) ${x.trim()}`).join(",")}{`).trim();
export const lightOnly = (rules) =>
  `@media (prefers-color-scheme:light){${prefix(':root:not([data-theme="dark"])', rules)}}\n${prefix(':root[data-theme="light"]', rules)}\n`;
const varsOnly = (vars) => `@media (prefers-color-scheme:light){:root:not([data-theme="dark"]){${vars}}}\n:root[data-theme="light"]{${vars}}\n`;
export const lightVars = varsOnly;

// 原文學習與影片學習共用的 Grok 翻譯頁模板（body #fafafa、main #fff、#f3f8fc 藍底區塊）
const P = PAPER;
const LIGHT_RULES = `
body{background-color:${P.desk};${gridBg(P.grid)}}
main{background-color:${P.page};${gridBg(P.gridIn)}}
.tabs{background:${P.page};border-color:${P.rule}}
.tabs a,.tabs label{background:${P.panel}}
figcaption,.lbl{background:${P.panel}}
code,p code,li code{background:${P.panel}}
pre code{background:none}
.meta,.cta,blockquote,.flow,.zh-note,th,.tbl th,.callout,.callout.pin{background:rgba(29,111,184,.07)}
blockquote.q{background:rgba(29,111,184,.045)}
.tn,.tbl tr:nth-child(even) td{background:rgba(60,58,52,.05)}
.tweet,.xpost{background:${P.soft}}
.callout.warn{background:rgba(201,122,44,.10)}
.callout.ok{background:rgba(47,125,74,.09)}
h2,footer,hr{border-color:${P.rule}}
.note,footer,h2 .en,h3 .en,h4 .en,.tweet .when{color:${P.mute}}
a,.tc{color:${P.link}}
`;
export const LIGHT_CSS =
  "\n/* ── milo 淺色模式紙張與方格線（收件匣同步自動加入，請勿手改） ── */\n" + lightOnly(LIGHT_RULES);

// ── 字型規範（2026-11-19 與使用者確認；影片學習同日套用）：英數用 Saira、中文用系統黑體；字級用偶數、行高用 4 的倍數 ──
export const FONT_LINK =
  '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>' +
  '<link href="https://fonts.googleapis.com/css2?family=Saira:wght@300;400;600;700&display=swap" rel="stylesheet">';
export const TYPE_CSS =
  "\n/* ── milo 字型規範（原文學習、影片學習共用，收件匣同步自動加入，請勿手改） ── */\n" +
  "body{font-family:'Saira','PingFang TC','Noto Sans TC','Noto Sans CJK TC','Microsoft JhengHei',sans-serif;font-size:16px;line-height:1.75;font-weight:300;letter-spacing:.5px}\n" +
  "strong,b{font-weight:700}\n" +
  "h1{font-size:28px;line-height:36px;font-weight:600}\n" +
  "h2{font-size:22px;line-height:32px;font-weight:600}\n" +
  "h3,h4,.pt h3{font-size:18px;line-height:28px;font-weight:600}\n" +
  ".en-title{font-size:16px;line-height:24px}\n" +
  "h2 .en{font-size:14px;line-height:20px}\n" +
  "h3 .en,h4 .en{font-size:12px;line-height:20px}\n" +
  ".lead,.tk .lead{font-size:16px;line-height:28px;font-weight:400}\n" +
  ".meta,.tn,.orig,.eg,.flow,.zh-note,.fit,.tweet .who,blockquote .src{font-size:14px;line-height:24px}\n" +
  ".tbl{font-size:14px;line-height:22px}\n" +
  "pre{font-size:14px;line-height:22px}\n" +
  "blockquote{line-height:24px}\n" +
  "blockquote p{margin:4px 0}\n" +
  "figcaption{font-size:12px;line-height:18px}\n" +
  ".note,footer,.tweet .when,.emb-note,.zh-note .orig,.code-lab,.tweet .tr-lbl,.tabs label .s{font-size:12px;line-height:20px}\n" +
  "@media (max-width:560px){h1{font-size:24px;line-height:32px}h2{font-size:20px;line-height:28px}}\n";

// ── 閱讀進度條（2026-11-21 與使用者確認）：流光漸層＋章節刻度＋流蘇前緣＋讀完慶祝 ──
// 結構：#milo-rp > .fill（寬度＝進度）> .body（流光本體，往前多延伸一段，用遮罩裁出尾端淡出與五縷流蘇）
// 流蘇就是本體的一部分，顏色與流光會一路延續；波浪擺動由腳本逐格改變遮罩長度（Safari 不會播放遮罩的 CSS 動畫，所以不用 @keyframes）。
// 星芒：通過章節刻度時從前緣迸出 5 顆（約 0.7 秒）；讀完時從頂端分兩波灑下彩帶（手機 40 片、電腦 64 片，約 3～4 秒飄落到底並淡出，只灑一次）；開啟「減少動態效果」時不灑。
// 收尾：最後 4% 的進度裡，流蘇與淡出區由腳本逐漸收回，讀到底時剛好填滿到邊；金色以淡入疊上，不是瞬間換色。
// 捲動時加 .moving：前端變亮、流蘇擺動加快；通過每個章節刻度：刻度點亮成金色並從前緣迸出小星芒；讀過一半：「充能」——整條發光、頂端泛起暖光、兩道亮光接連從起點掃到前緣，抵達時整條強烈亮起、點亮的刻度一起閃，並浮出打氣提示；讀到底加 .done：整條轉金色並浮出提示。
export const PROGRESS_CSS =
  "\n" +
  "/* ── milo 閱讀進度條（收件匣同步自動加入，請勿手改） ── */\n" +
  "#milo-rp{position:fixed;top:0;left:0;right:0;height:5px;z-index:50;pointer-events:none;background:rgba(255,140,90,.14)}\n" +
  "#milo-rp .fill{position:relative;height:100%;width:0;filter:drop-shadow(0 0 4px rgba(255,120,70,.45))}\n" +
  "#milo-rp .body{position:absolute;top:0;bottom:0;left:0;right:-4px;background:linear-gradient(90deg,#ff5f6d,#ff8a4c,#ffc23d,#ff8a4c,#ff5f6d);background-size:200% 100%;animation:milo-rp-flow 3s linear infinite;-webkit-mask-image:linear-gradient(90deg,#000 0,#000 calc(100% - 22px),rgba(0,0,0,.7) calc(100% - 14px),rgba(0,0,0,.3) calc(100% - 8px),transparent calc(100% - 4px)),linear-gradient(90deg,transparent,#000 30%,rgba(0,0,0,.3) 58%,transparent 85%),linear-gradient(90deg,transparent,#000 30%,rgba(0,0,0,.3) 58%,transparent 85%),linear-gradient(90deg,transparent,#000 30%,rgba(0,0,0,.3) 58%,transparent 85%),linear-gradient(90deg,transparent,#000 30%,rgba(0,0,0,.3) 58%,transparent 85%),linear-gradient(90deg,transparent,#000 30%,rgba(0,0,0,.3) 58%,transparent 85%);mask-image:linear-gradient(90deg,#000 0,#000 calc(100% - 22px),rgba(0,0,0,.7) calc(100% - 14px),rgba(0,0,0,.3) calc(100% - 8px),transparent calc(100% - 4px)),linear-gradient(90deg,transparent,#000 30%,rgba(0,0,0,.3) 58%,transparent 85%),linear-gradient(90deg,transparent,#000 30%,rgba(0,0,0,.3) 58%,transparent 85%),linear-gradient(90deg,transparent,#000 30%,rgba(0,0,0,.3) 58%,transparent 85%),linear-gradient(90deg,transparent,#000 30%,rgba(0,0,0,.3) 58%,transparent 85%),linear-gradient(90deg,transparent,#000 30%,rgba(0,0,0,.3) 58%,transparent 85%);-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;-webkit-mask-position:0 0,right 6px top 0px,right 9px top 1px,right 3px top 2px,right 10px top 3px,right 7px top 4px;mask-position:0 0,right 6px top 0px,right 9px top 1px,right 3px top 2px,right 10px top 3px,right 7px top 4px;-webkit-mask-size:100% 100%,12px 1px,9px 1px,15px 1px,8px 1px,11px 1px;mask-size:100% 100%,12px 1px,9px 1px,15px 1px,8px 1px,11px 1px}\n" +
  "#milo-rp .body::after{content:\"\";position:absolute;top:0;right:0;width:72px;height:100%;background:linear-gradient(90deg,rgba(255,244,214,0),rgba(255,244,214,.85) 60%,rgba(255,244,214,.85));opacity:.4;transition:opacity .3s}\n" +
  "#milo-rp.moving .body::after{opacity:1}\n" +
  "@keyframes milo-rp-flow{to{background-position:-200% 0}}\n" +
  "#milo-rp .tick{position:absolute;top:0;width:2px;height:100%;background:rgba(255,255,255,.85);transition:background .4s,box-shadow .4s}\n" +
  "#milo-rp .tick.lit{background:#fff6d8;box-shadow:0 0 5px 1px rgba(255,196,80,.95)}\n" +
  "#milo-rp .sweep{position:absolute;top:0;left:0;width:140px;height:100%;background:linear-gradient(90deg,rgba(255,240,200,0),rgba(255,236,170,.75) 40%,#fff 55%,rgba(255,236,170,.75) 70%,rgba(255,240,200,0));opacity:0;z-index:1}\n" +
  "#milo-rp .fill{transition:filter .4s}\n" +
  "#milo-rp.charging .fill{filter:drop-shadow(0 0 12px rgba(255,170,50,1)) drop-shadow(0 0 3px rgba(255,245,210,1))}\n" +
  "#milo-rp-aura{position:fixed;left:0;right:0;top:0;height:90px;z-index:48;pointer-events:none;background:linear-gradient(180deg,rgba(255,186,80,.42),rgba(255,186,80,.12) 45%,rgba(255,186,80,0));opacity:0}\n" +
  "#milo-rp.charged .body{animation:milo-rp-flow 3s linear infinite,milo-rp-charged 1.2s ease-out 1}\n" +
  "@keyframes milo-rp-charged{0%{filter:brightness(1)}15%{filter:brightness(2) saturate(1.3)}40%{filter:brightness(1.5) saturate(1.15)}100%{filter:brightness(1)}}\n" +
  "#milo-rp.charged .tick.lit{animation:milo-rp-twinkle 1.2s ease-out 1}\n" +
  "@keyframes milo-rp-twinkle{20%{box-shadow:0 0 14px 5px rgba(255,210,100,1);background:#fff}50%{box-shadow:0 0 8px 2px rgba(255,210,100,.9)}}\n" +
  "#milo-rp .body::before{content:\"\";position:absolute;inset:0;background:linear-gradient(90deg,#ffc23d,#ffd86b);opacity:0;transition:opacity .6s ease}\n" +
  "#milo-rp.done .body::before{opacity:1}\n" +
  "#milo-rp.done .body{animation:milo-rp-flow 3s linear infinite,milo-rp-done 1.2s ease-out 1}\n" +
  "#milo-rp.done .body::after{opacity:0}\n" +
  "@keyframes milo-rp-done{30%{filter:brightness(1.35)}100%{filter:brightness(1)}}\n" +
  "#milo-rp-toast{position:fixed;top:12px;left:50%;transform:translate(-50%,-8px);z-index:51;font:600 13px/20px 'Saira','PingFang TC',sans-serif;letter-spacing:.5px;color:#7a3b00;background:#fff3d6;border:1px solid #ffd27a;border-radius:999px;padding:4px 14px;box-shadow:0 4px 14px rgba(255,150,50,.25);opacity:0;transition:opacity .35s,transform .35s;pointer-events:none;white-space:nowrap}\n" +
  "#milo-rp-toast.show{opacity:1;transform:translate(-50%,0)}\n" +
  "@media (prefers-color-scheme:dark){:root:not([data-theme=light]) #milo-rp-toast{color:#ffe2ad;background:#3a2a12;border-color:#7a5520}}\n" +
  ":root[data-theme=dark] #milo-rp-toast{color:#ffe2ad;background:#3a2a12;border-color:#7a5520}\n" +
  "@media (prefers-reduced-motion:reduce){#milo-rp .body{animation:none}#milo-rp-toast{transition:none}}\n" +
  "#milo-rp-confetti{position:fixed;inset:0;z-index:49;pointer-events:none;overflow:hidden}\n" +
  "#milo-rp-confetti i{position:absolute;top:-14px;border-radius:1px;will-change:transform,opacity}\n" +
  "#milo-rp-spark{position:fixed;left:0;top:0;width:0;height:0;z-index:52;pointer-events:none}\n" +
  "#milo-rp-spark b{position:absolute;left:0;top:0;font:400 10px/1 sans-serif;margin:-5px 0 0 -5px;text-shadow:0 0 6px rgba(255,190,80,.9);will-change:transform,opacity}\n" +
  "@media print{#milo-rp,#milo-rp-toast,#milo-rp-confetti,#milo-rp-spark,#milo-rp-aura{display:none}}\n";

export const PROGRESS_JS =
  '<script>/* milo 閱讀進度條 */(function(){function init(){' +
  'var bar=document.createElement("div");bar.id="milo-rp";bar.innerHTML=\'<div class="fill"><i class="body"><i class="sweep"></i></i></div>\';' +
  'var toast=document.createElement("div");toast.id="milo-rp-toast";' +
  'document.body.appendChild(bar);document.body.appendChild(toast);var fill=bar.firstChild,done=false,half=false,last=-1,raf=0,mt=0,tt=0,TK=[],lit={};'+
  'function say(s){toast.textContent=s;toast.classList.add("show");clearTimeout(tt);tt=setTimeout(function(){toast.classList.remove("show")},2200)}' +
  'var BD=fill.firstChild,RW=[12,9,15,8,11],S=18,EXT=4,ph=0,lt=0,cf=0,RM=window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches;' +
  'var ST="linear-gradient(90deg,transparent,#000 30%,rgba(0,0,0,.3) 58%,transparent 85%)";' +
  'function shape(){var k=Math.max(0,Math.min(1,(1-cf)/.04));if(k<=0){BD.style.right="0";BD.style.webkitMaskImage=BD.style.maskImage="none";return}' +
  'var s=S*k,x=EXT*k,img="linear-gradient(90deg,#000 0,#000 calc(100% - "+(s+4*k)+"px),rgba(0,0,0,.7) calc(100% - "+(s-4*k)+"px),rgba(0,0,0,.3) calc(100% - "+(x+4*k)+"px),transparent calc(100% - "+x+"px))",sz="100% 100%",ps="0 0";' +
  'for(var i=0;i<5;i++){var w=Math.max(0,Math.min(s,(RW[i]+3*Math.sin(ph+i*1.2))*k));img+=","+ST;sz+=","+w.toFixed(1)+"px 1px";ps+=",right "+(s-w).toFixed(1)+"px top "+i+"px"}' +
  'BD.style.right=(-x)+"px";BD.style.webkitMaskImage=BD.style.maskImage=img;BD.style.webkitMaskSize=BD.style.maskSize=sz;BD.style.webkitMaskPosition=BD.style.maskPosition=ps}' +
  'function wave(ts){var dt=lt?Math.min(.1,(ts-lt)/1000):0;lt=ts;if(!document.hidden){ph+=dt*2*Math.PI/(bar.classList.contains("moving")?.8:1.8);shape()}requestAnimationFrame(wave)}' +
'if(!RM)requestAnimationFrame(wave);' +
  'function confetti(){if(RM||!document.body.animate)return;var c=document.createElement("div");c.id="milo-rp-confetti";document.body.appendChild(c);' +
  'var C=["#ff6f61","#ff9a4c","#ffc23d","#ffe0a3","#ff8a7a"],H=innerHeight,W=innerWidth,n=W<600?40:64;' +
  'for(var i=0;i<n;i++){var e=document.createElement("i"),lg=Math.random()<.25,w=lg?3:4+Math.random()*3,h=lg?14+Math.random()*8:8+Math.random()*6,x=Math.random()*W,dx=(Math.random()-.5)*160,r=Math.random()*360,sp=(Math.random()<.5?-1:1)*(180+Math.random()*360);' +
  'e.style.cssText="left:"+x+"px;width:"+w+"px;height:"+h+"px;background:"+C[i%C.length];c.appendChild(e);' +
  'e.animate([{transform:"translate(0,0) rotate("+r+"deg) rotateX(0deg)",opacity:0},{opacity:1,offset:.08},{transform:"translate("+dx*.6+"px,"+H*.55+"px) rotate("+(r+sp*.6)+"deg) rotateX(360deg)",opacity:1,offset:.55},{transform:"translate("+dx+"px,"+H*1.02+"px) rotate("+(r+sp)+"deg) rotateX(540deg)",opacity:0}],' +
  '{duration:2600+Math.random()*1400,delay:(i%2?500:0)+Math.random()*500,easing:"cubic-bezier(.25,.6,.45,1)",fill:"forwards"})}' +
  'setTimeout(function(){c.remove()},5400)}' +
  'function spark(n,m){n=n||8;m=m||1;if(RM||!document.body.animate)return;var r=fill.getBoundingClientRect(),x=Math.max(16,Math.min(innerWidth-16,r.right)),c=document.createElement("div");c.id="milo-rp-spark";c.style.left=x+"px";c.style.top="3px";document.body.appendChild(c);' +
  'var C=["#ffc23d","#ffe0a3","#ff9a4c","#fff3d6"];for(var i=0;i<n;i++){var e=document.createElement("b"),a=(15+i*150/(n-1)+(Math.random()-.5)*14)*Math.PI/180,d=(34+Math.random()*40)*m,s=(.7+Math.random()*.7)*m;' +
  'e.textContent="✦";e.style.color=C[i%C.length];e.style.fontSize=(8+Math.random()*6)+"px";c.appendChild(e);' +
  'e.animate([{transform:"translate(0,0) scale(.2) rotate(0deg)",opacity:0},{transform:"translate("+Math.cos(a)*d*.55+"px,"+Math.sin(a)*d*.55+"px) scale("+s+") rotate(45deg)",opacity:1,offset:.35},{transform:"translate("+Math.cos(a)*d+"px,"+(Math.sin(a)*d+8)+"px) scale("+s*.5+") rotate(90deg)",opacity:0}],' +
  '{duration:(900+Math.random()*400)*(m<1?.75:1),delay:Math.random()*120,easing:"cubic-bezier(.2,.7,.3,1)",fill:"forwards"})}setTimeout(function(){c.remove()},1800)}' +
  'function sweep(){var sw=BD.firstChild,w=BD.getBoundingClientRect().width;if(RM||!sw.animate){say("過半了，繼續加油 ✦");return}bar.classList.add("charging");' +
  'var K=[{transform:"translateX(-140px)",opacity:0},{opacity:1,offset:.12},{opacity:1,offset:.88},{transform:"translateX("+(w-60)+"px)",opacity:0}];' +
  'sw.animate(K,{duration:1300,easing:"cubic-bezier(.5,0,.2,1)"});var s2=sw.cloneNode();BD.appendChild(s2);s2.animate(K,{duration:1300,delay:220,easing:"cubic-bezier(.5,0,.2,1)"});setTimeout(function(){s2.remove()},1700);' +
  'var au=document.createElement("div");au.id="milo-rp-aura";document.body.appendChild(au);' +
  'au.animate([{opacity:0},{opacity:.45,offset:.5},{opacity:.45,offset:.72},{opacity:1,offset:.8},{opacity:0}],{duration:2700,easing:"ease-out",fill:"forwards"});setTimeout(function(){au.remove()},2800);' +
  'setTimeout(function(){bar.classList.remove("charging");bar.classList.add("charged");say("過半了，繼續加油 ✦");setTimeout(function(){bar.classList.remove("charged")},1250)},1350)}' +
  'function panel(){var ps=document.querySelectorAll(\'[id^="panel-"]\');for(var i=0;i<ps.length;i++){if(ps[i].offsetParent!==null)return ps[i]}return document.querySelector("main")||document.body}' +
  'function len(p){var top=p.getBoundingClientRect().top+scrollY,end=document.documentElement.scrollHeight-innerHeight-top;return Math.max(1,Math.min(p.offsetHeight-innerHeight*.6,end))}' +
  'function ticks(){TK=[];var old=bar.querySelectorAll(".tick");for(var i=0;i<old.length;i++)old[i].remove();var p=panel(),top=p.getBoundingClientRect().top+scrollY,L=len(p),hs=p.querySelectorAll("h2");' +
  'for(var j=0;j<hs.length;j++){var f=(hs[j].getBoundingClientRect().top+scrollY-top)/L;if(f>.02&&f<.98){var t=document.createElement("i");t.className="tick"+(lit[TK.length]?" lit":"");t.style.left=(f*100)+"%";bar.appendChild(t);TK.push({f:f,el:t})}}}' +
  'function upd(){raf=0;var p=panel(),f=Math.min(1,Math.max(0,-p.getBoundingClientRect().top/len(p)));fill.style.width=(f*100)+"%";cf=f;if(RM)shape();' +
  'if(last>=0&&last<.5&&f>=.5&&f<.995&&!half){half=true;sweep()}' +
  'if(f<.45)half=false;' +
  'if(last>=0)for(var q=0;q<TK.length;q++){var tf=TK[q].f;if(!lit[q]&&last<tf&&f>=tf){lit[q]=1;TK[q].el.classList.add("lit");if(Math.abs(tf-.5)>.04&&f<.98)spark(5,.7)}}' +
  'if(f>=.995&&!done){done=true;bar.classList.add("done");say("讀完了，辛苦了 ✦");confetti()}' +
  'else if(f<.97&&done){done=false;bar.classList.remove("done")}last=f}' +
  'function req(){if(!raf)raf=requestAnimationFrame(upd)}' +
  'addEventListener("scroll",function(){req();bar.classList.add("moving");clearTimeout(mt);mt=setTimeout(function(){bar.classList.remove("moving")},500)},{passive:true});' +
  'addEventListener("resize",function(){ticks();req()});addEventListener("load",function(){ticks();req()});' +
  'var rs=document.querySelectorAll(".tab-r");for(var k=0;k<rs.length;k++)rs[k].addEventListener("change",function(){done=false;half=false;last=-1;lit={};bar.classList.remove("done");setTimeout(function(){ticks();upd()},50)});' +
  'ticks();upd()}if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init()})();</script>';

// ── 文章標籤（2026-11-22 與使用者確認）：把 <meta name="keywords"> 顯示成資訊框下方的一排標籤 ──
// 「原文學習」「影片學習」與資料夾重複，只在畫面上省略（搜尋照樣比對）。
// 點標籤：在導覽頁的預覽框裡 → 通知導覽頁直接搜尋；單獨開啟 → 回到導覽頁並帶 ?q=標籤 搜尋。
export const TAGS_CSS =
  "\n/* ── milo 文章標籤（收件匣同步自動加入，請勿手改） ── */\n" +
  ".milo-tags{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0 4px}\n" +
  ".milo-tags a{font-size:12px;line-height:20px;letter-spacing:.5px;padding:2px 10px;border-radius:999px;background:rgba(127,127,127,.12);color:inherit;text-decoration:none;opacity:.8;transition:opacity .2s,background .2s}\n" +
  ".milo-tags a::before{content:\"#\";margin-right:2px;opacity:.55}\n" +
  ".milo-tags a:hover,.milo-tags a:focus-visible{opacity:1;background:rgba(255,138,76,.18)}\n" +
  "@media print{.milo-tags{display:none}}\n";

export const TAGS_JS =
  '<script>/* milo 文章標籤 */(function(){function go(){' +
  'var m=document.querySelector(\'meta[name="keywords"]\');if(!m||document.querySelector(".milo-tags"))return;' +
  'var skip={"原文學習":1,"影片學習":1},tags=m.content.split(/[,，]/).map(function(s){return s.trim()}).filter(function(t){return t&&!skip[t]});if(!tags.length)return;' +
  'var nav=document.createElement("nav");nav.className="milo-tags";nav.setAttribute("aria-label","標籤");' +
  'function host(){try{var p=window.parent;if(p!==window&&p.location.origin===location.origin&&p.document.getElementById("q"))return p}catch(e){}return null}' +
  'tags.forEach(function(t){var a=document.createElement("a");a.href="../?q="+encodeURIComponent(t);a.textContent=t;' +
  'a.addEventListener("click",function(e){var p=host();if(p){e.preventDefault();p.postMessage({milo:"tag",q:t},location.origin)}});nav.appendChild(a)});' +
  'var at=document.querySelector(".meta")||document.querySelector("h1");if(at)at.parentNode.insertBefore(nav,at.nextSibling)}' +
  'if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",go);else go()})();</script>';

// ── 暗色模式：行內樣式（style="background:#…"）的顏色 ──
// 頁面 CSS 蓋不過行內樣式，所以用屬性選擇器加 !important 覆寫；原文學習與影片學習共用。
// 新增對照後，兩邊 sync.mjs 的 VERSION 都要 +1。
// 背景：淺色 → 暗色；文字：深色或偏暗的灰 → 暗色版文字色。值用 D 的 key（見各 sync.mjs 的 D）。
export const INLINE_BG = { "#ffffff": "surf", "#fff": "surf", "#fafafa": "surf", "#f7fafc": "surf", "#f5f5f5": "surf", "#f5f7fa": "surf", "#f2f2f2": "cell", "#f0f2f5": "cell", "#eef2f6": "cell", "#f3f8fc": "blueBg", "#eaf3fb": "blueBg", "#e8f1fa": "blueBg" };
export const INLINE_FG = { "#1a1a1a": "ink", "#222": "ink", "#222222": "ink", "#333": "ink", "#333333": "ink", "#2d3142": "ink", "#555": "ink2", "#555555": "ink2", "#5a6580": "ink2", "#5b6b82": "ink2", "#666": "ink2", "#666666": "ink2", "#777": "ink3", "#888": "ink3" };
// 這些顏色在暗色背景上也看得清楚，不必處理（例如強調藍的左框線）
const INLINE_SAFE = new Set(["#1d9bf0", "#1d6fb8", "#c97a2c", "#2f7d4a", "#c0392b"]);

export function inlineDarkRules(D) {
  const val = (k) => (k === "blueBg" ? "rgba(29,155,240,.10)" : D[k]);
  const sel = (prop, c) => [`${prop}:${c}`, `${prop}: ${c}`].map((x) => `[style*="${x}" i]`);
  let out = "";
  for (const [c, k] of Object.entries(INLINE_BG))
    for (const prop of ["background", "background-color"]) for (const s of sel(prop, c)) out += `${s}{background:${val(k)}!important}`;
  for (const [c, k] of Object.entries(INLINE_FG)) for (const s of sel("color", c)) out += `${s}{color:${val(k)}!important}`;
  return out;
}

// 掃描行內樣式裡沒有對照的顏色，給 darkGaps 的報告用
// 用顏色名稱寫的淺色（white、whitesmoke…），hex 掃描抓不到，另外列
export const NAMED_LIGHT = /\b(white|whitesmoke|snow|ghostwhite|aliceblue|azure|ivory|linen|beige|seashell|honeydew|mintcream|lavender|lightgr[ae]y|gainsboro|lightyellow|lightcyan|floralwhite|oldlace)\b/gi;

export function inlineGaps(t) {
  const miss = new Set();
  for (const [, st] of t.matchAll(/\sstyle=["']([^"']*)["']/gi))
    for (const [, prop, v] of st.matchAll(/(?:^|;)\s*(background(?:-color)?|color)\s*:\s*([^;]+)/gi))
      for (const c of [...(v.match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi) || []), ...(v.match(NAMED_LIGHT) || [])]) {
        const k = c.toLowerCase(), isBg = /^background/i.test(prop);
        if (INLINE_SAFE.has(k) || (isBg ? INLINE_BG[k] : INLINE_FG[k])) continue;
        miss.add(`${isBg ? "背景" : "文字"} ${c}`);
      }
  // 樣式表裡用顏色名稱寫的淺色
  const css = [...t.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join("\n");
  for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g))
    for (const m of body.matchAll(/(?:^|;)\s*(background(?:-color)?|color|border(?:-[a-z]+)?)\s*:\s*([^;]+)/gi))
      for (const c of m[2].match(NAMED_LIGHT) || []) miss.add(`${sel.trim().slice(0, 40)} 的 ${c}`);
  for (const [, c] of t.matchAll(/\s(?:fill|stroke)=["']([a-z]+)["']/gi)) if (NAMED_LIGHT.test(c)) { NAMED_LIGHT.lastIndex = 0; miss.add(`圖解 ${c}`); }
  NAMED_LIGHT.lastIndex = 0;
  return miss.size ? [`暗色模式可能未涵蓋的行內樣式或具名顏色：${[...miss].slice(0, 8).map((x) => "`" + x + "`").join("、")}`] : [];
}

// ── 暗色模式：圖解顏色自動換算 ──
// 對照表（各 sync.mjs 的 SVG_MAP）沒有的 fill／stroke 顏色，依明度自動換成暗色版，保留色相：
// 淺色底 → 比卡片略亮的深色底；中間色 → 明度對調；深色字或線 → 淺色。半透明的深墨色 → 半透明米白，半透明藍 → 半透明亮藍。
// 有明確設計意圖的顏色（例如色票示範）仍應放進 SVG_MAP 或 SVG_KEEP，對照表優先於自動換算。
function parseColor(c) {
  c = c.trim().toLowerCase();
  let m = c.match(/^#([0-9a-f]{3,8})$/);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((x) => x + x).join("");
    const n = (i) => parseInt(h.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
  }
  m = c.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+%?)\s*)?\)$/);
  if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : +m[4] };
  return null;
}
function rgb2hsl({ r, g, b }) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return { h: 0, s: 0, l };
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h / 6, s, l };
}
function hsl2hex({ h, s, l }) {
  const f = (p, q, t) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  let r, g, b;
  if (s === 0) r = g = b = l;
  else { const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; r = f(p, q, h + 1 / 3); g = f(p, q, h); b = f(p, q, h - 1 / 3); }
  return "#" + [r, g, b].map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
}
export function autoDarkColor(c) {
  const p = parseColor(c);
  if (!p) return null;
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const hsl = rgb2hsl(p);
  if (p.a < 1) {
    if (p.a === 0) return "transparent";
    const blue = p.b > p.r + 60 && hsl.s > 0.35;
    if (blue) return `rgba(111,177,236,${+clamp(p.a * 1.3, 0.04, 1).toFixed(3)})`;
    if (hsl.l < 0.5) return `rgba(236,230,216,${+clamp(p.a * 0.9, 0.03, 1).toFixed(3)})`;
    return `rgba(30,28,22,${+p.a.toFixed(3)})`;
  }
  let { h, s, l } = hsl;
  if (l >= 0.85) { l = 0.13 + (1 - l) * 0.55; s *= 0.5; }
  else if (l >= 0.7) l = clamp(1 - l, 0.2, 0.32); // 淺邊框、淺色塊
  else if (l >= 0.5) l = clamp(1.15 - l, 0.5, 0.62); // 中間灰：多是次要文字或線條，暗色下要看得到
  else { l = clamp(1.05 - l, 0.6, 0.88); s = Math.min(s, 0.75); }
  return hsl2hex({ h, s, l });
}
// 收集頁面圖解裡不在 known（小寫）中的 fill／stroke 顏色，產生暗色覆寫規則（未加範圍前綴）
export function autoSvgRules(html, known) {
  const seen = new Map();
  const t = html.replace(/data:[a-z0-9.+\/-]+;base64,[A-Za-z0-9+\/=\s]+/gi, "data:");
  for (const [, attr, c] of t.matchAll(/\s(fill|stroke)=["']([^"']+)["']/gi)) {
    const k = c.trim();
    if (known.has(k.toLowerCase()) || k.startsWith("url(") || seen.has(k)) continue;
    const to = autoDarkColor(k);
    if (to) seen.set(k, to);
  }
  let out = "";
  for (const [from, to] of seen) out += `svg [fill="${from}" i]{fill:${to}}svg [stroke="${from}" i]{stroke:${to}}`;
  return { rules: out, count: seen.size };
}
