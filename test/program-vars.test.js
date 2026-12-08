// A processor's variables and registers in a Simulate run (#6558, #6541's phase 2c): the assemblers' data labels (an AVR's
// .dseg, a PIC24's .bss: each its bytes to the next one), a node's variables from its source assembled again and matched
// with its firmware (none when they differ; a buffer over 4 bytes left out), each change recorded as the program runs
// (the AVR's and the PIC24's, exactly, at their instructions' times), a wave of its bytes' width under the node's `vars`
// scope; each processor's registers now; the MCP's simulate of a single device project with its own program (its registers, its
// variables in its VCD).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { avrAssemble } from '../core/avr-asm.js';
import { assembleProgram } from '../packages/silinx-pic24/src/asm.js';
import { programVariables, VAR_MAX } from '../core/program-vars.js';
import { SystemSim } from '../core/system-sim.js';
import { systemWaves } from '../core/system-waves.js';
import { AvrNode, loadAvr8js, CYCLE_PS } from '../core/system-sim-avr.js';
import { pic24Contract } from '../core/system-sim-pic24.js';
import { engineOf } from '../core/system-contract.js';
import { readVcd } from '../core/vcd.js';
import * as V from '../core/values.js';
import { scratchEnv } from './server-helpers.js';

await loadAvr8js();

// an AVR's: a byte counter and a 16-bit word, written each turn of the loop
const AVR = ['.dseg', 'cnt: .byte 1', 'w16: .byte 2', 'buf: .byte 8', '.cseg', 'ldi r16, 0', 'loop: inc r16', 'sts cnt, r16', 'sts w16, r16', 'sts w16+1, r16', 'rjmp loop'];
// a PIC24's: a word counter in .bss
const PIC = ['.global __reset', '.bss', 'count: .space 2', 'flags: .space 1', '.text', '__reset: clr count', 'loop: inc count', 'bra loop', 'config __FWDT, FWDTEN_OFF'];
const bin = s => s.wave.v.map(v => V.toBin(v));

test('#6558 the assemblers\' data labels: each its bytes to the next one', () => {
  const a = avrAssemble(AVR);
  assert.deepEqual(a.errors, []);
  assert.deepEqual(a.data, [{ name: 'cnt', addr: 0x100, size: 1 }, { name: 'w16', addr: 0x101, size: 2 }, { name: 'buf', addr: 0x103, size: 8 }]);
  const p = assembleProgram(PIC);
  assert.deepEqual(p.errors, []);
  assert.deepEqual(p.data, [{ name: 'count', addr: 0x800, size: 2 }, { name: 'flags', addr: 0x802, size: 1 }]);
  // (a program with no data: none)
  assert.deepEqual(avrAssemble(['end: rjmp end']).data, []);
});

test('#6558 a node\'s variables: its source assembled again and matched with its firmware; none when they differ', async () => {
  const hex = avrAssemble(AVR).hex, uno = { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'uno/main.hex' };
  const files = ['uno/main.asm', 'uno/main.hex'], read = async () => AVR.join('\n');
  assert.deepEqual(await programVariables(uno, files, read, hex), [{ name: 'cnt', addr: 0x100, size: 1 }, { name: 'w16', addr: 0x101, size: 2 }]);
  assert.equal(VAR_MAX, 4, 'buf, of 8 bytes, left out');
  // (a source edited since its build, a sketch's node: none)
  assert.deepEqual(await programVariables(uno, files, async () => AVR.join('\n').replace('ldi r16, 0', 'ldi r16, 1'), hex), []);
  assert.deepEqual(await programVariables(uno, ['uno/main.ino', 'uno/main.hex'], read, hex), []);
  const pic = { id: 'pic', kind: 'mcu', board: 'explorer-1632', firmware: 'pic/main.hex' };
  assert.deepEqual(await programVariables(pic, ['pic/main.s'], async () => PIC.join('\n'), assembleProgram(PIC).hex), [{ name: 'count', addr: 0x800, size: 2 }, { name: 'flags', addr: 0x802, size: 1 }]);
});

test('#6558 an AVR\'s variables recorded at each change, a wave of their bytes\' width; its registers', () => {
  const r = avrAssemble(AVR);
  const sim = new SystemSim();
  sim.addNode('uno', new AvrNode({ firmware: { name: 'p.hex', data: r.hex, vars: r.data.filter(v => v.size <= VAR_MAX) } }));
  sim.record('uno');
  sim.run(2e6);
  const vars = systemWaves(sim).design.top.children.find(c => c.name === 'uno').children.find(c => c.name === 'vars');
  assert.deepEqual(vars.signals.map(s => [s.path, s.t.w]), [['system.uno.vars.cnt', 8], ['system.uno.vars.w16', 16]]);
  const [cnt, w16] = vars.signals;
  // (ldi 1 cycle, then each turn inc 1, sts 2, sts 2, sts 2, rjmp 2: cnt written at cycle 4, then every 9)
  assert.deepEqual(cnt.wave.t.slice(0, 4), [0, 4 * CYCLE_PS, 13 * CYCLE_PS, 22 * CYCLE_PS]);
  assert.deepEqual(bin(cnt).slice(0, 4), ['00000000', '00000001', '00000010', '00000011']);
  // (its low byte, then its high byte, two cycles later)
  assert.deepEqual(w16.wave.t.slice(0, 3), [0, 6 * CYCLE_PS, 8 * CYCLE_PS]);
  assert.deepEqual(bin(w16).slice(0, 3), ['0000000000000000', '0000000000000001', '0000000100000001']);
  const regs = engineOf(sim.nodes.get('uno')).registers();
  assert.deepEqual(Object.keys(regs), [...Array.from({ length: 32 }, (_, i) => `r${i}`), 'SREG', 'SP', 'PC']);
  assert.equal(regs.r16 & 0xff, parseInt(V.toBin(cnt.val), 2), 'r16 the counter\'s last value');
  assert.equal(regs.SP, 0x8ff, 'its stack at the RAM\'s end');
});

test('#6558 a PIC24\'s variables recorded at each change; its registers', () => {
  const p = assembleProgram(PIC);
  const sim = new SystemSim();
  sim.addNode('pic', pic24Contract({ firmware: { name: 'p.hex', data: p.hex, vars: p.data } }));
  sim.record('pic');
  sim.run(20e6);
  const vars = systemWaves(sim).design.top.children.find(c => c.name === 'pic').children.find(c => c.name === 'vars');
  assert.deepEqual(vars.signals.map(s => [s.name, s.t.w]), [['count', 16], ['flags', 8]]);
  const count = vars.signals[0];
  assert.ok(count.wave.t.length > 5, `count changes (${count.wave.t.length})`);
  const values = bin(count).map(b => parseInt(b, 2));
  assert.deepEqual(values.slice(0, 4), [0, 1, 2, 3]);
  assert.ok(count.wave.t.every((t, i) => !i || t > count.wave.t[i - 1]), 'its changes in time order');
  const regs = engineOf(sim.nodes.get('pic')).registers();
  assert.deepEqual(Object.keys(regs), [...Array.from({ length: 16 }, (_, i) => `W${i}`), 'SR', 'PC']);
  assert.equal(regs.W15, 0x800, 'W15, its stack pointer, at the RAM\'s start');
  assert.ok([0x106, 0x108].includes(regs.PC), `PC in its loop (0x${regs.PC.toString(16)})`);
});

let tmp;
before(async () => { tmp = await scratchEnv('silinx-vars-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#6558 the MCP\'s simulate of an Arduino\'s single device project with its own program: its variables in the VCD, its registers', async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  let id = 0;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal((await call('new_project', { name: 'vb', board: 'arduino-uno' })).isError, false);
  // (its starter replaced by the program, its .hex the one its Build makes)
  await P.writeFile('vb', 'uno/blink.asm', AVR.join('\n'));
  await P.writeFile('vb', 'uno/build/blink.hex', avrAssemble(AVR).hex);
  const r = await call('simulate', { project: 'vb', time_ns: 100 });
  assert.equal(r.isError, false, r.content[0].text);
  const d = r.structuredContent;
  assert.deepEqual(Object.keys(d.registers), ['uno']);
  assert.equal(d.registers.uno.SP, 0x8ff);
  const sigs = readVcd(fs.readFileSync(path.join(P.projectDir('vb'), d.vcd), 'utf8')).signals;
  assert.deepEqual([...sigs.keys()].filter(k => k.includes('.vars.')), ['vb.uno.vars.cnt', 'vb.uno.vars.w16']);
  // (its source edited, not built again: no variables)
  await P.writeFile('vb', 'uno/blink.asm', AVR.join('\n').replace('ldi r16, 0', 'ldi r16, 1'));
  const r2 = await call('simulate', { project: 'vb', time_ns: 100 });
  const sigs2 = readVcd(fs.readFileSync(path.join(P.projectDir('vb'), r2.structuredContent.vcd), 'utf8')).signals;
  assert.deepEqual([...sigs2.keys()].filter(k => k.includes('.vars.')), []);
});
