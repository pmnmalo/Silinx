// A processor's debugger in a Simulate run (#6609, #6541's phase 4a: core/bench-debug.js, the adapters', the
// scheduler's): on an AVR's program of two routines, one calling the other, stopped at a breakpoint: Step Into into a
// call, Step Over through one, Step Out of a routine, Run to Cursor, Continue; Pause where it runs; the call stack at each
// stop (its routines, their callers' lines), its memory's rows (its labels', its stack's top, the return addresses on
// it); a line with no instruction to run to refused; the run the same as one with no stop (its waves); the same on a
// PIC24 (RCALL and CALL, its stack growing up).
import { test, before, after } from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { avrAssemble } from '../core/avr-asm.js';
import { assembleProgram } from '../packages/silinx-pic24/src/asm.js';
import { nodeBreaks } from '../core/bench-breaks.js';
import { ProgramDebug, memoryRows, stackText } from '../core/bench-debug.js';
import { SystemSim } from '../core/bench-sim.js';
import { systemWaves } from '../core/bench-waves.js';
import { AvrNode, loadAvr8js } from '../core/bench-sim-avr.js';
import { pic24Contract } from '../core/bench-sim-pic24.js';
import { engineOf } from '../core/bench-contract.js';
import { scratchEnv } from './server-helpers.js';

await loadAvr8js();

// an AVR's: main calls blink, which calls wait (line numbers in comments)
const AVR = [
  '.dseg', 'cnt: .byte 1', 'buf: .byte 3', '.cseg',   // 1-4
  'ldi r16, 0x08', 'out 0x3e, r16',                  // 5-6: SP = 0x08FF
  'ldi r16, 0xff', 'out 0x3d, r16',                  // 7-8
  'ldi r17, 0x20', 'out 0x04, r17',                  // 9-10: D13 an output
  'main: rcall blink',                                // 11
  'lds r18, cnt',                                     // 12
  'rjmp main',                                        // 13
  'blink: out 0x03, r17',                             // 14: D13 toggled
  'call wait',                                        // 15
  'ret',                                              // 16
  'wait: lds r18, cnt',                               // 17
  'inc r18',                                          // 18
  'sts cnt, r18',                                     // 19
  'ret',                                              // 20
];
const FILE = 'uno/main.asm';
function avrRun(lines = []) {
  const r = avrAssemble(AVR);
  assert.deepEqual(r.errors, []);
  const debug = { file: FILE, code: r.code, data: r.data, routines: Object.entries(r.labels).filter(([n]) => !['cnt', 'buf'].includes(n)).map(([name, addr]) => ({ name, addr })) };
  const sim = new SystemSim();
  sim.addNode('uno', new AvrNode({ firmware: { name: 'p.hex', data: r.hex, debug, breaks: nodeBreaks(debug, lines.map(line => ({ file: FILE, line }))) } }));
  sim.record('uno');
  return sim;
}
// a run on to its next stop, its line and its call stack
const on = (sim, o) => { const e = sim.resume(o); assert.equal(e, null); const s = sim.run(sim.now + 1e9); return [s.stopped?.line, stackText(debugOf(sim).stack)]; };
const debugOf = sim => ({ node: sim.stopped.node, ...engineOf(sim.nodes.get('uno')).debugState() });

test('#6609 the steps on an AVR: Into a call, Over one, Out of a routine; the call stack at each stop', () => {
  const sim = avrRun([11]);
  const a = sim.run(1e9);
  assert.deepEqual([a.stopped.line, stackText(debugOf(sim).stack)], [11, 'main (uno/main.asm:11)']);
  assert.deepEqual(on(sim, { mode: 'into' }), [14, 'blink (uno/main.asm:14) ← main (uno/main.asm:11)']);
  assert.deepEqual(on(sim, { mode: 'into' }), [15, 'blink (uno/main.asm:15) ← main (uno/main.asm:11)']);
  // (Into a CALL of two words: its return address the call's PC plus 2)
  assert.deepEqual(on(sim, { mode: 'into' }), [17, 'wait (uno/main.asm:17) ← blink (uno/main.asm:15) ← main (uno/main.asm:11)']);
  // (Out of wait: back in blink, after its call)
  assert.deepEqual(on(sim, { mode: 'out' }), [16, 'blink (uno/main.asm:16) ← main (uno/main.asm:11)']);
  assert.deepEqual(on(sim, { mode: 'out' }), [12, 'main (uno/main.asm:12)']);
  assert.deepEqual(on(sim, { mode: 'over' }), [13, 'main (uno/main.asm:13)']);
  assert.deepEqual(on(sim, { mode: 'over' }), [11, 'main (uno/main.asm:11)']);
  // (Over a call: blink and wait run through, its breakpoint at 11 the next stop)
  assert.deepEqual(on(sim, { mode: 'over' }), [12, 'main (uno/main.asm:12)']);
  // Continue: the breakpoint again
  assert.deepEqual(on(sim, { mode: 'continue' }), [11, 'main (uno/main.asm:11)']);
  // (#6565's Step: Into)
  assert.deepEqual(on(sim, { step: true }), [14, 'blink (uno/main.asm:14) ← main (uno/main.asm:11)']);
});

test('#6609 Run to Cursor, a breakpoint on the way first; a line with no instruction after it refused, still stopped', () => {
  const sim = avrRun([11, 15]);
  sim.run(1e9);
  // (to line 19, in wait: the breakpoint at 15 on the way stops it first)
  assert.deepEqual(on(sim, { mode: 'cursor', line: 19 }), [15, 'blink (uno/main.asm:15) ← main (uno/main.asm:11)']);
  assert.deepEqual(on(sim, { mode: 'cursor', line: 19 }), [19, 'wait (uno/main.asm:19) ← blink (uno/main.asm:15) ← main (uno/main.asm:11)']);
  // (a line past the program's last instruction: refused, the processor still stopped where it was)
  assert.deepEqual(sim.resume({ mode: 'cursor', line: 40 }), { error: 'uno/main.asm: no instruction at line 40 or after it' });
  assert.equal(sim.stopped.line, 19);
  assert.equal(sim.run(sim.now + 1e9).stopped.line, 19);
});

test('#6609 the memory\'s rows: its labels\', its stack\'s top with the return addresses; Pause where it runs', () => {
  const sim = avrRun();
  sim.run(2e5);
  assert.equal(sim.pause(), 'uno');
  const s = sim.run(sim.now + 1e9);
  assert.ok(s.stopped && s.stopped.file === FILE, JSON.stringify(s.stopped));
  // its stop at a PC of the loop, its stack's frames its calls'
  const sim2 = avrRun([19]);
  sim2.run(1e9);
  const d = debugOf(sim2);
  assert.equal(stackText(d.stack), 'wait (uno/main.asm:19) ← blink (uno/main.asm:15) ← main (uno/main.asm:11)');
  const hex = r => [r.addr.toString(16), r.bytes.map(b => (b == null ? '--' : b.toString(16).padStart(2, '0'))).join(' '), r.labels.map(l => `${l.name}@${l.at}`).join(' ')];
  // (cnt and buf at 0x100, cnt 0 before its first sts; the stack's top at 0x8fc..0x8ff: two return addresses, blink's
  // after its CALL of two words, 0x000d, and main's after its RCALL, 0x0007, high byte first)
  assert.deepEqual(d.memory.map(hex), [
    ['100', '00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00', 'cnt@0 buf@1'],
    ['8f0', '00 00 00 00 00 00 00 00 00 00 00 00 00 0d 00 07', ''],
  ]);
  // (memoryRows on its own: a row past the RAM's end its nulls)
  assert.deepEqual(memoryRows(a => a & 0xff, { labels: [], sp: 0x0f, down: false, start: 0, end: 0x14 }).map(r => r.bytes.slice(0, 6)), [[0, 1, 2, 3, 4, 5]]);
});

test('#6609 the stops leave the run as it is: the same waves as a run with none', () => {
  const plain = avrRun();
  plain.run(5e8);
  const stopped = avrRun([11]);
  const modes = ['into', 'over', 'out', 'into', 'continue', 'over'];
  let n = 0;
  for (let r = stopped.run(5e8); r.stopped && n < 30; r = stopped.run(5e8)) { stopped.resume({ mode: modes[n % modes.length] }); n++; }
  engineOf(stopped.nodes.get('uno')).dbg.breaks = new Map();
  stopped.resume();
  stopped.run(5e8);
  assert.ok(n >= 30, `it stopped ${n} times`);
  const waves = sim => systemWaves(sim).design.signals.map(s => [s.path, s.wave.t.join(), s.wave.v.map(String).join()]);
  assert.deepEqual(waves(stopped), waves(plain));
});

test('#6609 a PIC24: its stack growing up, RCALL and CALL; Into, Out, Over; its call stack', () => {
  const src = ['.global __reset', '.text',
    '__reset: mov #0x900, w15',   // 3
    'main: rcall one',            // 4
    '  bra main',                 // 5
    'one: inc w0, w0',            // 6
    '  call two',                 // 7
    '  return',                   // 8
    'two: inc w1, w1',            // 9
    '  return',                   // 10
    'config __FWDT, FWDTEN_OFF'];
  const p = assembleProgram(src);
  assert.deepEqual(p.errors, []);
  const debug = { file: 'pic/main.s', code: p.code, routines: Object.entries(p.labels).map(([name, addr]) => ({ name, addr })) };
  const sim = new SystemSim();
  sim.addNode('pic', pic24Contract({ firmware: { name: 'p.hex', data: p.hex, debug, breaks: nodeBreaks(debug, [{ file: 'pic/main.s', line: 4 }]) } }));
  const st = () => stackText(engineOf(sim.nodes.get('pic')).debugState().stack);
  const go = o => { assert.equal(sim.resume(o), null); return [sim.run(sim.now + 1e9).stopped.line, st()]; };
  assert.equal(sim.run(1e9).stopped.line, 4);
  assert.equal(st(), 'main (pic/main.s:4)');
  assert.deepEqual(go({ mode: 'into' }), [6, 'one (pic/main.s:6) ← main (pic/main.s:4)']);
  assert.deepEqual(go({ mode: 'into' }), [7, 'one (pic/main.s:7) ← main (pic/main.s:4)']);
  assert.deepEqual(go({ mode: 'into' }), [9, 'two (pic/main.s:9) ← one (pic/main.s:7) ← main (pic/main.s:4)']);
  assert.deepEqual(go({ mode: 'out' }), [8, 'one (pic/main.s:8) ← main (pic/main.s:4)']);
  assert.deepEqual(go({ mode: 'out' }), [5, 'main (pic/main.s:5)']);
  assert.deepEqual(go({ mode: 'over' }), [4, 'main (pic/main.s:4)']);
  assert.deepEqual(go({ mode: 'over' }), [5, 'main (pic/main.s:5)']);
});

test('#6609 ProgramDebug alone: no step without a source; an unknown step refused', () => {
  const d = new ProgramDebug({}, { down: true, retBytes: 2, sizes: [1, 2] });
  assert.equal(d.active, false);
  assert.throws(() => d.resume({ mode: 'sideways' }), { message: 'no step \'sideways\'' });
  assert.deepEqual(d.stack(0x10), [{ routine: null, pc: 0x10 }]);
  assert.equal(stackText(d.stack(0x10)), '0x10');
});

let tmp;
before(async () => { tmp = await scratchEnv('silinx-debug-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#6609 the MCP\'s simulate: its steps after a breakpoint, each stop and its call stack said; pause; the refusals', async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  let id = 0;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal((await call('new_project', { name: 'dbg', board: 'arduino-uno' })).isError, false);
  await P.writeFile('dbg', 'uno/blink.asm', AVR.join('\n'));
  await P.writeFile('dbg', 'uno/blink.hex', avrAssemble(AVR).hex);
  assert.equal((await call('set_process_properties', { project: 'dbg', simulation: { breakpoints: [{ file: 'uno/blink.asm', line: 11 }] } })).isError, false);
  const r = await call('simulate', { project: 'dbg', time_ns: 1e6, debug: ['into', 'cursor:19', 'out', 'over'] });
  assert.equal(r.isError, false, r.content[0].text);
  const said = r.content[0].text.split('\n').filter(l => /stopped at|Call stack/.test(l));
  assert.deepEqual(said, [
    'Simulate Bench: uno stopped at uno/blink.asm:11, at 375 ns', 'Simulate Bench: Call stack: main (uno/blink.asm:11).',
    'Simulate Bench: uno stopped at uno/blink.asm:14, at 562.5 ns', 'Simulate Bench: Call stack: blink (uno/blink.asm:14) ← main (uno/blink.asm:11).',
    'Simulate Bench: uno stopped at uno/blink.asm:19, at 1.063 µs', 'Simulate Bench: Call stack: wait (uno/blink.asm:19) ← blink (uno/blink.asm:15) ← main (uno/blink.asm:11).',
    'Simulate Bench: uno stopped at uno/blink.asm:16, at 1.438 µs', 'Simulate Bench: Call stack: blink (uno/blink.asm:16) ← main (uno/blink.asm:11).',
    'Simulate Bench: uno stopped at uno/blink.asm:12, at 1.688 µs', 'Simulate Bench: Call stack: main (uno/blink.asm:12).']);
  const d = r.structuredContent;
  assert.deepEqual([d.stopped.line, d.stopped.stack.map(f => f.routine), d.stops.length], [12, ['main'], 5]);
  assert.equal(d.stopped.memory[0], '0x0100: 01 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 (cnt+0 buf+1)');
  // (pause: its breakpoints cleared, stopped where it runs at the run's end)
  assert.equal((await call('set_process_properties', { project: 'dbg', simulation: { breakpoints: [] } })).isError, false);
  const p = await call('simulate', { project: 'dbg', time_ns: 1e5, pause: true });
  assert.equal(p.isError, false, p.content[0].text);
  assert.match(p.content[0].text, /^Simulate Bench: uno stopped at uno\/blink\.asm:\d+, at 100\.\d+ µs$/m);
  // (the refusals: an unknown step, a line past the program, a step with nothing stopped: warned)
  const bad = await call('simulate', { project: 'dbg', time_ns: 1e5, pause: true, debug: ['sideways'] });
  assert.deepEqual([bad.isError, bad.content[0].text], [true, 'simulate: debug: \'sideways\' is none of continue, into, over, out, cursor:N (N a line), instruction, address:0xN']);
  const far = await call('simulate', { project: 'dbg', time_ns: 1e5, pause: true, debug: ['cursor:99'] });
  assert.deepEqual([far.isError, far.content[0].text], [true, 'simulate: debug: uno/blink.asm: no instruction at line 99 or after it']);
  // (a Try it run (Emulate's before, #7785), with controls, #6627: paused at its end, a step; its call stack from its Pause, the start-up's calls
  // all kept by the MCP's run)
  const emu = await call('try_it', { bench: true, project: 'dbg', time_ns: 1e5, controls: [], pause: true, debug: ['into'] });
  assert.equal(emu.isError, false, emu.content[0].text);
  assert.equal(emu.content[0].text.split('\n').filter(l => /^Try it: bench: uno stopped at uno\/blink\.asm:\d+, at /.test(l)).length, 2, emu.content[0].text);
  assert.equal(emu.structuredContent.stops.length, 2);
  const none = await call('simulate', { project: 'dbg', time_ns: 1e5, debug: ['into'] });
  assert.deepEqual(none.structuredContent.warnings, ['WARNING: Simulate Bench: debug: no processor stopped, the steps from \'into\' on not taken']);
});

test('#10474 a loop of one instruction on an AVR and a PIC24: Step Into and Step Over stop at its next turn, Step Out does not', () => {
  const avr = avrAssemble(['ldi r16, 1', 'main: rjmp main']), pic = assembleProgram(['.global __reset', '__reset: nop', 'main: bra main', 'config __FWDT, FWDTEN_OFF']);
  assert.deepEqual([avr.errors, pic.errors], [[], []]);
  for (const [id, p, make, line] of [['uno', avr, (firmware) => new AvrNode({ firmware }), 1], ['pic', pic, (firmware) => pic24Contract({ firmware }), 2]]) {
    const debug = { file: 'main.asm', code: p.code, routines: Object.entries(p.labels).map(([name, addr]) => ({ name, addr })) }, sim = new SystemSim();
    sim.addNode(id, make({ name: 'p.hex', data: p.hex, debug, breaks: nodeBreaks(debug, [{ file: 'main.asm', line }]) }));
    assert.equal(sim.run(1e9).stopped?.line, line, id);
    let last = sim.stopped.t;
    for (const mode of ['into', 'into', 'over']) {
      assert.equal(sim.resume({ mode }), null);
      const { stopped } = sim.run(sim.now + 1e9);
      assert.deepEqual([stopped?.line, stopped?.t > last], [line + 1, true], `${id}: ${mode}`);
      last = stopped.t;
    }
    sim.resume({ mode: 'out' });
    assert.equal(sim.run(sim.now + 1e9).stopped, undefined, id);
  }
});
