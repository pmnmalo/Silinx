// The Colorlight i5 in its extension board (#6640): its pins (LiteX's colorlight_i5.py, the i5 v7.0, and the extension
// board's pinout) in the board data, its LFE5U-25F; the examples' LEDs on P5's Pmod, its other Pmods the headers the
// examples' display, switches, buttons and VGA go on (#3709), never a pin twice, nor the pins its LED, its button and its
// serial port share; a project's constraints made from them as an LPF, a design at every resource's pins built by
// nextpnr-ecp5 with no warnings; programmed by openFPGALoader -b colorlight-i5 on the local server, not from the browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import './ui/core-hooks.js';
import { findBoard, resolveBoard, validateDevice } from '../server/devices.js';
import { boardConstraints } from '../server/projects.js';
import { boardAutoAssign, boardConstraintsText, LPF, runFlow, nextpnrEcp5Node, yosysNode } from '../packages/silinx-fpga/src/node.js';
import { I5_PMODS } from '../core/boards-ulx3s.js';
import { programmersFor } from '../core/family-profile.js';
import { usbOf, usbTarget, programUsb } from '../core/usb-program.js';

// LiteX's colorlight_i5.py, as it names them (the i5 v7.0's _io_v7_0 and _connectors_v7_0)
const LITEX = {
  clk25: 'P3', user_led_n: 'U16', cpu_reset_n: 'K18', serial_tx: 'J17', serial_rx: 'H18',
  pmodc: 'P17 R18 C18 U16 M17 R17 T18 K18', pmodd: 'J20 L18 M18 N17 G20 K20 L20 N18',
  pmode: 'C17 B18 B20 F20 A18 A19 B19 D20', pmodf: 'D1 C1 C2 E3 E2 D2 B1 A3',
  pmodg: 'H4 G3 F1 F2 H3 F3 E4 E1', pmodh: '- E19 B3 K5 - B2 K4 A2',
  pmodi: 'D18 G5 F5 E5 D17 D16 E6 F4', pmodj: 'J17 H17 H16 G16 H18 G18 F18 E18',
  pmodk: 'R3 M4 L5 J16 N4 L4 P16 J18', pmodl: 'R1 U1 W1 M1 T1 Y2 V1 N2',
};
const pmod = name => LITEX[name].split(' ');
// the extension board's pinout (doc/i5-extboard-pinout.png): each header's FPGA pins, its two rows (power and ground left out)
const PINOUT = {
  P2: 'G20 K20 L20 N18 P18 U18 M17 R17 T18 K18 J20 L18 M18 N17 U17 T17 P17 R18 C18 U16',
  P3: 'E2 D2 B1 A3 C3 C4 A18 A19 B19 D20 D1 C1 C2 E3 B4 D3 C17 B18 B20 F20',
  P4: 'E1 F2 E4 F1 F3 G3 H3 H4 H5 J4 J5 K3 A2 K5 K4 B3 B2 E19',
  P5: 'E5 F5 G5 D18 E16 F17 G16 H16 H17 J17 F4 E6 D16 D17 E17 F16 E18 F18 G18 H18',
  P6: 'J16 L5 M4 R3 M3 N3 M1 W1 U1 R1 J18 P16 L4 N4 T3 T2 N2 V1 Y2 T1',
};

test('#6640 the Colorlight i5 in the board data: its LFE5U-25F, LiteX\'s pins, the LEDs on P5, its other Pmods its headers', () => {
  const b = findBoard('colorlight-i5');
  assert.deepEqual([b.name, b.vendor, b.variants], ['Colorlight i5', 'Colorlight', undefined]);
  assert.deepEqual(b.device, { family: 'ecp5', part: 'lfe5u-25f', package: 'cabga381', speed: '-6' });
  assert.deepEqual(validateDevice(b.device), []);
  assert.equal(resolveBoard('colorlight-i5').device.part, 'lfe5u-25f');
  const pins = Object.fromEntries(b.resources.map(r => [r.name, r.pins]));
  const without = (name, ...out) => pmod(name).filter(p => p !== '-' && !out.includes(p));
  assert.deepEqual(pins, {
    clk: [LITEX.clk25], led: pmod('pmodi'), led_n: [LITEX.user_led_n], rx: [LITEX.serial_rx], tx: [LITEX.serial_tx],
    pmodc: without('pmodc', LITEX.user_led_n, LITEX.cpu_reset_n), pmodd: pmod('pmodd'), pmode: pmod('pmode'), pmodf: pmod('pmodf'),
    pmodg: pmod('pmodg'), pmodh: without('pmodh'), pmodj: without('pmodj', LITEX.serial_tx, LITEX.serial_rx), pmodk: pmod('pmodk'), pmodl: pmod('pmodl'),
  });
  // (never a pin twice, nor the button's)
  const all = Object.values(pins).flat();
  assert.equal(new Set(all).size, all.length);
  assert.ok(!all.includes(LITEX.cpu_reset_n));
  // every Pmod pin on its header of the pinout, LiteX's Pmods two by two on P2..P6
  for (const [header, name, list] of I5_PMODS) {
    const shared = [LITEX.user_led_n, LITEX.cpu_reset_n, LITEX.serial_tx, LITEX.serial_rx];
    assert.deepEqual(list, pmod(name).map(p => (p === '-' || shared.includes(p) ? null : p)), name);
    for (const p of list.filter(Boolean)) assert.ok(PINOUT[header].split(' ').includes(p), `${name} ${p} on ${header}`);
    if (name !== 'pmodi') assert.equal(b.resources.find(r => r.name === name).label.startsWith(`Pmod ${header} (LiteX's ${name}`), true, name);
  }
  assert.deepEqual(I5_PMODS.map(([h]) => h), ['P2', 'P2', 'P3', 'P3', 'P4', 'P4', 'P5', 'P5', 'P6', 'P6']);
  assert.deepEqual(b.resources.filter(r => r.group === 'Headers').map(r => r.name), ['pmodc', 'pmodd', 'pmode', 'pmodf', 'pmodg', 'pmodh', 'pmodj', 'pmodk', 'pmodl']);
  // the levels: D2 active low; the LEDs on P5 after it (led's LD0 D2, #8481), wired to its level, a breadboard's (not verified)
  const r = n => b.resources.find(x => x.name === n);
  assert.deepEqual([r('led_n').extra, r('led').extra, r('led').first, r('led').verified, r('clk').extra], [{ activeLow: true }, { activeHigh: true }, 'led_n', false, { period: '40 ns' }]);
  for (const n of ['clk', 'led_n', 'rx', 'tx', 'pmodc', 'pmodl']) assert.equal(r(n).verified, true, n);
  assert.equal(b.sourceUrl, 'https://github.com/litex-hub/litex-boards/blob/master/litex_boards/platforms/colorlight_i5.py');
});

test('#6640 the Colorlight i5 programmed by openFPGALoader -b colorlight-i5 (its DAPLink), on the local server only', async () => {
  const b = findBoard('colorlight-i5');
  assert.deepEqual(b.programmer.tools.openFPGALoader, { board: 'colorlight-i5', onboard: true, verified: false, usb: 'DAPLink (CMSIS-DAP)',
    note: 'The extension board\'s DAPLink (JTAG): the .bit loaded into the FPGA\'s SRAM, until the board is powered off.' });
  assert.deepEqual(programmersFor(b, b.device), ['openFPGALoader']);
  assert.deepEqual(b.flash, { type: 'spi', part: 'GD25Q16', sizeMbit: 16, xcf: false, verified: false, note: 'Not written from Silinx yet: openFPGALoader -b colorlight-i5 -f <top>.bit writes the .bit into it.' });
  // (a CMSIS-DAP, not an FTDI: no WebUSB driver of the browser's)
  assert.equal(usbOf(b), null);
  assert.equal(usbTarget({ board: b, device: b.device, file: 'build/top.bit' }), null);
  await assert.rejects(programUsb({ board: b, device: b.device, file: 'build/top.bit', data: new Uint8Array(8), getUsb: async () => assert.fail('no USB device') }),
    /^Error: the ECP5's boards are not programmed from the browser yet: the local server programs them \(silinx serve\), with openFPGALoader$/);
});

// a design at every resource's pins: the clock, the LEDs, D2, the serial port (an echo), a Pmod's pins as inputs
const TOP = 'module top(input clk, input rx, output tx, input [7:0] pmodd, output [7:0] led, output led_n);\n  reg [23:0] c = 0;\n'
  + '  always @(posedge clk) c <= c + 1;\n  assign led = pmodd ^ {8{c[23]}};\n  assign led_n = c[22];\n  assign tx = rx;\nendmodule\n';
const PORTS = [{ name: 'clk', dir: 'in', width: 1 }, { name: 'rx', dir: 'in', width: 1 }, { name: 'tx', dir: 'out', width: 1 },
  { name: 'pmodd', dir: 'in', width: 8, msb: 7, lsb: 0 }, { name: 'led', dir: 'out', width: 8, msb: 7, lsb: 0 }, { name: 'led_n', dir: 'out', width: 1 }];
const lpfText = name => `# LPF for top 'top' on ${name} (lfe5u-25f-6-cabga381), generated by Silinx\n\nLOCATE COMP "clk" SITE "P3";\nLOCATE COMP "rx" SITE "H18";\n`
  + `LOCATE COMP "tx" SITE "J17";\n${pmod('pmodd').map((p, i) => `LOCATE COMP "pmodd[${i}]" SITE "${p}";\n`).join('')}`
  + `${pmod('pmodi').map((p, i) => `LOCATE COMP "led[${i}]" SITE "${p}";\n`).join('')}LOCATE COMP "led_n" SITE "U16";\nFREQUENCY PORT "clk" 25 MHZ;\n`;

test('#6640 a board\'s constraints in its family\'s format: an LPF on the Colorlight i5; read back the same', () => {
  const r = resolveBoard('colorlight-i5');
  const { assignments, clocks, unmatched, onHeaders } = boardAutoAssign(PORTS, { name: r.board.name, device: r.device, resources: r.resources });
  assert.deepEqual([unmatched, onHeaders], [[], []]);
  const text = boardConstraintsText({ device: r.device, ports: PORTS, assignments, clocks, header: "UCF for top 'top' on Colorlight i5 (lfe5u-25f-6-cabga381), generated by Silinx" });
  assert.equal(text, lpfText('Colorlight i5'));
  const m = LPF.read(text);
  assert.deepEqual(m.clocks, [{ net: 'clk', period: 40 }]);
  assert.deepEqual([m.assignments['led_n'], m.assignments['pmodd[7]']], [{ loc: 'U16' }, { loc: 'N18' }]);
});

test('#6640 an example\'s ports the board has no resource for on its Pmods, in the ports\' order: switches, buttons, the display', () => {
  const r = resolveBoard('colorlight-i5');
  const ports = [{ name: 'sw', dir: 'in', width: 8, msb: 7, lsb: 0 }, { name: 'btn', dir: 'in', width: 4, msb: 3, lsb: 0 },
    { name: 'seg', dir: 'out', width: 7, msb: 6, lsb: 0 }, { name: 'dp', dir: 'out', width: 1 }, { name: 'an', dir: 'out', width: 4, msb: 3, lsb: 0 }];
  const { assignments, unmatched, onHeaders } = boardAutoAssign(ports, { name: r.board.name, device: r.device, resources: r.resources });
  assert.deepEqual(unmatched, []);
  const free = r.resources.filter(x => x.group === 'Headers').flatMap(x => x.pins);
  const want = ['sw', 'btn', 'seg', 'dp', 'an'].flatMap(n => (n === 'dp' ? ['dp'] : Array.from({ length: ports.find(p => p.name === n).width }, (_, i) => `${n}<${i}>`)));
  assert.deepEqual(want.map(n => assignments[n].loc), free.slice(0, want.length));
  assert.deepEqual([assignments['sw<0>'], assignments['btn<3>']], [{ loc: 'P17', pull: 'down', comment: 'no pin on the board: on the header pin pmodc<0>' },
    { loc: 'K20', pull: 'down', comment: 'no pin on the board: on the header pin pmodd<5>' }]);
  assert.deepEqual(onHeaders.map(h => h.port), ['sw', 'btn', 'seg', 'dp', 'an']);
});

test('#6640 a project on the Colorlight i5: its constraints/top.lpf from the board, a bitstream at those pins with no warnings', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'silinx-i5-'));
  try {
    await fs.mkdir(path.join(dir, 'src'));
    await fs.writeFile(path.join(dir, 'src/top.v'), TOP);
    const pj = { name: 'i5', board: 'colorlight-i5', device: findBoard('colorlight-i5').device, top: 'top', files: [{ path: 'src/top.v', lang: 'verilog', role: 'design' }], constraints: 'constraints/top.lpf' };
    await boardConstraints(dir, pj);
    const lpf = await fs.readFile(path.join(dir, 'constraints/top.lpf'), 'utf8');
    assert.equal(lpf, lpfText('Colorlight i5'));
    const log = [], files = {};
    const io = { log: l => log.push(l), sources: () => [{ path: 'top.v', lang: 'verilog', text: TOP }], ucf: lpf, ucfName: 'top.lpf',
      yosys: yosysNode, nextpnr: { ecp5: nextpnrEcp5Node() }, write: (n, d) => { files[n] = d; return `build/${n}`; }, read: n => files[n] ?? null, save: () => {} };
    const r = await runFlow({ top: 'top', family: 'ecp5', device: 'lfe5u-25f', pkg: 'cabga381', speed: '-6', steps: ['synth', 'translate', 'par', 'bitgen'] }, io);
    assert.ok(r.ok, r.error);
    assert.deepEqual(log.filter(l => /^WARNING/i.test(l)), []);
    assert.equal(files['top.bit'].length, 582369);
    assert.ok(r.report.par.constraintsMet);
    assert.ok(log.includes('Netlist of <top> read; constraints: top.lpf, 20 pin location(s), 1 PERIOD constraint(s).'), log.join('\n'));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('#6640 the Board Emulator\'s Colorlight i5: its own parts\' places, the power switch, the module\'s LED D2 (led_n) on the board, LD7..LD0 on the breadboard under it', async () => {
  const { colorlightI5Places } = await import('../web/js/emulator-colorlight-i5.js');
  const q = colorlightI5Places(findBoard('colorlight-i5'));
  assert.deepEqual(q.slice(0, 4).map(p => [p.kind, p.k, p.res, p.part]), [['power', undefined, undefined, undefined],
    ['led', 0, 'led_n', 'led_n0'], ['silk', undefined, undefined, undefined], ['port', 0, 'led_n', undefined]]);
  assert.equal(q[2].text, 'D2(U16)');
  // (the board 1313 x 988 px: D2 on it, right of the power switch; the breadboard's LEDs under it, LD7 on the left)
  const [power, d2] = q, leds = q.filter(p => p.kind === 'led').slice(1);
  assert.ok(power.x < d2.x && d2.y < 988, JSON.stringify([power.x, d2.x, d2.y]));
  assert.deepEqual(leds.map(p => p.k), [7, 6, 5, 4, 3, 2, 1, 0]);
  assert.ok(leds.every((p, i) => p.y > 988 && (i === 0 || p.x > leds[i - 1].x)), JSON.stringify(leds.map(p => [p.x, p.y])));
  assert.deepEqual(q.filter(p => p.kind === 'silk').map(p => p.text), ['D2(U16)', 'LD7', 'LD6', 'LD5', 'LD4', 'LD3', 'LD2', 'LD1', 'LD0']);
  assert.deepEqual(q.filter(p => p.kind === 'port').map(p => `${p.res}${p.k}`), ['led_n0', 'led7', 'led6', 'led5', 'led4', 'led3', 'led2', 'led1', 'led0']);
});
