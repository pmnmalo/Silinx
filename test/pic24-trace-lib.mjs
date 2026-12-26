// Test helper (not a test file): MPLAB X's simulator as the PIC24 emulator's oracle (#5483), as ISE is the open
// toolchain's. Silinx's own test programs (test/fixtures/pic24-mplab/src/*.s, built by Silinx's XC16 into hex/*.hex,
// scripts/pic24-trace-programs.mjs) run instruction by instruction in MPLAB X's simulator (its command-line debugger,
// MDB: scripts/pic24-mplab-traces.mjs, by the user on a computer with MPLAB X, never in CI) and in silinx-pic24; their
// traces compared, row by row: the PC, W0-W15, SR, RCOUNT and the SFRs a program watches.
//   - the trace's format: formatTrace / parseTrace (traces/<program>.trace, one row a step, hexadecimal columns)
//   - Silinx's side: silinxRow, compareTrace (the first divergence: its row, the PC before it, each column that differs),
//     differences (every one, for the known ones' list: test/pic24-known-lib.mjs)
//   - MDB's side: mdbCommands (the command file of one program), parseMdbLog (its output read back into rows)
//   - tracer: all of it for another 16-bit chip (the dsPIC33's, test/pic24-dspic-trace-lib.mjs, #10949); this file's
//     own functions are the PIC24's
// It imports the package alone (silinx-pic24's own tests, test/pic24-*.test.js, run with it by its release workflow).
import { createHash } from 'node:crypto';
import { comparison } from './pic24-known-lib.mjs';
import { Pic24Node } from '../packages/silinx-pic24/src/index.js';
import { REGISTERS } from '../packages/silinx-pic24/src/gb610-names.js';

/** The core's columns, every program's: the PC (PCH:PCL), W0-W15, SR and RCOUNT. */
export const CORE = ['PC', ...Array.from({ length: 16 }, (_, i) => `W${i}`), 'SR', 'RCOUNT'];
const PCL = 0x002e, PCH = 0x0030, SR = 0x0042, RCOUNT = 0x0036, RA = 0x0010;
/** The SFRs a program may not watch: reading them changes them (a receive buffer's FIFO), in Silinx and in MPLAB X. */
export const UNWATCHABLE = /^(U\dRXREG|SPI\dBUF[LH]|I2C\dRCV)$/;

/** A watched SFR's address (gb610-names.js', XC16's: #5937); an unknown or unwatchable name, an error. */
export function sfrAddress(name) {
  if (UNWATCHABLE.test(name)) throw new Error(`${name} cannot be watched: reading it changes it`);
  const a = REGISTERS[name];
  if (a == null || a >= 0x0800) throw new Error(`no SFR ${name}`);
  return a;
}

export const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const hx = (v, n) => (v >>> 0).toString(16).padStart(n, '0');

// one step of Silinx's: { entry (an exception's entry: no instruction run, its PC pushed), repeating (a REPEAT's
// iteration: SR's RA set before it) }
function step(cpu) {
  const pc = cpu.pc, sp = cpu.mem[15], repeating = (cpu.mem[SR >> 1] & RA) !== 0;
  cpu.step();
  // (bit 0 of the address pushed: a dsPIC33E's SFA)
  const pushed = (cpu.mem[sp >> 1] & 0xfffe) | ((cpu.mem[(sp >> 1) + 1] & 0x7f) << 16);
  return { entry: cpu.mem[15] === ((sp + 4) & 0xffff) && pushed === pc && cpu.pc !== pc, repeating };
}

/** How many more of Silinx's steps one of MPLAB X's may take: an exception's entry, a REPEAT's iterations (MDB's
 *  Stepi may run them as one step, or as several). */
export const ALIGN = 0x4000;

/** A divergence said: `alu.trace row 12 (after the instruction at 0x00028e): W1 MPLAB X 0x1239, Silinx 0x1238; SR …`. */
export function divergenceText(name, d) {
  const where = d.row === 0 ? 'after the reset' : `after the instruction at 0x${hx(d.before, 6)}`;
  return `${name} row ${d.row} (${where}): ${d.diffs.map((x) => `${x.column} MPLAB X 0x${hx(x.mplab, x.column === 'PC' ? 6 : 4)}, Silinx 0x${hx(x.silinx, x.column === 'PC' ? 6 : 4)}`).join('; ')}`;
}

/**
 * A 16-bit chip's traces, { formatTrace, parseTrace, silinxRow, compareTrace, differences, mdbReads, mdbCommands, parseMdbLog }.
 * device: its name in MPLAB X; title: its traces' first line; Node: its emulator, new Node({ hex }).cpu; address: a
 * watched SFR's address by its name.
 */
export function tracer({ device, title, Node, address }) {
  /**
   * A trace as its file's text: a header of comment lines (the program, its .hex's SHA-256, what made it, its columns),
   * then one row a line, the state after the reset first, then after each step: the PC (6 digits), then each column's
   * word (4 digits), separated by spaces.
   */
  function formatTrace({ program, hex, source, watch = [], rows }) {
    const cols = [...CORE, ...watch];
    return [`# ${title}: ${program}`, `# hex ${hex}`, `# source ${source}`, `# columns ${cols.join(' ')}`,
      ...rows.map((r) => r.map((v, i) => hx(v, i ? 4 : 6)).join(' ')), ''].join('\n');
  }

  /** A trace's file read: { program, hex, source, watch, rows }; a malformed line, an error with its number. */
  function parseTrace(text, file = 'trace') {
    const t = { program: null, hex: null, source: null, watch: null, rows: [] };
    const lines = String(text).split(/\r?\n/);
    lines.forEach((raw, i) => {
      const line = raw.trim();
      if (!line) return;
      if (line.startsWith(`# ${title}: `)) { t.program = line.slice(title.length + 4); return; }
      const m = /^#\s*(\w+)\s+(.*)$/.exec(line);
      if (m) {
        if (m[1] === 'columns') {
          const cols = m[2].trim().split(/\s+/);
          if (cols.slice(0, CORE.length).join(' ') !== CORE.join(' ')) throw new Error(`${file}:${i + 1}: its columns begin ${CORE.join(' ')}`);
          t.watch = cols.slice(CORE.length);
        } else if (m[1] === 'hex' || m[1] === 'source') t[m[1]] = m[2].trim();
        return;
      }
      if (line.startsWith('#')) return;
      if (!t.watch) throw new Error(`${file}:${i + 1}: a row before the columns`);
      const words = line.split(/\s+/);
      if (words.length !== CORE.length + t.watch.length || !words.every((w) => /^[0-9a-f]+$/i.test(w))) {
        throw new Error(`${file}:${i + 1}: not a row of ${CORE.length + t.watch.length} hexadecimal words`);
      }
      t.rows.push(words.map((w) => parseInt(w, 16)));
    });
    if (!t.watch) throw new Error(`${file}: no columns`);
    if (!t.rows.length) throw new Error(`${file}: no rows`);
    return t;
  }

  /** Silinx's state as a trace's row: the PC, W0-W15, SR, RCOUNT, then each watched SFR as a read gives it. */
  function silinxRow(cpu, watch = []) {
    const { stall } = cpu, row = [cpu.pc, ...Array.from({ length: 16 }, (_, i) => cpu.mem[i]), cpu.mem[SR >> 1], cpu.mem[RCOUNT >> 1],
      ...watch.map((n) => cpu.rdSfr(address(n)))];
    cpu.stall = stall;   // (a dsPIC33E's SFR read takes a cycle more: not the program's)
    return row;
  }

  /**
   * The program (`hex`: its Intel HEX) run in the emulator against a reference trace (`ref`: parseTrace's): the state
   * after the reset, then after each of MPLAB X's steps. Silinx's step is one instruction, an exception's entry or a
   * REPEAT's iteration: when its PC and RCOUNT are not yet MPLAB X's and its step was an entry or an iteration, it steps
   * again (ALIGN at most); when its next step is an entry to MPLAB X's PC, MDB's step had the trap's entry with the
   * instruction that caused it. A skip over a two-word instruction is a step more in MPLAB X, at the second word, run as a NOP:
   * Silinx's state after the skip is compared with both rows, the PC with the second. Each row: { row, steps (Silinx's),
   * before (the PC before it), diffs: [{ column, mplab, silinx }] }, to the end or to a PC that is not MPLAB X's.
   */
  function* walk(hex, ref) {
    const { cpu } = new Node({ hex }), cols = [...CORE, ...ref.watch];
    let steps = 0, before = null, second = false;
    for (let r = 0; r < ref.rows.length; r++) {
      const want = ref.rows[r];
      if (second) second = false;
      else if (r > 0) {
        before = cpu.pc;
        let s = step(cpu), extra = 0;
        steps++;
        while ((cpu.pc !== want[0] || (!s.entry && cpu.mem[RCOUNT >> 1] !== want[CORE.indexOf('RCOUNT')])) && (s.entry || s.repeating) && extra++ < ALIGN) {
          s = step(cpu);
          steps++;
        }
        second = want[0] === before + 4 && cpu.pc === before + 6 && ref.rows[r + 1]?.[0] === cpu.pc && cpu.progWord(want[0]) >>> 16 === 0;
      }
      let got = silinxRow(cpu, ref.watch);
      if (second) got[0] = want[0];
      else if (r > 0 && got[0] !== want[0]) {   // (a trap's entry in the step of the instruction that caused it)
        const s = step(cpu);
        steps++;
        if (s.entry && cpu.pc === want[0]) got = silinxRow(cpu, ref.watch);
      }
      const diffs = cols.flatMap((column, i) => (got[i] !== want[i] ? [{ column, mplab: want[i], silinx: got[i] }] : []));
      yield { row: r, steps, before, diffs };
      if (got[0] !== want[0]) return;
    }
  }
  const { compareTrace, differences } = comparison(walk);

  // ---- MDB's side

  /** What MDB reads, a row's: W0-W15 in one examine, then PCL, PCH, SR, RCOUNT and each watched SFR, one each. */
  function mdbReads(watch = []) {
    return [{ name: 'W', addr: 0, n: 16 }, { name: 'PCL', addr: PCL, n: 1 }, { name: 'PCH', addr: PCH, n: 1 },
      { name: 'SR', addr: SR, n: 1 }, { name: 'RCOUNT', addr: RCOUNT, n: 1 }, ...watch.map((name) => ({ name, addr: address(name), n: 1 }))];
  }

  /**
   * MDB's command file for one program: the device, the simulator, the program (its .hex, `hexPath`), then `steps` times
   * a machine instruction run (Stepi), each row's reads (x /r<n>xh: the RAM's half-words in hexadecimal) after a marker
   * (echo @r <row> <name>) that parseMdbLog finds them by. `prelude`: commands before the program's (a simulator's
   * option, Set …).
   */
  function mdbCommands({ hexPath, steps, watch = [], prelude = [] }) {
    const reads = mdbReads(watch);
    const row = (r) => reads.flatMap((x) => [`echo @r ${r} ${x.name}`, `x /r${x.n}xh 0x${hx(x.addr, 4)}`]);
    const out = [`device ${device}`, ...prelude, 'hwtool SIM', `program "${hexPath}"`, ...row(0)];
    for (let r = 1; r <= steps; r++) out.push('stepi', ...row(r));
    out.push('echo @end', 'quit', '');
    return out.join('\n');
  }

  /**
   * MDB's output read back into a trace's rows: each marker's text (to the next marker) its examine's words, an address
   * before a colon left out, the words those of 0x-prefixed or four hexadecimal digits. A row without its every read, a
   * read without its words: an error that quotes MDB's text (a changed output format: the parsing to adjust, the log
   * kept).
   */
  function parseMdbLog(log, watch = []) {
    const reads = mdbReads(watch);
    const marks = [...String(log).matchAll(/@r\s+(\d+)\s+(\w+)|@end/g)];
    if (!marks.length) throw new Error('no row in MDB\'s output (no "@r" marker): MDB did not run the command file');
    const rows = new Map();
    marks.forEach((m, k) => {
      if (m[0] === '@end') return;
      const text = log.slice(m.index + m[0].length, k + 1 < marks.length ? marks[k + 1].index : undefined);
      const words = [];
      for (const line of text.split(/\r?\n/)) {
        if (/^\s*>?\s*(x|stepi|echo)\b/i.test(line)) continue;   // (a command echoed)
        const body = line.replace(/^[^:]*?(0x)?[0-9a-f]+\s*:/i, ' ');
        for (const w of body.match(/\b0x[0-9a-f]+\b|\b[0-9a-f]{4}\b/gi) ?? []) words.push(parseInt(w, 16));
      }
      const read = reads.find((x) => x.name === m[2]);
      if (!read) throw new Error(`MDB's output: a marker of an unknown read, ${m[0]}`);
      if (words.length < read.n) throw new Error(`MDB's output: row ${m[1]}'s ${m[2]} has ${words.length} of its ${read.n} words in ${JSON.stringify(text.trim().slice(0, 200))}`);
      if (!rows.has(+m[1])) rows.set(+m[1], {});
      rows.get(+m[1])[m[2]] = words.slice(0, read.n);
    });
    const out = [];
    for (let r = 0; rows.has(r); r++) {
      const g = rows.get(r);
      const missing = reads.filter((x) => !g[x.name]).map((x) => x.name);
      if (missing.length) throw new Error(`MDB's output: row ${r} lacks ${missing.join(', ')}`);
      out.push([g.PCL[0] | ((g.PCH[0] & 0x7f) << 16), ...g.W, g.SR[0], g.RCOUNT[0], ...watch.map((n) => g[n][0])]);
    }
    if (out.length !== rows.size) throw new Error(`MDB's output: its rows are not 0 to ${rows.size - 1}`);
    return out;
  }

  return { formatTrace, parseTrace, silinxRow, compareTrace, differences, mdbReads, mdbCommands, parseMdbLog };
}

export const { formatTrace, parseTrace, silinxRow, compareTrace, differences, mdbReads, mdbCommands, parseMdbLog } =
  tracer({ device: 'PIC24FJ1024GB610', title: 'silinx-pic24\'s reference trace (#5483)', Node: Pic24Node, address: sfrAddress });
