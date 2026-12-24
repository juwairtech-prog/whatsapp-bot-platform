import { authenticate } from './authenticate.js';
import { sessionLifetimeSeconds } from './sessions.js';
import { db } from './db.js';
import { authPage, contactButtons, esc } from './ui.js';

export const signupOpen = () => process.env.ALLOW_SIGNUP !== '0';

function loginForm(message, username = '') {
  return `<div class="card">
  <h1 class="center">تسجيل الدخول</h1>
  ${message ? `<div class="alert bad" role="alert">${message}</div>` : ''}
  <form id="login-form" method="post" action="/login" autocomplete="on">
    <label for="username">اسم المستخدم</label>
    <input id="username" name="username" autocomplete="username" required value="${esc(username)}" dir="auto">
    <label for="password">كلمة المرور</label>
    <input id="password" name="password" type="password" autocomplete="current-password" required>
    <div class="actions"><button class="gold" style="width:100%">دخول</button></div>
  </form>
  ${signupOpen() ? '<p class="center muted" style="margin:14px 0 0">ليس لديك حساب؟ <a href="/register">أنشئ حسابًا جديدًا</a></p>' : ''}
</div>
<div class="card"><p class="center muted" style="margin:0">نسيت كلمة المرور أو تحتاج مساعدة؟</p>${contactButtons('مرحبًا، أحتاج مساعدة في الدخول إلى بوت حڪيم')}</div>`;
}
const attempts = new Map();
const windowMs = 10 * 60 * 1000;
let activeChecks = 0;

function showLogin(res, status = 200, message = '') {
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
  });
  res.end(authPage('تسجيل الدخول', loginForm(message)));
}

function allowAttempt(name) {
  const now = Date.now();
  for (const [key, entry] of attempts) {
    if (entry.until <= now) attempts.delete(key);
  }

  const key = name.toLowerCase();
  const entry = attempts.get(key);

  if (entry) {
    if (entry.count >= 10) return false;
    entry.count++;
    return true;
  }

  if (attempts.size >= 2000) return false;
  attempts.set(key, { count: 1, until: now + windowMs });
  return true;
}

export async function handleLogin(req, res, publicOrigin) {
  if (req.method === 'GET') {
    showLogin(res);
    return;
  }

  if (req.method !== 'POST') {
    res.writeHead(405, { Allow: 'GET, POST' });
    res.end();
    return;
  }

  if (!publicOrigin || req.headers.origin !== publicOrigin) {
    showLogin(res, 403, 'افتح صفحة الدخول من رابط المنصة وحاول مجددًا.');
    return;
  }

  const contentType = req.headers['content-type']?.split(';')[0].trim();
  if (contentType !== 'application/x-www-form-urlencoded') {
    showLogin(res, 415, 'تعذّر قراءة النموذج. افتح صفحة الدخول مجددًا.');
    return;
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 8192) {
      showLogin(res, 413, 'بيانات النموذج أطول من المسموح.');
      return;
    }
    chunks.push(chunk);
  }

  const form = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
  const name = (form.get('username') || '').trim();
  const password = form.get('password') || '';

  if (!name || !password) {
    showLogin(res, 400, 'أدخل اسم المستخدم وكلمة المرور.');
    return;
  }

  if (activeChecks >= 2 || !allowAttempt(name)) {
    res.setHeader('Retry-After', '600');
    showLogin(res, 429, 'محاولات دخول كثيرة. حاول مجددًا بعد قليل.');
    return;
  }

  activeChecks++;
  try {
    const token = await authenticate(name, password);

    if (!token) {
      showLogin(res, 401, 'تعذّر تسجيل الدخول. تحقّق من بياناتك أو تواصل مع المدير.');
      return;
    }

    attempts.delete(name.toLowerCase());
    db.prepare('UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE username = ?').run(name);
    res.writeHead(303, {
      Location: '/dashboard',
      'Cache-Control': 'no-store',
      'Set-Cookie': `__Host-session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${sessionLifetimeSeconds}`,
    });
    res.end();
  } finally {
    activeChecks--;
  }
}
