// The MCP's MSP430 LaunchPads (#6648, phase 4b): list_devices' MSP-EXP430G2ET and MSP-EXP430FR2433 (Board Type msp430),
// new_project with each (its starter's main.c, its .hex its Build's, in its build/, #7787), run_process
// firmware (TI's msp430-elf-gcc in WebAssembly, @silinx/msp430-gcc pinned, kept in a folder the tests share: its lines,
// its memory, no warning), simulate: the starter's LED blinking every 15 × 32768 SMCLK cycles, a board's button by its name
// read by a program (the G2ET's S1, pulled up by the board; the FR2433's S2 by the program's own pull-up), no warning nor
// error; new_source's C and assembly for an MSP430, built.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { MSP430_GCC } from '../core/msp430-gcc-pin.js';

process.env.SILINX_MSP430_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-msp430-gcc-tests', MSP430_GCC.version);
let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-msp430-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const lines = t => t.split('\n').filter(l => !/^\[End of untrusted/.test(l) && l);
// (a trusted project's: a compiler runs on its own text, as every node's Build, #2830)
const build = async (project, node) => {
  await P.trustProject(project);
  const b = await ok('run_process', { project, process: 'firmware', node });
  return lines(b.text);
};

test('#6648 list_devices\' MSP430 LaunchPads (Board Type msp430)', async () => {
  const d = await ok('list_devices', {});
  assert.deepEqual(d.data.processorBoards.filter(b => b.type === 'msp430'), [
    { id: 'msp-exp430g2et', name: 'MSP-EXP430G2ET', class: 'mcu', mcu: 'MSP430G2553', type: 'msp430' }, { id: 'msp-exp430fr2433', name: 'MSP-EXP430FR2433', class: 'mcu', mcu: 'MSP430FR2433', type: 'msp430' }]);
  assert.ok(lines(d.text).includes('  msp-exp430g2et: MSP-EXP430G2ET (MSP430G2553)'));
  assert.ok(lines(d.text).includes('  msp-exp430fr2433: MSP-EXP430FR2433 (MSP430FR2433)'));
});

test('#6648 new_project with an MSP-EXP430G2ET: its starter, no .hex (#7787); built by run_process firmware; D1 blinking; S1 read by the program', async () => {
  const r = await ok('new_project', { name: 'g2', board: 'msp-exp430g2et' });
  assert.deepEqual(lines(r.text), ['Project \'g2\' made for the MSP-EXP430G2ET: its program g2et/main.c, which blinks its LED: Implement\'s Build makes its firmware g2et/build/g2et.hex.']);
  assert.deepEqual(r.data, { project: 'g2', board: 'msp-exp430g2et', devices: [{ id: 'LP1', name: 'g2et', kind: 'mcu', board: 'msp-exp430g2et', type: 'msp-exp430g2et' }], bench: 'bench.circ.json', node: 'g2et', system: 'bench.circ.json', firmware: 'g2et/build/g2et.hex', trusted: false });
  const info = await ok('project_info', { project: 'g2' });
  assert.equal(lines(info.text)[0], 'g2: one device on its bench, the MSP-EXP430G2ET (MSP430G2553)');
  const c = await ok('check_drawing', { project: 'g2', file: 'bench.circ.json' });
  assert.deepEqual([c.data.errors, c.data.warnings.map(w => w.message)], [[], []]);
  const out = await build('g2', 'g2et');
  assert.ok(out.includes('g2et: its program (1 C and assembly file(s) of g2et/) for the MSP430G2553 (MSP-EXP430G2ET), by Silinx\'s msp430-elf-gcc 9.3.1 (TI\'s MSP430 toolchain in WebAssembly, @silinx/msp430-gcc 0.2.1).'), out.join('\n'));
  assert.ok(out.some(l => /^g2et: its firmware g2et\/build\/g2et\.hex, \d+ bytes of the flash\.$/.test(l)), out.join('\n'));
  assert.ok(!out.some(l => /^(WARNING|ERROR)/.test(l)), out.join('\n'));
  assert.ok(await P.readFile('g2', 'build/nodes/g2et/firmware.elf.b64'), 'its ELF kept for its debugger');
  const at = async (ms, controls = []) => {
    const s = await ok('try_it', { project: 'g2', bench: true, time_ns: ms * 1e6, controls });
    assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text);
    return s.data.boards.g2et;
  };
  // (15 × 32768 cycles of SMCLK at 1 MHz: 0.49152 s a toggle)
  assert.deepEqual([(await at(300)).pins['P1_0'], (await at(700)).pins['P1_0'], (await at(1200)).pins['P1_0']], [0, 1, 0], 'D1 toggled every 0.49 s');
  // (S1 pressed: P1.3 at 0, a program that lights D1 while it is)
  await ok('write_file', { project: 'g2', path: 'g2et/main.c', text: '#include <msp430.h>\nint main(void) {\n    WDTCTL = WDTPW | WDTHOLD;\n    P1DIR |= BIT0;\n    for (;;) P1OUT = (P1IN & BIT3) ? 0 : BIT0;\n}\n' });
  await build('g2', 'g2et');
  assert.deepEqual([(await at(20)).pins['P1_0'], (await at(20, [{ node: 'g2et', control: 'S1', on: true, at_ns: 5e6 }])).pins['P1_0']], [0, 1]);
});

test('#6648 new_project with an MSP-EXP430FR2433: its starter built, LED1 blinking; S2 read through the program\'s pull-up; new_source\'s C and assembly', async () => {
  const r = await ok('new_project', { name: 'fr', board: 'msp-exp430fr2433' });
  assert.deepEqual([r.data.node, r.data.firmware], ['fr2433', 'fr2433/build/fr2433.hex']);
  const out = await build('fr', 'fr2433');
  assert.ok(out.some(l => /^fr2433: its firmware fr2433\/build\/fr2433\.hex, \d+ bytes of the FRAM\.$/.test(l)), out.join('\n'));
  const at = async (ms, controls = []) => {
    const s = await ok('try_it', { project: 'fr', bench: true, time_ns: ms * 1e6, controls });
    assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text);
    return s.data.boards.fr2433;
  };
  // (15 × 32768 cycles of SMCLK at 1.048576 MHz: 0.46875 s a toggle)
  assert.deepEqual([(await at(300)).pins['P1_0'], (await at(700)).pins['P1_0'], (await at(1100)).pins['P1_0']], [0, 1, 0], 'LED1 toggled every 0.47 s');
  // (S2 on P2.7, its pull-up the program's: LED2 lit while it is pressed)
  await ok('write_file', { project: 'fr', path: 'fr2433/main.c', text: '#include <msp430.h>\nint main(void) {\n    WDTCTL = WDTPW | WDTHOLD;\n    P1DIR |= BIT1;\n    P2REN |= BIT7;\n    P2OUT |= BIT7;\n    PM5CTL0 &= ~LOCKLPM5;\n    for (;;) P1OUT = (P2IN & BIT7) ? 0 : BIT1;\n}\n' });
  await build('fr', 'fr2433');
  assert.deepEqual([(await at(20)).pins['P1_1'], (await at(20, [{ node: 'fr2433', control: 'S2', on: true, at_ns: 5e6 }])).pins['P1_1']], [0, 1]);
  // new_source: a C source and an assembly function C calls, built together
  await ok('new_source', { project: 'fr', type: 'c_source', name: 'led', node: 'fr2433' });
  await ok('new_source', { project: 'fr', type: 'assembly', name: 'fast', node: 'fr2433' });
  assert.equal(await P.readFile('fr', 'fr2433/led.c'), '/* led.c: a C source of the program (TI\'s msp430.h: the device\'s registers). */\n#include <msp430.h>\n');
  assert.match(await P.readFile('fr', 'fr2433/fast.s'), /^; fast\.s: an assembly source of the program \(msp430-elf-as\)\.[\s\S]*add1:\n {4}inc\.w {3}R12\n {4}ret\n$/);
  await ok('write_file', { project: 'fr', path: 'fr2433/main.c', text: '#include <msp430.h>\nint add1(int x);\nvolatile int y;\nint main(void) {\n    WDTCTL = WDTPW | WDTHOLD;\n    y = add1(41);\n    for (;;);\n}\n' });
  const both = await build('fr', 'fr2433');
  assert.ok(both.includes('fr2433: its program (3 C and assembly file(s) of fr2433/) for the MSP430FR2433 (MSP-EXP430FR2433), by Silinx\'s msp430-elf-gcc 9.3.1 (TI\'s MSP430 toolchain in WebAssembly, @silinx/msp430-gcc 0.2.1).'), both.join('\n'));
  assert.ok(!both.some(l => /^(WARNING|ERROR)/.test(l)), both.join('\n'));
});

test('#6648 run_process firmware: a C error at its file and line, the build failed', async () => {
  await ok('new_project', { name: 'bad', board: 'msp-exp430g2et' });
  await ok('write_file', { project: 'bad', path: 'g2et/main.c', text: '#include <msp430.h>\nint main(void) {\n    P1OUT = nothing;\n}\n' });
  await P.trustProject('bad');
  const b = await call('run_process', { project: 'bad', process: 'firmware', node: 'g2et' });
  assert.equal(b.isError, true);
  assert.ok(lines(b.text).includes('ERROR: g2et/main.c:3:13: \'nothing\' undeclared (first use in this function)'), b.text);
});

test('#11640 set_top of a C program: its firmware is what its build makes, and the next Try it and Simulate run it, no warning', async () => {
  await ok('new_project', { name: 'top', board: 'msp-exp430g2et' });
  const { parts } = JSON.parse(await P.readFile('top', 'bench.circ.json')), node = parts.find(p => p.firmware).label;
  await ok('write_file', { project: 'top', path: `${node}/app.c`, text: await P.readFile('top', `${node}/main.c`) });
  await ok('delete_file', { project: 'top', path: `${node}/main.c` });
  const r = await ok('set_top', { project: 'top', top: `${node}/app.c` });
  assert.equal(r.text, `top: ${node}/app.c is now ${node}'s program, its top (its firmware ${node}/build/app.hex).`);
  const t = await ok('try_it', { project: 'top', device: node, time_ns: 1e6 });
  assert.ok(lines(t.text).includes(`Try it: ${node}: 1 ms simulated.`), t.text);
  assert.doesNotMatch(t.text, /warning|error/i);
  const s = await ok('simulate', { project: 'top', time_ns: 1e6 });
  assert.doesNotMatch(s.text, /warning|error/i);
  assert.equal((await ok('set_top', { project: 'top', top: `${node}/app.c` })).text, `top: ${node}/app.c is already ${node}'s program.`);
});
