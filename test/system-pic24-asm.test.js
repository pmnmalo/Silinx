// A PIC24 node's assembly program built by silinx-pic24's assembler (#5932, core/pic24-asm-device.js, server/xc16-compile.js):
// a folder of assembly and no C found, its .hex named; several files refused unless the firmware names one; the watchdog left
// on warned; errors and warnings by file and line. On the local server with no XC16 anywhere (config.json's xc16 a missing
// folder): the uart-fpga-pic24 example's program assembled to the .hex it shipped (none since #7787), its exact lines; Build All; the build plan;
// the MCP's run_process firmware and toolchain_info. And each of the Explorer 16/32 examples (#5874, #5931) built by Compile
// Firmware to the .hex it shipped, byte for byte, with no warning. (The examples' programs in assembly as they were until
// #7898, which made them C: test/fixtures/pic24-asm/.) New Source's assembly for every PIC24 board built the same way and run (#10685).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, waitJob, writeConfig, ROOT } from './server-helpers.js';
import { nodePic24Assembly, assemblePic24Node } from '../core/pic24-asm-device.js';
import { sourceText } from '../core/new-source-text.js';
import { sourceExtOf, sourceTypesOf } from '../core/source-types.js';
import { MCU_BOARDS, boardKind } from '../core/boards-mcu.js';
import { MCU_KINDS } from '../core/device-classes.js';
import { Pic24Node } from '../packages/silinx-pic24/src/index.js';
import { asAssembly } from './xc16-example-build.mjs';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-pic24-asm-'); await writeConfig({ mode: 'silinx', paths: { xc16: path.join(tmp, 'no-xc16') } }); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const jobs = await import('../server/jobs.js');
const { startFirmwareCompile } = await import('../server/avr-compile.js');
const { startSystemBuild } = await import('../server/bench-build-all.js');
const { TOOLS } = await import('../server/mcp.js');
const tool = (n) => TOOLS.find((t) => t.name === n);
const NODE = { id: 'pic', board: 'explorer-1632', firmware: 'pic/blink.hex' };
const XC16 = (body) => ['    .include "p24FJ1024GB610.inc"', '    config __FWDT, FWDTEN_OFF', '    .global __reset', '    .text', '__reset:', ...body].join('\n') + '\n';
const hexOf = (name, f) => fs.readFileSync(path.join(P.projectDir(name), f), 'utf8');
// (the SHA-256 of each example's .hex as first shipped, built from its .asm without the lines that give the LCD its pins (withoutPins), #11228 (none shipped since #7787): XC16's words since #7895, its configuration words' upper byte 0x00 since #8028)
const FIRST = {
  blinky: '3dcaab916c97bf7a958e24e18a13e13dca97947f5268b055aa361580e4d6ba5b',
  traffic: '3c4e4bc508ea8cebb267602c29dd7b52dbae7aa47d61d2afd47721b47b8a6be1',
  stopwatch: 'f474756290331afafe7cb11e71c443602df9f80572f43d8fb07e182bd7d7d8cf',
  clock: '4b4d504f5f0ddd9ecf07d08254636325ad03ed52b90b6bee816ef8ea73f169be',
  lock: '0e383191942fd60bddf0cf70ff7e62c3fd01d618a1ce9f00d4d628f299c0e837',
  lcd_uart: '55f6f2566eecc9866acf4ae81c11f46c2ee06de9f1fb996d3fe8384c475374ed',
};
// (and of each one's .hex now, those lines in)
const SHIPPED = {
  blinky: '3ae5ecb511d0cf0da0af565eb88b23fecc2a189550bddaf913be2d9826c23b84',
  traffic: 'a82224460e648a45c11c8599b76a7a1b9916cb1b9180df6933db9bf6c3bb3396',
  stopwatch: '99750c3cb8c67ec2209ef03c6f1ea8705e12e8667a2cbe4cfe056c728a836254',
  clock: '6450d1034dc0a189de455b0654642586637821de54da8648bae435ed4cb05552',
  lock: 'c9b11d6f3502a95a340923fde4830ec075f5ac96695609eaf3274c9d6efffcd8',
  lcd_uart: 'ee5573f58a80defe33bb79174634acd1e92f114ea8c5f4c243ac4f2fc6699529',
};
const sha = text => crypto.createHash('sha256').update(text).digest('hex');

test('#5932 a node\'s assembly program: its .s or .asm with no C; several refused unless its firmware names one', () => {
  assert.deepEqual(nodePic24Assembly(NODE, ['pic/blink.asm', 'pic/blink.hex', 'pic/build/x.s', 'fpga/x.vhd']), { main: 'pic/blink.asm', hex: 'pic/blink.hex', sources: ['pic/blink.asm'] });
  assert.deepEqual(nodePic24Assembly({ ...NODE, firmware: undefined }, ['pic/led.s']), { main: 'pic/led.s', hex: 'pic/build/led.hex', sources: ['pic/led.s'] });
  assert.equal(nodePic24Assembly(NODE, ['pic/blink.asm', 'pic/main.c']), null, 'C: XC16\'s');
  assert.equal(nodePic24Assembly(NODE, ['pic/start.S']), null, 'a .S: XC16 preprocesses it');
  assert.equal(nodePic24Assembly(NODE, ['pic/blink.hex']), null);
  assert.deepEqual(nodePic24Assembly(NODE, ['pic/blink.asm', 'pic/util.s']).main, 'pic/blink.asm');
  assert.deepEqual(nodePic24Assembly({ ...NODE, firmware: undefined }, ['pic/a.s', 'pic/b.s']),
    { error: 'pic: 2 assembly files in its folder pic/ (pic/a.s, pic/b.s): Silinx\'s assembler builds one, the one named as the device\'s firmware (its .hex)' });
});

test('#5932 assembled: its lines, its words; the watchdog left on warned; errors and warnings by file and line', () => {
  const prog = { main: 'pic/blink.s', hex: 'pic/blink.hex' };
  const ok = assemblePic24Node(NODE, prog, XC16(['loop: bra loop']));
  assert.deepEqual([ok.ok, ok.errors, ok.warnings], [true, 0, 0]);   // no warnings
  assert.deepEqual(ok.lines, ['pic: its program pic/blink.s for the PIC24FJ1024GB610 (Explorer 16/32), by silinx-pic24\'s assembler.', `pic: its firmware pic/blink.hex, ${ok.words} program word(s).`,
    'Memory of pic (PIC24FJ1024GB610, Explorer 16/32):', `  Flash: ${ok.words} of 352256 program words (0%)`, '  RAM: not known (32768 bytes): an assembly program\'s is what it uses at run time']);
  const wd = assemblePic24Node(NODE, prog, XC16(['loop: bra loop']).replace('    config __FWDT, FWDTEN_OFF\n', ''));
  assert.deepEqual(wd.lines.slice(1, -4), ['WARNING: pic/blink.s: the watchdog is on (its configuration word erased): it resets a program that does not clear it (config __FWDT, FWDTEN_OFF turns it off)']);
  const bad = assemblePic24Node(NODE, prog, XC16(['frob w0', 'loop: bra loop', '__T1Interrupt: retfie']));
  assert.equal(bad.ok, false);
  assert.deepEqual(bad.lines.slice(1), ['ERROR: pic/blink.s:6: no instruction FROB: frob w0', 'WARNING: pic/blink.s:8: __T1Interrupt is not .global: XC16\'s linker would leave its vector to __DefaultInterrupt']);
  assert.equal(bad.error, 'pic: its program did not assemble (1 error(s), 1 warning(s))');
});

// every kind of processor silinx-pic24's assembler builds, and every type of source New Source offers it
const SPLIM = 0x0020;
const ASSEMBLED = MCU_BOARDS.filter((b) => MCU_KINDS[boardKind(b)].builds.includes('pic24-asm'));

test('#10685 New Source\'s every assembly for every PIC24 board: built by Silinx\'s assembler, no warning, run: its stack after its data, its limit XC16\'s', async () => {
  assert.deepEqual(ASSEMBLED.map((b) => b.id), ['explorer-1632']);
  for (const b of ASSEMBLED) {
    const types = sourceTypesOf(boardKind(b)).filter((t) => /^\.(s|asm)$/i.test(sourceExtOf(boardKind(b), t) ?? ''));
    assert.deepEqual(types, ['assembly'], b.id);
    for (const type of types) {
      const main = `pic/blink${sourceExtOf(boardKind(b), type)}`, node = { id: 'pic', board: b.id };
      const prog = nodePic24Assembly(node, [main]);
      assert.deepEqual(prog, { main, hex: 'pic/build/blink.hex', sources: [main] });
      const text = await sourceText(type, { file: 'blink', device: boardKind(b) });
      const r = assemblePic24Node(node, prog, text);
      assert.deepEqual([r.ok, r.errors, r.warnings, r.lines.filter((l) => /^(ERROR|WARNING)/.test(l))], [true, 0, 0, []], r.lines.join('\n'));
      const run = new Pic24Node({ hex: r.hex });
      run.run(1e9);
      assert.deepEqual([run.device.cpu.mem[15], run.device.cpu.mem[SPLIM >> 1]], [0x0800, 0x7ff0], `${b.id}: the stack and its limit`);
      assert.deepEqual(run.messages().filter((m) => m.kind !== 'info'), []);
    }
  }
});

test('#10685 New Source\'s Assembly alone in a node\'s folder: Compile Firmware builds it on the server with no XC16, no warning', async () => {
  const name = 'starterpic';
  await P.createProject({ name, template: 'uart-fpga-pic24' });
  for (const f of ['explorer.c', 'explorer.h', 'lcd_uart.c']) fs.rmSync(path.join(P.projectDir(name), 'pic', f));
  await P.writeFile(name, 'pic/blink.s', await sourceText('assembly', { file: 'blink', device: 'pic24' }));
  // (its program deleted, the new one not taken in its place, #11753: set as its top)
  const gone = await waitJob(jobs, (await startFirmwareCompile(name, { node: 'pic' })).id);
  assert.deepEqual(gone.lines.filter((l) => /^(ERROR|WARNING)/.test(l)), ["ERROR: pic: its program 'lcd_uart' is not in its folder pic/ (its firmware is pic/build/lcd_uart.hex): put it back, or set another program as its top", 'ERROR: the device(s) pic failed']);
  const bench = await P.readFile(name, 'bench.circ.json');
  await P.writeFile(name, 'bench.circ.json', bench.replace('pic/build/lcd_uart.hex', 'pic/build/blink.hex'));
  const j = await waitJob(jobs, (await startFirmwareCompile(name, { node: 'pic' })).id);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.lines.filter((l) => /^(ERROR|WARNING)/.test(l)), []);
});

// the lines that give the LCD its RS, R/W and E (#11228): RB15 and RE4 digital, PMCS1CF, PMCS1MD, PMCON3 and PMCON4
const PINS = /^    bclr ANSB, #15 .*\n    bclr ANSE, #4 .*\n(?:    mov #0x[0-9a-f]{4}, w0\n    mov w0, (?:PMCS1CF|PMCS1MD|PMCON3|PMCON4) .*\n){4}/m;
test('#11228 each assembly program: ten instructions give the LCD its pins; without them, the .hex first shipped, byte for byte', () => {
  for (const [n, was] of Object.entries(FIRST)) {
    const text = fs.readFileSync(path.join(ROOT, `test/fixtures/pic24-asm/${n}.asm`), 'utf8'), before = text.replace(PINS, ''), prog = { main: `pic/${n}.asm`, hex: `pic/build/${n}.hex` };
    const [now, then] = [text, before].map((t) => assemblePic24Node(NODE, prog, t));
    assert.deepEqual([now.words - then.words, sha(then.hex), sha(now.hex)], [10, was, SHIPPED[n]], n);
  }
});

test('#5932 on the server, no XC16 anywhere: the example\'s program assembled to its .hex; Build All; the plan; the MCP', async () => {
  const name = 'asmpic';
  await P.createProject({ name, template: 'uart-fpga-pic24' });
  await asAssembly(P, name, 'uart-fpga-pic24', 'lcd_uart');   // (its program in assembly, as it was until #7898)
  assert.ok(!fs.existsSync(path.join(P.projectDir(name), 'pic/build/lcd_uart.hex')), 'no .hex shipped (#7787)');
  const j = await waitJob(jobs, (await startFirmwareCompile(name, { node: 'pic' })).id);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  const words = assemblePic24Node(NODE, { main: 'pic/lcd_uart.asm', hex: 'pic/build/lcd_uart.hex' }, fs.readFileSync(path.join(ROOT, 'test/fixtures/pic24-asm/lcd_uart.asm'), 'utf8')).words;
  assert.deepEqual(j.lines, ['pic: its program pic/lcd_uart.asm for the PIC24FJ1024GB610 (Explorer 16/32), by silinx-pic24\'s assembler.', `pic: its firmware pic/build/lcd_uart.hex, ${words} program word(s).`,
    'Memory of pic (PIC24FJ1024GB610, Explorer 16/32):', `  Flash: ${words} of 352256 program words (0%)`, '  RAM: not known (32768 bytes): an assembly program\'s is what it uses at run time']);
  assert.equal(sha(hexOf(name, 'pic/build/lcd_uart.hex')), SHIPPED.lcd_uart, 'the .hex the example shipped, byte for byte');
  // (the plan: up to date once built)
  const c = await tool('check_drawing').run({ project: name, file: 'bench.circ.json' });
  assert.equal(c.data.plan.lines.find((l) => /^ {2}pic:/.test(l)), '  pic: up to date; assembled by silinx-pic24\'s assembler to pic/build/lcd_uart.hex, programmed by its PKOB4 (MPLAB IPE)');
  // (an error: by file and line; MCP run_process firmware, its toolchain, its locations)
  fs.writeFileSync(path.join(P.projectDir(name), 'pic/lcd_uart.asm'), XC16(['frob w0', 'loop: bra loop']));
  const r = await tool('run_process').run({ project: name, process: 'firmware', node: 'pic' });
  assert.equal(r.isError, true);
  assert.ok(r.text.includes('Process "firmware" of <device pic> failed (3 error(s), 0 warning(s)) (silinx-pic24\'s assembler).'), r.text);
  assert.equal(r.data.toolchain, 'pic24-asm');
  assert.deepEqual(r.data.locations.map((l) => [l.severity, l.file, l.line]), [['error', 'pic/lcd_uart.asm', 6]]);
  fs.writeFileSync(path.join(P.projectDir(name), 'pic/lcd_uart.asm'), XC16(['loop: bra loop']));
  // (Build All: the PIC24 node built with no XC16; the FPGA's left as it is)
  const b = await waitJob(jobs, (await startSystemBuild(name, { node: 'pic' })).id, { timeoutMs: 120000 });
  assert.equal(b.status, 'ok', b.lines.join('\n'));
  assert.ok(b.lines.includes('pic: built, pic/build/lcd_uart.hex.'), b.lines.join('\n'));
  // (toolchain_info: built in)
  const t = await tool('toolchain_info').run({});
  assert.ok(t.text.split('\n').includes('PIC24 assembly (Build of a .s / .asm): available: silinx-pic24\'s assembler, built in.'), t.text);
  assert.deepEqual(t.data.pic24Asm, { available: true, builtin: true });
});

test('#5931 #5932 each Explorer 16/32 example built by Compile Firmware to the .hex it shipped, byte for byte, no warning', async () => {
  for (const n of ['blinky', 'traffic', 'stopwatch', 'clock', 'lock']) {
    const name = `ex-${n}`;
    await P.createProject({ name, template: `${n}-pic24` });
    await asAssembly(P, name, `${n}-pic24`, n);
    const j = await waitJob(jobs, (await startFirmwareCompile(name, { node: 'pic' })).id);
    assert.equal(j.status, 'ok', `${n}: ${j.lines.join('\n')}`);
    assert.deepEqual(j.lines.filter((l) => /^(ERROR|WARNING)/.test(l)), [], `${n}: no warning`);
    assert.equal(sha(hexOf(name, `pic/build/${n}.hex`)), SHIPPED[n], `${n}: the .hex it shipped`);
  }
});

test('#6302 nodePic24Assembly, its own module\'s (no assembler), re-exported by pic24-asm-device.js as it was', async () => {
  const own = await import('../core/pic24-asm-program.js');
  assert.equal(nodePic24Assembly, own.nodePic24Assembly);
  assert.deepEqual(own.nodePic24Assembly({ id: 'pic', firmware: '' }, ['pic/main.s', 'pic/notes.txt', 'pic/build/x.s']), { main: 'pic/main.s', hex: 'pic/build/main.hex', sources: ['pic/main.s'] });
  assert.equal(own.nodePic24Assembly({ id: 'pic', firmware: '' }, ['pic/main.s', 'pic/main.c']), null);
});
