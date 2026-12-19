// The Digilent Cmod A7 (#6636, core/boards.js): an Artix-7 module in a 48-pin DIP for a breadboard, its -35T (XC7A35T, the
// Basys 3's part: the Silinx toolchain's) and its -15T (XC7A15T, AMD Vivado's alone), its pins from Digilent's
// Cmod-A7-Master.xdc; its two LEDs, its RGB LED (active low), two buttons, the 12 MHz clock, the USB-UART, the DIP's GPIO
// and the Pmod JA (its headers: an example's display, LEDs and switches go on them, #3709); its constraints an XDC.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import * as dev from '../server/devices.js';
import { BOARDS } from '../server/boards.js';
import { exampleProject, XC7_TARGETS, targetName } from './examples-lib.mjs';
import { openStatus } from '../server/open-flow.js';
import { XDC, boardAutoAssign, boardConstraintsText, experimentalDevice } from '../packages/silinx-fpga/src/parts.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-boards-cmod-a7-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const board = () => BOARDS.find(b => b.id === 'cmod-a7');
const pins = name => board().resources.find(r => r.name === name).pins;

test('#6636 the Cmod A7: its two variants, an experimental family, Digilent\'s XDC its source, programmed over its FT2232H', () => {
  const b = board();
  assert.equal(b.name, 'Digilent Cmod A7');
  assert.deepEqual(b.variants.map(v => [v.id, v.label, v.device.part, v.device.package, !!v.default]),
    [['35', 'Cmod A7-35T (XC7A35T)', 'xc7a35t', 'cpg236', true], ['15', 'Cmod A7-15T (XC7A15T)', 'xc7a15t', 'cpg236', false]]);
  for (const v of b.variants) {
    assert.deepEqual(dev.validateDevice(v.device), [], v.id);
    assert.equal(experimentalDevice(v.device), true, v.id);
    assert.deepEqual(dev.resolveBoard('cmod-a7', { variant: v.id }).device, v.device, v.id);
  }
  assert.deepEqual(dev.resolveBoard('cmod-a7').device, b.variants[0].device);
  assert.equal(b.sourceUrl, 'https://github.com/Digilent/digilent-xdc/blob/c8644a9fe31cc803789643124545d56b3bef4600/Cmod-A7-Master.xdc');
  assert.deepEqual(b.xdc.config, { CONFIG_VOLTAGE: '3.3', CFGBVS: 'VCCO', 'BITSTREAM.GENERAL.COMPRESS': 'TRUE', 'BITSTREAM.CONFIG.CONFIGRATE': '33', CONFIG_MODE: 'SPIx4' });
  assert.deepEqual([b.programmer.preferred, b.programmer.tools.openFPGALoader.board, b.programmer.tools.openFPGALoader.usb, b.programmer.tools.openFPGALoader.webusb],
    ['openFPGALoader', 'cmoda7_35t', 'FT2232H', 'digilent']);
  assert.deepEqual([b.flash.type, b.flash.sizeMbit], ['spi', 32]);
  // every pin once, of a 3.3 V bank, a ball of the CPG236
  const all = b.resources.flatMap(r => r.pins);
  assert.equal(new Set(all).size, all.length, 'a pin twice');
  for (const r of b.resources) {
    assert.equal(r.verified, true, r.name);
    assert.equal(r.iostandard, 'LVCMOS33', r.name);
    assert.ok(r.pins.every(p => /^[A-W]\d{1,2}$/.test(p)), r.name);
  }
  // (the -15T's XC7A15T: AMD Vivado's alone, no bit database; the -35T's the Basys 3's)
  assert.equal(openStatus(b.variants[0].device).available, true);
  const st = openStatus(b.variants[1].device);
  assert.equal(st.available, false);
  // (no back end offered for it, #8943: its Synthesis Tool Vivado's alone)
  assert.equal(st.reason, 'the Silinx toolchain has no back end for the XC7A15T (Artix-7): AMD Vivado implements it (Synthesis Tool: Vivado, on the local server)');
});

test('#6636 the Cmod A7\'s resources: the master XDC\'s pins', () => {
  assert.deepEqual(board().resources.map(r => r.name), ['clk', 'led', 'led0_rgb', 'btn', 'uart_rx', 'uart_tx', 'pio', 'ja']);
  assert.deepEqual([pins('clk'), board().resources[0].extra.period], [['L17'], '83.33 ns']);
  assert.deepEqual(pins('led'), ['A17', 'C16']);
  // (red, green, blue; active low)
  assert.deepEqual([pins('led0_rgb'), board().resources[2].extra], [['C17', 'B16', 'B17'], { activeLow: true }]);
  assert.deepEqual(pins('btn'), ['A18', 'B18']);
  assert.deepEqual([pins('uart_rx'), pins('uart_tx')], [['J17'], ['J18']]);
  assert.deepEqual(pins('ja'), ['G17', 'G19', 'N18', 'L18', 'H17', 'H19', 'J19', 'K18']);
  // the DIP's 44 digital pins: 1..14, 17..23, 26..48 (15, 16 analog; 24 VU, 25 GND)
  const pio = pins('pio');
  assert.equal(pio.length, 44);
  assert.deepEqual([pio[0], pio[13], pio[14], pio[20], pio[21], pio[43]], ['M3', 'L2', 'M1', 'P1', 'R3', 'V8']);
  assert.deepEqual(board().resources.filter(r => r.group === 'Headers').map(r => r.name), ['pio', 'ja']);
});

test('#6636 the examples\' ports on the Cmod A7: its LEDs and buttons first, the rest on its DIP pins, then its Pmod', () => {
  const bit = (name, width) => ({ name, dir: /^(led|seg|dp|an|tx)/.test(name) ? 'out' : 'in', width, msb: width > 1 ? width - 1 : null, lsb: width > 1 ? 0 : null });
  const ports = [bit('clk', 1), bit('sw', 8), bit('btn', 4), bit('led', 8), bit('seg', 7), bit('dp', 1), bit('an', 4), bit('rx', 1), bit('tx', 1)];
  for (const v of ['35', '15']) {
    const r = dev.resolveBoard('cmod-a7', { variant: v });
    const b = { ...r.board, resources: r.resources };
    const res = boardAutoAssign(ports, { ...b, device: r.device });
    assert.deepEqual(res.unmatched, [], v);
    const a = res.assignments;
    assert.deepEqual([a.clk.loc, a['led<0>'].loc, a['led<1>'].loc, a['btn<0>'].loc, a['btn<1>'].loc, a.rx.loc, a.tx.loc], ['L17', 'A17', 'C16', 'A18', 'B18', 'J17', 'J18'], v);
    // (what the board lacks on its headers, in the ports' order: sw<0..7> the DIP's pins 1..8, an input pulled down)
    assert.deepEqual(res.onHeaders.map(h => [h.port, h.nets.length]), [['sw', 8], ['btn', 2], ['led', 6], ['seg', 7], ['dp', 1], ['an', 4]], v);
    assert.deepEqual([a['sw<0>'], a['btn<2>'].loc, a['led<2>'].loc, a['an<3>'].loc], [{ loc: 'M3', pull: 'down', comment: 'no pin on the board: on the header pin pio<0>' }, 'A14', 'J1', 'W2'], v);
    // (its RGB LED none of an example's: no port of its name)
    assert.ok(!Object.values(a).some(x => ['C17', 'B16', 'B17'].includes(x.loc)), v);
    const text = boardConstraintsText({ device: r.device, board: b, ports, assignments: a, clocks: res.clocks, header: `UCF for top 'top' on ${b.name}` });
    const m = XDC.read(text);
    assert.equal(Object.keys(m.assignments).length, 35, v);
    assert.ok(Object.values(m.assignments).every(x => x.loc && x.iostandard === 'LVCMOS33'), v);
    assert.deepEqual(m.clocks, [{ net: 'clk', period: 83.33, duty: 50, name: 'clk' }], v);
    assert.equal(text.split('\n')[0], '# XDC for top \'top\' on Digilent Cmod A7');
  }
});

test('#6636 an example\'s project on the Cmod A7 (in XC7_TARGETS, its -35T): its constraints the board\'s XDC, its clock 12 MHz', async () => {
  assert.deepEqual(XC7_TARGETS.filter(t => t.board === 'cmod-a7').map(targetName), ['cmod-a7-35']);
  const P = await import('../server/projects.js');
  const r = dev.resolveBoard('cmod-a7', { variant: '15' });
  await P.createProject({ name: 'blinkyc15', template: 'blinky-fpga', device: r.device, board: 'cmod-a7' });
  const pj = await P.readProject('blinkyc15');
  assert.deepEqual([pj.constraints, pj.device.part, pj.board], ['cmod_a7/constraints/top.xdc', 'xc7a15t', 'cmod-a7']);
  const text = fs.readFileSync(path.join(P.projectDir('blinkyc15'), 'cmod_a7/constraints/top.xdc'), 'utf8');
  assert.equal(text.split('\n')[0], '# XDC for top \'top\' on Digilent Cmod A7 (xc7a15t-1-cpg236), generated by Silinx');
  assert.deepEqual(XDC.read(text).assignments.clk, { loc: 'L17', iostandard: 'LVCMOS33' });
  for (const name of ['blinky-fpga', 'clock-fpga']) {
    const { dir, project } = exampleProject(name, { board: 'cmod-a7', variant: '35' }, tmp);
    const m = XDC.read(fs.readFileSync(path.join(dir, project.constraints), 'utf8'));
    assert.deepEqual(m.clocks.map(c => [c.net, c.period]), [['clk', 83.33]], name);
    assert.ok(Object.values(m.assignments).every(a => a.loc && a.iostandard === 'LVCMOS33'), name);
  }
});
