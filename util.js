// =====================================================================
//  أدوات صغيرة بيستخدمها التطبيق كله
// =====================================================================

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

export const ar = (n) => Number(n || 0).toLocaleString('ar-EG');
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const err = (code) => Object.assign(new Error(code), { code });
export const clone = (o) => JSON.parse(JSON.stringify(o));

export function rid(n) {
  const abc = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return [...bytes].map((b) => abc[b % abc.length]).join('');
}

export const DEVICE = ls.get('athar-device') || (() => { const d = rid(14); ls.set('athar-device', d); return d; })();

export function tsMs(t) {
  if (!t) return Date.now();
  if (typeof t === 'number') return t;
  if (typeof t.toMillis === 'function') return t.toMillis();
  if (typeof t.seconds === 'number') return t.seconds * 1000;
  return Date.now();
}

// العدّ بالمصري: ١ جزء واحد، ٢ جزءين، ٣–١٠ أجزاء، ١١+ جزء
export function count(n, [one, two, few, many]) {
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${ar(n)} ${few}`;
  return `${ar(n)} ${many}`;
}
export function ago(ms) {
  const min = Math.max(0, Date.now() - ms) / 60000;
  if (min < 60) return 'من شوية';
  const h = Math.floor(min / 60);
  if (h < 24) return 'من ' + count(h, ['ساعة', 'ساعتين', 'ساعات', 'ساعة']);
  return 'من ' + count(Math.floor(h / 24), ['يوم', 'يومين', 'أيام', 'يوم']);
}
export const firstWord = (s) => String(s || '').trim().split(/\s+/)[0].slice(0, 12);

export function withTimeout(p, ms) {
  let t;
  return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(err('timeout')), ms); })])
    .finally(() => clearTimeout(t));
}

let toastTimer;
export function toast(msg, ms = 2600) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const t = document.createElement('textarea');
    t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch {}
    t.remove(); return ok;
  }
}

export function problemText(e) {
  const c = e?.code || '';
  const m = String(e?.message || '');
  if (/api.?key/i.test(m)) return 'الـ apiKey في ملف firebase-config.js شكله غلط. انسخه تاني من Firebase.';
  if (c === 'bad-key') return 'لينك التعديل ده مش مظبوط أو قديم.';
  if (c === 'permission-denied') return 'Firebase رفض العملية. اتأكد إنك نسخت القواعد (Rules) كلها ودوست Publish.';
  if (c === 'not-found' || /does not exist|NOT_FOUND/i.test(m)) return 'قاعدة البيانات مش موجودة. اتأكد إنك عملت Firestore Database في مشروع Firebase.';
  if (['timeout', 'unavailable', 'deadline-exceeded'].includes(c)) return 'النت ضعيف أو مقطوع. اتأكد من الاتصال وجرّب تاني.';
  if (c === 'sdk') return 'مقدرناش نحمّل Firebase. اتأكد من النت وجرّب تاني.';
  if (c === 'quota') return 'مساحة التخزين على الجهاز خلصت (وضع التجربة). جرّب صورة أصغر.';
  return 'حصلت مشكلة غير متوقعة. جرّب تاني بعد شوية.';
}

// ---------------------------------------------------------------------
//  سلسلة الهاش بتاعة لينك التعديل
//  السر بيفضل مع صاحب الصفحة بس، والصفحة بيتخزن فيها hash بعد ١٠٠٠ مرة.
//  كل تعديل بيكشف الخطوة اللي قبلها، والقواعد بتتأكد إن hash بتاعها = المخزّن.
// ---------------------------------------------------------------------
export const CHAIN_N = 1000;
export async function sha256hex(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export async function chainAt(secret, k) {
  let c = secret;
  for (let i = 0; i < k; i++) c = await sha256hex(c);
  return c;
}
export async function ownerProof(secret, page) {
  if (!secret || !page || !(page.en > 0)) throw err('bad-key');
  const proof = await chainAt(secret, page.en - 1);
  if ((await sha256hex(proof)) !== page.eh) throw err('bad-key');
  return proof;
}

// ---------------------------------------------------------------------
//  التواريخ: ميلادي وهجري
// ---------------------------------------------------------------------
export function parseDay(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}
export function gregText(d) {
  return new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
}
export function hijriText(d) {
  try {
    return new Intl.DateTimeFormat('ar-EG-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
  } catch { return ''; }
}
function hijriMD(d) {
  try {
    const p = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'numeric' }).formatToParts(d);
    return `${p.find((x) => x.type === 'month').value}-${p.find((x) => x.type === 'day').value}`;
  } catch { return null; }
}
// الأيام المميزة بالهجري (أم القرى). ممكن تفرق يوم عن مصر.
// arafah يوم عرفة، arafah-eve ليلة عرفة، ten العشر الأواخر من رمضان
export function specialDay(now = new Date()) {
  const md = hijriMD(now);
  if (!md) return null;
  const [m, d] = md.split('-').map(Number);
  const eve = now.getHours() >= 17;
  if (m === 12 && d === 9) return 'arafah';
  if (m === 12 && d === 8 && eve) return 'arafah-eve';
  if (m === 9 && (d >= 21 || (d === 20 && eve))) return 'ten';
  return null;
}
export function addDays(s, n) {
  const d = parseDay(s);
  if (!d) return '';
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function shortDate(d) {
  return new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long' }).format(d);
}

// كام يوم فاضل على الذكرى السنوية (ميلادي أو هجري، الأقرب) لو خلال أسبوع
export function anniversary(died) {
  const d = parseDay(died);
  if (!d) return null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  if (today - d < 300 * 864e5) return null;          // أول سنة لسه
  const target = hijriMD(d);
  for (let i = 0; i <= 7; i++) {
    const day = new Date(today); day.setDate(today.getDate() + i);
    if (day.getDate() === d.getDate() && day.getMonth() === d.getMonth()) return { days: i, kind: 'م' };
    if (target && hijriMD(day) === target) return { days: i, kind: 'هـ' };
  }
  return null;
}
