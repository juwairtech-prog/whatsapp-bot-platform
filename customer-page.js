// صفحة المدير: إدارة العملاء والاشتراكات
import {
  addDays, createCustomer, deleteCustomer, endSubscriptionNow, getStats, listCustomers,
  resetPassword, setCustomerStatus, setExpiryDate, setNote, setUnlimited,
} from './customers.js';
import { getAllStatuses, removeSessionFiles, resumeSession, stopSession } from './whatsapp-link.js';
import { esc, flashFrom, fmtDate, fmtDateTime, page, readForm, redirect, send, sameOrigin, subscriptionInfo } from './ui.js';

const WA = {
  connected: ['ok', 'واتساب متصل'],
  connecting: ['warn', 'يتصل…'],
  waiting_qr: ['warn', 'يربط الآن'],
  waiting_code: ['warn', 'يربط الآن'],
  closed: ['bad', 'واتساب منقطع'],
};

function hidden(id, action) {
  return `<input type="hidden" name="id" value="${id}"><input type="hidden" name="action" value="${action}">`;
}

function customerItem(c, wa) {
  const sub = subscriptionInfo(c);
  const [waChip, waText] = WA[wa[c.id]] || ['', 'غير مربوط'];
  const active = c.status === 'active';
  const lastLogin = c.last_login ? `آخر دخول ${esc(fmtDateTime(`${c.last_login.replace(' ', 'T')}Z`))}` : 'لم يدخل بعد';

  return `<li><div class="item-head">
    <div><b><bdi>${esc(c.username)}</bdi></b> <span class="chip ${sub.chip}">${esc(sub.text)}</span> <span class="chip ${waChip}">${waText}</span>
      <div class="meta">${c.phone ? `📱 <bdi dir="ltr">${esc(c.phone)}</bdi> · ` : ''}${c.expires_at ? `ينتهي ${esc(fmtDate(c.expires_at))} · ` : ''}${c.rules_count} تخصيص · ${c.keys_count} مفتاح · ${c.replies} رد · ${lastLogin}</div>
      ${c.note ? `<div class="meta">📝 ${esc(c.note)}</div>` : ''}
    </div>
    ${c.phone ? `<a class="btn soft small" href="https://wa.me/${esc(c.phone)}" target="_blank" rel="noopener">واتساب</a>` : ''}
  </div>
  <details><summary>إدارة الاشتراك والحساب</summary>
    <form method="post" action="/customers" class="row" style="align-items:end">
      ${hidden(c.id, 'add_days')}
      <div><label>إضافة أيام</label><input name="days" type="number" min="1" max="3650" value="30" required></div>
      <div><button class="gold" style="width:100%">تمديد</button></div>
    </form>
    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:6px">${[7, 30, 90, 365].map((d) => `<form method="post" action="/customers">${hidden(c.id, 'add_days')}<input type="hidden" name="days" value="${d}"><button class="soft small" style="width:100%">+${d} يوم</button></form>`).join('')}</div>
    <form method="post" action="/customers" class="row" style="align-items:end">
      ${hidden(c.id, 'set_date')}
      <div><label>ينتهي في تاريخ محدد</label><input name="date" type="date" required></div>
      <div><button class="soft" style="width:100%">تحديد التاريخ</button></div>
    </form>
    <div class="actions">
      <form method="post" action="/customers">${hidden(c.id, 'unlimited')}<button class="soft small">بدون حد</button></form>
      <form method="post" action="/customers" onsubmit="return confirm('إنهاء الاشتراك الآن؟')">${hidden(c.id, 'end_now')}<button class="soft small">إنهاء الاشتراك الآن</button></form>
      <form method="post" action="/customers">${hidden(c.id, 'status')}<input type="hidden" name="status" value="${active ? 'suspended' : 'active'}"><button class="${active ? 'danger' : 'gold'} small">${active ? 'إيقاف الحساب' : 'تفعيل الحساب'}</button></form>
    </div>
    <form method="post" action="/customers">
      ${hidden(c.id, 'note')}
      <div class="row"><div><label>رقم التواصل</label><input name="phone" dir="ltr" value="${esc(c.phone)}"></div>
      <div><label>ملاحظة</label><input name="note" maxlength="300" value="${esc(c.note)}" placeholder="مثل: دفع 50 ريال"></div></div>
      <div class="actions"><button class="soft small">حفظ</button></div>
    </form>
    <form method="post" action="/customers" class="row" style="align-items:end">
      ${hidden(c.id, 'password')}
      <div><label>كلمة مرور جديدة للعميل</label><input name="password" type="text" minlength="8" required autocomplete="off"></div>
      <div><button class="soft" style="width:100%">تعيين</button></div>
    </form>
    <form method="post" action="/customers" onsubmit="return confirm('حذف الحساب نهائيًا مع تخصيصاته ومفاتيحه وجلسة واتساب؟')">
      ${hidden(c.id, 'delete')}<div class="actions"><button class="danger small">حذف الحساب نهائيًا</button></div>
    </form>
  </details></li>`;
}

function render(req, res, admin, flash) {
  const q = new URL(req.url, 'http://x').searchParams.get('q') || '';
  const customers = listCustomers(admin.id, q);
  const stats = getStats();
  const wa = getAllStatuses();
  const connected = Object.values(wa).filter((s) => s === 'connected').length;

  const body = `<h1>العملاء</h1><p class="sub">إدارة الحسابات والاشتراكات</p>
  <div class="stats">
    <div class="stat"><b>${stats.total || 0}</b><span>إجمالي العملاء</span></div>
    <div class="stat"><b>${stats.active || 0}</b><span>اشتراك فعّال</span></div>
    <div class="stat"><b>${connected}</b><span>واتساب متصل</span></div>
    <div class="stat"><b>${stats.ending_soon || 0}</b><span>ينتهي خلال 3 أيام</span></div>
    <div class="stat"><b>${stats.expired || 0}</b><span>منتهي / بانتظار التفعيل</span></div>
    <div class="stat"><b>${stats.suspended || 0}</b><span>موقوف</span></div>
  </div>
  <div class="grid" style="grid-template-columns:1fr">
  <section class="card">
    <form method="get" action="/customers" class="row"><div><input name="q" value="${esc(q)}" placeholder="بحث بالاسم أو الرقم أو الملاحظة"></div><div style="flex:0 0 auto"><button class="soft">بحث</button></div></form>
    ${customers.length ? `<ul class="list" style="margin-top:10px">${customers.map((c) => customerItem(c, wa)).join('')}</ul>` : '<p class="muted center">لا يوجد عملاء.</p>'}
  </section>
  <section class="card"><h2>إضافة عميل</h2>
    <form method="post" action="/customers" autocomplete="off">
      <input type="hidden" name="action" value="create">
      <div class="row">
        <div><label for="username">اسم المستخدم</label><input id="username" name="username" required maxlength="64" dir="ltr"></div>
        <div><label for="password">كلمة المرور</label><input id="password" name="password" type="text" required minlength="8"></div>
      </div>
      <div class="row">
        <div><label for="phone">رقم التواصل</label><input id="phone" name="phone" dir="ltr"></div>
        <div><label for="days">مدة الاشتراك (أيام)</label><input id="days" name="days" type="number" min="0" max="3650" value="30"><p class="hint">0 = بانتظار التفعيل · اتركه فارغًا = بدون حد</p></div>
      </div>
      <div class="actions"><button class="gold">إنشاء الحساب</button></div>
    </form>
    <p class="hint">التسجيل الذاتي ${process.env.ALLOW_SIGNUP === '0' ? 'مغلق' : 'مفتوح'} · أيام التجربة للمسجلين الجدد: ${Number(process.env.TRIAL_DAYS || 0)} (من متغيرات Railway).</p>
  </section></div>`;

  send(res, page(admin, '/customers', 'العملاء', body, { flash }));
}

export async function handleCustomers(req, res, user, publicOrigin) {
  if (!user) {
    redirect(res, '/login');
    return;
  }
  if (user.role !== 'admin') {
    redirect(res, '/whatsapp');
    return;
  }
  if (req.method === 'GET') {
    render(req, res, user, flashFrom(req));
    return;
  }
  if (req.method !== 'POST' || !sameOrigin(req, publicOrigin)) {
    res.writeHead(403).end();
    return;
  }

  let f;
  try {
    f = await readForm(req, 8192);
  } catch (e) {
    redirect(res, '/customers', { type: 'bad', text: e.message });
    return;
  }

  const id = Number(f.get('id'));
  const done = (text) => redirect(res, '/customers', { text });

  try {
    switch (f.get('action')) {
      case 'create': {
        const raw = String(f.get('days') ?? '').trim();
        await createCustomer(user.id, f.get('username'), f.get('password'), raw === '' ? null : Number(raw), f.get('phone'));
        return done('تم إنشاء الحساب.');
      }
      case 'add_days':
        addDays(user.id, id, f.get('days'));
        await resumeSession(id);
        return done('تم تمديد الاشتراك.');
      case 'set_date':
        setExpiryDate(user.id, id, f.get('date'));
        await resumeSession(id);
        return done('تم تحديد تاريخ الانتهاء.');
      case 'unlimited':
        setUnlimited(user.id, id);
        await resumeSession(id);
        return done('أصبح الاشتراك بدون حد.');
      case 'end_now':
        endSubscriptionNow(user.id, id);
        stopSession(id, 'انتهى الاشتراك.');
        return done('تم إنهاء الاشتراك.');
      case 'status':
        setCustomerStatus(user.id, id, f.get('status'));
        if (f.get('status') === 'active') await resumeSession(id);
        else stopSession(id, 'الحساب موقوف.');
        return done(f.get('status') === 'active' ? 'تم تفعيل الحساب.' : 'تم إيقاف الحساب.');
      case 'note':
        setNote(user.id, id, f.get('note'), f.get('phone'));
        return done('تم الحفظ.');
      case 'password':
        await resetPassword(user.id, id, f.get('password'));
        return done('تم تعيين كلمة المرور الجديدة.');
      case 'delete':
        deleteCustomer(user.id, id);
        await removeSessionFiles(id);
        return done('تم حذف الحساب.');
      default:
        return redirect(res, '/customers');
    }
  } catch (e) {
    redirect(res, '/customers', { type: 'bad', text: e.message });
  }
}
