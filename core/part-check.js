// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A part package checked (#6394): a new part of the circuits, with its own behaviour, as a small JSON object of data
// only. Silinx reads it, never runs it: no script, no expression of code, no address it loads. Every package, a
// project's (parts/<id>.silinx-part.json) and the user's library's, goes through this one check before anything uses
// it, and what is kept is what this check wrote back, never the file's text. What it may hold:
//   { "format": "silinx-part", "version": 1, "id": "maj3",            its format, and its id (its file's name)
//     "name": "Majority of three", "number": "MAJ3",                    its name, its part number (on its body)
//     "description": "…", "category": "Logic", "revision": "1.0",      what it is, its Parts panel's group, its revision
//     "source": "…", "author": "…", "licence": "CC-BY-4.0",            where it comes from (texts, shown as texts)
//     "datasheet": "https://…",                                         a link, https: only
//     "footprint": "DIP-8_W7.62mm",                                     a DIP (7.62 or 15.24 mm) or a 2.54 mm pin header
//     "family": "ttl",                                                  how its inputs read a floating pin (ttl, cmos)
//     "pins": [{ "n": 1, "name": "A", "dir": "in" }, …],                at most 64: in, out, inout, vcc, gnd, passive, nc
//     "drawing": "<svg…>",                                              its body seen from above (core/skin-svg.js)
//     "behaviour": { "kind": "drawn" }                                  drawn only, or
//     "behaviour": { "kind": "table", "delay": 20, "inputs": ["A", "B", "C"], "outputs": ["Y"],
//                    "rows": [["11-", "1"], ["1-1", "1"], ["-11", "1"], ["0-0", "0"], ["00-", "0"], ["-00", "0"]] } }
//     or a state machine ("kind": "fsm") or a module of HDL ("kind": "hdl"), #6394 phase 2: core/part-check-logic.js
// Nothing else: a key not listed is refused by its name, each value matched to its grammar, the drawing rebuilt from an
// allow-list (core/skin-svg.js, as a skin's), the sizes bounded. A truth table covers every combination of its inputs
// (- in a row: either level), once: two rows that overlap give the same outputs. A part that behaves (a table, a state
// machine, a module of HDL) is a chip: a DIP, one VCC and one GND pin, an output, its family said. No Node or DOM API.

import { cleanSvg, SkinSvgError } from './skin-svg.js';
import { breaksHdl } from './reserved.js';
import { fsmOf, hdlOf, LogicError } from './part-check-logic.js';
import { bitsOf, testsOf, BitError } from './part-check-bits.js';

export const PART_FORMAT = 'silinx-part';
export const PART_VERSION = 1;
/** The file's extension: parts/<id>.silinx-part.json in a project, <id>.silinx-part.json exported. */
export const PART_EXT = '.silinx-part.json';
/** The most a package may weigh (its text), and the most of each of its lists and texts. */
export const PART_LIMITS = Object.freeze({ bytes: 65536, pins: 64, name: 60, number: 32, text: 300, category: 30, inputs: 10, outputs: 16, rows: 1024, delay: 1000 });
const PIN_DIRS = Object.freeze(['in', 'out', 'inout', 'vcc', 'gnd', 'passive', 'nc']);
const FAMILIES = Object.freeze(['ttl', 'cmos']);
const BEHAVIOURS = Object.freeze(['drawn', 'table', 'fsm', 'hdl']);
// (what a behaving part is called in the reasons)
const WHAT = { table: 'a table', fsm: 'a state machine', hdl: 'a module of HDL' };

export class PartError extends Error {}
const fail = (msg) => { throw new PartError(msg); };

const ID = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;
const PIN_NAME = /^[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)*$/;
const NUMBER = /^[A-Za-z0-9][A-Za-z0-9 ._+\/-]*$/;
const REVISION = /^[0-9A-Za-z][0-9A-Za-z.+-]{0,15}$/;
const DIP = /^DIP-(\d{1,2})_W(7\.62|15\.24)mm$/;
const HEADER = /^PinHeader_([12])x(\d{1,2})_P2\.54mm(?:_Vertical)?$/;
// (a text shown on one line: no control, line or paragraph separator, nor a direction override)
// eslint-disable-next-line no-control-regex
const UNSAFE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;

const plainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
function only(obj, keys, where) {
  if (!plainObject(obj)) fail(`${where} is not an object`);
  for (const k of Object.keys(obj)) if (!keys.includes(k)) fail(`${where} has "${k.slice(0, 40)}", which a part may not have`);
}
function text(v, where, max, { required = false } = {}) {
  if (v === undefined && !required) return undefined;
  if (typeof v !== 'string' || !v.trim() || v.length > max || UNSAFE.test(v)) fail(`${where} is not a text of 1 to ${max} characters on one line`);
  return v.trim();
}
function link(v, where) {
  if (v === undefined) return undefined;
  if (typeof v !== 'string' || v.length > PART_LIMITS.text || UNSAFE.test(v) || /\s/.test(v)) fail(`${where} is not an https: address`);
  let u;
  try { u = new URL(v); } catch { fail(`${where} is not an https: address`); }
  if (u.protocol !== 'https:' || u.username || u.password) fail(`${where} is not an https: address`);
  return u.href;
}

/** A part's identity checked (its id, name, number, and its texts: description, category, revision, source, author,
 *  licence): written back with only what passed, as checkPart reads them; the catalogue's index too (#6563). */
export function checkIdentity(m) {
  if (typeof m.id !== 'string' || m.id.length < 2 || m.id.length > 32 || !ID.test(m.id)) fail('the part\'s "id" is not 2 to 32 lower-case letters, digits and single underscores, starting with a letter');
  const part = { id: m.id, name: text(m.name, '"name"', PART_LIMITS.name, { required: true }) };
  if (typeof m.number !== 'string' || m.number.length > PART_LIMITS.number || !NUMBER.test(m.number.trim())) fail(`"number" is not a part number of 1 to ${PART_LIMITS.number} letters, digits and . _ + / -`);
  part.number = m.number.trim();
  for (const [k, max] of [['description', PART_LIMITS.text], ['category', PART_LIMITS.category], ['source', PART_LIMITS.text], ['author', PART_LIMITS.text], ['licence', PART_LIMITS.number]]) {
    const v = text(m[k], `"${k}"`, max);
    if (v !== undefined) part[k] = v;
  }
  if (m.revision !== undefined) {
    if (typeof m.revision !== 'string' || !REVISION.test(m.revision)) fail('"revision" is not 1 to 16 letters, digits and . + -');
    part.revision = m.revision;
  }
  return part;
}

/** A footprint's name read: { kind: 'dip', pins, rows } or { kind: 'header', rows, cols }; null when it is neither
 *  a DIP of 7.62 or 15.24 mm nor a 2.54 mm pin header of one or two rows. */
export function footprintOf(name) {
  let m = DIP.exec(String(name));
  if (m) { const n = Number(m[1]); return n >= 4 && n <= PART_LIMITS.pins && n % 2 === 0 ? { kind: 'dip', pins: n, rows: m[2] === '7.62' ? 3 : 6 } : null; }
  m = HEADER.exec(String(name));
  if (m) { const r = Number(m[1]), c = Number(m[2]); return c >= 1 && r * c <= PART_LIMITS.pins ? { kind: 'header', rows: r, cols: c, pins: r * c } : null; }
  return null;
}

/** A pin's port in the generated HDL: its name in lower case. */
export const pinPortName = (name) => name.toLowerCase();

function pinsOf(list, fp) {
  if (!Array.isArray(list) || !list.length || list.length > PART_LIMITS.pins) fail(`"pins" is not a list of 1 to ${PART_LIMITS.pins} pins`);
  const pins = [], numbers = new Set(), names = new Map();
  list.forEach((p, i) => {
    const where = `pin ${i + 1}`;
    only(p, ['n', 'name', 'dir'], where);
    if (!Number.isInteger(p.n) || p.n < 1 || p.n > fp.pins) fail(`${where}'s "n" is not a pin of its footprint (1 to ${fp.pins})`);
    if (numbers.has(p.n)) fail(`the pin ${p.n} is listed twice`);
    numbers.add(p.n);
    if (typeof p.name !== 'string' || p.name.length > 16 || !PIN_NAME.test(p.name)) fail(`pin ${p.n}'s "name" is not a name of 1 to 16 letters, digits and single underscores, starting with a letter`);
    const port = pinPortName(p.name);
    if (names.has(port)) fail(`the pins ${names.get(port)} and ${p.n} have the same name, ${p.name}`);
    names.set(port, p.n);
    if (!PIN_DIRS.includes(p.dir)) fail(`pin ${p.n}'s "dir" is not one of ${PIN_DIRS.join(', ')}`);
    pins.push({ n: p.n, name: p.name, dir: p.dir });
  });
  return pins.sort((a, b) => a.n - b.n);
}

// a row's inputs as the combinations they match: [mask of its 0 and 1 places, their levels]
const matchOf = (s) => [...s].reduce(([m, v], c, k) => (c === '-' ? [m, v] : [m | (1 << k), v | (c === '1' ? 1 << k : 0)]), [0, 0]);

function tableOf(b, pins) {
  only(b, ['kind', 'delay', 'inputs', 'outputs', 'rows'], '"behaviour"');
  if (!Number.isInteger(b.delay) || b.delay < 0 || b.delay > PART_LIMITS.delay) fail(`"behaviour.delay" is not a whole number of nanoseconds from 0 to ${PART_LIMITS.delay}`);
  const byName = new Map(pins.map((p) => [p.name, p]));
  const names = (list, dir, max, where) => {
    if (!Array.isArray(list) || !list.length || list.length > max) fail(`"behaviour.${where}" is not a list of 1 to ${max} pins' names`);
    const seen = new Set();
    for (const x of list) {
      const p = typeof x === 'string' ? byName.get(x) : null;
      if (!p) fail(`"behaviour.${where}" has "${String(x).slice(0, 20)}", which is no pin's name`);
      if (p.dir !== dir) fail(`"behaviour.${where}" has ${x}, whose pin ${p.n} is ${p.dir}, not ${dir}`);
      if (seen.has(x)) fail(`"behaviour.${where}" has ${x} twice`);
      seen.add(x);
    }
    return [...list];
  };
  const inputs = names(b.inputs, 'in', PART_LIMITS.inputs, 'inputs'), outputs = names(b.outputs, 'out', PART_LIMITS.outputs, 'outputs');
  const missing = pins.find((p) => p.dir === 'out' && !outputs.includes(p.name));
  if (missing) fail(`the output pin ${missing.n} (${missing.name}) is not in "behaviour.outputs"`);
  if (!Array.isArray(b.rows) || !b.rows.length || b.rows.length > PART_LIMITS.rows) fail(`"behaviour.rows" is not a list of 1 to ${PART_LIMITS.rows} rows`);
  const ni = inputs.length, no = outputs.length, IN = new RegExp(`^[01-]{${ni}}$`), OUT = new RegExp(`^[01]{${no}}$`);
  const rows = b.rows.map((r, i) => {
    if (!Array.isArray(r) || r.length !== 2 || typeof r[0] !== 'string' || typeof r[1] !== 'string') fail(`row ${i + 1} is not a pair ["inputs", "outputs"]`);
    if (!IN.test(r[0])) fail(`row ${i + 1}'s inputs "${r[0].slice(0, 20)}" are not ${ni} of 0, 1 and -`);
    if (!OUT.test(r[1])) fail(`row ${i + 1}'s outputs "${r[1].slice(0, 20)}" are not ${no} of 0 and 1`);
    return [r[0], r[1]];
  });
  // every combination once (#6394: a table says what every input does): its outputs, the first row that has it
  const table = new Array(1 << ni).fill(null), from = new Array(1 << ni);
  const ms = rows.map(([i]) => matchOf(i));
  for (let c = 0; c < 1 << ni; c++) {
    rows.forEach(([, o], k) => {
      if ((c & ms[k][0]) !== ms[k][1]) return;
      if (table[c] == null) { table[c] = o; from[c] = k; } else if (table[c] !== o) fail(`rows ${from[c] + 1} and ${k + 1} both have ${combination(c, ni)}, with other outputs`);
    });
    if (table[c] == null) fail(`no row has the inputs ${combination(c, ni)} (${inputs.join(', ')})`);
  }
  return { kind: 'table', delay: b.delay, inputs, outputs, rows };
}
// (a combination as a row writes it: its first input first)
const combination = (c, n) => Array.from({ length: n }, (_, k) => ((c >> k) & 1)).join('');

/** The outputs of a checked table for its inputs' levels ('0' / '1', in its inputs' order): its outputs' text. */
export function tableOutputs(t, levels) {
  for (const [i, o] of t.rows) if ([...i].every((c, k) => c === '-' || c === levels[k])) return o;
  return null;
}

/** A part package checked: the part as Silinx uses it, every text trimmed, its drawing rebuilt; throws PartError with
 *  the first reason it is refused. */
export function checkPart(m) {
  only(m, ['format', 'version', 'id', 'name', 'number', 'description', 'category', 'revision', 'source', 'author', 'licence', 'datasheet', 'footprint', 'family', 'pins', 'drawing', 'behaviour', 'bits', 'tests'], 'the part');
  if (m.format !== PART_FORMAT) fail(`the part's "format" is not "${PART_FORMAT}"`);
  if (m.version !== PART_VERSION) fail(`the part's "version" is not ${PART_VERSION}`);
  const part = checkIdentity(m);
  const ds = link(m.datasheet, '"datasheet"');
  if (ds) part.datasheet = ds;
  const fp = typeof m.footprint === 'string' ? footprintOf(m.footprint) : null;
  if (!fp) fail(`"footprint" is not a DIP (DIP-8_W7.62mm, 4 to ${PART_LIMITS.pins} pins, 7.62 or 15.24 mm wide) nor a pin header (PinHeader_1x04_P2.54mm, one or two rows)`);
  part.footprint = m.footprint;
  if (m.family !== undefined) {
    if (!FAMILIES.includes(m.family)) fail(`"family" is not one of ${FAMILIES.join(', ')}`);
    part.family = m.family;
  }
  part.pins = pinsOf(m.pins, fp);
  if (m.drawing !== undefined) {
    try { part.drawing = cleanSvg(m.drawing, { what: 'a part\'s drawing' }).svg; } catch (e) { if (e instanceof SkinSvgError) fail(`"drawing": ${e.message}`); throw e; }
  }
  const b = m.behaviour;
  if (!plainObject(b) || !BEHAVIOURS.includes(b.kind)) fail(`"behaviour" is not an object whose "kind" is one of ${BEHAVIOURS.join(', ')}`);
  if (b.kind === 'drawn') { only(b, ['kind'], '"behaviour"'); part.behaviour = { kind: 'drawn' }; }
  else {
    // (a part that behaves is a chip, #6394: a DIP, powered, its pins its ports)
    const what = WHAT[b.kind];
    if (fp.kind !== 'dip') fail(`a part with ${what} is a chip: its footprint a DIP`);
    for (const dir of ['vcc', 'gnd']) if (part.pins.filter((p) => p.dir === dir).length !== 1) fail(`a part with ${what} has one ${dir} pin`);
    const io = part.pins.find((p) => p.dir === 'inout');
    if (io) fail(`a part with ${what} has no inout pin (its pin ${io.n}, ${io.name})`);
    // (its ports, by its pins' names: none a reserved word of VHDL or Verilog, #4770)
    const bad = part.pins.find((p) => (p.dir === 'in' || p.dir === 'out' || p.dir === 'vcc' || p.dir === 'gnd') && (breaksHdl(pinPortName(p.name), 'vhdl') || breaksHdl(pinPortName(p.name), 'verilog')));
    if (bad) fail(`pin ${bad.n}'s name ${bad.name} is a reserved word of VHDL or Verilog`);
    if (!part.family) fail(`a part with ${what} says its "family" (ttl or cmos): how its inputs read a floating pin`);
    if (!part.pins.some((p) => p.dir === 'out')) fail(`a part with ${what} has an output pin`);
    if (b.kind === 'table') part.behaviour = tableOf(b, part.pins);
    else {
      try { part.behaviour = b.kind === 'fsm' ? fsmOf(b, part.pins, PART_LIMITS.delay) : hdlOf(b, PART_LIMITS.delay); } catch (e) { if (e instanceof LogicError) fail(e.message); throw e; }
    }
  }
  // (its interactive bits and its test vectors, #6394 phase 3: core/part-check-bits.js)
  try {
    if (m.bits !== undefined) part.bits = bitsOf(m.bits, part.pins, part.behaviour.kind === 'drawn');
    if (m.tests !== undefined) {
      const bits = (part.bits ?? []).filter((x) => x.kind === 'switch' || x.kind === 'button');
      part.tests = testsOf(m.tests, [...part.pins.filter((p) => p.dir === 'in').map((p) => p.name), ...bits.map((x) => x.name)], part.pins.filter((p) => p.dir === 'out').map((p) => p.name));
    }
  } catch (e) { if (e instanceof BitError) fail(e.message); throw e; }
  return deepFreeze(part);
}
const deepFreeze = (o) => { for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v); return Object.freeze(o); };

/** A package's file (its text) read and checked: the part; throws PartError. */
export function checkPartText(t) {
  if (typeof t !== 'string') fail('the part\'s file is not a text');
  if (new TextEncoder().encode(t).length > PART_LIMITS.bytes) fail(`the part's file is over ${PART_LIMITS.bytes / 1024} KB`);
  let m;
  try { m = JSON.parse(t); } catch (e) { fail(`the part's file is not JSON (${e.message})`); }
  return checkPart(m);
}

/** A checked part written back as its package (only what passed). */
export function manifestOf(part) {
  const m = { format: PART_FORMAT, version: PART_VERSION };
  for (const k of ['id', 'name', 'number', 'description', 'category', 'revision', 'source', 'author', 'licence', 'datasheet', 'footprint', 'family']) if (part[k] !== undefined) m[k] = part[k];
  m.pins = part.pins.map((p) => ({ n: p.n, name: p.name, dir: p.dir }));
  if (part.drawing) m.drawing = part.drawing;
  const b = part.behaviour;
  // (only what the check wrote back: a copy of its plain values)
  m.behaviour = JSON.parse(JSON.stringify(b));
  if (part.bits) m.bits = JSON.parse(JSON.stringify(part.bits));
  if (part.tests) m.tests = JSON.parse(JSON.stringify(part.tests));
  return m;
}

// a value on one line, JSON's with a space after each comma and colon of its own (not those in its strings)
const inline = (v) => (Array.isArray(v) ? `[${v.map(inline).join(', ')}]` : v && typeof v === 'object'
  ? (Object.keys(v).length ? `{ ${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${inline(x)}`).join(', ')} }` : '{}') : JSON.stringify(v));
/** A checked part's file: its package as JSON (a key a line, a pin, a row of its table, a state and a transition a line
 *  each), and its file's name. */
export function partFile(part) {
  const m = manifestOf(part), J = JSON.stringify;
  const list = (v, ind) => `[\n${v.map((x) => `${ind}  ${inline(x)}`).join(',\n')}\n${ind}]`;
  const value = (k, v) => {
    if (k === 'pins' || k === 'bits' || k === 'tests') return list(v, '  ');
    if (k !== 'behaviour') return J(v);
    const b = Object.entries(v).map(([bk, bv]) => `    ${J(bk)}: ${['rows', 'states', 'transitions'].includes(bk) ? list(bv, '    ') : inline(bv)}`);
    return `{\n${b.join(',\n')}\n  }`;
  };
  return { name: `${part.id}${PART_EXT}`, text: `{\n${Object.entries(m).map(([k, v]) => `  ${J(k)}: ${value(k, v)}`).join(',\n')}\n}\n` };
}
