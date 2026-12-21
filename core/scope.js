// An oscilloscope (#5383, the analog and digital roadmap #5387): its channels' voltages against time, recorded as they
// change (a logic net's at its events, a step; an analog net's at the solver's steps, a line between them), shown from
// its trigger (a channel's edge through a level: auto, normal or single) over its time base (seconds a division, ten
// divisions), its cursors, and its measurements of a channel: its period and frequency, its duty cycle, its minimum,
// maximum and peak-to-peak, its mean, its rise and fall times (10 % to 90 %). Isomorphic module: the circuit editor's
// Try it (web/js/circuit-scope.js), an FPGA's box on the bench (web/js/emulator-scope.js) and the MCP server's try_it use it.

export const DIVS = 10;                                  // (divisions across its screen)
/** Its time bases (s a division): 1-2-5 from 10 ns (an FPGA's signals in the Board Emulator, #5383) to 1 s. */
export const TIMEBASES = [1e-8, 2e-8, 5e-8, 1e-7, 2e-7, 5e-7, 1e-6, 2e-6, 5e-6, 1e-5, 2e-5, 5e-5, 1e-4, 2e-4, 5e-4, 1e-3, 2e-3, 5e-3, 1e-2, 2e-2, 5e-2, 0.1, 0.2, 0.5, 1];
/** Its vertical scales (V a division), 8 divisions high. */
export const VSCALES = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5];
export const TRIGGER_MODES = ['auto', 'normal', 'single'];

/**
 * A trace: [t (s)…] and [v (V)…], each sample kept while the voltage changes (`step`: a logic net's, its value held to
 * the next sample; else a line between samples). add(t, v) appends; at(t) its voltage then; window(t0, t1) its samples
 * between them (the one before t0 first).
 */
export function createTrace({ step = false, keep = 200000 } = {}) {
  const t = [], v = [];
  return {
    step, t, v,
    add(time, volts) {
      const n = t.length;
      if (n && time < t[n - 1]) return;
      if (n && v[n - 1] === volts && (step || (n > 1 && v[n - 2] === volts))) { if (!step) t[n - 1] = time; return; }   // (flat: the last sample moved on)
      if (n && time === t[n - 1]) { v[n - 1] = volts; return; }
      t.push(time); v.push(volts);
      if (t.length > keep * 1.25) { t.splice(0, t.length - keep); v.splice(0, v.length - keep); }   // (its oldest dropped, a quarter at a time)
    },
    at(time) {
      const i = before(t, time);
      if (i < 0) return NaN;
      if (step || i === t.length - 1) return v[i];
      const f = (time - t[i]) / (t[i + 1] - t[i]);
      return v[i] + f * (v[i + 1] - v[i]);
    },
    window(t0, t1) {
      const i = Math.max(0, before(t, t0)), j = before(t, t1);
      return { t: t.slice(i, j + 2), v: v.slice(i, j + 2) };
    },
    get end() { return t.length ? t[t.length - 1] : NaN; },
    clear() { t.length = 0; v.length = 0; },
  };
}
// the index of the last sample at or before `time`, -1 none
function before(t, time) {
  let lo = 0, hi = t.length - 1, r = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (t[m] <= time) { r = m; lo = m + 1; } else hi = m - 1; }
  return r;
}

/** The times a trace crosses `level` between t0 and t1, rising (+1) or falling (-1): [{ t, dir }], each interpolated
 *  (a step's at its sample). */
export function crossings(tr, level, t0 = -Infinity, t1 = Infinity) {
  const out = [];
  for (let i = 1; i < tr.t.length; i++) {
    const a = tr.v[i - 1], b = tr.v[i];
    if (!Number.isFinite(a) || !Number.isFinite(b) || (a < level) === (b < level)) continue;
    const t = tr.step ? tr.t[i] : tr.t[i - 1] + (level - a) / (b - a) * (tr.t[i] - tr.t[i - 1]);
    if (t >= t0 && t <= t1) out.push({ t, dir: b > a ? 1 : -1 });
  }
  return out;
}

/**
 * The trigger's time: the last `edge` ('rise', 'fall') of `tr` through `level` at least a screen before `now` (so that
 * the screen after it is recorded), or null (none: auto shows the last screen, normal and single wait).
 */
export function triggerTime(tr, { level, edge = 'rise' }, now, span) {
  const w = tr.window ? tr.window(now - 20 * span, now) : tr;   // (the last twenty screens searched)
  const xs = crossings({ ...w, step: tr.step }, level, -Infinity, now - span).filter((x) => x.dir === (edge === 'fall' ? -1 : 1));
  return xs.length ? xs[xs.length - 1].t : null;
}

/**
 * A channel's measurements over [t0, t1]: { min, max, vpp, mean, period, frequency, duty, rise, fall } (s, Hz, %, V;
 * null what cannot be measured: a period needs two rising crossings of the middle, a rise its 10 % and 90 %).
 */
export function measure(tr, t0, t1) {
  const w = tr.window(t0, t1);
  const sub = { t: w.t.map((x) => Math.min(t1, Math.max(t0, x))), v: w.v, step: tr.step };
  const vs = sub.v.filter(Number.isFinite);
  if (!vs.length) return { min: null, max: null, vpp: null, mean: null, period: null, frequency: null, duty: null, rise: null, fall: null };
  // (a loop, not Math.min(...vs): a screen may hold more samples than a call takes arguments, #5705)
  let min = Infinity, max = -Infinity;
  for (const v of vs) { if (v < min) min = v; if (v > max) max = v; }
  const vpp = max - min;
  // the mean: the trace's integral over the window (a step's held, a line's trapezoid) over its length
  let area = 0;
  for (let i = 0; i < sub.t.length; i++) {
    const a = Math.max(t0, sub.t[i]), b = i + 1 < sub.t.length ? sub.t[i + 1] : t1;
    if (b <= a) continue;
    const va = sub.v[i], vb = tr.step || i + 1 >= sub.t.length ? va : sub.v[i + 1];
    area += (b - a) * (va + vb) / 2;
  }
  const mean = t1 > t0 ? area / (t1 - t0) : vs[0];
  const out = { min, max, vpp, mean, period: null, frequency: null, duty: null, rise: null, fall: null };
  if (vpp < 1e-3) return out;
  const mid = min + vpp / 2, lo = min + vpp * 0.1, hi = min + vpp * 0.9;
  const tr2 = { t: w.t, v: w.v, step: tr.step };   // (the crossings at their own times, those in the window kept)
  const ups = crossings(tr2, mid, t0, t1).filter((x) => x.dir > 0).map((x) => x.t), downs = crossings(tr2, mid, t0, t1).filter((x) => x.dir < 0).map((x) => x.t);
  if (ups.length >= 2) {
    out.period = (ups[ups.length - 1] - ups[0]) / (ups.length - 1);
    out.frequency = 1 / out.period;
    const d = downs.find((x) => x > ups[0]);
    if (d != null && d < ups[1]) out.duty = (d - ups[0]) / (ups[1] - ups[0]) * 100;
  }
  // a rise: from its 10 % to its 90 % (the first one in the window); a fall the other way
  const edges = (level, dir) => crossings(tr2, level, t0, t1).filter((x) => x.dir === dir).map((x) => x.t);
  const l1 = edges(lo, 1), h1 = edges(hi, 1), h2 = edges(hi, -1), l2 = edges(lo, -1);
  const pair = (a, b) => { for (const x of a) { const y = b.find((z) => z >= x); if (y != null) return y - x; } return null; };
  out.rise = pair(l1, h1);
  out.fall = pair(h2, l2);
  return out;
}

/** A measurement said: 1.25 ms, 800 Hz, 50 %, 3.3 V. */
export function measureText(m) {
  // (its three digits first: 999.99 Hz is 1 kHz)
  const si = (v0, u) => { if (v0 == null) return '–'; const v = Number(v0.toPrecision(3)), a = Math.abs(v); const [p, f] = a >= 1e6 ? ['M', 1e6] : a >= 1e3 ? ['k', 1e3] : a >= 1 || a === 0 ? ['', 1] : a >= 1e-3 ? ['m', 1e-3] : a >= 1e-6 ? ['µ', 1e-6] : ['n', 1e-9]; return `${Number((v / f).toPrecision(3))} ${p}${u}`; };
  return { vpp: si(m.vpp, 'V'), min: si(m.min, 'V'), max: si(m.max, 'V'), mean: si(m.mean, 'V'), period: si(m.period, 's'), frequency: si(m.frequency, 'Hz'),
    duty: m.duty == null ? '–' : `${Number(m.duty.toPrecision(3))} %`, rise: si(m.rise, 's'), fall: si(m.fall, 's') };
}

/**
 * A knob of a scope turned (#5383, the circuit editor's and the Board Emulator's): `st` its settings changed in place by
 * `input` (scope-t-up / -down its time base, scope-v-up / -down CH1's scale, scope-v2-up / -down CH2's (#8799),
 * scope-ch1 / scope-ch2 a channel on or off, scope-p1-up / -down and scope-p2-up / -down a channel's position by half a
 * division, scope-l-up / -down its trigger's level by 0.1 V, scope-source, scope-edge, scope-mode), each within its
 * range; true when its time base changed (its cursors then cleared).
 */
export function turnKnob(st, input) {
  const step = (list, x, d) => list[Math.min(list.length - 1, Math.max(0, list.indexOf(x) + d))];
  const within = (x, lo, hi) => Math.min(hi, Math.max(lo, Math.round(x * 100) / 100));
  const up = /-up$/.test(input) ? 1 : -1;
  if (input === 'scope-t-up' || input === 'scope-t-down') { st.tdiv = step(TIMEBASES, st.tdiv, up); return true; }
  if (input === 'scope-v-up' || input === 'scope-v-down') st.vdiv = step(VSCALES, st.vdiv, up);
  else if (input === 'scope-v2-up' || input === 'scope-v2-down') st.vdiv2 = step(VSCALES, st.vdiv2 ?? st.vdiv, up);
  else if (input === 'scope-ch1' || input === 'scope-ch2') { const k = `on${input.slice(-1)}`; st[k] = st[k] === false; }
  else if (/^scope-p[12]-(up|down)$/.test(input)) { const k = `pos${input[7]}`; st[k] = within((st[k] ?? POSITION.default) + up * POSITION.step, POSITION.min, POSITION.max); }
  else if (input === 'scope-l-up' || input === 'scope-l-down') st.level = within(st.level + up * 0.1, LEVELS.min, LEVELS.max);
  else if (input === 'scope-source') st.source = st.source === 1 ? 2 : 1;
  else if (input === 'scope-edge') st.edge = st.edge === 'rise' ? 'fall' : 'rise';
  else if (input === 'scope-mode') st.mode = TRIGGER_MODES[(TRIGGER_MODES.indexOf(st.mode) + 1) % TRIGGER_MODES.length];
  return false;
}
/** A channel's position (#8799): its 0 V in divisions above the screen's bottom, half a division a click. */
export const POSITION = { min: 0, max: 8, step: 0.5, default: 2 };
/** The trigger's level's range (V). */
export const LEVELS = { min: -20, max: 20 };

/**
 * A logic signal's waveform as a trace (#5383, the Board Emulator's): its changes ({ t: [ps…], v: [values] }, a
 * simulator's) from `from` (s) on, the one before it first, each level at `volts` (a 1: the board's I/O, 3.3 V; an
 * unknown one: NaN); a vector's `bit` (its bit in the value, #6812), else its bit 0.
 */
export function waveTrace(wave, from, volts = 3.3, bit = 0) {
  const tr = createTrace({ step: true });
  if (!wave?.t.length) return tr;
  const ps = from * 1e12, b = BigInt(bit);
  let lo = 0, hi = wave.t.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (wave.t[m] <= ps) lo = m; else hi = m - 1; }
  for (let i = lo; i < wave.t.length; i++) {
    const v = wave.v[i];
    tr.add(wave.t[i] * 1e-12, v == null || Array.isArray(v) || ((v.x >> b) & 1n) ? NaN : ((v.v >> b) & 1n) ? volts : 0);
  }
  return tr;
}

/**
 * A screen of two traces (#5383: an FPGA's box's oscilloscope, on the page and in try_it) at `now` (s), on `st` (scopeSettings'):
 * { t0, t1 (its window), trig (the trigger's time, or null), waiting (normal and single with no trigger yet), ch: [{ t, v, on }],
 * m: [each channel's measurements over the window, or null] }; a channel with no trace (null): none.
 */
export function scopeScreen(tr, st, now) {
  const span = st.tdiv * DIVS, on = [st.on1, st.on2];
  const src = tr[st.source - 1];
  const trig = src ? triggerTime(src, st, now, span * 0.9) : null;
  const waiting = trig == null && st.mode !== 'auto';
  const t0 = trig != null && !waiting ? trig - span * 0.1 : now - span, t1 = t0 + span;
  return { t0, t1, trig: waiting ? null : trig, waiting, ch: tr.map((x, k) => (x && !waiting ? { ...x.window(t0, t1), on: on[k] } : { t: [], v: [], on: !!x && on[k] })),
    m: tr.map((x) => (x && !waiting && x.t.length ? measure(x, t0, t1) : null)) };
}
