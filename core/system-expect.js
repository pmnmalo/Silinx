// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A stimulus file's assertions (#6555, #6541's phase 2b, core/system-stimulus.js): what a run must show at its times, so that
// a Simulate run checks a program as a test bench checks a design. Its `expect` list:
//
//   expect: [{ node, pin, value (0, 1 or 'z'), at_ns }      a pin's level on the board then (core/system-waves.js's:
//                                                           what the node drives, else what reaches it)
//          | { terminal, text, at_ns }]                     the text a terminal has received by then (among it)
//
// Each is a step of the run (core/system-stimulus.js runSteps): the run to its time, then checked: its result a message of
// the scheduler's log, `assert` (as expected: the console's line, the MCP's) or `error` (not: an ERROR). Isomorphic module.
import { engineOf } from './system-contract.js';

// a time in ns as it is said: 250 ns, 1.5 µs, 2 ms
export function nsText(ns) {
  const f = (v, u) => `${+v.toFixed(3)} ${u}`;
  return ns < 1e3 ? f(ns, 'ns') : ns < 1e6 ? f(ns / 1e3, 'µs') : f(ns / 1e6, 'ms');
}
const levelText = v => (v == null ? 'z' : String(v));

/** The stimulus's expectations as steps: [{ t (ps), expect: { i, node, pin, value } | { i, terminal, text } }]. `nodes`
 *  the run's nodes (the scheduler's: their pins), `terminals` its terminals' ids, `end` the run's time (ps). Throws an
 *  Error naming the one that cannot be. */
export function expectSteps(list, { nodes = new Map(), terminals = [], end = Infinity } = {}) {
  if (list != null && !Array.isArray(list)) throw new Error('expect: a list');
  return (list || []).map((x, i) => {
    const ns = Number(x?.at_ns ?? 0), t = ns * 1e3;
    if (!(t >= 0) || t > end) throw new Error(`expect[${i}]: at_ns from 0 to the run's time`);
    if (x?.terminal != null) {
      if (!terminals.includes(x.terminal)) throw new Error(`expect[${i}]: no terminal '${x.terminal}' in the System (${terminals.join(', ') || 'none'})`);
      if (typeof x.text !== 'string' || !x.text) throw new Error(`expect[${i}]: its text, a string`);
      return { t, expect: { i, ns, terminal: x.terminal, text: x.text } };
    }
    const a = nodes.get(x?.node);
    if (!a) throw new Error(`expect[${i}]: no node '${x?.node}' in the run (${[...nodes.keys()].join(', ') || 'none'})`);
    const pin = String(x.pin ?? '');
    const pins = [...new Set([...a.outputs, ...a.inputs])];
    if (!pins.includes(pin)) throw new Error(`expect[${i}]: no pin '${x.pin}' of ${x.node} (${pins.slice(0, 12).join(', ')}${pins.length > 12 ? '…' : ''})`);
    const value = x.value === 'z' || x.value === 'Z' ? null : x.value === 0 || x.value === 1 ? x.value : undefined;
    if (value === undefined) throw new Error(`expect[${i}]: its value, 0, 1 or 'z'`);
    return { t, expect: { i, ns, node: x.node, pin, value } };
  });
}

/** A pin's level on the board now (`sim` the scheduler): what its node drives; an input, or one it only pulls up, what
 *  reaches it (its link's, or what holds it from outside), else its pull-up; null: floating. */
export function pinLevelNow(sim, node, pin) {
  const a = sim.nodes.get(node), key = `${node}.${pin}`;
  const own = a.value(pin), weak = !!engineOf(a).pulled?.(pin);
  if (own != null && !weak) return own;
  const link = sim.drivenBy.get(key), held = sim.held?.get(key);
  const outside = link ? link.trace.at(-1) : held ? held.at(-1) : null;
  return outside ?? own ?? null;
}

// a terminal's text received so far
const received = term => new TextDecoder().decode(new Uint8Array((term.received || []).filter(b => !b.error).map(b => b.byte)));

/** The expectation `x` (expectSteps' step's) checked now in the run (`run`: { sim, terminals }): its result in the
 *  scheduler's log (`assert` as expected, `error` not). */
export function checkExpect(run, x) {
  const at = nsText(x.ns);
  let ok, text;
  if (x.terminal != null) {
    const got = received(run.terminals.get(x.terminal));
    ok = got.includes(x.text);
    text = ok ? `expect[${x.i}]: terminal ${x.terminal} has received ${JSON.stringify(x.text)} by ${at}, as expected`
      : `expect[${x.i}]: terminal ${x.terminal} has not received ${JSON.stringify(x.text)} by ${at} (it has ${JSON.stringify(got.slice(-40))})`;
  } else {
    const v = pinLevelNow(run.sim, x.node, x.pin);
    ok = v === x.value;
    text = ok ? `expect[${x.i}]: ${x.node}.${x.pin} is ${levelText(v)} at ${at}, as expected`
      : `expect[${x.i}]: ${x.node}.${x.pin} is ${levelText(v)} at ${at}, not ${levelText(x.value)}`;
  }
  run.sim.log.push({ node: 'stimulus', kind: ok ? 'assert' : 'error', text, time: run.sim.now });
  return ok;
}
