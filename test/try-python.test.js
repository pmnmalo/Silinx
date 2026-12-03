// Try it a MicroPython function (#6603, #6541's phase 3c: core/try-python.js): the functions offered (a file's top-level
// defs, their parameters and defaults over lines), the arguments typed as Python's, the program run (the file's top level
// without its loops, its main and its own functions' bare calls; the call between its markers); on an ESP32 (MicroPython's
// WebAssembly port in a Node Worker), on a Pico (rp2040js on MicroPython's firmware) and on a micro:bit (#6576: the ESP32's
// engine with its microbit module), its node alone: its result, what it printed, the globals and the pins it changed, its
// time, exactly; an exception; one that does not return; the refusals; the MCP's try_routine.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pyFunctions, parsePyArguments, tryProgram, tryPythonFunction, runHere, TRY_PY_MS } from '../core/try-python.js';
import { loadRp2040 } from '../core/system-sim-rp2040.js';
import { scratchEnv } from './server-helpers.js';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
before(async () => { await import('../server/esp32-spawn.js'); await import('../server/rp2040-firmware.js'); await loadRp2040(); });

const PY = (pin) => ['from machine import Pin', 'import time', `led = Pin(${pin}, Pin.OUT)`, 'count = 0', 'names = []',
  'def add(a, b=1):', '    global count', '    count += 1', '    led.value(1)', '    print("adding", a, b)', '    return a + b',
  'def push(x):', '    names.append(x)', '    return len(names)',
  'def boom(x):', '    return 1 / x', 'def forever():', '    while True:', '        pass',
  'def main():', '    while True:', '        led.toggle()', '        time.sleep_ms(100)',
  'main()', ''].join('\n');
const SYS = (id, board, file) => ({ format: 'silinx-system', version: 2, name: 's', nodes: [{ id, kind: 'mcu', board, lang: 'micropython', firmware: file, interfaces: [] }], links: [] });
const tryOn = (id, board, pin) => (fn, args, o = {}) => {
  const file = `${id}/main.py`, sys = SYS(id, board, file);
  return tryPythonFunction({ run: runHere, sys, node: sys.nodes[0], files: { [file]: PY(pin), [`${id}/lib.py`]: 'K = 7\n' }, file, fn, args, ...o });
};

test('#6603 the functions offered: the top-level defs, their parameters and defaults over lines; _private left out', () => {
  const text = 'import x\ndef f(a, b=2, *rest):\n    pass\nasync def g(\n    p: int = 3,\n    q=(1, 2)):\n    pass\ndef _hid():\n    pass\nclass C:\n    def m(self):\n        pass\n';
  assert.deepEqual(pyFunctions(text).map(f => [f.name, f.line, f.params.map(p => [p.name, p.default])]),
    [['f', 2, [['a', null], ['b', '2'], ['*rest', null]]], ['g', 4, [['p', '3'], ['q', '(1, 2)']]]]);
  assert.deepEqual(parsePyArguments('3, [1, 2], "a, b", {"k": (1, 2)}'), { args: ['3', '[1, 2]', '"a, b"', '{"k": (1, 2)}'] });
  assert.deepEqual(parsePyArguments(''), { args: [] });
  assert.deepEqual(parsePyArguments('1,, 2'), { error: '1,, 2: an empty argument (the arguments are Python\'s, separated by commas)' });
  assert.deepEqual(parsePyArguments('[1, 2'), { error: '[1, 2: a bracket or a quote not closed' });
});

test('#6603 its program: the top level without its loops, its main and its own functions\' bare calls; the call between its markers', () => {
  const src = 'import time\nx = [1,\n  2]\nwhile True:\n    pass\ndef f(a):\n    return a\nif __name__ == "__main__":\n    f(1)\nelse:\n    pass\nf(2)\nprint("kept")\n';
  const p = tryProgram(src, pyFunctions(src)[0], ['5']);
  assert.ok(p.startsWith('import time\nx = [1,\n  2]\ndef f(a):\n    return a\nprint("kept")\n\n\n# Silinx\'s Try it: f(5) called'), p);
  assert.match(p, /\n {4}__silinx_r = f\(5\)\n/);
});

test('#6603 on an ESP32: its result, what it printed, the globals and the pins it changed, its time; an exception; one that does not return', { timeout: 120000 }, async () => {
  const esp = tryOn('esp', 'esp32-devkitc', 2);
  const add = await esp('add', ['200', '100']);
  assert.deepEqual(add.lines, ['add(200, 100) returned 300 after 7 µs.', 'Printed: adding 200 100', 'Globals changed: count 0 → 1.', 'Pins changed: GPIO2 z → 1.']);
  assert.deepEqual([add.returned, add.result, add.us, add.pins], [true, '300', 7, [{ pin: 'GPIO2', before: null, after: 1 }]]);
  // (a string's repr; a list changed)
  assert.deepEqual((await esp('add', ['"a"', '"b"'])).lines[0], 'add("a", "b") returned \'ab\' after 7 µs.');
  assert.deepEqual((await esp('push', ['3'])).lines.slice(0, 2), ['push(3) returned 1 after 5 µs.', 'Globals changed: names [] → [3].']);
  assert.deepEqual((await esp('boom', ['0'])).lines, ['boom(0) raised after 5 µs: ZeroDivisionError: divide by zero', 'Globals changed: none.', 'Pins changed: none.']);
  const f = await esp('forever', [], { ms: 5 });
  assert.deepEqual([f.returned, f.lines], [false, ['forever() did not return within 5 ms: stopped.']]);
  assert.equal(TRY_PY_MS, 50);
});

test('#6603 on a Pico: its MicroPython\'s; the same lines, its time rp2040js\'s; the same run twice the same', { timeout: 120000 }, async () => {
  const pico = tryOn('pico', 'pico', 25);
  const add = await pico('add', ['200', '100']);
  assert.deepEqual(add.lines.slice(1), ['Printed: adding 200 100', 'Globals changed: count 0 → 1.', 'Pins changed: GP25 0 → 1.']);
  assert.match(add.lines[0], /^add\(200, 100\) returned 300 after \d+ µs\.$/);
  assert.deepEqual((await pico('add', ['200', '100'])).lines, add.lines);
  assert.match((await pico('boom', ['0'])).lines[0], /^boom\(0\) raised after \d+ µs: ZeroDivisionError: divide by zero$/);
  assert.deepEqual((await pico('forever', [], { ms: 5 })).lines, ['forever() did not return within 5 ms: stopped.']);
});

// a micro:bit's (#6576): its own microbit module, its display's LEDs among its pins
const MB = ['from microbit import *', 'count = 0', 'def add(a, b=1):', '    global count', '    count += 1', '    pin0.write_digital(1)',
  '    display.set_pixel(1, 2, 9)', '    print("adding", a, b)', '    return a + b', 'def boom(x):', '    return 1 / x', 'while True:', '    sleep(100)', ''].join('\n');

test('#6576 on a micro:bit: its microbit module, its result, what it printed, the globals, its pins and its display\'s LEDs changed; an exception', { timeout: 120000 }, async () => {
  const file = 'mb/main.py', sys = SYS('mb', 'microbit-v2', file);
  const mb = (fn, args) => tryPythonFunction({ run: runHere, sys, node: sys.nodes[0], files: { [file]: MB }, file, fn, args });
  const add = await mb('add', ['2', '3']);
  assert.deepEqual(add.lines, ['add(2, 3) returned 5 after 8 µs.', 'Printed: adding 2 3', 'Globals changed: count 0 → 1.', 'Pins changed: P0 z → 1, LED12 0 → 1.']);
  assert.deepEqual([add.returned, add.result, add.pins], [true, '5', [{ pin: 'P0', before: null, after: 1 }, { pin: 'LED12', before: 0, after: 1 }]]);
  assert.deepEqual((await mb('boom', ['0'])).lines, ['boom(0) raised after 5 µs: ZeroDivisionError: divide by zero', 'Globals changed: none.', 'Pins changed: none.']);
});

test('#6603 the refusals: no such function, the arguments\' count, not a .py, a program stopped before the call', { timeout: 120000 }, async () => {
  const esp = tryOn('esp', 'esp32-devkitc', 2);
  assert.deepEqual(await esp('nope', []), { error: 'no function \'nope\' in esp/main.py (its functions: add, push, boom, forever, main)' });
  assert.deepEqual(await esp('add', []), { error: 'add takes 1 to 2 argument(s) (a, b), not 0' });
  assert.deepEqual(await esp('boom', ['1', '2']), { error: 'boom takes 1 argument(s) (x), not 2' });
  const sys = SYS('esp', 'esp32-devkitc', 'esp/main.py');
  assert.deepEqual(await tryPythonFunction({ run: runHere, sys, node: sys.nodes[0], files: { 'esp/a.c': '' }, file: 'esp/a.c', fn: 'f', args: [] }), { error: 'esp/a.c: a MicroPython function is tried in a .py' });
  const bad = await tryPythonFunction({ run: runHere, sys, node: sys.nodes[0], files: { 'esp/main.py': 'import nomodule\ndef f():\n    return 1\n' }, file: 'esp/main.py', fn: 'f', args: [] });
  assert.match(bad.error, /^its program stopped before the call: ImportError: no module named 'nomodule'$/);
});

let tmp;
before(async () => { tmp = await scratchEnv('silinx-try-py-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#6603 the MCP\'s try_routine with a MicroPython function and its arguments (Python\'s texts, numbers)', { timeout: 120000 }, async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  let id = 0;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  await call('tool_sets', { enable: ['verify'] });
  assert.equal((await call('new_project', { name: 'tp', board: 'esp32-devkitc' })).isError, false);
  const main = (await P.fileTree('tp')).find(f => /\.py$/.test(f));
  await P.writeFile('tp', main, PY(2));
  const r = await call('try_routine', { project: 'tp', file: main, routine: 'add', arguments: [200, '100'] });
  assert.equal(r.isError, false, r.content[0].text);
  assert.deepEqual(r.content[0].text.split('\n').slice(0, 4), ['add(200, 100) returned 300 after 7 µs.', 'Printed: adding 200 100', 'Globals changed: count 0 → 1.', 'Pins changed: GPIO2 z → 1.']);
  assert.deepEqual([r.structuredContent.result, r.structuredContent.us, r.structuredContent.untrusted.content], ['300', 7, 'what its program printed and its values\' text']);
  const no = await call('try_routine', { project: 'tp', file: main, routine: 'add', arguments: [{}] });
  assert.deepEqual([no.isError, no.content[0].text], [true, 'try_routine: arguments[0]: a number or a string']);
  const ms = await call('try_routine', { project: 'tp', file: main, routine: 'forever', max_ms: 3 });
  assert.equal(ms.content[0].text.split('\n')[0], 'forever() did not return within 3 ms: stopped.');
});
