// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A part package's interactive bits as the library's parts are made (#6394, phase 3; core/part-check-bits.js checks
// them): an LED's and a display's segments are lamps (lit while their anode is 1 and their cathode 0), a switch and a
// button are inputs whose level drives their pin (a source): Try it, the Board Emulator, the circuit's ports in its HDL
// and the MCP's simulate_drawing take them as the library's (core/circuit-sim.js, core/circuit-io.js). And its test
// vectors run, before it is used: its steps one after another, on its table, its state machine's or module's core
// (within its budget) or its switches; their outcome is said, and shown in its info. Isomorphic module.
import { tableOutputs } from './part-check.js';
import { bitText } from './part-text.js';
import { compile } from './compile.js';
import { liveModel, PACKAGE_BUDGET } from './circuit-live-model.js';

const SEGS = 'abcdefg';

/** A checked part's bits as a part's description: { lamps, inputs, sources, pots, serials, pkgBits } (none: {}). */
export function bitsDef(part) {
  const bits = part.bits ?? [];
  if (!bits.length) return {};
  const n = (name) => part.pins.find((p) => p.name === name).n;
  const lamps = [], inputs = [], sources = [], pots = [], sense = [], serials = [];
  for (const b of bits) {
    if (b.kind === 'led') lamps.push({ name: b.name, a: n(b.anode), k: n(b.cathode) });
    else if (b.kind === 'seg7') {
      const segs = [...b.segments.map((s, i) => [SEGS[i], s]), ...(b.dp ? [['dp', b.dp]] : [])];
      for (const [seg, pin] of segs) lamps.push({ name: `${b.name}_${seg}`, a: n(b.type === 'cathode' ? pin : b.common), k: n(b.type === 'cathode' ? b.common : pin) });
    } else if (b.kind === 'pot') {
      // (a potentiometer, #6513: the analog solver's, its position what the part senses, Try it's − and +)
      pots.push({ name: b.name, a: n(b.ends[0]), w: n(b.wiper), b: n(b.ends[1]), ohms: b.ohms });
      sense.push({ prop: b.name, label: 'Position (%)', unit: '%', min: 0, max: 100, step: 1, default: 50, nudge: 10 });
    } else if (b.kind === 'serial') serials.push({ name: b.name, pin: n(b.pin), baud: b.baud, rows: b.rows, cols: b.cols });   // (#6504)
    else if (b.kind === 'switch' || b.kind === 'button') {
      sources.push({ pin: n(b.pin), input: inputs.length });
      inputs.push({ k: b.name, kind: b.kind === 'button' ? 'momentary' : 'level' });
    }
  }
  return { ...(lamps.length ? { lamps } : {}), ...(inputs.length ? { inputs, sources } : {}), ...(pots.length ? { pots, sense, analog: true } : {}), ...(serials.length ? { serials } : {}), pkgBits: bits.map((b) => ({ ...b })) };
}

/** The texts a circuit's part packages show (`parts`: its parts; `defOf(type)`; `level(id, n)`: a pin's level): {
 *  '<part>.<bit>': text } (none: {}). */
export function shownTexts(parts, defOf, level) {
  const out = {};
  for (const p of parts) {
    const d = defOf(p.type);
    for (const b of (d?.pkgBits ?? []).filter((x) => x.kind === 'text')) out[`${p.id}.${b.name}`] = bitText(b, (name) => level(p.id, d.pins.find((q) => q.name === name).n));
  }
  return out;
}

// a step's outputs from the levels of its inputs (by pin name and bit name): a function of the part's behaviour
export function stepper(part, core) {
  const b = part.behaviour, ins = part.pins.filter((p) => p.dir === 'in'), outs = part.pins.filter((p) => p.dir === 'out');
  if (b.kind === 'table') return (lv) => { const o = tableOutputs(b, b.inputs.map((x) => lv[x] ?? '0')); return Object.fromEntries(b.outputs.map((x, k) => [x, o[k]])); };
  if (b.kind === 'drawn') return (lv) => Object.fromEntries((part.bits ?? []).filter((x) => x.kind === 'switch' || x.kind === 'button').map((x) => [x.pin, lv[x.name] ?? '0']));
  const lib = compile([{ path: `${core.entity}.${core.live === 'verilog' ? 'v' : 'vhd'}`, text: core[core.live] }]);
  const m = liveModel(lib, core.entity, PACKAGE_BUDGET);
  if (m.reason) throw new Error(m.reason);
  return (lv) => {
    const o = m.run(Object.fromEntries(ins.map((p) => [p.name.toLowerCase(), lv[p.name] ?? '0'])));
    const why = m.stopped();
    if (why) throw new Error(why);
    return Object.fromEntries(outs.map((p) => [p.name, o[p.name.toLowerCase()]]));
  };
}

/**
 * A checked part's test vectors run (`core`: its core, a state machine's or a module's): { total, failed: [what each
 * failing step got] } (no tests: null). Each step sets its inputs (those it does not name keep their level, 0 at first),
 * then its expected outputs are compared.
 */
export function runPartTests(part, core = null) {
  if (!part.tests) return null;
  const failed = [];
  let step;
  try { step = stepper(part, core); } catch (e) { return { total: part.tests.length, failed: [`it cannot run: ${e.message}`] }; }
  const lv = {};
  part.tests.forEach((t, i) => {
    Object.assign(lv, t.set);
    let o;
    try { o = step(lv); } catch (e) { failed.push(`step ${i + 1}: it stopped: ${e.message}`); return; }
    const bad = Object.entries(t.expect).filter(([k, v]) => o[k] !== v);
    if (bad.length) failed.push(`step ${i + 1}: ${bad.map(([k, v]) => `${k} is ${o[k] ?? 'X'}, not ${v}`).join(', ')}`);
  });
  return { total: part.tests.length, failed };
}
