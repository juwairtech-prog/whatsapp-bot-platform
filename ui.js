// واجهة «بوت حڪيم»: التصميم المشترك وأدوات قراءة النماذج
export const BRAND = 'بوت حڪيم';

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
@media (max-width:520px){h1{font-size:1.3rem}.card{padding:15px}}
`;

const FONT = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap" rel="stylesheet">`;

function head(title) {
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#0f2e2e">
<title>${esc(title)} | ${BRAND}</title>${FONT}<style>${CSS}</style></head>`;
}

const CUSTOMER_TABS = [
  ['/whatsapp', 'الرئيسية'],
  ['/rules', 'التخصيصات'],
  ['/keys', 'مفاتيح الذكاء'],
  ['/account', 'اشتراكي'],
];
const ADMIN_TABS = [
  ['/customers', 'العملاء'],
  ['/account', 'حسابي'],
];

export function page(user, active, title, body, { flash } = {}) {
  const tabs = (user.role === 'admin' ? ADMIN_TABS : CUSTOMER_TABS)
    .map(([href, name]) => `<a href="${href}"${href === active ? ' class="on" aria-current="page"' : ''}>${name}</a>`)
    .join('');
  const notice = flash ? `<div class="alert ${flash.type || 'ok'}" role="status">${esc(flash.text)}</div>` : '';
  return `${head(title)}<body>
<header class="top"><div class="top-in">
  <a class="brand" href="/dashboard">${LOGO}<span>${BRAND}</span></a>
  <form method="post" action="/logout"><button class="ghost">خروج</button></form>
</div></header>
<nav class="tabs" aria-label="القائمة"><div class="tabs-in">${tabs}</div></nav>
<main>${notice}${body}</main></body></html>`;
}

export function authPage(title, body) {
  return `${head(title)}<body><div class="auth"><div class="auth-card">
<div class="auth-brand">${LOGO}<b>${BRAND}</b><span class="muted">يحل أسئلة طلابك على واتساب تلقائيًا</span></div>
${body}</div></div></body></html>`;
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
