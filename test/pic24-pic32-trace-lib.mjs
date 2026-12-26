// Test helper (not a test file): MPLAB X's simulator as the PIC32MX360F512L's oracle (#10976), as the PIC24's (#5483):
// Silinx's own test programs (test/fixtures/pic32-mplab/src/*.s, assembled by test/pic24-pic32-asm.mjs) run instruction by
// instruction in MPLAB X's simulator (MDB, by the user on a computer with MPLAB X, never in CI) and in the emulator, their
// traces compared row by row: the PC, the 31 registers, HI, LO, nine of coprocessor 0's and the registers a program watches.
//   - program: one by its name, its .hex, its watched registers, its steps to its `done`
//   - the trace's file: formatTrace, parseTrace (one row a step, hexadecimal words)
//   - Silinx's side: silinxRow, compareTrace, differences (test/pic24-known-lib.mjs)
//   - MDB's side: mdbCommands, parseMdbLog
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assemble, Pic32Mcu, REGS, CP0 } from './pic24-pic32-asm.mjs';
import { comparison } from './pic24-known-lib.mjs';

export const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'pic32-mplab');
const DEVICE = 'PIC32MX360F512L', TITLE = 'silinx-pic24/pic32\'s reference trace (#10976)', RESET = 0xbfc00000, MAX_STEPS = 4000;
/** Every program's columns: the PC, the registers but zero, HI, LO and coprocessor 0's. */
export const CORE = ['PC', ...REGS.slice(1), 'HI', 'LO', 'Status', 'Cause', 'EPC', 'BadVAddr', 'Compare', 'IntCtl', 'SRSCtl', 'EBase', 'ErrorEPC'];
const HI = CORE.indexOf('HI'), LO = CORE.indexOf('LO');
export const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const hx = (v) => v.toString(16);

/** A test program: { name, hex, watch, labels, steps (the emulator's to its `done`, and two more) }. */
export function program(name) {
  const p = assemble(fs.readFileSync(path.join(DIR, 'src', `${name}.s`), 'utf8'), `${name}.s`), { cpu } = new Pic32Mcu(p.hex), done = p.labels.done & ~1;
  let steps = 0;
  for (; (cpu.pc & ~1) !== done; steps++) {
    if (steps === MAX_STEPS) throw new Error(`${name}: no done in ${MAX_STEPS} steps (at 0x${hx(cpu.pc >>> 0)})`);
    cpu.step();
  }
  return { name, ...p, steps: steps + 2 };
}
export const programNames = () => fs.readdirSync(path.join(DIR, 'src')).map((f) => f.replace(/\.s$/, '')).sort();

/** Silinx's state as a row. */
export function silinxRow({ cpu, sfrs }, watch = []) {
  const { cp0 } = cpu, read = (n) => (n in CP0 ? cp0.read(...CP0[n]) : sfrs.get(n));
  return [cpu.pc, ...Array.from(cpu.r).slice(1), cpu.hi, cpu.lo, ...CORE.slice(LO + 1).map(read), ...watch.map(read)].map((v) => v >>> 0);
}

/** A trace as its file's text: a header (the program, its .hex's SHA-256, what made it, its columns), then a row a line, the
 *  state after the reset first, then after each step. */
export function formatTrace({ program: name, hex, source, watch = [], rows }) {
  return [`# ${TITLE}: ${name}`, `# hex ${hex}`, `# source ${source}`, `# columns ${[...CORE, ...watch].join(' ')}`,
    ...rows.map((r) => r.map(hx).join(' ')), ''].join('\n');
}

/** A trace's file read: { program, hex, source, watch, rows }; a malformed line, an error with its number. */
export function parseTrace(text, file = 'trace') {
  const t = { program: null, hex: null, source: null, watch: null, rows: [] };
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim(), fail = (why) => { throw new Error(`${file}:${i + 1}: ${why}`); };
    if (!line) return;
    const m = /^# (hex|source|columns) (.+)$/.exec(line);
    if (line.startsWith(`# ${TITLE}: `)) t.program = line.slice(TITLE.length + 4);
    else if (m?.[1] === 'columns') {
      const cols = m[2].split(/\s+/);
      if (cols.slice(0, CORE.length).join() !== CORE.join()) fail(`its columns begin ${CORE.join(' ')}`);
      t.watch = cols.slice(CORE.length);
    } else if (m) t[m[1]] = m[2];
    else if (!line.startsWith('#')) {
      if (!t.watch) fail('a row before the columns');
      const words = line.split(/\s+/);
      if (words.length !== CORE.length + t.watch.length || !words.every((w) => /^[0-9a-f]{1,8}$/i.test(w))) fail(`not a row of ${CORE.length + t.watch.length} hexadecimal words`);
      t.rows.push(words.map((w) => parseInt(w, 16)));
    }
  });
  if (!t.watch) throw new Error(`${file}: no columns`);
  if (!t.rows.length) throw new Error(`${file}: no rows`);
  return t;
}

/** HI or LO as Silinx had it a row or two before, and Silinx's value a row or two later in MPLAB X: the multiplier works beside
 *  the program, and MDB shows its result when it ends. No program sees it (MFHI and MFLO wait), so it is no difference. */
function late(rows, row, i, own, past) {
  return (i === HI || i === LO) && past.some((r) => r[i] === rows[row][i]) && [1, 2].some((n) => rows[row + n]?.[i] === own);
}

/** The program (its .hex) run in the emulator against a reference trace (parseTrace's), a step an instruction: each row's
 *  { row, steps, before (the PC before it), diffs: [{ column, mplab, silinx }] }, to the end or to a PC that is not MPLAB X's. */
function* walk(hex, { rows, watch }) {
  const mcu = new Pic32Mcu(hex), cols = [...CORE, ...watch];
  let before = null, past = [];   // (Silinx's two rows before)
  for (let row = 0; row < rows.length; row++) {
    if (row) { before = mcu.cpu.pc >>> 0; mcu.cpu.step(); }
    const own = silinxRow(mcu, watch);
    const diffs = cols.flatMap((column, i) => (rows[row][i] === own[i] || late(rows, row, i, own[i], past) ? [] : [{ column, mplab: rows[row][i], silinx: own[i] }]));
    yield { row, steps: row, before, diffs };
    if (rows[row][0] !== own[0]) return;
    past = [own, ...past.slice(0, 1)];
  }
}
export const { compareTrace, differences } = comparison(walk);

/** A divergence said: `flow.trace row 28 (after the instruction at 0xbfc00094): ra MPLAB X 0x0, Silinx 0xbfc0009c`. */
export const divergenceText = (name, { row, before, diffs }) => `${name} row ${row} (${row ? `after the instruction at 0x${hx(before)}` : 'after the reset'}): ${diffs.map((d) => `${d.column} MPLAB X 0x${hx(d.mplab)}, Silinx 0x${hx(d.silinx)}`).join('; ')}`;

// ---- MDB's side

/** MDB's command file for one program: the registers printed by their names, a stepi between the rows; more of them than the
 *  program's steps, as an instruction that waits (MFLO after a division) takes several. */
export function mdbCommands({ hexPath, steps, watch = [] }) {
  const reads = [...CORE.slice(1), ...watch].map((n) => `print /x ${n}`);
  return [`device ${DEVICE}`, 'hwtool SIM', `program "${hexPath}"`, ...reads, ...Array.from({ length: Math.ceil(steps * 1.5) + 200 }, () => ['stepi', ...reads]).flat(), 'quit', ''].join('\n');
}

/** MDB's output read back into rows, the first `steps` and the reset's: the steps at one address are one row, their last. A
 *  row without its every register, an error. */
export function parseMdbLog(log, watch = [], steps = Infinity) {
  const from = log.indexOf('Program succeeded'), cols = [...CORE, ...watch], rows = [new Map([['PC', RESET]])];
  if (from < 0) throw new Error('no "Program succeeded" in MDB\'s output: MDB did not run the command file');
  for (const l of log.slice(from).split(/\r?\n/)) {
    const stop = /^\s*address:0x([0-9a-f]+)/i.exec(l), v = /^>?(\w+)=(-?)([0-9a-f]+)\s*$/i.exec(l);
    if (stop) rows.push(new Map([['PC', parseInt(stop[1], 16)]]));
    else if (v && cols.includes(v[1])) rows.at(-1).set(v[1], ((v[2] ? -1 : 1) * parseInt(v[3], 16)) >>> 0);
  }
  return rows.filter((r, i) => r.get('PC') !== rows[i + 1]?.get('PC')).slice(0, steps + 1).map((r, i) => {
    const missing = cols.filter((n) => !r.has(n));
    if (missing.length) throw new Error(`MDB's output: row ${i} lacks ${missing.join(', ')}`);
    return cols.map((n) => r.get(n));
  });
}
