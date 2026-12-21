// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An FPGA board's design looked into in a System's run (#8051 phase 3d), as the Board Emulator does: the signals its
// Watch shows (their values after each run, on either engine: the compiled one's nets, the event-driven one's signals),
// the oscilloscope's channels (the event-driven engine's waveforms, the compiled one's probes, #5383: what changed since
// the last run) and its XADC's analog inputs (core/emulate-xadc.js: on either engine, the compiled one's its registers a run
// sets, #9252). A signal is named as the page has it: { path (its whole path from the top), net (its name in the
// netlist: its path less the top's), w }.
// Isomorphic ES module, no DOM.
import * as V from './values.js';
import { engineOf } from './bench-contract.js';
import { xadcInputs, xadcNets, setXadcInput } from './emulate-xadc.js';

const eventOf = (e) => (e?.design && e.sim ? e : null);
const signalOf = (e, s) => e.design.signals?.find((x) => (x.path || x.name) === s.path) ?? null;

/** The values of a node's watched signals now: [V | null] (null: not in its netlist or its design). */
export function watchValues(sim, node, sigs) {
  const e = engineOf(sim.nodes.get(node));
  if (!e) return sigs.map(() => null);
  if (eventOf(e)) return sigs.map((s) => signalOf(e, s)?.val ?? null);
  return sigs.map((s) => {
    const bits = e.model?.nets?.get(s.net);
    return bits && bits.length === s.w ? V.fromInt(e.cs.bits(bits), s.w, false) : null;
  });
}

/** The oscilloscope's channels of a node: [{ t: [ps], v: [V] } | null] each one's value at `from` (ps) and its changes
 *  after; on the compiled engine its probes' (core/bench-sim-compiled.js probeWaves: each value after a cycle's rising
 *  edge, #5383). A channel's waveform recorded from its first call (the event-driven node records its board's signals
 *  only), let go up to now once read. */
export function scopeWaves(sim, node, sigs, from) {
  const c = engineOf(sim.nodes.get(node));
  if (!eventOf(c)) return c?.probeWaves ? c.probeWaves(sigs.map((s) => s?.net ?? null), from) : sigs.map(() => null);
  const e = c;
  return sigs.map((s) => {
    const sig = e && s ? signalOf(e, s) : null;
    if (!sig) return null;
    if (!sig.wave) sig.wave = { t: [e.sim.now], v: [sig.val] };
    const w = sig.wave;
    let k = w.t.length;
    while (k > 0 && w.t[k - 1] > from) k--;
    const out = { t: [from, ...w.t.slice(k)], v: [w.v[Math.max(0, k - 1)], ...w.v.slice(k)] };
    if (w.t.length > 1) { w.t.splice(0, w.t.length - 1); w.v.splice(0, w.v.length - 1); }
    return out;
  });
}

/** An XADC input of a node set from now on, on either engine (#9252: the compiled one's registers, CompiledSim.poke): `inst`
 *  its instance's path (null: the only one; the design's, `adcled.adc`, or the netlist's, `adc`), `what` 'temp' (°C), 'vp'
 *  or 'vaux<k>' (V). Throws when the node has no such XADC. */
export function setXadc(sim, node, inst, what, value) {
  const e = engineOf(sim.nodes.get(node)), ev = eventOf(e);
  const xs = ev ? xadcInputs(e.design) : e?.cs ? xadcNets(e.model) : [];
  const x = inst == null && xs.length === 1 ? xs[0] : xs.find((i) => i.path === inst || (!ev && i.path && String(inst ?? '').endsWith(`.${i.path}`)));
  if (!x) throw new Error(inst == null && xs.length ? `${node}: its XADCs ${xs.map((i) => i.path).join(', ')}: name one (instance)` : `${node}: no XADC${inst == null ? '' : ` '${inst}'`}`);
  // (a VAUX input a circuit's cable sets on the bench is the circuit's, #9268: its pins on the board's analog header)
  const wired = e.header?.wired(what) ?? [];
  if (wired.length) throw new Error(`${node}: ${what} is its circuit's: ${wired.join(' and ')} wired on the bench`);
  setXadcInput(x, what, value, ev ? (sig, val) => e.sim.force(sig, val) : (net, val) => e.cs.poke(net, val.v));
}
