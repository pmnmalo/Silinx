// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A bench's clock source above CLOCK_HZ.max (#11163: the 50 MHz oscillator beside a bare FPGA chip) is the clock of the
// FPGA whose pin it is wired to: the device's engine runs at its frequency, as at a board's own oscillator's, and no edge of it is
// an event of the circuit, unless something else is on its net (an LED, an IC, an oscilloscope), which then sees each one. The
// slower ones stay events of the circuit, in real time. Here too: the frequency a design is written for (its CLK_HZ), and
// what is said when its clock source gives another. Isomorphic module, no DOM.
import { CLOCK_HZ } from './circuit-parts.js';
import { circuitNets } from './circuit-net.js';
import { clockText } from './circuit-clocks.js';
import { portName } from './circuit-io.js';

const CLOCK_NAME = /clk|clock|osc/i;

/** The frequency (Hz) a design is written for: its top's generic CLK_HZ (`params`: its elaborated ones), or null. */
export function writtenHz(params) {
  const p = (params ?? []).find((x) => /^clk_hz$/i.test(x.name)), v = Number(p?.value?.v ?? p?.value);
  return p && v > 0 ? v : null;
}

/** writtenHz of each node's design (`designs`: { node: elaborated }): { node: Hz or null }. */
export const writtenClocks = (designs) => Object.fromEntries(Object.entries(designs).map(([id, d]) => [id, writtenHz(d?.top?.params)]));

/** The clock sources of the circuit `m`: [{ part, hz, to: [pin], others: [part's name] }] (`pins`: its pins of the nodes,
 *  core/bench-circuit.js circuitNodePins'; `isFpga(node)`; to: the FPGAs' inputs it is wired to; others: what else is on its net). */
function clockSources(m, pins, isFpga) {
  const clocks = m.parts.filter((p) => p.type === 'clock');
  if (!clocks.length) return [];
  const { nets, pinNet } = circuitNets(m), name = (id) => { const p = m.parts.find((x) => x.id === id); return p ? portName(p) : id; };
  return clocks.map((part) => {
    const k = pinNet.get(`${part.id}.1`), to = pins.filter((q) => q.to === 'node' && isFpga(q.node) && pinNet.get(`${q.part}.${q.n}`) === k);
    const on = new Set((nets[k]?.pins ?? []).map((q) => q.part).filter((id) => id !== part.id && !to.some((q) => q.part === id)));
    return { part, hz: part.hz ?? CLOCK_HZ.default, to, others: [...on].map(name) };
  });
}

/**
 * The devices' own clocks among a circuit node's sources: `fpga` the plan's ([{ id, clock }]), each with no clock of its
 * board's given the source's ({ port, period, hz, source: its name }); returns { taken (the pins no wire goes to, by their
 * names), still (the clock sources that do not tick in the circuit: nothing there reads them) }.
 */
export function takeOwnClocks(m, pins, fpga) {
  const taken = new Set(), still = [], sources = clockSources(m, pins, (id) => fpga.some((f) => f.id === id)).filter((s) => s.hz > CLOCK_HZ.max);
  // (a design of two sources: its clock the one on a port named so, the first)
  const all = sources.flatMap((s) => s.to.map((q) => ({ s, q }))).sort((a, b) => CLOCK_NAME.test(b.q.nodePin) - CLOCK_NAME.test(a.q.nodePin));
  for (const { s, q } of all) {
    const f = fpga.find((x) => x.id === q.node);
    if (f.clock.port || /\[/.test(q.nodePin)) continue;
    f.clock = { port: q.nodePin, period: Math.round(1e12 / s.hz), hz: s.hz, source: portName(s.part) };
    taken.add(q.name);
  }
  for (const s of sources) if (!s.others.length && s.to.every((q) => taken.has(q.name))) still.push(s.part.id);
  return { taken, still };
}

/**
 * What is said of a circuit's clock sources: one that gives an FPGA another frequency than its design is written for (`written`:
 * { node: Hz }, writtenHz's; `isFpga(node)`), and one above CLOCK_HZ.max with other parts on its net, each of its edges an event: [text].
 */
export function sourceNotes(m, pins, isFpga, written = {}) {
  return clockSources(m, pins, isFpga).flatMap(({ part, hz, to, others }) => {
    const name = portName(part), out = [];
    for (const q of to) {
      const w = written?.[q.node];
      if (!w || !CLOCK_NAME.test(q.nodePin) || Math.abs(hz - w) <= w / 1000) continue;
      const k = hz < w ? w / hz : hz / w;
      out.push(`${q.node}: its clock source ${name} is at ${clockText(hz)}, its design is written for ${clockText(w)} (CLK_HZ): it runs ${Number(k.toPrecision(3)).toLocaleString('en-US')} times too ${hz < w ? 'slowly' : 'fast'}; set the source's Frequency to ${clockText(w)}`);
    }
    if (hz > CLOCK_HZ.max && others.length) out.push(`${name}: a clock source of ${clockText(hz)} wired to ${others.join(', ')}: each of its edges is an event of the circuit, and the bench runs far slower than real time`);
    return out;
  });
}
