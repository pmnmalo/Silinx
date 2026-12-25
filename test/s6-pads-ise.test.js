// The Spartan-6's pads as ISE times them: the wires to and from the pads of the four edges (#10781) and the pads' own delays by
// I/O standard, drive and slew (#10777). The figures are ISE 14.7's (reportgen's, trce's), on designs routed here
// (25 December 2026), on the XC6SLX9 at -2 and the XC6SLX16 at -3.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { s6Device } from './s6-lib.mjs';
import { arcsS6, clockArrivalsS6, nodeType, nodeWire, padDelaysS6, pathCounts, speedModelS6, timedS6, wireDelay } from '../packages/silinx-fpga/src/fpga/s6/timing.js';
import { fitPads6, padWires6 } from '../packages/silinx-fpga/research/s6/fit-pads6.mjs';
import { fitTristate6 } from '../packages/silinx-fpga/research/s6/fit-tristate6.mjs';
import { PAD_ARCS } from '../packages/silinx-fpga/research/s6/pad-arcs6.mjs';

const PARTS = { '-2': 'xc6slx9csg324-2', '-3': 'xc6slx16csg324-3' }, model = g => speedModelS6(PARTS[g]);

// what it is (both: an input whose pair's other pad is one too, through the pair's first ILOGIC2), the column and row of its first wire's tile, its wires, its net's loads, ISE's delay
const ROUTES = [
  ['-2 to T', 8, 4, 'L_BQ LOGICOUT17 NW2E1 LOGICIN_B15 D1_OLOGIC_SITE_S OQ_OLOGIC_SITE_S TIOB_O3 TIOB_O3_PINW', 3, 2.243],
  ['-2 from T', 29, 0, 'TIOB_IBUF2_PINW TIOB_IBUF2 D_ILOGIC_IDATAIN_IODELAY_S D_ILOGIC_SITE_S FABRICOUT_ILOGIC_SITE_S IOI_INTER_LOGICOUT7 LOGICOUT7 WR1E1 GFAN0 LOGICIN_B54 L_D1', 1, 2.628],
  ['-2 to B', 8, 67, 'XX_CQ LOGICOUT8 SR1B3 SS2B3 LOGICIN_B31 D1_OLOGIC_SITE OQ_OLOGIC_SITE BIOI_OUTER_O0 BIOB_O3_PINW', 3, 2.357],
  ['-2 from B', 14, 72, 'BIOB_IBUF2_PINW BIOI_OUTER_IBUF1 D_ILOGIC_IDATAIN_IODELAY_S D_ILOGIC_SITE_S FABRICOUT_ILOGIC_SITE_S IOI_INTER_LOGICOUT7 LOGICOUT7 NN2E0 LOGICIN_B45 L_C1', 1, 2.502],
  ['-2 to L', 6, 12, 'M_CQ LOGICOUT20 WL1E1 NL1E1 LOGICIN_B15 D1_OLOGIC_SITE_S OQ_OLOGIC_SITE_S LIOB_O1 LIOB_O1_PINW', 3, 2.269],
  ['-2 from L', 0, 14, 'LIOB_IBUF0_PINW LIOB_IBUF0 D_ILOGIC_IDATAIN_IODELAY_S D_ILOGIC_SITE_S FABRICOUT_ILOGIC_SITE_S IOI_INTER_LOGICOUT7 LOGICOUT7 ER1B1 LOGICIN_B54 M_D1', 1, 2.547],
  ['-2 to R', 39, 7, 'L_BQ LOGICOUT17 ER1B2 LOGICIN_B53 LOGICIN_B15 D1_OLOGIC_SITE_S OQ_OLOGIC_SITE_S RIOI_IOB_O1 RIOB_O1_PINW', 3, 2.289],
  ['-2 from R', 44, 39, 'RIOB_IBUF0_PINW RIOI_IOB_IBUF0 D_ILOGIC_IDATAIN_IODELAY_S D_ILOGIC_SITE_S FABRICOUT_ILOGIC_SITE_S IOI_INTER_LOGICOUT7 LOGICOUT7 SS2B0 WL1E_N3 LOGICIN_B7 XX_B1', 1, 2.627],
  ['-2 both B', 19, 72, 'BIOB_IBUF0_PINW BIOI_INNER_IBUF0 D_ILOGIC_IDATAIN_IODELAY D_ILOGIC_SITE FABRICOUT_ILOGIC_SITE IOI_INTER_LOGICOUT0 LOGICOUT0 NN4E0 EL1B3 FAN_B LOGICIN_B29 L_A1', 1, 2.951],
  ['-3 to T', 49, 7, 'L_CQ LOGICOUT20 NN4E2 NL1E1 LOGICIN_B15 D1_OLOGIC_SITE_S OQ_OLOGIC_SITE_S TIOB_O1 TIOB_O1_PINW', 3, 1.694],
  ['-3 from T', 5, 0, 'TIOB_IBUF0_PINW TIOB_IBUF0 D_ILOGIC_IDATAIN_IODELAY_S D_ILOGIC_SITE_S FABRICOUT_ILOGIC_SITE_S IOI_INTER_LOGICOUT7 LOGICOUT7 SR1B1 SL1B1 LOGICIN_B54 L_D1', 1, 1.873],
  ['-3 to B', 54, 68, 'M_BQ LOGICOUT17 SR1B2 SR1B3 LOGICIN_B31 D1_OLOGIC_SITE OQ_OLOGIC_SITE BIOI_OUTER_O0 BIOB_O3_PINW', 3, 1.615],
  ['-3 from B', 14, 72, 'BIOB_IBUF0_PINW BIOI_INNER_IBUF0 D_ILOGIC_IDATAIN_IODELAY_S D_ILOGIC_SITE_S FABRICOUT_ILOGIC_SITE_S IOI_INTER_LOGICOUT7 LOGICOUT7 NR1E0 LOGICIN_B35 LOGICIN_B0 X_A1', 1, 1.811],
  ['-3 to L', 6, 51, 'L_DQ LOGICOUT23 SW2E_N3 LOGICIN_B31 D1_OLOGIC_SITE OQ_OLOGIC_SITE LIOB_O0 LIOB_O0_PINW', 3, 1.433],
  ['-3 from L', 0, 5, 'LIOB_IBUF1_PINW LIOB_IBUF1 D_ILOGIC_IDATAIN_IODELAY_S D_ILOGIC_SITE_S FABRICOUT_ILOGIC_SITE_S IOI_INTER_LOGICOUT7 LOGICOUT7 NL1E3 EL1B2 LOGICIN_B29 L_A1', 1, 1.91],
  ['-3 to R', 54, 56, 'X_AQ LOGICOUT2 ER1B1 NE2M1 LOGICIN_B15 D1_OLOGIC_SITE_S OQ_OLOGIC_SITE_S RIOI_IOB_O1 RIOB_O1_PINW', 3, 1.624],
  ['-3 from R', 61, 13, 'RIOB_IBUF1_PINW RIOI_IOB_IBUF1 D_ILOGIC_IDATAIN_IODELAY_S D_ILOGIC_SITE_S FABRICOUT_ILOGIC_SITE_S IOI_INTER_LOGICOUT7 LOGICOUT7 WR1E1 SR1B1 LOGICIN_B22 XX_D1', 1, 1.863],
  ['-2 both L', 0, 52, 'LIOB_IBUF0_PINW LIOB_IBUF0 D_ILOGIC_IDATAIN_IODELAY D_ILOGIC_SITE FABRICOUT_ILOGIC_SITE IOI_INTER_LOGICOUT0 LOGICOUT0 EL1B3 SS2B3 SS2B3 SS2B3 LOGICIN_B37 M_B1', 1, 3.296],
  ['-2 both R', 44, 49, 'RIOB_IBUF0_PINW RIOI_IOB_IBUF0 D_ILOGIC_IDATAIN_IODELAY D_ILOGIC_SITE FABRICOUT_ILOGIC_SITE IOI_INTER_LOGICOUT0 LOGICOUT0 NN4E0 NN4E0 NN4E0 WR1E1 GFAN0 LOGICIN_B45 L_C1', 1, 3.556],
];

// the same to a pad's T (#10755), from pads kept out of the fit: a master and a slave of each edge and grade (but -2's left slave,
// whose wire turns at the edge)
const ENABLES = [
  ['-2 enable T', 30, 4, 'M_AQ LOGICOUT14 NE2M0 LOGICIN_B45 T1_OLOGIC_SITE_S TQ_OLOGIC_SITE_S TIOB_T3 TIOB_T3_PINW', 2, 1.905],
  ['-2 enable T', 28, 3, 'XX_AMUX LOGICOUT1 SE2B2 NE2M2 NL1E1 LOGICIN_B24 T1_OLOGIC_SITE TQ_OLOGIC_SITE TIOB_T0 TIOB_T0_PINW', 2, 2.284],
  ['-2 enable R', 37, 4, 'M_CQ LOGICOUT20 ER1E_N3 ER1B0 SL1B0 LOGICIN_B24 T1_OLOGIC_SITE TQ_OLOGIC_SITE RIOI_IOB_T0 RIOB_T0_PINW', 2, 2.132],
  ['-2 enable R', 39, 32, 'L_AQ LOGICOUT14 SE2B0 NN4E0 NR1E0 LOGICIN_B45 T1_OLOGIC_SITE_S TQ_OLOGIC_SITE_S RIOI_IOB_T1 RIOB_T1_PINW', 2, 2.214],
  ['-2 enable L', 6, 14, 'X_CQ LOGICOUT8 NN2E2 NW2E2 NL1E1 LOGICIN_B24 T1_OLOGIC_SITE TQ_OLOGIC_SITE LIOB_T0 LIOB_T0_PINW', 2, 2.241],
  ['-2 enable B', 6, 68, 'X_CQ LOGICOUT8 SR1B3 SR1B0 LOGICIN_B24 T1_OLOGIC_SITE TQ_OLOGIC_SITE BIOI_OUTER_T0 BIOB_T3_PINW', 2, 1.986],
  ['-2 enable B', 28, 69, 'L_CQ LOGICOUT20 SW2B2 FAN_B LOGICIN_B51 LOGICIN_B45 T1_OLOGIC_SITE_S TQ_OLOGIC_SITE_S BIOI_OUTER_T1 BIOB_T2_PINW', 2, 2.265],
  ['-3 enable T', 47, 4, 'M_AQ LOGICOUT14 NR1E0 LOGICIN_B45 T1_OLOGIC_SITE_S TQ_OLOGIC_SITE_S TIOB_T3 TIOB_T3_PINW', 2, 1.355],
  ['-3 enable T', 36, 3, 'M_AMUX LOGICOUT13 NL1E1 EL1B0 LOGICIN_B24 T1_OLOGIC_SITE TQ_OLOGIC_SITE TIOB_T0 TIOB_T0_PINW', 2, 1.518],
  ['-3 enable L', 8, 4, 'X_AQ LOGICOUT2 WW2E0 SS4B0 SS2B0 LOGICIN_B24 T1_OLOGIC_SITE TQ_OLOGIC_SITE LIOB_T0 LIOB_T0_PINW', 2, 1.725],
  ['-3 enable R', 56, 28, 'L_CQ LOGICOUT20 NE2M2 NN4E2 NN4E2 NN4E2 NN2E2 NL1E1 LOGICIN_B24 T1_OLOGIC_SITE TQ_OLOGIC_SITE RIOI_IOB_T0 RIOB_T0_PINW', 2, 2.307],
  ['-3 enable R', 56, 28, 'L_AMUX LOGICOUT13 ER1E_N3 ER1B0 WR1E0 LOGICIN_B45 T1_OLOGIC_SITE_S TQ_OLOGIC_SITE_S RIOI_IOB_T1 RIOB_T1_PINW', 2, 1.553],
  ['-3 enable L', 6, 32, 'XX_CQ LOGICOUT8 WR1E3 SR1B3 LOGICIN_B45 T1_OLOGIC_SITE_S TQ_OLOGIC_SITE_S LIOB_T1 LIOB_T1_PINW', 2, 1.413],
  ['-3 enable B', 38, 59, 'L_CQ LOGICOUT20 SS4B2 SL1B2 SR1B3 SS2B3 SR1B0 LOGICIN_B24 T1_OLOGIC_SITE TQ_OLOGIC_SITE BIOI_INNER_T0 BIOB_T0_PINW', 2, 2.098],
  ['-3 enable B', 28, 68, 'XX_AQ LOGICOUT2 SW2B0 WW2E0 SW2B0 LOGICIN_B45 T1_OLOGIC_SITE_S TQ_OLOGIC_SITE_S BIOI_OUTER_T1 BIOB_T2_PINW', 2, 1.821],
];

/** The nodes of a route from the wire named in the tile at a column and row, by its wires' names. */
function route(dev, col, row, names) {
  const [first, ...rest] = names.split(' ');
  const k = dev.tileNames.findIndex((t, i) => dev.tileCol[i] === col && dev.tileRow[i] === row && dev.node(t, first) >= 0), nodes = [dev.node(dev.tileNames[k], first)];
  for (const name of rest) {
    const next = new Set();
    dev.forEachPip(nodes.at(-1), to => { if (nodeWire(dev, to)[1] === name) next.add(to); });
    assert.equal(next.size, 1, `${name} after ${nodeWire(dev, nodes.at(-1)).join('/')}`);
    nodes.push([...next][0]);
  }
  return nodes;
}

test('a wire to or from a pad of each edge takes ISE\'s delay, at -2 and at -3', () => {
  assert.equal(ROUTES.length, 19);
  for (const [what, col, row, names, fanout, ise] of ROUTES) {
    const g = what.slice(0, 2), dev = s6Device(PARTS[g]).device, c = pathCounts(dev, route(dev, col, row, names)), ours = wireDelay(model(g).wires, { ...c, fanout });
    assert.deepEqual(c.columns, [], what);
    assert.ok(Math.abs(ours - ise) < 0.08, `${what}: ${ours.toFixed(3)} ns, ISE's ${ise}`);
  }
});

test('a wire to a pad\'s T takes ISE\'s delay, the master\'s and the slave\'s of each edge, at -2 and at -3 (#10755)', () => {
  assert.equal(ENABLES.length, 15);
  for (const [what, col, row, names, fanout, ise] of ENABLES) {
    const g = what.slice(0, 2), dev = s6Device(PARTS[g]).device, c = pathCounts(dev, route(dev, col, row, names)), ours = wireDelay(model(g).wires, { ...c, fanout });
    assert.deepEqual(c.columns, [], what);
    assert.ok(Math.abs(ours - ise) < 0.12, `${what}: ${ours.toFixed(3)} ns, ISE's ${ise}`);
  }
});

const cfg = o => Object.entries(o).map(([attr, value]) => ({ attr, name: '', value }));
const out = (OSTANDARD, DRIVEATTRBOX, SLEW) => ({ name: 'o', type: 'IOB', cfg: cfg({ ISTANDARD: '#OFF', OSTANDARD, DRIVEATTRBOX, SLEW }) });
const inp = ISTANDARD => ({ name: 'i', type: 'IOB', cfg: cfg({ ISTANDARD, OSTANDARD: '#OFF', DRIVEATTRBOX: '#OFF', SLEW: '#OFF' }) });

test('a pad\'s own delay goes by its I/O standard, drive and slew, as trce\'s', () => {
  for (const [g, o, ns] of [['-3', ['LVCMOS25', '12', 'SLOW'], 2.001], ['-3', ['LVCMOS33', '12', 'SLOW'], 2.381], ['-3', ['LVTTL', '16', 'FAST'], 1.821], ['-3', ['LVCMOS18', '2', 'QUIETIO'], 5.911],
    ['-2', ['LVCMOS25', '12', 'SLOW'], 2.342], ['-2', ['LVCMOS25', '8', 'FAST'], 2.352], ['-2', ['LVCMOS33', '2', 'SLOW'], 4.702], ['-2', ['LVCMOS12', '8', 'QUIETIO'], 4.562]]) assert.equal(padDelaysS6(out(...o), model(g)).Tioop, ns, `${g} ${o}`);
  for (const [g, s, ns] of [['-3', 'LVCMOS25', 0.79], ['-3', 'LVCMOS33', 1.31], ['-3', 'LVTTL', 1.364], ['-2', 'LVCMOS25', 1.037], ['-2', 'LVCMOS33', 1.557], ['-2', 'LVCMOS12', 1.127]]) assert.equal(padDelaysS6(inp(s), model(g)).Tiopi, ns, `${g} ${s}`);
});

test('a setting with no figure: LVCMOS25\'s for another standard, the highest drive\'s for a higher one, SLOW for no slew', () => {
  for (const g of ['-2', '-3']) {
    const m = model(g), std = m.pad.std;
    assert.deepEqual(padDelaysS6({ name: 'x', type: 'IOB', cfg: [] }, m), { Tiopi: m.pad.Tiopi, Tioop: m.pad.Tioop });
    assert.deepEqual([m.pad.Tiopi, m.pad.Tioop], [std.LVCMOS25.Tiopi, std.LVCMOS25.Tioop[0][4]]);
    assert.equal(padDelaysS6(out('SSTL18_II', '12', 'SLOW'), m).Tioop, m.pad.Tioop);
    assert.equal(padDelaysS6(inp('SSTL18_II'), m).Tiopi, m.pad.Tiopi);
    assert.equal(padDelaysS6(out('LVCMOS33', '24', 'FAST'), m).Tioop, std.LVCMOS33.Tioop[1][6]);
    assert.equal(padDelaysS6(out('LVTTL', '24', 'SLOW'), m).Tioop, std.LVTTL.Tioop[0][5]);
    assert.equal(padDelaysS6(out('LVCMOS15', '12', 'SLOW'), m).Tioop, std.LVCMOS15.Tioop[0][3]);
    assert.equal(padDelaysS6(out('LVCMOS33', '8', '#OFF'), m).Tioop, std.LVCMOS33.Tioop[0][3]);
  }
});

test('the models have the tables measured: six standards, three slews, the drives to 16 mA (to 8 of 1.2 and 1.5 V, to 24 of LVCMOS33)', () => {
  for (const g of [2, 3]) {
    assert.deepEqual(model(`-${g}`).pad.std, PAD_ARCS[g]);
    assert.deepEqual(Object.keys(PAD_ARCS[g]), ['LVCMOS12', 'LVCMOS15', 'LVCMOS18', 'LVCMOS25', 'LVCMOS33', 'LVTTL']);
    for (const [s, { Tioop }] of Object.entries(PAD_ARCS[g])) {
      assert.deepEqual(Tioop.map(r => r.length), Array(3).fill(/1[25]$/.test(s) ? 4 : s === 'LVCMOS33' ? 7 : 6), s);
      Tioop[0].forEach((v, k) => assert.ok(Tioop[1][k] < v && v < Tioop[2][k], `${s} ${k}: FAST, SLOW, QUIETIO`));
    }
  }
});

test('LVCMOS33 at 24 mA has its own delays, trce\'s (#10755)', () => {
  for (const [g, ns] of [['-3', [2.271, 1.641, 2.581]], ['-2', [2.612, 1.982, 2.922]]])
    assert.deepEqual(['SLOW', 'FAST', 'QUIETIO'].map(slew => padDelaysS6(out('LVCMOS33', '24', slew), model(g)).Tioop), ns, g);
});

test('a pad\'s enable is an output of the analysis, with its data\'s delay as trce\'s Tiotp; an open drain\'s alone (#10755)', () => {
  const net = (name, pin) => ({ name, outpins: [], inpins: [{ inst: 'o', pin }] }), of = (nets, ...o) => arcsS6({ insts: [], nets }, model('-2'))(out(...o)).output;
  assert.deepEqual(of([net('d', 'O'), net('t', 'T')], 'LVCMOS33', '8', 'FAST'), [['O', 2.402], ['T', 2.402]]);
  assert.deepEqual(of([net('t', 'T')], 'LVCMOS33', '24', 'QUIETIO'), [['T', 2.922]]);
});

test('fitTristate6: what is left goes to the wires of the way to T alone, the master\'s and the slave\'s apart; nothing over a hard column', () => {
  const wires = { base: 0, classes: {}, fanout: 0, pins: {}, types: { EE4B: 0.3 }, other: 0.1 };
  const s = (half, edge, delay, columns = []) => ({ counts: [], wires: ['EE4B', `TQ_OLOGIC_SITE${half}`, `${edge}IOB_T#_PINW`], columns, fanout: 1, pin: 0, delay });
  const r = fitTristate6([s('', 'L', 0.9), s('_S', 'L', 0.7), s('', 'R', 1), s('_S', 'R', 0.8), s('', 'L', 9, [['ram', 'quad']])], wires);
  assert.deepEqual(Object.keys(r), ['LIOB_T#_PINW', 'RIOB_T#_PINW', 'TQ_OLOGIC_SITE', 'TQ_OLOGIC_SITE_S']);
  const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-3, `${x}, ${y} expected`);
  near(r.TQ_OLOGIC_SITE - r.TQ_OLOGIC_SITE_S, 0.2); near(r['RIOB_T#_PINW'] - r['LIOB_T#_PINW'], 0.1); near(r.TQ_OLOGIC_SITE + r['LIOB_T#_PINW'], 0.6);
});

test('the arcs and the clock\'s arrival read each pad\'s own', () => {
  const m = model('-3'), nets = [{ name: 'n', outpins: [{ inst: 'i', pin: 'I' }], inpins: [{ inst: 'o', pin: 'O' }] }], arcs = arcsS6({ insts: [], nets }, m);
  assert.deepEqual([arcs(inp('LVCMOS33')).input, arcs(out('LVCMOS33', '12', 'SLOW')).output], [[['I', 1.31]], [['O', 2.381]]]);
  // a clock from its pad: LVCMOS25's in the model, another standard's difference added (0.52 ns; 0.442 at the earliest)
  const at = std => {
    const insts = [{ ...inp(std), name: 'c' }, { name: 'b', type: 'BUFG', cfg: [] }, { name: 's', type: 'SLICEX', cfg: [] }];
    const r = clockArrivalsS6({ insts, nets: [{ name: 'c', outpins: [{ inst: 'c', pin: 'I' }], inpins: [{ inst: 'b', pin: 'I0' }] }, { name: 'k', outpins: [{ inst: 'b', pin: 'O' }], inpins: [{ inst: 's', pin: 'CLK' }] }] }, s6Device(PARTS['-3']).device, m);
    return [r.net.get('s'), r.late.get('s'), r.late.early.get('s')];
  };
  const [a, b] = [at('LVCMOS25'), at('LVCMOS33')], near = (x, y) => assert.ok(Math.abs(x - y) < 1e-9, `${x}, ${y} expected`);
  near(b[0], a[0]); near(b[1] - a[1], 0.52); near(b[2] - a[2], 0.442);
});

test('a clock through a LUT has its pad\'s own too, as the clock it is made of', () => {
  const m = model('-3'), dev = s6Device(PARTS['-3']).device, at = std => {
    const slice = (name, c) => ({ name, type: 'SLICEX', cfg: cfg(c), site: 'SLICE_X1Y0', tile: 'CLEXL_X1Y2' }), ff = name => slice(name, { CLKINV: 'CLK', AFF: '#FF', AFFMUX: 'AX' });
    const net = (name, from, ...to) => ({ name, outpins: [{ inst: from[0], pin: from[1] }], inpins: to.map(([inst, pin]) => ({ inst, pin })), pips: [] });
    const d = { part: PARTS['-3'], insts: [{ ...inp(std), name: 'c' }, { name: 'b', type: 'BUFG', cfg: [] }, slice('inv', { A6LUT: '#LUT:O6=(A6+~A6)*(~A1)', AUSED: '0' }), ff('s'), ff('t')],
      nets: [net('c', ['c', 'I'], ['b', 'I0']), net('k', ['b', 'O'], ['s', 'CLK'], ['inv', 'A1']), net('n', ['inv', 'A'], ['t', 'CLK']), net('q', ['s', 'AQ'], ['t', 'AX'])] };
    const { clk, derived } = timedS6(d, dev, m);
    assert.deepEqual(derived.map(x => [x.net, x.clock]), [['n', 'k']]);
    return ['s', 't'].flatMap(i => [clk.late.get(i), clk.late.early.get(i)]);
  };
  const a = at('LVCMOS25'), b = at('LVCMOS33');
  [0.52, 0.442, 0.52, 0.442].forEach((v, i) => assert.ok(Math.abs(b[i] - a[i] - v) < 1e-9, `${i}: ${b[i] - a[i]}, ${v} expected`));
});

test('fitPads6: an edge\'s error to its own wire, half each to two with no figure, those of a pair\'s first ILOGIC2 to it; nothing over a hard column', () => {
  const wires = { base: 0, classes: {}, fanout: 0, pins: {}, types: { 'LIOB_O#_PINW': 0.2, 'LIOB_IBUF#': 0.1, D_ILOGIC_SITE: 0.1, D_ILOGIC_IDATAIN_IODELAY: 0.1, FABRICOUT_ILOGIC_SITE: 0.1 }, other: 0.1 };
  const s = (first, last, types, delay, columns = []) => { const c = { counts: [], wires: types, columns, fanout: 1, pin: 0, delay }; return { ...c, pad: padWires6(c, first, last) }; };
  const ILOGIC = ['D_ILOGIC_IDATAIN_IODELAY', 'D_ILOGIC_SITE', 'FABRICOUT_ILOGIC_SITE'], near = (x, y) => assert.ok(Math.abs(x - y) < 1e-9, `${x}, ${y} expected`);
  const r = fitPads6([s('INT_X1Y1', 'LIOB_X0Y1', ['LIOB_O#_PINW'], 0.5), s('INT_X1Y1', 'LIOB_X0Y2', ['LIOB_O#_PINW'], 9, [['ram', 'quad']]),
    s('INT_X1Y1', 'TIOB_X1Y9', ['TIOB_O#', 'TIOB_O#_PINW'], 0.8), s('LIOB_X0Y3', 'CLEXM_X1Y1', ['LIOB_IBUF#'], 0.11), s('LIOB_X0Y3', 'CLEXM_X1Y1', ['LIOB_IBUF#', ...ILOGIC], 1), s('INT_X1Y1', 'CLEXM_X2Y1', ['EE4B#'], 5)], wires);
  assert.deepEqual(Object.keys(r).sort(), ['D_ILOGIC_IDATAIN_IODELAY', 'D_ILOGIC_SITE', 'FABRICOUT_ILOGIC_SITE', 'LIOB_O#_PINW', 'TIOB_O#', 'TIOB_O#_PINW']);
  // (the left's and the right's first ILOGIC2: its output wire alone, of its edge's type)
  const side = fitPads6([s('LIOB_X0Y3', 'CLEXM_X1Y1', ['LIOB_IBUF#', ...ILOGIC.slice(0, 2), 'LIOI_FABRICOUT_ILOGIC_SITE'], 0.7)], { ...wires, types: { ...wires.types, LIOI_FABRICOUT_ILOGIC_SITE: 0.1 } });
  assert.deepEqual(Object.keys(side), ['LIOI_FABRICOUT_ILOGIC_SITE']); near(side.LIOI_FABRICOUT_ILOGIC_SITE, 0.4);
  near(r['LIOB_O#_PINW'], 0.5); near(r['TIOB_O#'], 0.4); near(r['TIOB_O#_PINW'], 0.4); near(r.D_ILOGIC_SITE, 0.3);
});

test('the output of a pair\'s first ILOGIC2 has a wire type for the left edge and one for the right, in both models; no other wire has', () => {
  const dev = s6Device(PARTS['-2']).device, types = new Map();
  dev.tileNames.forEach(t => { for (const w of ['FABRICOUT_ILOGIC_SITE', 'FABRICOUT_ILOGIC_SITE_S', 'D_ILOGIC_SITE']) { const n = dev.node(t, w); if (n >= 0) (types.get(w) ?? types.set(w, new Set()).get(w)).add(`${t[0]} ${nodeType(dev, n)}`); } });
  assert.deepEqual([...types.get('FABRICOUT_ILOGIC_SITE')].sort(), ['B FABRICOUT_ILOGIC_SITE', 'L LIOI_FABRICOUT_ILOGIC_SITE', 'R RIOI_FABRICOUT_ILOGIC_SITE', 'T FABRICOUT_ILOGIC_SITE']);
  for (const w of ['FABRICOUT_ILOGIC_SITE_S', 'D_ILOGIC_SITE']) assert.deepEqual([...types.get(w)].sort(), ['B', 'L', 'R', 'T'].map(e => `${e} ${w}`));
  const at = g => ['', 'LIOI_', 'RIOI_'].map(e => model(g).wires.types[`${e}FABRICOUT_ILOGIC_SITE`]);
  assert.deepEqual([at('-2'), at('-3')], [[0.214, 0.3209, 0.3567], [0.1025, 0.1025, 0.1025]]);
});
