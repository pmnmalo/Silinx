// The Tang Primer 25K (#6642): its pins (LiteX's board and its Dock, Sipeed's constraint files) in the board data, a project's
// constraints made from them as a CST (every bank at 3.3 V, the keys pulled down), placed and routed by nextpnr-himbaechel-gowin
// and packed by gowin_pack (Silinx's port, the GW5A-25A, #6864) with the Dock's LEDs on the FPGA's READY and DONE pins (their
// pack as GPIO, the .fs Apicula's byte for byte, but for the used pins' fuses, #11466); its IDCODE; the Board Emulator's places of its keys and LEDs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import './ui/core-hooks.js';
import { findBoard, resolveBoard, validateDevice } from '../server/devices.js';
import { boardConstraints } from '../server/projects.js';
import { GOWIN_IDCODES, gowinFsInfo, idHex } from '../core/open-bitstream.js';
import { PRIMER25K_PMODS, PRIMER25K_J3 } from '../core/boards-tangnano9k.js';
import { BOARDS } from '../core/boards.js';
import { boardAutoAssign, boardConstraintsText, GOWIN_DEVICES, CST, runFlow, nextpnrGowinNode, yosysNode } from '../packages/silinx-fpga/src/node.js';
import { asApicula032 } from './gowin-fs-lib.mjs';

// the Dock's Pmods J4, J5, J6 and its header J3's pins 1..10 (LiteX's TangPrimer25KDock), the board's own pins
const [J4, J5, J6] = [['G11', 'D11', 'B11', 'C11', 'G10', 'D10', 'B10', 'C10'], ['A11', 'E11', 'K11', 'L5', 'A10', 'E10', 'L11', 'K5'], ['F5', 'G7', 'H8', 'H5', 'G5', 'G8', 'H7', 'J5']];
const J3 = ['K2', 'K1', 'L1', 'L2', 'K4', 'J4', 'G1', 'G2', 'L3', 'L4'];
const OWN = { clk: ['E2'], led_dock: ['E8', 'D7'], btn_dock: ['H11', 'H10'], rx: ['B3'], tx: ['C3'] };
const DEVICE = { family: 'gowin', part: 'gw5a-25a', package: 'mg121', speed: '-1' };
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

test('the Tang Primer 25K in the board data: its own pins, the breadboard\'s on its Dock\'s Pmods and J3, the VGA on J6 and J3', () => {
  const b = findBoard('tangprimer25k');
  assert.equal(b.name, 'Sipeed Tang Primer 25K');
  assert.deepEqual(b.device, DEVICE);
  assert.deepEqual(validateDevice(b.device), []);
  assert.deepEqual([PRIMER25K_PMODS, PRIMER25K_J3.slice(0, 10)], [[J4, J5, J6], J3]);
  // (J3's 40 pins, its 11 and 12 none of the FPGA's; the others each a ball, none twice)
  assert.deepEqual([PRIMER25K_J3.length, PRIMER25K_J3.flatMap((p, i) => (p ? [] : [i + 1]))], [40, [11, 12]]);
  assert.equal(new Set(PRIMER25K_J3.filter(Boolean)).size, 38);
  const pins = Object.fromEntries(b.resources.map(r => [r.name, r.pins]));
  // (its btn J6's, not after its keys: S1's H11 a global clock's pin, #8479)
  const breadboard = { led: J4, sw: J5, btn: J6.slice(0, 4) };
  assert.deepEqual(pins, { ...OWN, ...breadboard, seg: [...J6.slice(4), ...J3.slice(0, 3)], dp: [J3[3]], an: J3.slice(4, 8) });
  assert.equal(new Set(Object.values(pins).flat()).size, Object.values(pins).flat().length);
  for (const n of ['seg', 'dp', 'an']) assert.equal(b.resources.find(r => r.name === n).extra.activeLow, true, n);
  assert.equal(b.resources.find(r => r.name === 'btn').first, undefined);
  for (const n of ['led_dock', 'btn_dock', 'led', 'btn']) assert.equal(b.resources.find(r => r.name === n).extra.activeHigh, true, n);
  // (every bank at 3.3 V; the keys pulled down, as Sipeed's reset)
  assert.ok(b.resources.every(r => r.iostandard === 'LVCMOS33'));
  assert.deepEqual(b.resources.filter(r => r.pull).map(r => [r.name, r.pull]), [['btn_dock', 'down'], ['sw', 'down'], ['btn', 'down']]);
  const v = findBoard('tangprimer25k-vga');
  assert.deepEqual([v.name, v.device], ['Sipeed Tang Primer 25K + VGA', DEVICE]);
  const vpins = Object.fromEntries(v.resources.map(r => [r.name, r.pins]));
  assert.deepEqual(vpins, { ...OWN, ...breadboard, vga_red: J6.slice(4, 7), vga_green: [J6[7], J3[0], J3[1]], vga_blue: J3.slice(2, 4), vga_hsync: [J3[4]], vga_vsync: [J3[5]],
    seg: ['G1', 'G2', 'L3', 'L4', 'F1', 'F2', 'A1'], dp: ['E1'], an: ['D1', 'E3', 'J2', 'J1'] });   // (#10933: J3's 7 to 10 and 15 to 22)
  // (verified: the clock and the UART, in Sipeed's and LiteX's files alike; not: the LEDs' and keys' levels, the breadboard's parts)
  const unverified = n => ['led_dock', 'btn_dock', 'led', 'sw', 'btn', 'seg', 'dp', 'an'].includes(n) || /^vga_/.test(n);
  for (const r of [...b.resources, ...v.resources]) assert.equal(r.verified, !unverified(r.name), r.name);
  assert.equal(b.programmer.tools.openFPGALoader.board, 'tangprimer25k');
  assert.equal(b.programmer.tools.openFPGALoader.webusb, 'ft2232');   // (#7043: the browser's JTAG loads the GW5A as openFPGALoader does)
  assert.deepEqual(BOARDS.filter(x => /^tangprimer/.test(x.id)).map(x => x.id), ['tangprimer20k', 'tangprimer20k-vga', 'tangprimer25k', 'tangprimer25k-vga']);
});

test('the GW5A-25A\'s device for nextpnr and gowin_pack: SSPI\'s pins, the CPU\'s, READY and DONE as GPIO (the Dock\'s clock and LEDs on them); its IDCODE', () => {
  assert.deepEqual(GOWIN_DEVICES['gw5a-25a/mg121-1'], { device: 'GW5A-LV25MG121NC1/I0', family: 'GW5A-25A', vopts: ['sspi_as_gpio'], pack: { sspi: true, cpu: true, ready: true, done: true } });
  assert.equal(idHex(GOWIN_IDCODES['gw5a-25a']), '0x0001281b');
});

// the Dock's keys on its LEDs (READY and DONE), a counter's top bit on the breadboard's LD0
const TOP = 'module top(input clk, input [1:0] btn_dock, output [1:0] led_dock, output [0:0] led);\n  reg [24:0] c = 0;\n  always @(posedge clk) c <= c + 1;\n  assign led_dock = btn_dock;\n  assign led = c[24];\nendmodule\n';
const PORTS = [{ name: 'clk', dir: 'in', width: 1 }, { name: 'btn_dock', dir: 'in', width: 2, msb: 1, lsb: 0 }, { name: 'led_dock', dir: 'out', width: 2, msb: 1, lsb: 0 },
  { name: 'led', dir: 'out', width: 1, msb: 0, lsb: 0 }];
const io = (port, pins, std) => pins.map((p, i) => `IO_LOC "${port}[${i}]" ${p};\nIO_PORT "${port}[${i}]" IO_TYPE=${std};\n`).join('');
const CST_TEXT = name => `// CST for top 'top' on ${name} (gw5a-25a-1-mg121), generated by Silinx\n\nIO_LOC "clk" E2;\nIO_PORT "clk" IO_TYPE=LVCMOS33;\n`
  + `${io('btn_dock', OWN.btn_dock, 'LVCMOS33 PULL_MODE=DOWN')}${io('led_dock', OWN.led_dock, 'LVCMOS33')}${io('led', J4.slice(0, 1), 'LVCMOS33')}// create_clock -name clk -period 20.000 [get_ports {clk}]\n`;
// (the .fs Apicula's gowin_pack 0.32 writes for the routed design, -d GW5A-25A --sspi_as_gpio --cpu_as_gpio --ready_as_gpio
// --done_as_gpio; without the last two its READY and DONE stay the configuration's, the .fs another)
const ROUTED = 'a1fe75910fc13b6ed8db32b6e494e898ce7b2ffcf5a619f98498d50cb898b421', APICULA = '9050fce6b5123c74f083ac3911d807be19bad158d082dbd3637573f70fe2727a';

test('a board\'s constraints as a CST on the Tang Primer 25K, its keys pulled down; read back the same', () => {
  const r = resolveBoard('tangprimer25k');
  const { assignments, clocks, unmatched } = boardAutoAssign(PORTS, { name: r.board.name, device: r.device, resources: r.resources });
  assert.deepEqual(unmatched, []);
  const text = boardConstraintsText({ device: r.device, board: { ...r.board, resources: r.resources }, ports: PORTS, assignments, clocks, header: "UCF for top 'top' on Sipeed Tang Primer 25K (gw5a-25a-1-mg121), generated by Silinx" });
  assert.equal(text, CST_TEXT('Sipeed Tang Primer 25K'));
  assert.deepEqual(CST.read(text).clocks, [{ net: 'clk', period: 20 }]);
});

test('a project on the Tang Primer 25K: its LEDs on READY and DONE, its .fs the GW5A-25A\'s, Apicula\'s byte for byte; one warning, nextpnr\'s', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'silinx-tangprimer25k-'));
  try {
    await fs.mkdir(path.join(dir, 'src'));
    await fs.writeFile(path.join(dir, 'src/top.v'), TOP);
    const pj = { name: 'tp', board: 'tangprimer25k', device: DEVICE, top: 'top', files: [{ path: 'src/top.v', lang: 'verilog', role: 'design' }], constraints: 'constraints/top.cst' };
    await boardConstraints(dir, pj);
    const cst = await fs.readFile(path.join(dir, 'constraints/top.cst'), 'utf8');
    assert.equal(cst, CST_TEXT('Sipeed Tang Primer 25K'));
    const log = [], files = {};
    const io = { log: l => log.push(l), sources: () => [{ path: 'top.v', lang: 'verilog', text: TOP }], ucf: cst, ucfName: 'top.cst',
      yosys: yosysNode, nextpnr: { gowin: nextpnrGowinNode() }, write: (n, d) => { files[n] = d; return `build/${n}`; }, read: n => files[n] ?? null, save: () => {} };
    const r = await runFlow({ top: 'top', family: 'gowin', device: 'gw5a-25a', pkg: 'mg121', speed: '-1', steps: ['synth', 'translate', 'par', 'bitgen'] }, io);
    assert.ok(r.ok, r.error);
    // (nextpnr's one net routed through the general routing, where its dedicated routing did not reach)
    assert.deepEqual(log.filter(l => /^WARNING/.test(l)), ["WARNING:Place - Failed to route net 'btn_dock_IBUF_I_1_O' from X2Y0/F5 to X36Y36/D1 using dedicated routing."]);
    assert.ok(r.report.par.constraintsMet);
    assert.deepEqual(r.report.par.fmax.map(f => [f.clock, f.constraint]), [['clk', 50]]);
    assert.ok(log.includes('Netlist of <top> read; constraints: top.cst, 6 pin location(s), 1 PERIOD constraint(s).'), log.join('\n'));
    assert.equal(sha(files['open/routed.json'] ?? ''), ROUTED);
    assert.equal(sha(await asApicula032(files['top.fs'], files['open/routed.json'])), APICULA);
    const info = gowinFsInfo(new TextDecoder().decode(files['top.fs']));
    assert.deepEqual([idHex(info.idcode), info.frames], ['0x0001281b', 11090]);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('the Board Emulator\'s places on the Tang Primer 25K: the keys S1 and S2, the LEDs READY and DONE, each wired to its resource', async () => {
  const { tangprimer25kPlaces } = await import('../web/js/emulator-tangprimer25k.js');
  const q = tangprimer25kPlaces(findBoard('tangprimer25k'));
  const of = kind => q.filter(p => p.kind === kind).map(p => [p.res ?? p.part, p.k]);
  assert.deepEqual(of('btn'), [['btn_dock', 0], ['btn_dock', 1]]);
  assert.deepEqual(of('led'), [['led_dock0', 0], ['led_dock1', 1]]);
  // (READY and DONE numbered after the breadboard's 8 LEDs; S1 over S2 at the right, the LEDs at the left)
  assert.deepEqual(q.filter(p => p.kind === 'led').map(p => p.num), [8, 9]);
  const keys = q.filter(p => p.kind === 'btn'), leds = q.filter(p => p.kind === 'led');
  assert.ok(keys.every(p => p.x > 900) && keys[0].y < keys[1].y && leds.every(p => p.x < 300) && leds[0].y < leds[1].y);
  assert.equal(q.filter(p => p.kind === 'power').length, 1);
});
