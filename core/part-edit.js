// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A part package edited (#6394, phase 4: the Part editor, web/js/part-editor.js): its draft, a plain object as its
// .silinx-part.json holds it (core/part-check.js manifestOf), changed by these pure edits, each one returning a new
// draft: its identity, its footprint (the pins past it dropped), a pin's name and direction (or the pin removed), its
// behaviour's kind (drawn only, a truth table), its table's rows, its inputs and outputs following its pins. A draft may
// be incomplete while it is edited: draftProblems says what core/part-check.js refuses and what it warns of, as Check
// says them; only a draft that passes is saved. The places of a footprint's pins (pinPlaces) are the circuits'
// (core/part-package.js). Isomorphic module.
import { checkPart, footprintOf, PartError, PART_FORMAT, PART_VERSION } from './part-check.js';
import { dip } from './circuit-ics.js';
import { fsmOf, hdlOf } from './part-edit-logic.js';

const clone = (x) => JSON.parse(JSON.stringify(x));

/** A footprint's pins' places: { at(k) → { dx, dy }, dip (its pins, a DIP's), count }; null for a footprint that is
 *  neither a DIP nor a pin header. */
export function pinPlaces(footprint) {
  const fp = footprintOf(footprint);
  if (!fp) return null;
  if (fp.kind === 'dip') return { at: dip(fp.pins, fp.rows), dip: fp.pins, count: fp.pins };
  return { at: (k) => (fp.rows === 1 ? { dx: k - 1, dy: 0 } : { dx: Math.floor((k - 1) / 2), dy: -((k - 1) % 2) || 0 }), count: fp.pins };
}

/** The footprints the editor offers: DIPs of 4 to 40 pins (7.62 mm; 15.24 from 24), pin headers of 1 to 20. */
export const FOOTPRINTS = Object.freeze([
  ...[4, 6, 8, 14, 16, 18, 20].map((n) => `DIP-${n}_W7.62mm`), ...[24, 28, 40].map((n) => `DIP-${n}_W15.24mm`),
  ...Array.from({ length: 20 }, (_, k) => `PinHeader_1x${String(k + 1).padStart(2, '0')}_P2.54mm`),
]);

/** A new part's draft: a chip of a truth table (an AND of two), its id `id`. */
export function newDraft(id = 'my_part') {
  return {
    format: PART_FORMAT, version: PART_VERSION, id, name: 'My part', number: id.toUpperCase().replace(/_/g, '-').slice(0, 32), footprint: 'DIP-8_W7.62mm', family: 'ttl',
    pins: [{ n: 1, name: 'A', dir: 'in' }, { n: 2, name: 'B', dir: 'in' }, { n: 4, name: 'GND', dir: 'gnd' }, { n: 5, name: 'Y', dir: 'out' }, { n: 8, name: 'VCC', dir: 'vcc' }],
    behaviour: { kind: 'table', delay: 10, inputs: ['A', 'B'], outputs: ['Y'], rows: [['11', '1'], ['0-', '0'], ['-0', '0']] },
  };
}

// ------------------------------------------------------------------ the table follows the pins
/** A draft's table made to follow its pins: its inputs the input pins, its outputs the output pins (in their
 *  numbers' order), each row's columns kept by name, a new input - and a new output 0. A draft not of a table: as it is. */
export function followPins(draft) {
  const b = draft.behaviour;
  if (b?.kind !== 'table') return draft;
  const pins = [...(draft.pins ?? [])].sort((x, y) => x.n - y.n);
  const ins = pins.filter((p) => p.dir === 'in').map((p) => p.name), outs = pins.filter((p) => p.dir === 'out').map((p) => p.name);
  const oldIn = b.inputs ?? [], oldOut = b.outputs ?? [];
  const col = (row, old, names, none) => names.map((n) => { const k = old.indexOf(n); return k >= 0 && row[k] != null ? row[k] : none; }).join('');
  const rows = (b.rows ?? []).map(([i, o]) => [col(String(i ?? ''), oldIn, ins, '-'), col(String(o ?? ''), oldOut, outs, '0')]);
  return { ...draft, behaviour: { ...b, inputs: ins, outputs: outs, rows } };
}

// ------------------------------------------------------------------ the edits
/** The draft with its identity's fields set (name, number, description, category, revision, source, author,
 *  licence, datasheet, family): an empty one removed (but name and number). */
export function setIdentity(draft, fields) {
  const d = clone(draft);
  for (const [k, v] of Object.entries(fields)) {
    if (!['name', 'number', 'description', 'category', 'revision', 'source', 'author', 'licence', 'datasheet', 'family'].includes(k)) throw new Error(`no field ${k}`);
    if ((v == null || v === '') && k !== 'name' && k !== 'number') delete d[k]; else d[k] = v;
  }
  return d;
}

/** The draft with its footprint: its pins past the footprint's count dropped. */
export function setFootprint(draft, footprint) {
  const places = pinPlaces(footprint);
  if (!places) throw new Error(`'${footprint}' is not a DIP nor a pin header`);
  return followPins({ ...clone(draft), footprint, pins: (draft.pins ?? []).filter((p) => p.n <= places.count) });
}

/** The draft with its pin `n` named and directed (`pin`: { name, dir }; null: the pin removed, not connected). */
export function setPin(draft, n, pin) {
  const { name, dir } = pin ?? {};
  const pins = (draft.pins ?? []).filter((p) => p.n !== n);
  if (dir != null) pins.push({ n, name, dir });
  // (a name changed: the table's columns follow it)
  const old = (draft.pins ?? []).find((p) => p.n === n);
  let d = { ...clone(draft), pins: pins.sort((a, b) => a.n - b.n) };
  if (d.behaviour?.kind === 'table' && old && dir != null && old.name !== name) {
    const b = d.behaviour, ren = (list) => list.map((x) => (x === old.name ? name : x));
    d = { ...d, behaviour: { ...b, inputs: ren(b.inputs ?? []), outputs: ren(b.outputs ?? []) } };
  }
  return followPins(d);
}

/** The draft with its behaviour's kind: drawn only, a truth table of its pins (one row of every input -, its outputs
 *  0, to start from), a state machine or a module of HDL (core/part-edit-logic.js's to start from). */
export function setBehaviourKind(draft, kind) {
  const d = clone(draft);
  if (kind === 'drawn') return { ...d, behaviour: { kind: 'drawn' } };
  // (a state machine, a module of HDL to start from, #6394 phase 4c: core/part-edit-logic.js; a chip: its family said)
  if (kind === 'fsm' || kind === 'hdl') return d.behaviour?.kind === kind ? d : { ...d, family: d.family ?? 'ttl', behaviour: kind === 'fsm' ? fsmOf(d) : hdlOf(d) };
  if (kind !== 'table') throw new Error(`no behaviour ${kind}`);
  if (d.behaviour?.kind === 'table') return d;
  return followPins({ ...d, family: d.family ?? 'ttl', behaviour: { kind: 'table', delay: 10, inputs: [], outputs: [], rows: [['', '']] } });
}

/** The draft's table with its row `k` set to [inputs, outputs] (k past its last: a row added); `row` null: removed. */
export function setRow(draft, k, row) {
  const d = clone(draft), rows = d.behaviour.rows;
  if (row == null) rows.splice(k, 1); else rows[Math.min(k, rows.length)] = [String(row[0]), String(row[1])];
  return d;
}

/** The draft's table's delay (ns). */
export const setDelay = (draft, delay) => ({ ...clone(draft), behaviour: { ...clone(draft.behaviour), delay } });

/** What a checked part's reader warns of: an input pin its table reads not, a table's input that no row tells apart. */
export function partWarnings(part) {
  const t = part.behaviour, out = [];
  if (t.kind !== 'table') return out;
  for (const p of part.pins) if (p.dir === 'in' && !t.inputs.includes(p.name)) out.push(`its input pin ${p.n} (${p.name}) is not one of its table's inputs: it reads it not`);
  t.inputs.forEach((x, k) => {
    if (t.rows.every(([i]) => i[k] === '-')) out.push(`its table's input ${x} is - in every row: no output depends on it`);
  });
  return out;
}

/** What Check says of a draft: [{ severity: 'error' | 'warning', message }]: core/part-check.js's reason, else its
 *  warnings (partWarnings). */
export function draftProblems(draft) {
  let part;
  try { part = checkPart(draft); } catch (e) { if (e instanceof PartError) return [{ severity: 'error', message: e.message }]; throw e; }
  return partWarnings(part).map((message) => ({ severity: 'warning', message }));
}

/** A draft's counts for the status line: { pins, inputs, outputs, rows }. */
export function draftCounts(draft) {
  const pins = draft.pins ?? [];
  return { pins: pins.length, inputs: pins.filter((p) => p.dir === 'in').length, outputs: pins.filter((p) => p.dir === 'out').length, rows: draft.behaviour?.rows?.length ?? 0 };
}
