// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A project's part packages (#6394, core/part-check.js): parts/<id>.silinx-part.json, each one a part of its circuits
// whose type is its file's path. Each is read again and checked whenever the project's parts are (core/circuit-kicad.js
// useProjectParts), then made a part as the library's are:
//   - drawn only: its pins in its footprint's places, its body round them (its drawing on it), driving nothing;
//   - a truth table: a chip as the library's MSI ICs are (core/circuit-msi.js), its model the table (Try it, Simulate),
//     its VHDL and Verilog bodies a case on its inputs (the circuit's generated HDL, simulated and synthesized), its
//     inputs read as its family's, its outputs after its delay while powered.
// Nothing of the package is run: the model is Silinx's own table lookup, the HDL Silinx writes from 0s and 1s. Its
// names, number and texts are only shown as texts. The circuit editor's Import Part… and the MCP's import_part write a
// package into parts/ through importPartText, with the same checks and messages. Isomorphic module.
import { checkPartText, partFile, PART_EXT, footprintOf, pinPortName, PartError } from './part-check.js';
import { dip } from './circuit-ics.js';
import { gateFile } from './import-gate.js';
import { logicCore, logicProblem, compileProblem } from './part-logic.js';
import { bitsDef, runPartTests } from './part-bits.js';

const FILE_RE = /^parts\/([a-z][a-z0-9_]*)\.silinx-part\.json$/;
/** Whether a project's file is one of its part packages (parts/<id>.silinx-part.json). */
export const isPartPackageFile = (path) => FILE_RE.test(path);
/** A package's place in a project, by its id: its part's type there. */
export const partPackagePath = (id) => `parts/${id}${PART_EXT}`;

// ------------------------------------------------------------------ the places of its pins
// (a DIP as the library's lie, pin 1 at the lower left; a pin header's pins along the breadboard, as a KiCad part's)
function placesOf(footprint) {
  const fp = footprintOf(footprint);
  if (fp.kind === 'dip') return { at: dip(fp.pins, fp.rows), dip: fp.pins, count: fp.pins };
  return { at: (k) => (fp.rows === 1 ? { dx: k - 1, dy: 0 } : { dx: Math.floor((k - 1) / 2), dy: -((k - 1) % 2) || 0 }), count: fp.pins };
}

// ------------------------------------------------------------------ a truth table's model and HDL
const vecV = (ports) => (ports.length === 1 ? `i_${ports[0]}` : `slv${ports.length}'(${ports.map((p) => `i_${p}`).join(' & ')})`);
/** A checked table's HDL bodies: { vhdl, verilog } (core/circuit-hdl-ics.js writes them between reading its inputs,
 *  i_<port>, and driving its outputs, o_<port>): a case on its inputs, every combination but the last a choice of its
 *  own, the last others. */
export function tableHdl(t) {
  const ins = t.inputs.map(pinPortName), outs = t.outputs.map(pinPortName), n = ins.length, all = 1 << n;
  const word = (c) => Array.from({ length: n }, (_, k) => ((c >> (n - 1 - k)) & 1)).join('');   // (its first input first, the most significant)
  const outOf = (c) => {
    const levels = [...word(c)];
    for (const [i, o] of t.rows) if ([...i].every((x, k) => x === '-' || x === levels[k])) return o;
    return null;
  };
  const sel = n === 1 ? `i_${ins[0]}` : vecV(ins);
  const vhdl = [`case ${sel} is`], verilog = [`case ({${ins.map((p) => `i_${p}`).join(', ')}})`];
  for (let c = 0; c < all; c++) {
    const o = outOf(c), last = c === all - 1;
    const v = outs.map((p, k) => `o_${p} <= '${o[k]}';`).join(' '), vl = outs.map((p, k) => `o_${p} = 1'b${o[k]};`).join(' ');
    vhdl.push(`  when ${last ? 'others' : n === 1 ? `'${word(c)}'` : `"${word(c)}"`} => ${v}`);
    verilog.push(`  ${last ? 'default' : `${n}'b${word(c)}`}: begin ${vl} end`);
  }
  vhdl.push('end case;');
  verilog.push('endcase');
  return { vhdl, verilog };
}

/** A checked table's model (core/circuit-sim.js: its outputs, 0 or 1, from its inputs, 0 or 1, by port). */
function tableModel(t) {
  const ins = t.inputs.map(pinPortName), outs = t.outputs.map(pinPortName), n = ins.length;
  const word = new Array(1 << n);
  for (let c = 0; c < 1 << n; c++) {
    const levels = ins.map((_, k) => String((c >> k) & 1));
    for (const [i, o] of t.rows) if ([...i].every((x, k) => x === '-' || x === levels[k])) { word[c] = o; break; }
  }
  return (i) => {
    const o = word[ins.reduce((v, p, k) => v | ((i[p] ? 1 : 0) << k), 0)];
    return Object.fromEntries(outs.map((p, k) => [p, Number(o[k])]));
  };
}

// ------------------------------------------------------------------ a package made a part
/** What a package's part says of its origin (as a KiCad part's, core/circuit-kicad.js: the panel, its info and the
 *  canvas show it), and of the package (its id, name, revision, category, SHA-256). */
function originOf(path, part, sha256) {
  return { kicad: Object.fromEntries(Object.entries({ library: path, symbol: part.id, value: part.number, description: part.description ?? part.name, datasheet: part.datasheet,
    footprint: part.footprint, source: part.source, author: part.author, licence: part.licence }).filter(([, v]) => v !== undefined)),
  pkg: { id: part.id, name: part.name, behaviour: part.behaviour.kind, ...(part.revision ? { revision: part.revision } : {}), ...(part.category ? { category: part.category } : {}), ...(sha256 ? { sha256 } : {}) } };
}

/** A checked part (core/part-check.js) as a part of the project's circuits, its type `path`: its description
 *  (setProjectParts'). `sha256`: its file's, for its info. */
export function partDefOf(path, part, { sha256 = null } = {}) {
  const { at, dip: d, count } = placesOf(part.footprint);
  const origin = originOf(path, part, sha256), title = part.name;
  // (its interactive bits, #6394 phase 3: lamps, inputs and sources, as the library's parts are made)
  const look = { ...(d ? { dip: d } : {}), ...(part.drawing ? { drawing: part.drawing } : {}), ...bitsDef(part) };
  if (part.behaviour.kind === 'drawn') {
    // (its bits' pins, #6394 phase 3, as the library's parts': a switch's or a button's driven (out), an LED's or a
    // display's read (in); the others none, driving nothing)
    const bits = part.bits ?? [], driven = new Set(bits.filter((b) => b.pin).map((b) => b.pin));
    const read = new Set(bits.flatMap((b) => (b.kind === 'led' ? [b.anode, b.cathode] : b.kind === 'seg7' ? [...b.segments, b.common, ...(b.dp ? [b.dp] : [])] : [])));
    const dir = (p) => (driven.has(p.name) ? 'out' : read.has(p.name) ? 'in' : 'none');
    return { type: path, title, kind: 'drawn', pins: part.pins.map((p) => ({ n: p.n, name: p.name, dir: dir(p), pinDir: p.dir, ...at(p.n) })), ...origin, behaves: null, ...look };
  }
  // (a chip: every pin of its DIP, those it does not list not connected)
  const mine = new Map(part.pins.map((p) => [p.n, p]));
  const pins = Array.from({ length: count }, (_, k) => {
    const p = mine.get(k + 1);
    if (!p || p.dir === 'passive' || p.dir === 'nc') return { n: k + 1, name: p?.name ?? 'NC', dir: 'nc', ...at(k + 1) };
    return { n: p.n, name: p.name, dir: p.dir, port: pinPortName(p.name), ...at(p.n) };
  });
  const t = part.behaviour;
  const base = { type: path, title, kind: 'ic', family: part.family, chip: `p_${part.id}`, tpd: t.delay, pins, ...origin, behaves: null, ...look };
  // (a state machine, a module of HDL, #6394: its chip's core, core/part-logic.js)
  if (t.kind === 'fsm' || t.kind === 'hdl') return { ...base, core: logicCore(part) };
  return { ...base, model: tableModel(t), ...tableHdl(t) };
}

/** Why a checked part may not be used (its state machine's error, its module's: compiled, its ports, run within its
 *  budget), or null: a table's and a drawing's always may. */
export function partProblem(part) {
  const t = part.behaviour.kind;
  if (t !== 'fsm' && t !== 'hdl') return null;
  if (t === 'hdl') { const why = compileProblem(part.behaviour); if (why) return why; }
  let core;
  try { core = logicCore(part); } catch (e) { return e.message; }
  return logicProblem(part, core);
}

/** What a part's import says of it: its behaviour in a few words. */
export function partSummary(part) {
  const t = part.behaviour;
  if (t.kind === 'drawn') return 'drawn only: not simulated';
  if (t.kind === 'fsm') return `a state machine of ${t.states.length} state(s) and ${t.transitions.length} transition(s), its delay ${t.delay} ns`;
  if (t.kind === 'hdl') return `a ${t.language === 'vhdl' ? 'VHDL' : 'Verilog'} module ${t.module}, its delay ${t.delay} ns`;
  return `a truth table of ${t.inputs.length} input(s) and ${t.outputs.length} output(s), its delay ${t.delay} ns`;
}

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

const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
/** A text's SHA-256, in hexadecimal. */
export const sha256Of = async (text) => hex(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));

/**
 * A project's part packages from its files (`files`: { path: text } of parts/<id>.silinx-part.json): { defs, notes (the
 * parts' warnings), errors (the packages refused, and why) }. A package whose id is not its file's name is refused.
 */
export async function partPackagesOf(files = {}) {
  const defs = [], notes = [], errors = [];
  for (const [path, text] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
    const m = FILE_RE.exec(path);
    if (!m) continue;
    let part;
    try { part = checkPartText(text); } catch (e) { if (!(e instanceof PartError)) throw e; errors.push(`${path}: ${e.message}`); continue; }
    if (part.id !== m[1]) { errors.push(`${path}: its id "${part.id}" is not its file's name`); continue; }
    const why = partProblem(part);
    if (why) { errors.push(`${path}: ${why}`); continue; }
    const def = partDefOf(path, part, { sha256: await sha256Of(text) });
    // (its test vectors, run: their outcome in its info, a failing step a warning)
    const r = runPartTests(part, def.core);
    if (r) def.pkg.tests = { total: r.total, failed: r.failed.length, ...(r.failed.length ? { first: r.failed[0] } : {}) };
    defs.push(def);
    notes.push(...partWarnings(part).map((w) => `${path}: ${w}`), ...testWarnings(r).map((w) => `${path}: ${w}`));
  }
  return { defs, notes, errors };
}

/**
 * A package's file (its text) imported into the project `name` through `P` (fileTree, writeFile: the server's projects
 * or the browser's store): checked, written back as parts/<id>.silinx-part.json. A package of that id there already is
 * replaced only with `replace` (the interface confirms it first). { path, part, replaced, lines, warnings }; throws
 * (PartError, its message the reason) when it is refused.
 */
export async function importPartText(P, name, text, { replace = false } = {}) {
  const part = checkPartText(text);
  const why = partProblem(part);
  if (why) throw new PartError(why);
  const path = partPackagePath(part.id), had = (await P.fileTree(name)).includes(path);
  if (had && !replace) throw new PartError(`${path}: the project has a part ${part.id} already (replace: true replaces it)`);
  const out = partFile(part).text;
  gateFile(path, out);   // (the import gate's rules on its name and size, #2830)
  await P.writeFile(name, path, out);
  const r = partTests(part);
  const warnings = [...partWarnings(part), ...testWarnings(r)];
  return { path, part, replaced: had, warnings, tests: r, lines: [`${path} ${had ? 'replaced' : 'written'}: ${part.number}, ${part.name}: ${partSummary(part)}${testSummary(r)}`, ...warnings.map((w) => `WARNING: ${part.id}: ${w}`)] };
}

/** A checked part's test vectors run (core/part-bits.js runPartTests), its core made when it has one. */
export const partTests = (part) => runPartTests(part, part.behaviour.kind === 'fsm' || part.behaviour.kind === 'hdl' ? logicCore(part) : null);
/** What a part's tests say after its summary: '; its N test step(s) pass', or of how many one fails (none: ''). */
export const testSummary = (r) => (!r ? '' : r.failed.length ? `; ${r.failed.length} of its ${r.total} test step(s) fail` : `; its ${r.total} test step(s) pass`);
/** The warnings of a part's tests: the first three steps that fail, and how many more. */
export function testWarnings(r) {
  if (!r?.failed.length) return [];
  return [...r.failed.slice(0, 3).map((f) => `its test ${f}`), ...(r.failed.length > 3 ? [`its tests: ${r.failed.length - 3} more step(s) fail`] : [])];
}
