// =====================================================================
//  أثر — صفحة صدقة جارية
//  الواجهة: الصفحة الرئيسية، وصفحة المتوفّى، والشيتات.
//  الملفات التانية: util.js (أدوات)، data.js (المحتوى)، store.js (التخزين)،
//  reader.js (المصحف)، extras.js (كارت QR والتذكيرات)، quran-meta.js
// =====================================================================

import { $, $$, ls, ar, esc, err, tsMs, count, ago, firstWord, withTimeout, toast, copyText, problemText, chainAt, parseDay, gregText, hijriText, anniversary, specialDay, addDays, shortDate } from './util.js';
import { JUZ, DHIKR, DUA, HADITH, IDEAS, SHORT_SURAHS, MILESTONES, I, MORE_DUAS } from './data.js';
import { CONFIGURED, getStore, juzState } from './store.js';
// المصحف والكارت بيتحمّلوا لما حد يحتاجهم بس، عشان أول فتحة تبقى أسرع
let readerMod = null;
const reader = async () => (readerMod ||= await import('./reader.js'));
const extras = () => import('./extras.js');
const azkar = () => import('./azkar.js');
const openReader = async (opts) => (await reader()).openReader(opts);
const closeReader = (fromPop) => { if (readerMod) readerMod.closeReader(fromPop); };

const MY_WHATSAPP = '201090552491';
const MY_INSTAGRAM = 'xo_mohamed_essam';
const MY_FACEBOOK = 'https://www.facebook.com/share/1EW6npxnbP/';
const app = $('#app');
let cleanup = [];

// ---------------------------------------------------------------------
//  حجم الخط
// ---------------------------------------------------------------------
const SCALES = [0.9, 1, 1.12, 1.25, 1.4];
const scaleIdx = () => { const i = parseInt(ls.get('athar-scale'), 10); return i >= 0 && i < SCALES.length ? i : 1; };
const applyScale = () => document.documentElement.style.setProperty('--scale', SCALES[scaleIdx()]);
applyScale();
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-scale]');
  if (!b) return;
  const i = Math.max(0, Math.min(SCALES.length - 1, scaleIdx() + +b.dataset.scale));
  ls.set('athar-scale', String(i));
  applyScale();
  toast(i === SCALES.length - 1 ? 'ده أكبر حجم' : i === 0 ? 'ده أصغر حجم' : 'اتغيّر حجم الخط', 1200);
});
const sizeButtons = () => `
  <div class="sizes" role="group" aria-label="الشكل وحجم الخط">
    <button class="icon-btn" type="button" data-theme-toggle aria-label="${isDark() ? 'الوضع الفاتح' : 'الوضع الليلي'}">${isDark() ? I.sun : I.moon}</button>
    <button class="icon-btn" type="button" data-scale="-1" aria-label="صغّر الخط">أ−</button>
    <button class="icon-btn" type="button" data-scale="1" aria-label="كبّر الخط">أ+</button>
  </div>`;

// ---------------------------------------------------------------------
//  الوضع الليلي: تلقائي مع الموبايل، أو اللي الزائر يختاره بالزرار
// ---------------------------------------------------------------------
const sysDark = matchMedia('(prefers-color-scheme: dark)');
const isDark = () => (document.documentElement.dataset.theme || (sysDark.matches ? 'dark' : 'light')) === 'dark';
function applyTheme() {
  const t = ls.get('athar-theme');
  if (t === 'dark' || t === 'light') document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
  const dark = isDark();
  $$('meta[name="theme-color"]').forEach((m) => { m.content = dark ? '#101A17' : '#E8ECE6'; });
  $$('[data-theme-toggle]').forEach((b) => {
    b.innerHTML = dark ? I.sun : I.moon;
    b.setAttribute('aria-label', dark ? 'الوضع الفاتح' : 'الوضع الليلي');
  });
}
applyTheme();
if (sysDark.addEventListener) sysDark.addEventListener('change', applyTheme);
document.addEventListener('click', (e) => {
  if (!e.target.closest('[data-theme-toggle]')) return;
  const want = isDark() ? 'light' : 'dark';
  // لو اختار نفس شكل الموبايل، نرجع للتلقائي
  if (want === (sysDark.matches ? 'dark' : 'light')) ls.del('athar-theme');
  else ls.set('athar-theme', want);
  applyTheme();
  toast(want === 'dark' ? 'الوضع الليلي' : 'الوضع الفاتح', 1200);
});

// من مغرب الخميس لآخر يوم الجمعة
const NEWS_V = '12';   // غيّر الرقم ده لما يبقى في جديد يستاهل إعلان
const isKahfTime = () => { const d = new Date(); return d.getDay() === 5 || (d.getDay() === 4 && d.getHours() >= 17); };
const isFridayEve = () => { const d = new Date(); return d.getDay() === 4 && d.getHours() >= 17; };

// ---------------------------------------------------------------------
//  أجزاء مشتركة
// ---------------------------------------------------------------------
function ringSVG(cls = '') {
  const c = 150, r = 132, step = 12, gap = 3.2, rad = Math.PI / 180;
  let arcs = '';
  for (let i = 0; i < 30; i++) {
    // الجزء الأول فوق، والباقي عكس عقارب الساعة (زي اتجاه القراءة بالعربي)
    const a1 = (-90 - i * step - gap / 2) * rad;
    const a2 = (-90 - (i + 1) * step + gap / 2) * rad;
    const p = (a) => `${(c + r * Math.cos(a)).toFixed(2)} ${(c + r * Math.sin(a)).toFixed(2)}`;
    arcs += `<path class="arc" data-j="${i + 1}" style="--i:${i}" d="M${p(a1)}A${r} ${r} 0 0 0 ${p(a2)}"/>`;
  }
  return `<svg class="ring ${cls}" viewBox="0 0 300 300" aria-hidden="true">${arcs}</svg>`;
}

const demoNote = () => (CONFIGURED ? '' : '<div class="demo-note">وضع التجربة: البيانات بتتحفظ على الجهاز ده بس. اربط Firebase عشان العدّادات تبقى مشتركة بين الكل.</div>');

const footer = () => `
  <footer class="foot">
    <p>صنعه <span class="maker">محمد عصام</span></p>
    <div class="social">
      <a href="https://wa.me/${MY_WHATSAPP}" target="_blank" rel="noopener" aria-label="كلّم محمد عصام على واتساب">${I.whatsapp}</a>
      <a href="https://instagram.com/${MY_INSTAGRAM}" target="_blank" rel="noopener" aria-label="حساب محمد عصام على إنستجرام">${I.instagram}</a>
      <a href="${MY_FACEBOOK}" target="_blank" rel="noopener" aria-label="صفحة محمد عصام على فيسبوك">${I.facebook}</a>
    </div>
    <p class="foot-note">مجاني ومن غير إعلانات. لو نفعك، ادعيلنا بظهر الغيب.</p>
  </footer>`;

function pageUrl(id) {
  const path = location.pathname.replace(/index\.html$/, '');
  return `${location.origin}${path}?p=${id}`;
}
const editUrl = (id, secret) => `${pageUrl(id)}#edit=${secret}`;
const genderOf = (page) => (m, f) => (page.gender === 'f' ? f : m);
function shareText(page, url) {
  const g = genderOf(page);
  return `صدقة جارية على روح ${page.name} 🤍\nشاركنا في ختمة قرآن وتسبيح ودعاء ${g('له', 'لها')}:\n${url}`;
}
const waLink = (text) => `https://wa.me/?text=${encodeURIComponent(text)}`;

async function sharePage(page, url) {
  if (navigator.share) {
    try { await navigator.share({ title: `${page.name} — أثر`, text: shareText(page, url).replace(url, '').trim(), url }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  if (await copyText(url)) toast('اتنسخ اللينك، ابعته لأي حد');
}

function myPages() { try { return JSON.parse(ls.get('athar-pages')) || []; } catch { return []; } }
function rememberPage({ id, name, own = false }) {
  const list = myPages();
  const old = list.find((p) => p.id === id);
  const item = { id, name, own: own || Boolean(old && old.own), at: Date.now() };
  ls.set('athar-pages', JSON.stringify([item, ...list.filter((p) => p.id !== id)].slice(0, 20)));
}
function forgetPage(id) {
  ls.set('athar-pages', JSON.stringify(myPages().filter((p) => p.id !== id)));
  ls.del(`athar-key-${id}`);
  ls.del(`athar-page-${id}`);
  if (ls.get('athar-last') === id) ls.del('athar-last');
}

// تصغير الصورة لمربع ٤٨٠ بكسل عشان تتخزن في قاعدة البيانات ببلاش
async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const w = img.naturalWidth, h = img.naturalHeight, side = Math.min(w, h);
    const sx = (w - side) / 2;
    const sy = h > w ? (h - side) * 0.3 : (h - side) / 2;   // في الصور الطولية الوش غالباً فوق
    const out = Math.min(480, side);
    const c = document.createElement('canvas');
    c.width = c.height = out;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, side, side, 0, 0, out, out);
    let q = 0.82, data = c.toDataURL('image/jpeg', q);
    while (data.length > 240000 && q > 0.4) { q -= 0.1; data = c.toDataURL('image/jpeg', q); }
    return data;
  } finally { URL.revokeObjectURL(url); }
}

const photoOk = (p) => typeof p === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p);
const TITLES = /^(الحاج|الحاجة|الحاجه|المرحوم|المرحومة|المرحومه|الدكتور|الدكتورة|د\.?|الأستاذ|الأستاذة|المهندس|المهندسة|الشيخ|الشيخة)$/;
function initialOf(name) {
  const words = String(name).split(/\s+/);
  return [...(words.find((w) => !TITLES.test(w)) || words[0] || '؟')][0] || '؟';
}
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// ---------------------------------------------------------------------
//  الشيت السفلي
// ---------------------------------------------------------------------
const sheet = $('#sheet');
function openSheet(html) {
  sheet.innerHTML = `<div class="sheet-in"><div class="grab" aria-hidden="true"></div>${html}</div>`;
  if (!sheet.open) sheet.showModal();
}
sheet.addEventListener('click', (e) => {
  if (e.target === sheet || e.target.closest('[data-close]')) sheet.close();
});

// ---------------------------------------------------------------------
//  تثبيت التطبيق
// ---------------------------------------------------------------------
let installEvent = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e;
  const b = $('#install');
  if (b) b.hidden = false;
});

// ---------------------------------------------------------------------
//  فورم بيانات المتوفّى (مستخدم في الإنشاء والتعديل)
// ---------------------------------------------------------------------
function pageFields(p = {}) {
  const g = p.gender === 'f' ? 'f' : 'm';
  const dua = p.dua || DUA[g];
  const custom = dua !== DUA.m && dua !== DUA.f;
  return `
    <div class="field">
      <label for="f-name">اسم المتوفّى</label>
      <input type="text" id="f-name" maxlength="80" autocomplete="off" placeholder="مثلاً: الحاج محمود عبد الله" value="${esc(p.name || '')}" required>
    </div>
    <fieldset class="field">
      <legend>الدعاء بصيغة</legend>
      <div class="choice">
        <label><input type="radio" name="gender" value="m" ${g === 'm' ? 'checked' : ''}><span>المذكّر</span></label>
        <label><input type="radio" name="gender" value="f" ${g === 'f' ? 'checked' : ''}><span>المؤنّث</span></label>
      </div>
    </fieldset>
    <div class="field">
      <span class="label">الصورة <small>اختياري</small></span>
      <div class="photo-pick">
        <div class="photo-prev" id="photo-prev">${photoOk(p.photo) ? `<img src="${p.photo}" alt="">` : I.camera}</div>
        <div class="photo-btns">
          <label class="btn ghost" for="f-photo">${photoOk(p.photo) ? 'غيّر الصورة' : 'اختار صورة'}<input type="file" id="f-photo" accept="image/*" class="sr-only"></label>
          <button type="button" class="link" id="photo-rm" ${photoOk(p.photo) ? '' : 'hidden'}>شيل الصورة</button>
        </div>
      </div>
    </div>
    <div class="field">
      <label for="f-died">تاريخ الوفاة <small>اختياري، بيظهر بالهجري والميلادي</small></label>
      <input type="date" id="f-died" max="${today()}" value="${esc(p.died || '')}">
    </div>
    <div class="field">
      <label for="f-goal">نختم القرآن قبل يوم <small>اختياري، زي الأربعين. الصفحة هتعدّ الأيام والأجزاء الفاضلة</small></label>
      <input type="date" id="f-goal" value="${esc(p.goal || '')}">
      <button type="button" class="link" id="goal-40" hidden></button>
    </div>
    <div class="field">
      <label for="f-dua">الدعاء <small>تقدر تعدّله أو تكتب دعاء من عندك</small></label>
      <textarea id="f-dua" maxlength="1500" rows="7">${esc(dua)}</textarea>
      <button type="button" class="link" id="dua-reset" ${custom ? '' : 'hidden'}>رجّع الدعاء المأثور</button>
    </div>
    <div class="field">
      <label for="f-by">اسمك أو اسم العيلة <small>اختياري، هيظهر تحت الاسم</small></label>
      <input type="text" id="f-by" maxlength="60" placeholder="مثلاً: أولاده وأحفاده" value="${esc(p.by || '')}">
    </div>`;
}

// بيربط أحداث الفورم ويرجّع دالة بتقرا القيم
function bindPageFields(root, initial = {}) {
  const duaIn = $('#f-dua', root);
  const duaReset = $('#dua-reset', root);
  let photo = photoOk(initial.photo) ? initial.photo : '';
  const gender = () => root.querySelector('input[name="gender"]:checked').value;
  let duaTouched = !duaReset.hidden;

  root.addEventListener('change', (e) => {
    if (e.target.name === 'gender' && !duaTouched) duaIn.value = DUA[gender()];
  });
  duaIn.addEventListener('input', () => {
    duaTouched = duaIn.value.trim() !== DUA[gender()];
    duaReset.hidden = !duaTouched;
  });
  duaReset.addEventListener('click', () => { duaIn.value = DUA[gender()]; duaTouched = false; duaReset.hidden = true; });

  $('#f-photo', root).addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      photo = await shrinkPhoto(file);
      $('#photo-prev', root).innerHTML = `<img src="${photo}" alt="">`;
      $('#photo-rm', root).hidden = false;
    } catch { toast('الصورة دي مش مدعومة. جرّب صورة JPG أو PNG.'); }
    e.target.value = '';
  });
  // زرار «يوم الأربعين»: ٤٠ يوم من يوم الوفاة نفسه
  const diedIn = $('#f-died', root);
  const goalIn = $('#f-goal', root);
  const forty = $('#goal-40', root);
  const syncForty = () => {
    const d = addDays(diedIn.value, 39);
    forty.hidden = !d || d < today() || goalIn.value === d;
    if (d) forty.textContent = `خليه يوم الأربعين (${shortDate(parseDay(d))})`;
  };
  diedIn.addEventListener('input', syncForty);
  goalIn.addEventListener('input', syncForty);
  forty.addEventListener('click', () => { goalIn.value = addDays(diedIn.value, 39); syncForty(); });
  syncForty();

  $('#photo-rm', root).addEventListener('click', () => {
    photo = '';
    $('#photo-prev', root).innerHTML = I.camera;
    $('#photo-rm', root).hidden = true;
  });

  return () => {
    const name = $('#f-name', root).value.trim().replace(/\s+/g, ' ');
    if (!name) throw err('no-name');
    const g = gender();
    const died = $('#f-died', root).value;
    const goal = /^\d{4}-\d{2}-\d{2}$/.test(goalIn.value) ? goalIn.value : '';
    return {
      // الميعاد بيتبعت بس لو فيه ميعاد، أو لو كان فيه وعايزين نشيله
      ...(goal || initial.goal ? { goal } : {}),
      name: name.slice(0, 80),
      gender: g,
      photo,
      dua: (duaIn.value.trim() || DUA[g]).slice(0, 1500),
      by: $('#f-by', root).value.trim().slice(0, 60),
      died: /^\d{4}-\d{2}-\d{2}$/.test(died) && died <= today() ? died : '',
    };
  };
}

// =====================================================================
//  الصفحة الرئيسية
// =====================================================================
function renderHome() {
  document.title = 'أثر — صفحة صدقة جارية';
  app.innerHTML = `
  ${demoNote()}
  <header class="top"><span></span>${sizeButtons()}</header>
  <main class="wrap">
    <section class="intro">
      <div class="mark">${ringSVG('intro')}<h1>أثر</h1></div>
      <p class="lede">صفحة صدقة جارية لحد عزيز عليك اتوفّى</p>
      <p class="intro-body">اكتب اسمه ودعاء، وخد لينك تبعته لأهله وصحابه. كل اللي يفتح اللينك يقدر يحجز جزء في ختمة قرآن جماعية ويقراه جوه الصفحة، ويسبّح في عدّاد واحد للكل، ويكتبله دعوة.</p>
      <button class="link" id="install" ${installEvent ? '' : 'hidden'}>ثبّت أثر على موبايلك</button>
    </section>

    <form class="form" id="create" novalidate>
      ${pageFields()}
      <p class="form-err" id="form-err" role="alert"></p>
      <button class="btn primary big" type="submit" id="create-btn">اعمل الصفحة</button>
    </form>

    <section class="mine" id="mine" hidden></section>

    <form class="open-link" id="open-link" novalidate>
      <label for="ol-in">معاك لينك صفحة؟ الصقه هنا</label>
      <div class="linkbox">
        <input type="text" id="ol-in" dir="ltr" placeholder="https://…?p=…" autocomplete="off">
        <button class="btn ghost" type="submit">افتح</button>
      </div>
      <p class="form-err" id="ol-err" role="alert"></p>
    </form>
  </main>
  ${footer()}`;

  $('#open-link').addEventListener('submit', (e) => {
    e.preventDefault();
    const m = /[?&]p=([A-Za-z0-9]{6,24})/.exec($('#ol-in').value) || /^([A-Za-z0-9]{6,24})$/.exec($('#ol-in').value.trim());
    if (!m) { $('#ol-err').textContent = 'ده مش لينك صفحة من «أثر». انسخ اللينك كامل وجرّب تاني.'; return; }
    location.href = `?p=${m[1]}`;
  });

  $$('.mark .arc').forEach((a) => {
    const j = +a.dataset.j;
    a.classList.add(j <= 19 ? 'done' : j <= 23 ? 'taken' : 'free');
  });

  $('#install').addEventListener('click', async () => {
    if (!installEvent) return;
    installEvent.prompt();
    await installEvent.userChoice.catch(() => {});
    installEvent = null;
    $('#install').hidden = true;
  });

  const form = $('#create');
  const read = bindPageFields(form);
  const errBox = $('#form-err');
  const btn = $('#create-btn');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errBox.textContent = '';
    let data;
    try { data = read(); } catch { errBox.textContent = 'اكتب اسم المتوفّى الأول.'; $('#f-name').focus(); return; }
    btn.disabled = true;
    btn.textContent = 'بنجهّز الصفحة…';
    try {
      const store = await getStore();
      const { id, secret } = await withTimeout(store.createPage(data), 25000);
      ls.set(`athar-key-${id}`, secret);
      rememberPage({ id, name: data.name, own: true });
      showCreated(id, secret, data);
    } catch (ex) {
      console.error(ex);
      errBox.textContent = problemText(ex);
      btn.disabled = false;
      btn.textContent = 'اعمل الصفحة';
    }
  });

  renderMine();
}

function renderMine() {
  const box = $('#mine');
  const list = myPages();
  if (!box || !list.length) return;
  box.hidden = false;
  box.innerHTML = `<h2>صفحات فتحتها</h2><ul>${list.map((p) => `
    <li><a href="?p=${encodeURIComponent(p.id)}"><span>${esc(p.name)}</span>${p.own ? '<span class="own-tag">انت عملتها</span>' : ''}</a></li>`).join('')}</ul>`;
}

function showCreated(id, secret, page) {
  const url = pageUrl(id);
  const edit = editUrl(id, secret);
  const panel = document.createElement('section');
  panel.className = 'created';
  panel.setAttribute('aria-live', 'polite');
  panel.innerHTML = `
    <h2>الصفحة جاهزة</h2>
    <p>ابعت اللينك ده لأهل ${esc(page.name)} وصحابه.</p>
    <div class="linkbox">
      <input type="text" readonly value="${esc(url)}" aria-label="لينك الصفحة" id="new-link">
      <button class="btn ghost" id="copy-new" type="button">${I.copy} نسخ</button>
    </div>
    <div class="actions">
      <a class="btn primary" href="${esc(waLink(shareText(page, url)))}" target="_blank" rel="noopener">${I.whatsapp} ابعت على واتساب</a>
      <a class="btn ghost" href="?p=${id}">افتح الصفحة</a>
    </div>

    <div class="keybox">
      <h3>${I.edit} لينك التعديل: ليك انت بس</h3>
      <p>من اللينك ده تقدر تصلّح الاسم أو الصورة أو الدعاء، وتمسح الدعوات أو الصفحة كلها. احفظه عندك ومتبعتوش لحد غير اللي هيساعدك.</p>
      <div class="linkbox">
        <input type="text" readonly value="${esc(edit)}" aria-label="لينك التعديل" id="edit-link">
        <button class="btn ghost" id="copy-edit" type="button">${I.copy} نسخ</button>
      </div>
      <a class="link" href="${esc(waLink(`لينك تعديل صفحة ${page.name} على أثر (متبعتوش لحد):\n${edit}`))}" target="_blank" rel="noopener">احفظه في رسايل الواتساب بتاعتك</a>
    </div>
    <button class="link" id="another" type="button">اعمل صفحة تانية</button>`;
  $('#create').replaceWith(panel);
  panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('#copy-new').addEventListener('click', async () => { if (await copyText(url)) toast('اتنسخ لينك الصفحة'); });
  $('#copy-edit').addEventListener('click', async () => { if (await copyText(edit)) toast('اتنسخ لينك التعديل، احفظه في مكان آمن'); });
  $$('.linkbox input', panel).forEach((i) => i.addEventListener('focus', () => i.select()));
  $('#another').addEventListener('click', () => { renderHome(); scrollTo(0, 0); });
  renderMine();
}

// =====================================================================
//  صفحة المتوفّى
// =====================================================================
function renderMessage(title, body) {
  app.innerHTML = `
  <header class="top"><a class="brand" href="./">أثر</a>${sizeButtons()}</header>
  <main class="wrap empty">
    <h1>${title}</h1>
    <p>${body}</p>
    <div class="actions" style="justify-content:center">
      <button class="btn ghost" type="button" onclick="location.reload()">جرّب تاني</button>
      <a class="btn primary" href="./">اعمل صفحة جديدة</a>
    </div>
  </main>
  ${footer()}`;
}

// بيشوف لو معاك لينك التعديل (من الرابط أو محفوظ على الجهاز) وإنه صح
async function findOwnerKey(id, page) {
  const m = /(?:^|[#&])edit=([A-Za-z0-9]{20,64})/.exec(location.hash);
  const fromUrl = m && m[1];
  if (fromUrl) history.replaceState(history.state, '', location.pathname + location.search);
  const candidate = fromUrl || ls.get(`athar-key-${id}`);
  if (!candidate || !(page.en >= 0)) return null;
  try {
    if ((await chainAt(candidate, page.en)) === page.eh) {
      ls.set(`athar-key-${id}`, candidate);
      if (fromUrl) rememberPage({ id, name: page.name, own: true });
      return candidate;
    }
  } catch {}
  // مبنمسحش المفتاح المحفوظ أبداً لوحدنا: ممكن تكون بيانات الصفحة لسه قديمة شوية
  if (fromUrl) toast('لينك التعديل ده مش مظبوط', 4000);
  return null;
}

async function renderMemorial(id) {
  cleanup.forEach((fn) => { try { fn(); } catch {} });
  cleanup = [];
  closeReader(true);

  app.innerHTML = `<main class="wrap boot"><div><div class="ring-wrap" style="width:120px">${ringSVG()}</div><p class="muted">جاري فتح الصفحة…</p></div></main>`;

  // لو الصفحة اتفتحت قبل كده على الموبايل ده، بنعرضها على طول من النسخة المحفوظة،
  // وبنجيب الجديد من Firebase في الخلفية
  const cacheKey = `athar-page-${id}`;
  const keep = (pg) => {
    const { createdAt, editedAt, ...rest } = pg;   // التواريخ دي مش محتاجينها هنا
    ls.set(cacheKey, JSON.stringify(rest));
  };
  let cached = null;
  try { cached = JSON.parse(ls.get(cacheKey)); } catch {}

  let store, page;
  try {
    store = await getStore();
    if (cached && cached.name) {
      page = cached;
      withTimeout(store.getPage(id), 20000).then((fresh) => {
        if (!fresh) return;
        if (fresh.deleted || fresh.en !== cached.en) { keep(fresh); renderMemorial(id); }
      }).catch(() => {});
    } else {
      page = await withTimeout(store.getPage(id), 15000);
    }
  } catch (e) {
    console.error(e);
    return renderMessage('مقدرناش نفتح الصفحة', problemText(e));
  }
  if (!page) { ls.del(cacheKey); return renderMessage('الصفحة دي مش موجودة', 'يمكن اللينك ناقص حرف. اطلب من اللي بعته يبعته تاني.'); }
  if (page.deleted) { ls.del(cacheKey); forgetPage(id); return renderMessage('الصفحة دي اتمسحت', 'صاحب الصفحة مسحها. تقدر تعمل صفحة جديدة لحد عزيز عليك.'); }
  keep(page);
  ls.set('athar-last', id);                       // آخر صفحة اتفتحت، عشان التطبيق يرجعلها

  let ownerKey = await findOwnerKey(id, page);
  // إعلان «الجديد في أثر»: بيظهر مرة واحدة بس، وللي كانوا بيستخدموا التطبيق قبل كده بس
  const showNews = ls.get('athar-news') !== NEWS_V && myPages().length > 0;
  if (!showNews) ls.set('athar-news', NEWS_V);
  rememberPage({ id, name: page.name });
  document.title = `${page.name} — أثر`;
  const g = genderOf(page);
  const url = pageUrl(id);
  const initial = initialOf(page.name);
  const dua = page.dua || DUA[page.gender === 'f' ? 'f' : 'm'];
  const isDefaultDua = dua === DUA.m || dua === DUA.f;
  const savedDhikr = parseInt(ls.get('athar-dhikr'), 10);
  const dhikrIdx = savedDhikr >= 0 && savedDhikr < DHIKR.length ? savedDhikr : 0;
  const diedDate = parseDay(page.died);
  const ann = anniversary(page.died);
  const special = specialDay();
  const myName = () => ls.get('athar-name') || '';

  app.innerHTML = `
  ${demoNote()}
  <header class="top">
    <a class="brand" href="./" aria-label="أثر: اعمل صفحة جديدة">أثر</a>
    <div class="top-actions">
      ${sizeButtons()}
      <button class="icon-btn" id="share-top" type="button" aria-label="شارك الصفحة">${I.share}</button>
    </div>
  </header>

  <main>
    <section class="hero wrap">
      <div class="ring-wrap" id="hero-ring">
        ${ringSVG('intro')}
        <div class="portrait">${photoOk(page.photo) ? `<img src="${page.photo}" alt="صورة ${esc(page.name)}">` : `<span class="initial" aria-hidden="true">${esc(initial)}</span>`}</div>
      </div>
      <h1 class="name">${esc(page.name)}</h1>
      <p class="rahma">${g('رحمه الله', 'رحمها الله')}</p>
      ${diedDate ? `<p class="dates">${g('اتوفّى', 'اتوفّت')} ${gregText(diedDate)}<br>${hijriText(diedDate)}</p>` : ''}
      ${page.by ? `<p class="by">الصفحة دي من ${esc(page.by)}</p>` : ''}
      ${ann ? `<p class="anniv">${ann.days === 0 ? `النهارده ${g('ذكراه', 'ذكراها')} السنوية` : `${g('ذكراه', 'ذكراها')} السنوية ${ann.days === 1 ? 'بكرة' : `بعد ${count(ann.days, ['يوم', 'يومين', 'أيام', 'يوم'])}`}`}${ann.kind === 'هـ' ? ' بالهجري' : ''}. ادعي${g('له', 'لها')} كتير.</p>` : ''}
      <p class="progress-line" id="progress-line">&nbsp;</p>
      <div class="owner-bar" id="owner-bar" ${ownerKey ? '' : 'hidden'}>
        <span>انت صاحب الصفحة دي</span>
        <button class="btn soft sm" id="edit-open" type="button">${I.edit} تعديل الصفحة</button>
      </div>
    </section>

    <nav class="jump" aria-label="أقسام الصفحة">
      <ul>
        <li><a href="#khatma">الختمة</a></li>
        <li><a href="#tasbeeh">التسبيح</a></li>
        <li><a href="#azkar">الأذكار</a></li>
        <li><a href="#dua">الدعاء</a></li>
        <li><a href="#sadaqa">صدقة جارية</a></li>
      </ul>
    </nav>

    <div class="wrap">
      ${showNews ? `<aside class="news" id="news" aria-labelledby="news-h">
        <p class="news-tag">تحديث جديد</p>
        <h2 id="news-h">✨ الجديد في أثر</h2>
        <ul>
          ${[
            ['📖', 'ختمة بميعاد', 'اختار يوم زي الأربعين، والصفحة تعدّ الأيام والأجزاء الفاضلة'],
            ['🌅', 'أذكار الصباح والمساء', 'كل ذكر وجنبه عدّاد، وبيبدأ من جديد كل يوم'],
            ['💚', `اتصدقت ${g('عنه', 'عنها')}`, 'زرار وعدّاد في قسم الصدقة الجارية، من غير مبالغ'],
            ['🤲', 'أدعية مأثورة أكتر', '٨ أدعية بمصادرها، تنسخ اللي يريّحك وتبعته'],
            ['🕋', 'يوم عرفة والعشر الأواخر', 'كارت وتذكير يفكّرك تدعي في الأيام دي'],
            ['📊', 'ملخص الأسبوع', 'إشعار الجمعة هيقولك اتقرا كام جزء واتسبّح كام مرة'],
          ].map(([e, t, d]) => `<li><span class="news-e" aria-hidden="true">${e}</span><div><b>${t}</b><span>${d}</span></div></li>`).join('')}
        </ul>
        ${ownerKey ? '<p class="news-own">✏️ انت صاحب الصفحة: حدد ميعاد الختمة من «تعديل الصفحة»</p>' : ''}
        <button class="btn news-btn" type="button" id="news-ok">تمام، فهمت 👍</button>
      </aside>` : ''}
      ${special ? `<aside class="kahf special" id="special">
        <p>${{
          arafah: `<b>يوم عرفة 🤍</b><br>خير الدعاء دعاء يوم عرفة. ادعي لـ${esc(page.name)} النهارده.`,
          'arafah-eve': `<b>بكرة يوم عرفة 🤍</b><br>خير الدعاء دعاء يوم عرفة، متنساش تدعي لـ${esc(page.name)}.`,
          ten: `<b>العشر الأواخر 🤍</b><br>ادعي لـ${esc(page.name)} في ليالي العشر، يمكن توافق ليلة القدر.`,
        }[special]}</p>
        <a class="btn primary sm" href="#dua">ادعي${g('له', 'لها')} دلوقتي</a>
      </aside>` : ''}
      <aside class="kahf" id="kahf" ${isKahfTime() ? '' : 'hidden'}>
        <p>${isFridayEve()
          ? `<b>ليلة جمعة مباركة 🤍</b><br>اقرا سورة الكهف الليلة دي، وادعي لـ${esc(page.name)}.`
          : `<b>جمعة مباركة 🤍</b><br>اقرا سورة الكهف النهارده، وادعي لـ${esc(page.name)} في ساعة الإجابة.`}</p>
        <button class="btn primary sm" type="button" id="kahf-read">${I.read} اقرا سورة الكهف</button>
      </aside>

      <section class="sec" id="khatma" aria-labelledby="h-khatma">
        <h2 id="h-khatma">ختمة قرآن جماعية</h2>
        <p class="sub" id="khatma-sub"></p>
        <p class="khatma-goal" id="khatma-goal" hidden></p>
        <div class="juz-grid" id="juz-grid">
          ${JUZ.map((_, i) => `<button class="juz free" data-j="${i + 1}" type="button"></button>`).join('')}
        </div>
        <ul class="legend" aria-hidden="true">
          <li class="l-free">متاح</li><li class="l-taken">محجوز</li><li class="l-mine">حجزك</li><li class="l-done">اتقرا</li>
        </ul>

        <div class="subsec">
          <h3>مش فاضي لجزء كامل؟</h3>
          <p class="sub">اقرا سورة قصيرة ${g('لروحه', 'لروحها')}، ودوس «قريتها».</p>
          <div class="surahs">
            ${SHORT_SURAHS.map((s) => `
              <div class="surah-card">
                <h4>${s.name}</h4>
                <p id="sc-${s.key}">&nbsp;</p>
                <div class="sc-actions">
                  <button class="btn soft sm" type="button" data-read-s="${s.s}" data-key="${s.key}">${I.read} اقراها</button>
                  <button class="btn ghost sm" type="button" data-did="${s.key}">قريتها</button>
                </div>
              </div>`).join('')}
          </div>
        </div>

        <div class="subsec log" id="log" hidden>
          <h3>آخر الأعمال</h3>
          <ul id="log-list"></ul>
        </div>
      </section>

      <section class="sec" id="tasbeeh" aria-labelledby="h-tasbeeh">
        <h2 id="h-tasbeeh">تسبيح جماعي</h2>
        <p class="sub">عدّاد واحد بيجمع تسبيح كل اللي فاتحين الصفحة. اختار الذكر ودوس على الدايرة.</p>
        <div class="dhikr-pills" role="radiogroup" aria-label="اختار الذكر">
          ${DHIKR.map((d, i) => `<button class="pill" role="radio" type="button" data-i="${i}" aria-checked="${i === dhikrIdx}">${d}</button>`).join('')}
        </div>
        <div class="bead-wrap">
          <button class="bead" id="bead" type="button" aria-describedby="t-total">
            <svg class="round" viewBox="0 0 100 100" aria-hidden="true">
              <circle class="track" cx="50" cy="50" r="48"/>
              <circle class="fill" id="round-fill" cx="50" cy="50" r="48" pathLength="33" stroke-dasharray="33" stroke-dashoffset="33" transform="matrix(-1 0 0 1 100 0) rotate(-90 50 50)"/>
            </svg>
            <span class="phrase" id="phrase">${DHIKR[dhikrIdx]}</span>
            <span class="rc" id="rc">٠ من ٣٣</span>
          </button>
        </div>
        <div class="tally">
          <div class="big" id="t-total">٠</div>
          <p class="lbl">تسبيحة من الكل، <span id="t-mine"></span></p>
        </div>
        <div class="goal">
          <div class="goal-bar" aria-hidden="true"><span id="goal-fill"></span></div>
          <p id="goal-text"></p>
        </div>
      </section>

      <section class="sec" id="azkar" aria-labelledby="h-azkar">
        <h2 id="h-azkar">أذكار الصباح والمساء</h2>
        <p class="sub">كل ذكر وجنبه عدّاد، دوس عليه كل ما تقوله. العدّاد على موبايلك انت بس، وبيبدأ من جديد كل يوم.</p>
        <div class="az-cards">
          <button class="az-card" type="button" data-az="m"><span class="az-name">أذكار الصباح</span><span class="az-p" id="az-p-m">&nbsp;</span></button>
          <button class="az-card" type="button" data-az="e"><span class="az-name">أذكار المساء</span><span class="az-p" id="az-p-e">&nbsp;</span></button>
        </div>
      </section>

      <section class="sec" id="dua" aria-labelledby="h-dua">
        <h2 id="h-dua">دعاء ${g('له', 'لها')}</h2>
        <p class="sub">اقرا الدعاء من قلبك، وبعدها دوس الزرار عشان أهل${g('ه', 'ها')} يعرفوا إن في ناس بتدعي${g('له', 'لها')}.</p>
        <blockquote class="dua-text">${esc(dua)}</blockquote>
        ${isDefaultDua ? '<p class="src">من حديث رواه مسلم</p>' : ''}
        <button class="link more-duas" type="button" id="more-duas">${I.book} أدعية تانية مأثورة</button>
        <div class="dua-actions">
          <button class="btn primary" id="dua-btn" type="button">${g('دعيتله', 'دعيتلها')} 🤲</button>
          <span class="dua-count" id="dua-count"></span>
        </div>
        <div class="remind">
          <button class="btn soft sm" type="button" id="push-btn">${I.bell} <span>إشعار كل جمعة أدعي${g('له', 'لها')} فيه</span></button>
          <button class="btn ghost sm" type="button" data-remind="friday">كل جمعة في التقويم</button>
          ${page.died ? `<button class="btn ghost sm" type="button" data-remind="yearly">الذكرى السنوية في التقويم</button>` : ''}
        </div>

        <div class="subsec msgs">
          <h3>دعوات العيلة والصحاب</h3>
          <form class="msg-form" id="msg-form" novalidate>
            <label class="sr-only" for="m-text">اكتب دعوة</label>
            <textarea id="m-text" maxlength="300" rows="3" placeholder="اكتب دعوة ${g('ليه', 'ليها')}…"></textarea>
            <div class="msg-row">
              <label class="sr-only" for="m-name">اسمك</label>
              <input type="text" id="m-name" maxlength="40" placeholder="اسمك" value="${esc(myName())}" autocomplete="given-name">
              <button class="btn primary" type="submit" id="m-send">انشر الدعوة</button>
            </div>
            <p class="form-err" id="m-err" role="alert"></p>
          </form>
          <ul class="msg-list" id="msg-list"><li class="msg-empty">جاري التحميل…</li></ul>
        </div>
      </section>

      <section class="sec" id="sadaqa" aria-labelledby="h-sadaqa">
        <h2 id="h-sadaqa">أفكار صدقة جارية</h2>
        <p class="hadith">«${HADITH}»</p>
        <p class="src">رواه مسلم</p>
        <ul class="ideas">
          ${IDEAS(g).map(([ic, t, d]) => `<li class="idea"><span class="ic">${I[ic]}</span><div><h3>${t}</h3><p>${d}</p></div></li>`).join('')}
        </ul>
        <div class="sadaqa-box">
          <p>طلّعت صدقة بنيّة ${g('عنه', 'عنها')}؟ دوس الزرار عشان أهل${g('ه', 'ها')} يفرحوا. من غير مبالغ ولا تفاصيل.</p>
          <div class="dua-actions">
            <button class="btn primary" id="sadaqa-btn" type="button">اتصدقت ${g('عنه', 'عنها')} 🤍</button>
            <span class="dua-count" id="sadaqa-count"></span>
          </div>
        </div>
      </section>

      <section class="share-end">
        <p class="say">«الدال على الخير كفاعله»<br>ابعت الصفحة لكل اللي ${g('يعرفوه', 'يعرفوها')}.</p>
        <div class="actions">
          <a class="btn primary" href="${esc(waLink(shareText(page, url)))}" target="_blank" rel="noopener">${I.whatsapp} ابعت على واتساب</a>
          <button class="btn ghost" id="card-open" type="button">${I.qr} كارت وكود QR</button>
          <button class="btn ghost" id="copy-end" type="button">${I.copy} انسخ اللينك</button>
        </div>
        <p class="own">عايز تعمل صفحة لحد عزيز عليك؟ <a href="./">اعمل صفحة جديدة</a></p>
      </section>
    </div>
  </main>
  ${footer()}`;

  if (!location.hash) scrollTo(0, 0);

  // ------------------------------- الحالة
  let stats = { tasbeeh: 0, duas: 0, khatmas: 0, sadaqa: 0, juz: {}, surahs: {}, log: [] };
  let msgs = [];
  let prevKhatmas = null;
  let iCompleted = false;
  let shownT = 0;
  let pendingT = 0;
  let goalSeen = null;
  let loaded = false;
  const myKey = `athar-t-${id}`;
  let myT = +(ls.get(myKey) || 0);

  const arcs = $$('#hero-ring .arc');
  const tiles = $$('#juz-grid .juz');

  // ------------------------------- الرسم
  function paintKhatma() {
    const juz = stats.juz || {};
    let done = 0, reserved = 0;
    for (let n = 1; n <= 30; n++) {
      const e = juz[n];
      const s = juzState(e);
      if (s === 'done') done++;
      else if (s !== 'free') reserved++;
      arcs[n - 1].setAttribute('class', `arc ${s}`);
      const t = tiles[n - 1];
      t.className = `juz ${s}`;
      const tag = s === 'free' ? JUZ[n - 1] : s === 'done' ? `✓ ${firstWord(e.n)}` : s === 'mine' ? 'حجزك' : firstWord(e.n);
      t.innerHTML = `<span class="num">${ar(n)}</span><span class="tag">${esc(tag)}</span>`;
      const say = { free: 'متاح', done: `اتقرا، قراه ${e?.n || ''}`, mine: 'محجوز ليك', taken: `محجوز لـ ${e?.n || ''}`, stale: `محجوز لـ ${e?.n || ''} من فترة` }[s];
      t.setAttribute('aria-label', `الجزء ${n}، جزء ${JUZ[n - 1]}، ${say}`);
    }
    const k = stats.khatmas || 0;
    $('#progress-line').textContent = `الختمة رقم ${ar(k + 1)}: اتقرا ${ar(done)} من ٣٠ جزء` + (reserved ? `، و${ar(reserved)} محجوز` : '');
    $('#khatma-sub').innerHTML = `احجز جزء واقراه ${g('لروحه', 'لروحها')} هنا في الصفحة. لما الثلاثين جزء يخلصوا، بتبدأ ختمة جديدة.`
      + (k > 0 ? `<br>الحمد لله، خلص ${count(k, ['ختمة واحدة', 'ختمتين', 'ختمات', 'ختمة'])} لحد دلوقتي.` : '');
    paintGoal(done);
    return done;
  }

  // ميعاد الختمة (لو صاحب الصفحة حدده)
  function paintGoal(done) {
    const el = $('#khatma-goal');
    const goal = parseDay(page.goal);
    const now = new Date(); now.setHours(0, 0, 0, 0);
    if (!goal || goal < now) { el.hidden = true; return; }
    const days = Math.round((goal - now) / 864e5);
    const isForty = page.died && addDays(page.died, 39) === page.goal;
    const label = isForty ? `الأربعين (${shortDate(goal)})` : shortDate(goal);
    // لو ختمة خلصت في الفترة دي (من الوفاة، أو من شهرين قبل الميعاد)
    const since = parseDay(page.died) || new Date(goal - 60 * 864e5);
    const lastAt = stats.lastAt ? tsMs(stats.lastAt) : 0;
    el.hidden = false;
    if (lastAt && lastAt >= since.getTime() && (stats.khatmas || 0) > 0) {
      el.innerHTML = `الحمد لله، ختمنا قبل ${label} 🤍`;
      return;
    }
    const left = 30 - done;
    const juzLeft = count(left, ['جزء واحد', 'جزئين', 'أجزاء', 'جزء']);
    el.innerHTML = days === 0
      ? `النهارده ${isForty ? 'الأربعين' : 'يوم الهدف'}، فاضل <b>${juzLeft}</b>`
      : `هدفنا نختم قبل ${label}<br>فاضل <b>${count(days, ['يوم واحد', 'يومين', 'أيام', 'يوم'])}</b> و<b>${juzLeft}</b>`;
  }

  function paintSadaqa() {
    const n = stats.sadaqa || 0;
    $('#sadaqa-count').textContent = n ? `اتصدّقوا ${g('عنه', 'عنها')} ${count(n, ['مرة', 'مرتين', 'مرات', 'مرة'])}` : '';
  }

  function paintSurahs() {
    const s = stats.surahs || {};
    SHORT_SURAHS.forEach(({ key }) => {
      const n = s[key] || 0;
      $(`#sc-${key}`).textContent = n ? `اتقرت ${count(n, ['مرة', 'مرتين', 'مرات', 'مرة'])}` : 'لسه محدش قراها';
    });
  }

  function paintLog() {
    const list = (stats.log || []).slice(0, 5);
    $('#log').hidden = !list.length;
    const sname = (k) => (SHORT_SURAHS.find((x) => x.key === k) || {}).name || '';
    $('#log-list').innerHTML = list.map((e) => {
      const who = esc(e.n || 'فاعل خير');
      const what = {
        r: `${who} حجز الجزء ${ar(e.j)}`,
        d: `${who} قرا الجزء ${ar(e.j)}`,
        k: `تمّت الختمة رقم ${ar(e.k)}، الحمد لله`,
        s: `${who} قرا سورة ${sname(e.s)}`,
      }[e.a];
      return what ? `<li><span>${what}</span><time>${ago(tsMs(e.t))}</time></li>` : '';
    }).join('');
  }

  function paintTasbeeh() {
    shownT = Math.max(shownT, (stats.tasbeeh || 0) + pendingT);
    $('#t-total').textContent = ar(shownT);
    $('#t-mine').textContent = myT ? `منهم ${ar(myT)} منك` : 'ابدأ انت';
    const r = myT % 33 === 0 && myT > 0 ? 33 : myT % 33;
    $('#rc').textContent = `${ar(r)} من ٣٣`;
    $('#round-fill').setAttribute('stroke-dashoffset', String(33 - r));
    const next = MILESTONES.find((m) => m > shownT) || shownT + 1;
    const prev = [...MILESTONES].reverse().find((m) => m <= shownT) || 0;
    $('#goal-fill').style.width = `${Math.max(2, ((shownT - prev) / (next - prev)) * 100)}%`;
    $('#goal-text').textContent = `الهدف الجاي ${ar(next)} تسبيحة، فاضل ${ar(next - shownT)}`;
    if (loaded) {
      if (goalSeen !== null && prev > goalSeen) toast(`الحمد لله، وصلنا ${ar(prev)} تسبيحة 🤍`, 3500);
      goalSeen = prev;
    }
  }

  function paintDuas() {
    const n = stats.duas || 0;
    $('#dua-count').textContent = n
      ? `اتدعى ${g('له', 'لها')} ${count(n, ['مرة', 'مرتين', 'مرات', 'مرة'])}`
      : `خليك أول واحد يدعي${g('له', 'لها')}`;
  }

  function paintMsgs() {
    const list = $('#msg-list');
    if (!msgs.length) { list.innerHTML = `<li class="msg-empty">لسه محدش كتب. اكتب أول دعوة ${g('ليه', 'ليها')}.</li>`; return; }
    list.innerHTML = msgs.map((m) => `
      <li class="msg">
        <p class="msg-text">${esc(m.m)}</p>
        <p class="msg-meta"><span>${esc(m.n || 'فاعل خير')}</span><time>${ago(tsMs(m.t))}</time>
          ${ownerKey ? `<button class="link danger" type="button" data-del="${esc(m.id)}">امسح</button>` : ''}</p>
      </li>`).join('');
  }

  setTimeout(() => $('#hero-ring .ring')?.classList.remove('intro'), 1600);

  // ------------------------------- البيانات المباشرة
  cleanup.push(store.watchStats(id, (s) => {
    if (!s) return;
    stats = { tasbeeh: 0, duas: 0, khatmas: 0, sadaqa: 0, juz: {}, surahs: {}, log: [], ...s };
    loaded = true;
    if (prevKhatmas !== null && stats.khatmas > prevKhatmas && !iCompleted) {
      toast(`الحمد لله، خلصت الختمة رقم ${ar(stats.khatmas)} وابتدت ختمة جديدة`, 4000);
    }
    iCompleted = false;
    prevKhatmas = stats.khatmas;
    paintKhatma(); paintSurahs(); paintLog(); paintTasbeeh(); paintDuas(); paintSadaqa();
  }, (e) => { console.error(e); toast(problemText(e), 6000); }));

  cleanup.push(store.watchMsgs(id, (list) => { msgs = list || []; paintMsgs(); }, (e) => {
    console.error(e);
    $('#msg-list').innerHTML = '<li class="msg-empty">مقدرناش نحمّل الدعوات دلوقتي.</li>';
  }));

  paintKhatma(); paintTasbeeh(); paintDuas(); paintSurahs(); paintSadaqa();

  // ------------------------------- الختمة
  $('#juz-grid').addEventListener('click', (e) => {
    const t = e.target.closest('.juz');
    if (t) openJuz(+t.dataset.j);
  });

  function readJuz(n) {
    const s = juzState((stats.juz || {})[n]);
    const canFinish = s === 'free' || s === 'mine' || s === 'stale';
    openReader({ juz: n, doneLabel: canFinish ? 'خلّصت الجزء ✓' : '', onDone: canFinish ? () => openJuz(n, true) : null });
  }

  function openJuz(n, afterReading = false) {
    const e = (stats.juz || {})[n];
    const s = juzState(e);
    const when = e ? ago(tsMs(e.t)) : '';
    const read = `
      <button class="btn soft" type="button" data-read="${n}">${I.read} اقرا الجزء هنا</button>
      <a class="link center" href="https://quran.com/ar/juz/${n}" target="_blank" rel="noopener">أو اقراه على Quran.com</a>`;
    const nameField = `
      <div class="field">
        <label for="who">اسمك <small>هيظهر للعيلة على الجزء</small></label>
        <input type="text" id="who" maxlength="40" autocomplete="given-name" value="${esc(myName())}" placeholder="مثلاً: أحمد">
      </div>`;
    let body;
    if (s === 'free' && afterReading) {
      body = `<p class="note">ربنا يتقبّل منك. اكتب اسمك عشان يظهر على الجزء.</p>${nameField}
        <div class="stack"><button class="btn primary" data-act="done" autofocus>قريته خلاص</button></div>`;
    } else if (s === 'free') {
      body = `${nameField}
        <div class="stack"><div class="pair">
          <button class="btn primary" data-act="reserve" autofocus>احجز الجزء</button>
          <button class="btn ghost" data-act="done">قريته خلاص</button>
        </div>${read}</div>`;
    } else if (s === 'mine') {
      body = `<p class="note">انت حاجز الجزء ده ${when}. ربنا يعينك.</p>
        <div class="stack"><button class="btn primary" data-act="done" ${afterReading ? 'autofocus' : ''}>خلّصت الجزء</button>${afterReading ? '' : read}</div>
        <div class="close-row"><button class="link" data-act="release">إلغاء الحجز</button></div>`;
    } else if (s === 'stale') {
      body = `<p class="note">حاجزه ${esc(e.n)} ${when}، ولسه ماتعلّمش إنه خلص. تقدر تاخده انت.</p>${nameField}
        <div class="stack"><div class="pair">
          <button class="btn primary" data-act="reserve" autofocus>خده انت</button>
          <button class="btn ghost" data-act="done">قريته خلاص</button>
        </div>${read}</div>`;
    } else if (s === 'taken') {
      body = `<p class="note">حاجزه ${esc(e.n)} ${when}. اختار جزء تاني متاح، أو اقرا ده برضه لو حابب.</p><div class="stack">${read}</div>`;
    } else {
      body = `<p class="note">قراه ${esc(e.n)} ${when}. ربنا يتقبّل.</p><div class="stack">${read}</div>`;
    }
    openSheet(`
      <h3 id="sheet-title">الجزء ${ar(n)}</h3>
      <p class="juzname">جزء «${JUZ[n - 1]}»</p>
      ${body}
      <p class="err" id="sheet-err" role="alert"></p>
      <div class="close-row"><button class="link" data-close type="button">إغلاق</button></div>`);
    $$('[data-act]', sheet).forEach((b) => b.addEventListener('click', () => doJuz(n, b.dataset.act, e, s)));
    $('[data-read]', sheet)?.addEventListener('click', () => { sheet.close(); readJuz(n); });
  }

  async function doJuz(n, action, entry, state) {
    const typed = ($('#who', sheet)?.value || '').trim().replace(/\s+/g, ' ');
    if (typed) ls.set('athar-name', typed);
    const who = (state === 'mine' && entry ? entry.n : typed || myName() || 'فاعل خير').slice(0, 40);
    const buttons = $$('button', sheet);
    buttons.forEach((b) => { b.disabled = true; });
    try {
      const plan = await withTimeout(store.juz(id, n, action, who), 15000);
      if (plan.type === 'reset') { iCompleted = true; celebrate(plan.khatmas); return; }
      sheet.close();
      toast({ reserve: `حجزت الجزء ${ar(n)}. تقدر تقراه هنا في الصفحة`, done: 'ربنا يتقبّل منك', release: 'اتلغى الحجز' }[action]);
    } catch (ex) {
      console.error(ex);
      $('#sheet-err').textContent = { taken: 'لسه حد حاجزه حالاً. اختار جزء تاني.', 'already-done': 'الجزء ده اتقرا خلاص.', 'not-mine': 'الحجز ده مش باسمك.' }[ex.code] || problemText(ex);
      buttons.forEach((b) => { b.disabled = false; });
    }
  }

  function celebrate(k) {
    openSheet(`
      <div class="celebrate">
        <div class="ring-wrap">${ringSVG()}</div>
        <h3 id="sheet-title">الحمد لله، تمّت الختمة</h3>
        <p>دي الختمة رقم ${ar(k)} لروح ${esc(page.name)}. ابتدت ختمة جديدة، وكل الأجزاء رجعت متاحة.</p>
        <p class="muted">اللهم تقبّل، واجعلها نورًا ${g('له في قبره', 'لها في قبرها')}.</p>
        <div class="stack"><button class="btn primary" data-close autofocus type="button">تمام</button></div>
      </div>`);
    $$('.celebrate .arc', sheet).forEach((a) => a.classList.add('done'));
  }

  // ------------------------------- السور القصيرة
  const surahCooldown = new Set();
  async function didSurah(key) {
    if (surahCooldown.has(key)) { toast('تقبّل الله منك 🤍'); return; }
    surahCooldown.add(key);
    setTimeout(() => surahCooldown.delete(key), 20000);
    try {
      await withTimeout(store.readSurah(id, key, (myName() || 'فاعل خير').slice(0, 40)), 15000);
      toast('تقبّل الله منك 🤍');
    } catch (ex) { console.error(ex); surahCooldown.delete(key); toast(problemText(ex), 5000); }
  }
  $('.surahs').addEventListener('click', (e) => {
    const r = e.target.closest('[data-read-s]');
    if (r) {
      const key = r.dataset.key;
      openReader({ surah: +r.dataset.readS, doneLabel: 'قريتها ✓', onDone: () => didSurah(key) });
      return;
    }
    const d = e.target.closest('[data-did]');
    if (d) didSurah(d.dataset.did);
  });

  // ------------------------------- التسبيح
  $$('.pill').forEach((p) => p.addEventListener('click', () => {
    $$('.pill').forEach((x) => x.setAttribute('aria-checked', 'false'));
    p.setAttribute('aria-checked', 'true');
    $('#phrase').textContent = DHIKR[+p.dataset.i];
    ls.set('athar-dhikr', p.dataset.i);
  }));

  const bead = $('#bead');
  let flushTimer = null;
  const scheduleFlush = (ms = 1500) => { if (!flushTimer) flushTimer = setTimeout(flush, ms); };
  async function flush() {
    flushTimer = null;
    if (!pendingT) return;
    const n = Math.min(pendingT, 1000);
    pendingT -= n;
    try {
      await store.addTasbeeh(id, n);
    } catch (ex) {
      console.error(ex);
      if (['permission-denied', 'not-found', 'invalid-argument'].includes(ex.code)) toast(problemText(ex), 6000);
      else { pendingT += n; scheduleFlush(5000); }
    }
    if (pendingT) scheduleFlush();
  }
  bead.addEventListener('click', () => {
    pendingT++;
    myT++;
    ls.set(myKey, String(myT));
    if (navigator.vibrate) navigator.vibrate(myT % 33 === 0 ? [25, 60, 25] : 8);
    bead.classList.remove('tap');
    void bead.offsetWidth;
    bead.classList.add('tap');
    paintTasbeeh();
    scheduleFlush();
  });
  const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
  document.addEventListener('visibilitychange', onHide);
  addEventListener('pagehide', flush);
  cleanup.push(() => { flush(); document.removeEventListener('visibilitychange', onHide); removeEventListener('pagehide', flush); });

  // ------------------------------- سورة الكهف يوم الجمعة
  $('#kahf-read').addEventListener('click', () => openReader({ surah: 18 }));
  if (location.hash === '#special' && $('#special')) { // جاي من إشعار يوم عرفة أو العشر
    requestAnimationFrame(() => $('#special').scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }
  if (location.hash === '#kahf') { // جاي من إشعار الجمعة
    $('#kahf').hidden = false;
    requestAnimationFrame(() => $('#kahf').scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }

  // ------------------------------- الأذكار
  async function paintAzkar() {
    const { progress, nowPeriod } = await azkar();
    const now = nowPeriod();
    for (const p of ['m', 'e']) {
      const { done, total } = progress(p);
      const el = $(`#az-p-${p}`);
      if (!el) return;
      el.textContent = done === total ? '✓ خلصتها النهارده' : done ? `خلصت ${ar(done)} من ${ar(total)}` : `${ar(total)} ذكر`;
      el.closest('.az-card').classList.toggle('now', p === now);
    }
  }
  paintAzkar().catch(console.error);
  $$('[data-az]').forEach((b) => b.addEventListener('click', async () => {
    const { openAzkar } = await azkar();
    openAzkar({
      p: b.dataset.az, name: page.name, openSheet, sheet,
      onChange: () => paintAzkar().catch(console.error),
      onDua: () => $('#dua').scrollIntoView({ behavior: 'smooth' }),
    });
  }));

  // ------------------------------- الدعاء
  const duaBtn = $('#dua-btn');
  const duaLabel = duaBtn.textContent;
  duaBtn.addEventListener('click', async () => {
    duaBtn.disabled = true;
    duaBtn.textContent = 'تقبّل الله 🤍';
    try { await withTimeout(store.addDua(id), 15000); }
    catch (ex) { console.error(ex); if (ex.code !== 'timeout') toast(problemText(ex), 6000); }
    setTimeout(() => { duaBtn.disabled = false; duaBtn.textContent = duaLabel; }, 12000);
  });

  // ------------------------------- أدعية تانية مأثورة
  $('#more-duas').addEventListener('click', () => {
    const list = MORE_DUAS(g, page.name);
    openSheet(`
      <h3 id="sheet-title">أدعية مأثورة ${g('له', 'لها')}</h3>
      <p class="note">اختار الدعاء اللي يريّحك، وانسخه لو عايز تبعته لحد.</p>
      <ul class="more-list">
        ${list.map((d, i) => `<li>
          <p class="${d.quran ? 'md-q' : 'md-t'}">${esc(d.t)}</p>
          <div class="md-row"><span class="src">${esc(d.src)}</span>
            <button class="btn ghost sm" type="button" data-copy-dua="${i}">${I.copy} انسخ</button></div>
        </li>`).join('')}
      </ul>
      <div class="close-row"><button class="link" data-close type="button">إغلاق</button></div>`);
    $('.more-list', sheet).addEventListener('click', async (e) => {
      const b = e.target.closest('[data-copy-dua]');
      if (b && await copyText(list[+b.dataset.copyDua].t)) toast('اتنسخ الدعاء');
    });
  });

  // ------------------------------- اتصدقت عنه
  const sadaqaBtn = $('#sadaqa-btn');
  const sadaqaLabel = sadaqaBtn.textContent;
  sadaqaBtn.addEventListener('click', async () => {
    sadaqaBtn.disabled = true;
    sadaqaBtn.textContent = 'تقبّل الله 🤍';
    try { await withTimeout(store.addSadaqa(id), 15000); }
    catch (ex) { console.error(ex); if (ex.code !== 'timeout') toast(problemText(ex), 6000); }
    setTimeout(() => { sadaqaBtn.disabled = false; sadaqaBtn.textContent = sadaqaLabel; }, 12000);
  });

  // ------------------------------- الجديد
  $('#news-ok')?.addEventListener('click', () => { ls.set('athar-news', NEWS_V); $('#news').remove(); });

  // ------------------------------- التذكير
  $$('[data-remind]').forEach((b) => b.addEventListener('click', async () => {
    const kind = b.dataset.remind;
    const { reminder, isApple, dayName } = await extras();
    const r = reminder(kind, page, url);
    const apple = isApple();
    const gBtn = `<a class="btn ${apple ? 'ghost' : 'primary'}" href="${esc(r.google)}" target="_blank" rel="noopener">ضيفه في Google Calendar</a>`;
    const aBtn = `<a class="btn ${apple ? 'primary' : 'ghost'}" href="${r.ics}" download="athar-${kind}.ics">ضيفه في تقويم الآيفون</a>`;
    openSheet(`
      <h3 id="sheet-title">${kind === 'friday' ? 'تذكير كل جمعة' : 'تذكير بالذكرى السنوية'}</h3>
      <p class="note">${kind === 'friday'
        ? `هيتضاف في تقويم موبايلك تذكير كل جمعة الضهر يفكّرك تقرا سورة الكهف وتدعي لـ ${esc(page.name)}، ومعاه لينك الصفحة.`
        : `هيتضاف تذكير كل سنة يوم ${esc(gregText(parseDay(page.died)).replace(/\s\S+$/, ''))}، ومعاه لينك الصفحة.`}</p>
      <p class="note">أول تذكير: ${esc(dayName(r.when))}</p>
      <div class="stack">${apple ? aBtn + gBtn : gBtn + aBtn}</div>
      <div class="close-row"><button class="link" data-close type="button">إغلاق</button></div>`);
    // الآيفون مبيفتحش ملف التقويم من زرار التحميل العادي، فبنفتحه مباشرة
    // وسفاري بيسأل «إضافة إلى التقويم»
    if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
      const icsA = $(`a[download="athar-${kind}.ics"]`, sheet);
      icsA.addEventListener('click', (ev) => {
        ev.preventDefault();
        location.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(r.icsText);
      });
    }
  }));

  // ------------------------------- إشعار الجمعة
  const pushKey = `athar-push-${id}`;
  const pushOn = () => ls.get(pushKey) === '1';
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && 'ontouchend' in document);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const pushCapable = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  // «denied» يعني الزائر (أو المتصفح) قافل الإشعارات للموقع ده، ومش هيطلعله سؤال تاني
  const pushBlocked = () => pushCapable && Notification.permission === 'denied';
  const paintPush = () => {
    $('#push-btn span').textContent = pushOn() ? 'إشعار الجمعة شغّال ✓'
      : pushBlocked() ? 'الإشعارات مقفولة عندك، دوس عشان تفتحها'
      : `إشعار كل جمعة أدعي${g('له', 'لها')} فيه`;
  };
  paintPush();

  // خطوات فتح الإشعارات حسب الموبايل
  const unblockSteps = () => isIOS ? `
        <ol class="steps">
          <li>افتح <b>الإعدادات</b> في الآيفون.</li>
          <li>ادخل <b>الإشعارات</b> وبعدين <b>أثر</b>.</li>
          <li>شغّل <b>السماح بالإشعارات</b>.</li>
          <li>ارجع لـ«أثر» ودوس زرار الإشعار تاني.</li>
        </ol>` : standalone ? `
        <ol class="steps">
          <li>افتح <b>الإعدادات</b> في الموبايل وبعدين <b>التطبيقات</b>.</li>
          <li>اختار <b>أثر</b> (ولو مش لاقيه اختار <b>Chrome</b>)، وبعدين <b>الإشعارات</b>.</li>
          <li>شغّلها، وارجع هنا ودوس زرار الإشعار تاني.</li>
        </ol>` : `
        <ol class="steps">
          <li>دوس على علامة القفل أو الإعدادات اللي جنب اللينك فوق في Chrome.</li>
          <li>اختار <b>الأذونات</b> أو <b>إعدادات الموقع</b>، وبعدين <b>الإشعارات</b>.</li>
          <li>خليها <b>سماح</b>، وارجع ودوس زرار الإشعار تاني.</li>
        </ol>`;
  const androidAppTip = isIOS ? '' : `
        <p class="note">ولو فتحتها ولسه مش بيوصلك حاجة: من إعدادات الموبايل ← التطبيقات ← Chrome ← الإشعارات اتأكد إنها مفتوحة، ومن البطارية خلّي Chrome «غير مقيّد». الحاجات دي الصفحة مش بتقدر تشوفها بنفسها.</p>`;
  const showBlocked = () => openSheet(`
        <h3 id="sheet-title">الإشعارات مقفولة على الموبايل ده</h3>
        <p class="note">عشان كده إشعار الجمعة مش هيوصلك. افتحها كده:</p>${unblockSteps()}${androidAppTip}
        <div class="close-row"><button class="link" data-close type="button">تمام</button></div>`);

  // لو الإشعار متفعّل على الموبايل ده: نتأكد إنه لسه شغّال فعلاً.
  // لو الإذن اتشال نرجّع الزرار يقول إنه مش شغّال، ولو لسه مسموح نجدّد الاشتراك
  // بهدوء (مرة كل يوم على الأكتر)، عشان لو المتصفح غيّر الاشتراك يفضل الإشعار يوصل
  if (pushOn() && pushCapable) {
    if (Notification.permission !== 'granted') {
      ls.del(pushKey); paintPush();
      // كان مفعّل الإشعار وبعدين اتقفل: نقوله مرة عشان ميفتكرش إنه لسه هيوصله
      if (Notification.permission === 'denied') toast('إشعار الجمعة وقف عشان الإشعارات اتقفلت. دوس زراره عشان تعرف تفتحها إزاي', 6000);
    }
    else {
      const refreshKey = `athar-push-refresh-${id}`;
      if (Date.now() - Number(ls.get(refreshKey) || 0) > 864e5) {
        withTimeout(store.push(id, true), 30000)
          .then(() => ls.set(refreshKey, String(Date.now())))
          .catch((ex) => console.error(ex));
      }
    }
  }

  try {
    navigator.permissions?.query({ name: 'notifications' }).then((st) => {
      st.onchange = () => {
        if (pushOn() && Notification.permission !== 'granted') ls.del(pushKey);
        paintPush();
      };
    }).catch(() => {});
  } catch {}

  $('#push-btn').addEventListener('click', () => {
    if (pushOn()) {
      openSheet(`
        <h3 id="sheet-title">إشعار الجمعة شغّال</h3>
        <p class="note">كل جمعة الضهر هيوصلك على الموبايل ده إشعار يفكّرك تقرا سورة الكهف وتدعي لـ ${esc(page.name)}، ولما تدوس عليه هتفتح الصفحة.</p>${androidAppTip.replace('ولو فتحتها ولسه', 'لو')}
        <div class="stack"><button class="btn ghost" type="button" id="push-off">وقّف الإشعار</button></div>
        <p class="err" id="sheet-err" role="alert"></p>
        <div class="close-row"><button class="link" data-close type="button">إغلاق</button></div>`);
      $('#push-off', sheet).addEventListener('click', async (e) => {
        e.currentTarget.disabled = true;
        try { await withTimeout(store.push(id, false), 20000); } catch (ex) { console.error(ex); }
        ls.del(pushKey); paintPush(); sheet.close(); toast('اتوقف إشعار الجمعة');
      });
      return;
    }
    if (isIOS && !standalone) {
      copyText(url);
      openSheet(`
        <h3 id="sheet-title">على الآيفون محتاج خطوة الأول</h3>
        <p class="note">الآيفون بيبعت إشعارات للتطبيقات اللي على الشاشة الرئيسية بس:</p>
        <ol class="steps">
          <li>في سفاري، دوس زرار المشاركة (المربع اللي طالع منه سهم).</li>
          <li>اختار <b>«إضافة إلى الشاشة الرئيسية»</b> وبعدين «إضافة».</li>
          <li>افتح «أثر» من الأيقونة الجديدة، والصق لينك الصفحة في خانة «معاك لينك صفحة؟».</li>
          <li>دوس الزرار ده تاني من جوه التطبيق.</li>
        </ol>
        <p class="note">نسخنالك لينك الصفحة، عشان تلصقه على طول.</p>
        <div class="close-row"><button class="link" data-close type="button">تمام</button></div>`);
      return;
    }
    if (pushBlocked()) { showBlocked(); return; }
    if (!pushCapable) {
      openSheet(`
        <h3 id="sheet-title">المتصفح ده مش بيدعم الإشعارات</h3>
        <p class="note">جرّب تفتح الصفحة من Chrome، أو استخدم «كل جمعة في التقويم».</p>
        <div class="close-row"><button class="link" data-close type="button">إغلاق</button></div>`);
      return;
    }
    openSheet(`
      <h3 id="sheet-title">إشعار كل جمعة</h3>
      <p class="note">كل جمعة الضهر هيوصلك إشعار يفكّرك تقرا سورة الكهف وتدعي لـ ${esc(page.name)}، ولما تدوس عليه تفتح الصفحة على طول.</p>
      <p class="note">هيطلعلك سؤال «تسمح بالإشعارات؟»، دوس <b>سماح</b>.</p>
      <div class="stack"><button class="btn primary" type="button" id="push-on" autofocus>${I.bell} فعّل الإشعار</button></div>
      <p class="err" id="sheet-err" role="alert"></p>
      <div class="close-row"><button class="link" data-close type="button">مش دلوقتي</button></div>`);
    $('#push-on', sheet).addEventListener('click', async (e) => {
      const b = e.currentTarget;
      // لازم طلب الإذن يبقى أول حاجة بعد الدوسة على طول، وإلا الآيفون بيتجاهله
      const permP = Notification.permission === 'granted' ? Promise.resolve('granted') : Notification.requestPermission();
      b.disabled = true; b.textContent = 'لحظة…';
      try {
        const perm = await permP;
        if (perm === 'denied') { paintPush(); showBlocked(); return; }
        if (perm !== 'granted') throw err('push-denied');
        await withTimeout(store.push(id, true), 30000);
        ls.set(pushKey, '1'); paintPush(); sheet.close();
        toast('تمام! هيوصلك إشعار كل جمعة 🤍', 3500);
      } catch (ex) {
        console.error(ex);
        $('#sheet-err').textContent = {
          'push-denied': 'ملحقناش نوافق على الإشعارات. دوس الزرار تاني واختار «سماح».',
          'push-unsupported': 'المتصفح ده مش بيدعم الإشعارات. جرّب Chrome، أو استخدم التقويم.',
          'push-config': 'الإشعارات لسه متفعّلتش في إعدادات التطبيق.',
          'push-demo': 'الإشعارات بتشتغل بعد ربط Firebase بس.',
          'push-token': 'مقدرناش نجهّز الإشعارات. جرّب تاني بعد شوية.',
        }[ex.code] || problemText(ex);
        b.disabled = false; b.innerHTML = `${I.bell} فعّل الإشعار`;
      }
    });
  });

  // ------------------------------- دعوات العيلة
  let lastMsgAt = 0;
  $('#msg-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = $('#m-err');
    errBox.textContent = '';
    const text = $('#m-text').value.trim().replace(/\n{3,}/g, '\n\n');
    const name = $('#m-name').value.trim().replace(/\s+/g, ' ');
    if (!text) { errBox.textContent = 'اكتب الدعوة الأول.'; $('#m-text').focus(); return; }
    if (Date.now() - lastMsgAt < 30000) { errBox.textContent = 'استنى نص دقيقة قبل ما تكتب دعوة تانية.'; return; }
    if (name) ls.set('athar-name', name);
    const btn = $('#m-send');
    btn.disabled = true;
    try {
      await withTimeout(store.addMsg(id, { n: (name || 'فاعل خير').slice(0, 40), m: text.slice(0, 300) }), 15000);
      lastMsgAt = Date.now();
      $('#m-text').value = '';
      toast('اتنشرت الدعوة. تقبّل الله');
    } catch (ex) { console.error(ex); errBox.textContent = problemText(ex); }
    btn.disabled = false;
  });
  $('#msg-list').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-del]');
    if (!b || !ownerKey) return;
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'متأكد؟ دوس تاني'; setTimeout(() => { b.dataset.sure = ''; b.textContent = 'امسح'; }, 4000); return; }
    b.disabled = true;
    try {
      const r = await withTimeout(store.deleteMsg(id, ownerKey, b.dataset.del), 20000);
      Object.assign(page, r);
      toast('اتمسحت الدعوة');
    } catch (ex) { console.error(ex); b.disabled = false; toast(problemText(ex), 5000); }
  });

  // ------------------------------- التعديل (لصاحب الصفحة)
  $('#edit-open').addEventListener('click', () => openEdit());
  function openEdit() {
    const edit = editUrl(id, ownerKey);
    openSheet(`
      <h3 id="sheet-title">تعديل الصفحة</h3>
      <form class="edit-form" id="edit-form" novalidate>
        ${pageFields(page)}
        <p class="err" id="edit-err" role="alert"></p>
        <button class="btn primary big" type="submit" id="edit-save">احفظ التعديلات</button>
      </form>
      <div class="keybox">
        <h4>لينك التعديل</h4>
        <p>ده اللي بيخليك تعدّل من أي موبايل. متبعتوش غير للي هيساعدك.</p>
        <div class="linkbox"><input type="text" readonly value="${esc(edit)}" aria-label="لينك التعديل"><button class="btn ghost" type="button" id="copy-key">${I.copy} نسخ</button></div>
      </div>
      <div class="danger-zone">
        <button class="link danger" type="button" id="del-page">امسح الصفحة نهائياً</button>
      </div>
      <div class="close-row"><button class="link" data-close type="button">إغلاق</button></div>`);
    const form = $('#edit-form', sheet);
    const read = bindPageFields(form, page);
    $('#copy-key', sheet).addEventListener('click', async () => { if (await copyText(edit)) toast('اتنسخ لينك التعديل'); });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      let data;
      try { data = read(); } catch { $('#edit-err').textContent = 'اكتب اسم المتوفّى.'; return; }
      const btn = $('#edit-save', sheet);
      btn.disabled = true; btn.textContent = 'بنحفظ…';
      try {
        await withTimeout(store.editPage(id, ownerKey, data), 20000);
        ls.del(cacheKey);
        sheet.close();
        toast('اتحفظت التعديلات');
        renderMemorial(id);
      } catch (ex) {
        console.error(ex);
        $('#edit-err').textContent = problemText(ex);
        btn.disabled = false; btn.textContent = 'احفظ التعديلات';
      }
    });
    $('#del-page', sheet).addEventListener('click', async (e) => {
      const b = e.currentTarget;
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'متأكد؟ مش هينفع ترجّعها. دوس تاني للمسح'; return; }
      b.disabled = true;
      try {
        await withTimeout(store.editPage(id, ownerKey, { deleted: true, photo: '', dua: '', by: '' }), 20000);
        sheet.close();
        forgetPage(id);
        renderMessage('الصفحة اتمسحت', 'محدش هيقدر يفتحها تاني.');
      } catch (ex) { console.error(ex); b.disabled = false; toast(problemText(ex), 5000); }
    });
  }

  // ------------------------------- الكارت وكود QR
  $('#card-open').addEventListener('click', async () => {
    openSheet(`
      <h3 id="sheet-title">كارت الصفحة</h3>
      <p class="note">صورة فيها كود QR: ابعتها حالة على واتساب، أو اطبعها وحطها في العزا. أي حد يصوّر الكود بالموبايل هيفتح الصفحة.</p>
      <div class="card-prev" id="card-prev"><p class="muted">بنجهّز الكارت…</p></div>
      <div class="stack" id="card-actions" hidden>
        <button class="btn primary" type="button" id="card-dl">حمّل الصورة</button>
        <button class="btn ghost" type="button" id="card-share" hidden>شارك الصورة</button>
        <button class="btn ghost" type="button" id="card-print">اطبع الكارت</button>
      </div>
      <div class="close-row"><button class="link" data-close type="button">إغلاق</button></div>`);
    try {
      const done = new Set(Object.entries(stats.juz || {}).filter(([, v]) => v && v.s === 2).map(([k]) => +k));
      const { drawCard } = await extras();
      const cv = await drawCard({ page: { ...page, initial }, url, done });
      const png = cv.toDataURL('image/png');
      $('#card-prev', sheet).innerHTML = `<img src="${png}" alt="كارت ${esc(page.name)} فيه كود QR">`;
      const blob = await new Promise((res) => cv.toBlob(res, 'image/png'));
      const file = blob && new File([blob], 'athar-card.png', { type: 'image/png' });
      $('#card-actions', sheet).hidden = false;
      // التحميل: على الآيفون بنفتح قايمة المشاركة (فيها «حفظ الصورة»)، وعلى أندرويد والكمبيوتر بنحمّل ملف عادي
      $('#card-dl', sheet).addEventListener('click', async () => {
        const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        if (ios && file && navigator.canShare && navigator.canShare({ files: [file] })) {
          try { await navigator.share({ files: [file] }); return; }
          catch (err) { if (err && err.name === 'AbortError') return; }
        }
        try {
          const u = URL.createObjectURL(blob || await (await fetch(png)).blob());
          const a = document.createElement('a');
          a.href = u; a.download = 'athar-card.png'; a.rel = 'noopener';
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(u), 10000);
          if (!ios) toast('الصورة اتحمّلت ✓ هتلاقيها في التنزيلات (Downloads)', 4000);
        } catch (err) { console.error(err); }
        if (ios) toast('لو الصورة ماتحمّلتش: دوس مطوّل على الكارت واختار «حفظ الصورة»', 5000);
      });
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
        const sb = $('#card-share', sheet);
        sb.hidden = false;
        sb.addEventListener('click', async () => {
          try { await navigator.share({ files: [file], text: shareText(page, url) }); } catch {}
        });
      }
      $('#card-print', sheet).addEventListener('click', () => {
        let area = $('#print-area');
        if (!area) { area = document.createElement('div'); area.id = 'print-area'; document.body.appendChild(area); }
        area.innerHTML = `<img src="${png}" alt="">`;
        try { window.print(); } catch { toast('الطباعة مش متاحة هنا. حمّل الصورة واطبعها.'); }
      });
    } catch (ex) {
      console.error(ex);
      $('#card-prev', sheet).innerHTML = '<p class="muted">مقدرناش نجهّز الكارت. جرّب تاني.</p>';
    }
  });

  // ------------------------------- المشاركة
  $('#share-top').addEventListener('click', () => sharePage(page, url));
  $('#copy-end').addEventListener('click', async () => { if (await copyText(url)) toast('اتنسخ اللينك، ابعته لأي حد'); });
}

// =====================================================================
//  البداية
// =====================================================================
// لما التطبيق يتفتح من الأيقونة، يرجع لآخر صفحة كانت مفتوحة.
// (مرة واحدة بس في كل فتحة، عشان كلمة «أثر» اللي فوق تفضل توديك للرئيسية)
const qs = new URLSearchParams(location.search);
const launched = qs.has('launch') || matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let alreadyLaunched = false;
try { alreadyLaunched = sessionStorage.getItem('athar-launched') === '1'; sessionStorage.setItem('athar-launched', '1'); } catch {}
const last = ls.get('athar-last');
if (!qs.get('p') && launched && !alreadyLaunched && last && /^[A-Za-z0-9]{6,24}$/.test(last)) {
  history.replaceState(null, '', `${location.pathname}?p=${last}`);
} else if (qs.has('launch')) {
  history.replaceState(null, '', location.pathname);
}

const pid = new URLSearchParams(location.search).get('p');
if (pid && /^[A-Za-z0-9]{6,24}$/.test(pid)) renderMemorial(pid);
else if (pid) renderMessage('اللينك ده مش مظبوط', 'اتأكد إنك نسخت اللينك كامل.');
else renderHome();

// لو لينك التعديل اتفتح في نفس التاب والصفحة مفتوحة أصلاً
addEventListener('hashchange', () => {
  if (pid && /(?:^|[#&])edit=/.test(location.hash)) renderMemorial(pid);
});

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
