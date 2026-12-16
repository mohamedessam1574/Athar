// =====================================================================
//  قارئ المصحف جوه التطبيق: جزء كامل أو سورة، بيفتكر انت وقفت فين
// =====================================================================

import { $, ls, ar, esc } from './util.js';
import { SURAH_NAMES, SURAH_COUNTS, JUZ_START } from './quran-meta.js';
import { JUZ, RECITERS, I } from './data.js';

const BASMALA = 'بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ';
const SIZES = [1.35, 1.55, 1.8, 2.1, 2.45];
let quranP = null;
async function loadSurah(s) {
  if (!quranP) {
    quranP = fetch('quran.json').then((r) => {
      if (!r.ok) throw new Error('quran');
      return r.json();
    }).catch((e) => { quranP = null; throw e; });
  }
  return (await quranP)[s - 1];
}

// الجزء n = لستة من (سورة، من آية، لحد آية)
function juzRanges(n) {
  const [s1, a1] = JUZ_START[n - 1];
  const [s2, a2] = n < 30 ? JUZ_START[n] : [115, 1];
  const out = [];
  for (let s = s1; s <= Math.min(s2, 114); s++) {
    const from = s === s1 ? a1 : 1;
    const to = s === s2 ? a2 - 1 : SURAH_COUNTS[s - 1];
    if (to >= from) out.push([s, from, to]);
  }
  return out;
}

let state = null;   // { key, onDone }

function el() {
  let r = $('#reader');
  if (r) return r;
  r = document.createElement('div');
  r.id = 'reader';
  r.className = 'reader';
  r.hidden = true;
  r.setAttribute('role', 'dialog');
  r.setAttribute('aria-modal', 'true');
  r.setAttribute('aria-labelledby', 'rd-title');
  r.innerHTML = `
    <header class="rd-top">
      <button class="icon-btn" id="rd-close" type="button" aria-label="اقفل المصحف">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
      </button>
      <div class="rd-head"><h2 id="rd-title"></h2><p id="rd-sub"></p></div>
      <div class="rd-size" role="group" aria-label="حجم خط المصحف">
        <button class="icon-btn" type="button" data-q="-1" aria-label="صغّر الخط">أ−</button>
        <button class="icon-btn" type="button" data-q="1" aria-label="كبّر الخط">أ+</button>
      </div>
    </header>
    <div class="rd-audio">
      <button class="btn primary sm" id="rd-play" type="button" aria-pressed="false">${I.play}<span>اسمع</span></button>
      <label class="sr-only" for="rd-reciter">الشيخ</label>
      <select id="rd-reciter">${RECITERS.map((r) => `<option value="${r.id}">${r.name}</option>`).join('')}</select>
    </div>
    <p class="rd-now" id="rd-now" aria-live="polite" hidden></p>
    <div class="rd-body" id="rd-body" tabindex="-1"></div>
    <footer class="rd-bar"><button class="btn primary big" id="rd-done" type="button"></button></footer>`;
  document.body.appendChild(r);

  $('#rd-close', r).addEventListener('click', () => closeReader());
  const sel = $('#rd-reciter', r);
  sel.value = reciterOf().id;
  sel.addEventListener('change', () => {
    ls.set('athar-reciter', sel.value);
    if (audio.playing) playAt(audio.i);           // نفس الآية بصوت الشيخ الجديد
  });
  $('#rd-play', r).addEventListener('click', () => {
    if (audio.playing) pauseAudio();
    else if (audio.started) resumeAudio();
    else startAudio();
  });
  $('#rd-body', r).addEventListener('click', (e) => {
    const a = e.target.closest('.ayah');
    if (a && audio.started) {                     // بعد ما تبدأ تسمع، دوس على أي آية تبدأ منها
      const i = audio.queue.findIndex((q) => !q.bsm && q.s === +a.dataset.s && q.a === +a.dataset.a);
      if (i >= 0) playAt(i);
    }
  });
  r.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => {
    const i = Math.max(0, Math.min(SIZES.length - 1, qIndex() + +b.dataset.q));
    ls.set('athar-qsize', String(i));
    applySize();
  }));
  $('#rd-done', r).addEventListener('click', () => {
    const fn = state && state.onDone;
    closeReader();
    if (fn) fn();
  });
  let t;
  $('#rd-body', r).addEventListener('scroll', (e) => {
    clearTimeout(t);
    t = setTimeout(() => {
      if (!state) return;
      const b = e.target;
      ls.set(`athar-pos-${state.key}`, String(b.scrollTop / Math.max(1, b.scrollHeight)));
    }, 200);
  });
  r.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeReader(); });
  addEventListener('popstate', () => { if (!r.hidden) closeReader(true); });
  return r;
}

const qIndex = () => { const i = parseInt(ls.get('athar-qsize'), 10); return i >= 0 && i < SIZES.length ? i : 1; };
function applySize() { el().style.setProperty('--q', SIZES[qIndex()] + 'rem'); }

function surahBlock(s, from, to, verses) {
  let html = `<section class="rd-surah">`;
  if (from === 1) {
    html += `<h3 class="rd-sname">سورة ${SURAH_NAMES[s - 1]}</h3>`;
    if (s !== 1 && s !== 9) html += `<p class="rd-basmala" data-bsm="${s}">${BASMALA}</p>`;
  } else {
    html += `<h3 class="rd-sname">سورة ${SURAH_NAMES[s - 1]} <small>من الآية ${ar(from)}</small></h3>`;
  }
  html += '<p class="rd-text">';
  for (let a = from; a <= to; a++) html += `<span class="ayah" data-s="${s}" data-a="${a}">${esc(verses[a - 1])} <span class="rd-n">۝${ar(a)}</span></span> `;
  return html + '</p></section>';
}

/**
 * يفتح المصحف.
 * opts: { juz: n } أو { surah: s }، و doneLabel، و onDone
 */
export async function openReader(opts) {
  const r = el();
  applySize();
  const key = opts.juz ? `j${opts.juz}` : `s${opts.surah}`;
  state = { key, onDone: opts.onDone };
  stopAudio();
  const ranges = opts.juz ? juzRanges(opts.juz) : [[opts.surah, 1, SURAH_COUNTS[opts.surah - 1]]];
  audio.queue = [];
  for (const [s, from, to] of ranges) {
    if (from === 1 && s !== 1 && s !== 9) audio.queue.push({ s, a: 0, bsm: true });
    for (let a = from; a <= to; a++) audio.queue.push({ s, a });
  }
  $('#rd-title', r).textContent = opts.juz ? `الجزء ${ar(opts.juz)}` : `سورة ${SURAH_NAMES[opts.surah - 1]}`;
  $('#rd-sub', r).textContent = opts.juz ? `جزء «${JUZ[opts.juz - 1]}»` : `${ar(SURAH_COUNTS[opts.surah - 1])} آية`;
  const doneBtn = $('#rd-done', r);
  doneBtn.textContent = opts.doneLabel || 'خلّصت';
  doneBtn.hidden = !opts.onDone;
  const body = $('#rd-body', r);
  body.innerHTML = '<p class="rd-loading">جاري فتح المصحف…</p>';
  r.hidden = false;
  document.documentElement.classList.add('reading');
  history.pushState({ reader: 1 }, '');
  $('#rd-close', r).focus();

  try {
    const blocks = await Promise.all(ranges.map(async ([s, from, to]) => surahBlock(s, from, to, await loadSurah(s))));
    if (!state || state.key !== key) return;
    body.innerHTML = blocks.join('') + `
      <p class="rd-credit">نص المصحف برواية حفص من مجمع الملك فهد، عن طريق موسوعة القرآن الكريم (quranenc.com).</p>`;
    const pos = parseFloat(ls.get(`athar-pos-${key}`));
    body.scrollTop = pos > 0 ? pos * body.scrollHeight : 0;
  } catch (e) {
    console.error(e);
    body.innerHTML = '<p class="rd-loading">مقدرناش نفتح المصحف. اتأكد من النت وجرّب تاني.</p>';
  }
}

export function closeReader(fromPop) {
  const r = $('#reader');
  if (!r || r.hidden) return;
  r.hidden = true;
  state = null;
  stopAudio();
  document.documentElement.classList.remove('reading');
  if (!fromPop && history.state && history.state.reader) history.back();
}

// =====================================================================
//  التلاوة: آية بآية، وبتلوّن الآية اللي بتتقري
// =====================================================================
const reciterOf = () => RECITERS.find((x) => x.id === ls.get('athar-reciter')) || RECITERS[0];
const pad3 = (n) => String(n).padStart(3, '0');
const audio = { queue: [], i: 0, playing: false, started: false, cur: null, nxt: null };

function srcOf(item) {
  const file = item.bsm ? '001001' : pad3(item.s) + pad3(item.a);   // البسملة = أول آية في الفاتحة
  return `https://everyayah.com/data/${reciterOf().dir}/${file}.mp3`;
}

function players() {
  if (!audio.cur) {
    audio.cur = new Audio();
    audio.nxt = new Audio();
    for (const au of [audio.cur, audio.nxt]) {
      au.preload = 'auto';
      au.addEventListener('ended', () => { if (au === audio.cur && audio.playing) playAt(audio.i + 1); });
      au.addEventListener('error', () => { if (au === audio.cur && audio.playing) failAudio(); });
    }
  }
}

function setBtn() {
  const b = $('#rd-play');
  if (!b) return;
  b.innerHTML = audio.playing ? `${I.pause}<span>إيقاف مؤقت</span>` : `${I.play}<span>${audio.started ? 'كمّل' : 'اسمع'}</span>`;
  b.setAttribute('aria-pressed', String(audio.playing));
}
function setNow(text) {
  const n = $('#rd-now');
  if (!n) return;
  n.hidden = !text;
  n.textContent = text || '';
}

function mark(item) {
  const body = $('#rd-body');
  body.querySelectorAll('.now').forEach((x) => x.classList.remove('now'));
  const el = item.bsm ? body.querySelector(`[data-bsm="${item.s}"]`) : body.querySelector(`.ayah[data-s="${item.s}"][data-a="${item.a}"]`);
  if (!el) return;
  el.classList.add('now');
  const r = el.getBoundingClientRect(), b = body.getBoundingClientRect();
  if (r.top < b.top + 20 || r.bottom > b.bottom - 20) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function playAt(i) {
  players();
  const item = audio.queue[i];
  if (!item) { stopAudio(); setNow('خلصت التلاوة. تقبّل الله'); return; }
  audio.i = i;
  const src = srcOf(item);
  if (audio.nxt.src === src) [audio.cur, audio.nxt] = [audio.nxt, audio.cur];   // كانت متحمّلة مسبقاً
  else audio.cur.src = src;
  audio.playing = true;
  audio.started = true;
  audio.cur.currentTime = 0;
  audio.cur.play().catch((e) => { if (e.name !== 'AbortError') failAudio(); });
  const next = audio.queue[i + 1];
  if (next) audio.nxt.src = srcOf(next);
  mark(item);
  setBtn();
  const label = item.bsm ? `سورة ${SURAH_NAMES[item.s - 1]}: البسملة` : `سورة ${SURAH_NAMES[item.s - 1]}، الآية ${ar(item.a)}`;
  setNow(`${reciterOf().name}: ${label}`);
  if ('mediaSession' in navigator) {
    try { navigator.mediaSession.metadata = new MediaMetadata({ title: label, artist: reciterOf().name, album: 'أثر' }); } catch {}
  }
}

function startAudio() {
  // يبدأ من أول آية ظاهرة على الشاشة
  const body = $('#rd-body');
  const top = body.getBoundingClientRect().top;
  const first = [...body.querySelectorAll('.ayah')].find((el) => el.getBoundingClientRect().bottom > top + 8);
  let i = 0;
  if (first) {
    i = audio.queue.findIndex((q) => !q.bsm && q.s === +first.dataset.s && q.a === +first.dataset.a);
    if (i > 0 && audio.queue[i - 1].bsm && body.scrollTop < 40) i -= 1;
    if (i < 0) i = 0;
  }
  playAt(i);
}
function pauseAudio() { audio.playing = false; audio.cur && audio.cur.pause(); setBtn(); }
function resumeAudio() { audio.playing = true; audio.cur.play().catch(() => failAudio()); setBtn(); }
function failAudio() {
  audio.playing = false;
  setBtn();
  setNow('مقدرناش نشغّل الصوت. اتأكد من النت وجرّب تاني.');
}
function stopAudio() {
  audio.playing = false;
  audio.started = false;
  if (audio.cur) { audio.cur.pause(); audio.cur.removeAttribute('src'); audio.nxt.removeAttribute('src'); }
  document.querySelectorAll('#rd-body .now').forEach((x) => x.classList.remove('now'));
  setBtn();
  setNow('');
}
