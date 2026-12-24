// تحويل المنصة إلى تطبيق يُثبَّت على الجوال (PWA): البيان، عامل الخدمة، الأيقونات
import { ICONS } from './icons.js';
import { BRAND } from './ui.js';

const MANIFEST = JSON.stringify({
  name: BRAND,
  short_name: 'حڪيم',
  description: 'بوت يحل أسئلة طلابك على واتساب تلقائيًا بالذكاء الاصطناعي',
  lang: 'ar',
  dir: 'rtl',
  start_url: '/dashboard?source=app',
  scope: '/',
  display: 'standalone',
  orientation: 'portrait',
  background_color: '#f1eee6',
  theme_color: '#0f2e2e',
  icons: [
    { src: '/icons/icon192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icons/icon512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/icons/maskable512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
  shortcuts: [
    { name: 'التخصيصات', url: '/rules', icons: [{ src: '/icons/icon192.png', sizes: '192x192' }] },
    { name: 'شرح الاستخدام', url: '/guide', icons: [{ src: '/icons/icon192.png', sizes: '192x192' }] },
  ],
});

const VERSION = 'hakeem-v3';
const SW = `
const CACHE = '${VERSION}';
const SHELL = ['/offline', '/icons/icon192.png', '/manifest.webmanifest'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith('/icons/')) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
    return;
  }
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match('/offline')));
  }
});
`;

const OFFLINE = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#0f2e2e">
<title>${BRAND}</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f1eee6;color:#0f2e2e;font:16px/1.7 system-ui,Tahoma,sans-serif;text-align:center;padding:24px}
img{width:72px;height:72px;border-radius:18px}button{font:inherit;font-weight:600;background:#0f2e2e;color:#fff;border:0;border-radius:12px;padding:10px 22px;margin-top:10px}</style></head>
<body><div><img src="/icons/icon192.png" alt=""><h1>لا يوجد اتصال بالإنترنت</h1><p>البوت يعمل على السيرفر حتى لو كان جوالك غير متصل.<br>تحقق من الإنترنت ثم أعد المحاولة.</p>
<button onclick="location.reload()">إعادة المحاولة</button></div></body></html>`;

// يعيد true إذا عالج الطلب
export function handlePwa(req, res, path) {
  if (req.method !== 'GET') return false;

  if (path === '/manifest.webmanifest') {
    res.writeHead(200, { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
    res.end(MANIFEST);
    return true;
  }
  if (path === '/sw.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache', 'Service-Worker-Allowed': '/' });
    res.end(SW);
    return true;
  }
  if (path === '/offline') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(OFFLINE);
    return true;
  }
  const icon = /^\/icons\/(icon192|icon512|maskable512|apple180)\.png$/.exec(path)
    || (path === '/apple-touch-icon.png' ? [null, 'apple180'] : null)
    || (path === '/favicon.ico' ? [null, 'icon192'] : null);
  if (icon) {
    res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=604800' });
    res.end(Buffer.from(ICONS[icon[1]], 'base64'));
    return true;
  }
  return false;
}
