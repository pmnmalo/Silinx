// A Python program's check (#6479, core/py-check.js): MicroPython's own compiler (its WebAssembly port) compiles it,
// nothing run: every example's program clean; a syntax error by line with MicroPython's message (what the board says),
// and the hint of a student's usual slip; what MicroPython lacks (a match statement) refused as on the board.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { checkPython, pythonHint } from '../core/py-check.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const check = async (t) => (await checkPython(t, 'pico/main.py')).map((d) => `${d.severity}:${d.line}:${d.col}: ${d.message}`);

test('every example\'s Python program compiled clean by MicroPython', async () => {
  const found = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith('.py')) found.push(p); } };
  walk(path.join(ROOT, 'examples'));
  assert.ok(found.length >= 10, String(found.length));
  for (const f of found) assert.deepEqual(await checkPython(fs.readFileSync(f, 'utf8'), path.relative(ROOT, f)), [], f);
});

test('a syntax error by line: MicroPython\'s message and the slip\'s hint; an indentation error; what MicroPython lacks', async () => {
  assert.deepEqual(await check('from machine import Pin\nled = Pin(25, Pin.OUT)\nwhile True:\n    led.toggle()\n'), []);
  assert.deepEqual(await check(''), []);
  assert.deepEqual(await check('while True\n    pass\n'), ["error:1:1: SyntaxError: invalid syntax (a ':' missing at the end of the line?)"]);
  assert.deepEqual(await check('if x == 1: # one\n    pass\nelse\n    pass\n'), ["error:3:1: SyntaxError: invalid syntax (a ':' missing at the end of the line?)"]);
  assert.deepEqual(await check('def f():\nreturn 1\n'), ["error:2:1: SyntaxError: invalid syntax (the block after the ':' of the line before not indented?)"]);
  assert.deepEqual(await check('print("a)\n'), ['error:1:1: SyntaxError: invalid syntax (a string not closed?)']);
  assert.deepEqual(await check('x = (1,\n2\ny = 3\n'), ['error:3:1: SyntaxError: invalid syntax (a bracket opened before this line not closed?)']);
  assert.deepEqual(await check('a = 1\n  b = 2\n'), ['error:2:3: IndentationError: unexpected indent']);
  assert.deepEqual(await check('x = 1 +\n'), ['error:1:1: SyntaxError: invalid syntax']);
  assert.deepEqual(await check('match x:\n    case 1:\n        pass\n'), ['error:1:1: SyntaxError: invalid syntax']);
  // (CRLF lines)
  assert.deepEqual(await check('while True\r\n    pass\r\n'), ["error:1:1: SyntaxError: invalid syntax (a ':' missing at the end of the line?)"]);
});

test('pythonHint: none but for invalid syntax; none when the line is not a slip it knows', () => {
  assert.equal(pythonHint('unexpected indent', ['  a'], 1), '');
  assert.equal(pythonHint('invalid syntax', ['x = 1 +'], 1), '');
  assert.equal(pythonHint('invalid syntax', ['for i in range(3)'], 1), 'a \':\' missing at the end of the line?');
  assert.equal(pythonHint('invalid syntax', [], 1), '');
});
