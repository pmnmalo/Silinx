// The port bits a board has no resource for, on the free pins of its headers (#3709): boardAutoAssign puts them there
// in the order of the ports (an input with a pull-down, a serial rx with a pull-up), each with its UCF comment; what no
// header pin is left for stays unmatched; a board with no headers leaves them unmatched, as before. ISE's build of such
// a project (the clock example on the Mimas V2, its an<3>: the board has 3 digits) is then not refused, and warns.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { boardAutoAssign, generateUcf } from '../packages/silinx-fpga/src/parts.js';
import { findBoard } from '../core/devices.js';
import { S3A_HEADER_BITS, s3aHeaderWarnings } from './s3a-header-warnings.mjs';

const BOARD = {
  name: 'Test board',
  resources: [
    { name: 'clk', pins: ['C1'], dir: 'in', group: 'Clock', extra: { period: '10 ns' } },
    { name: 'led', pins: ['L1', 'L2'], dir: 'out', group: 'LEDs' },
    { name: 'hdr', pins: ['H1', 'H2', 'H3', 'H4'], dir: 'inout', group: 'Headers' },
  ],
};
const PORTS = [
  { name: 'clk', dir: 'in', width: 1, msb: null, lsb: null },
  { name: 'led', dir: 'out', width: 3, msb: 2, lsb: 0 },
  { name: 'go', dir: 'in', width: 1, msb: null, lsb: null },
  { name: 'rx', dir: 'in', width: 1, msb: null, lsb: null },
  { name: 'y', dir: 'out', width: 2, msb: 1, lsb: 0 },
];

test('#3709 the bits a board has no pin for go on its headers\' free pins, in the order of the ports', () => {
  const r = boardAutoAssign(PORTS, BOARD);
  assert.deepEqual(r.unmatched, ['y[1..]']);   // (4 header pins: led<2>, go, rx, y<0>)
  assert.deepEqual(r.onHeaders, [
    { port: 'led', nets: [['led<2>', 'hdr<0>']] }, { port: 'go', nets: [['go', 'hdr<1>']] },
    { port: 'rx', nets: [['rx', 'hdr<2>']] }, { port: 'y', nets: [['y<0>', 'hdr<3>']] }]);
  assert.deepEqual(r.matched, ['clk', 'led', 'go', 'rx', 'y']);
  const ucf = generateUcf({ ports: PORTS, assignments: r.assignments, clocks: r.clocks });
  assert.match(ucf, /^NET "led<1>"\s+LOC = "L2" ;$/m);
  assert.match(ucf, /^NET "led<2>"\s+LOC = "H1" ;  # no pin on the board: on the header pin hdr<0>$/m);
  assert.match(ucf, /^NET "go"\s+LOC = "H2" \| PULLDOWN ;  # no pin on the board: on the header pin hdr<1>$/m);
  assert.match(ucf, /^NET "rx"\s+LOC = "H3" \| PULLUP ;  # no pin on the board: on the header pin hdr<2>$/m);
  assert.match(ucf, /^NET "y<0>"\s+LOC = "H4" ;  # no pin on the board: on the header pin hdr<3>$/m);
  assert.match(ucf, /^# NET "y<1>"\s+LOC = "" ;  # unassigned$/m);
});

test('#3709 a header pin a port took by name is not taken again; a board with no headers leaves the bits unmatched', () => {
  const ports = [{ name: 'hdr', dir: 'out', width: 1, msb: null, lsb: null }, { name: 'z', dir: 'out', width: 1, msb: null, lsb: null }];
  const r = boardAutoAssign(ports, BOARD);
  assert.equal(r.assignments.hdr.loc, 'H1');
  assert.deepEqual(r.onHeaders, [{ port: 'z', nets: [['z', 'hdr<1>']] }]);
  const none = boardAutoAssign(PORTS, { name: 'No headers', resources: BOARD.resources.filter(x => x.group !== 'Headers') });
  assert.deepEqual(none.unmatched, ['led[2..]', 'go', 'rx', 'y']);
  assert.deepEqual(none.onHeaders, []);
  // (byDirection's switches and LEDs first: the headers take what is left)
  const by = boardAutoAssign(PORTS, BOARD, { byDirection: true });
  assert.deepEqual(by.unmatched, ['y[1..]']);
});

test('#6660 by direction, a display\'s and a VGA\'s ports go whole to the headers, never on the board\'s spare LEDs (an RGB LED); with no headers, unconnected (#8356)', () => {
  // (a board with a spare RGB LED and a header, as the Cmod A7: led takes its LEDs by name, seg, dp and an none)
  const board = { name: 'RGB board', resources: [...BOARD.resources, { name: 'rgb', pins: ['R1', 'R2', 'R3'], dir: 'out', group: 'LEDs', extra: { activeLow: true } },
    { name: 'dip', pins: Array.from({ length: 12 }, (_, i) => `D${i + 1}`), dir: 'inout', group: 'Headers' }] };
  const ports = [{ name: 'led', dir: 'out', width: 2, msb: 1, lsb: 0 }, { name: 'seg', dir: 'out', width: 7, msb: 6, lsb: 0 }, { name: 'dp', dir: 'out', width: 1, msb: null, lsb: null },
    { name: 'an', dir: 'out', width: 4, msb: 3, lsb: 0 }, { name: 'y', dir: 'out', width: 1, msb: null, lsb: null }];
  const r = boardAutoAssign(ports, board, { byDirection: true });
  assert.deepEqual(r.unmatched, []);
  // (y, no display's, on the spare LEDs as before; the display's twelve bits on the headers, in their order)
  assert.deepEqual(r.byDirection, [{ port: 'y', nets: [['y', 'rgb<0>']] }]);
  assert.deepEqual(r.onHeaders.map(h => [h.port, h.nets.map(n => n[1])]), [['seg', ['hdr<0>', 'hdr<1>', 'hdr<2>', 'hdr<3>', 'dip<0>', 'dip<1>', 'dip<2>']], ['dp', ['dip<3>']],
    ['an', ['dip<4>', 'dip<5>', 'dip<6>', 'dip<7>']]]);
  assert.ok(!['seg<0>', 'seg<1>', 'seg<2>'].some(n => /^R/.test(r.assignments[n].loc)));
  // (a VGA's ports the same, #6660)
  assert.deepEqual(boardAutoAssign([{ name: 'vga_hsync', dir: 'out', width: 1, msb: null, lsb: null }], board, { byDirection: true }).onHeaders.map(h => h.nets), [[['vga_hsync', 'hdr<0>']]]);
  // (sseg, an alias, the same)
  assert.deepEqual(boardAutoAssign([{ name: 'sseg', dir: 'out', width: 2, msb: 1, lsb: 0 }], board, { byDirection: true }).onHeaders.map(h => h.port), ['sseg']);
  // a board with no headers: the display's ports left unconnected, never on the spare LEDs (#8356); y on them
  const none = boardAutoAssign(ports, { name: 'No headers', resources: board.resources.filter(x => x.group !== 'Headers') }, { byDirection: true });
  assert.deepEqual(none.byDirection, [{ port: 'y', nets: [['y', 'rgb<0>']] }]);
  assert.deepEqual(none.unmatched, ['seg', 'dp', 'an']);
});

test('#3709 ISE\'s build of the clock example on the Mimas V2: not refused, its an<3> on a header pin warned', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-headers-'));
  try {
    const { exampleProject } = await import('./examples-lib.mjs');
    const ise = await import('../server/ise.js');
    const { dir, project } = exampleProject('clock-fpga', { board: 'mimas-v2' }, tmp);
    const g = await ise.generateBuild(project, dir);
    assert.deepEqual(g.warnings, ['an<3>: the mimas-v2 has no pin for it; it is on the header pin io_p6<0> (the board\'s constraints)']);
    assert.match(fs.readFileSync(path.join(g.buildDir, 'digital_clock.ucf'), 'utf8'), /^NET "an<3>"\s+LOC = "U7" \| IOSTANDARD = LVCMOS33 ;/m);
    // (the board's constraints of the old table: an<0..3> and dp with no pin, refused)
    fs.writeFileSync(path.join(dir, project.constraints), fs.readFileSync(path.join(dir, project.constraints), 'utf8').replace(/^NET "(an<\d>|dp)".*$/gm, ''));
    await assert.rejects(ise.generateBuild(project, dir), /5 top-level port bit\(s\) have no pin location \(LOC\) for the mimas-v2 board: an<0>, an<1>, an<2>, an<3>, dp/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// (#3741) the Elbert V2's display on its own pins: ISE's build of the examples warns of an<3> alone (3 digits), and of the
// uart's rx and tx (no USB-UART on the board), not of the display's an<0..2> and dp, which the old table put on headers
test('#3741 ISE\'s build of the examples on the Elbert V2: only an<3> (and the uart\'s rx, tx) on header pins, warned', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-headers-'));
  try {
    const { exampleProject, EXAMPLES } = await import('./examples-lib.mjs');
    const ise = await import('../server/ise.js');
    const on = (bit, pin) => `${bit}: the elbert-v2 has no pin for it; it is on the header pin io_p1<${pin}> (the board's constraints)`;
    const expected = { 'gates-fpga': [], 'vga-fpga': [], 'uart-fpga': [on('rx', 0), on('tx', 1), on('an<3>', 2)] };
    for (const name of EXAMPLES) {
      const { dir, project } = exampleProject(name, { board: 'elbert-v2' }, path.join(tmp, name));
      const g = await ise.generateBuild(project, dir);
      assert.deepEqual(g.warnings, expected[name] ?? [on('an<3>', 0)], name);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// (#8997) a header that holds a display, the Spartan-3E Starter Kit's J1, J2 and J4: its ports' even after others in the order of
// the ports, which go on the other headers while a display's port is left without a pin; with none, on the first header
test('#8997 the Starter Kit\'s FX2 pins by their signals\' names (UG230, table 15-1), one for each', () => {
  const by = Object.fromEntries(findBoard('s3e-starter').resources.filter(r => r.names).map(r => [r.name, Object.fromEntries(r.names.map((n, i) => [n, r.pins[i]]))]));
  assert.deepEqual(Object.keys(by), ['fx2_io', 'fx2_clk']);
  assert.deepEqual([by.fx2_io.FX2_IO21, by.fx2_io.FX2_IO30, by.fx2_io.FX2_IO34, by.fx2_io.FX2_IO39], ['A13', 'C4', 'G9', 'C3']);
  assert.deepEqual(by.fx2_clk, { FX2_CLKIN: 'E10', FX2_CLKOUT: 'D10', FX2_CLKIO: 'D9' });
  for (const r of findBoard('s3e-starter').resources) if (r.names) assert.equal(r.names.length, r.pins.length, r.name);
});

test('#8997 a header that holds a display: the design\'s display on it, the other ports on the other headers, on it when they are full', () => {
  const held = { ...BOARD, resources: [...BOARD.resources.slice(0, 2), { name: 'j', pins: ['J1', 'J2'], dir: 'inout', group: 'Headers', holds: 'display' }, { name: 'fx', pins: ['F1', 'F2'], dir: 'inout', group: 'Headers' }] };
  const bus = (name, dir, width) => ({ name, dir, width, msb: width - 1, lsb: 0 });
  const locs = ports => Object.fromEntries(Object.entries(boardAutoAssign(ports, held).assignments).map(([n, a]) => [n, a.loc]));
  assert.deepEqual(locs([bus('sw', 'in', 1), bus('an', 'out', 2)]), { 'sw<0>': 'F1', 'an<0>': 'J1', 'an<1>': 'J2' });
  assert.deepEqual(locs([bus('sw', 'in', 2)]), { 'sw<0>': 'J1', 'sw<1>': 'J2' });
  // (three switches: the third on the display's header, the first digit on the pin left there, the second on none)
  const r = boardAutoAssign([bus('sw', 'in', 3), bus('an', 'out', 2)], held);
  assert.deepEqual(Object.values(r.assignments).map(a => a.loc), ['F1', 'F2', 'J1', 'J2']);
  assert.deepEqual(r.unmatched, ['an[1..]']);
});

// (#3872) the Spartan-3A Starter Kit has no seven-segment display: its 6-pin headers J18 and J20 and its FX2 connector
// (UG334 ch. 15: figs. 15-11, table 15-1) take the display's bits, which J19's 4 pads alone could not (ISE's build of the
// clock example refused 11 bits); every example's build goes ahead, warning of each bit on a header pin, in this order
test('#3872 ISE\'s build of the examples on the Spartan-3A Starter Kit: the display on J18, J20 and the FX2 connector, warned', async () => {
  const dev = await import('../core/devices.js');
  const res = dev.findBoard('s3a-starter').resources, pins = name => res.find(r => r.name === name).pins;
  assert.deepEqual(pins('j18_io'), ['AA21', 'AB21', 'AA19', 'AB19']);
  assert.deepEqual(pins('j20_io'), ['V14', 'V15', 'W16', 'V16']);
  assert.deepEqual(pins('fx2_io').slice(0, 8), ['A13', 'B13', 'A14', 'B15', 'A15', 'A16', 'A17', 'B17']);
  assert.equal(pins('fx2_io').length, 40);
  assert.equal(pins('fx2_io')[39], 'P20');
  assert.deepEqual(pins('fx2_clk'), ['M22', 'L22', 'L21']);
  const all = res.flatMap(r => r.pins);
  assert.equal(new Set(all).size, all.length, 'no pin in two resources');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-headers-'));
  try {
    const { exampleProject, EXAMPLES } = await import('./examples-lib.mjs');
    const ise = await import('../server/ise.js');
    assert.deepEqual(Object.keys(S3A_HEADER_BITS), EXAMPLES);
    for (const name of EXAMPLES) {
      const { dir, project } = exampleProject(name, { board: 's3a-starter' }, path.join(tmp, name));
      const g = await ise.generateBuild(project, dir);
      assert.deepEqual(g.warnings, s3aHeaderWarnings(name), name);
      if (name === 'clock-fpga') assert.match(fs.readFileSync(path.join(g.buildDir, 'digital_clock.ucf'), 'utf8'), /^NET "dp"\s+LOC = "B15" /m);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
