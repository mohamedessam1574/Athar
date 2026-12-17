// =====================================================================
//  التخزين: Firebase (العدّادات المشتركة) أو وضع التجربة (على الجهاز بس)
// =====================================================================

import { firebaseConfig, vapidKey } from './firebase-config.js';
import { ls, err, rid, clone, DEVICE, tsMs, CHAIN_N, chainAt, ownerProof, sha256hex } from './util.js';

const FB_VERSION = '13.5.1';     // نسخة Firebase اللي بنحمّلها من جوجل
const STALE_DAYS = 3;            // بعد كام يوم الحجز يعتبر قديم ويقدر حد تاني ياخده
const LOG_MAX = 12;              // عدد آخر الأعمال اللي بتتحفظ

export const CONFIGURED = Boolean(firebaseConfig && firebaseConfig.apiKey && firebaseConfig.projectId);

// ---------------------------------------------------------------------
//  منطق الختمة (مشترك)
// ---------------------------------------------------------------------
// free متاح، taken محجوز لحد تاني، mine محجوز ليك، stale محجوز من فترة، done اتقرا
export function juzState(entry) {
  if (!entry) return 'free';
  if (entry.s === 2) return 'done';
  if (entry.d === DEVICE) return 'mine';
  if (Date.now() - tsMs(entry.t) > STALE_DAYS * 864e5) return 'stale';
  return 'taken';
}

export function planJuz(stats, n, action, who) {
  const juz = stats.juz || {};
  const state = juzState(juz[n]);
  if (action === 'release') {
    if (state !== 'mine') throw err('not-mine');
    return { type: 'delete' };
  }
  if (state === 'done') throw err('already-done');
  if (state === 'taken') throw err('taken');
  if (action === 'reserve') return { type: 'set', entry: { s: 1, n: who, d: DEVICE }, log: { a: 'r', j: n, n: who } };
  if (action === 'done') {
    const othersDone = Object.entries(juz).filter(([k, v]) => k !== String(n) && v && v.s === 2).length;
    if (othersDone >= 29) return { type: 'reset', khatmas: (stats.khatmas || 0) + 1, log: { a: 'k', k: (stats.khatmas || 0) + 1, n: who } };
    return { type: 'set', entry: { s: 2, n: who, d: DEVICE }, log: { a: 'd', j: n, n: who } };
  }
  throw err('bad-action');
}

const pushLog = (log, entry) => [{ ...entry, t: Date.now() }, ...(Array.isArray(log) ? log : [])].slice(0, LOG_MAX);

async function newOwnerFields() {
  const secret = rid(32);
  const eh = await chainAt(secret, CHAIN_N);
  return { secret, fields: { eh, en: CHAIN_N, deleted: false } };
}

// ---------------------------------------------------------------------
//  Firebase
// ---------------------------------------------------------------------
async function firebaseStore(cfg) {
  const base = `https://www.gstatic.com/firebasejs/${FB_VERSION}/`;
  let A, F;
  try {
    [A, F] = await Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-firestore.js')]);
  } catch (e) { console.error(e); throw err('sdk'); }

  const fbApp = A.initializeApp(cfg);
  let db;
  try {
    db = F.initializeFirestore(fbApp, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  } catch {
    db = F.getFirestore(fbApp);
  }
  const pageRef = (id) => F.doc(db, 'pages', id);
  const statsRef = (id) => F.doc(db, 'stats', id);
  const msgsCol = (id) => F.collection(db, 'pages', id, 'msgs');

  return {
    demo: false,

    async createPage(data) {
      const id = rid(10);
      const { secret, fields } = await newOwnerFields();
      const batch = F.writeBatch(db);
      batch.set(pageRef(id), { ...data, ...fields, createdAt: F.serverTimestamp() });
      batch.set(statsRef(id), { tasbeeh: 0, duas: 0, khatmas: 0, juz: {}, surahs: {}, log: [] });
      await batch.commit();
      return { id, secret };
    },

    async getPage(id) {
      const snap = await F.getDoc(pageRef(id));
      return snap.exists() ? snap.data() : null;
    },

    async editPage(id, secret, patch) {
      return F.runTransaction(db, async (tx) => {
        const snap = await tx.get(pageRef(id));
        if (!snap.exists()) throw err('not-found');
        const page = snap.data();
        const proof = await ownerProof(secret, page);
        const next = { ...patch, eh: proof, en: page.en - 1 };
        tx.update(pageRef(id), { ...next, editedAt: F.serverTimestamp() });
        return { ...page, ...next };
      });
    },

    watchStats(id, onData, onError) {
      return F.onSnapshot(statsRef(id),
        (snap) => onData(snap.exists() ? snap.data({ serverTimestamps: 'estimate' }) : null),
        onError);
    },
    addTasbeeh(id, n) { return F.updateDoc(statsRef(id), { tasbeeh: F.increment(n) }); },
    addDua(id) { return F.updateDoc(statsRef(id), { duas: F.increment(1) }); },
    addSadaqa(id) { return F.updateDoc(statsRef(id), { sadaqa: F.increment(1) }); },

    juz(id, n, action, who) {
      return F.runTransaction(db, async (tx) => {
        const ref = statsRef(id);
        const snap = await tx.get(ref);
        if (!snap.exists()) throw err('not-found');
        const s = snap.data();
        const plan = planJuz(s, n, action, who);
        const path = new F.FieldPath('juz', String(n));
        const log = plan.log ? pushLog(s.log, plan.log) : (s.log || []);
        if (plan.type === 'reset') tx.update(ref, { juz: {}, khatmas: plan.khatmas, lastAt: F.serverTimestamp(), log });
        else if (plan.type === 'delete') tx.update(ref, path, F.deleteField());
        else tx.update(ref, path, { ...plan.entry, t: F.serverTimestamp() }, 'log', log);
        return plan;
      });
    },

    readSurah(id, key, who) {
      return F.runTransaction(db, async (tx) => {
        const ref = statsRef(id);
        const snap = await tx.get(ref);
        if (!snap.exists()) throw err('not-found');
        const s = snap.data();
        const now = ((s.surahs || {})[key] || 0) + 1;
        tx.update(ref, new F.FieldPath('surahs', key), now, 'log', pushLog(s.log, { a: 's', s: key, n: who }));
        return now;
      });
    },

    watchMsgs(id, onData, onError) {
      const q = F.query(msgsCol(id), F.orderBy('t', 'desc'), F.limit(40));
      return F.onSnapshot(q,
        (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }))),
        onError);
    },
    addMsg(id, msg) { return F.addDoc(msgsCol(id), { ...msg, t: F.serverTimestamp() }); },

    // ---------- إشعارات الجمعة
    async push(pageId, on) {
      let M;
      try { M = await import(base + 'firebase-messaging.js'); } catch (e) { console.error(e); throw err('sdk'); }
      if (!(await M.isSupported().catch(() => false))) throw err('push-unsupported');
      if (!vapidKey) throw err('push-config');
      // الإذن نفسه بيتطلب في app.js أول ما الزرار يتداس (الآيفون بيشترط كده)
      if (Notification.permission !== 'granted') {
        if (on) throw err('push-denied');
        return;                                      // مفيش إذن أصلاً، يبقى مفيش إشعارات
      }
      const reg = await navigator.serviceWorker.ready;
      const token = await M.getToken(M.getMessaging(fbApp), { vapidKey, serviceWorkerRegistration: reg });
      if (!token) throw err('push-token');
      const ref = F.doc(db, 'pushSubs', await sha256hex(token));
      await F.setDoc(ref, {
        token,
        pages: on ? F.arrayUnion(pageId) : F.arrayRemove(pageId),
        t: F.serverTimestamp(),
      }, { merge: true });
    },
    deleteMsg(id, secret, msgId) {
      return F.runTransaction(db, async (tx) => {
        const snap = await tx.get(pageRef(id));
        if (!snap.exists()) throw err('not-found');
        const page = snap.data();
        const proof = await ownerProof(secret, page);
        tx.update(pageRef(id), { eh: proof, en: page.en - 1, editedAt: F.serverTimestamp() });
        tx.delete(F.doc(db, 'pages', id, 'msgs', msgId));
        return { eh: proof, en: page.en - 1 };
      });
    },
  };
}

// ---------------------------------------------------------------------
//  وضع التجربة (localStorage + مزامنة بين التابات)
// ---------------------------------------------------------------------
function demoStore() {
  const KEY = 'athar-demo-v2';
  const empty = () => ({ pages: {}, stats: {}, msgs: {} });
  const load = () => { try { return { ...empty(), ...(JSON.parse(ls.get(KEY)) || {}) }; } catch { return empty(); } };
  const save = (d) => { if (!ls.set(KEY, JSON.stringify(d))) throw err('quota'); };
  const watchers = { stats: new Map(), msgs: new Map() };
  const bc = 'BroadcastChannel' in window ? new BroadcastChannel('athar-demo') : null;
  const sortedMsgs = (d, id) => (d.msgs[id] || []).slice().sort((a, b) => b.t - a.t).slice(0, 40);
  const notify = (kind, id, remote) => {
    const d = load();
    const val = kind === 'stats' ? (d.stats[id] ? clone(d.stats[id]) : null) : sortedMsgs(d, id);
    (watchers[kind].get(id) || []).forEach((cb) => cb(val));
    if (!remote && bc) bc.postMessage({ kind, id });
  };
  if (bc) bc.onmessage = (e) => notify(e.data.kind, e.data.id, true);
  const watch = (kind, id, cb) => {
    if (!watchers[kind].has(id)) watchers[kind].set(id, new Set());
    watchers[kind].get(id).add(cb);
    setTimeout(() => notify(kind, id, true));
    return () => watchers[kind].get(id).delete(cb);
  };
  const mutate = (id, fn) => {
    const d = load();
    const s = d.stats[id];
    if (!s) throw err('not-found');
    const r = fn(s);
    save(d);
    notify('stats', id);
    return r;
  };

  return {
    demo: true,
    async createPage(data) {
      const id = rid(10);
      const { secret, fields } = await newOwnerFields();
      const d = load();
      d.pages[id] = { ...data, ...fields, createdAt: Date.now() };
      d.stats[id] = { tasbeeh: 0, duas: 0, khatmas: 0, juz: {}, surahs: {}, log: [] };
      save(d);
      return { id, secret };
    },
    async getPage(id) { return load().pages[id] || null; },
    async editPage(id, secret, patch) {
      const d = load();
      const page = d.pages[id];
      if (!page) throw err('not-found');
      const proof = await ownerProof(secret, page);
      d.pages[id] = { ...page, ...patch, eh: proof, en: page.en - 1, editedAt: Date.now() };
      save(d);
      return d.pages[id];
    },
    watchStats(id, onData) { return watch('stats', id, onData); },
    async addTasbeeh(id, n) { mutate(id, (s) => { s.tasbeeh += n; }); },
    async addDua(id) { mutate(id, (s) => { s.duas += 1; }); },
    async addSadaqa(id) { mutate(id, (s) => { s.sadaqa = (s.sadaqa || 0) + 1; }); },
    async juz(id, n, action, who) {
      return mutate(id, (s) => {
        const plan = planJuz(s, n, action, who);
        if (plan.log) s.log = pushLog(s.log, plan.log);
        if (plan.type === 'reset') { s.juz = {}; s.khatmas = plan.khatmas; s.lastAt = Date.now(); }
        else if (plan.type === 'delete') delete s.juz[n];
        else s.juz[n] = { ...plan.entry, t: Date.now() };
        return plan;
      });
    },
    async readSurah(id, key, who) {
      return mutate(id, (s) => {
        s.surahs = s.surahs || {};
        s.surahs[key] = (s.surahs[key] || 0) + 1;
        s.log = pushLog(s.log, { a: 's', s: key, n: who });
        return s.surahs[key];
      });
    },
    async push() { throw err('push-demo'); },
    watchMsgs(id, onData) { return watch('msgs', id, onData); },
    async addMsg(id, msg) {
      const d = load();
      (d.msgs[id] = d.msgs[id] || []).push({ id: rid(12), ...msg, t: Date.now() });
      save(d);
      notify('msgs', id);
    },
    async deleteMsg(id, secret, msgId) {
      const d = load();
      const page = d.pages[id];
      const proof = await ownerProof(secret, page);
      d.pages[id] = { ...page, eh: proof, en: page.en - 1 };
      d.msgs[id] = (d.msgs[id] || []).filter((m) => m.id !== msgId);
      save(d);
      notify('msgs', id);
      return { eh: proof, en: page.en - 1 };
    },
  };
}

let storePromise;
export function getStore() {
  if (!storePromise) {
    storePromise = CONFIGURED ? firebaseStore(firebaseConfig) : Promise.resolve(demoStore());
    storePromise.catch(() => { storePromise = null; });
  }
  return storePromise;
}
