// صفحة تسجيل عميل جديد
import { registerCustomer } from './customers.js';
import { createSession, sessionLifetimeSeconds } from './sessions.js';
import { signupOpen } from './login-route.js';
import { authPage, esc, readForm, send, sameOrigin } from './ui.js';

const perIp = new Map();

function allow(ip) {
  const now = Date.now();
  for (const [k, v] of perIp) if (v.until < now) perIp.delete(k);
  const e = perIp.get(ip) || { n: 0, until: now + 60 * 60 * 1000 };
  if (e.n >= 5) return false;
  e.n++;
  perIp.set(ip, e);
  return true;
}

function form(message = '', values = {}) {
  return `<div class="card">
  <h1 class="center">إنشاء حساب</h1>
  <p class="center muted" style="margin-top:0">أنشئ حسابك وجهّز البوت، وسيعمل بعد تفعيل اشتراكك.</p>
  ${message ? `<div class="alert bad" role="alert">${esc(message)}</div>` : ''}
  <form method="post" action="/register">
    <label for="username">اسم المستخدم</label>
    <input id="username" name="username" required maxlength="64" autocomplete="username" dir="ltr" value="${esc(values.username || '')}">
    <p class="hint">بالإنجليزية وبدون مسافات، مثل: ahmed_store</p>
    <label for="phone">رقم واتساب للتواصل</label>
    <input id="phone" name="phone" inputmode="tel" dir="ltr" placeholder="9665xxxxxxxx" value="${esc(values.phone || '')}">
    <label for="password">كلمة المرور</label>
    <input id="password" name="password" type="password" required minlength="8" autocomplete="new-password">
    <p class="hint">8 أحرف على الأقل</p>
    <div class="actions"><button class="gold" style="width:100%">إنشاء الحساب</button></div>
  </form>
  <p class="center muted" style="margin:14px 0 0">لديك حساب؟ <a href="/login">سجّل الدخول</a></p>
</div>`;
}

export async function handleRegister(req, res, publicOrigin) {
  if (!signupOpen()) {
    send(res, authPage('إنشاء حساب', '<div class="card center"><p>التسجيل مغلق حاليًا. تواصل مع المدير لإنشاء حساب.</p><a class="btn" href="/login">تسجيل الدخول</a></div>'), 403);
    return;
  }

  if (req.method === 'GET') {
    send(res, authPage('إنشاء حساب', form()));
    return;
  }

  if (req.method !== 'POST' || !sameOrigin(req, publicOrigin)) {
    send(res, authPage('إنشاء حساب', form('افتح صفحة التسجيل من رابط المنصة وحاول مجددًا.')), 403);
    return;
  }

  let f;
  try {
    f = await readForm(req, 8192);
  } catch {
    send(res, authPage('إنشاء حساب', form('تعذّر قراءة النموذج.')), 400);
    return;
  }

  const values = { username: f.get('username') || '', phone: f.get('phone') || '' };
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  if (!allow(ip)) {
    send(res, authPage('إنشاء حساب', form('محاولات كثيرة. حاول بعد ساعة.', values)), 429);
    return;
  }

  try {
    const id = await registerCustomer(values.username, f.get('password') || '', values.phone);
    const token = createSession(id);
    res.writeHead(303, {
      Location: '/whatsapp?welcome=1',
      'Set-Cookie': `__Host-session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${sessionLifetimeSeconds}`,
    });
    res.end();
  } catch (e) {
    send(res, authPage('إنشاء حساب', form(e.message, values)), 400);
  }
}
