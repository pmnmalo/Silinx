// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A part package's sequential behaviours checked (#6394, phase 2; core/part-check.js reads the rest): a state machine
// and a module of HDL, each a value of its grammar, bounded. What they mean (an FSM's conditions and codes, a module's
// ports and its run) is checked by core/part-package.js, with Silinx's FSM generator and HDL simulator. What it may hold:
//   { "kind": "fsm", "delay": 20, "clock": "CLK", "reset": { "pin": "RST", "active": "high", "sync": true },
//     "encoding": "binary", "initial": "IDLE",
//     "states": [{ "name": "IDLE", "outputs": { "Y": "0" } }, …],              at most 64
//     "transitions": [{ "from": "IDLE", "to": "RUN", "cond": "GO & !STOP", "outputs": { … } }, …] }   at most 512
//   { "kind": "hdl", "delay": 20, "language": "vhdl", "module": "counter4", "source": "library ieee; …" }   32 KB at most
// A module of HDL reads nothing but its ports: no system task but $signed, $unsigned, $clog2 and $bits, no compiler
// directive but `timescale, no file (VHDL's file, textio), no library but ieee's, std's and work. A Verilog module's
// and a VHDL entity's ports are its pins' names in lower case. No Node or DOM API.
import { breaksHdl } from './reserved.js';

export const LOGIC_LIMITS = Object.freeze({ states: 64, transitions: 512, cond: 200, source: 32768 });
const NAME = /^[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)*$/;
const COND = /^[A-Za-z0-9_ !&|^~()'=]*$/;
const ENCODINGS = ['binary', 'gray', 'onehot', 'enum'];

export class LogicError extends Error {}
const fail = (msg) => { throw new LogicError(msg); };
const plainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
function only(obj, keys, where) {
  if (!plainObject(obj)) fail(`${where} is not an object`);
  for (const k of Object.keys(obj)) if (!keys.includes(k)) fail(`${where} has "${k.slice(0, 40)}", which a part may not have`);
}
const hdlSafe = (n) => !breaksHdl(n.toLowerCase(), 'vhdl') && !breaksHdl(n.toLowerCase(), 'verilog');

/** A behaviour's delay: a whole number of nanoseconds. */
function delayOf(b, max) {
  if (!Number.isInteger(b.delay) || b.delay < 0 || b.delay > max) fail(`"behaviour.delay" is not a whole number of nanoseconds from 0 to ${max}`);
  return b.delay;
}

// a pin of the part by its name, of a direction
function pinNamed(pins, name, dir, where) {
  const p = typeof name === 'string' ? pins.find((x) => x.name === name) : null;
  if (!p) fail(`${where} "${String(name).slice(0, 20)}" is no pin's name`);
  if (p.dir !== dir) fail(`${where} ${name} is the pin ${p.n}, ${p.dir}, not ${dir}`);
  return p.name;
}
// a state's or a transition's outputs: { output pin: '0' | '1' }
function outputsOf(o, pins, where) {
  if (o === undefined) return {};
  if (!plainObject(o)) fail(`${where} is not an object of the outputs' levels`);
  const out = {};
  for (const [k, v] of Object.entries(o)) {
    pinNamed(pins, k, 'out', `${where}'s output`);
    if (v !== '0' && v !== '1') fail(`${where}'s ${k} is not "0" or "1"`);
    out[k] = v;
  }
  return out;
}

/** A state machine's behaviour checked: written back with only what passed; throws LogicError. */
export function fsmOf(b, pins, maxDelay) {
  only(b, ['kind', 'delay', 'clock', 'reset', 'encoding', 'initial', 'states', 'transitions'], '"behaviour"');
  const f = { kind: 'fsm', delay: delayOf(b, maxDelay), clock: pinNamed(pins, b.clock, 'in', '"behaviour.clock"') };
  // (its reset: required, a chip's state known from its first clock)
  {
    only(b.reset, ['pin', 'active', 'sync'], '"behaviour.reset"');
    const pin = pinNamed(pins, b.reset.pin, 'in', '"behaviour.reset.pin"');
    if (pin === f.clock) fail('"behaviour.reset.pin" is its clock');
    if (b.reset.active !== 'high' && b.reset.active !== 'low') fail('"behaviour.reset.active" is not high or low');
    if (typeof b.reset.sync !== 'boolean') fail('"behaviour.reset.sync" is not true or false');
    f.reset = { pin, active: b.reset.active, sync: b.reset.sync };
  }
  if (b.encoding !== undefined) {
    if (!ENCODINGS.includes(b.encoding)) fail(`"behaviour.encoding" is not one of ${ENCODINGS.join(', ')}`);
    f.encoding = b.encoding;
  }
  if (!Array.isArray(b.states) || !b.states.length || b.states.length > LOGIC_LIMITS.states) fail(`"behaviour.states" is not a list of 1 to ${LOGIC_LIMITS.states} states`);
  const names = new Set(), lower = new Set(pins.map((p) => p.name.toLowerCase()));
  f.states = b.states.map((s, i) => {
    only(s, ['name', 'outputs'], `state ${i + 1}`);
    if (typeof s.name !== 'string' || s.name.length > 16 || !NAME.test(s.name) || !hdlSafe(s.name)) fail(`state ${i + 1}'s "name" is not a name of 1 to 16 letters, digits and single underscores, starting with a letter, nor a reserved word of VHDL or Verilog`);
    if (names.has(s.name.toLowerCase())) fail(`the state ${s.name} is listed twice`);
    if (lower.has(s.name.toLowerCase())) fail(`the state ${s.name} has a pin's name`);
    names.add(s.name.toLowerCase());
    return { name: s.name, outputs: outputsOf(s.outputs, pins, `state ${s.name}`) };
  });
  const state = (n, where) => { const s = f.states.find((x) => x.name === n); if (!s) fail(`${where} "${String(n).slice(0, 20)}" is no state's name`); return s.name; };
  f.initial = state(b.initial, '"behaviour.initial"');
  if (!Array.isArray(b.transitions) || b.transitions.length > LOGIC_LIMITS.transitions) fail(`"behaviour.transitions" is not a list of at most ${LOGIC_LIMITS.transitions} transitions`);
  f.transitions = b.transitions.map((t, i) => {
    only(t, ['from', 'to', 'cond', 'outputs'], `transition ${i + 1}`);
    const x = { from: state(t.from, `transition ${i + 1}'s "from"`), to: state(t.to, `transition ${i + 1}'s "to"`) };
    if (t.cond !== undefined) {
      if (typeof t.cond !== 'string' || t.cond.length > LOGIC_LIMITS.cond || !COND.test(t.cond)) fail(`transition ${i + 1}'s "cond" is not a condition of at most ${LOGIC_LIMITS.cond} characters (its inputs' names, 0, 1, ! ~ & | ^ = ' and parentheses)`);
      if (t.cond.trim()) x.cond = t.cond.trim();
    }
    const o = outputsOf(t.outputs, pins, `transition ${i + 1}`);
    if (Object.keys(o).length) x.outputs = o;
    return x;
  });
  return f;
}

// a source's text with its comments and strings blanked (VHDL's -- and Verilog's // and /* */, "…"): what is code
function codeOf(text, lang) {
  const re = lang === 'vhdl' ? /--[^\n]*|"(?:[^"\n]|"")*"/g : /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:[^"\\\n]|\\.)*"/g;
  return text.replace(re, (m) => m.replace(/[^\n]/g, ' '));
}
const SYSTEM_OK = new Set(['$signed', '$unsigned', '$clog2', '$bits']);
const LIBRARIES_OK = new Set(['ieee', 'std', 'work']);

/** Why a module's source may not be a part's (a task, a directive, a file, a library it may not use), or null. */
export function hdlProblem(text, lang) {
  const code = codeOf(text, lang), line = (i) => code.slice(0, i).split('\n').length;
  if (lang === 'verilog') {
    for (const m of code.matchAll(/\$[A-Za-z_][A-Za-z0-9_$]*/g)) if (!SYSTEM_OK.has(m[0])) return `its line ${line(m.index)} calls ${m[0]}: a part's module calls no system task but ${[...SYSTEM_OK].join(', ')}`;
    for (const m of code.matchAll(/`([A-Za-z_][A-Za-z0-9_]*)/g)) if (m[1] !== 'timescale') return `its line ${line(m.index)} has the directive \`${m[1]}: a part's module has none but \`timescale`;
    return null;
  }
  const lower = code.toLowerCase();
  for (const m of lower.matchAll(/\b(textio|file|std\.env)\b/g)) return `its line ${line(m.index)} uses ${m[1]}: a part's module reads and writes no file and does not stop the simulation`;
  for (const m of lower.matchAll(/\blibrary\s+([a-z][a-z0-9_]*(?:\s*,\s*[a-z][a-z0-9_]*)*)/g)) {
    const bad = m[1].split(/\s*,\s*/).find((n) => !LIBRARIES_OK.has(n));
    if (bad) return `its line ${line(m.index)} uses the library ${bad}: a part's module uses none but ieee's`;
  }
  return null;
}

/** A module of HDL's behaviour checked: written back with only what passed; throws LogicError. */
export function hdlOf(b, maxDelay) {
  only(b, ['kind', 'delay', 'language', 'module', 'source'], '"behaviour"');
  const h = { kind: 'hdl', delay: delayOf(b, maxDelay) };
  if (b.language !== 'vhdl' && b.language !== 'verilog') fail('"behaviour.language" is not vhdl or verilog');
  h.language = b.language;
  if (typeof b.module !== 'string' || b.module.length > 32 || !NAME.test(b.module) || !hdlSafe(b.module)) fail('"behaviour.module" is not a name of 1 to 32 letters, digits and single underscores, starting with a letter, nor a reserved word of VHDL or Verilog');
  h.module = b.module;
  if (typeof b.source !== 'string' || !b.source.trim()) fail('"behaviour.source" is not the module\'s text');
  if (new TextEncoder().encode(b.source).length > LOGIC_LIMITS.source) fail(`"behaviour.source" is over ${LOGIC_LIMITS.source / 1024} KB`);
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(b.source)) fail('"behaviour.source" has a control or direction-override character');
  const why = hdlProblem(b.source, b.language);
  if (why) fail(`"behaviour.source": ${why}`);
  h.source = b.source;
  return h;
}
