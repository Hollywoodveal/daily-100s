'use strict';
/* Daily 100s effects: haptics, sounds, confetti, screen wake lock. No dependencies. */

const FX = (() => {
  const reduceMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- haptics ----------
     Android: navigator.vibrate. iPhone Safari has no vibrate API, but toggling a hidden
     <input type="checkbox" switch> plays the system haptic on iOS 18+. */
  let iosSwitch = null;
  function ensureSwitch() {
    if (iosSwitch) return iosSwitch;
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.style.cssText = 'position:fixed;left:-9999px;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    label.appendChild(input);
    document.body.appendChild(label);
    iosSwitch = label;
    return label;
  }
  let hapticsOn = true;
  function haptic(kind) {
    if (!hapticsOn) return;
    const pattern = kind === 'success' ? [18, 60, 28] : kind === 'heavy' ? 30 : 10;
    if (navigator.vibrate) { try { navigator.vibrate(pattern); } catch (e) { /* ignore */ } return; }
    try {
      const sw = ensureSwitch();
      sw.click();
      if (kind === 'success') setTimeout(() => sw.click(), 90);
    } catch (e) { /* ignore */ }
  }

  /* ---------- sound ---------- */
  let ctx = null;
  let soundOn = true;
  function audio() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  /* iOS only allows audio after a touch, so wake the audio context on the first one. */
  window.addEventListener('pointerdown', () => { if (soundOn) audio(); }, { once: true, passive: true });
  function tone(freq, start, dur, vol, type) {
    const a = audio();
    if (!a) return;
    const t0 = a.currentTime + start;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type || 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.18, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(a.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }
  const sounds = {
    tick() { tone(880, 0, 0.08, 0.12, 'square'); },
    go() { tone(660, 0, 0.14); tone(990, 0.15, 0.22); tone(1320, 0.32, 0.3); },
    ring() { tone(784, 0, 0.12); tone(1175, 0.1, 0.2); },
    win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.09, 0.28, 0.16, 'triangle')); },
    rep() { tone(1046, 0, 0.05, 0.1, 'triangle'); },
  };
  function play(name) { if (soundOn && sounds[name]) { try { sounds[name](); } catch (e) { /* ignore */ } } }

  /* ---------- confetti ---------- */
  const COLORS = ['#34d058', '#4da3ff', '#f0b429', '#ff6b6b', '#c084fc', '#ffffff'];
  function confetti(opts) {
    if (reduceMotion()) return;
    const o = Object.assign({ count: 140, spread: 1, originY: 0.35, duration: 2600 }, opts || {});
    const c = document.createElement('canvas');
    c.className = 'confetti';
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = window.innerWidth, H = window.innerHeight;
    c.width = W * dpr; c.height = H * dpr;
    document.body.appendChild(c);
    const g = c.getContext('2d');
    g.scale(dpr, dpr);
    const parts = [];
    for (let i = 0; i < o.count; i++) {
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.9 * o.spread;
      const sp = 7 + Math.random() * 9;
      parts.push({
        x: W / 2 + (Math.random() - 0.5) * 60, y: H * o.originY,
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
        w: 6 + Math.random() * 6, h: 8 + Math.random() * 8,
        r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.35,
        color: COLORS[(Math.random() * COLORS.length) | 0],
      });
    }
    const start = performance.now();
    function frame(now) {
      const t = now - start;
      g.clearRect(0, 0, W, H);
      const fade = Math.max(0, 1 - Math.max(0, t - o.duration * 0.6) / (o.duration * 0.4));
      for (const p of parts) {
        p.vy += 0.32; p.vx *= 0.985; p.vy *= 0.985;
        p.x += p.vx; p.y += p.vy; p.r += p.vr;
        g.save();
        g.globalAlpha = fade;
        g.translate(p.x, p.y);
        g.rotate(p.r);
        g.fillStyle = p.color;
        g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 2)) + 1);
        g.restore();
      }
      if (t < o.duration) requestAnimationFrame(frame);
      else c.remove();
    }
    requestAnimationFrame(frame);
  }

  /* ---------- screen wake lock (keeps the screen on in counter mode) ---------- */
  let lock = null;
  async function keepAwake(on) {
    try {
      if (on && 'wakeLock' in navigator && !lock) {
        lock = await navigator.wakeLock.request('screen');
        lock.addEventListener('release', () => { lock = null; });
      } else if (!on && lock) {
        await lock.release();
        lock = null;
      }
    } catch (e) { lock = null; }
  }

  return {
    haptic, play, confetti, keepAwake,
    setSound(v) { soundOn = !!v; },
    setHaptics(v) { hapticsOn = !!v; },
    reduceMotion,
  };
})();
