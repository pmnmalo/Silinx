// A Pico's CircuitPython debugger (#6722, after the MicroPython one, #6649: core/micropython-debug.js,
// core/system-sim-rp2040.js): CircuitPython has neither sys.settrace, uctypes nor micropython.stack_use(), so its code.py
// runs with its line hooks and a first line of its own (the hook's module of its drive imported, its globals given it),
// its depth its node's stack pointer's, written as each hook begins, its flag's address read from its bytearray's object
// (id()). Its program stopped at a breakpoint; Step Into, Step Over, Step Out, Run to Cursor, Continue, Pause; its call
// stack and globals; the stops cost it no time (its LED's edges); a traceback's line its source's; its console without
// the hook's record; the MCP's simulate on a CircuitPython project.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pyDebugSetup, stopRecord, PyLineDebug, AT, CP_MODULE, CP_PRELUDE, cpData, cpTraceback } from '../core/micropython-debug.js';
import { prepareSystem } from '../core/system-run.js';
import { stackText } from '../core/system-debug.js';
import { engineOf } from '../core/system-contract.js';
import { systemWaves, recordNodes } from '../core/system-waves.js';
import { loadRp2040 } from '../core/system-sim-rp2040.js';
import { scratchEnv } from './server-helpers.js';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
before(async () => { await import('../server/rp2040-firmware.js'); await loadRp2040(['circuitpython']); });

test('#6722 CircuitPython\'s hook: its module (no uctypes, no stack_use), its prelude line, its object\'s address, its depth, its tracebacks', () => {
  const m = pyDebugSetup([3], { circuitpython: true });
  assert.doesNotMatch(m, /uctypes|micropython/);
  assert.match(m, /^_g = \[\{\}\]$/m);
  assert.match(m, /^ {4}su = _df\[7\] \| \(_df\[8\] << 8\) \| \(_df\[9\] << 16\)$/m);
  assert.match(m, /^ {4}for k, v in _g\[0\]\.items\(\):$/m);
  assert.match(m, /^print\("\\x1f#" \+ str\(id\(_df\)\)\)$/m);
  assert.equal(CP_MODULE, '_silinx_debug.py');
  assert.deepEqual(stopRecord('#536953408'), { id: 536953408 });
  // (its RAM: the bytearray's object at 16, its items' pointer its fourth word, 0x20000040)
  const ram = new Uint8Array(128), base = 0x20000000;
  ram.set([0x40, 0, 0, 0x20], 16 + 12);
  const read = (a, n) => ram.slice(a - base, a - base + n), writes = [];
  assert.equal(cpData(read, base + 16), 0x20000040);
  const d = new PyLineDebug({ path: 'pico/code.py', text: 'x = 1\nprint(x)\n', breaks: [2], circuitpython: true, read, write: (a, b) => { writes.push([a - base, ...b]); ram.set(b, a - base); } });
  assert.equal(d.code, `${CP_PRELUDE}\n_d(1, "<module>");x = 1\n_d(2, "<module>");print(x)\n`);
  assert.equal(d.setup, m.replace('set((3,))', 'set((2,))'));
  d.record(`#${base + 16}`);
  assert.equal(d.addr, 0x20000040);
  d.begun(0x12345);
  assert.deepEqual(writes, [[0x40 + AT.depth, 0x45, 0x23, 0x01]]);
  // (a MicroPython one writes none: its depth its own)
  const w = [];
  new PyLineDebug({ path: 'pico/main.py', text: 'x = 1\n', read, write: (a, b) => w.push(b) }).begun(5);
  assert.deepEqual(w, []);
  assert.deepEqual(cpTraceback(['Traceback (most recent call last):', '  File "code.py", line 4, in <module>', '  File "lib/a.py", line 9, in f', 'ValueError: x']),
    ['Traceback (most recent call last):', '  File "code.py", line 3, in <module>', '  File "lib/a.py", line 9, in f', 'ValueError: x']);
});

const PY = ['import board', 'import digitalio', 'import time', 'led = digitalio.DigitalInOut(board.LED)', 'led.direction = digitalio.Direction.OUTPUT', 'count = 0',   // 1-6
  'def bump(n):', '    global count', '    count += n', '    return count',                                                                                     // 7-10
  'def tick():', '    led.value = True', '    bump(2)', '    led.value = False',                                                                              // 11-14
  'while True:', '    tick()', '    time.sleep(0.001)', ''].join('\n');                                                                                        // 15-17
const FILE = 'pico/code.py';
const SYS = { format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'pico', kind: 'mcu', board: 'pico', lang: 'micropython', runtime: 'circuitpython', firmware: FILE, interfaces: [] }], links: [] };
async function sim(lines, { debug = false, py = PY } = {}) {
  const r = await prepareSystem(SYS, { firmware: async () => py, debug, breakpoints: lines.map(line => ({ file: FILE, line })) });
  assert.ok(!r.error, r.error);
  recordNodes(r.sim, SYS);
  return r;
}
const state = r => engineOf(r.sim.nodes.get('pico')).debugState();
const at = r => [r.sim.stopped?.line, stackText(state(r).stack)];
const on = (r, o) => { assert.equal(r.sim.resume(o), null); r.sim.run(r.sim.now + 50e9); return at(r); };
const said = r => String.fromCharCode(...engineOf(r.sim.nodes.get('pico')).received.map(b => b.byte));

test('#6722 a CircuitPython program stopped at its breakpoint; Into, Over, Out, Run to Cursor, Continue; its call stack and globals', { timeout: 120000 }, async () => {
  const r = await sim([16]);
  const a = r.sim.run(3000e9);
  assert.deepEqual([a.stopped.node, a.stopped.file, a.stopped.line], ['pico', FILE, 16]);
  assert.deepEqual(at(r), [16, 'code (pico/code.py:16)']);
  assert.deepEqual(state(r).vars, [{ name: 'count', value: '0' }]);
  // (its console as without its hook: no record in it)
  assert.equal(said(r), 'code.py output:\r\n');
  assert.deepEqual(on(r, { mode: 'into' }), [12, 'tick (pico/code.py:12) ← code (pico/code.py:16)']);
  assert.deepEqual(on(r, { mode: 'over' }), [13, 'tick (pico/code.py:13) ← code (pico/code.py:16)']);
  assert.deepEqual(on(r, { mode: 'into' }), [9, 'bump (pico/code.py:9) ← tick (pico/code.py:13) ← code (pico/code.py:16)']);
  assert.deepEqual(on(r, { mode: 'out' }), [14, 'tick (pico/code.py:14) ← code (pico/code.py:16)']);
  assert.deepEqual(state(r).vars, [{ name: 'count', value: '2' }]);
  assert.deepEqual(on(r, { mode: 'out' }), [17, 'code (pico/code.py:17)']);
  assert.deepEqual(on(r, { mode: 'cursor', line: 10 }), [16, 'code (pico/code.py:16)']);
  assert.deepEqual(on(r, { mode: 'cursor', line: 10 }), [10, 'bump (pico/code.py:10) ← tick (pico/code.py:13) ← code (pico/code.py:16)']);
  assert.deepEqual(state(r).vars, [{ name: 'count', value: '4' }]);
  assert.deepEqual(on(r, { mode: 'continue' }), [16, 'code (pico/code.py:16)']);
  assert.deepEqual(r.sim.messages('error'), []);
  assert.deepEqual(r.sim.messages('warning'), []);
});

test('#6722 Pause stops it before its next line; the stops cost it no time (its LED\'s edges)', { timeout: 240000 }, async () => {
  const p = await sim([], { debug: true });
  p.sim.run(3000e9);
  assert.equal(p.sim.pause(), 'pico');
  const s = p.sim.run(p.sim.now + 50e9);
  assert.ok(s.stopped && [9, 10, 12, 13, 14, 16, 17].includes(s.stopped.line), JSON.stringify(s.stopped));
  assert.deepEqual(p.sim.messages('warning'), []);
  const edges = (r, until) => systemWaves(r.sim).design.signals.find(g => g.name === 'GP25').wave.t.filter(t => t < until);
  const go = async pick => { const r = await sim([12, 14]); let n = 0; for (let x = r.sim.run(3000e9); x.stopped && n < 16; x = r.sim.run(3000e9)) { r.sim.resume({ mode: pick(n) }); n++; } assert.equal(n, 16); return r; };
  const a = await go(() => 'continue'), b = await go(n => ['over', 'into', 'continue', 'over'][n % 4]);
  const last = Math.min(a.sim.stopped.t, b.sim.stopped.t);
  assert.ok(edges(a, last).length >= 6, String(edges(a, last)));
  assert.deepEqual(edges(b, last), edges(a, last));
});

test('#6722 a hooked code.py\'s traceback says its own line', { timeout: 120000 }, async () => {
  const r = await sim([2], { py: 'x = 1\nprint("x", x)\ny = [1][x]\n' });
  r.sim.run(3000e9);
  assert.equal(r.sim.stopped?.line, 2);
  r.sim.resume({ mode: 'continue' });
  r.sim.run(r.sim.now + 300e9);
  assert.deepEqual(r.sim.messages('error'), ['pico: its program: Traceback (most recent call last): | File "code.py", line 3, in <module> | IndexError: index out of range']);
  assert.ok(said(r).startsWith('code.py output:\r\nx 1\r\n') && !/[\x1d\x1e\x1f]/.test(said(r)), JSON.stringify(said(r)));
});

let tmp;
before(async () => { tmp = await scratchEnv('silinx-debug-cp-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#6722 the MCP\'s simulate: a CircuitPython Pico\'s steps after its breakpoint, each stop\'s call stack, its globals', { timeout: 240000 }, async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  let id = 0;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal((await call('new_project', { name: 'cp', board: 'pico', runtime: 'circuitpython' })).isError, false);
  const main = (await P.fileTree('cp')).find(f => /code\.py$/.test(f));
  await P.writeFile('cp', main, PY);
  assert.equal((await call('set_process_properties', { project: 'cp', simulation: { breakpoints: [{ file: main, line: 13 }] } })).isError, false);
  const r = await call('simulate', { project: 'cp', time_ns: 3.5e9, debug: ['into', 'out'] });
  assert.equal(r.isError, false, r.content[0].text);
  assert.deepEqual(r.content[0].text.split('\n').filter(l => /Call stack/.test(l)).map(l => l.replace(/^Simulate Bench: Call stack: /, '')), [
    `tick (${main}:13) ← code (${main}:16).`, `bump (${main}:9) ← tick (${main}:13) ← code (${main}:16).`, `tick (${main}:14) ← code (${main}:16).`]);
  assert.deepEqual(r.structuredContent.stopped.vars, [{ name: 'count', value: '2' }]);
  assert.deepEqual(r.structuredContent.warnings, []);
  assert.deepEqual(r.structuredContent.errors, []);
});
