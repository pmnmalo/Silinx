// An ESP32's MicroPython debugger (#6619, #6541's phase 4c: core/esp32-python.js's trace, core/esp32-engine.js,
// core/system-sim-esp32.js): its program stopped at a breakpoint on its line, before it runs; Step Into a function, Step
// Over, Step Out, Run to Cursor, Continue, Pause; at each stop its call stack (its functions, its top level its file's
// name) and its globals as Python prints them; its time stopped with it (each line 1 µs); the run with stops the same as
// one with none (its LED's edges); the MCP's simulate.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { prepareSystem, disposeSystem } from '../core/system-run.js';
import { stackText } from '../core/system-debug.js';
import { engineOf } from '../core/system-contract.js';
import { systemWaves } from '../core/system-waves.js';
import { recordProcessors } from '../core/system-waves.js';
import { scratchEnv } from './server-helpers.js';

before(async () => { await import('../server/esp32-spawn.js'); });
const runs = [];
after(() => runs.forEach(disposeSystem));

const PY = ['from machine import Pin', 'import time', 'led = Pin(2, Pin.OUT)', 'count = 0',   // 1-4
  'def bump(n):', '    global count', '    count += n', '    return count',                    // 5-8
  'def tick():', '    led.value(1)', '    bump(2)', '    led.value(0)',                          // 9-12
  'while True:', '    tick()', '    time.sleep_ms(1)', ''].join('\n');                           // 13-15
const FILE = 'esp/main.py';
const SYS = { format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'esp', kind: 'mcu', board: 'esp32-devkitc', lang: 'micropython', firmware: FILE, interfaces: [] }], links: [] };
async function sim(lines) {
  const r = await prepareSystem(SYS, { firmware: async () => PY, breakpoints: lines.map(line => ({ file: FILE, line })) });
  assert.ok(!r.error, r.error);
  runs.push(r);
  recordProcessors(r.sim, SYS);
  return r;
}
const state = r => engineOf(r.sim.nodes.get('esp')).debugState();
const at = r => [r.sim.stopped?.line, stackText(state(r).stack)];
const on = (r, o) => { assert.equal(r.sim.resume(o), null); r.sim.run(r.sim.now + 5e9); return at(r); };

test('#6619 an ESP32\'s program stopped at its breakpoint; Into, Over, Out, Run to Cursor, Continue; its call stack and globals', { timeout: 120000 }, async () => {
  const r = await sim([14]);
  const a = r.sim.run(5e9);
  assert.deepEqual([a.stopped.node, a.stopped.file, a.stopped.line], ['esp', FILE, 14]);
  assert.deepEqual(at(r), [14, 'main (esp/main.py:14)']);
  assert.deepEqual(state(r).vars, [{ name: 'count', value: '0' }]);
  assert.deepEqual(on(r, { mode: 'into' }), [10, 'tick (esp/main.py:10) ← main (esp/main.py:14)']);
  assert.deepEqual(on(r, { mode: 'over' }), [11, 'tick (esp/main.py:11) ← main (esp/main.py:14)']);
  assert.deepEqual(on(r, { mode: 'into' }), [7, 'bump (esp/main.py:7) ← tick (esp/main.py:11) ← main (esp/main.py:14)']);
  assert.deepEqual(on(r, { mode: 'out' }), [12, 'tick (esp/main.py:12) ← main (esp/main.py:14)']);
  assert.deepEqual(state(r).vars, [{ name: 'count', value: '2' }]);
  assert.deepEqual(on(r, { mode: 'out' }), [15, 'main (esp/main.py:15)']);
  // (Run to Cursor: its breakpoint at 14 on the way first, then on to the cursor's line)
  assert.deepEqual(on(r, { mode: 'cursor', line: 8 }), [14, 'main (esp/main.py:14)']);
  assert.deepEqual(on(r, { mode: 'cursor', line: 8 }), [8, 'bump (esp/main.py:8) ← tick (esp/main.py:11) ← main (esp/main.py:14)']);
  assert.deepEqual(state(r).vars, [{ name: 'count', value: '4' }]);
  assert.deepEqual(on(r, { mode: 'continue' }), [14, 'main (esp/main.py:14)']);
  // (its time stopped with it: the third stop at 14 two turns later, its lines' and its sleeps' 1 ms each)
  assert.ok(r.sim.stopped.t > 2e9 && r.sim.stopped.t < 2.1e9, String(r.sim.stopped.t));
});

test('#6619 Pause stops it before its next line; the stops leave its run as it is (its LED\'s edges)', { timeout: 120000 }, async () => {
  const p = await sim([]);
  p.sim.run(2.5e9);
  assert.equal(p.sim.pause(), 'esp');
  const s = p.sim.run(p.sim.now + 5e9);
  assert.ok(s.stopped && [10, 11, 12, 14, 15].includes(s.stopped.line), JSON.stringify(s.stopped));
  const plain = await sim([]);
  plain.sim.run(6e9);
  const stopped = await sim([10, 12]);
  let n = 0;
  for (let x = stopped.sim.run(6e9); x.stopped && n < 12; x = stopped.sim.run(6e9)) { stopped.sim.resume({ mode: n % 2 ? 'over' : 'continue' }); n++; }
  assert.ok(n >= 12, `${n} stops`);
  // (its edges up to its last stop, where it waits)
  const last = stopped.sim.stopped.t;
  const edges = r => systemWaves(r.sim).design.signals.filter(g => g.name === 'GPIO2').map(g => g.wave.t.filter(t => t < last).join());
  assert.ok(edges(plain)[0].split(',').length >= 6, edges(plain)[0]);
  assert.deepEqual(edges(stopped), edges(plain));
});

let tmp;
before(async () => { tmp = await scratchEnv('silinx-debug-py-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#6619 the MCP\'s simulate: an ESP32\'s steps after its breakpoint, each stop\'s call stack, its globals', { timeout: 120000 }, async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  let id = 0;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal((await call('new_project', { name: 'dp', board: 'esp32-devkitc' })).isError, false);
  const main = (await P.fileTree('dp')).find(f => /\.py$/.test(f));
  await P.writeFile('dp', main, PY);
  assert.equal((await call('set_process_properties', { project: 'dp', simulation: { breakpoints: [{ file: main, line: 11 }] } })).isError, false);
  const r = await call('simulate', { project: 'dp', time_ns: 1e7, debug: ['into', 'out'] });
  assert.equal(r.isError, false, r.content[0].text);
  const n = main.replace(/\.py$/, '').split('/').pop();
  assert.deepEqual(r.content[0].text.split('\n').filter(l => /Call stack/.test(l)).map(l => l.replace(/^Simulate System: Call stack: /, '')), [
    `tick (${main}:11) ← ${n} (${main}:14).`, `bump (${main}:7) ← tick (${main}:11) ← ${n} (${main}:14).`, `tick (${main}:12) ← ${n} (${main}:14).`]);
  assert.deepEqual(r.structuredContent.stopped.vars, [{ name: 'count', value: '2' }]);
});
