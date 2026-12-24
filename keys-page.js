// صفحة مفاتيح الذكاء الاصطناعي للعميل
import { addKey, deleteKey, listKeys, retestKey } from './ai-keys.js';
import { PROVIDERS } from './ai-providers.js';
import { platformKeyAllowed } from './rules.js';
import { esc, flashFrom, page, readForm, redirect, send, sameOrigin } from './ui.js';

const STATUS = { ok: ['ok', 'يعمل'], error: ['bad', 'مرفوض'], unknown: ['', 'لم يُختبر'] };

function render(res, user, flash) {
  const keys = listKeys(user.id);

  const providerCards = Object.entries(PROVIDERS).map(([id, p]) => `
    <div class="provider"><div><b>${esc(p.name)}</b><p class="hint">${esc(p.keyHint)}</p></div>
    <a class="btn soft small" href="${p.keyUrl}" target="_blank" rel="noopener">استخرج المفتاح ↗</a></div>`).join('');

  const list = keys.length ? `<ul class="list">${keys.map((k) => {
    const [chip, label] = STATUS[k.status] || STATUS.unknown;
    return `<li><div class="item-head">
      <div><b>${esc(k.label)}</b> <span class="chip ${chip}">${label}</span>
      <div class="meta">${esc(PROVIDERS[k.provider]?.name || k.provider)} · <bdi dir="ltr">${esc(k.hint)}</bdi> · مستخدم في ${k.used_by} تخصيص</div></div>
      <div class="actions" style="margin:0">
        <form method="post" action="/keys"><input type="hidden" name="action" value="test"><input type="hidden" name="id" value="${k.id}"><button class="soft small">اختبار</button></form>
        <form method="post" action="/keys" onsubmit="return confirm('حذف هذا المفتاح؟ التخصيصات التي تستخدمه ستتوقف.')"><input type="hidden" name="action" value="delete"><input type="hidden" name="id" value="${k.id}"><button class="danger small">حذف</button></form>
      </div></div></li>`;
  }).join('')}</ul>` : '<p class="muted">لم تضف أي مفتاح بعد.</p>';

  const body = `<h1>مفاتيح الذكاء</h1>
  <p class="sub">أضف مفتاحك من أي مزود. يمكنك إضافة أكثر من مفتاح واختيار مفتاح مختلف لكل تخصيص.</p>
  ${platformKeyAllowed() ? '<div class="alert ok">متاح لك أيضًا «مفتاح المنصة» المجاني في التخصيصات، لكن مفتاحك الخاص أسرع وأضمن.</div>' : ''}
  <div class="grid">
    <section class="card"><h2>مفاتيحك</h2>${list}</section>
    <section class="card"><h2>إضافة مفتاح</h2>
      <form method="post" action="/keys" autocomplete="off">
        <input type="hidden" name="action" value="add">
        <label for="provider">المزود</label>
        <select id="provider" name="provider">${Object.entries(PROVIDERS).map(([id, p]) => `<option value="${id}">${esc(p.name)}</option>`).join('')}</select>
        <label for="label">اسم للمفتاح (اختياري)</label>
        <input id="label" name="label" maxlength="40" placeholder="مثل: جيميني الأساسي">
        <label for="secret">المفتاح</label>
        <input id="secret" name="secret" required dir="ltr" autocomplete="off" spellcheck="false" placeholder="الصق المفتاح هنا">
        <p class="hint">يُحفظ مشفّرًا ولا يظهر كاملًا مرة أخرى — لا لك ولا للمدير. سنختبره فور الحفظ.</p>
        <div class="actions"><button class="gold">حفظ واختبار</button></div>
      </form>
    </section>
  </div>
  <div class="tip">لا تعرف كيف تستخرج المفتاح؟ اتبع الشرح المصوّر بالخطوات في تبويب <a href="/guide#key">الشرح</a>.</div>
  <section class="card"><h2>من أين أحصل على المفتاح؟</h2>
    <p class="hint" style="margin-bottom:10px">اضغط الرابط، سجّل الدخول، أنشئ مفتاحًا جديدًا وانسخه، ثم الصقه هنا.</p>${providerCards}</section>`;

  send(res, page(user, '/keys', 'مفاتيح الذكاء', body, { flash }));
}

export async function handleKeysPage(req, res, user, publicOrigin) {
  if (!user || user.role !== 'customer') {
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
    const f = await readForm(req, 8192);
    const action = f.get('action');
    const id = Number(f.get('id'));

    if (action === 'add') {
      const r = await addKey(user.id, f.get('provider'), f.get('label'), f.get('secret'));
      redirect(res, '/keys', r.ok
        ? { text: 'تم حفظ المفتاح، وهو يعمل ✅' }
        : { type: 'warn', text: `حُفظ المفتاح لكن: ${r.message}` });
      return;
    }
    if (action === 'test') {
      const r = await retestKey(user.id, id);
      redirect(res, '/keys', { type: r.ok ? 'ok' : r.ok === null ? 'warn' : 'bad', text: r.message });
      return;
    }
    if (action === 'delete') {
      deleteKey(user.id, id);
      redirect(res, '/keys', { text: 'تم حذف المفتاح.' });
      return;
    }
    redirect(res, '/keys');
  } catch (e) {
    redirect(res, '/keys', { type: 'bad', text: e.message });
  }
}
