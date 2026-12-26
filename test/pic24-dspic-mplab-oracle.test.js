// MPLAB X's simulator as silinx-pic24/dspic's oracle (#10949, test/pic24-dspic-trace-lib.mjs), as the PIC24's (#5483):
// Silinx's own programs (test/fixtures/dspic33-mplab/src: the accumulators, the multiplier, the prefetches, DO, modulo and
// bit-reversed addressing, the dsPIC33E's own instructions, the traps, the interrupts, the data's pages) run in the emulator
// against the traces MPLAB X's simulator made of the same .hex (traces/<name>.trace, by scripts/dspic33-mplab-traces.mjs on
// the user's computer), row by row; the known differences are listed with their reasons (known.txt), any other one fails. What the
// PIC24's test checks of the traces' format is not checked again: here the programs, this chip's registers and MDB's side.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DspicNode } from '../packages/silinx-pic24/src/dspic/index.js';
import { CORE, divergenceText, sha256 } from './pic24-trace-lib.mjs';
import { DIR, address, build, program, programNames, formatTrace, parseTrace, silinxRow, compareTrace, differences, mdbCommands, mdbReads, parseMdbLog } from './pic24-dspic-trace-lib.mjs';
import { checkKnown, oracleFolder, strangers } from './pic24-known-lib.mjs';

const PROGRAMS = programNames().map(program), named = (name) => PROGRAMS.find((p) => p.name === name);

/** A program's trace as the emulator runs it; merge: an exception's entry in the next row, as MDB's Stepi may do. */
function selfTrace({ name, hex, watch, steps }, { merge = false } = {}) {
  const { cpu } = new DspicNode({ hex }), rows = [silinxRow(cpu, watch)];
  let entries = 0;
  for (let i = 0; i < steps; i++) {
    const pc = cpu.pc, sp = cpu.mem[15];
    cpu.step();
    const entry = cpu.mem[15] === sp + 4 && (cpu.mem[sp >> 1] & 0xfffe) === pc && cpu.npc < 0;
    if (entry) entries++;
    if (!entry || !merge) rows.push(silinxRow(cpu, watch));
  }
  return { program: name, hex: sha256(hex), source: 'silinx-pic24 (a test)', watch, rows, entries };
}
const traceOf = ({ entries, ...t }) => t;

test('#10949 the oracle\'s programs: every instruction the dsPIC33 has and the PIC24 has not among them; each reaches its end', () => {
  assert.deepEqual(PROGRAMS.map((p) => p.name), ['accumulators', 'addressing', 'divfw1', 'do', 'flow33e', 'interrupts', 'multiply', 'pages', 'prefetch', 'sfrs', 'spaces', 'trapdiv', 'traps', 'trapstack']);
  const code = PROGRAMS.map((p) => fs.readFileSync(path.join(DIR, 'src', `${p.name}.s`), 'utf8').replace(/;.*/g, '')).join('\n');
  const used = new Set([...code.matchAll(/^(?:\w+:)?\s+([a-z][\w.]*)/gm)].map((m) => m[1]));
  const OWN = ['mac', 'msc', 'mpy', 'mpy.n', 'ed', 'edac', 'movsac', 'lac', 'sac', 'sac.r', 'sftac', 'divf', 'do', 'call.l', 'goto.l', 'movpag',
    ...['ss', 'su', 'us', 'uu'].flatMap((k) => [`mul.${k}`, `mulw.${k}`]), ...['eq', 'ne', 'gt', 'lt'].flatMap((k) => [`cps${k}`, `cpb${k}`])];
  assert.deepEqual(OWN.filter((m) => !used.has(m)), []);
  for (const form of [/clr [ab]\b/, /add [ab]\b/, /add w\d+, [ab]\b/, /sub [ab]\b/, /neg [ab]\b/, /bra oa,/, /bra ob,/, /bra sa,/, /bra sb,/, /bra w\d/, /goto w\d/, /call w\d/, /rcall w\d/, /repeat w\d/]) assert.match(code, form);
  for (const p of PROGRAMS) assert.ok(p.steps > 10 && p.steps < 1000, `${p.name}: ${p.steps} steps`);
});

test('#10949 the programs in the emulator: at their end, their exact warnings (the traps, the prefetches from the other data space), what they compute', () => {
  const trap = (pc, why, kind) => `PC 0x${pc}: ${why}: ${kind} trap`;   // (one that repeats at its place is said once, #11038)
  const WARNINGS = {
    spaces: ['an X prefetch at 0x9100, in the Y data space: it reads 0', 'a Y prefetch at 0x1100, outside the Y data space: it reads 0'],
    trapdiv: [trap('00020A', 'a divide by zero', 'math error'), 'DIV executed 17 times, not 18 (as REPEAT #17\'s target): its result is the 18 iterations\'',
      trap('000210', 'a divide by zero', 'math error'), trap('000216', 'a divide by zero', 'math error')],
    traps: [trap('00020E', 'a word read at the odd address 0x1001', 'address error'), trap('000212', 'a word write at the odd address 0x1001', 'address error'), trap('000218', 'SFTAC by 17, not -16 to 16', 'math error'),
      trap('000222', 'accumulator A overflowed into its guard bits', 'math error'), trap('000234', 'accumulator A overflowed its 40 bits', 'math error')],
    trapstack: [trap('00021C', 'a DO loop in 4 others', 'general software error'), trap('000232', 'the stack pointer at 0x3102 (SPLIM 0x3100)', 'stack error'),
      trap('000234', 'the stack pointer at 0x3104 (SPLIM 0x3100)', 'stack error')],
  };
  const W = {};
  for (const p of PROGRAMS) {
    const node = new DspicNode({ hex: p.hex }), pcs = [];
    for (let i = 0; i < p.steps; i++) { node.cpu.step(); pcs.push(node.cpu.pc); }
    assert.deepEqual(pcs.slice(-2), [p.labels.done, p.labels.done], `${p.name}: at its done`);
    assert.deepEqual(node.log.map((l) => l.text), WARNINGS[p.name] ?? [], `${p.name}: its warnings`);
    W[p.name] = [...node.cpu.mem.slice(0, 16)];
  }
  // (the loops' turns counted by hand; a word table's words; the traps taken)
  assert.deepEqual(W.do.slice(3, 7), [2, 4, 8, 16], 'one to four loops deep, twice each');
  assert.deepEqual([W.do[7], W.do[9], W.do[10]], [3, 2, 2], 'EDT ends the third turn; from the last two instructions, the turn after the first');
  assert.deepEqual(W.pages.slice(3, 8), [0x3456, 0x9abc, 0xf0, 0x78, 0x1357]);
  assert.deepEqual([W.traps[10], W.traps[11]], [2, 3]);
  assert.deepEqual([W.trapstack[12], W.trapstack[13]], [1, 1]);
  assert.deepEqual([3, 8, 10, 12].map((n) => W.flow33e[n]), [0x124, 0xffe7, 0xffe7, 0xff65], 'the REPEAT\'s 0x124 turns; 5 by -5; -5 by 31');
});

test('#10949 the programs\' build: the vectors by their handlers\' labels, the configuration words, `watch`; an unknown name refused', () => {
  const p = build('    watch acc TMR1 ; the accumulators\nmain: nop\n__MathError: retfie\ndone: bra done');
  assert.deepEqual(p.watch, ['ACCAL', 'ACCAH', 'ACCAU', 'ACCBL', 'ACCBH', 'ACCBU', 'TMR1']);
  const { cpu } = new DspicNode({ hex: p.hex });
  assert.deepEqual([cpu.progWord(0), cpu.progWord(0x0c), cpu.progWord(0x0a), cpu.progWord(0xf8000a) & 0xff, cpu.progWord(0xf8000e) & 0xff], [0x040200, 0x202, 0, 0x7f, 0xdf]);
  assert.throws(() => build('    watch W0REG\nmain: nop'), /^Error: no SFR W0REG$/);
  assert.throws(() => build('main: nope', 'x.s'), /x\.s:3: no instruction NOPE/);
});

test('#10949 the comparison: the emulator\'s own traces have no divergence, their file written and read back; one word changed, its row and what differs', () => {
  for (const p of PROGRAMS) {
    const t = traceOf(selfTrace(p)), r = compareTrace(p.hex, parseTrace(formatTrace(t)));
    assert.equal(r.divergence, null, r.divergence && divergenceText(p.name, r.divergence));
    assert.equal(r.rows, p.steps + 1);
  }
  const p = named('accumulators'), t = traceOf(selfTrace(p)), at = CORE.length + p.watch.indexOf('ACCAH');
  assert.equal(formatTrace(t).split('\n')[0], '# silinx-pic24/dspic\'s reference trace (#10949): accumulators');
  t.rows[7][at] ^= 1;
  assert.equal(divergenceText('accumulators.trace', compareTrace(p.hex, t).divergence), 'accumulators.trace row 7 (after the instruction at 0x00020a): ACCAH MPLAB X 0x0001, Silinx 0x0000');
});

test('#10949 reading an SFR for a row takes the program no time: Timer1 the same with it watched or not', () => {
  const p = named('interrupts'), run = (watch) => { const { cpu } = new DspicNode({ hex: p.hex }); for (let i = 0; i < p.steps; i++) { cpu.step(); silinxRow(cpu, watch); } return cpu.cycles; };
  assert.equal(run(p.watch), run([]));
});

test('#10949 the comparison\'s alignment: an exception\'s entry with its handler\'s first instruction as one step, a frame\'s SFA in the address pushed', () => {
  for (const [name, n] of [['interrupts', 13], ['traps', 5]]) {
    const p = named(name), t = selfTrace(p, { merge: true });
    assert.equal(t.entries, n, `${name}: its exceptions`);
    const r = compareTrace(p.hex, traceOf(t));
    assert.equal(r.divergence, null, r.divergence && divergenceText(name, r.divergence));
  }
});

test('#10949 the script\'s --commands: each program\'s command file for this device and its .hex, MDB not run', (t) => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-mplab-test-'));
  t.after(() => fs.rmSync(work, { recursive: true, force: true }));
  const r = spawnSync(process.execPath, [path.join(DIR, '../../../scripts/dspic33-mplab-traces.mjs'), '--commands', '--work', work], { encoding: 'utf8', env: { ...process.env, CI: '' } });
  assert.deepEqual([r.status, r.stderr], [0, '']);
  assert.deepEqual(fs.readdirSync(work).sort(), PROGRAMS.flatMap((p) => [`${p.name}.hex`, `${p.name}.mdb.txt`]).sort());
  for (const p of PROGRAMS) {
    const hex = path.join(work, `${p.name}.hex`), text = fs.readFileSync(path.join(work, `${p.name}.mdb.txt`), 'utf8');
    assert.equal(fs.readFileSync(hex, 'utf8'), p.hex);
    assert.equal(text, mdbCommands({ hexPath: hex.replace(/\\/g, '/'), steps: p.steps, watch: p.watch }), p.name);
    assert.match(text, /^device dsPIC33EP512MU810\nhwtool SIM\n/);
  }
});

test('#10949 MDB\'s output read back into this chip\'s rows', () => {
  const p = named('traps'), t = traceOf(selfTrace(p)), h = (v) => `0x${v.toString(16).padStart(4, '0')}`;
  const log = t.rows.map((row, r) => mdbReads(p.watch).map((x) => {
    const at = { W: 1, SR: 17, RCOUNT: 18 }[x.name] ?? CORE.length + p.watch.indexOf(x.name);
    const words = x.name === 'PCL' ? [row[0] & 0xffff] : x.name === 'PCH' ? [row[0] >> 16] : row.slice(at, at + x.n);
    return `@r ${r} ${x.name}\n${h(x.addr)}: ${words.map(h).join(' ')}`;
  }).join('\n')).join('\n');
  assert.deepEqual(parseMdbLog(`${log}\n@end`, p.watch), t.rows);
  assert.equal(address('INTCON1'), 0x8c0);
});

// the reference traces, MPLAB X's: any difference that known.txt does not list, with its reason, fails
const ORACLE = oracleFolder(DIR);
test('#10949 each program has its trace, and known.txt names no other', () => {
  assert.deepEqual([PROGRAMS.filter((p) => ORACLE.traceOf(p.name) === null).map((p) => p.name), strangers(ORACLE.known, PROGRAMS.map((p) => p.name))], [[], []]);
});
for (const p of PROGRAMS) {
  test(`#10949 ${p.name}: silinx-pic24/dspic as MPLAB X's simulator but for the known differences, ${ORACLE.title(p.name)}`, () => {
    const ref = parseTrace(ORACLE.traceOf(p.name), `${p.name}.trace`);
    assert.equal(ref.hex, sha256(p.hex), `${p.name}.trace was made of another ${p.name}.s: made again`);
    assert.deepEqual(ref.watch, p.watch);
    assert.deepEqual(checkKnown(ORACLE.known, p.name, differences(p.hex, ref)), []);
  });
}
