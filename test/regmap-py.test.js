// A register map's Python module (#10769, core/regmap-py.js): its names, addresses and bytes the C header's, on the same
// maps, read out of the header itself; then imported and run on each board's own Python (MicroPython's and CircuitPython's
// firmware on a Pico, MicroPython on an ESP32, an ESP8266, an nRF52840 and a micro:bit), its bus made by the very lines its
// comment gives, against the map's generated slave: the registers' values, the accesses the bench decodes, no warnings.
// Then where it is written in the header's place (core/regmap-header.js), and the names no program can import.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { regmapModule, moduleNameError } from '../core/regmap-py.js';
import { regmapHeader } from '../core/regmap-c.js';
import { regmapHeaderPath, regmapHeaderToWrite } from '../core/regmap-header.js';
import { normalizeRegmap, writeRegmap } from '../core/regmap.js';
import { generateRegmap } from '../core/regmap-hdl.js';
import { accessText } from '../core/regmap-decode.js';
import { MCU_BOARDS } from '../core/boards-mcu.js';
import { runsPython } from '../core/device-classes.js';
import { prepareSystem, systemReport, disposeSystem } from '../core/bench-run.js';
import { normalizeSystem } from '../core/bench-doc.js';
import { withBenchDevices } from '../core/bench-shape.js';
import { designOf } from './compiled-diff.js';
import { netlistOf } from '../core/compiled-sim.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
before(async () => { await import('../server/rp2040-firmware.js'); await import('../server/esp32-spawn.js'); });
const runs = [];
after(() => runs.forEach(disposeSystem));

const MAP = (bus) => normalizeRegmap({ name: 'pwm_regs', bus, registers: [
  { name: 'duty', addr: 0, width: 8, access: 'rw', reset: 5 }, { name: 'count', addr: 1, width: 12, access: 'ro' },
  { name: 'go', addr: 3, width: 1, access: 'wo', strobe: true }, { name: 'wide', addr: 4, width: 32, access: 'rw' }] });
const PYTHON = MCU_BOARDS.filter((b) => runsPython(b.arch)).flatMap((b) => (b.runtimes ?? [undefined]).map((runtime) => [b, runtime]));

// what a header and a module say, read out of their texts: { constants, functions: { name: its register's constant, bytes } }
const number = (x) => Number(x.replace(/u$/, ''));
const said = (code, define, fn) => ({ constants: Object.fromEntries([...code.matchAll(define)].map((x) => [x[1], number(x[2])])),
  functions: Object.fromEntries([...code.matchAll(fn)].map((x) => [x[1], [x[2], Number(x[3])]])) });
const inC = (code) => said(code, /^#define (\w+) +(0x\w+|\d+)/gm, /^static inline \S+ (\w+_(?:read|write)_\w+)\(.*?\) \{.*?\((\w+)(?:, v)?, (\d)\)/gm);
const inPy = (code) => said(code, /^(\w+) += (0x\w+|\d+)/gm, /^def (\w+_(?:read|write)_\w+)\(v?\):\n {4}(?:return )?\w+\((\w+)(?:, v)?, (\d)\)$/gm);

test('#10769 the module says what the C header says: every constant, every function with its register and its bytes, on every Python board', () => {
  assert.ok(PYTHON.length > 10);
  for (const bus of ['spi', 'i2c']) {
    const c = inC(regmapHeader(MAP(bus)).code);
    assert.deepEqual(c, { constants: { ...(bus === 'spi' ? { PWM_REGS_SPI_HZ: 125000 } : { PWM_REGS_I2C_ADDRESS: 0x42 }), PWM_REGS_DUTY: 0, PWM_REGS_COUNT: 1, PWM_REGS_GO: 3, PWM_REGS_WIDE: 4 },
      functions: { pwm_regs_read_duty: ['PWM_REGS_DUTY', 1], pwm_regs_write_duty: ['PWM_REGS_DUTY', 1], pwm_regs_read_count: ['PWM_REGS_COUNT', 2], pwm_regs_write_go: ['PWM_REGS_GO', 1],
        pwm_regs_read_wide: ['PWM_REGS_WIDE', 4], pwm_regs_write_wide: ['PWM_REGS_WIDE', 4] } });
    for (const [b, runtime] of PYTHON) {
      const { file, code } = regmapModule(MAP(bus), { board: b.id, runtime });
      assert.equal(file, 'pwm_regs.py');
      assert.deepEqual(inPy(code), c, `${b.id} ${runtime} ${bus}`);
      assert.ok(code.endsWith(', 4)\n') && !/undefined|NaN|\[object/.test(code), code);
    }
  }
});

test('#10769 its first lines: how the program makes its bus, on its own board, the interface it uses else the first', () => {
  const use = (board, bus, o = {}) => regmapModule(MAP(bus), { board, ...o }).code.split('\n\n')[0].split('\n').slice(2);
  assert.deepEqual(use('pico', 'spi', { bus: 'SPI1' }), ['# In the program, in MicroPython (the Raspberry Pi Pico\'s SPI1):', '#   from machine import Pin, SPI', '#   from pwm_regs import *',
    '#   pwm_regs_init(SPI(1, baudrate=PWM_REGS_SPI_HZ), Pin(9, Pin.OUT, value=1))']);
  assert.equal(use('pico', 'spi', { bus: 'I2C0' })[3], '#   pwm_regs_init(SPI(0, baudrate=PWM_REGS_SPI_HZ), Pin(17, Pin.OUT, value=1))');
  assert.deepEqual(use('pico2', 'i2c', { runtime: 'circuitpython' }).slice(0, 2).concat(use('pico2', 'i2c', { runtime: 'circuitpython' })[3]),
    ['# In the program, in CircuitPython (the Raspberry Pi Pico 2\'s I2C0):', '#   import board, busio', '#   pwm_regs_init(busio.I2C(board.GP5, board.GP4, frequency=100000))']);
  assert.equal(use('nodemcu-v1', 'i2c')[3], '#   pwm_regs_init(SoftI2C(scl=Pin(5), sda=Pin(4), freq=100000))');
  assert.deepEqual(use('microbit-v2', 'spi').slice(3), ['#   spi.init(baudrate=PWM_REGS_SPI_HZ)', '#   pwm_regs_init(spi, pin16)']);
});

// the FPGA's end: the map's generated slave, its registers' ports
const PINS = { spi: { clk: 'B8', sck: 'B2', mosi: 'A3', miso: 'J3', ss: 'B5' }, i2c: { clk: 'B8', scl: 'B2', sda: 'A3' } };
const port = (name, dir, width = 1) => ({ name, dir, width });
const PORTS = (bus) => ({ pwm_regs: [port('clk', 'in'), ...(bus === 'spi' ? [port('sck', 'in'), port('mosi', 'in'), port('ss', 'in'), port('miso', 'out')] : [port('scl', 'in'), port('sda', 'inout')]),
  port('duty', 'out', 8), port('count', 'in', 12), port('go', 'out'), port('go_wr', 'out'), port('wide', 'out', 32)] });
const nets = {};
const netOf = (bus) => (nets[bus] ??= (() => { const g = generateRegmap(MAP(bus), { lang: 'vhdl' }); return netlistOf(designOf([{ path: g.file, lang: 'vhdl', role: 'design', text: g.code }], 'pwm_regs'), { run: yosysNode }); })());

for (const [board, runtime, ms] of [['pico', undefined, 200], ['pico', 'circuitpython', 900], ['esp32-devkitc', undefined, 200], ['d1-mini', undefined, 200], ['nano-33-ble', undefined, 200], ['microbit-v2', undefined, 200]]) {
  test(`#10769 the module run on ${board}${runtime ? ` in ${runtime}` : ''}, its bus made as its comment says, against the map's slave: on SPI and on I²C, no warnings`, async () => {
    for (const bus of ['spi', 'i2c']) {
      const m = MAP(bus), row = MCU_BOARDS.find((b) => b.id === board), name = Object.keys(bus === 'spi' ? row.spis : row.i2cs)[0], main = runtime ? 'dev/code.py' : 'dev/main.py';
      const { code } = regmapModule(m, { board, runtime, bus: name });
      const use = code.split('\n').filter((l) => l.startsWith('#   ')).map((l) => l.slice(4));
      const files = { 'dev/pwm_regs.py': code, [main]: [...use, 'pwm_regs_write_duty(0xa5)', 'print(pwm_regs_read_duty(), pwm_regs_read_count())', 'pwm_regs_write_go(1)',
        'pwm_regs_write_wide(0xdeadbeef)', 'print(hex(pwm_regs_read_wide()))', ''].join('\n') };
      const hz = bus === 'spi' ? 125000 : 100000;
      const sys = normalizeSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [
        { id: 'fpga', kind: 'fpga', module: 'pwm_regs', board: 'basys2', variant: '250', pins: PINS[bus],
          interfaces: [{ name: 'bus', kind: bus, hz, ...(bus === 'spi' ? { sck: 'sck', mosi: 'mosi', miso: 'miso', ss: 'ss' } : { scl: 'scl', sda: 'sda' }) }] },
        { id: 'dev', kind: 'mcu', board, lang: 'micropython', ...(runtime ? { runtime } : {}), firmware: main, interfaces: [{ name, kind: bus, hz }] }],
      links: [{ id: 'bus', kind: bus, a: `dev.${name}`, b: 'fpga.bus' }] });
      const r = await prepareSystem(sys, { ports: PORTS(bus), netlist: () => netOf(bus), firmware: async (p) => files[p], nodeFiles: async () => Object.keys(files), regmap: async () => m });
      assert.equal(r.error, undefined);
      runs.push(r);
      const fpga = r.sim.nodes.get('fpga');
      fpga.setPin('count', 0x123);
      r.sim.run(ms * 1e9);
      const rep = systemReport(r), who = `${board} ${bus}`;
      assert.deepEqual([rep.warnings, rep.errors], [[], []], who);
      assert.ok(rep.terminals['dev.repl'].replaceAll('\r', '').includes('165 291\n0xdeadbeef\n'), `${who}: ${rep.terminals['dev.repl']}`);
      assert.deepEqual([fpga.value('duty'), fpga.value('wide') >>> 0], [0xa5, 0xdeadbeef], who);
      assert.deepEqual(rep.regs[0].accesses.map((x) => accessText(m, x)), ['write duty = 0xa5', 'read duty → 0xa5', 'read count → 0x0123', 'write go = 0x01', 'write wide = 0xdeadbeef', 'read wide → 0xdeadbeef'], who);
    }
  });
}

// a bench of an FPGA (fpga/, the map in it) and a processor board (dev/)
const bench = (type, more = {}) => ({ files: ['silinx.json', 'bench/bench.circ.json', 'fpga/pwm_regs.regs.json', 'dev/main.py'], texts: { 'bench/bench.circ.json': JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl', parts: [
  { id: 'P1', type: 'basys2', label: 'fpga', x: 0, y: 0, module: 'pwm_regs' }, { id: 'P2', type, label: 'dev', x: 40, y: 0, ...more }], wires: [] }) } });
const pjOf = (viewed) => withBenchDevices({ name: 'p', files: [] }, viewed.texts['bench/bench.circ.json']), AT = 'fpga/pwm_regs.regs.json';
const write = (m, viewed, at = AT) => regmapHeaderToWrite(m, at, pjOf(viewed), viewed);

test('#10769 written in the header\'s place: a Python device\'s module, a C one\'s header, the AXI4-Lite map\'s still a header; what is said', async () => {
  const at = (viewed, m = MAP('spi')) => regmapHeaderPath(m, AT, pjOf(viewed), viewed);
  assert.equal(at(bench('pico', { firmware: 'dev/main.py' })), 'dev/pwm_regs.py');
  assert.equal(at(bench('pico', { lang: 'c' })), 'dev/pwm_regs.h');
  assert.equal(at(bench('arduino-uno')), 'dev/pwm_regs.h');
  assert.equal(at(bench('pico'), normalizeRegmap({ ...MAP('axi'), base: 0x43C00000 })), 'ps/pwm_regs.h');
  const w = await write(MAP('spi'), bench('pico', { firmware: 'dev/main.py' }));
  assert.deepEqual(w, { file: 'dev/pwm_regs.py', code: regmapModule(MAP('spi'), { board: 'pico' }).code, message: 'Wrote dev/pwm_regs.py, the MicroPython module of pwm_regs.regs.json.' });
  const c = await write(MAP('i2c'), bench('pico', { runtime: 'circuitpython', firmware: 'dev/code.py' }));
  assert.deepEqual([c.file, c.message, c.code], ['dev/pwm_regs.py', 'Wrote dev/pwm_regs.py, the CircuitPython module of pwm_regs.regs.json.', regmapModule(MAP('i2c'), { board: 'pico', runtime: 'circuitpython' }).code]);
  // (a new language, the button again: the C header)
  assert.equal((await write(MAP('spi'), bench('pico', { lang: 'c' }))).code, regmapHeader(MAP('spi')).code);
});

test('#10769 #4692 a map with an interrupt beside a device in Python: AXI4-Lite alone has one, its C header as before; on SPI and I²C none, their module the same', async () => {
  const pico = bench('pico', { firmware: 'dev/main.py' }), axi = normalizeRegmap({ ...MAP('axi'), registers: MAP('axi').registers.map((r, i) => ({ ...r, addr: 4 * i })), base: 0x43C00000, irq: 'done' });
  const w = await write(axi, pico);
  assert.deepEqual(w, { file: 'ps/pwm_regs.h', code: regmapHeader(axi).code, message: 'Wrote ps/pwm_regs.h, the header of pwm_regs.regs.json.' });
  assert.ok(w.code.includes('void pwm_regs_irq(void);'));
  for (const bus of ['spi', 'i2c']) {
    const m = normalizeRegmap({ ...MAP(bus), irq: 'done' });
    assert.equal(m.irq, undefined, bus);
    assert.equal((await write(m, pico)).code, regmapModule(MAP(bus), { board: 'pico' }).code, bus);
  }
});

test('#10769 a name no Python program can import, or its program\'s own: refused, said why, a map in error as before; in C the same names are taken', async () => {
  const named = (name, more = {}, type = 'pico') => write(normalizeRegmap({ ...MAP('spi'), name }), bench(type, more), `fpga/${name}.regs.json`);
  assert.deepEqual(await named('lambda'), { error: 'lambda.regs.json: \'lambda\' is a word of Python: no program can import it: no module written' });
  for (const name of ['main', 'random', 'Machine', 'neopixel', 'busio']) assert.deepEqual(await named(name), { error: `${name}.regs.json: '${name}' is a module of a board's own Python or its program: a program would not import the map's: no module written` });
  assert.deepEqual(await named('blink', { firmware: 'dev/blink.py' }), { error: 'blink.regs.json: dev/blink.py is dev\'s program: no module written' });
  assert.deepEqual(await named('bad name'), { error: 'bad name.regs.json: the map\'s name \'bad name\' is not a module\'s name: a letter, then letters, digits and single _: no header written' });
  assert.equal((await named('random', {}, 'arduino-uno')).file, 'dev/random.h');
  assert.deepEqual([moduleNameError('pwm_regs'), moduleNameError('timer')], [null, null]);
  assert.ok(writeRegmap(MAP('spi')).endsWith('}\n'));
});
