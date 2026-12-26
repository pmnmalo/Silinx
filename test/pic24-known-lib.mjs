// Test helper (not a test file): the known differences between MPLAB X's simulator and silinx-pic24 (#10878, #10949,
// #5483), each fixtures folder's known.txt beside its traces/: every one listed with its values and its reason, so any other
// one fails, and a listed one that is not there any more fails too.
//
//   reason dc   open       #10960: DC of a word's operation …     (open: it names its issue)
//   reason ibf  simulator  DS39564C register 9-1: …               (the simulator's: it names the document)
//   alu   71-74  SR   0102 0002  dc       program, rows (71, 71-74, or 71- to the last one compared), register, MPLAB X's
//                                         value, Silinx's, the reason (more than one, for one register: dc+div)
//   traps 0-     W15  -0800      reset    W15 alone: MPLAB X's less Silinx's, the same at each row
//   uart  79-    end             timing   the PC goes another way at this row: compared up to it
//
// comparison: compareTrace and differences, of a chip's rows walked side by side; parseKnown, checkKnown: the list read and
// held against a program's differences; candidates: the lines a list lacks, their reasons left for a person to write.
import fs from 'node:fs';
import path from 'node:path';

const KINDS = { open: /#\d+/, simulator: /\b(DS|MD)\d{5,}/ };   // (DS…: Microchip's documents; MD…: MIPS's, the PIC32's core)
const hx = (v) => v.toString(16).padStart(4, '0');

/** Of walk(hex, ref), which gives each row's { row, before, diffs } to the end or to a PC that is not MPLAB X's. */
export function comparison(walk) {
  return {
    /** The first divergence: { rows (compared), steps, divergence: null, or { row, before, diffs } }. */
    compareTrace(hex, ref) {
      let steps;
      for (const r of walk(hex, ref)) {
        ({ steps } = r);
        if (r.diffs.length) return { rows: r.row, steps, divergence: { row: r.row, before: r.before, diffs: r.diffs } };
      }
      return { rows: ref.rows.length, steps, divergence: null };
    },
    /** Every one: { rows (compared), diffs: [{ row, column, mplab, silinx }], end: the row whose PC is not MPLAB X's, or null }. */
    differences(hex, ref) {
      const diffs = [];
      for (const { row, diffs: d } of walk(hex, ref)) {
        if (d.some((x) => x.column === 'PC' || x.column === 'PCL')) return { rows: row, diffs, end: row };
        diffs.push(...d.map((x) => ({ row, ...x })));
      }
      return { rows: ref.rows.length, diffs, end: null };
    },
  };
}

/** A list read: { reasons: Map(name -> { kind, text }), lines: [{ n, program, from, to, column, mplab, silinx, by, why (its reasons' names) }] }
 *  (column 'end': no values; by: W15's distance); a line that breaks a rule, an error with its number. */
export function parseKnown(text, file = 'known.txt') {
  const reasons = new Map(), lines = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const s = raw.trim(), fail = (why) => { throw new Error(`${file}:${i + 1}: ${why}`); };
    if (!s || s.startsWith('#')) return;
    const w = s.split(/\s+/);
    if (w[0] === 'reason') {
      const [, name, kind] = w, why = w.slice(3).join(' ');
      if (!Object.hasOwn(KINDS, kind)) fail(`a reason is ${Object.keys(KINDS).join(' or ')}`);
      if (!KINDS[kind].test(why)) fail(`${name}: ${kind === 'open' ? 'an open reason names its issue' : 'the simulator\'s names the document'}`);
      if (reasons.has(name)) fail(`${name} twice`);
      reasons.set(name, { kind, text: why });
      return;
    }
    const [program, rows, column, ...rest] = w, at = /^(\d+)(-(\d*))?$/.exec(rows ?? '');
    if (!at || !column) fail('a line is: program rows register MPLAB-X\'s Silinx\'s reason');
    const line = { n: i + 1, program, from: +at[1], to: at[2] ? (at[3] ? +at[3] : Infinity) : +at[1], column };
    if (line.to < line.from) fail(`rows ${rows}`);
    const values = column === 'end' ? 0 : /^[+-]/.test(rest[0]) ? 1 : 2;
    if (rest.length !== values + 1) fail(rest.length === values ? 'no reason' : 'a line is: program rows register MPLAB-X\'s Silinx\'s reason');
    if (values === 1 && column !== 'W15') fail('a distance is W15\'s alone');
    if (!rest.slice(0, values).every((v) => /^[+-]?[0-9a-f]+$/i.test(v))) fail(`values ${rest.slice(0, values).join(' ')}`);
    if (column === 'end' && line.to !== Infinity) fail('an end is to the last row: 79-');
    if (values === 1) line.by = parseInt(rest[0], 16);
    if (values === 2) [line.mplab, line.silinx] = rest.map((v) => parseInt(v, 16));
    line.why = rest[values].split('+');
    for (const name of line.why) if (!reasons.has(name)) fail(`no reason ${name} above it`);
    lines.push(line);
  });
  for (const name of reasons.keys()) if (!lines.some((l) => l.why.includes(name))) throw new Error(`${file}: no line has the reason ${name}`);
  return { reasons, lines };
}

const holds = (l, d) => (l.by === undefined ? d.mplab === l.mplab && d.silinx === l.silinx : ((d.silinx + l.by) & 0xffff) === d.mplab);
const said = (d) => `row ${d.row}: ${d.column} MPLAB X 0x${hx(d.mplab)}, Silinx 0x${hx(d.silinx)}`;

/** What is wrong between a list and a program's differences ({ rows, diffs, end }), each said; none, []. */
export function checkKnown({ lines }, program, { rows, diffs, end }) {
  const own = lines.filter((l) => l.program === program), ends = own.filter((l) => l.column === 'end'), out = [], left = new Map();
  for (const d of diffs) left.set(`${d.row} ${d.column}`, d);
  const seen = new Set();
  for (const l of own) {
    if (l.column === 'end') continue;
    const open = l.to === Infinity;
    if (l.from >= rows || (!open && l.to >= rows)) { out.push(`line ${l.n}: ${rows} rows compared, not to ${open ? l.from : l.to}`); continue; }
    for (let row = l.from; row <= Math.min(l.to, rows - 1); row++) {
      const key = `${row} ${l.column}`, d = left.get(key);
      if (seen.has(key)) out.push(`line ${l.n}: row ${row}'s ${l.column} is in two lines`);
      else if (!d) out.push(`line ${l.n}: row ${row}: ${l.column} does not differ any more`);
      else if (!holds(l, d)) out.push(`line ${l.n}: not its values: ${said(d)}`);
      seen.add(key);
      left.delete(key);
    }
  }
  for (const d of left.values()) out.push(`not in the list: ${said(d)}`);
  if (ends.length > 1) out.push(`line ${ends[1].n}: a second end`);
  if (end !== null && ends[0]?.from !== end) out.push(`${ends.length ? `line ${ends[0].n}: ` : 'not in the list: '}the PC is not MPLAB X's from row ${end}`);
  if (end === null && ends.length) out.push(`line ${ends[0].n}: the PC is MPLAB X's to the end`);
  return out;
}

/** The programs' names a list has that are not `programs`'. */
export const strangers = ({ lines }, programs) => [...new Set(lines.map((l) => l.program))].filter((p) => !programs.includes(p));

/** The lines for a program's differences, no reason written: a run of rows with the same values is one, and W15's at the
 *  same distance. */
export function candidates(program, { rows, diffs, end }) {
  const out = [], runs = new Map();
  const close = (r) => out.push({ row: r.from, text: `${program} ${r.to === rows - 1 && r.to > r.from ? `${r.from}-` : r.to > r.from ? `${r.from}-${r.to}` : r.from} ${r.column} ${r.by ?? `${hx(r.mplab)} ${hx(r.silinx)}`}` });
  for (const d of diffs) {
    const gap = d.mplab - d.silinx, by = d.column === 'W15' ? `${gap < 0 ? '-' : '+'}${hx(Math.abs(gap))}` : null, r = runs.get(d.column);
    if (r && r.to === d.row - 1 && (by ? r.by === by : r.mplab === d.mplab && r.silinx === d.silinx)) { r.to = d.row; continue; }
    if (r) close(r);
    runs.set(d.column, { ...d, by, from: d.row, to: d.row });
  }
  runs.forEach(close);
  if (end !== null) out.push({ row: end, text: `${program} ${end}- end` });
  return out.sort((a, b) => a.row - b.row).map((x) => x.text);
}

/** A fixtures folder's traces and its list, for its oracle test: { known, traceOf(name): its text or null, title(name): the
 *  rows compared, for the test's name (the whole trace, or up to the row where the PC goes another way) }. */
export function oracleFolder(dir) {
  const known = parseKnown(fs.readFileSync(path.join(dir, 'known.txt'), 'utf8'), `${path.basename(dir)}/known.txt`);
  const traceOf = (name) => { const f = path.join(dir, 'traces', `${name}.trace`); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null; };
  const title = (name) => {
    const all = traceOf(name)?.split('\n').filter((l) => l && !l.startsWith('#')).length, end = known.lines.find((l) => l.program === name && l.column === 'end');
    return all === undefined ? 'no trace' : end ? `${end.from} of its ${all} rows` : `its ${all} rows`;
  };
  return { known, traceOf, title };
}
