// واجهة «بوت حڪيم»: التصميم المشترك وأدوات قراءة النماذج
export const BRAND = 'بوت حڪيم';

// التواصل مع الإدارة (يمكن تغييرها من متغيرات Railway)
export const SUPPORT = {
  whatsapp: String(process.env.SUPPORT_WHATSAPP || '967770726847').replace(/\D/g, ''),
  telegram: String(process.env.SUPPORT_TELEGRAM || 'kemo21a').replace(/^@/, '').replace(/[^\w]/g, ''),
};

const WA_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.6.3-.2.2-.8.8-.8 2s.8 2.3.9 2.5c.1.2 1.6 2.5 4 3.5 1.5.6 2.1.7 2.8.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>';
const TG_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M21.9 4.6 18.7 19.7c-.2 1-.9 1.3-1.7.8l-4.8-3.5-2.3 2.2c-.3.3-.5.5-1 .5l.3-4.9 8.9-8c.4-.3-.1-.5-.6-.2l-11 6.9-4.7-1.5c-1-.3-1-1 .2-1.5L20.5 3.4c.8-.3 1.6.2 1.4 1.2z"/></svg>';

// أزرار تواصل مباشرة مع الإدارة (واتساب برسالة جاهزة + تلجرام)
export function contactButtons(message = 'مرحبًا، أحتاج مساعدة في بوت حڪيم') {
  return `<div class="actions contact">
    <a class="btn wa" href="https://wa.me/${SUPPORT.whatsapp}?text=${encodeURIComponent(message)}" target="_blank" rel="noopener">${WA_SVG} واتساب الإدارة</a>
    <a class="btn tg" href="https://t.me/${SUPPORT.telegram}" target="_blank" rel="noopener">${TG_SVG} تلجرام الإدارة</a>
  </div>`;
}

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}

// شعار: بومة هندسية بسيطة (رمز الحكمة)
export const LOGO = `<svg class="logo" viewBox="0 0 48 48" aria-hidden="true">
  <rect width="48" height="48" rx="14" fill="var(--gold)"/>
  <path d="M12 15l6 4h12l6-4v17c0 6-5 10-12 10S12 38 12 32z" fill="var(--ink)"/>
  <circle cx="19" cy="26" r="5" fill="var(--paper)"/><circle cx="29" cy="26" r="5" fill="var(--paper)"/>
  <circle cx="19" cy="26" r="2.2" fill="var(--ink)"/><circle cx="29" cy="26" r="2.2" fill="var(--ink)"/>
  <path d="M22 32l2 3 2-3z" fill="var(--gold)"/>
</svg>`;

export const CSS = `
:root{--ink:#0f2e2e;--ink-2:#1d4a49;--gold:#d8a93b;--gold-soft:#f6ead0;--paper:#fbf9f4;--bg:#f1eee6;
--line:#e2ddd0;--muted:#5f6b6a;--ok:#1f7a4d;--ok-soft:#e3f3ea;--warn:#8a5a00;--warn-soft:#fff3d6;
--bad:#a3243b;--bad-soft:#fbe7eb;--radius:18px;--shadow:0 1px 2px #0f2e2e14,0 8px 24px -12px #0f2e2e33}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.7 "IBM Plex Sans Arabic",system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif}
a{color:var(--ink-2)}
.logo{width:38px;height:38px;flex:none}
header.top{background:var(--ink);color:#fff;position:sticky;top:0;z-index:5}
.top-in{width:min(100% - 24px,980px);margin:auto;display:flex;align-items:center;gap:12px;padding:10px 0}
.brand{display:flex;align-items:center;gap:10px;font-weight:700;font-size:1.15rem;color:#fff;text-decoration:none}
.top-in form{margin-inline-start:auto}
.ghost{background:transparent;border:1px solid #ffffff40;color:#fff;min-height:38px;padding:4px 14px;border-radius:10px;font:inherit;cursor:pointer}
nav.tabs{background:var(--ink-2)}
.tabs-in{width:min(100% - 24px,980px);margin:auto;display:flex;gap:4px;overflow-x:auto;scrollbar-width:none}
.tabs-in a{color:#d9e6e4;text-decoration:none;padding:11px 12px;white-space:nowrap;border-bottom:3px solid transparent;font-weight:500}
.tabs-in a.on{color:#fff;border-color:var(--gold)}
main{width:min(100% - 24px,980px);margin:auto;padding:22px 0 64px}
h1{font-size:1.5rem;margin:0 0 4px} h2{font-size:1.12rem;margin:0 0 12px} h3{font-size:1rem;margin:0 0 6px}
.sub{color:var(--muted);margin:0 0 18px}
.card{background:var(--paper);border:1px solid var(--line);border-radius:var(--radius);padding:18px;margin-bottom:14px;box-shadow:var(--shadow)}
.grid{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(240px,1fr))}
.stats{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));margin-bottom:14px}
.stat{background:var(--paper);border:1px solid var(--line);border-radius:14px;padding:12px 14px}
.stat b{display:block;font-size:1.6rem;line-height:1.2}
.stat span{color:var(--muted);font-size:.9rem}
label{display:block;font-weight:600;margin:10px 0 4px}
.hint{color:var(--muted);font-size:.88rem;font-weight:400;margin:2px 0 0}
input,select,textarea{width:100%;font:inherit;color:inherit;background:#fff;border:1px solid #cfc8b8;border-radius:12px;padding:10px 12px;min-height:46px}
textarea{min-height:110px;resize:vertical}
input:focus,select:focus,textarea:focus{outline:3px solid #d8a93b55;border-color:var(--gold)}
.check{display:flex;align-items:center;gap:10px;font-weight:500;margin:10px 0}
.check input{width:22px;height:22px;min-height:0;accent-color:var(--ink-2)}
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.row>*{flex:1 1 160px}
button,.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;font:inherit;font-weight:600;min-height:46px;padding:8px 18px;border-radius:12px;border:0;cursor:pointer;text-decoration:none;background:var(--ink);color:#fff}
button.gold,.btn.gold{background:var(--gold);color:var(--ink)}
button.soft,.btn.soft{background:var(--gold-soft);color:var(--ink)}
button.danger{background:var(--bad-soft);color:var(--bad)}
button.small,.btn.small{min-height:36px;padding:4px 12px;font-size:.9rem;border-radius:10px}
.actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}
.actions form{margin:0}
.chip{display:inline-block;padding:2px 10px;border-radius:999px;font-size:.82rem;font-weight:600;background:#ece8dd;color:var(--muted)}
.chip.ok{background:var(--ok-soft);color:var(--ok)} .chip.warn{background:var(--warn-soft);color:var(--warn)} .chip.bad{background:var(--bad-soft);color:var(--bad)}
.alert{border-radius:14px;padding:12px 14px;margin-bottom:14px;font-weight:500}
.alert.ok{background:var(--ok-soft);color:var(--ok)} .alert.bad{background:var(--bad-soft);color:var(--bad)} .alert.warn{background:var(--warn-soft);color:var(--warn)}
.list{list-style:none;margin:0;padding:0}
.list>li{border-top:1px solid var(--line);padding:14px 0}
.list>li:first-child{border-top:0;padding-top:4px}
.item-head{display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap}
.meta{color:var(--muted);font-size:.9rem}
.code{font:700 2rem/1.2 ui-monospace,monospace;letter-spacing:.12em;text-align:center;background:#fff;border:2px dashed var(--gold);border-radius:14px;padding:14px;margin:12px 0}
.qr{display:block;margin:12px auto;background:#fff;padding:10px;border-radius:12px;max-width:280px;width:100%}
.steps{counter-reset:s;list-style:none;padding:0;margin:0}
.steps li{counter-increment:s;position:relative;padding:10px 44px 10px 0;border-top:1px solid var(--line)}
.steps li:first-child{border-top:0}
.steps li::before{content:counter(s);position:absolute;right:0;top:10px;width:32px;height:32px;border-radius:50%;display:grid;place-items:center;background:var(--gold-soft);font-weight:700}
.steps li.done::before{content:"✓";background:var(--ok-soft);color:var(--ok)}
details{border:1px solid var(--line);border-radius:14px;padding:4px 14px;margin:10px 0;background:#fff}
details summary{cursor:pointer;font-weight:600;padding:8px 0}
.provider{display:flex;gap:10px;align-items:center;justify-content:space-between;border:1px solid var(--line);border-radius:14px;padding:12px;background:#fff;margin-bottom:8px;flex-wrap:wrap}
.muted{color:var(--muted)}
.center{text-align:center}
.auth{min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:20px}
.auth-card{width:min(100%,440px)}
.auth-brand{display:flex;flex-direction:column;align-items:center;gap:8px;margin-bottom:14px;text-align:center}
.auth-brand .logo{width:64px;height:64px}
.auth-brand b{font-size:1.6rem}
.btn.wa{background:#1f9d55;color:#fff}.btn.tg{background:#2a8fd0;color:#fff}
.contact .btn{flex:1 1 150px}
.tip{display:flex;gap:10px;align-items:flex-start;background:#fff;border:1px dashed var(--gold);border-radius:14px;padding:10px 12px;margin:10px 0;font-size:.92rem}
.tip::before{content:"💡";flex:none}
.install{display:none;align-items:center;gap:12px;background:var(--ink);color:#fff;border-radius:16px;padding:12px 14px;margin-bottom:14px;box-shadow:var(--shadow)}
.install.show{display:flex}
.install img{width:44px;height:44px;border-radius:12px;flex:none}
.install p{margin:0;font-size:.9rem;color:#d9e6e4}
.install .x{background:transparent;color:#d9e6e4;min-height:36px;padding:4px 8px;font-size:1.1rem}
.spin{width:16px;height:16px;border:2px solid currentColor;border-inline-end-color:transparent;border-radius:50%;display:inline-block;animation:sp .7s linear infinite}
@keyframes sp{to{transform:rotate(360deg)}}
.alert{transition:opacity .4s}
.toc{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px}
.toc a{background:var(--paper);border:1px solid var(--line);border-radius:999px;padding:6px 12px;text-decoration:none;font-size:.9rem}
.guide h2{scroll-margin-top:120px}
.guide ol,.guide ul{padding-inline-start:22px;margin:6px 0}
.guide li{margin:4px 0}
kbd{background:#fff;border:1px solid var(--line);border-bottom-width:2px;border-radius:6px;padding:0 6px;font:inherit;font-size:.88em}
.result{white-space:pre-wrap;background:#fff;border:1px solid var(--line);border-radius:14px;padding:14px;font-size:1.02rem}
nav.tabs svg{width:22px;height:22px;flex:none}
.tabs-in a{display:flex;align-items:center;gap:6px}
@media (max-width:720px){
  nav.tabs{position:fixed;bottom:0;inset-inline:0;z-index:6;background:var(--paper);border-top:1px solid var(--line);padding-bottom:env(safe-area-inset-bottom)}
  .tabs-in{width:100%;justify-content:space-around;gap:0}
  .tabs-in a{flex:1;flex-direction:column;gap:2px;color:var(--muted);font-size:.72rem;padding:8px 2px 7px;border-bottom:0;border-top:3px solid transparent;text-align:center}
  .tabs-in a.on{color:var(--ink);border-top-color:var(--gold);border-bottom:0}
  main{padding-bottom:96px}
}
@media (max-width:520px){h1{font-size:1.3rem}.card{padding:15px}}
`;

const FONT = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap" rel="stylesheet">`;

function head(title) {
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="theme-color" content="#0f2e2e">
<link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="/icons/icon192.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="حڪيم"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<title>${esc(title)} | ${BRAND}</title>${FONT}<style>${CSS}</style></head>`;
}

const I = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  home: I('<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>'),
  rules: I('<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>'),
  key: I('<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M15 8l2 2"/>'),
  guide: I('<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M9 7h6M9 11h6"/>'),
  user: I('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>'),
  people: I('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c1-3.5 3.5-5.5 6.5-5.5s5.5 2 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c1.8.7 3 2.4 3.5 5.2"/>'),
};
const CUSTOMER_TABS = [
  ['/whatsapp', 'الرئيسية', ICON.home],
  ['/rules', 'التخصيصات', ICON.rules],
  ['/keys', 'المفاتيح', ICON.key],
  ['/guide', 'الشرح', ICON.guide],
  ['/account', 'حسابي', ICON.user],
];
const ADMIN_TABS = [
  ['/customers', 'العملاء', ICON.people],
  ['/guide', 'الشرح', ICON.guide],
  ['/account', 'حسابي', ICON.user],
];

// سكربت مشترك: تثبيت التطبيق، مؤشر التحميل في الأزرار، إخفاء الرسائل
const APP_JS = `<script>
(() => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const bar = document.getElementById('install');
  const key = 'hk-install-hide';
  const hidden = () => { try { return Date.now() < Number(localStorage.getItem(key) || 0); } catch { return false; } };
  let deferred = null;
  if (bar && !standalone && (bar.dataset.force === '1' || !hidden())) {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    if (ios) {
      bar.querySelector('p').textContent = 'من سفاري: اضغط زر المشاركة ⬆️ ثم «إضافة إلى الشاشة الرئيسية».';
      bar.querySelector('.go').remove();
      bar.classList.add('show');
    }
    addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; bar.classList.add('show'); });
    bar.querySelector('.go')?.addEventListener('click', async () => {
      if (!deferred) return;
      deferred.prompt();
      await deferred.userChoice.catch(() => {});
      deferred = null; bar.classList.remove('show');
    });
    bar.querySelector('.x').addEventListener('click', () => {
      try { localStorage.setItem(key, String(Date.now() + 7 * 864e5)); } catch {}
      bar.classList.remove('show');
    });
  }
  addEventListener('appinstalled', () => bar?.classList.remove('show'));
  document.addEventListener('submit', (e) => {
    const f = e.target;
    if (e.defaultPrevented || f.method.toLowerCase() !== 'post') return;
    const b = e.submitter || f.querySelector('button');
    if (!b) return;
    setTimeout(() => { b.disabled = true; b.dataset.t = b.innerHTML; b.innerHTML = '<span class="spin"></span> جارٍ…'; }, 0);
  });
  const u = new URL(location.href);
  if (u.searchParams.has('m')) {
    u.searchParams.delete('m'); u.searchParams.delete('t');
    history.replaceState(null, '', u.pathname + (u.search || '') + u.hash);
    setTimeout(() => document.querySelectorAll('.alert.flash').forEach((a) => { a.style.opacity = '0'; setTimeout(() => a.remove(), 400); }), 6000);
  }
})();
</script>`;

const INSTALL_BAR = (force) => `<div class="install" id="install" data-force="${force ? 1 : 0}" role="region" aria-label="تثبيت التطبيق">
  <img src="/icons/icon192.png" alt=""><div style="flex:1"><b>ثبّت تطبيق «بوت حڪيم»</b><p>افتح لوحتك بضغطة من الشاشة الرئيسية بدل الرابط.</p></div>
  <button class="gold small go" type="button">تثبيت</button><button class="x" type="button" aria-label="إخفاء">✕</button></div>`;

export function page(user, active, title, body, { flash, install } = {}) {
  const tabs = (user.role === 'admin' ? ADMIN_TABS : CUSTOMER_TABS)
    .map(([href, name, icon]) => `<a href="${href}"${href === active ? ' class="on" aria-current="page"' : ''}>${icon}<span>${name}</span></a>`)
    .join('');
  const notice = (flash ? `<div class="alert flash ${flash.type || 'ok'}" role="status">${esc(flash.text)}</div>` : '')
    + INSTALL_BAR(install);
  return `${head(title)}<body>
<header class="top"><div class="top-in">
  <a class="brand" href="/dashboard">${LOGO}<span>${BRAND}</span></a>
  <form method="post" action="/logout"><button class="ghost">خروج</button></form>
</div></header>
<nav class="tabs" aria-label="القائمة"><div class="tabs-in">${tabs}</div></nav>
<main>${notice}${body}</main>${APP_JS}</body></html>`;
}

export function authPage(title, body) {
  return `${head(title)}<body><div class="auth"><div class="auth-card">
<div class="auth-brand">${LOGO}<b>${BRAND}</b><span class="muted">يحل أسئلة طلابك على واتساب تلقائيًا</span></div>
${INSTALL_BAR(false)}
${body}</div></div>${APP_JS}</body></html>`;
}

export function send(res, html, status = 200) {
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(html);
}

export function redirect(res, location, flash) {
  const url = flash ? `${location}${location.includes('?') ? '&' : '?'}m=${encodeURIComponent(flash.text)}&t=${flash.type || 'ok'}` : location;
  res.writeHead(303, { Location: url });
  res.end();
}

// رسالة بعد التحويل (من رابط الصفحة)
export function flashFrom(req) {
  const q = new URL(req.url, 'http://x').searchParams;
  const text = q.get('m');
  if (!text) return undefined;
  const type = ['ok', 'bad', 'warn'].includes(q.get('t')) ? q.get('t') : 'ok';
  return { text: text.slice(0, 300), type };
}

export function sameOrigin(req, publicOrigin) {
  return !!publicOrigin && req.headers.origin === publicOrigin;
}

export async function readBody(req, limit = 64 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error('البيانات أكبر من المسموح.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function readForm(req, limit) {
  const type = req.headers['content-type']?.split(';')[0].trim();
  if (type !== 'application/x-www-form-urlencoded') throw new Error('تعذّر قراءة النموذج.');
  return new URLSearchParams((await readBody(req, limit)).toString('utf8'));
}

// قراءة نموذج multipart (لرفع ملف PDF) — حقول نصية + ملف واحد
export async function readMultipart(req, limit) {
  const type = req.headers['content-type'] || '';
  if (!type.startsWith('multipart/form-data')) {
    return { fields: Object.fromEntries(await readForm(req, limit)), file: null };
  }
  const boundary = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(type);
  if (!boundary) throw new Error('تعذّر قراءة النموذج.');
  const body = await readBody(req, limit);
  const sep = Buffer.from(`--${boundary[1] || boundary[2]}`);
  const fields = {};
  let file = null;

  let pos = body.indexOf(sep);
  while (pos !== -1) {
    const start = pos + sep.length;
    if (body.subarray(start, start + 2).toString() === '--') break;
    const next = body.indexOf(sep, start);
    if (next === -1) break;
    const part = body.subarray(start + 2, next - 2); // تخطي \r\n
    const headerEnd = part.indexOf('\r\n\r\n');
    if (headerEnd !== -1) {
      const headers = part.subarray(0, headerEnd).toString('utf8');
      const content = part.subarray(headerEnd + 4);
      const name = /name="([^"]*)"/i.exec(headers)?.[1];
      const filename = /filename="([^"]*)"/i.exec(headers)?.[1];
      if (name) {
        if (filename !== undefined) {
          if (content.length) file = { field: name, filename, data: content };
        } else {
          fields[name] = content.toString('utf8');
        }
      }
    }
    pos = next;
  }
  return { fields, file };
}

export function fmtDate(sec) {
  if (!sec) return '';
  return new Date(sec * 1000).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', {
    timeZone: 'Asia/Riyadh', year: 'numeric', month: 'short', day: 'numeric',
  });
}

export function fmtDateTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('ar-SA-u-ca-gregory-nu-latn', {
    timeZone: 'Asia/Riyadh', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

// وصف حالة الاشتراك
export function subscriptionInfo(user) {
  const now = Math.floor(Date.now() / 1000);
  if (user.status === 'suspended') return { chip: 'bad', text: 'موقوف', detail: 'الحساب موقوف من المدير.' };
  if (user.expires_at === null || user.expires_at === undefined) {
    return { chip: 'ok', text: 'فعّال — بدون حد', detail: 'الاشتراك مفتوح بلا تاريخ انتهاء.' };
  }
  const left = user.expires_at - now;
  if (left <= 0) {
    const created = Math.floor(Date.parse(`${String(user.created_at).replace(' ', 'T')}Z`) / 1000);
    const pending = Math.abs(user.expires_at - created) < 120;
    return pending
      ? { chip: 'warn', text: 'بانتظار التفعيل', detail: 'حسابك جاهز. سيعمل البوت بعد أن يفعّل المدير اشتراكك.' }
      : { chip: 'bad', text: 'منتهي', detail: `انتهى الاشتراك في ${fmtDate(user.expires_at)}. تواصل مع المدير للتجديد.` };
  }
  const days = Math.ceil(left / 86400);
  return {
    chip: days <= 3 ? 'warn' : 'ok',
    text: days <= 1 ? 'ينتهي خلال يوم' : `باقي ${days} يوم`,
    detail: `ينتهي الاشتراك في ${fmtDate(user.expires_at)}.`,
    days,
  };
}
