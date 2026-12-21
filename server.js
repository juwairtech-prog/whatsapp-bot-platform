import { createServer } from 'node:http';
import { ensureAdmin } from './admin.js';
import { handleLogin } from './login-route.js';
import { endSession, getSessionUser } from './sessions.js';
import { handleCustomers } from './customer-page.js';

const port = Number(process.env.PORT || 3000);
const domain = process.env.RAILWAY_PUBLIC_DOMAIN;
const publicUrl = process.env.PUBLIC_ORIGIN || (domain ? `https://${domain}` : '');

if (!publicUrl) {
  throw new Error('اضبط PUBLIC_ORIGIN على رابط لوحة التحكم الكامل في Railway.');
}

const publicOrigin = new URL(publicUrl).origin;

function readSessionToken(req) {
  const cookies = (req.headers.cookie || '').split(';');
  const entry = cookies.find((value) =>
    value.trim().startsWith('__Host-session=')
  );

  return entry?.trim().slice('__Host-session='.length) || '';
}

function redirect(res, location) {
  res.writeHead(303, { Location: location });
  res.end();
}

function escapeHtml(value) {
  const chars = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };

  return String(value).replace(/[&<>"']/g, (char) => chars[char]);
}

function showDashboard(res, user) {
  const name = escapeHtml(user.username);
  const role = user.role === 'admin' ? 'مدير المنصة' : 'عميل';

  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>حسابي | لوحة البوت</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0; background: #edf0f4; color: #17243a;
      font: 1rem/1.7 system-ui, sans-serif;
    }
    header { background: #14233c; color: white; padding: 18px 6%; }
    main {
      max-width: 560px; margin: 48px auto; padding: 0 20px;
    }
    section {
      background: #fffefd; border: 1px solid #d8dde5;
      padding: 28px; border-radius: 18px;
    }
    h1 { margin: 0 0 10px; font-size: 1.65rem; }
    p { color: #586579; }
    button {
      font: inherit; cursor: pointer; min-height: 44px;
      padding: 8px 18px; border: 0; border-radius: 9px;
      background: #14233c; color: white;
    }
  </style>
</head>
<body>
  <header>لوحة البوت</header>
  <main>
    <section>
      <h1>أهلًا، <bdi>${name}</bdi></h1>
      <p>نوع الحساب: ${role}</p>
      <form method="post" action="/logout">
        <button type="submit">تسجيل الخروج</button>
      </form>
    </section>
  </main>
</body>
</html>`);
}

async function handleRequest(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');

  const path = (req.url || '/').split('?')[0];

  if (path === '/login') {
    await handleLogin(req, res, publicOrigin);
    return;
  }

  if (path === '/logout' && req.method === 'POST') {
    if (req.headers.origin !== publicOrigin) {
      res.writeHead(403).end();
      return;
    }

    endSession(readSessionToken(req));
    res.setHeader(
      'Set-Cookie',
      '__Host-session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0'
    );

    redirect(res, '/login');
    return;
  }

  // إدارة العملاء: يتحقق المعالج من الجلسة وصلاحية المدير.
  if (path === '/customers') {
    const user = getSessionUser(readSessionToken(req));
    await handleCustomers(req, res, user, publicOrigin);
    return;
  }

  if ((path === '/' || path === '/dashboard') && req.method === 'GET') {
    const user = getSessionUser(readSessionToken(req));

    if (!user) {
      redirect(res, '/login');
      return;
    }

    if (user.role === 'admin') {
      redirect(res, '/customers');
      return;
    }

    showDashboard(res, user);
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('الصفحة غير موجودة.');
}

await ensureAdmin();

const server = createServer((req, res) => {
  handleRequest(req, res).catch((error) => {
    console.error('تعذّر إكمال طلب لوحة التحكم:', error.name);

    if (res.headersSent) {
      res.destroy();
      return;
    }

    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('تعذّر إكمال الطلب. حاول مجددًا.');
  });
});

server.listen(port, '0.0.0.0', () => {
  console.log(`لوحة التحكم جاهزة على المنفذ ${port}`);
});
