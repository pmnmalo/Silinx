// The boards (#405: server/boards.js out of server/devices.js, the family they share in server/family.js):
// devices.js still exports BOARDS and FAMILY; every board is found by its id, its FPGA (and each variant's) is a
// known part of its family, its resources' names are unique, their pins are not shared, and each is marked as
// transcribed from the board's UCF.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as devices from '../server/devices.js';
import { BOARDS } from '../server/boards.js';
import { FAMILY } from '../server/family.js';

test('#405 boards: devices.js exports the modules\' BOARDS and FAMILY', () => {
  assert.equal(devices.BOARDS, BOARDS);
  assert.equal(devices.FAMILY, FAMILY);
  assert.equal(FAMILY, 'spartan3e');
});

test('#405 boards: each found by its id, its FPGA a known part, its resources\' names and pins unique, verified', () => {
  assert.equal(new Set(BOARDS.map(b => b.id)).size, BOARDS.length);
  for (const b of BOARDS) {
    assert.equal(devices.findBoard(b.id), b);
    for (const d of [b.device, ...(b.variants || []).map(v => v.device)]) {
      assert.ok(devices.findPart(d.part), `${b.id}: ${d.part}`);
      assert.equal(devices.familyOf(d.part), d.family, `${b.id}: ${d.part}`);
    }
    assert.equal(new Set(b.resources.map(r => r.name)).size, b.resources.length, `${b.id}: resource names`);
    // (but the pins a resource says it shares with another: the Tang Nano 20K's J5's LEDs, its display's anodes, #8770)
    const over = r => new Set(b.resources.find(x => x.name === r.shares)?.pins);
    const pins = b.resources.flatMap(r => (r.pins || []).filter(p => !over(r).has(p)));
    assert.equal(new Set(pins).size, pins.length, `${b.id}: a pin on two resources`);
    assert.ok(b.resources.every(r => r.verified === true || r.verified === false), b.id);
  }
});

// (#732) the Atlys has no seven-segment display and no VGA port: the examples' are on its VHDCI connector (channel 1's
// EXP-IO1..12_P, channel 2's EXP-IO1..10_N), the rest of the connector its two VHDCI resources; every example's ports
// then on the Atlys's pins
test('#732 the Atlys: the seven-segment display and VGA on its VHDCI connector, every example\'s ports on its pins', async () => {
  const atlys = BOARDS.find(b => b.id === 'atlys'), r = Object.fromEntries(atlys.resources.map(x => [x.name, x]));
  const ch1 = ['U16', 'U15', 'U13', 'M11', 'R11', 'T12', 'N10', 'M10', 'U11', 'R10', 'U10', 'R8', 'M8', 'U8', 'U7', 'N7', 'T6', 'R7', 'N6', 'U5'];
  const ch2 = ['V16', 'V15', 'V13', 'N11', 'T11', 'V12', 'P11', 'N9', 'V11', 'T10', 'V10', 'T8', 'N8', 'V8', 'V7', 'P8', 'V6', 'T7', 'P7', 'V5'];
  assert.deepEqual([...r.seg.pins, ...r.dp.pins, ...r.an.pins, ...r.vhdci_io1.pins], ch1);
  assert.deepEqual([...r.vga_red.pins, ...r.vga_green.pins, ...r.vga_blue.pins, ...r.vga_hsync.pins, ...r.vga_vsync.pins, ...r.vhdci_io2.pins], ch2);
  for (const n of ['seg', 'dp', 'an']) assert.equal(r[n].extra?.activeLow, true, n);
  for (const n of ['seg', 'dp', 'an', 'vga_red', 'vga_green', 'vga_blue', 'vga_hsync', 'vga_vsync']) assert.match(r[n].label, /on the VHDCI connector/, n);
  const { EXAMPLES, exampleUcf } = await import('./examples-lib.mjs');
  for (const name of EXAMPLES) assert.deepEqual(exampleUcf(name, { board: 'atlys' }).unmatched, [], name);
});

// (#10522) the Atlys's SW7 is fed from 1.8 V, on the DDR2's bank with the buttons (Digilent's schematic, rev. C.2, sheets 2 and 9)
test('#10522 the Atlys: SW7 at 1.8 V as the buttons of its bank, each bank\'s pins at one voltage; the examples\' UCFs with its standard on it (#10539)', async () => {
  const atlys = BOARDS.find(b => b.id === 'atlys'), std = (r, p) => r.pinIostandards?.[p] ?? r.iostandard;
  const ios = atlys.resources.flatMap(r => r.pins.map((loc, i) => ({ name: `${r.name}<${i}>`, loc, iostandard: std(r, loc) })));
  assert.deepEqual(ios.filter(x => x.iostandard !== 'LVCMOS33').map(x => [x.name, x.loc, x.iostandard]),
    [['sw<7>', 'E4', 'LVCMOS18'], ...['N4', 'P4', 'P3', 'F6', 'F5'].map((p, i) => [`btn<${i}>`, p, 'LVCMOS18'])]);
  const { bankVccoConflicts } = await import('../packages/silinx-fpga/src/open-flow-nextpnr.js');
  const { loadDeviceCache } = await import('../packages/silinx-fpga/src/fpga/device-node.js');
  assert.deepEqual(bankVccoConflicts(ios, loadDeviceCache('xc6slx45csg324-3')), []);
  // (their builds with their exact warnings: test/examples-atlys.test.js)
  const { exampleUcf } = await import('./examples-lib.mjs');
  for (const name of ['isqrt-fpga', 'micro80-fpga', 'selftest-fpga']) assert.match(exampleUcf(name, { board: 'atlys' }).text, /^NET "sw<7>" +LOC = "E4" \| IOSTANDARD = LVCMOS18 ;$/m, name);
});

// (#10537) the Spartan-3A Starter Kit's PS/2 pins: Xilinx's guide asks for LVCMOS33 with PULLUP, always (UG334 v1.1, chapter 8)
test('#10537 the Spartan-3A Starter Kit: its four PS/2 pins with their pull-ups, in the description and in the UCF written', async () => {
  const kit = BOARDS.find(b => b.id === 's3a-starter'), ps2 = kit.resources.filter(r => r.group === 'PS/2');
  assert.deepEqual(ps2.map(r => [r.name, r.pins, r.iostandard, r.pull]),
    [['ps2_clk', ['W12'], 'LVCMOS33', 'up'], ['ps2_data', ['V11'], 'LVCMOS33', 'up'], ['ps2_clk2', ['U11'], 'LVCMOS33', 'up'], ['ps2_data2', ['Y12'], 'LVCMOS33', 'up']]);
  // the UCF of a device on the bench (core/bench-fpga-project.js), and a port dropped on the pin in I/O Pin Planning
  const { nodeConstraints } = await import('../core/bench-fpga-project.js');
  const ports = ps2.map(r => ({ name: r.name, dir: 'inout', width: 1 }));
  const { text } = nodeConstraints({ id: 'A', board: 's3a-starter', module: 'keys', pins: Object.fromEntries(ps2.map(r => [r.name, r.pins[0]])) }, ports);
  for (const r of ps2) assert.match(text, new RegExp(`^NET "${r.name}" +LOC = "${r.pins[0]}" .*\\| PULLUP\\b`, 'm'), r.name);
  const { boardDrop } = await import('../core/pin-board.js');
  const drop = boardDrop({ port: ports[0], res: ps2[0] });
  assert.deepEqual([drop.changes, drop.warnings], [{ ps2_clk: { loc: 'W12', pull: 'up', drive: 8, slew: 'slow' } }, []]);
});

// (#3709) the Mimas V2's display as the other boards': Numato's SevenSegment[7..1] are a..g and [0] the decimal point
// (its demo's "abcdefgh"), its 3 digit enables an, all active low, as its buttons and DIP switches (pull-ups); the
// examples' seg, dp and an then on its pins, an<3> on a header pin (3 digits), and the clock's UCF on them
test('#3709 the Mimas V2: seg a..g, dp and an (3 digits) on Numato\'s pins, active low, the examples\' display on them', async () => {
  const mimas = BOARDS.find(b => b.id === 'mimas-v2'), r = Object.fromEntries(mimas.resources.map(x => [x.name, x]));
  assert.deepEqual(r.seg.pins, ['A3', 'B4', 'A4', 'C4', 'C5', 'D6', 'C6']);
  assert.deepEqual(r.dp.pins, ['A5']);
  assert.deepEqual(r.an.pins, ['B2', 'A2', 'B3']);
  assert.deepEqual(r.sw.pins, ['C17', 'C18', 'D17', 'D18', 'E18', 'E16', 'F18', 'F17']);
  for (const n of ['seg', 'dp', 'an', 'sw', 'btn']) assert.equal(r[n].extra?.activeLow, true, n);
  for (const n of ['sw', 'btn']) assert.equal(r[n].pull, 'up', n);
  assert.equal(r.led.extra?.activeHigh, true);
  const { EXAMPLES, exampleUcf } = await import('./examples-lib.mjs');
  // (what the board has no pin for, an<3> and uart's rx: on its headers' free pins, board-headers.test.js)
  for (const name of EXAMPLES) assert.deepEqual(exampleUcf(name, { board: 'mimas-v2' }).unmatched, [], name);
  const { text } = exampleUcf('clock-fpga', { board: 'mimas-v2' });
  const locs = Object.fromEntries([...text.matchAll(/^NET "([^"]+)"\s+LOC = "([^"]+)"/gm)].map(m => [m[1], m[2]]));
  assert.deepEqual(['seg<0>', 'seg<1>', 'seg<2>', 'seg<3>', 'seg<4>', 'seg<5>', 'seg<6>', 'dp', 'an<0>', 'an<1>', 'an<2>'].map(n => locs[n]),
    ['A3', 'B4', 'A4', 'C4', 'C5', 'D6', 'C6', 'A5', 'B2', 'A2', 'B3']);
  assert.match(text, /^NET "an<3>"\s+LOC = "U7" \| IOSTANDARD = LVCMOS33 ;  # no pin on the board: on the header pin io_p6<0>$/m);
  assert.deepEqual(['clk', 'sw<0>', 'sw<1>', 'btn<0>', 'btn<3>'].map(n => locs[n]), ['V10', 'C17', 'C18', 'M18', 'L17']);
  assert.match(text, /TIMESPEC "TS_clk" = PERIOD "clk" 10 ns HIGH 50% ;/);
});

// (#3741) the Elbert V2's display as the Mimas V2's (#3709): Numato's SevenSegment[7..1] are a..g and [0] the decimal
// point (its demo's "abcdefgh", 0 = "00000010"), its 3 digit enables Enable[0..2] an, all active low (common anode,
// the demo's active-low enables); the examples' seg, dp and an then on its pins (an<3> on a header pin, 3 digits)
test('#3741 the Elbert V2: seg a..g, dp and an (3 digits) on Numato\'s pins, active low, the examples\' display on them', async () => {
  const elbert = BOARDS.find(b => b.id === 'elbert-v2'), r = Object.fromEntries(elbert.resources.map(x => [x.name, x]));
  assert.deepEqual(r.seg.pins, ['P117', 'P116', 'P115', 'P113', 'P112', 'P111', 'P110']);
  assert.deepEqual(r.dp.pins, ['P114']);
  // (#3847) an<0> the rightmost digit: Numato's diagram's S1, Enable 3 = P124; P120 the leftmost, S3
  assert.deepEqual(r.an.pins, ['P124', 'P121', 'P120']);
  assert.equal(r.seg_en, undefined);
  for (const n of ['seg', 'dp', 'an', 'dip', 'btn']) assert.equal(r[n].extra?.activeLow, true, n);
  const { EXAMPLES, exampleUcf } = await import('./examples-lib.mjs');
  for (const name of EXAMPLES) {
    const { text, unmatched } = exampleUcf(name, { board: 'elbert-v2' });
    assert.deepEqual(unmatched, [], name);
    // (on its headers only what the board has no pin for: an<3>, and uart's rx and tx, the board has no serial port)
    const onHeaders = [...text.matchAll(/^NET "([^"]+)".*# no pin on the board/gm)].map(m => m[1]);
    assert.deepEqual(onHeaders, { 'gates-fpga': [], 'vga-fpga': [], 'uart-fpga': ['rx', 'tx', 'an<3>'] }[name] || ['an<3>'], name);
  }
  const { text } = exampleUcf('clock-fpga', { board: 'elbert-v2' });
  const locs = Object.fromEntries([...text.matchAll(/^NET "([^"]+)"\s+LOC = "([^"]+)"/gm)].map(m => [m[1], m[2]]));
  assert.deepEqual(['seg<0>', 'seg<1>', 'seg<2>', 'seg<3>', 'seg<4>', 'seg<5>', 'seg<6>', 'dp', 'an<0>', 'an<1>', 'an<2>'].map(n => locs[n]),
    ['P117', 'P116', 'P115', 'P113', 'P112', 'P111', 'P110', 'P114', 'P124', 'P121', 'P120']);
  assert.match(text, /^NET "an<3>"\s+LOC = "P31" \| IOSTANDARD = LVCMOS33 ;  # no pin on the board: on the header pin io_p1<0>$/m);
  assert.deepEqual(['clk', 'sw<0>', 'sw<1>', 'btn<0>', 'btn<3>'].map(n => locs[n]), ['P129', 'P70', 'P69', 'P80', 'P77']);
  assert.match(text, /TIMESPEC "TS_clk" = PERIOD "clk" 83\.333 ns HIGH 50% ;/);
});

// (#3873) the EDGE Spartan 6: an XC6SLX9-2 in TQG144, its pins from the vendor's master UCF (rev 3.2); the resources
// checked on a real board verified (clk, led, btn, seg, dp, an), the others not; its LEDs D10..D17 the display's
// segments, so each pin in one resource only; the examples' constraints on its pins, none on a header
test('#3873 the EDGE Spartan 6: its part, its pins and their levels, the examples\' constraints on them', async () => {
  const edge = BOARDS.find(b => b.id === 'edge-spartan6'), r = Object.fromEntries(edge.resources.map(x => [x.name, x]));
  assert.deepEqual(edge.device, { family: 'spartan6', part: 'xc6slx9', package: 'tqg144', speed: '-2' });
  assert.deepEqual(r.clk.pins, ['P84']);
  assert.equal(r.clk.extra.period, '20 ns');
  assert.deepEqual(r.led.pins, ['P33', 'P32', 'P30', 'P29', 'P27', 'P26', 'P24', 'P23']);
  assert.deepEqual(r.btn.pins, ['P40', 'P41', 'P43', 'P44', 'P45']);
  assert.deepEqual(r.seg.pins, ['P143', 'P142', 'P141', 'P140', 'P139', 'P138', 'P137']);
  assert.deepEqual(r.dp.pins, ['P134']);
  assert.deepEqual(r.an.pins, ['P127', 'P131', 'P132', 'P133']);
  // (segments active low, digit enables active high: 1 = the digit on)
  for (const n of ['seg', 'dp']) assert.equal(r[n].extra?.activeLow, true, n);
  for (const n of ['an', 'led', 'btn']) assert.equal(r[n].extra?.activeHigh, true, n);
  assert.deepEqual(edge.resources.filter(x => x.verified).map(x => x.name), ['clk', 'led', 'btn', 'seg', 'dp', 'an']);
  const pins = edge.resources.flatMap(x => x.pins);
  assert.equal(new Set(pins).size, pins.length, 'each pin in one resource');
  assert.equal(edge.programmer.preferred, 'openFPGALoader');
  assert.deepEqual([edge.programmer.tools.openFPGALoader.cable, edge.programmer.tools.openFPGALoader.verified], ['ft2232', true]);
  // (its SPI flash programmed, verified and booted on a real board, #7148)
  assert.deepEqual([edge.flash.part, edge.flash.verified], ['W25Q80DV', true]);
  const { EXAMPLES, exampleUcf } = await import('./examples-lib.mjs');
  for (const name of EXAMPLES) {
    const { text, unmatched } = exampleUcf(name, { board: 'edge-spartan6' });
    assert.deepEqual(unmatched, [], name);
    assert.doesNotMatch(text, /# no pin on the board/, name);
  }
  const { text } = exampleUcf('clock-fpga', { board: 'edge-spartan6' });
  const locs = Object.fromEntries([...text.matchAll(/^NET "([^"]+)"\s+LOC = "([^"]+)"/gm)].map(m => [m[1], m[2]]));
  assert.deepEqual(['clk', 'sw<0>', 'sw<1>', 'btn<0>', 'btn<3>', 'led<0>', 'seg<0>', 'seg<6>', 'dp', 'an<0>', 'an<3>'].map(n => locs[n]),
    ['P84', 'P22', 'P21', 'P40', 'P44', 'P33', 'P143', 'P137', 'P134', 'P127', 'P133']);
  assert.match(text, /TIMESPEC "TS_clk" = PERIOD "clk" 20 ns HIGH 50% ;/);
});
