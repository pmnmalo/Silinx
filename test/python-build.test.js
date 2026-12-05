// Implement's Build of a Python node (#6542, core/python-build.js): which nodes run Python, the files that go on the
// board (its program and its folder's modules and data, not its drawings nor its build folder), its .py checked by
// MicroPython's own compiler (core/py-check.js: a syntax error as Check Syntax says it, by file and line), its files
// measured against its firmware's file system, the console's lines exactly; no .py; MicroPython not here (warned).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPythonNode, isPythonNode, pythonNodeFiles } from '../core/python-build.js';
import { checkPython } from '../core/py-check.js';

const pico = { id: 'pico', kind: 'mcu', board: 'pico', lang: 'micropython', firmware: 'pico/main.py' };
const TEXTS = {
  'pico/main.py': 'from machine import Pin\nled = Pin(25, Pin.OUT)\nled.toggle()\n',
  'pico/lib/util.py': 'def twice(x):\n    return 2 * x\n',
  'pico/config.json': '{"rate": 2}\n',
};
const FILES = [...Object.keys(TEXTS), 'pico/blink.fsm.json', 'pico/build/x.py', 'other/main.py'];
const read = async f => TEXTS[f];

test('which nodes run Python, and the files that go on the board', () => {
  assert.equal(isPythonNode(pico), true);
  assert.equal(isPythonNode({ id: 'e', kind: 'mcu', board: 'esp32-devkitc' }), true);
  assert.equal(isPythonNode({ id: 'p', kind: 'mcu', board: 'pico', runtime: 'circuitpython' }), true);
  assert.equal(isPythonNode({ id: 'u', kind: 'mcu', board: 'arduino-uno' }), false);
  assert.equal(isPythonNode({ id: 'p', kind: 'mcu', board: 'explorer-1632' }), false);
  assert.equal(isPythonNode({ id: 'f', kind: 'fpga', board: 'basys2' }), false);
  assert.deepEqual(pythonNodeFiles(pico, FILES), ['pico/config.json', 'pico/lib/util.py', 'pico/main.py']);
});

test('a program that compiles: its check, its files measured, no warnings', async () => {
  const r = await buildPythonNode(pico, FILES, read, checkPython);
  assert.equal(r.ok, true);
  const bytes = Object.values(TEXTS).reduce((n, t) => n + t.length, 0);
  assert.deepEqual(r.lines, [
    'System node pico: its MicroPython program (3 file(s) of pico/) for the Raspberry Pi Pico, checked by MicroPython\'s compiler (a Python program is not compiled: the board runs it as it is).',
    'Memory of System node pico (RP2040, Raspberry Pi Pico):',
    `  File system: ${bytes} of 1441792 bytes (0%), 3 file(s) on MicroPython's file system`,
    '  RAM: not known (270336 bytes): its objects live in MicroPython\'s heap at run time',
  ]);
  assert.equal(r.errors, 0);
  assert.equal(r.warnings, 0);
});

test('a syntax error fails the Build, by its file and line', async () => {
  const bad = { ...TEXTS, 'pico/lib/util.py': 'def twice(x)\n    return 2 * x\n' };
  const r = await buildPythonNode(pico, FILES, async f => bad[f], checkPython);
  assert.equal(r.ok, false);
  assert.equal(r.error, 'pico: its program has 1 error(s)');
  assert.equal(r.lines.length, 2);
  assert.match(r.lines[1], /^ERROR: pico\/lib\/util\.py:1:1: SyntaxError: invalid syntax/);
  assert.equal(r.memory, undefined);
});

test('no .py, and MicroPython\'s compiler not here', async () => {
  assert.deepEqual(await buildPythonNode({ ...pico, firmware: null }, ['pico/config.json'], read, checkPython),
    { ok: false, lines: ['ERROR: pico: no .py in its folder pico/ yet'], errors: 1, warnings: 0, error: 'pico: no .py in its folder pico/ yet' });
  const r = await buildPythonNode(pico, ['pico/main.py'], read, async () => null);
  assert.equal(r.ok, true);
  assert.deepEqual(r.lines.slice(1, 2), ['WARNING: pico: MicroPython\'s compiler is not here: pico/main.py was not checked']);
  assert.equal(r.warnings, 1);
});

// #7388 (#7193 step 3): a drawing outside the node's folder its bench part lists: its MicroPython made for its pins, said,
// checked by MicroPython's compiler and measured as one of its files; CircuitPython's not made yet, the Build failed
test('#7388 a drawing the node lists from src/: its MicroPython made, said, checked and measured; CircuitPython\'s refused', async () => {
  const FSM = (await import('node:fs')).readFileSync(new URL('../examples/traffic-fpga/src/traffic.fsm.json', import.meta.url), 'utf8');
  const all = [...FILES, 'src/traffic.fsm.json'];
  const rd = async f => (f === 'src/traffic.fsm.json' ? FSM : TEXTS[f]);
  const r = await buildPythonNode({ ...pico, modules: ['traffic'], interfaces: [] }, all, rd, checkPython);
  assert.equal(r.ok, true, r.lines.join('\n'));
  assert.deepEqual(r.lines.slice(0, 2), [
    'System node pico: its MicroPython program (3 file(s) of pico/) for the Raspberry Pi Pico, checked by MicroPython\'s compiler (a Python program is not compiled: the board runs it as it is).',
    'System node pico: its modules from outside its folder, made for its pins: traffic.py (src/traffic.fsm.json)']);
  assert.match(r.lines.find(l => /File system/.test(l)), /4 file\(s\) on MicroPython's file system$/);
  assert.deepEqual([r.errors, r.warnings], [0, 0]);
  const cp = await buildPythonNode({ ...pico, runtime: 'circuitpython', firmware: 'pico/code.py', modules: ['traffic'] }, [...all, 'pico/code.py'], async f => (f === 'pico/code.py' ? 'print(1)\n' : rd(f)), checkPython);
  assert.deepEqual([cp.ok, cp.error, cp.lines.at(-1)], [false, 'pico: a module it lists is not made (1 error(s))',
    'ERROR: System node pico: src/traffic.fsm.json: a drawing\'s code for CircuitPython is not made yet: only MicroPython\'s is']);
});
