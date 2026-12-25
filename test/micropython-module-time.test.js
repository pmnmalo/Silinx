// A MicroPython device's own modules take their time (#10772, core/esp32-python.js): each line of a .py of its folder 1 µs,
// as its program's, on every behavioural board; a module's `while` loop each check of its condition; the pulse a module
// gives a pin between two transfers wide enough for the FPGA that samples it; a Timer's callback due inside a module; a
// breakpoint the program's alone. The times worked out by hand: a line is charged at its start.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prepareSystem, systemReport, disposeSystem } from '../core/bench-run.js';
import { normalizeSystem } from '../core/bench-doc.js';
import { normalizeRegmap } from '../core/regmap.js';
import { generateRegmap } from '../core/regmap-hdl.js';
import { accessText } from '../core/regmap-decode.js';
import { timeWhileLoops, esp32Prelude } from '../core/esp32-python.js';
import { designOf } from './compiled-diff.js';
import { netlistOf } from '../core/compiled-sim.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

before(async () => { await import('../server/esp32-spawn.js'); });
const runs = [];
after(() => runs.forEach(disposeSystem));
const src = (...l) => `${l.join('\n')}\n`;

// the program `files['n/main.py']` run on a board alone, its folder's other files its modules: its console's lines
async function run(board, files, { ms = 5 } = {}) {
  const r = await prepareSystem({ format: 'silinx-system', version: 2, name: 's', links: [], nodes: [{ id: 'n', kind: 'mcu', board, lang: 'micropython', firmware: 'n/main.py', interfaces: [] }] },
    { firmware: async (p) => files[p], nodeFiles: async () => Object.keys(files) });
  assert.equal(r.error, undefined);
  runs.push(r);
  r.sim.run(ms * 1e9);
  const rep = systemReport(r);
  assert.deepEqual([rep.warnings, rep.errors], [[], []], board);
  return rep.terminals['n.repl'].split('\n').slice(0, -1);
}

test('#10772 a module\'s line takes 1 µs, as the program\'s, on each board: a module beside the program, one of lib/, one in a package', async () => {
  const five = (name) => src(`def ${name}(x):`, '    x += 1', '    x += 1', '    x += 1', '    x += 1', '    return x');
  for (const board of ['esp32-devkitc', 'd1-mini', 'nano-33-ble', 'microbit-v2']) {
    // (each time read at its line's start: the call's five lines and the print's or the reading's own)
    assert.deepEqual(await run(board, { 'n/main.py': src('import time, one, two', 'from pkg.three import three', 't = [time.ticks_us()]', 'one.one(0)', 't.append(time.ticks_us())', 'two.two(0)', 't.append(time.ticks_us())', 'three(0)',
      't.append(time.ticks_us())', 'print([b - a for a, b in zip(t, t[1:])])'), 'n/one.py': five('one'), 'n/lib/two.py': five('two'), 'n/pkg/three.py': five('three') }), ['[7, 7, 7]'], board);
  }
});

test('#10772 a module\'s while loop: each check of its condition takes its time, so a wait on the time or on a Timer\'s callback ends', async () => {
  // (as the program's own loop, #5751: it ends once the time is reached, the print 2 µs later, the last check's line and its own)
  assert.deepEqual(await run('esp32-devkitc', { 'n/main.py': src('import time, w', 't = time.ticks_us()', 'w.until(t + 900)', 'print(time.ticks_us() - t)'),
    'n/w.py': src('import time', 'def until(t):', '    while time.ticks_us() < t:', '        pass') }), ['902']);
  // (a loop of the program whose line's number is a module's too: each its own, the count as the lines are)
  assert.deepEqual(await run('esp32-devkitc', { 'n/main.py': src('import time', 'from w import f', 't = time.ticks_us()', 'k = 0', 'while k < 3: k = f(k)', 'print(time.ticks_us() - t)'),
    'n/w.py': src('def f(k):', '', '', '', '    return k + 1') }), ['9']);
  // (the callback runs at its time, 1 ms, while the module waits)
  assert.deepEqual(await run('esp32-devkitc', { 'n/main.py': src('from machine import Timer', 'import time, w', 't = time.ticks_us()', 'Timer(0, mode=Timer.ONE_SHOT, period=1, callback=lambda x: w.done.append(time.ticks_us() - t))', 'w.wait()',
    'print(w.done)'), 'n/w.py': src('done = []', 'def wait():', '    while not done:', '        pass') }), ['[1002]']);
});

const MAP = normalizeRegmap({ name: 'regs', bus: 'spi', registers: [{ name: 'a', addr: 0, width: 8, access: 'ro' }, { name: 'b', addr: 1, width: 8, access: 'ro' }] });
test('#10772 regression: two reads of a student\'s SPI module in one line of the program: SS seen high between them by the FPGA, each register\'s value', async () => {
  const g = generateRegmap(MAP, { lang: 'vhdl' });
  const net = await netlistOf(designOf([{ path: g.file, lang: 'vhdl', role: 'design', text: g.code }], 'regs'), { run: yosysNode });
  const port = (name, dir, width = 1) => ({ name, dir, width });
  for (const [board, name, pin] of [['esp32-devkitc', 'SPI1', 15], ['nano-33-ble', 'SPI0', 34]]) {
    const files = { 'n/main.py': src('from machine import Pin, SPI', 'import drv', `drv.spi, drv.ss = SPI(${name.slice(3)}, baudrate=125000), Pin(${pin}, Pin.OUT, value=1)`, 'print(drv.read(0), drv.read(1))'),
      'n/drv.py': src('def read(addr):', '    ss.value(0)', '    spi.write(bytes([0x80 | addr]))', '    x = spi.read(1)[0]', '    ss.value(1)', '    return x') };
    const sys = normalizeSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [
      { id: 'fpga', kind: 'fpga', module: 'regs', board: 'basys2', variant: '250', pins: { clk: 'B8', sck: 'B2', mosi: 'A3', miso: 'J3', ss: 'B5' }, interfaces: [{ name: 'bus', kind: 'spi', sck: 'sck', mosi: 'mosi', miso: 'miso', ss: 'ss', hz: 125000 }] },
      { id: 'n', kind: 'mcu', board, lang: 'micropython', firmware: 'n/main.py', interfaces: [{ name, kind: 'spi', hz: 125000 }] }], links: [{ id: 'bus', kind: 'spi', a: `n.${name}`, b: 'fpga.bus' }] });
    const r = await prepareSystem(sys, { ports: { regs: [port('clk', 'in'), port('sck', 'in'), port('mosi', 'in'), port('ss', 'in'), port('miso', 'out'), port('a', 'in', 8), port('b', 'in', 8)] }, netlist: () => net,
      firmware: async (p) => files[p], nodeFiles: async () => Object.keys(files), regmap: async () => MAP });
    assert.equal(r.error, undefined);
    runs.push(r);
    r.sim.nodes.get('fpga').setPin('a', 0x5a);
    r.sim.nodes.get('fpga').setPin('b', 0xc3);
    r.sim.run(5e9);
    const rep = systemReport(r);
    assert.deepEqual([rep.warnings, rep.errors, rep.terminals['n.repl']], [[], [], '90 195\n'], board);
    assert.deepEqual(rep.regs[0].accesses.map((x) => accessText(MAP, x)), ['read a → 0x5a', 'read b → 0xc3'], board);
  }
});

test('#10772 the files as they are written: a module\'s while loops with its own name, its lines as they were; its data and the firmware\'s modules as before', () => {
  assert.equal(timeWhileLoops('while k:\n  pass', true), 'while _silinx_loop(1, ( k), __name__):\n  pass');
  const py = esp32Prelude('print(1)\n', 'worker', [{ name: 'w.py', data: new TextEncoder().encode('while k:\n  pass\n') }, { name: 'lib/a.txt', data: 'while k: no\n' }]);
  assert.ok(py.includes('_own = {"w.py"}\n') && py.includes('"while _silinx_loop(1, ( k), __name__):\\n  pass\\n"') && py.includes('"while k: no\\n"'), py.slice(-900));
  assert.ok(esp32Prelude('print(1)\n').includes('_own = set()\n'));
});
