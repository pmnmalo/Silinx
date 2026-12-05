// The 7-series' boards (#3142, server/boards.js): the Digilent Basys 3 (xc7a35tcpg236-1) and Nexys A7 (xc7a100tcsg324-1),
// their pins from Digilent's master XDCs, an experimental family's (#1648); an example's project on them, its
// constraints an XDC of its top's ports.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import * as dev from '../server/devices.js';
import { BOARDS } from '../server/boards.js';
import { exampleProject, XC7_TARGETS, SPARTAN7_BOARDS } from './examples-lib.mjs';
import { XDC, boardAutoAssign, boardConstraintsText, experimentalDevice } from '../packages/silinx-fpga/src/parts.js';

let tmp;
// (its files in the device's folder, as the product's: #7013, #7200; a board's constraints of another format there too, #7303)
process.env.SILINX_DEVICE_FOLDERS = '1';
before(async () => { tmp = await scratchEnv('silinx-boards-xc7-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const board = id => BOARDS.find(b => b.id === id);
const pins = (b, name) => b.resources.find(r => r.name === name).pins;

test('the Basys 3 and the Nexys A7: their devices in the database, an experimental family, Digilent\'s XDCs their source', () => {
  for (const [id, device] of [['basys3', { family: 'artix7', part: 'xc7a35t', package: 'cpg236', speed: '-1' }], ['nexys-a7', { family: 'artix7', part: 'xc7a100t', package: 'csg324', speed: '-1' }]]) {
    const b = board(id);
    assert.deepEqual(b.device, device, id);
    assert.deepEqual(dev.validateDevice(b.device), [], id);
    assert.equal(experimentalDevice(b.device), true, id);
    assert.match(b.sourceUrl, /^https:\/\/github\.com\/Digilent\/digilent-xdc\/blob\/c8644a9fe31cc803789643124545d56b3bef4600\/(Basys-3|Nexys-A7-100T)-Master\.xdc$/);
    assert.deepEqual(b.xdc.config, { CONFIG_VOLTAGE: '3.3', CFGBVS: 'VCCO', 'BITSTREAM.GENERAL.COMPRESS': 'TRUE', 'BITSTREAM.CONFIG.CONFIGRATE': '33', CONFIG_MODE: 'SPIx4' });
    assert.equal(b.programmer.preferred, 'openFPGALoader');
    // every pin once, every resource transcribed (verified) and of the 3.3 V banks but the Nexys A7's SW8, SW9
    const all = b.resources.flatMap(r => r.pins);
    assert.equal(new Set(all).size, all.length, `${id}: a pin twice`);
    for (const r of b.resources) {
      assert.equal(r.verified, true, `${id} ${r.name}`);
      assert.equal(r.iostandard, 'LVCMOS33', `${id} ${r.name}`);
      assert.ok(r.pins.every(p => /^[A-Y]\d{1,2}$/.test(p)), `${id} ${r.name}`);
    }
  }
  assert.deepEqual(board('nexys-a7').resources.find(r => r.name === 'sw').pinIostandards, { T8: 'LVCMOS18', U8: 'LVCMOS18' });
  const p = dev.findPart('xc7a35t');
  assert.deepEqual([p.slices, p.luts, p.ffs, p.brams, p.dsp, p.packages.cpg236.userIo, p.webpack], [5200, 20800, 41600, 50, 90, 106, false]);
  assert.equal(dev.findFamily('artix7').experimental, true);
  assert.deepEqual(dev.resolveBoard('basys3').device, board('basys3').device);
});

test('the boards\' resources: the clock, 16 LEDs and switches, 5 buttons, the seven-segment display, the VGA, the UART', () => {
  const b3 = board('basys3'), a7 = board('nexys-a7');
  // (spot checks against the master XDCs: their first and last pins)
  assert.deepEqual([pins(b3, 'clk'), pins(a7, 'clk')], [['W5'], ['E3']]);
  assert.deepEqual([b3, a7].map(b => b.resources.find(r => r.name === 'clk').extra.period), ['10 ns', '10 ns']);
  assert.deepEqual([pins(b3, 'led').length, pins(b3, 'sw').length, pins(a7, 'led').length, pins(a7, 'sw').length], [16, 16, 16, 16]);
  assert.deepEqual([pins(b3, 'led')[0], pins(b3, 'led')[15], pins(b3, 'sw')[0], pins(b3, 'sw')[15]], ['U16', 'L1', 'V17', 'R2']);
  assert.deepEqual([pins(a7, 'led')[0], pins(a7, 'led')[15], pins(a7, 'sw')[0], pins(a7, 'sw')[15]], ['H17', 'V11', 'J15', 'V10']);
  assert.deepEqual(pins(b3, 'btn'), ['U18', 'T18', 'W19', 'U17', 'T17']);   // BTNC, BTNU, BTNL, BTND, BTNR
  assert.deepEqual(pins(a7, 'btn'), ['N17', 'M18', 'P17', 'P18', 'M17']);
  assert.deepEqual([pins(b3, 'seg'), pins(b3, 'dp'), pins(b3, 'an')], [['W7', 'W6', 'U8', 'V8', 'U5', 'V5', 'U7'], ['V7'], ['U2', 'U4', 'V4', 'W4']]);
  assert.deepEqual([pins(a7, 'seg'), pins(a7, 'dp'), pins(a7, 'an').length], [['T10', 'R10', 'K16', 'K13', 'P15', 'T11', 'L18'], ['H15'], 8]);
  // the VGA's 3/3/2 bits of the examples on the 4 bits' most significant ones
  for (const b of [b3, a7]) assert.deepEqual(['vga_red', 'vga_green', 'vga_blue', 'vga_hsync', 'vga_vsync'].map(n => pins(b, n).length), [3, 3, 2, 1, 1], b.id);
  assert.deepEqual([pins(b3, 'vga_red'), pins(b3, 'vga_blue'), pins(b3, 'vga_hsync')], [['H19', 'J19', 'N19'], ['K18', 'J18'], ['P19']]);
  assert.deepEqual([pins(a7, 'vga_red'), pins(a7, 'vga_blue'), pins(a7, 'vga_vsync')], [['B4', 'C5', 'A4'], ['D7', 'D8'], ['B12']]);
  assert.deepEqual([pins(b3, 'uart_rx'), pins(b3, 'uart_tx'), pins(a7, 'uart_rx'), pins(a7, 'uart_tx')], [['B18'], ['A18'], ['C4'], ['D4']]);
});

test('the examples\' ports on the boards: every one of them a pin, the XDC Vivado reads back, no port left out', () => {
  // (the ports of the examples' tops: gates, blinky, stopwatch, vga, uart)
  const bit = (name, width) => ({ name, dir: /^(led|seg|dp|an|vga_|tx)/.test(name) ? 'out' : 'in', width, msb: width > 1 ? width - 1 : null, lsb: width > 1 ? 0 : null });
  const ports = [bit('clk', 1), bit('sw', 8), bit('btn', 4), bit('led', 8), bit('seg', 7), bit('dp', 1), bit('an', 4),
    bit('vga_red', 3), bit('vga_green', 3), bit('vga_blue', 2), bit('vga_hsync', 1), bit('vga_vsync', 1), bit('rx', 1), bit('tx', 1)];
  for (const id of ['basys3', 'nexys-a7']) {
    const r = dev.resolveBoard(id);
    const b = { ...r.board, resources: r.resources };
    const { assignments, clocks, unmatched } = boardAutoAssign(ports, { ...b, device: r.device }, { byDirection: true });
    assert.deepEqual(unmatched, [], id);
    const text = boardConstraintsText({ device: r.device, board: b, ports, assignments, clocks, header: `UCF for top 'top' on ${b.name}` });
    const m = XDC.read(text);
    assert.equal(Object.keys(m.assignments).length, 45, id);
    assert.ok(Object.values(m.assignments).every(a => a.loc && a.iostandard === 'LVCMOS33'), id);
    assert.deepEqual(m.clocks, [{ net: 'clk', period: 10, duty: 50, name: 'clk' }], id);
    assert.deepEqual(m.config, b.xdc.config, id);
    assert.equal(text.split('\n')[0], `# XDC for top 'top' on ${b.name}`);
  }
});

test('an example\'s project on the Basys 3: its constraints the board\'s XDC, the example\'s UCF not kept', async () => {
  const P = await import('../server/projects.js');
  const r = dev.resolveBoard('basys3');
  await P.createProject({ name: 'blinky3', template: 'blinky-fpga', device: r.device, board: 'basys3' });
  const pj = await P.readProject('blinky3');
  // (#7303: the board's XDC in the device's folder, with its sources, no constraints folder at the project's root)
  assert.equal(pj.constraints, 'basys3/constraints/top.xdc');
  assert.ok(pj.files.some(f => f.path === 'basys3/src/top.vhd'));
  const dir = P.projectDir('blinky3');
  assert.equal(fs.existsSync(path.join(dir, 'basys3/constraints/top.ucf')), false);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'basys3/constraints')), ['top.xdc']);
  assert.equal(fs.existsSync(path.join(dir, 'constraints')), false);
  const text = fs.readFileSync(path.join(dir, 'basys3/constraints/top.xdc'), 'utf8');
  assert.equal(text.split('\n')[0], '# XDC for top \'top\' on Digilent Basys 3 (xc7a35t-1-cpg236), generated by Silinx');
  const m = XDC.read(text);
  assert.deepEqual([m.assignments.clk, m.assignments['led<0>'], m.assignments['btn<0>']], [{ loc: 'W5', iostandard: 'LVCMOS33' }, { loc: 'U16', iostandard: 'LVCMOS33' }, { loc: 'U18', iostandard: 'LVCMOS33' }]);
  // an empty project of the Nexys A7: its constraints file an XDC
  await P.createProject({ name: 'empty7', device: dev.resolveBoard('nexys-a7').device, board: 'nexys-a7' });
  assert.equal((await P.readProject('empty7')).constraints, 'nexys_a7/constraints/top.xdc');
});

test('the examples\' test projects on the 7-series (test/examples-lib.mjs, Vivado\'s, #1649): an XDC with every pin\'s standard and the clock', () => {
  assert.deepEqual(XC7_TARGETS, [{ board: 'basys3' }, { board: 'nexys-a7' }, { board: 'arty-a7', variant: '35' }, { board: 'arty-a7', variant: '100' }, { board: 'cmod-a7', variant: '35' },
    { board: 'arty-s7', variant: '50' }, { board: 'boolean' }, { board: 'urbana' }]);
  // (the Cmod A7-35T's in test/boards-cmod-a7.test.js, #6636; the Spartan-7's, #6842, in test/boards-vivado.test.js and
  // test/boards-realdigital.test.js: the Urbana's bank 35 at 2.5 V)
  for (const t of XC7_TARGETS.filter(x => x.board !== 'cmod-a7' && !SPARTAN7_BOARDS.includes(x.board))) for (const name of ['blinky-fpga', 'vga-fpga']) {
    const { dir, project } = exampleProject(name, t, tmp);
    assert.equal(project.constraints, 'constraints/top.xdc', `${name} ${t.board}`);
    assert.deepEqual(fs.readdirSync(path.join(dir, 'constraints')), ['top.xdc'], `${name} ${t.board}`);
    const m = XDC.read(fs.readFileSync(path.join(dir, project.constraints), 'utf8'));
    assert.ok(Object.values(m.assignments).every(a => a.loc && a.iostandard === 'LVCMOS33'), `${name} ${t.board}`);
    assert.deepEqual(m.clocks.map(c => [c.net, c.period]), [['clk', 10]], `${name} ${t.board}`);
    assert.equal(m.config.CFGBVS, 'VCCO');
  }
});

// (#6635) the Arty A7: Digilent's Arty-A7-35-Master.xdc's and Arty-A7-100-Master.xdc's ports (the same pins), by their names there
const ARTY_A7_XDC = {
  CLK100MHZ: 'E3', 'sw[0]': 'A8', 'sw[3]': 'A10', led0_r: 'G6', led0_g: 'F6', led0_b: 'E1', led3_r: 'K1', led3_g: 'H6', led3_b: 'K2',
  'led[0]': 'H5', 'led[3]': 'T10', 'btn[0]': 'D9', 'btn[3]': 'B8', 'ja[0]': 'G13', 'ja[7]': 'K16', 'jb[0]': 'E15', 'jc[7]': 'U13', 'jd[0]': 'D4',
  'jd[7]': 'G2', uart_rxd_out: 'D10', uart_txd_in: 'A9', ck_io0: 'V15', ck_io13: 'P17', ck_io26: 'U11', ck_io41: 'N17', ck_a0: 'F5', ck_a11: 'A3',
  ck_miso: 'G1', ck_ss: 'C1', ck_scl: 'L18', ck_sda: 'M18', ck_rst: 'C2',
};

test('#6635 the Arty A7: its -35 and -100 variants, their devices in the database, its pins Digilent\'s XDC\'s, programmed over its FT2232', () => {
  const b = board('arty-a7');
  assert.deepEqual([b.name, b.vendor, b.device], ['Digilent Arty A7', 'Digilent', { family: 'artix7', part: 'xc7a35t', package: 'csg324', speed: '-1' }]);
  assert.deepEqual(b.variants.map(v => [v.id, v.label, v.device.part, v.device.package, !!v.default]), [['35', 'Arty A7-35 (XC7A35T)', 'xc7a35t', 'csg324', true], ['100', 'Arty A7-100 (XC7A100T)', 'xc7a100t', 'csg324', false]]);
  for (const v of b.variants) {
    assert.deepEqual(dev.validateDevice(v.device), [], v.id);
    assert.equal(experimentalDevice(v.device), true, v.id);
    assert.deepEqual(dev.resolveBoard('arty-a7', { variant: v.id }).device, v.device);
    assert.deepEqual(dev.resolveBoard('arty-a7', { part: v.device.part }).device, v.device);
  }
  assert.match(b.sourceUrl, /^https:\/\/github\.com\/Digilent\/digilent-xdc\/blob\/c8644a9fe31cc803789643124545d56b3bef4600\/Arty-A7-35-Master\.xdc$/);
  assert.deepEqual(b.xdc.config, board('basys3').xdc.config);
  assert.deepEqual([b.programmer.preferred, b.programmer.tools.openFPGALoader], ['openFPGALoader',
    { board: 'arty_a7_35t', usb: 'FT2232H', webusb: 'digilent', onboard: true, verified: false, note: 'The on-board USB-JTAG (FTDI FT2232HQ); openFPGALoader\'s arty_a7_100t for the A7-100.' }]);
  assert.deepEqual([b.flash.type, b.flash.sizeMbit, b.jtagChain], ['spi', 128, [{ name: 'xc7a35t/xc7a100t', role: 'fpga' }]]);
  // its resources: 4 LEDs (LD4..LD7), 4 RGB LEDs (LD0..LD3), 4 switches, 4 buttons and RESET, the clock, the USB-UART, the
  // Pmods JA..JD and the shield header (the Pmods, then the shield, the free pins of the examples' ports, #3709)
  assert.deepEqual(b.resources.map(r => [r.name, r.group, r.pins.length]), [['clk', 'Clock', 1], ['led', 'LEDs', 4], ['led0_rgb', 'LEDs', 3], ['led1_rgb', 'LEDs', 3],
    ['led2_rgb', 'LEDs', 3], ['led3_rgb', 'LEDs', 3], ['sw', 'Switches', 4], ['btn', 'Buttons', 4], ['ck_rst', 'Buttons', 1], ['uart_rx', 'USB-UART', 1],
    ['uart_tx', 'USB-UART', 1], ['ja', 'Headers', 8], ['jb', 'Headers', 8], ['jc', 'Headers', 8], ['jd', 'Headers', 8], ['ck_io', 'Headers', 14],
    ['ck_io_inner', 'Headers', 16], ['ck_a', 'Headers', 12], ['ck_spi', 'Shield', 4], ['ck_i2c', 'Shield', 2]]);
  const at = (name, i) => pins(b, name)[i];
  assert.deepEqual([at('clk', 0), at('sw', 0), at('sw', 3), ...pins(b, 'led0_rgb'), ...pins(b, 'led3_rgb'), at('led', 0), at('led', 3), at('btn', 0), at('btn', 3),
    at('ja', 0), at('ja', 7), at('jb', 0), at('jc', 7), at('jd', 0), at('jd', 7), at('uart_tx', 0), at('uart_rx', 0), at('ck_io', 0), at('ck_io', 13),
    at('ck_io_inner', 0), at('ck_io_inner', 15), at('ck_a', 0), at('ck_a', 11), at('ck_spi', 0), at('ck_spi', 3), ...pins(b, 'ck_i2c'), at('ck_rst', 0)], Object.values(ARTY_A7_XDC));
  const all = b.resources.flatMap(r => r.pins);
  assert.equal(new Set(all).size, all.length, 'a pin twice');
  assert.ok(b.resources.every(r => r.iostandard === 'LVCMOS33' && r.pins.every(p => /^[A-V]\d{1,2}$/.test(p))));
  assert.deepEqual([b.resources[0].extra.period, b.resources.find(r => r.name === 'ck_rst').extra], ['10 ns', { activeLow: true }]);
});

test('#6635 the Arty A7\'s constraints: an XDC on each variant, the examples\' ports on its pins, its Pmods', () => {
  const bit = (name, width) => ({ name, dir: /^(led|seg|dp|an|vga_|tx)/.test(name) ? 'out' : 'in', width, msb: width > 1 ? width - 1 : null, lsb: width > 1 ? 0 : null });
  const ports = [bit('clk', 1), bit('sw', 8), bit('btn', 4), bit('led', 8), bit('seg', 7), bit('dp', 1), bit('an', 4),
    bit('vga_red', 3), bit('vga_green', 3), bit('vga_blue', 2), bit('vga_hsync', 1), bit('vga_vsync', 1), bit('rx', 1), bit('tx', 1)];
  for (const variant of ['35', '100']) {
    const r = dev.resolveBoard('arty-a7', { variant }), b = { ...r.board, resources: r.resources };
    const { assignments, clocks, unmatched, onHeaders } = boardAutoAssign(ports, { ...b, device: r.device });
    assert.deepEqual(unmatched, [], variant);
    // (the board's own: clk, SW0..SW3, BTN0..BTN3, LD4..LD7, the USB-UART; the rest on JA, JB, JC and JD: the VGA's last on JD)
    assert.deepEqual(onHeaders.map(h => h.port), ['sw', 'led', 'seg', 'dp', 'an', 'vga_red', 'vga_green', 'vga_blue', 'vga_hsync', 'vga_vsync'], variant);
    assert.deepEqual([assignments['sw<4>'].loc, assignments['led<4>'].loc, assignments['seg<0>'].loc, assignments['vga_vsync'].loc], ['G13', 'D13', 'E15', 'D2'], variant);
    assert.deepEqual([assignments['sw<4>'].pull, assignments.rx.loc, assignments.tx.loc], ['down', 'A9', 'D10']);
    const text = boardConstraintsText({ device: r.device, board: b, ports, assignments, clocks, header: `UCF for top 'top' on ${b.name}` });
    const m = XDC.read(text);
    assert.equal(Object.keys(m.assignments).length, 45, variant);
    assert.deepEqual(m.clocks, [{ net: 'clk', period: 10, duty: 50, name: 'clk' }], variant);
    assert.deepEqual(m.config, b.xdc.config, variant);
  }
});
