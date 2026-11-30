// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A part package's state machine or module of HDL as its chip's core (#6394, phase 2; core/part-check-logic.js checks
// their grammar): the core of an IC written in HDL, as the library's (core/circuit-hdl-core.js, core/circuit-live-model.js
// coreModel), so that Try it runs it, the circuit's VHDL and Verilog instantiate it (simulated and synthesized) and Check
// Circuit says what keeps it from running. A state machine is written by Silinx's FSM generator (core/fsm-hdl.js, its
// conditions parsed and written again, never copied), its ports the chip's pins in lower case; a module of HDL is the
// package's own, translated into the circuit's other language (core/translate.js). Before a package is used its core is
// compiled, its ports matched to the pins, and run in Silinx's own HDL simulator (no file, no host, no network) within its
// budget, every combination of its inputs: one that does not compile, elaborate, settle or stop as a part's is refused
// with the reason. Isomorphic module.
import { generateFsm, fsmErrors, normalizeFsm } from './fsm.js';
import { translateSource } from './translate.js';
import { compile, elaborate } from './compile.js';
import { liveModel, PACKAGE_BUDGET } from './circuit-live-model.js';

const low = (s) => s.toLowerCase();
/** How long a package's trial may run in all (ms): every combination of its inputs, each within its budget. */
const TRIAL_MS = 2000;

/** A state machine's behaviour as an FSM document of Silinx's, its names its pins' and states' in lower case. */
function fsmModel(part) {
  const b = part.behaviour, special = new Set([b.clock, b.reset.pin]);
  return normalizeFsm({
    name: `${part.id}_fsm`, clock: low(b.clock), reset: { name: low(b.reset.pin), active: b.reset.active, sync: b.reset.sync }, encoding: b.encoding ?? 'binary',
    inputs: part.pins.filter((p) => p.dir === 'in' && !special.has(p.name)).map((p) => ({ name: low(p.name), width: 1 })),
    outputs: part.pins.filter((p) => p.dir === 'out').map((p) => ({ name: low(p.name), width: 1, default: '0' })),
    states: b.states.map((s, i) => ({ id: `s${i + 1}`, name: s.name, x: 0, y: 0, outputs: Object.fromEntries(Object.entries(s.outputs).map(([k, v]) => [low(k), v])) })),
    transitions: b.transitions.map((t, i) => ({ id: `t${i + 1}`, from: `s${b.states.findIndex((s) => s.name === t.from) + 1}`, to: `s${b.states.findIndex((s) => s.name === t.to) + 1}`,
      cond: low(t.cond ?? ''), outputs: Object.fromEntries(Object.entries(t.outputs ?? {}).map(([k, v]) => [low(k), v])) })),
    initial: `s${b.states.findIndex((s) => s.name === b.initial) + 1}`,
  });
}

// a source's text without its first comment lines (a generator's or a translator's header)
const body = (text) => text.split('\n').filter((l, i, a) => !a.slice(0, i + 1).every((x) => /^\s*(--|\/\/)/.test(x) || !x.trim())).join('\n').trim();

/** Why a module of HDL's source does not compile (its first error), or null. */
export function compileProblem(b) {
  const lib = compile([{ path: `${b.module}.${b.language === 'vhdl' ? 'vhd' : 'v'}`, text: b.source }]);
  return lib.errors.length ? `its module does not compile: ${lib.errors[0].line ? `line ${lib.errors[0].line}: ` : ''}${lib.errors[0].message}` : null;
}

// its clocked lines noted for the lint of the circuit's HDL: the chip's pins are read as the chip reads them (a 74LS
// input floating high) before its core takes them, its clock too, as the library's ICs' (core/circuit-model-counters.js)
const EDGE = { vhdl: /\bprocess\b|rising_edge|falling_edge|'event/i, verilog: /\b(?:posedge|negedge)\b/ };
const NOTE = { vhdl: '-- silinx: ignore data-as-clock (the part\'s pins read as the chip reads them)', verilog: '// silinx: ignore data-as-clock (the part\'s pins read as the chip reads them)' };
const clockNoted = (text, lang) => text.split('\n').flatMap((l) => (EDGE[lang].test(l) ? [`${l.match(/^\s*/)[0]}${NOTE[lang]}`, l] : [l])).join('\n');

/** A part's core: { entity, vhdl, verilog, live (the language it runs in) }; throws an Error, its reason, when its state
 *  machine has an error or its module cannot be translated. */
export function logicCore(part) {
  const b = part.behaviour;
  if (b.kind === 'fsm') {
    const m = fsmModel(part), errs = fsmErrors(m);
    if (errs.length) throw new Error(`its state machine: ${errs[0].message}`);
    return { entity: m.name, vhdl: clockNoted(body(generateFsm(m, 'vhdl').code), 'vhdl'), verilog: clockNoted(body(generateFsm(m, 'verilog').code), 'verilog'), live: 'vhdl' };
  }
  const other = b.language === 'vhdl' ? 'verilog' : 'vhdl';
  const r = translateSource(b.source, { path: `${b.module}.${b.language === 'vhdl' ? 'vhd' : 'v'}`, to: other });
  if (!r.ok) throw new Error(`its module cannot be translated to ${other === 'vhdl' ? 'VHDL' : 'Verilog'}: ${r.errors.map((e) => `${e.line ? `line ${e.line}: ` : ''}${e.message}`).join('; ')}`);
  return { entity: b.module, [b.language]: clockNoted(b.source.trim(), b.language), [other]: clockNoted(body(r.text), other), live: b.language };
}

/** The text a core runs from, and its file's name. */
const liveSource = (core) => ({ path: `${core.entity}.${core.live === 'vhdl' ? 'vhd' : 'v'}`, text: core[core.live] });

/**
 * Why a part's core may not run as its chip's (compiled, elaborated, its ports its pins' in lower case, one bit each,
 * run within its budget for every combination of its inputs), or null.
 */
export function logicProblem(part, core) {
  const lib = compile([liveSource(core)]);
  if (lib.errors.length) return `its module does not compile: ${lib.errors[0].message}`;
  let design;
  try { design = elaborate(lib, core.entity); } catch (e) { return `its module ${core.entity} cannot be elaborated: ${e.message}`; }
  const bad = (design.diags || []).find((d) => (d.severity || 'error') === 'error');
  if (bad) return `its module ${core.entity} cannot be elaborated: ${bad.message}`;
  if (!design.top) return `no module ${core.entity} in its source`;
  const ports = new Map(design.top.ports.map((p) => [low(String(p.name)), p]));
  const ins = part.pins.filter((p) => p.dir === 'in'), outs = part.pins.filter((p) => p.dir === 'out');
  for (const p of [...ins, ...outs]) {
    const q = ports.get(low(p.name));
    if (!q) return `its module ${core.entity} has no port ${low(p.name)} (its pin ${p.n}, ${p.name})`;
    if (q.dir !== p.dir) return `its module ${core.entity}'s port ${low(p.name)} is ${q.dir === 'inout' ? 'inout' : `an ${q.dir === 'in' ? 'input' : 'output'}`}, its pin ${p.n} ${p.dir === 'in' ? 'an input' : 'an output'}`;
    if ((q.t?.w ?? 1) !== 1) return `its module ${core.entity}'s port ${low(p.name)} is ${q.t.w} bits wide, a pin one`;
  }
  for (const name of ports.keys()) if (![...ins, ...outs].some((p) => low(p.name) === name)) return `its module ${core.entity}'s port ${name} is no input or output pin of the part`;
  // (run: started, then each combination of its inputs, within its budget and the trial's)
  const m = liveModel(lib, core.entity, PACKAGE_BUDGET);
  if (m.reason) return `its module ${core.entity} cannot run: ${m.reason}`;
  const t0 = Date.now(), n = Math.min(ins.length, 10);
  for (let c = 0; c < 1 << n; c++) {
    const levels = Object.fromEntries(ins.map((p, k) => [low(p.name), k < n ? String((c >> k) & 1) : '0']));
    m.run(levels);
    const why = m.stopped();
    if (why) return `its module ${core.entity} stops with ${ins.map((p) => `${p.name}=${levels[low(p.name)]}`).join(', ')}: ${why}`;
    if (Date.now() - t0 > TRIAL_MS) return `its module ${core.entity} takes more than ${TRIAL_MS / 1000} s to run through its inputs`;
  }
  return null;
}
