// =====================================================================
//  بيبعت إشعار الجمعة لكل اللي فعّلوه. بيشتغل لوحده من GitHub Actions.
//  محتاج سر FIREBASE_SERVICE_ACCOUNT في إعدادات الريبو (مش في الملفات!).
// =====================================================================
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';

const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!raw) { console.error('FIREBASE_SERVICE_ACCOUNT مش موجود في Secrets'); process.exit(1); }
const SITE = (process.env.SITE_URL || 'https://mohamedessam1574.github.io/Athar/').replace(/\/?$/, '/');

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

const messages = [];
const owners = [];
for (const d of subs.docs) {
  const { token, pages: ids = [] } = d.data();
  if (!token) continue;
  for (const id of [...new Set(ids)].slice(0, 30)) {
    const p = await pageOf(id);
    if (!p) continue;
    const f = p.gender === 'f';
    messages.push({
      token,
      data: {
        title: 'جمعة مباركة 🤍',
        body: `ادعي لـ ${p.name} النهارده، واقرا ولو سورة صغيرة ${f ? 'لروحها' : 'لروحه'}.`,
        url: `${SITE}?p=${id}`,
        tag: `athar-${id}`,
      },
      webpush: { headers: { Urgency: 'high', TTL: String(8 * 3600) } },
    });
    owners.push(d.ref);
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
console.log(`اشتراكات: ${subs.size} · اتبعت: ${sent} · اتمسح (موبايلات قديمة): ${removed} · فشل: ${failed}`);
