/* CarLOG PWA: те, що в артефакті давав claude.use(), тут працює локально на пристрої.
   - assets: файли й фото в IndexedDB, віддаються service worker'ом за адресою _blob/<id>
   - sample: розпізнавання фото/PDF через Gemini API (ключ користувача з налаштувань)
   - db: немає → app.js працює в локальному режимі (localStorage)
   - бекап: експорт/імпорт усіх даних разом з файлами */
(() => {
  window.CARLOG_PWA = true;
  const DBN = 'carlog', ST = 'blobs';
  const idb = () => new Promise((ok, bad) => { const r = indexedDB.open(DBN, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ST); r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); });
  const tx = async (mode, fn) => { const d = await idb(); return new Promise((ok, bad) => { const t = d.transaction(ST, mode), s = t.objectStore(ST); const r = fn(s);
    t.oncomplete = () => { d.close(); ok(r && 'result' in r ? r.result : undefined); }; t.onerror = () => { d.close(); bad(t.error); }; }); };
  const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');

  const assets = {
    async upload(blob) { const id = rid(), type = blob.type || 'application/octet-stream';
      await tx('readwrite', s => s.put({ blob, type }, id)); return { id, url: '_blob/' + id, sizeBytes: blob.size, contentType: type }; },
    async delete(id) { await tx('readwrite', s => s.delete(id)); },
    async get(id) { return tx('readonly', s => s.get(id)); },
    async keys() { return tx('readonly', s => s.getAllKeys()); },
    async list() { const k = await assets.keys(); return { assets: k.map(id => ({ id })), usage: {} }; },
    async put(id, blob) { await tx('readwrite', s => s.put({ blob, type: blob.type }, id)); }
  };
  window.CarlogAssets = assets;

  const KEY = 'carlog.geminiKey', MODEL = 'carlog.geminiModel';
  const b64 = blob => new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = bad; r.readAsDataURL(blob); });
  const sample = {
    async limits() { return { images: !!localStorage.getItem(KEY) }; },
    async json(prompt, opts = {}) {
      const key = localStorage.getItem(KEY); if (!key) throw new Error('no key');
      const parts = [{ text: prompt }];
      for (const im of opts.images || []) parts.push({ inline_data: { mime_type: im.type || 'image/jpeg', data: await b64(im) } });
      const body = JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0.1 } });
      /* Google поступово вимикає старі моделі (і для нових ключів вони дають 404) — пробуємо по черзі й запам'ятовуємо робочу */
      /* швидка модель першою (Flash-Lite: майже без «роздумів», відповідає в рази швидше); недоступні моделі запам'ятовуємо й пропускаємо */
      const BAD = 'carlog.geminiBad'; let bad = []; try { bad = JSON.parse(localStorage.getItem(BAD) || '[]'); } catch (e) {}
      const all = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-flash-latest', 'gemini-2.5-flash'], list = all.filter(m => !bad.includes(m));
      if (!list.length) { localStorage.removeItem(BAD); list.push(...all); }
      let last = '';
      for (const model of list) {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body });
        if (r.ok) {
          localStorage.setItem(MODEL, model);
          const j = await r.json(); const t = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
          return JSON.parse(t.replace(/^```(?:json)?\s*|\s*```$/g, ''));
        }
        let msg = ''; try { msg = (await r.json())?.error?.message || ''; } catch (e) {}
        last = `Gemini ${r.status}${msg ? ': ' + msg.slice(0, 120) : ''}`;
        if (r.status === 404 || (r.status === 400 && /model|not found|not supported|no longer/i.test(msg))) { bad.push(model); localStorage.setItem(BAD, JSON.stringify(bad)); continue; }
        const err = new Error(last); if (r.status === 429) err.code = 'rate_limited'; if (r.status === 400 || r.status === 401 || r.status === 403) err.code = 'bad_key'; throw err;
      }
      throw new Error(last || 'Gemini: немає доступної моделі');
    }
  };
  window.claude = { use: async name => name === 'assets' ? assets : name === 'sample' ? sample : null };

  /* ---------- бекап ---------- */
  const LKEY = 'mojeavto.v1';
  const toDataURL = blob => new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = bad; r.readAsDataURL(blob); });
  const fromDataURL = async u => (await fetch(u)).blob();
  window.CarlogBackup = {
    async export() {
      const data = JSON.parse(localStorage.getItem(LKEY) || '{}'), blobs = {};
      for (const id of await assets.keys()) { const v = await assets.get(id); if (v?.blob) blobs[id] = await toDataURL(v.blob); }
      const out = { app: 'CarLOG', version: 1, exported: new Date().toISOString(), data, blobs };
      const file = new Blob([JSON.stringify(out)], { type: 'application/json' });
      const name = `carlog-backup-${new Date().toISOString().slice(0, 10)}.json`;
      try { if (navigator.canShare?.({ files: [new File([file], name, { type: 'application/json' })] })) { await navigator.share({ files: [new File([file], name, { type: 'application/json' })], title: 'CarLOG' }); return 'shared'; } } catch (e) { if (e.name === 'AbortError') return 'cancel'; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); return 'saved';
    },
    async import(file) {
      const j = JSON.parse(await file.text()); if (!j || j.app !== 'CarLOG' || !j.data) throw new Error('bad file');
      for (const [id, u] of Object.entries(j.blobs || {})) { const blob = await fromDataURL(u); await tx('readwrite', s => s.put({ blob, type: blob.type }, id)); }
      localStorage.setItem(LKEY, JSON.stringify(j.data)); window.CarlogCloud?.afterImport();
      if (j.data.cars?.[0] && !j.data.cars.some(c => c.id === localStorage.getItem('mojeavto.active'))) localStorage.setItem('mojeavto.active', j.data.cars[0].id);
      return Object.keys(j.blobs || {}).length;
    }
  };

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

  /* Автооновлення: під час кожного запуску / повернення в застосунок (не частіше ніж раз на 10 хв) перевіряємо, чи на сайті є новіша версія.
     (На iPhone застосунок часто не закривається, а «прокидається» — це теж вважаємо запуском.)
     Якщо нічого не редагується — тихо перезавантажується, інакше показує плашку «Оновити». */
  const BUILD = '202701021247', DAY = 10 * 60e3, LK = 'carlog.updCheck';
  const busy = () => !document.getElementById('modal')?.hidden || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
  const banner = () => {
    if (document.getElementById('updBar')) return;
    const b = document.createElement('div'); b.id = 'updBar'; b.className = 'upd-bar';
    b.innerHTML = '<span>Доступна нова версія CarLOG</span><button type="button">Оновити</button>';
    b.querySelector('button').onclick = () => location.reload();
    document.body.appendChild(b);
  };
  async function checkUpdate() {
    if (BUILD.startsWith('__') || !navigator.onLine) return;
    let last = 0; try { last = +localStorage.getItem(LK) || 0; } catch (e) {}
    if (Date.now() - last < DAY) return;
    try {
      const j = await (await fetch('version.json?t=' + Date.now(), { cache: 'no-store' })).json();
      try { localStorage.setItem(LK, String(Date.now())); } catch (e) {}
      if (!j?.v || j.v === BUILD) return;
      navigator.serviceWorker?.getRegistration().then(r => r?.update()).catch(() => {});
      // захист від перезавантаження по колу: автоматично — лише один раз на кожну нову версію
      let tried = null; try { tried = localStorage.getItem('carlog.upd'); } catch (e) {}
      if (tried === j.v || busy()) return banner();
      try { localStorage.setItem('carlog.upd', j.v); } catch (e) {}
      location.reload();
    } catch (e) {}
  }
  setTimeout(checkUpdate, 3000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
  navigator.storage?.persist?.().catch(() => {});
})();
