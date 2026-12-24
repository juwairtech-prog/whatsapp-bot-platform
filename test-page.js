// «جرّب التخصيص»: يرفع العميل صورة سؤال ويرى الرد وزمنه دون إرساله لأحد
import { askAI, PROVIDERS, SPEEDS } from './ai-providers.js';
import { buildSystem, resolveKey, STYLE_TOKENS, tidy } from './bot-engine.js';
import { getRule, PLATFORM_KEY_ID, readReferencePdf, REPLY_STYLES } from './rules.js';
import { isActiveCustomer } from './whatsapp-link.js';
import { esc, page, readMultipart, redirect, send, sameOrigin } from './ui.js';

const MAX_IMAGE = 8 * 1024 * 1024;
const usage = new Map(); // حد بسيط: 10 تجارب كل 10 دقائق

function allowed(userId) {
  const now = Date.now();
  const list = (usage.get(userId) || []).filter((t) => now - t < 10 * 60 * 1000);
  if (list.length >= 10) return false;
  list.push(now);
  usage.set(userId, list);
  return true;
}

function form(rule, result = '') {
  return `<h1>جرّب: ${esc(rule.name)}</h1>
  <p class="sub">${esc(REPLY_STYLES[rule.reply_style] || '')} · ${esc(SPEEDS[rule.speed] || '')}</p>
  ${result}
  <section class="card">
    <form method="post" action="/test?rule=${rule.id}" enctype="multipart/form-data">
      <label for="image">صورة السؤال</label>
      <input id="image" name="image" type="file" accept="image/*">
      <p class="hint">صوّر السؤال أو اختر صورة من المعرض. التجربة لا تُرسل شيئًا على واتساب.</p>
      <label for="text">أو اكتب السؤال نصًا</label>
      <textarea id="text" name="text" maxlength="3000" placeholder="مثال: ما ناتج 12 × 8 ؟ أ) 96 ب) 86 ج) 106"></textarea>
      <div class="actions"><button class="gold">جرّب الآن</button><a class="btn soft" href="/rules">رجوع</a></div>
    </form>
  </section>
  <div class="tip">ما تراه هنا هو نفس الرد الذي سيصل للطالب (بدون التأخير المضبوط في التخصيص).</div>`;
}

export async function handleTestPage(req, res, user, publicOrigin) {
  if (!user || user.role !== 'customer') {
    redirect(res, '/login');
    return;
  }
  const ruleId = Number(new URL(req.url, 'http://x').searchParams.get('rule'));
  const rule = getRule(user.id, ruleId);
  if (!rule) {
    redirect(res, '/rules', { type: 'bad', text: 'التخصيص غير موجود.' });
    return;
  }

  if (req.method === 'GET') {
    send(res, page(user, '/rules', 'تجربة التخصيص', form(rule)));
    return;
  }
  if (req.method !== 'POST' || !sameOrigin(req, publicOrigin)) {
    res.writeHead(403).end();
    return;
  }

  const show = (html, status = 200) => send(res, page(user, '/rules', 'تجربة التخصيص', form(rule, html)), status);

  let fields;
  let file;
  try {
    ({ fields, file } = await readMultipart(req, MAX_IMAGE + 64 * 1024));
  } catch {
    show('<div class="alert bad">الصورة أكبر من 8 ميجا.</div>', 400);
    return;
  }

  const text = String(fields.text || '').trim();
  const image = file?.data?.length && /^image\//.test(guessMime(file.data))
    ? { base64: file.data.toString('base64'), mime: guessMime(file.data) }
    : null;
  if (!image && text.length < 3) {
    show('<div class="alert warn">اختر صورة سؤال أو اكتب السؤال.</div>', 400);
    return;
  }
  if (!allowed(user.id)) {
    show('<div class="alert warn">جربت كثيرًا. انتظر بضع دقائق.</div>', 429);
    return;
  }
  if (rule.key_id === PLATFORM_KEY_ID && !isActiveCustomer(user.id)) {
    show('<div class="alert warn">تجربة «مفتاح المنصة» تتاح بعد تفعيل اشتراكك. أضف مفتاحك الخاص لتجرّب الآن.</div>', 403);
    return;
  }
  const creds = resolveKey(user.id, rule);
  if (!creds) {
    show('<div class="alert bad">هذا التخصيص بدون مفتاح ذكاء صالح. عدّله واختر مفتاحًا.</div>', 400);
    return;
  }

  try {
    const result = await askAI({
      provider: creds.provider,
      key: creds.key,
      model: rule.model,
      speed: rule.speed,
      system: buildSystem(rule),
      prompt: image ? 'حل السؤال الموجود في الصورة.' : `السؤال:\n${text}`,
      image: image || undefined,
      reference: rule.reference_file ? { pdf: readReferencePdf(user.id, rule.id) } : null,
      maxTokens: STYLE_TOKENS[rule.reply_style] || 500,
    });
    show(`<section class="card"><div class="item-head"><h2>الرد</h2>
      <span class="chip ok">⏱️ ${(result.ms / 1000).toFixed(1)} ثانية</span></div>
      <div class="result" dir="auto">${esc(tidy(result.text))}</div>
      <p class="meta">${esc(PROVIDERS[creds.provider]?.name || '')} · <bdi dir="ltr">${esc(result.model)}</bdi></p></section>`);
  } catch (e) {
    const notes = {
      auth: 'المفتاح مرفوض. تحقق منه في تبويب «المفاتيح».',
      quota: 'رصيد المفتاح انتهى أو تجاوز الحد.',
      bad_model: 'اسم النموذج غير صحيح. اتركه فارغًا في التخصيص.',
      busy: 'المزود مزدحم الآن. أعد المحاولة بعد قليل.',
    };
    show(`<div class="alert bad">${esc(notes[e.kind] || 'تعذر الحصول على رد.')}</div>`, 502);
  }
}

// نتعرف على نوع الصورة من أول بايتات الملف
function guessMime(buf) {
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50) return 'image/png';
  if (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  if (buf.subarray(0, 3).toString() === 'GIF') return 'image/gif';
  return 'application/octet-stream';
}
