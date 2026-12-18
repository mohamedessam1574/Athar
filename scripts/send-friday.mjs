// =====================================================================
//  إشعارات «أثر». بتشتغل لوحدها من GitHub Actions.
//  محتاج سر FIREBASE_SERVICE_ACCOUNT في إعدادات الريبو (مش في الملفات!).
//
//  MODE=friday   إشعار الجمعة + ملخص الأسبوع لكل صفحة (كل جمعة)
//  MODE=special  تذكير يوم عرفة وأول العشر الأواخر (كل يوم الصبح، وبيخرج لو مفيش مناسبة)
//  MODE=news     رسالة واحدة لكل موبايل عن الجديد في التطبيق (بإيدك بس من Run workflow)
//  MODE=message  رسالة واحدة لكل موبايل بالنص اللي في TEXT (بإيدك بس من Run workflow)
// =====================================================================

const MODE = process.env.MODE || 'friday';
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
  console.log(`${MODE}${special ? ` (${special})` : ''} · اشتراكات: ${subs.size} · اتبعت: ${sent} · اتمسح (موبايلات قديمة): ${removed} · فشل: ${failed}${skipped ? ` · اتبعتلهم خلاص النهارده: ${skipped}` : ''}`);
}
