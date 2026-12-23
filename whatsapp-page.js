import qrTerminal from 'qrcode-terminal';
import { beginWhatsAppLink, disconnectWhatsApp, getLinkStatus, setLabelName } from './whatsapp-link.js';

const messages = {
  idle: 'اختر طريقة ربط واتساب للأعمال.',
  connecting: 'جارٍ الاتصال بواتساب…',
  waiting_qr: 'افتح واتساب للأعمال ← الأجهزة المرتبطة ← ربط جهاز، ثم امسح الرمز.',
  waiting_code: 'افتح واتساب للأعمال ← الأجهزة المرتبطة ← ربط جهاز ← الربط برقم الهاتف، ثم أدخل الكود.',
  connected: 'واتساب متصل والبوت يعمل.',
  closed: 'أُغلق الاتصال. يمكنك بدء محاولة جديدة.',
};

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;',
    '"': '&quot;', "'": '&#39;',
  })[char]);
}

// نحول مربعات المكتبة إلى رسم داخل الصفحة.
function renderQr(value) {
  let drawing = '';

  qrTerminal.generate(value, { small: false }, output => {
    drawing = output;
  });

  const rows = drawing.split(/\r?\n/).map(line =>
    [...line.matchAll(/\x1b\[(40|47)m {2}\x1b\[0m/g)].map(cell => cell[1] === '40')
  ).filter(row => row.length);

  if (!rows.length) return '';

  const width = Math.max(...rows.map(row => row.length));
  const pixels = [];

  rows.forEach((row, y) => {
    row.forEach((black, x) => {
      if (black) pixels.push(`M${x},${y}h1v1h-1z`);
    });
  });

  if (!pixels.length) return '';

  return `<svg class="qr" xmlns="http://www.w3.org/2000/svg"
    viewBox="-4 -4 ${width + 8} ${rows.length + 8}"
    role="img" aria-label="رمز ربط واتساب" shape-rendering="crispEdges">
    <rect x="-4" y="-4" width="${width + 8}" height="${rows.length + 8}" fill="white"/>
    <path d="${pixels.join('')}" fill="black"/>
  </svg>`;
}

function connectedPanel(link) {
  const s = link.summary || { labelFound: false, chats: 0, labels: [] };
  const labelLine = s.labelFound
    ? `التصنيف «<bdi>${escapeHtml(link.labelName)}</bdi>» فيه <strong>${s.chats}</strong> محادثة — البوت يرد على صور الأسئلة منها.`
    : `لم يُعثر بعد على تصنيف باسم «<bdi>${escapeHtml(link.labelName)}</bdi>» في واتساب للأعمال.${s.labels.length ? ` التصنيفات الموجودة: <bdi>${s.labels.map(escapeHtml).join('، ')}</bdi>` : ''}`;
  const last = link.lastActivity
    ? `<p>آخر رد: <bdi dir="ltr">${escapeHtml(new Date(link.lastActivity).toLocaleString('ar'))}</bdi></p>`
    : '';
  return `<div class="panel"><p>${labelLine}</p>${last}
    <p class="hint">لتفعيل البوت لشخص: أضف محادثته إلى هذا التصنيف من واتساب للأعمال. لإيقافه: أزلها من التصنيف.</p>
    <form method="post" action="/whatsapp" onsubmit="return confirm('فصل البوت عن هذا الرقم؟')">
      <input type="hidden" name="action" value="disconnect">
      <button class="danger">فصل واتساب</button>
    </form></div>`;
}

function labelForm(link) {
  return `<form class="alternative" method="post" action="/whatsapp">
      <input type="hidden" name="action" value="label">
      <label for="label">اسم التصنيف الذي يرد البوت على محادثاته</label>
      <input id="label" name="label" maxlength="60" value="${escapeHtml(link.labelName || '')}" required>
      <button class="primary">حفظ التصنيف</button>
    </form>`;
}

function render(res, user, link, error = '') {
  const waiting = ['connecting', 'waiting_qr', 'waiting_code'].includes(link.status);
  const canStart = ['idle', 'closed'].includes(link.status);
  const qr = link.status === 'waiting_qr' && link.qr ? renderQr(link.qr) : '';
  const code = link.status === 'waiting_code' && link.code
    ? escapeHtml(link.code.match(/.{1,4}/g).join('-'))
    : '';

  res.writeHead(error ? 400 : 200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'same-origin',
  });

  res.end(`<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${waiting ? '<meta http-equiv="refresh" content="5;url=/whatsapp">' : ''}
  <title>ربط واتساب | لوحة البوت</title>
  <style>
    * { box-sizing: border-box; }
    body { margin:0; background:#edf0f4; color:#17243a; font:1rem/1.7 system-ui,sans-serif; }
    header { padding:16px 5%; background:#14233c; color:white; }
    nav,main { width:min(100%,600px); margin:auto; }
    nav { display:flex; justify-content:space-between; align-items:center; gap:12px; }
    main { padding:24px 16px; }
    section { background:#fffefd; border:1px solid #d8dde5; border-radius:16px; padding:22px; }
    h1 { margin:0 0 10px; font-size:1.55rem; }
    p { margin:8px 0 18px; }
    label { display:block; font-weight:650; margin-bottom:6px; }
    input,button { font:inherit; border-radius:9px; }
    input { width:100%; padding:10px 12px; border:1px solid #959fb0; min-height:48px; }
    button { min-height:44px; padding:8px 16px; border:0; cursor:pointer; background:#243b62; color:white; }
    .primary { width:100%; margin-top:10px; }
    .alternative { margin-top:20px; padding-top:16px; border-top:1px solid #d8dde5; }
    .alternative button { background:#f2e9ed; color:#5d2941; }
    .code { text-align:center; font:700 2rem/1.6 monospace; letter-spacing:.12em; }
    .qr { display:block; width:min(100%,320px); margin:12px auto; }
    .error { color:#902a45; }
    .panel { background:#eef6f0; border:1px solid #bfdcc8; border-radius:12px; padding:14px; margin:12px 0; }
    .hint { color:#586579; font-size:.92rem; }
    .danger { background:#97324a; }
  </style>
</head>
<body>
  <header><nav>
    <strong>لوحة البوت</strong>
    <form method="post" action="/logout"><button>خروج</button></form>
  </nav></header>
  <main><section>
    <h1>ربط واتساب للأعمال</h1>
    <p>حساب العميل: <bdi>${escapeHtml(user.username)}</bdi></p>
    ${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ''}
    <p role="status">${escapeHtml(link.message || messages[link.status] || '')}</p>
    ${code ? `<div class="code" dir="ltr">${code}</div>` : ''}
    ${qr}
    ${link.status === 'connected' ? connectedPanel(link) : ''}
    ${labelForm(link)}
    ${canStart ? `
      <form method="post" action="/whatsapp">
        <input type="hidden" name="mode" value="phone">
        <label for="phone">رقم واتساب مع مفتاح الدولة</label>
        <input id="phone" name="phone" type="tel" dir="ltr"
               autocomplete="tel" maxlength="24" placeholder="+967…" required>
        <button class="primary">احصل على كود الربط</button>
      </form>
      <form class="alternative" method="post" action="/whatsapp">
        <input type="hidden" name="mode" value="qr">
        <button>اعرض رمز QR</button>
      </form>` : ''}
  </section></main>
</body>
</html>`);
}

export async function handleWhatsAppPage(req, res, user, publicOrigin) {
  if (!user) {
    res.writeHead(303, { Location: '/login' }).end();
    return;
  }

  if (user.role !== 'customer') {
    res.writeHead(403).end();
    return;
  }

  if (req.method === 'GET') {
    render(res, user, getLinkStatus(user.id));
    return;
  }

  if (req.method !== 'POST') {
    res.writeHead(405, { Allow: 'GET, POST' }).end();
    return;
  }

  if (req.headers.origin !== publicOrigin) {
    res.writeHead(403).end();
    return;
  }

  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/x-www-form-urlencoded') {
    res.writeHead(415).end();
    return;
  }

  const chunks = [];
  let length = 0;

  for await (const chunk of req) {
    length += chunk.length;
    if (length > 1024) {
      res.writeHead(413).end();
      return;
    }
    chunks.push(chunk);
  }

  const form = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
  const action = form.get('action') || 'link';

  if (action === 'label') {
    try {
      setLabelName(user.id, form.get('label'));
    } catch (error) {
      render(res, user, getLinkStatus(user.id), error.message);
      return;
    }
    res.writeHead(303, { Location: '/whatsapp' }).end();
    return;
  }

  if (action === 'disconnect') {
    await disconnectWhatsApp(user.id);
    res.writeHead(303, { Location: '/whatsapp' }).end();
    return;
  }

  const mode = form.get('mode');
  const phone = (form.get('phone') || '').trim();

  if (!['phone', 'qr'].includes(mode)) {
    render(res, user, getLinkStatus(user.id), 'اختر طريقة الربط.');
    return;
  }

  if (mode === 'phone' && !/^[1-9]\d{6,14}$/.test(phone.replace(/[\s()+-]/g, ''))) {
    render(res, user, getLinkStatus(user.id), 'اكتب الرقم بالأرقام الإنجليزية مع مفتاح الدولة.');
    return;
  }

  await beginWhatsAppLink(user.id, mode, phone);
  res.writeHead(303, { Location: '/whatsapp' }).end();
}
