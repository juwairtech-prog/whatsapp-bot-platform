import { createCustomer, listCustomers, setCustomerStatus } from './customers.js';
import { getAllStatuses } from './whatsapp-link.js';

const waLabels = { connected: 'واتساب متصل ✅', connecting: 'جارٍ الاتصال…', waiting_qr: 'بانتظار الربط', waiting_code: 'بانتظار الربط', closed: 'واتساب غير متصل' };

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

function render(res, admin, message = '', status = 200) {
  const customers = listCustomers(admin.id);
  const wa = getAllStatuses();

  const rows = customers.map(customer => {
    const active = customer.status === 'active';
    return `
      <li>
        <div>
          <strong><bdi>${escapeHtml(customer.username)}</bdi></strong>
          <small>${active ? 'حساب فعّال' : 'حساب موقوف'} · ${waLabels[wa[customer.id]] || 'واتساب غير مربوط'}</small>
        </div>
        <form method="post" action="/customers">
          <input type="hidden" name="action" value="status">
          <input type="hidden" name="id" value="${customer.id}">
          <input type="hidden" name="status" value="${active ? 'suspended' : 'active'}">
          <button class="secondary" type="submit">
            ${active ? 'إيقاف الحساب' : 'تفعيل الحساب'}
          </button>
        </form>
      </li>`;
  }).join('');

  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>إدارة العملاء | لوحة البوت</title>
  <style>
    *{box-sizing:border-box}
    body{margin:0;background:#edf0f4;color:#17243a;font:1rem/1.65 system-ui,sans-serif}
    header{background:#14233c;color:white}
    nav,main{width:min(100% - 32px,760px);margin:auto}
    nav,li{display:flex;align-items:center;justify-content:space-between;gap:12px}
    nav{padding:14px 0}
    main{padding:24px 0 48px}
    h1{margin:0 0 16px} h2{font-size:1.15rem;margin:0 0 14px}
    section{background:#fffefd;border:1px solid #d8dde5;border-radius:16px;padding:20px;margin-bottom:16px}
    label,small{display:block} small{color:#586579}
    input,button{font:inherit;border-radius:9px}
    input:not([type=hidden]){width:100%;min-height:46px;border:1px solid #a3adbb;padding:8px 12px;margin:4px 0 14px}
    button{min-height:44px;cursor:pointer;padding:6px 15px;border:0;background:#243b62;color:white}
    button.secondary{background:#f2e9ed;color:#5d2941}
    ul{padding:0;margin:0;list-style:none}
    li{padding:12px 0;border-top:1px solid #e4e7eb}
    li strong{overflow-wrap:anywhere}
    .notice{background:#fff4da;color:#553d12;padding:12px;border-radius:9px}
  </style>
</head>
<body>
  <header><nav>
    <strong>لوحة البوت</strong>
    <form method="post" action="/logout"><button>خروج</button></form>
  </nav></header>
  <main>
    <h1>إدارة العملاء</h1>
    ${message ? `<p role="status" class="notice">${escapeHtml(message)}</p>` : ''}
    <section>
      <h2>إنشاء حساب عميل</h2>
      <form method="post" action="/customers">
        <input type="hidden" name="action" value="create">
        <label for="name">اسم المستخدم</label>
        <input id="name" name="username" dir="auto" maxlength="64"
               autocomplete="off" autocapitalize="none" spellcheck="false" required>
        <label for="pass">كلمة المرور (12 حرفًا على الأقل)</label>
        <input id="pass" name="password" type="password" minlength="12"
               maxlength="256" autocomplete="new-password" required>
        <button type="submit">إنشاء حساب</button>
      </form>
    </section>
    <section>
      <h2>حسابات العملاء (${customers.length})</h2>
      ${rows ? `<ul>${rows}</ul>` : '<p>ما عندك حسابات عملاء حتى الآن.</p>'}
    </section>
  </main>
</body></html>`);
}

export async function handleCustomers(req, res, user, publicOrigin) {
  if (!user) {
    res.writeHead(303, { Location: '/login' }).end();
    return;
  }
  if (user.role !== 'admin') {
    res.writeHead(403).end();
    return;
  }
  if (req.method === 'GET') {
    render(res, user);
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
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 8192) {
      res.writeHead(413).end();
      return;
    }
    chunks.push(chunk);
  }

  const form = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
  const action = form.get('action');

  if (action === 'create') {
    try {
      await createCustomer(user.id, form.get('username'), form.get('password'));
    } catch (error) {
      const messages = [
        'اسم المستخدم مستخدم بالفعل.',
        'أدخل اسم مستخدم من 1 إلى 64 حرفًا.',
        'أدخل كلمة مرور من 12 إلى 256 حرفًا.'
      ];
      if (!messages.includes(error.message)) throw error;
      render(res, user, error.message, 400);
      return;
    }
  } else if (action === 'status') {
    const id = Number(form.get('id'));
    const status = form.get('status');
    if (!Number.isSafeInteger(id) || id < 1 || !['active', 'suspended'].includes(status)) {
      render(res, user, 'بيانات الحساب غير صحيحة.', 400);
      return;
    }
    try {
      setCustomerStatus(user.id, id, status);
    } catch (error) {
      if (error.message !== 'حساب العميل غير موجود.') throw error;
      render(res, user, error.message, 404);
      return;
    }
  } else {
    res.writeHead(400).end();
    return;
  }

  res.writeHead(303, { Location: '/customers' }).end();
}
