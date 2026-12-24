// صفحة التخصيصات: لكل تصنيف أو محادثة ذكاء وطريقة رد ومرجع
import { listKeys } from './ai-keys.js';
import { PROVIDERS, SPEEDS } from './ai-providers.js';
import {
  deleteRule, getRule, listRules, MAX_PDF_BYTES, platformKeyAllowed, PLATFORM_KEY_ID,
  removeReferenceFile, REPLY_STYLES, saveRule, toggleRule,
} from './rules.js';
import { esc, flashFrom, page, readForm, readMultipart, redirect, send, sameOrigin } from './ui.js';

const DEFAULTS = {
  name: '', target_type: 'label', target_value: 'اختبار', key_id: '', model: '', speed: 'fast',
  reply_style: 'brief', instructions: '', reference_text: '', reference_file: '',
  delay_min: 0, delay_max: 0, quote_reply: 1, answer_text: 0, enabled: 1,
};

function keyOptions(userId, selected) {
  const keys = listKeys(userId);
  const opts = keys.map((k) => `<option value="${k.id}"${Number(selected) === k.id ? ' selected' : ''}>${esc(k.label)} — ${esc(PROVIDERS[k.provider]?.name || k.provider)}</option>`);
  if (platformKeyAllowed()) {
    opts.push(`<option value="${PLATFORM_KEY_ID}"${String(selected) === '0' ? ' selected' : ''}>مفتاح المنصة (Gemini)</option>`);
  }
  return { html: opts.join(''), count: opts.length };
}

function ruleForm(userId, rule, error) {
  const r = { ...DEFAULTS, ...rule };
  const keys = keyOptions(userId, r.key_id === null ? '' : r.key_id);
  const models = [...new Set(Object.values(PROVIDERS).flatMap((p) => p.suggestions))];
  const checked = (v) => (v ? ' checked' : '');

  return `<h1>${rule?.id ? 'تعديل التخصيص' : 'تخصيص جديد'}</h1>
  <p class="sub">حدد على من يُطبَّق، وبأي ذكاء، وكيف يرد.</p>
  ${error ? `<div class="alert bad">${esc(error)}</div>` : ''}
  ${keys.count ? '' : '<div class="alert warn">أضف مفتاح ذكاء أولًا من صفحة <a href="/keys">مفاتيح الذكاء</a>.</div>'}
  <form method="post" action="/rules" enctype="multipart/form-data">
    <input type="hidden" name="action" value="save"><input type="hidden" name="id" value="${rule?.id || ''}">

    <section class="card"><h2>١. على من يُطبَّق</h2>
      <label for="name">اسم التخصيص</label>
      <input id="name" name="name" required maxlength="60" value="${esc(r.name)}" placeholder="مثل: طلاب الرياضيات">
      <label for="target_type">نوع الهدف</label>
      <select id="target_type" name="target_type">
        <option value="label"${r.target_type === 'label' ? ' selected' : ''}>تصنيف في واتساب للأعمال</option>
        <option value="chat"${r.target_type === 'chat' ? ' selected' : ''}>محادثة/أرقام محددة</option>
      </select>
      <label for="target_value">اسم التصنيف أو الأرقام</label>
      <input id="target_value" name="target_value" required value="${esc(r.target_value)}" dir="auto">
      <p class="hint">للتصنيف: اكتب اسمه كما هو في واتساب. للأرقام: بالصيغة الدولية، وافصل بينها بفاصلة. تخصيص الرقم المحدد يتقدم على تخصيص التصنيف.</p>
      <label class="check"><input type="checkbox" name="enabled" value="1"${checked(r.enabled)}> التخصيص مفعّل</label>
    </section>

    <section class="card"><h2>٢. الذكاء الاصطناعي</h2>
      <label for="key_id">المفتاح</label>
      <select id="key_id" name="key_id" required><option value="">— اختر —</option>${keys.html}</select>
      <label for="speed">السرعة والدقة</label>
      <select id="speed" name="speed">${Object.entries(SPEEDS).map(([k, v]) => `<option value="${k}"${r.speed === k ? ' selected' : ''}>${v}</option>`).join('')}</select>
      <p class="hint">«فوري» للاختيار من متعدد والصح والخطأ. «تفكير عميق» للمسائل الصعبة (أبطأ قليلًا لكن أدق).</p>
      <details><summary>نموذج محدد (اختياري)</summary>
        <label for="model">اسم النموذج</label>
        <input id="model" name="model" list="models" dir="ltr" value="${esc(r.model)}" placeholder="اتركه فارغًا ليختار البوت الأنسب">
        <datalist id="models">${models.map((m) => `<option value="${m}">`).join('')}</datalist>
        <p class="hint">يجب أن يناسب مزود المفتاح المختار.</p>
      </details>
    </section>

    <section class="card"><h2>٣. طريقة الرد</h2>
      <label for="reply_style">شكل الإجابة</label>
      <select id="reply_style" name="reply_style">${Object.entries(REPLY_STYLES).map(([k, v]) => `<option value="${k}"${r.reply_style === k ? ' selected' : ''}>${v}</option>`).join('')}</select>
      <label for="instructions">تعليمات إضافية (اختياري)</label>
      <textarea id="instructions" name="instructions" maxlength="2000" placeholder="مثال: أجب بالعربية دائمًا. اكتب رقم السؤال قبل الإجابة. لا تذكر أنك ذكاء اصطناعي.">${esc(r.instructions)}</textarea>
      <div class="row">
        <div><label for="delay_min">تأخير الرد من (ثانية)</label><input id="delay_min" name="delay_min" type="number" min="0" max="120" value="${r.delay_min}"></div>
        <div><label for="delay_max">إلى (ثانية)</label><input id="delay_max" name="delay_max" type="number" min="0" max="180" value="${r.delay_max}"></div>
      </div>
      <p class="hint">0 = أسرع رد ممكن. مدة عشوائية بين الرقمين تجعل الرد يبدو طبيعيًا.</p>
      <div class="tip">الردود مختصرة تلقائيًا. «الإجابة فقط» هي الأسرع والأرخص.</div>
      <label class="check"><input type="checkbox" name="quote_reply" value="1"${checked(r.quote_reply)}> الرد مقتبسًا على رسالة السؤال</label>
      <label class="check"><input type="checkbox" name="answer_text" value="1"${checked(r.answer_text)}> الرد أيضًا على الأسئلة المكتوبة نصًا (وليس الصور فقط)</label>
    </section>

    <section class="card"><h2>٤. المرجع (اختياري)</h2>
      <p class="hint">أضف مرجع المقرر ليعتمد عليه البوت في الإجابة. النص أسرع من ملف PDF.</p>
      <label for="reference_text">نص المرجع</label>
      <textarea id="reference_text" name="reference_text" maxlength="30000" placeholder="الصق ملخص المقرر أو أهم القوانين والتعريفات…">${esc(r.reference_text)}</textarea>
      <label for="pdf">ملف PDF للمرجع (حتى ${MAX_PDF_BYTES / 1024 / 1024} ميجا)</label>
      <input id="pdf" name="pdf" type="file" accept="application/pdf">
      ${r.reference_file ? `<p class="hint">الملف الحالي: <bdi>${esc(r.reference_file)}</bdi></p>
        <label class="check"><input type="checkbox" name="remove_pdf" value="1"> حذف الملف الحالي</label>` : ''}
    </section>

    <div class="actions"><button class="gold">حفظ التخصيص</button><a class="btn soft" href="/rules">إلغاء</a></div>
  </form>`;
}

function rulesList(userId) {
  const rules = listRules(userId);
  const items = rules.map((r) => `<li><div class="item-head">
    <div><b>${esc(r.name)}</b> ${r.enabled ? '<span class="chip ok">مفعّل</span>' : '<span class="chip">متوقف</span>'}
      <div class="meta">${r.target_type === 'label' ? `تصنيف «<bdi>${esc(r.target_value)}</bdi>»` : `أرقام: <bdi dir="ltr">${esc(r.target_value.split(',').join(', '))}</bdi>`}
      · ${esc(REPLY_STYLES[r.reply_style] || '')} · ${r.key_id === PLATFORM_KEY_ID ? 'مفتاح المنصة' : r.key_label ? esc(r.key_label) : '<span style="color:var(--bad)">بدون مفتاح!</span>'}
      ${r.delay_max ? ` · تأخير ${r.delay_min}–${r.delay_max} ث` : ''}${r.reference_text || r.reference_file ? ' · 📘 مرجع' : ''} · ${r.replies} رد</div></div>
    <div class="actions" style="margin:0">
      <a class="btn gold small" href="/test?rule=${r.id}">جرّب</a>
      <a class="btn soft small" href="/rules?edit=${r.id}">تعديل</a>
      <form method="post" action="/rules"><input type="hidden" name="action" value="toggle"><input type="hidden" name="id" value="${r.id}"><button class="soft small">${r.enabled ? 'إيقاف' : 'تفعيل'}</button></form>
      <form method="post" action="/rules" onsubmit="return confirm('حذف هذا التخصيص؟')"><input type="hidden" name="action" value="delete"><input type="hidden" name="id" value="${r.id}"><button class="danger small">حذف</button></form>
    </div></div></li>`).join('');

  return `<div class="item-head"><div><h1>التخصيصات</h1>
    <p class="sub">لكل تصنيف أو محادثة ذكاء وطريقة رد ومرجع خاص.</p></div>
    <a class="btn gold" href="/rules?new=1">+ تخصيص جديد</a></div>
    <div class="tip">اضغط «جرّب» بجانب أي تخصيص وارفع صورة سؤال لترى الرد وزمنه قبل أن يصل للطلاب.</div>
    <section class="card">${rules.length ? `<ul class="list">${items}</ul>` : `<div class="center"><p>لا توجد تخصيصات بعد.</p>
      <p class="hint">مثال: تخصيص لتصنيف «اختبار» يرد بالإجابة فقط، وآخر لتصنيف «شرح» يرد بالشرح خطوة بخطوة.</p>
      <a class="btn gold" href="/rules?new=1">أنشئ أول تخصيص</a></div>`}</section>`;
}

export async function handleRulesPage(req, res, user, publicOrigin) {
  if (!user || user.role !== 'customer') {
    redirect(res, '/login');
    return;
  }

  if (req.method === 'GET') {
    const q = new URL(req.url, 'http://x').searchParams;
    if (q.get('new')) {
      send(res, page(user, '/rules', 'تخصيص جديد', ruleForm(user.id, null)));
      return;
    }
    if (q.get('edit')) {
      const rule = getRule(user.id, Number(q.get('edit')));
      if (!rule) return redirect(res, '/rules', { type: 'bad', text: 'التخصيص غير موجود.' });
      send(res, page(user, '/rules', 'تعديل التخصيص', ruleForm(user.id, rule)));
      return;
    }
    send(res, page(user, '/rules', 'التخصيصات', rulesList(user.id), { flash: flashFrom(req) }));
    return;
  }

  if (req.method !== 'POST' || !sameOrigin(req, publicOrigin)) {
    res.writeHead(403).end();
    return;
  }

  let fields;
  let file = null;
  try {
    if ((req.headers['content-type'] || '').startsWith('multipart/form-data')) {
      ({ fields, file } = await readMultipart(req, MAX_PDF_BYTES + 200 * 1024));
    } else {
      fields = Object.fromEntries(await readForm(req, 8192));
    }
  } catch (e) {
    redirect(res, '/rules', { type: 'bad', text: e.message.includes('أكبر') ? 'الملف أكبر من 15 ميجا.' : e.message });
    return;
  }

  const id = Number(fields.id) || 0;
  try {
    if (fields.action === 'delete') {
      deleteRule(user.id, id);
      return redirect(res, '/rules', { text: 'تم حذف التخصيص.' });
    }
    if (fields.action === 'toggle') {
      toggleRule(user.id, id);
      return redirect(res, '/rules', { text: 'تم تحديث التخصيص.' });
    }
    if (fields.action === 'save') {
      const savedId = saveRule(user.id, id || null, fields, file?.field === 'pdf' ? file : null);
      if (fields.remove_pdf && !file) removeReferenceFile(user.id, savedId);
      return redirect(res, '/rules', { text: 'تم حفظ التخصيص ✅' });
    }
    redirect(res, '/rules');
  } catch (e) {
    const draft = { ...fields, id, enabled: fields.enabled ? 1 : 0, quote_reply: fields.quote_reply ? 1 : 0, answer_text: fields.answer_text ? 1 : 0 };
    if (id) draft.reference_file = getRule(user.id, id)?.reference_file || '';
    send(res, page(user, '/rules', 'التخصيص', ruleForm(user.id, draft, e.message)), 400);
  }
}
