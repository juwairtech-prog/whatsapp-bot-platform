import { createServer } from 'node:http';
import { ensureAdmin } from './admin.js';
import { handleLogin } from './login-route.js';
import { endSession, getSessionUser } from './sessions.js';
import { handleCustomers } from './customer-page.js';
import { handleWhatsAppPage } from './whatsapp-page.js';

const port = Number(process.env.PORT || 3000);
const domain = process.env.RAILWAY_PUBLIC_DOMAIN;

const publicUrl =
  process.env.PUBLIC_ORIGIN ||
  (domain ? `https://${domain}` : '');

if (!publicUrl) {
  throw new Error(
    'اضبط PUBLIC_ORIGIN على رابط لوحة التحكم الكامل في Railway.'
  );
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

async function handleRequest(req, res) {

  // ===== إعدادات الحماية =====

  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader(
    'Referrer-Policy',
    'strict-origin-when-cross-origin'
  );

  const path = (req.url || '/').split('?')[0];

  // ===== تسجيل الدخول =====

  if (path === '/login') {
    await handleLogin(req, res, publicOrigin);
    return;
  }

  // ===== تسجيل الخروج =====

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

  // ===== التحقق من جلسة المستخدم =====

  const user = getSessionUser(readSessionToken(req));

  // ===== إدارة العملاء =====

  if (path === '/customers') {
    await handleCustomers(req, res, user, publicOrigin);
    return;
  }

  // ===== ربط واتساب =====

  if (path === '/whatsapp') {
    await handleWhatsAppPage(req, res, user, publicOrigin);
    return;
  }

  // ===== توجيه المستخدم حسب الصلاحية =====

  if (
    (path === '/' || path === '/dashboard') &&
    req.method === 'GET'
  ) {

    if (!user) {
      redirect(res, '/login');
      return;
    }

    redirect(
      res,
      user.role === 'admin' ? '/customers' : '/whatsapp'
    );

    return;
  }

  // ===== الصفحات غير الموجودة =====

  res.writeHead(404, {
    'Content-Type': 'text/plain; charset=utf-8'
  });

  res.end('الصفحة غير موجودة.');
}

// ===== إنشاء حساب المدير =====

await ensureAdmin();

// ===== تشغيل السيرفر =====

const server = createServer((req, res) => {

  handleRequest(req, res).catch((error) => {

    console.error(
      'تعذّر إكمال طلب لوحة التحكم:',
      error.name
    );

    if (res.headersSent) {
      res.destroy();
      return;
    }

    res.writeHead(500, {
      'Content-Type': 'text/plain; charset=utf-8'
    });

    res.end('تعذّر إكمال الطلب. حاول مجددًا.');
  });
});

server.listen(port, '0.0.0.0', () => {
  console.log(`لوحة التحكم جاهزة على المنفذ ${port}`);
  console.log(`رابط المنصة: ${publicOrigin}`);
});
