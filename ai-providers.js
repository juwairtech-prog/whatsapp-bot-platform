// مزودو الذكاء الاصطناعي: Gemini و OpenAI و Claude
// كل مزود يستقبل صورة السؤال (+ مرجع اختياري) ويعيد نص الإجابة.

export const PROVIDERS = {
  gemini: {
    name: 'Gemini (Google)',
    keyUrl: 'https://aistudio.google.com/apikey',
    keyHint: 'يبدأ غالبًا بـ AIza — مجاني بحدود يومية',
    models: {
      fastest: 'gemini-3.5-flash-lite',
      fast: 'gemini-3.8-flash',
      accurate: 'gemini-3.8-flash',
    },
    suggestions: ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-flash-latest'],
    fallbacks: ['gemini-3.6-flash', 'gemini-3.5-flash-lite'],
  },
  openai: {
    name: 'ChatGPT (OpenAI)',
    keyUrl: 'https://platform.openai.com/api-keys',
    keyHint: 'يبدأ بـ sk- — يحتاج رصيدًا مدفوعًا',
    models: {
      fastest: 'gpt-6-luna',
      fast: 'gpt-6.1-terra',
      accurate: 'gpt-6.2-sol',
    },
    suggestions: ['gpt-6.1-terra', 'gpt-6-luna', 'gpt-6.2-sol', 'chat-latest'],
    fallbacks: ['gpt-6.1-terra', 'gpt-6-luna'],
  },
  anthropic: {
    name: 'Claude (Anthropic)',
    keyUrl: 'https://platform.claude.com/settings/keys',
    keyHint: 'يبدأ بـ sk-ant- — يحتاج رصيدًا مدفوعًا',
    models: {
      fastest: 'claude-haiku-5-5',
      fast: 'claude-haiku-5-5',
      accurate: 'claude-sonnet-5-5',
    },
    suggestions: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'],
    fallbacks: ['claude-haiku-5-5'],
  },
};

export const SPEEDS = {
  fastest: 'الأسرع (نموذج خفيف)',
  fast: 'سريع ودقيق (موصى به)',
  accurate: 'الأدق (أبطأ قليلًا)',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class AiError extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind; // busy | auth | quota | bad_model | other
  }
}

function classify(status, message) {
  const m = String(message || '');
  if (status === 401 || status === 403 || /api key|api_key|unauthori[sz]ed|permission/i.test(m) && status < 500 && status !== 429) {
    return new AiError('auth', m);
  }
  if (status === 429 && /quota|billing|credit|insufficient/i.test(m)) return new AiError('quota', m);
  if (status === 402) return new AiError('quota', m);
  if (status === 404 || /model.*(not found|does not exist)|unknown model/i.test(m)) return new AiError('bad_model', m);
  if (status === 429 || status === 529 || status >= 500) return new AiError('busy', m);
  return new AiError('other', m);
}

async function post(url, headers, body) {
  const res = await fetch(url, {
    method: 'POST',
    signal: AbortSignal.timeout(90000),
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw classify(res.status, data.error?.message || data.message || res.statusText);
  return data;
}

// ===== Gemini =====
async function callGemini({ key, model, speed, system, prompt, image, reference }) {
  const parts = [];
  if (reference?.pdf) parts.push({ inline_data: { mime_type: 'application/pdf', data: reference.pdf } });
  if (image) parts.push({ inline_data: { mime_type: image.mime, data: image.base64 } });
  parts.push({ text: prompt });

  const body = {
    system_instruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts }],
  };
  // 3.8 Flash يدعم low / medium / high فقط. low الأسرع، high الأدق.
  if (!/lite/.test(model)) {
    body.generationConfig = { thinkingConfig: { thinkingLevel: speed === 'accurate' ? 'high' : 'low' } };
  }

  let data;
  try {
    data = await post(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      { 'x-goog-api-key': key },
      body,
    );
  } catch (e) {
    // إن رفض النموذج إعداد التفكير نعيد بدونه
    if (e.kind === 'other' && body.generationConfig && /think/i.test(e.message)) {
      delete body.generationConfig;
      data = await post(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        { 'x-goog-api-key': key },
        body,
      );
    } else {
      throw e;
    }
  }

  return (data.candidates?.[0]?.content?.parts || [])
    .filter((p) => p.text && !p.thought)
    .map((p) => p.text)
    .join('\n')
    .trim();
}

// ===== OpenAI (Responses API) =====
async function callOpenAI({ key, model, system, prompt, image, reference }) {
  const content = [];
  if (reference?.pdf) {
    content.push({ type: 'input_file', filename: 'reference.pdf', file_data: `data:application/pdf;base64,${reference.pdf}` });
  }
  if (image) content.push({ type: 'input_image', image_url: `data:${image.mime};base64,${image.base64}` });
  content.push({ type: 'input_text', text: prompt });

  const data = await post('https://api.openai.com/v1/responses', { Authorization: `Bearer ${key}` }, {
    model,
    instructions: system,
    input: [{ role: 'user', content }],
    max_output_tokens: 3000,
  });

  if (typeof data.output_text === 'string' && data.output_text.trim()) return data.output_text.trim();
  return (data.output || [])
    .flatMap((o) => o.content || [])
    .filter((c) => c.type === 'output_text' && c.text)
    .map((c) => c.text)
    .join('\n')
    .trim();
}

// ===== Claude (Anthropic Messages API) =====
async function callClaude({ key, model, system, prompt, image, reference }) {
  const content = [];
  if (reference?.pdf) {
    // نخزّن المرجع مؤقتًا لدى Claude فتصبح الطلبات التالية أسرع وأرخص
    content.push({
      type: 'document',
      source: { type: 'base64', media_type: 'application/pdf', data: reference.pdf },
      cache_control: { type: 'ephemeral' },
    });
  }
  if (image) {
    const mime = /^image\/(jpeg|png|gif|webp)$/.test(image.mime) ? image.mime : 'image/jpeg';
    content.push({ type: 'image', source: { type: 'base64', media_type: mime, data: image.base64 } });
  }
  content.push({ type: 'text', text: prompt });

  const data = await post('https://api.anthropic.com/v1/messages', {
    'x-api-key': key,
    'anthropic-version': '2023-06-01',
  }, {
    model,
    max_tokens: 3000,
    system,
    messages: [{ role: 'user', content }],
  });

  return (data.content || [])
    .filter((c) => c.type === 'text' && c.text)
    .map((c) => c.text)
    .join('\n')
    .trim();
}

const CALLERS = { gemini: callGemini, openai: callOpenAI, anthropic: callClaude };

/**
 * يطلب الإجابة من المزود مع إعادة المحاولة والانتقال لنموذج احتياطي عند الازدحام.
 * يعيد { text, model, ms } أو يرمي AiError.
 */
export async function askAI({ provider, key, model, speed = 'fast', system, prompt, image, reference }) {
  const p = PROVIDERS[provider];
  if (!p) throw new AiError('other', 'مزود غير معروف');

  const main = model || p.models[speed] || p.models.fast;
  const chain = [main, ...p.fallbacks.filter((m) => m !== main)];
  const started = Date.now();
  let lastError;

  for (const m of chain) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const text = await CALLERS[provider]({ key, model: m, speed, system, prompt, image, reference });
        return { text, model: m, ms: Date.now() - started };
      } catch (e) {
        lastError = e instanceof AiError ? e : new AiError('busy', e.cause?.code || e.name || String(e));
        if (!(e instanceof AiError) && process.env.DEBUG_AI) console.error(e);
        if (lastError.kind === 'auth' || lastError.kind === 'quota' || lastError.kind === 'other') throw lastError;
        if (lastError.kind === 'bad_model') break; // جرّب النموذج التالي فورًا
        if (attempt === 1) await sleep(1500);
      }
    }
  }
  throw lastError || new AiError('busy', 'لا يوجد رد');
}

// اختبار صلاحية المفتاح بطلب خفيف (قائمة النماذج)
export async function testKey(provider, key) {
  const urls = {
    gemini: ['https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { 'x-goog-api-key': key }],
    openai: ['https://api.openai.com/v1/models', { Authorization: `Bearer ${key}` }],
    anthropic: ['https://api.anthropic.com/v1/models?limit=1', { 'x-api-key': key, 'anthropic-version': '2023-06-01' }],
  };
  const [url, headers] = urls[provider] || [];
  if (!url) return { ok: false, message: 'مزود غير معروف' };

  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
    if (res.ok) return { ok: true, message: 'المفتاح يعمل ✅' };
    const data = await res.json().catch(() => ({}));
    const msg = data.error?.message || res.statusText;
    if (res.status === 401 || res.status === 403 || res.status === 400) {
      return { ok: false, message: `المفتاح مرفوض: ${msg}` };
    }
    return { ok: null, message: `تعذر التحقق الآن (${res.status}). جرّب «اختبار» لاحقًا.` };
  } catch {
    return { ok: null, message: 'تعذر الاتصال بالمزود للتحقق. جرّب «اختبار» لاحقًا.' };
  }
}
