// The Tang Nano 1K (#6984): its pins (Sipeed's schematic, pinout diagram and constraint files, Apicula's tangnano1k.cst) in the
// board data, all at 3.3 V, a project's constraints made from them as a CST (its keys pulled up), placed and routed by
// nextpnr-himbaechel-gowin and packed by gowin_pack (Silinx's port, Apicula's GW1NZ-1, its READY and DONE pins as GPIO: the .fs
// Apicula's byte for byte); the GW1NZ-1 in the device database, its IDCODE; the Board Emulator's places of its keys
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
import { TANG1K_P4, TANG1K_P5 } from '../core/boards-tangnano9k.js';
import { BOARDS } from '../core/boards.js';
import { PARTS as DEVICE_PARTS } from '../core/devices.js';
import { boardAutoAssign, boardConstraintsText, GOWIN_DEVICES, CST, runFlow, nextpnrGowinNode, yosysNode } from '../packages/silinx-fpga/src/node.js';

// its headers, pin 1 at the LCD connector's end (the schematic's P4 and P5)
const P4 = ['28', '27', '15', '16', '17', '18', '22', '23', '24', '10', '9', '11', '46', '45', '47', 'GND', 'GND', '5V', '5V', '13'];
const P5 = ['31', '30', '29', '19', '20', '34', '35', '42', '39', '38', '41', '40', 'BL_IO23', 'BL_IO26', 'BL_IO27', '3V3', '3V3', 'GND', 'GND', '44'];
const DEVICE = { family: 'gowin', part: 'gw1nz-1', package: 'qn48', speed: '-6' };
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const KEYS = ['13', '44'], RGB = ['9', '11', '10'];

test('the Tang Nano 1K in the board data: its clock, its keys, its RGB LED, the breadboard\'s on P4 and P5, the display\'s anodes where the RGB LED frees LD0..LD2\'s pins, the VGA on P4', () => {
  const b = findBoard('tangnano1k');
  assert.equal(b.name, 'Sipeed Tang Nano 1K');
  assert.deepEqual(b.device, DEVICE);
  assert.deepEqual(validateDevice(b.device), []);
  assert.deepEqual([TANG1K_P4, TANG1K_P5], [P4, P5]);
  // (each FPGA pin on one header pin once: the clock's P4_15, the RGB LED's, the keys' P4_20 and P5_20 among them; the BL702's
  // three GPIO drawn, not the FPGA's)
  const fpga = [...P4, ...P5].filter(p => /^\d+$/.test(p));
  assert.deepEqual([fpga.length, new Set(fpga).size, P4[14], P4[19], P5[19]], [29, 29, '47', '13', '44']);
  const pins = Object.fromEntries(b.resources.map(r => [r.name, r.pins]));
  const breadboard = { led: P5.slice(0, 8), sw: P5.slice(8, 12) };
  // (BTN3 on P4_13, CG on P4_2: an input on pin 27 nextpnr routes by a clock's wires, a warning)
  assert.deepEqual(pins, { clk: ['47'], rgb_n: RGB, ...breadboard, btn: [...KEYS, P4[0], P4[12]], seg: ['16', '17', '18', '22', '23', '24', '27'], dp: ['45'], an: [...P5.slice(0, 3), P4[2]] });
  // (the display's AN0..AN2 and the header's LD0..LD2 on the same three pins, the RGB LED LD0..LD2 then, #9792; no other pin twice)
  assert.equal(new Set(Object.values(pins).flat()).size, Object.values(pins).flat().length - 3);
  const own = (x) => { const r = x.resources.find(q => q.name === 'rgb_n'); return [r.pins, r.extra, r.group, r.shares]; };
  assert.deepEqual(own(b), [RGB, { activeLow: true }, 'LEDs', undefined]);
  const led = b.resources.find(r => r.name === 'led');
  assert.deepEqual([led.first, led.shares, b.resources.find(r => r.name === 'an').before], ['rgb_n', 'an', [...RGB, P4[2]]]);
  for (const n of ['seg', 'dp', 'an', 'btn']) assert.equal(b.resources.find(r => r.name === n).extra.activeLow, true, n);
  assert.equal(b.resources.find(r => r.name === 'led').extra.activeHigh, true);
  for (const r of b.resources) assert.equal(r.iostandard, 'LVCMOS33', r.name);
  assert.deepEqual(b.resources.filter(r => r.pull).map(r => [r.name, r.pull]), [['sw', 'down'], ['btn', 'up']]);
  const v = findBoard('tangnano1k-vga');
  assert.deepEqual([v.name, v.device], ['Sipeed Tang Nano 1K + VGA', DEVICE]);
  const vpins = Object.fromEntries(v.resources.map(r => [r.name, r.pins]));
  assert.deepEqual(own(v), [RGB, { activeLow: true }, 'LEDs', undefined]);
  // (SW4..SW7 and an adapter's UART on P5_3..P5_8, the LEDs' on the board without VGA, #10932; no pin twice)
  assert.deepEqual(vpins, { clk: ['47'], rgb_n: RGB, sw: [...breadboard.sw, ...P5.slice(2, 6)], rx: [P5[6]], tx: [P5[7]], btn: [...KEYS, P5[0], P5[1]], vga_red: P4.slice(0, 3), vga_green: P4.slice(3, 6), vga_blue: P4.slice(6, 8),
    vga_hsync: [P4[8]], vga_vsync: [P4[12]] });
  assert.equal(new Set(Object.values(vpins).flat()).size, Object.values(vpins).flat().length);
  assert.deepEqual(v.resources.filter(r => r.pull).map(r => [r.name, r.pull]), [['sw', 'down'], ['btn', 'up'], ['rx', 'up']]);
  // (verified: none but the clock; not: the breadboard's parts and the keys' levels)
  for (const r of [...b.resources, ...v.resources]) assert.equal(r.verified, r.name === 'clk', r.name);
  assert.equal(b.programmer.tools.openFPGALoader.board, 'tangnano1k');
  assert.equal(b.programmer.tools.openFPGALoader.webusb, undefined);
  assert.deepEqual(BOARDS.filter(x => /^tangnano/.test(x.id)).map(x => x.id), ['tangnano9k', 'tangnano9k-vga', 'tangnano20k', 'tangnano20k-vga', 'tangnano4k', 'tangnano4k-vga', 'tangnano1k', 'tangnano1k-vga']);
});

test('the GW1NZ-1: its device for nextpnr (GW1NZ-LV1QN48C6/I5) and gowin_pack (Apicula\'s GW1NZ-1, READY and DONE as GPIO), the device database\'s counts, its IDCODE', () => {
  assert.deepEqual(GOWIN_DEVICES['gw1nz-1/qn48-6'], { device: 'GW1NZ-LV1QN48C6/I5', family: 'GW1NZ-1', pack: { ready: true, done: true } });
  const d = DEVICE_PARTS.find(p => p.part === 'gw1nz-1');
  assert.deepEqual([d.family, d.luts, d.ffs, d.brams, d.multipliers, d.plls, d.maxUserIo, d.packages, d.speeds], ['gowin', 1152, 864, 4, 0, 1, 41, { qn48: { userIo: 41 } }, ['-6']]);
  assert.equal(idHex(GOWIN_IDCODES['gw1nz-1']), '0x0100681b');
});

// the keys (active low) on the breadboard's LD0 and LD1, a counter's top bit on DP (READY's pin, a GPIO)
const TOP = 'module top(input clk, input [1:0] btn, output [1:0] led, output dp);\n  reg [24:0] c = 0;\n  always @(posedge clk) c <= c + 1;\n  assign led = ~btn;\n  assign dp = c[24];\nendmodule\n';
const PORTS = [{ name: 'clk', dir: 'in', width: 1 }, { name: 'btn', dir: 'in', width: 2, msb: 1, lsb: 0 }, { name: 'led', dir: 'out', width: 2, msb: 1, lsb: 0 },
  { name: 'dp', dir: 'out', width: 1 }];
const io = (port, pins, std) => pins.map((p, i) => `IO_LOC "${port}[${i}]" ${p};\nIO_PORT "${port}[${i}]" IO_TYPE=${std};\n`).join('');
const CST_TEXT = name => `// CST for top 'top' on ${name} (gw1nz-1-6-qn48), generated by Silinx\n\nIO_LOC "clk" 47;\nIO_PORT "clk" IO_TYPE=LVCMOS33;\n`
  + `${io('btn', KEYS, 'LVCMOS33 PULL_MODE=UP')}${io('led', P5.slice(0, 2), 'LVCMOS33')}IO_LOC "dp" 45;\nIO_PORT "dp" IO_TYPE=LVCMOS33;\n// create_clock -name clk -period 37.037 [get_ports {clk}]\n`;
// (the .fs Apicula's gowin_pack 0.32 writes for the routed design, -d GW1NZ-1 --ready_as_gpio --done_as_gpio)
const ROUTED = '98fd4534ba0a49f07784d8f4fdf9d976b2c28637aae2cb2c8c56f4a38ea64f8e', APICULA = '4b943f42caa70baf44224d2f97980bc82a239a68fa510c7bda8c69f1d8a5a342';

test('a board\'s constraints as a CST on the Tang Nano 1K, its keys pulled up; read back the same', () => {
  const r = resolveBoard('tangnano1k');
  const { assignments, clocks, unmatched } = boardAutoAssign(PORTS, { name: r.board.name, device: r.device, resources: r.resources });
  assert.deepEqual(unmatched, []);
  const text = boardConstraintsText({ device: r.device, board: { ...r.board, resources: r.resources }, ports: PORTS, assignments, clocks, header: "UCF for top 'top' on Sipeed Tang Nano 1K (gw1nz-1-6-qn48), generated by Silinx" });
  assert.equal(text, CST_TEXT('Sipeed Tang Nano 1K'));
  assert.deepEqual(CST.read(text).clocks, [{ net: 'clk', period: 37.037 }]);
});

test('a project on the Tang Nano 1K: its .fs the GW1NZ-1\'s, Apicula\'s byte for byte; no warnings', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'silinx-tangnano1k-'));
  try {
    await fs.mkdir(path.join(dir, 'src'));
    await fs.writeFile(path.join(dir, 'src/top.v'), TOP);
    const pj = { name: 'tn1', board: 'tangnano1k', device: DEVICE, top: 'top', files: [{ path: 'src/top.v', lang: 'verilog', role: 'design' }], constraints: 'constraints/top.cst' };
    await boardConstraints(dir, pj);
    const cst = await fs.readFile(path.join(dir, 'constraints/top.cst'), 'utf8');
    assert.equal(cst, CST_TEXT('Sipeed Tang Nano 1K'));
    const log = [], files = {};
    const io = { log: l => log.push(l), sources: () => [{ path: 'top.v', lang: 'verilog', text: TOP }], ucf: cst, ucfName: 'top.cst',
      yosys: yosysNode, nextpnr: { gowin: nextpnrGowinNode() }, write: (n, d) => { files[n] = d; return `build/${n}`; }, read: n => files[n] ?? null, save: () => {} };
    const r = await runFlow({ top: 'top', family: 'gowin', device: 'gw1nz-1', pkg: 'qn48', speed: '-6', steps: ['synth', 'translate', 'par', 'bitgen'] }, io);
    assert.ok(r.ok, r.error);
    assert.deepEqual(log.filter(l => /warning/i.test(l)), []);
    assert.ok(r.report.par.constraintsMet);
    assert.deepEqual(r.report.par.fmax.map(f => [f.clock, f.constraint]), [['clk', 27]]);
    assert.ok(log.includes('Netlist of <top> read; constraints: top.cst, 6 pin location(s), 1 PERIOD constraint(s).'), log.join('\n'));
    // (nextpnr's BANDGAP, which gowin_pack writes no fuses for)
    assert.ok(log.some(l => /^ {2}BANDGAP: 1 out of 1 100%$/.test(l)), log.join('\n'));
    assert.equal(sha(files['open/routed.json'] ?? ''), ROUTED);
    assert.equal(sha(files['top.fs']), APICULA);
    const info = gowinFsInfo(new TextDecoder().decode(files['top.fs']));
    assert.deepEqual([idHex(info.idcode), info.frames], ['0x0100681b', 290]);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('the Board Emulator\'s places on the Tang Nano 1K: the power switch, the keys KEY_A and KEY_B, each wired to its button', async () => {
  const { tangnano1kPlaces } = await import('../web/js/emulator-tangnano1k.js');
  const q = tangnano1kPlaces(findBoard('tangnano1k'));
  // (its own LEDs colours, #10299: numbered after the breadboard's eight)
  assert.deepEqual(q.filter(p => p.kind === 'led').map(p => [p.part, p.k, p.colour]), [['rgb_n0', 0, 'red'], ['rgb_n1', 1, 'green'], ['rgb_n2', 2, 'blue']]);
  assert.deepEqual(q.filter(p => p.kind === 'led').map(p => p.num), [8, 9, 10]);
  assert.deepEqual(q.filter(p => p.kind === 'btn').map(p => [p.part, p.k]), [['btn0', 0], ['btn1', 1]]);
  assert.deepEqual(q.filter(p => p.kind === 'port').map(p => [p.res, p.k]), [['btn', 0], ['btn', 1]]);
  // (KEY_B by P5, the top edge; KEY_A by P4, the bottom; both at the USB-C's end, the left)
  const keys = q.filter(p => p.kind === 'btn');
  assert.ok(keys.every(p => p.x < 60) && keys[0].y > 240 && keys[1].y < 100);
  assert.equal(q.filter(p => p.kind === 'power').length, 1);
});
