{
'use strict';

/* ---------- storage: cloud db on claude.ai, local fallback elsewhere ---------- */
const LKEY = 'mojeavto.v1';
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
const COLS = ['cars', 'services', 'recs', 'docs', 'fuel', 'expenses'];
const DEF_SETTINGS = { warnKm: 1000, warnDays: 30, currency: 'EUR' };
/* валюта: sym — знак, pre — знак перед сумою */
const CURRENCIES = [
  { code: 'EUR', sym: '€', name: 'Євро', pre: true },
  { code: 'UAH', sym: '₴', name: 'Гривня', pre: false },
  { code: 'PLN', sym: 'zł', name: 'Злотий', pre: false },
  { code: 'USD', sym: '$', name: 'Долар США', pre: true },
  { code: 'GBP', sym: '£', name: 'Фунт стерлінгів', pre: true },
  { code: 'CZK', sym: 'Kč', name: 'Чеська крона', pre: false },
  { code: 'RON', sym: 'lei', name: 'Румунський лей', pre: false },
  { code: 'HUF', sym: 'Ft', name: 'Форинт', pre: false },
  { code: 'MDL', sym: 'L', name: 'Молдовський лей', pre: false },
  { code: 'GEL', sym: '₾', name: 'Ларі', pre: false },
  { code: 'TRY', sym: '₺', name: 'Турецька ліра', pre: true },
  { code: 'CHF', sym: 'CHF', name: 'Швейцарський франк', pre: false },
  { code: 'SEK', sym: 'kr', name: 'Шведська крона', pre: false },
  { code: 'NOK', sym: 'kr', name: 'Норвезька крона', pre: false },
  { code: 'DKK', sym: 'kr', name: 'Данська крона', pre: false },
  { code: 'AED', sym: 'AED', name: 'Дирхам ОАЕ', pre: false },
];
const cur = () => CURRENCIES.find(x => x.code === D.settings?.currency) || CURRENCIES[0];
const cs = () => cur().sym;
const fmtCur = (n, d = 2) => { const c = cur(), t = (+n).toLocaleString(LOC(), { minimumFractionDigits: d, maximumFractionDigits: d }); return c.pre ? c.sym + t : t + '\u00a0' + c.sym; };
let D = { cars: [], services: [], recs: [], docs: [], fuel: [], expenses: [], settings: { ...DEF_SETTINGS }, active: lsGet('mojeavto.active') };
let mode = 'loading', db = null;
const clean = o => JSON.parse(JSON.stringify(o));
const Local = {
  load() { try { const r = JSON.parse(lsGet(LKEY) || 'null'); if (r) { for (const c of COLS) D[c] = r[c] || []; D.settings = { ...DEF_SETTINGS, ...(r.settings || {}) }; } } catch (e) {} },
  save() { lsSet(LKEY, JSON.stringify({ cars: D.cars, services: D.services, recs: D.recs, docs: D.docs, fuel: D.fuel, expenses: D.expenses, settings: D.settings })); }
};
async function put(col, obj) {
  if (mode === 'local') { const a = D[col], i = a.findIndex(x => x.id === obj.id); if (i < 0) a.push(obj); else a[i] = obj; Local.save(); render(); return true; }
  const { id, ...body } = obj;
  try { await db.collection(col).doc(id).set(clean(body)); return true; } catch (e) { dbFail(e); return false; }
}
async function del(col, id) {
  if (mode === 'local') { D[col] = D[col].filter(x => x.id !== id); Local.save(); render(); return; }
  try { await db.collection(col).doc(id).delete(); } catch (e) { dbFail(e); }
}
/* ---------- спільні авто: адмін може все, учасник — лише свої записи (чужі тільки переглядає) ---------- */
const meId = () => window.CarlogCloud?.user?.()?.id || null;
const carRole = carId => window.CarlogCloud?.role?.(carId) || null;
const isAdmin = carId => carRole(carId) !== 'member';
const canEdit = r => !r || !r._by || !meId() || r._by === meId() || isAdmin(r.carId);
let roNext = false;
function roLock(el) {
  el.classList.add('ro');
  el.querySelectorAll('input,select,textarea').forEach(i => { i.disabled = true; });
  el.querySelectorAll('.actions .btn:not([data-x=cancel]):not(.ro-keep), [data-x=del], .att-add, .att-x, .rec-src button').forEach(b => { b.hidden = true; });
  const c = el.querySelector('.actions [data-x=cancel]'); if (c) c.textContent = 'Закрити';
  const a = el.querySelector('.actions'); if (a) a.insertAdjacentHTML('beforebegin', '<p class="muted small ro-note">Цей запис додав інший учасник — його можна лише переглядати.</p>');
}
async function putSettings() {
  if (mode === 'local') { Local.save(); return; }
  try { await db.doc('meta/settings').set(clean(D.settings)); } catch (e) { dbFail(e); }
}
function dbFail(e) {
  const c = e && e.code;
  toast(c === 'quota_exceeded' ? 'Базу заповнено — видали старі записи' : c === 'invalid_argument' ? 'Немає прав на зміни в цій базі' : 'Не вдалося зберегти, спробуй ще раз');
}
function startLocal() { mode = 'local'; Local.load(); render(); }
async function startDb() {
  const timer = setTimeout(() => { if (mode === 'loading') { mode = 'slow'; render(); } }, 10000);
  let api = null;
  try { api = window.claude && window.claude.use ? await window.claude.use('db') : null; } catch (e) { api = null; }
  if (!api) { clearTimeout(timer); return startLocal(); }
  db = api; const got = new Set();
  const done = () => { if (got.size === COLS.length + 1 && (mode === 'loading' || mode === 'slow')) { clearTimeout(timer); mode = 'db'; } render(); };
  for (const col of COLS) db.collection(col).onSnapshot(s => {
    D[col] = s.docs.map(d => ({ ...clean(d.data()), id: d.id })); if (!s.metadata.fromCache) got.add(col); done();
  }, () => { clearTimeout(timer); mode = 'error'; render(); });
  db.doc('meta/settings').onSnapshot(s => { D.settings = { ...DEF_SETTINGS, ...(s.exists ? clean(s.data()) : {}) }; if (!s.metadata.fromCache) got.add('settings'); done(); }, () => {});
}

/* ---------- helpers ---------- */
const $ = s => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
/* коли запис створено — з id (перші 8 символів = час); для однакових дат новіше йде вище */
const idT = x => { const m = /^[0-9a-z]{8}/.exec((x && x.id) || ''), t = m ? parseInt(m[0], 36) : 0; return t > 1.5e12 && t < 4e12 ? t : 0; };
const byDate = (a, b) => (b.date || '').localeCompare(a.date || '') || idT(b) - idT(a);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseD = s => { if (!s) return null; const [y, m, d] = String(s).split('-').map(Number); return y ? new Date(y, (m || 1) - 1, d || 1) : null; };
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const fmtD = s => { const d = parseD(s); return d ? `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}` : '—'; };
const daysTo = s => { const d = parseD(s); return d ? Math.round((d - today()) / 864e5) : null; };
const addMonths = (s, m) => { const d = parseD(s); const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + m); const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); d.setDate(Math.min(day, last)); return iso(d); };
// числа з форм: приймає і кому, і крапку (iPhone з українською клавіатурою ставить кому), пробіли ігнорує
const num = v => { if (v == null) return null; if (typeof v === 'string') { v = v.replace(/[\s\u00a0]/g, '').replace(',', '.'); if (v === '') return null; } return isNaN(+v) ? null : +v; };
const km = n => n == null ? '—' : String(Math.round(n)) + ' км';   // пробіг без розділювачів: 7540 км
const eur = n => n == null ? '' : fmtCur(n);
const norm = s => String(s ?? '').toLowerCase().replace(/\s+/g, ' ');

/* ---------- defaults ---------- */
const PLAN = () => [
  { id: 'oil', name: 'Масло + масляний фільтр', km: 5000, months: 12, kw: ['engine oil', 'oil filter', 'моторне масло', 'масляний фільтр', 'масло'] },
  { id: 'air', name: 'Повітряний фільтр', km: 10000, months: 12, kw: ['air filter', 'повітряний фільтр'] },
  { id: 'cabin', name: 'Фільтр салону', km: 10000, months: 12, kw: ['cabin filter', 'фільтр салону', 'салонний фільтр'] }
];
let view = 'home', query = '', yearF = 'all';
/* після зміни мови сторінка перезавантажується — повертаємось у «Різне» */
try { if (sessionStorage.getItem('mojeavto.afterLang')) { sessionStorage.removeItem('mojeavto.afterLang'); view = 'car'; } } catch (e) {}
const car = () => D.cars.find(c => c.id === D.active) || D.cars[0];
const setActive = id => { galOrder = null; D.active = id; lsSet('mojeavto.active', id); };
const svcs = c => D.services.filter(s => s.carId === c.id).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.km || 0) - (a.km || 0) || idT(b) - idT(a));
const curKm = c => { let m = null; for (const o of odoList(c)) if (o.km != null && (m == null || +o.km > m)) m = +o.km; return m; };
const lastOdo = c => [...(c.odo || [])].sort((a, b) => b.date.localeCompare(a.date))[0];
const carName = c => `${c.make || ''} ${c.model || ''}`.trim() || 'Авто';
function autoDone(c, items) { const out = new Set(); for (const p of c.plan) for (const i of items) { const n = norm(i.name + ' ' + i.code); if ((p.kw || []).some(k => k && n.includes(norm(k)))) out.add(p.id); } return [...out]; }

/* ---------- next works ---------- */
function planDue(c, p) {
  const last = svcs(c).find(s => (s.done || []).includes(p.id));
  if (!last) return { p, last: null, status: 'none' };
  const cur = curKm(c);
  const dueKm = p.km && last.km != null ? last.km + p.km : null;
  const dueDate = p.months ? addMonths(last.date, p.months) : null;
  const kLeft = dueKm != null && cur != null ? dueKm - cur : null;
  const dLeft = dueDate ? daysTo(dueDate) : null;
  const st = (kLeft != null && kLeft < 0) || (dLeft != null && dLeft < 0) ? 'bad'
    : (kLeft != null && kLeft <= D.settings.warnKm) || (dLeft != null && dLeft <= D.settings.warnDays) ? 'warn' : 'ok';
  return { p, last, dueKm, dueDate, kLeft, dLeft, status: st };
}
function leftText(r) {
  if (r.status === 'none') return 'Немає записів';
  const a = [];
  if (r.kLeft != null) a.push(r.kLeft < 0 ? `перепробіг ${km(-r.kLeft)}` : `ще ${km(r.kLeft)}`);
  if (r.dLeft != null && (r.dLeft < 0 || r.dLeft <= D.settings.warnDays || r.kLeft == null)) a.push(r.dLeft < 0 ? `прострочено ${-r.dLeft} дн.` : `${r.dLeft} дн.`);
  return a.join(' · ');
}

/* ---------- photo ---------- */
let assetsApi = null, sampleApi = null, sampleImages = false;
/* стандартне зображення авто, поки людина не додала своє фото */
const CAR_DEFAULT = 'car-default.jpg', CAR_THUMB = 'car-thumb.jpg';
/* старий (класичний) вигляд картки — лише для авто власника (Passat B6); решта — фото плиткою */
const CLASSIC_VIN = ['WVWZZZ3CZ8P085591'];
const CAR_SVG = `<svg class="car-art" viewBox="0 0 400 150" aria-hidden="true">
  <defs><linearGradient id="cb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a4447"/><stop offset=".55" stop-color="#14191b"/><stop offset="1" stop-color="#07090a"/></linearGradient>
  <linearGradient id="cg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fc4c8"/><stop offset="1" stop-color="#3d5d61"/></linearGradient></defs>
  <ellipse cx="200" cy="134" rx="178" ry="9" fill="rgba(0,0,0,.28)"/>
  <path d="M22 104c0-14 8-22 24-25l58-10c18-4 30-22 48-30 16-7 40-9 70-9 34 0 58 4 76 14l40 22c26 3 40 9 44 18 3 6 4 13 3 20H22z" fill="url(#cb)"/>
  <path d="M138 66c16-16 30-25 50-27 22-2 46-1 62 2 14 3 26 11 40 25z" fill="url(#cg)"/>
  <path d="M214 38v28" stroke="#0b0f10" stroke-width="5"/>
  <path d="M34 92h332" stroke="rgba(255,255,255,.12)" stroke-width="2"/>
  <path d="M360 96h16" stroke="#e9eef0" stroke-width="5" stroke-linecap="round"/><path d="M24 96h12" stroke="#c0392b" stroke-width="5" stroke-linecap="round"/>
  ${[100, 304].map(x => `<circle cx="${x}" cy="114" r="25" fill="#0a0c0d"/><circle cx="${x}" cy="114" r="15" fill="#aeb6b9"/><circle cx="${x}" cy="114" r="5" fill="#4b5356"/>`).join('')}
</svg>`;
function addGallery() {
  const inp = fileInput(); inp.accept = 'image/*'; inp.multiple = true;
  inp.onchange = async () => { const files = [...inp.files]; if (!files.length) return; const added = [];
    for (const f of files) { try { toast(`Завантажую ${added.length + 1} з ${files.length}…`); const r = await assetsApi.upload(await shrink(f, 1800));
        added.push({ id: r.id, name: f.name.replace(/\.[^.]+$/, ''), date: iso(today()) }); } catch (e) { toast('Не вдалося: ' + f.name); } }
    if (added.length) { const c = car(); if (await put('cars', { ...c, gallery: [...(c.gallery || []), ...added] })) toast(`Додано фото: ${added.length}`); } };
  inp.click();
}
async function pickPhoto() {
  const inp = fileInput(); inp.accept = 'image/*';
  inp.onchange = async () => { const f = inp.files[0]; if (!f) return;
    try { toast('Завантажую фото…'); const blob = await shrink(f); const [r, bg] = await Promise.all([assetsApi.upload(blob), edgeColor(blob)]);
      const c = car(); if (await put('cars', { ...c, photoId: r.id, heroBg: bg ? bg.hex : null, heroDark: bg ? bg.dark : false, heroFit: null })) toast(bg ? 'Фото додано, фон підібрано під нього' : 'Фото додано'); }
    catch (e) { toast('Не вдалося завантажити фото'); } };
  inp.click();
}
/* Колір фону фото: якщо краї однотонні (студійне фото), повертає цей колір для картки */
function edgeColor(blob) { return new Promise(res => { const img = new Image(), u = URL.createObjectURL(blob);
  img.onload = () => { try { const W = 120, H = Math.max(1, Math.round(img.height * W / img.width)), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const x = cv.getContext('2d'); x.drawImage(img, 0, 0, W, H); const d = x.getImageData(0, 0, W, H).data, px = [];
    const at = (i, j) => { const o = (j * W + i) * 4; px.push([d[o], d[o + 1], d[o + 2]]); };
    for (let i = 0; i < W; i++) { at(i, 0); at(i, 1); at(i, 2); }
    for (let j = 0; j < Math.round(H * .6); j++) { at(0, j); at(1, j); at(W - 1, j); at(W - 2, j); }
    const m = [0, 1, 2].map(k => px.reduce((a, p) => a + p[k], 0) / px.length);
    const sd = Math.sqrt(px.reduce((a, p) => a + (p[0] - m[0]) ** 2 + (p[1] - m[1]) ** 2 + (p[2] - m[2]) ** 2, 0) / px.length);
    URL.revokeObjectURL(u); if (sd > 28) return res(null);
    const hex = '#' + m.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
    res({ hex, dark: (0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]) < 140 }); } catch (e) { res(null); } };
  img.onerror = () => { URL.revokeObjectURL(u); res(null); }; img.src = u; }); }
/* iOS Safari інколи «губить» input, не доданий у DOM, і onchange не спрацьовує з першого разу */
function fileInput() { document.querySelectorAll('input.tmp-file').forEach(x => x.remove());
  const inp = document.createElement('input'); inp.type = 'file'; inp.className = 'tmp-file'; inp.style.cssText = 'position:fixed;left:-9999px;width:1px;height:1px;opacity:0';
  document.body.append(inp); return inp; }
/* щойно завантажений файл інколи віддається не одразу — кілька повторів картинок з /_blob/ */
document.addEventListener('error', e => { const im = e.target; if (!(im instanceof HTMLImageElement) || !/_blob\//.test(im.getAttribute('src') || '')) return;
  const n = +(im.dataset.retry || 0); if (n >= 4) return; im.dataset.retry = n + 1;
  setTimeout(() => { const src = im.getAttribute('src').replace(/[?#].*$/, ''); im.src = src + '?r=' + (n + 1); }, 600 * (n + 1)); }, true);
function shrink(file, max = 1600) { return new Promise((res) => { const img = new Image(); const u = URL.createObjectURL(file);
  img.onerror = () => { URL.revokeObjectURL(u); res(file); };
  img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)); const cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(u); cv.toBlob(b => res(b || file), 'image/jpeg', .86); };
  img.onerror = () => { URL.revokeObjectURL(u); res(file); }; img.src = u; }); }

/* ---------- attachments ---------- */
const PDF_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2.5H6.5a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8z"/><path d="M14 2.5V8h5.5"/><text x="12" y="17.6" text-anchor="middle" font-size="6.6" font-weight="800" letter-spacing="-.2" font-family="system-ui,sans-serif" fill="currentColor" stroke="none">PDF</text></svg>';
const IMG_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="M4 17l5-4.5 4 3.5 3-2.5 4.5 3.5"/></svg>';
const FILE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>';
/* назви файлів: «image», «IMG_1234», «Знімок екрана…» тощо — показуємо як «Чек», «Чек 1», «Чек 2»…; свої назви лишаються */
const GENERIC_FN = /^(image|img|photo|pic|picture|scan|file|файл|фото|document|doc|screenshot|screen ?shot|знімок|снимок|pxl|dsc|dcim|whatsapp|telegram)(?![a-zа-яіїєґ])|^[\d\s_.\-()]*$/i;
const FBASE = { 'Документ': 'Документи', 'Квитанція': 'Квитанції', 'Чек': 'Чеки', 'Фото штрафу': 'Фото штрафу', 'Скан': 'Скани', 'Накладна': 'Накладні', 'Фото': 'Фото', 'Файл': 'Файли' };
const baseOf = label => /^документ/i.test(label || '') ? 'Документ' : /квитанц/i.test(label || '') ? 'Квитанція' : /чек/i.test(label || '') ? 'Чек' : /штраф/i.test(label || '') ? 'Фото штрафу' : /скан/i.test(label || '') ? 'Скан' : /накладн/i.test(label || '') ? 'Накладна' : /фото/i.test(label || '') ? 'Фото' : 'Файл';
function fileNames(files, base = 'Файл') {
  // імена файлів з телефона нічого не кажуть — завжди «Чек», «Чек 1», «Чек 2»…
  const gen = files.map(() => true), n = files.length; let k = 0;
  const b = window.tr ? window.tr(base) : base; return files.map((f, i) => gen[i] ? b + (n > 1 ? ' ' + (++k) : '') : f.name);
}
/* рядок «Чек / Чеки» у списку даних запису — однаково всюди */
const filesRow = (files, base, empty) => (files || []).length ? `<dt>${esc(files.length > 1 ? (FBASE[base] || base) : base)}</dt><dd class="dd-files">${fileLinks(files, base, false)}</dd>` : empty ? `<dt>${esc(base)}</dt><dd><span class="muted">—</span></dd>` : '';
function fileLinks(files, base = 'Файл', head = true) {
  if (!files || !files.length) return '';
  const names = fileNames(files, base), h = files.length > 1 ? (FBASE[base] || base) : base;
  return `<div class="files-sec">${head ? `<div class="files-h">${esc(h)}</div>` : ''}<div class="files ftiles">${files.map((f, i) => `<button type="button" class="file ftile" data-file="${esc(f.id)}" data-ftype="${esc(f.type || '')}" data-fname="${esc(names[i])}">${/pdf/i.test(f.type || '') || /\.pdf$/i.test(f.name || '') ? `<span class="ft-ic">${PDF_ICON}</span><span class="ft-t"><b>${esc(names[i])}</b><small>PDF</small></span>` : `<span class="ft-ic">${IMG_ICON}</span><span class="ft-t"><b>${esc(names[i])}</b><small>${esc(window.tr ? window.tr('Фото') : 'Фото')}</small></span>`}</button>`).join('')}</div></div>`;
}
function filesField(files, label, btn) {   // btn — свій текст кнопки замість заголовка поля
  if (!assetsApi && !(files || []).length) return '';
  return `<fieldset data-base="${esc(baseOf(label))}">${btn ? '' : `<legend>${label}</legend>`}<div class="att-list"></div>${assetsApi ? `<button type="button" class="att-add" data-x="att-add">${btn || '+ Прикріпити фото або PDF'}</button>` : ''}</fieldset>`;
}
function mountFiles(el, files) {
  const list = el.querySelector('.att-list'); if (!list) return;
  const base = list.closest('fieldset')?.dataset.base || 'Файл';
  const draw = () => { const nm = fileNames(files, base); list.innerHTML = files.map((f, i) => `<div class="att"><button type="button" class="file" data-file="${esc(f.id)}" data-ftype="${esc(f.type || '')}" data-fname="${esc(nm[i])}" data-att="${i}">${FILE_ICON}<span>${esc(nm[i])}</span></button></div>`).join(''); };
  draw();
  list._att = { files, draw };
  const add = el.querySelector('[data-x=att-add]'); if (!add) return;
  add.onclick = () => { const inp = fileInput(); inp.accept = 'image/*,application/pdf'; inp.multiple = true;
    inp.onchange = async () => {
      const picked = [...inp.files], lbl = add.textContent; let bad = 0;   // копія списку: на iOS FileList інколи «зникає» під час завантаження
      add.disabled = true;
      for (let i = 0; i < picked.length; i++) { const f = picked[i];
        add.textContent = picked.length > 1 ? `Завантажую ${i + 1} з ${picked.length}…` : 'Завантажую…';
        let ok = false;
        for (let t = 0; t < 2 && !ok; t++) { try {   // один повтор, якщо мережа смикнулась
          const blob = /^image\//.test(f.type) || /\.(heic|heif|jpe?g|png|webp)$/i.test(f.name) ? await shrink(f, 2200) : f; const r = await assetsApi.upload(blob);
          files.push({ id: r.id, name: f.name.replace(/\.[^.]+$/, '') || 'Файл', type: r.contentType || blob.type || f.type }); draw(); ok = true;
        } catch (e) { if (t) bad++; else await new Promise(r => setTimeout(r, 700)); } }
      }
      add.disabled = false; add.textContent = lbl;
      if (bad) toast(bad === 1 ? 'Один файл не завантажився — спробуй ще раз' : `${bad} файли не завантажились — спробуй ще раз`);
    };
    inp.click(); };
}

/* ---------- in-page file viewer ---------- */
const PDFJS = (window.PDFJS_BASE || 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/');
let pdfReady = null;
function loadScript(src) { return new Promise((ok, bad) => { const sc = document.createElement('script'); sc.src = src; sc.onload = ok; sc.onerror = bad; document.head.append(sc); }); }
function loadPdfJs() { return pdfReady ||= loadScript(PDFJS + 'pdf.min.js').then(() => loadScript(PDFJS + 'pdf.worker.min.js')); }
const TRASH_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>';
async function openViewer(id, type, name, onDelete) {
  const v = $('#viewer'); const url = '_blob/' + encodeURIComponent(id);
  v.innerHTML = `<div class="vbar"><b></b><span class="sp"></span>${onDelete ? `<button type="button" class="vtrash" aria-label="Видалити файл">${TRASH_SVG}</button>` : ''}<button type="button" class="vclose" aria-label="Закрити"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div><div class="vbody"><div class="spin"></div></div>`;
  v.querySelector('.vbar b').textContent = name || 'Файл';
  v.hidden = false; document.body.classList.add('lock');
  v.querySelector('.vclose').onclick = closeViewer;
  if (onDelete) v.querySelector('.vtrash').onclick = () => confirmBox(v, 'Видалити цей файл?', () => { onDelete(); closeViewer(); });
  const body = v.querySelector('.vbody');
  const isPdf = /pdf/i.test(type || '') || /\.pdf$/i.test(name || '');
  if (!isPdf) {
    const img = new Image(); img.alt = name || ''; img.className = 'vimg';
    img.onload = () => { body.innerHTML = ''; body.append(img); };
    img.onerror = () => { body.innerHTML = '<p class="empty">Не вдалося відкрити файл.</p>'; };
    img.onclick = () => img.classList.toggle('zoom');
    img.src = url; return;
  }
  try {
    await loadPdfJs();
    const buf = await (await fetch(url)).arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
    body.innerHTML = '';
    const w = Math.min(body.clientWidth - 16, 1000), dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p); const vp0 = page.getViewport({ scale: 1 }); const vp = page.getViewport({ scale: w / vp0.width * dpr });
      const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height; cv.style.width = w + 'px'; cv.className = 'vpage';
      body.append(cv); await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
    }
  } catch (e) { body.innerHTML = '<p class="empty">Не вдалося показати PDF.</p>'; }
}
async function pdfToImages(file, maxPages = 3) {
  await loadPdfJs(); const pdf = await window.pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise; const out = [];
  for (let p = 1; p <= Math.min(pdf.numPages, maxPages); p++) {
    const page = await pdf.getPage(p), vp0 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: 1600 / Math.max(vp0.width, vp0.height) });
    const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height; await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
    out.push(await new Promise(r => cv.toBlob(r, 'image/jpeg', .88)));
  }
  return out.filter(Boolean);
}
function closeViewer() { gal = null; const v = $('#viewer'); v.hidden = true; v.innerHTML = ''; if ($('#modal').hidden) document.body.classList.remove('lock'); }
document.addEventListener('click', e => { const b = e.target.closest('[data-file]'); if (!b) return; e.preventDefault(); e.stopPropagation(); if (b.dataset.gal) return openGallery(b.dataset.file);
  const host = b.dataset.att != null && b.closest('.att-list'), att = host && host._att;
  openViewer(b.dataset.file, b.dataset.ftype, b.dataset.fname, att ? () => { const i = att.files.findIndex(f => f.id === b.dataset.file); if (i > -1) att.files.splice(i, 1); att.draw(); } : null); }, true);
let gal = null, galOrder = null, odoShowAll = false;
/* Збільшення фото всередині переглядача (а не всієї сторінки):
   два пальці — масштаб, один палець — перетягування збільшеного фото або гортання (свайп) незбільшеного,
   подвійний тап / клік мишею — збільшити ×2,5 у точці або повернути як було. */
function zoomable(stage, img, onSwipe) {
  let s = 1, tx = 0, ty = 0, anim = false; const pts = new Map(); let start = null, lastTap = 0, moved = false;
  const apply = () => { img.style.transition = anim ? 'transform .2s ease' : 'none'; img.style.transform = `translate(${tx}px,${ty}px) scale(${s})`; };
  const clamp = () => { if (s <= 1) { s = 1; tx = 0; ty = 0; return; } s = Math.min(s, 5);
    const r = stage.getBoundingClientRect(), w = img.offsetWidth * s, h = img.offsetHeight * s;
    const mx = Math.max(0, (w - r.width) / 2), my = Math.max(0, (h - r.height) / 2); tx = Math.max(-mx, Math.min(mx, tx)); ty = Math.max(-my, Math.min(my, ty)); };
  const rel = (x, y) => { const r = stage.getBoundingClientRect(); return { x: x - r.left - r.width / 2, y: y - r.top - r.height / 2 }; };
  const zoomAt = (p, ns) => { const qx = (p.x - tx) / s, qy = (p.y - ty) / s; s = ns; tx = p.x - s * qx; ty = p.y - s * qy; };
  const toggle = (cx, cy) => { anim = true; if (s > 1) { s = 1; tx = 0; ty = 0; } else { zoomAt(rel(cx, cy), 2.5); clamp(); } apply(); };
  stage.style.touchAction = 'none';
  stage.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; stage.setPointerCapture?.(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = false; anim = false;
    if (pts.size === 1) start = { x: e.clientX, y: e.clientY, tx, ty };
    if (pts.size === 2) { const [a, b] = [...pts.values()]; start = { d: Math.hypot(a.x - b.x, a.y - b.y), s, tx, ty, m: rel((a.x + b.x) / 2, (a.y + b.y) / 2) }; } });
  stage.addEventListener('pointermove', e => { if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && start?.d) { const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), m = rel((a.x + b.x) / 2, (a.y + b.y) / 2);
      s = start.s; tx = start.tx; ty = start.ty; zoomAt(start.m, Math.max(1, Math.min(5, start.s * d / start.d))); tx += m.x - start.m.x; ty += m.y - start.m.y; moved = true; clamp(); apply(); }
    else if (pts.size === 1 && start && !start.d) { const dx = e.clientX - start.x, dy = e.clientY - start.y; if (Math.hypot(dx, dy) > 6) moved = true;
      if (s > 1) { tx = start.tx + dx; ty = start.ty + dy; clamp(); apply(); } } });
  const end = e => { if (!pts.has(e.pointerId)) return; const was = pts.size; pts.delete(e.pointerId);
    if (was === 1 && start && !start.d) { const dx = e.clientX - start.x;
      if (s <= 1 && Math.abs(dx) > 50 && moved) onSwipe?.(dx < 0 ? 1 : -1);
      else if (!moved && e.type === 'pointerup') { const now = Date.now();
        if (e.pointerType === 'mouse' || now - lastTap < 300) { toggle(e.clientX, e.clientY); lastTap = 0; } else lastTap = now; } }
    if (pts.size === 1) { const [p] = [...pts.values()]; start = { x: p.x, y: p.y, tx, ty }; moved = true; } else if (!pts.size) start = null; };
  stage.addEventListener('pointerup', end); stage.addEventListener('pointercancel', end);
  stage.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); anim = false; zoomAt(rel(e.clientX, e.clientY), Math.max(1, Math.min(5, s * (1 - e.deltaY * .01)))); clamp(); apply(); }, { passive: false });
  return { reset() { s = 1; tx = 0; ty = 0; anim = false; apply(); } };
}
function openGallery(id) {
  const list = [...(car().gallery || [])]; if (!list.length) return;
  gal = { list, i: Math.max(0, list.findIndex(g => g.id === id)) };
  const v = $('#viewer');
  v.innerHTML = `<div class="vbar"><b></b><span class="vcount"></span><button type="button" class="vclose" aria-label="Закрити"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
    <div class="vbody vgal"><img class="vimg" alt=""><button type="button" class="vdel" aria-label="Видалити це фото"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg></button><button type="button" class="varrow prev" aria-label="Попереднє фото">‹</button><button type="button" class="varrow next" aria-label="Наступне фото">›</button></div>
`;
  v.hidden = false; document.body.classList.add('lock');
  v.querySelector('.vclose').onclick = closeViewer;
  v.querySelector('.prev').onclick = () => galStep(-1);
  v.querySelector('.next').onclick = () => galStep(1);
  const img = v.querySelector('.vimg'), body = v.querySelector('.vgal');
  gal.zoom = zoomable(body, img, d => galStep(d));
  v.querySelector('.vdel').onclick = () => { const gid = gal.list[gal.i].id;
    confirmBox($('#viewer'), 'Видалити це фото з галереї?', async () => { const cc = car(); const rest = (cc.gallery || []).filter(g => g.id !== gid);
      await put('cars', { ...cc, gallery: rest }); toast('Фото видалено');
      if (!rest.length) return closeViewer(); gal.list = gal.list.filter(g => g.id !== gid); gal.i = Math.min(gal.i, gal.list.length - 1); galShow(); }); };
  galShow();
}
function galStep(d) { if (!gal) return; const n = gal.list.length; gal.i = (gal.i + d + n) % n; galShow(); }
function galShow() {
  const v = $('#viewer'), g = gal.list[gal.i], n = gal.list.length, img = v.querySelector('.vimg');
  gal.zoom?.reset(); img.src = '_blob/' + encodeURIComponent(g.id); img.alt = g.name || 'Фото авто';
  v.querySelector('.vbar b').textContent = g.name || 'Фото';
  v.querySelector('.vcount').textContent = n > 1 ? `${gal.i + 1} / ${n}` : '';
  v.querySelectorAll('.varrow').forEach(b => b.hidden = n < 2);
  const pre = gal.list[(gal.i + 1) % n]; if (pre) new Image().src = '_blob/' + encodeURIComponent(pre.id);
}

/* ---------- views ---------- */
function odoDigits(n) {
  const s = String(Math.round(n || 0)).padStart(6, '0'); let lead = true;
  return s.split('').map(d => { if (d !== '0') lead = false; return `<span class="dg${lead ? ' lead' : ''}">${d}</span>`; }).join('');
}
function viewHome() {
  const c = car(), cur = curKm(c), lo = lastOdo(c);
  const lastSvc = svcs(c)[0];
  const srcSvc = svcs(c).find(s => s.km === cur), srcFuel = D.fuel.find(f => f.carId === c.id && f.km === cur); const asOf = odoList(c).filter(o => o.km != null && +o.km === cur).map(o => o.date).filter(Boolean).sort().pop(); const odoNote = asOf ? `Пробіг станом на ${fmtD(asOf)}` : '';
  const rows = c.plan.map(p => planDue(c, p)).sort((a, b) => ({ bad: 0, warn: 1, ok: 2, none: 3 }[a.status] - { bad: 0, warn: 1, ok: 2, none: 3 }[b.status]) || ((a.kLeft ?? 1e9) - (b.kLeft ?? 1e9)));
  const open = D.recs.filter(r => r.carId === c.id && !r.done), closed = D.recs.filter(r => r.carId === c.id && r.done);
  return `
  <section class="card hero${c.photoId ? ' has-photo' : ' has-photo def-photo custom dark'}${c.heroBg ? ' custom' : ''}${c.heroBg && c.heroDark ? ' dark' : ''}${c.photoId && !c.heroBg ? ' blur' : ''}${c.heroFit === 'cover' ? ' fit-cover' : ''}${c.photoId && c.heroBg && CLASSIC_VIN.includes(c.vin) ? ' classic' : ''}"${c.heroBg && /^#[0-9a-f]{6}$/i.test(c.heroBg) ? ` style="--hero-bg:${c.heroBg}"` : c.photoId ? ` style="--hero-img:url('_blob/${encodeURIComponent(c.photoId)}')"` : ' style="--hero-bg:#151d28"'}>
    <div class="hero-pic">${c.photoId ? `<img src="_blob/${encodeURIComponent(c.photoId)}" alt="${esc(carName(c))}">` : `<picture><source media="(min-width:1000px) and (max-width:1199px)" srcset="car-default-43.jpg"><img src="${CAR_DEFAULT}" alt=""></picture>`}
      ${(c.gallery || []).length || assetsApi ? `<button class="gal-btn" data-act="gal-open" aria-label="Галерея"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="8.5" cy="10" r="1.8"/><path d="M21 16l-5-5-8 8"/></svg>${(c.gallery || []).length ? `<span>${c.gallery.length}</span>` : ''}</button>` : ''}</div>
    <div class="car-name">${esc(carName(c))}</div>
    <div class="car-sub">${[c.year, engineStr(c), c.plate].filter(Boolean).map(esc).join(' · ')}</div>
    ${c.vin ? `<button class="vin" data-act="copy-vin" aria-label="Скопіювати VIN"><span>VIN</span><b>${esc(c.vin)}</b><svg class="vin-ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg></button>` : ''}
    <div class="odo" aria-label="Пробіг ${esc(km(cur || 0))}">${odoDigits(cur)}</div>
    <div class="hero-foot${odoNote ? '' : ' no-note'}">${odoNote ? `<small>${esc(odoNote)}</small>` : ''}<button class="btn" data-act="odo">Оновити пробіг</button></div>
  </section>
  ${costCard(c)}
  <div class="row-head"><h2 class="h-pic">${hIc('tax', TL_IC.tax)}Документи</h2><button class="link" data-act="doc-new">+ Документ</button></div>
  ${!docGroups(c).length ? hint('Додай страховку, MOT чи Road tax — тут буде видно, скільки днів лишилось до кінця терміну.', 'docs') : `<div class="tiles">${docGroups(c).map(t => { const d = t.all[0], st = docStatus(d), dl = d ? daysTo(d.to) : null;
    return `<button class="tile s-${st}" data-act="go-docs" data-id="${esc(t.key)}"><b>${esc(t.name)}</b><span class="big${d && dl < 0 ? ' txt' : ''}">${!d ? 'Додати' : dl < 0 ? 'Прострочено' : dl + '<small> дн.</small>'}</span><small class="nw">${d ? 'до&nbsp;' + fmtD(d.to) : '&nbsp;'}</small></button>`; }).join('')}</div>`}
  ${timeline(c)}
  ${totalsBlock(c)}
  ${kmBlock(c)}
`;
}
const PLAN_PHRASE = { oil: 'масло й масляний фільтр', air: 'повітряний фільтр', cabin: 'фільтр салону' };
const hint = (t, art) => `<section class="card next hint">${art ? `<img class="hint-art" src="empty-${art}.webp" alt="" aria-hidden="true">` : ''}<p class="muted">${t}</p></section>`;
function nextInfo(c) {
  const rs = c.plan.map(p => planDue(c, p)).filter(r => r.status !== 'none' && r.kLeft != null);
  if (!rs.length) return null;
  const realMin = Math.min(...rs.map(r => r.kLeft));
  const batch = rs.filter(r => r.kLeft <= realMin + 1000);
  return { minLeft: realMin, batch, dueKm: Math.min(...batch.map(r => r.dueKm)), dueDate: batch.map(r => r.dueDate).filter(Boolean).sort()[0] };
}
/* Нагадування: коли до планового ТО ≤ 500 км — раз на день показує, що треба зробити */
let remindShown = false;
function maybeRemind(c) {
  if (remindShown || !c || !$('#modal').hidden) return;
  const n = nextInfo(c); if (!n || n.minLeft > 500) return;
  const key = 'mojeavto.remind.' + c.id + '.' + n.dueKm, today = iso(new Date());
  try { if (localStorage.getItem(key) === today) return; } catch (e) {}
  remindShown = true;
  const over = n.minLeft < 0;
  sheet(`<div class="remind"><span class="toast-ic${over ? ' bad' : ''}" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M14.7 6.3a4 4 0 0 0-5.3 5.3L4 17l3 3 5.4-5.4a4 4 0 0 0 5.3-5.3l-2.5 2.5-2.5-.5-.5-2.5z"/></svg></span>
    <h3>${over ? 'Планове ТО прострочено' : 'Скоро планове ТО'}</h3>
    <p class="muted">${over ? `Уже на ${esc(km(-n.minLeft))} більше` : `Залишилось ${esc(km(n.minLeft))}`} · ${esc(carName(c))} · на ${esc(km(n.dueKm))}</p></div>
    <p class="kind-l" style="margin:14px 0 6px">Що треба зробити</p>
    <div class="tl card remind-list">${n.batch.map(x => `<div class="tl-row rec-line"><span class="tl-ic tl-svc"><svg viewBox="0 0 24 24" aria-hidden="true">${PLAN_IC[x.p.id] || PLAN_IC._}</svg></span><span class="tl-main"><b>${esc(x.p.name)}</b><small>${x.kLeft < 0 ? 'прострочено на ' + esc(km(-x.kLeft)) : 'через ' + esc(km(x.kLeft))}</small></span></div>`).join('')}</div>
    <div class="actions"><button type="button" class="btn ghost" id="rmLater">Нагадати завтра</button><span class="sp"></span><button type="button" class="btn" id="rmSvc">Записати ТО</button></div>`, el => {
    const snooze = () => { try { localStorage.setItem(key, today); } catch (e) {} };
    el.querySelector('#rmLater').onclick = () => { snooze(); close(); };
    el.querySelector('#rmSvc').onclick = () => { snooze(); close(); go('history'); svcSheet(); };
  });
}
function nextService(c, link) {
  const head = `<div class="row-head"><h2 class="h-pic">${hIc('svc', TL_IC.svc)}Наступне ТО</h2><button class="link" data-act="svc-new">+ Записати ТО</button></div>`;
  const rs = c.plan.map(p => planDue(c, p)).filter(r => r.status !== 'none' && r.kLeft != null);
  if (!rs.length) return head + hint('Додай перше ТО, щоб порахувати наступне.', 'next');
  const realMin = Math.min(...rs.map(r => r.kLeft));
  const batch = rs.filter(r => r.kLeft <= realMin + 1000);
  const minLeft = realMin;
  const dueKm = Math.min(...batch.map(r => r.dueKm));
  const dueDate = batch.map(r => r.dueDate).filter(Boolean).sort()[0];
  const st = minLeft <= 500 ? 'bad' : minLeft <= 1000 ? 'warn' : 'ok';
  const names = batch.map(r => PLAN_PHRASE[r.p.id] || r.p.name.toLowerCase());
  const ids = batch.map(r => r.p.id);
  const what = ['oil', 'air', 'cabin'].every(i => ids.includes(i)) && ids.length === 3 ? 'масло та всі фільтри: масляний, повітряний і салонний'
    : names.length > 1 ? names.slice(0, -1).join(', ') + ' та ' + names[names.length - 1] : names[0];
  return head + `<section class="card next s-${st}${link ? ' link-card' : ''}"${link ? ' data-act="go-service" role="button" tabindex="0"' : ''}>
    <small>${minLeft < 0 ? 'Прострочено на' : 'Через'}</small>
    <div class="next-big">${esc(km(Math.abs(minLeft)))}</div>
    <small>на ${esc(km(dueKm))}${dueDate ? ' або до ' + fmtD(dueDate) : ''}</small>
    <p class="next-note"><b>Примітка:</b> замінити ${esc(what)}</p>
  </section>`;
}
/* ---------- timeline ---------- */
/* іконка в плашці перед заголовком розділу */
const hIc = (cls, svg) => `<span class="tl-ic tl-${cls} h-ic"><svg viewBox="0 0 24 24" aria-hidden="true">${svg}</svg></span>`;
const HI = {"NOTE": '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M16 2c.225 0 1.039-.022 1.407.027C18.931 2.233 19.95 3.498 20 5v14c-.018.538-.136 1.046-.41 1.514c-.547.935-1.524 1.45-2.59 1.486H6a2 2 0 0 1-.632-.102C4.535 21.622 4.034 20.856 4 20V4c.046-1.146.854-1.954 2-2h4v9.793c.028.358.379.622.726.447l.128-.094l1.792-1.792a.52.52 0 0 1 .431-.141c.12.019.185.063.277.141l1.792 1.792c.342.293.819.096.854-.353Z"/></g>', "CLOCK": '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M12.746 2.027a10 10 0 0 1 4.699 1.584c5.563 3.618 6.124 11.579 1.116 15.936a10 10 0 0 1-2.998 1.8a10.1 10.1 0 0 1-4.309.626a10 10 0 0 1-4.699-1.584C.992 16.771.431 8.81 5.439 4.453a10 10 0 0 1 2.998-1.8a10.1 10.1 0 0 1 4.309-.626M13 11.586V7c-.036-.63-.584-1.124-1.229-.974c-.466.109-.745.514-.771.974v5c.01.201.055.385.168.555l.125.152l3 3c.41.359 1.009.405 1.414 0s.359-1.004 0-1.414Z"/></g>', "WALLET": '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M19 6c1.167.094 1.951.795 2 2v10c-.022.535-.202 1.03-.586 1.414s-.879.564-1.414.586H5c-.641-.026-1.229-.293-1.614-.819C3.129 18.83 3.017 18.43 3 18V8a2.5 2.5 0 0 1 .911-1.798c.27-.223.571-.367.902-.475l11-3.142c1.34-.334 2.712.357 3.094 1.723C19.058 4.847 19 5.459 19 6m-3.77 5.524a1.515 1.515 0 0 0-1.206 1.745a1.515 1.515 0 0 0 1.746 1.207a1.516 1.516 0 0 0 1.206-1.746a1.516 1.516 0 0 0-1.746-1.206M11.14 6H17V4.988c-.028-.343-.301-.548-.638-.48Z"/></g>', "ROUTE": '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M18.407 16.027a3 3 0 0 1 1.714.852c2.018 2.017.295 5.475-2.528 5.094a3 3 0 0 1-1.714-.852c-2.018-2.017-.295-5.475 2.528-5.094M15.99 4.026c4.064.44 5.463 5.691 2.168 8.106c-.782.573-1.696.842-2.658.868h-7c-1.095.04-2.072.705-2.394 1.778a2.52 2.52 0 0 0 .126 1.776c.418.897 1.297 1.41 2.268 1.446H13c.544.031 1 .431 1 1s-.456.969-1 1H8.5c-.804-.022-1.573-.205-2.271-.614c-3.13-1.833-2.891-6.487.412-7.985c.592-.269 1.213-.384 1.859-.401h7c.971-.036 1.85-.549 2.268-1.446a2.52 2.52 0 0 0 .126-1.776C17.572 6.705 16.595 6.04 15.5 6H11a1 1 0 0 1-.44-.102c-.732-.358-.732-1.438 0-1.796A1 1 0 0 1 11 4h4.5ZM6.407 2.027a3 3 0 0 1 1.714.852c2.018 2.017.295 5.475-2.528 5.094a3 3 0 0 1-1.714-.852c-2.018-2.017-.295-5.475 2.528-5.094"/></g>', "CLIP": '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M17 3c.093 0 .998-.027 1.324.026c.984.16 1.637 1.005 1.676 1.974v11c-.022.947-.215 1.859-.645 2.709C18.313 20.767 16.28 21.946 14 22H6c-1.146-.046-1.954-.854-2-2V5c.039-.969.692-1.814 1.676-1.974C6.002 2.973 6.907 3 7 3c0 .093-.027.998.026 1.324C7.186 5.308 8.031 5.961 9 6h6c.969-.039 1.814-.692 1.974-1.676C17.027 3.998 17 3.093 17 3M9 14c-1.039.06-1.407 1.425-.44 1.898A1 1 0 0 0 9 16h3c.46-.026.865-.305.974-.771c.15-.645-.344-1.193-.974-1.229Zm0-4c-1.039.06-1.407 1.425-.44 1.898A1 1 0 0 0 9 12h6c.46-.026.865-.305.974-.771c.15-.645-.344-1.193-.974-1.229Zm5.229-7.974c.895.209 1.035 1.47.211 1.872A1 1 0 0 1 14 4h-4c-.46-.026-.865-.305-.974-.771C8.876 2.584 9.37 2.036 10 2h4Z"/></g>', "LIST": '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M20.27 17.524c1.621.293 1.621 2.659 0 2.952L20 20.5H9c-.717-.032-1.344-.502-1.476-1.23c-.172-.953.543-1.728 1.476-1.77h11Zm-15.5 0a1.516 1.516 0 0 1 1.206 1.746a1.516 1.516 0 0 1-1.746 1.206a1.516 1.516 0 0 1-1.206-1.746a1.516 1.516 0 0 1 1.746-1.206m15.5-7c1.621.293 1.621 2.659 0 2.952L20 13.5H9c-.717-.032-1.344-.502-1.476-1.23c-.172-.953.543-1.728 1.476-1.77h11Zm-15.5 0a1.516 1.516 0 0 1 1.206 1.746a1.516 1.516 0 0 1-1.746 1.206a1.516 1.516 0 0 1-1.206-1.746a1.516 1.516 0 0 1 1.746-1.206m15.5-7c1.621.293 1.621 2.659 0 2.952L20 6.5H9c-.717-.032-1.344-.502-1.476-1.23C7.352 4.317 8.067 3.542 9 3.5h11Zm-15.5 0A1.516 1.516 0 0 1 5.976 5.27A1.516 1.516 0 0 1 4.23 6.476A1.516 1.516 0 0 1 3.024 4.73A1.516 1.516 0 0 1 4.77 3.524"/></g>', "CAL": '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M17 5h2c.641.026 1.229.293 1.614.819c.257.351.369.751.386 1.181v12c-.046 1.146-.854 1.954-2 2H5c-.535-.022-1.03-.202-1.414-.586S3.022 19.535 3 19V7c.022-.535.202-1.03.586-1.414S4.465 5.022 5 5h2V4a1.04 1.04 0 0 1 .22-.625c.51-.637 1.568-.401 1.754.396L9 4v1h6V4a1.04 1.04 0 0 1 .22-.625c.51-.637 1.568-.401 1.754.396L17 4Zm-1 11c-1.429.155-1.23 2.004.01 2c1.048-.004 1.383-1.437.44-1.898c-.118-.058-.317-.116-.45-.102m-4 0c-1.429.155-1.23 2.004.01 2c1.048-.004 1.383-1.437.44-1.898c-.118-.058-.317-.116-.45-.102m-4 0c-1.429.155-1.23 2.004.01 2c1.048-.004 1.383-1.437.44-1.898c-.118-.058-.317-.116-.45-.102m8-4c-1.429.155-1.23 2.004.01 2c1.048-.004 1.383-1.437.44-1.898c-.118-.058-.317-.116-.45-.102m-4 0c-1.429.155-1.23 2.004.01 2c1.048-.004 1.383-1.437.44-1.898c-.118-.058-.317-.116-.45-.102m-4 0c-1.429.155-1.23 2.004.01 2c1.048-.004 1.383-1.437.44-1.898c-.118-.058-.317-.116-.45-.102M5 7v2h14V7Z"/></g>', "HIST": '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M19.29 10.235c-.313-1.081-.743-2.07-1.456-2.952c-2.938-3.633-8.531-3.703-11.55-.14a7.56 7.56 0 0 0-1.761 4.253c-.358 4.454 3.296 8.279 7.772 8.099a7.5 7.5 0 0 0 3.269-.894c.767-.413 1.361-1.118 2.309-.763c.277.104.518.289.691.529c.229.319.325.721.264 1.109c-.094.6-.515.943-.995 1.258l-.705.43a10.6 10.6 0 0 1-3.88 1.262c-5.31.639-10.289-2.878-11.482-8.081c-.899-3.919.581-8.117 3.745-10.603a10.54 10.54 0 0 1 11.739-.836c3.155 1.82 5.169 5.232 5.249 8.872c.016.735-.045 1.472-.183 2.194c-.046.24-.132.698-.258.965a1.6 1.6 0 0 1-1.359.895c-.505.025-.943-.187-1.286-.547l-2.251-2.588a1.7 1.7 0 0 1-.29-.468c-.388-.963.316-2.1 1.351-2.181c.367-.029.718.095 1.067.187m-5.789 1.144l2.06 2.061c1.329 1.47-.652 3.45-2.122 2.121l-2.5-2.5A1.48 1.48 0 0 1 10.501 12V7c.027-.624.375-1.183.976-1.406c1.012-.376 1.977.371 2.024 1.406Z"/></g>', "ARCH": '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M3 9h18v10c-.017.43-.129.83-.386 1.181c-.385.526-.973.793-1.614.819H5c-1.146-.046-1.954-.854-2-2Zm8 6.185c-.254-.254-.5-.577-.867-.674c-.727-.19-1.412.495-1.221 1.221c.051.198.127.301.26.454l2.121 2.121c.205.179.429.293.707.293s.502-.114.707-.293l2.121-2.121c.133-.152.209-.256.26-.454c.191-.726-.494-1.411-1.221-1.221c-.367.097-.613.42-.867.674V12c-.06-1.039-1.425-1.407-1.898-.44A1 1 0 0 0 11 12ZM20.955 7H3.045c.112-.39.262-.7.541-1L6 3.586A2.12 2.12 0 0 1 7.414 3h9.172A2.12 2.12 0 0 1 18 3.586L20.414 6c.279.3.429.61.541 1"/></g>', "GAUGE": '<g fill="currentColor" stroke="none"><path fill="currentColor" d="m18.33 4.259l-5.039 5.036C12.862 9.126 12.468 9.002 12 9c-2.654-.013-3.991 3.251-2.121 5.121c1.869 1.87 5.134.533 5.121-2.121c-.002-.469-.127-.862-.296-1.292l5.036-5.039c1.121 1.476 1.846 2.912 2.138 4.762c1.144 7.267-5.715 13.268-12.766 11.146a10.03 10.03 0 0 1-6.689-6.689C.301 7.837 6.302.978 13.569 2.122c1.85.292 3.285 1.017 4.761 2.137M19.936 13a10.3 10.3 0 0 0 0-2c-.474 0-1.14-.118-1.561.22c-.637.51-.401 1.568.396 1.754L19 13ZM4.064 11a10.3 10.3 0 0 0 0 2H5l.229-.026c.797-.186 1.033-1.244.396-1.754c-.421-.338-1.087-.22-1.561-.22m1.618-3.904c.372.372.768.954 1.368.954c.752 0 1.244-.84.87-1.494c-.145-.255-.82-.871-.824-.875c-.523.443-.972.891-1.414 1.415M11 4.063V5l.026.229c.186.797 1.244 1.033 1.754.396c.338-.421.22-1.088.22-1.562a10.4 10.4 0 0 0-2 0m1.229 6.963c1.274.297.823 2.246-.458 1.948c-1.274-.297-.823-2.246.458-1.948"/></g>'};
const TL_IC = {
  toll: '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M13.001 3H16c.477.027.829.302.97.758l4 16c.124.651-.307 1.204-.97 1.242h-6.999v-3a1 1 0 0 0-.102-.44c-.473-.967-1.839-.599-1.898.44v3H4c-.662-.038-1.094-.59-.97-1.242l4-16A1.03 1.03 0 0 1 8.001 3h3v3c.059 1.039 1.425 1.407 1.898.44a1 1 0 0 0 .102-.44Zm-1.23 7.026c-.466.109-.744.514-.77.974v2c.031.544.431 1 1 1c.568 0 .968-.456 1-1v-2c-.037-.63-.584-1.124-1.23-.974"/></g>',
  park: '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M11 12V9h2.5l.27.024c1.358.246 1.677 2.075.487 2.771A1.6 1.6 0 0 1 13.5 12Zm1.746-9.973a10 10 0 0 1 4.699 1.584c5.563 3.618 6.124 11.579 1.116 15.936a10 10 0 0 1-2.998 1.8a10.1 10.1 0 0 1-4.309.626a10 10 0 0 1-4.699-1.584C.992 16.771.431 8.81 5.439 4.453a10 10 0 0 1 2.998-1.8a10.1 10.1 0 0 1 4.309-.626M11 14h2.5c.579-.018 1.13-.136 1.645-.41c2.296-1.224 2.489-4.476.355-5.963c-.597-.416-1.279-.605-2-.627H11c-.748.03-1.426.403-1.777 1.081c-.151.291-.21.594-.223.919v7c.053.923 1.171 1.385 1.78.625A1.04 1.04 0 0 0 11 16Z"/></g>',
  fine: '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M16.667 20.317c-2.631 2.255-2.037 2.255-4.667 0c-2.63 2.255-2.036 2.255-4.667 0l-1.682 1.442c-.377.287-.878.331-1.266.03c-.252-.196-.367-.478-.385-.789V5c.027-.801.305-1.548.879-2.121C5.452 2.305 6.199 2.027 7 2h10l.407.027C18.931 2.233 19.95 3.498 20 5v16c-.018.311-.133.593-.385.789c-.388.301-.889.257-1.266-.03ZM9 12c-1.039.06-1.407 1.425-.44 1.898A1 1 0 0 0 9 14h3c.46-.026.865-.305.974-.771c.15-.645-.344-1.193-.974-1.229Zm0-4c-1.039.06-1.407 1.425-.44 1.898A1 1 0 0 0 9 10h6c.46-.026.865-.305.974-.771c.15-.645-.344-1.193-.974-1.229Z"/></g>',
  svc: '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M10.207 2.429a7.02 7.02 0 0 1 6.143 6.105c.052.427.065.86.038 1.29l-.07.643c-.085.545-.328 1.104.051 1.599l.179.181l3.834 2.99c.87.726 1.407 1.736 1.405 2.884a3.65 3.65 0 0 1-3.646 3.641c-1.149.001-2.16-.539-2.885-1.412l-2.966-3.824l-.182-.181c-.496-.381-1.058-.136-1.605-.049l-.644.072a7 7 0 0 1-1.935-.142c-3.895-.838-6.312-4.814-5.284-8.658c.041-.153.164-.638.316-.843c.36-.484 1.018-.351 1.382.039l3.096 3.749q.392.425.966.344l1.411-.28c.312-.082.572-.259.711-.559l.075-.226l.282-1.416a1.04 1.04 0 0 0-.341-.965L6.806 4.308c-.231-.218-.383-.496-.347-.824c.064-.601.663-.741 1.156-.87a7 7 0 0 1 2.592-.185"/></g>',
  fuel: '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M15 12c.093 0 .998-.027 1.324.026c.411.067.796.266 1.09.56c.384.384.564.879.586 1.414v2.5l.025.158c.183.545.93.399.975-.158V12c-.285-.023-.36-.012-.632-.102c-1.037-.344-1.611-1.502-1.264-2.537c.089-.264.143-.32.29-.553l-1.101-1.101c-.133-.152-.209-.256-.26-.453A1.01 1.01 0 0 1 17 6c.278 0 .502.114.707.293l3 3l.125.152c.113.17.158.354.168.555v6.5c-.018.489-.134.947-.403 1.361c-1.063 1.637-3.541 1.463-4.365-.307A2.7 2.7 0 0 1 16 16.5V14h-1v5c1.394.161 1.28 1.927 0 2H3c-1.28-.073-1.394-1.839 0-2V5c.013-.325.072-.628.223-.919C3.574 3.403 4.252 3.03 5 3h8c1.146.046 1.954.854 2 2ZM5 5v6h8V5Z"/></g>',
  tax: '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M18.324 2.026C19.308 2.186 19.961 3.031 20 4v16c-.046 1.146-.854 1.954-2 2H6c-.43-.017-.83-.129-1.181-.386c-.526-.385-.793-.973-.819-1.614V4c.046-1.146.854-1.954 2-2h12ZM9 13c-1.039.06-1.407 1.425-.44 1.898A1 1 0 0 0 9 15h3c.46-.026.865-.305.974-.771c.15-.645-.344-1.193-.974-1.229Zm0-5c-1.039.06-1.407 1.425-.44 1.898A1 1 0 0 0 9 10h6c.46-.026.865-.305.974-.771c.15-.645-.344-1.193-.974-1.229Z"/></g>',
  insurance: '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M14.2 10.293v1.73c-.019.472-.142.913-.425 1.299a2.2 2.2 0 0 1-.49.486c-.295.212-1.196.628-1.286.673c-.089-.044-.991-.461-1.285-.673a2.2 2.2 0 0 1-.49-.486c-.282-.386-.405-.827-.424-1.299v-1.73l2.199-.825ZM12.355 2.1l.347.095l7 2.625c.474.199.864.524 1.093.992c.138.281.193.571.205.881v5.363c-.071 3.519-1.858 6.413-4.975 8.05l-3.354 1.677a1.6 1.6 0 0 1-.809.152a1.5 1.5 0 0 1-.533-.152l-3.354-1.677C4.858 18.469 3.071 15.575 3 12.056V6.693c.016-.412.119-.797.356-1.139s.562-.574.942-.734l7-2.625c.349-.113.692-.161 1.057-.095m-.48 5.333c-.163.015-.23.038-.367.084l-2.8 1.049c-.304.13-.556.325-.723.615a1.5 1.5 0 0 0-.185.697v2.145c.046 1.65.866 2.977 2.321 3.756l1.342.671c.194.084.323.127.536.127s.343-.044.537-.127l1.342-.671c1.455-.779 2.276-2.106 2.322-3.756V9.878a1.5 1.5 0 0 0-.186-.697c-.166-.29-.419-.485-.723-.615l-2.8-1.049a1.5 1.5 0 0 0-.616-.084"/></g>',
  mot: '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M15.313 4.001H18c1.146.046 1.954.853 2 2v2.686l1.899 1.9c.778.851.778 1.977 0 2.828L20 15.314v2.687c-.046 1.146-.854 1.954-2 2h-2.687L13.414 21.9c-.851.778-1.977.778-2.828 0l-1.9-1.899H6c-1.147-.046-1.954-.854-2-2v-2.687l-1.9-1.899c-.778-.851-.778-1.977 0-2.828l1.9-1.9V6.001c.046-1.147.853-1.954 2-2h2.686l1.9-1.9c.851-.778 1.977-.778 2.828 0Zm-4.478 9.227L9.066 11.46c-.337-.295-.795-.394-1.201-.163a1 1 0 0 0-.473.616c-.094.359.024.691.26.962l2.476 2.474c.337.295.795.395 1.201.163l.213-.163l4.951-4.952c.295-.337.394-.795.163-1.201c-.339-.593-1.092-.637-1.577-.213Z"/></g>',
  wash: '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M12.264 2.081c.422.098.758.461 1.071.737a28.6 28.6 0 0 1 2.929 2.974c1.79 2.112 3.442 4.664 3.702 7.487C20.395 17.941 16.676 22 12 22c-4.386 0-8.015-3.604-8-8c.009-2.651 1.347-5.114 2.908-7.176c1.03-1.362 2.211-2.612 3.477-3.757c.512-.462 1.106-1.164 1.879-.986"/></g>',
  align: '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M14 7h-1v10h1c.037-.544.13-1.037.41-1.514c.987-1.687 3.328-1.991 4.711-.607c.574.573.852 1.32.879 2.121v2l-.027.407a3 3 0 0 1-.852 1.714c-1.383 1.384-3.724 1.08-4.711-.607c-.28-.477-.373-.97-.41-1.514h-4c-.037.544-.13 1.037-.41 1.514c-.987 1.687-3.328 1.991-4.711.607a3 3 0 0 1-.852-1.714L4 19v-2c.027-.801.305-1.548.879-2.121c1.383-1.384 3.724-1.08 4.711.607c.28.477.373.97.41 1.514h1V7h-1c-.037.544-.13 1.037-.41 1.514c-.987 1.687-3.328 1.991-4.711.607a3 3 0 0 1-.852-1.714L4 7V5c.027-.801.305-1.548.879-2.121c1.383-1.384 3.724-1.08 4.711.607c.28.477.373.97.41 1.514h4c.037-.544.13-1.037.41-1.514c.987-1.687 3.328-1.991 4.711-.607c.574.573.852 1.32.879 2.121v2l-.027.407a3 3 0 0 1-.852 1.714c-1.383 1.384-3.724 1.08-4.711-.607c-.28-.477-.373-.97-.41-1.514"/></g>',
  tire: '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M12.746 2.027a10 10 0 0 1 4.699 1.584c5.563 3.618 6.124 11.579 1.116 15.936a10 10 0 0 1-2.998 1.8a10.1 10.1 0 0 1-4.309.626a10 10 0 0 1-4.699-1.584C.992 16.771.431 8.81 5.439 4.453a10 10 0 0 1 2.998-1.8a10.1 10.1 0 0 1 4.309-.626m-1.201 12.441c-.429.113-.756.376-1.016.728l-.747 1.121c-.196.316-.31.682-.277 1.056c.042.473.322.832.702 1.097c.854.595 2.041.689 3.003.312c1.105-.433 1.681-1.379 1.007-2.465l-.747-1.121c-.448-.609-1.175-.925-1.925-.728m5.441-3.284l-.195.042l-1.297.364c-.474.155-.865.445-1.095.896c-.321.631-.219 1.338.187 1.9l.835 1.057c.29.345.7.602 1.16.624c.489.024.919-.242 1.26-.568c.492-.47.802-1.108.93-1.772c.239-1.238-.268-2.769-1.785-2.543m-10.412-.011c-1.629.171-1.594 2.286-1.068 3.409c.242.518.633.998 1.135 1.284c.315.18.662.249 1.019.167c.366-.085.679-.307.918-.591l.836-1.056l.17-.257c.558-1.025-.013-2.19-1.079-2.539l-1.297-.365a1.8 1.8 0 0 0-.634-.052m2.85-5.448c-.708.071-1.37.414-1.887.897c-1.011.946-1.416 2.557.131 3.188l1.264.467c.219.071.359.108.59.112c.379.006.755-.117 1.061-.339c.491-.357.725-.904.727-1.5l-.054-1.347c-.076-1.04-.815-1.581-1.832-1.478m4.639-.003c-.781.089-1.264.726-1.319 1.481l-.054 1.346l.013.307c.15 1.157 1.297 1.766 2.365 1.421c.129-.041 1.241-.391 1.63-.659c1.467-1.013.238-2.834-.909-3.494c-.511-.294-1.133-.471-1.726-.402"/></g>',
  parts: '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M18 5c.093 0 .998-.027 1.324.026c.984.16 1.637 1.005 1.676 1.974v12c-.046 1.146-.854 1.954-2 2H4c-.535-.022-1.03-.202-1.414-.586S2.022 19.535 2 19V7c.039-.969.692-1.814 1.676-1.974C4.002 4.973 4.907 5 5 5V4l.026-.229c.186-.797 1.244-1.033 1.754-.396c.149.184.207.392.22.625v1h9V4l.026-.229c.186-.797 1.244-1.033 1.754-.396c.149.184.207.392.22.625Zm-4 7h-1l-.229.026c-.797.186-1.033 1.244-.396 1.754c.184.149.392.207.625.22h1v1l.026.229c.186.797 1.244 1.033 1.754.396A1.04 1.04 0 0 0 16 15v-1h1l.229-.026c.797-.186 1.033-1.244.396-1.754A1.04 1.04 0 0 0 17 12h-1v-1l-.026-.229c-.186-.797-1.244-1.033-1.754-.396A1.04 1.04 0 0 0 14 11Zm-8 0c-1.039.06-1.407 1.425-.44 1.898A1 1 0 0 0 6 14h3c.46-.026.865-.305.974-.771c.15-.645-.344-1.193-.974-1.229Z"/></g>',
  other: '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M16 6h2.035c.626.025 1.202.279 1.589.785c.258.337.378.724.41 1.144l.428 12c-.001.596-.212 1.154-.662 1.559c-.375.337-.838.493-1.336.512H5.536l-.302-.023c-1.019-.154-1.695-1.046-1.696-2.048l.428-12c.039-.522.229-1 .61-1.368c.382-.368.866-.54 1.389-.561H8c.024-.411.012-.517.106-.917c.202-.865.7-1.649 1.392-2.204c1.989-1.596 4.975-.925 6.096 1.362c.276.564.37 1.138.406 1.759m-6 0h4c-.027-.33-.069-.62-.223-.919c-.806-1.558-3.122-1.379-3.675.287c-.09.272-.079.347-.102.632"/></g>'
};
/* «Показати ще»: списки розгортаються по 5 записів */
const PAGE = 5, pager = {};
const shown = k => pager[k] || PAGE;
function moreBtn(k, total) {
  if (total <= PAGE) return '';
  const n = shown(k);
  return n >= total ? `<button class="link more" data-act="pg-less" data-id="${k}">Згорнути</button>`
    : `<button class="link more" data-act="pg-more" data-id="${k}">Показати ще</button>`;
}
let tlAll = false;
const ICO = {
  drop: '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M12.264 2.081c.422.098.758.461 1.071.737a28.6 28.6 0 0 1 2.929 2.974c1.79 2.112 3.442 4.664 3.702 7.487C20.395 17.941 16.676 22 12 22c-4.386 0-8.015-3.604-8-8c.009-2.651 1.347-5.114 2.908-7.176c1.03-1.362 2.211-2.612 3.477-3.757c.512-.462 1.106-1.164 1.879-.986"/></g>',
  chart: '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M5.5 17.5H20c.83.047 1.5.634 1.5 1.5s-.67 1.453-1.5 1.5H4c-.577-.032-1.093-.313-1.351-.849c-.113-.233-.135-.396-.149-.651V5c.047-.83.634-1.5 1.5-1.5s1.453.67 1.5 1.5Zm9.061-6.146l1.946-1.947c-1.25-.438-1.36-2.179-.158-2.758c.233-.113.396-.135.651-.149h3.036c.776.042 1.438.587 1.496 1.393c.032.448-.141.84-.436 1.168l-5.475 5.475c-.652.583-1.468.583-2.121 0l-2.475-2.475l-2.464 2.464c-.519.464-1.249.593-1.859.21a1.51 1.51 0 0 1-.693-1.102c-.052-.47.122-.884.43-1.229l3.526-3.525c.652-.583 1.468-.583 2.121 0Z"/></g>',
  coin: '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M12.962 5.022c2.574.115 6.183.773 8.055 2.732c.382.399.695.877.857 1.409c.095.314.114.509.126.837v4a3.27 3.27 0 0 1-.709 1.93c-1.103 1.417-3.083 2.152-4.764 2.559c-3.297.798-7.4.713-10.6-.465c-.92-.339-1.829-.785-2.576-1.429C2.565 15.918 2.04 15.051 2 14v-4c.012-.328.031-.523.126-.837c.265-.87.915-1.562 1.639-2.082c2.424-1.742 6.301-2.19 9.197-2.059M4 13.08c0 .265-.072.87.056 1.223c.387 1.067 2.236 1.766 3.204 2.057c2.716.816 6.042.85 8.792.186c1.102-.266 3.452-1.03 3.892-2.243c.128-.353.056-.958.056-1.223c-.557.33-.631.395-1.23.662c-3.641 1.623-9.122 1.652-12.843.282c-.684-.252-1.302-.574-1.927-.944"/></g>',
  pin: '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M5.033 18.501c.591.55 1.447.789 2.211.981c2.512.632 5.569.668 8.121.276c1.075-.165 2.769-.482 3.602-1.257c-.51-.489-1.244-.717-1.909-.903l-1.092-.253c-.506-.096-1.044-.096-1.332-.593a1 1 0 0 1 .044-1.071c.402-.58 1.062-.414 1.653-.302l.65.136c1.364.317 3.684 1.005 3.988 2.651c.366 1.979-2.279 2.891-3.718 3.254c-1.398.352-2.846.511-4.285.563c-1.82.066-3.665-.035-5.454-.392c-1.203-.24-2.469-.584-3.478-1.314c-.48-.347-.894-.846-1.003-1.443c-.379-2.07 2.503-2.974 3.988-3.319l.65-.136c.519-.099 1.075-.262 1.508.137c.531.488.367 1.395-.304 1.663c-.19.076-.78.155-.839.166c-.939.179-2.283.468-3.001 1.156M13 11.9V17c-.031.544-.431 1-1 1s-.969-.456-1-1v-5.1c-.803-.205-1.53-.506-2.177-1.039c-2.569-2.115-2.376-6.145.381-8.007A5 5 0 0 1 12 2c1.155 0 2.289.406 3.18 1.142c2.416 1.993 2.414 5.729-.003 7.719c-.647.533-1.374.834-2.177 1.039"/></g>',
  list: '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M20.27 17.524c1.621.293 1.621 2.659 0 2.952L20 20.5H9c-.717-.032-1.344-.502-1.476-1.23c-.172-.953.543-1.728 1.476-1.77h11Zm-15.5 0a1.516 1.516 0 0 1 1.206 1.746a1.516 1.516 0 0 1-1.746 1.206a1.516 1.516 0 0 1-1.206-1.746a1.516 1.516 0 0 1 1.746-1.206m15.5-7c1.621.293 1.621 2.659 0 2.952L20 13.5H9c-.717-.032-1.344-.502-1.476-1.23c-.172-.953.543-1.728 1.476-1.77h11Zm-15.5 0a1.516 1.516 0 0 1 1.206 1.746a1.516 1.516 0 0 1-1.746 1.206a1.516 1.516 0 0 1-1.206-1.746a1.516 1.516 0 0 1 1.746-1.206m15.5-7c1.621.293 1.621 2.659 0 2.952L20 6.5H9c-.717-.032-1.344-.502-1.476-1.23C7.352 4.317 8.067 3.542 9 3.5h11Zm-15.5 0A1.516 1.516 0 0 1 5.976 5.27A1.516 1.516 0 0 1 4.23 6.476A1.516 1.516 0 0 1 3.024 4.73A1.516 1.516 0 0 1 4.77 3.524"/></g>',
  check: '<g fill="currentColor" stroke="none"><path fill="currentColor" d="M12.746 2.027a10 10 0 0 1 4.699 1.584c5.563 3.618 6.124 11.579 1.116 15.936a10 10 0 0 1-2.998 1.8a10.1 10.1 0 0 1-4.309.626a10 10 0 0 1-4.699-1.584C.992 16.771.431 8.81 5.439 4.453a10 10 0 0 1 2.998-1.8a10.1 10.1 0 0 1 4.309-.626m-2.16 11.304L8.464 11.21c-.485-.424-1.238-.381-1.577.213c-.231.406-.132.864.163 1.201l2.829 2.828c.337.295.795.395 1.201.163l.213-.163l5.656-5.657c.295-.338.395-.795.163-1.201c-.339-.593-1.092-.637-1.577-.213Z"/></g>'
};
const ico = k => `<svg class="tlc-i" viewBox="0 0 24 24" aria-hidden="true">${ICO[k]}</svg>`;
const fmtLong = s => { const d = parseD(s); return d ? d.toLocaleDateString(LOC(), { day: 'numeric', month: 'short', year: 'numeric' }) : '—'; };
function timeline(c) {
  const garage = g => (g || '').split(',')[0].replace(/^EN\s+/i, '').trim();
  const K = v => v != null ? km(v) : '';
  const ev = [
    ...svcs(c).map(s => ({ t: 'svc', date: s.date, title: SVC_KINDS[svcKind(s)] || 'ТО', place: garage(s.garage), sub: K(s.km), k: s.km, cost: s.total, act: 'svc-open', id: s.id })),
    ...D.fuel.filter(f => f.carId === c.id).map(f => ({ t: 'fuel', date: f.date, title: 'Заправка', place: f.station, sub: K(f.km), k: f.km, cost: f.total, act: 'fuel-info', id: f.id })),
    ...D.docs.filter(d => d.carId === c.id && d.cost != null).map(d => ({ t: TL_IC[d.type] ? d.type : 'tax', date: d.from || d.to, title: docTitle(d), place: d.issuer, sub: '', cost: d.cost, act: 'go-docs', id: d.id })),
    ...(c.aligns || []).map(a => ({ t: 'align', date: a.date, title: 'Розвал-сходження', place: a.note, sub: K(a.km), k: a.km, cost: a.price, act: 'align-open', id: a.id })),
    ...(c.tires || []).filter(t => t.cost != null && t.cost !== '' && t.date).map(t => ({ t: 'tire', date: t.date, title: 'Нові шини', place: [t.brand, t.model].filter(Boolean).join(' '), sub: !t.stored ? K(t.km) : '', k: t.stored ? null : t.km, cost: t.cost, act: 'tire-open', id: t.id })),
    ...D.expenses.filter(x => x.carId === c.id).map(x => ({ t: ['wash', 'tire', 'fine', 'parts'].includes(x.type) ? x.type : x.type === 'parking' ? 'park' : x.type === 'toll' ? 'toll' : 'other', date: x.date, title: x.type === 'wash' ? 'Мийка' : x.type === 'tire' ? 'Шиномонтаж' : x.type === 'fine' ? 'Штраф' : x.type === 'parking' ? 'Паркінг' : x.type === 'toll' ? 'Плата за дорогу' : x.type === 'parts' ? 'Запчастини' : 'Різне', place: x.type === 'parts' ? '' : x.type === 'fine' ? x.title : ['other', 'parking', 'toll'].includes(x.type) ? [x.title, x.place].filter(Boolean).join(' · ') : x.place || (x.type === 'tire' && x.title !== 'Шиномонтаж' ? x.title : ''), sub: K(x.km), k: x.km, cost: x.cost, act: 'exp-edit', id: x.id }))
  ];
  /* MOT з історії пробігу, для яких немає документа з тією ж датою */
  const docDays = new Set(D.docs.filter(d => d.carId === c.id).map(d => d.from));
  (c.odo || []).filter(o => /^MOT/i.test(o.src || '') && !docDays.has(o.date)).forEach(o => ev.push({ t: 'mot', date: o.date, title: 'MOT', sub: km(o.km), cost: null, act: 'go-docs', id: 'mot' }));
  ev.splice(0, ev.length, ...ev.filter(e => e.date).sort((a, b) => b.date.localeCompare(a.date) || (b.k ?? -1) - (a.k ?? -1) || idT(b) - idT(a)));
  if (!ev.length) return `<div class="row-head" data-sec="tl"><h2 class="h-pic">${hIc('other', HI.CLOCK)}Хронологія</h2><button class="link" data-act="exp-new">+ Витрата</button></div>${hint('Тут з’являтимуться ТО, заправки, мийки, документи й інші витрати.', 'timeline')}`;
  const list = ev.slice(0, shown('tl'));
  return `<div class="row-head" data-sec="tl"><h2 class="h-pic">${hIc('other', HI.CLOCK)}Хронологія</h2><button class="link" data-act="exp-new">+ Витрата</button></div><section class="card tl">${list.map(e => `
    <button class="tl-row" data-act="${e.act}" data-id="${esc(e.id)}">
      <span class="tl-ic tl-${e.t}"><svg viewBox="0 0 24 24" aria-hidden="true">${TL_IC[e.t] || TL_IC.tax}</svg></span>
      <span class="tl-main"><span class="tl-l1"><b>${esc(e.title)}</b><span class="tl-cost">${e.cost != null ? eur(e.cost) : ''}</span></span>${e.place ? `<small class="tl-place${e.t === 'fine' ? ' clamp3' : ''}">${esc(e.place)}</small>` : ''}<small>${fmtD(e.date)}${e.sub ? ' · ' + esc(e.sub) : ''}</small></span>
    </button>`).join('')}
    ${moreBtn('tl', ev.length)}</section>`;
}
/* Пробіг по роках: показник одометра на 1 січня — інтерполяція між найближчими записами */
function yearKm(c) {
  let pts = odoList(c).filter(p => p.date && p.km != null).map(p => ({ t: Date.parse(p.date), km: +p.km })).sort((a, b) => a.t - b.t || a.km - b.km);
  const clean = []; for (const p of pts) if (!clean.length || p.km >= clean[clean.length - 1].km) clean.push(p);
  pts = clean; if (!pts.length) return [];
  const at = t => { if (t < pts[0].t || t > pts[pts.length - 1].t) return null;
    for (let i = 1; i < pts.length; i++) if (t <= pts[i].t) { const a = pts[i - 1], b = pts[i]; const k = b.t === a.t ? 0 : (t - a.t) / (b.t - a.t);
      return { km: a.km + (b.km - a.km) * k, approx: Math.min(t - a.t, b.t - t) > 75 * 864e5 }; } return null; };
  const y0 = new Date(pts[0].t).getFullYear(), yNow = today().getFullYear(), out = [];
  for (let y = y0; y <= yNow; y++) {
    const j1 = Date.UTC(y, 0, 1), first = y === y0 && pts[0].t > j1;   // перший рік — від першого запису пробігу
    const a = first ? { km: pts[0].km, approx: false, from: pts[0].t } : at(j1); if (!a) continue;
    const cur = y === yNow, b = cur ? { km: curKm(c), approx: false } : at(Date.UTC(y + 1, 0, 1)); if (!b || b.km == null) continue;
    out.push({ y, v: Math.max(0, Math.round(b.km - a.km)), cur, approx: a.approx || b.approx, from: a.from });
  }
  return out.filter(y => y.v > 0).reverse();
}
/* Пробіг по місяцях поточного року: різниця одометра на початок і кінець місяця (між записами — інтерполяція, «≈» якщо далеко від записів) */
const MON_S = ['Січ', 'Лют', 'Бер', 'Кві', 'Тра', 'Чер', 'Лип', 'Сер', 'Вер', 'Жов', 'Лис', 'Гру'];
function monthKm(c) {
  let pts = odoList(c).filter(p => p.date && p.km != null).map(p => ({ t: Date.parse(p.date), km: +p.km })).sort((a, b) => a.t - b.t || a.km - b.km);
  const clean = []; for (const p of pts) if (!clean.length || p.km >= clean[clean.length - 1].km) clean.push(p);
  pts = clean; if (!pts.length) return null;
  const first = pts[0], last = pts[pts.length - 1], FAR = 20 * 864e5;
  const near = t => pts.some(p => Math.abs(p.t - t) <= FAR);
  const at = t => { if (t < first.t || t > last.t) return null; for (let i = 1; i < pts.length; i++) if (t <= pts[i].t) { const a = pts[i - 1], b = pts[i];
    return { km: a.km + (b.km - a.km) * (b.t === a.t ? 0 : (t - a.t) / (b.t - a.t)), approx: !near(t) }; } return { km: first.km, approx: false }; };
  const now = today(), y = now.getFullYear(), mNow = now.getMonth(), out = [];
  for (let m = 0; m < 12; m++) {
    if (m > mNow) { out.push({ m, v: null, future: true }); continue; }
    const s = Date.UTC(y, m, 1), e = Date.UTC(y, m + 1, 1);
    let a = at(s); if (!a && first.t >= s && first.t < e) a = { km: first.km, approx: false };
    const b = e <= last.t ? at(e) : last.t >= s ? { km: last.km, approx: m !== mNow } : null;   // місяць, де останній запис посередині, — неповний
    out.push({ m, raw: a && b ? Math.max(0, b.km - a.km) : null, v: a && b ? Math.max(0, Math.round(b.km - a.km)) : null, approx: !!(a && b && (a.approx || b.approx)), cur: m === mNow });
  }
  return out.some(x => x.v) ? { y, ms: out } : null;
}
function monthBlock(c) {
  const r = monthKm(c); if (!r) return '';
  const vals = r.ms.filter(x => x.v != null), max = Math.max(...vals.map(x => x.v), 1), tot = Math.round(vals.reduce((a, x) => a + x.raw, 0));   // сума неокруглених — як у «Пробігу по роках»
  const done = vals.filter(x => !x.cur && x.v > 0), avg = done.length ? Math.round(done.reduce((a, x) => a + x.v, 0) / done.length) : null;
  const fmt = v => v.toLocaleString(LOC());
  return `<div class="row-head"><h2 class="h-pic">${hIc('park', HI.ROUTE)}Пробіг по місяцях<span class="mk-yr">${r.y}</span></h2></div>
  <section class="card mk"><div class="mk-bars">${r.ms.map(x => `<div class="mk-col${x.cur ? ' cur' : ''}${x.future ? ' fut' : ''}">
      <small class="mk-v">${x.v ? (x.approx ? '≈' : '') + fmt(x.v) : '&nbsp;'}</small>
      <span class="mk-bar"><i${x.approx ? ' class="ap"' : ''} style="height:${x.v ? Math.max(3, Math.round(x.v / max * 100)) : 0}%"></i></span>
      <span class="mk-m">${MON_S[x.m]}</span></div>`).join('')}</div>
    <div class="mk-foot"><div><small><span>Разом за</span> ${r.y}</small><b>${esc(km(tot))}</b></div>${avg != null ? `<div><small>В середньому на місяць</small><b>${esc(km(avg))}</b></div>` : ''}</div></section>`;
}
/* Пробіг: один блок з перемикачем «Місяці / Роки» (вибір пам'ятається) */
let kmMode = 'm';
function kmBlock(c) {
  const mb = monthBlock(c), yb = yearBlock(c);
  if (!mb) return yb;   // за цей рік даних немає — лише роки, як раніше
  const strip = h => h.replace(/^\s*<div class="row-head">[\s\S]*?<\/h2><\/div>/, '');
  const info = (yb.match(/<button class="info-i"[\s\S]*?<\/button>/) || [''])[0];
  const m = kmMode !== 'y';
  return `<div class="row-head km-head"><h2 class="h-info h-pic">${hIc('park', HI.ROUTE)}Пробіг<span class="km-info"${m ? ' hidden' : ''}>${info}</span></h2>
    <div class="km-seg" role="tablist"><button type="button" role="tab" class="${m ? 'on' : ''}" data-act="km-mode" data-id="m" aria-selected="${m}">Місяці</button><button type="button" role="tab" class="${m ? '' : 'on'}" data-act="km-mode" data-id="y" aria-selected="${!m}">Роки</button></div></div>
  <div class="km-wrap"><div class="km-body" data-km="m"${m ? '' : ' hidden'}>${strip(mb)}</div><div class="km-body" data-km="y"${m ? ' hidden' : ''}>${strip(yb)}</div></div>`;
}
let ykAll = false;
function yearBlock(c) {
  const all = yearKm(c);
  if (!all.length) return `<div class="row-head"><h2 class="h-info h-pic">${hIc('park', HI.ROUTE)}Пробіг по роках<button class="info-i" data-act="yk-info" aria-label="Як рахується пробіг по роках"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><circle cx="12" cy="7.6" r=".6" fill="currentColor"/></svg></button></h2></div>` + hint('Пробіг за кожен рік порахується сам. Оновлюй пробіг і вказуй його в ТО та заправках — тут з’являться роки.', 'miles');
  const max = Math.max(...all.map(y => y.v), 1), ys = all.slice(0, shown('yk'));
  const pk = {}; ys.forEach(y => { const st = yearStats(c, y.y); if (st && st.perKm != null && st.spent > 0) pk[y.y] = st.perKm; });
  const anyPk = ys.some(y => pk[y.y] != null);
  return `<div class="row-head"><h2 class="h-info h-pic">${hIc('park', HI.ROUTE)}Пробіг по роках<button class="info-i" data-act="yk-info" aria-label="Як рахується пробіг по роках"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><circle cx="12" cy="7.6" r=".6" fill="currentColor"/></svg></button></h2></div><section class="card yk">${ys.map(y => `<div class="yk-row">
    <span class="yk-y">${y.y}</span>
    <span class="yk-mid">${anyPk ? `<small class="yk-c">${pk[y.y] != null ? cents(pk[y.y]) + '/км' : '&nbsp;'}</small>` : ''}<span class="yk-bar"><i style="width:${Math.max(2, Math.round(y.v / max * 100))}%"${y.cur ? ' class="cur"' : ''}></i></span></span>
    <span class="yk-v">${y.approx ? '≈ ' : ''}${esc(km(y.v))}${y.from ? `<small>з ${fmtD(iso(new Date(y.from))).slice(0, 5)}</small>` : ''}</span></div>`).join('')}
    ${moreBtn('yk', all.length)}</section>`;
}
function ykInfo() {
  sheet(`<h3>Як рахується пробіг по роках</h3>
    <ul class="ci-list muted small">
      <li>Рахується за календарний рік — з 1 січня по 31 грудня. Для поточного року — з 1 січня до сьогодні.</li>
      <li>Пробіг за рік — різниця показників одометра на 1 січня наступного й цього року.</li>
      <li>Якщо на 1 січня немає точного показника, він оцінюється між найближчими записами: ТО, MOT, заправки, ручні оновлення. Такі роки позначені «≈».</li>
      <li>Перший рік рахується від дати купівлі (вказується в «Дані авто») або від першого запису пробігу — під сумою вказано, з якої дати.</li>
      <li>Чим частіше вноситься пробіг, тим точніші цифри.</li>
    </ul>
    <div class="actions"><span class="sp"></span><button type="button" class="btn" data-x="cancel">Зрозуміло</button></div>`);
}
/* Витрати: перемикач «Весь час / Рік» і вибір року (вибір пам'ятається) */
let totMode = 'all', totYear = null;
function totRows(c, y) {
  const sum = a => a.reduce((t, x) => t + (+x || 0), 0), inY = d => !y || String(d || '').startsWith(String(y));   // y — рік «2026» або місяць «2026-03»
  const ex = D.expenses.filter(x => x.carId === c.id && inY(x.date));
  return [
    { t: 'fuel', name: 'АЗС', v: sum(D.fuel.filter(f => f.carId === c.id && inY(f.date)).map(f => f.total)) },
    { t: 'svc', name: 'ТО', v: sum(svcs(c).filter(s => inY(s.date)).map(s => s.total)) + sum((c.aligns || []).filter(a => inY(a.date)).map(a => a.price)) },
    { t: 'wash', name: 'Мийка', v: sum(ex.filter(x => x.type === 'wash').map(x => x.cost)) },
    { t: 'tire', name: 'Шини', v: sum(ex.filter(x => x.type === 'tire').map(x => x.cost)) + sum((c.tires || []).filter(t => inY(t.date)).map(t => t.cost)) },
    { t: 'tax', name: 'Документи', v: sum(D.docs.filter(d => d.carId === c.id && inY(d.from)).map(d => d.cost)) },
    { t: 'park', name: 'Паркінг', v: sum(ex.filter(x => x.type === 'parking').map(x => x.cost)) },
    { t: 'toll', name: 'Дороги', v: sum(ex.filter(x => x.type === 'toll').map(x => x.cost)) },
    { t: 'fine', name: 'Штрафи', v: sum(ex.filter(x => x.type === 'fine').map(x => x.cost)) },
    { t: 'parts', name: 'Запчастини', v: sum(ex.filter(x => x.type === 'parts').map(x => x.cost)) },
    { t: 'other', name: 'Інше', v: sum(ex.filter(x => !['wash', 'tire', 'fine', 'parking', 'toll', 'parts'].includes(x.type)).map(x => x.cost)) }
  ].filter(r => r.v > 0).sort((a, b) => b.v - a.v);
}
function totYears(c) {
  const ys = new Set(), add = (d, v) => { if (d && +v > 0) ys.add(+String(d).slice(0, 4)); };
  D.fuel.filter(f => f.carId === c.id).forEach(f => add(f.date, f.total)); svcs(c).forEach(s => add(s.date, s.total));
  (c.aligns || []).forEach(a => add(a.date, a.price)); (c.tires || []).forEach(t => add(t.date, t.cost));
  D.expenses.filter(x => x.carId === c.id).forEach(x => add(x.date, x.cost)); D.docs.filter(d => d.carId === c.id).forEach(d => add(d.from, d.cost));
  return [...ys].filter(y => y > 1900).sort((a, b) => b - a);
}
function totMonths(c, y) {   // стовпчики по місяцях року, кожен поділений на категорії
  const ms = Array.from({ length: 12 }, (_, m) => totRows(c, `${y}-${String(m + 1).padStart(2, '0')}`));
  const sums = ms.map(r => r.reduce((t, x) => t + x.v, 0)), max = Math.max(...sums, 1), now = today(), fut = m => y > now.getFullYear() || (y === now.getFullYear() && m > now.getMonth());
  const fmt = v => Math.round(v).toLocaleString(LOC());
  return `<div class="mk-bars ty-bars">${ms.map((rows, m) => `<div class="mk-col${fut(m) ? ' fut' : ''}">
      <small class="mk-v">${sums[m] ? fmt(sums[m]) : '&nbsp;'}</small>
      <span class="mk-bar"><span class="tot-bar sk-col" style="height:${sums[m] ? Math.max(3, Math.round(sums[m] / max * 100)) : 0}%">${rows.slice().reverse().map(r => `<i class="tl-${r.t}" style="height:${(r.v / sums[m] * 100).toFixed(1)}%"></i>`).join('')}</span></span>
      <span class="mk-m">${MON_S[m]}</span></div>`).join('')}</div>`;
}
function totCard(rows, top = '') {
  const total = rows.reduce((t, r) => t + r.v, 0), pct = v => total ? Math.round(v / total * 100) : 0;
  return `<section class="card tot">${top}
    ${rows.map(r => `<button type="button" class="tot-row" data-act="tot-go" data-id="${r.t}">
      <span class="tl-ic tl-${r.t}"><svg viewBox="0 0 24 24" aria-hidden="true">${TL_IC[r.t]}</svg></span>
      <span class="tot-main"><span class="tot-line"><b>${r.name}</b><span class="tot-pct">${pct(r.v)}%</span><span class="tot-v">${eur(r.v)}</span></span>
        <span class="tot-bar"><i class="tl-${r.t}" style="width:${Math.max(r.v ? 2 : 0, pct(r.v))}%"></i></span></span>
    </button>`).join('')}
    <div class="tot-foot"><span>Разом</span><b>${eur(total)}</b></div>
  </section>`;
}
function totalsBlock(c) {
  const all = totRows(c);
  if (!all.length) return `<h2 class="h-pic">${hIc('insurance', HI.WALLET)}Витрати</h2>` + hint('Тут буде видно, скільки всього пішло на авто — по категоріях: ТО, пальне, шини, документи. Витрати додаються в «Хронології» вище.', 'costs');
  const ys = totYears(c), cy = today().getFullYear();
  if (!ys.includes(totYear)) totYear = ys.includes(cy) ? cy : ys[0];
  const y = totMode === 'y';
  return `<div class="row-head km-head"><h2 class="h-pic">${hIc('insurance', HI.WALLET)}Витрати</h2>
    <div class="km-seg" role="tablist"><button type="button" role="tab" class="${y ? '' : 'on'}" data-act="tot-mode" data-id="all" aria-selected="${!y}">Весь час</button><button type="button" role="tab" class="${y ? 'on' : ''}" data-act="tot-mode" data-id="y" aria-selected="${y}">Рік</button></div></div>
  <div class="tot-wrap"><div class="km-body" data-tot="all"${y ? ' hidden' : ''}>${totCard(all)}</div>
    <div class="km-body" data-tot="y"${y ? '' : ' hidden'}>${ys.length > 1 ? `<div class="ty-chips">${ys.map(v => `<button type="button" class="${v === totYear ? 'on' : ''}" data-act="tot-year" data-id="${v}">${v}</button>`).join('')}</div>` : ''}
      ${ys.map(v => `<div class="ty-body" data-ty="${v}"${v === totYear ? '' : ' hidden'}>${totCard(totRows(c, v))}</div>`).join('')}</div></div>`;
}
function pickCategory() {
  const cats = [['fuel', 'fuel', 'АЗС'], ['svc', 'svc', 'ТО'], ['parts', 'parts', 'Запчастини'], ['wash', 'wash', 'Мийка'], ['tire', 'tire', 'Шиномонтаж'], ['parking', 'park', 'Паркінг'], ['toll', 'toll', 'Дороги'], ['fine', 'fine', 'Штраф'], ['other', 'other', 'Різне'], ['doc', 'tax', 'Документ']];
  sheet(`<h3>Яка витрата?</h3><div class="catgrid">${cats.map(([k, ic, n]) => `<button type="button" class="cat" data-k="${k}"><span class="tl-ic tl-${ic}"><svg viewBox="0 0 24 24" aria-hidden="true">${TL_IC[ic]}</svg></span><span>${n}</span></button>`).join('')}</div>
    <div class="actions"><span class="sp"></span><button type="button" class="btn ghost" data-x="cancel">Скасувати</button></div>`, el => {
    el.querySelectorAll('.cat').forEach(b => b.onclick = () => { const k = b.dataset.k; close();
      if (k === 'fuel') { go('fuel'); actHandler_fuelNew(); }
      else if (k === 'svc') { go('history'); svcSheet(); }
      else if (['wash', 'other', 'tire', 'fine', 'parking', 'toll', 'parts'].includes(k)) expSheet(null, k, true);
      else { go('car'); docSheet(); } });
  });
}
function expSheet(x, type0, lock) {
  if (x && (x.type === 'wash' || x.type === 'parts')) lock = true;
  const c = car(), isNew = !x; x = x || { type: type0 || 'wash', title: '', date: iso(today()), cost: '', place: '', km: '' };
  const wash = lock && x.type === 'wash';
  const parts = x.type === 'parts';
  const canAuto = parts && isNew && !!(sampleApi && aiOn() && assetsApi);
  const P_HINT = 'Додай фото чека, PDF або скрін замовлення — позиції заповняться самі. Друге поле — для другої сторінки чи ще одного чека. Потім перевір і збережи.';
  const partsHtml = !parts ? '' : `${canAuto ? `<div class="shots">${[['a', '1. Чек'], ['b', '2. Ще сторінка']].map(([k, l]) => `<label class="shot" data-k="${k}"><input type="file" accept="image/*,application/pdf" hidden><span class="shot-ph"><svg class="shot-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/></svg><b>${l}</b><small>Фото, PDF або скрін</small></span></label>`).join('')}</div><p class="ai-status muted small">${P_HINT}</p>` : isNew && aiLocked() ? lockedShots([['1. Чек', 'Фото, PDF або скрін'], ['2. Ще сторінка', 'Фото або PDF']], 'doc') : ''}
    <div class="fs-fields"><fieldset><legend>Що купив</legend><div id="irows">${(x.items?.length ? x.items : x.title ? [{ name: x.title, price: x.cost }] : [{}]).map(itemRow).join('')}</div><button type="button" class="link" data-x="iadd">+ Позиція</button></fieldset>
    <div class="g2">${input('date', 'Дата', x.date, 'date', 'required')}${input('cost', `Разом, ${cs()}`, x.items?.length && +x.cost === +sumItems(x.items) ? '' : x.cost, 'number', 'placeholder="Сума позицій"')}</div>
    <p class="muted small">Запчастини, які купуєш сам. Роботу на СТО записуй у «ТО», щоб витрати не задвоїлися.</p>${filesField(x.files, 'Чек', '+ Прикріпити чек')}</div>`;
  const tireX = lock && x.type === 'tire', fine = x.type === 'fine', park = x.type === 'parking' || x.type === 'toll', toll = x.type === 'toll';
  sheet(`<form><h3>${wash ? (isNew ? 'Нова мийка' : 'Мийка ' + fmtD(x.date)) : fine ? (isNew ? 'Новий штраф' : 'Штраф ' + fmtD(x.date)) : park ? (toll ? (isNew ? 'Плата за дорогу' : 'Плата за дорогу ' + fmtD(x.date)) : isNew ? 'Паркінг' : 'Паркінг ' + fmtD(x.date)) : tireX ? (isNew ? 'Шиномонтаж' : 'Шиномонтаж ' + fmtD(x.date)) : parts ? (isNew ? 'Запчастини' : 'Запчастини ' + fmtD(x.date)) : isNew ? 'Нова витрата' : 'Витрата ' + fmtD(x.date)}</h3>
    ${lock || fine || park ? `<input type="radio" name="type" value="${esc(x.type)}" checked style="display:none">` : `<div class="seg" role="radiogroup" aria-label="Категорія">${[['wash', 'Автомийка'], ['tire', 'Шиномонтаж'], ['other', 'Різне']].map(([v, t]) => `<label class="seg-i"><input type="radio" name="type" value="${v}"${x.type === v ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div>`}
    ${park ? `<div class="g2">${input('date', 'Дата', x.date, 'date', 'required')}${input('cost', `Сума, ${cs()}`, x.cost, 'number', 'required')}</div>
    ${toll ? input('place', 'Дорога / ділянка', x.place, 'text', 'placeholder="Платна траса, міст, віньєтка…"') : input('place', 'Де', x.place, 'text', 'placeholder="Паркінг біля роботи, аеропорт…"')}${filesField(x.files, 'Чек')}` : fine ? `${input('title', 'За що', x.title, 'text', 'placeholder="Перевищення швидкості, паркування…"')}
    <div class="g2">${input('date', 'Дата', x.date, 'date', 'required')}${input('cost', `Сума, ${cs()}`, x.cost, 'number', 'required')}</div>
    ${filesField(x.files, 'Документ', '+ Прикріпити документ')}` : parts ? partsHtml : wash ? `${input('date', 'Дата', x.date, 'date', 'required')}${input('place', 'Назва автомийки', x.place)}<div class="g2">${input('cost', `Ціна, ${cs()}`, x.cost, 'number', 'required')}${input('km', 'Пробіг, км', x.km, 'number', 'inputmode="numeric"')}</div>` : `${tireX ? input('title', 'Що робили', x.title, 'text', 'placeholder="Ремонт проколу, балансування…"') : parts ? `<fieldset><legend>Що купив</legend><div id="irows">${(x.items?.length ? x.items : x.title ? [{ name: x.title, price: x.cost }] : [{}]).map(itemRow).join('')}</div><button type="button" class="link" data-x="iadd">+ Позиція</button></fieldset>` : input('title', 'Що купив / зробив', x.title, 'text', 'placeholder="Двірники, ароматизатор, тримач…"')}
    <div class="g2">${input('date', 'Дата', x.date, 'date', 'required')}${parts ? input('cost', `Разом, ${cs()}`, x.items?.length && +x.cost === +sumItems(x.items) ? '' : x.cost, 'number', 'placeholder="Сума позицій"') : input('cost', `Сума, ${cs()}`, x.cost, 'number', 'required')}</div>
    ${parts ? '' : `<div class="g2">${input('place', 'Де', x.place)}${input('km', 'Пробіг, км', x.km, 'number')}</div>`}
    ${parts ? '<p class="muted small">Запчастини, які купуєш сам. Роботу на СТО записуй у «ТО», щоб витрати не задвоїлися.</p>' : ''}${parts ? filesField(x.files, 'Чек', '+ Прикріпити чек') : filesField(x.files, 'Чек')}`}${acts(!isNew)}</form>`, el => {
    const f = el.querySelector('form'); const files = [...(x.files || [])]; mountFiles(el, files);
    armDelete(el, () => del('expenses', x.id));
    const rows = el.querySelector('#irows');
    const shots = {};
    el.querySelector('[data-ai-lock]')?.addEventListener('click', () => aiSheet(() => expSheet(null, 'parts', true)));
    if (canAuto) photoMode(f, el, P_HINT, shots, async imgs => {
      const lang = window.LANG === 'en' ? 'English' : 'Ukrainian';
      const prompt = `Photos/pages/screenshots of a receipt, invoice or online order for car parts the user bought himself (auto-parts shop receipt, invoice, or a web order such as Autodoc). Usually from Cyprus (Greek or English), sometimes Ukraine. Today is ${iso(today())}. The user's currency is ${cur().code}.
Read: purchase date, total amount paid, and every purchased item with its part code / article number if printed and its line total (quantity × unit price, incl. VAT).
If delivery/shipping is charged, add it as its own item. Skip VAT lines, subtotals, payment and card lines; apply discounts to the item they belong to.
Translate item names into short ${lang} names (e.g. "Spark plug" -> "${lang === 'English' ? 'Spark plug' : 'Свічка запалювання'}"), keep brands and codes as is; if quantity > 1 append " ×N" to the name.
Reply with only JSON: {"date":"YYYY-MM-DD"|null,"total":number|null,"items":[{"name":string,"code":string|null,"price":number|null}],"note":string|null}
Use dot decimals, null for anything unreadable. "note" = a short ${lang} remark only if something is unclear.`;
      const r = await sampleApi.json(prompt, { images: imgs });
      if (!r || typeof r !== 'object') return false;
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(r.date || '')) && r.date <= iso(today())) { f.date.value = r.date; f.date.dispatchEvent(new Event('change')); }
      const its = Array.isArray(r.items) ? r.items.filter(i => i && (i.name || i.code)).slice(0, 40).map(i => ({ name: String(i.name || '').slice(0, 80), code: i.code ? String(i.code).slice(0, 40) : '', price: num(i.price) })) : [];
      if (!its.length && num(r.total) == null) return false;
      if (its.length) rows.innerHTML = its.map(itemRow).join('');
      const t = num(r.total); f.cost.value = t != null && Math.abs(t - sumItems(its)) > 0.009 ? (window.LANG === 'en' ? t.toFixed(2) : t.toFixed(2).replace('.', ',')) : '';
      rows.dispatchEvent(new Event('input'));
      return r.note ? String(r.note).slice(0, 200) : '';
    });
    if (rows) {   // запчастини: позиції, як у ТО; «Разом» за замовчуванням — Сума позицій
      const addB = el.querySelector('[data-x=iadd]');
      const syncAdd = () => { const last = [...rows.querySelectorAll('[name=iname]')].pop(); addB.hidden = !!last && !last.value.trim();
        const t = sumItems(readItems(f)); f.cost.placeholder = t ? eur(t).replace(/^[^\d-]+/, '') : 'Сума позицій'; };
      addB.onclick = () => { rows.insertAdjacentHTML('beforeend', itemRow()); syncAdd(); [...rows.querySelectorAll('[name=iname]')].pop()?.focus(); };
      rows.onclick = e => { if (e.target.closest('[data-x=irm]')) { e.target.closest('.irow').remove(); if (!rows.querySelector('.irow')) rows.insertAdjacentHTML('beforeend', itemRow()); syncAdd(); } };
      rows.addEventListener('input', syncAdd); syncAdd();
    }
    f.onsubmit = async e => { e.preventDefault();
      if (rows) { const items = readItems(f); if (!items.length) return toast('Додай хоча б одну позицію');
        const cost = num(f.cost.value) ?? (items.some(i => i.price != null) ? sumItems(items) : null); if (cost == null) return toast('Вкажи ціни позицій або суму');
        for (const sh of Object.values(shots)) { try { const blob = sh.isPdf ? sh.file : await shrink(sh.file, 2200); const up = await assetsApi.upload(blob);
          files.push({ id: up.id, name: 'Чек', type: up.contentType || blob.type }); } catch (err) { toast('Чек не зберігся'); } }
        const v = { ...x, id: x.id || uid(), carId: x.carId || c.id, type: 'parts', items, title: items.map(i => i.name || i.code).join(', '), date: f.date.value, cost, place: '', km: x.km === '' ? null : x.km ?? null, files };
        delete v.test; close(); put('expenses', v); return; }
      const v = { ...x, id: x.id || uid(), carId: x.carId || c.id, type: f.querySelector('input[name=type]:checked')?.value || 'other', title: f.title ? f.title.value.trim() : (x.title || ''), date: f.date.value, cost: num(f.cost.value), place: f.place ? f.place.value.trim() : x.type === 'fine' ? '' : (x.place || ''), km: f.km ? num(f.km.value) : (x.km === '' ? null : x.km ?? null), files };
      if (v.cost == null) return toast('Вкажи суму');
      delete v.test; close(); put('expenses', v); };
  });
}
let recsDoneOpen = false;
const REC_OPEN_IC = '<circle cx="12" cy="12" r="8"/>';
function recLine(r) {
  return `<div class="tl-row rec-line">
      <label class="tl-ic ${r.done ? 'tl-mot' : 'tl-open'}" title="${r.done ? 'Повернути у відкриті' : 'Позначити виконаним'}"><input type="checkbox" class="sr" data-act="rec-toggle" data-id="${esc(r.id)}"${r.done ? ' checked' : ''} aria-label="${r.done ? 'Виконано — зняти позначку' : 'Позначити виконаним'}"><svg viewBox="0 0 24 24" aria-hidden="true">${r.done ? TL_IC.mot : REC_OPEN_IC}</svg></label>
      <button class="tl-main rd-body" data-act="rec-edit" data-id="${esc(r.id)}"><b>${esc(r.text)}</b><small>${isMine(r) ? 'Моя замітка' : 'Порада СТО'} · ${fmtD(r.date)}${r.note ? ' · ' + esc(r.note) : ''}</small></button>
    </div>`;
}
/* мої замітки для СТО (що помітив сам: скрипить, стукає…) — в одному списку з рекомендаціями, з позначкою src: 'me' */
const isMine = r => r.src === 'me';
function recsBlock(c) {
  const open = D.recs.filter(r => r.carId === c.id && !r.done).sort(byDate),
    closed = D.recs.filter(r => r.carId === c.id && r.done).sort(byDate);
  const head = `<div class="row-head"><h2 class="h-pic">${hIc('fuel', HI.CLIP)}Рекомендації та замітки</h2><button class="link" data-act="rec-new">+ Додати</button></div>`;
  if (!open.length && !closed.length) return head + hint('Тут поради з СТО і твої замітки: помітив, що щось скрипить чи працює не так, запиши, щоб не забути сказати на ТО.', 'recs') + '\n  ';
  return `${head}<section class="card tl recs-card">
    ${open.length ? open.map(recLine).join('') : '<p class="muted rec-none">Відкритих записів немає.</p>'}
    ${recsDoneOpen ? closed.map(recLine).join('') : ''}
    ${closed.length ? `<button class="link more" data-act="recs-done">${recsDoneOpen ? 'Згорнути' : `Показати виконані (${closed.length})`}</button>` : ''}</section>`;
}
function recRow(r) {
  return `<div class="rec${r.done ? ' is-done' : ''}">
    <label class="rec-chk"><input type="checkbox" data-act="rec-toggle" data-id="${esc(r.id)}"${r.done ? ' checked' : ''}><span class="sr">Виконано</span></label>
    <button class="rec-body" data-act="rec-edit" data-id="${esc(r.id)}"><span>${esc(r.text)}</span><small>${fmtD(r.date)}${r.note ? ' · ' + esc(r.note) : ''}</small></button>
  </div>`;
}
function viewHistory() {
  const c = car(); const all = svcs(c);
  const als = (c.aligns || []).filter(a => a.date);
  const years = [...new Set([...all, ...als].map(s => (s.date || '').slice(0, 4)).filter(Boolean))].sort().reverse();
  const list = all.filter(s => yearF === 'all' || (s.date || '').startsWith(yearF));
  const q = norm(query).trim();
  let body;
  if (q) {
    const hits = [];
    for (const s of list) for (const i of s.items || []) if (norm(`${i.name} ${i.code}`).includes(q)) hits.push({ s, i });
    const noteHits = list.filter(s => norm(`${s.notes} ${s.invoice} ${s.garage}`).includes(q) && !hits.some(h => h.s === s));
    body = hits.length || noteHits.length ? `
      <p class="sum">Знайдено: <b>${hits.length}</b> ${hits.length ? '· ' + eur(hits.reduce((a, h) => a + (+h.i.price || 0), 0)) : ''}</p>
      <section class="card tl hits">${hits.map(h => `
        <button class="hit" data-act="svc-open" data-id="${esc(h.s.id)}">
          <span><b>${esc(h.i.name)}</b>${h.i.code ? `<small>${esc(h.i.code)}</small>` : ''}</span>
          <span class="hit-meta">${fmtD(h.s.date)}<small>${esc(km(h.s.km))}${h.i.price != null ? ' · ' + eur(h.i.price) : ''}</small></span>
        </button>`).join('')}
        ${noteHits.map(s => `<button class="hit" data-act="svc-open" data-id="${esc(s.id)}"><span><b>Запис ${esc(s.invoice || '')}</b><small>${esc(s.notes)}</small></span><span class="hit-meta">${fmtD(s.date)}<small>${esc(km(s.km))}</small></span></button>`).join('')}
      </section>` : `<p class="empty">Нічого не знайдено за «${esc(query)}».</p>`;
  } else {
    const sum = list.reduce((a, s) => a + (+s.total || 0), 0);
    const mix = [...list.map(x => ({ d: x.date || '', k: x.km, html: () => svcCard(x) })),
      ...als.filter(a => yearF === 'all' || a.date.startsWith(yearF)).map(a => ({ d: a.date, k: a.km, html: () => alignCard(a) }))]
      .sort((a, b) => b.d.localeCompare(a.d) || (b.k ?? -1) - (a.k ?? -1));
    body = `
      ${mix.length ? `<section class="card tl svc-list">${mix.slice(0, shown('svc')).map(m => m.html()).join('')}${moreBtn('svc', mix.length)}</section>` : hint('Записів ще немає. Додай перше ТО — тут з’явиться вся історія обслуговування.', 'history')}`;
  }
  return `${nextService(c)}
  ${recsBlock(c)}
  ${alignBlock(c)}
  <h2 class="h-pic">${hIc('svc', HI.HIST)}Історія обслуговування</h2>
  ${all.length ? `<div class="toolbar">
    <div class="chips-f">${['all', ...years].map(y => `<button class="fchip${yearF === y ? ' on' : ''}" data-act="year" data-id="${y}">${y === 'all' ? 'Усі роки' : y}</button>`).join('')}</div>
    <input type="search" id="q" placeholder="Пошук: фільтр салону, EKF118A, ланцюг…" value="${esc(query)}" aria-label="Пошук по історії" autocomplete="off">
  </div>` : ''}
  <div id="hres">${all.length ? body : hint('Записів ще немає. Додай перше ТО — тут з’явиться вся історія обслуговування.', 'history')}</div>
  <div class="row-head"><h2 class="h-pic">${hIc('mot', HI.LIST)}Регламент ТО</h2><button class="link" data-act="plan-new">+ Додати роботу</button></div>
  ${car().plan.length ? `<section class="card">${car().plan.map(p => `<button class="plan-row" data-act="plan-edit" data-id="${esc(p.id)}"><span>${esc(p.name)}</span><span>${[p.km ? km(p.km) : '', p.months ? p.months + ' міс' : ''].filter(Boolean).join(' / ')}</span></button>`).join('')}
    <small>Що настане раніше — кілометри чи місяці.</small></section>` : hint('Додай роботи, які робиш на ТО: масло, фільтри, свічки… Для кожної вкажи інтервал у км або місяцях — нагадування прийде за тим, що настане раніше.')}`;
}
const SVC_KINDS = { plan: 'Планове ТО', unplan: 'Непланове ТО', tuning: 'Тюнінг' };
function svcKind(s) {
  if (s.kind && SVC_KINDS[s.kind]) return s.kind;
  if (s.tuning) return 'tuning';
  const c = car(); if ((s.done || []).includes('oil') || autoDone(c, s.items || []).includes('oil')) return 'plan';
  return (s.items || []).length || (s.done || []).length || s.notes ? 'unplan' : null;
}
const kindTag = s => { const k = svcKind(s); return k ? `<span class="ktag k-${k}">${SVC_KINDS[k]}</span>` : ''; };
const PLAN_IC = {
  oil: '<path d="M12 3c-3 4-5 6.6-5 9.5a5 5 0 0 0 10 0C17 9.6 15 7 12 3z"/><path d="M10 14a2 2 0 0 0 2 2"/>',
  air: '<path d="M3 8h11a3 3 0 1 0-3-3"/><path d="M3 12h16a3 3 0 1 1-3 3"/><path d="M3 16h7"/>',
  cabin: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M8 5v14M12 5v14M16 5v14"/>',
  _: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17v3h3l5.3-5.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/>' };
function svcDoneIds(s) { const c = car(); return (s.done || []).filter(id => c.plan.some(p => p.id === id)); }
const planIcon = (id, name) => `<span class="pic-ic" title="${esc(name)}" aria-label="${esc(name)}" role="img"><svg viewBox="0 0 24 24" aria-hidden="true">${PLAN_IC[id] || PLAN_IC._}</svg></span>`;
let svcAll = false;
function svcDone(s) { const c = car(); return (s.done || []).map(id => c.plan.find(p => p.id === id)?.name).filter(Boolean); }
/* тривалість між датами: «1 р. 2 міс», без днів */
function spanYM(d1, d2) { const a = parseD(d1), b = parseD(d2); if (!a || !b) return '';
  let m = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth(); if (b.getDate() < a.getDate()) m--; if (m < 1) return 'менше місяця';
  const y = Math.floor(m / 12), r = m % 12; return [y ? y + ' р.' : '', r ? r + ' міс' : ''].filter(Boolean).join(' '); }
function alignCard(a) {
  const all = alignList(car()).slice().sort((x, y) => (x.date || '').localeCompare(y.date || '') || (x.km ?? 0) - (y.km ?? 0)), i = all.findIndex(x => x.id === a.id), nx = i > -1 ? all[i + 1] : null;
  const drove = nx ? [nx.km != null && a.km != null && nx.km >= a.km ? 'Проїхано ' + km(nx.km - a.km) : '', spanYM(a.date, nx.date)].filter(Boolean).join(' · ') : '';
  return `<button class="tl-row" id="al-${esc(a.id)}" data-act="align-open" data-id="${esc(a.id)}">
      <span class="tl-ic tl-align"><svg viewBox="0 0 24 24" aria-hidden="true">${TL_IC.align}</svg></span>
      <span class="tl-main"><span class="tl-l1"><b>Розвал-сходження</b><span class="tl-cost">${a.price != null && a.price !== '' ? eur(a.price) : ''}</span></span>${a.note ? `<small class="tl-place">${esc(a.note)}</small>` : ''}<small>${[fmtD(a.date), a.km != null ? km(a.km) : ''].filter(Boolean).map(esc).join(' · ')}</small>${drove ? `<small>${esc(drove)}</small>` : ''}</span>
    </button>`;
}
function svcCard(s) {
  const done = svcDone(s), g = (s.garage || '').split(',')[0].replace(/^EN\s+/i, '').trim();
  return `<button class="tl-row" id="s-${esc(s.id)}" data-act="svc-open" data-id="${esc(s.id)}">
      <span class="tl-ic tl-svc"><svg viewBox="0 0 24 24" aria-hidden="true">${TL_IC.svc}</svg></span>
      <span class="tl-main"><span class="tl-l1"><b>${esc(SVC_KINDS[svcKind(s)] || 'ТО')}</b><span class="tl-cost">${s.total != null ? eur(s.total) : ''}</span></span>${g ? `<small class="tl-place">${esc(g)}</small>` : ''}<small>${[fmtD(s.date), s.km != null ? km(s.km) : '', s.invoice].filter(Boolean).map(esc).join(' · ')}</small>
        ${done.length ? `<span class="svc-ics">${svcDoneIds(s).map(id => planIcon(id, car().plan.find(p => p.id === id).name)).join('')}</span>` : ''}</span>
    </button>`;
}
function svcDetail(s) {
  if (!s) return; const done = svcDone(s);
  sheet(`<div class="doc-head"><b>${SVC_KINDS[svcKind(s)] || 'ТО'}</b></div>
    ${done.length ? `<div class="chips">${svcDoneIds(s).map(id => { const n = car().plan.find(p => p.id === id).name; return `<span class="chip chip-ic"><svg viewBox="0 0 24 24" aria-hidden="true">${PLAN_IC[id] || PLAN_IC._}</svg>${esc(n)}</span>`; }).join('')}</div>` : ''}
    ${(s.items || []).length ? `<table class="items"><tbody>${s.items.map(i => `<tr><td>${esc(i.name)}${i.code ? `<small>${esc(i.code)}</small>` : ''}</td><td class="n">${i.price != null ? eur(i.price) : ''}</td></tr>`).join('')}</tbody></table>` : ''}
    <dl class="kv kv-lines"><dt>Дата</dt><dd>${fmtD(s.date)}</dd>${s.km != null ? `<dt>Пробіг</dt><dd>${esc(km(s.km))}</dd>` : ''}${s.invoice ? `<dt>Рахунок</dt><dd>${esc(s.invoice)}</dd>` : ''}${s.garage ? `<dt>СТО</dt><dd>${esc(s.garage)}</dd>` : ''}${s.total != null ? `<dt>Вартість</dt><dd><b>${eur(s.total)}</b></dd>` : ''}${s.notes ? `<dt>Примітки</dt><dd>${esc(s.notes)}</dd>` : ''}${filesRow(s.files, 'Накладна', true)}</dl>
    <div class="actions">${delBtn()}<button type="button" class="btn ghost" id="svEd">Редагувати</button><span class="sp"></span><button type="button" class="btn" data-x="cancel">Закрити</button></div>`, el => {
    el.querySelector('[data-x=del]').onclick = () => confirmBox($('#modal'), `Видалити запис ТО від ${fmtD(s.date)}?`, async () => { close(); await del('services', s.id); toast('Запис видалено'); });
    el.querySelector('#svEd').onclick = () => { close(); svcSheet(s); }; });
}
/* ---------- fuel & cost per km ---------- */
const fuelOf = c => D.fuel.filter(f => f.carId === c.id).sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.km || 0) - (b.km || 0));
function fuelStats(c, from) {
  const all = fuelOf(c).filter(f => !from || (f.date || '') >= from), wk = all.filter(f => f.km != null).sort((a, b) => a.km - b.km);
  const liters = all.reduce((a, f) => a + (+f.liters || 0), 0), spent = all.reduce((a, f) => a + (+f.total || 0), 0);
  let per100 = null, perKm = null, dist = 0;
  const fulls = wk.filter(f => f.full === true);
  let a0 = null, a1 = null;
  if (fulls.length >= 2) { a0 = fulls[0]; a1 = fulls[fulls.length - 1]; } else if (wk.length >= 2) { a0 = wk[0]; a1 = wk[wk.length - 1]; }
  if (a0 && a1) { dist = a1.km - a0.km; const rest = wk.filter(f => f.km > a0.km && f.km <= a1.km);
    if (dist > 0) { per100 = rest.reduce((a, f) => a + (+f.liters || 0), 0) / dist * 100; perKm = rest.reduce((a, f) => a + (+f.total || 0), 0) / dist; } }
  const exact = fulls.length >= 2;
  const avgPrice = liters ? spent / liters : null;
  return { all, liters, spent, per100, perKm, dist, avgPrice, exact };
}
function serviceStats(c) {
  const list = svcs(c).filter(s => s.km != null); if (list.length < 2) return { perKm: null };
  const first = list[list.length - 1], cur = curKm(c), dist = cur - first.km;
  const spent = list.filter(s => s !== first).reduce((a, s) => a + (+s.total || 0), 0);
  return { perKm: dist > 0 ? spent / dist : null, spent, dist, since: first.date };
}
const cents = v => v == null ? '—' : fmtCur(v, 3);
/* статистика за календарний рік: усі витрати ÷ кілометри за рік */
function odoPts(c) {
  const pts = odoList(c).filter(p => p.date && p.km != null).map(p => ({ t: Date.parse(p.date), km: +p.km })).sort((a, b) => a.t - b.t || a.km - b.km);
  const clean = []; for (const p of pts) if (!clean.length || p.km >= clean[clean.length - 1].km) clean.push(p); return clean;
}
function kmAt(pts, t) {
  if (!pts.length || t < pts[0].t) return null; if (t >= pts[pts.length - 1].t) return pts[pts.length - 1].km;
  for (let i = 1; i < pts.length; i++) if (t <= pts[i].t) { const a = pts[i - 1], b = pts[i]; return a.km + (b.km - a.km) * (b.t === a.t ? 0 : (t - a.t) / (b.t - a.t)); }
  return null;
}
function yearStats(c, yr) {
  const pts = odoPts(c), now = curKm(c); if (pts.length < 2 || now == null) return null;
  const Y = yr || today().getFullYear(), cur = Y === today().getFullYear();
  let t0 = new Date(Y, 0, 1).getTime(); const t1 = cur ? null : new Date(Y + 1, 0, 1).getTime();
  const partial = t0 < pts[0].t; if (partial) t0 = pts[0].t;
  const from = iso(new Date(t0)), to = cur ? null : iso(new Date(t1));
  const k0 = kmAt(pts, t0), k1 = cur ? now : kmAt(pts, t1), dist = k0 == null || k1 == null ? 0 : Math.round(k1 - k0);
  const inW = d => d && d >= from && (!to || d < to), sum = a => a.reduce((x, v) => x + (+v || 0), 0);
  const ex = D.expenses.filter(x => x.carId === c.id && inW(x.date));
  const cats = [
    { t: 'fuel', name: 'Пальне', v: sum(D.fuel.filter(f => f.carId === c.id && inW(f.date)).map(f => f.total)) },
    { t: 'svc', name: 'ТО й ремонт', v: sum(svcs(c).filter(s => inW(s.date)).map(s => s.total)) + sum((c.aligns || []).filter(a => inW(a.date)).map(a => a.price)) },
    { t: 'tire', name: 'Шини', v: sum(ex.filter(x => x.type === 'tire').map(x => x.cost)) + sum((c.tires || []).filter(t => inW(t.date)).map(t => t.cost)) },
    { t: 'tax', name: 'Документи', v: sum(D.docs.filter(d => d.carId === c.id && inW(d.from)).map(d => d.cost)) },
    { t: 'wash', name: 'Мийки', v: sum(ex.filter(x => x.type === 'wash').map(x => x.cost)) },
    { t: 'park', name: 'Паркінг', v: sum(ex.filter(x => x.type === 'parking').map(x => x.cost)) },
    { t: 'toll', name: 'Дороги', v: sum(ex.filter(x => x.type === 'toll').map(x => x.cost)) },
    { t: 'fine', name: 'Штрафи', v: sum(ex.filter(x => x.type === 'fine').map(x => x.cost)) },
    { t: 'parts', name: 'Запчастини', v: sum(ex.filter(x => x.type === 'parts').map(x => x.cost)) },
    { t: 'other', name: 'Інше', v: sum(ex.filter(x => !['wash', 'tire', 'fine', 'parking', 'toll', 'parts'].includes(x.type)).map(x => x.cost)) }
  ].filter(x => x.v > 0).sort((a, b) => b.v - a.v);
  const spent = sum(cats.map(x => x.v));
  const fuel = fuelStats(c, from); if (to) { const f2 = fuelStatsList(c, from, to); Object.assign(fuel, f2); }
  const res = { Y, cur, from, to, dist, spent, cats, perKm: dist >= 300 ? spent / dist : null, partial, fuel };
  /* на початку року даних мало — показуємо минулий рік */
  if (!yr && res.perKm == null && fuel.per100 == null) { const prev = yearStats(c, Y - 1); if (prev && (prev.perKm != null || prev.fuel.per100 != null)) return prev; }
  return res;
}
function fuelStatsList(c, from, to) {
  const saved = D.fuel; D.fuel = D.fuel.filter(f => !(f.carId === c.id) || ((f.date || '') >= from && (f.date || '') < to));
  try { return fuelStats(c, from); } finally { D.fuel = saved; }
}
function costCard(c) {
  const y = yearStats(c), f = y ? y.fuel : fuelStats(c);
  const title = `<div class="row-head"><h2 class="h-info h-pic">${hIc('mot', HI.GAUGE)}Статистика за рік<button class="info-i" data-act="stat-info" aria-label="Як рахується статистика"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><circle cx="12" cy="7.6" r=".6" fill="currentColor"/></svg></button></h2></div>`;
  if ((!y || y.perKm == null) && f.per100 == null) return title + hint('Додай ТО, заправки чи пробіг — тут з’явиться вартість кілометру та витрата пального за рік.', 'stats');
  const cons = f.per100 == null ? '—' : f.per100.toLocaleString(LOC(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '<small> л/100 км</small>';
  return `${title}<section class="card cost"><div class="cost-main">
    <div class="cost-cell"><small>Вартість кілометру</small><div class="cost-big">${y && y.perKm != null ? cents(y.perKm) : '—'}</div></div>
    <div class="cost-cell"><small>Витрата пального</small><div class="cost-big">${cons}</div></div></div></section>`;
}
function statInfo(c) {
  const pts = odoPts(c), n1 = v => v.toLocaleString(LOC(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const years = []; if (pts.length) for (let Y = today().getFullYear(); Y >= new Date(pts[0].t).getFullYear(); Y--) { const y = yearStats(c, Y); if (y && (y.perKm != null || y.fuel.per100 != null)) years.push(y); }
  sheet(`<h3>Як рахується статистика</h3>
    <ul class="ci-list muted small">
      <li><b>Вартість кілометру:</b> усі витрати за календарний рік — пальне, ТО й ремонти, шини, документи, мийки та інше — діляться на кілометри, пройдені за цей рік.</li>
      <li><b>Витрата пального:</b> літри всіх заправок між першою й останньою «до повного бака» за рік діляться на відстань між ними і множаться на 100. Перша заправка не враховується — це пальне вже було в баку.</li>
      <li><b>Кілометри за рік</b> — різниця пробігу на кінець року (або сьогодні) і на 1 січня. Якщо точної відмітки немає, пробіг оцінюється між найближчими записами: ТО, MOT, заправки.</li>
      <li>На початку року, поки даних мало, на головній показується минулий рік.</li>
      <li>Вартість кілометру за кожен рік — над шкалою в блоці «Пробіг по роках».</li>
    </ul>
    <div class="actions"><span class="sp"></span><button type="button" class="btn" data-x="cancel">Зрозуміло</button></div>`);
}
/* динаміка ціни літра по заправках */
/* ціна за літр: збережена або порахована з суми й літрів */
const fPrice = f => +f.price > 0 ? +f.price : (+f.total > 0 && +f.liters > 0 ? +f.total / +f.liters : null);
function priceChart(c) {
  const pts = fuelOf(c).filter(f => f.date && fPrice(f)).map(f => ({ t: Date.parse(f.date), p: fPrice(f), d: f.date }));
  if (pts.length < 2) return `<h2 class="h-pic">${hIc('park', ICO.chart)}Ціна пального</h2>` + hint('Після двох заправок з ціною за літр тут з’явиться графік, як змінюється ціна.', 'price');
  const W = 320, H = 150, L = 8, R = 8, T = 16, B = 22;
  let t0 = pts[0].t, t1 = pts[pts.length - 1].t; if (t1 === t0) t1 = t0 + 864e5;
  let lo = Math.min(...pts.map(x => x.p)), hi = Math.max(...pts.map(x => x.p)); const pad = Math.max((hi - lo) * .25, .02); lo -= pad; hi += pad;
  const X = t => L + (t - t0) / (t1 - t0) * (W - L - R), Y = p => T + (hi - p) / (hi - lo) * (H - T - B);
  const line = pts.map((x, i) => `${i ? 'L' : 'M'}${X(x.t).toFixed(1)},${Y(x.p).toFixed(1)}`).join('');
  const area = `${line}L${X(pts[pts.length - 1].t).toFixed(1)},${H - B}L${X(pts[0].t).toFixed(1)},${H - B}Z`;
  const first = pts[0].p, last = pts[pts.length - 1].p, diff = last - first, pct = first ? diff / first * 100 : 0;
  const mn = Math.min(...pts.map(x => x.p)), mx = Math.max(...pts.map(x => x.p));
  const avg = pts.reduce((a, x) => a + x.p, 0) / pts.length;
  const fmtS = d => { const x = parseD(d); return x ? `${String(x.getDate()).padStart(2, '0')}.${String(x.getMonth() + 1).padStart(2, '0')}.${String(x.getFullYear()).slice(2)}` : ''; };
  return `<h2 class="h-pic">${hIc('park', ICO.chart)}Ціна пального</h2><section class="card pchart">
    <div class="pc-head"><div><small>Остання</small><b>${fmtCur(last, 3)}</b></div><div class="pc-ch ${diff > 0.0005 ? 'up' : diff < -0.0005 ? 'down' : ''}">${diff > 0.0005 ? '▲' : diff < -0.0005 ? '▼' : '='} ${fmtCur(Math.abs(diff), 3)} <small>(${pct > 0 ? '+' : ''}${pct.toFixed(1).replace('.', ',')}%)</small></div></div>
    <svg class="pc-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Графік ціни пального">
      <defs><linearGradient id="pcg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".28"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
      <line x1="${L}" x2="${W - R}" y1="${Y(avg).toFixed(1)}" y2="${Y(avg).toFixed(1)}" class="pc-avg"/>
      <path d="${area}" fill="url(#pcg)"/><path d="${line}" class="pc-line"/>
      ${pts.map(x => `<circle cx="${X(x.t).toFixed(1)}" cy="${Y(x.p).toFixed(1)}" r="2.6" class="pc-dot"/>`).join('')}
    </svg>
    <div class="pc-axis"><span>${fmtS(pts[0].d)}</span><span>${fmtS(pts[pts.length - 1].d)}</span></div>
    <div class="pc-stats"><div><small>Мін.</small><b>${fmtCur(mn, 3)}</b></div><div><small>Середня</small><b>${fmtCur(avg, 3)}</b></div><div><small>Макс.</small><b>${fmtCur(mx, 3)}</b></div></div>
  </section>`;
}
function viewFuel() {
  const c = car(), f = fuelStats(c), list = [...f.all].reverse();
  const n1 = (v, d = 1) => v.toLocaleString(LOC(), { minimumFractionDigits: d, maximumFractionDigits: d });
  const tank = num(c.tankL);
  const range = tank && f.per100 ? Math.round(tank / f.per100 * 100) : null;
  const sorted = f.all.filter(x => x.km != null).sort((a, b) => a.km - b.km);
  const seg = x => { const i = sorted.indexOf(x); if (i < 1) return null; const dPrev = x.km - sorted[i - 1].km;
    if (!x.full) return dPrev > 0 ? { d: dPrev, l100: null, eurKm: null } : null;
    let j = i - 1; while (j >= 0 && !sorted[j].full) j--; if (j < 0) return dPrev > 0 ? { d: dPrev, l100: null, eurKm: null } : null;
    const span = sorted.slice(j + 1, i + 1), d = x.km - sorted[j].km; if (!(d > 0)) return null;
    const L = span.reduce((a, y) => a + (+y.liters || 0), 0), E = span.reduce((a, y) => a + (+y.total || 0), 0);
    return { d: dPrev, l100: L ? L / d * 100 : null, eurKm: E ? E / d : null, span: d !== dPrev ? d : null }; };
  return `<div class="row-head"><h2 class="h-pic">${hIc('mot', HI.GAUGE)}Статистика</h2><button class="link" data-act="fuel-new">+ Заправка</button></div>
  <section class="card stats4">
    ${tank ? `<div class="st-tank"><small>Об'єм бака</small><b>${n1(tank, 0)} л</b></div>` : `<button class="st-tank" data-act="car-edit"><small>Об'єм бака</small><b class="st-set">Вказати<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg></b></button>`}
    <div><small>Середня витрата</small><b>${f.per100 == null ? '—' : n1(f.per100) + ' л/100 км'}</b></div>
    <div><small>Пальне на 1 км</small><b>${cents(f.perKm)}</b></div>
    <div><small>Запас ходу (повний бак)</small><b>${range ? '≈ ' + km(range) : '—'}</b></div>
    <div><small>Всього</small><b>${eur(f.spent || 0)} · ${n1(f.liters, 0)} л</b></div>
  </section>
  ${!list.length ? hint('Додай першу заправку — тут з’являться середня витрата, ціна кілометру й запас ходу.', 'fuel') : `<p class="muted small">${f.exact ? 'Середня витрата рахується між першою й останньою заправкою до повного бака.' : 'Поки витрата приблизна. Щоб була точною, потрібні хоча б дві заправки з галочкою «до повного бака».'}</p>`}
  ${priceChart(c)}
  ${list.length ? `<div class="row-head"><h2 class="h-pic">${hIc('fuel', TL_IC.fuel)}Заправки</h2><button class="link" data-act="fuel-new">+ Заправка</button></div><div class="fl">${list.map(x => { const sg = seg(x);
    const cls = sg && sg.l100 != null && f.per100 != null ? (sg.l100 <= f.per100 * 1.05 ? 'good' : 'bad') : '';
    const L = x.liters != null ? n1(+x.liters, 2) + ' л' : '', P = fPrice(x) != null ? fmtCur(fPrice(x), 3) + '/л' : '';
    const eco = [sg && sg.l100 != null ? `<span class="${cls}">${n1(sg.l100)} л/100 км${sg.span ? ' <small class="fl-span">за ' + esc(km(sg.span)) + '</small>' : ''}</span>` : '', sg && sg.eurKm != null ? `<span>${esc(cents(sg.eurKm))}/км</span>` : ''].filter(Boolean);
    return `<button class="card fl-row" data-act="fuel-info" data-id="${esc(x.id)}">
      <span class="tl-ic tl-fuel"><svg viewBox="0 0 24 24" aria-hidden="true">${TL_IC.fuel}</svg></span>
      <span class="fl-main"><span class="tl-l1"><b>Заправка${sg ? ` <span class="pill fl-d">+${esc(km(sg.d))}</span>` : ''}</b><span class="tl-cost">${eur(x.total)}</span></span>
        ${x.station ? `<small class="tl-place">${esc(x.station)}</small>` : ''}
        <small>${fmtD(x.date)}${x.km != null ? ' · ' + esc(km(x.km)) : ''}</small>
        ${x.full || L || P ? `<small>${esc([x.full ? 'Повний бак' : '', L, P].filter(Boolean).join(' · '))}</small>` : ''}
        ${eco.length ? `<small class="fl-eco2">${eco.join(' · ')}</small>` : ''}
</span>
    </button>`; }).join('')}</div>
    <p class="muted small">Витрата рахується між заправками до повного бака: усі літри, залиті після попереднього повного бака, на пройдені кілометри. Для неповних заправок показано лише пробіг.</p>` : ''}`;
}
const actHandler_fuelNew = () => { const c = car(); return num(c.tankL) ? fuelSheet() : tankSheet(() => fuelSheet()); };
function tankSheet(then) {
  const c = car();
  sheet(`<form novalidate><h3>Об'єм бака</h3>${then ? '<p class="muted small">Перед першою заправкою вкажи, скільки літрів уміщує бак — від цього залежать запас ходу й перевірка заправок на помилки.</p>' : ''}
    ${input('tank', 'Літрів', c.tankL ?? '', 'number', 'inputmode="numeric" min="10" max="200" placeholder="Напр. 60"')}
    <div class="actions"><span class="sp"></span><button type="button" class="btn ghost" data-x="cancel">Скасувати</button><button class="btn">Зберегти</button></div></form>`, el => {
    el.querySelector('form').onsubmit = async e => { e.preventDefault(); const v = num(String(e.target.tank.value).replace(',', '.'));
      if (!(v >= 10 && v <= 200)) return fieldErr(e.target.tank, 'Вкажи об’єм від 10 до 200 л');
      close(); await put('cars', { ...car(), tankL: v }); if (then) setTimeout(then, 60); };
  });
}
/* розпізнавання без ключа (PWA): плитки фото неактивні, поверх — підказка, що веде в налаштування ключа */
/* ТЕСТ (лише в артефакті): імітація «ключа немає», щоб подивитися на заблоковані плитки */
const aiTest = () => !window.CARLOG_PWA && lsGet('carlog.aiLockTest') === '1';
const aiOn = () => sampleImages && !aiTest();
const aiLocked = () => !!((window.CARLOG_PWA || aiTest()) && sampleApi && assetsApi && !aiOn());
const SHOT_IC = { cam: '<svg class="shot-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/></svg>', doc: '<svg class="shot-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/></svg>' };
function lockedShots(tiles, ic) {
  return `<div class="shots-lock" data-ai-lock><div class="shots" aria-hidden="true">${tiles.map(([l, sub]) => `<div class="shot shot-off"><span class="shot-ph">${SHOT_IC[ic]}<b>${l}</b><small>${sub}</small></span></div>`).join('')}</div>
    <button type="button" class="ai-lock"><span class="ai-lock-ic"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="7.5" cy="15.5" r="4"/><path d="M10.4 12.6L20 3M16.5 6.5l3 3M14 9l2.5 2.5"/></svg></span><span class="ai-lock-t"><b>Додай ключ, щоб заповнювати з фото</b><small>Безкоштовний ключ Google Gemini — налаштування за хвилину</small></span><svg class="ai-lock-ch" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button></div>`;
}
function fuelSheet(x) {
  const c = car(), isNew = !x; x = x || { date: iso(today()), km: '', liters: '', price: '', total: '', station: '', full: false };
  const shots = { receipt: null, dash: null };
  const canAuto = !!(sampleApi && aiOn() && assetsApi);
  sheet(`<form><h3>${isNew ? 'Нова заправка' : 'Заправка ' + fmtD(x.date)}</h3>
    ${isNew && canAuto ? `<div class="shots">
      <label class="shot" data-k="receipt"><input type="file" accept="image/*" hidden><span class="shot-ph"><svg class="shot-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/></svg><b>1. Чек / колонка</b><small>Натисни, щоб додати фото</small></span></label>
      <label class="shot" data-k="dash"><input type="file" accept="image/*" hidden><span class="shot-ph"><svg class="shot-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/></svg><b>2. Одометр</b><small>Натисни, щоб додати фото</small></span></label>
    </div><p class="ai-status muted small">Сфотографуй чек або табло колонки й одометр — поля заповняться самі. Потім перевір і збережи.</p>` : isNew && aiLocked() ? lockedShots([['1. Чек / колонка', 'Фото'], ['2. Одометр', 'Фото']], 'cam') : ''}
    <div class="fs-fields"><div class="g2">${input('date', 'Дата', x.date, 'date', 'required')}${input('km', 'Пробіг, км *', isNew ? (D.fuel.filter(y => y.carId === c.id && y.km != null).sort((p, q) => q.km - p.km)[0]?.km ?? '') : x.km, 'number', 'required')}</div>
    <div class="g2">${input('liters', 'Літри', x.liters, 'number')}${input('price', `Ціна за л, ${cs()}`, x.price, 'number')}</div>
    <div class="g2">${input('total', `Сума, ${cs()}`, x.total, 'number')}${input('station', 'АЗС', x.station)}</div>
    <label class="chk"><input type="checkbox" name="full"${x.full === true ? ' checked' : ''}><span>Заправив до повного бака</span></label></div>
    ${!isNew ? filesField(x.files, 'Чек', '+ Прикріпити чек') : ''}${acts(!isNew)}</form>`, el => {
    const f = el.querySelector('form'), status = el.querySelector('.ai-status');
    el.querySelector('[data-ai-lock]')?.addEventListener('click', () => aiSheet(() => fuelSheet()));
    /* нова заправка: спершу фото чека й одометра, або «Ввести вручну» */
    const mode = m => { f.classList.toggle('fs-photo', m === 'photo'); f.classList.toggle('fs-manual', m === 'manual'); };
    if (isNew && canAuto) { mode('photo');
      const cancelB = f.querySelector('.actions [data-x="cancel"]'), manB = document.createElement('button');
      manB.type = 'button'; manB.className = 'btn ghost fs-to-man fs-ib'; manB.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg><span>Ввести вручну</span>'; f.querySelector('.actions').prepend(manB);
      const phB = document.createElement('button'); phB.type = 'button'; phB.className = 'btn ghost fs-to-photo fs-ib'; phB.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/></svg><span>Додати фото</span>'; f.querySelector('.actions').prepend(phB);
      const nx = document.createElement('button'); nx.type = 'button'; nx.className = 'btn fs-next'; nx.hidden = true; nx.textContent = 'Далі'; f.querySelector('.actions').append(nx);
      el.querySelector('.fs-to-man').onclick = () => { mode('manual'); status.textContent = ''; };
      el.querySelector('.fs-to-photo').onclick = () => { mode('photo'); refresh(); }; }
    const files = [...(x.files || [])]; if (!isNew) mountFiles(el, files);
    const dec = v => window.LANG === 'en' ? v : String(v).replace('.', ',');
    /* літри × ціна = сума: третє поле рахується з двох, які людина вводила останніми */
    let order = [];
    const calc = () => { const l = num(f.liters.value), p = num(f.price.value), t = num(f.total.value);
      const last = order.slice(-2), has = k => last.includes(k);
      const target = last.length === 2 ? ['liters', 'price', 'total'].find(k => !has(k))
        : l != null && t != null && p == null ? 'price' : l != null && p != null && t == null ? 'total' : t != null && p != null && l == null ? 'liters' : null;
      if (target === 'total' && l != null && p != null) f.total.value = dec((l * p).toFixed(2));
      else if (target === 'price' && l != null && t != null && l > 0) f.price.value = dec((t / l).toFixed(3));
      else if (target === 'liters' && t != null && p != null && p > 0) f.liters.value = dec((t / p).toFixed(2)); };
    ['liters', 'price', 'total'].forEach(k => f[k].addEventListener('input', () => { order = order.filter(o => o !== k).concat(k); calc(); }));
    /* кожне фото розпізнається одразу після додавання: на плитці — індикатор, потім ✓ або «!»; «Далі» веде до заповнених полів */
    const notes = {}, st = {};
    const nextB = isNew && canAuto ? f.querySelector('.fs-next') : null;
    const refresh = () => {
      const busyN = Object.values(st).filter(v => v === 'busy').length, okN = Object.values(st).filter(v => v === 'ok').length;
      if (nextB) nextB.hidden = !(okN && !busyN);
      if (!status || f.classList.contains('fs-manual')) return;
      status.textContent = busyN ? 'Розпізнаю фото… Якщо інтернет повільний, це може зайняти до хвилини.'
        : Object.values(st).includes('fail') ? (Object.keys(st).filter(k => st[k] === 'fail').map(k => notes[k]).find(n => /^(Помилка|Ключ|Забагато)/.test(n || '')) || 'Одне з фото не вдалося розпізнати — натисни на нього, щоб сфотографувати ще раз, або натисни «Далі» й допиши вручну.')
        : okN === 2 ? 'Готово! Натисни «Далі», щоб перевірити поля.'
        : okN ? 'Додай друге фото або натисни «Далі».'
        : 'Сфотографуй чек або табло колонки й одометр — поля заповняться самі. Потім перевір і збережи.'; };
    const setSlot = (slot, state, label) => { const ph = slot.querySelector('.shot-ph'); slot.dataset.st = state; st[slot.dataset.k] = state;
      ph.querySelector('.shot-st')?.remove();
      ph.insertAdjacentHTML('beforeend', state === 'busy' ? '<span class="shot-st busy"><i class="spin"></i></span>' : state === 'ok' ? '<span class="shot-st ok"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>' : '<span class="shot-st bad">!</span>');
      ph.querySelector('.shot-l').textContent = label; refresh(); };
    const setF = (k, v) => { if (v != null && v !== '' && f[k]) f[k].value = v; };
    const RCPT = () => `A photo for a car fuel log in Cyprus (today is ${iso(today())}). It is EITHER a fuel station receipt (Greek or English) OR a photo of the fuel pump's own display/terminal after filling.
Read: litres, price per litre and total paid (in its own currency; the user's currency is ${cur().code}), date, station brand (e.g. Petrolina, EKO, Esso, Shell, TotalEnergies, AG Petroleum).
Pump displays use LCD / seven-segment digits with a comma as decimal separator and Greek labels: ΑΞΙΑ or ΠΟΣΟ or ΣΥΝΟΛΟ = total amount in €, ΛΙΤΡΑ = litres, €/ΛΙΤΡΟ or ΤΙΜΗ = price per litre (usually 3 decimals, e.g. 1,482). English pumps: SALE/AMOUNT, LITRES/VOLUME, PRICE/LITRE. Ignore keypad digits and small print like "Vmin=5Λ".
For a pump photo the date is usually not shown — then use today's date; take the station brand from any visible logo or sign (e.g. the Shell shell).
Check: total ≈ litres × price; if one value is unreadable but the other two are clear, compute it.
Reply with only JSON: {"date":"YYYY-MM-DD"|null,"liters":number|null,"price":number|null,"total":number|null,"station":string|null,"note":string|null}
Use dot decimals. Put null for anything you cannot read; "note" = a short Ukrainian remark only if something is unclear.`;
    const DASH = `A photo of a car's instrument cluster. Read the ODOMETER total kilometres (the large total, NOT a trip meter; ignore range, temperature, clock).
Reply with only JSON: {"km":number|null,"note":string|null}. Put null if you cannot read it; "note" = a short Ukrainian remark only if something is unclear.`;
    async function recognize(slot) { const k = slot.dataset.k, img = shots[k], name = k === 'receipt' ? 'Чек' : 'Одометр';
      setSlot(slot, 'busy', 'Розпізнаю…');
      try {
        const r = await sampleApi.json(k === 'receipt' ? RCPT() : DASH, { images: [img] });
        if (shots[k] !== img) return; // фото вже замінили
        let got = false;
        if (r && typeof r === 'object') {
          if (k === 'receipt') {
            if (/^\d{4}-\d{2}-\d{2}$/.test(String(r.date || ''))) setF('date', r.date);
            ['liters', 'price', 'total'].forEach(q => { const n = num(r[q]); if (n != null) { setF(q, dec(q === 'total' ? n.toFixed(2) : n)); got = true; } });
            if (r.station) setF('station', String(r.station).slice(0, 40));
            if (got && num(r.total) == null) calc();
          } else if (num(r.km) != null) { setF('km', Math.round(num(r.km))); got = true; }
          notes[k] = r.note ? String(r.note).slice(0, 200) : '';
        }
        setSlot(slot, got ? 'ok' : 'fail', got ? name : `${name}: не розпізнано`);
      } catch (e) {
        if (shots[k] !== img) return;
        notes[k] = e && e.code === 'not_granted' ? 'Розпізнавання не дозволено — заповни поля вручну.' : e && e.code === 'rate_limited' ? 'Забагато запитів, спробуй трохи пізніше.' : e && e.code === 'bad_key' ? 'Ключ Gemini не приймається — перевір його в налаштуваннях. (' + e.message + ')' : e && e.message ? 'Помилка розпізнавання: ' + e.message : '';
        setSlot(slot, 'fail', `${name}: помилка, натисни ще раз`);
      }
    }
    el.querySelectorAll('.shot:not(.shot-off)').forEach(slot => { const inp = slot.querySelector('input');
      inp.onchange = async () => { const file = inp.files[0]; if (!file) return; inp.value = '';
        shots[slot.dataset.k] = await shrink(file, 1600);
        const u = URL.createObjectURL(shots[slot.dataset.k]); slot.classList.add('has');
        slot.querySelector('.shot-ph').innerHTML = `<img src="${u}" alt=""><small class="shot-l"></small>`;
        recognize(slot); }; });
    if (nextB) nextB.onclick = () => { mode('manual');
      const kmv = num(f.km.value), cur = curKm(c), nt = [notes.receipt, notes.dash].filter(Boolean).join(' ');
      status.textContent = (nt ? nt + ' ' : '') + (kmv != null && cur != null && kmv < cur ? `Увага: пробіг менший за останній відомий (${km(cur)}). ` : '') + 'Перевір поля й натисни «Зберегти».'; };
    armDelete(el, () => del('fuel', x.id));
    f.onsubmit = async e => { e.preventDefault();
      const v = { ...x, id: x.id || uid(), carId: x.carId || c.id, date: f.date.value, km: num(f.km.value), liters: num(f.liters.value), price: num(f.price.value), total: num(f.total.value), station: f.station.value.trim(), full: f.full.checked, files };
      if (v.km == null) return fieldErr(f.km, 'Вкажи пробіг');
      const others = D.fuel.filter(y => y.carId === c.id && y.id !== x.id && y.km != null);
      if (isNew && others.length) { const last = Math.max(...others.map(y => y.km)); if (v.km <= last) return fieldErr(f.km, `Має бути більше ніж ${km(last)}`); }
      else if (others.some(y => y.km === v.km)) return fieldErr(f.km, 'Заправка з таким пробігом уже є');
      const tank = num(c.tankL); if (tank && v.liters != null && v.liters > tank + 5) return fieldErr(f.liters, `Бак уміщує ${tank} л`);
      if (v.total == null && v.liters == null) return fieldErr(f.liters, 'Вкажи літри або суму');
      // ціна за літр потрібна для графіка: якщо є літри й сума — порахуємо самі
      if (v.price == null && v.liters && v.total != null) v.price = Math.round(v.total / v.liters * 1000) / 1000;
      if (v.total == null && v.liters != null && v.price != null) v.total = Math.round(v.liters * v.price * 100) / 100;
      close();
      if (assetsApi && shots.receipt) { try { const r = await assetsApi.upload(shots.receipt); v.files.push({ id: r.id, name: 'Чек', type: r.contentType || 'image/jpeg' }); } catch (err) { toast('Чек не зберігся'); } }
      put('fuel', v); };
  });
}
const DTYPES = [{ id: 'tax', name: 'Road tax' }, { id: 'insurance', name: 'Страховка' }, { id: 'mot', name: 'MOT' }];
const docTitle = d => (d.title || '').trim() || (DTYPES.find(x => x.id === d.type) || {}).name || 'Документ';
const docKey = d => docTitle(d).toLowerCase().replace(/\s+/g, ' ');
function docGroups(c) {
  const m = new Map();
  D.docs.filter(d => d.carId === c.id).forEach(d => { const k = docKey(d); if (!m.has(k)) m.set(k, { key: k, all: [] }); m.get(k).all.push(d); });
  return [...m.values()].map(g => { g.all.sort((a, b) => (b.to || '').localeCompare(a.to || '')); g.name = docTitle(g.all[0]); return g; })
    .sort((a, b) => (a.all[0].to || '9999').localeCompare(b.all[0].to || '9999'));
}
function docStatus(d) { if (!d || !d.to) return 'none'; const dl = daysTo(d.to); return dl < 14 ? 'bad' : dl < 30 ? 'warn' : 'ok'; }
let archOpen = false;
function viewDocs() {
  const c = car(), isExp = d => d.to && daysTo(d.to) < 0, gs = docGroups(c).filter(g => !isExp(g.all[0]));
  const arch = D.docs.filter(d => d.carId === c.id && isExp(d)).sort((a, b) => (b.to || '').localeCompare(a.to || ''));
  const archBlk = arch.length ? `<h2 class="h-pic">${hIc('other', HI.ARCH)}Архів</h2><section class="card tl arch-card">${arch.slice(0, shown('arch')).map(d => `<button class="tl-row arch-row" data-act="doc-open" data-id="${esc(d.id)}"><span class="tl-main"><b>${esc(docTitle(d))}</b><small>діяв до ${fmtD(d.to)}${d.number ? ' · ' + esc(d.number) : ''}</small></span><span class="tl-sum">${d.cost != null ? eur(d.cost) : ''}</span></button>`).join('')}${moreBtn('arch', arch.length)}</section>` : '';
  const head = `<div class="row-head"><h2 class="h-pic"><span class="tl-ic tl-tax h-ic"><svg viewBox="0 0 24 24" aria-hidden="true">${TL_IC.tax}</svg></span>Документи</h2><button class="link" data-act="doc-new">+ Документ</button></div>`;
  if (!gs.length) return head + hint('Додай документ — страховку, техогляд, дорожній податок чи будь-який інший. Назву вкажеш сам.', 'docs') + archBlk;
  return head + gs.map(t => { const all = t.all, d = all[0], st = docStatus(d), dl = daysTo(d.to);
    return `<button class="card doc doc-c" id="doc-${esc(t.key)}" data-act="doc-open" data-id="${esc(d.id)}">
      <span class="doc-head"><b>${esc(t.name)}</b><span class="badge s-${st}">${dl < 0 ? `прострочено ${-dl} дн.` : dl === 0 ? 'сьогодні' : `ще ${dl} дн.`}</span></span>
      <dl class="kv"><dt>Діє до</dt><dd><b>${fmtD(d.to)}</b></dd>${d.from ? `<dt>Видано</dt><dd>${fmtD(d.from)}</dd>` : ''}${d.number ? `<dt>Номер</dt><dd>${esc(d.number)}</dd>` : ''}</dl>
      <svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>
    </button>`; }).join('') + archBlk;
}
function docDetail(d) {
  if (!d) return; const st = docStatus(d), dl = daysTo(d.to);
  sheet(`<div class="doc-head"><b>${esc(docTitle(d))}</b><span class="badge s-${st}">${dl < 0 ? `архів · ${-dl} дн. тому` : dl === 0 ? 'сьогодні' : `ще ${dl} дн.`}</span></div>
    <dl class="kv kv-lines"><dt>Діє до</dt><dd class="dd-renew"><b>${fmtD(d.to)}</b><button type="button" class="link" id="dRn">Оновити термін</button></dd>${d.from ? `<dt>Видано</dt><dd>${fmtD(d.from)}</dd>` : ''}${d.number ? `<dt>Номер</dt><dd>${esc(d.number)}</dd>` : ''}${d.issuer ? `<dt>Ким</dt><dd>${esc(d.issuer)}</dd>` : ''}${d.cost != null ? `<dt>Сума</dt><dd>${eur(d.cost)}</dd>` : ''}${d.notes ? `<dt>Примітки</dt><dd>${esc(d.notes)}</dd>` : ''}${filesRow(d.files, 'Скан', true)}</dl>
    <div class="actions">${delBtn()}<button type="button" class="btn ghost" id="dEd">Редагувати</button><span class="sp"></span><button type="button" class="btn" data-x="cancel">Закрити</button></div>`, el => {
    el.querySelector('[data-x=del]').onclick = () => confirmBox($('#modal'), `Видалити «${docTitle(d)}» до ${fmtD(d.to)}?`, async () => { close(); await del('docs', d.id); toast('Документ видалено'); });
    el.querySelector('#dEd').onclick = () => { close(); docSheet(d); };
    el.querySelector('#dRn').onclick = () => { close(); docSheet(null, d); };
  });
}
function docSheet(d, from) {
  const isNew = !d;
  d = d || { title: from ? docTitle(from) : '', type: from?.type, from: iso(today()), to: '', number: from?.number || '', issuer: from?.issuer || '', cost: '', notes: '' };
  const canAuto = isNew && !!(sampleApi && aiOn() && assetsApi);
  const HINT = 'Додай фото або PDF документа — поля заповняться самі. Друге поле — для зворотного боку чи ще однієї сторінки. Потім перевір і збережи.';
  sheet(`<form novalidate><h3>${isNew ? (from ? 'Оновити термін: ' + esc(docTitle(from)) : 'Новий документ') : esc(docTitle(d))}</h3>
    ${canAuto ? `<div class="shots">${[['a', '1. Документ'], ['b', '2. Ще сторінка']].map(([k, l]) => `<label class="shot" data-k="${k}"><input type="file" accept="image/*,application/pdf" hidden><span class="shot-ph"><svg class="shot-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/></svg><b>${l}</b><small>Фото або PDF</small></span></label>`).join('')}</div><p class="ai-status muted small">${HINT}</p>` : isNew && aiLocked() ? lockedShots([['1. Документ', 'Фото або PDF'], ['2. Ще сторінка', 'Фото або PDF']], 'doc') : ''}
    <div class="fs-fields">${input('title', 'Назва', isNew ? d.title : docTitle(d), 'text', 'placeholder="Напр. Страховка, Техогляд" autocomplete="off"')}
    <div class="g2">${input('from', 'Видано / з', d.from, 'date')}${input('to', 'Діє до', d.to, 'date')}</div>
    <div class="g2">${input('number', 'Номер', d.number)}${input('cost', `Сума, ${cs()}`, d.cost, 'number')}</div>${input('issuer', 'Ким видано / компанія', d.issuer)}
    <label>Примітки<textarea name="notes" rows="2">${esc(d.notes)}</textarea></label>${filesField(d.files, 'Скани / фото')}</div>${acts(!isNew)}</form>`, el => {
    const files = [...(d.files || [])]; mountFiles(el, files);
    armDelete(el, () => del('docs', d.id));
    const f0 = el.querySelector('form'), shots = {};
    el.querySelector('[data-ai-lock]')?.addEventListener('click', () => aiSheet(() => docSheet(null, from)));
    if (canAuto) photoMode(f0, el, HINT, shots, async (imgs, status, mode) => {
      const lang = window.LANG === 'en' ? 'English' : 'Ukrainian';
      const prompt = `Photos/pages of a car document, usually from Cyprus (Greek or English): insurance certificate/policy, MOT (roadworthiness test) certificate, road tax (circulation licence) receipt, or something else. Today is ${iso(today())}. The user's currency is ${cur().code}.
Read: document type, start/issue date, expiry date ("valid until"), policy/certificate number, issuer (insurer or test centre, short), amount paid.
Reply with only JSON: {"type":"insurance"|"mot"|"tax"|null,"title":string|null,"from":"YYYY-MM-DD"|null,"to":"YYYY-MM-DD"|null,"number":string|null,"issuer":string|null,"cost":number|null,"note":string|null}
"title" = short ${lang} name only when type is null. Use dot decimals, null for anything unreadable. "note" = a short ${lang} remark only if something is unclear.`;
      const r = await sampleApi.json(prompt, { images: imgs });
      if (!r || typeof r !== 'object') return false;
      const f = f0, set = (k, v) => { if (v != null && v !== '' && f[k]) f[k].value = v; }, okD = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
      const t = DTYPES.find(x => x.id === r.type);
      if (t) { d.type = t.id; set('title', t.name); } else if (r.title && !f.title.value) set('title', String(r.title).slice(0, 60));
      if (okD(r.from) && r.from <= iso(today())) set('from', r.from); if (okD(r.to)) set('to', r.to);
      set('number', r.number ? String(r.number).slice(0, 40) : null); set('issuer', r.issuer ? String(r.issuer).slice(0, 60) : null); if (num(r.cost) != null) set('cost', window.LANG === 'en' ? num(r.cost).toFixed(2) : num(r.cost).toFixed(2).replace('.', ','));
      return r.note ? String(r.note).slice(0, 200) : '';
    });
    f0.onsubmit = async e => { e.preventDefault(); const f = e.target;
      const title = f.title.value.trim().replace(/\s+/g, ' ');
      if (!title) return fieldErr(f.title, 'Вкажи назву документа');
      if (!f.to.value) return fieldErr(f.to, 'Вкажи, до якої дати діє');
      if (f.from.value && f.to.value < f.from.value) return fieldErr(f.to, 'Дата «Діє до» раніше за дату видачі');
      const v = { ...d, id: d.id || uid(), carId: d.carId || car().id, title, from: f.from.value, to: f.to.value, number: f.number.value.trim(), issuer: f.issuer.value.trim(), cost: num(f.cost.value), notes: f.notes.value.trim(), files };
      for (const x of Object.values(shots)) { try { const blob = x.isPdf ? x.file : await shrink(x.file, 2200); const up = await assetsApi.upload(blob);
        files.push({ id: up.id, name: title, type: up.contentType || blob.type }); } catch (e) { toast('Файл не зберігся'); } }
      if (!v.type) delete v.type;
      close(); put('docs', v); };
  });
}
function coverSheet() {
  const c = car();
  sheet(`<div class="row-head" style="margin-top:0"><h2>Обкладинка</h2>${assetsApi ? `<button type="button" class="link" id="cvNew">${c.photoId ? 'Замінити' : '+ Додати фото'}</button>` : ''}</div>
    ${c.photoId ? `<img class="cover-prev" src="_blob/${encodeURIComponent(c.photoId)}" alt="">` : hint('Знайди якісне зображення свого авто в інтернеті й додай його тут — воно буде на обкладинці. Найкраще підходить фото збоку або спереду на однотонному фоні: тоді картка сама підбере колір під нього.')}
    <div class="actions">${c.photoId ? '<button type="button" class="btn danger" id="cvDel">Прибрати</button>' : ''}<span class="sp"></span><button type="button" class="btn" data-x="cancel">Закрити</button></div>`, el => {
    el.querySelector('#cvNew')?.addEventListener('click', () => { close(); pickPhoto(); });
    el.querySelector('#cvDel')?.addEventListener('click', () => confirmBox($('#modal'), 'Прибрати фото з обкладинки?', async () => { close(); if (await put('cars', { ...car(), photoId: null, heroBg: null, heroDark: false })) toast('Обкладинку прибрано'); })); });
}
function galBlock(c) {
  if (galOrder) return `<p class="muted small">Переставляй фото стрілками. Перше фото — перше в галереї.</p><div class="gallery editing">${galOrder.map((g, i) => `<div class="gthumb"><img src="_blob/${encodeURIComponent(g.id)}" alt="${esc(g.name || 'Фото авто')}"><span class="gnum">${i + 1}</span><div class="gmove"><button type="button" data-act="gal-mv" data-id="${i}" data-d="-1" aria-label="Перемістити раніше"${i === 0 ? ' disabled' : ''}>‹</button><button type="button" data-act="gal-mv" data-id="${i}" data-d="1" aria-label="Перемістити далі"${i === galOrder.length - 1 ? ' disabled' : ''}>›</button></div></div>`).join('')}</div>
    <div class="actions"><button type="button" class="btn ghost" data-act="gal-cancel">Скасувати</button><span class="sp"></span><button type="button" class="btn" data-act="gal-save">Готово</button></div>`;
  return `${(c.gallery || []).length ? `<div class="gallery">${c.gallery.map(g => `<button class="gthumb" data-file="${esc(g.id)}" data-ftype="image/jpeg" data-fname="${esc(g.name || 'Фото')}" data-gal="1"><img src="_blob/${encodeURIComponent(g.id)}" alt="${esc(g.name || 'Фото авто')}" loading="lazy"></button>`).join('')}</div>` : hint(assetsApi ? 'Додай кілька фото свого авто — вони збережуться тут.' : 'Фото ще немає.')}
    ${assetsApi ? '<button type="button" class="att-add gal-add" data-act="gal-add">+ Додати фото</button>' : ''}`;
}
let galSheetOn = false;
function galActs(c) { return !galOrder && (c.gallery || []).length > 1 ? '<span class="sp"></span><button type="button" class="btn ghost" data-act="gal-order">Змінити порядок</button>' : ''; }
function galSheet() { galSheetOn = true; const c = car(); sheet(`<h3>Галерея</h3><div class="galsheet">${galBlock(c)}</div><div class="actions galacts"${galActs(c) ? '' : ' hidden'}>${galActs(c)}</div><div class="actions"><button type="button" class="btn ghost" data-x="cancel">Скасувати</button></div>`); }
/* ---------- шини ---------- */
const SEASONS = { summer: 'Літні', winter: 'Зимові', all: 'Всесезонні' };
const ROT_KM = 10000;
function dotAge(dot) { const m = /^(\d{2})(\d{2})$/.exec(String(dot || '').trim()); if (!m) return null;
  const w = +m[1], y = 2000 + +m[2]; if (w < 1 || w > 53) return null;
  return (Date.now() - new Date(y, 0, 1 + (w - 1) * 7)) / (365.25 * 864e5); }
const yrs = v => { const n = Math.floor(v), m = Math.round((v - n) * 12); return n ? `${n} р.${m ? ' ' + m + ' міс' : ''}` : `${m} міс`; };
/* періоди, коли комплект стояв на авто: збережені + поточний відкритий */
const tName = t => [t.brand, t.size].filter(Boolean).join(' ') || 'Шини';
function tPeriods(t, now) {
  const ps = [...(t.periods || [])];
  if (!t.stored && !t.removedDate) ps.push({ from: t.swapDate || t.date, fromKm: t.mountKm ?? t.km, to: null, toKm: now, open: true });
  return ps;
}
function tireKm(t, now) { if (!t) return null; let sum = t.kmUsed || 0, any = t.kmUsed != null;
  tPeriods(t, now).forEach(p => { if (p.fromKm != null && p.toKm != null) { sum += Math.max(0, p.toKm - p.fromKm); any = true; } });
  return any || t.stored ? sum : null; }
const durTxt = days => { if (days == null || days < 0) return ''; if (days < 31) return days + ' дн.'; const m = Math.round(days / 30.44); return m < 12 ? m + ' міс' : yrs(days / 365.25); };
const daysBetween = (a, b) => a ? Math.max(0, Math.round(((b ? Date.parse(b) : Date.now()) - Date.parse(a)) / 864e5)) : null;
const closeP = (t, now) => (!t.stored && !t.removedDate) ? [...(t.periods || []), { from: t.swapDate || t.date, fromKm: t.mountKm ?? t.km, to: iso(today()), toKm: now }] : (t.periods || []);
const isWinterTime = d => { const m = d.getMonth() + 1, day = d.getDate(); return m > 10 || m < 4 || (m === 10 && day >= 15) || (m === 4 && day < 15); };
const swapTitle = t => t?.season === 'winter' ? 'Заміна гуми на зимову' : t?.season === 'summer' ? 'Заміна гуми на літню' : 'Перевзування шин';
function tireSwap(c) {
  const all = c.tires || [], cur = all.find(t => !t.removedDate && !t.stored), st = all.find(t => !t.removedDate && t.stored), now = curKm(c);
  if (!st) return;
  const last = D.expenses.filter(x => x.carId === c.id && x.type === 'tire').sort(byDate)[0];
  sheet(`<form novalidate><h3>${cur ? swapTitle(st) : 'Встановити шини'}</h3>
    <p class="muted small">Ставимо ${esc(st.brand || 'інший комплект')}${cur ? `, ${esc(cur.brand || 'поточні')} — на зберігання` : ''}. Вартість шиномонтажу піде у витрати й хронологію.</p>
    <div class="g2">${input('date', 'Дата', iso(today()), 'date')}${input('km', 'Пробіг, км', now ?? '', 'number', 'inputmode="numeric"')}</div>
    <div class="g2">${input('place', 'Назва шиномонтажу', last?.place || '', 'text')}${input('cost', `Вартість заміни, ${cs()}`, '', 'number', 'inputmode="decimal" step="0.01"')}</div>
    <div class="actions"><span class="sp"></span><button type="button" class="btn ghost" data-x="cancel">Скасувати</button><button class="btn">${cur ? 'Перевзути' : 'Встановити'}</button></div></form>`, el => {
    el.querySelector('form').onsubmit = async e => { e.preventDefault(); const f = e.target;
      if (!f.date.value) return fieldErr(f.date, 'Вкажи дату');
      const d = f.date.value, k = num(f.km.value) ?? now, cost = num(String(f.cost.value).replace(',', '.'));
      const tires = all.map(t => {
        if (cur && t.id === cur.id) { const ps = [...(t.periods || []), { from: t.swapDate || t.date, fromKm: t.mountKm ?? t.km, to: d, toKm: k }]; return { ...t, stored: true, periods: ps, mountKm: null, swapDate: null }; }
        if (t.id === st.id) return { ...t, stored: false, mountKm: k, swapDate: d };
        return t; });
      close();
      if (await put('cars', { ...car(), tires })) {
        await put('expenses', { id: uid(), carId: c.id, type: 'tire', title: swapTitle(st), date: d, cost, place: f.place.value.trim(), km: k, swapFor: st.id });
        toast('Перевзуто'); }
    };
  });
}
/* сезонне нагадування: є комплект на зберіганні іншого сезону */
let seasonShown = false;
function maybeSeason(c) {
  if (seasonShown || !c || !$('#modal').hidden) return;
  const all = c.tires || [], cur = all.find(t => !t.removedDate && !t.stored), st = all.find(t => !t.removedDate && t.stored);
  if (!cur || !st) return;
  const w = isWinterTime(new Date()), need = w ? (cur.season === 'summer' && st.season === 'winter') : (cur.season === 'winter' && st.season === 'summer');
  if (!need) return;
  const key = 'mojeavto.season.' + c.id + '.' + (w ? 'w' : 's') + new Date().getFullYear(), today_ = iso(new Date());
  try { if (localStorage.getItem(key) === today_ || localStorage.getItem(key) === 'done') return; } catch (e) {}
  seasonShown = true;
  sheet(`<div class="remind"><span class="toast-ic" aria-hidden="true"><svg viewBox="0 0 24 24">${w ? '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/>' : '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'}</svg></span>
    <h3>Пора на ${w ? 'зимові' : 'літні'} шини</h3>
    <p class="muted">Зараз стоять ${esc(SEASONS[cur.season].toLowerCase())}. На зберіганні: ${esc(tName(st))}${st.place ? ' · ' + esc(st.place) : ''}</p></div>
    <div class="actions"><button type="button" class="btn ghost" id="snLater">Нагадати завтра</button><span class="sp"></span><button type="button" class="btn" id="snSwap">Перевзути</button></div>`, el => {
    el.querySelector('#snLater').onclick = () => { try { localStorage.setItem(key, today_); } catch (e) {} close(); };
    el.querySelector('#snSwap').onclick = () => { try { localStorage.setItem(key, 'done'); } catch (e) {} close(); setTimeout(() => tireSwap(car()), 60); };
  });
}
let tiresOpen = false, tHistOpen = false;
function tireSet(t, mounted, now) {
  const kmOn = tireKm(t, now);
  return `<div class="tset" data-act="tire-open" data-id="${esc(t.id)}" role="button" tabindex="0">
    <div class="tset-head"><div class="tset-row"><b class="tset-name">${esc(t.brand || 'Шини')}</b>${t.season ? `<span class="ktag k-plan">${SEASONS[t.season]}</span>` : ''}</div>
      <small class="muted">${[mounted ? 'Встановлені зараз' : 'На зберіганні', !mounted && t.place].filter(Boolean).map(esc).join(' · ')}</small></div>
    <dl class="kv kv-lines">
      ${mounted ? `<dt>Встановлено</dt><dd>${fmtD(t.swapDate || t.date)}${(t.mountKm ?? t.km) != null ? ' · ' + esc(km(t.mountKm ?? t.km)) : ''}</dd>` : ''}
      <dt>Пробіг на них</dt><dd><b>${kmOn != null ? esc(km(kmOn)) : '—'}</b></dd>
    </dl></div>`;
}
/* «+ Додати»: що саме — замість якого комплекту чи другий на зберігання */
function tireAdd(c) {
  const all = c.tires || [], cur = all.find(t => !t.removedDate && !t.stored), st = all.find(t => !t.removedDate && t.stored);
  if (!cur && !st) return tireSheet();
  const nm = t => esc(t.brand || 'Шини') + (t.season ? ' · ' + SEASONS[t.season].toLowerCase() : '');
  const opts = [
    cur && [`r:${cur.id}`, 'Нові шини замість поточних', nm(cur) + ' підуть в історію'],
    st && [`r:${st.id}`, 'Замінити комплект на зберіганні', nm(st) + ' підуть в історію'],
    !st && ['stored', 'Другий комплект', 'Наприклад, зимові — лежать на зберіганні'],
    !cur && ['mount', 'Встановлені зараз', 'Шини, які стоять на авто']].filter(Boolean);
  sheet(`<h3>Додати шини</h3><div class="card tl t-opts">${opts.map(([k, a, b]) => `<button type="button" class="t-opt" data-k="${k}"><b>${a}</b><small class="muted">${b}</small></button>`).join('')}</div>
    <div class="actions"><span class="sp"></span><button type="button" class="btn ghost" data-x="cancel">Скасувати</button></div>`, el => {
    el.querySelectorAll('.t-opt').forEach(b => b.onclick = () => { const k = b.dataset.k; close();
      setTimeout(() => { if (k === 'stored') tireSheet(null, null, true); else if (k === 'mount') tireSheet();
        else { const t = all.find(x => x.id === k.slice(2)); tireSheet(null, t, t.stored); } }, 50); });
  });
}
function tireDetail(t) {
  if (!t) return; const c = car(), now = curKm(c), mounted = !t.stored && !t.removedDate, kmOn = tireKm(t, now), age = dotAge(t.dot), ageSt = age == null ? '' : age >= 6 ? 'bad' : age >= 5 ? 'warn' : 'ok';
  const first = [t.date, ...(t.periods || []).map(p => p.from)].filter(Boolean).sort()[0];
  sheet(`<div class="doc-head"><b>${esc(t.brand || 'Шини')}</b></div>
    <dl class="kv kv-lines">
      <dt>Статус</dt><dd>${t.removedDate ? 'Замінені ' + fmtD(t.removedDate) : mounted ? 'Встановлені зараз' : 'На зберіганні' + (t.place ? ' · ' + esc(t.place) : '')}</dd>
      ${t.season ? `<dt>Сезон</dt><dd>${SEASONS[t.season]}</dd>` : ''}
      ${t.stored && t.date ? `<dt>Куплено</dt><dd>${fmtD(t.date)}</dd>` : ''}
      ${t.size ? `<dt>Розмір</dt><dd>${esc(t.size)}</dd>` : ''}
      ${mounted ? `<dt>Встановлено</dt><dd>${fmtD(t.swapDate || t.date)}${(t.mountKm ?? t.km) != null ? ' · ' + esc(km(t.mountKm ?? t.km)) : ''}</dd>` : ''}
      ${first && first !== (t.swapDate || t.date) ? `<dt>Вперше</dt><dd>${fmtD(first)}</dd>` : ''}
      <dt>Пробіг на них</dt><dd><b>${kmOn != null ? esc(km(kmOn)) : '—'}</b></dd>
      <dt>Вік</dt><dd>${age == null ? '<span class="muted">вкажи DOT-код</span>' : `<span class="tag-st s-${ageSt}">${yrs(age)}</span><small class="muted">&nbsp;· DOT ${esc(t.dot)}</small>`}</dd>
      ${t.cost != null && t.cost !== '' ? `<dt>Вартість</dt><dd>${eur(t.cost)}</dd>` : ''}
    </dl>
    <div class="actions">${delBtn()}${t.stored && !t.removedDate && !(c.tires || []).some(x => !x.stored && !x.removedDate) ? '<button type="button" class="btn ghost t-mount" id="tMount">Встановити на авто</button>' : ''}<button type="button" class="btn ghost" id="tEd">Редагувати</button><span class="sp"></span><button type="button" class="btn" data-x="cancel">Закрити</button></div>`, el => {
    el.querySelector('#tMount')?.addEventListener('click', () => { close(); setTimeout(() => tireSwap(car()), 50); });
    el.querySelector('[data-x=del]').onclick = () => confirmBox($('#modal'), `Видалити шини «${t.brand || 'Шини'}»?`, async () => { close(); if (await put('cars', { ...car(), tires: (car().tires || []).filter(x => x.id !== t.id) })) toast('Шини видалено'); });
    el.querySelector('#tEd').onclick = () => { close(); setTimeout(() => tireSheet(t), 50); };
  });
}
function tiresBlock(c) {
  const all = c.tires || [], cur = all.find(t => !t.removedDate && !t.stored), stored = all.find(t => !t.removedDate && t.stored), now = curKm(c);
  const head = `<div class="row-head"><h2 class="h-pic">${hIc('tire', TL_IC.tire)}Шини</h2><button class="link" data-act="tire-new">+ Додати</button></div>`;
  if (!cur && !stored) return head + hint('Додай шини, які стоять зараз: марку, розмір, сезон і рік з DOT-коду. Тут буде видно пробіг на них і вік.', 'tire');
  /* історія: усі періоди, коли комплекти стояли на авто */
  const hist = all.filter(t => t.removedDate).map(t => ({ t, from: [t.date, ...(t.periods || []).map(p => p.from)].filter(Boolean).sort()[0], to: t.removedDate, kmT: tireKm(t, now) }))
    .sort((x, y) => (y.to || '').localeCompare(x.to || ''));
  const histRows = hist.map(({ t, from, to, kmT }) => `<div class="th-row"><span class="th-main"><b>${esc(t.brand || 'Шини')}</b>
      <small>${t.season ? `<span class="ktag k-plan">${SEASONS[t.season]}</span>` : ''}${from ? fmtD(from) + ' – ' : 'знято '}${fmtD(to)}</small></span>
      <span class="th-km">${kmT != null ? esc(km(kmT)) : '—'}<small>${from ? durTxt(daysBetween(from, to)) : ''}</small></span></div>`).join('');
  return head + `<section class="card tires tires-one">
    ${cur ? tireSet(cur, true, now) : ''}
    ${cur && stored ? `<div class="tswap"><span></span><button class="tswap-btn" data-act="tire-swap" aria-label="Перевзути"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16M7 20l-3-3M7 20l3-3M17 20V4M17 4l-3 3M17 4l3 3"/></svg>Перевзути</button><span></span></div>` : ''}
    ${stored ? tireSet(stored, false, now) : ''}
  </section>
  ${hist.length ? `<section class="card tl th-card"><div class="th-title">Історія шин</div>${tHistOpen ? histRows : ''}<button class="link more" data-act="thist-toggle">${tHistOpen ? 'Згорнути' : `Показати історію (${hist.length})`}</button></section>` : ''}`;
}
const ALIGN_RE = /розвал|сходжен|alignment|geometr|ευθυγρ/i;
function alignList(c) {
  const hid = c.alignHidden || [];
  const fromSvc = svcs(c).filter(s => !hid.includes(s.id) && (s.items || []).some(i => ALIGN_RE.test(i.name || '')))
    .map(s => ({ id: 'svc:' + s.id, svcId: s.id, date: s.date, km: s.km, price: s.items.find(i => ALIGN_RE.test(i.name || ''))?.price, src: s.invoice ? 'Накладна ' + s.invoice : 'Запис ТО' }));
  return [...fromSvc, ...(c.aligns || []).map(a => ({ ...a, manual: true, src: 'Вручну' }))].sort((x, y) => (y.date || '').localeCompare(x.date || '') || (y.km ?? -1) - (x.km ?? -1));
}
let alOpen = false;
function alignBlock(c) {
  const list = alignList(c);
  const head = `<div class="row-head"><h2 class="h-pic">${hIc('align', TL_IC.align)}Розвал-сходження</h2><button class="link" data-act="align-new">+ Додати</button></div>`;
  if (!list.length) return head + hint('Тут з’явиться останній розвал-сходження: дата підтягнеться з накладної ТО або додай вручну.', 'align');
  const s = list[0], d = Math.floor((Date.now() - Date.parse(s.date)) / 864e5);
  const ago = d < 1 ? 'сьогодні' : d < 31 ? d + ' дн. тому' : d < 365 ? Math.round(d / 30.4) + ' міс тому' : (d / 365.25).toFixed(1).replace('.', ',') + ' р. тому';
  const on = curKm(c) != null && s.km != null ? curKm(c) - s.km : null;
  const nowKm = curKm(c), drove = i => { const x = list[i], nx = i > 0 ? list[i - 1].km : nowKm; return x.km != null && nx != null && nx >= x.km ? nx - x.km : null; };
  const hist = list.slice(1), rows = (alOpen ? hist : hist.slice(0, 5)).map((x, j) => { const i = j + 1; return `<button class="tl-row" data-act="align-open" data-id="${esc(x.id)}">
      <span class="tl-ic tl-align"><svg viewBox="0 0 24 24" aria-hidden="true">${TL_IC.align}</svg></span>
      <span class="tl-main"><b>Розвал-сходження</b><small>${fmtD(x.date)}${x.manual ? '' : ' · з ТО'}</small></span>
      <span class="al-r"><b>${drove(i) != null ? esc(km(drove(i))) : '—'}</b><small>${x.price != null && x.price !== '' ? eur(x.price) : ''}</small></span></button>`; }).join('');
  return head + `<section class="card tl align-card">
    <dl class="kv kv-lines al-cur" data-act="align-open" data-id="${esc(s.id)}" role="button" tabindex="0">
      <dt>Останній</dt><dd><span class="al-when">${fmtD(s.date)}<small class="muted">${ago}</small></span></dd>
      ${s.km != null ? `<dt>Пробіг</dt><dd><span class="al-when"><b>${on != null ? esc(km(on)) + ' після розвалу' : esc(km(s.km))}</b>${on != null ? `<small class="muted">зроблено на ${esc(km(s.km))}</small>` : ''}</span></dd>` : ''}
    </dl>${hist.length ? `<button type="button" class="al-more" data-act="align-hist">Переглянути історію розвал-сходження<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>` : ''}</section>`;
}
function alignSheet(a) {
  const c = car(), isNew = !a, fromSvc = a && !a.manual;
  a = a || { date: iso(today()), km: curKm(c) ?? '', price: '', note: '' };
  sheet(`<form novalidate><h3>${isNew ? 'Розвал-сходження' : 'Розвал-сходження · ' + fmtD(a.date)}</h3>
    ${fromSvc ? `<p class="muted small">Взято з «${esc(a.src)}». Видалення лише сховає його тут — сам запис ТО лишиться.</p>` : ''}
    <div class="g2">${input('date', 'Дата', a.date, 'date', fromSvc ? 'disabled' : '')}${input('km', 'Пробіг, км', a.km, 'number', fromSvc ? 'disabled' : '')}</div>
    <div class="g2">${input('price', `Вартість, ${cs()}`, a.price, 'number', fromSvc ? 'disabled' : '')}${input('note', 'Де робили', a.note || '', 'text', fromSvc ? 'disabled' : '')}</div>
    <div class="actions">${isNew ? '' : delBtn()}<span class="sp"></span><button type="button" class="btn${fromSvc ? '' : ' ghost'}" data-x="cancel">${fromSvc ? 'Закрити' : 'Скасувати'}</button>${fromSvc ? '' : '<button class="btn">Зберегти</button>'}</div></form>`, el => {
    el.querySelector('[data-x=del]')?.addEventListener('click', () => confirmBox($('#modal'), `Видалити розвал-сходження від ${fmtD(a.date)}?`, async () => {
      close(); const cc = car();
      if (fromSvc) await put('cars', { ...cc, alignHidden: [...(cc.alignHidden || []), a.svcId] });
      else await put('cars', { ...cc, aligns: (cc.aligns || []).filter(x => x.id !== a.id) });
      toast('Видалено'); }));
    el.querySelector('form').onsubmit = async e => { e.preventDefault(); if (fromSvc) return; const f = e.target;
      if (!f.date.value) return fieldErr(f.date, 'Вкажи дату');
      const v = { id: a.id || uid(), date: f.date.value, km: num(f.km.value), price: num(f.price.value), note: f.note.value.trim() };
      const cc = car(); close();
      if (await put('cars', { ...cc, aligns: [...(cc.aligns || []).filter(x => x.id !== v.id), v] })) toast('Розвал-сходження записано'); };
  });
}
function tireSheet(t, replace, asStored) {
  const c = car(), isNew = !t, now = curKm(c), storedMode = asStored || t?.stored;
  t = t || { brand: '', size: replace?.size || '', season: replace?.season || '', dot: '', date: iso(today()), km: now ?? '', cost: '' };
  sheet(`<form novalidate><h3>${replace ? 'Нові шини' + (storedMode ? ' (на зберігання)' : '') : storedMode ? 'Комплект на зберіганні' : 'Шини'}</h3>
    ${replace ? `<p class="muted small">${esc(tName(replace))} підуть в історію шин.</p>` : ''}
    <div class="g2">${input('brand', 'Марка, модель', t.brand)}${input('size', 'Розмір', t.size, 'text', 'placeholder="205/55 R16" autocapitalize="characters" autocomplete="off" inputmode="numeric" class="upper"')}</div>
    <div class="g2"><label>Сезон<select name="season"><option value="">—</option>${Object.entries(SEASONS).map(([v, n]) => `<option value="${v}"${t.season === v ? ' selected' : ''}>${n}</option>`).join('')}</select></label>${input('dot', 'DOT (тиждень+рік)', t.dot, 'text', 'inputmode="numeric" maxlength="4" placeholder="2422"')}</div>
    ${storedMode ? `<div class="g2">${input('place', 'Де зберігаються', t.place, 'text', 'placeholder="Гараж"')}${input('kmUsed', 'Вже проїхав на них, км', t.kmUsed, 'number')}</div>
    <div class="g2">${input('date', 'Дата купівлі', t.date || '', 'date')}${input('cost', `Вартість, ${cs()}`, t.cost, 'number')}</div>` : `<div class="g2">${input('date', 'Встановлено', t.swapDate || t.date, 'date')}${input('km', 'Пробіг при встановленні', t.mountKm ?? t.km, 'number')}</div>${t.swapDate ? input('buy', 'Дата купівлі', t.date || '', 'date') : ''}`}
    ${storedMode ? '' : input('cost', `Вартість комплекту, ${cs()}`, t.cost, 'number')}
    <small class="fs-note">DOT — останні 4 цифри на боковині шини: 2422 = 24-й тиждень 2022 року.</small>${acts(!isNew)}</form>`, el => {
    armDelete(el, async () => { await put('cars', { ...car(), tires: (car().tires || []).filter(x => x.id !== t.id) }); });
    sizeMask(el.querySelector('input[name=size]'));
    el.querySelector('form').onsubmit = async e => { e.preventDefault(); const f = e.target;
      if (f.dot.value && dotAge(f.dot.value) == null) return fieldErr(f.dot, '4 цифри: тиждень і рік, напр. 2422');
      const v = { ...t, id: t.id || uid(), brand: f.brand.value.trim(), size: f.size.value.trim().toUpperCase(), season: f.season.value || null, dot: f.dot.value.trim(), cost: num(f.cost.value) };
      if (storedMode) Object.assign(v, { stored: true, place: f.place.value.trim(), kmUsed: num(f.kmUsed.value) ?? 0, date: f.date.value || null }); else if (t.swapDate) Object.assign(v, { swapDate: f.date.value, mountKm: num(f.km.value), date: f.buy.value || t.date }); else Object.assign(v, { date: f.date.value, km: num(f.km.value) });
      let tires = (car().tires || []).filter(x => x.id !== v.id);
      if (replace) tires = tires.map(x => x.id === replace.id ? { ...x, periods: closeP(x, now), removedDate: iso(today()), removedKm: x.stored ? null : now } : x);
      /* перевзування: дата/пробіг у записі шиномонтажу йдуть слідом */
      if (t.swapDate && (v.swapDate !== t.swapDate || v.mountKm !== t.mountKm)) {
        const ex = D.expenses.find(x => x.carId === (t.carId || car().id) && x.type === 'tire' && (x.swapFor === t.id || (!x.swapFor && x.date === t.swapDate && (x.km == null || x.km === t.mountKm))));
        if (ex) put('expenses', { ...ex, date: v.swapDate, km: v.mountKm ?? ex.km, swapFor: t.id }); }
      close(); if (await put('cars', { ...car(), tires: [...tires, v] })) toast(replace ? (storedMode ? 'Комплект замінено' : 'Нові шини встановлено') : 'Шини збережено'); };
  });
}
/* ---------- доступ до авто для сім'ї ---------- */
const SHARE_IC = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"/><path d="M16 5.2a3 3 0 0 1 0 5.6M18 14.3c1.4.7 2.3 2.4 2.5 4.7"/></svg>';
function memRow(m, me, admin, demo) {
  const who = m.name || m.email || 'Учасник', isMe = m.user_id === me;
  return `<div class="mem-row"><span class="mem-av">${esc(who.trim()[0]?.toUpperCase() || '?')}</span>
    <span class="mem-who"><b>${esc(who)}${isMe ? ' <i>· ти</i>' : ''}</b>${m.name && m.email ? `<small>${esc(m.email)}</small>` : ''}</span>
    <span class="mem-role${m.role === 'owner' ? ' adm' : ''}">${m.role === 'owner' ? 'Адмін' : 'Учасник'}</span>
    ${admin && !isMe && m.role !== 'owner' && !demo ? `<button class="mem-x" data-act="mem-del" data-id="${esc(m.user_id)}" aria-label="Прибрати доступ"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>` : ''}</div>`;
}
function accessSheet(c) {
  const C = window.CarlogCloud, u = C?.user(); let body;
  if (!C) body = `${memRow({ user_id: 'me', name: 'Ти', role: 'owner' }, '', true, true)}
      <p class="muted small share-hint">Поділись авто з родиною: вони бачитимуть усі записи цього авто й зможуть додавати свої.</p>
      <div class="actions"><button type="button" class="btn ghost" data-x="cancel">Закрити</button><span class="sp"></span><button type="button" class="btn share-btn" data-act="share">${SHARE_IC}Поділитися</button></div>`;
  else if (!u) body = `<p class="muted small share-hint">Щоб ділитися авто з родиною, увійди через Google — тоді дані будуть у хмарі.</p>
      <div class="actions"><button type="button" class="btn ghost" data-x="cancel">Закрити</button><span class="sp"></span><button type="button" class="btn" data-act="share-login">Увійти</button></div>`;
  else {
    let list = C.members(c.id); const admin = isAdmin(c.id);
    if (!list.length) { const md = u.user_metadata || {}; list = [{ user_id: u.id, role: 'owner', name: md.full_name || md.name || '', email: u.email }]; }
    list = [...list].sort((a, b) => (a.role === 'owner' ? 0 : 1) - (b.role === 'owner' ? 0 : 1));
    body = `${list.map(m => memRow(m, u.id, admin)).join('')}
      <p class="muted small share-hint">${admin ? (list.length > 1 ? 'Учасники бачать усі записи цього авто й додають свої. Редагувати й видаляти можуть лише власні записи.' : 'Поділись авто з родиною: вони бачитимуть усі записи цього авто й зможуть додавати свої.') : 'Ти учасник: бачиш усі записи цього авто, редагувати й видаляти можеш лише свої.'}</p>
      <div class="actions">${admin ? '' : '<button type="button" class="btn danger" data-act="car-leave">Вийти з авто</button>'}<span class="sp"></span><button type="button" class="btn ghost" data-x="cancel">Закрити</button>${admin ? `<button type="button" class="btn share-btn" data-act="share">${SHARE_IC}Поділитися</button>` : ''}</div>`;
  }
  sheet(`<h3>Доступ до авто</h3><p class="muted small acc-car">${esc(carName(c))}</p><div class="share-list">${body}</div>`, el => {
    el.addEventListener('click', e => { if (e.target.closest('[data-act]')) actHandler(e); });
  });
}
const shareErr = e => ({ no_sql: 'Спершу потрібно оновити базу даних (SQL з інструкції)', not_admin: 'Ділитися може лише адмін авто', not_found: 'Запрошення не знайдено', used: 'Це запрошення вже використали — попроси нове', expired: 'Запрошення застаріло — попроси нове' }[e?.code] || 'Не вдалося — перевір інтернет');
async function shareCar(c) {
  const C = window.CarlogCloud;
  if (!C) return toast('Ділитися можна в застосунку CarLOG');
  if (!C.user()) return accountSheet();
  if (!navigator.onLine) return toast('Немає мережі — не вдалося створити запрошення');
  let url; try { url = await C.createInvite(c.id); } catch (e) { return toast(shareErr(e)); }
  const code = (url.split('join=')[1] || '').toUpperCase();
  const text = `Запрошую до авто «${carName(c)}» у CarLOG. Код запрошення: ${code} — введи його в CarLOG: «Різне» → «Маю код запрошення». Або відкрий посилання:`;
  sheet(`<h3>Поділитися авто</h3>
    <p class="muted small">Надішли код або посилання тому, кому хочеш дати доступ. Діє один раз, 7 днів.</p>
    <div class="share-code" aria-label="Код запрошення">${esc(code)}</div>
    <p class="muted small share-code-hint">Ввести код: CarLOG → «Різне» → «Маю код запрошення»</p>
    <div class="share-link"><input readonly value="${esc(url)}" aria-label="Посилання-запрошення"></div>
    <div class="actions"><button type="button" class="btn ghost" data-x="cancel">Закрити</button><span class="sp"></span>
      <button type="button" class="btn ghost" id="shCopy">Копіювати</button>${navigator.share ? '<button type="button" class="btn" id="shGo">Надіслати</button>' : ''}</div>`, el => {
    el.querySelector('#shCopy').onclick = async () => { try { await navigator.clipboard.writeText(`${text} ${url}`); toast('Скопійовано'); } catch (e) { const i = el.querySelector('input'); i.select(); document.execCommand?.('copy'); toast('Посилання скопійовано'); } };
    const g = el.querySelector('#shGo'); if (g) g.onclick = async () => { try { await navigator.share({ title: 'CarLOG', text, url }); close(); } catch (e) {} };
  });
}
function memDelSheet(c, uid) {
  const m = window.CarlogCloud?.members(c.id).find(x => x.user_id === uid); if (!m) return;
  sheet(`<h3>Прибрати доступ?</h3><p class="muted small">${esc(m.name || m.email || 'Учасник')} більше не бачитиме «${esc(carName(c))}». Записи, які він додав, залишаться.</p>
    <div class="actions"><button type="button" class="btn ghost" data-x="cancel">Скасувати</button><span class="sp"></span><button type="button" class="btn danger" id="mdGo">Прибрати</button></div>`, el => {
    el.querySelector('#mdGo').onclick = async () => { close(); try { await window.CarlogCloud.removeMember(c.id, uid); toast('Доступ прибрано'); render(); accessSheet(c); } catch (e) { toast(shareErr(e)); } };
  });
}
function leaveSheet(c) {
  sheet(`<h3>Вийти з авто?</h3><p class="muted small">«${esc(carName(c))}» зникне з твого застосунку. Твої записи залишаться в авто. Повернутись можна за новим запрошенням.</p>
    <div class="actions"><button type="button" class="btn ghost" data-x="cancel">Скасувати</button><span class="sp"></span><button type="button" class="btn danger" id="lvGo">Вийти</button></div>`, el => {
    el.querySelector('#lvGo').onclick = async () => { close(); try { await window.CarlogCloud.leaveCar(c.id); toast('Ти вийшов з авто'); render(); } catch (e) { toast(shareErr(e)); } };
  });
}
/* приєднатися за кодом запрошення */
function codeSheet() {
  const C = window.CarlogCloud;
  sheet(`<form><h3>Код запрошення</h3><p class="muted small">Введи код, який тобі надіслали, — і авто з усіма записами з'явиться у твоєму CarLOG.</p>
    <input name="code" class="code-in" required maxlength="40" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" placeholder="Напр. K7M2QX" aria-label="Код запрошення">
    ${C && !C.user() ? '<p class="muted small">Після цього треба буде увійти через Google.</p>' : ''}
    <div class="actions"><button type="button" class="btn ghost" data-x="cancel">Скасувати</button><span class="sp"></span><button class="btn">Приєднатися</button></div></form>`, el => {
    const f = el.querySelector('form'); setTimeout(() => f.code.focus(), 50);
    f.onsubmit = async e => { e.preventDefault(); const code = f.code.value.trim().replace(/\s+/g, '');
      if (!code) return;
      if (!C) { close(); return toast('Приєднатися можна в застосунку CarLOG'); }
      if (!navigator.onLine) return toast('Немає мережі');
      C.setJoin(code);
      if (!C.user()) { try { await C.signIn(); } catch (e2) { toast('Не вдалося почати вхід'); } return; }
      const b = f.querySelector('.actions .btn:not(.ghost)'); if (b) { b.disabled = true; b.textContent = 'Приєдную…'; }
      close(); joinFlow(); };
  });
}
/* відкрили посилання-запрошення ?join=… */
async function joinFlow() {
  const C = window.CarlogCloud; if (!C?.pendingJoin) return; await C.ready; const code = C.pendingJoin(); if (!code) return;
  if (!C.user()) return sheet(`<h3>Тебе запросили до авто</h3><p class="muted small">Увійди через Google — і авто з усіма записами з'явиться у твоєму CarLOG.</p>
    <div class="actions"><button type="button" class="btn ghost" id="jnNo">Не зараз</button><span class="sp"></span><button type="button" class="btn" id="jnIn">Увійти</button></div>`, el => {
    el.querySelector('#jnNo').onclick = () => { C.dropJoin(); close(); };
    el.querySelector('#jnIn').onclick = async () => { try { await C.signIn(); } catch (e) { toast('Не вдалося почати вхід'); } };
  });
  try { const id = await C.acceptInvite(code); setActive(id); render(); const x = D.cars.find(k => k.id === id); toast(x ? `Тепер у тебе є доступ до «${carName(x)}»` : 'Доступ отримано'); }
  catch (e) { C.dropJoin(); toast(shareErr(e)); }
}
setTimeout(joinFlow, 600);
function viewCar() {
  const c = car();
  const odoAll = odoList(c), edI = odoEditable(c);
  const odo = odoShowAll ? odoAll : odoAll.slice(0, 6);
  return `
  <div class="row-head"><h2 class="h-pic"><span class="tl-ic tl-svc h-ic"><svg viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor" stroke="none"><path fill="currentColor" d="M19.832 8.429c.299-.135.775-.426 1.16-.429c.815-.007 1.298.959.803 1.607c-.254.332-.721.447-1.074.599l.963 1.925c.199.441.297.857.316 1.341V16c-.034.938-.354 1.573-1 2.236V19.5c-.016.358-.118.688-.353.966c-.726.862-2.16.615-2.553-.443c-.123-.33-.094-.678-.094-1.023H6c0 .345.029.693-.094 1.023c-.393 1.058-1.827 1.305-2.553.443c-.235-.278-.337-.608-.353-.966v-1.264c-.646-.663-.966-1.298-1-2.236v-2.528c.019-.484.117-.9.316-1.341l.955-1.91c-.34-.155-.813-.287-1.061-.613c-.494-.649-.022-1.615.798-1.608c.385.003.859.294 1.159.429l1.386-2.771c.404-.741 1.034-1.306 1.856-1.542c.308-.088.508-.105.827-.116h7.528c.319.011.519.028.827.116c.822.236 1.452.801 1.856 1.542Zm-3.602 4.595a1.516 1.516 0 0 0-1.206 1.746a1.516 1.516 0 0 0 1.746 1.206a1.516 1.516 0 0 0 1.206-1.746a1.516 1.516 0 0 0-1.746-1.206m-9 0a1.516 1.516 0 0 0-1.206 1.746a1.516 1.516 0 0 0 1.746 1.206a1.516 1.516 0 0 0 1.206-1.746a1.516 1.516 0 0 0-1.746-1.206M6.072 9.091c4.176 1.189 7.68 1.189 11.856 0l-1.27-2.538A1.04 1.04 0 0 0 15.764 6H8.236a1.04 1.04 0 0 0-.894.553Z"/></g></svg></span>Мої авто</h2></div>
  <div class="cars">${D.cars.map(x => `<div class="car-pill${x.id === c.id ? ' on' : ''}" data-act="car-pick" data-id="${esc(x.id)}" role="button" tabindex="0">
      <span class="cp-txt"><b>${esc(carName(x))}</b><small>${esc([x.year, x.plate].filter(Boolean).join(' · '))}</small></span>
      <button class="cp-edit" data-act="car-edit" data-id="${esc(x.id)}" aria-label="Редагувати авто"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg></button>
      ${carThumb(x)}</div>`).join('')}
    <button class="car-pill add" data-act="car-new">+ Додати авто</button></div>
  <button type="button" class="join-link" data-act="join-code">Маю код запрошення</button>
  ${viewDocs()}
  ${parkBlock(c)}
  ${finesBlock(c)}
  ${tollBlock(c)}`;
}
const listOpen = {};
function expBlock(c, type, title, ic, act, hintTxt) {
  const list = D.expenses.filter(x => x.carId === c.id && x.type === type).sort(byDate);
  /* ТЕСТ: векторна іконка біля заголовка (прибрати після тесту) */
  const head = `<div class="row-head"><h2 class="h-pic"><span class="tl-ic tl-${ic} h-ic"><svg viewBox="0 0 24 24" aria-hidden="true">${TL_IC[ic]}</svg></span>${title}</h2><button class="link" data-act="${act}">+ Додати</button></div>`;
  if (!list.length) return head + hint(hintTxt, ic);
  const one = { fine: 'Штраф', parking: 'Паркінг', toll: 'Плата за дорогу' }[type], open = listOpen[type];
  const rows = list.slice(0, shown('ls-' + type)).map(x => `<button class="tl-row" data-act="exp-edit" data-id="${esc(x.id)}">
      <span class="tl-ic tl-${ic}"><svg viewBox="0 0 24 24" aria-hidden="true">${TL_IC[ic]}</svg></span>
      <span class="tl-main"><span class="tl-l1"><b>${one}</b><span class="tl-cost">${x.cost != null ? eur(x.cost) : ''}</span></span>${x.title || (type !== 'fine' && x.place) ? `<small class="tl-place${type === 'fine' ? ' clamp3' : ''}">${esc([x.title, type !== 'fine' ? x.place : ''].filter(Boolean).join(' · '))}</small>` : ''}<small>${fmtD(x.date)}</small></span></button>`).join('');
  return head + `<section class="card tl">${rows}${moreBtn('ls-' + type, list.length)}</section>`;
}
const finesBlock = c => expBlock(c, 'fine', 'Штрафи', 'fine', 'fine-new', 'Тут збиратимуться штрафи — дата, за що й сума. Вони потраплять і в хронологію.');
const tollBlock = c => expBlock(c, 'toll', 'Плата за дороги', 'toll', 'toll-new', 'Записуй платні траси, мости й віньєтки — тут буде видно, скільки йде на дороги. Записи потраплять і в хронологію.');
const parkBlock = c => expBlock(c, 'parking', 'Паркінг', 'park', 'park-new', 'Записуй оплату паркінгу — тут буде видно, скільки на нього йде. Записи потраплять і в хронологію.');
const carThumb = x => `<span class="cp-thumb${x.heroBg ? ' custom' : ''}${x.heroFit === 'cover' ? ' fit-cover' : ''}"${x.heroBg && /^#[0-9a-f]{6}$/i.test(x.heroBg) ? ` style="--hero-bg:${x.heroBg}"` : ''}>${x.photoId ? `<img src="_blob/${encodeURIComponent(x.photoId)}" alt="">` : `<img src="${CAR_THUMB}" alt="">`}</span>`;
/* вікно-інформація: рядки kv + файли; «Редагувати» відкриває форму (там і видалення) */
function infoSheet(title, kv, files, onEdit, pre = '', fbase = 'Чек') {
  sheet(`<div class="doc-head"><b>${esc(title)}</b></div>${pre}
    <dl class="kv kv-lines">${kv.filter(([, v]) => v != null && v !== '').map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}${filesRow(files, fbase)}</dl>
    <div class="actions"><button type="button" class="btn ghost" id="infEd">Редагувати</button><span class="sp"></span><button type="button" class="btn" data-x="cancel">Закрити</button></div>`, el => {
    el.querySelector('#infEd').onclick = () => { close(); setTimeout(onEdit, 50); };
  });
}
function expInfo(x) {
  if (!x) return;
  const k = x.km != null ? km(x.km) : '', d = fmtD(x.date), edit = () => expSheet(D.expenses.find(e => e.id === x.id) || x);
  if (x.type === 'wash') return infoSheet('Мийка', [['Дата', d], ['Автомийка', x.place], ['Що робили', x.title], ['Пробіг', k], ['Ціна', eur(x.cost)]], x.files, edit);
  if (x.type === 'tire') return infoSheet('Шиномонтаж', [['Що робили', x.title], ['Дата', d], ['Де', x.place], ['Пробіг', k], ['Сума', eur(x.cost)]], x.files, edit);
  if (x.type === 'toll') return infoSheet('Плата за дорогу', [['Дата', d], ['Дорога', x.place], ['Сума', eur(x.cost)]], x.files, edit);
  if (x.type === 'parking') return infoSheet('Паркінг', [['Дата', d], ['Де', x.place], ['Сума', eur(x.cost)]], x.files, edit);
  if (x.type === 'parts') return x.items?.length
    ? infoSheet('Запчастини', [['Дата', d], ['Разом', eur(x.cost)]], x.files, edit, `<table class="items"><tbody>${x.items.map(i => `<tr><td>${esc(i.name)}${i.code ? `<small>${esc(i.code)}</small>` : ''}</td><td class="n">${i.price != null ? eur(i.price) : ''}</td></tr>`).join('')}</tbody></table>`)
    : infoSheet('Запчастини', [['Що купив', x.title], ['Дата', d], ['Сума', eur(x.cost)]], x.files, edit);
  if (x.type === 'fine') return infoSheet('Штраф', [['За що', x.title], ['Дата', d], ['Сума', eur(x.cost)]], x.files, edit, '', 'Документ');
  return infoSheet('Витрата', [['Що купив / зробив', x.title], ['Дата', d], ['Де', x.place], ['Пробіг', k], ['Сума', eur(x.cost)]], x.files, edit);
}
function fuelInfo(x) {
  const kv = [['Дата', fmtD(x.date)], ['АЗС', x.station], ['Пробіг', x.km != null ? km(x.km) : ''], ['Літри', x.liters != null ? (+x.liters).toLocaleString(LOC(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' л' : ''], ['Ціна за літр', x.price != null ? fmtCur(+x.price, 3) : ''], ['Сума', eur(x.total)], ['Повний бак', x.full ? 'Так' : 'Ні']].filter(([, v]) => v);
  sheet(`<div class="doc-head"><b>Заправка</b></div>
    <dl class="kv kv-lines">${kv.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}${filesRow(x.files, 'Чек')}</dl>
    <div class="actions"><button type="button" class="btn ghost" id="fiEd">Редагувати</button><span class="sp"></span><button type="button" class="btn" data-x="cancel">Закрити</button></div>`, el => {
    el.querySelector('#fiEd').onclick = () => { close(); setTimeout(() => fuelSheet(D.fuel.find(f => f.id === x.id) || x), 50); };
  });
}
function carInfo(c) {
  sheet(`<div class="doc-head"><b>${esc(carName(c))}</b></div>
    <dl class="kv kv-lines"><dt>Рік</dt><dd>${esc(c.year || '—')}</dd><dt>Двигун</dt><dd>${esc(engineStr(c) || '—')}</dd><dt>Номер</dt><dd>${esc(c.plate || '—')}</dd><dt>VIN</dt><dd class="vin-dd">${esc(c.vin || '—')}</dd>${c.buyDate ? `<dt>Куплено</dt><dd>${fmtD(c.buyDate)}${c.buyKm != null ? ' · ' + esc(km(c.buyKm)) : ''}</dd>` : ''}</dl>
    <div class="actions">${isAdmin(c.id) ? '<button type="button" class="btn ghost" id="ciEd">Редагувати</button>' : ''}<span class="sp"></span><button type="button" class="btn" data-x="cancel">Закрити</button></div>`, el => {
    if (el.querySelector('#ciEd')) el.querySelector('#ciEd').onclick = () => { close(); setTimeout(() => carSheet(car()), 50); };
  });
}
function viewMaint() { const c = car(); return `${tiresBlock(c)}${washBlock(c)}`; }
/* ---------- мийки ---------- */
let washOpen = false;
const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };
const agoTxt = date => { const d = Math.floor((Date.now() - Date.parse(date)) / 864e5); return d < 1 ? 'сьогодні' : d < 31 ? d + ' дн. тому' : d < 365 ? Math.round(d / 30.4) + ' міс тому' : (d / 365.25).toFixed(1).replace('.', ',') + ' р. тому'; };
function washBlock(c) {
  const list = D.expenses.filter(x => x.carId === c.id && x.type === 'wash').map(x => ({ ...x, price: x.cost })).sort(byDate);
  const head = `<div class="row-head"><h2 class="h-pic">${hIc('wash', TL_IC.wash)}Мийки</h2><button class="link" data-act="wash-new">+ Додати</button></div>`;
  if (!list.length) return head + hint('Записуй мийки — тут буде видно, коли була остання, скільки разів цього року і скільки на це пішло.', 'wash');
  const y = String(new Date().getFullYear()), yl = list.filter(w => (w.date || '').startsWith(y)), ys = yl.reduce((a, w) => a + (w.price || 0), 0);
  const rows = list.slice(0, shown('wash')).map(w => `<button class="tl-row" data-act="wash-open" data-id="${esc(w.id)}">
      <span class="tl-ic tl-wash"><svg viewBox="0 0 24 24" aria-hidden="true">${TL_IC.wash}</svg></span>
      <span class="tl-main"><span class="tl-l1"><b>Мийка</b><span class="tl-cost">${w.price != null ? eur(w.price) : ''}</span></span>${w.place ? `<small class="tl-place">${esc(w.place)}</small>` : ''}<small>${[fmtD(w.date), w.km != null ? esc(km(w.km)) : ''].filter(Boolean).join(' · ')}</small></span></button>`).join('');
  return head + `<section class="card tl wash-card">
    <dl class="kv kv-lines"><dt>Остання</dt><dd>${fmtD(list[0].date)}<small class="muted">&nbsp;· ${agoTxt(list[0].date)}</small></dd>
      <dt>За ${y} рік</dt><dd><b>${yl.length} ${plural(yl.length, 'мийка', 'мийки', 'мийок')}</b>${ys ? `<small class="muted">&nbsp;· ${eur(ys)}</small>` : ''}</dd></dl>
    ${rows}${moreBtn('wash', list.length)}</section>`;
}
const APP_VER = '0.8.2 · бета';
{ const bv = document.getElementById('brandVer'); if (bv) bv.textContent = window.tr ? window.tr(APP_VER) : APP_VER; }
function installHint() {
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone;
  const inst = standalone ? '' : '<dt>Інсталяція</dt><dd><button type="button" class="link ver-l" data-act="install-guide">Як встановити<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button></dd>';
  return `<h2 class="h-pic"><span class="tl-ic tl-other h-ic"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/></svg></span>Про додаток</h2><section class="card about">
    <div class="about-head"><img src="icons/icon-192.png?v=2" alt=""><div><b>CarLOG</b><small>Облік авто: ТО, пальне, документи й витрати</small></div></div>
    <dl class="kv kv-lines"><dt>Версія</dt><dd><button type="button" class="link ver-l" data-act="changelog">${APP_VER}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button></dd><dt>Дані</dt><dd><a class="dev-l" href="https://olexandrprylipko.github.io/carlog/privacy.html" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/></svg><span>Політика конфіденційності</span></a></dd>${inst}
      <dt>Автор</dt><dd><a class="dev-l" href="https://t.me/oprylipko" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 4L3 11l6 2.2M21 4l-3.5 16-6.6-5.3M21 4L9 13.2v5.3l2.9-3.6"/></svg><span>@oprylipko</span></a><a class="dev-l" href="mailto:olexandr.prylipko@gmail.com" data-act="copy-mail"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 6.5l8.5 6.5 8.5-6.5"/></svg><span>olexandr.prylipko@<wbr>gmail.com</span></a></dd></dl></section>`;
}

/* ---------- render ---------- */
const TITLES = { home: 'Моє авто', history: 'Сервіс', fuel: 'Пальне', maint: 'Догляд', docs: 'Різне', car: 'Різне' };
/* екрани для нового користувача без авто — свій на кожну вкладку */
const WELCOME = {
  home: ['empty.jpg', 'Твій віртуальний гараж', 'Додай автомобіль, щоб тримати під рукою всі його дані: марку, пробіг, характеристики та документи.'],
  history: ['empty-svc.jpg', 'Журнал ТО та ремонтів', 'Фіксуй кожну заміну мастила, фільтрів та ремонти. Додаток нагадає, коли час на наступний сервіс.'],
  fuel: ['empty-fuel.jpg', 'Контроль витрат на пальне', 'Записуй кожну заправку, відстежуй середній розхід та динаміку цін. Заощаджуй розумно.'],
  maint: ['empty-care.jpg', 'Догляд та регулярні потреби', 'Плануй автомийки, хімчистку, заміну шин, страхування та регулярний огляд, щоб авто завжди було як нове.'],
  car: ['empty-misc.jpg', 'Витрати, штрафи та нагадування', 'Тут збираються паркування, штрафи, плата за дороги, документи, корисні нотатки та аналітика витрат.']
};
function stateView() {
  if (mode === 'loading') return '<div class="empty big"><div class="spin"></div>Завантажую дані…</div>';
  if (mode === 'slow') return '<div class="empty big">Дані поки не завантажились. Перевір інтернет — сторінка підхопить їх сама.</div>';
  if (mode === 'error') return '<div class="empty big">Немає доступу до даних цієї сторінки.</div>';
  if (!D.cars.length) { const w = WELCOME[view === 'docs' ? 'car' : view] || WELCOME.home;
    return `<div class="welcome"><img class="welcome-img${w[3] ? ' wi-d' : ''}" src="${w[0]}" alt="">${w[3] ? `<img class="welcome-img wi-l" src="${w[3]}" alt="">` : ''}<h2>${w[1]}</h2><p>${w[2]}</p><button class="btn" data-act="car-new"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Додати автомобіль</button>
      <div class="welcome-links"><button type="button" class="link" data-act="bak-open"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>Відновити з бекапу</button><button type="button" class="link" data-act="join-code"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M15 8l2 2"/></svg>Маю код запрошення</button></div>
      <div class="welcome-feats"><span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>Додавання за 1 хвилину</span><i></i><span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 20V10M12 20V4M18 20v-7"/></svg>Статистика та графіки</span><i></i><span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>Нагадування про документи</span></div></div>`; }
  return '';
}
let onbSeen = false;
/* ---------- десктоп: смужка цікавих показників унизу кожного екрана ---------- */
const VF_IC = {
  road: '<path d="M4 20 9 4M20 20 15 4M12 6v2M12 11v2M12 16v2"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M15 9.5a3.5 3.5 0 1 0 0 5M8 11h5M8 13h5"/>',
  gauge: '<path d="M4 15a8 8 0 1 1 16 0"/><path d="m12 15 4-4"/><circle cx="12" cy="15" r="1"/>',
  bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  wrench: '<path d="M14.5 6.5a4 4 0 0 0-5.3 5.3L4 17l3 3 5.2-5.2a4 4 0 0 0 5.3-5.3l-2.5 2.5-2.5-.5-.5-2.5z"/>',
  cal: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  fuel: '<path d="M5 20V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v15M4 20h11M14 9h2l2 2v6a1.5 1.5 0 0 0 3 0V8l-3-3"/><path d="M7 8h5"/>',
  doc: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 12h5M10 16h5"/>',
  tire: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>'
};
/* VF_TWO: true — два рядки (назва зверху, значення крупно знизу); false — як було, в один рядок */
const VF_TWO = true;
function viewFeats(c) {
  if (!c) return '';
  const it = [], add = (ic, t) => { if (!t) return;
    if (VF_TWO) { const m = t.match(/^(.*?):\s*<b>(.*?)<\/b>(.*)$/); if (m) t = `<em>${m[1]}</em><b>${m[2]}${m[3]}</b>`; }
    it.push(`<span><svg viewBox="0 0 24 24" aria-hidden="true">${VF_IC[ic]}</svg>${VF_TWO ? `<span class="vf-t">${t}</span>` : t}</span>`); };
  const ys = (() => { try { return yearStats(c, today().getFullYear()); } catch (e) { return null; } })();   // лише поточний рік: немає даних — пункт не показуємо
  const ago = d => { const n = -daysTo(d); return n <= 0 ? 'сьогодні' : n === 1 ? 'вчора' : n + ' дн. тому'; };
  const nf = (v, d = 1) => (+v).toLocaleString(LOC(), { minimumFractionDigits: d, maximumFractionDigits: d });
  const nextDoc = () => docGroups(c).map(g => g.all[0]).filter(d => d.to && daysTo(d.to) >= 0).sort((x, y) => x.to.localeCompare(y.to))[0];
  if (view === 'home') {
    if (ys && ys.dist) add('road', `Пробіг за ${ys.Y}: <b>${esc(km(ys.dist))}</b>`);
    if (ys && ys.dist) { const days = Math.round((today() - parseD(ys.from)) / 864e5) + 1; add('gauge', `Середній пробіг за день: <b>${esc(km(Math.round(ys.dist / days)))}</b>`); }
    if (ys && ys.spent) add('coin', `Витрати за ${ys.Y}: <b>${eur(ys.spent)}</b>`);
    if (ys && ys.cats.length && ys.spent) add('fuel', `Найбільша стаття витрат: <b>${esc(ys.cats[0].name)} ${Math.round(ys.cats[0].v / ys.spent * 100)}%</b>`);
  } else if (view === 'history') {
    const last = svcs(c)[0]; if (last?.date) add('cal', `Від останнього ТО минуло: <b>${ago(last.date).replace(' тому', '')}</b>`);
    const sk = svcs(c).filter(s => s.km != null && svcKind(s) === 'plan').map(s => +s.km).sort((x, y) => x - y);
    if (sk.length >= 2) add('wrench', `Між ТО в середньому: <b>${esc(km(Math.round((sk[sk.length - 1] - sk[0]) / (sk.length - 1))))}</b>`);
    if (ys) { const v = ys.cats.find(x => x.t === 'svc')?.v; if (v) add('coin', `На ТО за ${ys.Y}: <b>${eur(v)}</b>`); }
    const ss = serviceStats(c); if (ss.perKm != null) add('gauge', `ТО й ремонт на кожен кілометр: <b>${cents(ss.perKm)}</b>`);
  } else if (view === 'fuel') {
    const f = fuelStats(c), pl = f.all.filter(x => +x.liters > 0 && +x.total > 0).map(x => ({ p: x.total / x.liters, x }));
    if (ys) { const v = ys.cats.find(x => x.t === 'fuel')?.v; if (v) add('gauge', `Пальне за ${ys.Y}: <b>${eur(v)}</b>`); }
    const st = {}; f.all.forEach(x => { const s = (x.station || '').trim(); if (s) st[s] = (st[s] || 0) + 1; });
    const fav = Object.entries(st).sort((x, y) => y[1] - x[1])[0]; if (fav && fav[1] > 1) add('fuel', `Улюблена АЗС · ${fav[1]} ${[2, 3, 4].includes(fav[1] % 10) && ![12, 13, 14].includes(fav[1] % 100) ? 'заправки' : 'заправок'}: <b>${esc(fav[0])}</b>`);
    { const Y = String(today().getFullYear()), fy = pl.filter(v => (v.x.date || '').startsWith(Y)), L = fy.reduce((s, v) => s + +v.x.liters, 0);
      if (L) add('coin', `Середня ціна літра за ${Y}: <b>${fmtCur(fy.reduce((s, v) => s + +v.x.total, 0) / L, 3)}</b>`); }
    const m = iso(today()).slice(0, 7), mf = f.all.filter(x => (x.date || '').startsWith(m));
    if (mf.length) add('cal', `Пальне цього місяця · ${mf.length} ${mf.length === 1 ? 'заправка' : mf.length < 5 ? 'заправки' : 'заправок'}: <b>${eur(mf.reduce((s, x) => s + (+x.total || 0), 0))}</b>`);
  } else if (view === 'maint') {
    const Y = String(today().getFullYear()), w = D.expenses.filter(x => x.carId === c.id && x.type === 'wash').sort((x, y) => (y.date || '').localeCompare(x.date || ''));
    if (w[0]?.date) add('drop', `Від останньої мийки минуло: <b>${ago(w[0].date).replace(' тому', '')}</b>`);
    const wy = w.filter(x => (x.date || '').startsWith(Y)); if (wy.length) add('coin', `Мийки за ${Y} · ${wy.length} ${wy.length === 1 ? 'раз' : wy.length % 10 >= 2 && wy.length % 10 <= 4 && (wy.length % 100 < 12 || wy.length % 100 > 14) ? 'рази' : 'разів'}: <b>${eur(wy.reduce((s, x) => s + (+x.cost || +x.total || 0), 0))}</b>`);
    const t = (c.tires || []).filter(x => x.date && !x.stored).sort((x, y) => y.date.localeCompare(x.date))[0];
    if (t) { const mo = Math.max(0, Math.round(-daysTo(t.date) / 30.4)); const tk = tireKm(t, curKm(c)); add('tire', tk != null ? `Пробіг на шинах · ${mo < 12 ? mo + ' міс.' : nf(mo / 12) + ' р.'} на авто: <b>${esc(km(tk))}</b>` : `Шини на авто: <b>${mo < 12 ? mo + ' міс.' : nf(mo / 12) + ' р.'}</b>`); }
  } else if (view === 'car') {
    const act = docGroups(c).filter(g => g.all[0].to && daysTo(g.all[0].to) >= 0).length; if (act) add('doc', `Чинних документів: <b>${act}</b>`);
    const d = nextDoc(); if (d) add('bell', `${esc(docTitle(d))} закінчується через: <b>${daysTo(d.to)} дн.</b>`);
    if (ys) { const v = ys.cats.filter(x => ['fine', 'park', 'toll'].includes(x.t)).reduce((s, x) => s + x.v, 0); if (v) add('coin', `Штрафи, паркінг і дороги за ${ys.Y}: <b>${eur(v)}</b>`); }
  }
  return it.length ? `<div class="view-feats${VF_TWO ? ' vf2' : ''}">${it.slice(0, 4).join('<i></i>')}</div>` : '';
}
/* ---------- сповіщення: підсумок по авто для нагадувань (ТО, документи) ---------- */
function alertsOf(c) {
  const rs = (c.plan || []).map(p => planDue(c, p)).filter(r => r.status !== 'none' && r.kLeft != null && r.dueKm != null);
  let kmLeft = null, dueKm = null, what = '';
  if (rs.length) {
    kmLeft = Math.min(...rs.map(r => r.kLeft)); const batch = rs.filter(r => r.kLeft <= kmLeft + 1000);
    dueKm = Math.min(...batch.map(r => r.dueKm));
    const names = batch.map(r => PLAN_PHRASE[r.p.id] || r.p.name.toLowerCase());
    what = names.length > 1 ? names.slice(0, -1).join(', ') + ' та ' + names[names.length - 1] : names[0] || '';
  }
  const docs = docGroups(c).map(g => ({ k: g.key, name: g.name, to: g.all[0].to })).filter(d => d.to && daysTo(d.to) >= 0);
  return { name: carName(c), kmLeft, dueKm, what, docs, odo: curKm(c) };
}
let alertsT = 0;
/* висота верхньої панелі — під нею прилипають заголовки блоків */
/* смужка показників в один рядок: що не влазить — ховаємо з кінця (пункти йдуть за пріоритетом) */
function fitFeats() {
  const f = document.querySelector('#view .view-feats'); if (!f || getComputedStyle(f).display === 'none') return;
  const kids = [...f.children]; kids.forEach(k => { k.hidden = false; });
  const spans = kids.filter(k => k.tagName === 'SPAN'), cs = getComputedStyle(f);   // лише прямі пункти смужки
  const room = () => f.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const need = () => { const v = kids.filter(k => !k.hidden); return v.reduce((s, k) => s + k.getBoundingClientRect().width, 0) + Math.max(0, v.length - 1) * parseFloat(cs.columnGap || cs.gap || 0); };
  for (let i = spans.length - 1; i > 0 && need() > room() + 0.5; i--) { spans[i].hidden = true; const dot = spans[i].previousElementSibling; if (dot && dot.tagName === 'I') dot.hidden = true; }
  if (!f._ro && window.ResizeObserver) { f._ro = new ResizeObserver(() => { clearTimeout(f._t); f._t = setTimeout(fitFeats, 60); }); f._ro.observe(f); }
}
/* десктоп: лінія під заголовком і смужка внизу — на одному рівні з лінією під логотипом і кнопкою «Додати запис» */
function alignLines() {
  const t = document.querySelector('.top'), br = document.querySelector('.brand'), ad = document.querySelector('#addAny'), f = document.querySelector('#view .view-feats');
  const desk = innerWidth >= 1000;
  if (t) t.style.minHeight = desk && br && br.offsetParent ? Math.round(br.getBoundingClientRect().bottom - t.getBoundingClientRect().top) + 'px' : '';

}
function topH() { alignLines(); fitFeats(); const t = document.querySelector('.top'); if (t) document.documentElement.style.setProperty('--top-h', Math.round(t.getBoundingClientRect().height) + 'px'); }
addEventListener('resize', () => topH());
function queueAlerts() {
  const C = window.CarlogCloud; if (!C?.putAlerts || !C.user()) return;
  clearTimeout(alertsT); alertsT = setTimeout(async () => {
    for (const c of D.cars) { if (!c?.id) continue;
      let v; try { v = JSON.stringify(alertsOf(c)); } catch (e) { continue; }
      const k = 'carlog.alerts.' + c.id; if (lsGet(k) === v) continue;
      if (await C.putAlerts(c.id, JSON.parse(v))) lsSet(k, v); }
  }, 1500);
}
const pushOk = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
async function pushSub() { try { const r = await Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(no, 3000))]); return await r.pushManager.getSubscription(); } catch (e) { return null; } }
const b64u = s => { const p = '='.repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, ch => ch.charCodeAt(0)); };
async function notifSheet() {
  const C = window.CarlogCloud, sub = pushOk() ? await pushSub() : null, on = !!sub && Notification.permission === 'granted';
  const list = `<section class="card ai-info notif-list">
      <div class="ai-row"><b>Документи</b><p>Страховка, техогляд, дорожній податок та інші — за 14, 7 і 1 день до кінця.</p></div>
      <div class="ai-row"><b>Наступне ТО</b><p>Коли до ТО лишиться 1000 км і 500 км.</p></div>
      <div class="ai-row"><b>Пробіг</b><p>Щосуботи — нагадування оновити пробіг, щоб прогноз ТО був точним.</p></div>
      <div class="ai-row"><b>Записи родини</b><p>Адміну спільного авто — коли учасник додає запис.</p></div></section>
    <p class="muted small">Нагадування приходять о 9:00.</p>`;
  let foot;
  if (!pushOk()) foot = `<p class="muted small">${isIOS() ? 'На iPhone сповіщення працюють, коли CarLOG додано на головний екран: «Поділитися» → «На початковий екран», і застосунок відкрито звідти.' : 'Цей браузер не підтримує сповіщення.'}</p>
      <div class="actions"><span class="sp"></span><button type="button" class="btn ghost" data-x="cancel">Закрити</button></div>`;
  else if (!C?.user()) foot = `<p class="muted small">Сповіщення працюють після входу через Google.</p>
      <div class="actions"><span class="sp"></span><button type="button" class="btn ghost" data-x="cancel">Закрити</button><button type="button" class="btn" id="ntIn">Увійти</button></div>`;
  else if (Notification.permission === 'denied') foot = `<p class="muted small">Сповіщення заборонені в налаштуваннях телефона. Дозволь їх для CarLOG: «Параметри» → «Сповіщення» → CarLOG.</p>
      <div class="actions"><span class="sp"></span><button type="button" class="btn ghost" data-x="cancel">Закрити</button></div>`;
  else foot = `<div class="actions">${on ? '<button type="button" class="btn danger" id="ntOff">Вимкнути</button>' : ''}<span class="sp"></span><button type="button" class="btn ghost" data-x="cancel">Закрити</button>${on ? '' : '<button type="button" class="btn" id="ntOn">Увімкнути</button>'}</div>`;
  sheet(`<h3>Сповіщення</h3>${on ? '<p class="muted small notif-on">Увімкнено на цьому пристрої.</p>' : ''}${list}${foot}`, el => {
    el.querySelector('#ntIn')?.addEventListener('click', () => accountSheet());
    el.querySelector('#ntOn')?.addEventListener('click', async e => {
      const b = e.currentTarget; b.disabled = true; b.textContent = 'Вмикаю…';
      try {
        if (await Notification.requestPermission() !== 'granted') { close(); return toast('Сповіщення не дозволено'); }
        const key = await C.pushKey(); if (!key) throw Object.assign(new Error('no key'), { code: 'no_sql' });
        const r = await navigator.serviceWorker.ready;
        const s = await r.pushManager.getSubscription() || await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(key) });
        await C.pushSave(s.toJSON()); lsSet('carlog.push', '1'); close(); toast('Сповіщення увімкнено'); queueAlerts();
      } catch (x) { close(); toast(x?.code === 'no_sql' ? 'Спершу потрібно налаштувати сповіщення в базі (SQL з інструкції)' : 'Не вдалося увімкнути сповіщення'); }
    });
    el.querySelector('#ntOff')?.addEventListener('click', async () => {
      try { const s = await pushSub(); if (s) { await C.pushDel(s.endpoint); await s.unsubscribe(); } } catch (x) {}
      lsSet('carlog.push', '0'); close(); toast('Сповіщення вимкнено');
    });
  });
}
/* пуш про конкретний запис: відкрити, де він є, і підсвітити на 3 с */
const wait = ms => new Promise(ok => setTimeout(ok, ms));
function flashRow(el) { if (!el) return; el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 3200); }
async function pushOpenRec(cid, col, id) {
  close();
  const C = window.CarlogCloud, find = () => (D[col] || []).find(x => x.id === id);
  let r = id && COLS.includes(col) ? find() : null;
  if (!r && id && COLS.includes(col) && C?.refresh && navigator.onLine) {   // запис може ще не дійти на цей пристрій — підтягуємо
    try { await Promise.race([C.refresh(), wait(6000)]); } catch (e) {}
    for (let i = 0; i < 15 && !(r = find()); i++) await wait(200);
  }
  const target = r?.carId || cid;
  if (target && D.cars.some(x => x.id === target) && car()?.id !== target) setActive(target);
  const sel = id ? `[data-id="${CSS.escape(id)}"]` : null;
  const toTl = () => { go('home'); render(); document.querySelector('#view [data-sec="tl"]')?.scrollIntoView({ block: 'start' }); };
  if (!r) { toTl(); if (!id) return; return toast(navigator.onLine ? 'Цей запис уже видалено' : 'Запис ще не завантажився — немає мережі'); }
  // замітки й поради СТО → «Сервіс» → «Рекомендації та замітки»
  if (col === 'recs') { go('history'); render(); const el = document.querySelector('#view .recs-card ' + sel)?.closest('.rec-line');
    (el || document.querySelector('#view .recs-card'))?.scrollIntoView({ block: 'center' }); return setTimeout(() => flashRow(el), 250); }
  // документ без суми → «Різне» → «Документи»
  if (col === 'docs' && r.cost == null) { go('car'); render(); const el = document.querySelector('#view ' + sel);
    el?.scrollIntoView({ block: 'center' }); return setTimeout(() => flashRow(el), 250); }
  // решта → «Авто» → «Хронологія»: у перших 5 — лише підсвітка, далі — розкрити список і прокрутити
  toTl();
  let el = document.querySelector('#view .tl ' + sel);
  if (!el) { for (let i = 0; i < 100 && !el; i++) { if (!document.querySelector('#view .tl [data-act="pg-more"]')) break; pager.tl = shown('tl') + PAGE; render(); el = document.querySelector('#view .tl ' + sel); }
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  setTimeout(() => flashRow(el), el ? 250 : 0);
}
/* натиснули на сповіщення → потрібний екран */
function goFromPush(u) {
  let g, cid; try { const q = new URL(u, location.href).searchParams; g = q.get('go'); cid = q.get('car'); } catch (e) { return; } if (!g) return;
  if (cid && D.cars.some(x => x.id === cid) && car()?.id !== cid) setActive(cid);
  if (g === 'tl') { close(); go('home'); render(); return setTimeout(() => { const h = document.querySelector('#view [data-sec="tl"]'); if (h) h.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 120); }
  if (g === 'rec') { const q = new URL(u, location.href).searchParams; return pushOpenRec(cid, q.get('col'), q.get('id')); }
  if (g === 'odo') { go('home'); return setTimeout(() => odoSheet(), 300); }
  go({ docs: 'car', maint: 'maint', history: 'history' }[g] || 'home');
}
/* куди вести після натиску на пуш: адреса, повідомлення від service worker або запис у сховищі (надійно на iPhone) */
let pushBusy = false;
async function pushPending(url) {
  if (pushBusy) return; pushBusy = true;
  try {
    let u = url;
    try { const c = await caches.open('carlog-push'), r = await c.match('target'); if (r) { await c.delete('target'); const j = await r.json(); if (!u && Date.now() - j.t < 10 * 60e3) u = j.url; } } catch (e) {}
    if (!u) return;
    for (let i = 0; i < 25 && !D.cars.length; i++) await wait(200);   // при холодному старті даємо даним завантажитись
    await goFromPush(u);
  } finally { pushBusy = false; }
}
{ const q = location.search; if (/[?&]go=/.test(q)) { history.replaceState(null, '', location.pathname + location.hash); setTimeout(() => pushPending(q), 600); } else setTimeout(() => pushPending(), 600); }
navigator.serviceWorker?.addEventListener('message', e => { if (e.data?.type === 'carlog-go') pushPending(e.data.url); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(() => pushPending(), 300); });
function render() {
  if (!onbSeen && (mode === 'local' || mode === 'db')) { onbSeen = true; if (onbShould()) setTimeout(onbOpen, 250); }
  const c = car();
  $('#addAny')?.classList.toggle('off', !D.cars.length);
  $('#title').textContent = view === 'maint' && innerWidth < 600 ? 'Догляд' : TITLES[view]; $('#setBtn').hidden = false;
  const q0 = $('#q');
  if (view === 'history' && q0 && document.activeElement === q0 && c) { renderHistoryResults(); return; }
  const sv = stateView();
  if (sv) { $('#carSwitch').hidden = true; $('#view').innerHTML = sv + (mode === 'local' ? '' : ''); markTabs(); return; }
  const sw = $('#carSwitch'); sw.textContent = c ? `${c.model && c.model.length > 3 ? c.model : carName(c)} ▾` : ''; sw.hidden = D.cars.length < 2;
  $('#view').innerHTML = view === 'home' ? viewHome() : view === 'history' ? viewHistory() : view === 'maint' ? viewMaint() : view === 'fuel' ? viewFuel() : viewCar();
  groupBlocks($('#view'));
  $('#view').insertAdjacentHTML('beforeend', viewFeats(c));
  markTabs();
  queueAlerts();
  topH();
  if (view === 'home') setTimeout(() => { maybeRemind(car()); maybeSeason(car()); }, 400);
  if (galSheetOn && !$('#modal').hidden) { const gs = $('#modal .galsheet'); if (gs) gs.innerHTML = galBlock(c); const ga = $('#modal .galacts'); if (ga) { ga.innerHTML = galActs(c); ga.hidden = !galActs(c); } }
  const q = $('#q'); if (q) q.addEventListener('input', () => { query = q.value; renderHistoryResults(); });
  const w = $('#warnKm'); if (w) w.addEventListener('change', () => { D.settings.warnKm = Math.max(0, num(w.value) ?? 1000); putSettings(); toast('Збережено'); });
}
/* Розкладає блоки у дві колонки так, щоб їхня висота була якомога ближчою.
   Блоків небагато (до ~12), тож перебираємо всі розкладки; при рівності — та, що ближча до порядку читання. */
let balT, colMemo = null;
const blkKey = b => (b.querySelector('h2')?.textContent || '').trim();
function balanceCols(L, R, blks) {
  blks.forEach(b => L.append(b)); const hs = blks.map(b => b.offsetHeight + 32), n = blks.length; L.replaceChildren();
  let best = null;
  if (n <= 14) {
    for (let m = 0; m < 1 << n; m++) {
      if (m & 1) continue; // перший блок завжди ліворуч
      let hl = 0, hr = 0, inv = 0;
      for (let i = 0; i < n; i++) { if (m >> i & 1) hr += hs[i]; else hl += hs[i]; if (i && ((m >> i & 1) !== (m >> (i - 1) & 1))) inv++; }
      const score = Math.abs(hl - hr) + inv * 4;
      if (!best || score < best.s) best = { s: score, m };
    }
  }
  if (best) blks.forEach((b, i) => (best.m >> i & 1 ? R : L).append(b));
  else { let hl = 0, hr = 0; blks.forEach((b, i) => { if (hl <= hr) { L.append(b); hl += hs[i]; } else { R.append(b); hr += hs[i]; } }); }
  const side = {}; blks.forEach(b => { side[blkKey(b)] = b.parentElement === R ? 1 : 0; });
  colMemo = { view, w: innerWidth, side, at: colMemo && colMemo.view === view && colMemo.w === innerWidth ? colMemo.at : Date.now() };
}
/* Групує вміст сторінки в блоки «заголовок + картка» — на десктопі вони стають у дві колонки */
function groupBlocks(root) {
  const out = []; let blk = null;
  [...root.children].forEach(n => {
    if (n.matches('h2, .row-head') || !blk) { blk = document.createElement('div'); blk.className = 'blk'; out.push(blk); }
    blk.append(n);
    if (n.matches('.hero')) { blk.classList.add('wide'); blk = null; }
  });
  root.dataset.v = view;
  const narrow = out.filter(b => !b.classList.contains('wide'));
  const two = narrow.length >= 2 && matchMedia('(min-width:1000px)').matches;
  root.classList.toggle('multi', two);
  if (!two) { root.replaceChildren(...out); return; }
  /* дві колонки: кожен наступний блок іде в нижчу колонку, порядок читання зберігається */
  const cols = document.createElement('div'); cols.className = 'cols';
  const L = document.createElement('div'), R = document.createElement('div'); L.className = R.className = 'col';
  cols.append(L, R); root.replaceChildren(...out.filter(b => b.classList.contains('wide')), cols);
  /* якщо ця сторінка вже була розкладена (напр., натиснули «Показати всі»), блоки лишаються у своїх колонках — нічого не стрибає */
  const keys = narrow.map(blkKey), memo = colMemo && colMemo.view === view && colMemo.w === innerWidth && keys.every(k => k in colMemo.side) ? colMemo : null;
  if (memo) { narrow.forEach((b, i) => (memo.side[keys[i]] ? R : L).append(b)); return; }
  balanceCols(L, R, narrow);
  /* картинки довантажуються пізніше й змінюють висоту блоків — перебалансовуємо (лише поки сторінку щойно відкрито) */
  root.querySelectorAll('img').forEach(im => { if (!im.complete) im.addEventListener('load', () => { clearTimeout(balT); balT = setTimeout(() => L.isConnected && colMemo && Date.now() - colMemo.at < 4000 && balanceCols(L, R, narrow), 80); }, { once: true }); });
}
let rsT; let wasWide = matchMedia('(min-width:1000px)').matches;
addEventListener('resize', () => { clearTimeout(rsT); rsT = setTimeout(() => { const w = matchMedia('(min-width:1000px)').matches; if (w || w !== wasWide) { wasWide = w; if (!$('#modal').hidden && document.activeElement?.closest('#modal')) return; const y = scrollY; render(); scrollTo(0, y); } }, 200); });
function markTabs() { document.querySelectorAll('.tabs button').forEach(b => { if (b.dataset.v === view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }); }
function renderHistoryResults() { const tmp = document.createElement('div'); tmp.innerHTML = viewHistory(); $('#hres').replaceWith(tmp.querySelector('#hres')); }
function go(v) { if (v !== view) { for (const k in pager) delete pager[k]; kmMode = 'm'; totMode = 'all'; totYear = null; }   // інший екран — списки й перемикачі в початковий стан
  view = v; colMemo = null; render(); window.scrollTo(0, 0); }

/* ---------- sheets ---------- */
/* «Скасувати» всюди показуємо як кнопку-хрестик з обводкою */
const X_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>';
function xify(root) {
  root.querySelectorAll('button[data-x="cancel"], button[data-c="no"]').forEach(b => {
    if (!['Скасувати', 'Закрити', 'Зрозуміло'].includes(b.textContent.trim())) return;
    const box = b.closest('.sheet, .confirm-box'), acts = b.parentElement;
    b.className = 'btn ghost icon-btn x-btn'; b.innerHTML = X_SVG; b.setAttribute('aria-label', 'Закрити'); b.title = 'Закрити';
    if (box) { box.classList.add('has-x'); box.prepend(b); }   // у верхній правий кут, біля заголовка
    if (acts && acts.matches('.actions, .confirm-acts') && !acts.querySelector('button')) acts.remove();
    else if (acts && acts.lastElementChild?.matches('.sp')) {   // на місці «Закрити» — головна дія (напр. «Редагувати»)
      const main = [...acts.querySelectorAll(':scope > button')].filter(x => !x.matches('.danger, .del, .icon-btn')).pop();
      if (main) { main.classList.remove('ghost'); acts.append(main); } }
  });
}
/* хрестик — по центру рядка із заголовком */
function placeX(root) {
  root.querySelectorAll('.has-x').forEach(box => { const x = box.querySelector(':scope > .x-btn'), h = box.querySelector('h3, .doc-head');
    if (x && h && h.offsetHeight) x.style.top = Math.max(8, h.offsetTop + h.offsetHeight / 2 - x.offsetHeight / 2) + 'px'; });
}
function sheet(html, onMount) {
  const m = $('#modal'); m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`; xify(m);
  m.hidden = false; document.body.classList.add('lock'); placeX(m);
  m.onclick = e => { if (e.target === m || e.target.closest('[data-x=cancel]')) close(); };
  autoIcons(m.querySelector('.sheet'));
  onMount?.(m.querySelector('.sheet'));
  if (roNext) { roNext = false; roLock(m.querySelector('.sheet')); }
}
function close() { galSheetOn = false; galOrder = null; const m = $('#modal'); m.hidden = true; m.innerHTML = ''; document.body.classList.remove('lock'); }
const ALLOW_FUTURE = false;
// iPhone не показує placeholder у порожньому полі дати — малюємо підказку самі (клас .empty + ::before)
document.addEventListener('input', e => { if (e.target.matches?.('input[type=date]')) dpSync(e.target); }, true);
document.addEventListener('change', e => { if (e.target.matches?.('input[type=date]')) dpSync(e.target); }, true);
// дату можуть підставити й з коду (розпізнавання чеку) — тоді теж прибираємо підказку
{ const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  if (d?.set) Object.defineProperty(HTMLInputElement.prototype, 'value', { ...d, set(v) { d.set.call(this, v); if (this.type === 'date') dpSync(this); } }); }
/* ===== власний календар (однаковий на всіх ОС) ===== */
const DP_IC = '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>';
const dpT = s => (window.tr ? window.tr(s) : s);
const dpCap = s => s.charAt(0).toUpperCase() + s.slice(1);
function dpBtn(v, dis) { return `<button type="button" class="dp-btn${v ? '' : ' ph'}"${dis ? ' disabled' : ''}>${DP_IC}<span class="dp-val">${v ? esc(fmtD(v)) : esc(dpT('Обери дату'))}</span></button>`; }
function dpSync(inp) {
  const v = inp.value; inp.classList.toggle('empty', !v);
  const b = inp.parentElement?.querySelector?.('.dp-btn'); if (!b) return;
  b.classList.toggle('ph', !v); b.disabled = inp.disabled; b.querySelector('.dp-val').textContent = v ? fmtD(v) : dpT('Обери дату');
}
document.addEventListener('click', e => { const b = e.target.closest?.('.dp-btn'); if (!b) return; e.preventDefault(); const i = b.parentElement.querySelector('input[type=date]'); if (i && !i.disabled) dpOpen(i, b); });
function dpOpen(inp, btn) {
  document.querySelector('.dp-pop')?.remove();
  const sel = parseD(inp.value), td = today(), max = inp.max ? parseD(inp.max) : null, min = inp.min ? parseD(inp.min) : null;
  const ok = d => !(max && d > max) && !(min && d < min);
  let base = sel || (max && td > max ? max : td), y = base.getFullYear(), m = base.getMonth(), view = 'days';
  const pop = document.createElement('div'); pop.className = 'dp-pop';
  pop.innerHTML = '<div class="dp-back"></div><div class="dp-panel" role="dialog"></div>';
  const pan = pop.lastChild; document.body.appendChild(pop);
  const L = LOC(), mName = (mm, f) => dpCap(new Date(2020, mm, 1).toLocaleDateString(L, { month: f }).replace('.', ''));
  const wd = [...Array(7)].map((_, i) => dpCap(new Date(2024, 0, 1 + i).toLocaleDateString(L, { weekday: 'short' }).replace('.', '')));
  const same = (a, b) => a && b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  function draw() {
    let title, body;
    if (view === 'days') {
      title = `${mName(m, 'long')} ${y}`;
      const first = (new Date(y, m, 1).getDay() + 6) % 7, n = new Date(y, m + 1, 0).getDate();
      let c = wd.map(w => `<span class="dp-wd">${w}</span>`).join('') + '<span></span>'.repeat(first);
      for (let d = 1; d <= n; d++) { const dt = new Date(y, m, d);
        c += `<button type="button" data-d="${d}" class="${same(dt, sel) ? 'on' : ''}${same(dt, td) ? ' td' : ''}"${ok(dt) ? '' : ' disabled'}>${d}</button>`; }
      body = `<div class="dp-days">${c}</div>`;
    } else if (view === 'months') {
      title = String(y);
      body = `<div class="dp-grid">${[...Array(12)].map((_, i) => `<button type="button" data-m="${i}" class="${sel && sel.getFullYear() === y && sel.getMonth() === i ? 'on' : ''}"${ok(new Date(y, i + 1, 0)) || ok(new Date(y, i, 1)) ? '' : ' disabled'}>${mName(i, 'short')}</button>`).join('')}</div>`;
    } else {
      const y0 = y - (y % 12);
      title = `${y0} – ${y0 + 11}`;
      body = `<div class="dp-grid">${[...Array(12)].map((_, i) => { const yy = y0 + i; return `<button type="button" data-y="${yy}" class="${sel && sel.getFullYear() === yy ? 'on' : ''}${yy === td.getFullYear() ? ' td' : ''}"${(max && yy > max.getFullYear()) || (min && yy < min.getFullYear()) ? ' disabled' : ''}>${yy}</button>`; }).join('')}</div>`;
    }
    pan.innerHTML = `<div class="dp-head"><button type="button" class="dp-nav" data-nav="-1" aria-label="‹">‹</button><button type="button" class="dp-title">${title}</button><button type="button" class="dp-nav" data-nav="1" aria-label="›">›</button></div>${body}`;
    pan.classList.toggle('alt', view !== 'days');
  }
  function place() {
    const r = btn.getBoundingClientRect(), vw = innerWidth, vh = innerHeight, w = pan.offsetWidth, h = pan.offsetHeight;
    let left = Math.min(Math.max(8, r.left), vw - w - 8), top = r.bottom + 6;
    if (top + h > vh - 8) top = r.top - h - 6;
    if (top < 8) top = Math.max(8, (vh - h) / 2);
    pan.style.left = left + 'px'; pan.style.top = top + 'px';
  }
  const pick = v => { inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); done(); };
  const esc_ = e => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); done(); } };
  function done() { pop.remove(); document.removeEventListener('keydown', esc_, true); removeEventListener('resize', place); btn.focus({ preventScroll: true }); }
  document.addEventListener('keydown', esc_, true); addEventListener('resize', place);
  pop.firstChild.addEventListener('click', done);
  pan.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return; e.stopPropagation();
    if (b.dataset.nav) { const k = +b.dataset.nav; if (view === 'days') { m += k; if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } } else y += view === 'months' ? k : 12 * k; draw(); return; }
    if (b.classList.contains('dp-title')) { view = view === 'days' ? 'years' : 'days'; draw(); place(); return; }
    if (b.dataset.y) { y = +b.dataset.y; view = 'months'; draw(); return; }
    if (b.dataset.m) { m = +b.dataset.m; view = 'days'; draw(); place(); return; }
    if (b.dataset.d) return pick(iso(new Date(y, m, +b.dataset.d)));
    if (b.classList.contains('dp-today')) return pick(iso(td));
    if (b.classList.contains('dp-clear')) return pick('');
  });
  draw(); place();
}
function input(k, label, v, type = 'text', extra = '') {
  if (type === 'date') { const max = k !== 'to' && !ALLOW_FUTURE && !/data-future/.test(extra) ? ` max="${iso(today())}"` : '';
    return `<label>${label}<span class="dp">${dpBtn(v, /\bdisabled\b/.test(extra))}<input class="dp-in${v ? '' : ' empty'}" tabindex="-1" aria-hidden="true" name="${k}" type="date" value="${esc(v ?? '')}"${max} ${extra}></span></label>`; }
  return `<label>${label}<input name="${k}" type="${type === 'number' ? 'text' : type}" value="${esc(v ?? '')}" ${type === 'number' ? 'inputmode="decimal" autocomplete="off"' : ''} ${extra}></label>`; }
/* дата в майбутньому — не можна (крім «Діє до» в документах) */
document.addEventListener('submit', e => {
  const bad = [...e.target.querySelectorAll('input[type=date][max]')].find(i => !i.disabled && i.value && i.value > i.max);
  if (bad) { e.preventDefault(); e.stopPropagation(); fieldErr(bad, 'Дата не може бути в майбутньому'); }
}, true);
document.addEventListener('change', e => { const i = e.target; if (i.matches?.('input[type=date][max]') && i.value > i.max) fieldErr(i, 'Дата не може бути в майбутньому'); }, true);
function fieldErr(inp, msg) {
  const lab = inp.closest('label'); if (!lab) { toast(msg); return; }
  lab.querySelector('.ferr')?.remove();
  const e = document.createElement('span'); e.className = 'ferr'; e.setAttribute('role', 'alert'); e.textContent = msg;
  lab.append(e); lab.classList.add('has-err');
  e.style.top = (inp.offsetTop + inp.offsetHeight + 12) + 'px';
  inp.addEventListener('input', () => { e.remove(); lab.classList.remove('has-err'); }, { once: true });
  inp.focus(); lab.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
function delBtn() { return '<button type="button" class="btn danger icon-btn" data-x="del" aria-label="Видалити"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/></svg></button>'; }
function confirmBox(host, text, onYes, yes) {
  const w = document.createElement('div'); w.className = 'confirm';
  w.innerHTML = `<div class="confirm-box" role="alertdialog" aria-modal="true"><div class="confirm-ic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/></svg></div><b></b><div class="confirm-acts"><button type="button" class="btn ghost" data-c="no">Скасувати</button><button type="button" class="btn del" data-c="yes">Видалити</button></div></div>`;
  w.querySelector('b').textContent = text; xify(w);
  if (yes) { const y = w.querySelector('[data-c=yes]'); y.textContent = yes; y.className = 'btn'; w.querySelector('.confirm-ic').classList.add('ok'); w.querySelector('.confirm-ic svg').innerHTML = '<path d="M5 12.5l4.5 4.5L19 7.5"/>'; }
  host.append(w); placeX(w.parentElement || w);
  w.onclick = e => { const b = e.target.closest('[data-c]'); if (e.target === w || (b && b.dataset.c === 'no')) w.remove(); else if (b) { w.remove(); onYes(); } };
  w.querySelector('[data-c=no]').focus();
}
function armDelete(el, fn) { const b = el.querySelector('[data-x=del]'); if (!b) return; b.onclick = () => confirmBox($('#modal'), 'Видалити цей запис?', async () => { close(); await fn(); render(); toast('Видалено'); }); }
const acts = del => `<div class="actions">${del ? delBtn() : ''}<span class="sp"></span><button type="button" class="btn ghost" data-x="cancel">Скасувати</button><button class="btn">Зберегти</button></div>`;

function odoList(c) {
  return [...(c.odo || []).map((o, i) => ({ date: o.date, km: o.km, src: o.src || 'Вручну', i })),
    ...(c.buyDate && c.buyKm != null ? [{ date: c.buyDate, km: c.buyKm, src: 'Купівля' }] : []),
    ...svcs(c).filter(s => s.km != null).map(s => ({ date: s.date, km: s.km, src: 'СТО' + (s.invoice ? ' · ' + s.invoice : '') })),
    ...D.fuel.filter(f => f.carId === c.id && f.km != null).map(f => ({ date: f.date, km: f.km, src: 'Заправка' + (f.station ? ' · ' + f.station : '') })),
    ...D.expenses.filter(x => x.carId === c.id && x.km != null && x.date).map(x => ({ date: x.date, km: x.km, src: (x.type === 'wash' ? 'Мийка' : x.type === 'tire' ? 'Шиномонтаж' : 'Витрата') + (x.place ? ' · ' + x.place : '') })),
    ...(c.aligns || []).filter(a => a.km != null && a.date).map(a => ({ date: a.date, km: a.km, src: 'Розвал-сходження' })),
    ...(c.tires || []).flatMap(t => [
      ...(t.periods || []).flatMap(p => [p.from && p.fromKm != null ? { date: p.from, km: p.fromKm, src: 'Шини' } : null, p.to && p.toKm != null ? { date: p.to, km: p.toKm, src: 'Шини' } : null]),
      !t.stored && !t.removedDate && (t.swapDate || t.date) && (t.mountKm ?? t.km) != null ? { date: t.swapDate || t.date, km: t.mountKm ?? t.km, src: 'Шини' + (t.brand ? ' · ' + t.brand : '') } : null,
      t.removedDate && t.removedKm != null ? { date: t.removedDate, km: t.removedKm, src: 'Шини' } : null].filter(Boolean))]
    .sort((a, b) => b.date.localeCompare(a.date) || b.km - a.km || idT(b) - idT(a));
}
/* Редагувати можна лише найсвіжіший запис пробігу, і лише якщо він внесений вручну */
function odoEditable(c) { const top = odoList(c)[0]; return top && top.i != null ? top.i : null; }
function odoEditSheet(c, i) {
  const o = c.odo[i], others = odoList(c).filter(x => x.i !== i), floor = others.length ? Math.max(...others.map(x => x.km)) : 0;
  sheet(`<form novalidate><h3>Виправити пробіг</h3><p class="muted small">Можна змінити лише останній запис. Попередні вже зафіксовані.</p>
    ${input('date', 'Дата', o.date, 'date')}${input('km', 'Пробіг, км', o.km, 'number', 'min="0"')}${acts(true)}</form>`, el => {
    armDelete(el, async () => { const odo = c.odo.filter((_, k) => k !== i); await put('cars', { ...car(), odo }); });
    el.querySelector('form').onsubmit = async e => { e.preventDefault(); const f = e.target; const v = num(f.km.value);
      if (v == null) return fieldErr(f.km, 'Вкажи пробіг');
      if (v < floor) return fieldErr(f.km, `Не менше за попередній (${km(floor)})`);
      const odo = c.odo.map((x, k) => k === i ? { ...x, date: f.date.value || x.date, km: v } : x);
      close(); if (await put('cars', { ...car(), odo })) toast('Пробіг виправлено'); };
  });
}
function odoSheet() {
  const c = car(), cur = curKm(c);
  const ei = odoEditable(c);
  sheet(`<form><h3>Оновити пробіг</h3><div class="g2">${input('date', 'Дата', iso(today()), 'date', 'required')}${input('km', 'Пробіг, км', '', 'number', `required placeholder="${cur ?? ''}"`)}</div>${ei != null ? `<button type="button" class="link" data-x="odo-fix">Виправити останній запис (${esc(km(c.odo[ei].km))})</button>` : ''}${acts(false)}</form>`, el => {
    el.querySelector('[data-x="odo-fix"]')?.addEventListener('click', () => { close(); odoEditSheet(c, ei); });
    el.querySelector('form').onsubmit = async e => { e.preventDefault(); const f = e.target; const v = num(f.km.value);
      if (v == null) return toast('Вкажи пробіг');
      if (cur != null && v < cur) return toast(`Менше за останній відомий (${km(cur)})`);
      const nc = { ...c, odo: [...(c.odo || []), { date: f.date.value || iso(today()), km: v, src: 'Вручну' }] }; close(); if (await put('cars', nc)) toast('Пробіг оновлено'); };
  });
}
function itemRow(i = {}) { return `<div class="irow"><input name="iname" placeholder="Назва" value="${esc(i.name)}" aria-label="Назва"><input name="icode" placeholder="Артикул" value="${esc(i.code)}" aria-label="Артикул"><input name="iprice" type="text" inputmode="decimal" autocomplete="off" placeholder="${cs()}" value="${esc(i.price ?? '')}" aria-label="Ціна"><button type="button" class="ix" data-x="irm" aria-label="Прибрати">×</button></div>`; }
function svcSheet(s) {
  const c = car(), isNew = !s; s = s || { date: iso(today()), km: curKm(c), garage: svcs(c)[0]?.garage || '', items: [{}], done: [] };
  const k0 = isNew ? 'plan' : svcKind(s) || 'plan';
  if (isNew && c.plan.some(p => p.id === 'oil')) s.done = ['oil'];
  const canAuto = isNew && !!(sampleApi && aiOn() && assetsApi);
  const HINT = 'Додай фото або PDF накладної — поля заповняться самі. Друге поле — для другої сторінки чи ще одного рахунку. Потім перевір і збережи.';
  sheet(`<form><h3>${isNew ? 'Новий запис ТО' : 'Запис від ' + fmtD(s.date)}</h3>
    ${canAuto ? `<div class="shots">${[['a', '1. Накладна'], ['b', '2. Ще сторінка']].map(([k, l]) => `<label class="shot" data-k="${k}"><input type="file" accept="image/*,application/pdf" hidden><span class="shot-ph"><svg class="shot-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/></svg><b>${l}</b><small>Фото або PDF</small></span></label>`).join('')}</div><p class="ai-status muted small">${HINT}</p>` : isNew && aiLocked() ? lockedShots([['1. Накладна', 'Фото або PDF'], ['2. Ще сторінка', 'Фото або PDF']], 'doc') : ''}
    <div class="fs-fields"><div class="kind-f"><span class="kind-l">Які роботи?</span><div class="seg seg3" role="radiogroup" aria-label="Тип робіт">${Object.entries(SVC_KINDS).map(([v, t]) => `<label class="seg-i"><input type="radio" name="kind" value="${v}"${k0 === v ? ' checked' : ''}><span>${t.replace(' ТО', '')}</span></label>`).join('')}</div></div>
    <div class="g2">${input('date', 'Дата', s.date, 'date', 'required')}${input('km', 'Пробіг, км', s.km, 'number')}</div>
    <div class="g2">${input('invoice', 'Рахунок №', s.invoice)}${input('total', `Сума, ${cs()}`, s.total, 'number')}</div>
    ${input('garage', 'СТО', s.garage)}
    <fieldset><legend>Позиції</legend><div id="irows">${(s.items?.length ? s.items : [{}]).map(itemRow).join('')}</div><button type="button" class="link" data-x="iadd">+ Позиція</button></fieldset>
    <fieldset><legend>Виконано з регламенту</legend><div class="checks">${c.plan.map(p => `<label class="chk"><input type="checkbox" name="done" value="${esc(p.id)}"${(s.done || []).includes(p.id) ? ' checked' : ''}><span>${esc(p.name)}</span></label>`).join('')}</div><small>Познач, щоб «Наступні роботи» перерахувались. Для нових позицій ставиться автоматично.</small></fieldset>
    <label>Нотатки<textarea name="notes" rows="2">${esc(s.notes)}</textarea></label>${filesField(s.files, 'Накладні')}</div>${acts(!isNew)}</form>`, el => {
    const f = el.querySelector('form'), rows = el.querySelector('#irows'); const files = [...(s.files || [])]; mountFiles(el, files);
    /* новий запис: спершу фото/PDF накладної, або «Ввести вручну» */
    const shots = {};
    el.querySelector('[data-ai-lock]')?.addEventListener('click', () => aiSheet(() => svcSheet()));
    if (canAuto) photoMode(f, el, HINT, shots, async imgs => {
      const lang = window.LANG === 'en' ? 'English' : 'Ukrainian';
      const prompt = `Photos/pages of a car service (garage) invoice, usually from Cyprus (Greek or English). Today is ${iso(today())}. The user's currency is ${cur().code}.
Read: invoice date, invoice number, odometer/mileage in km if printed, garage name (short, e.g. "EN Autoexpert, Limassol"), total amount paid (incl. VAT), and every line item (parts and labour) with part code if printed and its line price (incl. VAT if the invoice shows it that way; otherwise as printed).
Translate item names into short ${lang} names (e.g. "Oil filter" -> "${lang === 'English' ? 'Oil filter' : 'Масляний фільтр'}"); keep brand/part codes as is.
Decide kind: "plan" for routine maintenance (oil, filters, scheduled service), "unplan" for repairs, "tuning" for upgrades/cosmetic.
Reply with only JSON: {"date":"YYYY-MM-DD"|null,"invoice":string|null,"km":number|null,"garage":string|null,"total":number|null,"kind":"plan"|"unplan"|"tuning"|null,"items":[{"name":string,"code":string|null,"price":number|null}],"note":string|null}
Use dot decimals, null for anything unreadable. "note" = a short ${lang} remark only if something is unclear.`;
      const r = await sampleApi.json(prompt, { images: imgs });
      if (!r || typeof r !== 'object') return false;
          const set = (k, v) => { if (v != null && v !== '' && f[k]) f[k].value = v; };
          if (/^\d{4}-\d{2}-\d{2}$/.test(String(r.date || '')) && r.date <= iso(today())) set('date', r.date);
          set('invoice', r.invoice ? String(r.invoice).slice(0, 30) : null); if (num(r.total) != null) set('total', window.LANG === 'en' ? num(r.total).toFixed(2) : num(r.total).toFixed(2).replace('.', ','));
          if (num(r.km) != null) set('km', Math.round(num(r.km)));
          if (r.garage) set('garage', String(r.garage).slice(0, 60));
          if (r.kind && SVC_KINDS[r.kind]) { const rb = f.querySelector(`input[name=kind][value="${r.kind}"]`); if (rb) { rb.checked = true; rb.dispatchEvent(new Event('change')); } }
          const its = Array.isArray(r.items) ? r.items.filter(i => i && i.name).slice(0, 40).map(i => ({ name: String(i.name).slice(0, 80), code: i.code ? String(i.code).slice(0, 40) : '', price: num(i.price) })) : [];
          if (its.length) { rows.innerHTML = its.map(itemRow).join(''); rows.dispatchEvent(new Event('change')); syncAdd(); }
      return r.note ? String(r.note).slice(0, 200) : '';
    });
    const addB = el.querySelector('[data-x=iadd]');
    const syncAdd = () => { const last = [...rows.querySelectorAll('[name=iname]')].pop(); addB.hidden = !!last && !last.value.trim(); };
    addB.onclick = () => { rows.insertAdjacentHTML('beforeend', itemRow()); syncAdd(); [...rows.querySelectorAll('[name=iname]')].pop()?.focus(); };
    rows.onclick = e => { if (e.target.closest('[data-x=irm]')) { e.target.closest('.irow').remove(); syncAdd(); } };
    rows.addEventListener('input', syncAdd); syncAdd();
    rows.addEventListener('change', () => { const items = readItems(f); for (const id of autoDone(c, items)) { const cb = f.querySelector(`input[name=done][value="${id}"]`); if (cb && !cb.dataset.touched) cb.checked = true; } });
    f.querySelectorAll('input[name=done]').forEach(cb => cb.addEventListener('change', () => cb.dataset.touched = 1));
    f.querySelectorAll('input[name=kind]').forEach(rb => rb.addEventListener('change', () => { f.querySelector('.kind-f').classList.remove('has-err'); f.querySelector('.kind-f .ferr')?.remove();
      const oil = f.querySelector('input[name=done][value="oil"]'); if (oil && !oil.dataset.touched) oil.checked = rb.value === 'plan' || (oil.checked && rb.value !== 'unplan'); }));
    armDelete(el, () => del('services', s.id));
    f.onsubmit = async e => { e.preventDefault();
      if (!f.querySelector('input[name=kind]:checked')) { const w = f.querySelector('.kind-f'); w.querySelector('.ferr')?.remove(); const m = document.createElement('span'); m.className = 'ferr'; m.setAttribute('role', 'alert'); m.textContent = 'Обери, які роботи: планове, непланове чи тюнінг'; w.append(m); w.classList.add('has-err'); m.style.top = (w.querySelector('.seg').offsetTop + w.querySelector('.seg').offsetHeight + 12) + 'px'; w.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
      const items = readItems(f); const total = num(f.total.value) ?? (items.length ? +items.reduce((a, i) => a + (+i.price || 0), 0).toFixed(2) : null);
      for (const x of Object.values(shots)) { try { const blob = x.isPdf ? x.file : await shrink(x.file, 2200); const up = await assetsApi.upload(blob);
        files.push({ id: up.id, name: (s.invoice || f.invoice.value.trim()) ? 'Накладна ' + f.invoice.value.trim() : 'Накладна', type: up.contentType || blob.type }); } catch (e) { toast('Накладна не збереглась'); } }
      const rec = { ...s, id: s.id || uid(), carId: s.carId || c.id, date: f.date.value, km: num(f.km.value), invoice: f.invoice.value.trim(), total, garage: f.garage.value.trim(), notes: f.notes.value.trim(), kind: f.querySelector('input[name=kind]:checked').value, tuning: f.querySelector('input[name=kind]:checked').value === 'tuning', files, items, done: [...f.querySelectorAll('input[name=done]:checked')].map(x => x.value) };
      close(); if (await put('services', rec)) toast('Збережено'); };
  });
}
/* фото-режим для форм: слоти «1/2», кнопки «Ввести вручну» / «Додати фото», розпізнавання */
function photoMode(f, el, HINT, shots, run) {
  /* фото-режим: кожне додане фото/PDF одразу розпізнається; на плитках — індикатор, потім ✓ або «!»; «Далі» веде до заповнених полів */
  const status = el.querySelector('.ai-status'); let busy = false, again = false, note = '', okRun = false;
  const mode = m => { f.classList.toggle('fs-photo', m === 'photo'); f.classList.toggle('fs-manual', m === 'manual'); };
  mode('photo');
  const acts_ = f.querySelector('.actions'), manB = document.createElement('button'), phB = document.createElement('button'), nextB = document.createElement('button');
  manB.type = phB.type = nextB.type = 'button'; manB.className = 'btn ghost fs-to-man fs-ib'; phB.className = 'btn ghost fs-to-photo fs-ib'; nextB.className = 'btn fs-next'; nextB.hidden = true; nextB.textContent = 'Далі';
  manB.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg><span>Ввести вручну</span>';
  phB.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/></svg><span>Додати фото</span>';
  acts_.prepend(manB); acts_.prepend(phB); acts_.append(nextB);
  const slots = () => [...el.querySelectorAll('.shot:not(.shot-off)')].filter(x => shots[x.dataset.k]);
  const mark = state => slots().forEach(slot => { const ph = slot.querySelector('.shot-ph'); slot.dataset.st = state; ph.querySelector('.shot-st')?.remove();
    ph.insertAdjacentHTML('beforeend', state === 'busy' ? '<span class="shot-st busy"><i class="spin"></i></span>' : state === 'ok' ? '<span class="shot-st ok"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>' : '<span class="shot-st bad">!</span>'); });
  const say = t => { if (!f.classList.contains('fs-manual')) status.textContent = t; };
  manB.onclick = () => { mode('manual'); status.textContent = ''; };
  phB.onclick = () => { mode('photo'); status.textContent = busy ? 'Розпізнаю… Якщо інтернет повільний, це може зайняти до хвилини.' : okRun ? 'Готово! Натисни «Далі», щоб перевірити поля.' : HINT; };
  nextB.onclick = () => { mode('manual'); status.textContent = (note ? note + ' ' : '') + 'Перевір поля й натисни «Зберегти».'; };
  const go = async () => {
    if (busy) { again = true; return; }
    const imgs = Object.values(shots).flatMap(x => x.imgs).slice(0, 4);
    if (!imgs.length) { mark('bad'); say('Не вдалося прочитати файл — натисни на нього, щоб замінити, або «Ввести вручну».'); return; }
    busy = true; nextB.hidden = true; mark('busy'); say('Розпізнаю… Якщо інтернет повільний, це може зайняти до хвилини.');
    try { const r = await run(imgs, status, mode); okRun = r !== false; note = okRun ? (r || '') : '';
      if (!again) { mark(okRun ? 'ok' : 'bad'); nextB.hidden = !okRun;
        say(okRun ? 'Готово! Натисни «Далі», щоб перевірити поля, або додай ще сторінку.' : 'Не вдалося розпізнати — натисни на фото, щоб замінити, або «Ввести вручну».'); } }
    catch (e) { okRun = false; if (!again) { mark('bad');
      say(/429|rate/i.test(String(e)) ? 'Забагато запитів, спробуй трохи пізніше або заповни вручну.' : 'Не вдалося розпізнати — натисни на фото, щоб спробувати ще раз, або «Ввести вручну».'); } }
    finally { busy = false; if (again) { again = false; go(); } }
  };
  el.querySelectorAll('.shot:not(.shot-off)').forEach(slot => { const inp = slot.querySelector('input');
    inp.onchange = async () => { const file = inp.files[0]; if (!file) return; inp.value = '';
      const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
      let imgs = []; try { imgs = isPdf ? await pdfToImages(file, 3) : [await shrink(file, 1800)]; } catch (e) { imgs = []; }
      shots[slot.dataset.k] = { file, imgs, isPdf }; slot.classList.add('has');
      slot.querySelector('.shot-ph').innerHTML = imgs[0] ? `<img src="${URL.createObjectURL(imgs[0])}" alt=""><small class="shot-l">${isPdf ? 'PDF' : 'Фото'}</small>` : `${FILE_ICON}<small class="shot-l">${esc(file.name)}</small>`;
      go(); }; });
}
const sumItems = items => +items.reduce((a, i) => a + (+i.price || 0), 0).toFixed(2);
function readItems(f) { return [...f.querySelectorAll('.irow')].map(r => ({ name: r.querySelector('[name=iname]').value.trim(), code: r.querySelector('[name=icode]').value.trim(), qty: 1, price: num(r.querySelector('[name=iprice]').value) })).filter(i => i.name || i.code); }

function recSheet(r) {
  const isNew = !r; r = r || { date: iso(today()), text: '', done: false, note: '', src: 'me' }; let mine = isMine(r);
  const PH = 'Напр. скрипить підшипник переднього колеса';
  sheet(`<form><h3>${isNew ? 'Новий запис' : mine ? 'Моя замітка' : 'Порада СТО'}</h3>
    <div class="km-seg rec-src" role="tablist"><button type="button" data-src="me"${mine ? ' class="on"' : ''}>Моя замітка</button><button type="button" data-src="sto"${mine ? '' : ' class="on"'}>Порада СТО</button></div>
    ${input('date', 'Дата', r.date, 'date')}<label><span class="rec-q">${mine ? 'Що помітив' : 'Що зробити'}</span><textarea name="text" rows="3" required placeholder="${mine ? PH : ''}">${esc(r.text)}</textarea></label><div class="rec-note"${mine ? ' hidden' : ''}>${input('note', 'Примітка', r.note)}</div>${acts(!isNew)}</form>`, el => {
    el.querySelectorAll('.rec-src button').forEach(b => b.onclick = () => { mine = b.dataset.src === 'me';
      el.querySelectorAll('.rec-src button').forEach(x => x.classList.toggle('on', x === b));
      el.querySelector('.rec-q').textContent = mine ? 'Що помітив' : 'Що зробити'; el.querySelector('.rec-note').hidden = mine; el.querySelector('textarea[name=text]').placeholder = mine ? PH : ''; });
    armDelete(el, () => del('recs', r.id));
    el.querySelector('form').onsubmit = e => { e.preventDefault(); const f = e.target;
      const v = { ...r, id: r.id || uid(), carId: r.carId || car().id, date: f.date.value, text: f.text.value.trim() }; if (mine) v.src = 'me'; else { v.note = f.note.value.trim(); delete v.src; }
      if (!v.text) return toast(mine ? 'Опиши, що помітив' : 'Опиши роботу');
      close(); put('recs', v); };
  });
}
function planSheet(p) {
  const c = car(), isNew = !p; p = p || { name: '', km: '', months: 12, kw: [] };
  sheet(`<form><h3>${isNew ? 'Нова робота' : esc(p.name)}</h3>${input('name', 'Назва', p.name, 'text', 'required')}
    <div class="g2">${input('km', 'Кожні, км', p.km, 'number')}${input('months', 'Або кожні, міс', p.months, 'number')}</div>
    ${input('kw', 'Ключові слова для автопозначення (через кому)', (p.kw || []).join(', '))}${acts(!isNew && c.plan.length > 1)}</form>`, el => {
    armDelete(el, () => put('cars', { ...c, plan: c.plan.filter(x => x.id !== p.id) }));
    el.querySelector('form').onsubmit = e => { e.preventDefault(); const f = e.target;
      const v = { ...p, id: p.id || uid(), name: f.name.value.trim(), km: num(f.km.value), months: num(f.months.value), kw: f.kw.value.split(',').map(x => x.trim()).filter(Boolean) };
      if (!v.km && !v.months) return toast('Вкажи кілометри або місяці');
      const plan = isNew ? [...c.plan, v] : c.plan.map(x => x.id === p.id ? v : x); close(); put('cars', { ...c, plan }); };
  });
}
const FUELS = { petrol: 'Бензин', diesel: 'Дизель', hybrid: 'Гібрид', electric: 'Електро', lpg: 'Газ (LPG)' };
const engineStr = c => [c.engine, FUELS[c.fuel] && FUELS[c.fuel].toLowerCase()].filter(Boolean).join(' ');
const CAR_BRANDS = ["Abarth", "Acura", "Aiways", "Alfa Romeo", "Alpine", "Aston Martin", "Audi", "Avatr", "BAIC", "Bentley", "BMW", "Bugatti", "Buick", "BYD", "Cadillac", "Caterham", "Changan", "Chery", "Chevrolet", "Chrysler", "Citroën", "Cupra", "Dacia", "Daewoo", "Daihatsu", "Daimler", "Datsun", "Dodge", "Dongfeng", "DS", "Ferrari", "Fiat", "Fisker", "Ford", "Forthing", "GAC", "GAZ", "Geely", "Genesis", "GMC", "Great Wall", "Haval", "Hino", "Holden", "Honda", "Hongqi", "Hummer", "Hyundai", "Ineos", "Infiniti", "Isuzu", "Iveco", "JAC", "Jaecoo", "Jaguar", "Jeep", "Jetour", "KGM", "Kia", "Koenigsegg", "Lada", "Lamborghini", "Lancia", "Land Rover", "Leapmotor", "Lexus", "Li Auto", "Lincoln", "Lotus", "Lucid", "Lynk & Co", "Mahindra", "Maserati", "Maxus", "Maybach", "Mazda", "McLaren", "Mercedes-Benz", "Mercury", "MG", "Mini", "Mitsubishi", "Morgan", "Moskvich", "NIO", "Nissan", "Oldsmobile", "Omoda", "Opel", "Pagani", "Perodua", "Peugeot", "Plymouth", "Polestar", "Pontiac", "Porsche", "Proton", "RAM", "Renault", "Rimac", "Rivian", "Rolls-Royce", "Rover", "Saab", "Saturn", "Scion", "SEAT", "Seres", "Škoda", "Smart", "SsangYong", "Subaru", "Suzuki", "Tata", "Tatra", "Tesla", "Toyota", "Trabant", "UAZ", "Vauxhall", "VinFast", "Volkswagen", "Volvo", "Voyah", "Wartburg", "XPeng", "Yugo", "Zastava", "ZAZ", "Zeekr"];
// марка зі списку — у правильному написанні (bmw → BMW, skoda → Škoda); якщо в списку немає — як ввела людина
const brandKey = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9а-яіїєґ]/g, '');
const normBrand = v => { v = String(v || '').trim().replace(/\s+/g, ' '); const k = brandKey(v); return CAR_BRANDS.find(b => brandKey(b) === k) || v; };
/* моделі популярних марок; якщо марки чи моделі тут немає — зберігається введене */
const CAR_MODELS = {"Abarth":["500","595","695","124 Spider","600e"],"Alfa Romeo":["145","146","147","156","159","166","Brera","Giulia","Giulietta","GT","MiTo","Stelvio","Tonale","Junior"],"Audi":["A1","A2","A3","A4","A4 Allroad","A5","A6","A6 Allroad","A7","A8","Q2","Q3","Q4 e-tron","Q5","Q6 e-tron","Q7","Q8","e-tron","e-tron GT","R8","RS3","RS4","RS6","S3","S4","TT"],"BMW":["1 Series","2 Series","2 Series Active Tourer","3 Series","4 Series","5 Series","6 Series","7 Series","8 Series","i3","i4","i5","i7","iX","iX1","iX3","X1","X2","X3","X4","X5","X6","X7","XM","Z3","Z4","M2","M3","M4","M5"],"BYD":["Atto 2","Atto 3","Dolphin","Dolphin Surf","Han","Seal","Seal U","Sealion 7","Tang"],"Chery":["Tiggo 4","Tiggo 7","Tiggo 7 Pro","Tiggo 8","Tiggo 8 Pro","Arrizo 5"],"Chevrolet":["Aveo","Camaro","Captiva","Cruze","Epica","Lacetti","Malibu","Matiz","Orlando","Spark","Tahoe","Trax","Volt"],"Citroën":["Berlingo","C1","C2","C3","C3 Aircross","C3 Picasso","C4","C4 Cactus","C4 Picasso","C4 X","C5","C5 Aircross","C5 X","C-Elysée","DS3","DS4","DS5","Jumper","Jumpy","Nemo","Saxo","Xsara","Xsara Picasso","ë-C4"],"Cupra":["Born","Formentor","Leon","Ateca","Tavascan","Terramar"],"Dacia":["Bigster","Dokker","Duster","Jogger","Lodgy","Logan","Sandero","Sandero Stepway","Spring"],"Daewoo":["Lanos","Matiz","Nexia","Nubira","Sens","Lacetti","Kalos"],"DS":["DS 3","DS 4","DS 7","DS 9"],"Fiat":["124 Spider","500","500e","500L","500X","600","Bravo","Doblo","Ducato","Fiorino","Freemont","Grande Punto","Panda","Punto","Qubo","Scudo","Seicento","Stilo","Tipo"],"Ford":["B-Max","Bronco","C-Max","EcoSport","Edge","Escape","Explorer","Fiesta","Focus","Fusion","Galaxy","Ka","Kuga","Mondeo","Mustang","Mustang Mach-E","Puma","Ranger","S-Max","Tourneo Connect","Tourneo Custom","Transit","Transit Connect","Transit Custom"],"Geely":["Atlas","Coolray","Emgrand","Geometry C","Monjaro","Tugella"],"Haval":["H6","Jolion","H9","Dargo"],"Honda":["Accord","City","Civic","CR-V","CR-Z","e","e:Ny1","FR-V","HR-V","Insight","Jazz","Legend","Pilot","ZR-V"],"Hyundai":["Accent","Bayon","Creta","Elantra","Getz","i10","i20","i30","i40","Ioniq","Ioniq 5","Ioniq 6","ix20","ix35","Kona","Matrix","Santa Fe","Sonata","Staria","Tucson","Veloster"],"Infiniti":["EX","FX","G","M","Q30","Q50","Q60","Q70","QX30","QX50","QX60","QX70","QX80"],"Isuzu":["D-Max","MU-X","Trooper"],"Jaguar":["E-Pace","F-Pace","F-Type","I-Pace","S-Type","X-Type","XE","XF","XJ"],"Jeep":["Avenger","Cherokee","Compass","Grand Cherokee","Renegade","Wrangler"],"Kia":["Carens","Ceed","EV3","EV6","EV9","Niro","Optima","Picanto","ProCeed","Rio","Sorento","Soul","Sportage","Stinger","Stonic","Venga","XCeed"],"Lada":["2101","2104","2105","2106","2107","2108","2109","2110","2112","Granta","Kalina","Largus","Niva","Niva Travel","Priora","Vesta","XRAY"],"Land Rover":["Defender","Discovery","Discovery Sport","Freelander","Range Rover","Range Rover Evoque","Range Rover Sport","Range Rover Velar"],"Lexus":["CT","ES","GS","IS","LBX","LC","LS","LX","NX","RC","RX","RZ","UX"],"Mazda":["2","3","5","6","323","626","BT-50","CX-3","CX-30","CX-5","CX-60","CX-7","CX-80","CX-9","MX-30","MX-5","RX-8","Tribute"],"Mercedes-Benz":["A-Class","B-Class","C-Class","CLA","CLK","CLS","E-Class","EQA","EQB","EQC","EQE","EQS","G-Class","GLA","GLB","GLC","GLE","GLK","GLS","M-Class","S-Class","SL","SLK","Sprinter","Vito","V-Class","Viano","Citan"],"MG":["3","4","5","Cyberster","HS","Marvel R","MG4","MG5","ZS","ZS EV"],"Mini":["Cooper","Countryman","Clubman","Paceman","Cabrio","Aceman"],"Mitsubishi":["ASX","Carisma","Colt","Eclipse Cross","Galant","L200","Lancer","Lancer Evolution","Outlander","Outlander PHEV","Pajero","Pajero Sport","Space Star"],"Nissan":["350Z","Almera","Ariya","Juke","Leaf","Micra","Murano","Navara","Note","Pathfinder","Patrol","Primera","Pulsar","Qashqai","Qashqai+2","Terrano","Tiida","X-Trail"],"Omoda":["5","7","E5"],"Opel":["Adam","Agila","Antara","Astra","Combo","Corsa","Crossland","Frontera","Grandland","Insignia","Karl","Meriva","Mokka","Movano","Omega","Signum","Tigra","Vectra","Vivaro","Zafira"],"Peugeot":["106","107","108","206","207","208","301","306","307","308","406","407","408","508","2008","3008","4008","5008","607","Bipper","Boxer","Expert","Partner","Rifter","e-208","e-2008"],"Polestar":["2","3","4"],"Porsche":["911","718 Boxster","718 Cayman","Cayenne","Macan","Panamera","Taycan"],"Renault":["Arkana","Austral","Captur","Clio","Espace","Fluence","Grand Scénic","Kadjar","Kangoo","Koleos","Laguna","Latitude","Logan","Megane","Megane E-Tech","Modus","Rafale","Scénic","Symbol","Talisman","Trafic","Twingo","Zoe","5 E-Tech"],"SEAT":["Alhambra","Altea","Arona","Ateca","Cordoba","Exeo","Ibiza","Leon","Mii","Tarraco","Toledo"],"Škoda":["Citigo","Elroq","Enyaq","Fabia","Felicia","Kamiq","Karoq","Kodiaq","Octavia","Rapid","Roomster","Scala","Superb","Yeti"],"Smart":["ForFour","ForTwo","#1","#3"],"SsangYong":["Actyon","Korando","Kyron","Musso","Rexton","Tivoli","Torres"],"KGM":["Korando","Musso","Rexton","Tivoli","Torres"],"Subaru":["BRZ","Crosstrek","Forester","Impreza","Legacy","Levorg","Outback","Solterra","WRX","XV"],"Suzuki":["Alto","Baleno","Celerio","Grand Vitara","Ignis","Jimny","Kizashi","Liana","S-Cross","Splash","Swift","SX4","Vitara","Wagon R"],"Tesla":["Model 3","Model S","Model X","Model Y","Cybertruck"],"Toyota":["4Runner","Auris","Avensis","Aygo","Aygo X","bZ4X","C-HR","Camry","Celica","Corolla","Corolla Cross","GR86","GR Yaris","Hiace","Highlander","Hilux","Land Cruiser","Mirai","Prius","Prius+","ProAce","RAV4","Supra","Urban Cruiser","Verso","Yaris","Yaris Cross"],"Volkswagen":["Amarok","Arteon","Beetle","Bora","Caddy","California","Caravelle","Crafter","Eos","Fox","Golf","Golf Plus","Golf Sportsvan","ID.3","ID.4","ID.5","ID.7","ID. Buzz","Jetta","Lupo","Multivan","Passat","Passat B5","Passat B6","Passat B7","Passat B8","Passat CC","Phaeton","Polo","Scirocco","Sharan","T-Cross","T-Roc","Taigo","Tiguan","Tiguan Allspace","Touareg","Touran","Transporter","Up"],"Volvo":["C30","C40","EX30","EX90","S40","S60","S80","S90","V40","V50","V60","V70","V90","XC40","XC60","XC70","XC90"],"Dodge":["Avenger","Caliber","Challenger","Charger","Durango","Journey","Nitro","RAM"],"Chrysler":["300C","Grand Voyager","Pacifica","PT Cruiser","Sebring","Voyager"],"Lancia":["Delta","Musa","Thema","Ypsilon"],"Maserati":["Ghibli","GranTurismo","Grecale","Levante","MC20","Quattroporte"],"Ferrari":["296","488","812","F8","Purosangue","Roma","SF90"],"Lamborghini":["Aventador","Huracán","Revuelto","Urus"],"Bentley":["Bentayga","Continental GT","Flying Spur"],"Rolls-Royce":["Cullinan","Ghost","Phantom","Spectre","Wraith"],"Aston Martin":["DB11","DB12","DBX","Vantage"],"Genesis":["G70","G80","G90","GV60","GV70","GV80"],"Cadillac":["CT5","Escalade","Lyriq","XT4","XT5","XT6"],"ZAZ":["Forza","Lanos","Sens","Slavuta","Tavria","Vida","Zaporozhets"],"Daihatsu":["Charade","Cuore","Materia","Sirion","Terios"],"Saab":["9-3","9-5"],"Rover":["25","45","75"],"Alpine":["A110","A290"],"Lynk & Co":["01","02"],"XPeng":["G6","G9","P7"],"NIO":["EL6","EL7","ET5","ET7"],"Zeekr":["001","7X","X"],"Leapmotor":["B10","C10","T03"],"Jaecoo":["7"],"Maxus":["Deliver 9","eDeliver 3","T90","Mifa 9"],"Iveco":["Daily"],"RAM":["1500","2500","ProMaster"]};
const modelsOf = make => CAR_MODELS[normBrand(make)] || [];
const normModel = (make, v) => { v = String(v || '').trim().replace(/\s+/g, ' '); const k = brandKey(v); return modelsOf(make).find(m => brandKey(m) === k) || v; };
/* власний випадний список підказок (рідний <datalist> на iPhone й у вбудованих вікнах не показується) */
function acSuggest(inp, getList, onPick) {
  if (!inp) return; const box = document.createElement('div'); box.className = 'ac-list'; box.hidden = true;
  inp.parentElement.classList.add('ac-host'); inp.after(box);
  // порожнє поле — увесь список (прокручується), інакше — збіги
  const show = () => { const all = getList(); if (!all.length) { box.hidden = true; return; } const q = brandKey(inp.value);
    const st = all.filter(b => brandKey(b).startsWith(q)), inn = q ? all.filter(b => !brandKey(b).startsWith(q) && brandKey(b).includes(q)) : [];
    const list = q ? [...st, ...inn].slice(0, 8) : all;
    if (!list.length || (list.length === 1 && list[0] === inp.value)) { box.hidden = true; return; }
    box.innerHTML = list.map(b => `<button type="button" data-b="${esc(b)}">${esc(b)}</button>`).join(''); box.hidden = false; };
  inp.addEventListener('input', show); inp.addEventListener('focus', show); inp.addEventListener('click', () => { if (box.hidden) show(); });
  inp.addEventListener('blur', () => setTimeout(() => { box.hidden = true; }, 200));
  // pointerdown лише тримає фокус у полі; вибір — на click, інакше на телефоні «фантомний» дотик
  // після закриття списку влучав у поле під ним (Об’єм двигуна)
  box.addEventListener('pointerdown', e => e.preventDefault());
  box.addEventListener('click', e => { const b = e.target.closest('[data-b]'); if (!b) return; e.preventDefault(); e.stopPropagation();
    inp.value = b.dataset.b; box.hidden = true; inp.dispatchEvent(new Event('change')); onPick?.(inp); });
  const refresh = () => inp.classList.toggle('ac-input', getList().length > 0); refresh();
  return { refresh, hide: () => { box.hidden = true; } };
}
const FIC = {make:'<path fill="currentColor" d="M19.75 4.838A2.03 2.03 0 0 1 21 6.642v5.435l-.033.759c-.275 3.173-2.131 5.788-4.923 7.26l-3.443 1.721c-.299.122-.5.17-.833.118l-.369-.118l-3.443-1.721c-.911-.48-1.739-1.066-2.454-1.811c-1.629-1.7-2.451-3.87-2.502-6.208V6.642c.02-.397.123-.761.352-1.091s.533-.554.898-.713l7.104-2.664l.407-.099c.348-.042.56-.001.885.099ZM5.005 6.696L5 6.744v5.29c.053 2.461 1.216 4.685 3.338 5.987l.551.305L12 19.882l3.111-1.556l.551-.305c2.122-1.302 3.285-3.526 3.338-5.987v-5.29l-.005-.048l-.043-.021l-6.896-2.586c-.136-.018.024-.018-.112 0L5.048 6.675Z"/>',model:'<path fill="currentColor" d="m16.975 13.064l.418.216c.985.72.742 2.274-.418 2.656l-.475.077l-.475-.077l-.418-.216c-.985-.72-.742-2.274.418-2.656l.475-.077Zm-9 0l.418.216c.985.72.742 2.274-.418 2.656l-.475.077l-.475-.077l-.418-.216c-.985-.72-.742-2.274.418-2.656l.475-.077ZM19.83 8.423c.367-.153.825-.449 1.239-.421c.754.052 1.183.929.761 1.556c-.239.355-.73.502-1.104.658l.975 1.949c.187.414.281.814.299 1.268v2.607c-.035.858-.369 1.648-1.027 2.212l.027.168v1.16c-.027.331-.075.533-.28.813c-.72.985-2.274.742-2.656-.418C17.969 19.689 18 19.28 18 19H6c0 .28.031.689-.064.975c-.382 1.16-1.936 1.403-2.656.418c-.205-.28-.253-.482-.28-.813v-1.16l.027-.168c-.658-.564-.992-1.354-1.027-2.212v-2.607a3.3 3.3 0 0 1 .299-1.268l.975-1.949c-.374-.156-.865-.303-1.104-.658c-.422-.627.007-1.504.761-1.556c.414-.028.872.268 1.239.421l1.401-2.801c.381-.692.966-1.224 1.724-1.474c.337-.111.552-.134.901-.148h7.608c.349.014.564.037.901.148c.758.25 1.343.782 1.724 1.474ZM5.166 10.904L4.123 12.99c-.08.176-.116.328-.123.521v2.449c.025.622.418 1.015 1.04 1.04h13.92c.622-.025 1.015-.418 1.04-1.04v-2.449a1.3 1.3 0 0 0-.123-.521l-1.043-2.086c-4.669 1.435-8.999 1.435-13.668 0m.907-1.814c4.002 1.193 7.852 1.193 11.854 0l-1.251-2.501A1.07 1.07 0 0 0 15.724 6H8.276a1.07 1.07 0 0 0-.952.589Z"/>',engine:'<path fill="currentColor" d="M10.234 14H9l-.261-.035c-.662-.178-.892-.905-.596-1.479l1.5-2.5c.113-.164.195-.263.372-.36a1.004 1.004 0 0 1 1.455.631c.068.27.012.516-.113.757l-.591.986H12l.261.035c.662.178.892.905.596 1.479l-1.5 2.5c-.113.164-.195.263-.372.36a1.004 1.004 0 0 1-1.455-.631c-.068-.27-.012-.516.113-.757ZM11 6h2.764c.314.012.608.081.894.211l3.236 1.618c.426.233.768.578.954 1.031c.099.243.143.497.152.758V12h1c0-.352-.096-1.102.134-1.5c.436-.755 1.606-.601 1.832.241L22 11v4c-.013.198-.033.325-.134.5c-.436.755-1.606.601-1.832-.241L20 15v-1h-1c0 1.206.218 2.276-.8 3.1l-3.333 2.5a2.2 2.2 0 0 1-1.2.4H5c-.494-.018-.961-.18-1.333-.513c-.428-.384-.646-.918-.667-1.487V8c.042-1.135.865-1.958 2-2h4V5H8l-.259-.034C6.899 4.74 6.745 3.57 7.5 3.134c.175-.101.302-.121.5-.134h4l.259.034c.842.226.996 1.396.241 1.832c-.398.23-1.148.134-1.5.134ZM5.006 8.006v9.988l.051.006h8.556c.135-.029-.029.025.097-.032l3.243-2.433l.041-.038V9.622l-.044-.029l-3.134-1.567l-.11-.026H5.057Z"/>',fuel:'<path fill="currentColor" d="M11.382 2.214L12 3zc.474-.278.762-.278 1.236 0L12 3l.618-.786c2.897 2.339 6.147 6.01 7.095 9.652C21.044 16.979 17.338 22 12 22s-9.044-5.021-7.713-10.134c.948-3.642 4.198-7.313 7.095-9.652M12 4.308C9.625 6.39 6.816 9.536 6.144 12.696C5.347 16.45 8.136 20 12 20s6.653-3.55 5.856-7.304C17.184 9.536 14.375 6.39 12 4.308m.618-.522"/>',el:'<path fill="currentColor" d="M9.711 15H4c-.872-.055-1.284-.935-.768-1.64l10-12c.691-.73 1.801-.263 1.763.742L14.289 9H20c.872.055 1.284.935.768 1.64l-10 12c-.691.73-1.801.263-1.763-.742Zm1.617 3.844L17.865 11h-4.683c-.612-.043-1.015-.488-.995-1.102l.485-4.742L6.135 13h4.683c.612.043 1.015.488.995 1.102Z"/>',year:'<path fill="currentColor" d="M7 5V4a1.04 1.04 0 0 1 .22-.625c.51-.637 1.568-.401 1.754.396L9 4v1h6V4a1.04 1.04 0 0 1 .22-.625c.51-.637 1.568-.401 1.754.396L17 4v1h2c.641.026 1.229.293 1.614.819c.257.351.369.751.386 1.181v12c-.046 1.146-.854 1.954-2 2H5c-.535-.022-1.03-.202-1.414-.586S3.022 19.535 3 19V7c.022-.535.202-1.03.586-1.414S4.465 5.022 5 5Zm12 7H5v7h14ZM5 10h14V7H5Z"/>',plate:'<path fill="currentColor" d="M9.994 14.006H7.006c-.009.244.025.511-.04.753c-.226.842-1.396.996-1.832.241c-.178-.308-.153-.723-.134-1.057c.034-.593.275-1.131.745-1.508c.352-.282.753-.409 1.198-.435h3.114c.326.019.524.051.825.198c.535.262.937.763 1.072 1.344c.086.368.113 1.11-.088 1.458c-.436.755-1.606.601-1.832-.241c-.065-.242-.031-.509-.04-.753m8.265-.972c.842.226.996 1.396.241 1.832c-.175.101-.302.121-.5.134h-4c-.451-.03-.844-.288-.966-.741c-.176-.656.327-1.217.966-1.259h4Zm-2-3c.842.226.996 1.396.241 1.832c-.175.101-.302.121-.5.134h-2c-.36-.024-.68-.178-.866-.5a1 1 0 0 1-.1-.759c.122-.453.515-.711.966-.741h2Zm-7.284-1.97l.418.216c.985.72.742 2.274-.418 2.656l-.475.077l-.475-.077l-.418-.216c-.985-.72-.742-2.274.418-2.656l.475-.077Zm11.483-4.018c.9.21 1.49.995 1.542 1.897v12.114c-.034.593-.275 1.131-.745 1.508c-.352.282-.753.409-1.198.435H3.943c-.593-.034-1.131-.275-1.508-.745c-.282-.352-.409-.753-.435-1.198V5.943c.063-1.1.843-1.88 1.943-1.943h16.114ZM4.006 6.006v11.988h15.988V6.006Z"/>',vin:'<path fill="currentColor" d="M17.034 8.741c.262-.978 1.67-.978 1.932 0L19 9v6c-.03.451-.288.844-.741.966c-.656.176-1.217-.327-1.259-.966V9Zm-3 0c.262-.978 1.67-.978 1.932 0L16 9v6c-.03.451-.288.844-.741.966c-.656.176-1.217-.327-1.259-.966V9ZM11 9c.03-.227.016-.296.134-.5c.132-.228.353-.398.607-.466c.656-.176 1.217.327 1.259.966v6c-.013.198-.033.325-.134.5c-.378.655-1.354.655-1.732 0c-.118-.204-.104-.273-.134-.5c-.03.227-.016.296-.134.5c-.378.655-1.354.655-1.732 0c-.101-.175-.121-.302-.134-.5V9c.05-.755.802-1.269 1.5-.866c.152.088.278.214.366.366c.118.204.104.273.134.5m-5.966-.259c.262-.978 1.67-.978 1.932 0L7 9v6c-.03.451-.288.844-.741.966c-.656.176-1.217-.327-1.259-.966V9ZM22 17.057c-.063 1.1-.843 1.88-1.943 1.943H3.943c-.326-.019-.524-.051-.825-.198c-.683-.334-1.075-1-1.118-1.745V6.943c.019-.326.051-.524.198-.825c.334-.683 1-1.075 1.745-1.118h16.114c1.1.063 1.88.843 1.943 1.943ZM4.006 7.006v9.988h15.988V7.006Z"/>',buyKm:'<path fill="currentColor" d="M18.809 19.325a10 10 0 0 1-3.791 2.212a10.1 10.1 0 0 1-5.31.2a10 10 0 0 1-3.963-1.934C.995 15.992.739 8.815 5.192 4.675C10.036.17 17.855 1.558 20.884 7.404a10 10 0 0 1 1.084 3.777a10.1 10.1 0 0 1-.683 4.54a10.05 10.05 0 0 1-2.476 3.604M4.068 11c.525 0 1.215-.131 1.639.293c.535.534.282 1.477-.448 1.673c-.277.074-1.181.034-1.191.034a7.93 7.93 0 0 0 2.072 4.446c3.648 3.922 10.063 3.21 12.768-1.409c.544-.929.9-1.967 1.024-3.037c-.01 0-.914.04-1.191-.034c-.73-.196-.983-1.139-.448-1.673c.424-.424 1.113-.293 1.638-.293a7.8 7.8 0 0 0-1.616-3.901l-3.61 3.61c.179.423.298.825.298 1.291c0 1.844-1.669 3.26-3.488 2.964A3.004 3.004 0 0 1 8.997 12c0-1.636 1.367-3.003 3.003-3.003c.466 0 .868.119 1.291.298l3.61-3.61A7.8 7.8 0 0 0 13 4.069c0 .525.131 1.214-.293 1.638c-.534.535-1.477.282-1.673-.448C10.96 4.982 11 4.078 11 4.068c-1.441.167-2.747.755-3.903 1.615c.372.371.953.767.953 1.367c0 .756-.845 1.244-1.5.866c-.248-.143-.86-.812-.867-.819C4.823 8.253 4.235 9.559 4.068 11m7.768.016c-1.286.211-.967 2.18.328 1.968c1.286-.211.967-2.18-.328-1.968"/>',oilKm:'<path fill="currentColor" d="M8.034 11.741c.226-.842 1.396-.996 1.832-.241c.101.175.121.302.134.5v5c-.03.451-.288.844-.741.966c-.656.176-1.217-.327-1.259-.966v-5ZM10 5c0-.368-.04-.923.033-1.344C10.201 2.689 11.04 2.035 12 2h3c.569.021 1.103.239 1.487.667c.6.67.513 1.49.513 2.333c1.724.104 2.947 1.237 3 3v11c-.015.505-.122 1.003-.374 1.446C19.08 21.411 18.1 21.967 17 22H7a3.4 3.4 0 0 1-.871-.131C4.851 21.5 4.039 20.297 4 19v-8.333c.02-.663.218-1.258.6-1.8l2-2.667C7.583 4.966 8.54 5 10 5M8.845 7.015c-.28.045-.493.201-.668.416l-1.953 2.603a1.2 1.2 0 0 0-.224.673v8.253c.011.283.09.54.295.745s.462.284.745.295h9.92c.23-.009.44-.057.628-.195c.28-.204.398-.509.412-.845V8.04c-.025-.622-.418-1.015-1.04-1.04H9.039Zm3.161-3.009L12 5h3l-.006-.994Z"/>',tankL:'<path fill="currentColor" d="M19 12c-.285-.023-.36-.012-.632-.102c-1.034-.343-1.609-1.497-1.266-2.53c.081-.244.155-.344.293-.559l-1.102-1.102c-.133-.152-.209-.256-.26-.453A1.01 1.01 0 0 1 17 6c.278 0 .502.114.707.293l3 3l.125.152c.113.17.158.354.168.555v6.5c-.018.489-.134.947-.403 1.361c-1.063 1.637-3.541 1.463-4.365-.307A2.7 2.7 0 0 1 16 16.5V14h-1v5c1.394.161 1.28 1.927 0 2H3c-1.28-.073-1.394-1.839 0-2V5c.013-.325.072-.628.223-.919C3.574 3.403 4.252 3.03 5 3h8c1.146.046 1.954.854 2 2v7c.093 0 .998-.027 1.324.026c.411.067.796.266 1.09.56c.384.384.564.879.586 1.414v2.5l.025.158c.183.545.93.399.975-.158ZM5 13v6h8v-6Zm0-2h8V5H5Z"/>'};
const FIC2 = {diam:'<path fill="currentColor" d="M11.211 20.966c-4.041-.354-7.383-3.42-8.078-7.417a9 9 0 0 1-.009-3.047c.08-.474.139-1.051.584-1.34a1.01 1.01 0 0 1 1.496.529c.125.384-.043.766-.106 1.143a7.02 7.02 0 0 0 1.523 5.645a7.04 7.04 0 0 0 4.764 2.493q.595.052 1.19.004l.591-.074c.48-.081.931-.284 1.379.007c.634.412.582 1.387-.091 1.729c-.221.113-.864.223-.956.238a9 9 0 0 1-2.287.09m4.117-4.224l-8.07-8.069c-.474.14-.896.226-1.393.129c-1.958-.38-2.702-2.821-1.293-4.23c1.408-1.409 3.85-.664 4.23 1.293c.096.497.011.919-.13 1.393l8.07 8.07c.474-.141.896-.226 1.393-.13c1.958.38 2.702 2.822 1.293 4.23c-1.408 1.409-3.85.665-4.23-1.293c-.096-.497-.011-.919.13-1.393m2.234.429c-.645.176-.436 1.095.19.972c.66-.129.41-1.136-.19-.972M6.248 5.857c-.645.176-.435 1.095.19.973c.66-.13.41-1.137-.19-.973m5.777-2.858c4.342.012 8.098 3.172 8.842 7.453a9 9 0 0 1 .009 3.046c-.08.475-.139 1.052-.584 1.341a1.01 1.01 0 0 1-1.496-.53c-.125-.384.042-.766.106-1.143a7.02 7.02 0 0 0-1.523-5.645a7.05 7.05 0 0 0-5.359-2.52a7 7 0 0 0-1.186.097c-.377.063-.759.231-1.143.106c-.719-.234-.922-1.189-.36-1.695c.299-.269.813-.325 1.171-.385a9 9 0 0 1 1.523-.125"/>',coin:'<path fill="currentColor" d="M2 10h1l-.995-.095c.041-.436.021-.511.188-.947c.611-1.591 2.417-2.525 3.93-3.052c3.516-1.227 8.238-1.227 11.754 0c1.513.527 3.319 1.461 3.93 3.052c.167.436.147.511.188.947L21 10h1v4.048a3.25 3.25 0 0 1-.719 1.898c-.976 1.241-2.571 1.92-4.043 2.353c-3.671 1.08-8.801.998-12.289-.686c-.834-.403-1.651-.931-2.23-1.667A3.25 3.25 0 0 1 2 14.048Zm2 3.078c0 .307-.071.885.067 1.245c.411 1.071 2.27 1.766 3.259 2.057c2.868.844 6.48.844 9.348 0c.989-.291 2.848-.986 3.259-2.057c.138-.36.067-.938.067-1.245c-4.189 2.583-11.811 2.583-16 0m7.261-6.064a17 17 0 0 0-3.353.45c-1.4.343-5.538 1.761-3.169 3.683c.329.267.7.48 1.08.664c.484.234.992.417 1.507.569c2.868.844 6.48.844 9.348 0c.989-.291 2.848-.986 3.259-2.057c.375-.978-1.068-1.803-1.752-2.134c-2.082-1.005-4.638-1.261-6.92-1.175"/>',wallet:'<path fill="currentColor" d="M15.771 12.974c-1.28-.299-.816-2.245.46-1.948c1.28.299.816 2.245-.46 1.948M21 15.727V18c-.026.641-.293 1.229-.819 1.614c-.351.257-.751.369-1.181.386H5c-.969-.039-1.814-.692-1.974-1.676L3 18V6c.022-.535.202-1.03.586-1.414S4.465 4.022 5 4h14c.535.022 1.03.202 1.414.586S20.978 5.465 21 6v2.273c.626.389.97.99 1 1.727v4c-.03.737-.374 1.338-1 1.727M20 14v-4h-5l-.324.026c-1.884.306-2.288 2.875-.595 3.751c.291.151.594.21.919.223Zm-1-6V6H5v12h14v-2h-4c-.766-.022-1.493-.209-2.144-.623c-2.788-1.773-2.318-6.03.795-7.144c.439-.157.884-.22 1.349-.233Z"/>',drop:'<path fill="currentColor" d="M11.382 2.214L12 3zc.474-.278.762-.278 1.236 0L12 3l.618-.786c2.897 2.339 6.147 6.01 7.095 9.652C21.044 16.979 17.338 22 12 22s-9.044-5.021-7.713-10.134c.948-3.642 4.198-7.313 7.095-9.652M12 4.308C9.625 6.39 6.816 9.536 6.144 12.696C5.347 16.45 8.136 20 12 20s6.653-3.55 5.856-7.304C17.184 9.536 14.375 6.39 12 4.308m.618-.522"/>',gas:'<path fill="currentColor" d="M19 12c-.285-.023-.36-.012-.632-.102c-1.034-.343-1.609-1.497-1.266-2.53c.081-.244.155-.344.293-.559l-1.102-1.102c-.133-.152-.209-.256-.26-.453A1.01 1.01 0 0 1 17 6c.278 0 .502.114.707.293l3 3l.125.152c.113.17.158.354.168.555v6.5c-.018.489-.134.947-.403 1.361c-1.063 1.637-3.541 1.463-4.365-.307A2.7 2.7 0 0 1 16 16.5V14h-1v5c1.394.161 1.28 1.927 0 2H3c-1.28-.073-1.394-1.839 0-2V5c.013-.325.072-.628.223-.919C3.574 3.403 4.252 3.03 5 3h8c1.146.046 1.954.854 2 2v7c.093 0 .998-.027 1.324.026c.411.067.796.266 1.09.56c.384.384.564.879.586 1.414v2.5l.025.158c.183.545.93.399.975-.158ZM5 13v6h8v-6Zm0-2h8V5H5Z"/>',odo:'<path fill="currentColor" d="M18.809 19.325a10 10 0 0 1-3.791 2.212a10.1 10.1 0 0 1-5.31.2a10 10 0 0 1-3.963-1.934C.995 15.992.739 8.815 5.192 4.675C10.036.17 17.855 1.558 20.884 7.404a10 10 0 0 1 1.084 3.777a10.1 10.1 0 0 1-.683 4.54a10.05 10.05 0 0 1-2.476 3.604M4.068 11c.525 0 1.215-.131 1.639.293c.535.534.282 1.477-.448 1.673c-.277.074-1.181.034-1.191.034a7.93 7.93 0 0 0 2.072 4.446c3.648 3.922 10.063 3.21 12.768-1.409c.544-.929.9-1.967 1.024-3.037c-.01 0-.914.04-1.191-.034c-.73-.196-.983-1.139-.448-1.673c.424-.424 1.113-.293 1.638-.293a7.8 7.8 0 0 0-1.616-3.901l-3.61 3.61c.179.423.298.825.298 1.291c0 1.844-1.669 3.26-3.488 2.964A3.004 3.004 0 0 1 8.997 12c0-1.636 1.367-3.003 3.003-3.003c.466 0 .868.119 1.291.298l3.61-3.61A7.8 7.8 0 0 0 13 4.069c0 .525.131 1.214-.293 1.638c-.534.535-1.477.282-1.673-.448C10.96 4.982 11 4.078 11 4.068c-1.441.167-2.747.755-3.903 1.615c.372.371.953.767.953 1.367c0 .756-.845 1.244-1.5.866c-.248-.143-.86-.812-.867-.819C4.823 8.253 4.235 9.559 4.068 11m7.768.016c-1.286.211-.967 2.18.328 1.968c1.286-.211.967-2.18-.328-1.968"/>',time:'<path fill="currentColor" d="m13 11.586l2.707 2.707c.359.409.404 1.01 0 1.414s-1.005.359-1.414 0l-3-3l-.159-.207c-.101-.175-.121-.302-.134-.5V7c.03-.451.288-.844.741-.966c.656-.176 1.217.327 1.259.966Zm-1.742 10.386c-1.75-.119-3.446-.731-4.895-1.712C1.054 16.668.538 9.075 5.166 4.701a9.8 9.8 0 0 1 3.148-1.999a10.2 10.2 0 0 1 4.428-.674c1.75.119 3.446.731 4.895 1.712c5.309 3.592 5.825 11.185 1.197 15.559a9.8 9.8 0 0 1-3.148 1.999a10.2 10.2 0 0 1-4.428.674m.116-17.947a8 8 0 0 0-4.377 1.733C2.03 9.744 3.51 17.709 9.585 19.629a8 8 0 0 0 7.418-1.387c4.967-3.985 3.487-11.951-2.588-13.871a8.1 8.1 0 0 0-3.041-.346"/>',pin:'<path fill="currentColor" d="M5.041 18.5c.784.757 2.469 1.079 3.504 1.244c2.655.421 5.978.384 8.575-.36c.643-.184 1.347-.409 1.839-.884c-.713-.686-2.06-.977-2.998-1.155c-.149-.029-.657-.083-.879-.185c-.686-.315-.777-1.288-.16-1.724c.428-.303.944-.146 1.413-.056l.65.136c1.321.307 3.497.973 3.944 2.447l.083.536l-.081.531c-.144.479-.483.869-.866 1.174c-.846.674-1.957 1.013-2.992 1.26c-3.096.738-7.05.738-10.146 0c-1.317-.315-3.416-.957-3.858-2.434l-.081-.531l.083-.536c.447-1.475 2.623-2.14 3.944-2.447l.65-.136c.562-.107 1.183-.275 1.605.233a1.01 1.01 0 0 1-.352 1.547c-.222.102-.73.156-.879.185c-.938.178-2.285.469-2.998 1.155M11 11.895c-.956-.176-1.851-.673-2.537-1.358C5.324 7.398 7.565 1.998 12 1.998c.946 0 1.883.272 2.682.78c2.878 1.83 3.107 5.989.447 8.124a4.84 4.84 0 0 1-2.129.993V17c-.036.543-.428 1-1 1s-.964-.457-1-1Zm.649-7.873a3 3 0 0 0-1.524.638c-2.339 1.876-.751 5.663 2.226 5.318a3 3 0 0 0 1.524-.638c2.339-1.876.751-5.663-2.226-5.318"/>',tool:'<path fill="currentColor" d="M11.468 16.071c-.747.201-1.489.338-2.267.308c-3.07-.119-5.804-2.201-6.567-5.213c-.347-1.369-.307-2.841.188-4.171c.222-.596.471-1.24 1.233-1.183c.265.02.474.141.662.32l3.452 3.75l1.446-.287l.289-1.449l-3.751-3.449c-.18-.188-.301-.397-.32-.661c-.058-.763.586-1.012 1.182-1.234c1.33-.495 2.802-.535 4.171-.188c3.012.763 5.094 3.497 5.213 6.567c.03.778-.107 1.52-.308 2.267l4.396 3.719c.586.527 1.04 1.193 1.22 1.969a3.77 3.77 0 0 1-4.008 4.643a3.6 3.6 0 0 1-1.701-.597a4.4 4.4 0 0 1-.811-.715ZM8.81 4.423l2.862 2.631c.134.141.213.239.274.426c.061.188.056.314.03.506l-.53 2.655a1.04 1.04 0 0 1-.786.785l-2.652.527c-.192.026-.318.031-.505-.03s-.285-.139-.425-.273L4.443 8.788c-.042.477-.051.936.028 1.411c.386 2.344 2.451 4.131 4.825 4.181a5 5 0 0 0 1.582-.22c.538-.166.961-.457 1.487-.078l.179.165l4.145 4.898c.704.77 1.84.907 2.611.135c.772-.771.635-1.907-.135-2.611l-4.898-4.145l-.165-.179c-.379-.526-.088-.949.078-1.487a5 5 0 0 0 .22-1.582c-.05-2.374-1.837-4.439-4.181-4.825c-.474-.078-.933-.07-1.409-.028"/>',bill:'<path fill="currentColor" d="M8.741 13.966c-.842-.226-.996-1.396-.241-1.832c.175-.101.302-.121.5-.134h3c.451.03.844.288.966.741c.176.656-.327 1.217-.966 1.259H9Zm0-4c-.978-.262-.978-1.67 0-1.932L9 8h6c.451.03.844.288.966.741c.176.656-.327 1.217-.966 1.259H9ZM12 20.317c-2.63 2.254-2.037 2.254-4.667 0l-1.682 1.442c-.421.317-.997.329-1.376-.07c-.185-.195-.258-.427-.275-.689V5c.045-1.481 1.081-2.787 2.595-2.971L7 2h10c1.1.033 2.08.589 2.626 1.554c.252.443.359.941.374 1.446v16c-.022.348-.166.659-.471.848c-.384.24-.831.174-1.18-.089l-1.682-1.442c-2.63 2.254-2.037 2.254-4.667 0m-6-1.491c.287-.246.542-.545.878-.716c.374-.191.783-.115 1.106.131l1.683 1.442c2.63-2.254 2.036-2.254 4.666 0l1.683-1.442c.324-.246.732-.322 1.106-.131c.336.171.591.47.878.716V5.04c-.009-.23-.057-.44-.195-.628c-.204-.28-.509-.398-.845-.412H7.04c-.389.016-.741.184-.926.542A1.14 1.14 0 0 0 6 5.04Z"/>',hash:'<path fill="currentColor" d="m16.258 10l-.5 4H19.5c.543.036 1 .428 1 1s-.457.964-1 1h-3.992l-.516 4.124c-.102.535-.549.939-1.116.868s-.9-.572-.868-1.116L13.492 16H9.508l-.516 4.124c-.102.535-.549.939-1.116.868s-.9-.572-.868-1.116L7.492 16H4.5c-.198-.013-.325-.033-.5-.134a1 1 0 0 1-.466-.607c-.176-.656.327-1.217.966-1.259h3.242l.5-4H5c-.198-.013-.325-.033-.5-.134a1 1 0 0 1-.466-.607C3.858 8.603 4.361 8.042 5 8h3.492l.516-4.124c.102-.535.549-.939 1.116-.868s.9.572.868 1.116L10.508 8h3.984l.516-4.124c.102-.535.549-.939 1.116-.868s.9.572.868 1.116L16.508 8H20c.198.013.325.033.5.134c.228.132.398.353.466.607c.176.656-.327 1.217-.966 1.259Zm-6 0l-.5 4h3.984l.5-4Z"/>',bld:'<path fill="currentColor" d="M4 19V6.36a1.6 1.6 0 0 1 .203-.745c.181-.324.479-.548.823-.678l8-2.666c.867-.252 1.759.248 1.945 1.145l.029.278V9.18l3.794.759c.705.17 1.177.746 1.206 1.471V19h1c.271.018.511.096.707.293c.655.655.162 1.65-.707 1.707H3c-.869-.057-1.362-1.052-.707-1.707c.196-.197.436-.275.707-.293ZM6 6.721V19h7V4.387ZM15 19h3v-7.18l-3-.6Z"/>',pen:'<path fill="currentColor" d="M5.006 5.006v13.988h13.988l.006-.051V11c.042-.639.603-1.142 1.259-.966c.453.122.711.515.741.966v8.057c-.043.745-.435 1.411-1.118 1.745c-.301.147-.499.179-.825.198H4.943c-.593-.034-1.131-.275-1.508-.745c-.282-.352-.409-.753-.435-1.198V4.943c.019-.326.051-.524.198-.825c.334-.683 1-1.075 1.745-1.118H13c.451.03.844.288.966.741c.176.656-.327 1.217-.966 1.259H5.057Zm15.253-1.972c.778.209.947 1.104.448 1.673l-10 10c-.409.359-1.01.404-1.414 0s-.359-1.005 0-1.414l10-10c.271-.238.607-.355.966-.259"/>',note:'<path fill="currentColor" d="M9.771 13.974c-.895-.209-1.035-1.47-.211-1.872A1 1 0 0 1 10 12h2c.383.022.725.206.898.56c.339.693-.169 1.398-.898 1.44h-2Zm0-4c-.895-.209-1.035-1.47-.211-1.872A1 1 0 0 1 10 8h4c.46.026.865.305.974.771c.15.645-.344 1.193-.974 1.229h-4ZM10 22v.01H8c-.308-.01-.5-.026-.798-.107C5.866 21.536 5.046 20.366 5 19.01V9H3.25c-.336-.017-.642-.124-.884-.366S2.017 8.086 2 7.75V6c.046-1.356.866-2.526 2.202-2.893c.347-.095.44-.083.798-.107v2c-1.167.134-1 1.065-1 2h1V3h11c1.708.057 2.943 1.292 3 3v10c.49 0 1.019-.077 1.449.213c.355.24.53.619.551 1.037V19c-.036 1.066-.551 2.043-1.486 2.59c-.468.274-.976.392-1.514.41Zm1-4c0 .695.048 1.341-.181 2H18c1.171-.067 1-1.145 1-2Zm6-2V6c-.033-.568-.432-.967-1-1H7v14.01c.038.667.565 1.108 1.229.954A1 1 0 0 0 9 18.99v-1.74c.025-.502.288-.951.763-1.152c.177-.074.296-.088.487-.098Z"/>',tag:'<path fill="currentColor" d="M10.2 6.534c.691.18 1.302.609 1.709 1.196c1.576 2.271-.56 5.315-3.232 4.615a3 3 0 0 1-1.709-1.196c-1.576-2.271.56-5.315 3.232-4.615m-.847 1.913c-1.303.111-1.132 2.096.171 1.985s1.132-2.096-.171-1.985m2.229-6.198c.509.136.932.398 1.317.751l7.886 7.885c1.13 1.236 1.13 2.944 0 4.18l-5.72 5.72c-.517.473-1.128.779-1.834.84c-.884.075-1.699-.249-2.346-.84L3 12.899c-.26-.284-.408-.472-.573-.826c-.221-.478-.291-.971-.267-1.492l.479-5.268c.19-1.453 1.221-2.484 2.674-2.674l5.268-.479c.384-.018.624-.011 1.001.089m-.908 1.911l-5.102.464a1.1 1.1 0 0 0-.341.083c-.364.156-.557.486-.607.865l-.464 5.102a1.14 1.14 0 0 0 .088.554c.062.133.128.209.228.319l7.76 7.76c.233.213.502.345.824.318c.26-.023.465-.145.654-.318l5.593-5.593c.426-.466.426-1.012 0-1.478l-7.76-7.76a1.12 1.12 0 0 0-.873-.316"/>',tyre:'<path fill="currentColor" d="M14.497 15.937c-2.662-.774-2.662-7.1 0-7.874L15 7.989c.499 0 .952.219 1.313.551c1.396 1.286 1.45 4.197.737 5.829c-.365.835-1.062 1.642-2.05 1.642ZM15 13.929c.679-.953.679-2.905 0-3.858c-.679.953-.679 2.905 0 3.858m-4.259 8.609c-1.442-.103-2.99-.522-4.155-1.41c-4.776-3.64-4.776-14.616 0-18.256c1.663-1.267 4.002-1.559 6.024-1.389a18 18 0 0 1 2.271.347c1 .213 1.974.518 2.786 1.17c4.44 3.564 4.44 14.436 0 18c-1.025.823-2.327 1.108-3.593 1.326c-1.098.19-2.219.292-3.333.212m1.108-19.096c-1.274-.012-2.626.139-3.741.812c-.774.467-1.347 1.23-1.779 2.009c-1.293 2.334-1.57 5.325-1.161 7.927c.294 1.875 1.059 4.146 2.632 5.345c1.12.854 2.69 1.036 4.049 1.023a9 9 0 0 1-1.096-1.425c-2.347-3.892-2.347-10.374 0-14.266a9 9 0 0 1 1.096-1.425m2.871.582c-1.332.204-2.253 1.709-2.74 2.828c-1.265 2.901-1.303 6.8-.215 9.759c.483 1.315 1.583 3.386 3.235 3.386c1.471 0 2.508-1.675 3.02-2.849c1.265-2.901 1.303-6.8.215-9.759c-.503-1.368-1.727-3.638-3.515-3.365"/>',cal:'<path fill="currentColor" d="M7 5V4a1.04 1.04 0 0 1 .22-.625c.51-.637 1.568-.401 1.754.396L9 4v1h6V4a1.04 1.04 0 0 1 .22-.625c.51-.637 1.568-.401 1.754.396L17 4v1h2c.641.026 1.229.293 1.614.819c.257.351.369.751.386 1.181v12c-.046 1.146-.854 1.954-2 2H5c-.535-.022-1.03-.202-1.414-.586S3.022 19.535 3 19V7c.022-.535.202-1.03.586-1.414S4.465 5.022 5 5Zm12 7H5v7h14ZM5 10h14V7H5Z"/>',sun:'<path fill="currentColor" d="M11.034 19.741c.196-.73 1.139-.983 1.673-.448c.197.196.275.436.293.707v1c-.018.271-.096.511-.293.707c-.25.25-.624.351-.966.259c-.453-.122-.711-.515-.741-.966v-1Zm5.757-1.584c-.378-.654.11-1.5.866-1.5c.278 0 .503.114.707.293l.707.707c.179.204.293.43.293.707c0 .354-.193.689-.5.866c-.407.235-.868.139-1.207-.159l-.707-.707ZM6.602 16.691c.255.068.475.237.607.466c.235.406.139.867-.159 1.207l-.707.707c-.339.298-.8.394-1.207.159a1 1 0 0 1-.466-.607c-.096-.36.021-.695.259-.966l.707-.707c.271-.238.607-.356.966-.259m4.786 1.279a6.02 6.02 0 0 1-5.119-4.186C4.997 9.691 8.354 5.598 12.612 6.03a6.02 6.02 0 0 1 5.119 4.186c1.272 4.093-2.085 8.186-6.343 7.754m.202-9.948a4 4 0 0 0-2.133.892c-3.04 2.508-.966 7.461 2.953 7.064a4 4 0 0 0 2.133-.892c3.04-2.508.966-7.461-2.953-7.064m-8.849 4.944c-.73-.196-.983-1.139-.448-1.673c.196-.197.436-.275.707-.293h1c.271.018.511.096.707.293c.25.25.351.624.259.966c-.122.453-.515.711-.966.741H3Zm17 0c-.73-.196-.983-1.139-.448-1.673c.196-.197.436-.275.707-.293h1c.271.018.511.096.707.293c.25.25.351.624.259.966c-.122.453-.515.711-.966.741h-1ZM4.77 6.136c-.378-.654.11-1.5.866-1.5c.278 0 .503.114.707.293l.707.707c.179.204.293.429.293.707c0 .354-.193.689-.5.866c-.406.235-.867.139-1.207-.159l-.707-.707ZM18.623 4.67c.254.068.475.237.607.466c.235.406.139.867-.159 1.207l-.707.707c-.34.298-.8.394-1.207.159a1 1 0 0 1-.466-.607c-.096-.36.021-.695.259-.966l.707-.707c.271-.238.606-.355.966-.259m-7.589-1.929c.196-.73 1.139-.983 1.673-.448c.197.196.275.436.293.707v1c-.018.271-.096.511-.293.707c-.25.25-.624.351-.966.259c-.453-.122-.711-.515-.741-.966V3Z"/>',snow:'<path fill="currentColor" d="m17.414 13l2.293 2.293c.131.149.207.254.259.448c.068.255.032.531-.1.759c-.34.588-1.092.629-1.573.207L14.586 13H13v1.586l3.707 3.707c.499.569.33 1.464-.448 1.673a1 1 0 0 1-.518 0c-.194-.052-.299-.128-.448-.259L13 17.414V21c-.013.198-.033.325-.134.5a1 1 0 0 1-.607.466c-.656.176-1.217-.327-1.259-.966v-3.586l-2.293 2.293c-.149.131-.254.207-.448.259a1 1 0 0 1-.759-.1c-.588-.34-.629-1.092-.207-1.573L11 14.586V13H9.414l-3.707 3.707c-.569.499-1.464.33-1.673-.448a1 1 0 0 1 0-.518c.052-.194.128-.299.259-.448L6.586 13H3c-.755-.05-1.269-.802-.866-1.5c.088-.152.214-.278.366-.366c.175-.101.302-.121.5-.134h3.586L4.293 8.707c-.131-.149-.207-.254-.259-.448a1 1 0 0 1 .1-.759c.34-.588 1.092-.629 1.573-.207L9.414 11H11V9.414L7.293 5.707c-.499-.569-.33-1.464.448-1.673a1 1 0 0 1 .518 0c.194.052.299.128.448.259L11 6.586V3c.05-.755.802-1.269 1.5-.866c.152.088.278.214.366.366c.101.175.121.302.134.5v3.586l2.293-2.293c.149-.131.254-.207.448-.259c.255-.068.531-.032.759.1c.588.34.629 1.092.207 1.573L13 9.414V11h1.586l3.707-3.707c.569-.499 1.464-.33 1.673.448c.045.17.045.348 0 .518c-.052.194-.128.299-.259.448L17.414 11H21c.198.013.325.033.5.134c.228.132.398.353.466.607c.176.656-.327 1.217-.966 1.259Z"/>',sunsnow:'<path fill="currentColor" d="M5.012 12.256c-.174-3.383 2.463-6.079 5.787-6.247c.552-.869 1.205-1.591 2.086-2.137c.918-.569 1.986-.85 3.06-.871a6 6 0 0 1 2.872.702c3.457 1.811 4.228 6.487 1.603 9.347c.39.767.594 1.641.579 2.504c-.056 3.078-2.451 5.378-5.499 5.446h-9c-.758-.019-1.502-.183-2.168-.557c-3.392-1.907-2.988-6.872.68-8.187m10.314-.422c-.356-.252-.383-.617-.501-1.005a4 4 0 0 0-.301-.721A4.03 4.03 0 0 0 11 8.001c-1.873 0-3.542 1.355-3.917 3.192a4 4 0 0 0-.06 1.223c.044.431.17.804-.105 1.188c-.259.361-.612.372-1.007.468a2.4 2.4 0 0 0-.565.212c-1.213.632-1.697 2.181-1.052 3.39c.449.842 1.302 1.297 2.237 1.326h8.942c.512-.014 1.003-.099 1.472-.312c2.019-.916 2.689-3.495 1.363-5.276a3.52 3.52 0 0 0-2.117-1.342c-.308-.062-.599-.048-.865-.236m-2.32-5.484c1.811.665 3.045 1.984 3.695 3.786c.94.241 1.741.647 2.481 1.279A4 4 0 0 0 19.999 9c0-2.721-2.701-4.661-5.282-3.789c-.678.23-1.217.633-1.711 1.139"/>',tag2:'<path fill="currentColor" d="M8.749 8.933c1.411.17 1.853 2.063.596 2.779a1.5 1.5 0 0 1-.914.195c-1.411-.17-1.853-2.063-.596-2.779c.278-.158.596-.234.914-.195m2.002-4.101q.759.06 1.316.581l7.485 7.485c.771.834.771 1.994 0 2.828l-5.657 5.657c-.358.331-.796.546-1.287.578c-.58.037-1.119-.187-1.541-.578l-7.486-7.485a2.12 2.12 0 0 1-.585-1.414V6.827c.023-.645.306-1.244.838-1.624a2.1 2.1 0 0 1 1.162-.376h5.656ZM5.002 6.833L5 12.482l7.481 7.476l5.646-5.646l-7.476-7.481Zm7.063-2.83l-.048-.004H7c-.639-.042-1.142-.603-.966-1.259c.122-.454.515-.712.966-.741h5.067a2.1 2.1 0 0 1 1.025.285l.389.3l7.485 7.486c.359.409.404 1.01 0 1.414s-1.005.359-1.414 0l-7.451-7.451Z"/>',key:'<path fill="currentColor" d="M15.899 6.773c1.411.17 1.853 2.063.596 2.779a1.5 1.5 0 0 1-.914.195c-1.411-.17-1.853-2.064-.596-2.779c.278-.158.596-.234.914-.195m-4.108 8.14v1.828c-.023.36-.178.68-.5.866c-.174.101-.302.121-.5.134H8.963v1.829c-.018.271-.097.51-.293.707s-.436.275-.707.293H3.72c-.571-.038-.962-.429-1-1v-2.829c.019-.285.105-.492.293-.707l5.674-5.674c-.503-2.457.337-4.86 2.272-6.46c2.757-2.279 7.05-1.766 9.21 1.079c.732.964 1.221 2.115 1.331 3.327c.272 3.001-1.52 5.909-4.435 6.831c-1.143.362-2.384.439-3.553.145l-.694-.208l-.385-.161ZM4.72 17.155v1.415h2.243v-1.829c.023-.36.178-.68.5-.866c.174-.101.302-.121.5-.134h1.828v-1.828c.024-.36.178-.68.5-.866c.175-.101.302-.121.5-.134h1.842l.196.019c.2.04.605.238.707.274c.628.221 1.305.3 1.967.231c4.003-.417 5.465-5.512 2.318-8.006c-2.567-2.033-6.432-.676-7.17 2.515a4.5 4.5 0 0 0-.095 1.451l.073.482c.094.453.291.844.038 1.282l-.159.206Z"/>'};
/* розмір шин: 205 → «205/», 55 → «205/55 R», 16 → «205/55 R16»; далі — як є (індекс навантаження) */
function sizeMask(inp) { if (!inp) return;
  inp.addEventListener('input', e => { const v = inp.value;
    if (!/^[\d\/ R]*$/i.test(v)) return;   // уже з літерами (91V тощо) — не чіпаємо
    const d = v.replace(/\D/g, ''), del = /^delete/.test(e.inputType || '');
    let out = d.slice(0, 3);
    if (d.length > 3 || (d.length === 3 && !del)) out += '/' + d.slice(3, 5);
    if (d.length > 5 || (d.length === 5 && !del)) out += ' R' + d.slice(5, 7);
    if (d.length > 7) out += ' ' + d.slice(7);
    inp.value = out; }); }
/* іконки в полях усіх форм — за назвою поля */
const FIELD_IC = () => ({ make: FIC.make, model: FIC.model, engine: FIC.engine, fuel: FIC.fuel, year: FIC.year, plate: FIC.plate, vin: FIC.vin,
  buyKm: FIC.buyKm, km: FIC.buyKm, kmUsed: FIC.buyKm, oilKm: FIC.oilKm, tankL: FIC.tankL, tank: FIC2.drop, liters: FIC2.drop, station: FIC2.gas,
  cost: FIC2.wallet, total: FIC2.wallet, price: FIC2.wallet, months: FIC2.time, place: FIC2.pin, garage: FIC2.tool, invoice: FIC2.bill,
  number: FIC2.hash, issuer: FIC2.bld, title: FIC2.pen, note: FIC2.note, name: FIC2.tag, brand: FIC2.tag, size: FIC2.diam, dot: FIC2.cal, season: FIC2.sunsnow, kw: FIC2.tag2, key: FIC2.key });
function autoIcons(root) { const map = FIELD_IC(), m = {};
  root.querySelectorAll('label > input[name], label > select[name]').forEach(i => { if (i.type === 'hidden' || i.type === 'checkbox' || i.type === 'radio' || i.type === 'file' || i.type === 'date' || i.parentElement.classList.contains('inline') || i.closest('.items, .item-row, .irow')) return;
    if (map[i.name]) m[i.name] = map[i.name]; });
  fieldIcons(root, m);
  const se = root.querySelector('select[name=season]'); if (se?.parentElement.classList.contains('fic')) { const f = () => se.parentElement.querySelector('svg g').innerHTML = { summer: FIC2.sun, winter: FIC2.snow }[se.value] || FIC2.sunsnow; se.addEventListener('change', f); f(); } }
/* іконка зліва всередині поля  */
function fieldIcons(el, map) { for (const [k, ic] of Object.entries(map)) { el.querySelectorAll(`label > [name=${k}]`).forEach(i => { if (i.parentElement.classList.contains('fic')) return;
  const w = document.createElement('span'); w.className = 'fic'; i.before(w); w.append(i);
  w.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor" stroke="none">${ic}</g></svg>`); }); } }
function carSheet(x) {
  const isNew = !x; x = x || { make: '', model: '', year: '', engine: '', plate: '', vin: '' };
  sheet(`<form><h3>${isNew ? 'Нове авто' : 'Дані авто'}</h3><div class="g2">${input('make', 'Марка', x.make, 'text', 'required autocomplete="off" autocorrect="off" spellcheck="false" autocapitalize="words" placeholder="Напр. Toyota"')}${input('model', 'Модель', x.model, 'text', 'autocomplete="off" autocorrect="off" spellcheck="false" placeholder="Напр. Corolla"')}</div>
    <div class="g2">${input('engine', 'Об’єм двигуна', x.engine, 'text', 'inputmode="decimal" placeholder="Напр. 1.6"')}<label>Тип двигуна<select name="fuel"><option value="">—</option>${Object.entries(FUELS).map(([v, t]) => `<option value="${v}"${x.fuel === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div><div class="g2">${input('year', 'Рік', x.year, 'text', 'inputmode="numeric" pattern="[0-9]*" maxlength="4" placeholder="Напр. 2015"')}${input('plate', 'Номер', x.plate, 'text', 'autocapitalize="characters" autocorrect="off" autocomplete="off" spellcheck="false" class="upper" placeholder="Держномер"')}</div>${input('vin', 'VIN', x.vin, 'text', 'autocapitalize="characters" autocorrect="off" autocomplete="off" spellcheck="false" class="upper" placeholder="17 символів, є в техпаспорті"')}<div class="g2">${input('buyDate', 'Дата купівлі', x.buyDate || '', 'date')}${input('buyKm', 'Пробіг при купівлі, км', x.buyKm ?? '', 'number', 'inputmode="numeric" placeholder="Напр. 120000"')}</div><div class="g2">${input('oilKm', 'Інтервал ТО, км', (x.plan || []).find(p => p.id === 'oil')?.km ?? (isNew ? 7500 : ''), 'number', 'inputmode="numeric" placeholder="Напр. 7500"')}${input('tankL', 'Об’єм бака, л', x.tankL ?? '', 'number', 'inputmode="numeric" placeholder="Напр. 60"')}</div>${assetsApi ? `<div class="cover-f"><span class="kind-l">Обкладинка${isNew ? ' <span class="opt">(необов’язково)</span>' : ''}</span><div class="cover-row">${x.photoId ? `<img src="_blob/${encodeURIComponent(x.photoId)}" alt="">` : `<img src="${CAR_THUMB}" alt="">`}<div class="cover-acts"><button type="button" class="link" id="cvNew">${x.photoId ? 'Замінити фото' : '+ Додати фото'}</button>${x.photoId ? '<button type="button" class="link danger-link" id="cvDel">Прибрати</button>' : ''}</div></div>${isNew ? '<small>Фото можна додати й пізніше — у будь-який момент.</small>' : ''}<small>Найкраще — фото збоку або спереду на однотонному фоні: картка сама підбере колір.</small></div>` : ''}${acts(false)}</form>`, el => {
    if (!isNew) el.querySelector('.actions')?.insertAdjacentHTML('afterbegin', '<button type="button" class="btn danger icon-btn" id="carDel" aria-label="Видалити це авто"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/></svg></button>');
    el.querySelector('#carDel')?.addEventListener('click', () => { close(); carDelSheet(x); });
    if (!isNew) { el.querySelector('#carDel')?.insertAdjacentHTML('afterend', `<button type="button" class="btn ghost ro-keep car-share" id="carShare">${SHARE_IC}${isAdmin(x.id) ? 'Поділитися' : 'Доступ'}</button>`);
      if (!el.querySelector('#carDel')) el.querySelector('.actions')?.insertAdjacentHTML('afterbegin', `<button type="button" class="btn ghost ro-keep car-share" id="carShare">${SHARE_IC}Доступ</button>`);
      el.querySelector('#carShare')?.addEventListener('click', () => { close(); setTimeout(() => accessSheet(x), 50); }); }
    { const fs = el.querySelector('select[name=fuel]'), fsv = () => fs.parentElement.querySelector('svg g').innerHTML = fs.value === 'electric' ? FIC.el : FIC.fuel; fs.addEventListener('change', fsv); fsv(); }
    el.querySelector('input[name=engine]')?.addEventListener('input', e => { const i = e.target; if (i.value.includes(',')) { const p = i.selectionStart; i.value = i.value.replace(/,/g, '.'); try { i.setSelectionRange(p, p); } catch (er) {} } });
    acSuggest(el.querySelector('input[name=make]'), () => CAR_BRANDS, i => i.form?.querySelector('[name=model]')?.focus());
    const mAc = acSuggest(el.querySelector('input[name=model]'), () => modelsOf(el.querySelector('input[name=make]').value));
    ['input', 'change'].forEach(ev => el.querySelector('input[name=make]').addEventListener(ev, () => mAc.refresh()));
    el.querySelectorAll('input.upper').forEach(i => i.addEventListener('input', () => { const p = i.selectionStart; i.value = i.value.toUpperCase(); try { i.setSelectionRange(p, p); } catch (e) {} }));
    let cover = null;   // нове авто: фото вибирається одразу, вантажиться при збереженні
    const drawCover = () => { const row = el.querySelector('.cover-row'); if (!row) return;
      row.innerHTML = `${cover ? `<img src="${URL.createObjectURL(cover)}" alt="">` : `<img src="${CAR_THUMB}" alt="">`}<div class="cover-acts"><button type="button" class="link" id="cvNew">${cover ? 'Замінити фото' : '+ Додати фото'}</button>${cover ? '<button type="button" class="link danger-link" id="cvDel">Прибрати</button>' : ''}</div>`; bindCover(); };
    const bindCover = () => {
      el.querySelector('#cvNew')?.addEventListener('click', () => { if (!isNew) { close(); return pickPhoto(); }
        const inp = fileInput(); inp.accept = 'image/*'; inp.onchange = async () => { const fl = inp.files[0]; if (!fl) return; cover = await shrink(fl); drawCover(); }; inp.click(); });
      el.querySelector('#cvDel')?.addEventListener('click', () => { if (isNew) { cover = null; return drawCover(); }
        confirmBox($('#modal'), 'Прибрати фото з обкладинки?', async () => { close(); if (await put('cars', { ...car(), photoId: null, heroBg: null, heroDark: false })) toast('Обкладинку прибрано'); }); }); };
    bindCover();
    el.querySelector('form').onsubmit = async e => { e.preventDefault(); const f = e.target;
      const v = { ...x, make: normBrand(f.make.value), model: normModel(f.make.value, f.model.value), year: num(f.year.value), engine: f.engine.value.trim().replace(/,/g, '.'), fuel: f.fuel.value || null, plate: f.plate.value.trim().toUpperCase(), vin: f.vin.value.trim().toUpperCase(), buyDate: f.buyDate.value || null, buyKm: num(f.buyKm.value) };
      const oilKm = num(f.oilKm.value), tankL = num(String(f.tankL.value).replace(',', '.'));
      if (oilKm != null && !(oilKm >= 1000 && oilKm <= 50000)) return fieldErr(f.oilKm, 'Вкажи інтервал від 1 000 до 50 000 км');
      if (tankL != null && !(tankL >= 10 && tankL <= 200)) return fieldErr(f.tankL, 'Вкажи об’єм від 10 до 200 л');
      v.tankL = tankL ?? null;
      if ((v.buyKm != null) !== !!v.buyDate) return fieldErr(v.buyDate ? f.buyKm : f.buyDate, v.buyDate ? 'Вкажи пробіг при купівлі' : 'Вкажи дату купівлі');
      if (v.buyKm != null && odoList({ ...x, buyDate: null, buyKm: null }).some(o => o.date >= v.buyDate && o.km < v.buyKm)) return fieldErr(f.buyKm, 'Пізніші записи мають менший пробіг — перевір число');
      if (isNew) { v.id = uid(); v.odo = []; v.plan = [{ ...PLAN()[0], km: oilKm || 7500 }];
        if (cover) { const btn = f.querySelector('.actions .btn:not(.ghost)'); if (btn) { btn.disabled = true; btn.textContent = 'Зберігаю…'; }
          try { const [r, bg] = await Promise.all([assetsApi.upload(cover), edgeColor(cover)]); Object.assign(v, { photoId: r.id, heroBg: bg ? bg.hex : null, heroDark: bg ? bg.dark : false, heroFit: null }); } catch (er) { toast('Фото не завантажилось — додай його пізніше'); } }
        setActive(v.id); } else if (oilKm) { const pl = x.plan || []; v.plan = pl.some(p => p.id === 'oil') ? pl.map(p => p.id === 'oil' ? { ...p, km: oilKm } : p) : [{ ...PLAN()[0], km: oilKm }, ...pl]; }
      close(); put('cars', v); };
  });
}
function carDelSheet(c) {
  return sheet(`<h3>Видалити ${esc(carName(c))}?</h3><p>Разом з усіма даними цього авто: ТО, рекомендаціями, документами, заправками, мийками та іншими витратами. Повернути не вийде.</p><div class="actions"><span class="sp"></span><button class="btn ghost" data-x="cancel">Скасувати</button><button class="btn danger" id="ok">Видалити</button></div>`, el => el.querySelector('#ok').onclick = async () => { close(); const blobs = [c.photoId, ...(c.gallery || []).map(g => g.id), ...[...D.services, ...D.docs, ...D.fuel, ...D.expenses].filter(x => x.carId === c.id).flatMap(x => (x.files || []).map(f => f.id))].filter(Boolean); for (const s of D.services.filter(s => s.carId === c.id)) await del('services', s.id); for (const r of D.recs.filter(r => r.carId === c.id)) await del('recs', r.id); for (const x of D.docs.filter(x => x.carId === c.id)) await del('docs', x.id); for (const x of D.fuel.filter(x => x.carId === c.id)) await del('fuel', x.id);     for (const x of D.expenses.filter(x => x.carId === c.id)) await del('expenses', x.id); await del('cars', c.id);
    /* файли й фото цього авто — теж прибрати, якщо більше ніде не використовуються */
    const used = new Set([...D.cars.flatMap(x => [x.photoId, ...(x.gallery || []).map(g => g.id)]), ...[...D.services, ...D.docs, ...D.fuel, ...D.expenses].flatMap(x => (x.files || []).map(f => f.id))]);
    if (assetsApi && assetsApi.delete) for (const id of new Set(blobs)) if (!used.has(id)) { try { await assetsApi.delete(id); } catch (e) {} } setActive(D.cars.find(x => x.id !== c.id)?.id || ''); if (!D.cars.filter(x => x.id !== c.id).length) go('home'); else render(); });
}
function aboutSheet() {
  sheet(`<h3>Про додаток</h3>${installHint().replace(/^<h2[\s\S]*?<\/h2>/, '')}<div class="actions"><span class="sp"></span><button type="button" class="btn" data-x="cancel">Закрити</button></div>`, el => {
    el.querySelector('[data-act=copy-mail]')?.addEventListener('click', actHandler);
    el.querySelector('[data-act=install-guide]')?.addEventListener('click', installSheet);
    el.querySelector('[data-act=changelog]').onclick = () => changelogSheet();
  });
}
/* історія версій — береться з README.md (розділ «Історія версій») */
async function changelogSheet() {
  let md = '';
  try { const r = await fetch('README.md', { cache: 'no-cache' }); if (r.ok) md = await r.text(); } catch (e) {}
  const part = md.split(/^## .*верс.*$/m)[1] || '';
  const inl = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>').replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  const vers = part.split(/^### /m).slice(1).map(b => { const [head, ...rest] = b.split('\n'); const [v, d] = head.split(/\s+—\s+/);
    return `<section class="card cl-ver"><div class="cl-head"><b>${esc(v.trim())}</b><small>${esc((d || '').trim())}</small></div><ul>${rest.filter(l => /^\s*- /.test(l)).map(l => `<li>${inl(l.replace(/^\s*- /, ''))}</li>`).join('')}</ul></section>`; }).join('');
  sheet(`<h3>Історія версій</h3>${vers || '<p class="muted small">Не вдалося завантажити історію версій — перевір інтернет.</p>'}<div class="actions"><span class="sp"></span><button type="button" class="btn" data-x="cancel">Закрити</button></div>`);
}
/* ===== привітання (онбординг) + інструкція встановлення під пристрій ===== */
const ONB_KEY = 'carlog.onb';
const isStandalone = () => !!(window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone);
function devInfo() {
  const ua = navigator.userAgent || '';
  const ios = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(ua);
  const inapp = /FBAN|FBAV|FB_IAB|Instagram|Line\/|Telegram|TikTok|musical_ly|LinkedInApp|Snapchat|GSA\//.test(ua);
  const os = ios ? 'ios' : android ? 'android' : /Mac/.test(ua) ? 'mac' : /Win/.test(ua) ? 'win' : 'other';
  const br = ios ? (/CriOS/.test(ua) ? 'chrome' : /FxiOS/.test(ua) ? 'firefox' : /EdgiOS/.test(ua) ? 'edge' : 'safari')
    : /SamsungBrowser/.test(ua) ? 'samsung' : /Firefox\//.test(ua) ? 'firefox' : /Edg\//.test(ua) ? 'edge' : /OPR\//.test(ua) ? 'opera' : /Chrome\//.test(ua) ? 'chrome' : /Safari\//.test(ua) ? 'safari' : 'other';
  return { os, br, inapp, mobile: ios || android };
}
const OI = {
  share: '<path d="M12 3v12M7.5 7.5L12 3l4.5 4.5"/><path d="M8 11H6.5A1.5 1.5 0 0 0 5 12.5v7A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5H16"/>',
  add: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/>',
  dotsV: '<circle cx="12" cy="5.5" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="18.5" r="1.3" fill="currentColor"/>',
  dotsH: '<circle cx="5.5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="18.5" cy="12" r="1.3" fill="currentColor"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  inst: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 7.5v6M9.5 11l2.5 2.5 2.5-2.5M8 20.5h8"/>',
  ok: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  web: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9s1.3-6.3 3.8-9z"/>',
  dock: '<rect x="3" y="14" width="18" height="6" rx="2"/><rect x="6" y="4" width="5" height="5" rx="1.2"/><rect x="13" y="4" width="5" height="5" rx="1.2"/><path d="M8.5 17h.01M12 17h.01M15.5 17h.01"/>',
};
/* кроки: [іконка, текст] */
const GUIDES = {
  'ios-safari': ['iPhone · Safari', [['share', 'Натисни «Поділитися» на панелі Safari (в iOS 26 — спершу «⋯»)'], ['add', 'Прокрути й обери «На початковий екран»'], ['ok', 'Натисни «Додати» — CarLOG з’явиться серед застосунків']]],
  'ios-chrome': ['iPhone · Chrome', [['share', 'Натисни «Поділитися» праворуч в адресному рядку'], ['add', 'Обери «Додати на початковий екран»'], ['ok', 'Натисни «Додати» — CarLOG з’явиться серед застосунків']]],
  'ios-other': ['iPhone · інший браузер', [['menu', 'Відкрий меню браузера й обери «Поділитися»'], ['add', 'Обери «На початковий екран»'], ['ok', 'Натисни «Додати»']]],
  'ios-inapp': ['iPhone · у месенджері', [['dotsH', 'Це вбудований браузер — відкрий його меню («⋯» або значок компаса)'], ['web', 'Обери «Відкрити в Safari» або «Відкрити в браузері»'], ['share', 'У Safari: «Поділитися» → «На початковий екран»']]],
  'android-chrome': ['Android · Chrome', [['dotsV', 'Натисни меню ⋮ праворуч від адреси'], ['inst', 'Обери «Встановити застосунок» або «Додати на головний екран»'], ['ok', 'Підтверди «Встановити»']]],
  'android-samsung': ['Android · Samsung Internet', [['menu', 'Натисни меню ≡ на нижній панелі'], ['add', 'Обери «Додати сторінку до» → «Головний екран»'], ['ok', 'Підтверди «Додати»']]],
  'android-other': ['Android · інший браузер', [['dotsV', 'Відкрий меню браузера ⋮'], ['inst', 'Обери «Встановити» або «Додати на головний екран»'], ['ok', 'Підтверди встановлення']]],
  'android-inapp': ['Android · у месенджері', [['dotsV', 'Це вбудований браузер — відкрий його меню ⋮'], ['web', 'Обери «Відкрити в Chrome» або «Відкрити в браузері»'], ['inst', 'У Chrome: меню ⋮ → «Встановити застосунок»']]],
  'pc-chrome': ['ПК · Chrome / Edge', [['inst', 'Натисни значок встановлення праворуч в адресному рядку'], ['dotsV', 'Або в меню браузера знайди «Встановити CarLOG»'], ['ok', 'Підтверди «Встановити» — відкриватиметься окремим вікном']]],
  'mac-safari': ['Mac · Safari', [['share', 'Натисни «Поділитися» на панелі Safari (або меню «Файл»)'], ['dock', 'Обери «Додати в Dock»'], ['ok', 'Натисни «Додати» — CarLOG з’явиться в Dock']]],
  'pc-firefox': ['ПК · Firefox', [['web', 'Firefox на комп’ютері не встановлює вебзастосунки'], ['inst', 'Відкрий цю сторінку в Chrome, Edge або Safari й встанови звідти'], ['ok', 'Або просто користуйся у вкладці — все працює так само']]],
};
function guideKey(d = devInfo()) {
  if (d.os === 'ios') return d.inapp ? 'ios-inapp' : d.br === 'safari' ? 'ios-safari' : d.br === 'chrome' ? 'ios-chrome' : 'ios-other';
  if (d.os === 'android') return d.inapp ? 'android-inapp' : d.br === 'samsung' ? 'android-samsung' : d.br === 'chrome' ? 'android-chrome' : 'android-other';
  if (d.br === 'safari') return 'mac-safari';
  if (d.br === 'firefox') return 'pc-firefox';
  return 'pc-chrome';
}
function guideHtml(k) {
  const [, steps] = GUIDES[k] || GUIDES['pc-chrome'];
  return `${deferredInstall && !/^ios|mac-safari|pc-firefox/.test(k) ? '<button type="button" class="btn ig-go" data-ig="install">Встановити CarLOG</button><p class="ig-or">або вручну:</p>' : ''}
    <ol class="ig-steps">${steps.map(([ic, t], i) => `<li><span class="ig-n">${i + 1}</span><span class="ig-ic"><svg viewBox="0 0 24 24" aria-hidden="true">${OI[ic]}</svg></span><span class="ig-t">${esc(t)}</span></li>`).join('')}</ol>`;
}
function guideBind(box) {
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-ig]'); if (!b) return; const k = b.dataset.ig;
    if (k === 'install') { deferredInstall?.prompt(); deferredInstall?.userChoice?.then(r => { if (r?.outcome === 'accepted') { deferredInstall = null; toast('CarLOG встановлено'); onbClose(); close(); } }); return; }
  });
}
function installSheet() {
  sheet(`<h3>Як встановити</h3><p class="muted small">Встановлений CarLOG відкривається як звичайний застосунок — з іконки, на весь екран і без адресного рядка.</p><section class="card ig">${guideHtml(guideKey())}</section><div class="actions"><span class="sp"></span><button type="button" class="btn" data-x="cancel">Закрити</button></div>`, el => guideBind(el.querySelector('.ig')));
}
const ONB_SLIDES = [
  ['empty.jpg', 'Вітаємо в CarLOG', 'Твій гараж у кишені: усе про авто в одному місці — на телефоні й комп’ютері.', ['Сервіс, пальне, догляд і документи', 'Вхід через Google — дані всюди', 'Кілька авто в одному акаунті']],
  ['empty-svc.jpg', 'Сервіс і ТО', 'Журнал заміни мастила, фільтрів і ремонтів з пробігом і цінами.', ['Нагадування про наступне ТО', 'Рекомендації майстра, щоб нічого не забути', 'Фото чеків і накладних до кожного запису']],
  ['empty-fuel.jpg', 'Пальне', 'Кожна заправка — за кілька секунд.', ['Сфотографуй чек чи табло колонки — поля заповняться самі', 'Середній розхід і вартість кілометра', 'Динаміка цін на пальне']],
  ['empty-care.jpg', 'Догляд', 'Усе, що тримає авто в формі.', ['Мийки з історією та витратами', 'Шини: сезон, пробіг на них і вік', 'Розвал-сходження та інші роботи']],
  ['empty-misc.jpg', 'Документи й витрати', 'Терміни, штрафи та статистика — під контролем.', ['Страховка й техогляд з нагадуванням про кінець терміну', 'Штрафи, платні дороги, паркування', 'Витрати й пробіг по роках']],
];
function onbShould() {
  if (lsGet(ONB_KEY)) return false;
  if (D.cars.length) { lsSet(ONB_KEY, '1'); return false; } // уже є дані — людина знайома з додатком
  return true;
}
function onbClose() { const o = document.getElementById('onb'); if (!o) return; lsSet(ONB_KEY, '1'); o.classList.add('out'); setTimeout(() => { o.remove(); document.body.classList.remove('lock'); }, 220); }
function onbOpen() {
  document.getElementById('onb')?.remove();
  const inst = !isStandalone();
  const slides = ONB_SLIDES.map(([img, h, p, li]) => `<section class="onb-s"><img class="onb-img" src="${img}" alt=""><h2>${esc(h)}</h2><p>${esc(p)}</p><ul class="onb-li">${li.map(x => `<li><svg viewBox="0 0 24 24" aria-hidden="true">${OI.ok}</svg><span>${esc(x)}</span></li>`).join('')}</ul></section>`);
  if (inst) slides.push(`<section class="onb-s onb-inst"><span class="onb-badge"><img src="icons/icon-192.png?v=2" alt=""></span><h2>Встанови на пристрій</h2><p>Так CarLOG відкриватиметься з іконки, на весь екран — як звичайний застосунок.</p><div class="ig">${guideHtml(guideKey())}</div></section>`);
  const n = slides.length;
  const o = document.createElement('div'); o.id = 'onb'; o.className = 'onb'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true');
  o.innerHTML = `<div class="onb-box"><button type="button" class="onb-skip">Пропустити</button><div class="onb-track">${slides.join('')}</div>
    <div class="onb-foot"><button type="button" class="onb-back" aria-label="Назад"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></button><div class="onb-dots">${slides.map((_, i) => `<i data-i="${i}"></i>`).join('')}</div><button type="button" class="btn onb-next">Далі</button></div></div>`;
  document.body.append(o); document.body.classList.add('lock');
  const tr = o.querySelector('.onb-track'), next = o.querySelector('.onb-next'), back = o.querySelector('.onb-back');
  let cur = 0;
  const upd = () => {
    o.querySelectorAll('.onb-dots i').forEach((d, i) => d.classList.toggle('on', i === cur));
    next.textContent = cur === n - 1 ? (inst ? 'Готово' : 'Почати') : 'Далі';
    back.classList.toggle('hide', cur === 0); o.querySelector('.onb-skip').classList.toggle('hide', cur === n - 1);
  };
  const goTo = i => { cur = Math.max(0, Math.min(n - 1, i)); tr.scrollTo({ left: cur * tr.clientWidth, behavior: 'smooth' }); upd(); };
  tr.addEventListener('scroll', () => { const i = Math.round(tr.scrollLeft / tr.clientWidth); if (i !== cur) { cur = i; upd(); } }, { passive: true });
  next.onclick = () => cur === n - 1 ? onbClose() : goTo(cur + 1);
  back.onclick = () => goTo(cur - 1);
  o.querySelector('.onb-skip').onclick = onbClose;
  o.querySelector('.onb-dots').onclick = e => { const d = e.target.closest('i'); if (d) goTo(+d.dataset.i); };
  o.addEventListener('keydown', e => { if (e.key === 'ArrowRight') goTo(cur + 1); else if (e.key === 'ArrowLeft') goTo(cur - 1); else if (e.key === 'Escape') onbClose(); });
  const ig = o.querySelector('.onb-inst .ig'); if (ig) guideBind(ig);
  upd();
}
function settingsSheet() {
  sheet(`<h3>Налаштування</h3><section class="card set-card"><button type="button" class="set-row" id="setCur"><span>Валюта</span><b>${esc(cur().sym)} · ${esc(cur().name)}</b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button><button type="button" class="set-row" id="setLang"><span>Мова</span><b>${window.LANG === 'en' ? 'English' : 'Українська'}</b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button><button type="button" class="set-row" id="setTheme"><span>Тема</span><b>${({ system: 'Як у системі', light: 'Світла', dark: 'Темна' })[window.THEME ? window.THEME() : 'system']}</b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>${window.CarlogCloud ? `<button type="button" class="set-row" id="setAcc"><span>Акаунт</span><b>${window.CarlogCloud.user() ? esc(window.CarlogCloud.user().email || 'Увійшов') : 'Увійти'}</b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>` : ''}${window.CARLOG_PWA && window.CarlogCloud ? `<button type="button" class="set-row" id="setNotif"><span>Сповіщення</span><b>${lsGet('carlog.push') === '1' ? 'Увімкнено' : 'Вимкнено'}</b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>` : ''}${window.CARLOG_PWA ? `<button type="button" class="set-row" id="setAi"><span>Розпізнавання фото</span><b>${lsGet('carlog.geminiKey') ? 'Увімкнено' : 'Вимкнено'}</b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button><button type="button" class="set-row" id="setBak"><span>Резервна копія</span><b></b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>` : `<button type="button" class="set-row" id="setMove"><span>Перенести в додаток</span><b></b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button><button type="button" class="set-row" id="setAiTest"><span>Тест: розпізнавання без ключа</span><b>${aiTest() ? 'Увімкнено' : 'Вимкнено'}</b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>`}<button type="button" class="set-row" id="setOnb"><span>Знайомство з CarLOG</span><b></b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button><button type="button" class="set-row" id="setAbout"><span>Про додаток</span><b></b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button></section><div class="actions"><span class="sp"></span><button type="button" class="btn" data-x="cancel">Закрити</button></div>`, el => {
    el.querySelector('#setAbout').onclick = () => aboutSheet();
    el.querySelector('#setOnb').onclick = () => { close(); onbOpen(); };
    el.querySelector('#setCur').onclick = () => curSheet();
    el.querySelector('#setLang').onclick = () => langSheet();
    el.querySelector('#setTheme').onclick = () => themeSheet();
    el.querySelector('#setAcc')?.addEventListener('click', accountSheet);
    el.querySelector('#setAi')?.addEventListener('click', () => aiSheet());
    el.querySelector('#setNotif')?.addEventListener('click', () => notifSheet());
    el.querySelector('#setBak')?.addEventListener('click', backupSheet);
    el.querySelector('#setMove')?.addEventListener('click', moveSheet);
    el.querySelector('#setAiTest')?.addEventListener('click', () => { const on = !aiTest(); lsSet('carlog.aiLockTest', on ? '1' : '0'); close(); toast(on ? 'Тест увімкнено: плитки фото тепер просять ключ' : 'Тест вимкнено'); });
  });
}
/* PWA: ключ Gemini для розпізнавання накладних, чеків і документів */
function aiSheet(back) {
  const k = lsGet('carlog.geminiKey') || '';
  sheet(`<form novalidate><h3>Розпізнавання фото</h3>
    <section class="card ai-info"><div class="ai-row"><b>Як це працює</b><p>Фотографуєш чек, табло колонки, накладну чи документ — Google Gemini читає дату, суми, літри, пробіг тощо й заповнює поля. Тобі лишається перевірити й зберегти.</p></div>
    <div class="ai-row"><b>Навіщо ключ</b><p>CarLOG безкоштовний і не має власного платного ШІ-сервера, тож кожен підключає свій ключ Google. Він безкоштовний, і його ліміту з запасом вистачає для особистого авто.</p></div>
    <div class="ai-row"><b>Приватність</b><p>Ключ зберігається лише на цьому пристрої. Фото йдуть напряму в Google, повз будь-які інші сервери. На безкоштовному тарифі Google може використовувати запити для покращення своїх моделей.</p></div></section>
    <ol class="ai-steps"><li>Відкрий <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener">Google AI Studio</a> і увійди Google-акаунтом</li><li>Натисни «Create API key»</li><li>Скопіюй ключ і встав нижче</li></ol>
    ${input('key', 'Ключ Gemini API', k, 'text', 'autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="AIza…"')}
    <div class="actions">${k ? '<button type="button" class="btn danger" id="aiOff">Вимкнути</button>' : ''}<span class="sp"></span><button type="button" class="btn ghost" data-x="cancel">Скасувати</button>${back ? '<button type="button" class="btn ghost" id="aiBack">Назад</button>' : ''}<button class="btn">Зберегти</button></div></form>`, el => {
    el.querySelector('#aiBack')?.addEventListener('click', () => back());
    el.querySelector('#aiOff')?.addEventListener('click', () => { try { localStorage.removeItem('carlog.geminiKey'); } catch (e) {} sampleImages = false; close(); toast('Розпізнавання вимкнено'); });
    el.querySelector('form').onsubmit = async e => { e.preventDefault(); const v = e.target.key.value.replace(/[\s\u200b-\u200d\ufeff"'«»]/g, '');
      if (v.length < 20) return fieldErr(e.target.key, 'Схоже, ключ неповний — скопіюй його ще раз');
      const sb = e.target.querySelector('button.btn:not(.ghost):not(.danger)'); if (sb) sb.textContent = 'Перевіряю…';
      try { const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { headers: { 'x-goog-api-key': v } });
        if (r.status === 400 || r.status === 401 || r.status === 403) { if (sb) sb.textContent = 'Зберегти'; return fieldErr(e.target.key, 'Google не прийняв цей ключ — перевір, що скопіював його повністю'); } } catch (err) {}
      lsSet('carlog.geminiKey', v); sampleImages = true; toast('Розпізнавання увімкнено'); if (back) back(); else close(); };
  });
}
/* артефакт → PWA: усі дані й файли в один файл копії, який відкривається в додатку через «Відновити з файлу» */
async function buildMoveFile(onStep) {
  const data = { cars: D.cars, services: D.services, recs: D.recs, docs: D.docs, fuel: D.fuel, expenses: D.expenses, settings: D.settings };
  const ids = new Set();
  for (const c of D.cars) { if (c.photoId) ids.add(c.photoId); (c.gallery || []).forEach(g => ids.add(g.id)); }
  for (const x of [...D.services, ...D.docs, ...D.fuel, ...D.expenses]) (x.files || []).forEach(f => f.id && ids.add(f.id));
  const blobs = {}; let n = 0;
  for (const id of ids) { n++; onStep?.(n, ids.size);
    try { const b = await (await fetch('_blob/' + encodeURIComponent(id))).blob(); blobs[id] = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); }); } catch (e) {} }
  return new Blob([JSON.stringify({ app: 'CarLOG', version: 1, exported: new Date().toISOString(), data: clean(data), blobs })], { type: 'application/json' });
}
function moveSheet() {
  sheet(`<h3>Перенести в додаток</h3>
    <p class="muted small">Збереже всі авто, записи, фото й накладні в один файл. У новому додатку CarLOG відкрий ⚙️ → «Резервна копія» → «Відновити з файлу» і вибери цей файл.</p>
    <div class="bak-acts"><button type="button" class="att-add" id="mvGo">Зберегти файл</button></div>
    <div class="actions"><button type="button" class="btn ghost" data-x="cancel">Закрити</button></div>`, el => {
    el.querySelector('#mvGo').onclick = async () => { const b = el.querySelector('#mvGo');
      try { const file = await buildMoveFile((i, t) => { b.textContent = `Готую файли ${i}/${t}…`; });
        const name = `carlog-backup-${iso(today())}.json`, f = new File([file], name, { type: 'application/json' });
        if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f], title: 'CarLOG' }); } catch (e) {} }
        else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 3000); }
        b.textContent = 'Зберегти файл'; toast('Файл готовий'); }
      catch (e) { b.textContent = 'Зберегти файл'; toast('Не вдалося зібрати файл'); } };
  });
}
/* PWA: вхід і синхронізація між пристроями */
function accountSheet() {
  const C = window.CarlogCloud, u = C.user();
  const st = () => { const x = C.status(); return !x.online ? 'Немає мережі — зміни відправляться пізніше' : x.pending ? `Відправляю зміни (${x.pending})…` : x.error ? 'Не вдалося синхронізувати — спробую ще раз' : 'Усе збережено в хмарі'; };
  if (!u) return sheet(`<h3>Акаунт</h3>
    <p class="muted small">Увійди, щоб дані зберігались у хмарі й були однакові на телефоні, комп'ютері та в сім'ї. Усе, що вже є на цьому пристрої, перенесеться автоматично.</p>
    <div class="bak-acts"><button type="button" class="att-add g-btn" id="accIn"><svg viewBox="0 0 24 24" aria-hidden="true" class="g-ico"><path fill="#4285F4" d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8z"/><path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.8c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.9A11 11 0 0 0 12 23z"/><path fill="#FBBC05" d="M5.8 14.1a6.6 6.6 0 0 1 0-4.2V7H2.1a11 11 0 0 0 0 10z"/><path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.6l3.2-3.2A11 11 0 0 0 2.1 7l3.7 2.9C6.7 7.3 9.1 5.4 12 5.4z"/></svg>Увійти через Google</button></div>
    <p class="muted small acc-legal">Входячи, ти погоджуєшся з <a href="https://olexandrprylipko.github.io/carlog/privacy.html" target="_blank" rel="noopener">політикою конфіденційності</a>.</p>
    <div class="actions"><button type="button" class="btn ghost" data-x="cancel">Закрити</button></div>`, el => {
    el.querySelector('#accIn').onclick = async () => { const b = el.querySelector('#accIn'); b.disabled = true; b.lastChild.textContent = 'Відкриваю Google…';
      try { await C.signIn(); } catch (e) { b.disabled = false; b.lastChild.textContent = 'Увійти через Google'; toast('Не вдалося почати вхід'); } };
  });
  const md = u.user_metadata || {}, nm = md.full_name || md.name || '', av = md.avatar_url || md.picture || '';
  const kind = () => { const x = C.status(); return !x.online || x.error ? 'warn' : x.pending ? 'busy' : 'ok'; };
  sheet(`<h3>Акаунт</h3>
    <div class="acc-card">${av ? `<img class="acc-av" src="${esc(av)}" alt="" referrerpolicy="no-referrer">` : `<span class="acc-av acc-ini">${esc((nm || u.email || '?').trim()[0].toUpperCase())}</span>`}
      <div class="acc-who">${nm ? `<b>${esc(nm)}</b>` : ''}<span>${esc(u.email || '')}</span></div></div>
    <div class="acc-sync" id="accSync" data-k="${kind()}"><i></i><span id="accSt">${esc(st())}</span></div>
    <p class="muted small acc-note">Дані зберігаються в хмарі й оновлюються на всіх пристроях, де ти увійшов цим акаунтом. Фото й накладні також синхронізуються. <a href="https://olexandrprylipko.github.io/carlog/privacy.html" target="_blank" rel="noopener">Політика конфіденційності</a></p>
    <div class="actions"><button type="button" class="btn danger" id="accOut">Вийти</button><span class="sp"></span><button type="button" class="btn ghost" data-x="cancel">Закрити</button></div>`, el => {
    const off = C.onStatus(() => { const d = el.querySelector('#accSt'); if (d) { d.textContent = st(); el.querySelector('#accSync').dataset.k = kind(); } else off(); });
    el.querySelector('#accOut').onclick = () => confirmBox($('#modal'), C.status().pending ? 'Ще не всі зміни відправлені в хмару — після виходу вони пропадуть. Вийти?' : 'Вийти з акаунта? Дані залишаться в хмарі, а з цього пристрою зникнуть.', () => C.signOut(), 'Вийти');
  });
}
/* PWA: резервна копія — усі дані й файли в одному файлі */
function backupSheet() {
  const empty = !D.cars.length, C = window.CarlogCloud, canG = C ? !C.user() : !window.CARLOG_PWA; /* в артефакті — кнопка-заглушка для перегляду */
  sheet(`<h3>${empty ? 'Відновити дані' : 'Резервна копія'}</h3>
    ${empty ? `<p class="muted small">Якщо в тебе вже є дані CarLOG, відкрий файл резервної копії${canG ? ' або увійди через Google, і все підтягнеться з хмари' : ''}.</p>` : `<p class="muted small">Дані зберігаються лише на цьому пристрої. Час від часу зберігай копію: з нею можна перенести все на новий телефон або відновити після очищення браузера. У файлі всі авто, записи, фото й накладні. Відновлення замінить усі поточні дані на дані з файлу.</p>`}
    <div class="bak-acts">${empty ? '' : '<button type="button" class="att-add" id="bakOut">Зберегти копію</button>'}<button type="button" class="att-add" id="bakIn">Відновити з файлу</button>${canG ? '<button type="button" class="att-add g-btn" id="bakG"><svg viewBox="0 0 24 24" aria-hidden="true" class="g-ico"><path fill="#4285F4" d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8z"/><path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.8c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.9A11 11 0 0 0 12 23z"/><path fill="#FBBC05" d="M5.8 14.1a6.6 6.6 0 0 1 0-4.2V7H2.1a11 11 0 0 0 0 10z"/><path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.6l3.2-3.2A11 11 0 0 0 2.1 7l3.7 2.9C6.7 7.3 9.1 5.4 12 5.4z"/></svg>Увійти через Google</button>' : ''}</div>
    <div class="actions"><button type="button" class="btn ghost" data-x="cancel">Закрити</button></div>`, el => {
    el.querySelector('#bakG')?.addEventListener('click', async () => { if (!C) return toast('Вхід через Google працює в застосунку CarLOG'); const b = el.querySelector('#bakG'); b.disabled = true; b.lastChild.textContent = 'Відкриваю Google…';
      try { await C.signIn(); } catch (e) { b.disabled = false; b.lastChild.textContent = 'Увійти через Google'; toast('Не вдалося почати вхід'); } });
    if (el.querySelector('#bakOut')) el.querySelector('#bakOut').onclick = async () => { const b = el.querySelector('#bakOut'); b.textContent = 'Готую файл…';
      try { const r = await window.CarlogBackup.export(); if (r !== 'cancel') toast('Копію збережено'); } catch (e) { toast('Не вдалося зберегти копію'); } b.textContent = 'Зберегти копію'; };
    el.querySelector('#bakIn').onclick = () => { const inp = fileInput(); inp.accept = 'application/json,.json';
      inp.onchange = () => { const f = inp.files[0]; if (!f) return;
        confirmBox($('#modal'), 'Замінити всі поточні дані даними з копії?', async () => {
          try { const n = await window.CarlogBackup.import(f); toast(`Відновлено (файлів: ${n})`); setTimeout(() => location.reload(), 700); }
          catch (e) { toast('Це не файл копії CarLOG'); } }, 'Відновити'); };
      inp.click(); };
  });
}
const LANGS = [{ code: 'uk', tag: 'UA', name: 'Українська' }, { code: 'en', tag: 'EN', name: 'English' }];
const THEMES = [
  { code: 'system', name: 'Як у системі', ico: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>' },
  { code: 'light', name: 'Світла', ico: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>' },
  { code: 'dark', name: 'Темна', ico: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>' }];
function themeSheet() {
  const now = window.THEME ? window.THEME() : 'system';
  sheet(`<h3>Тема</h3><div class="cur-list">${THEMES.map(x => `<button type="button" class="cur-opt theme-opt${x.code === now ? ' on' : ''}" data-code="${x.code}"><span class="cur-sym"><svg viewBox="0 0 24 24" aria-hidden="true">${x.ico}</svg></span><span>${x.name}</span></button>`).join('')}</div><div class="actions"><span class="sp"></span><button type="button" class="btn ghost" data-x="cancel">Закрити</button></div>`, el => {
    el.querySelectorAll('.theme-opt').forEach(b => b.onclick = () => { window.setTheme(b.dataset.code); el.querySelectorAll('.theme-opt').forEach(o => o.classList.toggle('on', o === b)); });
  });
}
function langSheet() {
  sheet(`<h3>Мова</h3><div class="cur-list">${LANGS.map(x => `<button type="button" class="cur-opt${x.code === window.LANG ? ' on' : ''}" data-code="${x.code}"><span class="cur-sym">${x.tag}</span><span>${x.name}</span></button>`).join('')}</div><div class="actions"><span class="sp"></span><button type="button" class="btn ghost" data-x="cancel">Скасувати</button></div>`, el => {
    el.querySelectorAll('.cur-opt').forEach(b => b.onclick = () => { if (b.dataset.code === window.LANG) return close(); try { sessionStorage.setItem('mojeavto.afterLang', '1'); } catch (e) {} window.setLang(b.dataset.code); });
  });
}
function curSheet() {
  sheet(`<h3>Валюта</h3><p class="muted small">Тільки змінює знак у сумах — самі числа не перераховуються.</p><div class="cur-list">${CURRENCIES.map(x => `<button type="button" class="cur-opt${x.code === cur().code ? ' on' : ''}" data-code="${x.code}"><span class="cur-sym">${esc(x.sym)}</span><span>${esc(x.name)}</span><small>${x.code}</small></button>`).join('')}</div><div class="actions"><span class="sp"></span><button type="button" class="btn" data-x="cancel">Закрити</button></div>`, el => {
    el.querySelectorAll('.cur-opt').forEach(b => b.onclick = () => { D.settings.currency = b.dataset.code; putSettings(); close(); render(); toast('Валюту змінено'); });
  });
}
function pickCarSheet() {
  sheet(`<h3>Оберіть авто</h3><div class="cars col">${D.cars.map(x => `<button class="car-pill${x.id === D.active ? ' on' : ''}" data-id="${esc(x.id)}"><span class="cp-txt"><b>${esc(carName(x))}</b><small>${esc([x.year, x.plate].filter(Boolean).join(' · '))}</small></span>${carThumb(x)}</button>`).join('')}</div><div class="actions"><button type="button" class="btn ghost" data-x="cancel">Скасувати</button></div>`, el => {
    el.querySelectorAll('.car-pill').forEach(b => b.onclick = () => { setActive(b.dataset.id); close(); render(); });
  });
}

/* ---------- import / backup ---------- */
function normRecord(r, c) {
  const items = (r.items || []).map(i => ({ name: String(i.name || '').trim(), code: String(i.code || '').trim(), qty: num(i.qty) ?? 1, price: num(i.price) })).filter(i => i.name || i.code);
  return { id: uid(), carId: c.id, date: String(r.date || '').slice(0, 10), km: num(r.km), invoice: String(r.invoice || '').trim(), garage: String(r.garage || '').trim(), total: num(r.total), notes: String(r.notes || ''), items, done: Array.isArray(r.done) ? r.done.filter(id => c.plan.some(p => p.id === id)) : autoDone(c, items), recs: Array.isArray(r.recs) ? r.recs.map(String) : [] };
}
function importSheet() {
  sheet(`<h3>Імпорт записів</h3><p class="muted">Встав текст, який я (Claude) дав для інвойсу. Можна кілька записів одразу.</p>
    <label>Дані<textarea id="imp" rows="7" placeholder='{"date":"2026-12-02","km":307100,"items":[…]}'></textarea></label>
    <div id="prev"></div><div class="actions"><span class="sp"></span><button class="btn ghost" data-x="cancel">Скасувати</button><button class="btn" id="impGo" disabled>Додати</button></div>`, el => {
    const ta = el.querySelector('#imp'), prev = el.querySelector('#prev'), go = el.querySelector('#impGo'); let ready = [];
    ta.addEventListener('input', () => {
      ready = []; go.disabled = true; const t = ta.value.trim(); if (!t) { prev.innerHTML = ''; return; }
      let data; try { data = JSON.parse(t.replace(/^```(json)?|```$/g, '').trim()); } catch (e) { prev.innerHTML = '<p class="err">Не схоже на коректні дані. Скопіюй блок повністю.</p>'; return; }
      const arr = Array.isArray(data) ? data : Array.isArray(data.services) ? data.services : [data];
      const c = car(); const have = new Set(svcs(c).map(s => s.invoice).filter(Boolean));
      const rows = arr.map(r => normRecord(r, c));
      prev.innerHTML = rows.map(r => { const dup = r.invoice && have.has(r.invoice); const bad = !r.date; if (!dup && !bad) ready.push(r);
        return `<div class="prev-row${dup || bad ? ' skip' : ''}"><b>${fmtD(r.date)} · ${esc(km(r.km))}</b><small>${esc(r.invoice || 'без №')} · ${r.items.length} позицій · ${eur(r.total)}${dup ? ' · вже є, пропущу' : bad ? ' · немає дати' : ''}</small></div>`; }).join('');
      go.disabled = !ready.length; go.textContent = ready.length ? `Додати ${ready.length}` : 'Додати';
    });
    go.onclick = async () => { const c = car(); close(); view = 'history'; render(); let n = 0;
      for (const r of ready) { const recs = r.recs; delete r.recs; if (await put('services', r)) n++; for (const t of recs) await put('recs', { id: uid(), carId: c.id, date: r.date, text: t, done: false, note: r.invoice ? 'Рахунок ' + r.invoice : '' }); }
      toast(`Додано: ${n}`); };
  });
}
async function exportData() {
  const name = `moje-avto-${iso(today())}.json`; const blob = new Blob([JSON.stringify(D, null, 1)], { type: 'application/json' });
  try { const file = new File([blob], name, { type: 'application/json' }); if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
$('#importFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { const d = JSON.parse(await f.text()); if (!Array.isArray(d.cars) || !Array.isArray(d.services)) throw 0;
    sheet(`<h3>Відновити дані?</h3><p>Записи з копії буде додано (однакові — перезаписано): ${d.cars.length} авто, ${d.services.length} записів.</p><div class="actions"><span class="sp"></span><button class="btn ghost" data-x="cancel">Скасувати</button><button class="btn" id="ok">Відновити</button></div>`, el => {
      el.querySelector('#ok').onclick = async () => { close(); toast('Відновлюю…'); for (const col of COLS) for (const o of d[col] || []) if (o && o.id) await put(col, o); if (d.settings) { D.settings = { ...DEF_SETTINGS, ...d.settings }; await putSettings(); } toast('Відновлено'); }; });
  } catch (err) { toast('Це не файл резервної копії'); }
});

/* ---------- events ---------- */
document.querySelector('.tabs').addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (b) go(b.dataset.v); });
$('#addAny')?.addEventListener('click', () => { if (!D.cars.length) return carSheet(); pickCategory(); });
$('#carSwitch').addEventListener('click', pickCarSheet);
$('#setBtn').addEventListener('click', settingsSheet);
function actHandler(e) {
  const b = e.target.closest('[data-act]'); if (!b) return; const id = b.dataset.id, c = car();
  { const col = { 'svc-edit': 'services', 'svc-open': 'services', 'rec-edit': 'recs', 'wash-open': 'expenses', 'exp-edit': 'expenses', 'fuel-edit': 'fuel', 'fuel-info': 'fuel', 'doc-open': 'docs', 'doc-edit': 'docs' }[b.dataset.act];
    roNext = !!(col && id && !canEdit(D[col].find(x => x.id === id))); }
  switch (b.dataset.act) {
    case 'odo': return odoSheet();
    case 'odo-fix': { const i = odoEditable(c); if (i != null) odoEditSheet(c, i); return; }
    case 'svc-new': return svcSheet();
    case 'svc-edit': return svcSheet(D.services.find(s => s.id === id));
    case 'svc-open': return svcDetail(D.services.find(s => s.id === id));
    case 'year': yearF = id; return render();
    case 'import': return importSheet();
    case 'rec-new': return recSheet();
    case 'rec-edit': return recSheet(D.recs.find(r => r.id === id));
    case 'plan-new': return planSheet();
    case 'align-new': return alignSheet();
    case 'align-toggle': alOpen = !alOpen; return render();
    case 'align-hist': { const h = alignList(c).slice(1);
      return sheet(`<h3>Історія розвалів</h3><section class="card tl svc-list">${h.map(alignCard).join('')}</section><div class="actions"><button type="button" class="btn ghost" data-x="cancel">Скасувати</button></div>`, el => {
        el.querySelector('.svc-list').onclick = e => { const b = e.target.closest('[data-act=align-open]'); if (!b) return; close(); setTimeout(() => actHandler({ target: document.querySelector(`[data-act=align-open][data-id="${CSS.escape(b.dataset.id)}"]`) || b }), 50); }; }); }
    case 'align-prev': { yearF = 'all'; query = ''; svcAll = true; render();
      setTimeout(() => { const el = document.getElementById(id); if (!el) return; const se = document.scrollingElement || document.documentElement, max = Math.max(0, se.scrollHeight - innerHeight);
        window.scrollTo(0, Math.min(max, Math.max(0, el.getBoundingClientRect().top + scrollY - (document.querySelector('.top')?.offsetHeight || 70) - 16)));
        el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1600); }, 60); return; }
    case 'align-open': { const a = alignList(c).find(x => x.id === id); return a && infoSheet('Розвал-сходження', [['Дата', fmtD(a.date)], ['Пробіг', a.km != null ? km(a.km) : ''], ['Де робили', a.note], ['Вартість', eur(a.price)], ['Джерело', a.manual ? '' : a.src]], null, () => alignSheet(alignList(car()).find(x => x.id === id) || a)); }
    case 'tires-toggle': tiresOpen = !tiresOpen; return render();
    case 'tire-new': return tireAdd(c);
    case 'tire-replace': { const t = (c.tires || []).find(x => x.id === id); return tireSheet(null, t, t?.stored); }
    case 'thist-toggle': tHistOpen = !tHistOpen; return render();
    case 'tire-stored-new': return tireSheet(null, null, true);
    case 'tire-swap': return tireSwap(c);
    case 'stat-info': return statInfo(c);
    case 'copy-mail': { e.preventDefault?.(); const m = 'olexandr.prylipko@gmail.com';
      (navigator.clipboard?.writeText(m) || Promise.reject()).then(() => toast('Email скопійовано — встав його в пошті'), () => toast(m)); return; }
    case 'fine-new': return expSheet(null, 'fine', true);
    case 'park-new': return expSheet(null, 'parking', true);
    case 'toll-new': return expSheet(null, 'toll', true);
    case 'list-toggle': listOpen[id] = !listOpen[id]; return render();
    case 'wash-new': return expSheet(null, 'wash', true);
    case 'wash-open': return expInfo(D.expenses.find(x => x.id === id));
    case 'wash-toggle': washOpen = !washOpen; return render();
    case 'tire-open': return tireDetail((c.tires || []).find(t => t.id === id));
    case 'tire-edit': return tireSheet((c.tires || []).find(t => t.id === id));
    case 'plan-edit': return planSheet(c.plan.find(p => p.id === id));
    case 'car-pick': if (id !== c.id) { setActive(id); return render(); } return carInfo(c);
    case 'bak-open': return backupSheet();
    case 'join-code': return codeSheet();
    case 'car-new': return carSheet();
    case 'car-edit': if (id && id !== c.id) { setActive(id); render(); } if (!isAdmin(car().id)) roNext = true; return carSheet(car());
    case 'car-del': return isAdmin(c.id) ? carDelSheet(c) : leaveSheet(c);
    case 'share': return shareCar(c);
    case 'share-login': return accountSheet();
    case 'mem-del': return memDelSheet(c, id);
    case 'car-leave': return leaveSheet(c);
    case 'copy-vin': navigator.clipboard?.writeText(c.vin).then(() => { b.classList.add('copied'); setTimeout(() => b.classList.remove('copied'), 1500); toast('VIN скопійовано'); }, () => toast(c.vin)); return;
    case 'photo': return pickPhoto();
    case 'odo-all': odoShowAll = !odoShowAll; return render();
    case 'tl-all': tlAll = !tlAll; return render();
    case 'arch-toggle': archOpen = !archOpen; return render();
    case 'svc-all': svcAll = !svcAll; return render();
    case 'recs-done': recsDoneOpen = !recsDoneOpen; return render();
    case 'yk-info': return ykInfo();
    case 'yk-all': ykAll = !ykAll; return render();
    case 'tot-mode': case 'tot-year': {   // на місці, без перемальовування сторінки
      if (b.dataset.act === 'tot-mode') { totMode = id === 'y' ? 'y' : 'all'; } else totYear = +id;
      const wrap = b.closest('.row-head')?.nextElementSibling?.classList.contains('tot-wrap') ? b.closest('.row-head').nextElementSibling : b.closest('.tot-wrap');
      const head = wrap?.previousElementSibling; if (!wrap) return render();
      head.querySelectorAll('.km-seg button').forEach(x => { const on = (x.dataset.id === 'y') === (totMode === 'y'); x.classList.toggle('on', on); x.setAttribute('aria-selected', on); });
      wrap.querySelectorAll('[data-tot]').forEach(x => { x.hidden = (x.dataset.tot === 'y') !== (totMode === 'y'); });
      wrap.querySelectorAll('.ty-chips button').forEach(x => x.classList.toggle('on', +x.dataset.id === totYear));
      wrap.querySelectorAll('.ty-body').forEach(x => { x.hidden = +x.dataset.ty !== totYear; });
      return; }
    case 'pg-more': pager[id] = shown(id) + PAGE; return render();
    case 'pg-less': { delete pager[id]; render(); const nb = document.querySelector(`.link.more[data-id="${id}"]`); nb?.closest('.card')?.scrollIntoView({ block: 'nearest' }); return; }
    case 'km-mode': {   // перемикаємо на місці, без перемальовування сторінки — нічого не сіпається
      kmMode = id === 'y' ? 'y' : 'm';
      if (kmMode === 'm' && pager.yk) { delete pager.yk; return render(); }   // розгорнутий список років згортаємо, інакше картка місяців розтягнеться
      const head = b.closest('.km-head'), root = head?.parentElement; if (!root) return render();
      head.querySelectorAll('.km-seg button').forEach(x => { const on = x.dataset.id === kmMode; x.classList.toggle('on', on); x.setAttribute('aria-selected', on); });
      const inf = head.querySelector('.km-info'); if (inf) inf.hidden = kmMode !== 'y';
      root.querySelectorAll('.km-body').forEach(x => { x.hidden = x.dataset.km !== kmMode; });
      return; }
    case 'exp-new': return pickCategory();
    case 'exp-edit': return expInfo(D.expenses.find(x => x.id === id));
    case 'gal-add': return addGallery();
    case 'gal-open': return galSheet();
    case 'gal-order': galOrder = [...(c.gallery || [])]; return render();
    case 'gal-cancel': galOrder = null; return render();
    case 'gal-mv': { const i = +id, j = i + (+b.dataset.d); if (j < 0 || j >= galOrder.length) return; [galOrder[i], galOrder[j]] = [galOrder[j], galOrder[i]]; return render(); }
    case 'gal-save': { const order = galOrder; galOrder = null; render(); put('cars', { ...c, gallery: order }).then(ok => ok && toast('Порядок збережено')); return; }
    case 'photo-del': return put('cars', { ...c, photoId: null, heroBg: null, heroDark: false });
    case 'cover': return coverSheet();
    case 'doc-first': go('car'); return docSheet();
    case 'go-docs': { go('car'); const dd = D.docs.find(d => d.id === id) || docGroups(c).find(g => g.key === id)?.all[0];
      if (dd) docDetail(dd); return; }
    case 'go-fuel': return go('fuel');
    case 'tot-go': { const T = { fuel: ['fuel'], svc: ['history'], wash: ['maint', '.wash-card'], tire: ['maint', '.tires-one'], tax: ['car', '[data-act=doc-new]'], fine: ['car', '[data-act=fine-new]'], park: ['car', '[data-act=park-new]'], toll: ['car', '[data-act=toll-new]'], parts: ['home', '.card.tl'], other: ['home', '.card.tl'] }[id]; if (!T) return;
      go(T[0]); if (T[1]) setTimeout(() => { const el = document.querySelector(T[1]); const h = el?.closest('.row-head') || el?.previousElementSibling || el;
        if (!h) return; const se = document.scrollingElement || document.documentElement, max = Math.max(0, se.scrollHeight - window.innerHeight);
        const y = Math.min(max, Math.max(0, h.getBoundingClientRect().top + window.scrollY - (document.querySelector('.top')?.offsetHeight || 70) - 8)); if (y > 4) window.scrollTo(0, y); }, 60); return; }
    case 'go-service': return go('history');
    case 'fuel-new': return actHandler_fuelNew();
    case 'tank-edit': return tankSheet();
    case 'fuel-edit': return fuelSheet(D.fuel.find(x => x.id === id));
    case 'fuel-info': { const x = D.fuel.find(f => f.id === id); return x && fuelInfo(x); }
    case 'doc-new': return docSheet();
    case 'doc-open': return docDetail(D.docs.find(d => d.id === id));
    case 'doc-renew': return docSheet(null, D.docs.find(d => d.id === id));
    case 'doc-edit': return docSheet(D.docs.find(d => d.id === id));
    case 'export': return exportData();
    case 'restore': return $('#importFile').click();
    case 'cur-pick': return curSheet();
    case 'install': deferredInstall?.prompt(); deferredInstall = null; return;
    case 'install-guide': installSheet(); return;
  }
}
$('#view').addEventListener('click', actHandler);
$('#modal').addEventListener('click', e => { if (e.target.closest('.galsheet [data-act], .galacts [data-act]')) actHandler(e); });
$('#view').addEventListener('change', e => {
  const t = e.target; if (t.dataset.act !== 'rec-toggle') return;
  const r = D.recs.find(x => x.id === t.dataset.id); if (!r) return; if (!canEdit(r)) { t.checked = !t.checked; return toast('Не можна змінити запис іншого учасника'); } put('recs', { ...r, done: t.checked }); toast(t.checked ? 'Позначено як виконане' : 'Повернуто у відкриті');
});
document.addEventListener('keydown', e => { if (gal && !$('#viewer').hidden && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { galStep(e.key === 'ArrowLeft' ? -1 : 1); return; } if (e.key !== 'Escape') return; if (!$('#viewer').hidden) closeViewer(); else if (!$('#modal').hidden) close(); });
let toastT; function toast(msg) {
  const t = $('#toast'), bad = /не вдалося|помилк|не можна|вкажи|обери/i.test(msg);
  t.innerHTML = `<span class="toast-ic${bad ? ' bad' : ''}" aria-hidden="true"><svg viewBox="0 0 24 24">${bad ? '<path d="M12 7v6M12 17h.01"/>' : '<path d="M5 12.5l4.5 4.5L19 7.5"/>'}</svg></span><span class="toast-tx"></span>`;
  t.querySelector('.toast-tx').textContent = msg;
  t.hidden = false; t.classList.remove('out'); void t.offsetWidth; t.classList.add('in');
  clearTimeout(toastT); toastT = setTimeout(() => { t.classList.add('out'); toastT = setTimeout(() => { t.hidden = true; t.classList.remove('in', 'out'); }, 200); }, 2200);
}

let deferredInstall = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; const g = document.querySelector('#onb .onb-inst .ig'); if (g) g.innerHTML = guideHtml(guideKey()); if (view === 'car') render(); });
window.addEventListener('appinstalled', () => { deferredInstall = null; });
document.addEventListener('visibilitychange', () => { if (!document.hidden && $('#modal').hidden) render(); });
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) { navigator.serviceWorker.register('sw.js').catch(() => {}); }

render(); startDb();

/* ---------- pull to refresh ---------- */
{
  const ptr = document.createElement('div'); ptr.className = 'ptr'; ptr.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/></svg>';
  document.body.append(ptr);
  let y0 = null, d = 0;
  const free = () => $('#modal').hidden && $('#viewer').hidden && (document.scrollingElement || document.documentElement).scrollTop <= 0;
  document.addEventListener('touchstart', e => { y0 = e.touches.length === 1 && free() ? e.touches[0].clientY : null; d = 0; }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (y0 == null) return; d = Math.max(0, (e.touches[0].clientY - y0) * 0.5);
    if (d > 4) { ptr.classList.add('on'); ptr.style.transform = `translate(-50%, ${Math.min(d, 90)}px) rotate(${Math.min(d, 90) * 4}deg)`; ptr.classList.toggle('ready', d > 64); }
  }, { passive: true });
  document.addEventListener('touchend', () => {
    if (y0 == null) return; y0 = null;
    if (d > 64) { ptr.classList.add('spin'); ptr.style.transform = 'translate(-50%, 70px)'; setTimeout(() => { try { location.reload(); } catch (e) { ptr.classList.remove('on', 'spin', 'ready'); render(); } }, 250); }
    else { ptr.classList.remove('on', 'ready'); ptr.style.transform = ''; }
    d = 0;
  });
}
(async () => { try { assetsApi = window.claude && window.claude.use ? await window.claude.use('assets') : null; } catch (e) { assetsApi = null; } if (assetsApi) render(); })();
(async () => { try { sampleApi = window.claude && window.claude.use ? await window.claude.use('sample') : null; const lim = sampleApi ? await sampleApi.limits().catch(() => null) : null; sampleImages = !!(lim && lim.images); } catch (e) { sampleApi = null; } })();
}
