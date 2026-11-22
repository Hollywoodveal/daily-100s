'use strict';
/* Daily 100s sync and push reminders. Loaded after app.js and uses its globals (DB, save, renderAll, toast).
 *
 * Sync: a random code (shown in Settings) identifies your data on the server. Enter the same code on
 * another device to link it. Changes merge, so logging on two phones never loses sets. Deletes are
 * remembered as "tombstones" so a deleted set doesn't come back from the other device.
 */

const SYNC_KEY = 'push100-sync';
const ALPH = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; /* Crockford base32: no I, L, O, U */

/* ---------- merge (pure; also used by tests) ---------- */
function itemTs(x) { return Number(x.ts) || (x.date ? new Date(x.date + 'T12:00:00').getTime() : 0); }
function mergeDB(a, b) {
  a = normalize(JSON.parse(JSON.stringify(a)));
  b = normalize(JSON.parse(JSON.stringify(b)));
  const resetAt = Math.max(a.resetAt || 0, b.resetAt || 0);
  const deleted = Object.assign({}, b.deleted);
  for (const [k, v] of Object.entries(a.deleted || {})) deleted[k] = Math.max(v, deleted[k] || 0);
  /* Same item on both sides: keep the most recently edited copy. */
  const editTs = (x) => Number(x.et) || Number(x.ts) || 0;
  const mergeList = (la, lb) => {
    const m = new Map();
    for (const x of lb.concat(la)) {
      if (!x || !x.id) continue;
      const cur = m.get(x.id);
      if (!cur || editTs(x) > editTs(cur)) m.set(x.id, x);
    }
    return [...m.values()].filter((x) => !deleted[x.id] && itemTs(x) >= resetAt);
  };
  const newer = (a.metaTs || 0) >= (b.metaTs || 0) ? a : b;
  const days = {};
  for (const k of new Set(Object.keys(a.days).concat(Object.keys(b.days)))) {
    const da = a.days[k], db = b.days[k];
    const pick = !da ? db : !db ? da : ((da.ts || 0) >= (db.ts || 0) ? da : db);
    if (pick && (pick.ts || 0) >= resetAt) days[k] = pick;
  }
  const out = {
    settings: newer.settings,
    challenge: newer.challenge,
    sets: mergeList(a.sets, b.sets).sort((x, y) => x.ts - y.ts),
    days,
    maxTests: mergeList(a.maxTests, b.maxTests),
    measures: mergeList(a.measures, b.measures),
    lastBackup: [a.lastBackup, b.lastBackup].filter(Boolean).sort().pop() || null,
    recapSeen: [a.recapSeen, b.recapSeen].filter(Boolean).sort().pop() || null,
    deleted,
    resetAt,
    metaTs: newer.metaTs || 0,
  };
  const dates = out.sets.map((s) => s.date).concat([newer.eraStart]).filter(Boolean).sort();
  out.eraStart = dates[0];
  return normalize(out);
}

const Sync = (() => {
  let cfg = loadCfg();
  let timer = null;
  let busy = false;
  let again = false;
  let lastError = '';
  let status = 'idle'; /* idle | busy | ok | offline | error */

  function loadCfg() {
    try { return JSON.parse(localStorage.getItem(SYNC_KEY)) || {}; } catch (e) { return {}; }
  }
  function saveCfg() { try { localStorage.setItem(SYNC_KEY, JSON.stringify(cfg)); } catch (e) { /* ignore */ } }

  function newCode() {
    const bytes = crypto.getRandomValues(new Uint8Array(24));
    let s = '';
    for (const b of bytes) s += ALPH[b & 31];
    return s.match(/.{4}/g).join('-');
  }
  function cleanCode(c) {
    return String(c || '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');
  }
  function prettyCode(c) { return cleanCode(c).match(/.{1,4}/g).join('-'); }
  async function idHash() {
    if (!cfg.code) return null;
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(cleanCode(cfg.code)));
    return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  async function api(method, body) {
    const res = await fetch('/api/sync', {
      method,
      headers: { authorization: 'Bearer ' + cleanCode(cfg.code), 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    if (res.status === 404 && method === 'GET') return null;
    if (!res.ok) throw new Error('Server said ' + res.status);
    return res.json();
  }

  async function syncNow(opts) {
    if (!cfg.code) return false;
    if (!navigator.onLine) { lastError = 'Offline. Will sync when you are back online.'; status = 'offline'; render(); return false; }
    if (busy) { again = true; return false; }
    busy = true;
    status = 'busy';
    render();
    try {
      const remote = await api('GET');
      const merged = remote ? mergeDB(DB, remote.data) : normalize(JSON.parse(JSON.stringify(DB)));
      const mergedStr = JSON.stringify(merged);
      if (mergedStr !== JSON.stringify(DB)) {
        DB = merged;
        saveLocalOnly();
        renderAll();
      }
      if (!remote || mergedStr !== JSON.stringify(normalize(remote.data))) await api('PUT', { data: merged });
      cfg.lastSync = Date.now();
      saveCfg();
      lastError = '';
      status = 'ok';
      if (opts && opts.toast) toast('Synced.');
      return true;
    } catch (e) {
      lastError = 'Sync failed: ' + e.message + '. Will retry.';
      status = navigator.onLine ? 'error' : 'offline';
      if (opts && opts.toast) toast('Sync failed. Check your connection.');
      return false;
    } finally {
      busy = false;
      render();
      if (again) { again = false; schedule(500); }
    }
  }
  function saveLocalOnly() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(DB)); } catch (e) { /* ignore */ }
  }
  function schedule(ms) {
    if (!cfg.code) return;
    clearTimeout(timer);
    timer = setTimeout(() => syncNow(), ms == null ? 2500 : ms);
  }

  async function enable() {
    cfg = { code: newCode(), lastSync: null };
    saveCfg();
    const ok = await syncNow();
    render();
    toast(ok ? 'Sync is on. Save your code somewhere safe.' : 'Sync code made. It will upload when the server is reachable.');
    Push.refresh();
  }
  async function join(code) {
    const c = cleanCode(code);
    if (c.length < 20) { toast('That code looks too short.'); return; }
    const prev = cfg;
    cfg = { code: prettyCode(c), lastSync: null };
    let remote;
    try { remote = await api('GET'); }
    catch (e) { cfg = prev; toast('Could not reach the server. Try again.'); return; }
    if (!remote) { cfg = prev; toast('No data found for that code. Check it and try again.'); return; }
    saveCfg();
    await syncNow();
    toast('Linked. Your data from both devices is merged.');
    Push.refresh();
  }
  async function disable() {
    const ok = await confirmSheet({
      title: 'Turn off sync on this device?',
      text: 'Your data stays here and online. You can link again later with the same code.',
      ok: 'Turn off',
    });
    if (!ok) return;
    cfg = {};
    saveCfg();
    render();
    Push.refresh();
    toast('Sync turned off on this device.');
  }

  function renderIndicator() {
    const el = document.getElementById('syncIndicator');
    if (!el) return;
    el.hidden = !cfg.code;
    if (!cfg.code) return;
    const st = status === 'idle' ? (cfg.lastSync ? 'ok' : 'busy') : status;
    el.className = 'sync-ind ' + st;
    const label = { ok: 'Synced', busy: 'Syncing', offline: 'Offline. Changes will sync later', error: 'Sync failed. Will retry' }[st];
    el.setAttribute('aria-label', label);
    el.title = label;
  }
  function render() {
    renderIndicator();
    const off = document.getElementById('syncOff');
    if (!off) return;
    const on = document.getElementById('syncOn');
    off.hidden = !!cfg.code;
    on.hidden = !cfg.code;
    if (cfg.code) {
      document.getElementById('syncCode').textContent = prettyCode(cfg.code);
      const when = cfg.lastSync ? new Date(cfg.lastSync).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'not yet';
      document.getElementById('syncStatus').textContent = lastError || ('Last synced: ' + when + '.');
    }
  }

  function wire() {
    document.getElementById('syncEnableBtn').addEventListener('click', enable);
    document.getElementById('syncJoinBtn').addEventListener('click', () => join(document.getElementById('syncJoinInput').value));
    document.getElementById('syncNowBtn').addEventListener('click', () => syncNow({ toast: true }));
    document.getElementById('syncOffBtn').addEventListener('click', disable);
    document.getElementById('syncCopyBtn').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(prettyCode(cfg.code)); toast('Code copied.'); }
      catch (e) { toast('Copy failed. Long-press the code to copy it.'); }
    });
    window.addEventListener('online', () => schedule(500));
    window.addEventListener('offline', () => { status = 'offline'; render(); });
    document.getElementById('syncIndicator').addEventListener('click', () => {
      showTab('settings');
      setTimeout(() => document.getElementById('syncCard').scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
      if (status !== 'busy') syncNow();
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) schedule(300); });
    render();
    schedule(800);
  }

  return { wire, schedule, syncNow, idHash, enabled: () => !!cfg.code, render };
})();

/* ---------- push reminders ---------- */
const PUSH_KEY = 'push100-push';
const Push = (() => {
  let state = (() => { try { return JSON.parse(localStorage.getItem(PUSH_KEY)) || {}; } catch (e) { return {}; } })();
  const saveState = () => { try { localStorage.setItem(PUSH_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ } };

  function supported() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; }
  function isIOS() { return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }

  function b64ToBytes(s) {
    const pad = '='.repeat((4 - (s.length % 4)) % 4);
    const raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
  }
  async function post(path, body) {
    const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error || ('Server said ' + res.status));
    return j;
  }
  function tz() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (e) { return 'UTC'; } }

  async function subscribeOnServer(sub) {
    await post('/api/push/subscribe', {
      sub: sub.toJSON ? sub.toJSON() : sub,
      time: DB.settings.reminder.time || '07:00',
      tz: tz(),
      syncId: await Sync.idHash(),
    });
  }

  async function enable() {
    if (!supported()) {
      toast(isIOS() ? 'Add the app to your Home Screen first, then turn this on from there.' : 'This browser does not support notifications.');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { toast('Notifications are blocked. Allow them in your phone settings.'); return; }
      const reg = await navigator.serviceWorker.ready;
      const { key } = await fetch('/api/push/key', { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error('server'); return r.json(); });
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
      await subscribeOnServer(sub);
      state = { on: true, endpoint: sub.endpoint };
      saveState();
      render();
      toast('Notifications on. You will get one at ' + (DB.settings.reminder.time || '07:00') + ' if you are not done.');
    } catch (e) {
      toast('Could not turn on notifications: ' + e.message);
    }
  }
  async function disable() {
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await post('/api/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
        await sub.unsubscribe();
      }
    } catch (e) { /* ignore */ }
    state = {};
    saveState();
    render();
    toast('Notifications off.');
  }
  async function test() {
    try {
      const r = await post('/api/push/test', { endpoint: state.endpoint });
      toast(r.ok ? 'Test sent. It should arrive in a few seconds.' : 'The push service refused it (' + r.status + '). Try turning notifications off and on.');
    } catch (e) { toast('Test failed: ' + e.message); }
  }
  /* Re-send time, time zone and sync link whenever they change. */
  async function refresh() {
    if (!state.on || !supported()) return;
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (!sub) { state = {}; saveState(); render(); return; }
      await subscribeOnServer(sub);
    } catch (e) { /* will retry next time */ }
  }

  function render() {
    const status = document.getElementById('pushStatus');
    if (!status) return;
    const onBtn = document.getElementById('pushOnBtn');
    const row = document.getElementById('pushOnRow');
    onBtn.hidden = !!state.on;
    row.hidden = !state.on;
    let msg;
    if (state.on) {
      msg = 'Notifications are on for ' + (DB.settings.reminder.time || '07:00') + ' each day.';
      msg += Sync.enabled() ? ' Because sync is on, days you already finished are skipped.' : ' Turn on sync so it can skip days you already finished.';
    } else if (!supported()) {
      msg = isIOS() ? 'On iPhone, add this app to your Home Screen (Share → Add to Home Screen) and open it from there to turn on notifications.' : 'This browser does not support notifications.';
    } else {
      msg = 'Get a real notification at your reminder time, even with the app closed.';
    }
    status.textContent = msg;
  }

  function wire() {
    document.getElementById('pushOnBtn').addEventListener('click', enable);
    document.getElementById('pushOffBtn').addEventListener('click', disable);
    document.getElementById('pushTestBtn').addEventListener('click', test);
    render();
    refresh();
  }
  return { wire, refresh, render };
})();

Sync.wire();
Push.wire();
