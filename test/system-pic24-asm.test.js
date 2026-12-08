// A PIC24 node's assembly program built by silinx-pic24's assembler (#5932, core/pic24-asm-node.js, server/xc16-compile.js):
// a folder of assembly and no C found, its .hex named; several files refused unless the firmware names one; the watchdog left
// on warned; errors and warnings by file and line. On the local server with no XC16 anywhere (config.json's xc16 a missing
// folder): the uart-fpga-pic24 example's program assembled to the .hex it shipped (none since #7787), its exact lines; Build All; the build plan;
// the MCP's run_process firmware and toolchain_info. And each of the Explorer 16/32 examples (#5874, #5931) built by Compile
// Firmware to the .hex it shipped, byte for byte, with no warning. (The examples' programs in assembly as they were until
// #7898, which made them C: test/fixtures/pic24-asm/.)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, waitJob, writeConfig, ROOT } from './server-helpers.js';
import { nodePic24Assembly, assemblePic24Node } from '../core/pic24-asm-node.js';
import { asAssembly } from './xc16-example-build.mjs';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-pic24-asm-'); await writeConfig({ mode: 'silinx', paths: { xc16: path.join(tmp, 'no-xc16') } }); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const jobs = await import('../server/jobs.js');
const { startFirmwareCompile } = await import('../server/avr-compile.js');
const { startSystemBuild } = await import('../server/system-build-all.js');
const { TOOLS } = await import('../server/mcp.js');
const tool = (n) => TOOLS.find((t) => t.name === n);
const NODE = { id: 'pic', board: 'explorer-1632', firmware: 'pic/blink.hex' };
const XC16 = (body) => ['    .include "p24FJ1024GB610.inc"', '    config __FWDT, FWDTEN_OFF', '    .global __reset', '    .text', '__reset:', ...body].join('\n') + '\n';
const hexOf = (name, f) => fs.readFileSync(path.join(P.projectDir(name), f), 'utf8');
// (the SHA-256 of each example's .hex, built from its .asm (none shipped since #7787): XC16's words since #7895)
const SHIPPED = {
  blinky: '4c5f62796024ce8feefcc799ee1a660d883da5d1aac64213f6b4eaf99aa6465a',
  traffic: '78ef2c89a3ac3fc4d814c98dfca9de1601d9ec9d4b1efa1ecd1938571ea99314',
  stopwatch: '0ab020cfc4af226d87a45227212fbbbf95b7e7293752a1942076d698b5072fa2',
  clock: '36debe62c3ac16b83caa37d319791effa4a96478b71cd240fa449fac11accefe',
  lock: '403d928bbffbe7ea3d2e7cd0c9d3cde7dcdc5b9e403bfd043ab4b1d4c3607feb',
  lcd_uart: 'f8ea220a3620c42958cfb2580f63f3d577b6fb2fd8feb6919f4e31ac72791811',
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
    { error: 'pic: 2 assembly files in its folder pic/ (pic/a.s, pic/b.s): Silinx\'s assembler builds one, the one named as the node\'s firmware (its .hex)' });
});

test('#5932 assembled: its lines, its words; the watchdog left on warned; errors and warnings by file and line', () => {
  const prog = { main: 'pic/blink.s', hex: 'pic/blink.hex' };
  const ok = assemblePic24Node(NODE, prog, XC16(['loop: bra loop']));
  assert.deepEqual([ok.ok, ok.errors, ok.warnings], [true, 0, 0]);   // no warnings
  assert.deepEqual(ok.lines, ['System node pic: its program pic/blink.s for the PIC24FJ1024GB610 (Explorer 16/32), by silinx-pic24\'s assembler.', `System node pic: its firmware pic/blink.hex, ${ok.words} program word(s).`,
    'Memory of System node pic (PIC24FJ1024GB610, Explorer 16/32):', `  Flash: ${ok.words} of 352256 program words (0%)`, '  RAM: not known (32768 bytes): an assembly program\'s is what it uses at run time']);
  const wd = assemblePic24Node(NODE, prog, XC16(['loop: bra loop']).replace('    config __FWDT, FWDTEN_OFF\n', ''));
  assert.deepEqual(wd.lines.slice(1, -4), ['WARNING: pic/blink.s: the watchdog is on (its configuration word erased): it resets a program that does not clear it (config __FWDT, FWDTEN_OFF turns it off)']);
  const bad = assemblePic24Node(NODE, prog, XC16(['frob w0', 'loop: bra loop', '__T1Interrupt: retfie']));
  assert.equal(bad.ok, false);
  assert.deepEqual(bad.lines.slice(1), ['ERROR: pic/blink.s:6: no instruction FROB: frob w0', 'WARNING: pic/blink.s:8: __T1Interrupt is not .global: XC16\'s linker would leave its vector to __DefaultInterrupt']);
  assert.equal(bad.error, 'pic: its program did not assemble (1 error(s), 1 warning(s))');
});

test('#5932 on the server, no XC16 anywhere: the example\'s program assembled to its .hex; Build All; the plan; the MCP', async () => {
  const name = 'asmpic';
  await P.createProject({ name, template: 'uart-fpga-pic24' });
  await asAssembly(P, name, 'uart-fpga-pic24', 'lcd_uart');   // (its program in assembly, as it was until #7898)
  assert.ok(!fs.existsSync(path.join(P.projectDir(name), 'pic/build/lcd_uart.hex')), 'no .hex shipped (#7787)');
  const j = await waitJob(jobs, (await startFirmwareCompile(name, { node: 'pic' })).id);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  const words = assemblePic24Node(NODE, { main: 'pic/lcd_uart.asm', hex: 'pic/build/lcd_uart.hex' }, fs.readFileSync(path.join(ROOT, 'test/fixtures/pic24-asm/lcd_uart.asm'), 'utf8')).words;
  assert.deepEqual(j.lines, ['System node pic: its program pic/lcd_uart.asm for the PIC24FJ1024GB610 (Explorer 16/32), by silinx-pic24\'s assembler.', `System node pic: its firmware pic/build/lcd_uart.hex, ${words} program word(s).`,
    'Memory of System node pic (PIC24FJ1024GB610, Explorer 16/32):', `  Flash: ${words} of 352256 program words (0%)`, '  RAM: not known (32768 bytes): an assembly program\'s is what it uses at run time']);
  assert.equal(sha(hexOf(name, 'pic/build/lcd_uart.hex')), SHIPPED.lcd_uart, 'the .hex the example shipped, byte for byte');
  // (the plan: up to date once built)
  const c = await tool('check_drawing').run({ project: name, file: 'bench.circ.json' });
  assert.equal(c.data.plan.lines.find((l) => /^ {2}pic:/.test(l)), '  pic: up to date; assembled by silinx-pic24\'s assembler to pic/build/lcd_uart.hex, programmed by a PICkit (MPLAB IPE)');
  // (an error: by file and line; MCP run_process firmware, its toolchain, its locations)
  fs.writeFileSync(path.join(P.projectDir(name), 'pic/lcd_uart.asm'), XC16(['frob w0', 'loop: bra loop']));
  const r = await tool('run_process').run({ project: name, process: 'firmware', node: 'pic' });
  assert.equal(r.isError, true);
  assert.ok(r.text.includes('Process "firmware" of <node pic> failed (3 error(s), 0 warning(s)) (silinx-pic24\'s assembler).'), r.text);
  assert.equal(r.data.toolchain, 'pic24-asm');
  assert.deepEqual(r.data.locations.map((l) => [l.severity, l.file, l.line]), [['error', 'pic/lcd_uart.asm', 6]]);
  fs.writeFileSync(path.join(P.projectDir(name), 'pic/lcd_uart.asm'), XC16(['loop: bra loop']));
  // (Build All: the PIC24 node built with no XC16; the FPGA's left as it is)
  const b = await waitJob(jobs, (await startSystemBuild(name, { node: 'pic' })).id, { timeoutMs: 120000 });
  assert.equal(b.status, 'ok', b.lines.join('\n'));
  assert.ok(b.lines.includes('System node pic: built, pic/build/lcd_uart.hex.'), b.lines.join('\n'));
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

test('#6302 nodePic24Assembly, its own module\'s (no assembler), re-exported by pic24-asm-node.js as it was', async () => {
  const own = await import('../core/pic24-asm-program.js');
  assert.equal(nodePic24Assembly, own.nodePic24Assembly);
  assert.deepEqual(own.nodePic24Assembly({ id: 'pic', firmware: '' }, ['pic/main.s', 'pic/notes.txt', 'pic/build/x.s']), { main: 'pic/main.s', hex: 'pic/build/main.hex', sources: ['pic/main.s'] });
  assert.equal(own.nodePic24Assembly({ id: 'pic', firmware: '' }, ['pic/main.s', 'pic/main.c']), null);
});
