/* CarLOG: вхід і синхронізація через Supabase.
   Без входу застосунок працює як раніше — локально на пристрої.
   Після входу claude.use('db') повертає хмарну базу з тим самим API, що в артефакті:
   collection(col).onSnapshot / doc(id).set / doc(id).delete і doc('meta/settings').
   Дані кешуються локально (працює офлайн), зміни чекають у черзі й відправляються, щойно є мережа. */
(() => {
  if (!window.supabase || !window.claude) return;
  const SB_URL = 'https://sexavqoshntqwspwkaen.supabase.co';
  const SB_KEY = 'sb_publishable__IqVd3yBhEPmeHCcaMQrQw_2GxOZUxX';
  const sb = window.supabase.createClient(SB_URL, SB_KEY, {
    auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  const withTimeout = (p, ms, fallback) => Promise.race([p, new Promise(ok => setTimeout(() => ok(fallback), ms))]);

  const COLS = ['cars', 'services', 'recs', 'docs', 'fuel', 'expenses'];
  const LKEY = 'mojeavto.v1', CK = 'carlog.cloud.cache', QK = 'carlog.cloud.queue', UPK = 'carlog.cloud.up', SYNCK = 'carlog.cloud.since', UPQK = 'carlog.cloud.upq';
  const migKey = u => 'carlog.cloud.migrated.' + u;
  const ls = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }, del(k) { try { localStorage.removeItem(k); } catch (e) {} } };
  const assets = window.CarlogAssets;

  let user = null, readyDone = false;
  const ready = (async () => {
    try { const r = await withTimeout(sb.auth.getSession(), 6000, null);
      user = r?.data?.session?.user || null;
      // мережа повільна або недоступна — беремо збережену сесію напряму, щоб працювати офлайн
      if (!r) { try { const raw = Object.keys(localStorage).find(k => /^sb-.*-auth-token$/.test(k)); user = raw ? JSON.parse(localStorage.getItem(raw))?.user || null : null; } catch (e) {} }
    } catch (e) { user = null; }
    if (/[?&](code|error)=/.test(location.search)) history.replaceState(null, '', location.pathname + location.hash);
    readyDone = true; return user;
  })();
  // перезавантаження лише коли людина щойно увійшла в уже відкритому застосунку,
  // а не при відновленні сесії під час старту (інакше сторінка перезавантажується по колу)
  sb.auth.onAuthStateChange((ev, s) => { if (!readyDone) return; const was = user?.id; user = s?.user || null;
    if (ev === 'SIGNED_IN' && !was && user) location.reload(); });

  /* ---------- стан ---------- */
  let cache = ls.get(CK, { recs: {} });          // recs: {'col/id': {col,id,car_id,data,deleted,updated_at}}
  let queue = ls.get(QK, []);                     // [{col,id,car_id,data,deleted}]
  const uploaded = new Set(ls.get(UPK, []));
  const saveCache = () => ls.set(CK, cache), saveQueue = () => ls.set(QK, queue);
  const subs = {}; let settingsSub = null;
  const listeners = new Set();
  let status = { pending: queue.length, online: navigator.onLine, error: null };
  const notify = () => { status.pending = queue.length + upQ.length; listeners.forEach(f => { try { f(status); } catch (e) {} }); };

  const rows = col => Object.values(cache.recs).filter(r => r.col === col && !r.deleted);
  const snap = (col, fromCache) => ({ docs: rows(col).map(r => ({ id: r.id, data: () => ({ ...JSON.parse(JSON.stringify(r.data)), ...(r.owner ? { _by: r.owner } : {}) }) })), metadata: { fromCache } });
  const emit = (col, fromCache = false) => {
    if (col === 'settings') { if (settingsSub) { const r = user && cache.recs['settings/' + user.id]; settingsSub({ exists: !!(r && !r.deleted), data: () => JSON.parse(JSON.stringify(r?.data || {})), metadata: { fromCache } }); } }
    else (subs[col] || []).forEach(f => f(snap(col, fromCache)));
    mirror();
  };
  const emitAll = fromCache => { COLS.forEach(c => emit(c, fromCache)); emit('settings', fromCache); };
  // локальна копія у звичному форматі — для резервної копії й роботи без входу
  let mt = 0; const mirror = () => { clearTimeout(mt); mt = setTimeout(() => {
    const o = {}; COLS.forEach(c => o[c] = rows(c).map(r => ({ ...r.data, id: r.id })));
    const s = user && cache.recs['settings/' + user.id]; if (s) o.settings = s.data;
    ls.set(LKEY, o); }, 300); };

  /* ---------- файли: шлях у сховищі <car_id>/<file_id> ---------- */
  const refs = (col, id, data) => {
    const car = col === 'cars' ? id : data?.carId, ids = [];
    (data?.files || []).forEach(f => f?.id && ids.push(f.id)); if (data?.photoId) ids.push(data.photoId);
    (data?.gallery || []).forEach(g => g?.id && ids.push(g.id));
    return { car, ids };
  };
  const fileCar = {};
  let localKeys = null; const haveLocal = async id => { if (!localKeys) { try { localKeys = new Set(await assets.keys()); } catch (e) { localKeys = new Set(); } } return localKeys.has(id); };
  const upQ = ls.get(UPQK, []), downQ = []; let upBusy = false, downBusy = 0;
  const queueFiles = (col, id, data, dir) => { const { car, ids } = refs(col, id, data); if (!car) return;
    for (const f of ids) { fileCar[f] = car; if (dir === 'up') { if (!uploaded.has(f) && !upQ.some(x => x.f === f)) upQ.push({ car, f, col }); } else downQ.push({ car, f, col }); }
    if (dir === 'up') { saveUpQ(); pumpUp(); } else pumpDown(); };
  // черга вивантаження файлів зберігається, щоб не загубитись при перезапуску
  const saveUpQ = () => ls.set(UPQK, upQ.map(({ car, f, col }) => ({ car, f, col })));
  let upRetry = 0;
  async function pumpUp() {
    if (upBusy || !user || !navigator.onLine) return; upBusy = true; let failed = false;
    try { for (let i = 0; i < upQ.length;) { const { car, f } = upQ[i];
      if (uploaded.has(f)) { upQ.splice(i, 1); saveUpQ(); continue; }
      // авто ще не дійшло в хмару — без нього сховище не дасть доступ до папки
      if (queue.some(q => q.col === 'cars' && q.id === car)) { i++; failed = true; continue; }
      const v = await assets.get(f).catch(() => null);
      if (v?.blob) { const { error } = await sb.storage.from('files').upload(`${car}/${f}`, v.blob, { upsert: true, contentType: v.type || v.blob.type });
        if (error && !/exists|Duplicate/i.test(error.message || '')) { status.error = 'files: ' + (error.message || error); failed = true; i++; continue; } }
      uploaded.add(f); ls.set(UPK, [...uploaded]); upQ.splice(i, 1); saveUpQ(); } } catch (e) { failed = true; }
    upBusy = false; notify();
    if (failed && upQ.length) { clearTimeout(upRetry); upRetry = setTimeout(pumpUp, 8000); }
  }
  async function pumpDown() {
    while (downQ.length && downBusy < 3 && user && navigator.onLine) {
      const { car, f, col } = downQ.shift(); if (await haveLocal(f)) continue; downBusy++;
      (async () => { try { const { data, error } = await sb.storage.from('files').download(`${car}/${f}`);
        if (!error && data) { await assets.put(f, data); localKeys?.add(f); uploaded.add(f); ls.set(UPK, [...uploaded]); emit(col); } } catch (e) {}
        downBusy--; pumpDown(); })();
    }
  }

  /* ---------- запис ---------- */
  const apply = r => { const k = r.col + '/' + r.id, old = cache.recs[k];
    if (old?.updated_at && r.updated_at && old.updated_at > r.updated_at && !r._local) return false;
    cache.recs[k] = { col: r.col, id: r.id, car_id: r.car_id ?? null, owner: r.owner || old?.owner || null, data: r.data || {}, deleted: !!r.deleted, updated_at: r.updated_at || old?.updated_at || null }; return true; };
  const pendingKeys = () => new Set(queue.map(q => q.col + '/' + q.id));
  function write(col, id, data, deleted = false) {
    if (data && '_by' in data) { data = { ...data }; delete data._by; }
    const car_id = col === 'cars' ? null : col === 'settings' ? null : (data?.carId ?? null);
    const op = { col, id, car_id, data: data || {}, deleted };
    queue = queue.filter(q => !(q.col === col && q.id === id)); queue.push(op); saveQueue();
    apply({ ...op, owner: cache.recs[col + '/' + id]?.owner || user?.id || null, updated_at: new Date().toISOString(), _local: true }); saveCache(); emit(col);
    if (!deleted) queueFiles(col, id, data, 'up');
    flush(); notify();
  }
  // сервер не прийняв зміну (немає прав) — забуваємо її й беремо запис з хмари заново
  const rejected = op => { queue = queue.filter(q => !(q.col === op.col && q.id === op.id)); saveQueue(); refetch.push(op.col + '/' + op.id); };
  const refetch = [];
  let flushing = false;
  async function flush() {
    if (flushing || !user || !navigator.onLine || !queue.length) return; flushing = true;
    try {
      // авто першими: без них записи з car_id не пройдуть перевірку доступу
      const order = [...queue].sort((a, b) => (a.col === 'cars' ? 0 : 1) - (b.col === 'cars' ? 0 : 1));
      for (let i = 0; i < order.length; i += 200) {
        const batch = order.slice(i, i + 200).map(({ col, id, car_id, data, deleted }) => ({ col, id, car_id, data, deleted }));
        const cars = batch.filter(b => b.col === 'cars'), rest = batch.filter(b => b.col !== 'cars');
        for (const part of [cars, rest]) { if (!part.length) continue;
          let { error } = await sb.from('records').upsert(part, { onConflict: 'col,id' });
          // немає прав на якийсь запис (чужий запис у спільному авто) — шлемо по одному, а відхилені прибираємо з черги
          if (error && part.length > 1 && /row-level security|permission|42501/i.test((error.message || '') + (error.code || ''))) {
            for (const one of part) { const r1 = await sb.from('records').upsert([one], { onConflict: 'col,id' });
              if (r1.error && !/row-level security|permission|42501/i.test((r1.error.message || '') + (r1.error.code || ''))) throw r1.error;
              if (r1.error) rejected(one); }
            error = null; }
          else if (error && /row-level security|permission|42501/i.test((error.message || '') + (error.code || ''))) { part.forEach(rejected); error = null; }
          if (error) throw error;
          const done = new Set(part.map(p => p.col + '/' + p.id)); queue = queue.filter(q => !done.has(q.col + '/' + q.id)); saveQueue(); }
      }
      status.error = null;
    } catch (e) { status.error = e?.message || String(e); }
    flushing = false; notify(); pumpUp();
    if (refetch.length) { const keys = refetch.splice(0); for (const k of keys) { const [col, ...rest] = k.split('/'); const id = rest.join('/');
      try { const { data } = await sb.from('records').select('col,id,car_id,owner,data,deleted,updated_at').eq('col', col).eq('id', id);
        if (data && data[0]) { delete cache.recs[k]; apply(data[0]); } else delete cache.recs[k]; saveCache(); emit(col); } catch (e) {} } }
    // поки відправляли, могли з'явитися нові зміни — дошлемо їх
    if (queue.length) setTimeout(flush, status.error ? 10000 : 0);
  }

  /* ---------- читання ---------- */
  async function pull() {
    if (!user || !navigator.onLine) return false;
    const since = ls.get(SYNCK, null); let from = 0, max = since; const pend = pendingKeys(); const touched = new Set();
    try {
      for (;;) { let q = sb.from('records').select('col,id,car_id,owner,data,deleted,updated_at').order('updated_at', { ascending: true }).range(from, from + 999);
        if (since) q = q.gt('updated_at', since);
        const { data, error } = await q; if (error) throw error;
        for (const r of data) { if (!pend.has(r.col + '/' + r.id)) { apply(r); touched.add(r.col); if (!r.deleted) queueFiles(r.col, r.id, r.data, 'down'); } if (!max || r.updated_at > max) max = r.updated_at; }
        if (data.length < 1000) break; from += 1000; }
      if (max) ls.set(SYNCK, max); saveCache(); status.error = null; return touched;
    } catch (e) { status.error = e?.message || String(e); return false; }
  }
  function live() {
    sb.channel('records-live').on('postgres_changes', { event: '*', schema: 'public', table: 'records' }, p => {
      const r = p.new && p.new.col ? p.new : null; if (!r || pendingKeys().has(r.col + '/' + r.id)) return;
      if (apply(r)) { saveCache(); emit(r.col); if (!r.deleted) queueFiles(r.col, r.id, r.data, 'down'); }
      if (r.updated_at > (ls.get(SYNCK, '') || '')) ls.set(SYNCK, r.updated_at);
    }).subscribe();
  }

  /* ---------- перший вхід: локальні дані → хмара ---------- */
  function migrate() {
    if (ls.get(migKey(user.id), false)) return;
    const loc = ls.get(LKEY, null); ls.set(migKey(user.id), true);
    if (!loc) return;
    const sfx = '-' + user.id.replace(/-/g, '').slice(0, 10);
    const map = {}; COLS.forEach(c => (loc[c] || []).forEach(o => { if (o?.id && String(o.id).length < 16) map[o.id] = o.id + sfx; }));
    const m = v => map[v] || v;
    const act = localStorage.getItem('mojeavto.active'); if (act && map[act]) localStorage.setItem('mojeavto.active', map[act]);
    for (const c of COLS) for (const o of loc[c] || []) { if (!o?.id) continue;
      const { id, ...d } = o; if (d.carId) d.carId = m(d.carId);
      if (Array.isArray(d.alignHidden)) d.alignHidden = d.alignHidden.map(m);
      write(c, m(id), d); }
    if (loc.settings) write('settings', user.id, loc.settings);
  }

  /* ---------- API, як у claude.use('db') ---------- */
  const api = {
    collection: col => ({
      onSnapshot(cb, err) { (subs[col] = subs[col] || []).push(cb); setTimeout(() => cb(snap(col, false))); return () => { subs[col] = subs[col].filter(f => f !== cb); }; },
      doc: id => ({ set: async body => write(col, id, JSON.parse(JSON.stringify(body))), delete: async () => { const r = cache.recs[col + '/' + id]; write(col, id, r?.data || {}, true); } })
    }),
    doc(path) { if (path !== 'meta/settings') throw new Error('unknown doc ' + path);
      return { onSnapshot(cb) { settingsSub = cb; setTimeout(() => emit('settings', false)); return () => { settingsSub = null; }; },
        set: async body => write('settings', user.id, JSON.parse(JSON.stringify(body))) }; }
  };

  let started = false;
  async function start() {
    if (started) return api; started = true;
    migrate();
    // спершу показуємо те, що вже є на пристрої, а хмару доганяємо у фоні
    withTimeout(pull(), 20000, false).then(t => { if (t) emitAll(false); notify(); });
    try { live(); } catch (e) {} flush(); pumpUp(); loadMembers();
    // при поверненні в застосунок — догнати зміни з інших пристроїв
    document.addEventListener('visibilitychange', async () => { if (document.visibilityState === 'visible') { flush(); loadMembers(); const t = await pull(); if (t && t.size) [...t].forEach(c => emit(c)); notify(); } });
    addEventListener('online', async () => { status.online = true; flush(); pumpUp(); pumpDown(); const t = await pull(); if (t && t.size) [...t].forEach(c => emit(c)); notify(); });
    addEventListener('offline', () => { status.online = false; notify(); });
    setInterval(() => { flush(); pumpUp(); }, 30000);
    return api;
  }

  const prevUse = window.claude.use;
  window.claude.use = async name => {
    if (name === 'db') { await ready; return user ? start() : null; }
    if (name === 'assets') { const a = await prevUse(name); return { ...a, async delete(id) { await a.delete(id); localKeys?.delete(id); const car = fileCar[id];
      if (car && user) { try { await sb.storage.from('files').remove([`${car}/${id}`]); } catch (e) {} } } }; }
    return prevUse(name);
  };

  /* ---------- спільні авто: учасники й запрошення ---------- */
  const MK = 'carlog.cloud.members', JK = 'carlog.join';
  let members = ls.get(MK, []);                    // [{car_id,user_id,role,email,name}]
  const role = car => user && members.find(m => m.car_id === car && m.user_id === user.id)?.role || null;
  async function loadMembers() {
    if (!user || !navigator.onLine) return false;
    try { const { data, error } = await sb.from('car_members').select('car_id,user_id,role,email,name'); if (error) throw error;
      members = data || []; ls.set(MK, members); purge();
      // з'явилось нове спільне авто (запрошення прийняли в іншому браузері) — його старі записи звичайна синхронізація не підтягне, тож тягнемо все заново
      const have = new Set(Object.values(cache.recs).filter(r => r.col === 'cars').map(r => r.id));
      if (members.some(m => m.user_id === user.id && !have.has(m.car_id))) { ls.del(SYNCK); await pull(); }
      emitAll(false); return true; } catch (e) { return false; }
  }
  // авто, до якого більше немає доступу (прибрали або вийшов) — прибираємо з пристрою
  function purge() {
    const mine = new Set(members.filter(m => m.user_id === user.id).map(m => m.car_id)); const pend = pendingKeys(); let n = 0;
    for (const r of Object.values(cache.recs)) { if (r.col !== 'cars' || mine.has(r.id) || r.owner === user.id || pend.has('cars/' + r.id)) continue;
      for (const [k, x] of Object.entries(cache.recs)) if (x.id === r.id && x.col === 'cars' || x.car_id === r.id) { delete cache.recs[k]; n++; } }
    if (n) saveCache();
  }
  const rpcErr = e => { const m = (e?.message || String(e)); const c = /invite_not_found/.test(m) ? 'not_found' : /invite_used/.test(m) ? 'used' : /invite_expired/.test(m) ? 'expired' : /not_admin/.test(m) ? 'not_admin' : /function .* does not exist|Could not find the function/i.test(m) ? 'no_sql' : 'error';
    const err = new Error(m); err.code = c; return err; };
  // посилання-запрошення ?join=… — запам'ятовуємо (людина може ще не бути в акаунті)
  { const m = location.search.match(/[?&]join=([\w-]{6,64})/); if (m) { ls.set(JK, m[1]); history.replaceState(null, '', location.pathname + location.hash); } }

  window.CarlogCloud = {
    ready,
    role, members: car => members.filter(m => m.car_id === car), loadMembers,
    // сповіщення
    async pushKey() { const { data, error } = await sb.rpc('push_key'); if (error) throw rpcErr(error); return data; },
    async pushSave(sub) { const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Nicosia';
      const { error } = await sb.from('push_subs').upsert({ endpoint: sub.endpoint, sub, tz }, { onConflict: 'endpoint' }); if (error) throw rpcErr(error); },
    async pushDel(endpoint) { await sb.from('push_subs').delete().eq('endpoint', endpoint); },
    async putAlerts(car, data) { if (!user || !navigator.onLine) return false;
      const { error } = await sb.from('car_alerts').upsert({ car_id: car, data, updated_at: new Date().toISOString() }, { onConflict: 'car_id' }); return !error; },
    pendingJoin: () => ls.get(JK, null), dropJoin: () => ls.del(JK), setJoin: code => ls.set(JK, code),
    async createInvite(car) { const { data, error } = await sb.rpc('create_invite', { car }); if (error) throw rpcErr(error);
      return location.origin + location.pathname + '?join=' + data; },
    async acceptInvite(code) { const { data, error } = await sb.rpc('accept_invite', { invite: code }); if (error) throw rpcErr(error);
      ls.del(JK); ls.del(SYNCK); await pull(); await loadMembers(); emitAll(false); return data; },
    async removeMember(car, uid) { const { error } = await sb.rpc('remove_member', { car, member: uid }); if (error) throw rpcErr(error); await loadMembers(); },
    async leaveCar(car) { const { error } = await sb.rpc('leave_car', { car }); if (error) throw rpcErr(error); await loadMembers(); }, status: () => status, onStatus(f) { listeners.add(f); return () => listeners.delete(f); },
    user: () => user,
    async signIn() {
      const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } } });
      if (error) throw error;
    },
    async signOut() {
      await sb.auth.signOut().catch(() => {});
      [CK, QK, UPK, UPQK, SYNCK, LKEY, MK].forEach(ls.del);
      try { await new Promise(ok => { const r = indexedDB.deleteDatabase('carlog'); r.onsuccess = r.onerror = r.onblocked = () => ok(); }); } catch (e) {}
      location.reload();
    },
    // після «Відновити з файлу» дані з файлу дольються в хмару
    afterImport() { if (user) { ls.del(migKey(user.id)); ls.del(CK); ls.del(SYNCK); } },
    flush, pull,
    async refresh() { const t = await pull(); if (t && t.size) [...t].forEach(c => emit(c)); return t; }
  };
})();
