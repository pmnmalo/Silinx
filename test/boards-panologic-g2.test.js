// The Pano Logic G2 (#12105): its two parts against DS160's Table 2, its pins against the package's and the banks' voltages, the
// constraints New Project writes for it, a design on its clock, button and LEDs compiled and simulated in VHDL and in Verilog,
// what the examples lack on it, and the Silinx toolchain's refusal of both parts (#12106 and after).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findBoard, findPart, resolveBoard, validateDevice } from '../core/devices.js';
import { PACKAGE_IO_S6 } from '../core/package-io-s6.js';
import { boardConstraintsFile, misplacedPorts, resourceKind, ucfPort } from '../core/board-constraints.js';
import { boardGenericValues } from '../core/board-generics.js';
import { openStatus } from '../server/open-flow.js';
import { EXAMPLES, exampleUcf } from './examples-lib.mjs';
import { compile, elaborate } from '../core/compile.js';
import { explicitSensitivity, hasProcessAll } from '../core/xst-sensitivity.js';
import { G2_DESIGNS, G2_PARTS, g2Design } from './panologic-g2-designs.mjs';

const b = findBoard('panologic-g2');
const boardOf = (variant) => { const r = resolveBoard('panologic-g2', { variant }); return { ...r.board, device: r.device, resources: r.resources }; };
const res = (name) => b.resources.find((r) => r.name === name);
const port = (name, dir, width = 1) => ({ name, dir, width, msb: width > 1 ? width - 1 : null, lsb: width > 1 ? 0 : null });
const PARTS = { 150: 'xc6slx150', 100: 'xc6slx100' };

test('#12105 the Pano Logic G2: revisions A and B (XC6SLX150, the default) and C (XC6SLX100), FGG484, -2; revision C\'s grade said not settled', () => {
  assert.deepEqual(b.variants.map((v) => [v.id, v.label, !!v.default]), [['150', 'Revisions A and B (XC6SLX150)', true], ['100', 'Revision C (XC6SLX100)', false]]);
  for (const [id, part] of Object.entries(PARTS)) {
    const d = { family: 'spartan6', part, package: 'fgg484', speed: '-2' };
    assert.deepEqual(resolveBoard('panologic-g2', { variant: id }).device, d);
    assert.deepEqual(resolveBoard('panologic-g2', { part }).variant.id, id);
    assert.deepEqual(validateDevice(d), []);
    assert.deepEqual(validateDevice({ ...d, speed: '-3' }), []);
    assert.equal(findPart(part).webpack, false);
  }
  assert.equal(b.speedVerified, false);
  assert.match(b.deviceNotes, /Revision C's speed grade is -3 by the panologic-g2 wiki, -2 by LiteX/);
});

test('#12105 the Pano Logic G2: every pin bonded on both parts, once; its clocks on clock pins; 3.3 V but the DDR2\'s 1.8 V', () => {
  const pins = b.resources.flatMap((r) => r.pins);
  assert.equal(pins.length, 198);   // (the source's 194 and the SPI flash's 4)
  assert.equal(new Set(pins).size, pins.length);
  for (const part of Object.values(PARTS)) {
    const io = new Set(PACKAGE_IO_S6[`${part}-fgg484`].io.split(' ')), clock = PACKAGE_IO_S6[`${part}-fgg484`].clock.split(' ');
    assert.deepEqual(pins.filter((p) => !io.has(p)), [], part);
    assert.ok(clock.includes(res('clk').pins[0]), part);
  }
  const at18 = b.resources.filter((r) => r.iostandard !== 'LVCMOS33');
  assert.ok(at18.every((r) => r.iostandard === 'LVCMOS18' && /^ddr2[ab]_/.test(r.name)));
  assert.equal(at18.flatMap((r) => r.pins).length, 90);
  assert.deepEqual(b.resources.filter((r) => !r.verified).map((r) => r.name), ['sleep_req', 'power_sleep']);
  assert.deepEqual(['led', 'btn', 'clk', 'eth_rst_n'].map(resourceKind), ['led', 'btn', 'clk', 'other:eth_rst_n']);
});

test('#12105 the Pano Logic G2: New Project\'s constraints on both revisions; its clock 25 MHz, its button active low', () => {
  for (const id of Object.keys(PARTS)) {
    const board = boardOf(id), f = boardConstraintsFile('top', [port('clk', 'in'), port('btn', 'in'), port('led', 'out', 4)], board);
    const locs = Object.fromEntries([...f.text.matchAll(/^NET "([^"]+)"\s+LOC = "(\w+)"/gm)].map((m) => [m[1], m[2]]));
    assert.deepEqual(locs, { clk: 'Y13', btn: 'H12', 'led<0>': 'F13', 'led<1>': 'H13', 'led<2>': 'E12' });
    assert.match(f.text, /TIMESPEC "TS_clk" = PERIOD "clk" 40 ns/);
    assert.match(f.text, /^NET "btn".*PULLUP/m);
    assert.match(f.text, new RegExp(`${PARTS[id]}-2-?fgg484|${PARTS[id]}fgg484-2`, 'i'));
    assert.deepEqual(misplacedPorts(board, Object.fromEntries(Object.entries(locs).map(([k, loc]) => [k, { loc }]))), []);
  }
  assert.deepEqual(boardGenericValues(resolveBoard('panologic-g2')), { CLK_HZ: 25000000, BTN_LOW: true, LED_LOW: false });
});

test('#12105 the Silinx toolchain refuses both parts with its message, the parts it has named', () => {
  for (const part of Object.values(PARTS)) {
    const s = openStatus({ family: 'spartan6', part, package: 'fgg484', speed: '-2' });
    assert.deepEqual([s.available, s.canBuild, s.bitDb, s.shipped], [false, false, false, false]);
    assert.equal(s.reason, 'the Silinx toolchain for the Spartan-6 is for the XC6SLX16 (CSG324, Nexys3), XC6SLX45 (CSG324, Atlys), XC6SLX9 (CSG324, Mimas V2; TQG144, EDGE Spartan 6) only: '
      + `not the ${part}`);
  }
});

// the ports of each example the board has no part for: no switch, no display, one button, three LEDs, no serial port, and its video
// behind transmitters a design sets up over I2C
const DISPLAY = ['seg', 'dp', 'an'], MISSING = {
  'gates-fpga': ['sw'], 'traffic-fpga': ['sw', 'led[3..]', ...DISPLAY], 'blinky-fpga': ['sw', 'btn[1..]', 'led[3..]', ...DISPLAY],
  'pong-fpga': ['sw', 'btn[1..]', 'led[3..]', ...DISPLAY], 'stopwatch-fpga': ['sw', 'btn[1..]', 'led[3..]', ...DISPLAY],
  'clock-fpga': ['sw', 'btn[1..]', 'led[3..]', ...DISPLAY], 'vga-fpga': ['sw', 'btn[1..]', 'vga_red', 'vga_green', 'vga_blue', 'vga_hsync', 'vga_vsync'],
  'isqrt-fpga': ['sw', ...DISPLAY], 'uart-fpga': ['rx', 'tx', 'led[3..]', ...DISPLAY], 'micro80-fpga': ['sw', 'led[3..]', ...DISPLAY],
  'lock-fpga': ['sw', 'btn[1..]', 'led[3..]', ...DISPLAY], 'selftest-fpga': ['sw', 'btn[1..]', 'led[3..]', ...DISPLAY],
};
test('#12105 the Pano Logic G2: every example has ports with no pin on it, said, never put on other pins', () => {
  assert.deepEqual(Object.keys(MISSING), EXAMPLES);
  for (const name of EXAMPLES) assert.deepEqual(exampleUcf(name, { board: 'panologic-g2' }).unmatched.sort(), [...MISSING[name]].sort(), name);
});

test('#12105 the designs ISE builds for both parts: no message, every port bit on a pin of its own, its standard said, no process(all) left for XST', () => {
  assert.equal(G2_DESIGNS.length, 14);
  for (const part of G2_PARTS) for (const name of G2_DESIGNS) {
    const d = g2Design(name, part), what = `${name} on the ${part}`, io = PACKAGE_IO_S6[`${part}-fgg484`].io.split(' ');
    const lists = explicitSensitivity(d.sources), sources = d.sources.map((s) => ({ ...s, text: lists.get(s.path) ?? s.text }));
    assert.deepEqual(sources.filter((s) => s.lang === 'vhdl' && hasProcessAll(s.text)).map((s) => s.path), [], what);
    const lib = compile(sources), e = elaborate(lib, d.top);
    assert.deepEqual([...lib.errors, ...e.diags], [], what);
    const bits = e.top.ports.map(ucfPort).flatMap((p) => (p.msb === null ? [p.name] : Array.from({ length: p.width }, (_, i) => `${p.name}<${Math.min(p.msb, p.lsb) + i}>`)));
    const nets = [...d.ucf.matchAll(/^NET "([^"]+)"\s+LOC = "(\w+)" \| IOSTANDARD = LVCMOS33\b/gm)];
    assert.deepEqual(nets.map((m) => m[1]).sort(), bits.sort(), what);
    assert.equal(new Set(nets.map((m) => m[2])).size, bits.length, what);
    assert.ok(nets.every((m) => io.includes(m[2])), what);
  }
});
