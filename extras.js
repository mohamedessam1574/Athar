// =====================================================================
//  كارت المشاركة (صورة + QR) والتذكيرات في التقويم
// =====================================================================

import qrcode from './vendor/qrcode.mjs';
import { ar } from './util.js';

const C = { stone: '#E8ECE6', paper: '#F7F9F5', ink: '#1C2925', muted: '#5A6A63', line: '#CAD3CB', basil: '#2D5D4D', basilInk: '#24503F', basilSoft: '#D3E2D9', brass: '#B0843A', brassInk: '#7E5A1C' };

function loadImg(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}

// بيكسّر الكلام لسطور على قد العرض
function wrap(ctx, text, max) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width > max && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

// بيقسم الكلام على سطرين متوازنين بدل ما كلمة تنزل لوحدها
function balance(ctx, text, max) {
  const words = String(text).split(/\s+/);
  if (ctx.measureText(text).width <= max || words.length < 2) return [text];
  let best = null;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' '), b = words.slice(i).join(' ');
    const w = Math.max(ctx.measureText(a).width, ctx.measureText(b).width);
    if (!best || w < best.w) best = { w, lines: [a, b] };
  }
  return best.w <= max ? best.lines : wrap(ctx, text, max);
}

function ringArcs(ctx, cx, cy, r, w, done) {
  ctx.lineCap = 'round';
  ctx.lineWidth = w;
  const step = (12 * Math.PI) / 180, gap = (3.2 * Math.PI) / 180;
  for (let i = 0; i < 30; i++) {
    const a1 = -Math.PI / 2 - i * step - gap / 2;
    const a2 = -Math.PI / 2 - (i + 1) * step + gap / 2;
    ctx.strokeStyle = done.has(i + 1) ? C.brass : C.line;   // نفس الأجزاء اللي اتقرت فعلاً
    ctx.beginPath();
    ctx.arc(cx, cy, r, a1, a2, true);
    ctx.stroke();
  }
}

/** بيرسم كارت ١٠٨٠×١٣٥٠ فيه الاسم والصورة والدعاء وكود QR، ويرجّع canvas */
export async function drawCard({ page, url, done = new Set() }) {
  await Promise.all([
    document.fonts.load('700 80px Amiri'), document.fonts.load('400 40px Amiri'),
    document.fonts.load('400 30px Alexandria'),
  ]).catch(() => {});
  const g = (m, f) => (page.gender === 'f' ? f : m);
  const W = 1080, H = 1350;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';

  ctx.fillStyle = C.stone;
  ctx.fillRect(0, 0, W, H);

  // الحلقة والصورة
  const cx = W / 2, cy = 330, R = 210;
  ringArcs(ctx, cx, cy, R, 13, done);
  const pr = R - 32;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, pr, 0, Math.PI * 2); ctx.closePath();
  ctx.fillStyle = C.basilSoft; ctx.fill();
  ctx.clip();
  if (page.photo) {
    try { const img = await loadImg(page.photo); ctx.drawImage(img, cx - pr, cy - pr, pr * 2, pr * 2); } catch {}
  } else {
    ctx.fillStyle = C.basilInk;
    ctx.font = '700 170px Amiri';
    ctx.textBaseline = 'middle';
    ctx.fillText([...page.initial || '؟'][0], cx, cy - 18);
  }
  ctx.restore();
  ctx.textBaseline = 'alphabetic';

  // الاسم
  ctx.fillStyle = C.ink;
  let size = 84;
  ctx.font = `700 ${size}px Amiri`;
  while (ctx.measureText(page.name).width > W - 140 && size > 48) { size -= 4; ctx.font = `700 ${size}px Amiri`; }
  ctx.fillText(page.name, cx, 690);
  ctx.fillStyle = C.brassInk;
  ctx.font = '400 46px Amiri';
  ctx.fillText(g('رحمه الله', 'رحمها الله'), cx, 760);

  // الدعاء: أول جملة من دعاء الصفحة، ولو طويلة نكتب دعاء قصير
  const def = g('اللَّهُمَّ اغْفِرْ لَهُ وَارْحَمْهُ', 'اللَّهُمَّ اغْفِرْ لَهَا وَارْحَمْهَا');
  const first = String(page.dua || '').split(/[،,.\n]/)[0].trim();
  let duaLine = first && first.length <= 48 ? first : def;
  ctx.fillStyle = C.basilInk;
  let ds = 42;
  ctx.font = `400 ${ds}px Amiri`;
  while (ctx.measureText(`«${duaLine}»`).width > W - 160 && ds > 30) { ds -= 2; ctx.font = `400 ${ds}px Amiri`; }
  if (ctx.measureText(`«${duaLine}»`).width > W - 160) duaLine = def;
  ctx.fillText(`«${duaLine}»`, cx, 828);

  // QR
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount();
  const box = 270, cell = Math.floor(box / (n + 4)), qs = cell * (n + 4);
  const qx = cx - qs / 2, qy = 872;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(qx - 10, qy - 10, qs + 20, qs + 20, 26) : ctx.rect(qx - 10, qy - 10, qs + 20, qs + 20);
  ctx.fill();
  ctx.fillStyle = C.ink;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (qr.isDark(r, c)) ctx.fillRect(qx + (c + 2) * cell, qy + (r + 2) * cell, cell, cell);
  }

  // الكلام تحت الكود
  ctx.fillStyle = C.ink;
  ctx.font = '400 38px Alexandria';
  const lines = balance(ctx, `امسح الكود وشاركنا في ختمة قرآن وتسبيح ودعاء ${g('له', 'لها')}`, W - 200);
  const ty = qy + qs + 72;
  lines.forEach((l, i) => ctx.fillText(l, cx, ty + i * 54));
  ctx.fillStyle = C.muted;
  ctx.font = '400 30px Alexandria';
  ctx.fillText('أثر · صدقة جارية', cx, Math.max(H - 44, ty + (lines.length - 1) * 54 + 70));
  return cv;
}

// ---------------------------------------------------------------------
//  التذكيرات
// ---------------------------------------------------------------------
const pad = (n) => String(n).padStart(2, '0');
const stamp = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;

function nextFriday() {
  const d = new Date();
  d.setHours(13, 0, 0, 0);
  const add = (5 - d.getDay() + 7) % 7 || (new Date() > d ? 7 : 0);
  d.setDate(d.getDate() + add);
  return d;
}
function nextAnniv(died) {
  const [y, m, dd] = died.split('-').map(Number);
  const now = new Date();
  let d = new Date(now.getFullYear(), m - 1, dd, 10, 0);
  if (d < now) d = new Date(now.getFullYear() + 1, m - 1, dd, 10, 0);
  return d;
}

/** kind: 'friday' أو 'yearly' */
export function reminder(kind, page, url) {
  const g = (m, f) => (page.gender === 'f' ? f : m);
  const start = kind === 'friday' ? nextFriday() : nextAnniv(page.died);
  const end = new Date(start.getTime() + 15 * 60000);
  const title = kind === 'friday' ? `ادعي لـ ${page.name}` : `الذكرى السنوية لـ ${page.name}`;
  const details = kind === 'friday'
    ? `يوم الجمعة: اقرا سورة الكهف، وادعي ${g('له', 'لها')} في ساعة الإجابة.\n${url}`
    : `ادعي ${g('له', 'لها')} وشارك في الختمة.\n${url}`;
  const rule = kind === 'friday' ? 'RRULE:FREQ=WEEKLY;BYDAY=FR' : 'RRULE:FREQ=YEARLY';
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Cairo';

  const google = 'https://calendar.google.com/calendar/render?action=TEMPLATE'
    + `&text=${encodeURIComponent(title)}&details=${encodeURIComponent(details)}`
    + `&dates=${stamp(start)}/${stamp(end)}&ctz=${encodeURIComponent(tz)}&recur=${encodeURIComponent(rule)}`;

  const icsText = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Athar//AR', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:${Date.now()}-${Math.random().toString(36).slice(2)}@athar`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART;TZID=${tz}:${stamp(start)}`, `DTEND;TZID=${tz}:${stamp(end)}`, rule,
    `SUMMARY:${title}`, `DESCRIPTION:${details.replace(/\n/g, '\\n')}`, `URL:${url}`,
    'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', `DESCRIPTION:${title}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  const ics = URL.createObjectURL(new Blob([icsText], { type: 'text/calendar;charset=utf-8' }));
  return { google, ics, icsText, when: start };
}

export const isApple = () => /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document || /iPhone|iPad|iPod/.test(navigator.userAgent);
export const dayName = (d) => new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }).format(d);
