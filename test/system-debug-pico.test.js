// A Pico's MicroPython debugger (#6649, #6541's phase 4: core/micropython-debug.js, core/bench-sim-rp2040.js): its
// firmware has no sys.settrace, so its program runs with a hook on each line, on that line (its numbers, its tracebacks
// the same); its program stopped at a breakpoint on its line, before it runs; Step Into a function, Step Over, Step Out,
// Run to Cursor, Continue, Pause; at each stop its call stack (its functions, its top level its file's name) and its
// globals as Python prints them; a stop and the hooks cost the Pico no time but a few µs (a run with more stops its LED's
// edges as far apart, within 5 µs); a run with no breakpoint is not hooked (its times as before); the
// MCP's simulate (its steps; its pause on a program with no breakpoint).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pyHooks, hookedLine, pyDebugSetup, stopRecord, PyLineDebug, AT, FLAG } from '../core/micropython-debug.js';
import { prepareSystem } from '../core/bench-run.js';
import { stackText } from '../core/bench-debug.js';
import { engineOf } from '../core/bench-contract.js';
import { systemWaves, recordNodes } from '../core/bench-waves.js';
import { loadRp2040 } from '../core/bench-sim-rp2040.js';
import { scratchEnv } from './server-helpers.js';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
before(async () => { await import('../server/rp2040-firmware.js'); await loadRp2040(); });

test('#6649 the hooks: on the line itself (simple statements, if, elif, while, for, with), none where a line cannot take one', () => {
  const src = ['# a comment', 'import time', '@micropython.native', 'def f(a,', '      b):', '    """its doc', '    if x: y"""', '    global g', '    if a:',
    '        return (a +', '                b)', '    elif b:', '        pass', '    else:', '        x = 1 \\', '            + 2', '    for i in range(3):', '        print(i)',
    '    while(a):', '        a -= 1', 'class C:', '    k = 1', '    def m(self):', '        try:', '            return 1', '        except ValueError:',
    '            return "#"', '        finally:', '            pass', 'with open("x") as h:', '    s = \'it\\\'s\'', ''].join('\n');
  const h = pyHooks(src);
  assert.equal(h.code, ['# a comment', '_d(2, "<module>");import time', '@micropython.native', 'def f(a,', '      b):', '    _d(6, "f");"""its doc', '    if x: y"""',
    '    global g', '    if _d(9, "f") or a:', '        _d(10, "f");return (a +', '                b)', '    elif _d(12, "f") or b:', '        _d(13, "f");pass', '    else:',
    '        _d(15, "f");x = 1 \\', '            + 2', '    for i in _d(17, "f") or range(3):', '        _d(18, "f");print(i)', '    while _d(19, "f") or (a):',
    '        _d(20, "f");a -= 1', 'class C:', '    _d(22, "C");k = 1', '    def m(self):', '        try:', '            _d(25, "m");return 1', '        except ValueError:',
    '            _d(27, "m");return "#"', '        finally:', '            _d(29, "m");pass', 'with _d(30, "<module>") or open("x") as h:', '    _d(31, "<module>");s = \'it\\\'s\'', ''].join('\n'));
  assert.deepEqual(h.lines, [2, 6, 9, 10, 12, 13, 15, 17, 18, 19, 20, 22, 25, 27, 29, 30, 31]);
  assert.equal(h.scopes.get(25), 'm');
  // (a breakpoint on a line with none: the next one's; past the last: none)
  assert.deepEqual([hookedLine(h.lines, 4), hookedLine(h.lines, 9), hookedLine(h.lines, 14), hookedLine(h.lines, 32)], [6, 9, 15, null]);
  assert.deepEqual(pyHooks('').lines, []);
  // (`while True:` none, as settrace's: compiled with no test)
  assert.equal(pyHooks('while True:\n    x = 1\nwhile (1):  # ever\n    pass\nwhile n:\n    pass\n').code, 'while True:\n    _d(2, "<module>");x = 1\nwhile (1):  # ever\n    _d(4, "<module>");pass\nwhile _d(5, "<module>") or n:\n    _d(6, "<module>");pass\n');
  // (its setup: its breakpoints, its buffer; a stop's record and its flag's address read back)
  assert.match(pyDebugSetup([7]), /^_db = set\(\(7,\)\)$/m);
  assert.match(pyDebugSetup([]), /^_db = set\(\(\)\)$/m);
  assert.match(pyDebugSetup([7, 9]), /^_df = bytearray\(1034\)$/m);
  assert.deepEqual(stopRecord('@536909280\r'), { addr: 536909280 });
  assert.deepEqual(stopRecord('bump:7\x1etick:11\x1e<module>:14\x1dcount=2\x1ename=\'a=b\''), { stack: [{ name: 'bump', line: 7 }, { name: 'tick', line: 11 }, { name: '<module>', line: 14 }], vars: [{ name: 'count', value: '2' }, { name: 'name', value: '\'a=b\'' }] });
  assert.deepEqual(stopRecord('<module>:3\x1d'), { stack: [{ name: '<module>', line: 3 }], vars: [] });
});

test('#6649 its node\'s side: Pause asked before its address is known, then written; a step written; a stop read from its RAM', () => {
  const ram = new Uint8Array(64), writes = [];
  const d = new PyLineDebug({ path: 'pico/main.py', text: 'x = 1\nif x:\n    y = 2\n', breaks: [1, 3, 9], read: (a, n) => ram.slice(a, a + n), write: (a, b) => { writes.push([a, ...b]); ram.set(b, a); } });
  assert.deepEqual([d.breaks, d.lines], [[1, 3], [1, 2, 3]]);
  assert.equal(d.debugging(), true);
  d.pause();
  assert.deepEqual(writes, []);
  d.record('@8');
  assert.deepEqual(writes, [[8 + AT.flag, FLAG.pause]]);
  assert.equal(d.check(5), false);
  const rec = new TextEncoder().encode('<module>:3\x1dx=1');
  ram.set([FLAG.halted], 8); ram.set([rec.length, 0], 8 + AT.length); ram.set(rec, 8 + AT.record);
  assert.equal(d.check(5e6), true);
  assert.equal(d.check(6e6), false, 'taken once');
  assert.deepEqual(d.takeBreak(), { pc: 0, t: 5e6, file: 'pico/main.py', line: 3 });
  assert.deepEqual(d.debugState(), { stack: [{ routine: 'main', file: 'pico/main.py', line: 3, pc: 0 }], memory: [], vars: [{ name: 'x', value: '1' }] });
  // (Run to Cursor past its last statement: refused, still stopped; to a line with none: the next one's)
  assert.deepEqual(d.resume({ mode: 'cursor', line: 4 }), { error: 'pico/main.py: no statement at line 4 or after it' });
  assert.equal(d.halted, true);
  assert.throws(() => d.resume({ mode: 'back' }), /no step 'back'/);
  writes.length = 0;
  assert.equal(d.resume({ mode: 'cursor', line: 2 }), null);
  assert.deepEqual(writes, [[8 + AT.mode, 4, 2, 0], [8 + AT.flag, FLAG.run]]);
  assert.deepEqual(d.debugState(), { stack: [], memory: [], vars: [] });
});

const PY = ['from machine import Pin', 'import time', 'led = Pin(25, Pin.OUT)', 'count = 0',   // 1-4
  'def bump(n):', '    global count', '    count += n', '    return count',                    // 5-8
  'def tick():', '    led.value(1)', '    bump(2)', '    led.value(0)',                          // 9-12
  'while True:', '    tick()', '    time.sleep_ms(1)', ''].join('\n');                           // 13-15
const FILE = 'pico/main.py';
const SYS = { format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'pico', kind: 'mcu', board: 'pico', lang: 'micropython', firmware: FILE, interfaces: [] }], links: [] };
async function sim(lines, { debug = false, py = PY } = {}) {
  const r = await prepareSystem(SYS, { firmware: async () => py, debug, breakpoints: lines.map(line => ({ file: FILE, line })) });
  assert.ok(!r.error, r.error);
  recordNodes(r.sim, SYS);
  return r;
}
const state = r => engineOf(r.sim.nodes.get('pico')).debugState();
const at = r => [r.sim.stopped?.line, stackText(state(r).stack)];
const on = (r, o) => { assert.equal(r.sim.resume(o), null); r.sim.run(r.sim.now + 50e9); return at(r); };
const edges = (r, until) => systemWaves(r.sim).design.signals.find(g => g.name === 'GP25').wave.t.filter(t => t < until);

test('#6649 a Pico\'s program stopped at its breakpoint; Into, Over, Out, Run to Cursor, Continue; its call stack and globals', { timeout: 120000 }, async () => {
  const r = await sim([14]);
  const a = r.sim.run(300e9);
  assert.deepEqual([a.stopped.node, a.stopped.file, a.stopped.line], ['pico', FILE, 14]);
  assert.deepEqual(at(r), [14, 'main (pico/main.py:14)']);
  assert.deepEqual(state(r).vars, [{ name: 'count', value: '0' }]);
  assert.deepEqual(on(r, { mode: 'into' }), [10, 'tick (pico/main.py:10) ← main (pico/main.py:14)']);
  assert.deepEqual(on(r, { mode: 'over' }), [11, 'tick (pico/main.py:11) ← main (pico/main.py:14)']);
  // (its `global` line no stop, as settrace's none)
  assert.deepEqual(on(r, { mode: 'into' }), [7, 'bump (pico/main.py:7) ← tick (pico/main.py:11) ← main (pico/main.py:14)']);
  assert.deepEqual(on(r, { mode: 'out' }), [12, 'tick (pico/main.py:12) ← main (pico/main.py:14)']);
  assert.deepEqual(state(r).vars, [{ name: 'count', value: '2' }]);
  assert.deepEqual(on(r, { mode: 'out' }), [15, 'main (pico/main.py:15)']);
  // (Run to Cursor: its breakpoint at 14 on the way first, then on to the cursor's line)
  assert.deepEqual(on(r, { mode: 'cursor', line: 8 }), [14, 'main (pico/main.py:14)']);
  assert.deepEqual(on(r, { mode: 'cursor', line: 8 }), [8, 'bump (pico/main.py:8) ← tick (pico/main.py:11) ← main (pico/main.py:14)']);
  assert.deepEqual(state(r).vars, [{ name: 'count', value: '4' }]);
  assert.deepEqual(r.sim.resume({ mode: 'cursor', line: 16 }), { error: 'pico/main.py: no statement at line 16 or after it' });
  assert.deepEqual(on(r, { mode: 'continue' }), [14, 'main (pico/main.py:14)']);
  assert.deepEqual(r.sim.messages('error'), []);
  assert.deepEqual(r.sim.messages('warning'), []);
});

test('#6649 Pause stops it before its next line; the stops and the hooks cost it at most a few µs (its LED\'s edges); no breakpoint, no hook', { timeout: 180000 }, async () => {
  const p = await sim([], { debug: true });
  p.sim.run(150e9);
  assert.equal(p.sim.pause(), 'pico');
  const s = p.sim.run(p.sim.now + 50e9);
  assert.ok(s.stopped && [7, 8, 10, 11, 12, 14, 15].includes(s.stopped.line), JSON.stringify(s.stopped));
  assert.deepEqual(p.sim.messages('warning'), []);
  // (stopped at 10 and 12 each time round, and continued; or stepped on from there: the same edges)
  const go = async pick => { const r = await sim([10, 12]); let n = 0; for (let x = r.sim.run(300e9); x.stopped && n < 24; x = r.sim.run(300e9)) { r.sim.resume({ mode: pick(n) }); n++; } assert.equal(n, 24); return r; };
  const a = await go(() => 'continue'), b = await go(n => ['over', 'into', 'continue', 'over'][n % 4]);
  const last = Math.min(a.sim.stopped.t, b.sim.stopped.t);
  assert.ok(edges(a, last).length >= 10, String(edges(a, last)));
  // (its hooks' clock still, but MicroPython's own lookups of the program's names after a stop: in 1.29 a stop may
  // make the next one longer, 151 cycles, 1.2 µs, #11271; so each time between edges within 5 µs, not the edges the same)
  const gaps = r => { const e = edges(r, last); return e.slice(1).map((t, i) => t - e[i]); };
  const ga = gaps(a), gb = gaps(b);
  assert.ok(Math.abs(ga.length - gb.length) <= 1, `${ga.length} ${gb.length}`);
  for (let i = 0; i < Math.min(ga.length, gb.length); i++) assert.ok(Math.abs(ga[i] - gb[i]) < 5e6, `between edges ${i} and ${i + 1}: ${ga[i]} ${gb[i]}`);
  // (its LED on for the lines between its edges, each line's hook some µs; a stop in them none: the same as with none,
  // within the same 5 µs: those lookups, and a few cycles of a wait's end, rp2040js's rounded to the scheduler's windows)
  const free = await sim([1]);
  for (let x = free.sim.run(300e9); x.stopped; x = free.sim.run(free.sim.now + 1e9)) free.sim.resume({ mode: 'continue' });
  free.sim.run(last + 1e9);
  const lit = r => { const e = edges(r, last); return e.slice(1, 3)[1] - e.slice(1, 3)[0]; };
  assert.ok(Math.abs(lit(free) - lit(a)) < 5e6, `${lit(free)} ${lit(a)}`);
  // (a run with no breakpoint nor Pause asked: its program as it is, no hook)
  const plain = await sim([]);
  assert.equal(engineOf(plain.sim.nodes.get('pico')).dbg, null);
  assert.equal(engineOf(plain.sim.nodes.get('pico')).debuggable(), false);
  plain.sim.run(60e9);
  assert.equal(plain.sim.pause(), null);
  assert.ok(lit(plain) < lit(a), `${lit(plain)} ${lit(a)}`);
});

test('#6649 a hooked program\'s traceback says its own line; its output its console\'s, no record in it', { timeout: 120000 }, async () => {
  const r = await sim([2], { py: 'x = 1\nprint("x", x)\ny = [1][x]\n' });
  r.sim.run(300e9);
  assert.equal(r.sim.stopped?.line, 2);
  r.sim.resume({ mode: 'continue' });
  r.sim.run(r.sim.now + 300e9);
  assert.deepEqual(r.sim.messages('error'), ['pico: its program: Traceback (most recent call last): |   File "<stdin>", line 3, in <module> | IndexError: list index out of range']);
  const said = String.fromCharCode(...engineOf(r.sim.nodes.get('pico')).received.map(b => b.byte));
  assert.ok(said.startsWith('x 1\r\n') && !/[\x1d\x1e\x1f]/.test(said), JSON.stringify(said));
});

let tmp;
before(async () => { tmp = await scratchEnv('silinx-debug-pico-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#6649 the MCP\'s simulate: a Pico\'s steps after its breakpoint, each stop\'s call stack, its globals; its pause with none', { timeout: 180000 }, async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  let id = 0;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal((await call('new_project', { name: 'pp', board: 'pico' })).isError, false);
  const main = (await P.fileTree('pp')).find(f => /\.py$/.test(f));
  await P.writeFile('pp', main, PY);
  const n = main.replace(/\.py$/, '').split('/').pop();
  // (Pause with no breakpoint: its program hooked for it, stopped on one of its lines)
  const p = await call('simulate', { project: 'pp', time_ns: 2e8, pause: true });
  assert.equal(p.isError, false, p.content[0].text);
  assert.ok([7, 8, 10, 11, 12, 14, 15].includes(p.structuredContent.stopped.line), JSON.stringify(p.structuredContent.stopped));
  assert.deepEqual(p.structuredContent.warnings, []);
  assert.equal((await call('set_process_properties', { project: 'pp', simulation: { breakpoints: [{ file: main, line: 11 }] } })).isError, false);
  const r = await call('simulate', { project: 'pp', time_ns: 2e8, debug: ['into', 'out'] });
  assert.equal(r.isError, false, r.content[0].text);
  assert.deepEqual(r.content[0].text.split('\n').filter(l => /Call stack/.test(l)).map(l => l.replace(/^Simulate Bench: Call stack: /, '')), [
    `tick (${main}:11) ← ${n} (${main}:14).`, `bump (${main}:7) ← tick (${main}:11) ← ${n} (${main}:14).`, `tick (${main}:12) ← ${n} (${main}:14).`]);
  assert.deepEqual(r.structuredContent.stopped.vars, [{ name: 'count', value: '2' }]);
  assert.deepEqual(r.structuredContent.warnings, []);
  assert.deepEqual(r.structuredContent.errors, []);
});

test('#8627 Pause on a program that waits between its lines: its window long enough to reach its next line, the MCP\'s and Try it\'s', { timeout: 180000 }, async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  let id = 0;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal((await call('new_project', { name: 'pw', board: 'pico' })).isError, false);
  const main = (await P.fileTree('pw')).find(f => /\.py$/.test(f));
  // (20 ms asleep each time round: Pause at 200 ms lands in a wait, its next line some ms on, past the old 1 ms window)
  await P.writeFile('pw', main, ['import time', 'n = 0', 'while True:', '    n += 1', '    time.sleep_ms(20)', ''].join('\n'));
  const p = await call('simulate', { project: 'pw', time_ns: 2e8, pause: true });
  assert.equal(p.isError, false, p.content[0].text);
  assert.ok([3, 4, 5].includes(p.structuredContent.stopped?.line), JSON.stringify(p.structuredContent.stopped));
  assert.deepEqual(p.structuredContent.warnings, []);
  assert.deepEqual(p.structuredContent.errors, []);
});
