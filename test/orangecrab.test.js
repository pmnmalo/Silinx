// The OrangeCrab (#6639): its pins (its examples' orangecrab_r0.2.pcf and its PCB's Feather headers) in the board data, its
// device, the examples' parts on its headers' 20 I/O pins (each pin once), its + VGA board, its programmer (its DFU
// bootloader: the flash), a project's constraints made from them as an LPF (the button's SSTL135_I written), a design on its
// own parts built with them by nextpnr-ecp5 with no warnings; the Board Emulator's places of its own parts
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import './ui/core-hooks.js';
import { findBoard, resolveBoard, validateDevice } from '../server/devices.js';
import { boardConstraints } from '../server/projects.js';
import { runFlow, nextpnrEcp5Node, yosysNode } from '../packages/silinx-fpga/src/node.js';
import { ORANGECRAB_J1, ORANGECRAB_J2 } from '../core/boards-ulx3s.js';
import { boardConstraintsFile } from '../core/board-constraints.js';

// the vendor's PCF (orangecrab-fpga/orangecrab-examples verilog/orangecrab_r0.2.pcf) as it names them; the PCB's nets of
// the headers it does not name (IO_SCL C9, IO_SDA C10, IO_A4 G4, IO_A5 T17, IO_SCK R17, IO_MOSI N16, IO_MISO N15)
const PCF = {
  clk48: 'A9', rst_n: 'V17', usr_btn: 'J17', rgb_led0_r: 'K4', rgb_led0_g: 'M3', rgb_led0_b: 'J3',
  gpio_0: 'N17', gpio_1: 'M18', gpio_5: 'B10', gpio_6: 'B9', gpio_9: 'C8', gpio_10: 'B8', gpio_11: 'A8', gpio_12: 'H2', gpio_13: 'J2',
  gpio_a0: 'L4', gpio_a1: 'N3', gpio_a2: 'N4', gpio_a3: 'H4',
};
const PCB = { SCL: 'C9', SDA: 'C10', A4: 'G4', A5: 'T17', SCK: 'R17', MOSI: 'N16', MISO: 'N15' };

test('the OrangeCrab\'s Feather headers: the PCF\'s and the PCB\'s pins, by their silkscreen\'s names', () => {
  assert.deepEqual(ORANGECRAB_J1.map(([s]) => s), ['VBAT', 'EN', 'VUSB', '13', '12', '11', '10', '9', '6', '5', 'SCL', 'SDA']);
  assert.deepEqual(ORANGECRAB_J2.map(([s]) => s), ['RST', '3V3', 'AREF', 'GND', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'SCK', 'MOSI', 'MISO', '0', '1', 'GND']);
  for (const [s, p] of [...ORANGECRAB_J1, ...ORANGECRAB_J2]) {
    if (p) assert.equal(p, PCF[`gpio_${s.toLowerCase()}`] ?? PCB[s], s);
  }
  assert.equal([...ORANGECRAB_J1, ...ORANGECRAB_J2].filter(([, p]) => p).length, 20);
});

test('the OrangeCrab in the board data: its device, its own parts, the examples\' on its headers, each pin once; its programmer', () => {
  const b = findBoard('orangecrab');
  assert.deepEqual(b.device, { family: 'ecp5', part: 'lfe5u-25f', package: 'csfbga285', speed: '-8' });
  assert.deepEqual(validateDevice(b.device), []);
  assert.equal(resolveBoard('orangecrab').device.part, 'lfe5u-25f');
  const pins = Object.fromEntries(b.resources.map(r => [r.name, r.pins]));
  const h = (...names) => names.map(n => [...ORANGECRAB_J1, ...ORANGECRAB_J2].find(([s]) => s === n)[1]);
  assert.deepEqual(pins, {
    clk: [PCF.clk48], rgb_n: [PCF.rgb_led0_r, PCF.rgb_led0_g, PCF.rgb_led0_b], btn_n: [PCF.usr_btn], rst_n: [PCF.rst_n],
    led: h('0', '1'), sw: h('9', '6', '5', 'SCL'), btn: h('SDA', 'MISO'), seg: h('A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'SCK'), dp: h('MOSI'), an: h('13', '12', '11', '10'),
  });
  assert.equal(new Set(Object.values(pins).flat()).size, Object.values(pins).flat().length);
  assert.equal(b.resources.find(r => r.name === 'clk').extra.period, '20.833 ns');
  for (const n of ['rgb_n', 'btn_n', 'rst_n', 'seg', 'dp', 'an']) assert.equal(b.resources.find(r => r.name === n).extra.activeLow, true, n);
  assert.deepEqual(b.resources.map(r => r.iostandard), ['LVCMOS33', 'LVCMOS33', 'SSTL135_I', ...new Array(7).fill('LVCMOS33')]);
  assert.deepEqual(b.resources.filter(r => r.pull).map(r => [r.name, r.pull]), [['sw', 'down'], ['btn', 'down']]);
  assert.deepEqual(b.programmer.tools.openFPGALoader, { board: 'orangecrab', usb: 'DFU', webusb: 'dfu', onboard: true, verified: false, target: 'flash',
    note: 'Its USB, the DFU bootloader (hold the button while plugging the board in): the .bit written into the SPI flash.' });
  const v = findBoard('orangecrab-vga');
  assert.deepEqual(v.device, b.device);
  assert.deepEqual(Object.fromEntries(v.resources.slice(4).map(r => [r.name, r.pins])), {
    led: h('1', '6', '5', 'SCL', 'SDA'), sw: h('9'), btn: h('13', '12', '11', '10'), vga_red: h('A0', 'A1', 'A2'), vga_green: h('A3', 'A4', 'A5'), vga_blue: h('SCK', 'MOSI'), vga_hsync: h('MISO'), vga_vsync: h('0'),
  });
});

test('the OrangeCrab\'s LPF for a design on its own parts: the button\'s SSTL135_I, the clock\'s 48 MHz', () => {
  const b = findBoard('orangecrab');
  const ports = [{ name: 'clk', dir: 'in', width: 1, msb: null, lsb: null }, { name: 'btn_n', dir: 'in', width: 1, msb: null, lsb: null }, { name: 'rgb_n', dir: 'out', width: 3, msb: 2, lsb: 0 }];
  const { text, unmatched } = boardConstraintsFile('crab', ports, b);
  assert.deepEqual(unmatched, []);
  assert.equal(text, "# LPF for top 'crab' on GsD OrangeCrab (lfe5u-25f-8-csfbga285), generated by Silinx\n\n"
    + 'LOCATE COMP "clk" SITE "A9";\nLOCATE COMP "btn_n" SITE "J17";\nIOBUF PORT "btn_n" IO_TYPE=SSTL135_I;\n'
    + 'LOCATE COMP "rgb_n[0]" SITE "K4";\nLOCATE COMP "rgb_n[1]" SITE "M3";\nLOCATE COMP "rgb_n[2]" SITE "J3";\nFREQUENCY PORT "clk" 48.000768 MHZ;\n');
});

const TOP = `module top(input clk, input btn_n, output reg [2:0] rgb_n);
  always @(posedge clk) rgb_n <= {2'b11, btn_n};
endmodule
`;
test('a project on the OrangeCrab: its constraints/top.lpf from the board, a bitstream at those pins with no warnings', { timeout: 300000 }, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'silinx-orangecrab-'));
  try {
    await fs.mkdir(path.join(dir, 'src'));
    await fs.writeFile(path.join(dir, 'src/top.v'), TOP);
    const pj = { name: 'crab', board: 'orangecrab', device: findBoard('orangecrab').device, top: 'top', files: [{ path: 'src/top.v', lang: 'verilog', role: 'design' }], constraints: 'constraints/top.lpf' };
    await boardConstraints(dir, pj);
    const lpf = await fs.readFile(path.join(dir, 'constraints/top.lpf'), 'utf8');
    assert.match(lpf, /^IOBUF PORT "btn_n" IO_TYPE=SSTL135_I;$/m);
    const log = [], files = {};
    const io = { log: l => log.push(l), sources: () => [{ path: 'top.v', lang: 'verilog', text: TOP }], ucf: lpf, ucfName: 'top.lpf',
      yosys: yosysNode, nextpnr: { ecp5: nextpnrEcp5Node() }, write: (n, d) => { files[n] = d; return `build/${n}`; }, read: n => files[n] ?? null, save: () => {} };
    const r = await runFlow({ top: 'top', family: 'ecp5', device: 'lfe5u-25f', pkg: 'csfbga285', speed: '-8', steps: ['synth', 'translate', 'par', 'bitgen'] }, io);
    assert.ok(r.ok, r.error);
    assert.deepEqual(log.filter(l => /^WARNING/.test(l)), []);
    assert.equal(files['top.bit'].length, 582370);
    assert.ok(r.report.par.constraintsMet);
    assert.ok(log.includes('Netlist of <top> read; constraints: top.lpf, 5 pin location(s), 1 PERIOD constraint(s).'), log.join('\n'));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('the Board Emulator\'s OrangeCrab: its own parts\' places, the power switch left of the USB, the RGB LED D1 by the left end, the button btn0 at the right end', async () => {
  const { orangecrabPlaces } = await import('../web/js/emulator-orangecrab.js');
  const q = orangecrabPlaces(findBoard('orangecrab'));
  assert.deepEqual(q.slice(0, 6).map(p => [p.kind, p.k, p.num, p.colour, p.res, p.part]), [['power', undefined, undefined, undefined, undefined, undefined],
    ['led', 0, 2, 'red', undefined, 'rgb_n0'], ['led', 1, 3, 'green', undefined, 'rgb_n1'], ['led', 2, 4, 'blue', undefined, 'rgb_n2'],
    ['btn', 0, undefined, undefined, 'btn_n', 'btn_n0'], ['port', 0, undefined, undefined, 'btn_n', undefined]]);
  const [power, r, g, b, btn] = q;
  assert.ok(power.x < 64 && r.x < g.x && g.x < b.x && b.x < 120 && btn.x > 850, JSON.stringify([power.x, r.x, btn.x]));
  // the breadboards': SW0..SW3 and BTN0 over the board (y < 0), BTN1, LD0 and LD1 under it, the digits AN3..AN0
  const parts = q.slice(6).filter(p => p.kind !== 'silk' && p.kind !== 'port');
  assert.deepEqual(parts.map(p => `${p.kind}${p.k}`), ['sw0', 'sw1', 'sw2', 'sw3', 'btn0', 'btn1', 'led0', 'led1', 'digit3', 'digit2', 'digit1', 'digit0']);
  assert.ok(parts.slice(0, 5).every(p => p.y < 0) && parts.slice(5).every(p => p.y > 413), JSON.stringify(parts.map(p => p.y)));
  assert.deepEqual(q.filter(p => p.kind === 'silk').map(p => p.text), ['SW0', 'SW1', 'SW2', 'SW3', 'BTN0', 'BTN1', 'LD0', 'LD1', 'AN3', 'AN2', 'AN1', 'AN0']);
  const vga = orangecrabPlaces(findBoard('orangecrab-vga')).filter(p => p.kind === 'silk').map(p => p.text);
  // (LD3..LD7 after the RGB LED's LD0..LD2, #10934)
  assert.deepEqual(vga, ['SW0', 'BTN0', 'BTN1', 'BTN2', 'BTN3', 'LD3', 'LD4', 'LD5', 'LD6', 'LD7']);
});
