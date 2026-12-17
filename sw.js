// Service worker بتاع «أثر»: بيخلي التطبيق يفتح حتى لو النت ضعيف.
// لما تعدّل أي ملف وترفعه، غيّر رقم النسخة هنا (v1 ← v2) عشان الكل ياخد التعديل.
const CACHE = 'athar-v12';

const SHELL = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './util.js',
  './data.js',
  './store.js',
  './reader.js',
  './extras.js',
  './azkar.js',
  './quran-meta.js',
  './vendor/qrcode.mjs',
  './firebase-config.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './fonts/alexandria-arabic-wght-normal.woff2',
  './fonts/alexandria-latin-wght-normal.woff2',
  './fonts/amiri-arabic-400-normal.woff2',
  './fonts/amiri-arabic-700-normal.woff2',
  './fonts/amiri-latin-400-normal.woff2',
  './fonts/amiri-latin-700-normal.woff2',
  './fonts/amiri-quran-arabic-400-normal.woff2',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // ملفات التطبيق نفسه: من النت الأول (عشان التعديلات توصل)، ولو مفيش نت من الكاش
  if (url.origin === self.location.origin) {
    const key = req.mode === 'navigate' ? './' : req;
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(key, copy)); }
          return res;
        })
        .catch(() => caches.match(key, { ignoreSearch: true }).then((r) => r || caches.match('./')))
    );
    return;
  }

  // مكتبة Firebase (رقم النسخة ثابت في الرابط): من الكاش الأول
  if (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      }))
    );
  }
  // أي حاجة تانية (زي قاعدة البيانات نفسها) بتعدّي عادي من غير تدخل
});

// ---------------------------------------------------------------------
//  إشعارات الجمعة: بتوصل من Firebase وبنعرضها هنا
// ---------------------------------------------------------------------
self.addEventListener('push', (e) => {
  let d = {};
  try { const j = e.data ? e.data.json() : {}; d = j.data || j.notification || j; } catch {}
  const title = d.title || 'أثر';
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || 'ادعي لحبايبك اللي سبقونا 🤍',
    icon: './icons/icon-192.png',
    badge: './icons/icon-192.png',
    dir: 'rtl',
    lang: 'ar',
    tag: d.tag || 'athar',
    data: { url: d.url || './' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.location.href).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if (c.url === url && 'focus' in c) return c.focus();
    return self.clients.openWindow(url);
  }));
});
