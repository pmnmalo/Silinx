// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A part package's interactive bits and its test vectors checked (#6394, phase 3; core/part-check.js reads the rest).
// The bits are of a closed set, each bound to the part's pins, with no code: what the library's own parts are made of
// (core/circuit-parts.js: lamps, inputs, sources), so that Try it, the Board Emulator and the circuit's HDL take them as
// theirs. What it may hold:
//   "bits": [
//     { "kind": "led", "name": "pwr", "anode": "OUT", "cathode": "GND", "color": "red", "at": [1, -1] },
//     { "kind": "seg7", "name": "d", "segments": ["SA", "SB", "SC", "SD", "SE", "SF", "SG"], "dp": "DP", "common": "COM", "type": "cathode", "at": [2, -1] },
//     { "kind": "switch", "name": "s", "pin": "OUT", "at": [0, -1] },     a level: the pin 1 while on, 0 while off
//     { "kind": "button", "name": "b", "pin": "OUT", "at": [0, -1] },     momentary: the pin 1 while pressed
//     { "kind": "text", "name": "st", "pins": ["OPEN"], "texts": { "0": "CLOSED", "1": "OPEN" }, "at": [0, -2] } ]
//                                                                        the text of its pins' levels (#6503)
//     { "kind": "pot", "name": "knob", "ends": ["VCC", "GND"], "wiper": "OUT", "ohms": 10000, "at": [1, -2] }
//                                         a potentiometer, an analog input: its position in Try it's − and + (#6513)
//     { "kind": "serial", "name": "term", "pin": "RX", "baud": 9600, "rows": 2, "cols": 16, "at": [0, -3] }
//                                         a serial text display: the characters it receives on its pin, 8N1 (#6504)
//   "tests": [{ "set": { "A": "1", "B": "0" }, "expect": { "Y": "1" } }, …]   steps, one after another (a clock's too)
// An LED or a display reads its pins (lit while its anode is 1 and its cathode 0); a switch or a button drives its pin,
// one of the part's outputs, so a part drawn only (a chip's outputs are its behaviour's). At most 16 bits and 256 test
// steps; a bit's place (at) in steps of the 0.1-inch grid from pin 1, as its pins. No Node or DOM API.
import { BAUDS } from './uart.js';

const BIT_LIMITS = Object.freeze({ bits: 16, tests: 256 });
const BIT_KINDS = ['led', 'seg7', 'switch', 'button', 'text', 'pot', 'serial'];
const TEXT_MAX = 16;
// (a text shown on one line: no control, line or paragraph separator, nor a direction override)
// eslint-disable-next-line no-control-regex
const UNSAFE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
const COLORS = ['red', 'green', 'yellow', 'blue', 'white'];
const NAME = /^[a-z][a-z0-9]{0,7}$/;

export class BitError extends Error {}
const fail = (msg) => { throw new BitError(msg); };
const plainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
function only(obj, keys, where) {
  if (!plainObject(obj)) fail(`${where} is not an object`);
  for (const k of Object.keys(obj)) if (!keys.includes(k)) fail(`${where} has "${k.slice(0, 40)}", which a part may not have`);
}
const pinOf = (pins, name, where) => {
  const p = typeof name === 'string' ? pins.find((x) => x.name === name) : null;
  if (!p) fail(`${where} "${String(name).slice(0, 20)}" is no pin's name`);
  return p;
};
// a place on the grid, in half steps, near the part
const placeOf = (v, where) => {
  if (!Array.isArray(v) || v.length !== 2 || !v.every((x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 40 && Number.isInteger(x * 2))) fail(`${where}'s "at" is not [x, y] in half steps of the grid, from -40 to 40`);
  return [v[0], v[1]];
};

/** A part's bits checked (`pins` its pins, `drawn` whether it is drawn only): written back with only what passed. */
export function bitsOf(list, pins, drawn) {
  if (!Array.isArray(list) || list.length > BIT_LIMITS.bits) fail(`"bits" is not a list of at most ${BIT_LIMITS.bits} bits`);
  const names = new Set(), driven = new Set();
  return list.map((b, i) => {
    const where = `bit ${i + 1}`;
    if (!plainObject(b) || !BIT_KINDS.includes(b.kind)) fail(`${where} is not an object whose "kind" is one of ${BIT_KINDS.join(', ')}`);
    if (typeof b.name !== 'string' || !NAME.test(b.name)) fail(`${where}'s "name" is not 1 to 8 lower-case letters and digits, starting with a letter`);
    if (names.has(b.name)) fail(`the bit ${b.name} is listed twice`);
    names.add(b.name);
    const at = placeOf(b.at, `bit ${b.name}`);
    if (b.kind === 'led') {
      only(b, ['kind', 'name', 'anode', 'cathode', 'color', 'at'], `bit ${b.name}`);
      const a = pinOf(pins, b.anode, `bit ${b.name}'s anode`), k = pinOf(pins, b.cathode, `bit ${b.name}'s cathode`);
      if (a === k) fail(`bit ${b.name}'s anode and cathode are one pin`);
      if (!COLORS.includes(b.color)) fail(`bit ${b.name}'s "color" is not one of ${COLORS.join(', ')}`);
      return { kind: 'led', name: b.name, anode: a.name, cathode: k.name, color: b.color, at };
    }
    if (b.kind === 'seg7') {
      only(b, ['kind', 'name', 'segments', 'dp', 'common', 'type', 'at'], `bit ${b.name}`);
      if (!Array.isArray(b.segments) || b.segments.length !== 7) fail(`bit ${b.name}'s "segments" is not the pins of its segments a to g`);
      const segs = b.segments.map((s, k) => pinOf(pins, s, `bit ${b.name}'s segment ${'abcdefg'[k]}`).name);
      const dp = b.dp === undefined ? undefined : pinOf(pins, b.dp, `bit ${b.name}'s dp`).name;
      const common = pinOf(pins, b.common, `bit ${b.name}'s common`).name;
      if (new Set([...segs, ...(dp ? [dp] : []), common]).size !== segs.length + (dp ? 1 : 0) + 1) fail(`bit ${b.name}'s segments and common are not each a pin of its own`);
      if (b.type !== 'cathode' && b.type !== 'anode') fail(`bit ${b.name}'s "type" is not cathode or anode (its common)`);
      return { kind: 'seg7', name: b.name, segments: segs, ...(dp ? { dp } : {}), common, type: b.type, at };
    }
    if (b.kind === 'text') {
      // (a text display, #6503: the text of its pins' levels, the first pin's first; one line each, shown as text)
      only(b, ['kind', 'name', 'pins', 'texts', 'at'], `bit ${b.name}`);
      if (!Array.isArray(b.pins) || !b.pins.length || b.pins.length > 3) fail(`bit ${b.name}'s "pins" is not a list of 1 to 3 pins' names`);
      const ps = b.pins.map((x, k) => pinOf(pins, x, `bit ${b.name}'s pin ${k + 1}`).name);
      if (new Set(ps).size !== ps.length) fail(`bit ${b.name}'s pins are not each a pin of its own`);
      if (!plainObject(b.texts) || !Object.keys(b.texts).length) fail(`bit ${b.name}'s "texts" is not an object of its pins' levels and their texts`);
      const KEY = new RegExp(`^[01]{${ps.length}}$`), texts = {};
      for (const [k, v] of Object.entries(b.texts)) {
        if (!KEY.test(k)) fail(`bit ${b.name}'s "texts" has "${k.slice(0, 8)}", not the levels of its ${ps.length} pin(s) (0 and 1)`);
        if (typeof v !== 'string' || !v.trim() || v.length > TEXT_MAX || UNSAFE.test(v)) fail(`bit ${b.name}'s text for ${k} is not a text of 1 to ${TEXT_MAX} characters on one line`);
        texts[k] = v;
      }
      return { kind: 'text', name: b.name, pins: ps, texts, at };
    }
    if (b.kind === 'pot') {
      // (a potentiometer, #6513: its ends and its wiper three pins of its own, its resistance; a part drawn only's)
      only(b, ['kind', 'name', 'ends', 'wiper', 'ohms', 'at'], `bit ${b.name}`);
      if (!drawn) fail(`bit ${b.name}: a pot is a part drawn only's (a chip's pins are its behaviour's)`);
      if (!Array.isArray(b.ends) || b.ends.length !== 2) fail(`bit ${b.name}'s "ends" is not its two ends' pins`);
      const ends = b.ends.map((x, k) => pinOf(pins, x, `bit ${b.name}'s end ${k + 1}`).name), wiper = pinOf(pins, b.wiper, `bit ${b.name}'s wiper`).name;
      if (new Set([...ends, wiper]).size !== 3) fail(`bit ${b.name}'s ends and wiper are not each a pin of its own`);
      if (typeof b.ohms !== 'number' || !Number.isFinite(b.ohms) || b.ohms < 100 || b.ohms > 1e6) fail(`bit ${b.name}'s "ohms" is not a resistance from 100 to 1000000 Ω`);
      return { kind: 'pot', name: b.name, ends, wiper, ohms: b.ohms, at };
    }
    if (b.kind === 'serial') {
      // (a serial text display, #6504: the characters its pin receives as a UART's, 8N1 at its baud rate, on its lines)
      only(b, ['kind', 'name', 'pin', 'baud', 'rows', 'cols', 'at'], `bit ${b.name}`);
      const p = pinOf(pins, b.pin, `bit ${b.name}'s pin`);
      if (p.dir !== 'in') fail(`bit ${b.name}'s pin ${p.name} is ${p.dir}, not in: a serial display reads it`);
      if (!BAUDS.includes(b.baud)) fail(`bit ${b.name}'s "baud" is not one of ${BAUDS.join(', ')}`);
      if (b.rows !== 1 && b.rows !== 2) fail(`bit ${b.name}'s "rows" is not 1 or 2 lines`);
      if (!Number.isInteger(b.cols) || b.cols < 8 || b.cols > 20) fail(`bit ${b.name}'s "cols" is not 8 to 20 characters a line`);
      return { kind: 'serial', name: b.name, pin: p.name, baud: b.baud, rows: b.rows, cols: b.cols, at };
    }
    only(b, ['kind', 'name', 'pin', 'at'], `bit ${b.name}`);
    const p = pinOf(pins, b.pin, `bit ${b.name}'s pin`);
    if (!drawn) fail(`bit ${b.name}: a ${b.kind} drives its pin, a part drawn only's (a chip's outputs are its behaviour's)`);
    if (p.dir !== 'out') fail(`bit ${b.name}'s pin ${p.name} is ${p.dir}, not out: a ${b.kind} drives it`);
    if (driven.has(p.name)) fail(`bit ${b.name}'s pin ${p.name} is driven by another bit`);
    driven.add(p.name);
    return { kind: b.kind, name: b.name, pin: p.name, at };
  });
}

/** A part's test vectors checked: [{ set, expect }] (`ins` the names it may set: its inputs, its switches' and buttons'
 *  bits; `outs` those it may expect: its output pins). */
export function testsOf(list, ins, outs) {
  if (!Array.isArray(list) || !list.length || list.length > BIT_LIMITS.tests) fail(`"tests" is not a list of 1 to ${BIT_LIMITS.tests} steps`);
  const levels = (o, allowed, where, what) => {
    if (o === undefined) return {};
    if (!plainObject(o)) fail(`${where} is not an object of levels`);
    for (const [k, v] of Object.entries(o)) {
      if (!allowed.includes(k)) fail(`${where} has "${k.slice(0, 20)}", which is not one of its ${what} (${allowed.join(', ') || 'none'})`);
      if (v !== '0' && v !== '1') fail(`${where}'s ${k} is not "0" or "1"`);
    }
    return { ...o };
  };
  return list.map((t, i) => {
    only(t, ['set', 'expect'], `test step ${i + 1}`);
    return { set: levels(t.set, ins, `test step ${i + 1}'s "set"`, 'inputs'), expect: levels(t.expect, outs, `test step ${i + 1}'s "expect"`, 'outputs') };
  });
}
