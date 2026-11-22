/* Daily 100s backend, served by Cloudflare Pages Functions at /api/*.
 *
 *   GET  /api/health              -> { ok, db }
 *   GET  /api/sync                -> { data, updated }       (Authorization: Bearer <sync code>)
 *   PUT  /api/sync                -> { updated }             body { data }
 *   GET  /api/push/key            -> { key }                 VAPID public key
 *   POST /api/push/subscribe      body { sub, time, tz, syncId }
 *   POST /api/push/unsubscribe    body { endpoint }
 *   POST /api/push/test           body { endpoint }
 *   GET  /api/push/tick           sends any reminders that are due (called every 15 min by GitHub Actions)
 *
 * Storage is the D1 database bound as DB (see wrangler.toml). Sync rows are keyed by a SHA-256 of
 * the sync code, so the code itself never reaches the database. Pushes carry no payload, so no
 * message encryption is needed; the service worker shows the notification text itself.
 */

const MAX_BODY = 2 * 1024 * 1024;

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

const b64url = (buf) => {
  let s = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const utf8 = (s) => new TextEncoder().encode(s);

export async function sha256hex(s) {
  const h = await crypto.subtle.digest('SHA-256', utf8(s));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export function normalizeCode(code) {
  return String(code || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
}

async function readJson(request) {
  const len = Number(request.headers.get('content-length') || 0);
  if (len > MAX_BODY) throw new HttpError(413, 'too large');
  const text = await request.text();
  if (text.length > MAX_BODY) throw new HttpError(413, 'too large');
  try { return JSON.parse(text); } catch (e) { throw new HttpError(400, 'bad json'); }
}
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

/* ---------- sync ---------- */
async function syncId(request) {
  const auth = request.headers.get('authorization') || '';
  const code = normalizeCode(auth.replace(/^Bearer\s+/i, ''));
  if (code.length < 20) throw new HttpError(401, 'missing or short sync code');
  return sha256hex(code);
}
async function getSync(env, request) {
  const id = await syncId(request);
  const row = await env.DB.prepare('SELECT data, updated FROM sync WHERE id = ?').bind(id).first();
  if (!row) return json({ error: 'not found' }, 404);
  return json({ data: JSON.parse(row.data), updated: row.updated });
}
async function putSync(env, request) {
  const id = await syncId(request);
  const body = await readJson(request);
  if (!body || typeof body.data !== 'object' || Array.isArray(body.data) || !Array.isArray(body.data.sets)) {
    throw new HttpError(400, 'data must be a Daily 100s object');
  }
  const updated = Date.now();
  await env.DB.prepare(
    'INSERT INTO sync (id, data, updated) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated = excluded.updated'
  ).bind(id, JSON.stringify(body.data), updated).run();
  return json({ updated });
}

/* ---------- VAPID ---------- */
export async function vapidKeys(env) {
  const row = await env.DB.prepare("SELECT v FROM config WHERE k = 'vapid'").first();
  if (row) return JSON.parse(row.v);
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const pub = b64url(await crypto.subtle.exportKey('raw', pair.publicKey));
  const keys = { jwk, pub };
  /* INSERT OR IGNORE + re-read: if two requests race, both end up with the same stored pair. */
  await env.DB.prepare("INSERT OR IGNORE INTO config (k, v) VALUES ('vapid', ?)").bind(JSON.stringify(keys)).run();
  const again = await env.DB.prepare("SELECT v FROM config WHERE k = 'vapid'").first();
  return JSON.parse(again.v);
}
export async function vapidAuth(keys, endpoint, subject) {
  const aud = new URL(endpoint).origin;
  const header = b64url(utf8(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64url(utf8(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })));
  const key = await crypto.subtle.importKey('jwk', keys.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8(header + '.' + claims));
  return 'vapid t=' + header + '.' + claims + '.' + b64url(sig) + ', k=' + keys.pub;
}
async function sendPush(env, endpoint, subject, fetcher = fetch) {
  const keys = await vapidKeys(env);
  const res = await fetcher(endpoint, {
    method: 'POST',
    headers: { Authorization: await vapidAuth(keys, endpoint, subject), TTL: '43200', Urgency: 'normal', 'Content-Length': '0' },
  });
  return res.status;
}

/* ---------- reminder logic ---------- */
export function localParts(tz, now = new Date()) {
  let fmt;
  try {
    fmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  } catch (e) {
    fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  }
  const p = Object.fromEntries(fmt.formatToParts(now).map((x) => [x.type, x.value]));
  return { date: p.year + '-' + p.month + '-' + p.day, hhmm: p.hour + ':' + p.minute };
}
const PARENT = { pushups: 'pushups', wide: 'pushups', diamond: 'pushups', squats: 'squats', jump: 'squats', crunches: 'crunches' };
export function dayDone(data, date) {
  if (!data || !Array.isArray(data.sets)) return false;
  const info = (data.days || {})[date] || {};
  if (info.rest || info.freeze) return true;
  const g = (data.settings && data.settings.dailyGoal) || 100;
  const t = { pushups: 0, squats: 0, crunches: 0 };
  for (const s of data.sets) if (s.date === date && PARENT[s.ex]) t[PARENT[s.ex]] += Number(s.reps) || 0;
  return t.pushups >= g && t.squats >= g && t.crunches >= g;
}

async function tick(env, origin, now = new Date(), fetcher = fetch) {
  const { results } = await env.DB.prepare('SELECT endpoint, time, tz, sync_id, last_sent FROM push_subs').all();
  const out = { checked: results.length, sent: 0, skippedDone: 0, removed: 0, failed: 0 };
  for (const r of results) {
    const lp = localParts(r.tz, now);
    if (r.last_sent === lp.date || lp.hhmm < r.time) continue;
    let done = false;
    if (r.sync_id) {
      const row = await env.DB.prepare('SELECT data FROM sync WHERE id = ?').bind(r.sync_id).first();
      if (row) { try { done = dayDone(JSON.parse(row.data), lp.date); } catch (e) { /* ignore */ } }
    }
    if (done) {
      out.skippedDone++;
    } else {
      let status = 0;
      try { status = await sendPush(env, r.endpoint, origin, fetcher); } catch (e) { status = 0; }
      if (status === 404 || status === 410) {
        await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(r.endpoint).run();
        out.removed++;
        continue;
      }
      if (status < 200 || status >= 300) { out.failed++; continue; } /* retry on the next tick */
      out.sent++;
    }
    await env.DB.prepare('UPDATE push_subs SET last_sent = ? WHERE endpoint = ?').bind(lp.date, r.endpoint).run();
  }
  return out;
}

function validEndpoint(ep) {
  try {
    const u = new URL(ep);
    return u.protocol === 'https:' && ep.length < 1000;
  } catch (e) { return false; }
}

/* ---------- router ---------- */
export async function handle(request, env, fetcher = fetch) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  const m = request.method;
  if (path === '/api/health') return json({ ok: true, db: !!env.DB });
  if (!env.DB) return json({ error: 'database not configured' }, 503);

  if (path === '/api/sync' && m === 'GET') return getSync(env, request);
  if (path === '/api/sync' && m === 'PUT') return putSync(env, request);

  if (path === '/api/push/key' && m === 'GET') return json({ key: (await vapidKeys(env)).pub });

  if (path === '/api/push/subscribe' && m === 'POST') {
    const b = await readJson(request);
    const sub = b && b.sub;
    if (!sub || !validEndpoint(sub.endpoint)) throw new HttpError(400, 'bad subscription');
    const time = /^\d\d:\d\d$/.test(b.time) ? b.time : '07:00';
    const tz = typeof b.tz === 'string' && b.tz.length < 64 ? b.tz : 'UTC';
    const sid = typeof b.syncId === 'string' && /^[0-9a-f]{64}$/.test(b.syncId) ? b.syncId : null;
    /* If the reminder time moves later than now, allow it to fire again today. */
    await env.DB.prepare(
      'INSERT INTO push_subs (endpoint, sub, time, tz, sync_id, last_sent, created) VALUES (?, ?, ?, ?, ?, NULL, ?) ' +
      'ON CONFLICT(endpoint) DO UPDATE SET sub = excluded.sub, time = excluded.time, tz = excluded.tz, sync_id = excluded.sync_id, ' +
      'last_sent = CASE WHEN push_subs.time <> excluded.time THEN NULL ELSE push_subs.last_sent END'
    ).bind(sub.endpoint, JSON.stringify(sub), time, tz, sid, Date.now()).run();
    return json({ ok: true });
  }
  if (path === '/api/push/unsubscribe' && m === 'POST') {
    const b = await readJson(request);
    await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(String(b && b.endpoint)).run();
    return json({ ok: true });
  }
  if (path === '/api/push/test' && m === 'POST') {
    const b = await readJson(request);
    const row = await env.DB.prepare('SELECT endpoint FROM push_subs WHERE endpoint = ?').bind(String(b && b.endpoint)).first();
    if (!row) throw new HttpError(404, 'not subscribed');
    const status = await sendPush(env, row.endpoint, url.origin, fetcher);
    return json({ ok: status >= 200 && status < 300, status });
  }
  if (path === '/api/push/tick' && (m === 'GET' || m === 'POST')) {
    return json(await tick(env, url.origin, new Date(), fetcher));
  }
  return json({ error: 'not found' }, 404);
}

export async function onRequest(context) {
  try {
    return await handle(context.request, context.env);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    return json({ error: 'server error' }, 500);
  }
}
