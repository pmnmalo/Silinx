// MPLAB X's simulator as silinx-pic24/pic16's oracle (#5506, test/pic24-pic16-trace-lib.mjs), as the PIC24's (#5483):
// Silinx's own programs (test/fixtures/pic16-mplab/src: every instruction, the banks, the interrupts, the ports, the
// timers, the USART's transmitter) run in the emulator against the traces MPLAB X's simulator made of the same .hex
// (traces/<name>.trace, by scripts/pic16-mplab-traces.mjs on the user's computer), row by row; the
// known differences are listed with their reasons (known.txt), any other one fails. The assembler, the trace's format, the comparison, MDB's command files
// and the reading of its output are tested here on traces made from the emulator itself: they say nothing of MPLAB X. The
// PIC16F628A's the same (#10878, test/fixtures/pic16f628a-mplab).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { TABLE, texts } from './pic24-pic16-lib.mjs';
import { divergenceText, sha256 } from './pic24-byte-trace-lib.mjs';
import { ORACLES, step } from './pic24-pic16-trace-lib.mjs';
import { checkKnown, oracleFolder, strangers } from './pic24-known-lib.mjs';

const { DIR, CORE, assemble, program, programNames, load, silinxRow, formatTrace, parseTrace, compareTrace, mdbCommands, mdbReads, parseMdbLog } = ORACLES.PIC16F877A;

const PROGRAMS = programNames().map(program), named = (name) => PROGRAMS.find((p) => p.name === name);

/** A program's trace as the emulator runs it; merge: an interrupt's entry in the next row, as MDB's Stepi may do. */
function selfTrace({ name, hex, watch, steps }, { merge = false } = {}) {
  const mcu = load(hex), rows = [silinxRow(mcu, watch)];
  for (let i = 0; i < steps; i++) if (!step(mcu) || !merge) rows.push(silinxRow(mcu, watch));
  return { program: name, hex: sha256(hex), source: 'silinx-pic24 (a test)', watch, rows };
}

test('#5506 the oracle\'s programs: every instruction among them; each reaches its end with no warning, its registers what it says', () => {
  assert.deepEqual(PROGRAMS.map((p) => p.name), ['alu', 'banks', 'flow', 'interrupts', 'ports', 'sfrs', 'timers', 'usart']);
  const used = new Set();
  for (const p of PROGRAMS) for (const [, m] of fs.readFileSync(path.join(DIR, 'src', `${p.name}.asm`), 'utf8').matchAll(/^(?:\w+:)?\s+([a-z]+)\b/gm)) used.add(m.toUpperCase());
  assert.deepEqual(Object.keys(TABLE).filter((m) => !used.has(m)), []);
  // (0x20 on, as the programs' comments have them)
  const RAM = {
    alu: [0, 0x73, 0x70, 0xf1, 0x71, 0, 0, 0x1f, 0, 0, 0xf8],
    banks: [0x12, 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x11, 0x12, 0x11, 0],
    flow: [0x82, 0, 0, 0x33, 0x5b],
    interrupts: [1, 2, 1, 0x55],
    ports: [0xa5, 0x0d, 0x2f, 0x5a],
    sfrs: [],
    timers: [4],
    usart: [1],
  };
  for (const p of PROGRAMS) {
    const mcu = load(p.hex), pcs = [];
    for (let i = 0; i < p.steps; i++) { step(mcu); pcs.push(mcu.cpu.pc); }
    assert.deepEqual(pcs.slice(-2), [p.labels.get('done'), p.labels.get('done')], `${p.name}: at its done`);
    assert.deepEqual([...mcu.cpu.mem.slice(0x20, 0x20 + RAM[p.name].length)], RAM[p.name], p.name);
    assert.deepEqual(texts(mcu.cpu), [], p.name);
    assert.ok(p.steps > 15 && p.steps < 1000, `${p.name}: ${p.steps} steps`);
  }
  const { rows } = selfTrace(named('sfrs'));
  assert.deepEqual(rows.at(-1).slice(CORE.length), [0x3f, 0xff, 0x59, 0xff, 0xcf, 0x3e, 0xcf, 0x59]);
  assert.equal(rows.at(-1)[1], 0x1f, 'STATUS cleared: 000u u1uu (register 2-1), its u bits ones before');
});

test('#5506 the programs\' assembler: its words, labels and directives; what it does not know refused, its line said', () => {
  const a = assemble('start: movlw high far ; a comment\n  movwf TRISB\n  addwf 0x21, W\n  bsf STATUS, 5\n  call far\n  config 0x3f3a\n  watch TMR0 PORTB\n  org 0x900\nfar: goto start\n');
  assert.deepEqual([...a.words], [[0, 0x3009], [1, 0x0086], [2, 0x0721], [3, 0x1683], [4, 0x2100], [0x900, 0x2800]]);
  assert.deepEqual([a.config, a.watch, a.labels.get('far')], [0x3f3a, ['TMR0', 'PORTB'], 0x900]);
  assert.throws(() => assemble('nop\n  banksel 3', 'x.asm'), /^Error: x\.asm:2: no instruction banksel$/);
  assert.throws(() => assemble('  movlw count', 'x.asm'), /^Error: x\.asm:1: what is count\?$/);
  assert.throws(() => assemble('  movwf 0x20, f', 'x.asm'), /^Error: x\.asm:1: MOVWF: 1 operands, not 2$/);
  assert.throws(() => assemble('a: nop\na: nop', 'x.asm'), /^Error: x\.asm:2: a twice$/);
  assert.throws(() => assemble('  nop\n  org 0\n  nop', 'x.asm'), /^Error: x\.asm:3: address 0x0000 twice$/);
  assert.throws(() => assemble('  watch RCREG'), /RCREG cannot be watched: reading it changes it/);
  assert.throws(() => assemble('  watch WREG'), /no register WREG/);
});

test('#5506 the trace\'s file: written and read back; a malformed one refused, its line said', () => {
  const t = selfTrace(named('ports')), text = formatTrace(t), lines = text.split('\n');
  assert.deepEqual(lines.slice(0, 4), ['# silinx-pic24/pic16\'s reference trace (#5506): ports', `# hex ${t.hex}`, '# source silinx-pic24 (a test)',
    `# columns ${CORE.join(' ')} PORTA TRISA PORTB TRISB PORTC TRISC PORTD ADCON1`]);
  assert.equal(lines[4], `00 18 00 00 00${' 00'.repeat(16)} 00 3f 00 ff 00 ff 00 00`, 'the reset');
  assert.deepEqual(parseTrace(text), t);
  assert.throws(() => parseTrace(text.replace('\n00 18', '\nxyz 18')), /trace:5: not a row of 29 hexadecimal bytes/);
  assert.throws(() => parseTrace(text.replace('# columns PCL', '# columns W')), /trace:4: its columns begin PCL STATUS/);
  assert.throws(() => parseTrace('00 18'), /trace:1: a row before the columns/);
  assert.throws(() => parseTrace(''), /no columns/);
  assert.throws(() => parseTrace(lines.slice(0, 4).join('\n')), /no rows/);
});

test('#5506 the comparison: the emulator\'s own traces have no divergence; one byte changed, its row, the PC before it and what differs', () => {
  for (const p of PROGRAMS) {
    const r = compareTrace(p.hex, selfTrace(p));
    assert.equal(r.divergence, null, r.divergence && divergenceText(p.name, r.divergence));
    assert.equal(r.rows, p.steps + 1);
  }
  const p = named('timers'), t = selfTrace(p), pc = t.rows[11][0];
  const [status, tmr0] = [t.rows[12][1], t.rows[12][CORE.length]];
  t.rows[12][1] ^= 4;
  t.rows[12][CORE.length] ^= 1;
  const r = compareTrace(p.hex, t), h = (v) => `0x${v.toString(16).padStart(2, '0')}`;
  assert.equal(r.rows, 12);
  assert.equal(divergenceText('timers.trace', r.divergence), `timers.trace row 12 (after the instruction at 0x00${h(pc).slice(2)}): STATUS MPLAB X ${h(status ^ 4)}, Silinx ${h(status)}; TMR0 MPLAB X ${h(tmr0 ^ 1)}, Silinx ${h(tmr0)}`);
  t.rows[0][0] = 5;
  assert.equal(divergenceText('timers', compareTrace(p.hex, t).divergence), 'timers row 0 (after the reset): PCL MPLAB X 0x05, Silinx 0x00');
});

test('#5506 the comparison\'s alignment: MDB\'s Stepi may take an interrupt\'s entry with its handler\'s first instruction; no other row may lack', () => {
  const p = named('interrupts'), whole = selfTrace(p), merged = selfTrace(p, { merge: true });
  assert.equal(whole.rows.length - merged.rows.length, 4, 'four interrupts');
  const r = compareTrace(p.hex, merged);
  assert.equal(r.divergence, null, r.divergence && divergenceText('interrupts', r.divergence));
  const lacks = { ...whole, rows: whole.rows.filter((_, i) => i !== 3) };
  assert.equal(compareTrace(p.hex, lacks).divergence.row, 3);
});

test('#5506 MDB\'s command file: the device, the simulator, the .hex, then each step\'s Stepi and reads after their markers', () => {
  const c = mdbCommands({ hexPath: '/w/alu.hex', steps: 2, watch: ['TMR0', 'TRISB'] }).split('\n');
  assert.deepEqual(c.slice(0, 5), ['device PIC16F877A', 'hwtool SIM', 'program "/w/alu.hex"', 'echo @r 0 PCL', 'x /r1xb 0x0002']);
  assert.deepEqual(c.slice(11, 20), ['echo @r 0 INTCON', 'x /r1xb 0x000b', 'echo @r 0 RAM', 'x /r16xb 0x0020', 'echo @r 0 TMR0', 'x /r1xb 0x0001', 'echo @r 0 TRISB', 'x /r1xb 0x0086', 'stepi']);
  assert.deepEqual(c.slice(-4), ['x /r1xb 0x0086', 'echo @end', 'quit', '']);
  assert.equal(c.filter((l) => l === 'stepi').length, 2);
});

test('#5506 the script\'s --commands: each program\'s command file and .hex written, MDB not run', (t) => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-mplab-test-'));
  t.after(() => fs.rmSync(work, { recursive: true, force: true }));
  const r = spawnSync(process.execPath, [path.join(DIR, '../../../scripts/pic16-mplab-traces.mjs'), '--commands', '--work', work], { encoding: 'utf8', env: { ...process.env, CI: '' } });
  assert.deepEqual([r.status, r.stderr], [0, '']);
  assert.deepEqual(fs.readdirSync(work).sort(), PROGRAMS.flatMap((p) => [`${p.name}.hex`, `${p.name}.mdb.txt`]).sort());
  for (const p of PROGRAMS) {
    const hex = path.join(work, `${p.name}.hex`);
    assert.equal(fs.readFileSync(hex, 'utf8'), p.hex);
    assert.equal(fs.readFileSync(path.join(work, `${p.name}.mdb.txt`), 'utf8'), mdbCommands({ hexPath: hex.replace(/\\/g, '/'), steps: p.steps, watch: p.watch }), p.name);
  }
});

// MDB's output of a trace's rows, as it may print an examine: an address then the bytes, or the bytes alone
function mdbLog(t, style) {
  const out = ['Programming target...', 'Program succeeded.'];
  t.rows.forEach((row, r) => {
    if (r) out.push('>stepi', 'Single breakpoint: @0x0');
    let i = 0;
    for (const x of mdbReads(t.watch)) {
      const bytes = row.slice(i, i += x.n).map((v) => `${style === 'bare' ? '' : '0x'}${v.toString(16).padStart(2, '0')}`);
      out.push(`/*@r ${r} ${x.name}*/`);
      if (style === 'bare') out.push(bytes.join(' '));
      else for (let k = 0; k < bytes.length; k += 8) out.push(`0x${(x.addr + k).toString(16).padStart(4, '0')}:\t${bytes.slice(k, k + 8).join('\t')}`);
    }
  });
  return [...out, '/*@end*/'].join('\n');
}

test('#5506 MDB\'s output read back, an address and bytes or bytes alone; a read without its bytes said, MDB\'s text quoted', () => {
  const t = selfTrace(named('usart'));
  for (const style of ['addressed', 'bare']) assert.deepEqual(parseMdbLog(mdbLog(t, style), t.watch), t.rows, style);
  const log = mdbLog(t, 'addressed');
  assert.throws(() => parseMdbLog(log.replace(/(\/\*@r 3 FSR\*\/\n)[^\n]*/, '$1Error: no memory'), t.watch), /row 3's FSR has 0 of its 1 bytes in "\*\/\\nError: no memory/);
  assert.throws(() => parseMdbLog(log.replace(/\/\*@r 2 TXSTA\*\/\n[^\n]*\n/, ''), t.watch), /row 2 lacks TXSTA/);
  assert.throws(() => parseMdbLog(log, []), /a marker of an unknown read, @r 0 PIR1/);
  assert.throws(() => parseMdbLog('Error: unknown command', []), /no row in MDB's output/);
});

// ---- the PIC16F628A (#10878): its own programs, and four of the PIC16F877A's
const F628A = ORACLES.PIC16F628A, OF628A = F628A.programNames().map(F628A.program);

test('#10878 the PIC16F628A\'s programs: each reaches its end with no warning, its registers what it says; its own traces compared with no divergence', () => {
  // (0x20 on, as the programs' comments have them; the PIC16F877A's as above)
  const RAM = {
    alu: [0, 0x73, 0x70, 0xf1, 0x71, 0, 0, 0x1f, 0, 0, 0xf8], interrupts: [1, 2, 1, 0x55], timers: [4], usart: [1],
    banks: [0, 0x34, 0x31, 0x42, 0, 0x34], comparators: [0xc2, 0x32, 0x6a, 0x07], eeprom: [0xc3, 0x5a], flow: [3, 0, 1, 0x33],
    ports: [0xc0, 0xcf, 0x0f, 0x5a, 0x0b], pwm: [0, 1], sfrs: [0],
  };
  assert.deepEqual(OF628A.map((p) => p.name), Object.keys(RAM).sort());
  for (const p of OF628A) {
    const mcu = F628A.load(p.hex), rows = [F628A.silinxRow(mcu, p.watch)];
    assert.equal(mcu.cpu.config.oscillator, 'INTOSC', p.name);
    for (let i = 0; i < p.steps; i++) { step(mcu); rows.push(F628A.silinxRow(mcu, p.watch)); }
    assert.equal(mcu.cpu.pc, p.labels.get('done'), `${p.name}: at its done`);
    assert.deepEqual([...mcu.cpu.mem.slice(0x20, 0x20 + RAM[p.name].length)], RAM[p.name], p.name);
    assert.deepEqual(texts(mcu.cpu), [], p.name);
    const text = F628A.formatTrace({ program: p.name, hex: sha256(p.hex), source: 'a test', watch: p.watch, rows });
    assert.match(text, /^# silinx-pic24\/pic16's reference trace of the PIC16F628A \(#10878\): /);
    const r = F628A.compareTrace(p.hex, F628A.parseTrace(text));
    assert.equal(r.divergence, null, r.divergence && divergenceText(p.name, r.divergence));
  }
  // (DS40044G table 4-3 to 4-6's bits, RA5 an input alone, RCSTA's flags read-only)
  const sfrs = OF628A.find((p) => p.name === 'sfrs'), mcu = F628A.load(sfrs.hex);
  for (let i = 0; i < sfrs.steps; i++) step(mcu);
  assert.deepEqual(F628A.silinxRow(mcu, sfrs.watch).slice(F628A.CORE.length), [0xff, 0xff, 0xf7, 0xff, 0xaf, 0x0b, 0x3e, 0xc7, 0x30, 0, 0xff]);
});

test('#10878 the script\'s --chip: the PIC16F628A\'s command files, for that device; another chip refused; CMCON is not watched', (t) => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-mplab-test-'));
  t.after(() => fs.rmSync(work, { recursive: true, force: true }));
  const run = (chip) => spawnSync(process.execPath, [path.join(DIR, '../../../scripts/pic16-mplab-traces.mjs'), '--chip', chip, '--commands', '--work', work], { encoding: 'utf8', env: { ...process.env, CI: '' } });
  const r = run('PIC16F628A');
  assert.deepEqual([r.status, r.stderr], [0, '']);
  assert.deepEqual(fs.readdirSync(work).sort(), OF628A.flatMap((p) => [`${p.name}.hex`, `${p.name}.mdb.txt`]).sort());
  assert.match(fs.readFileSync(path.join(work, 'pwm.mdb.txt'), 'utf8'), /^device PIC16F628A\nhwtool SIM\n/);
  const bad = run('PIC16F1');
  assert.deepEqual([bad.status, bad.stderr], [2, '--chip PIC16F1: PIC16F877A or PIC16F628A\n']);
  assert.throws(() => F628A.assemble('  watch CMCON'), /CMCON cannot be watched: reading it changes what CMIF waits for/);
});

// the reference traces, MPLAB X's: any difference that known.txt does not list, with its reason, fails
for (const [chip, issue, o, programs] of [['PIC16F877A', '#5506', ORACLES.PIC16F877A, PROGRAMS], ['PIC16F628A', '#10878', F628A, OF628A]]) {
  const { known, traceOf, title } = oracleFolder(o.DIR);
  test(`${issue} ${chip}: each program has its trace, and known.txt names no other`, () => {
    assert.deepEqual([programs.filter((p) => traceOf(p.name) === null).map((p) => p.name), strangers(known, programs.map((p) => p.name))], [[], []]);
  });
  for (const p of programs) test(`${issue} ${chip}, ${p.name}: silinx-pic24/pic16 as MPLAB X's simulator but for the known differences, ${title(p.name)}`, () => {
    const ref = o.parseTrace(traceOf(p.name), `${p.name}.trace`);
    assert.equal(ref.hex, sha256(p.hex), `${p.name}.trace was made of another ${p.name}.asm: made again`);
    assert.deepEqual(ref.watch, p.watch);
    assert.deepEqual(checkKnown(known, p.name, o.differences(p.hex, ref)), []);
  });
}
