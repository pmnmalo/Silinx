// A processor's registers in a Simulate run's waves (#6651, the bench's Simulate on one time scale, beside #6558's
// variables): an AVR's r0..r31, SREG and SP, a PIC24's W0..W15 and SR, a scope `regs` under the node, each its width,
// each change at its instruction's end; its PC left out. At most regChanges changes a node (REG_CHANGES by default):
// then unknown (x) from that time, no warning. A node not recorded (an Emulate run's): none. The MCP's VCD.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { avrAssemble } from '../core/avr-asm.js';
import { assembleProgram } from '../packages/silinx-pic24/src/asm.js';
import { SystemSim, REG_CHANGES } from '../core/system-sim.js';
import { systemWaves } from '../core/system-waves.js';
import { AvrNode, loadAvr8js, CYCLE_PS } from '../core/system-sim-avr.js';
import { pic24Contract } from '../core/system-sim-pic24.js';
import { readVcd } from '../core/vcd.js';
import * as V from '../core/values.js';
import { scratchEnv } from './server-helpers.js';

await loadAvr8js();

const AVR = ['.dseg', 'cnt: .byte 1', '.cseg', 'ldi r16, 0', 'loop: inc r16', 'sts cnt, r16', 'rjmp loop'];
const PIC = ['.global __reset', '.text', '__reset: mov #5, w0', 'loop: inc w0, w0', 'bra loop', 'config __FWDT, FWDTEN_OFF'];
const num = s => s.wave.v.map(v => parseInt(V.toBin(v), 2));
const regsOf = (sim, node) => systemWaves(sim).design.top.children.find(c => c.name === node).children.find(c => c.name === 'regs');

function avr(opts) {
  const r = avrAssemble(AVR);
  const sim = new SystemSim();
  sim.addNode('uno', new AvrNode({ firmware: { name: 'p.hex', data: r.hex, vars: r.data } }));
  if (opts !== false) sim.record('uno', opts);
  sim.run(200e6);   // (200 µs: r16 past 128, its N flag set)
  return sim;
}

test('#6651 an AVR\'s registers: r0..r31, SREG, SP, each its width, each change at its instruction\'s end', () => {
  const sim = avr();
  const regs = regsOf(sim, 'uno');
  assert.deepEqual(regs.signals.map(s => [s.name, s.t.w]), [...Array.from({ length: 32 }, (_, i) => [`r${i}`, 8]), ['SREG', 8], ['SP', 16]]);
  assert.equal(regs.signals[0].path, 'system.uno.regs.r0');
  const r16 = regs.signals.find(s => s.name === 'r16'), sp = regs.signals.find(s => s.name === 'SP');
  // (ldi 1 cycle, then each turn inc 1, sts 2, rjmp 2: r16 incremented at the end of cycle 2, then every 5)
  assert.deepEqual(r16.wave.t.slice(0, 4), [0, 2 * CYCLE_PS, 7 * CYCLE_PS, 12 * CYCLE_PS]);
  assert.deepEqual(num(r16).slice(0, 4), [0, 1, 2, 3]);
  // (the variable written from it, two cycles later)
  const cnt = systemWaves(sim).design.top.children.find(c => c.name === 'uno').children.find(c => c.name === 'vars').signals[0];
  assert.deepEqual(cnt.wave.t.slice(1, 4), r16.wave.t.slice(1, 4).map(t => t + 2 * CYCLE_PS));
  // (its stack never moved: one value, the RAM's end)
  assert.deepEqual([sp.wave.t, num(sp)], [[0], [0x8ff]]);
  assert.ok(num(regs.signals.find(s => s.name === 'SREG')).includes(0x14), 'inc sets its flags: N and S at 128');
  assert.ok(!regs.signals.some(s => s.name === 'PC'), 'no PC');
  assert.deepEqual(sim.messages('warning'), []);
});

test('#6651 a PIC24\'s registers: W0..W15 and SR, 16 bits', () => {
  const p = assembleProgram(PIC);
  assert.deepEqual(p.errors ?? [], []);
  const sim = new SystemSim();
  sim.addNode('pic', pic24Contract({ firmware: { name: 'p.hex', data: p.hex, vars: [] } }));
  sim.record('pic');
  sim.run(20e6);
  const regs = regsOf(sim, 'pic');
  assert.deepEqual(regs.signals.map(s => [s.name, s.t.w]), [...Array.from({ length: 16 }, (_, i) => [`W${i}`, 16]), ['SR', 16]]);
  const w0 = num(regs.signals[0]);
  assert.deepEqual(w0.slice(1, 4), [5, 6, 7]);
  assert.ok(regs.signals[0].wave.t.every((t, i) => !i || t > regs.signals[0].wave.t[i - 1]), 'in time order');
});

test('#6651 at most regChanges changes a node: then unknown from that time, no warning; a node not recorded has none', () => {
  const full = avr(), cut = avr({ regChanges: 60 });
  const known = sim => [...sim.regs.values()].reduce((n, r) => n + r.changes.filter((v, i) => i % 2 && v != null).length, 0);
  assert.equal(known(cut), 60);
  // (the 61st change's time, the full run's in time order, its first 34 the registers' values at the start: each register
  // unknown from it)
  const all = [...full.regs.values()].flatMap(r => r.changes.filter((_, i) => i % 2 === 0)).sort((a, b) => a - b);
  assert.deepEqual([...cut.regsCut], [['uno', all[60]]]);
  for (const s of regsOf(cut, 'uno').signals) assert.deepEqual([s.wave.t.at(-1), V.toBin(s.wave.v.at(-1)).replace(/x+/, 'x')], [all[60], 'x'], s.name);
  assert.deepEqual(cut.messages('warning'), []);
  assert.deepEqual([...full.regsCut], []);
  assert.equal(REG_CHANGES, 500000);
  // (an Emulate run's: not recorded, no registers' scope)
  assert.equal(regsOf(avr(false), 'uno'), undefined);
});

let tmp;
before(async () => { tmp = await scratchEnv('silinx-waves-regs-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#6651 the MCP\'s simulate of an Arduino\'s single device project: its registers in the VCD, under its node\'s regs', async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  let id = 0;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal((await call('new_project', { name: 'wr', board: 'arduino-uno' })).isError, false);
  const r = await call('simulate', { project: 'wr', time_ns: 1e6 });
  assert.equal(r.isError, false, r.content[0].text);
  const vcd = readVcd(fs.readFileSync(path.join(P.projectDir('wr'), r.structuredContent.vcd), 'utf8'));
  const regs = [...vcd.signals.keys()].filter(n => n.split('.').at(-2) === 'regs');
  assert.deepEqual(regs.map(n => n.split('.').pop()), [...Array.from({ length: 32 }, (_, i) => `r${i}`), 'SREG', 'SP']);
  assert.equal(vcd.signals.get(regs.find(n => n.endsWith('.SP'))).width, 16);
  assert.deepEqual(r.structuredContent.warnings, []);
});
