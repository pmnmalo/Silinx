// The System example uart-avr and New Project's multi-device projects (#4702, core/project-start.js): its FPGA module the
// uart example's (the same sources), its Arduino's firmware the assembled hello.asm; made from the example with the MCP
// server, its System checked (its one warning, a 5 V output on the FPGA's 3.3 V input: the lesson) and simulated (the
// Arduino's "Hello from Arduino!" echoed by the FPGA, no warnings). The kinds' rules: a multi-device project empty (its
// System document) or from a System example; a System example only a multi-device project's.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readStamp } from '../core/hdl-cache.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { ROOT } from './examples-lib.mjs';
import { avrAssemble, intelHex } from './avr-asm.mjs';
import { systemOnBench } from '../core/project-devices.js';
import { createRefusal, boardRefusal, asSystemProject, SYSTEM_EXAMPLES } from '../core/project-start.js';
import { newProjectJson } from '../core/project-defaults.js';
import { readBenchModel } from '../core/bench-doc.js';
import { benchLinks } from '../core/circuit-cables.js';
import { normalizeCircuit } from '../core/circuit.js';
import { exampleSystemText } from './example-system.mjs';
import { exampleBuild } from './xc16-example-build.mjs';
import { rewrite } from './mcp-rewrite-helper.js';
import { benchLines } from './mcp-fidelity.js';

const EX = path.join(ROOT, 'examples/uart-avr');
// a System example's links: its document's and its bench's cables (#6328: its links cables of its bench); `dir` a project's
// (its bench at its root, #7426) or an example's (in bench/, format 3's)
const benchFile = (dir) => ['bench.circ.json', 'bench/bench.circ.json'].map((f) => path.join(dir, f)).find((f) => fs.existsSync(f));
const linksOf = (dir, sys) => [...sys.links, ...benchLinks(sys, normalizeCircuit(JSON.parse(fs.readFileSync(benchFile(dir), 'utf8'))))];
let tmp;
before(async () => { tmp = await scratchEnv('silinx-system-example-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

// the design's signals at the bench's FPGA board, said by check_drawing before its check's lines (#8070)
const SIG_UART = 'Signals at fpga (Digilent Basys2): an<0> at AN0 (F12), an<1> at AN1 (J12), an<2> at AN2 (M13), an<3> at AN3 (K14), btn<0> at BTN0 (G12), clk at MCLK (B8), dp at DP (N13), led<0> at LED0 (M5), led<1> at LED1 (M11), led<2> at LED2 (P7), led<3> at LED3 (P6), led<4> at LED4 (N5), led<5> at LED5 (N4), led<6> at LED6 (P4), led<7> at LED7 (G1), rx at JA3 (J3), seg<0> at SEG0 (L14), seg<1> at SEG1 (H12), seg<2> at SEG2 (N14), seg<3> at SEG3 (N11), seg<4> at SEG4 (P12), seg<5> at SEG5 (L13), seg<6> at SEG6 (M12), tx at JA2 (A3)';
const SIG_SPI = 'Signals at fpga (Digilent Basys2): clk at MCLK (B8), led<0> at LED0 (M5), led<1> at LED1 (M11), led<2> at LED2 (P7), led<3> at LED3 (P6), led<4> at LED4 (N5), led<5> at LED5 (N4), led<6> at LED6 (P4), led<7> at LED7 (G1), miso at JA3 (J3), mosi at JA2 (A3), sck at JA1 (B2), ss at JA4 (B5)';
const SIG_I2C = 'Signals at fpga (Digilent Basys2): clk at MCLK (B8), led<0> at LED0 (M5), led<1> at LED1 (M11), led<2> at LED2 (P7), led<3> at LED3 (P6), led<4> at LED4 (N5), led<5> at LED5 (N4), led<6> at LED6 (P4), led<7> at LED7 (G1), scl at JA1 (B2), sda at JA2 (A3), sw<0> at SW0 (P11), sw<1> at SW1 (L3), sw<2> at SW2 (K3), sw<3> at SW3 (B4), sw<4> at SW4 (G3), sw<5> at SW5 (F3), sw<6> at SW6 (E2), sw<7> at SW7 (N3)';

test('#4702 uart-avr: its FPGA module the uart example\'s sources, its firmware hello.asm assembled, its System the format\'s', () => {
  for (const f of fs.readdirSync(path.join(ROOT, 'examples/uart-fpga/src'))) {
    assert.equal(fs.readFileSync(path.join(EX, 'fpga', f), 'utf8'), fs.readFileSync(path.join(ROOT, 'examples/uart-fpga/src', f), 'utf8'), `fpga/${f} as the uart example's`);
  }
  const asm = fs.readFileSync(path.join(EX, 'uno/hello.asm'), 'utf8').split('\n');
  // (no .hex shipped, #7787: the one built, as the one it shipped, its SHA-256)
  assert.ok(!fs.existsSync(path.join(EX, 'uno/build/hello.hex')));
  assert.equal(crypto.createHash('sha256').update(intelHex(avrAssemble(asm))).digest('hex'), '79662a4627f3c716c10880a92dd1043adf9d725f2f15b3f244e16e1ef8f72bed');
  const pj = JSON.parse(fs.readFileSync(path.join(EX, 'silinx.json'), 'utf8'));
  assert.deepEqual([pj.kind, pj.board, pj.constraints, pj.top], ['system', null, null, '']);   // (the example's own silinx.json: a kind of before #5440, read as the System profile)
  const sys = readBenchModel(exampleSystemText('uart-avr'));
  assert.deepEqual([sys.system.links, linksOf(EX, sys.system)], [[], [{ id: 'serial', kind: 'uart', a: 'uno.Serial', b: 'fpga.uart' }]]);   // (a cable of its bench, #6328)
  assert.deepEqual(SYSTEM_EXAMPLES, ['uart-avr', 'spi-avr', 'i2c-avr', 'regs-avr', 'uart-fpga-pic24', 'adc-pmod', 'adc-xadc', 'uart-fpga-pico', 'uart-fpga-esp32', 'uart-fpga-microbit', 'uart-zynq', 'gpio-zynq', 'regs-zynq', 'crc-zynq', 'uart-two-fpga']);
});

test('#4702 the starts\' rules: multi-device empty or from a System example; a new one\'s silinx.json and System', () => {
  assert.equal(createRefusal('multi', 'empty'), null);
  assert.equal(createRefusal('multi', 'uart-avr'), null);
  assert.equal(createRefusal(null, 'uart'), null);
  assert.equal(createRefusal('multi', 'uart'), 'multi-device starts empty or from a System example (uart-avr, spi-avr, i2c-avr, regs-avr, uart-fpga-pic24, adc-pmod, adc-xadc, uart-fpga-pico, uart-fpga-esp32, uart-fpga-microbit, uart-zynq, gpio-zynq, regs-zynq, crc-zynq, uart-two-fpga)');
  assert.equal(createRefusal(null, 'uart-avr'), null);   // (the example's start)
  assert.equal(createRefusal('circuit', 'uart-avr'), 'a circuit starts empty or from a Circuit or simulation-only example (gates-circuit, breadboard-circuit, traffic-circuit, blinky-circuit, stopwatch-circuit, lock-circuit, isqrt-sim)');
  // (a single device, never from a System example)
  assert.equal(createRefusal('single', 'uart-avr'), 'a single device starts from an FPGA or a processor board\'s example: uart-avr is a System example (start multi)');
  assert.equal(createRefusal('single', 'uart'), null);
  // (what its bench holds, #7925: two devices; its kind not read)
  const two = [{ id: 'F1', kind: 'fpga', board: 'basys2', type: 'fpga-basys2' }, { id: 'U1', kind: 'mcu', board: 'arduino-uno', type: 'arduino-uno' }];
  assert.equal(boardRefusal({ name: 'uart-avr', onBench: two }, { board: 'basys2' }), 'uart-avr: its bench holds several devices, each its own board: give no board nor device');
  assert.equal(boardRefusal({ name: 'uart-avr', kind: 'system' }, { board: 'basys2' }), null);
  assert.equal(boardRefusal({ name: 'uart', board: 'basys2' }, { board: 'nexys2' }), null);
  assert.equal(createRefusal('circuit', 'uart'), 'a circuit starts empty or from a Circuit or simulation-only example (gates-circuit, breadboard-circuit, traffic-circuit, blinky-circuit, stopwatch-circuit, lock-circuit, isqrt-sim)');
  // (no start of that name: a kind of before's names none, #7892)
  for (const s of ['pico', 'design', 'system', 'fpga', 'embedded', 'logic']) assert.equal(createRefusal(s, 'empty'), `no start '${s}' (the starts: circuit, single, multi)`, s);
  const j = newProjectJson('sys1', { start: 'multi' });
  // (no profile: its bench says what it is, empty until its devices are placed on it, #7925 A3)
  assert.deepEqual([j.kind, j.profile, j.onBench, j.board, j.constraints, j.top, systemOnBench(j)], [undefined, undefined, [], null, null, '', false]);
  assert.deepEqual(asSystemProject({ name: 'x', board: 'basys2', constraints: 'c.ucf', top: 'uart' }), { name: 'x', board: null, constraints: null, top: '' });
});

test('#4702 uart-avr made with the MCP server: its System checked (the 5 V warning) and simulated (the Arduino\'s hello echoed)', async () => {
  // (listed after the FPGA examples, as the System ones: uart-avr, spi-avr, i2c-avr, regs-avr, uart-fpga-pic24, adc-pmod, adc-xadc, uart-fpga-pico, uart-fpga-esp32, uart-fpga-microbit, uart-zynq, gpio-zynq, regs-zynq, crc-zynq, uart-two-fpga)
  const ex = await ok('list_examples', {});
  assert.deepEqual(ex.text.split('\n').slice(-15, -11), ['uart-avr: a multi-device example (the Arduino Uno uno and the Digilent Basys2 fpga on its bench), 5 file(s)', 'spi-avr: a multi-device example (the Arduino Uno uno and the Digilent Basys2 fpga on its bench), 1 file(s)', 'i2c-avr: a multi-device example (the Arduino Uno uno and the Digilent Basys2 fpga on its bench), 1 file(s)', 'regs-avr: a multi-device example (the Arduino Uno uno and the Digilent Basys2 fpga on its bench), 2 file(s)']);
  assert.deepEqual(ex.data.examples.at(-15), { name: 'uart-avr', starts: ['multi'], boardType: null, top: null, simTop: null, board: null, device: null, devices: [{ label: 'uno', board: 'arduino-uno', name: 'Arduino Uno' }, { label: 'fpga', board: 'basys2', name: 'Digilent Basys2' }], files: 5 });
  await ok('new_project_from_example', { name: 'ua', example: 'uart-avr' });
  const warn = "serial: uno's D1, a 5 V output, drives fpga's rx (pin J3), a 3.3 V input of the FPGA (LVCMOS33): a level shifter or a divider on the real boards";
  const c = await ok('check_drawing', { project: 'ua', file: 'bench.circ.json' });
  assert.deepEqual(benchLines(c.text), ['Bench uart_avr: 2 devices, 1 cable', 'node uno: Arduino Uno, firmware uno/build/hello.hex, in assembly', '  Serial: UART 9600 baud 8N1, TX D1, RX D0',
    'node fpga: FPGA, module uart on basys2-250, in VHDL', '  uart: UART 9600 baud 8N1, TX tx (A3), RX rx (J3)', 'node bench: the bench, circuit bench.circ.json', 'link serial: UART uno.Serial ↔ fpga.uart',
    'serial TX: uno D1 → fpga rx (pin J3), 5 V → 3.3 V', 'serial TX: fpga tx (pin A3) → uno D0',   // (its wiring, #5216)
    SIG_UART, `WARNING: ${warn}`, 'Process "Check Bench" of bench.circ.json completed successfully with 1 warning(s).']);
  const s = await ok('simulate', { project: 'ua', time_ns: 30e6 });
  const text = w => String.fromCharCode(...s.data.traffic.find(t => t.wire === w).bytes.map(b => b.byte));
  assert.equal(text('serial_uno'), 'Hello from Arduino!\r\n');
  assert.equal(text('serial_fpga'), 'Hello from Arduino!\r\n');
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  // emulated (Emulate Bench, #5212): the FPGA's LEDs the last byte it received (LF, 0x0A), the Uno's D8..D13 the last
  // byte the FPGA echoed (its PORTB: D9 and D11 high)
  const e = await ok('try_it', { bench: true, project: 'ua', time_ns: 50e6, controls: [] });   // (quiet in its last 10 ms)
  assert.deepEqual(e.data.boards.fpga.leds, [0, 1, 0, 1, 0, 0, 0, 0]);
  assert.deepEqual(['D8', 'D9', 'D10', 'D11', 'D12', 'D13'].map((p) => e.data.boards.uno.pins[p]), [0, 1, 0, 1, 0, 0]);
  // (not an FPGA project's example)
  const r = await call('new_project_from_example', { name: 'ub', example: 'uart-avr', board: 'nexys2' });
  assert.deepEqual([r.isError, r.text], [true, 'new_project_from_example: ub: its bench holds several devices, each its own board: give no board nor device']);
});

test('#5214 spi-avr: its firmware spi.asm assembled; made with the MCP server, its System checked (its 5 V warnings) and simulated (the counts sent, each answered with the one before plus one)', async () => {
  const SPI = path.join(ROOT, 'examples/spi-avr');
  // (no .hex shipped, #7787: the one built, as the one it shipped, its SHA-256)
  assert.ok(!fs.existsSync(path.join(SPI, 'uno/build/spi.hex')));
  assert.equal(crypto.createHash('sha256').update(intelHex(avrAssemble(fs.readFileSync(path.join(SPI, 'uno/spi.asm'), 'utf8').split('\n')))).digest('hex'), '04a0785e856a6a149a84008a0b23dbe57f870fe3b21e40390c086721e54544b2');
  assert.deepEqual(linksOf(SPI, readBenchModel(exampleSystemText('spi-avr')).system), [{ id: 'spi', kind: 'spi', a: 'uno.SPI', b: 'fpga.bus' }]);
  await ok('new_project_from_example', { name: 'sa', example: 'spi-avr' });
  const W = (pin, port, loc) => `WARNING: spi: uno's ${pin}, a 5 V output, drives fpga's ${port} (pin ${loc}), a 3.3 V input of the FPGA (LVCMOS33): a level shifter or a divider on the real boards`;
  const c = await ok('check_drawing', { project: 'sa', file: 'bench.circ.json' });
  assert.deepEqual(benchLines(c.text), ['Bench spi_avr: 2 devices, 1 cable', 'node uno: Arduino Uno, firmware uno/build/spi.hex, in assembly', '  Serial: UART 9600 baud 8N1, TX D1, RX D0',
    '  SPI: SPI 125000 Hz mode 0, SCK D13, MOSI D11, MISO D12, SS D10', 'node fpga: FPGA, module spi_echo on basys2-250, in VHDL',
    '  bus: SPI 125000 Hz mode 0, SCK sck (B2), MOSI mosi (A3), MISO miso (J3), SS ss (B5)', 'node bench: the bench, circuit bench.circ.json', 'link spi: SPI uno.SPI ↔ fpga.bus',
    'spi SCK: uno D13 → fpga sck (pin B2), 5 V → 3.3 V', 'spi MOSI: uno D11 → fpga mosi (pin A3), 5 V → 3.3 V', 'spi MISO: fpga miso (pin J3) → uno D12',
    'spi SS: uno D10 → fpga ss (pin B5), 5 V → 3.3 V',   // (its wiring, #5216)
    SIG_SPI, W('D13', 'sck', 'B2'), W('D11', 'mosi', 'A3'), W('D10', 'ss', 'B5'), 'Process "Check Bench" of bench.circ.json completed successfully with 3 warning(s).']);
  // three transfers in 120 ms (one every 47 ms or so): 00 01 02 sent, 00 01 02 answered (the first 0x00, then each the one before plus one)
  const s = await ok('simulate', { project: 'sa', time_ns: 120e6 });
  assert.deepEqual(s.data.spi.map((x) => x.transfers.map((t) => [t.mosi, t.miso])), [[[0, 0], [1, 1], [2, 2]]]);
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  // edited as the editor: the FPGA's SPI removed and added back (its board's pins), the bench's cable spi on it again
  // (#6328); a bench-only project's System its bench's (#6477: its parts' properties, edit_circuit)
  await ok('edit_circuit', { project: 'sa', path: 'bench.circ.json', operations: [{ op: 'set', id: 'F1', interfaces: [] },
    { op: 'set', id: 'F1', interfaces: [{ kind: 'spi', name: 'bus', sck: 'JA1', mosi: 'JA2', miso: 'JA3', ss: 'JA4' }] }] });
  const sys = readBenchModel(fs.readFileSync(path.join(tmp, 'ws', 'sa', 'bench.circ.json'), 'utf8'), { path: 'bench.circ.json' }).system;
  assert.deepEqual([linksOf(path.join(tmp, 'ws', 'sa'), sys), sys.nodes.find((n) => n.id === 'fpga').interfaces], [[{ id: 'spi', kind: 'spi', a: 'uno.SPI', b: 'fpga.bus' }], [{ name: 'bus', kind: 'spi', sck: 'JA1', mosi: 'JA2', miso: 'JA3', ss: 'JA4', hz: 125000, mode: 0 }]]);
});

test('#5214 i2c-avr: its firmware i2c.asm assembled; made with the MCP server, its System checked (its 5 V warnings), simulated (the counts written, the switches read) and emulated (SW1, SW3 and SW6 on: the Uno\'s D3 and D6)', async () => {
  const I2C = path.join(ROOT, 'examples/i2c-avr');
  // (no .hex shipped, #7787: the one built, as the one it shipped, its SHA-256)
  assert.ok(!fs.existsSync(path.join(I2C, 'uno/build/i2c.hex')));
  assert.equal(crypto.createHash('sha256').update(intelHex(avrAssemble(fs.readFileSync(path.join(I2C, 'uno/i2c.asm'), 'utf8').split('\n')))).digest('hex'), 'a00794e42fab6e278bf54405111afa0ed584b0ec622d65c97bab819f2f80fcc8');
  assert.deepEqual(linksOf(I2C, readBenchModel(exampleSystemText('i2c-avr')).system), [{ id: 'i2c', kind: 'i2c', a: 'uno.Wire', b: 'fpga.bus' }]);
  await ok('new_project_from_example', { name: 'ia', example: 'i2c-avr' });
  const W = (pin, port, loc) => `WARNING: i2c: uno's ${pin}, a 5 V output, drives fpga's ${port} (pin ${loc}), a 3.3 V input of the FPGA (LVCMOS33): a level shifter or a divider on the real boards`;
  const c = await ok('check_drawing', { project: 'ia', file: 'bench.circ.json' });
  assert.deepEqual(benchLines(c.text), ['Bench i2c_avr: 2 devices, 1 cable', 'node uno: Arduino Uno, firmware uno/build/i2c.hex, in assembly', '  Wire: I²C 100000 Hz, SCL A5, SDA A4',
    'node fpga: FPGA, module i2c_leds on basys2-250, in VHDL', '  bus: I²C 100000 Hz, SCL scl (B2), SDA sda (A3)', 'node bench: the bench, circuit bench.circ.json', 'link i2c: I²C uno.Wire ↔ fpga.bus',
    'i2c SCL: uno A5 → fpga scl (pin B2), 5 V → 3.3 V', 'i2c SDA: uno A4 → fpga sda (pin A3), 5 V → 3.3 V',   // (its wiring, #5216)
    SIG_I2C, W('A5', 'scl', 'B2'), W('A4', 'sda', 'A3'), 'Process "Check Bench" of bench.circ.json completed successfully with 2 warning(s).']);
  // two counts in 60 ms (one every 47 ms or so): 00 then 01 written, the switches (all off: 00) read after each
  const s = await ok('simulate', { project: 'ia', time_ns: 60e6 });
  assert.deepEqual(s.data.i2c.map((x) => [x.link, x.hz, x.transfers.map((t) => [t.read, t.addr, t.data.map((d) => d.byte)])]), [['i2c', 100000, [[false, 0x42, [0]], [true, 0x42, [0]], [false, 0x42, [1]], [true, 0x42, [0]]]]]);
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  // emulated: SW1, SW3 and SW6 on from the start (0x4A): read back, on the Uno's D3 and D6 (its PORTD's bits 2..7); the
  // FPGA's LEDs the last count, 1
  const e = await ok('try_it', { bench: true, project: 'ia', time_ns: 60e6, controls: [1, 3, 6].map((k) => ({ node: 'fpga', control: `sw${k}`, on: true, at_ns: 0 })) });
  assert.deepEqual(['D2', 'D3', 'D4', 'D5', 'D6', 'D7'].map((p) => e.data.boards.uno.pins[p]), [0, 1, 0, 0, 1, 0]);
  assert.deepEqual(e.data.boards.fpga.leds, [1, 0, 0, 0, 0, 0, 0, 0]);
  // (its sda on JA2, the pin a PmodUSBUART's TX would use, no serial port: no bytes decoded from the I²C's traffic, #9170)
  assert.deepEqual([e.data.boards.fpga.serial, e.text.split('\n').filter((l) => /^fpga's board:/.test(l))], [undefined, ["fpga's board: LEDs LD0."]]);
  // edited as the editor: the FPGA's I²C removed and added back (its board's pins), the bench's cable i2c on it again
  // (#6328; edit_circuit, a bench-only project's, #6477)
  await ok('edit_circuit', { project: 'ia', path: 'bench.circ.json', operations: [{ op: 'set', id: 'F1', interfaces: [] },
    { op: 'set', id: 'F1', interfaces: [{ kind: 'i2c', name: 'bus', scl: 'JA1', sda: 'JA2' }] }] });
  const sys = readBenchModel(fs.readFileSync(path.join(tmp, 'ws', 'ia', 'bench.circ.json'), 'utf8'), { path: 'bench.circ.json' }).system;
  assert.deepEqual([linksOf(path.join(tmp, 'ws', 'ia'), sys), sys.nodes.find((n) => n.id === 'fpga').interfaces], [[{ id: 'i2c', kind: 'i2c', a: 'uno.Wire', b: 'fpga.bus' }], [{ name: 'bus', kind: 'i2c', scl: 'JA1', sda: 'JA2', hz: 100000 }]]);
});

test('#5288 regs-avr: its map\'s slave generated from it, its firmware regs.asm assembled; made with the MCP server, checked, simulated (the register accesses: clear, duty written, count read) and emulated (its LEDs the duty)', async () => {
  const RA = path.join(ROOT, 'examples/regs-avr');
  const { readRegmap } = await import('../core/regmap.js');
  const { generateRegmap } = await import('../core/regmap-hdl.js');
  const map = readRegmap(fs.readFileSync(path.join(RA, 'fpga/pwm_regs.regs.json'), 'utf8')).regmap;
  assert.equal(readStamp(fs.readFileSync(path.join(RA, 'fpga/pwm_regs.vhd'), 'utf8')).body, generateRegmap(map, { lang: 'vhdl' }).code, 'its slave as the map generates it');
  // (no .hex shipped, #7787: the one built, as the one it shipped, its SHA-256)
  assert.ok(!fs.existsSync(path.join(RA, 'uno/build/regs.hex')));
  assert.equal(crypto.createHash('sha256').update(intelHex(avrAssemble(fs.readFileSync(path.join(RA, 'uno/regs.asm'), 'utf8').split('\n')))).digest('hex'), 'b09fdc1bbd82d55cca96a08b65f3c164e78b31bf30e920736a7ac9e63215d412');
  await ok('new_project_from_example', { name: 'ra', example: 'regs-avr' });
  const W = (pin, port, loc) => `WARNING: spi: uno's ${pin}, a 5 V output, drives fpga's ${port} (pin ${loc}), a 3.3 V input of the FPGA (LVCMOS33): a level shifter or a divider on the real boards`;
  const c = await ok('check_drawing', { project: 'ra', file: 'bench.circ.json' });
  assert.deepEqual(benchLines(c.text), ['Bench regs_avr: 2 devices, 1 cable', 'node uno: Arduino Uno, firmware uno/build/regs.hex, in assembly', '  SPI: SPI 125000 Hz mode 0, SCK D13, MOSI D11, MISO D12, SS D10',
    'node fpga: FPGA, module pwm_top on basys2-250, in VHDL', '  bus: SPI 125000 Hz mode 0, SCK sck (B2), MOSI mosi (A3), MISO miso (J3), SS ss (B5)', 'node bench: the bench, circuit bench.circ.json', 'link spi: SPI uno.SPI ↔ fpga.bus',
    // (its wires, the Wiring view's, #5216, #5320)
    'spi SCK: uno D13 → fpga sck (pin B2), 5 V → 3.3 V', 'spi MOSI: uno D11 → fpga mosi (pin A3), 5 V → 3.3 V', 'spi MISO: fpga miso (pin J3) → uno D12', 'spi SS: uno D10 → fpga ss (pin B5), 5 V → 3.3 V',
    SIG_SPI, W('D13', 'sck', 'B2'), W('D11', 'mosi', 'A3'), W('D10', 'ss', 'B5'), 'Process "Check Bench" of bench.circ.json completed successfully with 3 warning(s).']);
  assert.equal((await ok('check_drawing', { project: 'ra', file: 'fpga/pwm_regs.regs.json' })).text, 'Process "Check Register Map" of pwm_regs.regs.json completed successfully.');
  assert.match((await ok('check_syntax', { project: 'ra', top: 'pwm_top' })).text, /^Process "Check Syntax" of <pwm_top> completed successfully \(\d+ signals, \d+ process(es)?\)\.$/);
  // 100 ms: clear written, then twice duty written (0, then 1) and count read (the milliseconds since the clear)
  const s = await ok('simulate', { project: 'ra', time_ns: 100e6 });
  const acc = s.data.regs[0].accesses.map((a) => [a.op, a.reg, a.value]);
  assert.deepEqual(acc.map(([op, reg]) => `${op} ${reg}`), ['write clear', 'write duty', 'read count', 'write duty', 'read count', 'write duty', 'read count']);
  assert.deepEqual(acc.filter(([op]) => op === 'write').map(([, , v]) => v), [1, 0, 1, 2]);
  const counts = acc.filter(([op]) => op === 'read').map(([, , v]) => v);
  assert.ok(counts[0] <= 1 && counts[1] >= 45 && counts[1] <= 50 && counts[2] - counts[1] >= 45, `the milliseconds since the clear: ${counts}`);
  assert.ok(s.text.includes(`spi (registers of pwm_regs): 7 access(es): write clear = 0x01; write duty = 0x00; read count → 0x${counts[0].toString(16).padStart(4, '0')}`), s.text);
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  // emulated: LD7..LD1 the duty's bits (2 from 94 ms: LD1, in the last 10 ms), LD0 its PWM (2 of 256: dim)
  const e = await ok('try_it', { bench: true, project: 'ra', time_ns: 120e6, controls: [] });
  assert.deepEqual(e.data.boards.fpga.leds.slice(1), [1, 0, 0, 0, 0, 0, 0]);
  assert.ok(e.data.boards.fpga.leds[0] > 0 && e.data.boards.fpga.leds[0] < 0.05, `LD0: ${e.data.boards.fpga.leds[0]}`);
});

test('#5484 uart-fpga-pic24: its firmware lcd_uart.c built by Silinx\'s XC16 (#7898), its FPGA module uart-avr\'s; made with the MCP server, checked (no warning: 3.3 V on both sides), simulated (the PIC24\'s hello echoed) and emulated (its LCD the echo, BTN0\'s message, its LEDs the last byte)', async () => {
  const UP = path.join(ROOT, 'examples/uart-fpga-pic24');
  // (its C, #7898, built by Silinx's XC16 with no error or warning; no .hex shipped, #7787)
  const built = await exampleBuild(path.join(UP, 'pic'));
  assert.deepEqual([built.code, built.log], [0, '']);
  assert.ok(!fs.existsSync(path.join(UP, 'pic/build/lcd_uart.hex')));
  for (const f of fs.readdirSync(path.join(EX, 'fpga'))) assert.equal(fs.readFileSync(path.join(UP, 'fpga', f), 'utf8'), fs.readFileSync(path.join(EX, 'fpga', f), 'utf8'), f);
  const ex = await ok('list_examples', {});
  assert.equal(ex.text.split('\n').at(-11), 'uart-fpga-pic24: a multi-device example (the Explorer 16/32 pic and the Digilent Basys2 fpga on its bench), 5 file(s)');
  assert.equal(ex.text.split('\n').at(-9), 'adc-xadc: a multi-device example (the Digilent Basys 3 fpga on its bench), 1 file(s)');
  await ok('new_project_from_example', { name: 'up', example: 'uart-fpga-pic24' });
  const c = await ok('check_drawing', { project: 'up', file: 'bench.circ.json' });
  assert.deepEqual(benchLines(c.text), ['Bench uart_fpga_pic24: 2 devices, 1 cable', 'node pic: Explorer 16/32, firmware pic/build/lcd_uart.hex, in C', '  UART: UART 9600 baud 8N1, TX RF5, RX RF4',
    'node fpga: FPGA, module uart on basys2-250, in VHDL', '  uart: UART 9600 baud 8N1, TX tx (A3), RX rx (J3)', 'node bench: the bench, circuit bench.circ.json', 'link serial: UART pic.UART ↔ fpga.uart',
    'serial TX: pic RF5 → fpga rx (pin J3)', 'serial TX: fpga tx (pin A3) → pic RF4', SIG_UART, 'Process "Check Bench" of bench.circ.json completed successfully.']);
  const s = await ok('simulate', { project: 'up', time_ns: 40e6 });
  const text = w => String.fromCharCode(...s.data.traffic.find(t => t.wire === w).bytes.map(b => b.byte));
  assert.deepEqual([text('serial_pic'), text('serial_fpga')], ['Hi from PIC24!\r\n', 'Hi from PIC24!\r\n']);
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  // emulated: the LCD its title and the echo; BTN0 held from 40 to 70 ms (debounced): the FPGA's message on its second row (its first 16
  // characters), its last byte (LF, 0x0A) on the LEDs D4 and D6
  const e = await ok('try_it', { bench: true, project: 'up', time_ns: 35e6, controls: [] });
  assert.deepEqual(e.data.boards.pic.lcd, ['PIC24 + FPGA    ', 'Hi from PIC24!  ']);
  const b = await ok('try_it', { bench: true, project: 'up', time_ns: 120e6, controls: [{ node: 'fpga', control: 'btn0', on: true, at_ns: 40e6 }, { node: 'fpga', control: 'btn0', on: false, at_ns: 70e6 }] });
  assert.deepEqual(b.data.boards.pic.lcd, ['PIC24 + FPGA    ', 'Hello from Silin']);
  assert.deepEqual(Object.entries(b.data.boards.pic.leds).filter(([, v]) => v > 0.5).map(([d]) => d), ['D4', 'D6']);
  assert.deepEqual([b.data.warnings, b.data.errors], [[], []]);
});

test('#5495 uart-fpga-esp32: its FPGA module uart-avr\'s; made with the MCP server, checked (no warning: 3.3 V on both sides), simulated (the ESP32\'s hello echoed into its console) and emulated (BTN0\'s message too)', async () => {
  const UE = path.join(ROOT, 'examples/uart-fpga-esp32');
  for (const f of fs.readdirSync(path.join(EX, 'fpga'))) assert.equal(fs.readFileSync(path.join(UE, 'fpga', f), 'utf8'), fs.readFileSync(path.join(EX, 'fpga', f), 'utf8'), f);
  const ex = await ok('list_examples', {});
  assert.equal(ex.text.split('\n').at(-7), 'uart-fpga-esp32: a multi-device example (the ESP32 DevKitC esp and the Digilent Basys2 fpga on its bench), 5 file(s)');
  await ok('new_project_from_example', { name: 'ue', example: 'uart-fpga-esp32' });
  const c = await ok('check_drawing', { project: 'ue', file: 'bench.circ.json' });
  assert.deepEqual(benchLines(c.text), ['Bench uart_fpga_esp32: 2 devices, 1 cable', 'node esp: ESP32 DevKitC, program esp/main.py, in MicroPython', '  UART2: UART 9600 baud 8N1, TX GPIO17, RX GPIO16',
    'node fpga: FPGA, module uart on basys2-250, in VHDL', '  uart: UART 9600 baud 8N1, TX tx (A3), RX rx (J3)', 'node bench: the bench, circuit bench.circ.json', 'link serial: UART esp.UART2 ↔ fpga.uart',
    'serial TX: esp GPIO17 → fpga rx (pin J3)', 'serial TX: fpga tx (pin A3) → esp GPIO16', SIG_UART, 'Process "Check Bench" of bench.circ.json completed successfully.']);
  // (its hello from its 4th line, 4 µs; each byte echoed, printed as it comes)
  const s = await ok('simulate', { project: 'ue', time_ns: 40e6 });
  assert.deepEqual([s.data.terminals, s.data.warnings, s.data.errors], [{ 'esp.repl': 'Hello from ESP32!\r\n' }, [], []]);
  assert.deepEqual(s.text.split('\n').slice(1, 5), ['serial_esp (esp.GPIO17 → fpga.rx, 9600 8N1): 19 byte(s), the first at 4.000 µs: "Hello from ESP32!\\r\\n"',
    'serial_fpga (fpga.tx → esp.GPIO16, 9600 8N1): 19 byte(s), the first at 1000.160 µs: "Hello from ESP32!\\r\\n"', 'terminal esp.repl: "Hello from ESP32!\\r\\n"', 'ESP32 esp: MicroPython in a Worker (Atomics)']);
  // emulated: BTN0 held from 40 to 70 ms (debounced): the FPGA's message in the ESP32's console too, its LEDs the last byte (LF)
  const b = await ok('try_it', { bench: true, project: 'ue', time_ns: 120e6, controls: [{ node: 'fpga', control: 'btn0', on: true, at_ns: 40e6 }, { node: 'fpga', control: 'btn0', on: false, at_ns: 70e6 }] });
  assert.deepEqual([b.data.terminals, b.data.boards.fpga.leds, b.data.warnings, b.data.errors], [{ 'esp.repl': 'Hello from ESP32!\r\nHello from Silinx!\r\n' }, [0, 1, 0, 1, 0, 0, 0, 0], [], []]);
});

test('#6646 uart-fpga-microbit: its FPGA module uart-avr\'s; made with the MCP server, checked (no warning), simulated (the micro:bit\'s hello echoed, its heart turned over) and emulated (BTN0\'s message too); its console none, its uart on its pins', async () => {
  const UM = path.join(ROOT, 'examples/uart-fpga-microbit');
  for (const f of fs.readdirSync(path.join(EX, 'fpga'))) assert.equal(fs.readFileSync(path.join(UM, 'fpga', f), 'utf8'), fs.readFileSync(path.join(EX, 'fpga', f), 'utf8'), f);
  const ex = await ok('list_examples', {});
  assert.equal(ex.text.split('\n').at(-6), 'uart-fpga-microbit: a multi-device example (the BBC micro:bit v2 microbit and the Digilent Basys2 fpga on its bench), 5 file(s)');
  await ok('new_project_from_example', { name: 'umb', example: 'uart-fpga-microbit' });
  const c = await ok('check_drawing', { project: 'umb', file: 'bench.circ.json' });
  assert.deepEqual(benchLines(c.text), ['Bench uart_fpga_microbit: 2 devices, 1 cable', 'node microbit: BBC micro:bit v2, program microbit/main.py, in MicroPython', '  UART: UART 9600 baud 8N1, TX P1, RX P2',
    'node fpga: FPGA, module uart on basys2-250, in VHDL', '  uart: UART 9600 baud 8N1, TX tx (A3), RX rx (J3)', 'node bench: the bench, circuit bench.circ.json', 'link serial: UART microbit.UART ↔ fpga.uart',
    'serial TX: microbit P1 → fpga rx (pin J3)', 'serial TX: fpga tx (pin A3) → microbit P2', SIG_UART, 'Process "Check Bench" of bench.circ.json completed successfully.']);
  const heart = s => s.data.boards.microbit.brightness.join('');
  const s = await ok('simulate', { project: 'umb', time_ns: 40e6 });
  assert.deepEqual([s.data.terminals, s.data.warnings, s.data.errors], [{ 'microbit.repl': '' }, [], []]);
  assert.deepEqual(s.text.split('\n').slice(1, 5), ['serial_microbit (microbit.P1 → fpga.rx, 9600 8N1): 27 byte(s), the first at 5.000 µs: "Hello from the micro:bit!\\r\\n"',
    'serial_fpga (fpga.tx → microbit.P2, 9600 8N1): 27 byte(s), the first at 1001.160 µs: "Hello from the micro:bit!\\r\\n"', 'terminal microbit.repl: ""', 'BBC micro:bit v2 microbit: MicroPython in a Worker (Atomics)']);
  // emulated: BTN0 held from 40 to 70 ms: the FPGA's message a second line, the heart small (the first), then big again; its LEDs the last byte (LF)
  const b = await ok('try_it', { bench: true, project: 'umb', time_ns: 120e6, controls: [{ node: 'fpga', control: 'btn0', on: true, at_ns: 40e6 }, { node: 'fpga', control: 'btn0', on: false, at_ns: 70e6 }] });
  assert.deepEqual([heart(b), b.data.boards.fpga.leds, b.data.warnings, b.data.errors], ['0909099999999990999000900', [0, 1, 0, 1, 0, 0, 0, 0], [], []]);
});

test('#5581 uart-avr\'s nodes run alone with the MCP server: the FPGA with a terminal in the Uno\'s place (a byte typed, echoed), the Uno with one on its Serial (its hello); Emulation Properties\' nodes run by the emulation; refusals', async () => {
  await ok('new_project_from_example', { name: 'un', example: 'uart-avr' });
  const warnF = 'link serial: uno is not run, its end fpga.uart is the terminal serial here (9600 baud, 8N1)';
  const f = await ok('simulate', { project: 'un', top: '#fpga', time_ns: 5e6, type: { serial: 'A' } });
  assert.deepEqual([f.data.nodes, f.data.terminals, f.data.warnings, f.data.errors], [['fpga', 'serial'], { serial: 'A' }, [`WARNING: Simulate Node fpga: ${warnF}`], []]);
  assert.equal(f.text.split('\n')[0], `WARNING: Simulate Node fpga: ${warnF}`);
  // (the document named, the same)
  const g = await ok('simulate', { project: 'un', top: 'bench.circ.json#fpga', time_ns: 5e6, type: { serial: 'A' } });
  assert.deepEqual(g.data.terminals, { serial: 'A' });
  const u = await ok('simulate', { project: 'un', top: '#uno', time_ns: 30e6 });
  assert.deepEqual([u.data.nodes, u.data.terminals, u.data.warnings], [['uno', 'serial'], { serial: 'Hello from Arduino!\r\n' }, ['WARNING: Simulate Node uno: link serial: fpga is not run, its end uno.Serial is the terminal serial here (9600 baud, 8N1)']]);
  // (both: the System as it is, no warning)
  const b = await ok('simulate', { project: 'un', top: '#uno,fpga', time_ns: 30e6 });
  assert.deepEqual([b.data.nodes, b.data.terminals, b.data.warnings], [['uno', 'fpga'], {}, []]);
  // the Try it Properties: the FPGA alone, in silinx.json; the emulation (controls) runs it, the simulation every node
  const p = await ok('set_process_properties', { project: 'un', try_nodes: ['fpga'] });
  assert.deepEqual([p.text, p.data], ['un: The bench\'s Try it runs fpga.', { project: 'un', tryNodes: ['fpga'], tryModels: {} }]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'ws', 'un', 'silinx.json'), 'utf8')).system, { emulate: { nodes: ['fpga'] } });
  const e = await ok('try_it', { bench: true, project: 'un', time_ns: 20e6, controls: [] });
  assert.deepEqual([e.data.nodes, Object.keys(e.data.boards), e.data.warnings], [['fpga', 'serial'], ['fpga'], [`WARNING: Try it: bench: ${warnF}`]]);
  const s = await ok('simulate', { project: 'un', time_ns: 1e6 });
  assert.deepEqual([s.data.nodes, s.data.warnings], [undefined, []]);
  // ([] refused as the dialog refuses no device ticked, nothing written; null every node, #8617)
  const none = await call('set_process_properties', { project: 'un', try_nodes: [] });
  assert.deepEqual([none.isError, none.text], [true, 'set_process_properties: try_nodes: no node of uart_avr is chosen to run']);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'ws', 'un', 'silinx.json'), 'utf8')).system, { emulate: { nodes: ['fpga'] } });
  const all = await ok('set_process_properties', { project: 'un', try_nodes: null });
  assert.deepEqual([all.text, all.data], ['un: The bench\'s Try it runs every node.', { project: 'un', tryNodes: ['uno', 'fpga'], tryModels: {} }]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'ws', 'un', 'silinx.json'), 'utf8')).system, undefined);
  // refused
  const no = async (name, args, text) => { const r = await call(name, args); assert.deepEqual([r.isError, r.text], [true, text]); };
  await no('simulate', { project: 'un', top: '#x', time_ns: 1e6 }, 'simulate: top: x: no such node to run in uart_avr (its nodes: uno, fpga)');
  await no('set_process_properties', { project: 'un', try_nodes: ['x'] }, 'set_process_properties: try_nodes: x: no such node to run in uart_avr (its nodes: uno, fpga)');
  await no('set_process_properties', { project: 'un', try_nodes: ['fpga'], optimization: 'area' }, 'set_process_properties: try_nodes: the bench\'s, given alone (its FPGAs\' properties are not the project\'s)');
  await ok('new_project_from_example', { name: 'ug', example: 'gates-fpga' });
  // (a lone FPGA's its model, #8118: test/mcp-try-own-model.test.js)
  await no('set_process_properties', { project: 'ug', try_nodes: ['fpga'] }, 'set_process_properties: try_nodes: fpga: no such node to run in ug (its nodes: basys2)');
  await no('simulate', { project: 'ug', top: '#fpga', time_ns: 1e6 }, 'simulate: top: #fpga: the project \'ug\' has no bench of several devices');
});

test('#5581 an FPGA node\'s constraints file with the MCP server: check_constraints against its module and its board; a port that is not the module\'s, its exact error', async () => {
  await ok('new_project_from_example', { name: 'uk', example: 'uart-avr' });
  const c = await ok('check_constraints', { project: 'uk', file: 'fpga/uart.ucf' });
  assert.deepEqual([c.text.split('\n'), c.data.ok, c.data.errors, c.data.warnings], [['Started : "Check Constraints" of fpga/uart.ucf.', 'Process "Check Constraints" completed successfully'], true, [], []]);
  const ucf = fs.readFileSync(path.join(tmp, 'ws', 'uk', 'fpga/uart.ucf'), 'utf8');
  await rewrite(ok, { project: 'uk', path: 'fpga/uart.ucf', text: `${ucf}NET "nope" LOC = "B2" ;\n` });
  const w = await call('check_constraints', { project: 'uk', file: 'fpga/uart.ucf' });
  assert.deepEqual(w.text.split('\n'), ['Started : "Check Constraints" of fpga/uart.ucf.', 'ERROR:ConstraintSystem - "fpga/uart.ucf" Line 32: NET "nope" does not exist in the top module \'uart\' (no port named \'nope\')',
    'Process "Check Constraints" failed (1 error(s), 0 warning(s))']);
  assert.deepEqual([w.data.ok, w.data.warnings], [false, []]);
  // (the project has no constraints of its own: a System's are its nodes')
  const r = await call('check_constraints', { project: 'uk' });
  assert.deepEqual([r.isError, r.text], [true, 'check_constraints: the project \'uk\' has no constraints file: give file']);
});

test('#5581 Simulate Bench with the MCP server: the Simulation Properties (the FPGA alone, 60 ms, a stimulus file: a line typed, BTN0 pressed) set by set_process_properties and run by simulate; refusals', async () => {
  await ok('new_project_from_example', { name: 'us', example: 'uart-avr' });
  const stim = { format: 'silinx-stimulus', version: 1, type: [{ terminal: 'serial', text: 'A\n', at_ns: 2e6 }],
    controls: [{ node: 'fpga', control: 'btn0', on: true, at_ns: 10e6 }, { node: 'fpga', control: 'btn0', on: false, at_ns: 30e6 }] };
  await ok('write_file', { project: 'us', path: 'us.stim.json', text: JSON.stringify(stim, null, 2) });
  const p = await ok('set_process_properties', { project: 'us', simulation: { nodes: ['fpga'], ms: 60, stimulus: 'us.stim.json' } });
  assert.deepEqual([p.text, p.data], ['us: Simulate Bench runs fpga for 60 ms, its stimulus us.stim.json.',
    { project: 'us', simulation: { nodes: ['fpga'], ms: 60, stimulus: 'us.stim.json' } }]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'ws', 'us', 'silinx.json'), 'utf8')).system, { simulate: { nodes: ['fpga'], ms: 60, stimulus: 'us.stim.json' } });
  // simulate: the FPGA alone for 60 ms, the line echoed, BTN0's message
  const warn = 'WARNING: Simulate Node fpga: link serial: uno is not run, its end fpga.uart is the terminal serial here (9600 baud, 8N1)';
  const s = await ok('simulate', { project: 'us' });
  assert.deepEqual([s.data.nodes, s.data.time, s.data.stimulus, s.data.terminals, s.data.warnings], [['fpga', 'serial'], '60 ms', 'us.stim.json', { serial: 'A\nHello from Silinx!\r\n' }, [warn]]);
  // (time_ns given: its time; controls: Emulate Bench's, no stimulus)
  assert.equal((await ok('simulate', { project: 'us', time_ns: 5e6 })).data.time, '5 ms');
  assert.equal((await ok('try_it', { bench: true, project: 'us', time_ns: 5e6, controls: [] })).data.stimulus, undefined);
  // refusals: a step that cannot be; a file that is not one; the properties' own
  await ok('write_file', { project: 'us', path: 'us.stim.json', text: JSON.stringify({ ...stim, type: [{ terminal: 'nope', text: 'x' }] }) });
  const r = await call('simulate', { project: 'us' });
  assert.deepEqual([r.isError, r.text], [true, 'simulate: us.stim.json: type[0]: no terminal \'nope\' on the bench (serial)']);
  await ok('write_file', { project: 'us', path: 'us.stim.json', text: '{}' });
  assert.deepEqual((await call('simulate', { project: 'us' })).text, 'simulate: us.stim.json: not a stimulus file (its format is not \'silinx-stimulus\')');
  const no = async (simulation, text) => { const x = await call('set_process_properties', { project: 'us', simulation }); assert.deepEqual([x.isError, x.text], [true, `set_process_properties: ${text}`]); };
  await no({ ms: 0 }, 'simulation: its run\'s time: more than 0 and at most 10000 ms (10 s)');
  await no({ stimulus: 'none.stim.json' }, 'simulation: none.stim.json: no such file in the project');
  await no({ time: 5 }, 'simulation: { nodes, ms, stimulus, breakpoints, triggers, real }');
  await no({ nodes: [] }, 'simulation: no node of uart_avr is chosen to run');   // (as the dialog refuses no device ticked, #8617)
  // (every node, its default time, no stimulus: the setting left out)
  await ok('set_process_properties', { project: 'us', simulation: { nodes: null, ms: 100, stimulus: '' } });
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'ws', 'us', 'silinx.json'), 'utf8')).system, undefined);
});

test('#5612 #9827 an FPGA node emulated on its Post-Synthesis model with the MCP server: made first, made again once a source changed or was removed, said; its LEDs the byte typed as the RTL\'s; refusals', async () => {
  await ok('new_project_from_example', { name: 'um', example: 'uart-avr' });
  const p = await ok('set_process_properties', { project: 'um', try_nodes: ['fpga@postsynth'] });
  assert.deepEqual([p.text, p.data.tryNodes, p.data.tryModels], ['um: The bench\'s Try it runs fpga, fpga on its Post-Synthesis model.', ['fpga'], { fpga: 'postsynth' }]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'ws', 'um', 'silinx.json'), 'utf8')).system, { emulate: { nodes: ['fpga'], models: { fpga: 'postsynth' } } });
  // (its LEDs the last byte it received, LF, as the RTL's; its model's line, or none)
  const FIRST = 'Try it: bench: fpga\'s post-synthesis model was not made yet: its flow made it first.', AGAIN = 'Try it: bench: fpga\'s post-synthesis model was out of date: its flow made it again.';
  const tried = async (lines, why) => {
    const e = await ok('try_it', { bench: true, project: 'um', time_ns: 20e6, type: { serial: 'A\n' }, controls: [] });
    assert.deepEqual(e.text.split('\n').filter(l => /model was/.test(l)), lines, why);
    assert.deepEqual([e.data.nodes, e.data.terminals, e.data.boards.fpga.leds, e.data.warnings, e.data.errors], [['fpga', 'serial'], { serial: 'A\n' }, [0, 1, 0, 1, 0, 0, 0, 0],
      ['WARNING: Try it: bench: link serial: uno is not run, its end fpga.uart is the terminal serial here (9600 baud, 8N1)'], []], why);
  };
  const file = f => path.join(tmp, 'ws', 'um', f);
  await tried([FIRST], 'not made yet');
  await tried([], 'up to date');
  fs.appendFileSync(file('fpga/uart.vhd'), '-- changed\n');
  await tried([AGAIN], 'a source changed');
  await tried([], 'made again once');
  fs.writeFileSync(file('fpga/spare.vhd'), 'entity spare is end;\narchitecture a of spare is begin end;\n');
  await tried([AGAIN], 'a source new');
  fs.rmSync(file('fpga/spare.vhd'));
  await tried([AGAIN], 'a source removed, nothing else changed');
  // (made by run_process with its node: read as it is)
  fs.appendFileSync(file('fpga/uart.vhd'), '-- again\n');
  const m = await ok('run_process', { project: 'um', process: 'post_synthesis_model', node: 'fpga', toolchain: 'silinx' });
  assert.ok(m.text.includes('build/netgen/synthesis/uart_synthesis.vhd'), m.text);
  await tried([], 'made by run_process');
  const bad = async (try_nodes, text) => { const x = await call('set_process_properties', { project: 'um', try_nodes }); assert.deepEqual([x.isError, x.text], [true, `set_process_properties: ${text}`]); };
  await bad(['fpga@nope'], 'try_nodes: fpga: no model \'nope\' (its board\'s toolchain makes rtl, postsynth, posttrans, postmap, postpar)');
  await bad(['uno@postsynth'], 'try_nodes: uno: only an FPGA node has models');
  // (the node named alone: its RTL again)
  const r = await ok('set_process_properties', { project: 'um', try_nodes: ['fpga'] });
  assert.deepEqual(r.data.tryModels, {});
});

test('#5697 uart-fpga-pico: uart-avr\'s System with a Pico on CircuitPython; made with the MCP server, checked (no warning: 3.3 V on both sides), simulated (the Pico\'s hello echoed, its console the echo; the byte the FPGA read while the Pico booted) and emulated (BTN0\'s message on its console)', async () => {
  const UP = path.join(ROOT, 'examples/uart-fpga-pico');
  for (const f of fs.readdirSync(path.join(EX, 'fpga'))) assert.equal(fs.readFileSync(path.join(UP, 'fpga', f), 'utf8'), fs.readFileSync(path.join(EX, 'fpga', f), 'utf8'), f);
  process.env.SILINX_RP2040_CACHE ??= path.join((await import('node:os')).tmpdir(), 'silinx-rp2040');
  const ex = await ok('list_examples', {});
  assert.equal(ex.text.split('\n').at(-8), 'uart-fpga-pico: a multi-device example (the Raspberry Pi Pico pico and the Digilent Basys2 fpga on its bench), 5 file(s)');
  await ok('new_project_from_example', { name: 'upi', example: 'uart-fpga-pico' });
  const c = await ok('check_drawing', { project: 'upi', file: 'bench.circ.json' });
  assert.deepEqual(benchLines(c.text), ['Bench uart_fpga_pico: 2 devices, 1 cable', 'node pico: Raspberry Pi Pico, CircuitPython, program pico/code.py', '  UART0: UART 9600 baud 8N1, TX GP0, RX GP1',
    'node fpga: FPGA, module uart on basys2-250, in VHDL', '  uart: UART 9600 baud 8N1, TX tx (A3), RX rx (J3)', 'node bench: the bench, circuit bench.circ.json', 'link serial: UART pico.UART0 ↔ fpga.uart',
    'serial TX: pico GP0 → fpga rx (pin J3)', 'serial TX: fpga tx (pin A3) → pico GP1', SIG_UART, 'Process "Check Bench" of bench.circ.json completed successfully.']);
  const s = await ok('simulate', { project: 'upi', time_ns: 400e6 });
  const text = w => String.fromCharCode(...s.data.traffic.find(t => t.wire === w).bytes.map(b => b.byte));
  // (the FPGA's first byte the one it read while the Pico booted, its TX held low by the RP2040's pull-down at reset:
  // echoed, 0xFC, before the Pico's UART is on, as the boards do; the Pico's console never sees it)
  assert.deepEqual([text('serial_pico'), text('serial_fpga')], ['Hello from the Pico!\r\n', '\xfcHello from the Pico!\r\n']);
  assert.ok(s.data.traffic.find(t => t.wire === 'serial_fpga').bytes[0].t < 210e9);
  assert.equal(s.data.terminals['pico.repl'], 'code.py output:\r\necho: Hello from the Pico!\r\n');
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  // emulated: BTN0 held from 400 to 430 ms (debounced): the FPGA's message on the Pico's console
  const b = await ok('try_it', { bench: true, project: 'upi', time_ns: 480e6, controls: [{ node: 'fpga', control: 'btn0', on: true, at_ns: 400e6 }, { node: 'fpga', control: 'btn0', on: false, at_ns: 430e6 }] });
  assert.equal(b.data.terminals['pico.repl'], 'code.py output:\r\necho: Hello from the Pico!\r\necho: Hello from Silinx!\r\n');
  assert.deepEqual([b.data.warnings, b.data.errors], [[], []]);
});

test('#5894 the System examples renamed uart-fpga-<board>: their old names still make them (the MCP, a link, the server); an old name no alias of, refused as before', async () => {
  const { exampleName, EXAMPLE_ALIASES } = await import('../core/examples.js');
  assert.deepEqual(EXAMPLE_ALIASES, { 'uart-pic24': 'uart-fpga-pic24', 'uart-pico': 'uart-fpga-pico', 'uart-esp32': 'uart-fpga-esp32',
    ...Object.fromEntries(['gates', 'traffic', 'blinky', 'pong', 'stopwatch', 'clock', 'vga', 'isqrt', 'uart', 'micro80', 'lock'].map(n => [n, `${n}-fpga`])) });   // (the FPGA examples' old names, #6180)
  // (uart-pico and uart-esp32 the Pico's and the ESP32's own uart examples now, #5874, #6171: an example of the name opens,
  // not the alias)
  assert.deepEqual(['uart-pic24', 'uart-pico', 'uart-esp32', 'uart-fpga-pico', 'uart', 'uart-fpga', 'nothere'].map(exampleName), ['uart-fpga-pic24', 'uart-pico', 'uart-esp32', 'uart-fpga-pico', 'uart-fpga', 'uart-fpga', 'nothere']);
  for (const old of ['uart-pic24']) assert.ok(!fs.existsSync(path.join(ROOT, 'examples', old)), `${old}: no folder of its own now`);
  const P = await import('../server/projects.js');
  // (the MCP's new_project_from_example, by an old name: its System the new one's)
  await ok('new_project_from_example', { name: 'old_pic24', example: 'uart-pic24' });
  assert.ok(fs.existsSync(path.join(P.projectDir('old_pic24'), 'bench.circ.json')));
  // (uart-pico, uart-esp32: the Pico's and the ESP32's Board examples)
  await ok('new_project_from_example', { name: 'board_esp32', example: 'uart-esp32' });
  assert.ok(fs.existsSync(path.join(P.projectDir('board_esp32'), 'bench.circ.json')));
  await ok('new_project_from_example', { name: 'board_pico', example: 'uart-pico' });
  assert.ok(fs.existsSync(path.join(P.projectDir('board_pico'), 'bench.circ.json')));
  // (a link to an old name)
  const o = await ok('link', { action: 'open', link: '#open=example:uart-pic24', name: 'old_pic_link' });
  assert.ok(fs.existsSync(path.join(P.projectDir('old_pic_link'), 'bench.circ.json')), o.text);
  // (the server's store, its example's files)
  await P.createProject({ name: 'old_pic', template: 'uart-pic24' });
  assert.ok(fs.existsSync(path.join(P.projectDir('old_pic'), 'bench.circ.json')));
  assert.ok(P.exampleFiles('uart-pic24').files['pic/lcd_uart.c'].includes('uart-fpga-pic24 example'));
  await assert.rejects(P.createProject({ name: 'nope', template: 'uart-nothere' }), { message: 'unknown template \'uart-nothere\'' });
});
