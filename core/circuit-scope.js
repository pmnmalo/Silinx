// A circuit's oscilloscope (#5383, the analog and digital roadmap #5387): a part with two probes, CH1 and CH2, each the
// voltage of the net its lead touches against GND (a logic net's at its levels' volts, an analog net's solved:
// core/circuit-analog.js), recorded while trying the circuit (core/scope.js's traces) and shown on its screen from its
// trigger over its time base, its measurements under it. Its settings saved in its Properties, and set by its front
// panel's keys on the bench (#8799, scopeKeyProps: an edit undone as any): its time base (`tdiv`, s a division), each
// channel's scale (`vdiv` CH1's, `vdiv2` CH2's, CH1's while it is not set; V a division), on or off (`on1`, `on2`) and
// position (`pos1`, `pos2`: its 0 V in divisions above the screen's bottom), its trigger's source (`source`, 1 or 2),
// level (`level`, V), edge (`edge`, rise or fall) and mode (`mode`: auto, normal, single). Each trace a step's (its
// voltage held to its next sample: a logic net's at its events, an analog one's at the solver's steps of 50 mV at most).
// Isomorphic module.
import { createTrace, triggerTime, measure, turnKnob, TIMEBASES, VSCALES, TRIGGER_MODES, DIVS, POSITION, LEVELS } from './scope.js';

const pin = (n, name, dx, dy) => ({ n, name, dir: 'analog', dx, dy });
// (its case above its leads, as web/js/circuit-draw-scope.js draws it: `size`, the editor's Fit)
export const OSCILLOSCOPE = { type: 'oscilloscope', title: 'Oscilloscope', kind: 'meter', instrument: true, prefix: 'OSC', pins: [pin(1, 'CH1', 0, 0), pin(2, 'CH2', 1, 0)], size: { x0: -6, y0: -20.3, x1: 7.2, y1: 0 } };
const SCOPE_DEFAULTS = { tdiv: 1e-3, vdiv: 1, source: 1, level: 1.5, edge: 'rise', mode: 'auto' };

/** A scope's settings normalized: each in its range (a time base and a scale the nearest of theirs), else its default. */
export function scopeSettings(p = {}) {
  const near = (list, v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? list.reduce((a, b) => (Math.abs(Math.log(b / v)) < Math.abs(Math.log(a / v)) ? b : a)) : null);
  const lv = Number(p.level), vdiv = near(VSCALES, p.vdiv) ?? SCOPE_DEFAULTS.vdiv;
  const pos = (x) => (x != null && Number.isFinite(Number(x)) ? Math.min(POSITION.max, Math.max(POSITION.min, Math.round(Number(x) / POSITION.step) * POSITION.step)) : POSITION.default);
  return {
    tdiv: near(TIMEBASES, p.tdiv) ?? SCOPE_DEFAULTS.tdiv, vdiv, vdiv2: near(VSCALES, p.vdiv2) ?? vdiv,
    on1: p.on1 !== false, on2: p.on2 !== false, pos1: pos(p.pos1), pos2: pos(p.pos2),
    source: Number(p.source) === 2 ? 2 : 1, level: Number.isFinite(lv) ? Math.min(LEVELS.max, Math.max(LEVELS.min, Math.round(lv * 100) / 100)) : SCOPE_DEFAULTS.level,
    edge: p.edge === 'fall' ? 'fall' : 'rise', mode: TRIGGER_MODES.includes(p.mode) ? p.mode : SCOPE_DEFAULTS.mode,
  };
}
/** A setting's refusal (edit_circuit's set, the Properties, try_it's steps), or null. */
export function scopeSettingError(k, v) {
  if (k === 'tdiv' && !TIMEBASES.includes(Number(v))) return `tdiv: a time base of ${TIMEBASES.join(', ')} s a division`;
  if ((k === 'vdiv' || k === 'vdiv2') && !VSCALES.includes(Number(v))) return `${k}: a scale of ${VSCALES.join(', ')} V a division`;
  if ((k === 'on1' || k === 'on2') && typeof v !== 'boolean') return `${k}: CH${k.slice(-1)} on (true) or off (false)`;
  if ((k === 'pos1' || k === 'pos2') && !(Number.isFinite(Number(v)) && Number(v) >= POSITION.min && Number(v) <= POSITION.max && Number.isInteger(Number(v) / POSITION.step))) return `${k}: CH${k.slice(-1)}'s 0 V from ${POSITION.min} to ${POSITION.max} divisions above the screen's bottom, by ${POSITION.step}`;
  if (k === 'source' && ![1, 2].includes(Number(v))) return 'source: the trigger\'s channel, 1 or 2';
  if (k === 'level' && !(Number.isFinite(Number(v)) && Number(v) >= LEVELS.min && Number(v) <= LEVELS.max)) return `level: the trigger's level from ${LEVELS.min} to ${LEVELS.max} V`;
  if (k === 'edge' && !['rise', 'fall'].includes(v)) return 'edge: rise or fall';
  if (k === 'mode' && !TRIGGER_MODES.includes(v)) return `mode: ${TRIGGER_MODES.join(', ')}`;
  return null;
}
export const SCOPE_PROPS = ['tdiv', 'vdiv', 'vdiv2', 'on1', 'on2', 'pos1', 'pos2', 'source', 'level', 'edge', 'mode'];
/** A setting as a part keeps it (a number, a boolean, a name). */
export const scopeValue = (k, v) => (['edge', 'mode'].includes(k) ? v : ['on1', 'on2'].includes(k) ? v === true || v === 'true' : Number(v));

/**
 * The settings a front-panel key (`input`, core/scope.js turnKnob's) of the scope part `p` sets on the bench (#8799): { prop:
 * value } of those it changes (a scale both channels', CH2's following CH1's no longer), as its Properties set them
 * (core/circuit-edit.js setPartProps: one undoable edit); null when it changes none (a key at its end), or `input` no key.
 */
export function scopeKeyProps(p, input) {
  if (typeof input !== 'string' || !input.startsWith('scope-') || input === 'scope-screen') return null;
  const was = scopeSettings(p), st = { ...was };
  turnKnob(st, input);
  const out = Object.fromEntries(SCOPE_PROPS.filter((k) => st[k] !== was[k]).map((k) => [k, st[k]]));
  if (out.vdiv != null && p.vdiv2 == null) out.vdiv2 = was.vdiv2;
  return Object.keys(out).length ? out : null;
}

/**
 * The circuit's scopes recorded: { scopes: [{ id, ch: [trace, trace], joined: [CH1's lead joined, CH2's] }], sample(sim)
 * (each probe's voltage now, called after each of the simulation's updates: createCircuitSim's onUpdate), screen(id,
 * settings, now), rearm(id); drain() and feed(data): a run's samples sent to where its screens are drawn (#8799: the bench's
 * whole run, from its worker to the page) }.
 */
export function createScopeRecorder(m) {
  const scopes = m.parts.filter((p) => p.type === 'oscilloscope').map((p) => ({ id: p.id, part: p, ch: [createTrace({ step: true }), createTrace({ step: true })], joined: [false, false], frozen: null, sent: [-Infinity, -Infinity] }));
  const has = (sim, id, n) => { const net = sim.nets.pinNet.get(`${id}.${n}`), x = sim.nets.nets[net]; return x && (x.pins.length > 1 || x.wires.length) ? net : null; };
  let nets = null;
  return {
    scopes,
    sample(sim, ns) {
      if (!nets) { nets = scopes.map((s) => [has(sim, s.id, 1), has(sim, s.id, 2)]); scopes.forEach((s, i) => { s.joined = nets[i].map((n) => n != null); }); }
      scopes.forEach((s, i) => s.ch.forEach((tr, k) => { const net = nets[i][k]; if (net != null) tr.add(ns * 1e-9, sim.volts(net)); }));
    },
    /** Each scope's samples since the last drain: { id: { joined, ch: [{ t, v }, { t, v }] } } (the last one sent again:
     *  a sample changed at its time; at most `most` a channel, the latest). */
    drain(most = 50000) {
      return Object.fromEntries(scopes.map((s) => [s.id, { joined: [...s.joined], ch: s.ch.map((tr, k) => {
        let i = tr.t.length;
        while (i > 0 && tr.t[i - 1] >= s.sent[k]) i--;
        i = Math.max(i, tr.t.length - most);
        if (tr.t.length) s.sent[k] = tr.t[tr.t.length - 1];
        return { t: tr.t.slice(i), v: tr.v.slice(i) };
      }) }]));
    },
    /** drain()'s samples recorded here (a page's copy of a run's scopes). */
    feed(data) {
      for (const s of scopes) {
        const d = data?.[s.id];
        if (!d) continue;
        s.joined = d.joined.map(Boolean);
        d.ch.forEach((c, k) => { for (let i = 0; i < c.t.length; i++) s.ch[k].add(c.t[i], c.v[i]); });
      }
    },
    /** Its recordings cleared (a run started again). */
    clear() { for (const s of scopes) { s.ch.forEach((tr) => tr.clear()); s.frozen = null; s.sent = [-Infinity, -Infinity]; } },
    /**
     * A scope's screen at `now` (s): { t0, t1 (its window), trig (the trigger's time, or null), waiting (normal and single
     * with no trigger yet), ch: [{ t, v, on (its lead joined and the channel on) }], m: [its measurements over the window] }.
     */
    screen(id, settings, now) {
      const s = scopes.find((x) => x.id === id), st = scopeSettings(settings), span = st.tdiv * DIVS;
      if (s.frozen && st.mode === 'single') return s.frozen;
      const src = s.ch[st.source - 1];
      // (the trigger at the screen's left edge, a tenth in: its last edge a screen before now)
      const trig = triggerTime(src, st, now, span * 0.9);
      let t0 = trig != null ? trig - span * 0.1 : now - span;
      const waiting = trig == null && st.mode !== 'auto';
      if (waiting) t0 = now - span;
      const t1 = t0 + span, on = [st.on1, st.on2];
      const out = { t0, t1, trig, waiting, ch: s.ch.map((tr, k) => ({ ...(waiting ? { t: [], v: [] } : tr.window(t0, t1)), on: s.joined[k] && on[k] })),
        m: s.ch.map((tr) => (waiting || !tr.t.length ? null : measure(tr, t0, t1))) };
      if (st.mode === 'single' && trig != null) s.frozen = out;
      return out;
    },
    /** a single sweep armed again */
    rearm(id) { const s = scopes.find((x) => x.id === id); if (s) s.frozen = null; },
  };
}
