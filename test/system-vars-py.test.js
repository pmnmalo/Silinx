// A MicroPython program's globals in a Simulate run's waves (#7070, after #6558's assembly variables): the variables
// found in its source (core/micropython-vars.js: a name assigned more than once in the module's lines, changed in
// place, a for's, declared global; a constant not one), watched as it runs and recorded at each change's time: an
// ESP32's (its trace, each line 1 µs: the change at the end of the line that made it, exactly), its micro:bit's on the
// same engine, a Pico's and a Pico 2's (#7038: emulated on their firmware; their line hooks, as Emulate's, their clock
// still in them: their turns as long but for some µs); a bool
// a wave of 1 bit, an int of 32 (two's complement), another type unknown; the run the same watched or not; the MCP's
// simulate's VCD.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pyVariables, pyVarValue, PY_VARS_MAX } from '../core/micropython-vars.js';
import { prepareSystem, disposeSystem } from '../core/bench-run.js';
import { systemWaves, recordNodes } from '../core/bench-waves.js';
import { loadRp2040 } from '../core/bench-sim-rp2040.js';
import { readVcd } from '../core/vcd.js';
import { engineOf } from '../core/bench-contract.js';
import { scratchEnv } from './server-helpers.js';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
before(async () => { await import('../server/esp32-spawn.js'); await import('../server/rp2040-firmware.js'); await loadRp2040(); });
const runs = [];
after(() => runs.forEach(disposeSystem));

test('#7070 the variables found in a program: assigned twice, changed in place, a for\'s, global; constants and a function\'s own left out', () => {
  const src = ['from machine import Pin', 'led = Pin(2, Pin.OUT)', 'N = 10', 'count = 0', 'busy = False', 'a, b = 1, 2', '_hidden = 0', '_hidden = 1',
    'total = (1 +', '  2)', 'def f(x):', '    global count, total', '    y = 1', '    y = 2', '    count += x', 'class C:', '    k = 1', '    k = 2',
    'for i in range(3):', '    b += i', 'while True:', '    busy = True', '    if count == 9: # a comment = 1', '        a = 5', '    busy = False', '    s = "x = 1"', ''].join('\n');
  assert.deepEqual(pyVariables(src), [
    { name: 'count', size: 4, bits: 32 }, { name: 'busy', size: 1, bits: 1 }, { name: 'a', size: 4, bits: 32 }, { name: 'b', size: 4, bits: 32 },
    { name: 'total', size: 4, bits: 32 }, { name: 'i', size: 4, bits: 32 }]);
  assert.deepEqual(pyVariables(''), []);
  assert.deepEqual(pyVariables('x = 1\n'), []);
  // (at most PY_VARS_MAX, the first ones written)
  const many = Array.from({ length: 40 }, (_, i) => `v${i} = 0\nv${i} += 1`).join('\n');
  assert.deepEqual(pyVariables(many).map(v => v.name), Array.from({ length: PY_VARS_MAX }, (_, i) => `v${i}`));
  // (a value as its wave's: in its bits, an int's two's complement; '' or another text unknown)
  assert.deepEqual([pyVarValue('5', 32), pyVarValue('-1', 32), pyVarValue('-1', 1), pyVarValue('4294967297', 32), pyVarValue('', 32), pyVarValue('x', 32)], [5, 0xffffffff, 1, 1, null, null]);
});

const PY = (pin) => ['from machine import Pin', 'import time', `led = Pin(${pin}, Pin.OUT)`, 'count = 0', 'busy = False',   // 1-5
  'def bump(n):', '    global count', '    count += n', 'while True:', '    busy = True', '    bump(3)', '    led.value(1 - led.value())',   // 6-12
  '    busy = False', '    time.sleep_ms(1)', ''].join('\n');                                                                // 13-14
const sys = (id, board) => ({ format: 'silinx-system', version: 2, name: 's', nodes: [{ id, kind: 'mcu', board, lang: 'micropython', firmware: `${id}/main.py`, interfaces: [] }], links: [] });
async function sim(S, text, { record = true } = {}) {
  const r = await prepareSystem(S, { firmware: async () => text, record });
  assert.ok(!r.error, r.error);
  runs.push(r);
  if (record) recordNodes(r.sim, S);
  return r;
}
const wave = (r, name) => systemWaves(r.sim).design.signals.find(g => g.name === name)?.wave;
const values = (r, key) => r.sim.vars.get(key).changes.filter((_, i) => i % 2);
const times = (r, key) => r.sim.vars.get(key).changes.filter((_, i) => !(i % 2));

test('#7070 an ESP32\'s globals: each change at the end of the line that made it (each line 1 µs), a bool 1 bit; its pins the same watched or not', { timeout: 120000 }, async () => {
  const S = sys('esp', 'esp32-devkitc'), r = await sim(S, PY(2));
  r.sim.run(2.1e9);
  // (unknown until the first line; count = 0 by line 4's end (4 µs); its first bump, line 8, ends at 12 µs; a turn 1 ms
  // and 7 lines: the while's check, lines 10 to 14 and the bump's line 8)
  assert.deepEqual(r.sim.vars.get('esp.count').changes, [0, null, 4e6, 0, 12e6, 3, 1019e6, 6, 2026e6, 9]);
  assert.deepEqual(r.sim.vars.get('esp.busy'), { size: 1, bits: 1, changes: [0, null, 5e6, 0, 10e6, 1, 14e6, 0, 1017e6, 1, 1021e6, 0, 2024e6, 1, 2028e6, 0] });
  // (its waves under its node's vars: count 32 bits, busy 1)
  const vars = systemWaves(r.sim).design.top.children.find(c => c.name === 'esp').children.find(c => c.name === 'vars');
  assert.deepEqual(vars.signals.map(g => [g.name, g.t.w]), [['count', 32], ['busy', 1]]);
  assert.equal(wave(r, 'GPIO2').t.join(), '0,13000000,1020000000,2027000000');
  // (the same run, its variables not watched: its LED's edges the same)
  const plain = await prepareSystem(S, { firmware: async () => PY(2) });
  runs.push(plain);
  engineOf(plain.sim.nodes.get('esp')).vars = [];
  recordNodes(plain.sim, S);
  plain.sim.run(2.1e9);
  assert.equal(plain.sim.vars.size, 0);
  assert.equal(wave(plain, 'GPIO2').t.join(), '0,13000000,1020000000,2027000000');
});

test('#7070 a program that ends: its last line\'s change seen as it returns; a value not an int unknown', { timeout: 120000 }, async () => {
  const r = await sim(sys('esp', 'esp32-devkitc'), 'x = 1\nx = "a"\nx = -2\n');
  r.sim.run(1e8);
  assert.deepEqual(r.sim.vars.get('esp.x').changes, [0, null, 1e6, 1, 2e6, null, 3e6, 0xfffffffe]);
});

test('#7070 a Pico 2\'s MicroPython (#7038: emulated, its line hooks as the Pico\'s) and a micro:bit\'s (the ESP32\'s engine): their globals', { timeout: 120000 }, async () => {
  const p2 = await sim(sys('p2', 'pico2'), PY(25));
  p2.sim.run(3e11);
  assert.deepEqual(values(p2, 'p2.count').slice(0, 5), [null, 0, 3, 6, 9]);
  assert.deepEqual(values(p2, 'p2.busy').slice(0, 6), [null, 0, 1, 0, 1, 0]);
  const mb = await sim(sys('mb', 'microbit-v2'), 'from microbit import *\nn = 0\nwhile True:\n    n += 1\n    sleep(1)\n');
  mb.sim.run(3.5e9);
  assert.deepEqual(values(mb, 'mb.n'), [null, 0, 1, 2, 3, 4]);
});

test('#7070 a Pico\'s globals through its line hooks: in order, each before its LED\'s edge of that turn; its turns as long as hooked and not watched', { timeout: 180000 }, async () => {
  const r = await sim(sys('pico', 'pico'), PY(25));
  r.sim.run(3e11);
  const count = values(r, 'pico.count'), ct = times(r, 'pico.count');
  assert.deepEqual(count.slice(0, 5), [null, 0, 3, 6, 9]);
  assert.deepEqual(values(r, 'pico.busy').slice(0, 6), [null, 0, 1, 0, 1, 0]);
  // (count bumped before the LED toggles, in the same turn: by less than a line's hook's time before)
  const led = wave(r, 'GP25').t;
  for (let k = 1; k <= 3; k++) { const edge = led.find(t => t > ct[k + 1]); assert.ok(edge - ct[k + 1] < 300e6, `${ct[k + 1]} -> ${edge}`); }
  // (against the same program hooked and not watched, as Emulate runs it: its hooks' watching costs it no time, its
  // clock still in them)
  const plain = await prepareSystem(sys('pico', 'pico'), { firmware: async () => PY(25), debug: true });
  runs.push(plain);
  recordNodes(plain.sim, sys('pico', 'pico'));
  plain.sim.run(3e11);
  assert.equal(plain.sim.vars.size, 0);
  // (its usual turn as long, within 30 µs: 20 µs more watched with MicroPython 1.29, #11271, for the watch's own
  // garbage and maybe its lookups of names, after which the program's own take longer; the median of a hundred turns, as a sleep that ends on
  // MicroPython's millisecond tick makes some of them 1.00 ms)
  // (a turn its sleep's 1 ms and its loop's own time, about 0.12 ms here with its line hooks, a sleep cut short now and
  // then where the turns cross MicroPython's millisecond ticks; rp2040js 1.4.3, #7687: before it, an idle USB serial's
  // flood of interrupts hid the loop's time, its turns 1.00 ms whatever the loop did)
  const turn = t => Array.from({ length: 100 }, (_, i) => t[i + 3] - t[i + 2]).sort((x, y) => x - y)[50], watched = turn(led), not = turn(wave(plain, 'GP25').t);
  assert.ok(Math.abs(watched - not) < 30e6 && not > 1.05e9 && not < 1.2e9, `${watched} vs ${not}`);
});

let tmp;
before(async () => { tmp = await scratchEnv('silinx-vars-py-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#7070 the MCP\'s simulate of an ESP32\'s single device project: its globals in the VCD', { timeout: 120000 }, async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  let id = 0;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal((await call('new_project', { name: 'vp', board: 'esp32-devkitc' })).isError, false);
  const main = (await P.fileTree('vp')).find(f => /\.py$/.test(f));
  await P.writeFile('vp', main, PY(2));
  const r = await call('simulate', { project: 'vp', time_ns: 2.1e6 });
  assert.equal(r.isError, false, r.content[0].text);
  assert.deepEqual(r.structuredContent.warnings, []);
  const sigs = readVcd(fs.readFileSync(path.join(P.projectDir('vp'), r.structuredContent.vcd), 'utf8')).signals;
  const node = main.split('/')[0];
  assert.deepEqual([...sigs.keys()].filter(k => k.includes('.vars.')), [`vp.${node}.vars.count`, `vp.${node}.vars.busy`]);
});
