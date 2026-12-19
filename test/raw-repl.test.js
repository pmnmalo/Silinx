// A MicroPython device's program written over its raw REPL (#8945, core/raw-repl.js), against a simulated board
// (core/raw-repl-sim.js): the files written, read back and compared, the folders made, the board soft-reset; the
// errors of a board with no MicroPython, a full flash, a corrupt one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { replUpload, replFiles, pyBytes, parentDirs, execRaw, enterRawRepl, REPL } from '../core/raw-repl.js';
import { MicroPythonBoard, boardTransport, bytesOfLiteral } from '../core/raw-repl-sim.js';
import { simulatedPort } from '../core/stk500-sim.js';
import { serialTransport } from '../core/stk500.js';

const bytes = s => [...Buffer.from(s, 'latin1')];

test('#8945: a Python bytes literal, every byte value, and read back as the board reads it', () => {
  assert.equal(pyBytes(bytes("a'b\\c\n\x00\xff")), "b'a\\'b\\\\c\\x0a\\x00\\xff'");
  const all = Array.from({ length: 256 }, (_, i) => i);
  assert.deepEqual(bytesOfLiteral(pyBytes(all).slice(2, -1)), all);
  assert.deepEqual(parentDirs('main.py'), []);
  assert.deepEqual(parentDirs('lib/a/b.py'), ['lib', 'lib/a']);
});

test('#8945: the files a Program writes: its program as main.py, its folder\'s other .py at their places, another main.py skipped', () => {
  assert.deepEqual(replFiles('pico', 'pico/blinky.py', ['pico/blinky.py', 'pico/lib/lcd.py', 'pico/main.py', 'pico/util.py', 'other/x.py']), {
    files: [{ name: 'main.py', path: 'pico/blinky.py' }, { name: 'lib/lcd.py', path: 'pico/lib/lcd.py' }, { name: 'util.py', path: 'pico/util.py' }],
    skipped: ['pico/main.py'],
  });
  assert.deepEqual(replFiles('esp32', 'esp32/main.py', ['esp32/main.py']), { files: [{ name: 'main.py', path: 'esp32/main.py' }], skipped: [] });
});

test('#8945: the program written, read back, its folders made, the board soft-reset to run it', async () => {
  const board = new MicroPythonBoard({ files: { 'main.py': 'old program' } });
  const program = bytes(`from machine import Pin\nimport lcd\nled = Pin(25, Pin.OUT)\n# '\\' quoted\n${'x = 1\n'.repeat(60)}`);
  const said = [];
  const r = await replUpload(boardTransport(board), [{ name: 'main.py', data: program }, { name: 'lib/lcd.py', data: bytes('def init(): pass\n') }], { onFile: f => said.push(f) });
  assert.deepEqual(r.files, [{ name: 'main.py', bytes: program.length }, { name: 'lib/lcd.py', bytes: 17 }]);
  assert.deepEqual(said, r.files);
  assert.deepEqual(board.files['main.py'], program);
  assert.equal(board.text('lib/lcd.py'), 'def init(): pass\n');
  assert.ok(board.dirs.has('lib'));
  // (its program in chunks of 128 bytes, each a command)
  assert.equal(board.codes.filter(c => c.startsWith('w(')).length, Math.ceil(program.length / 128) + 1);
  // (the raw REPL left and the board soft-reset: main.py runs)
  assert.equal(board.mode, 'running');
  assert.equal(board.resets, 1);
});

test('#8990: a file name with a newline, a control character, a quote, letters beyond ASCII: one ASCII literal, the file at its name', async () => {
  const board = new MicroPythonBoard();
  const names = ['a\nb.py', 'tab\there.py', "it's\\x.py", 'ação.py', 'π/𝄞.py'];
  const r = await replUpload(boardTransport(board), names.map(name => ({ name, data: bytes('pass\n') })));
  assert.deepEqual(r.files.map(f => f.name), names);
  for (const name of names) assert.equal(board.text(name), 'pass\n', name);
  assert.ok(board.dirs.has('π'));
  // (each name a literal of printable ASCII: no newline ends the command inside it, no byte beyond 0x7e)
  const opens = board.codes.filter(c => c.startsWith('f=open('));
  assert.deepEqual(opens.map(c => c.split('\n')[0]), [
    "f=open('a\\x0ab.py','wb')", "f=open('tab\\x09here.py','wb')", "f=open('it\\'s\\\\x.py','wb')",
    "f=open('a\\xe7\\xe3o.py','wb')", "f=open('\\u03c0/\\U0001d11e.py','wb')",
  ]);
  assert.ok(board.codes.every(c => [...c].every(ch => ch === '\n' || (ch >= ' ' && ch <= '~'))));
});

test('#8945: over a Web Serial port (the browser\'s transport) on a Pico\'s USB id', async () => {
  const board = new MicroPythonBoard();
  const port = simulatedPort(board, { usbVendorId: 0x2e8a, usbProductId: 0x0005 });
  const t = await serialTransport(port, 115200);
  try { await replUpload(t, [{ name: 'main.py', data: bytes('print("hi")\n') }]); } finally { await t.close(); }
  assert.equal(board.text('main.py'), 'print("hi")\n');
  assert.equal(board.resets, 1);
  assert.deepEqual(port.opens, [{ baudRate: 115200, dataBits: 8, parity: 'none', stopBits: 1 }]);
});

test('#8945: the errors: no MicroPython, a full flash, a file read back different, a command not taken', async () => {
  await assert.rejects(replUpload(boardTransport(new MicroPythonBoard({ faults: { silent: true } })), [{ name: 'main.py', data: [0x31] }]),
    { message: 'its board did not answer as MicroPython\'s raw REPL (no "raw REPL; CTRL-B to exit"): is MicroPython on it?' });
  const full = new MicroPythonBoard({ faults: { full: true }, capacity: 100 });
  await assert.rejects(replUpload(boardTransport(full), [{ name: 'main.py', data: new Array(300).fill(0x31) }]), { message: 'main.py not written: OSError: 28' });
  assert.equal(full.resets, 0);
  await assert.rejects(replUpload(boardTransport(new MicroPythonBoard({ faults: { corrupt: true } })), [{ name: 'main.py', data: bytes('abc') }]),
    { message: 'main.py read back different from what was written (3 bytes for 3): its flash may be full or failing' });
  // (a board in its friendly REPL answering a command: no OK)
  const board = new MicroPythonBoard();
  const t = boardTransport(board);
  await enterRawRepl(t);
  board.mode = 'friendly';
  await assert.rejects(execRaw(t, 'x=1\n'), /^Error: the raw REPL did not take its command \(it said "x="\)$/);
  assert.equal(REPL.BANNER, 'raw REPL; CTRL-B to exit\r\n>');
});
