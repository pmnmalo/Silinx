// Test helper (not a test file): MPLAB X's simulator as the 8-bit PICs' oracle (#5506, #10878), as test/pic24-trace-lib.mjs
// is the 16-bit ones' (#5483): what the mid-range's (test/pic24-pic16-trace-lib.mjs) and the PIC18's
// (test/pic24-pic18-trace-lib.mjs) share. Silinx's own test programs, assembled here, run instruction by instruction in
// MPLAB X's simulator (its command-line debugger, MDB, by the user on a computer with MPLAB X, never in CI) and in the
// emulator; their traces compared, row by row.
//   - assembler: a small one, its opcodes the data sheet's table (the family's test harness has it)
//   - byteTracer: the trace's file (formatTrace, parseTrace: one row a step, hexadecimal bytes), Silinx's side
//     (compareTrace: the first divergence), MDB's side (mdbCommands, a program's command file; parseMdbLog, its output
//     read back into rows)
import { createHash } from 'node:crypto';
import { comparison } from './pic24-known-lib.mjs';

export const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const hx = (v, n = 2) => v.toString(16).padStart(n, '0');

/**
 * A family's assembler, (source, file) => { words (address -> word), config, watch (the registers its rows have too),
 * labels }. A line: `label: MNEMONIC operand, operand ; comment`; an operand a number (12, 0x0c), a register's or a label's
 * name, W or F (a destination), high or low of one; `org`, `config`, `watch` and `dw` (words) the directives.
 * size(name): an instruction's words, 0 when there is none; encode(name, args, at): them; names: the registers'
 * addresses; unit: a word's addresses (1, or 2 where they are bytes'); address: a watched register's, or an error.
 */
export function assembler({ size, encode, names, address, unit = 1 }) {
  return (source, file = 'program') => {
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
        const name = head.toUpperCase(), n = name === 'DW' ? args.length : size(name);
        if (!n) fail(i + 1, `no instruction ${head}`);
        lines.push({ n: i + 1, at, name, args });
        at += n * unit;
      }
    });
    const value = (s, n) => {
      const part = /^(high|low)\s+(.*)$/i.exec(s);
      if (part) { const v = value(part[2], n); return part[1].toLowerCase() === 'high' ? (v >> 8) & 0xff : v & 0xff; }
      return number(s) ?? { W: 0, F: 1 }[s.toUpperCase()] ?? labels.get(s) ?? names[s] ?? fail(n, `what is ${s}?`);
    };
    for (const { n, at: a, name, args } of lines) {
      const values = args.map((x) => value(x, n));
      let out;
      try { out = name === 'DW' ? values : encode(name, values, a); } catch (e) { fail(n, e.message); }
      out.forEach((w, i) => {
        if (words.has(a + i * unit)) fail(n, `address 0x${hx(a + i * unit, 4)} twice`);
        words.set(a + i * unit, w);
      });
    }
    watch.forEach(address);
    return { words, config, watch, labels };
  };
}

const MAX_STEPS = 5000;
/** The emulator's steps to a program's `done`, and two more. */
export function stepsTo(mcu, done, name) {
  const { cpu } = mcu;
  let steps = 0;
  for (; cpu.pc !== done; steps++) {
    if (steps === MAX_STEPS) throw new Error(`${name}: no done in ${MAX_STEPS} steps (at 0x${hx(cpu.pc, 4)})`);
    cpu.step();
  }
  return steps + 2;
}

/** A divergence said: `alu.trace row 12 (after the instruction at 0x000b): R21 MPLAB X 0x39, Silinx 0x38; STATUS …`. */
export function divergenceText(name, { row, before, diffs }) {
  return `${name} row ${row} (${row ? `after the instruction at 0x${hx(before, 4)}` : 'after the reset'}): ${diffs.map((d) => `${d.column} MPLAB X 0x${hx(d.mplab)}, Silinx 0x${hx(d.silinx)}`).join('; ')}`;
}

/**
 * A chip's traces, { CORE, silinxRow, formatTrace, parseTrace, compareTrace, differences, mdbReads, mdbCommands, parseMdbLog }.
 * device: its name in MPLAB X; title: its traces' first line; core: every program's registers, by name, PCL first (the
 * PC's high bits are at no address); ram: the file registers a row has too, { from, bytes }; address: a register's
 * address by its name; load(hex): the emulator with a .hex, after its power-on; step(mcu): one step of it, true for an
 * interrupt's entry (no instruction run); secondWord(cpu, at): whether the word at an address is a two-word instruction's
 * second, for a chip that has them.
 */
export function byteTracer({ device, title, core, ram, address, load, step, secondWord = null }) {
  const CORE = [...core, ...Array.from({ length: ram.bytes }, (_, i) => `R${hx(ram.from + i)}`)];

  /** Silinx's state as a row. */
  function silinxRow(mcu, watch = []) {
    const { cpu, ports } = mcu, { last, lastB } = ports;
    const row = [cpu.pc & 0xff, ...core.slice(1).map((n) => cpu.rd(address(n))), ...cpu.mem.slice(ram.from, ram.from + ram.bytes), ...watch.map((n) => cpu.rd(address(n)))];
    Object.assign(ports, { last, lastB });   // (PORTB read here is not the program's read, which ends its change's mismatch)
    return row;
  }

  /** A trace as its file's text: a header (the program, its .hex's SHA-256, what made it, its columns), then a row a line,
   *  the state after the reset first, then after each step. */
  function formatTrace({ program, hex, source, watch = [], rows }) {
    return [`# ${title}: ${program}`, `# hex ${hex}`, `# source ${source}`, `# columns ${[...CORE, ...watch].join(' ')}`,
      ...rows.map((r) => r.map((v) => hx(v)).join(' ')), ''].join('\n');
  }

  /** A trace's file read: { program, hex, source, watch, rows }; a malformed line, an error with its number. */
  function parseTrace(text, file = 'trace') {
    const t = { program: null, hex: null, source: null, watch: null, rows: [] };
    text.split(/\r?\n/).forEach((raw, i) => {
      const line = raw.trim(), fail = (why) => { throw new Error(`${file}:${i + 1}: ${why}`); };
      if (!line) return;
      const m = /^# (hex|source|columns) (.+)$/.exec(line);
      if (line.startsWith(`# ${title}: `)) t.program = line.slice(title.length + 4);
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
   * The program (its .hex) run in the emulator against a reference trace (parseTrace's): after the reset, then after
   * each of MPLAB X's steps. Silinx's step is an instruction or an interrupt's entry; when it was an entry and its PC is
   * not MPLAB X's, MDB's step had the handler's first instruction too: one more. A skip over a two-word instruction (a
   * PIC18's) is a step more in MPLAB X, at the second word, run as a NOP: Silinx's state after the skip is compared with
   * both rows, the PC with the second. Each row: { row, before (the PC before it), diffs: [{ column, mplab, silinx }] }, to
   * the end or to a PC that is not MPLAB X's.
   */
  function* walk(hex, ref) {
    const mcu = load(hex), { cpu } = mcu, cols = [...CORE, ...ref.watch];
    let before = null, second = false;
    for (let row = 0; row < ref.rows.length; row++) {
      const want = ref.rows[row];
      if (second) second = false;
      else if (row) {
        before = cpu.pc;
        if (step(mcu) && (cpu.pc & 0xff) !== want[0]) step(mcu);
        second = secondWord !== null && want[0] === ((before + 4) & 0xff) && cpu.pc === before + 6 && ref.rows[row + 1]?.[0] === (cpu.pc & 0xff) && secondWord(cpu, before + 4);
      }
      const got = silinxRow(mcu, ref.watch);
      if (second) got[0] = want[0];
      const diffs = cols.flatMap((column, i) => (got[i] === want[i] ? [] : [{ column, mplab: want[i], silinx: got[i] }]));
      yield { row, before, diffs };
      if (got[0] !== want[0]) return;
    }
  }
  const { compareTrace, differences } = comparison(walk);

  /** What MDB reads, a row's: the core's registers one by one, the RAM's in one examine, then each watched register. */
  const mdbReads = (watch = []) => [...core.map((name) => ({ name, addr: address(name), n: 1 })), { name: 'RAM', addr: ram.from, n: ram.bytes },
    ...watch.map((name) => ({ name, addr: address(name), n: 1 }))];

  /** MDB's command file for one program, as the PIC24's (mdbCommands of pic24-trace-lib.mjs): each row's reads in bytes
   *  (x /r<n>xb) after their markers, a Stepi between the rows. */
  function mdbCommands({ hexPath, steps, watch = [] }) {
    const row = (r) => mdbReads(watch).flatMap((x) => [`echo @r ${r} ${x.name}`, `x /r${x.n}xb 0x${hx(x.addr, 4)}`]);
    const out = [`device ${device}`, 'hwtool SIM', `program "${hexPath}"`, ...row(0)];
    for (let r = 1; r <= steps; r++) out.push('stepi', ...row(r));
    return [...out, 'echo @end', 'quit', ''].join('\n');
  }

  /** MDB's output read back into a trace's rows: after each marker its examine's bytes, those of 0x-prefixed or two
   *  hexadecimal digits, an address before a colon left out. A row without its every read, a read without its bytes: an
   *  error that quotes MDB's text. */
  function parseMdbLog(log, watch = []) {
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

  return { CORE, silinxRow, formatTrace, parseTrace, compareTrace, differences, mdbReads, mdbCommands, parseMdbLog };
}
