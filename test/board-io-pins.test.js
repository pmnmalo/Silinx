// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An FPGA board's own I/O as pins of its part on the bench (#8931, core/circuit-boards.js ioPins): every board drawn with
// its chip has a pin for each I/O Show inside gives a point (its table, BOARD_IO, the drawings' own: written again here
// and compared), each exactly on its place, its part's own pin (#9079: off the grid, to a hundredth; its grid point before
// #9079 kept, `grid`, within two steps of it), after its connectors' pins; a saved wire on that grid point moved onto
// the pin as the circuit is read, a wire's end on it kept off the grid, edit_circuit's and the orthogonal router's too; such a pin never joins a breadboard's hole under the board; on a bench, a wire to it is the
// design's port there (an output drives the circuit and a scope sees it; an input its board's control drives, #8971: a
// probe or a scope reads the button the board sets, the clock's ticks at its period); Check says a design's output, or a
// board's control, on a net a part's output or the supply drives; and a run carries both.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BOARD_PARTS, BOARD_ART, ioPins, nearestFree } from '../core/circuit-boards.js';
import { boardDescription } from '../core/board-description.js';
import { BOARD_IO, BOARD_IO_WAS, boardIoPoints, boardIoWas, ioCode } from '../core/board-io-table.js';
import { BOARDS } from '../core/boards.js';
import { BOARD_CHIP, boardIo } from '../core/board-chip-wiring.js';
import { circuitNets } from '../core/circuit-net.js';
import { partPins, onboardPoints } from '../core/circuit-parts.js';
import { addWire, pointOf } from '../core/circuit-edit.js';
import { moveWireEnd } from '../core/circuit-wire-edit.js';
import { routeOrthogonal } from '../core/circuit-route.js';
import { normalizeSystem } from '../core/bench-doc.js';
import { normalizeCircuit } from '../core/circuit.js';
import { circuitNodePins } from '../core/bench-circuit.js';
import { analyzeSystem } from '../core/bench-check.js';
import { systemInputs, systemFromInputs, systemReport } from '../core/bench-run.js';
import { engineOf } from '../core/bench-contract.js';
import { uartNetlist } from './system-sim-lib.mjs';
import { ioPointsTable, withTable } from '../scripts/board-io-points.mjs';

const up = (s) => String(s).toUpperCase();

test('#8931 the I/O points\' table is the drawings\' (node scripts/board-io-points.mjs writes it again), a board for each drawn with its chip; its code read back', async () => {
  const src = fs.readFileSync(new URL('../core/board-io-table.js', import.meta.url), 'utf8'), t = await ioPointsTable();
  assert.equal(await withTable(src, t), src, 'core/board-io-table.js\'s BOARD_IO: node scripts/board-io-points.mjs');
  assert.deepEqual(Object.keys(BOARD_IO).sort(), Object.keys(BOARD_CHIP).sort());
  for (const [id, row] of Object.entries(t)) assert.deepEqual(boardIoPoints(id), row, id);
  assert.equal(boardIoPoints('arduino-uno'), null);
  // (half a pixel, two characters of 64 a coordinate, each resource's points in a row)
  assert.equal(ioCode({ 'led 0': [0, 0.5], 'led 1': [1061, 2047.5], 'sw 0': [10, 20] }), 'led:0001XA__ sw:0K0e');
});

test('#8931 the nearest free grid point: the place\'s own, else the nearest, a tie the higher then the left one', () => {
  assert.deepEqual(nearestFree(3.2, 4.4, new Set()), [3, 4]);
  assert.deepEqual(nearestFree(3.2, 4.4, new Set(['3,4'])), [3, 5]);
  assert.deepEqual(nearestFree(3, 4, new Set(['3,4'])), [3, 3]);
  assert.deepEqual(nearestFree(3, 4, new Set(['3,4', '3,3'])), [2, 4]);
  // (a ring taken: the next one out)
  const ring = new Set([...Array(9).keys()].map((i) => `${2 + (i % 3)},${3 + Math.floor(i / 3)}`));
  assert.deepEqual(nearestFree(3, 4, ring), [3, 2]);
});

test('#8931 each FPGA board drawn with its chip: a pin for each of its I/O, each on a point of its own near its place, after its connectors\' pins', () => {
  let boards = 0;
  for (const d of BOARD_PARTS) {
    const id = d.art ?? d.board, io = d.pins.filter((q) => q.onboard), own = d.pins.filter((q) => !q.onboard);
    if (!boardIoPoints(id)) { assert.deepEqual(io.map((q) => q.name), /^arduino-pro-mini/.test(d.type) ? ['A4', 'A5', 'A6', 'A7'] : [], d.type); continue; }   // (a Pro Mini's holes inside it, #10121)
    boards++;
    const board = BOARDS.find((b) => b.id === d.board), headerLocs = new Set(own.filter((q) => q.loc).map((q) => up(q.loc)));
    // (the resources' pins the drawing places that no connector's pin is: each once)
    const expect = [];
    for (const r of board.resources) r.pins.forEach((loc, k) => { if (loc && boardIoPoints(id)[`${r.name} ${k}`] && !headerLocs.has(up(loc)) && !expect.includes(up(loc))) expect.push(up(loc)); });
    assert.deepEqual(io.map((q) => up(q.loc)), expect, d.type);
    // (numbered after its own)
    const last = Math.max(0, ...own.map((q) => q.n));
    assert.deepEqual(io.map((q) => q.n), io.map((_, i) => last + i + 1), d.type);
    assert.equal(new Set(d.pins.map((q) => `${q.dx},${q.dy}`)).size, d.pins.length, `${d.type}: a point each`);
    assert.equal(new Set(d.pins.map((q) => up(q.name))).size, new Set(own.map((q) => up(q.name))).size + io.length, `${d.type}: a name each`);
    const grids = new Set(own.map((q) => `${q.dx},${q.dy}`));
    for (const q of io) {
      // (at its own standard's level, #5496; none given: the board's)
      assert.deepEqual([q.dir, q.volts], ['board', boardDescription(d.board).pins.get(up(q.loc)).volts ?? d.vio ?? 3.3], `${d.type} ${q.name}`);
      // (on its place, its drawing's point in grid steps from pin 1, #9079: no lead)
      const a = BOARD_ART[id], r = board.resources.find((x) => x.pins.some((l) => up(l) === up(q.loc)));
      const [x, y] = boardIoPoints(id)[`${r.name} ${r.pins.findIndex((l) => up(l) === up(q.loc))}`];
      assert.deepEqual([q.dx, q.dy], [Math.round(((x - a.pin1[0]) / a.pitch) * 100) / 100 || 0, Math.round(((y - a.pin1[1]) / a.pitch) * 100) / 100 || 0], `${d.type} ${q.name}`);
      assert.equal('at' in q, false);
      // (its grid point before #9079: one of its own, within two steps of it, 2.002 the most: the DE2-115's VGA_VSYNC)
      assert.ok(q.grid.every(Number.isInteger) && Math.hypot(q.dx - q.grid[0], q.dy - q.grid[1]) <= 2.01, `${d.type} ${q.name}: ${q.grid} from ${q.dx},${q.dy}`);
      assert.ok(!grids.has(`${q.grid}`), `${d.type} ${q.name}: its grid point its own`);
      grids.add(`${q.grid}`);
    }
    // (Show inside's I/O as it was: its connectors' pins, then its resources')
    assert.deepEqual(boardIo(d), boardIo({ ...d, pins: own }), d.type);
    assert.deepEqual(ioPins({ ...d, pins: own }, BOARD_ART[id], boardIoPoints, boardIoWas), io, d.type);
  }
  assert.ok(boards >= 42, `${boards} boards`);
  // (the Basys2's: its LEDs, switches, buttons, display, clocks, VGA and PS/2; an Arduino none)
  const b2 = BOARD_PARTS.find((d) => d.board === 'basys2').pins.filter((q) => q.onboard);
  assert.equal(b2.length, 46);
  assert.deepEqual(['MCLK', 'LED0', 'SW0', 'BTN0', 'SEG0', 'AN3', 'VGA_HSYNC', 'PS2_DATA'].map((s) => b2.find((q) => q.name === s)).map((q) => [q.name, q.loc, q.dx, q.dy, q.grid]),
    [['MCLK', 'B8', 17.27, 4.18, [17, 4]], ['LED0', 'M5', 18.76, 18.66, [19, 19]], ['SW0', 'P11', 20.26, 20.26, [20, 20]], ['BTN0', 'G12', 32.89, 22.06, [33, 22]],
      ['SEG0', 'L14', 24.54, 17.16, [25, 17]], ['AN3', 'K14', 26.13, 17.11, [26, 17]], ['VGA_HSYNC', 'J14', 31.6, 11.13, [31, 11]], ['PS2_DATA', 'C3', -3.04, 5.1, [-3, 5]]]);
  assert.deepEqual(BOARD_PARTS.find((d) => d.board === 'arduino-uno').pins.filter((q) => q.onboard), []);
});

test('#8931 a board\'s I/O pin is on the board, not on a breadboard\'s hole under it; a connector\'s pin on a hole is in its strip', () => {
  // (the Atlys's UART_RX, on a grid point of its own (#9079: its place), over a1)
  const m = normalizeCircuit({ name: 'c', parts: [{ id: 'BB1', type: 'breadboard-half', x: 0, y: 0 }, { id: 'F1', type: 'fpga-atlys', x: 16, y: 12 }], wires: [{ id: 'w1', points: [[0, 2], [0, 6]] }] });
  const nets = circuitNets(m), led = partPins(m.parts[1]).find((q) => q.name === 'UART_RX');
  assert.deepEqual([led.x, led.y, led.onboard], [0, 0, true]);
  assert.deepEqual(nets.at.get('0,0').holes, []);
  assert.notEqual(nets.pinNet.get(`F1.${led.n}`), nets.nets.findIndex((n) => n.wires.includes('w1')));
  assert.equal(nets.nets[nets.pinNet.get(`F1.${led.n}`)].holes.length, 0);
  // (without the board, a1 is the wire's strip's)
  const bare = circuitNets(normalizeCircuit({ name: 'c', parts: [{ id: 'BB1', type: 'breadboard-half', x: 0, y: 0 }, { id: 'D1', type: 'led', x: 0, y: 0 }], wires: [{ id: 'w1', points: [[0, 2], [0, 6]] }] }));
  assert.equal(bare.pinNet.get('D1.1'), bare.nets.findIndex((n) => n.wires.includes('w1')));
});

const B2 = (wires, x = 0, y = 30, more = []) => normalizeCircuit({ name: 'c', parts: [{ id: 'F1', type: 'fpga-basys2', x, y }, { id: 'OSC1', type: 'oscilloscope', x: 19, y: 60 }, ...more], wires });
const pin = (m, name) => { const q = partPins(m.parts[0]).find((p) => p.name === name); return [q.x, q.y]; };
const netOf = (m, wire) => { const n = circuitNets(m); return n.nets.find((x) => x.wires.includes(wire)).pins.map((q) => `${q.part}.${q.name}`).sort(); };

test('#9079 a wire\'s end on a board\'s I/O pin is kept off the grid; elsewhere on the grid; edit_circuit wires to it by name and by its point', () => {
  const led0 = pin(B2([]), 'LED0');
  assert.deepEqual(led0, [18.76, 48.66]);
  // (its end there kept; a bend off the grid, or an end off the grid on no such pin, on the grid)
  const m = B2([{ id: 'w1', points: [[19, 60], [18.4, 55.6], [18.76, 48.66]] }, { id: 'w2', points: [[5.3, 70.2], [7, 70]] }]);
  assert.deepEqual(m.wires.map((w) => w.points), [[[19, 60], [18, 56], [18.76, 48.66]], [[5, 70], [7, 70]]]);
  assert.deepEqual(netOf(m, 'w1'), ['F1.LED0', 'OSC1.CH1']);
  // (its float's noise rounded to its hundredth)
  assert.deepEqual(B2([{ id: 'w1', points: [[19, 60], [18.760000000001, 48.659999999]] }]).wires[0].points, [[19, 60], [18.76, 48.66]]);
  // (edit_circuit: by its name, by its point; a point off the grid on no such pin refused)
  assert.deepEqual(pointOf(B2([]), 'F1.LED0'), led0);
  assert.deepEqual(pointOf(B2([]), [18.76, 48.66]), led0);
  assert.match(pointOf(B2([]), [18.5, 48.66]).error, /a place is a grid point/);
  const w = addWire(B2([]), { from: 'OSC1.CH1', to: 'F1.LED0' });
  assert.deepEqual([w.model.wires[0].points, netOf(w.model, w.id)], [[[19, 60], led0], ['F1.LED0', 'OSC1.CH1']]);
  const e = moveWireEnd(w.model, w.id, 'end', 'F1.LED1');
  assert.deepEqual(e.model.wires[0].points.at(-1), pin(B2([]), 'LED1'));
  // (onboardPoints: each pin's point and its grid point before #9079)
  assert.equal(onboardPoints(B2([])).get(`${led0}`), '19,49');
});

test('#9079 regression: a saved wire on a board\'s I/O pin\'s grid point before #9079 is moved onto the pin as the circuit is read; not when another pin is there', () => {
  // (the Basys2 at (0, 30): LED0's grid point (19, 49), BTN0's (33, 52); a wire's middle there stays)
  const m = B2([{ id: 'w1', points: [[19, 60], [19, 49]] }, { id: 'w2', points: [[33, 60], [33, 52]] }, { id: 'w3', points: [[10, 60], [19, 49], [12, 60]] }]);
  assert.deepEqual(m.wires.map((w) => w.points), [[[19, 60], pin(m, 'LED0')], [[33, 60], pin(m, 'BTN0')], [[10, 60], [19, 49], [12, 60]]]);
  assert.deepEqual(netOf(m, 'w1'), ['F1.LED0', 'OSC1.CH1']);
  // (again: the same; moved with the board and turned with it, its wires' ends with it)
  assert.deepEqual(normalizeCircuit(m), m);
  // (a part's pin on that grid point: the wire is its)
  const p = B2([{ id: 'w1', points: [[19, 60], [19, 49]] }], 0, 30, [{ id: 'P1', type: 'probe', x: 19, y: 49 }]);
  assert.deepEqual(p.wires[0].points, [[19, 60], [19, 49]]);
  // (a board turned: its grid point turned with it)
  const t = normalizeCircuit({ name: 'c', parts: [{ id: 'F1', type: 'fpga-basys2', x: 0, y: 30, rot: 1 }], wires: [{ id: 'w1', points: [[-19, 49], [-40, 60]] }] });
  const q = partPins(t.parts[0]).find((x) => x.name === 'LED0');
  assert.deepEqual(t.wires[0].points[0], [q.x, q.y]);
});

test('#9079 an orthogonal wire to a board\'s I/O pin: routed from the grid point nearest it, a short leg to the pin', () => {
  const m = B2([]), led0 = pin(m, 'LED0');
  const r = routeOrthogonal(m, [[19, 60], led0]);
  assert.deepEqual([r.points[0], r.points.at(-1), r.points.at(-2), r.straight], [[19, 60], led0, [19, 49], 0]);
  assert.ok(r.points.slice(0, -1).every((q) => q.every(Number.isInteger)));
});

// the uart design on the Basys2 (fpga): its btn on BTN0 (G12), its led<0> and led<1> on LED0 (M5) and LED1 (M11)
const PORTS = { uart: [{ name: 'clk', dir: 'in', width: 1 }, { name: 'rx', dir: 'in', width: 1 }, { name: 'tx', dir: 'out', width: 1 }, { name: 'btn', dir: 'in', width: 1 }, { name: 'led', dir: 'out', width: 8 }] };
const FPGA = { id: 'fpga', kind: 'fpga', module: 'uart', board: 'basys2', variant: '250', pins: { clk: 'B8', rx: 'J3', tx: 'A3', btn: 'G12', 'led<0>': 'M5', 'led<1>': 'M11' },
  interfaces: [{ name: 'uart', kind: 'uart', tx: 'tx', rx: 'rx', baud: 9600, frame: '8N1' }] };
const TERM = { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 9600, frame: '8N1' }] };
const BENCH = { id: 'bench', kind: 'circuit', circuit: 'src/bench.circ.json', interfaces: [] };
const SYS = normalizeSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [FPGA, TERM, BENCH], links: [{ id: 'console', kind: 'uart', a: 'term.serial', b: 'fpga.uart' }] });
// the bench: the Basys2 at (0, 30) (its LED0's grid point (19, 49), LED1's (16, 49), BTN0's (33, 52), MCLK's (17, 34),
// JA's GND (4, 30): the wires to them saved before #9079, moved onto the pins as the circuit is read); a logic probe P1 on
// BTN0 (or a logic switch S1, `sw`), an oscilloscope's CH1 on LED0
const bench = ({ sw = false, on = false, more = [], wires = [] } = {}) => normalizeCircuit({ name: 'bench', parts: [{ id: 'F1', type: 'fpga-basys2', x: 0, y: 30, label: 'fpga' },
  sw ? { id: 'S1', type: 'logic-switch', x: 33, y: 60, on } : { id: 'P1', type: 'probe', x: 33, y: 60 }, { id: 'OSC1', type: 'oscilloscope', x: 19, y: 60 }, ...more],
wires: [{ id: 'w1', points: [[33, 60], [33, 52]] }, { id: 'w2', points: [[19, 60], [19, 49]] }, ...wires] });
const check = (m) => analyzeSystem(SYS, { modules: PORTS, files: ['src/bench.circ.json'], circuits: { 'src/bench.circ.json': m } }).diags.map((d) => `${d.severity}: ${d.message}`);

test('#8931 #8971 a wire to a board\'s I/O pin is the design\'s port there: an output drives the circuit; an input its board\'s control drives, the circuit reads it', () => {
  assert.deepEqual(circuitNodePins(SYS, BENCH, bench(), { ports: PORTS }).pins.map((p) => [p.name, p.nodePin, p.port, p.loc, p.to, !!p.board]),
    [['F1:LED0', 'led[0]', 'led<0>', 'M5', 'circuit', false], ['F1:BTN0', 'btn', 'btn', 'G12', 'read', true]]);
  // (a switch on BTN0: the board's button's still, the switch's output a short)
  const r = circuitNodePins(SYS, BENCH, bench({ sw: true }), { ports: PORTS });
  assert.deepEqual([r.pins.map((p) => [p.name, p.to, !!p.board]), r.problems], [[['F1:LED0', 'circuit', false], ['F1:BTN0', 'read', true]],
    [{ severity: 'error', message: 'bench: Short circuit: fpga BTN0 and S1 out drive one net (a short whenever they differ)' }]]);
  // (a pin no port is on: said, as a connector's)
  const sw = bench({ more: [{ id: 'P2', type: 'probe', x: 20, y: 62 }], wires: [{ id: 'w3', points: [[20, 62], [20, 50]] }] });
  assert.deepEqual(circuitNodePins(SYS, BENCH, sw, { ports: PORTS }).problems, [{ severity: 'warning', message: 'bench: fpga SW0 (pin P11) is wired in the circuit, but no port of fpga\'s module is on that pin' }]);
});

test('#8931 #8971 Check Bench: no problem when each net has one driver; a design\'s output, or a board\'s control on its input, on a net a part\'s output, the supply or another of them drives, an error', () => {
  assert.deepEqual(check(bench()), []);
  // (a second switch on LED1, the design's led<1>)
  assert.deepEqual(check(bench({ more: [{ id: 'S2', type: 'logic-switch', x: 16, y: 60 }], wires: [{ id: 'w3', points: [[16, 60], [16, 49]] }] })),
    ['error: bench: Short circuit: fpga LED1 and S2 out drive one net (a short whenever they differ)']);
  // (LED1 on the board's GND, its JA's)
  assert.deepEqual(check(bench({ wires: [{ id: 'w3', points: [[16, 49], [4, 30]] }] })), ['error: bench: Short circuit: fpga LED1 drives the supply\'s − rail']);
  // (LED0 and LED1 joined: said once)
  assert.deepEqual(check(bench({ wires: [{ id: 'w3', points: [[16, 49], [19, 49]] }] })), ['error: bench: Short circuit: fpga LED0 and fpga LED1 drive one net (a short whenever they differ)']);
  // (#8971: a switch on BTN0, the board's button's; BTN0 on GND; BTN0 and LED0 joined)
  assert.deepEqual(check(bench({ sw: true })), ['error: bench: Short circuit: fpga BTN0 and S1 out drive one net (a short whenever they differ)']);
  assert.deepEqual(check(bench({ wires: [{ id: 'w3', points: [[33, 52], [4, 30]] }] })), ['error: bench: Short circuit: fpga BTN0 drives the supply\'s − rail']);
  assert.deepEqual(check(bench({ wires: [{ id: 'w3', points: [[33, 52], [19, 49]] }] })), ['error: bench: Short circuit: fpga LED0 and fpga BTN0 drive one net (a short whenever they differ)']);
});

const run = async (m, ns, before = () => {}) => {
  const inputs = await systemInputs(SYS, { ports: PORTS, netlist: () => uartNetlist(), firmware: async () => '', circuit: async () => JSON.stringify(m) });
  assert.equal(inputs.error, undefined);
  const r = systemFromInputs(SYS, inputs);
  assert.equal(r.error, undefined);
  before(r);
  r.sim.run(ns * 1e3);
  return { r, rep: systemReport(r), node: engineOf(r.sim.nodes.get('bench')) };
};

test('#8931 #8971 a run through a board\'s I/O pins: the scope on LED0 sees its led<0>; the board\'s button pressed, its BTN0 read by a probe and the scope\'s CH2, the design\'s message', async () => {
  // (CH2, at (20, 60), on P1's tip, BTN0's net)
  const m = bench({ wires: [{ id: 'w3', points: [[20, 60], [20, 62], [33, 62], [33, 60]] }] });
  const { rep, node } = await run(m, 60e6, (r) => { r.sim.nodes.get('fpga').setPin('btn', 1); r.terminals.get('term').send([0x41]); });
  assert.equal(rep.terminals.term, 'HAello from Silinx!\r\n');
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
  assert.deepEqual(rep.traffic.filter((t) => t.link === 'bench').map((t) => [t.wire, t.from, t.to]), [['bench_F1_LED0', 'fpga.led[0]', 'bench.F1:LED0']]);
  const [ch1, ch2] = node.scopeScreens({ OSC1: { tdiv: 0.005 } }).OSC1.m;
  assert.deepEqual([ch1.min, ch1.max, ch2.min, ch2.max], [0, 3.3, 3.3, 3.3]);
  assert.equal(node.value('F1:BTN0'), 1);
});

test('#8971 the board\'s clock on its MCLK: the scope sees it tick at its 50 MHz', async () => {
  const m = bench({ more: [{ id: 'OSC2', type: 'oscilloscope', x: 17, y: 70 }], wires: [{ id: 'w3', points: [[17, 70], [17, 34]] }] });
  const { rep, node } = await run(m, 2000);
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
  const ch1 = node.scopeScreens({ OSC2: { tdiv: 2e-8 } }).OSC2.m[0];
  assert.deepEqual([ch1.min, ch1.max, Math.round(ch1.frequency), Math.round(ch1.duty)], [0, 3.3, 50e6, 50]);
});

test('#10498 a board whose I/O points moved, its drawing corrected: a saved circuit\'s wires on them still on the same pins, the part turned or not; none on another\'s', () => {
  assert.equal(boardIoWas('atlys'), null);
  // (the points of a Nexys2 as v16.0.3 wrote them, by hand: CLK's and LD0's, in grid steps from JA1, to a hundredth)
  const w = { parts: [{ id: 'F1', type: 'fpga-nexys2', x: 10, y: 20 }], wires: [{ id: 'w1', points: [[31.97, 33.71], [90, 90]] }, { id: 'w2', points: [[80, 80], [15, 54.29]] }] };
  assert.deepEqual(circuitNets(normalizeCircuit(w)).nets.filter((n) => n.wires.length).map((n) => [n.wires[0], n.pins.map((p) => p.name).join()]).sort(), [['w1', 'CLK'], ['w2', 'LED0']]);
  for (const id of Object.keys(BOARD_IO_WAS)) {
    const type = `fpga-${id}`, moved = BOARD_PARTS.find((d) => d.type === type).pins.filter((p) => p.moved);
    assert.equal(moved.length, { basys2: 1, 'mimas-v2': 79, nexys2: 48 }[id] ?? moved.length, id);
    for (const rot of [0, 1, 2, 3]) for (const p of moved) {
      let [x, y] = p.moved;
      for (let k = 0; k < rot; k++) [x, y] = [-y, x];
      const m = normalizeCircuit({ parts: [{ id: 'F1', type, x: 3, y: 4, rot }], wires: [{ id: 'w1', points: [[3 + x, 4 + y], [500, 500]] }] });
      assert.deepEqual(circuitNets(m).nets.find((n) => n.wires.includes('w1')).pins.map((q) => q.name), [p.name], `${id} ${p.name} rot ${rot}`);
      assert.deepEqual(normalizeCircuit(m), m, `${id} ${p.name}: read again, the same`);
    }
  }
});
