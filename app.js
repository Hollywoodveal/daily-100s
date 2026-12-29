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
  { id: 'first-set', name: 'First set', desc: 'Log your first set', glyph: '1', tier: 'bronze' },
  { id: 'first-100', name: 'First full day', desc: 'Hit the daily goal on all three in one day', glyph: '3/3', tier: 'bronze' },
  { id: 'streak-7', name: '7-day streak', desc: 'Seven days in a row at goal', glyph: '7', tier: 'silver' },
  { id: 'streak-30', name: '30-day streak', desc: 'Thirty days in a row at goal', glyph: '30', tier: 'gold' },
  { id: 'reps-1000', name: '1,000 reps', desc: 'Log 1,000 reps in total', glyph: '1K', tier: 'bronze' },
  { id: 'reps-5000', name: '5,000 reps', desc: 'Log 5,000 reps in total', glyph: '5K', tier: 'silver' },
  { id: 'reps-10000', name: '10,000 reps', desc: 'Log 10,000 reps in total', glyph: '10K', tier: 'gold' },
  { id: 'set-50', name: '50 in one set', desc: 'Do 50 or more reps in a single set', glyph: '50', tier: 'silver' },
  { id: 'challenge-30', name: 'Challenge done', desc: 'Hit the target on all 30 days of a challenge', glyph: '30d', tier: 'gold' },
];
/* How close you are to each badge: [current, target]. */
function badgeProgress(id) {
  const g = DB.settings.dailyGoal;
  const total = totalReps();
  const bs = Math.max(streakNow(), bestStreak());
  switch (id) {
    case 'first-set': return [Math.min(DB.sets.length, 1), 1];
    case 'first-100': {
      let best = 0;
      const seen = {};
      for (const s of DB.sets) seen[s.date] = 1;
      for (const k of Object.keys(seen)) { const t = dayTotals(k); best = Math.max(best, Math.min(t.pushups, t.squats, t.crunches)); }
      return [Math.min(best, g), g];
    }
    case 'streak-7': return [Math.min(bs, 7), 7];
    case 'streak-30': return [Math.min(bs, 30), 30];
    case 'reps-1000': return [Math.min(total, 1000), 1000];
    case 'reps-5000': return [Math.min(total, 5000), 5000];
    case 'reps-10000': return [Math.min(total, 10000), 10000];
    case 'set-50': { const b = biggestSet(); return [Math.min(b ? b.reps : 0, 50), 50]; }
    case 'challenge-30': {
      if (DB.challenge && DB.challenge.done) return [DB.challenge.hits || 0, 30];
      const cd = challengeDay();
      return [cd ? challengeHits(cd) : 0, 30];
    }
  }
  return [0, 1];
}
function medalSvg(b, earned) {
  const id = 'm' + b.id.replace(/[^a-z0-9]/g, '');
  const tiers = { bronze: ['#f2b98a', '#b8713f'], silver: ['#eef1f6', '#9aa4b5'], gold: ['#ffe08a', '#e0a21b'] };
  const [hi, lo] = earned ? tiers[b.tier] : ['var(--surface-3)', 'var(--surface-2)'];
  const fs = b.glyph.length > 2 ? 11 : 14;
  return '<svg class="medal" viewBox="0 0 48 48" aria-hidden="true"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + hi + '"/><stop offset="1" stop-color="' + lo + '"/></linearGradient></defs>' +
    '<circle cx="24" cy="24" r="21" fill="url(#' + id + ')"/>' +
    '<circle cx="24" cy="24" r="16.5" fill="none" stroke="' + (earned ? 'rgba(255,255,255,.55)' : 'var(--hair-strong)') + '" stroke-width="1.2"/>' +
    '<text x="24" y="' + (24 + fs * 0.36) + '" text-anchor="middle" font-size="' + fs + '" font-weight="800" fill="' + (earned ? 'rgba(20,24,36,.85)' : 'var(--faint)') + '">' + b.glyph + '</text></svg>';
}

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
    onboarded: false,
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
  if (typeof d.onboarded !== 'boolean') d.onboarded = d.sets.length > 0;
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
  const past = set.date !== todayKey();
  if (!past) repFeedback(ex, reps);
  if (!celebrated) {
    toast('Logged ' + reps + ' ' + (EX_NAME[ex] || ex).toLowerCase() + (past ? ' for ' + fmtShort(set.date) : '') + '.', () => removeSet(set.id));
  }
  if (!past && DB.settings.autoRest && !dayComplete(todayKey())) restartTimer();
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
  polishMoments(before);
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
        '<circle class="ring-fg" cx="120" cy="120" r="' + r + '" stroke-dasharray="' + C.toFixed(2) + '" stroke-dashoffset="' + C.toFixed(2) + '"></circle>' +
        '<circle class="ring-lap" cx="120" cy="120" r="' + r + '" stroke-dasharray="' + C.toFixed(2) + '" stroke-dashoffset="' + C.toFixed(2) + '"></circle></g>';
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
    /* Past the goal, a second lap draws over the first, like Apple's rings. */
    const lap = Math.min(Math.max(done - g, 0) / g, 1);
    requestAnimationFrame(() => {
      grp.querySelector('.ring-fg').setAttribute('stroke-dashoffset', (C * (1 - pct)).toFixed(2));
      grp.querySelector('.ring-lap').setAttribute('stroke-dashoffset', (C * (1 - lap)).toFixed(2));
    });
    grp.classList.toggle('over', done > g);
    grp.classList.toggle('done', done >= g);
    grp.classList.toggle('empty', done === 0);
    const li = wrap.querySelector('li[data-ex="' + c.id + '"]');
    li.querySelector('b').innerHTML = done + '<small>/' + g + '</small>';
    li.classList.toggle('done', done >= g);
  });
  document.getElementById('ringsTotal').textContent = t.total;
  wrap.querySelector('svg').setAttribute('aria-label', 'Today: ' + CORE.map((c) => c.name + ' ' + t[c.id] + ' of ' + g).join(', '));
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
/* ---------- today: one log panel with an exercise switcher ---------- */
let activeEx = 'pushups';
let showAllSets = false;
function coreById(id) { return CORE.find((c) => c.id === id); }
const SW_R = 13, SW_C = 2 * Math.PI * SW_R;
function renderLogPanel(t, g) {
  const sw = document.getElementById('exSwitch');
  if (!sw.children.length) {
    sw.innerHTML = CORE.map((c) =>
      '<button role="tab" data-ex="' + c.id + '" style="--c:' + c.color + '">' +
      '<svg viewBox="0 0 34 34" aria-hidden="true"><circle class="sw-track" cx="17" cy="17" r="' + SW_R + '"></circle>' +
      '<circle class="sw-fg" cx="17" cy="17" r="' + SW_R + '" stroke-dasharray="' + SW_C.toFixed(2) + '" stroke-dashoffset="' + SW_C.toFixed(2) + '"></circle></svg>' +
      '<span class="sw-name">' + c.name + '</span><span class="sw-count"></span></button>').join('');
    sw.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      activeEx = b.getAttribute('data-ex');
      renderLogPanel(dayTotals(todayKey()), DB.settings.dailyGoal);
    }));
  }
  CORE.forEach((c) => {
    const b = sw.querySelector('[data-ex="' + c.id + '"]');
    const on = c.id === activeEx;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
    b.querySelector('.sw-fg').setAttribute('stroke-dashoffset', (SW_C * (1 - Math.min(t[c.id] / g, 1))).toFixed(2));
    b.querySelector('.sw-count').innerHTML = t[c.id] + '<small>/' + g + '</small>';
    b.classList.toggle('done', t[c.id] >= g);
  });
  const core = coreById(activeEx);
  document.getElementById('logPanel').style.setProperty('--c', core.color);
  const sel = document.getElementById('logVar');
  if (sel.dataset.core !== activeEx) {
    sel.innerHTML = core.vars.map((v) => '<option value="' + v.id + '">' + (v.name === 'Standard' ? 'Standard' : v.name) + '</option>').join('');
    sel.dataset.core = activeEx;
    sel.disabled = core.vars.length < 2;
  }
}
function logFromPanel() {
  const input = document.getElementById('logReps');
  if (addSet(document.getElementById('logVar').value, input.value)) input.value = '';
}

/* One row in a list of sets. Tap to edit; the Delete button deletes with undo. */
function setRow(s, withTime) {
  const row = document.createElement('div');
  row.className = 'item set-item';
  row.tabIndex = 0;
  row.setAttribute('role', 'button');
  row.setAttribute('aria-label', 'Edit ' + s.reps + ' ' + (EX_NAME[s.ex] || s.ex));
  const p = PARENT[s.ex] || s.ex;
  const color = (coreById(p) || {}).color || 'var(--muted)';
  row.innerHTML = '<span class="set-main"><i class="dot" style="background:' + color + '"></i>' +
    '<b class="set-reps">' + s.reps + '</b><span>' + esc(EX_NAME[s.ex] || s.ex) + (s.fill ? ' <span class="muted small">filled to goal</span>' : '') + '</span></span>' +
    (withTime ? '<span class="muted small set-time">' + new Date(s.ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) + '</span>' : '');
  const del = document.createElement('button');
  del.className = 'del';
  del.textContent = 'Delete';
  del.setAttribute('aria-label', 'Delete ' + s.reps + ' ' + (EX_NAME[s.ex] || s.ex));
  del.addEventListener('click', (e) => { e.stopPropagation(); deleteSet(s.id); });
  row.appendChild(del);
  row.addEventListener('click', () => openSetSheet(s.id));
  row.addEventListener('keydown', (e) => { if (e.key === 'Enter') openSetSheet(s.id); });
  return row;
}

function renderTodayBody() {
  const tk = todayKey();
  const t = dayTotals(tk);
  const g = DB.settings.dailyGoal;
  const info = dayInfo(tk);
  renderRings(t, g);
  renderLogPanel(t, g);

  const sets = setsFor(tk).slice().reverse(); /* newest first */
  const list = document.getElementById('todaySets');
  list.innerHTML = '';
  document.getElementById('todaySetsEmpty').hidden = !!sets.length;
  document.getElementById('undoLast').hidden = !sets.length;
  const shown = showAllSets ? sets : sets.slice(0, 4);
  for (const s of shown) list.appendChild(setRow(s, true));
  const more = document.getElementById('setsMore');
  more.hidden = sets.length <= 4;
  more.textContent = showAllSets ? 'Show fewer' : 'Show all ' + sets.length + ' sets';

  const rec = info.recovery || {};
  document.getElementById('soreInput').value = rec.soreness || '';
  document.getElementById('fatigueInput').value = rec.fatigue || '';
  document.getElementById('recNoteInput').value = rec.note || '';
  syncScale('soreSeg', rec.soreness);
  syncScale('fatigueSeg', rec.fatigue);
  const restBtn = document.getElementById('restToggle');
  restBtn.textContent = info.rest ? 'Rest day (tap to undo)' : 'Mark today a rest day';
  restBtn.classList.toggle('on', !!info.rest);
  const frzBtn = document.getElementById('freezeToggle');
  frzBtn.textContent = info.freeze ? 'Freeze used (tap to undo)' : 'Use streak freeze';
  frzBtn.classList.toggle('on', !!info.freeze);
  const bits = [];
  if (info.rest) bits.push('Rest day');
  if (info.freeze) bits.push('Streak freeze used');
  if (rec.soreness) bits.push('Soreness ' + rec.soreness + ' of 5');
  if (rec.fatigue) bits.push('Fatigue ' + rec.fatigue + ' of 5');
  document.getElementById('recoverySummary').textContent = bits.length ? bits.join(', ') : 'Soreness, fatigue, rest day or streak freeze';
}
function syncScale(id, v) {
  document.querySelectorAll('#' + id + ' button').forEach((b) => b.classList.toggle('on', Number(b.getAttribute('data-v')) === Number(v)));
}

/* Small three-ring glyph, used in the calendar and day detail. */
function miniRings(t, g, size, faint) {
  const radii = [13, 9, 5];
  let svg = '<svg class="mini-rings' + (faint ? ' faint' : '') + '" viewBox="0 0 32 32" width="' + size + '" height="' + size + '" aria-hidden="true">';
  CORE.forEach((c, i) => {
    const r = radii[i], C = 2 * Math.PI * r;
    const pct = Math.min(t[c.id] / g, 1);
    svg += '<circle cx="16" cy="16" r="' + r + '" fill="none" stroke="' + c.color + '" stroke-opacity=".18" stroke-width="3.2"></circle>';
    if (pct > 0) svg += '<circle cx="16" cy="16" r="' + r + '" fill="none" stroke="' + c.color + '" stroke-width="3.2" stroke-linecap="round" stroke-dasharray="' + C.toFixed(2) + '" stroke-dashoffset="' + (C * (1 - pct)).toFixed(2) + '" transform="rotate(-90 16 16)"></circle>';
  });
  return svg + '</svg>';
}

/* ---------- history view ---------- */
let calCursor = (() => { const n = new Date(); return { y: n.getFullYear(), m: n.getMonth() }; })();
let selectedDay = todayKey();
function renderHistory() {
  const { y, m } = calCursor;
  const title = new Date(y, m, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  document.getElementById('calTitle').textContent = title;
  document.getElementById('trackingSince').textContent = 'Tracking since ' + fmtShort(keyOf(historyStart())) + ', ' + historyStart().getFullYear() + '.';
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
  const g = DB.settings.dailyGoal;
  const tk = todayKey();
  for (let d = 1; d <= daysIn; d++) {
    const k = keyOf(new Date(y, m, d));
    const t = dayTotals(k);
    const info = dayInfo(k);
    const future = k > tk;
    const cell = document.createElement('button');
    cell.className = 'cal-day' + (dayComplete(k) ? ' hit' : '') + (info.rest || info.freeze ? ' rest' : '') + (k === tk ? ' today' : '') + (k === selectedDay ? ' sel' : '') + (future ? ' future' : '');
    cell.setAttribute('aria-label', fmtDate(k) + (future ? '' : ': ' + t.total + ' reps' + (dayComplete(k) ? ', goal met' : '')));
    cell.innerHTML = '<span class="cd">' + d + '</span>' + (future ? '' : miniRings(t, g, 22, !t.total));
    if (!future) cell.addEventListener('click', () => { selectedDay = k; renderHistory(); });
    else cell.disabled = true;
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
  const g = DB.settings.dailyGoal;
  const sets = setsFor(k);
  const info = dayInfo(k);
  box.hidden = false;
  document.getElementById('dayDetailTitle').textContent = fmtDate(k);
  const body = document.getElementById('dayDetailBody');
  let html = '<div class="day-head">' + miniRings(t, g, 64) + '<div class="day-nums">' +
    CORE.map((c) => '<span><i class="dot" style="background:' + c.color + '"></i>' + c.name + '<b>' + t[c.id] + '<small>/' + g + '</small></b></span>').join('') +
    '</div></div>';
  const notes = [];
  if (info.rest) notes.push('Rest day.');
  if (info.freeze) notes.push('Streak freeze used.');
  if (info.recovery) notes.push('Soreness ' + (info.recovery.soreness || '-') + ' of 5, fatigue ' + (info.recovery.fatigue || '-') + ' of 5.' + (info.recovery.note ? ' ' + esc(info.recovery.note) : ''));
  if (notes.length) html += '<p class="muted small">' + notes.join(' ') + '</p>';
  if (!sets.length) html += '<p class="empty">No sets this day.' + (info.rest || info.freeze ? '' : ' Forgot to log? Add them below.') + '</p>';
  body.innerHTML = html;
  const list = document.createElement('div');
  list.className = 'list';
  for (const s of sets) list.appendChild(setRow(s, false));
  body.appendChild(list);
  const add = document.createElement('button');
  add.className = 'btn primary add-set';
  add.id = 'addSetBtn';
  add.textContent = k === todayKey() ? 'Add a set' : 'Add a set to ' + fmtShort(k);
  add.addEventListener('click', () => openAddSheet(k));
  body.appendChild(add);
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
    if (count >= 1) { toast('You already used this week\'s streak freeze.'); return; }
  }
  info[flag] = turningOn;
  info.ts = Date.now();
  DB.days[dateKey] = info;
  save();
  renderAll();
}

/* ---------- charts: stacked by exercise, tap a bar for its breakdown ---------- */
const chartSel = { week: null, month: null };
function rangeTotals(start, days) {
  const t = { pushups: 0, squats: 0, crunches: 0, total: 0, goalDays: 0 };
  for (let i = 0; i < days; i++) {
    const k = keyOf(addDays(start, i));
    const d = dayTotals(k);
    t.pushups += d.pushups; t.squats += d.squats; t.crunches += d.crunches; t.total += d.total;
    if (dayComplete(k)) t.goalDays++;
  }
  return t;
}
function stackChart(kind, items) {
  const el = document.getElementById(kind + 'Chart');
  const detail = document.getElementById(kind + 'Detail');
  const max = Math.max.apply(null, items.map((i) => i.t.total).concat([1]));
  let best = -1;
  items.forEach((it, i) => { if (it.t.total > 0 && (best < 0 || it.t.total > items[best].t.total)) best = i; });
  if (chartSel[kind] == null || chartSel[kind] >= items.length) chartSel[kind] = items.length - 1;
  const sel = chartSel[kind];
  el.innerHTML = items.map((it, i) =>
    '<button class="bcol' + (i === sel ? ' sel' : '') + (i === best ? ' best' : '') + '" data-i="' + i + '" aria-label="' + esc(it.long) + ': ' + it.t.total + ' reps">' +
    '<span class="bval">' + (i === best ? '<em>Best</em>' : '') + it.t.total.toLocaleString() + '</span>' +
    '<span class="bstack" style="height:' + Math.max(4, Math.round((it.t.total / max) * 84)) + 'px">' +
    CORE.map((c) => it.t[c.id] ? '<i style="flex:' + it.t[c.id] + ';background:' + c.color + '"></i>' : '').join('') +
    '</span><span class="blab">' + it.label + '</span></button>'
  ).join('');
  el.querySelectorAll('.bcol').forEach((b) => b.addEventListener('click', () => {
    chartSel[kind] = Number(b.getAttribute('data-i'));
    stackChart(kind, items);
  }));
  const it = items[sel];
  detail.textContent = it.long + ': ' + it.t.pushups + ' push-ups, ' + it.t.squats + ' squats, ' + it.t.crunches + ' crunches. ' +
    it.t.goalDays + ' goal day' + (it.t.goalDays === 1 ? '' : 's') + '.';
}
function renderWeekChart() {
  const items = [];
  const thisMon = mondayOf(new Date());
  for (let w = 5; w >= 0; w--) {
    const mon = addDays(thisMon, -7 * w);
    items.push({ label: fmtShort(keyOf(mon)), long: (w === 0 ? 'This week' : 'Week of ' + fmtShort(keyOf(mon))), t: rangeTotals(mon, 7) });
  }
  stackChart('week', items);
}
function renderMonthChart() {
  const items = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const daysIn = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    items.push({ label: d.toLocaleDateString(undefined, { month: 'short' }), long: d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), t: rangeTotals(d, daysIn) });
  }
  stackChart('month', items);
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
  /* Earned first, then the ones you are closest to. */
  const order = BADGES.map((b) => { const [cur, tgt] = badgeProgress(b.id); return { b, has: earned.has(b.id), cur, tgt }; })
    .sort((x, y) => (y.has - x.has) || (y.cur / y.tgt - x.cur / x.tgt));
  grid.innerHTML = order.map(({ b, has, cur, tgt }) =>
    '<div class="badge' + (has ? ' earned' : '') + '">' + medalSvg(b, has) +
    '<div class="badge-text"><b>' + b.name + '</b><span>' + b.desc + '</span>' +
    (has ? '<span class="badge-state">Earned</span>'
      : '<div class="bar"><div class="bar-fill" style="width:' + Math.round((cur / tgt) * 100) + '%"></div></div><span class="badge-state">' + cur.toLocaleString() + ' of ' + tgt.toLocaleString() + '</span>') +
    '</div></div>'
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
    p.innerHTML = '<b>No max-rep tests yet</b><span>Save your best unbroken set above to track it here.</span>';
    p.classList.add('empty-rich');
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
    p.innerHTML = '<b>No measurements yet</b><span>Add your weight or waist to see changes over time.</span>';
    p.classList.add('empty-rich');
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
    return '<p class="muted small" style="margin:6px 0 2px">' + c.name + ': ' + t[c.id] + ' of ' + goal + '</p>' +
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
  reader.onload = async () => {
    let incoming;
    try { incoming = normalize(JSON.parse(reader.result)); }
    catch (e) { toast('That file is not a Daily 100s JSON backup.'); return; }
    const ok = await confirmSheet({
      title: 'Restore this backup?',
      text: 'It has ' + incoming.sets.length + ' sets and will replace everything in the app now.',
      ok: 'Restore', danger: true,
    });
    if (!ok) return;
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
function drawTimer() {
  document.getElementById('timerDisplay').textContent = fmtTimer(timerLeft);
  document.getElementById('timerPillTime').textContent = fmtTimer(timerLeft);
}
/* Floating rest pill: shows while the timer runs (or is paused mid-rest) and the panel is off screen. */
let timerCardVisible = true;
function updateTimerPill() {
  const pill = document.getElementById('timerPill');
  const active = !!timerHandle || (timerLeft > 0 && timerLeft < timerSecs);
  const onToday = currentTab() === 'today';
  pill.hidden = !(active && (!onToday || !timerCardVisible));
  document.getElementById('timerPillPause').textContent = timerHandle ? 'Pause' : 'Resume';
  pill.classList.toggle('paused', !timerHandle);
}
if ('IntersectionObserver' in window) {
  new IntersectionObserver((entries) => {
    timerCardVisible = entries[0].isIntersecting;
    updateTimerPill();
  }, { threshold: 0.3 }).observe(document.getElementById('timerCard'));
}
function stopTimer() {
  if (timerHandle) {
    clearInterval(timerHandle); timerHandle = null;
    timerLeft = Math.max(0, Math.ceil((timerEnd - Date.now()) / 1000));
  }
  document.getElementById('timerStart').textContent = 'Start';
  document.getElementById('timerCard').classList.remove('running');
  updateTimerPill();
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
    updateTimerPill();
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
  updateTimerPill();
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
let heatmapFilter = 'all';
function renderHeatmap() {
  const wrap = document.getElementById('heatmap');
  const g = DB.settings.dailyGoal;
  const filtered = heatmapFilter !== 'all';
  const filterName = filtered ? EX_NAME[heatmapFilter] : '';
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
      const totals = dayTotals(k);
      const t = filtered ? totals[heatmapFilter] : totals.total;
      total += t;
      const info = dayInfo(k);
      let lvl = 0;
      if (filtered) {
        if (t > 0 && t >= g) { lvl = 4; hits++; }
        else if (t > 0) lvl = t >= g * .75 ? 3 : t >= g * .5 ? 2 : 1;
      } else if (dayComplete(k)) { lvl = 4; hits++; }
      else if (t > 0) lvl = t >= g * 2 ? 3 : t >= g ? 2 : 1;
      html += '<i class="hm-cell l' + lvl + (info.rest || info.freeze ? ' rest' : '') + (k === selectedDay ? ' sel' : '') + '" data-k="' + k + '" title="' + fmtShort(k) + ': ' + t + ' ' + (filtered ? filterName.toLowerCase() : 'reps') + '"></i>';
    }
    html += '</div>';
  }
  wrap.innerHTML = '<div class="hm-months">' + months.join('') + '</div><div class="hm-grid">' + html + '</div>';
  document.getElementById('heatmapSummary').textContent = total.toLocaleString() + (filtered ? ' ' + filterName.toLowerCase() : ' reps') + ' and ' + hits + ' goal day' + (hits === 1 ? '' : 's') + ' in the last year.';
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
  const apply = () => applyTab(name);
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (document.startViewTransition && !reduce && currentTabSafe() !== name && !document.hidden) {
    try { document.startViewTransition(apply); return; } catch (e) { /* fall back below */ }
  }
  apply();
}
function currentTabSafe() {
  const b = document.querySelector('.tabbar button.on');
  return b ? b.getAttribute('data-view') : 'today';
}
function applyTab(name) {
  document.querySelectorAll('.tabbar button').forEach((x) => x.classList.toggle('on', x.getAttribute('data-view') === name));
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
  document.getElementById('view-' + name).classList.add('active');
  window.scrollTo(0, 0);
  if (name === 'history') scrollHeatmapToEnd();
  if (typeof updateTimerPill === 'function') updateTimerPill();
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

/* ---------- bottom sheets ---------- */
let openSheetEl = null;
let sheetResolve = null;
function openSheet(id) {
  closeSheet(true);
  const el = document.getElementById(id);
  const bd = document.getElementById('sheetBackdrop');
  el.hidden = false;
  bd.hidden = false;
  el.style.setProperty('--drag', '0px');
  requestAnimationFrame(() => { el.classList.add('open'); bd.classList.add('open'); });
  openSheetEl = el;
  document.body.classList.add('no-scroll');
  const focusable = el.querySelector('input:not([type=hidden]), select, button.primary');
  if (focusable && id !== 'recoverySheet') setTimeout(() => focusable.focus({ preventScroll: true }), 280);
}
function closeSheet(immediate) {
  if (!openSheetEl) return;
  const el = openSheetEl;
  openSheetEl = null;
  el.classList.remove('open');
  const bd = document.getElementById('sheetBackdrop');
  bd.classList.remove('open');
  document.body.classList.remove('no-scroll');
  const done = () => { el.hidden = true; if (!openSheetEl) bd.hidden = true; };
  if (immediate) done(); else setTimeout(done, 260);
  if (sheetResolve) { const r = sheetResolve; sheetResolve = null; r(false); }
}
/* A styled replacement for window.confirm. Resolves true only if OK is tapped. */
function confirmSheet(o) {
  document.getElementById('confirmTitle').textContent = o.title;
  document.getElementById('confirmText').textContent = o.text || '';
  const ok = document.getElementById('confirmOk');
  ok.textContent = o.ok || 'OK';
  ok.classList.toggle('danger', !!o.danger);
  ok.classList.toggle('primary', !o.danger);
  openSheet('confirmSheet');
  return new Promise((res) => { sheetResolve = res; });
}
/* Drag a sheet down to dismiss it. */
document.querySelectorAll('.sheet').forEach((el) => {
  let y0 = null, dy = 0;
  el.addEventListener('touchstart', (e) => {
    if (el.scrollTop > 0 || e.target.closest('input, select, textarea')) { y0 = null; return; }
    y0 = e.touches[0].clientY; dy = 0;
  }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    if (y0 == null) return;
    dy = Math.max(0, e.touches[0].clientY - y0);
    el.classList.add('dragging');
    el.style.setProperty('--drag', dy + 'px');
  }, { passive: true });
  el.addEventListener('touchend', () => {
    if (y0 == null) return;
    el.classList.remove('dragging');
    el.style.setProperty('--drag', '0px');
    if (dy > 90) closeSheet();
    y0 = null;
  });
});

/* ---------- edit a set, or add one to any past day ---------- */
let sheetSet = null;
function openSetSheet(id) {
  const s = DB.sets.find((x) => x.id === id);
  if (!s) return;
  sheetSet = { mode: 'edit', id, date: s.date };
  document.getElementById('setSheetTitle').textContent = 'Edit set';
  document.getElementById('setSheetDate').textContent = fmtDate(s.date) + ', ' + new Date(s.ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  document.getElementById('setEx').value = s.ex;
  document.getElementById('setReps').value = s.reps;
  document.getElementById('setDelete').hidden = false;
  openSheet('setSheet');
}
function openAddSheet(dateKey) {
  sheetSet = { mode: 'add', date: dateKey };
  document.getElementById('setSheetTitle').textContent = 'Add a set';
  document.getElementById('setSheetDate').textContent = fmtDate(dateKey);
  document.getElementById('setEx').value = activeEx;
  document.getElementById('setReps').value = '';
  document.getElementById('setDelete').hidden = true;
  openSheet('setSheet');
}
function saveSetSheet() {
  if (!sheetSet) return;
  const ex = document.getElementById('setEx').value;
  const reps = Math.floor(Number(document.getElementById('setReps').value));
  if (!reps || reps < 1 || reps > 1000) { toast('Enter reps between 1 and 1000.'); return; }
  const mode = sheetSet;
  closeSheet();
  if (mode.mode === 'add') { addSet(ex, reps, mode.date); return; }
  const s = DB.sets.find((x) => x.id === mode.id);
  if (!s) return;
  const before = { ex: s.ex, reps: s.reps, fill: s.fill, et: s.et };
  const snap = snapshot();
  s.ex = ex; s.reps = reps; s.et = Date.now();
  delete s.fill;
  save();
  renderAll();
  if (!celebrate(snap)) {
    toast('Set updated.', () => { Object.assign(s, before); if (!before.fill) delete s.fill; s.et = Date.now(); save(); });
  }
}

/* ---------- first-run welcome ---------- */
let welcomeStep = 0;
let welcomeGoal = 100;
function showWelcomeStep(i) {
  welcomeStep = i;
  document.querySelectorAll('.welcome-step').forEach((el) => { el.hidden = Number(el.getAttribute('data-step')) !== i; });
  document.querySelectorAll('.welcome-dots i').forEach((d, j) => d.classList.toggle('on', j === i));
}
function finishWelcome(applyChoices) {
  if (applyChoices) {
    DB.settings.dailyGoal = welcomeGoal;
    DB.settings.reminder.time = document.getElementById('welcomeTime').value || '07:00';
    DB.settings.reminder.on = true;
    touchMeta();
  }
  DB.onboarded = true;
  save();
  const w = document.getElementById('welcome');
  w.classList.add('leaving');
  setTimeout(() => { w.hidden = true; w.classList.remove('leaving'); }, 300);
  document.body.classList.remove('no-scroll');
  renderAll();
  if (applyChoices) { FX.confetti({ count: 90, originY: 0.3 }); toast('Day one. Close all three rings.'); }
}
function wireWelcome() {
  document.querySelectorAll('#welcome [data-next]').forEach((b) => b.addEventListener('click', () => showWelcomeStep(welcomeStep + 1)));
  document.querySelectorAll('#goalPick button').forEach((b) => b.addEventListener('click', () => {
    welcomeGoal = Number(b.getAttribute('data-goal'));
    document.querySelectorAll('#goalPick button').forEach((x) => x.classList.toggle('on', x === b));
  }));
  document.getElementById('welcomeDone').addEventListener('click', () => finishWelcome(true));
  document.getElementById('welcomeSkip').addEventListener('click', () => finishWelcome(false));
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  document.getElementById('welcomeInstall').textContent = ios && !isStandalone()
    ? 'Tip: add Daily 100s to your Home Screen (tap Share, then Add to Home Screen). Your data is safer there, and you can turn on notifications.'
    : '';
  if (!DB.onboarded) {
    document.getElementById('welcome').hidden = false;
    document.body.classList.add('no-scroll');
    showWelcomeStep(0);
  }
}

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
document.querySelectorAll('#logPanel [data-quick]').forEach((b) => b.addEventListener('click', () => addSet(activeEx, Number(b.getAttribute('data-quick')))));
document.getElementById('counterOpen').addEventListener('click', () => openCounter(coreById(activeEx), document.getElementById('logVar').value));
document.getElementById('logBtn').addEventListener('click', logFromPanel);
document.getElementById('logReps').addEventListener('keydown', (e) => { if (e.key === 'Enter') logFromPanel(); });
document.getElementById('setsMore').addEventListener('click', () => { showAllSets = !showAllSets; renderTodayBody(); });
document.getElementById('recoveryOpen').addEventListener('click', () => openSheet('recoverySheet'));
[['soreSeg', 'soreInput'], ['fatigueSeg', 'fatigueInput']].forEach(([seg, input]) => {
  document.querySelectorAll('#' + seg + ' button').forEach((b) => b.addEventListener('click', () => {
    const v = b.getAttribute('data-v');
    const el = document.getElementById(input);
    el.value = el.value === v ? '' : v; /* tap again to clear */
    syncScale(seg, el.value);
  }));
});
document.getElementById('setSave').addEventListener('click', saveSetSheet);
document.getElementById('setReps').addEventListener('keydown', (e) => { if (e.key === 'Enter') saveSetSheet(); });
document.getElementById('setDelete').addEventListener('click', () => {
  const id = sheetSet && sheetSet.id;
  closeSheet();
  if (id) deleteSet(id);
});
document.getElementById('sheetBackdrop').addEventListener('click', () => closeSheet());
document.getElementById('confirmCancel').addEventListener('click', () => closeSheet());
document.getElementById('confirmOk').addEventListener('click', () => {
  const r = sheetResolve;
  sheetResolve = null;
  closeSheet();
  if (r) r(true);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openSheetEl) closeSheet(); });
document.getElementById('timerPillPause').addEventListener('click', () => { startTimer(); updateTimerPill(); });
document.getElementById('timerPillStop').addEventListener('click', () => { stopTimer(); timerLeft = timerSecs; drawTimer(); updateTimerPill(); });
wireWelcome();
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
    toast('Pick a soreness or fatigue score, or write a note.');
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
  closeSheet();
  toast('Recovery saved.');
});
document.getElementById('clearRecovery').addEventListener('click', () => {
  const info = DB.days[todayKey()] || {};
  delete info.recovery;
  info.ts = Date.now();
  DB.days[todayKey()] = info;
  save();
  renderAll();
  closeSheet();
  toast('Recovery cleared.');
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

/* Settings save as soon as you change them. */
function saveGoals() {
  const dg = Number(document.getElementById('dailyGoalInput').value);
  if (!dg || dg < 10 || dg > 500) { toast('Daily goal must be between 10 and 500.'); renderSettings(); return; }
  const wk = (id) => Math.max(0, Math.min(5000, Math.floor(Number(document.getElementById(id).value) || 0)));
  DB.settings.dailyGoal = Math.floor(dg);
  DB.settings.weeklyGoals = { pushups: wk('weeklyPu'), squats: wk('weeklySq'), crunches: wk('weeklyCr') };
  touchMeta();
  save();
  renderAll();
  toast('Saved.');
}
['dailyGoalInput', 'weeklyPu', 'weeklySq', 'weeklyCr'].forEach((id) => document.getElementById(id).addEventListener('change', saveGoals));
function saveReminder() {
  DB.settings.reminder.on = document.getElementById('reminderOn').checked;
  DB.settings.reminder.time = document.getElementById('reminderTime').value || '07:00';
  touchMeta();
  save();
  renderAll();
  if (typeof Push !== 'undefined') { Push.refresh(); Push.render(); }
  toast('Saved.');
}
document.getElementById('reminderTime').addEventListener('change', saveReminder);
document.getElementById('reminderOn').addEventListener('change', saveReminder);

/* ---------- optional calendar reminder ---------- */
/* If an update briefly pairs this script with the previous page, add the new controls. */
if (!document.getElementById('hmFilter')) {
  const filter = document.createElement('div');
  filter.className = 'seg hm-filter';
  filter.id = 'hmFilter';
  filter.setAttribute('role', 'group');
  filter.setAttribute('aria-label', 'Filter heatmap by exercise');
  filter.innerHTML = '<button type="button" data-ex="all" class="on" aria-pressed="true">All</button>' +
    '<button type="button" data-ex="pushups" aria-pressed="false">Push-ups</button>' +
    '<button type="button" data-ex="squats" aria-pressed="false">Squats</button>' +
    '<button type="button" data-ex="crunches" aria-pressed="false">Crunches</button>';
  document.getElementById('heatmapScroll').before(filter);
}
if (!document.getElementById('reminderCalendarBtn')) {
  const row = document.createElement('div');
  row.className = 'reminder-calendar-row';
  row.innerHTML = '<span class="muted small">Daily event with alert</span>' +
    '<button class="btn" id="reminderCalendarBtn" type="button">Add to Calendar</button>';
  document.getElementById('reminderTime').closest('.setting-row').after(row);
}
document.querySelectorAll('#hmFilter button').forEach((b) => b.addEventListener('click', () => {
  heatmapFilter = b.dataset.ex;
  document.querySelectorAll('#hmFilter button').forEach((x) => {
    const on = x === b;
    x.classList.toggle('on', on);
    x.setAttribute('aria-pressed', String(on));
  });
  const scroller = document.getElementById('heatmapScroll');
  const left = scroller.scrollLeft;
  renderHeatmap();
  scroller.scrollLeft = left;
}));

function reminderCalendarFile(time, now) {
  const valid = (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v || '');
  if (!valid(time)) time = DB.settings.reminder.time;
  if (!valid(time)) time = '07:00';
  const parts = time.split(':').map(Number);
  const pad = (n) => String(n).padStart(2, '0');
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), parts[0], parts[1], 0);
  if (start <= now) start.setDate(start.getDate() + 1);
  const end = new Date(start.getTime() + 15 * 60000);
  /* Floating local times keep the daily event at the chosen clock time, including DST changes. */
  const local = (d) => keyOf(d).replace(/-/g, '') + 'T' + pad(d.getHours()) + pad(d.getMinutes()) + '00';
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Daily 100s//Daily reminder//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    'UID:' + now.getTime().toString(36) + '-' + Math.random().toString(36).slice(2, 10) + '@daily-100s.pages.dev',
    'DTSTAMP:' + stamp,
    'DTSTART:' + local(start),
    'DTEND:' + local(end),
    'RRULE:FREQ=DAILY',
    'SUMMARY:Daily 100s',
    'DESCRIPTION:Time for your push-ups, squats and crunches.',
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Time for your Daily 100s',
    'TRIGGER:PT0S',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    ''
  ].join('\r\n');
}

document.getElementById('reminderCalendarBtn').addEventListener('click', () => {
  const input = document.getElementById('reminderTime');
  const ics = reminderCalendarFile(input.value.slice(0, 5), new Date());
  const name = 'daily-100s-reminder.ics';
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  toast('Open the downloaded calendar file, then tap Add.');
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
document.getElementById('resetBtn').addEventListener('click', async () => {
  const ok = await confirmSheet({
    title: 'Delete all data?',
    text: 'Every set, record and setting on this device is erased' + (typeof Sync !== 'undefined' && Sync.enabled() ? ', and on your synced devices too' : '') + '. This cannot be undone. Export a backup first if you want to keep it.',
    ok: 'Delete everything', danger: true,
  });
  if (!ok) return;
  DB = emptyDB();
  DB.onboarded = true;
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

/* ---------- premium polish: rep feedback, celebration moments, recap images ---------- */
(function polishMotionFlag() {
  if (document.startViewTransition) document.documentElement.classList.add('vt');
})();

function polishReduce() {
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

/* Floating "+N" over the rings and a quick pulse on the matching ring legend. */
function repFeedback(ex, reps) {
  const core = PARENT[ex] || ex;
  let host = document.getElementById('rings');
  if (!host || currentTabSafe() !== 'today') return;
  const hr = host.getBoundingClientRect();
  if (hr.bottom < 80 || hr.top > innerHeight - 80) host = document.getElementById('logPanel') || host;
  const color = (CORE.find((c) => c.id === core) || {}).color || 'var(--jade)';
  host.querySelectorAll('.rep-pop').forEach((n) => n.remove());
  const pop = document.createElement('span');
  pop.className = 'rep-pop';
  pop.style.setProperty('--c', color);
  pop.textContent = '+' + reps;
  pop.setAttribute('aria-hidden', 'true');
  host.appendChild(pop);
  setTimeout(() => pop.remove(), 1100);
  const rings = document.querySelector('#rings .rings-art') || document.getElementById('rings');
  rings.classList.remove('logged');
  void rings.offsetWidth;
  rings.classList.add('logged');
  setTimeout(() => rings.classList.remove('logged'), 600);
}

/* Celebration moments queue: one card at a time, tap anywhere or Nice to close. */
const momentQueue = [];
let momentOpen = false;
let momentTimer = 0;
function ringsArt(t, g) {
  const size = 132, cx = 66;
  let svg = '<svg viewBox="0 0 132 132" class="moment-rings">';
  CORE.forEach((c, i) => {
    const r = 58 - i * 17;
    const circ = 2 * Math.PI * r;
    const pct = Math.max(0, Math.min(1, (t ? t[c.id] : g) / g));
    svg += '<circle cx="' + cx + '" cy="' + cx + '" r="' + r + '" fill="none" stroke="' + c.color + '" stroke-opacity=".16" stroke-width="12"/>';
    svg += '<circle class="moment-ring" style="--len:' + circ.toFixed(1) + ';--off:' + (circ * (1 - pct)).toFixed(1) + ';animation-delay:' + (0.15 + i * 0.18).toFixed(2) + 's" cx="' + cx + '" cy="' + cx + '" r="' + r + '" fill="none" stroke="' + c.color + '" stroke-width="12" stroke-linecap="round" stroke-dasharray="' + circ.toFixed(1) + '" stroke-dashoffset="' + (circ * (1 - pct)).toFixed(1) + '" transform="rotate(-90 ' + cx + ' ' + cx + ')"/>';
  });
  return svg + '</svg>';
}
function medalArt(b) { return '<div class="moment-medal">' + medalSvg(b, true) + '</div>'; }
function flameArt() {
  return '<div class="moment-flame"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c1 3.2-.6 5-2 6.6C8.6 10.2 7 12 7 14.6 7 18.1 9.3 21 12 21s5-2.9 5-6.4c0-2-1-3.6-2-4.8-.3 1.5-1 2.6-2.1 3.1.4-3.6-.4-7.7-.9-10.9z"/></svg></div>';
}
function queueMoment(m) {
  momentQueue.push(m);
  if (!momentOpen) nextMoment();
}
function nextMoment() {
  const m = momentQueue.shift();
  const el = document.getElementById('moment');
  if (!m) {
    momentOpen = false;
    el.hidden = true;
    el.classList.remove('show');
    return;
  }
  momentOpen = true;
  document.getElementById('momentArt').innerHTML = m.art;
  document.getElementById('momentKicker').textContent = m.kicker || '';
  document.getElementById('momentTitle').textContent = m.title;
  document.getElementById('momentText').textContent = m.text || '';
  el.hidden = false;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  clearTimeout(momentTimer);
  momentTimer = setTimeout(closeMoment, 5200);
}
function closeMoment() {
  clearTimeout(momentTimer);
  const el = document.getElementById('moment');
  el.classList.remove('show');
  setTimeout(nextMoment, polishReduce() ? 0 : 220);
}
/* If an update briefly pairs this script with the previous page, add the new pieces. */
function polishEnsureDom() {
  if (!document.getElementById('moment')) {
    const m = document.createElement('div');
    m.className = 'moment'; m.id = 'moment'; m.hidden = true;
    m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'momentTitle');
    m.innerHTML = '<div class="moment-card"><div class="moment-art" id="momentArt" aria-hidden="true"></div>' +
      '<p class="moment-kicker" id="momentKicker"></p><h2 id="momentTitle"></h2><p class="moment-text" id="momentText"></p>' +
      '<button class="btn primary" id="momentClose" type="button">Nice</button></div>';
    document.body.appendChild(m);
  }
  if (!document.getElementById('shareMonthBtn')) {
    const charts = document.querySelector('.duo-history-charts');
    if (charts) {
      const card = document.createElement('div');
      card.className = 'card'; card.id = 'recapShareCard';
      card.innerHTML = '<h3>Share a recap</h3><p class="muted small recap-share-note">A picture with your total reps, best day, streak and heatmap.</p>' +
        '<div class="btn-row"><button class="btn" id="shareMonthBtn" type="button">This month</button>' +
        '<button class="btn" id="shareYearBtn" type="button">This year</button></div>';
      charts.appendChild(card);
    }
  }
  const empty = document.getElementById('todaySetsEmpty');
  if (empty && !empty.classList.contains('empty-rich')) {
    const d = document.createElement('div');
    d.className = 'empty empty-rich'; d.id = 'todaySetsEmpty'; d.hidden = empty.hidden;
    d.innerHTML = '<span class="empty-art" aria-hidden="true"><i></i><i></i><i></i></span><b>No sets yet today</b><span>Tap +5, +10 or +25 to log your first set.</span>';
    empty.replaceWith(d);
  }
}
polishEnsureDom();
document.getElementById('moment').addEventListener('click', closeMoment);

const STREAK_MOMENTS = [3, 7, 14, 30, 50, 100, 200, 365];
/* Called from celebrate() with the same before/after comparison it already uses. */
function polishMoments(before) {
  const now = snapshot();
  const g = DB.settings.dailyGoal;
  const list = [];
  if (!before.complete && now.complete) {
    const st = streakNow();
    list.push({
      art: ringsArt(now.totals, g),
      kicker: 'Daily 100s',
      title: 'All three done',
      text: st > 1 ? st + '-day streak. See you tomorrow.' : 'Every ring closed today.',
    });
    if (STREAK_MOMENTS.indexOf(st) >= 0) {
      list.push({ art: flameArt(), kicker: 'Streak', title: st + ' days in a row', text: st >= 30 ? 'That is real consistency.' : 'Keep it going tomorrow.' });
    }
  }
  BADGES.filter((b) => now.badges.has(b.id) && !before.badges.has(b.id)).forEach((b) => {
    list.push({ art: medalArt(b), kicker: 'Milestone unlocked', title: b.name, text: b.desc });
  });
  if (!list.length && now.level > before.level) {
    list.push({ art: ringsArt(null, g), kicker: 'Level up', title: 'Level ' + now.level, text: 'Every 500 reps earns a level.' });
  }
  list.forEach(queueMoment);
}

/* ---------- monthly and yearly recap images ---------- */
function recapStats(kind) {
  const now = new Date();
  let start, end, label, file;
  if (kind === 'month') {
    start = new Date(now.getFullYear(), now.getMonth(), 1);
    end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    label = start.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    file = 'daily-100s-' + keyOf(start).slice(0, 7) + '.png';
  } else {
    start = new Date(now.getFullYear(), 0, 1);
    end = new Date(now.getFullYear(), 11, 31);
    label = String(now.getFullYear());
    file = 'daily-100s-' + now.getFullYear() + '.png';
  }
  const today = parseKey(todayKey());
  const last = end > today ? today : end;
  const t = { pushups: 0, squats: 0, crunches: 0, total: 0, goalDays: 0, activeDays: 0, best: null, streak: 0 };
  let run = 0;
  for (let d = new Date(start); d <= last; d = addDays(d, 1)) {
    const k = keyOf(d);
    const x = dayTotals(k);
    t.pushups += x.pushups; t.squats += x.squats; t.crunches += x.crunches; t.total += x.total;
    if (x.total > 0) t.activeDays++;
    if (x.total && (!t.best || x.total > t.best.total)) t.best = { date: k, total: x.total };
    const info = dayInfo(k);
    if (dayComplete(k)) { t.goalDays++; run++; if (run > t.streak) t.streak = run; }
    else if (info.rest || info.freeze) { /* neutral */ }
    else run = 0;
  }
  return { kind, start, end, last, label, file, t };
}
function recapCanvas(kind) {
  const s = recapStats(kind);
  const W = 1080, H = 1350;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  const grad = x.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#16233d'); grad.addColorStop(1, '#0b1120');
  x.fillStyle = grad; x.fillRect(0, 0, W, H);
  const font = (w, z) => w + ' ' + z + 'px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, Helvetica, Arial, sans-serif';
  const rr = (px, py, w, h, r) => { x.beginPath(); x.roundRect(px, py, w, h, r); };
  /* header */
  x.fillStyle = '#f3efe7'; rr(80, 80, 132, 74, 18); x.fill();
  x.fillStyle = '#0b1120'; x.font = font(900, 48); x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText('100', 146, 118);
  x.textAlign = 'left'; x.fillStyle = '#f3efe7'; x.font = font(800, 52); x.fillText('Daily 100s', 236, 118);
  x.textAlign = 'right'; x.fillStyle = '#8b93a7'; x.font = font(600, 34);
  x.fillText(kind === 'month' ? 'Monthly recap' : 'Yearly recap', W - 80, 118);
  x.textAlign = 'left';
  x.fillStyle = '#f3efe7'; x.font = font(800, 76); x.fillText(s.label, 80, 250);
  /* total */
  x.fillStyle = '#3ddc97'; x.font = font(900, 150); x.fillText(s.t.total.toLocaleString(), 80, 400);
  x.fillStyle = '#8b93a7'; x.font = font(600, 38); x.fillText('total reps', 84, 500);
  /* per exercise */
  const cols = [['pushups', 'Push-ups', '#3ddc97'], ['squats', 'Squats', '#5aa9ff'], ['crunches', 'Crunches', '#ffb547']];
  cols.forEach((col, i) => {
    const px = 80 + i * 310;
    x.fillStyle = 'rgba(255,255,255,.05)'; rr(px, 550, 290, 130, 24); x.fill();
    x.fillStyle = col[2]; x.font = font(800, 56); x.fillText(s.t[col[0]].toLocaleString(), px + 24, 605);
    x.fillStyle = '#8b93a7'; x.font = font(600, 28); x.fillText(col[1], px + 24, 650);
  });
  /* best day, streak, goal days */
  const stats = [
    ['Best day', s.t.best ? s.t.best.total.toLocaleString() + ' reps' : 'None yet', s.t.best ? fmtShort(s.t.best.date) : ''],
    ['Best streak', s.t.streak + (s.t.streak === 1 ? ' day' : ' days'), 'goal days in a row'],
    ['Goal days', String(s.t.goalDays), s.t.activeDays + ' active days'],
  ];
  stats.forEach((st, i) => {
    const px = 80 + i * 310;
    x.fillStyle = '#8b93a7'; x.font = font(600, 28); x.fillText(st[0], px, 735);
    x.fillStyle = '#f3efe7'; x.font = font(800, 46); x.fillText(st[1], px, 785);
    x.fillStyle = '#6f7890'; x.font = font(600, 26); x.fillText(st[2], px, 826);
  });
  /* heatmap */
  const g = DB.settings.dailyGoal;
  const top = 880;
  x.fillStyle = '#8b93a7'; x.font = font(600, 28);
  x.fillText(kind === 'month' ? 'Each day this month' : 'Your year', 80, top);
  const level = (k) => {
    const d = dayTotals(k);
    if (dayComplete(k)) return 4;
    if (d.total <= 0) return 0;
    return d.total >= g * 2 ? 3 : d.total >= g ? 2 : 1;
  };
  const shades = ['rgba(255,255,255,.07)', 'rgba(61,220,151,.26)', 'rgba(61,220,151,.48)', 'rgba(61,220,151,.72)', '#3ddc97'];
  if (kind === 'month') {
    const cell = 62, gap = 12;
    const first = s.start.getDay();
    const days = s.end.getDate();
    const gridW = 7 * cell + 6 * gap;
    const left = (W - gridW) / 2;
    const y0 = top + 64;
    x.font = font(600, 22); x.textAlign = 'center'; x.fillStyle = '#6f7890';
    ['S', 'M', 'T', 'W', 'T', 'F', 'S'].forEach((d, i) => x.fillText(d, left + i * (cell + gap) + cell / 2, top + 36));
    for (let d = 1; d <= days; d++) {
      const idx = first + d - 1;
      const px = left + (idx % 7) * (cell + gap);
      const py = y0 + Math.floor(idx / 7) * (cell + gap) * 0.86;
      const k = keyOf(new Date(s.start.getFullYear(), s.start.getMonth(), d));
      x.fillStyle = k > todayKey() ? 'rgba(255,255,255,.03)' : shades[level(k)];
      rr(px, py, cell, cell * 0.86, 12); x.fill();
    }
    x.textAlign = 'left';
  } else {
    const colsN = 53, gap = 4;
    const cell = Math.floor((W - 160 - (colsN - 1) * gap) / colsN);
    const cellH = Math.round(cell * 2.4);
    const gridW = colsN * cell + (colsN - 1) * gap;
    const left = (W - gridW) / 2;
    const start = addDays(s.start, -s.start.getDay());
    const y0 = top + 40;
    for (let w = 0; w < colsN; w++) {
      for (let d = 0; d < 7; d++) {
        const day = addDays(start, w * 7 + d);
        if (day.getFullYear() !== s.start.getFullYear() || day > s.last) continue;
        x.fillStyle = shades[level(keyOf(day))];
        rr(left + w * (cell + gap), y0 + d * (cellH + gap), cell, cellH, 4); x.fill();
      }
    }
  }
  x.textAlign = 'center'; x.fillStyle = '#5d667b'; x.font = font(600, 28);
  x.fillText('daily-100s.pages.dev', W / 2, H - 50);
  x.textAlign = 'left';
  return { canvas: c, file: s.file, stats: s };
}
async function shareRecap(kind) {
  FX.haptic('light');
  const r = recapCanvas(kind);
  if (!r.stats.t.total) { toast('No reps logged ' + (kind === 'month' ? 'this month' : 'this year') + ' yet.'); return; }
  const blob = await new Promise((res) => r.canvas.toBlob(res, 'image/png'));
  const file = new File([blob], r.file, { type: 'image/png' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Daily 100s recap' });
      return;
    }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = r.file;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Recap image saved.');
}
if (document.getElementById('shareMonthBtn')) document.getElementById('shareMonthBtn').addEventListener('click', () => shareRecap('month'));
if (document.getElementById('shareYearBtn')) document.getElementById('shareYearBtn').addEventListener('click', () => shareRecap('year'));
