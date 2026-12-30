// The Tang Nano 4K (#6961): its pins (Sipeed's constraint files and pinout diagram, LiteX's board) in the board data, each at its
// bank's voltage (bank 3 at 1.8 V, bank 2 at 2.5 V, banks 0 and 1 at 3.3 V), a project's constraints made from them as a CST
// (its keys pulled up), placed and routed by nextpnr-himbaechel-gowin and packed by gowin_pack (Silinx's port, Apicula's GW1NS-4:
// the .fs Apicula's byte for byte); the GW1NSR-4C in the device database, its IDCODE; the Board Emulator's places of its keys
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
import { TANG4K_P6, TANG4K_P7, tang4kStandard } from '../core/boards-tangnano9k.js';
import { BOARDS } from '../core/boards.js';
import { PARTS as DEVICE_PARTS } from '../core/devices.js';
import { withoutClamp } from './gowin-fs-lib.mjs';
import { boardAutoAssign, boardConstraintsText, GOWIN_DEVICES, CST, runFlow, nextpnrGowinNode, yosysNode } from '../packages/silinx-fpga/src/node.js';

// its headers, pin 1 at the HDMI's end (LiteX's P6 and P7, the pinout diagram's pins)
const P6 = ['30', '29', '28', '27', '23', '22', '21', '20', '19', '18', '17', '13', '16', '9', '8', '33', '2', '1V8', 'GND', 'GND', '5V', '15'];
const P7 = ['31', '32', '34', '35', '10', '39', '40', '41', '42', '43', '47', '48', '1', '46', '44', '2V5', '3V3', '6', '3', '4', '7', '14'];
const DEVICE = { family: 'gowin', part: 'gw1nsr-4c', package: 'qn48', speed: '-6' };
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const KEYS = ['14', '15'];

test('the Tang Nano 4K in the board data: its clock, its keys, its LED, the display\'s point where it frees LD0\'s pin, the breadboard\'s on its headers P6 and P7, the VGA on P7', () => {
  const b = findBoard('tangnano4k');
  assert.equal(b.name, 'Sipeed Tang Nano 4K');
  assert.deepEqual(b.device, DEVICE);
  assert.deepEqual(validateDevice(b.device), []);
  assert.deepEqual([TANG4K_P6, TANG4K_P7], [P6, P7]);
  // (each FPGA pin on one header pin once: the QN48P's 39 user I/O but the clock's 45; the keys' on P6_22 and P7_22)
  const fpga = [...P6, ...P7].filter(p => /^\d+$/.test(p));
  assert.deepEqual([fpga.length, new Set(fpga).size, P6[21], P7[21]], [38, 38, '15', '14']);
  const pins = Object.fromEntries(b.resources.map(r => [r.name, r.pins]));
  const breadboard = { led: P6.slice(0, 8), sw: P6.slice(8, 12), btn: [...KEYS, P6[12], P6[15]] };
  assert.deepEqual(pins, { clk: ['45'], led_board: ['10'], ...breadboard, seg: ['44', '46', '43', '42', '41', '40', '39'], dp: [P6[0]], an: P7.slice(0, 4).reverse() });
  // (the display's point and the header's LD0 on one pin, the board's LED LD0 then, #9792; no other pin twice)
  assert.equal(new Set(Object.values(pins).flat()).size, Object.values(pins).flat().length - 1);
  const own = (x) => { const r = x.resources.find(q => q.name === 'led_board'); return [r.pins, r.extra, r.group, r.shares]; };
  assert.deepEqual(own(b), [['10'], { activeHigh: true }, 'LEDs', undefined]);
  const led = b.resources.find(r => r.name === 'led');
  assert.deepEqual([led.first, led.shares, b.resources.find(r => r.name === 'dp').before], ['led_board', 'dp', ['10']]);
  // (none of them a configuration pin: the MSPI's flash 1, 2, 47, 48, the JTAG's 3, 4, 6, 7, JTAGSEL_N 8, DONE 9)
  assert.deepEqual(Object.values(pins).flat().filter(p => ['1', '2', '47', '48', '3', '4', '6', '7', '8', '9'].includes(p)), []);
  for (const n of ['seg', 'dp', 'an', 'btn']) assert.equal(b.resources.find(r => r.name === n).extra.activeLow, true, n);
  assert.equal(b.resources.find(r => r.name === 'led').extra.activeHigh, true);
  // (each pin at its bank's voltage; the buttons pulled up, as Sipeed's keys)
  const std = (r, p) => r.pinIostandards?.[p] ?? r.iostandard;
  for (const r of b.resources) for (const p of r.pins) assert.equal(std(r, p), tang4kStandard(p), `${r.name} ${p}`);
  assert.deepEqual(['45', '10', '44', '30', '33', '35', '14', '17', '20'].map(tang4kStandard), ['LVCMOS33', 'LVCMOS33', 'LVCMOS33', 'LVCMOS25', 'LVCMOS25', 'LVCMOS25', 'LVCMOS18', 'LVCMOS18', 'LVCMOS18']);
  assert.deepEqual(b.resources.filter(r => r.pull).map(r => [r.name, r.pull]), [['sw', 'down'], ['btn', 'up']]);
  const v = findBoard('tangnano4k-vga');
  assert.deepEqual([v.name, v.device], ['Sipeed Tang Nano 4K + VGA', DEVICE]);
  const vpins = Object.fromEntries(v.resources.map(r => [r.name, r.pins]));
  assert.deepEqual(own(v), [['10'], { activeHigh: true }, 'LEDs', 'vga_green']);
  assert.deepEqual(vpins, { clk: ['45'], led_board: ['10'], ...breadboard, vga_red: P7.slice(0, 3), vga_green: P7.slice(3, 6), vga_blue: P7.slice(6, 8), vga_hsync: [P7[8]], vga_vsync: [P7[9]], rx: [P7[13]], tx: [P7[14]] });
  // (an adapter's UART, #10932, at its 3.3 V; no configuration pin, no other pin twice but the LED's)
  for (const n of ['rx', 'tx']) { const r = v.resources.find(q => q.name === n); assert.deepEqual([r.iostandard, r.pull], ['LVCMOS33', n === 'rx' ? 'up' : undefined], n); }
  assert.equal(new Set(Object.values(vpins).flat()).size, Object.values(vpins).flat().length - 1);
  // (verified: the clock, in Sipeed's and LiteX's files alike; not: the breadboard's parts and the keys' levels)
  for (const r of [...b.resources, ...v.resources]) assert.equal(r.verified, r.name === 'clk', r.name);
  assert.equal(b.programmer.tools.openFPGALoader.board, 'tangnano4k');
  assert.equal(b.programmer.tools.openFPGALoader.webusb, undefined);   // (the browser's JTAG does not program the GW1NSR-4C here)
  assert.deepEqual(BOARDS.filter(x => /^tangnano/.test(x.id)).map(x => x.id), ['tangnano9k', 'tangnano9k-vga', 'tangnano20k', 'tangnano20k-vga', 'tangnano4k', 'tangnano4k-vga', 'tangnano1k', 'tangnano1k-vga']);
});

test('the GW1NSR-4C: its device for nextpnr (GW1NSR-LV4CQN48PC6/I5) and gowin_pack (Apicula\'s GW1NS-4), the device database\'s counts, its IDCODE', () => {
  assert.deepEqual(GOWIN_DEVICES['gw1nsr-4c/qn48-6'], { device: 'GW1NSR-LV4CQN48PC6/I5', family: 'GW1NS-4' });
  const d = DEVICE_PARTS.find(p => p.part === 'gw1nsr-4c');
  assert.deepEqual([d.family, d.luts, d.ffs, d.brams, d.multipliers, d.plls, d.maxUserIo, d.packages, d.speeds], ['gowin', 4608, 3456, 10, 16, 2, 39, { qn48: { userIo: 39 } }, ['-6']]);
  assert.equal(idHex(GOWIN_IDCODES['gw1nsr-4c']), '0x0100981b');
});

// the keys (active low) on the board's LED and the breadboard's LD1, a counter's top bit on DP (P6_1)
const TOP = 'module top(input clk, input [1:0] btn, output [1:0] led, output dp);\n  reg [24:0] c = 0;\n  always @(posedge clk) c <= c + 1;\n  assign led = ~btn;\n  assign dp = c[24];\nendmodule\n';
const PORTS = [{ name: 'clk', dir: 'in', width: 1 }, { name: 'btn', dir: 'in', width: 2, msb: 1, lsb: 0 }, { name: 'led', dir: 'out', width: 2, msb: 1, lsb: 0 },
  { name: 'dp', dir: 'out', width: 1 }];
const io = (port, pins, std) => pins.map((p, i) => `IO_LOC "${port}[${i}]" ${p};\nIO_PORT "${port}[${i}]" IO_TYPE=${std};\n`).join('');
const CST_TEXT = name => `// CST for top 'top' on ${name} (gw1nsr-4c-6-qn48), generated by Silinx\n\nIO_LOC "clk" 45;\nIO_PORT "clk" IO_TYPE=LVCMOS33;\n`
  + `${io('btn', KEYS, 'LVCMOS18 PULL_MODE=UP')}IO_LOC "led[0]" 10;\nIO_PORT "led[0]" IO_TYPE=LVCMOS33;\nIO_LOC "led[1]" 29;\nIO_PORT "led[1]" IO_TYPE=LVCMOS25;\nIO_LOC "dp" 30;\nIO_PORT "dp" IO_TYPE=LVCMOS25;\n// create_clock -name clk -period 37.037 [get_ports {clk}]\n`;
// (the .fs Apicula's gowin_pack 0.32 writes for the routed design, -d GW1NS-4)
const ROUTED = 'f375fdc35ff0a88a7ac432740967b5a5bf0840126a6a0f6d72ab7de499258efb', APICULA = '3373e2bca9d3fcd9b2fd7fb3b4b60a15315a461fea51a503c232a17e2eb3cd10';

test('a board\'s constraints as a CST on the Tang Nano 4K, each pin at its bank\'s voltage, its keys pulled up; read back the same', () => {
  const r = resolveBoard('tangnano4k');
  const { assignments, clocks, unmatched } = boardAutoAssign(PORTS, { name: r.board.name, device: r.device, resources: r.resources });
  assert.deepEqual(unmatched, []);
  const text = boardConstraintsText({ device: r.device, board: { ...r.board, resources: r.resources }, ports: PORTS, assignments, clocks, header: "UCF for top 'top' on Sipeed Tang Nano 4K (gw1nsr-4c-6-qn48), generated by Silinx" });
  assert.equal(text, CST_TEXT('Sipeed Tang Nano 4K'));
  assert.deepEqual(CST.read(text).clocks, [{ net: 'clk', period: 37.037 }]);
});

test('a project on the Tang Nano 4K: its .fs the GW1NS-4\'s, Apicula\'s byte for byte; no warnings', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'silinx-tangnano4k-'));
  try {
    await fs.mkdir(path.join(dir, 'src'));
    await fs.writeFile(path.join(dir, 'src/top.v'), TOP);
    const pj = { name: 'tn4', board: 'tangnano4k', device: DEVICE, top: 'top', files: [{ path: 'src/top.v', lang: 'verilog', role: 'design' }], constraints: 'constraints/top.cst' };
    await boardConstraints(dir, pj);
    const cst = await fs.readFile(path.join(dir, 'constraints/top.cst'), 'utf8');
    assert.equal(cst, CST_TEXT('Sipeed Tang Nano 4K'));
    const log = [], files = {};
    const io = { log: l => log.push(l), sources: () => [{ path: 'top.v', lang: 'verilog', text: TOP }], ucf: cst, ucfName: 'top.cst',
      yosys: yosysNode, nextpnr: { gowin: nextpnrGowinNode() }, write: (n, d) => { files[n] = d; return `build/${n}`; }, read: n => files[n] ?? null, save: () => {} };
    const r = await runFlow({ top: 'top', family: 'gowin', device: 'gw1nsr-4c', pkg: 'qn48', speed: '-6', steps: ['synth', 'translate', 'par', 'bitgen'] }, io);
    assert.ok(r.ok, r.error);
    assert.deepEqual(log.filter(l => /warning/i.test(l)), []);
    assert.ok(r.report.par.constraintsMet);
    assert.deepEqual(r.report.par.fmax.map(f => [f.clock, f.constraint]), [['clk', 27]]);
    assert.ok(log.includes('Netlist of <top> read; constraints: top.cst, 6 pin location(s), 1 PERIOD constraint(s).'), log.join('\n'));
    assert.equal(sha(files['open/routed.json'] ?? ''), ROUTED);
    // (#11835: its inputs' PCI clamp on, off in Apicula 0.32)
    assert.equal(sha(await withoutClamp(files['top.fs'], files['open/routed.json'], 'GW1NS-4')), APICULA);
    const info = gowinFsInfo(new TextDecoder().decode(files['top.fs']));
    assert.deepEqual([idHex(info.idcode), info.frames], ['0x0100981b', 510]);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('the Board Emulator\'s places on the Tang Nano 4K: the power switch, the keys KEY1 and KEY2, each wired to its button', async () => {
  const { tangnano4kPlaces } = await import('../web/js/emulator-tangnano4k.js');
  const q = tangnano4kPlaces(findBoard('tangnano4k'));
  // (its own LED, #10299: numbered after the breadboard's eight)
  assert.deepEqual(q.filter(p => p.kind === 'led').map(p => [p.part, p.k]), [['led_board', 0]]);
  assert.deepEqual(q.filter(p => p.kind === 'led').map(p => p.num), [8]);
  assert.deepEqual(q.filter(p => p.kind === 'btn').map(p => [p.part, p.k]), [['btn0', 0], ['btn1', 1]]);
  assert.deepEqual(q.filter(p => p.kind === 'port').map(p => [p.res, p.k]), [['btn', 0], ['btn', 1]]);
  // (KEY1 by P7, the top edge; KEY2 by P6, the bottom; both at the USB-C's end, the left)
  const keys = q.filter(p => p.kind === 'btn');
  assert.ok(keys.every(p => p.x < 60) && keys[0].y < 100 && keys[1].y > 240);
  assert.equal(q.filter(p => p.kind === 'power').length, 1);
});
