// The Tang Primer 20K (#6642): its pins (Sipeed's constraint file, LiteX's board and its Dock's Pmods) in the board data, a
// project's constraints made from them as a CST with each pin's I/O standard (the keys S1..S4 and the DIP switch in the DDR3's
// banks, at 1.5 V), placed and routed by nextpnr-himbaechel-gowin and packed by gowin_pack (Silinx's port, the GW2A-18C); the
// GW2A-18C in the device database (Gowin's DS102); its IDCODE
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import './ui/core-hooks.js';
import { findPart, findBoard, resolveBoard, validateDevice, partsOfFamily } from '../server/devices.js';
import { boardConstraints } from '../server/projects.js';
import { GOWIN_IDCODES, gowinFsInfo, idHex } from '../core/open-bitstream.js';
import { PRIMER20K_PMODS } from '../core/boards-tangnano9k.js';
import { BOARDS } from '../core/boards.js';
import { boardAutoAssign, boardConstraintsText, resourcesOf, GOWIN_PARTS, GOWIN_DEVICES, CST, runFlow, nextpnrGowinNode, yosysNode } from '../packages/silinx-fpga/src/node.js';

// the Dock's Pmods (basics-graphics-music's GPIO_0..3) and the board's own pins (Sipeed's CST, LiteX's keys)
const [P0, P1, P2, P3] = [['P6', 'T7', 'P8', 'T9', 'T6', 'R8', 'T8', 'P9'], ['P11', 'R11', 'M15', 'J16', 'T11', 'T12', 'M14', 'J14'],
  ['D14', 'B14', 'B13', 'B12', 'E15', 'A15', 'A14', 'C12'], ['A11', 'N6', 'N9', 'L9', 'B11', 'D11', 'N7', 'N8']];
const OWN = { clk: ['H11'], led_n: ['L16', 'L14', 'N16', 'N14', 'A13', 'C13'], rst_n: ['T10'], btn_n: ['T3', 'T2', 'D7', 'C7'], dip_n: ['E9', 'E8', 'T4', 'T5'], rx: ['T13'], tx: ['M11'] };
const DEVICE = { family: 'gowin', part: 'gw2a-18c', package: 'pg256', speed: '-8' };

test('the Tang Primer 20K in the board data: its own pins, the breadboard\'s on its Dock\'s Pmods, the VGA on Pmods 2 and 3', () => {
  const b = findBoard('tangprimer20k');
  assert.equal(b.name, 'Sipeed Tang Primer 20K');
  assert.deepEqual(b.device, DEVICE);
  assert.deepEqual(validateDevice(b.device), []);
  assert.deepEqual(PRIMER20K_PMODS, [P0, P1, P2, P3]);
  const pins = Object.fromEntries(b.resources.map(r => [r.name, r.pins]));
  const breadboard = { led: P0, sw: P1, btn: P2.slice(0, 4) };
  assert.deepEqual(pins, { ...OWN, ...breadboard, seg: [...P2.slice(4), ...P3.slice(0, 3)], dp: [P3[3]], an: P3.slice(4) });
  assert.equal(new Set(Object.values(pins).flat()).size, Object.values(pins).flat().length);
  // (its own switches, keys and LEDs first for a top with SW_LOW, BTN_LOW, LED_LOW, #8479, #8481; the Pmods' active high, as
  // they are)
  assert.deepEqual(['sw', 'btn', 'led'].map(n => b.resources.find(r => r.name === n).first), ['dip_n', 'btn_n', 'led_n']);
  for (const n of ['led_n', 'rst_n', 'btn_n', 'dip_n', 'seg', 'dp', 'an']) assert.equal(b.resources.find(r => r.name === n).extra.activeLow, true, n);
  assert.deepEqual(['sw', 'btn', 'led'].map(n => [b.resources.find(r => r.name === n).extra, b.resources.find(r => r.name === n).pull]), [[undefined, undefined], [{ activeHigh: true }, undefined], [{ activeHigh: true }, undefined]]);
  // (the keys S1..S4 and the DIP switch in the DDR3's banks 4 and 6, at 1.5 V; the rest 3.3 V)
  assert.deepEqual(b.resources.filter(r => r.iostandard === 'LVCMOS15').map(r => r.name), ['btn_n', 'dip_n']);
  assert.ok(b.resources.filter(r => r.iostandard !== 'LVCMOS15').every(r => r.iostandard === 'LVCMOS33'));
  const v = findBoard('tangprimer20k-vga');
  assert.deepEqual([v.name, v.device], ['Sipeed Tang Primer 20K + VGA', DEVICE]);
  const vpins = Object.fromEntries(v.resources.map(r => [r.name, r.pins]));
  assert.deepEqual(vpins, { ...OWN, ...breadboard, vga_red: P2.slice(4, 7), vga_green: [P2[7], P3[0], P3[1]], vga_blue: P3.slice(2, 4), vga_hsync: [P3[4]], vga_vsync: [P3[5]] });
  // (verified: Sipeed's own pins; not: the Pmods' parts and the DIP switch, from others' files)
  const unverified = n => ['dip_n', 'led', 'sw', 'btn', 'seg', 'dp', 'an'].includes(n) || /^vga_/.test(n);
  for (const r of [...b.resources, ...v.resources]) assert.equal(r.verified, !unverified(r.name), r.name);
  assert.deepEqual(b.programmer.tools.openFPGALoader.board, 'tangprimer20k');
  // (the Tang Primer 25K's boards after it: test/tangprimer25k.test.js)
  assert.deepEqual(BOARDS.filter(x => /^tangprimer20k/.test(x.id)).map(x => x.id), ['tangprimer20k', 'tangprimer20k-vga']);
});

test('the GW2A-18C in the device database: after the GW1NR-9C, its figures (Gowin\'s DS102); nextpnr\'s device; its IDCODE', () => {
  assert.deepEqual(partsOfFamily('gowin').map(p => p.part), GOWIN_PARTS);
  assert.deepEqual(GOWIN_PARTS, ['gw1nr-9c', 'gw2ar-18c', 'gw2a-18c', 'gw5a-25a', 'gw1nsr-4c', 'gw1nz-1']);
  assert.deepEqual(GOWIN_DEVICES['gw2a-18c/pg256-8'], { device: 'GW2A-LV18PG256C8/I7', family: 'GW2A-18C' });
  const p = findPart('gw2a-18c');
  assert.deepEqual([p.luts, p.ffs, p.brams, p.multipliers, p.plls, p.packages.pg256.userIo, p.speeds], [20736, 15552, 46, 48, 4, 207, ['-8']]);
  const res = Object.fromEntries(resourcesOf(p, 'pg256').map(r => [r.id, r.count]));
  assert.deepEqual([res.luts, res.ffs, res.ebr, res.mult, res.pll, res.iob], [20736, 15552, 46, 48, 4, 207]);
  assert.deepEqual(validateDevice({ part: 'gw2a-18c', package: 'pg256', speed: '-6' }), ["speed grade '-6' not available for gw2a-18c-pg256 (valid: -8)"]);
  assert.deepEqual(validateDevice({ part: 'gw2a-18c', package: 'qn88', speed: '-8' }).length, 1);
  assert.equal(idHex(GOWIN_IDCODES['gw2a-18c']), '0x0000081b');
});

const TOP = 'module top(input clk, input [3:0] btn_n, input [3:0] dip_n, output [5:0] led_n);\n  reg [23:0] c = 0;\n  always @(posedge clk) c <= c + 1;\n  assign led_n = ~{c[23:22], dip_n & btn_n};\nendmodule\n';
const PORTS = [{ name: 'clk', dir: 'in', width: 1 }, { name: 'btn_n', dir: 'in', width: 4, msb: 3, lsb: 0 }, { name: 'dip_n', dir: 'in', width: 4, msb: 3, lsb: 0 },
  { name: 'led_n', dir: 'out', width: 6, msb: 5, lsb: 0 }];
const io = (port, pins, std) => pins.map((p, i) => `IO_LOC "${port}[${i}]" ${p};\nIO_PORT "${port}[${i}]" IO_TYPE=${std};\n`).join('');
const CST_TEXT = name => `// CST for top 'top' on ${name} (gw2a-18c-8-pg256), generated by Silinx\n\nIO_LOC "clk" H11;\nIO_PORT "clk" IO_TYPE=LVCMOS33;\n`
  + `${io('btn_n', OWN.btn_n, 'LVCMOS15')}${io('dip_n', OWN.dip_n, 'LVCMOS15 PULL_MODE=UP')}${io('led_n', OWN.led_n, 'LVCMOS33')}// create_clock -name clk -period 37.037 [get_ports {clk}]\n`;

test('a board\'s constraints as a CST on the Tang Primer 20K, each pin\'s I/O standard the board\'s (1.5 V for the keys and the DIP switch, its pull-ups); read back the same', () => {
  const r = resolveBoard('tangprimer20k');
  const { assignments, clocks, unmatched } = boardAutoAssign(PORTS, { name: r.board.name, device: r.device, resources: r.resources });
  assert.deepEqual(unmatched, []);
  const text = boardConstraintsText({ device: r.device, board: { ...r.board, resources: r.resources }, ports: PORTS, assignments, clocks, header: "UCF for top 'top' on Sipeed Tang Primer 20K (gw2a-18c-8-pg256), generated by Silinx" });
  assert.equal(text, CST_TEXT('Sipeed Tang Primer 20K'));
  assert.deepEqual(CST.read(text).clocks, [{ net: 'clk', period: 37.037 }]);
});

test('a project on the Tang Primer 20K: its constraints/top.cst from the board, placed and routed at those pins, its .fs the GW2A-18C\'s; no warning', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'silinx-tangprimer20k-'));
  try {
    await fs.mkdir(path.join(dir, 'src'));
    await fs.writeFile(path.join(dir, 'src/top.v'), TOP);
    const pj = { name: 'tp', board: 'tangprimer20k', device: DEVICE, top: 'top', files: [{ path: 'src/top.v', lang: 'verilog', role: 'design' }], constraints: 'constraints/top.cst' };
    await boardConstraints(dir, pj);
    const cst = await fs.readFile(path.join(dir, 'constraints/top.cst'), 'utf8');
    assert.equal(cst, CST_TEXT('Sipeed Tang Primer 20K'));
    const log = [], files = {};
    const io = { log: l => log.push(l), sources: () => [{ path: 'top.v', lang: 'verilog', text: TOP }], ucf: cst, ucfName: 'top.cst',
      yosys: yosysNode, nextpnr: { gowin: nextpnrGowinNode() }, write: (n, d) => { files[n] = d; return `build/${n}`; }, read: n => files[n] ?? null, save: () => {} };
    const r = await runFlow({ top: 'top', family: 'gowin', device: 'gw2a-18c', pkg: 'pg256', speed: '-8', steps: ['synth', 'translate', 'par', 'bitgen'] }, io);
    assert.ok(r.ok, r.error);
    assert.deepEqual(log.filter(l => /^WARNING/.test(l)), []);
    assert.ok(r.report.par.constraintsMet);
    assert.deepEqual(r.report.par.fmax.map(f => [f.clock, f.constraint]), [['clk', 27]]);
    assert.ok(log.includes('Netlist of <top> read; constraints: top.cst, 15 pin location(s), 1 PERIOD constraint(s).'), log.join('\n'));
    const info = gowinFsInfo(new TextDecoder().decode(files['top.fs']));
    assert.equal(idHex(info.idcode), '0x0000081b');
    assert.equal(info.frames, 1358);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('the Board Emulator\'s places on the Tang Primer 20K: the keys S0..S4, the DIP switch\'s SW2..SW5 and LED0..LED5, each wired to its resource', async () => {
  const { tangprimer20kPlaces } = await import('../web/js/emulator-tangprimer20k.js');
  const q = tangprimer20kPlaces(findBoard('tangprimer20k'));
  const of = kind => q.filter(p => p.kind === kind).map(p => [p.res ?? p.part, p.k]);
  assert.deepEqual(of('btn'), [['rst_n', 0], ['btn_n', 0], ['btn_n', 1], ['btn_n', 2], ['btn_n', 3]]);
  assert.deepEqual(of('sw'), [0, 1, 2, 3].map(k => ['dip_n', k]));
  assert.deepEqual(of('led'), [0, 1, 2, 3, 4, 5].map(k => [`led_n${k}`, k]));
  // (LED0..LED5 numbered after the breadboard's 8 LEDs; the keys top to bottom down the left edge)
  assert.deepEqual(q.filter(p => p.kind === 'led').map(p => p.num), [8, 9, 10, 11, 12, 13]);
  const keys = q.filter(p => p.kind === 'btn');
  assert.ok(keys.every((p, i) => p.x < 60 && (!i || p.y > keys[i - 1].y)));
  assert.equal(q.filter(p => p.kind === 'power').length, 1);
});
