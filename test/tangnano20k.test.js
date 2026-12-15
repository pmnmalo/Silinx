// The Tang Nano 20K (#6641): its pins (Sipeed's constraint files and pinout diagram: its headers J5 and J6) in the board data,
// every bank at 3.3 V, the examples' display on J6 (its anodes on LED2..LED5's lines), their LEDs and switches on J5, BTN0 and
// BTN1 its S1 and S2; the GW2AR-18C in the device database (Gowin's DS226, nextpnr's counts); a project's constraints made from
// them as a CST, placed and routed by nextpnr-himbaechel-gowin on the GW2A-18C, its .fs from gowin_pack (Silinx's port).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { findPart, findBoard, resolveBoard, validateDevice, partsOfFamily } from '../server/devices.js';
import { boardConstraints } from '../server/projects.js';
import { TANG20K_J5, TANG20K_J6 } from '../core/boards-tangnano9k.js';
import { boardAutoAssign, boardConstraintsText, resourcesOf, GOWIN_PARTS, CST, runFlow, nextpnrGowinNode, yosysNode } from '../packages/silinx-fpga/src/node.js';

const J5 = n => TANG20K_J5[n - 1], J6 = n => TANG20K_J6[n - 1];

test('the Tang Nano 20K\'s headers as its pinout diagram has them: J5 and J6, 20 pins each, pin 1 at the USB-C\'s end', () => {
  assert.deepEqual(TANG20K_J5, ['5V', 'GND', '76', '80', '42', '41', '56', '54', '51', '48', '55', '49', '86', '79', 'GND', '3V3', '72', '71', '53', '52']);
  assert.deepEqual(TANG20K_J6, ['73', '74', '75', '85', '77', '15', '16', '27', '28', '25', '26', '29', '30', '31', '17', '20', '19', '18', '3V3', 'GND']);
  // (the FPGA's pins on them: 34, each once; LED0..LED5's lines 15, 16, 17, 20, 19, 18)
  const io = [...TANG20K_J5, ...TANG20K_J6].filter(p => /^\d+$/.test(p));
  assert.deepEqual([io.length, new Set(io).size], [34, 34]);
  assert.deepEqual([6, 7, 15, 16, 17, 18].map(J6), ['15', '16', '17', '20', '19', '18']);
});

test('the Tang Nano 20K in the board data: its own pins, the examples\' on its headers, each pin once', () => {
  const b = findBoard('tangnano20k');
  assert.deepEqual([b.name, b.vendor, b.device], ['Sipeed Tang Nano 20K', 'Sipeed', { family: 'gowin', part: 'gw2ar-18c', package: 'qn88', speed: '-8' }]);
  assert.deepEqual(validateDevice(b.device), []);
  const pins = Object.fromEntries(b.resources.map(r => [r.name, r.pins]));
  assert.deepEqual(pins, {
    clk: ['4'], led_n: ['15', '16'], rx: ['70'], tx: ['69'], rgb_led: ['79'],
    led: [3, 4, 5, 6, 7, 8, 9, 10].map(J5), sw: [...[11, 12, 13, 17, 18, 19, 20].map(J5), J6(11)], btn: ['88', '87', J6(12), J6(13)],
    seg: [1, 2, 3, 4, 5, 8, 9].map(J6), dp: [J6(10)], an: ['18', '19', '20', '17'],
  });
  const all = Object.values(pins).flat();
  assert.equal(new Set(all).size, all.length, 'a pin twice');
  // (every bank at 3.3 V; its own LEDs, the display's segments and anodes active low, the buttons high; the breadboard's
  // LEDs active high, after its own LED0 and LED1 for a top with LED_LOW, #8481)
  assert.ok(b.resources.every(r => r.iostandard === 'LVCMOS33'));
  assert.equal(b.resources.find(r => r.name === 'led').first, 'led_n');
  for (const n of ['led_n', 'seg', 'dp', 'an']) assert.equal(b.resources.find(r => r.name === n).extra.activeLow, true, n);
  assert.deepEqual(b.resources.find(r => r.name === 'led').extra, { activeHigh: true });
  assert.equal(b.resources.find(r => r.name === 'btn').extra.activeHigh, true);
  // (the board's own verified by Sipeed's files; what is on its headers, or shares its LEDs' lines, not)
  assert.deepEqual(b.resources.filter(r => r.verified === false).map(r => r.name), ['led', 'sw', 'btn', 'seg', 'dp', 'an']);
  // (the WS2812's serial data line not an LED lit by its level: a WS2812, decoded, #8368)
  assert.deepEqual([b.resources.find(r => r.name === 'rgb_led').group, b.resources.find(r => r.name === 'rgb_led').extra], ['RGB LED', { ws2812: true }]);
  assert.deepEqual([b.programmer.preferred, b.programmer.tools.openFPGALoader.board, b.programmer.tools.openFPGALoader.verified, b.programmer.tools.openFPGALoader.webusb], ['openFPGALoader', 'tangnano20k', false, 'ft2232']);   // (its BL616 over WebUSB, #7134)
});

test('the GW2AR-18C in the device database: after the GW1NR-9C, a part of nextpnr\'s devices here, its figures', () => {
  assert.deepEqual(partsOfFamily('gowin').map(p => p.part), GOWIN_PARTS);
  assert.ok(GOWIN_PARTS.includes('gw2ar-18c'));
  const p = findPart('gw2ar-18c');
  assert.deepEqual([p.luts, p.ffs, p.distRamBits, p.brams, p.multipliers, p.plls, p.packages.qn88.userIo, p.speeds], [20736, 15552, 41472, 46, 48, 2, 66, ['-8']]);
  const res = Object.fromEntries(resourcesOf(p, 'qn88').map(r => [r.id, r.count]));
  assert.deepEqual([res.luts, res.ffs, res.ebr, res.mult, res.pll, res.iob], [20736, 15552, 46, 48, 2, 66]);
  assert.deepEqual(validateDevice({ part: 'gw2ar-18c', package: 'qn88', speed: '-6' }), ["speed grade '-6' not available for gw2ar-18c-qn88 (valid: -8)"]);
});

const TOP = 'module top(input clk, input [1:0] btn, input [3:0] sw, output [1:0] led_n, output [7:0] led);\n  reg [23:0] c = 0;\n  always @(posedge clk) c <= c + 1;\n  assign led_n = ~btn;\n  assign led = {c[23:20], sw};\nendmodule\n';
const PORTS = [{ name: 'clk', dir: 'in', width: 1 }, { name: 'btn', dir: 'in', width: 2, msb: 1, lsb: 0 }, { name: 'sw', dir: 'in', width: 4, msb: 3, lsb: 0 },
  { name: 'led_n', dir: 'out', width: 2, msb: 1, lsb: 0 }, { name: 'led', dir: 'out', width: 8, msb: 7, lsb: 0 }];
const io = (name, pins) => pins.map((p, i) => `IO_LOC "${name}[${i}]" ${p};\nIO_PORT "${name}[${i}]" IO_TYPE=LVCMOS33;\n`).join('');
const CST_TEXT = name => `// CST for top 'top' on ${name} (gw2ar-18c-8-qn88), generated by Silinx\n\nIO_LOC "clk" 4;\nIO_PORT "clk" IO_TYPE=LVCMOS33;\n`
  + `${io('btn', ['88', '87'])}${io('sw', ['55', '49', '86', '72'])}${io('led_n', ['15', '16'])}${io('led', ['76', '80', '42', '41', '56', '54', '51', '48'])}`
  + '// create_clock -name clk -period 37.037 [get_ports {clk}]\n';

test('a board\'s constraints as a CST on the Tang Nano 20K, each pin LVCMOS33; read back the same', () => {
  const r = resolveBoard('tangnano20k');
  const { assignments, clocks, unmatched } = boardAutoAssign(PORTS, { name: r.board.name, device: r.device, resources: r.resources });
  assert.deepEqual(unmatched, []);
  const text = boardConstraintsText({ device: r.device, board: { ...r.board, resources: r.resources }, ports: PORTS, assignments, clocks, header: "UCF for top 'top' on Sipeed Tang Nano 20K (gw2ar-18c-8-qn88), generated by Silinx" });
  assert.equal(text, CST_TEXT('Sipeed Tang Nano 20K'));
  assert.deepEqual(CST.read(text).clocks, [{ net: 'clk', period: 37.037 }]);
});

test('a project on the Tang Nano 20K: its constraints/top.cst from the board, placed and routed at those pins, its .fs; no warning', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'silinx-tangnano20k-'));
  try {
    await fs.mkdir(path.join(dir, 'src'));
    await fs.writeFile(path.join(dir, 'src/top.v'), TOP);
    const pj = { name: 'tn', board: 'tangnano20k', device: findBoard('tangnano20k').device, top: 'top', files: [{ path: 'src/top.v', lang: 'verilog', role: 'design' }], constraints: 'constraints/top.cst' };
    await boardConstraints(dir, pj);
    const cst = await fs.readFile(path.join(dir, 'constraints/top.cst'), 'utf8');
    assert.equal(cst, CST_TEXT('Sipeed Tang Nano 20K'));
    const log = [], files = {};
    const io = { log: l => log.push(l), sources: () => [{ path: 'top.v', lang: 'verilog', text: TOP }], ucf: cst, ucfName: 'top.cst',
      yosys: yosysNode, nextpnr: { gowin: nextpnrGowinNode() }, write: (n, d) => { files[n] = d; return `build/${n}`; }, read: n => files[n] ?? null, save: () => {} };
    const r = await runFlow({ top: 'top', family: 'gowin', device: 'gw2ar-18c', pkg: 'qn88', speed: '-8', steps: ['synth', 'translate', 'par', 'bitgen'] }, io);
    assert.ok(r.ok, r.error);
    // (the GW2A-18C's .fs: its configuration's rows, and nextpnr's BUFG on the clock passed over as Apicula's gowin_pack does)
    assert.equal(files['top.fs'].length, 4618782);
    assert.deepEqual(log.filter(l => /^WARNING/.test(l)), []);
    assert.ok(r.report.par.constraintsMet);
    assert.deepEqual(r.report.par.fmax.map(f => [f.clock, f.constraint]), [['clk', 27]]);
    assert.ok(log.includes('Netlist of <top> read; constraints: top.cst, 17 pin location(s), 1 PERIOD constraint(s).'), log.join('\n'));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
