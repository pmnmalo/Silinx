// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A part package's interactive bits and test steps edited (#6394, phase 4b: the Part editor's bit tools and its Tests
// section; core/part-check-bits.js checks them). Pure edits of a draft (core/part-edit.js), each returning a new one: a
// bit added at a place (its name the next free one of its kind, its pins guessed from the part's, to be set), set,
// moved, removed; a test step set or removed, its levels written as "A=1 B=0" (parseLevels, formatLevels). A draft
// may be incomplete while it is edited: the check says what it lacks. Isomorphic module.

const clone = (x) => JSON.parse(JSON.stringify(x));
export const BIT_KINDS = Object.freeze(['led', 'seg7', 'switch', 'button', 'text', 'pot', 'serial']);
const PREFIX = { led: 'led', seg7: 'disp', switch: 'sw', button: 'btn', text: 'txt', pot: 'pot', serial: 'term' };

// a pin's name of a direction (the first one), else the part's first pin's
const pinOf = (draft, dirs, skip = []) => {
  const pins = (draft.pins ?? []).filter((p) => !skip.includes(p.name));
  return (pins.find((p) => dirs.includes(p.dir)) ?? pins[0])?.name ?? '';
};

/** A new bit of `kind` at `at` ([x, y] steps from pin 1): { draft, name }, its name the next free one of its kind
 *  (led1, sw2…), its pins guessed (an output, the ground, the supply), its other fields their defaults. */
export function addBit(draft, kind, at) {
  if (!BIT_KINDS.includes(kind)) throw new Error(`no bit ${kind}`);
  const d = clone(draft), bits = d.bits ?? [];
  let k = 1;
  while (bits.some((b) => b.name === `${PREFIX[kind]}${k}`)) k++;
  const name = `${PREFIX[kind]}${k}`, out = pinOf(d, ['out']), gnd = pinOf(d, ['gnd'], [out]), vcc = pinOf(d, ['vcc'], [out, gnd]);
  const place = [Math.round(at[0] * 2) / 2, Math.round(at[1] * 2) / 2];
  const bit = {
    led: { kind, name, anode: out, cathode: gnd, color: 'red', at: place },
    seg7: { kind, name, segments: (d.pins ?? []).filter((p) => p.dir === 'in').slice(0, 7).map((p) => p.name), common: gnd, type: 'cathode', at: place },
    switch: { kind, name, pin: out, at: place },
    button: { kind, name, pin: out, at: place },
    text: { kind, name, pins: [out], texts: { 0: 'OFF', 1: 'ON' }, at: place },
    pot: { kind, name, ends: [gnd, vcc], wiper: out, ohms: 10000, at: place },
    serial: { kind, name, pin: pinOf(d, ['in']), baud: 9600, rows: 2, cols: 16, at: place },
  }[kind];
  return { draft: { ...d, bits: [...bits, bit] }, name };
}

/** The draft with its bit `name`'s fields set (its name too: `fields.name`). */
export function setBit(draft, name, fields) {
  const d = clone(draft);
  d.bits = (d.bits ?? []).map((b) => (b.name === name ? { ...b, ...clone(fields) } : b));
  return d;
}

/** The draft with its bit `name` at `at` (half steps of the grid). */
export const moveBit = (draft, name, at) => setBit(draft, name, { at: [Math.round(at[0] * 2) / 2, Math.round(at[1] * 2) / 2] });

/** The draft without its bit `name` (no bit left: no "bits"). */
export function removeBit(draft, name) {
  const d = clone(draft);
  d.bits = (d.bits ?? []).filter((b) => b.name !== name);
  if (!d.bits.length) delete d.bits;
  return d;
}

// ------------------------------------------------------------------ the test steps
/** Levels written as "A=1 B=0" read: { A: '1', B: '0' }; throws, its reason, on one that is not name=0 or name=1. */
export function parseLevels(text) {
  const out = {};
  for (const item of String(text ?? '').split(/[\s,]+/).filter(Boolean)) {
    const m = /^([A-Za-z][A-Za-z0-9_]*)=([01])$/.exec(item);
    if (!m) throw new Error(`'${item.slice(0, 20)}' is not a name=0 or a name=1`);
    out[m[1]] = m[2];
  }
  return out;
}
/** Levels written: "A=1 B=0". */
export const formatLevels = (o) => Object.entries(o ?? {}).map(([k, v]) => `${k}=${v}`).join(' ');

/** The draft with its test step `k` set ({ set, expect }; k past its last: a step added); `step` null: removed (no
 *  step left: no "tests"). */
export function setTestStep(draft, k, step) {
  const d = clone(draft), tests = d.tests ?? [];
  if (step == null) tests.splice(k, 1); else tests[Math.min(k, tests.length)] = { set: { ...step.set }, expect: { ...step.expect } };
  if (tests.length) d.tests = tests; else delete d.tests;
  return d;
}
