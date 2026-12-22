// Test helper (not a test file): MPLAB X's simulator as the PIC16F877A's oracle (#5506), as test/pic24-trace-lib.mjs is the
// PIC24's (#5483). Silinx's own test programs (test/fixtures/pic16-mplab/src/*.asm, assembled here) run instruction by
// instruction in MPLAB X's simulator (its command-line debugger, MDB: scripts/pic16-mplab-traces.mjs, by the user on a
// computer with MPLAB X, never in CI) and in silinx-pic24/pic16; their traces compared, row by row.
//   - the programs: assemble (a small assembler, its opcodes the data sheet's table 15-2), program (one by its name)
//   - the trace's format: formatTrace / parseTrace (traces/<program>.trace, one row a step, hexadecimal bytes)
//   - Silinx's side: silinxRow, step, compareTrace (the first divergence)
//   - MDB's side: mdbCommands (the command file of one program), parseMdbLog (its output read back into rows)
// W is in no address of a mid-range PIC's data memory: the programs write it to the file registers a row has.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { Pic16f877a, parseHex, writeHex, device } from '../packages/silinx-pic24/src/pic16/index.js';
import { TABLE, op } from './pic24-pic16-lib.mjs';

export const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'pic16-mplab');
const NAMES = { ...device.PIC16F877A.names, INDF: 0 };
export const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const hx = (v, n = 2) => v.toString(16).padStart(n, '0');

// ---- the programs

/** A program's source assembled: { words (address -> word), config, watch (the registers its rows have too), labels }.
 *  A line: `label: MNEMONIC operand, operand ; comment`; an operand a number (12, 0x0c), a register's or a label's
 *  name, W or F (a destination), high or low of one; `org`, `config` and `watch` the directives. */
export function assemble(source, file = 'program') {
  const labels = new Map(), lines = [], words = new Map(), watch = [];
  let at = 0, config = null;
  const fail = (n, why) => { throw new Error(`${file}:${n}: ${why}`); };
  const number = (s) => (/^(0x[0-9a-f]+|\d+)$/i.test(s) ? Number(s) : null);
  source.split(/\r?\n/).forEach((raw, i) => {
    let s = raw.replace(/;.*/, '').trim();
    const label = /^(\w+):\s*/.exec(s);
    if (label) {
      if (labels.has(label[1])) fail(i + 1, `${label[1]} twice`);
      labels.set(label[1], at);
      s = s.slice(label[0].length);
    }
    if (!s) return;
    const [head, rest = ''] = s.split(/\s+(.*)/), args = rest ? rest.split(/\s*,\s*/) : [];
    if (head === 'org') at = number(rest) ?? fail(i + 1, `org ${rest}`);
    else if (head === 'config') config = number(rest) ?? fail(i + 1, `config ${rest}`);
    else if (head === 'watch') watch.push(...rest.trim().split(/\s+/));
    else {
      const name = head.toUpperCase();
      if (!TABLE[name]) fail(i + 1, `no instruction ${head}`);
      lines.push({ n: i + 1, at: at++, name, args });
    }
  });
  const value = (s, n) => {
    const part = /^(high|low)\s+(.*)$/i.exec(s);
    if (part) { const v = value(part[2], n); return part[1].toLowerCase() === 'high' ? v >> 8 : v & 0xff; }
    return number(s) ?? { W: 0, F: 1 }[s.toUpperCase()] ?? labels.get(s) ?? NAMES[s] ?? fail(n, `what is ${s}?`);
  };
  for (const { n, at: a, name, args } of lines) {
    if (words.has(a)) fail(n, `address 0x${hx(a, 4)} twice`);
    try { words.set(a, op(name, ...args.map((x) => value(x, n)))); } catch (e) { if (e.message.startsWith(`${file}:`)) throw e; fail(n, e.message); }
  }
  for (const w of watch) address(w);
  return { words, config, watch, labels };
}

const MAX_STEPS = 5000;
/** A test program: { name, hex (its Intel HEX), watch, steps (the emulator's to its `done` loop, and two more), labels }. */
export function program(name) {
  const { words, config, watch, labels } = assemble(fs.readFileSync(path.join(DIR, 'src', `${name}.asm`), 'utf8'), `${name}.asm`);
  const blocks = {};   // (a block each run of addresses)
  let from = null, last = null;
  for (const [a, w] of [...words].sort((x, y) => x[0] - y[0])) {
    if (a !== last + 1 || from === null) blocks[from = a] = [];
    blocks[from].push(w);
    last = a;
  }
  if (config !== null) blocks[device.CONFIG_ADDR] = [config];
  const hex = writeHex(blocks), { cpu } = load(hex), done = labels.get('done');
  let steps = 0;
  for (; cpu.pc !== done; steps++) {
    if (steps === MAX_STEPS) throw new Error(`${name}: no done in ${MAX_STEPS} steps (at 0x${hx(cpu.pc, 4)})`);
    cpu.step();
  }
  return { name, hex, watch, steps: steps + 2, labels };
}
export const programNames = () => fs.readdirSync(path.join(DIR, 'src')).map((f) => f.replace(/\.asm$/, '')).sort();

/** The device with a .hex, after its power-on. */
export function load(hex) {
  const { program: prog, config } = parseHex(hex);
  return new Pic16f877a({ program: prog, config });
}

// ---- a row

const CORE_REGISTERS = ['PCL', 'STATUS', 'FSR', 'PCLATH', 'INTCON'], RAM = 0x20, RAM_BYTES = 16;
/** Every program's columns: the core's registers in the data memory, then 0x20 to 0x2F. The PC's high bits are in none. */
export const CORE = [...CORE_REGISTERS, ...Array.from({ length: RAM_BYTES }, (_, i) => `R${hx(RAM + i)}`)];

/** A watched register's address; an unknown one, or one a read changes, an error. */
export function address(name) {
  if (name === 'RCREG') throw new Error('RCREG cannot be watched: reading it changes it');
  const a = NAMES[name];
  if (a === undefined || name === 'INDF') throw new Error(`no register ${name}`);
  return a;
}

/** Silinx's state as a row. */
export function silinxRow(mcu, watch = []) {
  const { cpu, ports } = mcu, { lastB } = ports;
  const row = [cpu.pc & 0xff, ...CORE_REGISTERS.slice(1).map((n) => cpu.rd(address(n))), ...cpu.mem.slice(RAM, RAM + RAM_BYTES), ...watch.map((n) => cpu.rd(address(n)))];
  ports.lastB = lastB;   // (PORTB read here is not the program's read, which ends its change's mismatch)
  return row;
}

/** One step of Silinx's: whether it was an interrupt's entry (no instruction run, its PC pushed). */
export function step(mcu) {
  const { cpu } = mcu, { pc, sp } = cpu;
  cpu.step();
  return cpu.pc === device.VECTOR && cpu.sp === ((sp + 1) & 7) && cpu.stack[sp] === pc;
}

// ---- the trace's file

/** A trace as its file's text: a header (the program, its .hex's SHA-256, what made it, its columns), then a row a line,
 *  the state after the reset first, then after each step. */
export function formatTrace({ program: name, hex, source, watch = [], rows }) {
  return [`# silinx-pic24/pic16's reference trace (#5506): ${name}`, `# hex ${hex}`, `# source ${source}`, `# columns ${[...CORE, ...watch].join(' ')}`,
    ...rows.map((r) => r.map((v) => hx(v)).join(' ')), ''].join('\n');
}

/** A trace's file read: { program, hex, source, watch, rows }; a malformed line, an error with its number. */
export function parseTrace(text, file = 'trace') {
  const t = { program: null, hex: null, source: null, watch: null, rows: [] };
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim(), fail = (why) => { throw new Error(`${file}:${i + 1}: ${why}`); };
    if (!line) return;
    const name = /^# silinx-pic24\/pic16's reference trace \(#5506\): (\S+)$/.exec(line), m = /^# (hex|source|columns) (.+)$/.exec(line);
    if (name) t.program = name[1];
    else if (m?.[1] === 'columns') {
      const cols = m[2].split(/\s+/);
      if (cols.slice(0, CORE.length).join() !== CORE.join()) fail(`its columns begin ${CORE.join(' ')}`);
      t.watch = cols.slice(CORE.length);
    } else if (m) t[m[1]] = m[2];
    else if (!line.startsWith('#')) {
      if (!t.watch) fail('a row before the columns');
      const bytes = line.split(/\s+/);
      if (bytes.length !== CORE.length + t.watch.length || !bytes.every((b) => /^[0-9a-f]{2}$/i.test(b))) fail(`not a row of ${CORE.length + t.watch.length} hexadecimal bytes`);
      t.rows.push(bytes.map((b) => parseInt(b, 16)));
    }
  });
  if (!t.watch) throw new Error(`${file}: no columns`);
  if (!t.rows.length) throw new Error(`${file}: no rows`);
  return t;
}

/**
 * The program (its .hex) run in silinx-pic24/pic16 against a reference trace (parseTrace's): after the reset, then after
 * each of MPLAB X's steps. Silinx's step is an instruction or an interrupt's entry; when it was an entry and its PC is not
 * MPLAB X's, MDB's step had the handler's first instruction too: one more. { rows (compared), divergence: null, or { row,
 * before (the PC before it), diffs: [{ column, mplab, silinx }] } }.
 */
export function compareTrace(hex, ref) {
  const mcu = load(hex), cols = [...CORE, ...ref.watch];
  let before = null;
  for (let row = 0; row < ref.rows.length; row++) {
    const want = ref.rows[row];
    if (row) {
      before = mcu.cpu.pc;
      if (step(mcu) && (mcu.cpu.pc & 0xff) !== want[0]) step(mcu);
    }
    const got = silinxRow(mcu, ref.watch);
    const diffs = cols.flatMap((column, i) => (got[i] === want[i] ? [] : [{ column, mplab: want[i], silinx: got[i] }]));
    if (diffs.length) return { rows: row, divergence: { row, before, diffs } };
  }
  return { rows: ref.rows.length, divergence: null };
}

/** A divergence said: `alu.trace row 12 (after the instruction at 0x000b): R21 MPLAB X 0x39, Silinx 0x38; STATUS …`. */
export function divergenceText(name, { row, before, diffs }) {
  return `${name} row ${row} (${row ? `after the instruction at 0x${hx(before, 4)}` : 'after the reset'}): ${diffs.map((d) => `${d.column} MPLAB X 0x${hx(d.mplab)}, Silinx 0x${hx(d.silinx)}`).join('; ')}`;
}

// ---- MDB's side

/** What MDB reads, a row's: the core's registers one by one, 0x20 to 0x2F in one examine, then each watched register. */
export const mdbReads = (watch = []) => [...CORE_REGISTERS.map((name) => ({ name, addr: address(name), n: 1 })), { name: 'RAM', addr: RAM, n: RAM_BYTES },
  ...watch.map((name) => ({ name, addr: address(name), n: 1 }))];

/** MDB's command file for one program, as the PIC24's (mdbCommands of pic24-trace-lib.mjs): each row's reads in bytes
 *  (x /r<n>xb) after their markers, a Stepi between the rows. */
export function mdbCommands({ hexPath, steps, watch = [] }) {
  const row = (r) => mdbReads(watch).flatMap((x) => [`echo @r ${r} ${x.name}`, `x /r${x.n}xb 0x${hx(x.addr, 4)}`]);
  const out = ['device PIC16F877A', 'hwtool SIM', `program "${hexPath}"`, ...row(0)];
  for (let r = 1; r <= steps; r++) out.push('stepi', ...row(r));
  return [...out, 'echo @end', 'quit', ''].join('\n');
}

/** MDB's output read back into a trace's rows: after each marker its examine's bytes, those of 0x-prefixed or two
 *  hexadecimal digits, an address before a colon left out. A row without its every read, a read without its bytes: an
 *  error that quotes MDB's text. */
export function parseMdbLog(log, watch = []) {
  const reads = mdbReads(watch), marks = [...log.matchAll(/@r\s+(\d+)\s+(\w+)|@end/g)], rows = [];
  if (!marks.length) throw new Error('no row in MDB\'s output (no "@r" marker): MDB did not run the command file');
  marks.forEach((m, k) => {
    if (m[0] === '@end') return;
    const text = log.slice(m.index + m[0].length, marks[k + 1]?.index), read = reads.find((x) => x.name === m[2]);
    if (!read) throw new Error(`MDB's output: a marker of an unknown read, ${m[0]}`);
    const bytes = [];
    for (const line of text.split(/\r?\n/)) {
      if (/^\s*>?\s*(x|stepi|echo)\b/i.test(line)) continue;   // (a command echoed)
      const body = line.replace(/^\s*(0x)?[0-9a-f]+\s*:/i, ' ');
      for (const b of body.match(/\b0x[0-9a-f]+\b|\b[0-9a-f]{2}\b/gi) ?? []) bytes.push(parseInt(b, 16));
    }
    if (bytes.length < read.n) throw new Error(`MDB's output: row ${m[1]}'s ${m[2]} has ${bytes.length} of its ${read.n} bytes in ${JSON.stringify(text.trim().slice(0, 200))}`);
    (rows[+m[1]] ??= {})[m[2]] = bytes.slice(0, read.n);
  });
  return Array.from(rows, (g, r) => {
    const missing = reads.filter((x) => !g?.[x.name]).map((x) => x.name);
    if (missing.length) throw new Error(`MDB's output: row ${r} lacks ${missing.join(', ')}`);
    return reads.flatMap((x) => g[x.name]);
  });
}
