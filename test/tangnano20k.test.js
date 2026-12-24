// The Tang Nano 20K (#6641): its pins (Sipeed's constraint files and pinout diagram: its headers J5 and J6) in the board data,
// every bank at 3.3 V, the examples' display on J6 (its anodes on J5), their LEDs its own six then J5's, their switches on J5,
// BTN0 and BTN1 its S1 and S2 (#8770: a display or eight LEDs on J5, a project's anodes where they were before); the GW2AR-18C in the device database (Gowin's DS226, nextpnr's counts); a project's constraints made from
// them as a CST, placed and routed by nextpnr-himbaechel-gowin on the GW2A-18C, its .fs from gowin_pack (Silinx's port).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { findPart, findBoard, resolveBoard, validateDevice, partsOfFamily } from '../server/devices.js';
import { boardConstraints } from '../server/projects.js';
import { misplacedPorts } from '../core/board-constraints.js';
import { constraintsDiagnostics } from '../core/constraints-check.js';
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

test('the Tang Nano 20K in the board data: its own pins, the examples\' on its headers, each pin once but the display\'s anodes, LD2..LD5 of a breadboard\'s LEDs', () => {
  const b = findBoard('tangnano20k');
  assert.deepEqual([b.name, b.vendor, b.device], ['Sipeed Tang Nano 20K', 'Sipeed', { family: 'gowin', part: 'gw2ar-18c', package: 'qn88', speed: '-8' }]);
  assert.deepEqual(validateDevice(b.device), []);
  const pins = Object.fromEntries(b.resources.map(r => [r.name, r.pins]));
  assert.deepEqual(pins, {
    clk: ['4'], led_n: ['15', '16', '17', '18', '19', '20'], rx: ['70'], tx: ['69'], rgb_led: ['79'],
    led: [3, 4, 5, 6, 7, 8, 9, 10].map(J5), sw: [...[11, 12, 13, 17, 18, 19, 20].map(J5), J6(11)], btn: ['88', '87', J6(12), J6(13)],
    seg: [1, 2, 3, 4, 5, 8, 9].map(J6), dp: [J6(10)], an: [5, 6, 7, 8].map(J5),
  });
  const all = Object.values(pins).flat();
  // (#8770: the display's anodes on J5's LD2..LD5, `shares`, never on its own LEDs; no other pin twice; where they were before)
  assert.deepEqual(b.resources.filter(r => r.shares).map(r => [r.name, r.shares]), [['led', 'an']]);
  assert.deepEqual(b.resources.filter(r => r.before).map(r => [r.name, r.before]), [['an', ['18', '19', '20', '17']]]);
  assert.deepEqual(all.filter((p, i) => all.indexOf(p) !== i).sort(), [...pins.an].sort(), 'a pin twice');
  assert.deepEqual(pins.led.slice(2, 6), pins.an);
  // (every bank at 3.3 V; its own LEDs, the display's segments and anodes active low, the buttons high; the breadboard's
  // LEDs active high, after its own LED0..LED5 for a top with LED_LOW, #8481, #8770)
  assert.ok(b.resources.every(r => r.iostandard === 'LVCMOS33'));
  assert.equal(b.resources.find(r => r.name === 'led').first, 'led_n');
  for (const n of ['led_n', 'seg', 'dp', 'an']) assert.equal(b.resources.find(r => r.name === n).extra.activeLow, true, n);
  assert.deepEqual(b.resources.find(r => r.name === 'led').extra, { activeHigh: true });
  assert.equal(b.resources.find(r => r.name === 'btn').extra.activeHigh, true);
  assert.equal(b.resources.find(r => r.name === 'led_n').verified, true);   // (seen on a real board, #8770)
  // (the board's own verified by Sipeed's files; what is on its headers not)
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
const io = (name, pins, pull = '') => pins.map((p, i) => `IO_LOC "${name}[${i}]" ${p};\nIO_PORT "${name}[${i}]" IO_TYPE=LVCMOS33${pull};\n`).join('');
const CST_TEXT = name => `// CST for top 'top' on ${name} (gw2ar-18c-8-qn88), generated by Silinx\n\nIO_LOC "clk" 4;\nIO_PORT "clk" IO_TYPE=LVCMOS33;\n`
  + `${io('btn', ['88', '87'], ' PULL_MODE=DOWN')}${io('sw', ['55', '49', '86', '72'], ' PULL_MODE=DOWN')}${io('led_n', ['15', '16'])}${io('led', ['76', '80', '42', '41', '56', '54', '51', '48'])}`
  + '// create_clock -name clk -period 37.037 [get_ports {clk}]\n';

test('a board\'s constraints as a CST on the Tang Nano 20K, each pin LVCMOS33; read back the same', () => {
  const r = resolveBoard('tangnano20k');
  const { assignments, clocks, unmatched } = boardAutoAssign(PORTS, { name: r.board.name, device: r.device, resources: r.resources });
  assert.deepEqual(unmatched, []);
  const text = boardConstraintsText({ device: r.device, board: { ...r.board, resources: r.resources }, ports: PORTS, assignments, clocks, header: "UCF for top 'top' on Sipeed Tang Nano 20K (gw2ar-18c-8-qn88), generated by Silinx" });
  assert.equal(text, CST_TEXT('Sipeed Tang Nano 20K'));
  assert.deepEqual(CST.read(text).clocks, [{ net: 'clk', period: 37.037 }]);
});

// (#8770) its six LEDs first in an example's led, its display on J5: LEDs and display never on one pin; never one pin twice
const auto = (ports, more) => { const r = resolveBoard('tangnano20k'), b = { name: r.board.name, device: r.device, resources: r.resources }; return { board: b, ...boardAutoAssign(ports, b, more) }; };
const vec = (name, n) => ({ name, dir: 'out', width: n, msb: n - 1, lsb: 0 });
const at = (assignments, port) => Object.entries(assignments).filter(([n]) => n.startsWith(`${port}<`)).map(([, a]) => a.loc);
const OWN = ['15', '16', '17', '18', '19', '20'], AN = ['42', '41', '56', '54'], BEFORE = ['18', '19', '20', '17'], HEADER = ['76', '80', '42', '41', '56', '54', '51', '48'];
const LOW = { generics: ['LED_LOW'] };
const once = (r, what) => {
  const locs = Object.values(r.assignments).map(a => a.loc);
  assert.equal(new Set(locs).size, locs.length, `${what}: a pin twice`);
  assert.deepEqual(misplacedPorts(r.board, r.assignments), [], `${what}: each on its own part`);
};

test('#8770 Auto-assign on the Tang Nano 20K: an example\'s led its six LEDs then J5\'s, its display\'s an on J5', () => {
  // [ports, generics, { port: pins }, unmatched]
  for (const [ports, more, want, unmatched] of [
    [[vec('led', 8), vec('an', 4)], LOW, { led: [...OWN, '51', '48'], an: AN }, []],
    [[vec('an', 4), vec('led', 8)], LOW, { led: [...OWN, '51', '48'], an: AN }, []],
    [[vec('led', 8)], LOW, { led: [...OWN, '51', '48'] }, []],
    [[vec('leds', 2), vec('anodes', 4)], LOW, { leds: ['15', '16'], anodes: AN }, []],
    [[vec('led_n', 6), vec('an', 4)], {}, { led_n: OWN, an: AN }, []],
    // (no LED_LOW: J5's eight, active high; the display then on its anodes' pins before, as it was)
    [[vec('led', 8)], {}, { led: HEADER }, []],
    [[vec('led', 8), vec('an', 4)], {}, { led: HEADER, an: BEFORE }, []],
    [[vec('led', 2), vec('an', 4)], {}, { led: ['76', '80'], an: AN }, []],
    [[vec('led', 8), vec('led_n', 2), vec('an', 4)], {}, { led: HEADER, led_n: ['15', '16'], an: BEFORE }, []],
    // (all three: more than its pins; J5's LEDs the display leaves free, the others left, said)
    [[vec('led', 8), vec('led_n', 6), vec('an', 4)], {}, { led: ['76', '80', '51', '48'], led_n: OWN, an: AN }, ['led[4..]']],
  ]) {
    const r = auto(ports, more), what = `${ports.map(p => p.name)} ${JSON.stringify(more)}`;
    assert.deepEqual([Object.fromEntries(ports.map(p => [p.name, at(r.assignments, p.name)])), r.unmatched], [want, unmatched], what);
    once(r, what);
  }
  // (one-bit ports, an index in their names)
  const bit = name => ({ name, dir: 'out', width: 1, msb: null, lsb: null });
  const one = auto([vec('led', 8), bit('an0')]);
  assert.equal(one.assignments.an0.loc, '18');
  once(one, 'led, an0');
});

test('#8770 the display of a project made before, its anodes on LED2..LED5\'s lines: no part of another kind, its constraints as they are', () => {
  const r = resolveBoard('tangnano20k'), old = Object.fromEntries([...BEFORE.map((p, i) => [`an<${i}>`, { loc: p }]), ...['15', '16', '42', '41', '56', '54', '51', '48'].map((p, i) => [`led<${i}>`, { loc: p }])]);
  assert.deepEqual(misplacedPorts({ name: r.board.name, resources: r.resources }, old), []);
});

test('#8770 two ports on one pin: an error of Check Constraints, as on any other pin', () => {
  const r = resolveBoard('tangnano20k'), board = { name: r.board.name, device: r.device, resources: r.resources };
  const cst = nets => nets.map(([n, p]) => `IO_LOC "${n}" ${p};\nIO_PORT "${n}" IO_TYPE=LVCMOS33;\n`).join('');
  const check = text => constraintsDiagnostics('cst', text, { ports: [{ name: 'a', dir: 'out', width: 1 }, { name: 'b', dir: 'out', width: 1 }], top: 'top', device: r.device, board });
  assert.deepEqual(check(cst([['a', 17], ['b', 18]])), []);
  const twice = check(cst([['a', 17], ['b', 17]]));
  assert.equal(twice.length, 1, JSON.stringify(twice));
  assert.equal(twice[0].severity, 'error');
  assert.match(twice[0].message, /17/);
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
