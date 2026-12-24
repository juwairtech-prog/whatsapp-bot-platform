// صفحة «اشتراكي / حسابي»: حالة الاشتراك وتغيير كلمة المرور
import { changeOwnPassword, getAccount } from './customers.js';
import { contactButtons, esc, flashFrom, fmtDate, page, readForm, redirect, send, sameOrigin, subscriptionInfo } from './ui.js';

function render(res, user, flash) {
  const a = getAccount(user.id);
  const sub = user.role === 'customer' ? subscriptionInfo(a) : null;

  const subCard = sub ? `<section class="card"><h2>الاشتراك</h2>
    <p><span class="chip ${sub.chip}">${esc(sub.text)}</span></p>
    <p>${esc(sub.detail)}</p>
    <p class="meta">تاريخ التسجيل: ${esc(fmtDate(Math.floor(Date.parse(`${String(a.created_at).replace(' ', 'T')}Z`) / 1000)))}</p>
    <h3 style="margin-top:12px">${sub.chip === 'ok' ? 'التواصل مع الإدارة' : 'للتفعيل أو التجديد تواصل مع الإدارة'}</h3>
    ${contactButtons(`مرحبًا، أريد ${sub.chip === 'ok' ? 'الاستفسار عن' : 'تفعيل/تجديد'} اشتراك بوت حڪيم لحساب: ${a.username}`)}
  </section>` : '';

  const body = `<h1>${user.role === 'admin' ? 'حسابي' : 'اشتراكي'}</h1><p class="sub">اسم المستخدم: <bdi>${esc(a.username)}</bdi></p>
  <div class="grid">${subCard}
  <section class="card"><h2>تغيير كلمة المرور</h2>
    <form method="post" action="/account">
      <label for="current">كلمة المرور الحالية</label><input id="current" name="current" type="password" required autocomplete="current-password">
      <label for="next">كلمة المرور الجديدة</label><input id="next" name="next" type="password" required minlength="8" autocomplete="new-password">
      <div class="actions"><button>حفظ</button></div>
    </form></section>
  <section class="card"><h2>تسجيل الخروج</h2>
    <p class="hint">للخروج من هذا الجهاز. ستحتاج اسم المستخدم وكلمة المرور للدخول مرة أخرى.</p>
    <form method="post" action="/logout" onsubmit="return confirm('تسجيل الخروج من هذا الجهاز؟')"><div class="actions"><button class="danger">تسجيل الخروج</button></div></form>
  </section></div>`;

  send(res, page(user, '/account', 'حسابي', body, { flash }));
}

export async function handleAccountPage(req, res, user, publicOrigin) {
  if (!user) {
    redirect(res, '/login');
    return;
  }
  if (req.method === 'GET') {
    render(res, user, flashFrom(req));
    return;
  }
  if (req.method !== 'POST' || !sameOrigin(req, publicOrigin)) {
    res.writeHead(403).end();
    return;
  }
  try {
    const f = await readForm(req, 4096);
    await changeOwnPassword(user.id, f.get('current'), f.get('next'));
    redirect(res, '/account', { text: 'تم تغيير كلمة المرور.' });
  } catch (e) {
    redirect(res, '/account', { type: 'bad', text: e.message });
  }
}
