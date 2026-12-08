// A processor's breakpoints in a Simulate run (#6565, #6541's phase 2d: core/system-breaks.js, the adapters' stops, the
// scheduler's): the assemblers' lines' addresses; a breakpoint on a line, or on the next one with an instruction; the run
// stopping before that instruction (its node, its line, its PC, its time exactly), Step one instruction on, Run on to
// the next stop; the stops leave the run as it is (the same waves as a run with none); on an AVR and a PIC24; the
// Simulation Properties' breakpoints (kept, refused); the MCP's simulate stopping at the first.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { avrAssemble } from '../core/avr-asm.js';
import { assembleProgram } from '../packages/silinx-pic24/src/asm.js';
import { nodeBreaks, stopText } from '../core/system-breaks.js';
import { SystemSim } from '../core/system-sim.js';
import { systemWaves } from '../core/system-waves.js';
import { AvrNode, loadAvr8js, CYCLE_PS } from '../core/system-sim-avr.js';
import { pic24Contract } from '../core/system-sim-pic24.js';
import { simulateSettingsOf, withSimulateSettings } from '../core/system-alone.js';
import { scratchEnv } from './server-helpers.js';

await loadAvr8js();

// an AVR's: a counter in r16 and in .dseg, D13 toggled each turn (line numbers in comments)
const AVR = [
  '.dseg', 'cnt: .byte 1', '.cseg',          // 1-3
  'ldi r17, 0x20', 'out 0x04, r17',           // 4-5: D13 an output
  'ldi r16, 0',                               // 6
  '; the loop',                               // 7 (no instruction)
  'loop: inc r16',                            // 8
  'sts cnt, r16',                             // 9
  'out 0x03, r17',                            // 10: PINB written, D13 toggled
  'rjmp loop',                                // 11
];
const FILE = 'uno/main.asm';
const debugOf = (r, file) => ({ file, code: r.code });
function avrRun(lines) {
  const r = avrAssemble(AVR), debug = debugOf(r, FILE);
  const sim = new SystemSim();
  sim.addNode('uno', new AvrNode({ firmware: { name: 'p.hex', data: r.hex, vars: r.data, debug, breaks: nodeBreaks(debug, lines.map(line => ({ file: FILE, line }))) } }));
  sim.record('uno');
  return sim;
}

test('#6565 the assemblers\' lines\' addresses; a breakpoint on its line\'s instruction or the next one\'s', () => {
  const r = avrAssemble(AVR);
  assert.deepEqual(r.code, { 4: 0, 5: 1, 6: 2, 8: 3, 9: 4, 10: 6, 11: 7 });
  const d = debugOf(r, FILE);
  assert.deepEqual(nodeBreaks(d, [{ file: FILE, line: 9 }, { file: FILE, line: 7 }, { file: FILE, line: 8 }, { file: FILE, line: 40 }, { file: 'other.asm', line: 4 }]),
    [{ addr: 4, file: FILE, line: 9 }, { addr: 3, file: FILE, line: 8 }]);
  const p = assembleProgram(['.global __reset', '.text', '__reset: mov #1, w0', 'loop: inc w0, w0', '  bra loop', 'config __FWDT, FWDTEN_OFF']);
  assert.deepEqual(p.code, { 3: 0x104, 4: 0x106, 5: 0x108 });   // (XC16's layout, #7895)
  assert.equal(stopText({ node: 'uno', pc: 3, t: 250000, file: FILE, line: 8 }), 'uno stopped at uno/main.asm:8, at 250 ns');
  assert.equal(stopText({ node: 'uno', pc: 0x2a, t: 2.5e9 }), 'uno stopped at PC 0x2a, at 2.5 ms');
});

test('#6565 an AVR stops before its breakpoint\'s instruction; Step one on; Run on to the next stop', () => {
  const sim = avrRun([9]);
  const a = sim.run(1e9);
  // (ldi, out, ldi, inc: 4 cycles, then the sts at line 9, before it runs)
  assert.deepEqual(a.stopped, { node: 'uno', pc: 4, t: 4 * CYCLE_PS, file: FILE, line: 9 });
  assert.ok(sim.now < 1e9, 'the run ended at the stop\'s window');
  // Step: the sts run (2 cycles), stopped before the out (line 10)
  sim.resume({ step: true });
  const b = sim.run(1e9);
  assert.deepEqual(b.stopped, { node: 'uno', pc: 6, t: 6 * CYCLE_PS, file: FILE, line: 10 });
  // Run on: the next turn's sts (out 1, rjmp 2, inc 1: 4 cycles later)
  sim.resume();
  const c = sim.run(1e9);
  assert.deepEqual(c.stopped, { node: 'uno', pc: 4, t: 10 * CYCLE_PS, file: FILE, line: 9 });
});

test('#6565 the stops leave the run as it is: the same waves as a run with none', async () => {
  const plain = avrRun([]);
  plain.run(5e8);
  // (40 stops, some a step's; the system's time at each stop its window's end, the processor behind it catching up)
  const stopped = avrRun([9, 10]);
  let n = 0;
  for (let r = stopped.run(5e8); r.stopped && n < 40; r = stopped.run(5e8)) { stopped.resume({ step: n % 3 === 0 }); n++; }
  const e = (await import('../core/system-contract.js')).engineOf(stopped.nodes.get('uno'));
  e.dbg.breaks = new Map();
  stopped.resume();
  stopped.run(5e8);
  assert.ok(n >= 40, `it stopped ${n} times`);
  const waves = sim => systemWaves(sim).design.signals.map(s => [s.path, s.wave.t.join(), s.wave.v.map(String).join()]);
  assert.deepEqual(waves(stopped), waves(plain));
});

test('#6565 a PIC24 stops before its breakpoint\'s instruction, Step and Run on', () => {
  const src = ['.global __reset', '.text', '__reset: mov #1, w0', 'loop: inc w0, w0', '  bra loop', 'config __FWDT, FWDTEN_OFF'];
  const p = assembleProgram(src), debug = { file: 'pic/main.s', code: p.code };
  const sim = new SystemSim();
  sim.addNode('pic', pic24Contract({ firmware: { name: 'p.hex', data: p.hex, debug, breaks: nodeBreaks(debug, [{ file: 'pic/main.s', line: 5 }]) } }));
  const a = sim.run(1e9);
  assert.deepEqual([a.stopped.node, a.stopped.pc, a.stopped.file, a.stopped.line], ['pic', 0x108, 'pic/main.s', 5]);
  sim.resume({ step: true });
  const b = sim.run(1e9);
  assert.deepEqual([b.stopped.pc, b.stopped.line], [0x106, 4]);
  assert.ok(b.stopped.t > a.stopped.t);
  sim.resume();
  const c = sim.run(1e9);
  assert.deepEqual([c.stopped.pc, c.stopped.line], [0x108, 5]);
});

test('#6565 the Simulation Properties\' breakpoints: kept, cleared, refused', () => {
  const sys = { nodes: [] }, files = ['uno/main.asm'];
  const pj = withSimulateSettings({ name: 'p' }, sys, { breakpoints: [{ file: 'uno/main.asm', line: 9 }] }, files);
  assert.deepEqual(pj.system.simulate.breakpoints, [{ file: 'uno/main.asm', line: 9 }]);
  assert.deepEqual(simulateSettingsOf(pj, sys).breakpoints, [{ file: 'uno/main.asm', line: 9 }]);
  assert.equal(withSimulateSettings(pj, sys, { breakpoints: [] }).system, undefined);
  assert.deepEqual(withSimulateSettings(pj, sys, { breakpoints: [{ file: 'uno/main.asm', line: 0 }] }), { error: 'breakpoints: [{ file, line }], a line from 1' });
  assert.deepEqual(withSimulateSettings(pj, sys, { breakpoints: [{ file: 'x.asm', line: 3 }] }, files), { error: 'x.asm: no such file in the project' });
});

let tmp;
before(async () => { tmp = await scratchEnv('silinx-breaks-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#6565 the MCP: set_process_properties\' breakpoints, simulate stopping at the first (its line, its time, its registers)', async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  let id = 0;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal((await call('new_project', { name: 'bk', board: 'arduino-uno' })).isError, false);
  await P.writeFile('bk', 'uno/blink.asm', AVR.join('\n'));
  await P.writeFile('bk', 'uno/blink.hex', avrAssemble(AVR).hex);
  const set = await call('set_process_properties', { project: 'bk', simulation: { breakpoints: [{ file: 'uno/blink.asm', line: 10 }] } });
  assert.equal(set.isError, false, set.content[0].text);
  assert.deepEqual(set.structuredContent.simulation.breakpoints, [{ file: 'uno/blink.asm', line: 10 }]);
  const r = await call('simulate', { project: 'bk', time_ns: 1e6 });
  assert.equal(r.isError, false, r.content[0].text);
  const d = r.structuredContent;
  const { stack, memory, ...stop } = d.stopped;   // (its call stack and memory, #6609: test/system-debug.test.js)
  assert.deepEqual(stop, { node: 'uno', file: 'uno/blink.asm', line: 10, time: '375 ns', pc: 6 });
  assert.deepEqual([stack.length, memory.length > 0], [1, true]);
  assert.ok(r.content[0].text.split('\n').includes('Simulate Bench: uno stopped at uno/blink.asm:10, at 375 ns'), r.content[0].text);
  assert.equal(d.registers.uno.r16, 1, 'r16 incremented once');
  assert.deepEqual(d.warnings, []);
});
