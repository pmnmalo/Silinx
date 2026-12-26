// MPLAB X's simulator as silinx-pic24's oracle (#5483, test/pic24-trace-lib.mjs): Silinx's own programs
// (test/fixtures/pic24-mplab: every instruction class, the addressing modes, the interrupts and traps, each peripheral of
// #5481) run in the emulator against the traces MPLAB X's simulator made of the same .hex (traces/<name>.trace, by
// scripts/pic24-mplab-traces.mjs on the user's computer): row by row, the PC, W0-W15, SR, RCOUNT and the watched SFRs; the
// known differences are listed with their reasons (known.txt), any other one fails. The trace's format, the comparison (its
// alignment of MDB's steps with the emulator's), MDB's command files and the reading of its output are tested here on
// traces made from the emulator itself. The package's own test (it imports the package alone).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Pic24Node } from '../packages/silinx-pic24/src/index.js';
import { MNEMONICS } from '../packages/silinx-pic24/src/asm.js';
import { CORE, formatTrace, parseTrace, silinxRow, compareTrace, differences, divergenceText, mdbCommands, mdbReads, parseMdbLog, sfrAddress, sha256 } from './pic24-trace-lib.mjs';
import { checkKnown, oracleFolder, strangers } from './pic24-known-lib.mjs';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'pic24-mplab');
const PROGRAMS = JSON.parse(fs.readFileSync(path.join(DIR, 'programs.json'), 'utf8')).programs;
const hexOf = (name) => fs.readFileSync(path.join(DIR, 'hex', `${name}.hex`), 'utf8');

/** A trace of the program as the emulator runs it, one row an emulator's step (`skip(row)`: rows left out, as MDB's
 *  Stepi may merge them). */
function selfTrace(name, { steps, watch = [], skip = () => false } = {}) {
  const p = PROGRAMS.find((x) => x.name === name);
  const { cpu } = new Pic24Node({ hex: hexOf(name) });
  const rows = [silinxRow(cpu, watch)];
  for (let i = 1; i <= (steps ?? p.steps); i++) {
    const before = { pc: cpu.pc, sp: cpu.mem[15] };
    cpu.step();
    if (!skip(before, cpu)) rows.push(silinxRow(cpu, watch));
  }
  return { program: name, hex: p.sha256, source: 'silinx-pic24 (a test)', watch, rows };
}

test('#5483 the programs: every mnemonic but those the simulator cannot run in a trace, each peripheral of #5481, every program built', () => {
  assert.deepEqual(PROGRAMS.map((p) => p.name), ['alu', 'shift', 'bits', 'move', 'muldiv', 'flow', 'interrupts', 'gpio', 'timers', 'uart', 'spi', 'i2c', 'adc', 'pmp', 'pps', 'osc']);
  const heads = new Set();
  for (const p of PROGRAMS) {
    for (const l of fs.readFileSync(path.join(DIR, 'src', `${p.name}.s`), 'utf8').split('\n')) {
      const s = l.replace(/;.*/, '').trim().replace(/^[\w.$]+:\s*/, '');
      if (s) heads.add(s.split(/\s+/)[0].toLowerCase().replace(/\..*$/, ''));
    }
  }
  // (BOOTSWP: the dual partition's; RESET: the program started again, its trace with it)
  assert.deepEqual(MNEMONICS.filter((m) => !heads.has(m.toLowerCase())), ['BOOTSWP', 'RESET']);
  for (const p of PROGRAMS) {
    const hex = hexOf(p.name);
    assert.equal(sha256(hex), p.sha256, `${p.name}.hex: programs.json's (node scripts/pic24-trace-programs.mjs)`);
    for (const n of p.watch) sfrAddress(n);
    assert.ok(Number.isInteger(p.steps) && p.steps > 20 && p.steps < 1000, `${p.name}: ${p.steps} steps`);
  }
});

test('#5483 the programs in the emulator: each reaches its end in its steps, its exact warnings (an address error trap, a PPS register written while locked, a table write)', () => {
  const WARNINGS = {
    move: ['TBLWT to the configuration space: not allowed (table reads only)'],
    interrupts: ['PC 0x0002C6: a word read at the odd address 0x0801: address error trap'],
    pps: ['a PPS register written while OSCCON\'s IOLOCK is set: unchanged'],
  };
  for (const p of PROGRAMS) {
    const node = new Pic24Node({ hex: hexOf(p.name) });
    const pcs = [];
    for (let i = 0; i < p.steps; i++) { node.cpu.step(); pcs.push(node.cpu.pc); }
    // (the last steps on _done's BRA to itself)
    assert.equal(pcs.at(-1), pcs.at(-2), `${p.name}: at its _done`);
    assert.deepEqual(node.log.map((l) => l.text), WARNINGS[p.name] ?? [], `${p.name}: its warnings`);
  }
  // what the programs do, as they say (MPLAB X's traces check every step)
  const regs = (name) => { const p = PROGRAMS.find((x) => x.name === name), n = new Pic24Node({ hex: hexOf(name) }); for (let i = 0; i < p.steps; i++) n.cpu.step(); return n.cpu.mem; };
  const ints = regs('interrupts');
  assert.deepEqual([ints[5], ints[6], ints[7]], [3, 1, 1], 'Timer1 three times, Timer2 once, one address error');
  const div = regs('muldiv');
  assert.deepEqual([div[0], div[1]], [0xa5, 0x812], 'the REPEATed moves\' W0 and pointer');
  assert.equal(regs('gpio')[1], 0xa5, 'PORTA reads LATA\'s outputs');
});

test('#5483 the trace\'s file: written and read back; a malformed one refused, its line said', () => {
  const t = selfTrace('alu', { steps: 5, watch: ['TBLPAG'] });
  const text = formatTrace(t);
  const lines = text.split('\n');
  assert.equal(lines[0], '# silinx-pic24\'s reference trace (#5483): alu');
  assert.equal(lines[3], `# columns ${[...CORE, 'TBLPAG'].join(' ')}`);
  assert.match(lines[4], /^000000( 0000){15} 0800 0000 0000 0000$/, 'the reset: PC 0, W15 0x0800');
  assert.deepEqual(parseTrace(text), t);
  assert.throws(() => parseTrace(text.replace(/^000000 /m, 'xyz ')), /trace:5: not a row of 20 hexadecimal words/);
  assert.throws(() => parseTrace(text.replace('# columns PC', '# columns W0')), /trace:4: its columns begin PC W0/);
  assert.throws(() => parseTrace('# columns PC'), /its columns begin/);
  assert.throws(() => parseTrace(lines.slice(0, 4).join('\n')), /no rows/);
  assert.throws(() => sfrAddress('U1RXREG'), /cannot be watched: reading it changes it/);
  assert.throws(() => sfrAddress('NOPE'), /no SFR NOPE/);
});

test('#5483 the comparison: the emulator\'s own trace has no divergence; one word changed, its row, the PC before it and every column that differs', () => {
  for (const p of PROGRAMS) {
    const t = selfTrace(p.name, { watch: p.watch });
    const r = compareTrace(hexOf(p.name), t);
    assert.equal(r.divergence, null, `${p.name}: ${r.divergence && divergenceText(p.name, r.divergence)}`);
    assert.equal(r.rows, p.steps + 1);
  }
  const t = selfTrace('alu', { watch: ['TBLPAG'] });
  const want = t.rows[30][2];
  t.rows[30][2] ^= 1;
  t.rows[30][CORE.length] = 7;
  const r = compareTrace(hexOf('alu'), t);
  assert.equal(r.rows, 30);
  assert.equal(divergenceText('alu.trace', r.divergence), `alu.trace row 30 (after the instruction at 0x${t.rows[29][0].toString(16).padStart(6, '0')}): W1 MPLAB X 0x${(want ^ 1).toString(16).padStart(4, '0')}, Silinx 0x${want.toString(16).padStart(4, '0')}; TBLPAG MPLAB X 0x0007, Silinx 0x0000`);
  t.rows[0][0] = 0x200;
  assert.match(divergenceText('alu', compareTrace(hexOf('alu'), t).divergence), /^alu row 0 \(after the reset\): PC MPLAB X 0x000200, Silinx 0x000000$/);
});

test('#5483 the comparison\'s alignment: MDB\'s Stepi may take an exception\'s entry with its handler\'s first instruction, or a REPEAT\'s iterations as one step', () => {
  // the interrupts' entries: no instruction run (their PC pushed) merged into the next row
  let entries = 0;
  const entry = (b, cpu) => cpu.mem[15] === b.sp + 4 && (cpu.mem[b.sp >> 1] | ((cpu.mem[(b.sp >> 1) + 1] & 0x7f) << 16)) === b.pc && cpu.pc !== b.pc;
  const merged = selfTrace('interrupts', { watch: ['IFS0'], skip: (b, cpu) => entry(b, cpu) && ++entries > 0 });
  assert.ok(entries >= 4, `${entries} entries merged`);
  assert.equal(compareTrace(hexOf('interrupts'), merged).divergence, null);
  // the REPEATs: their iterations but the last merged
  const repeats = selfTrace('muldiv');
  const collapsed = { ...repeats, rows: repeats.rows.filter((r, i) => i === 0 || !((repeats.rows[i - 1][17] & 0x10) && (r[17] & 0x10))) };
  assert.ok(collapsed.rows.length < repeats.rows.length - 50, `${repeats.rows.length} rows, ${collapsed.rows.length} with the REPEATs as one`);
  const c = compareTrace(hexOf('muldiv'), collapsed);
  assert.equal(c.divergence, null, c.divergence && divergenceText('muldiv', c.divergence));
  assert.equal(c.steps, repeats.rows.length - 1, 'every emulator\'s step taken');
  // a row merged that is neither: a divergence
  const wrong = { ...repeats, rows: repeats.rows.filter((r, i) => i !== 3) };
  assert.equal(compareTrace(hexOf('muldiv'), wrong).divergence.row, 3);
});

test('#5483 MDB\'s command file: the device, the simulator, the .hex, then each step\'s Stepi and reads after their markers', () => {
  const c = mdbCommands({ hexPath: '/w/alu.hex', steps: 2, watch: ['TMR1'] }).split('\n');
  assert.deepEqual(c.slice(0, 5), ['device PIC24FJ1024GB610', 'hwtool SIM', 'program "/w/alu.hex"', 'echo @r 0 W', 'x /r16xh 0x0000']);
  assert.deepEqual(c.slice(5, 15), ['echo @r 0 PCL', 'x /r1xh 0x002e', 'echo @r 0 PCH', 'x /r1xh 0x0030', 'echo @r 0 SR', 'x /r1xh 0x0042', 'echo @r 0 RCOUNT', 'x /r1xh 0x0036', 'echo @r 0 TMR1', 'x /r1xh 0x0190']);
  assert.equal(c[15], 'stepi');
  assert.deepEqual(c.slice(-4), ['x /r1xh 0x0190', 'echo @end', 'quit', '']);
  assert.equal(c.filter((l) => l === 'stepi').length, 2);
  assert.deepEqual(mdbCommands({ hexPath: 'a.hex', steps: 0, prelude: ['Set system.disableerrormsg true'] }).split('\n').slice(0, 3), ['device PIC24FJ1024GB610', 'Set system.disableerrormsg true', 'hwtool SIM']);
});

test('#5506 the script\'s --commands: each program\'s command file and .hex written, MDB not run', (t) => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-mplab-test-'));
  t.after(() => fs.rmSync(work, { recursive: true, force: true }));
  const r = spawnSync(process.execPath, [path.join(DIR, '../../../scripts/pic24-mplab-traces.mjs'), '--commands', '--work', work], { encoding: 'utf8', env: { ...process.env, CI: '' } });
  assert.deepEqual([r.status, r.stderr], [0, '']);
  assert.deepEqual(fs.readdirSync(work).sort(), PROGRAMS.flatMap((p) => [`${p.name}.hex`, `${p.name}.mdb.txt`]).sort());
  for (const p of PROGRAMS) {
    const hex = path.join(work, `${p.name}.hex`);
    assert.equal(fs.readFileSync(hex, 'utf8'), hexOf(p.name));
    assert.equal(fs.readFileSync(path.join(work, `${p.name}.mdb.txt`), 'utf8'), mdbCommands({ hexPath: hex.replace(/\\/g, '/'), steps: p.steps, watch: p.watch }), p.name);
  }
});

// MDB's output of a trace's rows, as it may print an examine: an address then the words, or the words alone
function mdbLog(t, style) {
  const out = ['Running', 'Programming target...', 'Program succeeded.'];
  t.rows.forEach((row, r) => {
    const val = { W: row.slice(1, 17), PCL: [row[0] & 0xffff], PCH: [row[0] >> 16], SR: [row[17]], RCOUNT: [row[18]] };
    t.watch.forEach((n, i) => { val[n] = [row[19 + i]]; });
    if (r) out.push('>stepi', 'Single breakpoint: @0x0 ');
    for (const x of mdbReads(t.watch)) {
      out.push(`/*@r ${r} ${x.name}*/`);
      const words = val[x.name].map((v) => (style === 'bare' ? v.toString(16).padStart(4, '0') : `0x${v.toString(16).padStart(4, '0')}`));
      if (style === 'bare') out.push(words.join(' '));
      else for (let i = 0; i < words.length; i += 8) out.push(`0x${(x.addr + 2 * i).toString(16).padStart(4, '0')}:\t${words.slice(i, i + 8).join('\t')}`);
    }
  });
  return [...out, '/*@end*/'].join('\n');
}

test('#5483 MDB\'s output read back: the rows of an address-and-words or a words-alone examine; a read without its words said, MDB\'s text quoted', () => {
  const t = selfTrace('timers', { watch: ['TMR1', 'IFS0'] });
  for (const style of ['addressed', 'bare']) assert.deepEqual(parseMdbLog(mdbLog(t, style), t.watch), t.rows, style);
  const log = mdbLog(t, 'addressed');
  assert.throws(() => parseMdbLog(log.replace(/(\/\*@r 3 SR\*\/\n)0x0042:\t0x[0-9a-f]{4}/, '$1Error: no memory'), t.watch), /row 3's SR has 0 of its 1 words in "\*\/\\nError: no memory/);
  assert.throws(() => parseMdbLog(log.replace(/\/\*@r 2 TMR1\*\/\n[^\n]*\n/, ''), t.watch), /row 2 lacks TMR1/);
  assert.throws(() => parseMdbLog('Error: unknown command', []), /no row in MDB's output/);
});

// the reference traces, MPLAB X's: any difference that known.txt does not list, with its reason, fails
const ORACLE = oracleFolder(DIR);
test('#5483 each program has its trace, and known.txt names no other', () => {
  assert.deepEqual([PROGRAMS.filter((p) => ORACLE.traceOf(p.name) === null).map((p) => p.name), strangers(ORACLE.known, PROGRAMS.map((p) => p.name))], [[], []]);
});
for (const p of PROGRAMS) {
  test(`#5483 ${p.name}: silinx-pic24 as MPLAB X's simulator but for the known differences, ${ORACLE.title(p.name)}`, () => {
    const ref = parseTrace(ORACLE.traceOf(p.name), `${p.name}.trace`);
    assert.equal(ref.hex, p.sha256, `${p.name}.trace was made of another ${p.name}.hex: made again`);
    assert.deepEqual(ref.watch, p.watch);
    assert.deepEqual(checkKnown(ORACLE.known, p.name, differences(hexOf(p.name), ref)), []);
  });
}
