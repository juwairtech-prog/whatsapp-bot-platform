// الصفحة الرئيسية للعميل: حالة الاشتراك، خطوات البدء، ربط واتساب، النشاط
import qrTerminal from 'qrcode-terminal';
import { beginWhatsAppLink, disconnectWhatsApp, getLinkStatus, isActiveCustomer } from './whatsapp-link.js';
import { getAccount } from './customers.js';
import { listKeys } from './ai-keys.js';
import { listRules } from './rules.js';
import { contactButtons, esc, flashFrom, fmtDateTime, page, readForm, redirect, send, sameOrigin, subscriptionInfo } from './ui.js';

const STATUS = {
  idle: ['', 'غير مربوط'],
  connecting: ['warn', 'جارٍ الاتصال…'],
  waiting_qr: ['warn', 'بانتظار مسح الرمز'],
  waiting_code: ['warn', 'بانتظار إدخال الكود'],
  connected: ['ok', 'متصل ويعمل'],
  closed: ['bad', 'غير متصل'],
};

function renderQr(value) {
  let drawing = '';
  qrTerminal.generate(value, { small: false }, (output) => { drawing = output; });
  const rows = drawing.split(/\r?\n/)
    .map((line) => [...line.matchAll(/\x1b\[(40|47)m {2}\x1b\[0m/g)].map((c) => c[1] === '40'))
    .filter((r) => r.length);
  if (!rows.length) return '';
  const width = Math.max(...rows.map((r) => r.length));
  const px = [];
  rows.forEach((row, y) => row.forEach((black, x) => { if (black) px.push(`M${x},${y}h1v1h-1z`); }));
  return `<svg class="qr" xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 ${width + 8} ${rows.length + 8}"
    role="img" aria-label="رمز ربط واتساب" shape-rendering="crispEdges">
    <rect x="-4" y="-4" width="${width + 8}" height="${rows.length + 8}" fill="#fff"/>
    <path d="${px.join('')}" fill="#000"/></svg>`;
}

function linkForms() {
  return `<form method="post" action="/whatsapp">
      <input type="hidden" name="action" value="link"><input type="hidden" name="mode" value="phone">
      <label for="phone">رقم واتساب للأعمال الذي سيعمل عليه البوت</label>
      <input id="phone" name="phone" inputmode="tel" dir="ltr" placeholder="9665xxxxxxxx" required>
      <p class="hint">بالصيغة الدولية مع مفتاح الدولة وبدون + أو صفر في البداية.</p>
      <div class="actions"><button class="gold">احصل على كود الربط</button></div>
    </form>
    <details><summary>أو اربط بمسح رمز QR من جهاز آخر</summary>
      <form method="post" action="/whatsapp"><input type="hidden" name="action" value="link"><input type="hidden" name="mode" value="qr">
      <p class="hint">مناسب إذا فتحت هذه الصفحة من كمبيوتر أو جوال آخر.</p>
      <div class="actions"><button class="soft">اعرض رمز QR</button></div></form>
    </details>`;
}

function whatsappCard(link, active, rules) {
  const [chip, label] = STATUS[link.status] || STATUS.idle;
  let body = '';

  if (link.status === 'waiting_code' && link.code) {
    body = `<p>افتح <b>واتساب للأعمال</b> ← ⋮ ← <b>الأجهزة المرتبطة</b> ← <b>ربط جهاز</b> ← <b>الربط برقم الهاتف بدلًا من ذلك</b>، ثم أدخل الكود:</p>
      <div class="code" dir="ltr">${esc(link.code.match(/.{1,4}/g)?.join('-') || link.code)}</div>
      <p class="hint center">الصفحة تتحدث تلقائيًا. أدخل الكود خلال دقيقة.</p>`;
  } else if (link.status === 'waiting_qr' && link.qr) {
    body = `<p>واتساب للأعمال ← الأجهزة المرتبطة ← ربط جهاز، ثم امسح الرمز:</p>${renderQr(link.qr)}`;
  } else if (link.status === 'connecting') {
    body = `<p class="muted">${esc(link.message || 'جارٍ الاتصال بواتساب…')}</p>`;
  } else if (link.status === 'connected') {
    const s = link.summary || { labels: [], labelCounts: {} };
    const labelRules = rules.filter((r) => r.target_type === 'label' && r.enabled);
    const lines = labelRules.map((r) => {
      const n = s.labelCounts[r.target_value];
      return n === undefined
        ? `<li>⚠️ التصنيف «<bdi>${esc(r.target_value)}</bdi>» غير موجود في واتساب للأعمال — أنشئه بنفس الاسم.</li>`
        : `<li>✅ «<bdi>${esc(r.target_value)}</bdi>»: ${n} محادثة ← ${esc(r.name)}</li>`;
    }).join('');
    body = `<p>البوت يرد على المحادثات الموجودة في التصنيفات التي لها تخصيص.</p>
      ${lines ? `<ul style="padding-inline-start:18px;margin:8px 0">${lines}</ul>` : '<div class="alert warn">لا يوجد تخصيص لأي تصنيف بعد. أنشئ تخصيصًا من صفحة «التخصيصات».</div>'}
      ${s.labels.length ? `<p class="hint">التصنيفات الموجودة في واتساب: <bdi>${s.labels.map(esc).join('، ')}</bdi></p>` : ''}
      <form method="post" action="/whatsapp" onsubmit="return confirm('فصل البوت عن هذا الرقم؟')">
        <input type="hidden" name="action" value="disconnect">
        <div class="actions"><button class="danger small">فصل واتساب</button></div>
      </form>`;
  } else {
    body = `${link.message ? `<div class="alert warn">${esc(link.message)}</div>` : ''}
      ${active ? linkForms() : '<p class="muted">سيتاح ربط واتساب بعد تفعيل اشتراكك.</p>'}`;
  }

  return `<section class="card">
    <div class="item-head"><h2>واتساب</h2><span class="chip ${chip}">${label}</span></div>${body}</section>`;
}

function activityCard(activity) {
  const last = activity.lastReply
    ? `<p>آخر رد: ${esc(fmtDateTime(activity.lastReply.at))} — ${esc(activity.lastReply.rule)} (${Math.round(activity.lastReply.ms / 1000)} ث، <bdi dir="ltr">${esc(activity.lastReply.model)}</bdi>)</p>`
    : '<p class="muted">لم يرد البوت على أي سؤال منذ آخر تشغيل.</p>';
  const err = activity.lastError
    ? `<div class="alert bad">آخر مشكلة (${esc(fmtDateTime(activity.lastError.at))}): ${esc(activity.lastError.note)} — ${esc(activity.lastError.rule)}</div>`
    : '';
  return `<section class="card"><h2>النشاط</h2>
    <div class="stats"><div class="stat"><b>${activity.replies || 0}</b><span>ردود منذ آخر تشغيل</span></div></div>
    ${last}${err}</section>`;
}

function render(req, res, user, flash) {
  const account = getAccount(user.id);
  const sub = subscriptionInfo(account);
  const active = isActiveCustomer(user.id);
  const link = getLinkStatus(user.id);
  const keys = listKeys(user.id);
  const rules = listRules(user.id);
  const waiting = ['connecting', 'waiting_qr', 'waiting_code'].includes(link.status);

  const steps = `<section class="card"><h2>ابدأ في 3 خطوات</h2><ol class="steps">
    <li class="${keys.length || rules.some((r) => r.key_id === 0) ? 'done' : ''}"><b>أضف مفتاح ذكاء</b> — Gemini مجاني. <a href="/keys">مفاتيح الذكاء</a></li>
    <li class="${rules.length ? 'done' : ''}"><b>أنشئ تخصيصًا</b> لتصنيف في واتساب (مثل «اختبار») وحدد طريقة الرد. <a href="/rules">التخصيصات</a></li>
    <li class="${link.status === 'connected' ? 'done' : ''}"><b>اربط رقم واتساب للأعمال</b> من الأسفل، ثم ضع محادثات الطلاب في التصنيف.</li>
  </ol></section>`;

  const subCard = `<div class="alert ${sub.chip === 'ok' ? 'ok' : sub.chip === 'warn' ? 'warn' : 'bad'}">
    <b>الاشتراك: ${esc(sub.text)}</b> — ${esc(sub.detail)}
    ${sub.chip === 'ok' ? '' : contactButtons(`مرحبًا، أريد تفعيل/تجديد اشتراك بوت حڪيم لحساب: ${user.username}`)}</div>`;

  const welcome = new URL(req.url, 'http://x').searchParams.has('welcome');
  const welcomeCard = welcome ? `<section class="card" style="border-color:var(--gold)"><h2>🎉 أهلًا بك في بوت حڪيم</h2>
    <p>تم إنشاء حسابك. جهّز البوت الآن بالخطوات أدناه، وسيبدأ الرد بعد تفعيل اشتراكك.</p>
    <div class="actions"><a class="btn gold" href="/guide">اقرأ الشرح خطوة بخطوة</a></div></section>` : '';
  const body = `${waiting ? '<meta http-equiv="refresh" content="5">' : ''}
    <h1>أهلًا ${esc(user.username)} 👋</h1><p class="sub">لوحة تحكم البوت الخاص بك</p>${welcomeCard}
    ${subCard}
    ${!(keys.length && rules.length && link.status === 'connected') ? steps : ''}
    <div class="grid">${whatsappCard(link, active, rules)}${activityCard(link.activity || {})}</div>
    <div class="tip">بياناتك محمية: لا نحفظ الرسائل ولا الصور، والبوت لا يقرأ إلا المحادثات التي تختارها. التفاصيل في <a href="/guide#privacy">الشرح ← الأمان والخصوصية</a>.</div>`;

  send(res, page(user, '/whatsapp', 'الرئيسية', body, { flash, install: welcome }));
}

export async function handleWhatsAppPage(req, res, user, publicOrigin) {
  if (!user || user.role !== 'customer') {
    redirect(res, '/login');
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

  let form;
  try {
    form = await readForm(req, 4096);
  } catch (e) {
    redirect(res, '/whatsapp', { type: 'bad', text: e.message });
    return;
  }

  try {
    const action = form.get('action');
    if (action === 'disconnect') {
      await disconnectWhatsApp(user.id);
      redirect(res, '/whatsapp', { text: 'تم فصل واتساب.' });
      return;
    }
    if (action === 'link') {
      await beginWhatsAppLink(user.id, form.get('mode'), form.get('phone') || '');
      redirect(res, '/whatsapp');
      return;
    }
    redirect(res, '/whatsapp');
  } catch (e) {
    redirect(res, '/whatsapp', { type: 'bad', text: e.message });
  }
}
