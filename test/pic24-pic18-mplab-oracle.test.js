// MPLAB X's simulator as silinx-pic24/pic18's oracle (#10878, test/pic24-pic18-trace-lib.mjs), as the mid-range's (#5506):
// Silinx's own programs (test/fixtures/pic18-mplab/src: every instruction but SLEEP, the banks, the tables, the
// interrupts, the ports, the timers, the CCP modules, the USART's transmitter, RESET) run in the emulator against the traces
// MPLAB X's simulator made of the same .hex (traces/<name>.trace, by scripts/pic18-mplab-traces.mjs on the user's computer),
// row by row; the known differences are listed with their reasons (known.txt), any other one fails. What the mid-range's test
// checks of the traces' format (test/pic24-byte-trace-lib.mjs) is not checked again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { TABLE, op, texts } from './pic24-pic18-lib.mjs';
import { divergenceText, sha256 } from './pic24-byte-trace-lib.mjs';
import { DIR, CORE, address, assemble, program, programNames, load, silinxRow, step, formatTrace, parseTrace, compareTrace, differences, mdbCommands, mdbReads, parseMdbLog } from './pic24-pic18-trace-lib.mjs';
import { checkKnown, oracleFolder, strangers } from './pic24-known-lib.mjs';

const PROGRAMS = programNames().map(program), named = (name) => PROGRAMS.find((p) => p.name === name);

/** A program's trace as the emulator runs it; merge: an interrupt's entry in the next row, as MDB's Stepi may do. */
function selfTrace({ name, hex, watch, steps }, { merge = false } = {}) {
  const mcu = load(hex), rows = [silinxRow(mcu, watch)];
  for (let i = 0; i < steps; i++) if (!step(mcu) || !merge) rows.push(silinxRow(mcu, watch));
  return { program: name, hex: sha256(hex), source: 'silinx-pic24 (a test)', watch, rows };
}

test('#10878 the PIC18\'s programs: every instruction but SLEEP among them; each reaches its end with no warning, its registers what it says', () => {
  const code = PROGRAMS.map((p) => fs.readFileSync(path.join(DIR, 'src', `${p.name}.asm`), 'utf8').replace(/;.*/g, '')).join('\n');
  const used = new Set([...code.matchAll(/^(?:\w+:)?\s+([a-z][a-z+*-]*)/gm)].map((m) => m[1].toUpperCase()));
  assert.deepEqual(Object.keys(TABLE).filter((m) => !used.has(m)), ['SLEEP']);
  // (0x00 on, as the programs' comments have them)
  const RAM = {
    alu: [0x80, 0x80, 0x3c, 0x7e, 0x6e, 0xbc, 0x62, 0x98, 0x73, 0xff, 0x01, 0xff], ccp: [], flow: [3, 0, 5, 0x11, 0x22, 0x33, 0x66], interrupts: [5, 2, 5, 0x5a],
    latches: [0x5b, 0x44], memory: [0x21, 0, 0x21, 0x33, 0x33, 0x31, 0x34, 0x34, 0], ports: [0xa5, 0x5b, 0x0d, 0x0d, 0, 0x2f, 0x2f, 0x1f], reset: [0x3c, 1], sfrs: [0],
    tables: [0x12, 0x34, 0x56, 0x56, 0x04, 0xff, 0xa1, 0xa2, 0xa4, 0xff], timers: [], usart: [1],
  };
  assert.deepEqual(PROGRAMS.map((p) => p.name), Object.keys(RAM));
  for (const p of PROGRAMS) {
    const mcu = load(p.hex);
    for (let i = 0; i < p.steps; i++) step(mcu);
    assert.equal(mcu.cpu.pc, p.labels.get('done'), `${p.name}: at its done`);
    assert.deepEqual([...mcu.cpu.mem.slice(0, RAM[p.name].length)], RAM[p.name], p.name);
    assert.equal(mcu.cpu.mem[0x0f], 0, `${p.name}: no branch gone wrong`);
    assert.deepEqual(texts(mcu.cpu), [], p.name);
    assert.ok(p.steps > 15 && p.steps < 1000, `${p.name}: ${p.steps} steps`);
  }
});

test('#10878 the PIC18\'s assembler: byte addresses, two-word instructions, the branches\' offsets, the access bank or BSR\'s; what it cannot encode refused', () => {
  const a = assemble('  goto far\nback: movwf LATB\n  movwf 0x123, banked\n  addwf 0x20, w\n  btg 0x21, 7\n  movff 0x123, LATC\n  lfsr 1, 0x345\n  bz back\n  org 0x100\nfar: rcall back\n  dw 0x1234\n  watch TOSL');
  assert.deepEqual([...a.words], [
    ...[...op('GOTO', 0x100), ...op('MOVWF', 0x8a, 0), ...op('MOVWF', 0x23, 1), ...op('ADDWF', 0x20, 0, 0), ...op('BTG', 0x21, 7, 0), ...op('MOVFF', 0x123, 0xf8b), ...op('LFSR', 1, 0x345), ...op('BZ', -9)].map((w, i) => [2 * i, w]),
    [0x100, op('RCALL', -127)[0]], [0x102, 0x1234]]);
  assert.deepEqual([a.labels.get('far'), a.watch], [0x100, ['TOSL']]);
  assert.throws(() => assemble('  movwf 0x90', 'x.asm'), /^Error: x\.asm:1: MOVWF: 0x90 is not in the access bank \(banked\)$/);
  assert.throws(() => assemble('  addwf 0x20', 'x.asm'), /^Error: x\.asm:1: ADDWF: an operand is missing$/);
  assert.throws(() => assemble('  bz 0x200', 'x.asm'), /^Error: x\.asm:1: BZ: 0x200 is out of its reach$/);
  assert.throws(() => assemble('  movf 0x20, w\n  movwt 1', 'x.asm'), /^Error: x\.asm:2: no instruction movwt$/);
  for (const n of ['TMR0L', 'RCREG', 'POSTINC1']) assert.throws(() => assemble(`  watch ${n}`), new RegExp(`${n} cannot be watched: reading it changes it, or another`));
  assert.throws(() => address('PORTX'), /no register PORTX/);
});

test('#10878 the PIC18\'s comparison: the emulator\'s own traces have no divergence, their file written and read back; one byte changed, its row and what differs', () => {
  for (const p of PROGRAMS) {
    const r = compareTrace(p.hex, parseTrace(formatTrace(selfTrace(p))));
    assert.equal(r.divergence, null, r.divergence && divergenceText(p.name, r.divergence));
    assert.equal(r.rows, p.steps + 1);
  }
  const p = named('alu'), t = selfTrace(p);
  assert.equal(formatTrace(t).split('\n')[0], '# silinx-pic24/pic18\'s reference trace (#10878): alu');
  t.rows[1][CORE.indexOf('WREG')] ^= 1;
  assert.equal(divergenceText('alu.trace', compareTrace(p.hex, t).divergence), 'alu.trace row 1 (after the instruction at 0x0000): WREG MPLAB X 0x7e, Silinx 0x7f');
});

test('#10878 the PIC18\'s comparison\'s alignment: an interrupt\'s entry with its handler\'s first instruction as one step, of both priorities', () => {
  const p = named('interrupts'), whole = selfTrace(p), merged = selfTrace(p, { merge: true });
  assert.equal(whole.rows.length - merged.rows.length, 7, 'five of the high priority, two of the low');
  const r = compareTrace(p.hex, merged);
  assert.equal(r.divergence, null, r.divergence && divergenceText('interrupts', r.divergence));
});

test('#10878 the PIC18\'s script\'s --commands: each program\'s command file for this device and its .hex, MDB not run', (t) => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-mplab-test-'));
  t.after(() => fs.rmSync(work, { recursive: true, force: true }));
  const r = spawnSync(process.execPath, [path.join(DIR, '../../../scripts/pic18-mplab-traces.mjs'), '--commands', '--work', work], { encoding: 'utf8', env: { ...process.env, CI: '' } });
  assert.deepEqual([r.status, r.stderr], [0, '']);
  assert.deepEqual(fs.readdirSync(work).sort(), PROGRAMS.flatMap((p) => [`${p.name}.hex`, `${p.name}.mdb.txt`]).sort());
  for (const p of PROGRAMS) {
    const hex = path.join(work, `${p.name}.hex`), text = fs.readFileSync(path.join(work, `${p.name}.mdb.txt`), 'utf8');
    assert.equal(fs.readFileSync(hex, 'utf8'), p.hex);
    assert.equal(text, mdbCommands({ hexPath: hex.replace(/\\/g, '/'), steps: p.steps, watch: p.watch }), p.name);
    assert.match(text, /^device PIC18F452\nhwtool SIM\n/);
  }
});

test('#10878 MDB\'s output read back into the PIC18\'s rows', () => {
  const p = named('usart'), t = selfTrace(p), h = (v) => `0x${v.toString(16).padStart(2, '0')}`;
  const log = t.rows.map((row, r) => { let i = 0; return mdbReads(p.watch).map((x) => `@r ${r} ${x.name}\n0x${x.addr.toString(16).padStart(4, '0')}: ${row.slice(i, i += x.n).map(h).join(' ')}`).join('\n'); }).join('\n');
  assert.deepEqual(parseMdbLog(`${log}\n@end`, p.watch), t.rows);
});

// the reference traces, MPLAB X's: any difference that known.txt does not list, with its reason, fails
const ORACLE = oracleFolder(DIR);
test('#10878 each program has its trace, and known.txt names no other', () => {
  assert.deepEqual([PROGRAMS.filter((p) => ORACLE.traceOf(p.name) === null).map((p) => p.name), strangers(ORACLE.known, PROGRAMS.map((p) => p.name))], [[], []]);
});
for (const p of PROGRAMS) {
  test(`#10878 PIC18F452, ${p.name}: silinx-pic24/pic18 as MPLAB X's simulator but for the known differences, ${ORACLE.title(p.name)}`, () => {
    const ref = parseTrace(ORACLE.traceOf(p.name), `${p.name}.trace`);
    assert.equal(ref.hex, sha256(p.hex), `${p.name}.trace was made of another ${p.name}.asm: made again`);
    assert.deepEqual(ref.watch, p.watch);
    assert.deepEqual(checkKnown(ORACLE.known, p.name, differences(p.hex, ref)), []);
  });
}
