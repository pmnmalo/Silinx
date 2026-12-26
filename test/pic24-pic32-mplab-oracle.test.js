// MPLAB X's simulator as silinx-pic24/pic32's oracle (#10976, test/pic24-pic32-trace-lib.mjs), as the PIC24's (#5483):
// Silinx's own programs (test/fixtures/pic32-mplab/src: MIPS32's and MIPS16e's instructions, the exceptions, the interrupts,
// the peripherals and their registers' bits) run in the emulator against the traces MPLAB X's simulator made of the same .hex
// (traces/<name>.trace, by scripts/pic32-mplab-traces.mjs on the user's computer), row by row; the known differences are listed
// with their reasons (known.txt), any other one fails.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { assemble, Pic32Mcu } from './pic24-pic32-asm.mjs';
import { CORE, DIR, compareTrace, differences, divergenceText, formatTrace, mdbCommands, parseMdbLog, parseTrace, program, programNames, sha256, silinxRow } from './pic24-pic32-trace-lib.mjs';
import { checkKnown, oracleFolder, strangers } from './pic24-known-lib.mjs';

const PROGRAMS = programNames().map(program), named = (name) => PROGRAMS.find((p) => p.name === name);

/** A program's trace as the emulator runs it. */
function selfTrace({ name, hex, watch, steps }) {
  const mcu = new Pic32Mcu(hex), rows = [silinxRow(mcu, watch)];
  for (let i = 0; i < steps; i++) { mcu.cpu.step(); rows.push(silinxRow(mcu, watch)); }
  return { program: name, hex: sha256(hex), source: 'silinx-pic24 (a test)', watch, rows };
}

test('#10976 the oracle\'s programs in the emulator: each reaches its end, with its exact warnings', () => {
  const nothing = (access, at) => `${access} the physical address 0x${at}: no memory or device there`, raised = (t) => `exception: ${t}`;
  const off = (t) => `no exception, as BMXCON's BMXERRDS is 0: ${t}`, jtag = [['RA0', 'TMS'], ['RA1', 'TCK'], ['RA4', 'TDI'], ['RA5', 'TDO']]
    .map(([pin, name]) => `${pin} is the JTAG port's ${name} until DDPCON's JTAGEN is cleared: the port does not drive it`);
  const WARNINGS = {
    buserr: [nothing('read of', '1F000000'), nothing('write to', '1F000000'), nothing('read of', '00100000'), nothing('read of', '40000000'),
      'write to the physical address 0x1D000000: the program flash is read-only'].map(raised),
    buserroff: [off(nothing('read of', '1F000000')), off(nothing('write to', '1F000000')), off(nothing('read of', '00100000')), off(nothing('write to', '00100000')),
      raised(nothing('read of', '00100000')), off(nothing('read of', '00100000'))],
    divedge: Array(2).fill('a division by zero: the result in HI and LO is not defined'),
    except: [...['ADD', 'ADDI', 'SUB'].map((n) => `${n}'s result does not fit in 32 bits`),
      ...['load of 4', 'load of 2', 'store of 4', 'store of 2'].map((t) => `misaligned ${t} bytes at 0xA0000401`)].map(raised),
    'masks-ports': jtag,
    ports: jtag,
    'masks-serialcon': [...[1, 2].flatMap((n) => ['IREN, its infrared coder,', 'ABAUD, its measure of the bauds,', 'RTSMD, RTS\'s simplex mode,', 'ADM_EN, its automatic address detection,'].map((t) => `UART${n}: ${t} is not emulated`)),
      ...[1, 2].map((n) => `SPI${n}: the framed mode (FRMEN) is not emulated: it works without its frame's pulse`)],
    osc: ['OSCCON, OSCTUN or RSWRST is written with the system locked: ignored (SYSKEY is given 0xAA996655, then 0x556699AA, first)'],
    status: ['Status\'s RE bit, the bytes reversed in user mode, is not emulated'],
  };
  assert.equal(PROGRAMS.length, 41);
  for (const p of PROGRAMS) {
    const { cpu } = new Pic32Mcu(p.hex);
    for (let i = 0; i < p.steps; i++) cpu.step();
    assert.ok([0, 4].includes((cpu.pc >>> 0) - (p.labels.done >>> 0)), `${p.name}: at its done`);
    assert.deepEqual(cpu.log.map((l) => l.text), WARNINGS[p.name] ?? [], `${p.name}: its warnings`);
  }
});

test('#10976 the programs\' assembler: li, put, get, a branch, MIPS16e; what it does not know refused with its line', () => {
  const p = assemble('watch TRISA\nli t0, 0x12345678\nput LATA, 0x55\nget t1, LATA\nJALX m\nNOP\ndone: BEQ zero, zero, done\nNOP\n.org 0xBFC00100\n.mips16\nm: LI v0, 7\nJRRA\nNOP');
  assert.deepEqual([p.watch, p.labels.m >>> 0], [['TRISA'], 0xbfc00101]);
  const { cpu } = new Pic32Mcu(p.hex);
  for (let i = 0; i < 20; i++) cpu.step();
  assert.deepEqual([cpu.r[8], cpu.r[9], cpu.r[2], cpu.log.length], [0x12345678, 0x55, 7, 0]);
  for (const [source, why] of [['NOP\nnope t0', 'x.s:2: no instruction nope: nope t0'], ['ADDU t0, t1', 'x.s:1: operands: ADDU t0, t1'], ['ADDU t0, t1, q', 'x.s:1: no register q: ADDU t0, t1, q'],
    ['NOP\n.org 0xBFC00000\nNOP', 'x.s: two things at 0xbfc00000']]) assert.throws(() => assemble(source, 'x.s'), { message: why });
});

test('#10976 the comparison: the emulator\'s own traces have no divergence, their file written and read back; one word changed, its row and what differs', () => {
  for (const p of PROGRAMS) {
    const r = compareTrace(p.hex, parseTrace(formatTrace(selfTrace(p))));
    assert.equal(r.divergence, null, r.divergence && divergenceText(p.name, r.divergence));
    assert.equal(r.rows, p.steps + 1);
  }
  const p = named('flow'), t = selfTrace(p), { rows } = t;
  assert.equal(formatTrace(t).split('\n')[0], '# silinx-pic24/pic32\'s reference trace (#10976): flow');
  rows[1][CORE.indexOf('t0')] ^= 1;
  const d = compareTrace(p.hex, t).divergence;
  assert.equal(divergenceText('flow.trace', d), `flow.trace row 1 (after the instruction at 0xbfc00000): t0 MPLAB X 0x${rows[1][8].toString(16)}, Silinx 0x${(rows[1][8] ^ 1).toString(16)}`);
  rows[3][0] += 4;
  assert.deepEqual([differences(p.hex, t).end, differences(p.hex, t).diffs.length], [3, 1]);
});

test('#10976 a trace\'s malformed lines, each an error with its number', () => {
  const text = formatTrace(selfTrace(named('flow'))), lines = text.split('\n'), cut = (from, to) => lines.map((l, i) => (i === from ? to(l) : l)).join('\n');
  assert.throws(() => parseTrace(cut(5, (l) => l.slice(l.indexOf(' ') + 1)), 'f'), { message: /^f:6: not a row of \d+ hexadecimal words$/ });
  assert.throws(() => parseTrace(cut(3, (l) => l.replace('PC at', 'at PC')), 'f'), { message: /^f:4: its columns begin PC at v0/ });
  assert.throws(() => parseTrace(cut(3, () => ''), 'f'), { message: 'f:5: a row before the columns' });
  assert.throws(() => parseTrace(lines.slice(0, 4).join('\n'), 'f'), { message: 'f: no rows' });
  assert.throws(() => parseTrace('', 'f'), { message: 'f: no columns' });
});

test('#10976 HI and LO a row or two late in MPLAB X are no difference; later, or another value, they are', () => {
  const p = assemble('li t0, 3\nli t1, 5\nMULT t0, t1\nNOP\nNOP\nNOP\ndone: BEQ zero, zero, done\nNOP'), LO = CORE.indexOf('LO');
  const run = (shown) => {
    const t = selfTrace({ name: 'x', ...p, steps: 8 });
    shown.forEach((v, i) => { t.rows[5 + i][LO] = v; });
    return differences(p.hex, t).diffs.map((d) => [d.row, d.column, d.mplab, d.silinx]);
  };
  assert.deepEqual(run([15]), []);
  assert.deepEqual(run([0]), []);
  assert.deepEqual(run([0, 0]), []);
  assert.deepEqual(run([0, 0, 0]), [[5, 'LO', 0, 15], [7, 'LO', 0, 15]], 'three rows late');
  assert.deepEqual(run([7]), [[5, 'LO', 7, 15]]);
});

test('#10976 the script\'s --commands: each program\'s command file for this device and its .hex, MDB not run', (t) => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-mplab-test-'));
  t.after(() => fs.rmSync(work, { recursive: true, force: true }));
  const r = spawnSync(process.execPath, [path.join(DIR, '../../../scripts/pic32-mplab-traces.mjs'), '--commands', '--work', work], { encoding: 'utf8', env: { ...process.env, CI: '' } });
  assert.deepEqual([r.status, r.stderr], [0, '']);
  assert.deepEqual(fs.readdirSync(work).sort(), PROGRAMS.flatMap((p) => [`${p.name}.hex`, `${p.name}.mdb.txt`]).sort());
  for (const p of PROGRAMS) {
    const hex = path.join(work, `${p.name}.hex`), text = fs.readFileSync(path.join(work, `${p.name}.mdb.txt`), 'utf8');
    assert.equal(fs.readFileSync(hex, 'utf8'), p.hex);
    assert.equal(text, mdbCommands({ hexPath: hex.replace(/\\/g, '/'), steps: p.steps, watch: p.watch }), p.name);
    assert.match(text, /^device PIC32MX360F512L\nhwtool SIM\n/);
  }
});

test('#10976 MDB\'s output read back into rows: a waiting instruction\'s steps are one row, the steps past the program left out; a register missing, no program, errors', () => {
  const p = named('count'), t = selfTrace(p), cols = [...CORE, ...p.watch], h = (v) => v.toString(16).toUpperCase();
  const row = (r, i) => `${i ? `\taddress:0x${h(r[0])}\n` : ''}${cols.slice(1).map((n, k) => `>${n}=${h(r[k + 1])}`).join('\n')}`;
  const late = t.rows[3].with(CORE.indexOf('t0'), 0x77);
  const log = ['Program succeeded.', ...t.rows.slice(0, 3).map(row), row(late, 3), ...t.rows.slice(3).map((r) => row(r, 1))].join('\n');
  assert.deepEqual(parseMdbLog(log, p.watch), t.rows);
  assert.deepEqual(parseMdbLog(log, p.watch, 6), t.rows.slice(0, 7));
  assert.equal(parseMdbLog(log.replace(/>v0=\w+/, '>v0=-1'), p.watch)[0][2], 0xffffffff, 'a negative number is its 32 bits');
  assert.throws(() => parseMdbLog(log.replace(/>v0=\w+/, ''), p.watch), { message: 'MDB\'s output: row 0 lacks v0' });
  assert.throws(() => parseMdbLog('No device', p.watch), { message: 'no "Program succeeded" in MDB\'s output: MDB did not run the command file' });
});

// the reference traces, MPLAB X's: any difference that known.txt does not list, with its reason, fails
const ORACLE = oracleFolder(DIR);
test('#10976 each program has its trace, and known.txt names no other', () => {
  assert.deepEqual([PROGRAMS.filter((p) => ORACLE.traceOf(p.name) === null).map((p) => p.name), strangers(ORACLE.known, PROGRAMS.map((p) => p.name))], [[], []]);
});
for (const p of PROGRAMS) {
  test(`#10976 ${p.name}: silinx-pic24/pic32 as MPLAB X's simulator but for the known differences, ${ORACLE.title(p.name)}`, () => {
    const ref = parseTrace(ORACLE.traceOf(p.name), `${p.name}.trace`);
    assert.equal(ref.hex, sha256(p.hex), `${p.name}.trace was made of another ${p.name}.s: made again`);
    assert.deepEqual(ref.watch, p.watch);
    assert.deepEqual(checkKnown(ORACLE.known, p.name, differences(p.hex, ref)), []);
  });
}
