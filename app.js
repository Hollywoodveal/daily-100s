'use strict';
/* Daily 100s. Offline-first, all data in localStorage. No accounts, no network. */

const STORE_KEY = 'push100-data-v1';
const ERA_START = '2026-11-07';

const CORE = [
  { id: 'pushups', name: 'Push-ups', color: '#3ddc97',
    vars: [{ id: 'pushups', name: 'Standard' }, { id: 'wide', name: 'Wide' }, { id: 'diamond', name: 'Diamond' }] },
  { id: 'squats', name: 'Squats', color: '#5aa9ff',
    vars: [{ id: 'squats', name: 'Standard' }, { id: 'jump', name: 'Jump squats' }] },
  { id: 'crunches', name: 'Crunches', color: '#ffb547',
    vars: [{ id: 'crunches', name: 'Standard' }] },
];
const PARENT = { pushups: 'pushups', wide: 'pushups', diamond: 'pushups', squats: 'squats', jump: 'squats', crunches: 'crunches' };
const EX_NAME = { pushups: 'Push-ups', wide: 'Wide push-ups', diamond: 'Diamond push-ups', squats: 'Squats', jump: 'Jump squats', crunches: 'Crunches' };

const BADGES = [
  { id: 'first-set', name: 'First set', desc: 'Log your first set' },
  { id: 'first-100', name: 'First 100 day', desc: 'Hit the daily goal on all three in one day' },
  { id: 'streak-7', name: '7-day streak', desc: 'Seven days in a row at goal' },
  { id: 'streak-30', name: '30-day streak', desc: 'Thirty days in a row at goal' },
  { id: 'reps-1000', name: '1,000 reps', desc: '1,000 total reps logged' },
  { id: 'reps-5000', name: '5,000 reps', desc: '5,000 total reps logged' },
  { id: 'reps-10000', name: '10,000 reps', desc: '10,000 total reps logged' },
  { id: 'set-50', name: '50 in one set', desc: 'Log a single set of 50 or more reps' },
  { id: 'challenge-30', name: 'Challenge done', desc: 'Finish all 30 days of a challenge' },
];

/* ---------- storage ---------- */
/* A fresh, empty data set. Used on first run and after "Reset all". */
function emptyDB() {
  return normalize({
    settings: {
      dailyGoal: 100,
      weeklyGoals: { pushups: 700, squats: 700, crunches: 700 },
      reminder: { on: false, time: '07:00' },
    },
    sets: [],
    days: {},
    challenge: null,
    maxTests: [],
    measures: [],
    eraStart: todayKey(),
    lastBackup: null,
    recapSeen: null,
    deleted: {},
    resetAt: 0,
    metaTs: 0,
  });
}
/* Fill in any missing fields so older or imported data always has the full shape. */
function normalize(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('not a backup');
  d.settings = d.settings || {};
  d.settings.dailyGoal = d.settings.dailyGoal || 100;
  d.settings.weeklyGoals = d.settings.weeklyGoals || { pushups: 700, squats: 700, crunches: 700 };
  d.settings.reminder = d.settings.reminder || { on: false, time: '07:00' };
  if (!['auto', 'dark', 'light'].includes(d.settings.theme)) d.settings.theme = 'auto';
  if (typeof d.settings.autoRest !== 'boolean') d.settings.autoRest = true;
  if (typeof d.settings.sound !== 'boolean') d.settings.sound = true;
  if (typeof d.settings.haptics !== 'boolean') d.settings.haptics = true;
  d.sets = Array.isArray(d.sets) ? d.sets.filter((s) => s && s.date && s.ex && Number(s.reps) > 0) : [];
  d.sets.forEach((s) => { s.reps = Math.floor(Number(s.reps)); s.ts = Number(s.ts) || new Date(s.date + 'T12:00:00').getTime(); });
  d.days = d.days && typeof d.days === 'object' ? d.days : {};
  d.challenge = d.challenge || null;
  d.maxTests = Array.isArray(d.maxTests) ? d.maxTests : [];
  d.measures = Array.isArray(d.measures) ? d.measures : [];
  if (!d.eraStart) {
    const dates = d.sets.map((s) => s.date).sort();
    d.eraStart = dates[0] || ERA_START;
  }
  d.lastBackup = d.lastBackup || null;
  d.recapSeen = d.recapSeen || null;
  d.deleted = d.deleted && typeof d.deleted === 'object' ? d.deleted : {};
  d.resetAt = Number(d.resetAt) || 0;
  d.metaTs = Number(d.metaTs) || 0;
  return d;
}
function load() {
  let raw = null;
  try { raw = localStorage.getItem(STORE_KEY); } catch (e) { /* storage blocked */ }
  if (raw) {
    try { return normalize(JSON.parse(raw)); }
    catch (e) {
      /* Corrupted. Keep a copy instead of silently overwriting it, so it can be recovered. */
      try { localStorage.setItem(STORE_KEY + '-corrupt-' + Date.now(), raw); } catch (e2) { /* ignore */ }
    }
  }
  const d = emptyDB();
  try { localStorage.setItem(STORE_KEY, JSON.stringify(d)); } catch (e) { /* ignore */ }
  return d;
}
let storageWarned = false;
/* Mark settings/challenge as changed now, so sync knows which device's copy is newer. */
function touchMeta() { DB.metaTs = Date.now(); }
function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(DB));
    if (typeof Sync !== 'undefined') Sync.schedule();
  } catch (e) {
    if (!storageWarned) { storageWarned = true; setTimeout(() => toast('Could not save. Storage may be full or blocked. Export a backup now.'), 0); }
  }
}
let DB = load();

/* ---------- dates ---------- */
function keyOf(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function todayKey() { return keyOf(new Date()); }
function parseKey(k) { const p = k.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
function fmtDate(k) {
  return parseKey(k).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' });
}
function fmtShort(k) {
  return parseKey(k).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
function mondayOf(d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dow = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - dow);
  return x;
}
function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function uid() { return 's' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36); }
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* ---------- totals ---------- */
function dayTotals(dateKey) {
  const t = { pushups: 0, squats: 0, crunches: 0, total: 0 };
  for (const s of DB.sets) {
    if (s.date !== dateKey) continue;
    const p = PARENT[s.ex] || s.ex;
    if (t[p] != null) { t[p] += s.reps; t.total += s.reps; }
  }
  return t;
}
function setsFor(dateKey) {
  return DB.sets.filter((s) => s.date === dateKey).sort((a, b) => a.ts - b.ts);
}
function totalReps() { return DB.sets.reduce((a, s) => a + s.reps, 0); }
function dayComplete(dateKey) {
  const g = DB.settings.dailyGoal;
  const t = dayTotals(dateKey);
  return t.pushups >= g && t.squats >= g && t.crunches >= g;
}
function dayInfo(dateKey) { return DB.days[dateKey] || {}; }

function streakNow() {
  let streak = 0;
  let d = new Date();
  if (!dayComplete(todayKey()) && !dayInfo(todayKey()).rest && !dayInfo(todayKey()).freeze) {
    d = addDays(d, -1);
  }
  for (let i = 0; i < 370; i++) {
    const k = keyOf(d);
    const info = dayInfo(k);
    if (dayComplete(k)) { streak++; }
    else if (info.rest || info.freeze) { /* neutral, streak holds */ }
    else { break; }
    d = addDays(d, -1);
  }
  return streak;
}
/* Earliest day worth scanning: the tracking start, or an earlier logged set (imported or synced). */
function historyStart() {
  let k = DB.eraStart;
  for (const s of DB.sets) if (s.date < k) k = s.date;
  return parseKey(k);
}
function bestStreak() {
  let best = 0, run = 0;
  const start = historyStart();
  const end = new Date();
  for (let d = new Date(start); d <= end; d = addDays(d, 1)) {
    const k = keyOf(d);
    const info = dayInfo(k);
    if (dayComplete(k)) { run++; if (run > best) best = run; }
    else if (info.rest || info.freeze) { /* neutral */ }
    else { run = 0; }
  }
  return best;
}
function first100Day() {
  const start = historyStart();
  const end = new Date();
  for (let d = new Date(start); d <= end; d = addDays(d, 1)) {
    const k = keyOf(d);
    if (dayComplete(k)) return k;
  }
  return null;
}
function bestDay() {
  let best = null;
  const seen = {};
  for (const s of DB.sets) seen[s.date] = true;
  for (const k of Object.keys(seen)) {
    const t = dayTotals(k).total;
    if (!best || t > best.total) best = { date: k, total: t };
  }
  return best;
}
/* "Log all done" fills are bookkeeping, not real sets, so they never count as a personal record. */
function biggestSet() {
  let best = null;
  for (const s of DB.sets) {
    if (s.fill) continue;
    if (!best || s.reps > best.reps) best = s;
  }
  return best;
}
function levelInfo() {
  const total = totalReps();
  const level = Math.floor(total / 500) + 1;
  const into = total % 500;
  return { level: level, total: total, into: into, next: 500 - into };
}
function earnedBadges() {
  const out = new Set();
  const total = totalReps();
  const st = streakNow();
  const bs = Math.max(st, bestStreak());
  if (DB.sets.length > 0) out.add('first-set');
  if (first100Day()) out.add('first-100');
  if (bs >= 7) out.add('streak-7');
  if (bs >= 30) out.add('streak-30');
  if (total >= 1000) out.add('reps-1000');
  if (total >= 5000) out.add('reps-5000');
  if (total >= 10000) out.add('reps-10000');
  const big = biggestSet();
  if (big && big.reps >= 50) out.add('set-50');
  if (DB.challenge && DB.challenge.done && DB.challenge.hits >= 30) out.add('challenge-30');
  return out;
}

/* ---------- challenge ---------- */
function challengeDay() {
  if (!DB.challenge || !DB.challenge.active) return null;
  const start = parseKey(DB.challenge.start);
  const today = new Date();
  /* Math.round absorbs the 1-hour daylight-saving shift between two local midnights. */
  const day = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()) - start) / 86400000) + 1;
  return day;
}
function challengeTarget(day) { return DB.challenge.base + 2 * (day - 1); }
function challengeDayHit(day) {
  const k = keyOf(addDays(parseKey(DB.challenge.start), day - 1));
  const target = challengeTarget(day);
  const t = dayTotals(k);
  return t.pushups >= target && t.squats >= target && t.crunches >= target;
}
/* Days hit so far, counting only days that have already started. */
function challengeHits(uptoDay) {
  let n = 0;
  for (let d = 1; d <= Math.min(uptoDay, 30); d++) if (challengeDayHit(d)) n++;
  return n;
}
/* Called on every render: closes a challenge once day 30 has passed and records how it went. */
function settleChallenge() {
  const cd = challengeDay();
  if (cd && cd > 30) {
    DB.challenge.hits = challengeHits(30);
    DB.challenge.active = false;
    DB.challenge.done = true;
    touchMeta();
    save();
  }
}

/* ---------- toast / undo ---------- */
let toastTimer = null;
let lastDeleted = null;
function toast(msg, undoFn) {
  const el = document.getElementById('toast');
  el.innerHTML = '';
  el.appendChild(document.createTextNode(msg));
  if (undoFn) {
    const b = document.createElement('button');
    b.textContent = 'Undo';
    b.onclick = () => { undoFn(); el.classList.remove('show'); renderAll(); };
    el.appendChild(b);
  }
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 5000);
}

/* ---------- actions ---------- */
function snapshot() { return { totals: dayTotals(todayKey()), complete: dayComplete(todayKey()), badges: earnedBadges(), level: levelInfo().level }; }
function addSet(ex, reps, dateKey) {
  reps = Math.floor(Number(reps));
  if (!reps || reps < 1 || reps > 1000) { toast('Enter reps between 1 and 1000.'); return false; }
  const before = snapshot();
  const set = { id: uid(), date: dateKey || todayKey(), ex: ex, reps: reps, ts: Date.now() };
  DB.sets.push(set);
  save();
  renderAll();
  FX.haptic('light');
  const celebrated = celebrate(before);
  if (!celebrated) {
    toast('Logged ' + reps + ' ' + (EX_NAME[ex] || ex).toLowerCase() + '.', () => removeSet(set.id));
  }
  if (DB.settings.autoRest && !dayComplete(todayKey())) restartTimer();
  return true;
}
/* Delete without the toast; used by Undo. Leaves a tombstone so sync removes it everywhere. */
function removeSet(id) {
  const idx = DB.sets.findIndex((s) => s.id === id);
  if (idx < 0) return null;
  const s = DB.sets.splice(idx, 1)[0];
  DB.deleted[id] = Date.now();
  save();
  return s;
}
function restoreSet(s) {
  delete DB.deleted[s.id];
  DB.sets.push(s);
  save();
}
function deleteSet(id) {
  const s = removeSet(id);
  if (!s) return;
  lastDeleted = s;
  renderAll();
  toast('Set deleted.', () => {
    if (lastDeleted) { restoreSet(lastDeleted); lastDeleted = null; }
  });
}
function undoLastSet() {
  const sets = setsFor(todayKey());
  if (!sets.length) { toast('Nothing to undo today.'); return; }
  const last = sets[sets.length - 1];
  const s = removeSet(last.id);
  renderAll();
  FX.haptic('light');
  toast('Removed ' + s.reps + ' ' + (EX_NAME[s.ex] || s.ex).toLowerCase() + '.', () => restoreSet(s));
}

/* ---------- celebrations ---------- */
function popRing(id) {
  const el = document.querySelector('.ring[data-ex="' + id + '"]');
  if (!el) return;
  el.classList.remove('pop');
  void el.offsetWidth; /* restart the animation */
  el.classList.add('pop');
}
/* Compares before/after a change and celebrates anything newly reached. Returns true if it showed something. */
function celebrate(before) {
  const g = DB.settings.dailyGoal;
  const now = snapshot();
  let shown = false;
  const closed = CORE.filter((c) => before.totals[c.id] < g && now.totals[c.id] >= g);
  closed.forEach((c) => popRing(c.id));
  const newBadges = BADGES.filter((b) => now.badges.has(b.id) && !before.badges.has(b.id));
  if (!before.complete && now.complete) {
    FX.confetti({ count: 180 });
    FX.play('win');
    FX.haptic('success');
    const st = streakNow();
    toast('All three done! ' + (st > 1 ? st + '-day streak.' : 'Streak started.'));
    stopTimer();
    shown = true;
  } else if (closed.length) {
    FX.confetti({ count: 50, spread: 0.6, originY: 0.45 });
    FX.play('ring');
    FX.haptic('success');
    toast(closed.map((c) => c.name).join(' and ') + ' ring closed!');
    shown = true;
  }
  if (newBadges.length) {
    setTimeout(() => {
      FX.confetti({ count: 90, spread: 0.8, originY: 0.2 });
      FX.play('win');
      toast('Badge unlocked: ' + newBadges.map((b) => b.name).join(', ') + '.');
    }, shown ? 2200 : 0);
    shown = true;
  } else if (now.level > before.level) {
    setTimeout(() => toast('Level ' + now.level + ' reached!'), shown ? 2200 : 0);
    shown = true;
  }
  return shown;
}
function logAllDone() {
  const before = snapshot();
  const g = DB.settings.dailyGoal;
  const t = dayTotals(todayKey());
  let added = 0;
  for (const c of CORE) {
    const left = g - t[c.id];
    if (left > 0) {
      DB.sets.push({ id: uid(), date: todayKey(), ex: c.id, reps: left, ts: Date.now(), fill: true });
      added += left;
    }
  }
  if (added === 0) { toast('Already at goal on all three.'); return; }
  save();
  renderAll();
  if (!celebrate(before)) toast('Logged ' + added + ' reps to finish the day.');
}

/* ---------- today view ---------- */
/* Concentric activity rings. Built once, then updated in place so progress animates smoothly. */
const BIG = { size: 240, stroke: 22, gap: 6 };
function bigRadius(i) { return BIG.size / 2 - BIG.stroke / 2 - 4 - i * (BIG.stroke + BIG.gap); }
function renderRings(t, g) {
  const wrap = document.getElementById('rings');
  if (!wrap.querySelector('svg')) {
    let svg = '<svg viewBox="0 0 ' + BIG.size + ' ' + BIG.size + '" role="img" aria-label="Today\'s progress rings">';
    CORE.forEach((c, i) => {
      const r = bigRadius(i), C = 2 * Math.PI * r;
      svg += '<g class="ring" data-ex="' + c.id + '" style="--c:' + c.color + '">' +
        '<circle class="ring-track" cx="120" cy="120" r="' + r + '"></circle>' +
        '<circle class="ring-fg" cx="120" cy="120" r="' + r + '" stroke-dasharray="' + C.toFixed(2) + '" stroke-dashoffset="' + C.toFixed(2) + '"></circle></g>';
    });
    svg += '</svg>';
    wrap.innerHTML = '<div class="rings-art">' + svg + '<div class="rings-center"><b id="ringsTotal">0</b><span id="ringsOf"></span></div></div>' +
      '<ul class="ring-legend">' + CORE.map((c) => '<li data-ex="' + c.id + '"><i class="dot" style="background:' + c.color + '"></i><span>' + c.name + '</span><b></b></li>').join('') + '</ul>';
  }
  let sum = 0;
  CORE.forEach((c, i) => {
    const done = t[c.id];
    sum += Math.min(done, g);
    const r = bigRadius(i), C = 2 * Math.PI * r;
    const pct = Math.min(done / g, 1);
    const grp = wrap.querySelector('.ring[data-ex="' + c.id + '"]');
    /* Leave a hairline so an empty ring still shows where it starts. */
    requestAnimationFrame(() => grp.querySelector('.ring-fg').setAttribute('stroke-dashoffset', (C * (1 - pct)).toFixed(2)));
    grp.classList.toggle('done', done >= g);
    grp.classList.toggle('empty', done === 0);
    const li = wrap.querySelector('li[data-ex="' + c.id + '"]');
    li.querySelector('b').innerHTML = done + '<small>/' + g + '</small>';
    li.classList.toggle('done', done >= g);
  });
  document.getElementById('ringsTotal').textContent = t.total;
  document.getElementById('ringsOf').textContent = 'of ' + g * 3 + ' reps';
}
function renderToday() {
  const tk = todayKey();
  const t = dayTotals(tk);
  const g = DB.settings.dailyGoal;
  document.getElementById('todayDate').textContent = parseKey(tk).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const st = streakNow();
  const lv = levelInfo();
  const complete = dayComplete(tk);
  const left = Math.max(0, g - t.pushups) + Math.max(0, g - t.squats) + Math.max(0, g - t.crunches);
  document.getElementById('todayHeadline').textContent = complete ? 'All three done.' : t.total ? left + ' reps to go' : 'Ready when you are';
  document.getElementById('todaySub').textContent = complete
    ? 'Every ring is closed. See you tomorrow.'
    : g + ' push-ups, ' + g + ' squats and ' + g + ' crunches.';
  document.getElementById('statStreak').textContent = st;
  document.getElementById('statLevel').textContent = lv.level;
  document.getElementById('statTotal').textContent = lv.total.toLocaleString();
  document.getElementById('statBest').textContent = Math.max(st, bestStreak());
  document.getElementById('streakNum').textContent = st;
  renderFlame(st, complete || !!dayInfo(tk).rest || !!dayInfo(tk).freeze);

  const info = dayInfo(tk);
  const eb = document.getElementById('easeOffBanner');
  if (info.recovery && info.recovery.soreness >= 4) {
    eb.hidden = false;
    document.getElementById('easeOffText').textContent = 'Soreness is ' + info.recovery.soreness + ' of 5 today.';
  } else {
    eb.hidden = true;
  }

  renderReminder();
  renderChallengeBanner();
  renderTodayBody();
}
/* Only touches the banner, so it can run every minute without wiping half-typed reps. */
function renderReminder() {
  const tk = todayKey();
  const t = dayTotals(tk);
  const g = DB.settings.dailyGoal;
  const complete = dayComplete(tk);
  const rb = document.getElementById('reminderBanner');
  const rem = DB.settings.reminder;
  if (rem.on && !complete) {
    const now = new Date();
    const hhmm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    if (hhmm >= rem.time) {
      const left = Math.max(0, g - t.pushups) + Math.max(0, g - t.squats) + Math.max(0, g - t.crunches);
      rb.hidden = false;
      document.getElementById('reminderText').textContent = 'Your daily reminder is set for ' + rem.time + '. You still have ' + left + ' reps to go today.';
    } else {
      rb.hidden = true;
    }
  } else {
    rb.hidden = true;
  }
}
function renderChallengeBanner() {
  const t = dayTotals(todayKey());
  const cb = document.getElementById('challengeBanner');
  settleChallenge();
  const cd = challengeDay();
  if (cd && cd >= 1 && cd <= 30) {
    const target = challengeTarget(cd);
    const doneCount = (t.pushups >= target ? 1 : 0) + (t.squats >= target ? 1 : 0) + (t.crunches >= target ? 1 : 0);
    cb.hidden = false;
    document.getElementById('challengeBannerText').textContent =
      'Challenge day ' + cd + ' of 30. Target today is ' + target + ' reps per exercise. You are at ' + doneCount + ' of 3. ' +
      'Days hit so far: ' + challengeHits(cd) + '.';
    document.getElementById('challengeBannerFill').style.width = Math.round((cd / 30) * 100) + '%';
  } else {
    cb.hidden = true;
  }
}
function renderTodayBody() {
  const tk = todayKey();
  const t = dayTotals(tk);
  const g = DB.settings.dailyGoal;
  const info = dayInfo(tk);
  renderRings(t, g);

  const wrap = document.getElementById('exerciseCards');
  wrap.innerHTML = '';
  for (const c of CORE) {
    const done = t[c.id];
    const pct = Math.min(done / g, 1);
    const card = document.createElement('div');
    card.className = 'ex';
    card.innerHTML =
      '<div class="ex-head"><b><i class="dot" style="background:' + c.color + '"></i>' + c.name + '</b><span class="count"><b>' + done + '</b> / ' + g + '</span></div>' +
      '<div class="bar"><div class="bar-fill" style="width:' + Math.round(pct * 100) + '%;' + (c.color ? 'background:' + c.color : '') + '"></div></div>' +
      '<div class="quick-row">' +
      '<button class="btn" data-quick="5">+5</button>' +
      '<button class="btn" data-quick="10">+10</button>' +
      '<button class="btn" data-quick="25">+25</button>' +
      '<button class="btn counter-btn" title="Rep counter">Count</button>' +
      '</div>' +
      '<div class="log-row">' +
      '<select class="var-sel">' + c.vars.map((v) => '<option value="' + v.id + '">' + v.name + '</option>').join('') + '</select>' +
      '<div class="field"><input class="reps-input" type="number" inputmode="numeric" min="1" max="1000" placeholder="Reps"></div>' +
      '<button class="btn primary log-btn">Log set</button>' +
      '</div>' +
      '';
    card.querySelectorAll('[data-quick]').forEach((b) => {
      b.addEventListener('click', () => { addSet(c.id, Number(b.getAttribute('data-quick'))); });
    });
    card.querySelector('.counter-btn').addEventListener('click', () => openCounter(c, card.querySelector('.var-sel').value));
    card.querySelector('.log-btn').addEventListener('click', () => {
      const ex = card.querySelector('.var-sel').value;
      const input = card.querySelector('.reps-input');
      if (addSet(ex, input.value)) input.value = '';
    });
    card.querySelector('.reps-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const ex = card.querySelector('.var-sel').value;
        if (addSet(ex, e.target.value)) e.target.value = '';
      }
    });
    wrap.appendChild(card);
  }

  const sets = setsFor(tk);
  const list = document.getElementById('todaySets');
  list.innerHTML = '';
  document.getElementById('todaySetsEmpty').style.display = sets.length ? 'none' : 'block';
  document.getElementById('undoLast').hidden = !sets.length;
  for (const s of sets) {
    const row = document.createElement('div');
    row.className = 'item';
    row.innerHTML = '<span><span class="tag">' + esc(EX_NAME[s.ex] || s.ex) + '</span>' + s.reps + ' reps' +
      (s.fill ? ' <span class="muted small">(log all done)</span>' : '') +
      ' <span class="muted small">' + new Date(s.ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) + '</span></span>';
    const del = document.createElement('button');
    del.className = 'del';
    del.textContent = 'Delete';
    del.addEventListener('click', () => deleteSet(s.id));
    row.appendChild(del);
    list.appendChild(row);
  }

  const rec = info.recovery || {};
  document.getElementById('soreInput').value = rec.soreness || '';
  document.getElementById('fatigueInput').value = rec.fatigue || '';
  document.getElementById('recNoteInput').value = rec.note || '';
  const restBtn = document.getElementById('restToggle');
  restBtn.textContent = info.rest ? 'Today is a rest day (tap to undo)' : 'Mark today a rest day';
  restBtn.classList.toggle('on', !!info.rest);
  const frzBtn = document.getElementById('freezeToggle');
  frzBtn.textContent = info.freeze ? 'Streak freeze used today (tap to undo)' : 'Use streak freeze today';
  frzBtn.classList.toggle('on', !!info.freeze);
}

/* ---------- history view ---------- */
let calCursor = (() => { const n = new Date(); return { y: n.getFullYear(), m: n.getMonth() }; })();
let selectedDay = todayKey();
function renderHistory() {
  const { y, m } = calCursor;
  const title = new Date(y, m, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  document.getElementById('calTitle').textContent = title;
  document.getElementById('trackingSince').textContent = 'Tracking since ' + fmtShort(DB.eraStart) + ', ' + parseKey(DB.eraStart).getFullYear() + '.';
  const grid = document.getElementById('calGrid');
  grid.innerHTML = '';
  ['S', 'M', 'T', 'W', 'T', 'F', 'S'].forEach((d) => {
    const el = document.createElement('div');
    el.className = 'cal-dow';
    el.textContent = d;
    grid.appendChild(el);
  });
  const first = new Date(y, m, 1).getDay();
  const daysIn = new Date(y, m + 1, 0).getDate();
  for (let i = 0; i < first; i++) {
    const b = document.createElement('div');
    b.className = 'cal-day blank';
    grid.appendChild(b);
  }
  for (let d = 1; d <= daysIn; d++) {
    const k = keyOf(new Date(y, m, d));
    const t = dayTotals(k);
    const info = dayInfo(k);
    const cell = document.createElement('div');
    cell.className = 'cal-day' + (dayComplete(k) ? ' hit' : '') + (info.rest ? ' rest' : '') + (k === todayKey() ? ' today' : '') + (k === selectedDay ? ' sel' : '');
    cell.innerHTML = '<span>' + d + '</span><span class="tot">' + (t.total ? t.total : '') + '</span>';
    cell.addEventListener('click', () => { selectedDay = k; renderHistory(); });
    grid.appendChild(cell);
  }
  renderHeatmap();
  renderDayDetail();
  renderWeekChart();
  renderMonthChart();
}
function renderDayDetail() {
  const box = document.getElementById('dayDetail');
  const k = selectedDay;
  const t = dayTotals(k);
  const sets = setsFor(k);
  const info = dayInfo(k);
  box.hidden = false;
  document.getElementById('dayDetailTitle').textContent = fmtDate(k);
  const body = document.getElementById('dayDetailBody');
  let html = '<p class="muted small">Push-ups ' + t.pushups + ' · Squats ' + t.squats + ' · Crunches ' + t.crunches + ' · Total ' + t.total + '</p>';
  if (info.rest) html += '<p class="muted small">Rest day.</p>';
  if (info.freeze) html += '<p class="muted small">Streak freeze used.</p>';
  if (info.recovery) {
    html += '<p class="muted small">Recovery: soreness ' + (info.recovery.soreness || '-') + '/5, fatigue ' + (info.recovery.fatigue || '-') + '/5.' + (info.recovery.note ? ' ' + esc(info.recovery.note) : '') + '</p>';
  }
  if (!sets.length && !info.rest && !info.freeze) html += '<p class="muted small">No sets logged this day.</p>';
  body.innerHTML = html;
  const list = document.createElement('div');
  list.className = 'list';
  for (const s of sets) {
    const row = document.createElement('div');
    row.className = 'item';
    row.innerHTML = '<span><span class="tag">' + esc(EX_NAME[s.ex] || s.ex) + '</span>' + s.reps + ' reps</span>';
    const del = document.createElement('button');
    del.className = 'del';
    del.textContent = 'Delete';
    del.addEventListener('click', () => deleteSet(s.id));
    row.appendChild(del);
    list.appendChild(row);
  }
  body.appendChild(list);
  const row = document.createElement('div');
  row.className = 'btn-row';
  const restB = document.createElement('button');
  restB.className = 'btn' + (info.rest ? ' on' : '');
  restB.textContent = info.rest ? 'Rest day (tap to undo)' : 'Mark rest day';
  restB.addEventListener('click', () => toggleDayFlag(k, 'rest'));
  const frzB = document.createElement('button');
  frzB.className = 'btn' + (info.freeze ? ' on' : '');
  frzB.textContent = info.freeze ? 'Freeze used (tap to undo)' : 'Use streak freeze';
  frzB.addEventListener('click', () => toggleDayFlag(k, 'freeze'));
  row.appendChild(restB);
  row.appendChild(frzB);
  body.appendChild(row);
}
function weekKeyOf(d) { return keyOf(mondayOf(d)); }
function toggleDayFlag(dateKey, flag) {
  const info = DB.days[dateKey] || {};
  const turningOn = !info[flag];
  if (flag === 'freeze' && turningOn) {
    const wk = weekKeyOf(parseKey(dateKey));
    let count = 0;
    for (let i = 0; i < 7; i++) {
      const k = keyOf(addDays(parseKey(wk), i));
      if (DB.days[k] && DB.days[k].freeze) count++;
    }
    if (count >= 1) { toast('Only one freeze per Mon-Sun week.'); return; }
  }
  info[flag] = turningOn;
  info.ts = Date.now();
  DB.days[dateKey] = info;
  save();
  renderAll();
}
function barChart(el, items) {
  const max = Math.max.apply(null, items.map((i) => i.value).concat([1]));
  el.innerHTML = items.map((i) =>
    '<div class="bcol"><span class="bval">' + i.value + '</span>' +
    '<div class="bbar" style="height:' + Math.max(3, Math.round((i.value / max) * 80)) + 'px"></div>' +
    '<span class="blab">' + i.label + '</span></div>'
  ).join('');
}
function renderWeekChart() {
  const items = [];
  const thisMon = mondayOf(new Date());
  for (let w = 3; w >= 0; w--) {
    const mon = addDays(thisMon, -7 * w);
    let total = 0;
    for (let i = 0; i < 7; i++) total += dayTotals(keyOf(addDays(mon, i))).total;
    items.push({ label: fmtShort(keyOf(mon)), value: total });
  }
  barChart(document.getElementById('weekChart'), items);
}
function renderMonthChart() {
  const items = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const label = d.toLocaleDateString(undefined, { month: 'short' });
    const daysIn = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    let total = 0;
    for (let day = 1; day <= daysIn; day++) total += dayTotals(keyOf(new Date(d.getFullYear(), d.getMonth(), day))).total;
    items.push({ label: label, value: total });
  }
  barChart(document.getElementById('monthChart'), items);
}

/* ---------- records view ---------- */
function renderRecords() {
  const cd = challengeDay();
  const setup = document.getElementById('challengeSetup');
  const active = document.getElementById('challengeActive');
  if (DB.challenge && DB.challenge.active && cd && cd <= 30) {
    setup.hidden = true;
    active.hidden = false;
    const target = challengeTarget(cd);
    const t = dayTotals(todayKey());
    const doneCount = (t.pushups >= target ? 1 : 0) + (t.squats >= target ? 1 : 0) + (t.crunches >= target ? 1 : 0);
    document.getElementById('challengeActiveText').textContent =
      'Day ' + cd + ' of 30, started ' + fmtShort(DB.challenge.start) + '. Target today is ' + target + ' reps per exercise. You are at ' + doneCount + ' of 3. ' +
      'Days hit so far: ' + challengeHits(cd) + ' of ' + cd + '.';
    document.getElementById('challengeActiveFill').style.width = Math.round((cd / 30) * 100) + '%';
    document.getElementById('challengeStop').textContent = 'Stop challenge';
  } else if (DB.challenge && DB.challenge.done) {
    setup.hidden = true;
    active.hidden = false;
    if (DB.challenge.hits == null) { DB.challenge.hits = challengeHits(30); save(); }
    const hits = DB.challenge.hits;
    document.getElementById('challengeActiveText').textContent = hits >= 30
      ? 'Challenge complete. You hit the target all 30 days.'
      : 'Challenge over. You hit the target on ' + hits + ' of 30 days. The badge needs all 30.';
    document.getElementById('challengeActiveFill').style.width = Math.round((hits / 30) * 100) + '%';
    document.getElementById('challengeStop').textContent = 'Set up a new challenge';
  } else {
    setup.hidden = false;
    active.hidden = true;
  }

  const pr = document.getElementById('prList');
  const big = biggestSet();
  const bd = bestDay();
  const f100 = first100Day();
  const rows = [];
  rows.push(['Biggest single set', big ? big.reps + ' reps, ' + EX_NAME[big.ex] + ', ' + fmtShort(big.date) : 'Not yet']);
  rows.push(['Best day', bd ? bd.total + ' reps, ' + fmtShort(bd.date) : 'Not yet']);
  const g = DB.settings.dailyGoal;
  rows.push(['First goal day', f100 ? fmtShort(f100) : 'Not yet. No day has hit ' + g + ' on all three.']);
  pr.innerHTML = rows.map((r) => '<div class="item"><span><b>' + r[0] + '</b></span><span>' + r[1] + '</span></div>').join('');

  const earned = earnedBadges();
  const grid = document.getElementById('badgeGrid');
  grid.innerHTML = BADGES.map((b) =>
    '<div class="badge' + (earned.has(b.id) ? ' earned' : '') + '"><b>' + b.name + '</b>' + b.desc + '</div>'
  ).join('');
  const lv = levelInfo();
  document.getElementById('levelText').textContent =
    'Level ' + lv.level + '. ' + lv.into + ' of 500 reps toward level ' + (lv.level + 1) + ' (' + lv.next + ' to go).';

  const ml = document.getElementById('maxList');
  ml.innerHTML = '';
  const sorted = DB.maxTests.slice().sort((a, b) => b.date.localeCompare(a.date));
  if (!sorted.length) {
    const p = document.createElement('p');
    p.className = 'empty';
    p.textContent = 'No max-rep tests yet.';
    ml.appendChild(p);
  }
  for (const m of sorted) {
    const row = document.createElement('div');
    row.className = 'item';
    row.innerHTML = '<span><span class="tag">' + esc(EX_NAME[m.ex] || m.ex) + '</span>' + m.reps + ' reps · ' + fmtShort(m.date) + '</span>';
    const del = document.createElement('button');
    del.className = 'del';
    del.textContent = 'Delete';
    del.addEventListener('click', () => {
      DB.maxTests = DB.maxTests.filter((x) => x.id !== m.id);
      DB.deleted[m.id] = Date.now();
      save(); renderAll();
    });
    row.appendChild(del);
    ml.appendChild(row);
  }

  const msl = document.getElementById('measureList');
  msl.innerHTML = '';
  const msorted = DB.measures.slice().sort((a, b) => b.date.localeCompare(a.date));
  if (!msorted.length) {
    const p = document.createElement('p');
    p.className = 'empty';
    p.textContent = 'No measurements yet.';
    msl.appendChild(p);
  }
  for (const m of msorted) {
    const parts = [];
    if (m.weight) parts.push(m.weight + ' lbs');
    if (m.waist) parts.push(m.waist + ' in waist');
    const row = document.createElement('div');
    row.className = 'item';
    row.innerHTML = '<span>' + parts.join(' · ') + ' · ' + fmtShort(m.date) + '</span>';
    const del = document.createElement('button');
    del.className = 'del';
    del.textContent = 'Delete';
    del.addEventListener('click', () => {
      DB.measures = DB.measures.filter((x) => x.id !== m.id);
      DB.deleted[m.id] = Date.now();
      save(); renderAll();
    });
    row.appendChild(del);
    msl.appendChild(row);
  }
}

/* ---------- settings view ---------- */
function renderSettings() {
  document.getElementById('dailyGoalInput').value = DB.settings.dailyGoal;
  document.getElementById('weeklyPu').value = DB.settings.weeklyGoals.pushups;
  document.getElementById('weeklySq').value = DB.settings.weeklyGoals.squats;
  document.getElementById('weeklyCr').value = DB.settings.weeklyGoals.crunches;
  document.getElementById('reminderOn').checked = !!DB.settings.reminder.on;
  document.getElementById('reminderTime').value = DB.settings.reminder.time || '07:00';
  document.querySelectorAll('#themeSeg button').forEach((b) => b.classList.toggle('on', b.getAttribute('data-theme') === DB.settings.theme));
  document.getElementById('autoRestOn').checked = DB.settings.autoRest;
  document.getElementById('soundOn').checked = DB.settings.sound;
  document.getElementById('hapticsOn').checked = DB.settings.haptics;

  const mon = mondayOf(new Date());
  const t = { pushups: 0, squats: 0, crunches: 0 };
  for (let i = 0; i < 7; i++) {
    const d = dayTotals(keyOf(addDays(mon, i)));
    t.pushups += d.pushups; t.squats += d.squats; t.crunches += d.crunches;
  }
  const wp = document.getElementById('weeklyProgress');
  wp.innerHTML = CORE.map((c) => {
    const goal = DB.settings.weeklyGoals[c.id] || 700;
    const pct = goal ? Math.min(t[c.id] / goal, 1) : 0;
    return '<p class="muted small" style="margin:6px 0 2px">' + c.name + ': ' + t[c.id] + ' of ' + goal + ' this week</p>' +
      '<div class="bar" style="margin:2px 0 8px"><div class="bar-fill" style="width:' + Math.round(pct * 100) + '%;background:' + c.color + '"></div></div>';
  }).join('');

  const parts = [];
  parts.push(DB.lastBackup ? 'Last backup: ' + fmtShort(DB.lastBackup) + '.' : 'No backup exported yet.');
  if (persisted === true) parts.push('The browser has agreed to keep this data.');
  else if (persisted === false) parts.push('The browser has not promised to keep this data, so export backups.');
  if (!isStandalone()) parts.push('Tip: install to your Home Screen for safer storage.');
  document.getElementById('storageStatus').textContent = parts.join(' ');
}

function renderAll() {
  renderBackupBanner();
  renderRecap();
  renderToday();
  renderHistory();
  renderRecords();
  renderSettings();
}

/* ---------- export ---------- */
function download(filename, text, type) {
  const blob = new Blob([text], { type: type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
/* One flat table so it opens cleanly in any spreadsheet. The "type" column says what each row is. */
function exportCsv() {
  const rows = [['type', 'date', 'exercise', 'counts_toward', 'reps', 'weight_lbs', 'waist_in']];
  const sorted = DB.sets.slice().sort((a, b) => a.date.localeCompare(b.date) || a.ts - b.ts);
  for (const s of sorted) rows.push([s.fill ? 'set (log all done)' : 'set', s.date, s.ex, PARENT[s.ex] || s.ex, s.reps, '', '']);
  for (const m of DB.maxTests.slice().sort((a, b) => a.date.localeCompare(b.date))) rows.push(['max test', m.date, m.ex, PARENT[m.ex] || m.ex, m.reps, '', '']);
  for (const m of DB.measures.slice().sort((a, b) => a.date.localeCompare(b.date))) rows.push(['measurement', m.date, '', '', '', m.weight || '', m.waist || '']);
  const csv = rows.map((r) => r.join(',')).join('\n') + '\n';
  download('daily-100s-' + todayKey() + '.csv', csv, 'text/csv');
  toast('CSV downloaded.');
}
function exportJson() {
  DB.lastBackup = todayKey();
  save();
  download('daily-100s-backup-' + todayKey() + '.json', JSON.stringify(DB, null, 2), 'application/json');
  renderAll();
  toast('JSON backup downloaded. Keep it somewhere safe, like Files or iCloud Drive.');
}
function importJson(file) {
  const reader = new FileReader();
  reader.onload = () => {
    let incoming;
    try { incoming = normalize(JSON.parse(reader.result)); }
    catch (e) { toast('That file is not a Daily 100s JSON backup.'); return; }
    const msg = 'Restore this backup? It has ' + incoming.sets.length + ' sets. It will replace everything currently in the app.';
    if (!window.confirm(msg)) return;
    DB = incoming;
    DB.lastBackup = DB.lastBackup || todayKey();
    touchMeta();
    applyPrefs();
    save();
    renderAll();
    toast('Backup restored.');
  };
  reader.onerror = () => toast('Could not read that file.');
  reader.readAsText(file);
}

/* ---------- storage safety ---------- */
let persisted = null;
function requestPersistence() {
  if (!navigator.storage || !navigator.storage.persist) return;
  navigator.storage.persisted()
    .then((p) => p || navigator.storage.persist())
    .then((p) => { persisted = !!p; renderSettings(); })
    .catch(() => {});
}
function isStandalone() {
  return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
}
function daysSince(k) { return Math.round((parseKey(todayKey()) - parseKey(k)) / 86400000); }
function renderBackupBanner() {
  const el = document.getElementById('backupBanner');
  const txt = document.getElementById('backupText');
  if (!DB.sets.length) { el.hidden = true; return; }
  let msg = '';
  if (!DB.lastBackup) msg = 'You have never exported a backup.';
  else if (daysSince(DB.lastBackup) >= 7) msg = 'Your last backup was ' + daysSince(DB.lastBackup) + ' days ago.';
  if (msg && !isStandalone()) msg += ' Add this app to your Home Screen too, so the browser is less likely to clear it.';
  el.hidden = !msg;
  txt.textContent = msg;
}

/* ---------- rest timer ---------- */
/* Counts down against a fixed end time, so it stays right even if the phone locks or the tab sleeps. */
let timerSecs = 60;
let timerLeft = 60;
let timerEnd = 0;
let timerHandle = null;
function fmtTimer(s) {
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
function drawTimer() { document.getElementById('timerDisplay').textContent = fmtTimer(timerLeft); }
function stopTimer() {
  if (timerHandle) {
    clearInterval(timerHandle); timerHandle = null;
    timerLeft = Math.max(0, Math.ceil((timerEnd - Date.now()) / 1000));
  }
  document.getElementById('timerStart').textContent = 'Start';
  document.getElementById('timerCard').classList.remove('running');
}
let lastBeep = null;
function tickTimer() {
  if (!timerHandle) return;
  const prev = timerLeft;
  timerLeft = Math.max(0, Math.ceil((timerEnd - Date.now()) / 1000));
  drawTimer();
  /* Beep on 3, 2, 1 (only if we actually passed that second, not after the phone slept). */
  if (timerLeft !== prev && timerLeft >= 1 && timerLeft <= 3 && lastBeep !== timerLeft && timerEnd - Date.now() > (timerLeft - 1) * 1000 - 400) {
    lastBeep = timerLeft;
    FX.play('tick');
  }
  if (timerLeft <= 0) {
    clearInterval(timerHandle); timerHandle = null;
    lastBeep = null;
    document.getElementById('timerStart').textContent = 'Start';
    document.getElementById('timerCard').classList.remove('running');
    toast('Rest over. Go again.');
    FX.play('go');
    FX.haptic('heavy');
  }
}
/* Auto rest: start a fresh countdown after logging a set. */
function restartTimer() {
  if (timerHandle) { clearInterval(timerHandle); timerHandle = null; }
  timerLeft = timerSecs;
  lastBeep = null;
  startTimer();
}
function startTimer() {
  if (timerHandle) { stopTimer(); drawTimer(); return; }
  if (timerLeft <= 0) timerLeft = timerSecs;
  timerEnd = Date.now() + timerLeft * 1000;
  document.getElementById('timerStart').textContent = 'Pause';
  document.getElementById('timerCard').classList.add('running');
  timerHandle = setInterval(tickTimer, 250);
}

/* ---------- streak flame ---------- */
function renderFlame(st, safeToday) {
  const el = document.getElementById('streakBadge');
  const tier = st >= 100 ? 't4' : st >= 30 ? 't3' : st >= 7 ? 't2' : st >= 1 ? 't1' : 't0';
  el.className = 'streak ' + tier + (st > 0 && !safeToday ? ' cold' : '');
  el.title = st > 0 && !safeToday ? st + '-day streak. Finish today to keep it.' : st + '-day streak';
}

/* ---------- heatmap (last 53 weeks) ---------- */
function renderHeatmap() {
  const wrap = document.getElementById('heatmap');
  const g = DB.settings.dailyGoal;
  const today = parseKey(todayKey());
  const start = addDays(today, -today.getDay() - 52 * 7); /* a Sunday, 52 weeks + this week back */
  let html = '';
  let total = 0, hits = 0;
  const months = [];
  for (let w = 0; w < 53; w++) {
    const colStart = addDays(start, w * 7);
    if (colStart.getDate() <= 7) months.push('<span style="grid-column:' + (w + 1) + '">' + colStart.toLocaleDateString(undefined, { month: 'short' }) + '</span>');
    html += '<div class="hm-col">';
    for (let d = 0; d < 7; d++) {
      const day = addDays(colStart, d);
      if (day > today) { html += '<i class="hm-cell future"></i>'; continue; }
      const k = keyOf(day);
      const t = dayTotals(k).total;
      total += t;
      const info = dayInfo(k);
      let lvl = 0;
      if (dayComplete(k)) { lvl = 4; hits++; }
      else if (t > 0) lvl = t >= g * 2 ? 3 : t >= g ? 2 : 1;
      html += '<i class="hm-cell l' + lvl + (info.rest || info.freeze ? ' rest' : '') + (k === selectedDay ? ' sel' : '') + '" data-k="' + k + '" title="' + fmtShort(k) + ': ' + t + ' reps"></i>';
    }
    html += '</div>';
  }
  wrap.innerHTML = '<div class="hm-months">' + months.join('') + '</div><div class="hm-grid">' + html + '</div>';
  document.getElementById('heatmapSummary').textContent = total.toLocaleString() + ' reps and ' + hits + ' goal day' + (hits === 1 ? '' : 's') + ' in the last year.';
  wrap.querySelectorAll('.hm-cell[data-k]').forEach((c) => c.addEventListener('click', () => {
    selectedDay = c.getAttribute('data-k');
    const d = parseKey(selectedDay);
    calCursor = { y: d.getFullYear(), m: d.getMonth() };
    renderHistory();
    document.getElementById('dayDetail').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }));
}
/* The History tab is hidden until opened, so scroll the heatmap to today when it is shown. */
function scrollHeatmapToEnd() {
  const scroller = document.getElementById('heatmapScroll');
  requestAnimationFrame(() => { scroller.scrollLeft = scroller.scrollWidth; });
}

/* ---------- weekly recap ---------- */
function weekStats(mon) {
  const t = { pushups: 0, squats: 0, crunches: 0, total: 0, goalDays: 0, best: null };
  for (let i = 0; i < 7; i++) {
    const k = keyOf(addDays(mon, i));
    const d = dayTotals(k);
    t.pushups += d.pushups; t.squats += d.squats; t.crunches += d.crunches; t.total += d.total;
    if (dayComplete(k)) t.goalDays++;
    if (d.total && (!t.best || d.total > t.best.total)) t.best = { date: k, total: d.total };
  }
  return t;
}
function renderRecap() {
  const card = document.getElementById('recapCard');
  const lastMon = addDays(mondayOf(new Date()), -7);
  const lk = keyOf(lastMon);
  const w = weekStats(lastMon);
  if (DB.recapSeen === lk || !w.total) { card.hidden = true; return; }
  const prev = weekStats(addDays(lastMon, -7));
  let change = '';
  if (prev.total) {
    const pct = Math.round(((w.total - prev.total) / prev.total) * 100);
    change = pct === 0 ? 'Same as the week before.' : (pct > 0 ? 'Up ' + pct + '%' : 'Down ' + Math.abs(pct) + '%') + ' from the week before.';
  }
  card.hidden = false;
  document.getElementById('recapTitle').textContent = 'Week of ' + fmtShort(lk);
  document.getElementById('recapBody').innerHTML =
    '<div class="recap-big"><b>' + w.total.toLocaleString() + '</b><span>total reps</span></div>' +
    '<div class="stat-row">' +
    '<div class="stat"><b>' + w.pushups + '</b><span>push-ups</span></div>' +
    '<div class="stat"><b>' + w.squats + '</b><span>squats</span></div>' +
    '<div class="stat"><b>' + w.crunches + '</b><span>crunches</span></div>' +
    '<div class="stat"><b>' + w.goalDays + '/7</b><span>goal days</span></div>' +
    '</div>' +
    '<p class="muted small">' + (w.best ? 'Best day: ' + fmtDate(w.best.date) + ', ' + w.best.total + ' reps. ' : '') + esc(change) + '</p>';
  card.dataset.week = lk;
}

/* ---------- share card ---------- */
function shareCanvas() {
  const W = 1080, H = 1350;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  const grad = x.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#16233d'); grad.addColorStop(1, '#0b1120');
  x.fillStyle = grad; x.fillRect(0, 0, W, H);
  const font = (w, s) => w + ' ' + s + 'px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, Helvetica, Arial, sans-serif';
  const tk = todayKey();
  const t = dayTotals(tk);
  const g = DB.settings.dailyGoal;
  const st = streakNow();
  x.fillStyle = '#f3efe7';
  x.beginPath(); x.roundRect(80, 90, 150, 84, 20); x.fill();
  x.fillStyle = '#0b1120'; x.font = font(900, 54); x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText('100', 155, 134);
  x.textAlign = 'left'; x.fillStyle = '#f3efe7'; x.font = font(800, 58); x.fillText('Daily 100s', 260, 134);
  x.fillStyle = '#8b93a7'; x.font = font(600, 38);
  x.fillText(parseKey(tk).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }), 80, 250);
  const rings = CORE.map((core) => ({ core, done: t[core.id] }));
  const cx = W / 2, cy = 620;
  rings.forEach((r, i) => {
    const R = 280 - i * 74;
    x.lineWidth = 58; x.lineCap = 'round';
    x.strokeStyle = r.core.color + '26';
    x.beginPath(); x.arc(cx, cy, R, 0, Math.PI * 2); x.stroke();
    const pct = Math.min(r.done / g, 1);
    if (pct > 0) {
      x.strokeStyle = r.core.color;
      x.beginPath(); x.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(pct, 0.01)); x.stroke();
    }
  });
  x.textAlign = 'center';
  rings.forEach((r, i) => {
    const colX = 200 + i * 340;
    x.fillStyle = r.core.color; x.font = font(900, 96); x.fillText(String(r.done), colX, 1010);
    x.fillStyle = '#8b93a7'; x.font = font(600, 34); x.fillText(r.core.name, colX, 1080);
  });
  x.fillStyle = '#f3efe7'; x.font = font(800, 50);
  const line = dayComplete(tk) ? 'All three done' + (st > 1 ? ' · ' + st + '-day streak' : '') : (st > 0 ? st + '-day streak' : 'Day ' + Math.max(1, Math.round((parseKey(tk) - parseKey(DB.eraStart)) / 86400000) + 1));
  x.fillText(line, cx, 1200);
  x.fillStyle = '#5d667b'; x.font = font(600, 30); x.fillText('daily-100s.pages.dev', cx, 1280);
  return c;
}
async function shareToday() {
  FX.haptic('light');
  const canvas = shareCanvas();
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
  const file = new File([blob], 'daily-100s-' + todayKey() + '.png', { type: 'image/png' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Daily 100s' });
      return;
    }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Image saved.');
}

/* ---------- rep counter ---------- */
const Counter = { core: null, ex: null, count: 0, motion: false, handler: null, state: 'up', lastRep: 0, avg: 9.81 };
function openCounter(core, ex) {
  Counter.core = core; Counter.ex = ex; Counter.count = 0;
  document.getElementById('counterTitle').textContent = EX_NAME[ex] || core.name;
  const dt = dayTotals(todayKey());
  document.getElementById('counterSub').textContent = dt[core.id] + ' of ' + DB.settings.dailyGoal + ' done today';
  document.getElementById('counterMotion').hidden = core.id !== 'squats';
  document.getElementById('counterHint').textContent = core.id === 'pushups'
    ? 'Put the phone under your face and tap it with your nose or chin at the bottom of each rep.'
    : core.id === 'squats' ? 'Tap anywhere for each rep, or turn on motion and hold the phone against your chest.'
    : 'Tap anywhere for each rep.';
  drawCounter();
  document.getElementById('counter').hidden = false;
  document.body.classList.add('no-scroll');
  FX.keepAwake(true);
}
function drawCounter() {
  document.getElementById('counterNum').textContent = Counter.count;
  document.getElementById('counterDone').textContent = Counter.count ? 'Log ' + Counter.count + ' reps' : 'Close';
}
function counterRep(delta) {
  Counter.count = Math.max(0, Math.min(1000, Counter.count + delta));
  drawCounter();
  if (delta > 0) {
    FX.haptic('light');
    FX.play('rep');
    const n = document.getElementById('counterNum');
    n.classList.remove('bump'); void n.offsetWidth; n.classList.add('bump');
  }
}
function closeCounter(log) {
  stopMotion();
  document.getElementById('counter').hidden = true;
  document.body.classList.remove('no-scroll');
  FX.keepAwake(false);
  if (log && Counter.count > 0) addSet(Counter.ex, Counter.count);
}
/* Motion counting for squats: the phone feels extra force at the bottom of each squat as you
   stop and push up. Count a rep each time the smoothed acceleration rises well above gravity
   and then settles back, at most one every 0.9 s. It's approximate, so taps still work too. */
async function startMotion() {
  try {
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      const r = await DeviceMotionEvent.requestPermission();
      if (r !== 'granted') { toast('Motion access was not allowed.'); return; }
    }
    if (typeof DeviceMotionEvent === 'undefined') { toast('This device has no motion sensor.'); return; }
  } catch (e) { toast('Motion access failed.'); return; }
  let smooth = 9.81;
  let got = false;
  Counter.state = 'up'; Counter.lastRep = 0;
  Counter.handler = (e) => {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x == null) return;
    got = true;
    const mag = Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
    smooth = smooth * 0.7 + mag * 0.3;
    Counter.avg = Counter.avg * 0.995 + mag * 0.005;
    const now = Date.now();
    if (Counter.state === 'up' && smooth > Counter.avg + 2.2 && now - Counter.lastRep > 900) {
      Counter.state = 'down';
      Counter.lastRep = now;
      counterRep(1);
    } else if (Counter.state === 'down' && smooth < Counter.avg + 0.6) {
      Counter.state = 'up';
    }
  };
  window.addEventListener('devicemotion', Counter.handler);
  Counter.motion = true;
  document.getElementById('counterMotion').textContent = 'Motion: on';
  document.getElementById('counterMotion').classList.add('on');
  setTimeout(() => { if (Counter.motion && !got) { stopMotion(); toast('No motion data from this device. Use taps instead.'); } }, 2500);
}
function stopMotion() {
  if (Counter.handler) window.removeEventListener('devicemotion', Counter.handler);
  Counter.handler = null;
  Counter.motion = false;
  const b = document.getElementById('counterMotion');
  b.textContent = 'Motion: off';
  b.classList.remove('on');
}

/* ---------- theme & preferences ---------- */
function applyPrefs() {
  const t = DB.settings.theme;
  const dark = t === 'dark' || (t === 'auto' && !(window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches));
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#0b1120' : '#eef1f6');
  FX.setSound(DB.settings.sound);
  FX.setHaptics(DB.settings.haptics);
}
if (window.matchMedia) {
  const mq = window.matchMedia('(prefers-color-scheme: light)');
  if (mq.addEventListener) mq.addEventListener('change', () => applyPrefs());
}

/* ---------- tabs & swipe ---------- */
const TABS = ['today', 'history', 'records', 'settings'];
function showTab(name) {
  document.querySelectorAll('.tabbar button').forEach((x) => x.classList.toggle('on', x.getAttribute('data-view') === name));
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
  document.getElementById('view-' + name).classList.add('active');
  window.scrollTo(0, 0);
  if (name === 'history') scrollHeatmapToEnd();
}
function currentTab() {
  const b = document.querySelector('.tabbar button.on');
  return b ? b.getAttribute('data-view') : 'today';
}
(() => {
  let sx = 0, sy = 0, st = 0, ok = false;
  const main = document.getElementById('views');
  main.addEventListener('touchstart', (e) => {
    const tgt = e.target;
    ok = e.touches.length === 1 && !tgt.closest('input, select, textarea, .hm-scroll');
    if (!ok) return;
    sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = Date.now();
  }, { passive: true });
  main.addEventListener('touchend', (e) => {
    if (!ok) return;
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 70 && Math.abs(dy) < 45 && Date.now() - st < 600) {
      const i = TABS.indexOf(currentTab());
      const next = dx < 0 ? Math.min(TABS.length - 1, i + 1) : Math.max(0, i - 1);
      if (next !== i) { showTab(TABS[next]); FX.haptic('light'); }
    }
  }, { passive: true });
})();

/* ---------- wiring ---------- */
document.getElementById('logAllDone').addEventListener('click', logAllDone);

document.querySelectorAll('.tabbar button').forEach((b) => {
  b.addEventListener('click', () => showTab(b.getAttribute('data-view')));
});
/* A light tap of haptic feedback on every button. */
document.addEventListener('click', (e) => {
  if (e.target.closest('.tabbar button, .seg button, .btn-row .btn, .del')) FX.haptic('light');
});
document.getElementById('undoLast').addEventListener('click', undoLastSet);
document.getElementById('shareBtn').addEventListener('click', shareToday);
document.getElementById('recapDismiss').addEventListener('click', () => {
  DB.recapSeen = document.getElementById('recapCard').dataset.week;
  save();
  renderAll();
});
const counterEl = document.getElementById('counter');
document.getElementById('counterPad').addEventListener('pointerdown', (e) => { e.preventDefault(); counterRep(1); });
document.getElementById('counterMinus').addEventListener('click', () => counterRep(-1));
document.getElementById('counterDone').addEventListener('click', () => closeCounter(true));
document.getElementById('counterCancel').addEventListener('click', () => closeCounter(false));
document.getElementById('counterMotion').addEventListener('click', () => (Counter.motion ? stopMotion() : startMotion()));
document.addEventListener('keydown', (e) => {
  if (counterEl.hidden) return;
  if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); counterRep(1); }
  if (e.key === 'Escape') closeCounter(false);
});
document.querySelectorAll('#themeSeg button').forEach((b) => b.addEventListener('click', () => {
  DB.settings.theme = b.getAttribute('data-theme');
  touchMeta(); save(); applyPrefs(); renderSettings();
}));
[['autoRestOn', 'autoRest'], ['soundOn', 'sound'], ['hapticsOn', 'haptics']].forEach(([id, key]) => {
  document.getElementById(id).addEventListener('change', (e) => {
    DB.settings[key] = e.target.checked;
    touchMeta(); save(); applyPrefs();
  });
});

document.getElementById('timerSeg').querySelectorAll('button').forEach((b) => {
  b.addEventListener('click', () => {
    document.querySelectorAll('#timerSeg button').forEach((x) => x.classList.remove('on'));
    b.classList.add('on');
    timerSecs = Number(b.getAttribute('data-secs'));
    stopTimer();
    timerLeft = timerSecs;
    drawTimer();
  });
});
document.getElementById('timerStart').addEventListener('click', startTimer);
document.getElementById('timerReset').addEventListener('click', () => {
  stopTimer();
  timerLeft = timerSecs;
  drawTimer();
});

document.getElementById('saveRecovery').addEventListener('click', () => {
  const sore = Number(document.getElementById('soreInput').value);
  const fat = Number(document.getElementById('fatigueInput').value);
  const note = document.getElementById('recNoteInput').value.trim();
  if ((!sore || sore < 1 || sore > 5) && (!fat || fat < 1 || fat > 5) && !note) {
    toast('Add a soreness or fatigue score, or a note.');
    return;
  }
  const info = DB.days[todayKey()] || {};
  info.ts = Date.now();
  info.recovery = {
    soreness: sore >= 1 && sore <= 5 ? sore : null,
    fatigue: fat >= 1 && fat <= 5 ? fat : null,
    note: note,
  };
  DB.days[todayKey()] = info;
  save();
  renderAll();
  toast('Recovery note saved.');
});
document.getElementById('clearRecovery').addEventListener('click', () => {
  const info = DB.days[todayKey()] || {};
  delete info.recovery;
  info.ts = Date.now();
  DB.days[todayKey()] = info;
  save();
  renderAll();
  toast('Recovery note cleared.');
});
document.getElementById('restToggle').addEventListener('click', () => toggleDayFlag(todayKey(), 'rest'));
document.getElementById('freezeToggle').addEventListener('click', () => toggleDayFlag(todayKey(), 'freeze'));

document.getElementById('calPrev').addEventListener('click', () => {
  calCursor.m--;
  if (calCursor.m < 0) { calCursor.m = 11; calCursor.y--; }
  renderHistory();
});
document.getElementById('calNext').addEventListener('click', () => {
  calCursor.m++;
  if (calCursor.m > 11) { calCursor.m = 0; calCursor.y++; }
  renderHistory();
});

document.getElementById('challengeStart').addEventListener('click', () => {
  const base = Number(document.getElementById('challengeBase').value);
  if (!base || base < 5 || base > 200) { toast('Base target should be 5 to 200.'); return; }
  DB.challenge = { start: todayKey(), base: base, active: true, done: false };
  touchMeta();
  save();
  renderAll();
  toast('Challenge started. Day 1 target is ' + base + ' per exercise.');
});
document.getElementById('challengeStop').addEventListener('click', () => {
  DB.challenge = null;
  touchMeta();
  save();
  renderAll();
  toast('Challenge stopped.');
});

document.getElementById('saveMax').addEventListener('click', () => {
  const ex = document.getElementById('maxEx').value;
  const reps = Number(document.getElementById('maxReps').value);
  if (!reps || reps < 1 || reps > 1000) { toast('Enter reps between 1 and 1000.'); return; }
  DB.maxTests.push({ id: uid(), ex: ex, reps: reps, date: todayKey(), ts: Date.now() });
  save();
  renderAll();
  document.getElementById('maxReps').value = '';
  toast('Max test saved.');
});
document.getElementById('saveMeasure').addEventListener('click', () => {
  const w = document.getElementById('weightInput').value;
  const waist = document.getElementById('waistInput').value;
  const weight = w ? Number(w) : null;
  const waistNum = waist ? Number(waist) : null;
  if (!weight && !waistNum) { toast('Enter a weight or a waist measurement.'); return; }
  DB.measures.push({ id: uid(), date: todayKey(), weight: weight, waist: waistNum, ts: Date.now() });
  save();
  renderAll();
  document.getElementById('weightInput').value = '';
  document.getElementById('waistInput').value = '';
  toast('Measurement saved.');
});

document.getElementById('saveGoals').addEventListener('click', () => {
  const dg = Number(document.getElementById('dailyGoalInput').value);
  const pu = Number(document.getElementById('weeklyPu').value);
  const sq = Number(document.getElementById('weeklySq').value);
  const cr = Number(document.getElementById('weeklyCr').value);
  if (!dg || dg < 10 || dg > 500) { toast('Daily goal should be 10 to 500.'); return; }
  DB.settings.dailyGoal = dg;
  DB.settings.weeklyGoals = { pushups: pu || 0, squats: sq || 0, crunches: cr || 0 };
  touchMeta();
  save();
  renderAll();
  toast('Goals saved.');
});
document.getElementById('saveReminder').addEventListener('click', () => {
  DB.settings.reminder.on = document.getElementById('reminderOn').checked;
  DB.settings.reminder.time = document.getElementById('reminderTime').value || '07:00';
  touchMeta();
  save();
  renderAll();
  if (typeof Push !== 'undefined') { Push.refresh(); Push.render(); }
  toast('Reminder saved.');
});

document.getElementById('exportCsvBtn').addEventListener('click', exportCsv);
document.getElementById('exportJsonBtn').addEventListener('click', exportJson);
document.getElementById('backupNowBtn').addEventListener('click', exportJson);
document.getElementById('importJsonBtn').addEventListener('click', () => document.getElementById('importFile').click());
document.getElementById('importFile').addEventListener('change', (e) => {
  const f = e.target.files && e.target.files[0];
  if (f) importJson(f);
  e.target.value = '';
});
document.getElementById('resetBtn').addEventListener('click', () => {
  if (!window.confirm('Delete all data in this app? This cannot be undone. Export a backup first if you want to keep it.')) return;
  DB = emptyDB();
  DB.resetAt = Date.now();
  touchMeta();
  applyPrefs();
  save();
  renderAll();
  toast('All data reset.');
});

/* Refresh when the app comes back to the screen and once a minute, so the reminder banner
   shows on time and the date rolls over at midnight without a reload. */
let lastRenderDay = todayKey();
let lastRenderMin = -1;
function refreshIfStale() {
  const now = new Date();
  const tk = todayKey();
  if (tk !== lastRenderDay) {
    lastRenderDay = tk;
    calCursor = { y: now.getFullYear(), m: now.getMonth() };
    selectedDay = tk;
    renderAll();
  } else if (now.getMinutes() !== lastRenderMin) {
    lastRenderMin = now.getMinutes();
    renderReminder();
  }
  tickTimer();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshIfStale(); });
setInterval(refreshIfStale, 30000);

applyPrefs();
drawTimer();
renderAll();
requestPersistence();
