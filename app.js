'use strict';
/* Daily 100s. Offline-first, all data in localStorage. No accounts, no network. */

const STORE_KEY = 'push100-data-v1';
const ERA_START = '2026-11-07';

const CORE = [
  { id: 'pushups', name: 'Push-ups', color: '#34d058',
    vars: [{ id: 'pushups', name: 'Standard' }, { id: 'wide', name: 'Wide' }, { id: 'diamond', name: 'Diamond' }] },
  { id: 'squats', name: 'Squats', color: '#4da3ff',
    vars: [{ id: 'squats', name: 'Standard' }, { id: 'jump', name: 'Jump squats' }] },
  { id: 'crunches', name: 'Crunches', color: '#f0b429',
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
  return {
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
  };
}
/* Fill in any missing fields so older or imported data always has the full shape. */
function normalize(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('not a backup');
  d.settings = d.settings || {};
  d.settings.dailyGoal = d.settings.dailyGoal || 100;
  d.settings.weeklyGoals = d.settings.weeklyGoals || { pushups: 700, squats: 700, crunches: 700 };
  d.settings.reminder = d.settings.reminder || { on: false, time: '07:00' };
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
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(DB)); }
  catch (e) {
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
function bestStreak() {
  let best = 0, run = 0;
  const start = parseKey(DB.eraStart);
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
  const start = parseKey(DB.eraStart);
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
function addSet(ex, reps, dateKey) {
  reps = Math.floor(Number(reps));
  if (!reps || reps < 1 || reps > 1000) { toast('Enter reps between 1 and 1000.'); return false; }
  DB.sets.push({ id: uid(), date: dateKey || todayKey(), ex: ex, reps: reps, ts: Date.now() });
  save();
  renderAll();
  return true;
}
function deleteSet(id) {
  const idx = DB.sets.findIndex((s) => s.id === id);
  if (idx < 0) return;
  lastDeleted = DB.sets[idx];
  DB.sets.splice(idx, 1);
  save();
  renderAll();
  toast('Set deleted.', () => {
    if (lastDeleted) { DB.sets.push(lastDeleted); save(); lastDeleted = null; }
  });
}
function logAllDone() {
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
  toast('Logged ' + added + ' reps to finish the day.');
}

/* ---------- today view ---------- */
const RING_R = 40;
const RING_C = 2 * Math.PI * RING_R;
function ringHtml(core, done, goal) {
  const pct = Math.min(done / goal, 1);
  const off = RING_C * (1 - pct);
  return '<div class="ring' + (done >= goal ? ' done' : '') + '">' +
    '<svg viewBox="0 0 96 96">' +
    '<circle class="ring-bg" cx="48" cy="48" r="' + RING_R + '"></circle>' +
    '<circle class="ring-fg" cx="48" cy="48" r="' + RING_R + '" stroke-dasharray="' + RING_C.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '"' + (core.color ? ' style="stroke:' + core.color + '"' : '') + '></circle>' +
    '<text class="ring-num" x="48" y="46">' + done + '</text>' +
    '<text class="ring-den" x="48" y="64">of ' + goal + '</text>' +
    '</svg><b>' + core.name + '</b><span>' + Math.round(pct * 100) + '%</span></div>';
}
function renderToday() {
  const tk = todayKey();
  const t = dayTotals(tk);
  const g = DB.settings.dailyGoal;
  document.getElementById('todayDate').textContent = fmtDate(tk);
  const st = streakNow();
  const lv = levelInfo();
  const complete = dayComplete(tk);
  document.getElementById('todayHeadline').textContent = complete ? 'Goal met. Nice work.' : 'Keep going.';
  document.getElementById('todaySub').textContent = complete
    ? 'All three exercises hit ' + g + ' today.'
    : 'Daily goal is ' + g + ' reps on each exercise.';
  document.getElementById('statStreak').textContent = st;
  document.getElementById('statLevel').textContent = lv.level;
  document.getElementById('statTotal').textContent = lv.total;
  document.getElementById('statBest').textContent = Math.max(st, bestStreak());
  document.getElementById('streakNum').textContent = st;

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
  document.getElementById('rings').innerHTML = CORE.map((c) => ringHtml(c, t[c.id], g)).join('');

  const wrap = document.getElementById('exerciseCards');
  wrap.innerHTML = '';
  for (const c of CORE) {
    const done = t[c.id];
    const pct = Math.min(done / g, 1);
    const card = document.createElement('div');
    card.className = 'ex';
    card.innerHTML =
      '<div class="ex-head"><b>' + c.name + '</b><span class="count"><b>' + done + '</b> / ' + g + '</span></div>' +
      '<div class="bar"><div class="bar-fill" style="width:' + Math.round(pct * 100) + '%;' + (c.color ? 'background:' + c.color : '') + '"></div></div>' +
      '<div class="quick-row">' +
      '<button class="btn" data-quick="5">+5</button>' +
      '<button class="btn" data-quick="10">+10</button>' +
      '<button class="btn" data-quick="25">+25</button>' +
      '</div>' +
      '<div class="log-row">' +
      '<select class="var-sel">' + c.vars.map((v) => '<option value="' + v.id + '">' + v.name + '</option>').join('') + '</select>' +
      '<div class="field"><input class="reps-input" type="number" inputmode="numeric" min="1" max="1000" placeholder="Reps"></div>' +
      '<button class="btn primary log-btn">Log set</button>' +
      '</div>' +
      (c.vars.length > 1 ? '<p class="var-note">Wide and diamond push-ups count toward push-ups. Jump squats count toward squats.</p>' : '');
    card.querySelectorAll('[data-quick]').forEach((b) => {
      b.addEventListener('click', () => { addSet(c.id, Number(b.getAttribute('data-quick'))); });
    });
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
  if (!info.rest && !info.freeze && !info.recovery) delete DB.days[dateKey];
  else DB.days[dateKey] = info;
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
}
function tickTimer() {
  if (!timerHandle) return;
  timerLeft = Math.max(0, Math.ceil((timerEnd - Date.now()) / 1000));
  drawTimer();
  if (timerLeft <= 0) {
    clearInterval(timerHandle); timerHandle = null;
    document.getElementById('timerStart').textContent = 'Start';
    toast('Rest over. Go again.');
    if (navigator.vibrate) navigator.vibrate(200);
  }
}
function startTimer() {
  if (timerHandle) { stopTimer(); drawTimer(); return; }
  if (timerLeft <= 0) timerLeft = timerSecs;
  timerEnd = Date.now() + timerLeft * 1000;
  document.getElementById('timerStart').textContent = 'Pause';
  timerHandle = setInterval(tickTimer, 250);
}

/* ---------- wiring ---------- */
document.getElementById('logAllDone').addEventListener('click', logAllDone);

document.querySelectorAll('.tabbar button').forEach((b) => {
  b.addEventListener('click', () => {
    document.querySelectorAll('.tabbar button').forEach((x) => x.classList.remove('on'));
    b.classList.add('on');
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    document.getElementById('view-' + b.getAttribute('data-view')).classList.add('active');
    window.scrollTo(0, 0);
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
  if (!info.rest && !info.freeze) delete DB.days[todayKey()];
  else DB.days[todayKey()] = info;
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
  save();
  renderAll();
  toast('Challenge started. Day 1 target is ' + base + ' per exercise.');
});
document.getElementById('challengeStop').addEventListener('click', () => {
  DB.challenge = null;
  save();
  renderAll();
  toast('Challenge stopped.');
});

document.getElementById('saveMax').addEventListener('click', () => {
  const ex = document.getElementById('maxEx').value;
  const reps = Number(document.getElementById('maxReps').value);
  if (!reps || reps < 1 || reps > 1000) { toast('Enter reps between 1 and 1000.'); return; }
  DB.maxTests.push({ id: uid(), ex: ex, reps: reps, date: todayKey() });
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
  DB.measures.push({ id: uid(), date: todayKey(), weight: weight, waist: waistNum });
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
  save();
  renderAll();
  toast('Goals saved.');
});
document.getElementById('saveReminder').addEventListener('click', () => {
  DB.settings.reminder.on = document.getElementById('reminderOn').checked;
  DB.settings.reminder.time = document.getElementById('reminderTime').value || '07:00';
  save();
  renderAll();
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

drawTimer();
renderAll();
requestPersistence();
