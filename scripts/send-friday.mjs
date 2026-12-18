// =====================================================================
//  إشعارات «أثر». بتشتغل لوحدها من GitHub Actions.
//  محتاج سر FIREBASE_SERVICE_ACCOUNT في إعدادات الريبو (مش في الملفات!).
//
//  MODE=friday   إشعار الجمعة + ملخص الأسبوع لكل صفحة (كل جمعة)
//  MODE=hour     «آخر ساعة من يوم الجمعة» قبل المغرب بساعة (كل جمعة، بيستنى لحد الميعاد)
//  MODE=special  تذكير يوم عرفة وأول العشر الأواخر (كل يوم الصبح، وبيخرج لو مفيش مناسبة)
//  MODE=news     رسالة واحدة لكل موبايل عن الجديد في التطبيق (بإيدك بس من Run workflow)
//  MODE=message  رسالة واحدة لكل موبايل بالنص اللي في TEXT (بإيدك بس من Run workflow)
// =====================================================================

const MODE = process.env.MODE || 'friday';
const NOW = () => (process.env.ATHAR_NOW ? new Date(process.env.ATHAR_NOW) : new Date());   // ATHAR_NOW للتجربة بس
const TEXT = (process.env.TEXT || '').trim().slice(0, 300);
const SITE = (process.env.SITE_URL || 'https://mohamedessam1574.github.io/Athar/').replace(/\/?$/, '/');

// ------------------------------- التاريخ الهجري (أم القرى، زي التطبيق)
export function hijriOf(date) {
  const p = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'numeric', timeZone: 'Africa/Cairo' })
    .formatToParts(date);
  return { m: +p.find((x) => x.type === 'month').value, d: +p.find((x) => x.type === 'day').value };
}
export function specialOf(h) {
  if (h.m === 12 && h.d === 9) return 'arafah';
  if (h.m === 9 && h.d === 20) return 'ten';
  return null;
}

// ------------------------------- ميعاد المغرب في القاهرة
// حساب الغروب الفلكي (معادلات NOAA) + دقيقتين احتياط زي تقويم مصر.
// بيرجّع وقت المغرب بتوقيت UTC لليوم ده بتوقيت القاهرة (الصيفي والشتوي بيتحسبوا لوحدهم).
const CAIRO = { lat: 30.0444, lng: 31.2357 };
export function cairoDate(date) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' })
    .formatToParts(date);
  const v = (t) => p.find((x) => x.type === t).value;
  return { y: +v('year'), m: +v('month'), d: +v('day'), friday: v('weekday') === 'Fri' };
}
export function maghribOf(date) {
  const { y, m, d } = cairoDate(date);
  const rad = Math.PI / 180;
  const jd = Date.UTC(y, m - 1, d, 12) / 864e5 + 2440587.5;
  const t = (jd - 2451545) / 36525;
  const L0 = (280.46646 + t * (36000.76983 + t * 0.0003032)) % 360;
  const M = 357.52911 + t * (35999.05029 - 0.0001537 * t);
  const e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const C = Math.sin(M * rad) * (1.914602 - t * (0.004817 + 0.000014 * t))
    + Math.sin(2 * M * rad) * (0.019993 - 0.000101 * t) + Math.sin(3 * M * rad) * 0.000289;
  const om = 125.04 - 1934.136 * t;
  const lam = L0 + C - 0.00569 - 0.00478 * Math.sin(om * rad);
  const eps = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60 + 0.00256 * Math.cos(om * rad);
  const decl = Math.asin(Math.sin(eps * rad) * Math.sin(lam * rad));
  const yy = Math.tan((eps / 2) * rad) ** 2;
  const eqTime = 4 / rad * (yy * Math.sin(2 * L0 * rad) - 2 * e * Math.sin(M * rad)
    + 4 * e * yy * Math.sin(M * rad) * Math.cos(2 * L0 * rad)
    - 0.5 * yy * yy * Math.sin(4 * L0 * rad) - 1.25 * e * e * Math.sin(2 * M * rad));
  const lat = CAIRO.lat * rad;
  const ha = Math.acos(Math.cos(90.833 * rad) / (Math.cos(lat) * Math.cos(decl)) - Math.tan(lat) * Math.tan(decl)) / rad;
  const sunsetMin = 720 - 4 * CAIRO.lng - eqTime + 4 * ha;      // دقايق من نص ليل UTC
  return new Date(Date.UTC(y, m - 1, d) + Math.round((sunsetMin + 2) * 60) * 1000);
}
export const HOUR_BEFORE_MIN = 60;      // الإشعار قبل المغرب بساعة
export const HOUR_LATE_MIN = 15;        // لو الميعاد فات وفاضل على المغرب أقل من ربع ساعة منبعتش
export const cairoTime = (date) => new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit' }).format(date);

// ------------------------------- أرقام وكلام عربي
const ar = (n) => Number(n).toLocaleString('ar-EG');
function count(n, [one, two, few, many]) {
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${ar(n)} ${few}`;
  return `${ar(n)} ${many}`;
}
const g = (p, m, f) => (p.gender === 'f' ? f : m);

// ------------------------------- ملخص الأسبوع
// بنحفظ لكل صفحة نسخة من الأرقام في digest/{id} (محدش يقدر يقراها أو يكتبها غير الكود ده)،
// والجمعة اللي بعدها بنطرح عشان نعرف اللي حصل في الأسبوع.
export function totals(s = {}) {
  const done = Object.values(s.juz || {}).filter((v) => v && v.s === 2).length;
  return {
    juz: (s.khatmas || 0) * 30 + done,
    tasbeeh: s.tasbeeh || 0,
    duas: s.duas || 0,
    sadaqa: s.sadaqa || 0,
  };
}
export function weekLine(p, now, before) {
  if (!before) return '';
  const d = (k) => now[k] - (before[k] || 0);
  const times = ['مرة', 'مرتين', 'مرات', 'مرة'];
  const parts = [];
  if (d('juz') > 0) parts.push(`اتقرا ${count(d('juz'), ['جزء', 'جزئين', 'أجزاء', 'جزء'])}`);
  if (d('tasbeeh') > 0) parts.push(`اتسبّح ${count(d('tasbeeh'), times)}`);
  if (d('duas') > 0) parts.push(`اتدعى ${g(p, 'له', 'لها')} ${count(d('duas'), times)}`);
  if (d('sadaqa') > 0) parts.push(`اتصدّقوا ${g(p, 'عنه', 'عنها')} ${count(d('sadaqa'), times)}`);
  if (!parts.length) return '';
  const last = parts.pop();
  return `\nالأسبوع ده ${parts.length ? `${parts.join('، ')}، و${last}` : last} 🤍`;
}

export const RESEND_GAP_MS = 20 * 3600 * 1000;   // أقل وقت بين إشعارين جمعة لنفس الصفحة

export const NEWS = {
  title: '✨ الجديد في أثر',
  body: [
    '📖 ختمة بميعاد زي الأربعين',
    '🌅 أذكار الصباح والمساء',
    '💚 زرار «اتصدقت عنه»',
    '🤲 أدعية مأثورة أكتر',
    '🕋 تذكير يوم عرفة والعشر الأواخر',
  ].join('\n'),
};

// ------------------------------- التشغيل
if (process.env.ATHAR_TEST !== '1') await main();

async function main() {
  let special = null;
  if (MODE === 'special') {
    const h = hijriOf(new Date());
    special = specialOf(h);
    if (!special) { console.log(`النهارده ${h.d}/${h.m} هجري، مفيش مناسبة`); return; }
  }

  if (MODE === 'message' && !TEXT) { console.error('مفيش نص للرسالة'); process.exit(1); }

  if (MODE === 'hour') {
    const now = NOW();
    if (!cairoDate(now).friday) { console.log('النهارده مش جمعة'); return; }
    const maghrib = maghribOf(now);
    const at = new Date(maghrib.getTime() - HOUR_BEFORE_MIN * 60000);
    const wait = at.getTime() - now.getTime();
    console.log(`المغرب ${cairoTime(maghrib)} · الإشعار ${cairoTime(at)}`);
    if (maghrib.getTime() - now.getTime() < HOUR_LATE_MIN * 60000) { console.log('الميعاد فات، مش هنبعت'); return; }
    // GitHub بيقفل أي تشغيل بعد ٦ ساعات، فلو الانتظار طويل (لما يبدأ من الضهر في الصيف)
    // نستنى ٤ ساعات ونص ونسلّم لتشغيل جديد يكمّل
    const MAX_WAIT = 300 * 60000;
    if (wait > MAX_WAIT && !process.env.ATHAR_NOW) {
      console.log(`فاضل ${Math.round(wait / 60000)} دقيقة، هنستنى ٤ ساعات ونص ونكمّل في تشغيل جديد`);
      await new Promise((r) => setTimeout(r, 270 * 60000));
      if (process.env.GITHUB_OUTPUT) (await import('node:fs')).appendFileSync(process.env.GITHUB_OUTPUT, 'again=1\n');
      return;
    }
    if (wait > 0 && !process.env.ATHAR_NOW) {
      console.log(`مستنيين ${Math.round(wait / 60000)} دقيقة`);
      await new Promise((r) => setTimeout(r, wait));
    }
  }

  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) { console.error('FIREBASE_SERVICE_ACCOUNT مش موجود في Secrets'); process.exit(1); }

  const { initializeApp, cert } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  const { getMessaging } = await import('firebase-admin/messaging');
  initializeApp({ credential: cert(JSON.parse(raw)) });
  const db = getFirestore();
  const fcm = getMessaging();

  const subs = await db.collection('pushSubs').get();
  const pages = new Map();
  async function pageOf(id) {
    if (!pages.has(id)) {
      const s = await db.doc(`pages/${id}`).get();
      pages.set(id, s.exists && !s.data().deleted ? s.data() : null);
    }
    return pages.get(id);
  }

  // آخر مرة اتبعت فيها إشعار الجمعة لكل صفحة (بيتسجل في digest)
  const digests = new Map();
  async function digestOf(id) {
    if (!digests.has(id)) {
      const dg = await db.doc(`digest/${id}`).get();
      digests.set(id, dg.exists ? dg.data() : null);
    }
    return digests.get(id);
  }
  // حماية: لو إشعار الجمعة اتبعت للصفحة دي في آخر ٢٠ ساعة (مثلاً حد شغّله بإيده
  // وبعدين GitHub شغّل الميعاد متأخر) مش بنبعته تاني
  async function sentRecently(id) {
    const dg = await digestOf(id);
    const t = dg && dg.t && (dg.t.toDate ? dg.t.toDate() : new Date(dg.t));
    return Boolean(t && Date.now() - t.getTime() < RESEND_GAP_MS);
  }

  // ملخص كل صفحة بيتحسب مرة واحدة، حتى لو كذا حد مشترك فيها
  const weekly = new Map();
  async function weekOf(id, p) {
    if (!weekly.has(id)) {
      const [st, dg] = await Promise.all([db.doc(`stats/${id}`).get(), digestOf(id)]);
      const now = totals(st.exists ? st.data() : {});
      weekly.set(id, weekLine(p, now, dg));
      await db.doc(`digest/${id}`).set({ ...now, t: new Date() });
    }
    return weekly.get(id);
  }
  // حماية «آخر ساعة»: لوحدها في hourLog/{id} عشان متتلخبطش مع إشعار الضهر
  const hourFresh = new Map();
  async function hourOk(id) {
    if (!hourFresh.has(id)) {
      const h = await db.doc(`hourLog/${id}`).get();
      const t = h.exists && h.data().t;
      const d = t && (t.toDate ? t.toDate() : new Date(t));
      hourFresh.set(id, !(d && NOW().getTime() - d.getTime() < RESEND_GAP_MS));
    }
    return hourFresh.get(id);
  }
  const hourPages = new Set();
  const fresh = new Map();                       // الصفحات اللي هتتبعت النهارده (قبل ما الـ digest يتحدّث)
  async function okToSend(id) {
    if (!fresh.has(id)) fresh.set(id, !(await sentRecently(id)));
    return fresh.get(id);
  }
  let skipped = 0;

  const messages = [];
  const owners = [];
  const push = (token, ref, data) => {
    messages.push({ token, data, webpush: { headers: { Urgency: 'high', TTL: String(8 * 3600) } } });
    owners.push(ref);
  };

  for (const d of subs.docs) {
    const { token, pages: ids = [] } = d.data();
    if (!token) continue;
    const list = [...new Set(ids)].slice(0, 30);

    if (MODE === 'news' || MODE === 'message') { // رسالة واحدة بس لكل موبايل
      let first = null;
      for (const id of list) { if (await pageOf(id)) { first = id; break; } }
      const url = first ? `${SITE}?p=${first}` : SITE;
      if (MODE === 'news') push(token, d.ref, { ...NEWS, url, tag: 'athar-news' });
      else push(token, d.ref, { title: 'أثر', body: TEXT, url, tag: 'athar-message' });
      continue;
    }

    for (const id of list) {
      const p = await pageOf(id);
      if (!p) continue;
      if (MODE === 'friday') {
        if (!(await okToSend(id))) { skipped++; continue; }
        push(token, d.ref, {
          title: 'جمعة مباركة 🤍',
          body: `اقرا سورة الكهف النهارده، وادعي لـ ${p.name} في ساعة الإجابة.${await weekOf(id, p)}`,
          url: `${SITE}?p=${id}#kahf`,
          tag: `athar-${id}`,
        });
      } else if (MODE === 'hour') {
        if (!(await hourOk(id))) { skipped++; continue; }
        hourPages.add(id);
        push(token, d.ref, {
          title: 'ساعة الإجابة 🤲',
          body: `آخر ساعة من يوم الجمعة، ادعي لـ ${p.name}`,
          url: `${SITE}?p=${id}`,
          tag: `athar-hour-${id}`,
        });
      } else if (special === 'arafah') {
        push(token, d.ref, {
          title: 'يوم عرفة 🤍',
          body: `خير الدعاء دعاء يوم عرفة. ادعي لـ ${p.name} النهارده.`,
          url: `${SITE}?p=${id}#special`,
          tag: `athar-${id}`,
        });
      } else if (special === 'ten') {
        push(token, d.ref, {
          title: 'العشر الأواخر 🤍',
          body: `الليلة أول ليالي العشر الأواخر. ادعي لـ ${p.name} فيها، يمكن توافق ليلة القدر.`,
          url: `${SITE}?p=${id}#special`,
          tag: `athar-${id}`,
        });
      }
    }
  }

  let sent = 0, removed = 0, failed = 0;
  const dead = new Set();
  for (let i = 0; i < messages.length; i += 500) {
    const res = await fcm.sendEach(messages.slice(i, i + 500));
    res.responses.forEach((r, k) => {
      if (r.success) { sent++; return; }
      const code = r.error && r.error.code;
      if (code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token') {
        dead.add(owners[i + k]);
      } else { failed++; console.error(code, r.error && r.error.message); }
    });
  }
  for (const ref of dead) { await ref.delete().catch(() => {}); removed++; }
  for (const id of hourPages) await db.doc(`hourLog/${id}`).set({ t: new Date() });
  console.log(`${MODE}${special ? ` (${special})` : ''} · اشتراكات: ${subs.size} · اتبعت: ${sent} · اتمسح (موبايلات قديمة): ${removed} · فشل: ${failed}${skipped ? ` · اتبعتلهم خلاص النهارده: ${skipped}` : ''}`);
}
