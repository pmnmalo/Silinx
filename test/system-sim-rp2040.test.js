// A System's RP2040 node (#5494, core/bench-sim-rp2040.js): a Raspberry Pi Pico running MicroPython's own firmware on
// rp2040js, its program a .py typed into its raw REPL. The firmware's files (pinned, core/rp2040-firmware.js) downloaded
// once into a folder the tests share (server/rp2040-firmware.js, SILINX_RP2040_CACHE). A UF2 file read; the node behind
// the contract (its ports at 3.3 V, its fidelity notes); a program's output its REPL's console and its LED; its UART0 to a
// serial terminal both ways at the link's 9600 8N1 (the terminal's bytes the program's, an independent reference); a
// traceback its error; the System's check (a Pico in C refused), the editor's node (MicroPython, its UARTs) and its plan
// (its program run by the REPL, nothing to build).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { RP2040_FILES, wordsBytes } from '../core/rp2040-firmware.js';
import { loadUf2, rp2040Contract, RP2040_FIDELITY, loadRp2040 } from '../core/bench-sim-rp2040.js';
import { contractProblems } from '../core/bench-contract.js';
import { prepareSystem, systemReport } from '../core/bench-run.js';
import { checkSystem } from '../core/bench-check.js';
import { addNode } from '../core/bench-edit.js';
import { newSystem, normalizeSystem } from '../core/bench-doc.js';
import { systemBuildPlan } from '../core/bench-plan.js';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
before(async () => { await import('../server/rp2040-firmware.js'); await loadRp2040(); });

const SYS = (py = 'pico/main.py', baud = 9600) => ({ format: 'silinx-system', version: 2, name: 's', nodes: [
  { id: 'pico', kind: 'mcu', board: 'pico', lang: 'micropython', firmware: py, interfaces: [{ name: 'UART0', kind: 'uart', baud, frame: '8N1' }] },
  { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud, frame: '8N1' }] }],
links: [{ id: 'serial', kind: 'uart', a: 'pico.UART0', b: 'term.serial' }] });
const ECHO = ['from machine import UART, Pin', 'import time', 'u = UART(0, 9600, tx=Pin(0), rx=Pin(1))', 'Pin(25, Pin.OUT).value(1)', 'u.write(b"Hi\\n")', 'print("sent", 6 * 7)',
  'while True:', '    if u.any():', '        c = u.read(1)', '        print("got", c)', '        u.write(c.upper())', '    time.sleep_ms(1)', ''].join('\n');
const run = async (py, ms, type = null) => {
  const r = await prepareSystem(SYS(), { firmware: async () => py });
  assert.ok(!r.error, r.error);
  r.sim.run(ms * 1e9);
  if (type) { r.terminals.get('term').send([...Buffer.from(type)]); r.sim.run(r.sim.now + 60e9); }
  return { r, rep: systemReport(r) };
};

test('#5494 the firmware\'s files pinned; a UF2 file\'s blocks into the flash; the bootrom\'s words as bytes', () => {
  assert.deepEqual(RP2040_FILES.map(f => [f.file, /^[0-9a-f]{64}$/.test(f.sha256), /^https:\/\//.test(f.url)]), [['micropython-rpi-pico-v1.24.1.uf2', true, true], ['circuitpython-rpi-pico-v10.3.2.uf2', true, true], ['rp2040-bootrom-b1.bin', true, true]]);
  assert.deepEqual([...wordsBytes('export const b = new Uint32Array([\n  0x20041f00, 0x000000ef,\n]);')], [0x00, 0x1f, 0x04, 0x20, 0xef, 0, 0, 0]);
  assert.equal(wordsBytes('nothing'), null);
  // (a UF2 block: its magics, its address and size, its data at 32)
  const block = (addr, data) => { const b = new Uint8Array(512), v = new DataView(b.buffer); v.setUint32(0, 0x0a324655, true); v.setUint32(4, 0x9e5d5157, true); v.setUint32(12, addr, true); v.setUint32(16, data.length, true); b.set(data, 32); return b; };
  const uf2 = new Uint8Array(1024);
  uf2.set(block(0x10000100, [1, 2, 3]), 0);
  uf2.set(block(0x20000000, [9]), 512);   // (not the flash's: skipped)
  const flash = new Uint8Array(0x200);
  assert.equal(loadUf2(uf2, flash), 3);
  assert.deepEqual([...flash.subarray(0x100, 0x104)], [1, 2, 3, 0]);
  // (#9288: a block missing: refused, nothing written)
  const numbered = (n, total) => { const b = block(0x10000000 + 256 * n, [7]), v = new DataView(b.buffer); v.setUint32(20, n, true); v.setUint32(24, total, true); return b; };
  const clean = new Uint8Array(0x200);
  assert.throws(() => loadUf2(numbered(0, 2), clean), { message: 'a UF2 file with 1 of its 2 blocks missing (the first, block 1): the file is cut short or damaged' });
  assert.ok(clean.every(b => b === 0));
  assert.equal(loadUf2(numbered(0, 1), clean), 1);
  assert.throws(() => loadUf2(new Uint8Array(512), flash), { message: 'not a UF2 file: no block at 0' });
});

test('#5494 the node behind the contract: its pins at 3.3 V, its fidelity said; its program\'s output its REPL\'s, its LED lit', async () => {
  const node = rp2040Contract({ program: { name: 'pico/main.py', data: 'from machine import Pin\nPin(25, Pin.OUT).value(1)\nprint("hello", 6 * 7)\n' } });
  assert.deepEqual(contractProblems(node), []);
  assert.equal(node.fidelity, RP2040_FIDELITY);
  // (its ADC's voltage pins too, #9268: analog inputs)
  assert.deepEqual([node.ports.length, node.ports[0], node.ports[26].name], [30, { name: 'GP0', dir: 'inout', kind: 'pin', volts: 3.3, width: 1, protocol: null, role: null }, 'GP28']);
  assert.deepEqual(node.ports.slice(27).map(p => [p.name, p.dir, p.kind]), ['~GP26', '~GP27', '~GP28'].map(n => [n, 'in', 'analog']));
  node.run(500e9);
  // (the program ended: its friendly REPL's prompt, for what is typed)
  assert.equal(String.fromCharCode(...node.engine.received.map(b => b.byte)), 'hello 42\r\n>>> ');
  assert.equal(node.value('GP25'), 1);
  // (a line typed to its REPL, evaluated)
  node.engine.send([...Buffer.from('print(6 * 7)\n')]);
  node.run(700e9);
  assert.equal(String.fromCharCode(...node.engine.received.map(b => b.byte)), 'hello 42\r\n>>> print(6 * 7)\r\n42\r\n>>> ');
  assert.equal(node.value('GP2'), 0, 'a pin with its pull-down');
  assert.deepEqual(node.messages(), []);
  // (not a .py: said, the node finished)
  const bad = rp2040Contract({ program: { name: 'pico/main.hex', data: '' } });
  assert.deepEqual(bad.messages(), [{ kind: 'error', time: 0, text: 'its program pico/main.hex is not a .py' }]);
  assert.equal(bad.finished, 'error');
});

test('#9829 regression: Ctrl-D at its REPL (a soft reset) runs its program again, its files there; what was said before kept, _boot.py\'s error not shown', async () => {
  const node = rp2040Contract({ program: { name: 'pico/main.py', data: 'from machine import Pin\nimport util\nled = Pin(25, Pin.OUT)\nled.value(1)\nprint("hello", util.twice(21))\n' }, files: [{ name: 'util.py', data: 'def twice(x):\n    return 2 * x\n' }] });
  const text = () => String.fromCharCode(...node.engine.received.map(b => b.byte));
  node.run(500e9);
  assert.equal(text(), 'hello 42\r\n>>> ');
  node.engine.send([...Buffer.from('led.value(0)\n')]);
  node.run(600e9);
  assert.equal(node.value('GP25'), 0);
  const BEFORE = 'hello 42\r\n>>> led.value(0)\r\n>>> \r\nMPY: soft reboot\r\n';
  node.engine.send([4]);
  node.run(1100e9);
  assert.equal(text(), `${BEFORE}hello 42\r\n>>> `);
  assert.equal(node.value('GP25'), 1, 'its LED lit again');
  // (its REPL goes on; a second reset the same, by machine.soft_reset(), as the bench's terminal can type it)
  node.engine.send([...Buffer.from('print(1 + 1)\n')]);
  node.run(1200e9);
  node.engine.send([...Buffer.from('import machine; machine.soft_reset()\n')]);
  node.run(1700e9);
  assert.equal(text(), `${BEFORE}hello 42\r\n>>> print(1 + 1)\r\n2\r\n>>> import machine; machine.soft_reset()\r\nMPY: soft reboot\r\nhello 42\r\n>>> `);
  assert.deepEqual(node.messages(), []);
});

test('#5494 a Pico and a terminal by UART: the program\'s bytes on the terminal, the terminal\'s typed to the program, its REPL its console', async () => {
  const { rep } = await run(ECHO, 600, 'ab');
  assert.deepEqual(rep.terminals, { 'pico.repl': 'sent 42\r\ngot b\'a\'\r\ngot b\'b\'\r\n', term: 'Hi\nAB' });
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
  const w = t => rep.traffic.find(x => x.wire === t);
  assert.deepEqual(rep.traffic.map(t => [t.wire, t.from, t.to, t.baud, t.frame]), [['serial_pico', 'pico.GP0', 'term.rx', 9600, '8N1'], ['serial_term', 'term.tx', 'pico.GP1', 9600, '8N1']]);
  assert.deepEqual([w('serial_pico').bytes.map(b => b.byte), w('serial_term').bytes.map(b => b.byte)], [[...Buffer.from('Hi\nAB')], [...Buffer.from('ab')]]);
});

test('#5494 a program longer than the USB FIFO (512 bytes): typed as it drains, whole', async () => {
  const long = `${Array.from({ length: 40 }, (_, i) => `x${i} = ${i}  # a comment to make the program long`).join('\n')}\nprint("sum", ${Array.from({ length: 40 }, (_, i) => `x${i}`).join(' + ')})\n`;
  assert.ok(long.length > 2000);
  const { rep } = await run(long, 600);
  assert.deepEqual([rep.terminals['pico.repl'], rep.errors], ['sum 780\r\n>>> ', []]);
});

test('#5494 a traceback: its error, said with the node; the REPL\'s console has it too', async () => {
  const { rep } = await run('print("before")\nx = 1 / 0\n', 500);
  assert.deepEqual(rep.errors, ['pico: its program: Traceback (most recent call last): |   File "<stdin>", line 2, in <module> | ZeroDivisionError: divide by zero']);
  assert.equal(rep.terminals['pico.repl'].split('\r\n').slice(0, 2).join('|'), 'before|Traceback (most recent call last):');
});

test('#5494 the check (a Pico in C with a .py its firmware refused, what to do said, #9231), the editor\'s Pico (MicroPython, its UARTs), its plan (run by its REPL)', () => {
  const said = (s, files) => checkSystem(normalizeSystem(s), { files }).map(d => `${d.severity}: ${d.message}`);
  assert.deepEqual(said({ ...SYS(), nodes: [{ ...SYS().nodes[0], lang: 'c' }, SYS().nodes[1]] }, ['pico/main.py']), ['error: pico: its program is in C, but its firmware pico/main.py is a Python program: clear its Firmware (Implement\'s Build makes its .hex from its C), or set its Base language to MicroPython, in its Properties']);
  assert.deepEqual(said({ ...SYS(), nodes: [{ ...SYS().nodes[0], lang: 'cpp' }, SYS().nodes[1]] }, ['pico/main.py']), ['error: pico: the Raspberry Pi Pico runs MicroPython or C, not C++']);
  assert.deepEqual(said(SYS(), ['pico/main.py']), []);
  assert.deepEqual(said(SYS('pico/main.hex'), ['pico/main.hex']), ['error: pico: its firmware pico/main.hex is not a .py']);
  const a = addNode(newSystem('x'), { kind: 'mcu', board: 'pico', id: 'pico' });
  assert.deepEqual(a.system.nodes[0], { id: 'pico', kind: 'mcu', board: 'pico', firmware: null, lang: 'micropython', interfaces: [{ name: 'UART0', kind: 'uart', baud: 9600, frame: '8N1' }, { name: 'UART1', kind: 'uart', baud: 9600, frame: '8N1' }], x: 0, y: 0 });
  assert.deepEqual(addNode(newSystem('x'), { kind: 'mcu', board: 'pico', lang: 'cpp' }), { error: 'the Raspberry Pi Pico runs MicroPython or C, not C++' });
  assert.equal(addNode(newSystem('x'), { kind: 'mcu', board: 'pico', lang: 'c' }).system.nodes[0].lang, 'c');   // (#9231)
  const plan = systemBuildPlan(SYS(), { files: ['pico/main.py'] });
  assert.deepEqual(plan.nodes.map(e => [e.id, e.programmer, e.state, e.reason]), [['pico', 'repl', 'nothing to build', 'a MicroPython program runs as it is']]);
});

test('#5881 regression: an output pin\'s value() its level, as on the Pico: after toggle() it reads back what it drives; an input still reads its link', async () => {
  const PY = ['from machine import Pin', 'import time', 'led = Pin(25, Pin.OUT)', 'led.value(1)', 'print("read", led.value())',
    'for i in range(3):', '    led.toggle()', '    print("on" if led.value() else "off")', '    time.sleep_ms(1)',
    'led.value(not led.value())', 'print("flip", led.value())', 'b = Pin(1, Pin.IN, Pin.PULL_UP)', 'print("in", b.value())', ''].join('\n');
  const { r, rep } = await run(PY, 300);
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
  assert.equal(rep.terminals['pico.repl'].replace(/^[\s\S]*?read/, 'read'), 'read 1\r\noff\r\non\r\noff\r\nflip 1\r\nin 1\r\n>>> ');
  assert.equal(r.sim.nodes.get('pico').value('GP25'), 1);
});

test('#6259 regression: a program\'s non-ASCII text typed as UTF-8: "Olá" one character of two bytes, its bytes on the link as written', async () => {
  const { rep } = await run('from machine import UART, Pin\nu = UART(0, 9600, tx=Pin(0), rx=Pin(1))\nu.write("Olá\\n")\nprint("Olá", len("Olá"))\n', 600);
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
  assert.deepEqual(rep.traffic.find(x => x.wire === 'serial_pico').bytes.map(b => b.byte), [...Buffer.from('Olá\n')]);
  // (its REPL's console: the same two bytes, len's 3; the report's text shows a byte past ASCII as \xNN)
  assert.equal(rep.terminals['pico.repl'], 'Ol\\xc3\\xa1 3\r\n>>> ');
});

test('#9268 a voltage pin: GP26\'s ADC channel its 12 bits of 3.3 V; null, its pin\'s level\'s again', async () => {
  const node = rp2040Contract({ program: { name: 'pico/main.py', data: 'x = 1\n' } });
  const ch = () => node.engine.mcu.adc.channelValues[0];
  node.run(1e9, [{ pin: '~GP26', t: 0, value: 1.65 }]);
  assert.equal(ch(), 2048);
  node.run(2e9, [{ pin: '~GP26', t: 1e9, value: 5 }]);
  assert.equal(ch(), 4095, 'above 3.3 V: full scale');
  node.run(3e9, [{ pin: 'GP26', t: 2e9, value: 1 }, { pin: '~GP26', t: 2e9, value: null }]);
  assert.equal(ch(), 4095, 'its level, 1');
  node.run(4e9, [{ pin: 'GP26', t: 3e9, value: 0 }]);
  assert.equal(ch(), 0);
});
